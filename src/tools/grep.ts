import { readFile, stat } from "node:fs/promises";
import { basename } from "node:path";
import type { Tool } from "../types.ts";
import { globToRegExp, resolveWorkspacePath, walk } from "./fsutil.ts";

const MAX_MATCHES = 500;
const MAX_FILE_BYTES = 5 * 1024 * 1024; // skip files bigger than 5MB

async function searchFile(
  absPath: string,
  relPath: string,
  re: RegExp,
  globRe: RegExp | undefined,
  maxMatches: number,
  results: string[],
): Promise<boolean> {
  if (globRe && !globRe.test(relPath)) return false;

  let content: string;
  try {
    const buf = await readFile(absPath);
    if (buf.length > MAX_FILE_BYTES || buf.includes(0)) return false; // skip huge/binary files
    content = buf.toString("utf8");
  } catch {
    return false;
  }

  const lines = content.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/\r$/, "");
    if (re.test(line)) {
      results.push(`${relPath}:${i + 1}:${line}`);
      if (results.length >= maxMatches) {
        results.push(`[truncated at ${maxMatches} matches]`);
        return true;
      }
    }
  }
  return false;
}

export const grepTool: Tool = {
  name: "grep",
  description:
    "Search for a regex pattern inside files under a directory (recursively) or in a single file. Returns matching file:line:text, like grep -rn.",
  parameters: {
    type: "object",
    properties: {
      pattern: { type: "string", description: "Regex pattern to search for" },
      path: { type: "string", description: "Directory or file to search in, relative to the current folder (default '.')" },
      glob: { type: "string", description: "Only search files whose relative path matches this glob, e.g. '**/*.ts'" },
      ignoreCase: { type: "boolean", description: "Case-insensitive search (default false)" },
      maxMatches: { type: "number", description: `Max number of matches to return (default ${MAX_MATCHES})` },
    },
    required: ["pattern"],
  },
  async execute(args) {
    const root = await resolveWorkspacePath(String(args.path ?? "."));
    const patternStr = String(args.pattern);
    const ignoreCase = Boolean(args.ignoreCase);
    const maxMatches =
      typeof args.maxMatches === "number" && Number.isFinite(args.maxMatches) && args.maxMatches > 0
        ? args.maxMatches
        : MAX_MATCHES;
    const globRe = args.glob ? globToRegExp(String(args.glob)) : undefined;

    let re: RegExp;
    try {
      re = new RegExp(patternStr, ignoreCase ? "i" : "");
    } catch (e) {
      return `invalid regex: ${e instanceof Error ? e.message : String(e)}`;
    }

    const results: string[] = [];
    const info = await stat(root);
    if (info.isFile()) {
      await searchFile(root, basename(root), re, globRe, maxMatches, results);
    } else if (info.isDirectory()) {
      for await (const entry of walk(root)) {
        if (entry.isDirectory) continue;
        const limitReached = await searchFile(entry.absPath, entry.relPath, re, globRe, maxMatches, results);
        if (limitReached) break;
      }
    }

    return results.length === 0 ? "(no matches)" : results.join("\n");
  },
};
