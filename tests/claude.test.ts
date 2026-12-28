import Anthropic from "@anthropic-ai/sdk";
import { expect, it } from "vitest";
import type { PatientRecord } from "../src/domain/record.ts";
import { withClaude } from "../src/server/drafter.ts";

const record: PatientRecord & { name: string } = {
  name: "Amélia Fontes",
  bed: 4,
  allergies: ["penicillin"],
  tasks: [],
  now: "2026-11-19T19:20:00Z",
  timeZone: "UTC",
  events: [
    {
      id: 1,
      kind: "admission",
      at: "2026-11-19T08:00:00Z",
      by: "Marta",
      important: false,
      details: { text: "Pneumonia" },
    },
  ],
};

/** A real SDK client whose requests are answered here, to check what leaves the hospital. */
function answering(stop_reason: string, text: string) {
  const sent: string[] = [];
  const client = new Anthropic({
    apiKey: "test",
    fetch: async (_url, init) => {
      sent.push(String(init?.body));
      return Response.json({
        id: "msg_1",
        type: "message",
        role: "assistant",
        model: "claude-opus-5-6",
        stop_reason,
        stop_sequence: null,
        content: [{ type: "text", text }],
        usage: { input_tokens: 1, output_tokens: 1 },
      });
    },
  });
  return { draft: withClaude(client), sent };
}

it("sends the evidence and not the name", async () => {
  const answer = { statements: [{ text: "Allergic to penicillin.", cites: ["e1"] }] };
  const { draft, sent } = answering("end_turn", JSON.stringify(answer));
  expect(await draft(record)).toEqual(answer.statements);
  expect(sent[0]).toContain("allergic to penicillin");
  expect(sent[0]).not.toContain("Amélia");
});

it("treats a refusal as a failure, so the rules take over", async () => {
  await expect(answering("refusal", "").draft(record)).rejects.toThrow();
});
