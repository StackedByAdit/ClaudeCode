import { readdir, realpath, stat } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";

export const DEFAULT_IGNORES = [".git", "node_modules", "dist", "build", ".next", "coverage"];

function isPrivateName(name: string): boolean {
  return /^(\.git$|\.env(?:$|\.))/i.test(name);
}

function assertWorkspacePath(root: string, target: string): void {
  const path = relative(root, target);
  const parts = path.split(sep);
  if (isAbsolute(path) || parts[0] === ".." || parts.some(isPrivateName)) {
    throw new Error("File tools can only access the current project, excluding .env files and .git.");
  }
}

export async function resolveWorkspacePath(path: string): Promise<string> {
  const cwd = process.cwd();
  const target = resolve(cwd, path);
  assertWorkspacePath(cwd, target);
  const [root, resolved] = await Promise.all([realpath(cwd), realpath(target)]);
  assertWorkspacePath(root, resolved);
  return resolved;
}

/** Convert a glob pattern (`*`, `?`, `**`) into a RegExp matching forward-slash relative paths. */
export function globToRegExp(pattern: string): RegExp {
  const normalized = pattern.split(sep).join("/");
  let out = "";
  for (let i = 0; i < normalized.length; i++) {
    const c = normalized[i];
    if (c === "*") {
      if (normalized[i + 1] === "*") {
        // "**" matches across path segments (including zero directories when followed by "/")
        i++;
        if (normalized[i + 1] === "/") i++;
        out += "(?:.*/)?";
      } else {
        out += "[^/]*";
      }
    } else if (c === "?") {
      out += "[^/]";
    } else if (".+^${}()|[]\\".includes(c)) {
      out += "\\" + c;
    } else {
      out += c;
    }
  }
  return new RegExp(`^${out}$`);
}

export type WalkEntry = {
  absPath: string;
  relPath: string;
  isDirectory: boolean;
};

export type WalkOptions = {
  maxDepth?: number;
  includeHidden?: boolean;
  ignores?: string[];
};

/** Ensure a target path exists and is a directory before walking it. */
export async function assertDirectory(root: string): Promise<void> {
  const info = await stat(root);
  if (!info.isDirectory()) {
    throw new Error(`Not a directory: ${root}`);
  }
}

/** Recursively walk a directory tree depth-first, skipping ignored entries. */
export async function* walk(root: string, opts: WalkOptions = {}): AsyncGenerator<WalkEntry> {
  const ignores = opts.ignores ?? DEFAULT_IGNORES;
  const maxDepth = opts.maxDepth ?? Infinity;
  const includeHidden = opts.includeHidden ?? false;

  async function* recurse(dir: string, depth: number): AsyncGenerator<WalkEntry> {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (ignores.includes(entry.name) || isPrivateName(entry.name)) continue;
      if (!entry.isDirectory() && !entry.isFile()) continue;
      if (!includeHidden && entry.name.startsWith(".")) continue;

      const absPath = join(dir, entry.name);
      const relPath = relative(root, absPath).split(sep).join("/");
      const isDirectory = entry.isDirectory();
      yield { absPath, relPath, isDirectory };
      if (isDirectory && depth < maxDepth) {
        yield* recurse(absPath, depth + 1);
      }
    }
  }

  yield* recurse(root, 1);
}
