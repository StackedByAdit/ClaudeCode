import { readdir, stat } from "node:fs/promises";
import { join, relative, sep } from "node:path";

export const DEFAULT_IGNORES = [".git", "node_modules", "dist", "build", ".next", "coverage"];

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
      if (ignores.includes(entry.name)) continue;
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
