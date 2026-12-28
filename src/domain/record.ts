import { score, scoreParts, type Vitals } from "./score.ts";

interface Base {
  id: number;
  at: string;
  by: string;
  important: boolean;
}
export type WardEvent = Base &
  (
    | { kind: "admission"; details: { text: string } }
    | { kind: "observation"; details: Vitals }
    | { kind: "medication"; details: { text: string } }
    | { kind: "care"; details: { text: string } }
    | { kind: "note"; details: { text: string } }
  );

export interface Task {
  id: number;
  kind: "medication" | "care";
  title: string;
  dueAt: string;
  doneEvent: number | null;
}

/** Everything a handover may talk about, and nothing else. */
export interface PatientRecord {
  bed: number;
  allergies: string[];
  events: WardEvent[];
  tasks: Task[];
  now: string;
  timeZone: string;
}

/** A pointer into the record: `e12` is event 12 and `t3` is task 3. */
export type Citation = `e${number}` | `t${number}`;

export const clock = (at: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone }).format(
    new Date(at),
  );

export type Shift = "day" | "night";

/** Shifts change at eight. Whoever is on duty writes the handover, and the next shift accepts it. */
export function shiftAt(at: string, timeZone: string): Shift {
  const hour = Number(clock(at, timeZone).slice(0, 2));
  return hour >= 8 && hour < 20 ? "day" : "night";
}

export const observations = (record: Pick<PatientRecord, "events">) =>
  record.events.filter((event) => event.kind === "observation");

export const isLate = (task: Task, now: string) =>
  task.doneEvent === null && Date.parse(task.dueAt) < Date.parse(now);

/** The text a citation stands for. It is both what Claude reads and what its claims are held to. */
export function evidence(record: PatientRecord): Map<Citation, string> {
  const time = (at: string) => clock(at, record.timeZone);
  const entries = new Map<Citation, string>();
  for (const event of record.events) {
    entries.set(`e${event.id}`, `${time(event.at)} ${describe(event, record.allergies)}`);
  }
  for (const task of record.tasks) {
    const late = isLate(task, record.now) ? ", late" : "";
    if (task.doneEvent === null) {
      entries.set(`t${task.id}`, `${task.title}, due ${time(task.dueAt)}${late}`);
    }
  }
  return entries;
}

function describe(event: WardEvent, allergies: string[]): string {
  if (event.kind === "observation") {
    const v = event.details;
    return (
      `early warning score ${score(v)}, ${v.breaths} breaths a minute, oxygen ${v.oxygen}%` +
      `${v.onOxygen ? " with extra oxygen" : ""}, blood pressure ${v.systolic}, pulse ${v.pulse}, ` +
      `${v.temperature} °C, ${v.alert ? "alert" : "not fully alert"}`
    );
  }
  if (event.kind === "admission") {
    const list = allergies.length ? `allergic to ${allergies.join(" and ")}` : "no known allergies";
    return `${event.details.text}, ${list}`;
  }
  return event.details.text;
}

/** What pushed the score up, worst first. */
export const drivers = (vitals: Vitals) =>
  Object.entries(scoreParts(vitals))
    .filter(([, part]) => part >= 2)
    .sort(([, a], [, b]) => b - a)
    .map(([measure]) => measure);
