import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { parseEnv } from "node:util";

const directory = process.env.JARVIS_CONFIG_DIR || join(homedir(), ".mypi");
const savedPath = join(directory, "key-file.json");

export function readKeys(path: string) {
  return parseEnv(readFileSync(path, "utf8"));
}

export function rememberKeyFile(path: string, keyNames: readonly string[]) {
  const absolute = resolve(path);
  const keys = readKeys(absolute);
  if (!keyNames.some((name) => keys[name]?.trim())) {
    throw new Error("The key file must contain at least one supported API key.");
  }
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const temporary = join(directory, randomUUID() + ".tmp");
  try {
    writeFileSync(temporary, JSON.stringify(absolute) + "\n", { flag: "wx", mode: 0o600 });
    renameSync(temporary, savedPath);
  } finally {
    rmSync(temporary, { force: true });
  }
}

export function forgetKeyFile() {
  rmSync(savedPath, { force: true });
}

export function readRememberedKey(name: string): string | undefined {
  let saved: string;
  try {
    saved = readFileSync(savedPath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  try {
    const path: unknown = JSON.parse(saved);
    if (typeof path !== "string") throw new Error("Invalid saved file path.");
    return readKeys(path)[name]?.trim();
  } catch {
    throw new Error("The saved key file is unavailable. Run mypi --remember-key-file <path> to update it.");
  }
}
