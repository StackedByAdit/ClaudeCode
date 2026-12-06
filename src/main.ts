import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { runAgent } from "./agent/loop.ts";
import { getProvider } from "./providers/index.ts";
import { tools } from "./tools/index.ts";
import type { Message } from "./types.ts";

// load the .env next to the code, so mypi works from any folder
config({ path: fileURLToPath(new URL("../.env", import.meta.url)), quiet: true });

const { values } = parseArgs({
    options: {
        prompt: { type: "string", short: "p" },
        provider: { type: "string", default: "groq" },
        model: { type: "string" }
    }
});

if (!values.prompt) {
    console.error(`no prompt input, mypi -p "prompt" --provider openai | groq | anthropic`);
    process.exit(1);
}

const provider = getProvider(values.provider);
const model = values.model ?? provider.defaultModel;
const messages: Message[] = [{ role: "user", content: values.prompt }];

await runAgent({
    provider,
    model,
    tools,
    messages,
    onEvent(event) {
        if (event.type === "text") {
            process.stdout.write(event.delta);
        } else if (event.type === "tool_start") {
            console.log(`\n-> ${event.call.name}(${JSON.stringify(event.call.arguments)})`);
        } else if (event.type === "tool_end") {
            const lines = event.result.split("\n").length;
            console.log(event.isError ? event.result : `(${lines} lines)`);
        } else if (event.type === "turn_end") {
            const { usage, stopReason } = event.message;
            console.log(`\n\n ProviderName: ${provider.name} \n Model: ${model} \n Input Usage Tokens: ${usage.input} \n Output Usage Tokens: ${usage.output} \n StopReason: ${stopReason}`);
        }
    },
});
