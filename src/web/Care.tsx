import { type FormEvent, useState } from "react";
import { clock, isLate, observations } from "../domain/record.ts";
import type { Vitals } from "../domain/score.ts";
import type { Patient, Ward } from "../server/ward.ts";
import { api } from "./api.ts";
import type { Run } from "./useWard.ts";

interface Props {
  patient: Patient;
  ward: Ward;
  busy: boolean;
  run: Run;
}

export function Tasks({ patient, ward, busy, run }: Props) {
  const open = patient.tasks.filter((task) => task.doneEvent === null);
  if (open.length === 0) return null;
  return (
    <section className="tasks">
      <h3>Still to do</h3>
      <ul>
        {open.map((task) => (
          <li key={task.id} data-late={isLate(task, ward.now)}>
            <span>
              {task.title}
              <small>
                {isLate(task, ward.now) ? "Late, due " : "Due "}
                {clock(task.dueAt, ward.timeZone)}
              </small>
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={() => run(() => api.complete(task.id), `${task.title}: recorded.`)}
            >
              Done<span className="sr-only">: {task.title}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const FIELDS: {
  name: Exclude<keyof Vitals, "alert" | "onOxygen">;
  label: string;
  unit: string;
  min: number;
  max: number;
  step?: number;
}[] = [
  { name: "breaths", label: "Breaths", unit: "a minute", min: 1, max: 80 },
  { name: "oxygen", label: "Oxygen", unit: "%", min: 50, max: 100 },
  { name: "systolic", label: "Blood pressure", unit: "systolic", min: 40, max: 300 },
  { name: "pulse", label: "Pulse", unit: "a minute", min: 20, max: 250 },
  { name: "temperature", label: "Temperature", unit: "°C", min: 25, max: 45, step: 0.1 },
];

export function VitalSigns({ patient, busy, run }: Props) {
  const [open, setOpen] = useState(false);
  const last = observations(patient).at(-1)?.details;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const number = (name: string) => Number(form.get(name));
    const vitals: Vitals = {
      breaths: number("breaths"),
      oxygen: number("oxygen"),
      systolic: number("systolic"),
      pulse: number("pulse"),
      temperature: number("temperature"),
      alert: form.has("alert"),
      onOxygen: form.has("onOxygen"),
    };
    if (await run(() => api.record(patient.id, vitals), "Vital signs recorded.")) setOpen(false);
  };

  if (!open) {
    return (
      <button type="button" className="plain" onClick={() => setOpen(true)}>
        Record vital signs
      </button>
    );
  }
  return (
    <form className="vitals" onSubmit={submit}>
      <h3>Vital signs now</h3>
      <div>
        {FIELDS.map(({ name, label, unit, min, max, step }) => (
          <label key={name}>
            {label} <small>{unit}</small>
            <input
              type="number"
              inputMode="decimal"
              required
              name={name}
              min={min}
              max={max}
              step={step ?? 1}
              placeholder={last && String(last[name])}
            />
          </label>
        ))}
      </div>
      <label className="check">
        <input type="checkbox" name="alert" defaultChecked /> Alert
      </label>
      <label className="check">
        <input type="checkbox" name="onOxygen" /> On extra oxygen
      </label>
      <p>
        <button type="submit" className="primary" disabled={busy}>
          Record
        </button>
        <button type="button" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </p>
    </form>
  );
}
