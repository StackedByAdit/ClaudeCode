import { config } from "dotenv";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { runAgent } from "./agent/loop.ts";
import { getProvider, providerNames } from "./providers/index.ts";
import { tools } from "./tools/index.ts";

const usage = `Jarvis — terminal AI assistant

Usage: mypi -p <prompt> [options]

  -p, --prompt <text>     Ask one question about the current project
      --provider <name>  ${providerNames.join(", ")} (default: groq)
      --model <id>       Override the provider\'s default model
      --env-file <path>  Load API keys from an explicitly selected file
  -h, --help             Show this help
  -v, --version          Show the installed version`;

async function main() {
  const { values } = parseArgs({
    options: {
      prompt: { type: "string", short: "p" },
      provider: { type: "string", default: "groq" },
      model: { type: "string" },
      "env-file": { type: "string" },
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
    tools,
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
