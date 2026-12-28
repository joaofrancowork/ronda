import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { draftByRules, mustMention, review } from "../src/domain/handover.ts";
import type { PatientRecord } from "../src/domain/record.ts";
import { score, scoreParts, type Vitals } from "../src/domain/score.ts";
import { startWard } from "./harness.ts";

const calm: Vitals = {
  breaths: 16,
  oxygen: 98,
  onOxygen: false,
  systolic: 120,
  pulse: 70,
  alert: true,
  temperature: 36.8,
};

describe("early warning score", () => {
  it("is zero for a healthy person", () => expect(score(calm)).toBe(0));

  // Every edge of every band in the published chart.
  it.each<[keyof ReturnType<typeof scoreParts>, keyof Vitals, [value: number, points: number][]]>([
    [
      "breathing",
      "breaths",
      [
        [8, 3],
        [9, 1],
        [11, 1],
        [12, 0],
        [20, 0],
        [21, 2],
        [24, 2],
        [25, 3],
      ],
    ],
    [
      "oxygen",
      "oxygen",
      [
        [91, 3],
        [92, 2],
        [93, 2],
        [94, 1],
        [95, 1],
        [96, 0],
      ],
    ],
    [
      "blood pressure",
      "systolic",
      [
        [90, 3],
        [91, 2],
        [100, 2],
        [101, 1],
        [110, 1],
        [111, 0],
        [219, 0],
        [220, 3],
      ],
    ],
    [
      "pulse",
      "pulse",
      [
        [40, 3],
        [41, 1],
        [50, 1],
        [51, 0],
        [90, 0],
        [91, 1],
        [110, 1],
        [111, 2],
        [130, 2],
        [131, 3],
      ],
    ],
    [
      "temperature",
      "temperature",
      [
        [35, 3],
        [35.1, 1],
        [36, 1],
        [36.1, 0],
        [38, 0],
        [38.1, 1],
        [39, 1],
        [39.1, 2],
      ],
    ],
  ])("follows the chart for %s", (part, field, cases) => {
    for (const [value, points] of cases) {
      expect([value, scoreParts({ ...calm, [field]: value })[part]]).toEqual([value, points]);
    }
  });

  it("adds two for extra oxygen and three when not alert", () => {
    expect(score({ ...calm, onOxygen: true })).toBe(2);
    expect(score({ ...calm, alert: false })).toBe(3);
  });
});

describe("a handover held to the record", async () => {
  const ward = await startWard();
  const { body } = await ward.send("marta", "GET", "/v1/ward");
  const records: PatientRecord[] = body.patients.map((patient) => ({
    ...patient,
    now: body.now,
    timeZone: body.timeZone,
  }));
  const amelia = records.find((record) => record.bed === 4)!;

  it("accepts the draft written by rules, for every bed, with nothing missing", () => {
    for (const record of records) {
      const result = review(draftByRules(record), record);
      expect([record.bed, result.rejected, result.missing]).toEqual([record.bed, [], []]);
    }
  });

  it("notices any number that was changed", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...records),
        fc.nat(),
        fc.nat(),
        fc.integer({ min: 1, max: 999 }),
        (record, a, b, by) => {
          const draft = draftByRules(record);
          const target = draft[a % draft.length]!;
          const numbers = [...target.text.matchAll(/\d+(?:[.:]\d+)*/g)];
          fc.pre(numbers.length > 0);
          const chosen = numbers[b % numbers.length]!;
          // A number far outside anything a ward writes down.
          const text = target.text.replace(chosen[0], String(10_000 + by));
          const [rejected] = review([{ ...target, text }], record).rejected;
          expect(rejected?.reason).toMatch(/is not in the part of the record/);
        },
      ),
    );
  });

  it("does not take a time apart", () => {
    const cite = mustMention(amelia).find((fact) => fact.text.includes("blood cultures"))!.cite;
    expect(review([{ text: "Cultures due at 18:30.", cites: [cite] }], amelia).rejected).toEqual(
      [],
    );
    expect(
      review([{ text: "Cultures due in 30 minutes.", cites: [cite] }], amelia).rejected,
    ).toHaveLength(1);
  });

  it("rejects a claim without a source, or with an invented one", () => {
    const { rejected } = review(
      [
        { text: "She is fine.", cites: [] },
        { text: "She is fine.", cites: ["e99999"] },
      ],
      amelia,
    );
    expect(rejected).toHaveLength(2);
  });

  it("asks for what was left out", () => {
    expect(review([], amelia).missing.map((fact) => fact.text)).toEqual([
      "Allergic to penicillin",
      "Early warning score 11 at 18:40",
      "Doctor called at 18:45 and is on the way",
      "Take blood cultures, due 18:30",
    ]);
  });
});
