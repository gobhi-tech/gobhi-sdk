import { describe, expect, it } from "vitest";
import { iterateSse } from "./sse.js";

function streamOf(text: string) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(text));
      controller.close();
    },
  });
}

describe("iterateSse", () => {
  it("parses event and json data", async () => {
    const body = streamOf(
      [
        "event: chat",
        'data: {"chat_id":"chat_1"}',
        "",
        "id: 2",
        "event: message.delta",
        'data: {"text":"Hi"}',
        "",
      ].join("\n"),
    );

    const events = [];
    for await (const evt of iterateSse(body)) {
      events.push(evt);
    }

    expect(events).toEqual([
      { event: "chat", data: { chat_id: "chat_1" }, id: undefined },
      { event: "message.delta", data: { text: "Hi" }, id: 2 },
    ]);
  });
});
