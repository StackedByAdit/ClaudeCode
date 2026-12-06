import { Tool } from "../types.ts";
import { bashTool } from "./bash.ts";
import { grepTool } from "./grep.ts";
import { lsTool } from "./ls.ts";
import { readTool } from "./read.ts";

export const tools: Tool[] = [bashTool, readTool, lsTool, grepTool];