import type { CSSProperties } from "react";
import { clock, isLate, observations } from "../domain/record.ts";
import { score, URGENT } from "../domain/score.ts";
import type { Ward } from "../server/ward.ts";

const SHIFT = 12 * 60;

/** The state of the ward before anyone opens a bed. */
export function Figures({ ward }: { ward: Ward }) {
  const night = ward.me.shift === "night";
  const states = ward.patients.map(({ handover }) => {
    if (night) return handover?.acceptedBy ? "done" : handover?.signedBy ? "part" : "none";
    if (handover?.signedBy && !handover.outdated) return "done";
    return handover ? "part" : "none";
  });
  const ready = states.filter((state) => state === "done").length;
  const urgent = ward.patients.filter((patient) => {
    const last = observations(patient).at(-1);
    return last && score(last.details) >= URGENT;
  });
  const late = ward.patients.flatMap(({ tasks }) => tasks.filter((task) => isLate(task, ward.now)));
  const left = minutesLeft(ward);

  return (
    <div className="figures">
      <div className="progress">
        <h1>
          {ready} of {ward.patients.length} handovers {night ? "accepted" : "signed"}
        </h1>
        <div className="beds" aria-hidden="true">
          {ward.patients.map(({ id }, index) => (
            <i key={id} data-state={states[index]} />
          ))}
        </div>
      </div>
      <dl>
        <div>
          <dt>Shift changes in</dt>
          <dd>{left >= 60 ? `${Math.floor(left / 60)} h ${left % 60} min` : `${left} min`}</dd>
          <dd
            className="shift"
            style={{ "--spent": (SHIFT - left) / SHIFT } as CSSProperties}
            aria-hidden="true"
          />
        </div>
        <div data-tone={urgent.length > 0 ? "alarm" : undefined}>
          <dt>Needs urgent review</dt>
          <dd>{urgent.length}</dd>
          <dd className="detail">
            {urgent.length > 0
              ? urgent.map(({ bed }) => `Bed ${bed}`).join(", ")
              : `Nobody scores ${URGENT} or more`}
          </dd>
        </div>
        <div data-tone={late.length > 0 ? "late" : undefined}>
          <dt>Late</dt>
          <dd>{late.length}</dd>
          <dd className="detail">
            {late[0] ? `Since ${clock(late[0].dueAt, ward.timeZone)}` : "Everything on time"}
          </dd>
        </div>
      </dl>
    </div>
  );
}

function minutesLeft({ now, timeZone }: Ward): number {
  const [hour = 0, minute = 0] = clock(now, timeZone).split(":").map(Number);
  const spent = (hour * 60 + minute - 8 * 60 + 24 * 60) % SHIFT;
  return SHIFT - spent;
}
