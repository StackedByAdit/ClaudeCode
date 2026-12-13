import Anthropic from "@anthropic-ai/sdk";
import type { ContentBlock, Message, Provider, StopReason } from "../types.ts";

function toAnthropic(messages: Message[]): Anthropic.MessageParam[] {
  const result: Anthropic.MessageParam[] = [];
  for (const m of messages) {
    if (m.role === "user") {
      result.push({ role: "user", content: m.content });
      continue;
    }
    if (m.role === "assistant") {
      result.push({
        role: "assistant",
        content: m.content.map((b) =>
          b.type === "text"
            ? { type: "text", text: b.text }
            : { type: "tool_use", id: b.id, name: b.name, input: b.arguments },
        ),
      });
      continue;
    }
    const block: Anthropic.ToolResultBlockParam = {
      type: "tool_result",
      tool_use_id: m.toolCallId,
      content: m.content,
      is_error: m.isError,
    };
    const last = result.at(-1);
    if (last?.role === "user" && Array.isArray(last.content)) last.content.push(block);
    else result.push({ role: "user", content: [block] });
  }
  return result;
}

export function createAnthropic(apiKey: string): Provider {
  const client = new Anthropic({ apiKey });
  return {
    name: "anthropic",
    defaultModel: "claude-sonnet-5",
    async *stream({ messages, model, system, tools = [] }) {
      const stream = client.messages.stream({
        model,
        max_tokens: 4096,
        system,
        messages: toAnthropic(messages),
        tools: tools.map((t) => ({
          name: t.name,
          description: t.description,
          input_schema: t.parameters as Anthropic.Tool.InputSchema,
        })),
      });
      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          yield { type: "text_delta", delta: event.delta.text };
        }
      }
      const final = await stream.finalMessage();
      const content = final.content.flatMap<ContentBlock>((block) => {
        if (block.type === "text") return [{ type: "text", text: block.text }];
        if (block.type === "tool_use") {
          return [{
            type: "toolCall",
            id: block.id,
            name: block.name,
            arguments: block.input as Record<string, unknown>,
          }];
        }
        return [];
      });
      const stopReason: StopReason =
        final.stop_reason === "tool_use"
          ? "toolUse"
          : final.stop_reason === "max_tokens"
            ? "length"
            : "stop";
      yield {
        type: "done",
        message: {
          role: "assistant",
          content,
          usage: { input: final.usage.input_tokens, output: final.usage.output_tokens },
          stopReason,
        },
      };
    },
  };
}
