import { config } from "dotenv";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { runAgent } from "./agent/loop.ts";
import { getProvider, providerNames } from "./providers/index.ts";
import { bashTool } from "./tools/bash.ts";
import { tools } from "./tools/index.ts";

const usage = `Jarvis — terminal AI assistant

Usage: mypi -p <prompt> [options]

  -p, --prompt <text>     Ask one question about the current project
      --provider <name>  ${providerNames.join(", ")} (default: groq)
      --model <id>       Override the provider\'s default model
      --env-file <path>  Load API keys from an explicitly selected file
      --allow-shell      Offer Bash commands for approval in an interactive terminal
  -h, --help             Show this help
  -v, --version          Show the installed version`;

async function approveShellCommand(args: Record<string, unknown>): Promise<string> {
  if (typeof args.command !== "string" || !args.command.trim()) {
    throw new Error("A non-empty Bash command is required.");
  }
  const command = JSON.stringify(args.command).replace(/[\u007f-\u009f\u2028-\u202e\u2066-\u2069]/g, (char) =>
    "\\u" + char.charCodeAt(0).toString(16).padStart(4, "0"));
  const prompt = createInterface({ input: process.stdin, output: process.stderr });
  const controller = new AbortController();
  prompt.once("close", () => controller.abort());
  prompt.once("SIGINT", () => prompt.close());
  let answer: string;
  try {
    answer = await prompt.question(
      "\nBash command (quoted): " + command + "\nType yes to run it in the current folder: ",
      { signal: controller.signal },
    );
  } catch (error) {
    if (!controller.signal.aborted) throw error;
    throw new Error("Shell command declined.");
  } finally {
    prompt.close();
    process.stdin.pause();
  }
  if (answer.trim().toLowerCase() !== "yes") throw new Error("Shell command declined.");
  return bashTool.execute(args);
}

async function main() {
  const { values } = parseArgs({
    options: {
      prompt: { type: "string", short: "p" },
      provider: { type: "string", default: "groq" },
      model: { type: "string" },
      "env-file": { type: "string" },
      "allow-shell": { type: "boolean" },
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
    },
  });

  if (values.help) {
    console.log(usage);
    return;
  }
  if (values.version) {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    console.log(pkg.version);
    return;
  }
  if (!values.prompt?.trim()) throw new Error("Pass a prompt with -p. See mypi --help for examples and options.");
  if (values["allow-shell"] && (!process.stdin.isTTY || !process.stderr.isTTY)) {
    throw new Error("--allow-shell requires an interactive terminal for command approval.");
  }

  if (values["env-file"] !== undefined) {
    const result = config({ path: values["env-file"], quiet: true, processEnv: {} });
    if (result.error) throw new Error(`Could not load env file: ${result.error.message}`);
    for (const key of ["GROQ_API_KEY", "OPENAI_API_KEY", "ANTHROPIC_API_KEY"]) {
      if (result.parsed?.[key] !== undefined) process.env[key] ??= result.parsed[key];
    }
  }

  const provider = getProvider(values.provider);
  const model = values.model ?? provider.defaultModel;
  let printedText = false;
  await runAgent({
    provider,
    model,
    tools: values["allow-shell"] ? [...tools, { ...bashTool, execute: approveShellCommand }] : tools,
    messages: [{ role: "user", content: values.prompt }],
    onEvent(event) {
      if (event.type === "text") {
        process.stdout.write(event.delta);
        printedText = true;
      } else if (event.type === "tool_start") {
        console.error(`\nRunning ${event.call.name}`);
      } else if (event.type === "tool_end" && event.isError) {
        console.error(event.result);
      } else if (event.type === "turn_end") {
        const { usage, stopReason } = event.message;
        console.error(`\n${provider.name} / ${model} · ${usage.input} input, ${usage.output} output tokens · ${stopReason}`);
      }
    },
  });
  if (printedText) process.stdout.write("\n");
}

try {
  await main();
} catch (error) {
  console.error(`mypi: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
