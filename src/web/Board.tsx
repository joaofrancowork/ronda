import type { CSSProperties } from "react";
import { type Citation, clock, isLate, observations } from "../domain/record.ts";
import { score, URGENT } from "../domain/score.ts";
import type { Patient, Ward } from "../server/ward.ts";

const HOUR = 3_600_000;
const SPAN = 16;

/** From eleven hours ago to a few hours ahead, on whole hours. */
function timeScale(now: string) {
  const start = Math.floor((Date.parse(now) - 11 * HOUR) / HOUR) * HOUR;
  return {
    at: (time: string | number) => ((new Date(time).getTime() - start) / (SPAN * HOUR)) * 100,
    // The clock covers the hours next to it.
    ticks: Array.from({ length: SPAN / 2 }, (_, i) => start + i * 2 * HOUR).filter(
      (tick) => Math.abs(tick - Date.parse(now)) > 1.5 * HOUR,
    ),
  };
}
type Scale = ReturnType<typeof timeScale>;

interface Props {
  ward: Ward;
  selected: string;
  cited: ReadonlySet<Citation>;
  onSelect(id: string): void;
}

export function Board({ ward, selected, cited, onSelect }: Props) {
  const scale = timeScale(ward.now);
  return (
    <section
      className="board"
      aria-label="Beds"
      style={{ "--now": scale.at(ward.now) } as CSSProperties}
    >
      <div className="hours" aria-hidden="true">
        {scale.ticks.map((tick) => (
          <span key={tick} style={{ left: `${scale.at(tick)}%` }}>
            {new Date(tick).toLocaleTimeString("en-GB", {
              hour: "2-digit",
              timeZone: ward.timeZone,
            })}
          </span>
        ))}
        <strong>{clock(ward.now, ward.timeZone)}</strong>
      </div>
      <ul>
        {ward.patients.map((patient) => (
          <li key={patient.id} data-selected={patient.id === selected}>
            <button
              type="button"
              aria-pressed={patient.id === selected}
              onClick={() => onSelect(patient.id)}
            >
              <span className="bed">{patient.bed}</span>
              <span className="who">
                <strong>{patient.name}</strong>
                <span>{patient.reason}</span>
              </span>
              <Strip patient={patient} ward={ward} scale={scale} cited={cited} />
              <Status patient={patient} />
            </button>
          </li>
        ))}
      </ul>
      <p className="key">
        <span>
          <i className="bar" /> Early warning score, higher is worse
        </span>
        <span>
          <i className="mark" data-kind="medication" /> Medication
        </span>
        <span>
          <i className="mark" data-kind="care" /> Care
        </span>
        <span>
          <i className="mark" data-kind="note" /> Note
        </span>
        <span>
          <i className="mark" data-kind="medication" data-open="true" /> Still to do
        </span>
        <span>
          <i className="mark" data-kind="care" data-late="true" /> Late
        </span>
      </p>
    </section>
  );
}

function Status({ patient: { handover } }: { patient: Patient }) {
  const [state, text] = !handover
    ? ["none", "Not started"]
    : handover.outdated
      ? ["late", "Out of date"]
      : handover.acceptedBy
        ? ["accepted", "Accepted"]
        : handover.signedBy
          ? ["signed", "Signed"]
          : handover.missing.length
            ? ["late", "Incomplete"]
            : ["draft", "Draft"];
  return (
    <span className="status" data-state={state}>
      {text}
    </span>
  );
}

interface StripProps {
  patient: Patient;
  ward: Ward;
  scale: Scale;
  cited: ReadonlySet<Citation>;
}

/** One patient's day. Pieces of it light up when the sentence being read cites them. */
function Strip({ patient, ward, scale, cited }: StripProps) {
  const readings = observations(patient);
  const open = patient.tasks.filter((task) => task.doneEvent === null);
  const latest = readings.at(-1);
  const late = open.filter((task) => isLate(task, ward.now)).length;
  return (
    <span className="strip">
      <span className="sr-only">
        {latest && `Early warning score ${score(latest.details)}. `}
        {late > 0 && `${late} late. `}
      </span>
      {readings.map((reading, index) => {
        const value = score(reading.details);
        const from = scale.at(reading.at);
        const to = scale.at(readings[index + 1]?.at ?? ward.now);
        return (
          <span
            key={reading.id}
            className="reading"
            data-urgent={value >= URGENT}
            data-cited={cited.has(`e${reading.id}`)}
            style={{ left: `${from}%`, width: `${to - from}%`, "--score": value } as CSSProperties}
          >
            <b>{value}</b>
          </span>
        );
      })}
      {patient.events.map((event) =>
        event.kind === "observation" || event.kind === "admission" ? null : (
          <span
            key={event.id}
            className="mark"
            data-kind={event.kind}
            data-cited={cited.has(`e${event.id}`)}
            style={{ left: `${scale.at(event.at)}%` }}
          />
        ),
      )}
      {open.map((task) => (
        <span
          key={task.id}
          className="mark"
          data-kind={task.kind}
          data-open="true"
          data-late={isLate(task, ward.now)}
          data-cited={cited.has(`t${task.id}`)}
          style={{ left: `${scale.at(task.dueAt)}%` }}
        />
      ))}
    </span>
  );
}
