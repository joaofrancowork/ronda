import { observations, type PatientRecord } from "../domain/record.ts";
import { type Measure, type Vitals as Reading, scoreParts } from "../domain/score.ts";

const MEASURES: {
  name: Exclude<keyof Reading, "alert" | "onOxygen">;
  part: Measure;
  label: string;
  unit: string;
}[] = [
  { name: "oxygen", part: "oxygen", label: "Oxygen", unit: "%" },
  { name: "breaths", part: "breathing", label: "Breaths", unit: "/min" },
  { name: "pulse", part: "pulse", label: "Pulse", unit: "/min" },
  { name: "systolic", part: "blood pressure", label: "Pressure", unit: "" },
  { name: "temperature", part: "temperature", label: "Temp.", unit: "°C" },
];

/** The latest measurements, each with its day behind it and coloured by the points it scores. */
export function Vitals({ events }: Pick<PatientRecord, "events">) {
  const readings = observations({ events }).map(({ details }) => details);
  const last = readings.at(-1);
  if (!last) return null;
  const parts = scoreParts(last);
  return (
    <dl className="latest" aria-label="Latest vital signs">
      {MEASURES.map(({ name, part, label, unit }) => (
        <div key={name} data-points={Math.min(parts[part], 3)}>
          <dt>{label}</dt>
          <dd>
            {last[name]}
            <small>{unit}</small>
          </dd>
          <dd aria-hidden="true">
            <Trend values={readings.map((reading) => reading[name])} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Trend({ values }: { values: number[] }) {
  const low = Math.min(...values);
  const span = Math.max(...values) - low || 1;
  const points = values.map(
    (value, index) =>
      `${(index / Math.max(values.length - 1, 1)) * 60},${17 - ((value - low) / span) * 14}`,
  );
  return (
    <svg viewBox="0 0 60 20" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={points.join(" ")} />
    </svg>
  );
}
