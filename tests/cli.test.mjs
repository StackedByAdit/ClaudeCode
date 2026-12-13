import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const bin = process.env.JARVIS_TEST_BIN || fileURLToPath(new URL("../bin/mypi.js", import.meta.url));
const mock = new URL("./mock-providers.mjs", import.meta.url).href;
const defaultConfigDir = mkdtempSync(join(tmpdir(), "jarvis-test-config-"));
after(() => rmSync(defaultConfigDir, { recursive: true, force: true }));

function run(args, { cwd, mode, input, configDir = defaultConfigDir } = {}) {
  const env = { ...process.env, JARVIS_TEST_MODE: mode, JARVIS_CONFIG_DIR: configDir };
  for (const key of ["OPENAI_API_KEY", "GROQ_API_KEY", "ANTHROPIC_API_KEY", "NODE_OPTIONS"]) delete env[key];
  if (mode && mode !== "key-file") {
    env.OPENAI_API_KEY = "fake-openai-key";
    env.GROQ_API_KEY = "fake-groq-key";
    env.ANTHROPIC_API_KEY = "fake-anthropic-key";
  }
  const result = spawnSync(process.execPath, [...(mode ? ["--import", mock] : []), resolve(bin), ...args], {
    cwd, env, input, encoding: "utf8", timeout: 15000,
  });
  if (result.error) throw result.error;
  return result;
}

function createProject(t) {
  const project = mkdtempSync(join(tmpdir(), "jarvis-cli-test-"));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  writeFileSync(join(project, "notes.txt"), "CLI smoke fixture\n");
  return project;
}

test("help and version run without credentials", () => {
  const help = run(["--help"]);
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /--no-shell/);
  const version = run(["--version"]);
  assert.equal(version.status, 0, version.stderr);
  assert.match(version.stdout, /^\d+\.\d+\.\d+\s*$/);
});

test("missing keys, invalid providers, and noninteractive shell exit cleanly", () => {
  for (const [args, message] of [
    [["--provider", "openai"], /Set OPENAI_API_KEY/],
    [["--provider", "constructor"], /Unknown provider/],
    [["--allow-shell"], /requires an interactive terminal/],
    [["--key-file", "missing-env-for-jarvis-test"], /ENOENT/],
  ]) {
    const result = run(["-p", "test", ...args]);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, message);
  }
});

test("the CLI streams answers after reading a local file across provider adapters", (t) => {
  const cwd = createProject(t);
  for (const provider of ["groq", "openai", "anthropic", "anthropic-openai"]) {
    const result = run(["--provider", provider, "-p", "Read notes"], { cwd, mode: "read" });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /tools? (request )?completed\./i);
    assert.match(result.stderr, /input, .* output tokens/);
  }
});

test("credentials supplied in a key file use the selected provider", (t) => {
  const cwd = createProject(t);
  writeFileSync(join(cwd, ".env"), "OPENAI_API_KEY=test-key-from-file\n");
  const result = run(["--provider", "openai", "--key-file", ".env", "-p", "Read notes"], {
    cwd, mode: "key-file",
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Tool request completed/);
});

test("a remembered key file works across folders and can be forgotten", (t) => {
  const setupDir = createProject(t);
  const nextProject = createProject(t);
  const configDir = join(setupDir, "config");
  const keyFile = join(setupDir, ".env");
  writeFileSync(keyFile, "OPENAI_API_KEY=test-key-from-file\n");
  const setup = run(["--remember-key-file", ".env"], { cwd: setupDir, configDir });
  assert.equal(setup.status, 0, setup.stderr);
  assert.equal(JSON.parse(readFileSync(join(configDir, "key-file.json"), "utf8")), keyFile);
  const prompt = ["--provider", "openai", "-p", "Read notes"];
  const result = run(prompt, { cwd: nextProject, mode: "key-file", configDir });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Tool request completed/);
  const removed = run(["--forget-key-file"], { cwd: nextProject, configDir });
  assert.equal(removed.status, 0, removed.stderr);
  assert.match(run(prompt, { cwd: nextProject, configDir }).stderr, /Set OPENAI_API_KEY/);
  assert.ok(existsSync(keyFile));
});

test("the file tools reject secrets and paths outside the current project", (t) => {
  const cwd = createProject(t);
  writeFileSync(join(cwd, ".env"), "OPENAI_API_KEY=private-test-fixture\n");
  for (const mode of ["outside", "dot-env"]) {
    const result = run(["--provider", "openai", "-p", "Read a blocked path"], { cwd, mode });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stderr, /File tools can only access the current project/);
    assert.doesNotMatch(result.stderr, /private-test-fixture/);
  }
});

test("Bash stays disabled for noninteractive and read-only runs, and declining leaves the project untouched", (t) => {
  const cwd = createProject(t);
  const args = ["--provider", "openai", "-p", "Run a test command"];
  const disabled = run(args, { cwd, mode: "disabled" });
  assert.equal(disabled.status, 0, disabled.stderr);
  assert.match(disabled.stderr, /unknown tool name bash/);
  const readOnly = run([...args, "--no-shell"], { cwd, mode: "read-only" });
  assert.equal(readOnly.status, 0, readOnly.stderr);
  assert.match(readOnly.stderr, /unknown tool name bash/);
  const declined = run(args, { cwd, mode: "decline", input: "no\n" });
  assert.equal(declined.status, 0, declined.stderr);
  assert.match(declined.stderr, /Shell command declined/);
  assert.equal(existsSync(join(cwd, "command-ran.txt")), false);
});

test("an approved command runs without inheriting provider secrets", (t) => {
  const cwd = createProject(t);
  const args = ["--provider", "openai", "-p", "Run a test command"];
  const approved = run(args, { cwd, mode: "approve", input: "yes\n" });
  assert.equal(approved.status, 0, approved.stderr);
  assert.match(approved.stdout, /Tool request completed/);
  assert.equal(existsSync(join(cwd, "command-ran.txt")), true);
});
