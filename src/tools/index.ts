import type { Tool } from "../types.ts";
import { findTool } from "./find.ts";
import { grepTool } from "./grep.ts";
import { lsTool } from "./ls.ts";
import { readTool } from "./read.ts";
import { statTool } from "./stat.ts";

export const tools: Tool[] = [readTool, lsTool, grepTool, statTool, findTool];
