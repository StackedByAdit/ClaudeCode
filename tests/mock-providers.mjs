import assert from "node:assert/strict";

function sse(events, anthropic = false) {
  const chunks = events.map((event) =>
    (anthropic ? "event: " + event.type + "\n" : "") + "data: " + JSON.stringify(event) + "\n\n");
  return new Response(chunks.join("") + (anthropic ? "" : "data: [DONE]\n\n"), {
    headers: { "content-type": "text/event-stream" },
  });
}

function openAIRequest(url, request) {
  assert.ok(url.endsWith("/chat/completions"), url);
  const last = request.messages.at(-1);
  const mode = process.env.JARVIS_TEST_MODE;
  const toolNames = request.tools.map(({ function: tool }) => tool.name);
  const shellEnabled = mode === "approve" || mode === "decline";
  assert.equal(toolNames.includes("bash"), shellEnabled);
  const system = request.messages[0];
  assert.equal(system.role, "system");
  if (shellEnabled) {
    assert.match(system.content, /Bash is enabled.*modify files.*user approves/);
  } else {
    assert.match(system.content, /read-only.*interactive terminal.*without --no-shell.*requires approval/);
  }
  const chunk = (delta, reason = null) => ({ choices: [{ delta, finish_reason: reason }] });
  if (last.role === "tool") {
    if (mode === "approve") assert.equal(last.content, "approved-test\n[exit: 0]");
    else if (mode === "decline") assert.match(last.content, /Shell command declined/);
    else if (mode === "disabled" || mode === "read-only") assert.match(last.content, /unknown tool name bash/);
    else if (["outside", "dot-env"].includes(mode)) assert.match(last.content, /only access the current project/);
    else assert.match(last.content, /CLI smoke fixture/);
    return sse([chunk({ content: "Tool request completed." }), chunk({}, "stop")]);
  }

  const name = ["read", "key-file", "outside", "dot-env"].includes(mode) ? "read" : "bash";
  const path = mode === "outside" ? "../other.txt" : mode === "dot-env" ? ".env" : "notes.txt";
  const args = name === "read" ? { path } : {
    command: "printf '%s' approved-test > command-ran.txt; printf '%s' \"${OPENAI_API_KEY-}approved-test\"",
  };
  return sse([
    chunk({ tool_calls: [{ index: 0, id: "call_1", function: { name, arguments: JSON.stringify(args) } }] }),
    chunk({}, "tool_calls"),
  ]);
}

function anthropicRequest(request) {
  assert.match(request.system, /read-only.*interactive terminal.*without --no-shell.*requires approval/);
  const last = request.messages.at(-1);
  const initial = typeof last.content === "string";
  const message = {
    id: "msg_test", type: "message", role: "assistant", content: [], model: request.model,
    stop_reason: null, stop_sequence: null, usage: { input_tokens: 3, output_tokens: 0 },
  };
  const events = [{ type: "message_start", message }];
  function addBlock(index, block, delta) {
    events.push(
      { type: "content_block_start", index, content_block: block },
      { type: "content_block_delta", index, delta },
      { type: "content_block_stop", index },
    );
  }

  if (initial) {
    for (const [index, name] of ["read", "stat"].entries()) {
      addBlock(index, { type: "tool_use", id: "tool_" + index, name, input: {} },
        { type: "input_json_delta", partial_json: '{"path":"notes.txt"}' });
    }
  } else {
    assert.equal(last.role, "user");
    assert.deepEqual(last.content.map((entry) => entry.tool_use_id), ["tool_0", "tool_1"]);
    assert.match(last.content[0].content, /CLI smoke fixture/);
    assert.match(last.content[1].content, /type: file/);
    addBlock(0, { type: "text", text: "" }, { type: "text_delta", text: "Anthropic tools completed." });
  }
  events.push(
    { type: "message_delta", delta: { stop_reason: initial ? "tool_use" : "end_turn" }, usage: { output_tokens: 4 } },
    { type: "message_stop" },
  );
  return sse(events, true);
}

globalThis.fetch = async (url, options) => {
  if (process.env.JARVIS_TEST_MODE === "key-file") {
    assert.equal(new Headers(options.headers).get("authorization"), "Bearer test-key-from-file");
  }
  const request = JSON.parse(options.body);
  return String(url).endsWith("/v1/messages") ? anthropicRequest(request) : openAIRequest(String(url), request);
};

if (["approve", "decline", "read-only"].includes(process.env.JARVIS_TEST_MODE)) {
  Object.defineProperty(process.stdin, "isTTY", { value: true });
  Object.defineProperty(process.stderr, "isTTY", { value: true });
}
