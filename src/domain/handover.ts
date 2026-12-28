import {
  type Citation,
  clock,
  drivers,
  evidence,
  isLate,
  observations,
  type PatientRecord,
} from "./record.ts";
import { score, URGENT } from "./score.ts";

export interface Statement {
  text: string;
  cites: Citation[];
}
export interface Rejection extends Statement {
  reason: string;
}
export interface Omission {
  cite: Citation;
  text: string;
}
export interface Review {
  accepted: Statement[];
  rejected: Rejection[];
  missing: Omission[];
}

/**
 * Holds a draft to the record, whoever wrote it: rules, a model or a tired person at 19:50.
 *
 * A statement needs at least one real citation, and every number in it has to appear in what it
 * cites. A handover also fails by silence, so the facts that must not be lost are looked for too.
 */
export function review(statements: Statement[], record: PatientRecord): Review {
  const known = evidence(record);
  const accepted: Statement[] = [];
  const rejected: Rejection[] = [];
  for (const statement of statements) {
    const reason = problemWith(statement, known);
    if (reason) rejected.push({ ...statement, reason });
    else accepted.push(statement);
  }
  const mentioned = new Set(accepted.flatMap((statement) => statement.cites));
  return {
    accepted,
    rejected,
    missing: mustMention(record).filter(({ cite }) => !mentioned.has(cite)),
  };
}

function problemWith(statement: Statement, known: Map<Citation, string>): string | null {
  if (statement.text.trim() === "") return "It is empty.";
  if (statement.cites.length === 0) return "It does not say where it comes from.";
  const unknown = statement.cites.find((cite) => !known.has(cite));
  if (unknown) return "It points at something that is not in the record.";
  const available = new Set(statement.cites.flatMap((cite) => numbersIn(known.get(cite) ?? "")));
  const invented = numbersIn(statement.text).find((number) => !available.has(number));
  return invented ? `${invented} is not in the part of the record it points at.` : null;
}

/** Times stay whole, so 18:30 never passes because an 18 and a 30 are somewhere in the text. */
const numbersIn = (text: string) => text.match(/\d+(?:[.:]\d+)*/g) ?? [];

/** The facts a handover may not leave out. */
export function mustMention(record: PatientRecord): Omission[] {
  const time = (at: string) => clock(at, record.timeZone);
  const facts: Omission[] = [];
  const admission = record.events.find((event) => event.kind === "admission");
  if (admission && record.allergies.length > 0) {
    facts.push({ cite: `e${admission.id}`, text: `Allergic to ${record.allergies.join(" and ")}` });
  }
  const latest = observations(record).at(-1);
  if (latest && score(latest.details) >= URGENT) {
    const text = `Early warning score ${score(latest.details)} at ${time(latest.at)}`;
    facts.push({ cite: `e${latest.id}`, text });
  }
  for (const event of record.events) {
    if (event.important && event.kind === "note") {
      facts.push({ cite: `e${event.id}`, text: event.details.text });
    }
  }
  for (const task of record.tasks) {
    if (isLate(task, record.now)) {
      facts.push({ cite: `t${task.id}`, text: `${task.title}, due ${time(task.dueAt)}` });
    }
  }
  return facts;
}

/** A plain draft written by rules. It is the demo's drafter and the fallback when Claude fails. */
export function draftByRules(record: PatientRecord): Statement[] {
  const time = (at: string) => clock(at, record.timeZone);
  const draft: Statement[] = [];
  const say = (text: string, ...cites: Citation[]) => draft.push({ text, cites });

  const admission = record.events.find((event) => event.kind === "admission");
  if (admission) {
    const { text } = admission.details;
    const allergies = record.allergies.length
      ? ` Allergic to ${record.allergies.join(" and ")}.`
      : "";
    say(`${text}.${allergies}`, `e${admission.id}`);
  }

  const readings = observations(record);
  const first = readings[0];
  const last = readings.at(-1);
  if (first && last) {
    const [before, now] = [score(first.details), score(last.details)];
    if (Math.abs(now - before) >= 2) {
      const causes = now > before ? drivers(last.details) : [];
      const why = causes.length ? `, because of ${joined(causes)}` : "";
      say(
        `The early warning score went from ${before} at ${time(first.at)} to ${now} at ${time(last.at)}${why}.`,
        `e${first.id}`,
        `e${last.id}`,
      );
    } else {
      say(`Steady. The last score was ${now}, at ${time(last.at)}.`, `e${last.id}`);
    }
  }

  const doses = record.events.filter((event) => event.kind === "medication");
  if (doses.length) {
    const list = doses.map((dose) => `${dose.details.text} at ${time(dose.at)}`);
    say(`Had ${joined(list)}.`, ...doses.map((dose): Citation => `e${dose.id}`));
  }
  for (const event of record.events) {
    if (event.kind === "note" && event.important) say(`${event.details.text}.`, `e${event.id}`);
  }
  const open = record.tasks.filter((task) => task.doneEvent === null);
  const late = open.filter((task) => isLate(task, record.now));
  const next = open.filter((task) => !late.includes(task));
  for (const task of late) {
    say(`Late: ${lower(task.title)}, due at ${time(task.dueAt)}.`, `t${task.id}`);
  }
  if (next.length) {
    const list = next.map((task) => `${lower(task.title)} at ${time(task.dueAt)}`);
    say(`Tonight: ${joined(list)}.`, ...next.map((task): Citation => `t${task.id}`));
  }
  return draft;
}

const joined = (items: string[]) => new Intl.ListFormat("en-GB").format(items);
const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
