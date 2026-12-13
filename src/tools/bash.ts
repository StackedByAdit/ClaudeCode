import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";
import type { Tool } from "../types.ts";

export function findBash(): string {
  if (process.platform !== "win32") return "bash";

  // System32's bash.exe is a WSL launcher. Use Git Bash on Windows.
  const candidates = [
    process.env.ProgramFiles && join(process.env.ProgramFiles, "Git", "bin", "bash.exe"),
    process.env["ProgramFiles(x86)"] && join(process.env["ProgramFiles(x86)"], "Git", "bin", "bash.exe"),
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Programs", "Git", "bin", "bash.exe"),
  ];
  const known = candidates.find((path) => path && existsSync(path));
  if (known) return known;
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    if (!dir || /[\\/]system32[\\/]*$/i.test(dir)) continue;
    const candidate = join(dir, "bash.exe");
    if (existsSync(candidate)) return candidate;
  }
  throw new Error("Git Bash was not found. Install Git for Windows or add Git Bash to PATH.");
}

const MAX_LINES = 2000;
const MAX_BYTES = 50 * 1024;

function runBash(command: string, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const windows = process.platform === "win32";
    const env = { ...process.env };
    for (const key of Object.keys(env)) {
      if (["GROQ_API_KEY", "OPENAI_API_KEY", "ANTHROPIC_API_KEY"].includes(key.toUpperCase())) delete env[key];
    }
    const child = spawn(findBash(), ["-c", command], {
      env,
      detached: !windows,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = Buffer.alloc(0);
    let truncated = false;
    let timedOut = false;

    function capture(chunk: Buffer) {
      truncated ||= output.length + chunk.length > MAX_BYTES;
      output = Buffer.concat([output, chunk]).subarray(-MAX_BYTES);
    }
    child.stdout.on("data", capture);
    child.stderr.on("data", capture);

    const timer = setTimeout(() => {
      timedOut = true;
      if (!child.pid) return;
      if (windows) {
        const killTree = spawn("taskkill", ["/F", "/T", "/PID", String(child.pid)], {
          windowsHide: true,
          stdio: "ignore",
        });
        killTree.once("error", () => child.kill("SIGKILL"));
        killTree.once("exit", (code) => {
          if (code !== 0) child.kill("SIGKILL");
        });
        return;
      }
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
    }, timeoutMs);

    child.once("error", (error) => {
      clearTimeout(timer);
      reject(new Error("Could not start Bash: " + error.message));
    });
    child.once("close", (code, signal) => {
      clearTimeout(timer);
      const lines = output.toString("utf8").split("\n");
      const prefix = truncated || lines.length > MAX_LINES ? "[truncated: showing the end of the output]\n" : "";
      const status = timedOut ? "timed out after " + timeoutMs / 1000 + "s" : "exit: " + (code ?? signal);
      const result = prefix + lines.slice(-MAX_LINES).join("\n") + "\n[" + status + "]";
      if (timedOut || code !== 0) reject(new Error(result));
      else resolve(result);
    });
  });
}

export const bashTool: Tool = {
  name: "bash",
  description: "Run an approved Bash command in the current folder. Returns stdout, stderr and the exit status.",
  parameters: {
    type: "object",
    properties: {
      command: { type: "string", description: "The Bash command to run" },
      timeout: { type: "number", description: "Timeout in seconds, up to 120 (default 30)" },
    },
    required: ["command"],
  },
  async execute(args) {
    const seconds = typeof args.timeout === "number" ? args.timeout : 30;
    if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 120) {
      throw new Error("Bash timeout must be greater than 0 and at most 120 seconds.");
    }
    if (typeof args.command !== "string" || !args.command.trim() || args.command.includes("\0")) {
      throw new Error("A valid, non-empty Bash command is required.");
    }
    return runBash(args.command, seconds * 1000);
  },
};
