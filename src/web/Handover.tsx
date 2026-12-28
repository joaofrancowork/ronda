import { useState } from "react";
import type { Omission, Statement } from "../domain/handover.ts";
import { evidence, type PatientRecord, type Shift } from "../domain/record.ts";
import type { Handover as HandoverData, Patient } from "../server/ward.ts";
import { api } from "./api.ts";
import type { Run } from "./useWard.ts";

interface Props {
  patient: Patient;
  record: PatientRecord;
  me: string;
  /** The shift that writes this handover, when it is not yours. */
  waitingFor: Shift | null;
  busy: boolean;
  run: Run;
  open: number | null;
  onOpen(index: number | null): void;
}

export function Handover(props: Props) {
  const { patient, record, me, waitingFor, busy, run, open, onOpen } = props;
  const { handover } = patient;
  const write = (again: boolean) => async () => {
    if (await run(() => api.draft(patient.id), again ? "New draft written." : "Draft written.")) {
      onOpen(0);
    }
  };

  if (!handover && waitingFor) {
    return (
      <section className="handover" aria-label="Handover">
        <p className="lead">The {waitingFor} nurse has not written this handover yet.</p>
      </section>
    );
  }
  if (!handover) {
    return (
      <section className="handover" aria-label="Handover">
        <p className="lead">Nobody has written this handover yet.</p>
        <button type="button" className="primary" disabled={busy} onClick={write(false)}>
          Write a draft
        </button>
      </section>
    );
  }

  const editable = !handover.signedBy && !handover.outdated && !waitingFor;
  const save = (statements: Statement[], done: string) =>
    run(() => api.edit(handover.id, handover.version, statements), done);

  return (
    <section className="handover" aria-label="Handover">
      <ol>
        {handover.statements.map((statement, index) => (
          <Sentence
            // A statement has no identity beyond its place, and editing one replaces it.
            key={`${index}:${statement.text}`}
            statement={statement}
            sources={sourcesOf(statement, record)}
            open={index === open}
            editable={editable}
            busy={busy}
            onToggle={() => onOpen(index === open ? null : index)}
            onSave={(text) =>
              save(
                handover.statements.map((s, i) => (i === index ? { ...s, text } : s)),
                "Sentence changed.",
              )
            }
            onRemove={() =>
              save(
                handover.statements.filter((_, i) => i !== index),
                "Sentence removed.",
              )
            }
          />
        ))}
      </ol>
      {!waitingFor && !handover.outdated && handover.missing.length > 0 && (
        <Missing
          facts={handover.missing}
          busy={busy}
          onAdd={(fact) =>
            save(
              [...handover.statements, { text: `${fact.text}.`, cites: [fact.cite] }],
              "Sentence added.",
            )
          }
        />
      )}
      <Signature {...{ handover, me, waitingFor, busy, run }} onRewrite={write(true)} />
    </section>
  );
}

const sourcesOf = (statement: Statement, record: PatientRecord) => {
  const known = evidence(record);
  return statement.cites.flatMap((cite) => known.get(cite) ?? []);
};

interface SentenceProps {
  statement: Statement;
  sources: string[];
  open: boolean;
  editable: boolean;
  busy: boolean;
  onToggle(): void;
  onSave(text: string): Promise<boolean>;
  onRemove(): void;
}

function Sentence(props: SentenceProps) {
  const { statement, sources, open, editable, busy, onToggle, onSave, onRemove } = props;
  const [draft, setDraft] = useState<string | null>(null);

  if (draft !== null) {
    return (
      <li data-open="true">
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (await onSave(draft)) setDraft(null);
          }}
        >
          <label>
            <span className="sr-only">Sentence</span>
            <textarea
              // biome-ignore lint/a11y/noAutofocus: the person has just asked to edit this text
              autoFocus
              rows={3}
              maxLength={400}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
          </label>
          <Sources sources={sources} />
          <button type="submit" disabled={busy || !draft.trim()}>
            Save sentence
          </button>
          <button type="button" onClick={() => setDraft(null)}>
            Cancel
          </button>
        </form>
      </li>
    );
  }
  return (
    <li data-open={open}>
      <button type="button" className="sentence" aria-expanded={open} onClick={onToggle}>
        {statement.text}
        <span className="count" aria-hidden="true">
          {sources.length}
        </span>
      </button>
      {open && (
        <div className="origin">
          <Sources sources={sources} />
          {editable && (
            <>
              <button type="button" onClick={() => setDraft(statement.text)}>
                Edit
              </button>
              <button type="button" disabled={busy} onClick={onRemove}>
                Remove
              </button>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function Sources({ sources }: { sources: string[] }) {
  return (
    <div className="sources">
      <p>From the record</p>
      <ul>
        {sources.map((source) => (
          <li key={source}>{source}</li>
        ))}
      </ul>
    </div>
  );
}

interface MissingProps {
  facts: Omission[];
  busy: boolean;
  onAdd(fact: Omission): void;
}

function Missing({ facts, busy, onAdd }: MissingProps) {
  return (
    <div className="missing" role="status">
      <h3>Left out</h3>
      <ul>
        {facts.map((fact) => (
          <li key={fact.cite}>
            <span>{fact.text}</span>
            <button type="button" disabled={busy} onClick={() => onAdd(fact)}>
              Add<span className="sr-only"> {fact.text}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface SignatureProps {
  handover: HandoverData;
  me: string;
  waitingFor: Shift | null;
  busy: boolean;
  run: Run;
  onRewrite(): void;
}

function Signature({ handover, me, waitingFor, busy, run, onRewrite }: SignatureProps) {
  const { id, version, signedBy, acceptedBy, outdated, missing, draftedBy } = handover;
  const byline = signedBy
    ? `Signed by ${signedBy === me ? "you" : signedBy}${acceptedBy ? `, accepted by ${acceptedBy === me ? "you" : acceptedBy}` : ""}.`
    : draftedBy === "claude"
      ? "Drafted by Claude and checked against the record. Read it before you sign."
      : "Drafted from the record by fixed rules. Read it before you sign.";

  if (waitingFor && (outdated || !signedBy)) {
    return (
      <footer>
        <p>
          {outdated
            ? `Something was recorded after this was written. The ${waitingFor} nurse needs to write it again.`
            : `A draft. You can accept it when the ${waitingFor} nurse has signed it.`}
        </p>
      </footer>
    );
  }
  if (outdated) {
    return (
      <footer>
        <p>Something was recorded after this was written.</p>
        <button type="button" className="primary" disabled={busy} onClick={onRewrite}>
          Write a new draft
        </button>
      </footer>
    );
  }
  return (
    <footer>
      <p>{byline}</p>
      {!signedBy && (
        <button
          type="button"
          className="primary"
          disabled={busy || missing.length > 0}
          onClick={() => run(() => api.sign(id, version), "Handover signed.")}
        >
          Sign handover
        </button>
      )}
      {signedBy && !acceptedBy && signedBy !== me && (
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={() => run(() => api.accept(id, version), "Handover accepted.")}
        >
          Accept handover
        </button>
      )}
    </footer>
  );
}
