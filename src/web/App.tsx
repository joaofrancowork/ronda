import { useMemo, useRef, useState } from "react";
import { STAFF } from "../demo/seed.ts";
import type { PatientRecord } from "../domain/record.ts";
import type { Ward } from "../server/ward.ts";
import { isDemo } from "./api.ts";
import { Board } from "./Board.tsx";
import { Tasks, VitalSigns } from "./Care.tsx";
import { Handover } from "./Handover.tsx";
import { type Run, useWard } from "./useWard.ts";

const PEOPLE = [
  { id: STAFF.marta, name: "Marta", shift: "day" },
  { id: STAFF.tiago, name: "Tiago", shift: "night" },
];

export function App() {
  const [person, setPerson] = useState<string>(STAFF.marta);
  const { ward, notice, busy, run } = useWard(person);

  if (!ward) {
    return (
      <main className="opening" aria-live="polite">
        <p>{notice ? notice.text : "Opening the ward…"}</p>
      </main>
    );
  }
  return (
    <div className="app" data-shift={ward.me.shift}>
      <header>
        <p className="brand">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="11" />
            <path d="M12 4a8 8 0 0 1 0 16z" />
          </svg>
          Ronda
        </p>
        {isDemo && (
          <fieldset>
            <legend>You are</legend>
            {PEOPLE.map(({ id, name, shift }) => (
              <button
                type="button"
                key={id}
                aria-pressed={ward.me.id === id}
                onClick={() => setPerson(id)}
              >
                {name}, {shift} nurse
              </button>
            ))}
          </fieldset>
        )}
      </header>
      <Desk ward={ward} busy={busy} run={run} />
      <p className="notice" role="status" data-tone={notice?.tone}>
        {notice?.text}
      </p>
      <footer className="about">
        <p>
          The ward, the patients and the day are invented. Ronda is a portfolio project and not a
          medical device. <a href="https://github.com/joaofrancowork/ronda">Source code</a>
        </p>
      </footer>
    </div>
  );
}

function Desk({ ward, busy, run }: { ward: Ward; busy: boolean; run: Run }) {
  const [selected, setSelected] = useState(() => mostWorrying(ward));
  const [open, setOpen] = useState<number | null>(1);
  const panel = useRef<HTMLElement>(null);
  const patient = ward.patients.find(({ id }) => id === selected) ?? ward.patients[0];

  const statement = open === null ? undefined : patient?.handover?.statements[open];
  const cited = useMemo(() => new Set(statement?.cites), [statement]);
  if (!patient) return <main className="opening">There is nobody on this ward.</main>;

  const record: PatientRecord = { ...patient, now: ward.now, timeZone: ward.timeZone };
  const night = ward.me.shift === "night";
  const ready = ward.patients.filter(({ handover }) =>
    night ? handover?.acceptedBy : handover?.signedBy && !handover.outdated,
  ).length;

  return (
    <main>
      <div className="title">
        <h1>
          {ready} of {ward.patients.length} handovers {night ? "accepted" : "signed"}
        </h1>
        <p>{timeLeft(ward)}</p>
      </div>
      <Board
        ward={ward}
        selected={patient.id}
        cited={cited}
        onSelect={(id) => {
          setSelected(id);
          setOpen(0);
          if (matchMedia("(max-width: 900px)").matches) {
            panel.current?.scrollIntoView({ block: "start" });
          }
        }}
      />
      <article className="patient" ref={panel} key={patient.id}>
        <h2>{patient.name}</h2>
        <p className="facts">
          Bed {patient.bed}, {patient.age} years old, {patient.reason.charAt(0).toLowerCase()}
          {patient.reason.slice(1)}
        </p>
        <Handover
          patient={patient}
          record={record}
          me={ward.me.name}
          waitingFor={ward.me.shift === ward.onDuty ? null : ward.onDuty}
          busy={busy}
          run={run}
          open={open}
          onOpen={setOpen}
        />
        <Tasks patient={patient} ward={ward} busy={busy} run={run} />
        <VitalSigns patient={patient} ward={ward} busy={busy} run={run} />
      </article>
    </main>
  );
}

/** Open on the patient whose handover has the most that must not be lost. */
const mostWorrying = (ward: Ward) =>
  [...ward.patients].sort((a, b) => lateness(b, ward) - lateness(a, ward))[0]?.id ?? "";

const lateness = (patient: Ward["patients"][number], ward: Ward) =>
  patient.events.filter((event) => event.important).length +
  patient.allergies.length +
  patient.tasks.filter((task) => !task.doneEvent && task.dueAt < ward.now).length * 2;

function timeLeft(ward: Ward): string {
  const hour = Number(
    new Date(ward.now).toLocaleTimeString("en-GB", { hour: "2-digit", timeZone: ward.timeZone }),
  );
  const minutes = new Date(ward.now).getUTCMinutes();
  const left = ((hour < 8 ? 8 : hour < 20 ? 20 : 32) - hour) * 60 - minutes;
  const text = left >= 60 ? `${Math.floor(left / 60)} h ${left % 60} min` : `${left} minutes`;
  return `${ward.name} ward, ${text} until the shift changes`;
}
