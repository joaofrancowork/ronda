import {
  draftByRules,
  type Omission,
  type Rejection,
  review,
  type Statement,
} from "../domain/handover.ts";
import {
  type PatientRecord,
  type Shift,
  shiftAt,
  type Task,
  type WardEvent,
} from "../domain/record.ts";
import type { Vitals } from "../domain/score.ts";
import type { Queryable } from "./database.ts";
import type { Drafter } from "./drafter.ts";
import { Problem } from "./problem.ts";

export interface Handover {
  id: string;
  version: number;
  draftedBy: "rules" | "claude";
  statements: Statement[];
  missing: Omission[];
  /** Something was recorded after this was written. */
  outdated: boolean;
  signedBy: string | null;
  acceptedBy: string | null;
}
export interface Patient {
  id: string;
  bed: number;
  name: string;
  age: number;
  reason: string;
  allergies: string[];
  events: WardEvent[];
  tasks: Task[];
  handover: Handover | null;
}
export interface Ward {
  id: string;
  name: string;
  timeZone: string;
  now: string;
  onDuty: Shift;
  me: { id: string; name: string; shift: Shift };
  patients: Patient[];
}

/** One query per table, joined here. Row level security already limits each one to the ward. */
export async function readWard(tx: Queryable, now: string): Promise<Ward> {
  const [wards, me, patients, events, tasks, handovers] = [
    await tx.query<Pick<Ward, "id" | "name" | "timeZone">>(
      `select id, name, time_zone as "timeZone" from wards order by name limit 1`,
    ),
    await tx.query<Ward["me"]>(`select id, name, shift from staff where id = current_staff()`),
    await tx.query<Omit<Patient, "events" | "tasks" | "handover">>(
      `select id, bed, name, age, reason, allergies from patients order by bed`,
    ),
    await tx.query<WardEvent & { patientId: string }>(
      `select e.id::int, e.patient_id as "patientId", e.kind, ${iso("e.at")} as at,
              s.name as by, e.details, e.important
         from events e join staff s on s.id = e.recorded_by order by e.at, e.id`,
    ),
    await tx.query<Task & { patientId: string }>(
      `select t.id::int, t.patient_id as "patientId", t.kind, t.title,
              ${iso("t.due_at")} as "dueAt", e.id::int as "doneEvent"
         from tasks t left join events e on e.task_id = t.id order by t.due_at, t.id`,
    ),
    await tx.query<Omit<Handover, "missing" | "outdated"> & { patientId: string; last: number }>(
      `select distinct on (h.patient_id) h.id, h.patient_id as "patientId", h.version,
              h.drafted_by as "draftedBy", h.statements, h.last_event_id::int as last,
              s.name as "signedBy", a.name as "acceptedBy"
         from handovers h left join staff s on s.id = h.signed_by
                          left join staff a on a.id = h.accepted_by
        where h.replaced_at is null
        order by h.patient_id, h.accepted_at desc nulls first`,
    ),
  ];
  const ward = wards.rows[0];
  const person = me.rows[0];
  if (!ward || !person) throw new Problem(403, "no-ward", "You are not assigned to a ward.");

  const mine = <T extends { patientId: string }>(rows: T[], id: string) =>
    rows.filter((row) => row.patientId === id);
  return {
    ...ward,
    now,
    onDuty: shiftAt(now, ward.timeZone),
    me: person,
    patients: patients.rows.map((patient) => {
      const own = { events: mine(events.rows, patient.id), tasks: mine(tasks.rows, patient.id) };
      const found = mine(handovers.rows, patient.id)[0];
      const record = { ...patient, ...own, now, timeZone: ward.timeZone };
      return { ...patient, ...own, handover: found ? withReview(found, record) : null };
    }),
  };
}

function withReview(
  found: Omit<Handover, "missing" | "outdated"> & { last: number },
  record: PatientRecord,
): Handover {
  const { last, ...handover } = found;
  const newest = Math.max(...record.events.map((event) => event.id));
  return {
    ...handover,
    missing: review(handover.statements, record).missing,
    outdated: newest > last,
  };
}

