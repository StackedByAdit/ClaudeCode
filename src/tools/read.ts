import { readFile, stat } from "node:fs/promises";
import type { Tool } from "../types.ts";
import { resolveWorkspacePath } from "./fsutil.ts";

export const readTool: Tool = {
  name: "read",
  description: "Read a text file and returns its contents",
  parameters: {
    type: "object",
    properties: {
      path: {
        type: "string",
        description: "Path to the file, relative to the current folder",
      },
    },
    required: ["path"],
  },
  async execute(args) {
    const target = await resolveWorkspacePath(String(args.path));
    if (!(await stat(target)).isFile()) throw new Error("Read requires a regular file.");
    return readFile(target, "utf8");
  },
};
