import { Tool } from "../types.ts";
import { readTool } from "./read.ts";
import {bashTool} from "./bash.ts";

export const tools: Tool[] = [bashTool, readTool];