/** Milliseconds in UTC, whatever the server's own time zone and driver think. */
const iso = (column: string) =>
  `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

async function readPatient(tx: Queryable, id: string, now: string) {
  const ward = await readWard(tx, now);
  const patient = ward.patients.find((candidate) => candidate.id === id);
  // Someone on another ward gets the same answer as someone who made the address up.
  if (!patient) throw new Problem(404, "patient-not-found", "There is no such patient here.");
  return { ward, patient, record: { ...patient, now, timeZone: ward.timeZone } };
}

/** The people arriving read and accept. They cannot write or sign for the people leaving. */
function mustBeOnDuty({ me, onDuty }: Ward) {
  if (me.shift !== onDuty) {
    throw new Problem(403, "not-on-duty", `The ${onDuty} nurse writes and signs this handover.`);
  }
}

export async function recordVitals(tx: Queryable, id: string, vitals: Vitals, now: string) {
  const { ward, patient } = await readPatient(tx, id, now);
  await insertEvent(tx, ward.id, patient.id, "observation", vitals, now, null);
}

export async function completeTask(tx: Queryable, taskId: number, now: string) {
  const { rows } = await tx.query<{
    wardId: string;
    patientId: string;
    kind: string;
    title: string;
  }>(
    `select ward_id as "wardId", patient_id as "patientId", kind, title from tasks where id = $1`,
    [taskId],
  );
  const task = rows[0];
  if (!task) throw new Problem(404, "task-not-found", "There is no such task here.");
  const details = { text: task.title };
  await insertEvent(tx, task.wardId, task.patientId, task.kind, details, now, taskId);
}

function insertEvent(
  tx: Queryable,
  wardId: string,
  patientId: string,
  kind: string,
  details: object,
  at: string,
  taskId: number | null,
) {
  return tx.query(
    `insert into events (ward_id, patient_id, kind, at, recorded_by, details, task_id)
     values ($1, $2, $3, $4, current_staff(), $5, $6)`,
    [wardId, patientId, kind, at, JSON.stringify(details), taskId],
  );
}

/** What a draft is written from. Asks who is on duty first, so nobody pays for a draft they cannot keep. */
export async function recordForDraft(tx: Queryable, id: string, now: string) {
  const { ward, record } = await readPatient(tx, id, now);
  mustBeOnDuty(ward);
  return record;
}

export interface Draft {
  statements: Statement[];
  rejected: Rejection[];
  draftedBy: Handover["draftedBy"];
}

/** Runs outside a transaction, because a model can take a while and locks should not. */
export async function writeDraft(record: PatientRecord, drafter: Drafter | null): Promise<Draft> {
  if (drafter) {
    try {
      const { accepted, rejected } = review(await drafter(record), record);
      if (accepted.length) return { statements: accepted, rejected, draftedBy: "claude" };
    } catch (error) {
      console.error("Claude could not draft, using rules instead.", error);
    }
  }
  return { statements: draftByRules(record), rejected: [], draftedBy: "rules" };
}

export async function saveDraft(tx: Queryable, id: string, draft: Draft, record: PatientRecord) {
  const { ward, patient } = await readPatient(tx, id, record.now);
  mustBeOnDuty(ward);
  if (patient.handover?.signedBy && !patient.handover.acceptedBy && !patient.handover.outdated) {
    throw new Problem(409, "already-signed", "This handover is already signed.");
  }
  // A signed handover that went out of date stays in the record. The new one takes its place.
  await tx.query(`delete from handovers where patient_id = $1 and signed_at is null`, [id]);
  await tx.query(
    `update handovers set replaced_at = $2
      where patient_id = $1 and accepted_at is null and replaced_at is null`,
    [id, record.now],
  );
  await tx.query(
    `insert into handovers (ward_id, patient_id, drafted_by, statements, last_event_id)
     values ($1, $2, $3, $4, $5)`,
    [
      ward.id,
      id,
      draft.draftedBy,
      JSON.stringify(draft.statements),
      Math.max(...record.events.map((event) => event.id)),
    ],
  );
}

async function openHandover(tx: Queryable, id: string, version: number, now: string) {
  const { rows } = await tx.query<{ patientId: string; version: number }>(
    `select patient_id as "patientId", version from handovers where id = $1 for update`,
    [id],
  );
  const row = rows[0];
  if (!row) throw new Problem(404, "handover-not-found", "There is no such handover here.");
  if (row.version !== version) {
    throw new Problem(409, "changed-meanwhile", "Someone changed this handover. Read it again.");
  }
  const { ward, patient, record } = await readPatient(tx, row.patientId, now);
  if (patient.handover?.outdated) {
    throw new Problem(409, "record-changed", "Something new was recorded. Write a new draft.");
  }
  return { ward, patient, record };
}

export async function editHandover(
  tx: Queryable,
  id: string,
  version: number,
  statements: Statement[],
  now: string,
) {
  const { ward, record } = await openHandover(tx, id, version, now);
  mustBeOnDuty(ward);
  const [problem] = review(statements, record).rejected;
  if (problem) throw new Problem(422, "not-in-record", `“${problem.text}” ${problem.reason}`);
  await tx.query(`update handovers set statements = $2 where id = $1`, [
    id,
    JSON.stringify(statements),
  ]);
}

export async function signHandover(tx: Queryable, id: string, version: number, now: string) {
  const { ward, patient } = await openHandover(tx, id, version, now);
  mustBeOnDuty(ward);
  const missing = patient.handover?.missing ?? [];
  if (missing.length) {
    const list = missing.map((fact) => fact.text).join("; ");
    throw new Problem(422, "incomplete", `Still missing: ${list}.`);
  }
  await tx.query(`update handovers set signed_by = current_staff(), signed_at = $2 where id = $1`, [
    id,
    now,
  ]);
}

export async function acceptHandover(tx: Queryable, id: string, version: number, now: string) {
  await openHandover(tx, id, version, now);
  await tx.query(
    `update handovers set accepted_by = current_staff(), accepted_at = $2 where id = $1`,
    [id, now],
  );
}
