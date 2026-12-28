import type { Vitals } from "../domain/score.ts";
import type { Database } from "../server/database.ts";

/** An invented ward on an invented day, stopped forty minutes before the shift ends. */
export const DAY = "2026-11-19";
export const NOW = `${DAY}T19:20:00Z`;

export const STAFF = {
  marta: "00000000-0000-4000-8000-000000000001",
  tiago: "00000000-0000-4000-8000-000000000002",
  rita: "00000000-0000-4000-8000-000000000003",
} as const;

type Reading = [
  time: string,
  breaths: number,
  oxygen: number,
  systolic: number,
  pulse: number,
  temperature: number,
  extra?: Partial<Vitals>,
];
interface Bed {
  name: string;
  age: number;
  reason: string;
  allergies?: string[];
  readings: Reading[];
  /** Done tasks become events. The others are still waiting. */
  tasks?: [due: string, kind: "medication" | "care", title: string, doneAt?: string][];
  notes?: [time: string, text: string, important?: boolean][];
}

const MEDICINE: Bed[] = [
  {
    name: "Alberto Seixas",
    age: 71,
    reason: "Heart failure",
    readings: [
      ["08:10", 21, 94, 128, 92, 36.5],
      ["12:20", 20, 95, 124, 88, 36.6],
      ["17:30", 18, 96, 122, 82, 36.4],
    ],
    tasks: [
      ["09:00", "medication", "Furosemide 40 mg", "09:05"],
      ["18:00", "care", "Weigh", "18:10"],
      ["22:00", "medication", "Bisoprolol 2.5 mg"],
    ],
    notes: [["15:00", "Breathing easier when lying down"]],
  },
  {
    name: "Benedita Paz",
    age: 64,
    reason: "Kidney infection",
    readings: [
      ["08:20", 18, 97, 118, 94, 38.4],
      ["13:00", 17, 97, 120, 88, 37.8],
      ["18:00", 16, 98, 121, 80, 37.1],
    ],
    tasks: [
      ["10:00", "medication", "Ceftriaxone 2 g", "10:10"],
      ["21:00", "medication", "Paracetamol 1 g"],
    ],
  },
  {
    name: "Custódio Reis",
    age: 82,
    reason: "Observation after a fall",
    readings: [
      ["08:30", 16, 97, 134, 76, 36.3],
      ["13:10", 16, 97, 130, 78, 36.4],
      ["18:10", 17, 96, 129, 80, 36.5],
    ],
    tasks: [
      ["16:00", "care", "Walk with the physiotherapist", "16:20"],
      ["23:00", "care", "Check pupils"],
    ],
    notes: [["17:40", "Gets up at night without calling, so the bed alarm must stay on", true]],
  },
  {
    name: "Amélia Fontes",
    age: 78,
    reason: "Pneumonia",
    allergies: ["penicillin"],
    readings: [
      ["08:15", 20, 95, 122, 88, 37.8],
      ["11:30", 21, 94, 118, 92, 37.9],
      ["15:10", 22, 93, 112, 98, 38.3],
      ["18:40", 25, 92, 104, 112, 38.8, { onOxygen: true }],
    ],
    tasks: [
      ["09:00", "medication", "Levofloxacin 750 mg", "09:15"],
      ["15:30", "medication", "Paracetamol 1 g", "15:40"],
      ["18:30", "care", "Take blood cultures"],
      ["20:30", "care", "Repeat vital signs"],
    ],
    notes: [["18:45", "Doctor called at 18:45 and is on the way", true]],
  },
  {
    name: "Firmino Alves",
    age: 55,
    reason: "Uncontrolled diabetes",
    readings: [
      ["08:40", 15, 98, 138, 74, 36.6],
      ["13:20", 15, 98, 136, 72, 36.5],
      ["18:20", 14, 98, 132, 70, 36.6],
    ],
    tasks: [
      ["12:00", "medication", "Insulin 6 units", "12:05"],
      ["19:00", "medication", "Insulin 8 units"],
      ["22:00", "care", "Measure blood sugar"],
    ],
  },
  {
    name: "Graça Moura",
    age: 69,
    reason: "COPD flare-up",
    allergies: ["aspirin", "latex"],
    readings: [
      ["08:25", 23, 93, 126, 96, 36.9, { onOxygen: true }],
      ["12:40", 21, 94, 124, 92, 36.8, { onOxygen: true }],
      ["17:50", 19, 95, 125, 86, 36.7],
    ],
    tasks: [
      ["10:30", "medication", "Prednisolone 40 mg", "10:30"],
      ["20:00", "medication", "Salbutamol 5 mg"],
    ],
    notes: [["17:55", "Off extra oxygen since 17:50", true]],
  },
  {
    name: "Horácio Pinto",
    age: 47,
    reason: "Cellulitis of the leg",
    readings: [
      ["09:00", 16, 98, 126, 84, 37.6],
      ["14:00", 16, 98, 124, 80, 37.2],
      ["18:30", 15, 99, 125, 76, 36.9],
    ],
    tasks: [
      ["11:00", "care", "Change the dressing", "11:20"],
      ["23:00", "medication", "Flucloxacillin 1 g"],
    ],
  },
  {
    name: "Ilda Barros",
    age: 90,
    reason: "Dehydration",
    readings: [
      ["08:50", 18, 96, 99, 94, 36.2],
      ["13:30", 17, 96, 108, 88, 36.4],
      ["18:35", 16, 97, 116, 82, 36.5],
    ],
    tasks: [
      ["14:00", "care", "Second bag of fluids", "14:10"],
      ["21:30", "care", "Help to drink"],
    ],
    notes: [["16:30", "Daughter visits tomorrow and wants to talk to the doctor"]],
  },
];

const SURGERY: Bed[] = [
  {
    name: "Jaime Couto",
    age: 38,
    reason: "Appendix removed",
    readings: [
      ["09:00", 17, 97, 122, 86, 37.4],
      ["17:00", 16, 98, 124, 78, 37],
    ],
    tasks: [["20:00", "medication", "Ketorolac 10 mg"]],
  },
  {
    name: "Leonor Dias",
    age: 60,
    reason: "Hip replacement",
    readings: [
      ["09:10", 16, 97, 116, 82, 36.8],
      ["17:10", 16, 96, 114, 84, 36.9],
    ],
    tasks: [
      ["18:00", "care", "Help out of bed", "18:15"],
      ["21:00", "medication", "Enoxaparin 40 mg"],
    ],
  },
  {
    name: "Mário Neto",
    age: 52,
    reason: "Gallbladder removed",
    allergies: ["codeine"],
    readings: [
      ["09:20", 18, 97, 130, 88, 37.1],
      ["17:20", 17, 97, 128, 80, 36.8],
    ],
  },
];

export async function seed(db: Database) {
  await db.transaction(async (tx) => {
    const { rows } = await tx.query<{ id: string }>(
      "insert into wards (name) values ('Medicine'), ('Surgery') returning id",
    );
    const [medicine, surgery] = rows.map((row) => row.id) as [string, string];
    await tx.query(
      `insert into staff (id, name, shift) values
       ($1, 'Marta Vale', 'day'), ($2, 'Tiago Brandão', 'night'), ($3, 'Rita Lopes', 'day')`,
      [STAFF.marta, STAFF.tiago, STAFF.rita],
    );
    await tx.query("insert into ward_staff values ($1, $3), ($1, $4), ($2, $5)", [
      medicine,
      surgery,
      STAFF.marta,
      STAFF.tiago,
      STAFF.rita,
    ]);

    const fill = async (ward: string, nurse: string, beds: Bed[]) => {
      for (const [index, bed] of beds.entries()) {
        const inserted = await tx.query<{ id: string }>(
          `insert into patients (ward_id, bed, name, age, reason, allergies)
           values ($1, $2, $3, $4, $5, $6) returning id`,
          [ward, index + 1, bed.name, bed.age, bed.reason, bed.allergies ?? []],
        );
        const patient = inserted.rows[0]?.id;
        const events: {
          at: string;
          kind: string;
          details: object;
          important?: boolean;
          task?: number;
        }[] = [
          {
            at: "08:00",
            kind: "admission",
            details: { text: `${bed.reason}, ${bed.age} years old` },
          },
        ];
        for (const [at, breaths, oxygen, systolic, pulse, temperature, extra] of bed.readings) {
          const vitals: Vitals = {
            breaths,
            oxygen,
            systolic,
            pulse,
            temperature,
            alert: true,
            onOxygen: false,
            ...extra,
          };
          events.push({ at, kind: "observation", details: vitals });
        }
        for (const [at, text, important = false] of bed.notes ?? []) {
          events.push({ at, kind: "note", details: { text }, important });
        }
        for (const [due, kind, title, doneAt] of bed.tasks ?? []) {
          const task = await tx.query<{ id: number }>(
            `insert into tasks (ward_id, patient_id, kind, title, due_at)
             values ($1, $2, $3, $4, $5) returning id::int`,
            [ward, patient, kind, title, `${DAY}T${due}:00Z`],
          );
          const id = task.rows[0]?.id;
          if (doneAt && id) events.push({ at: doneAt, kind, details: { text: title }, task: id });
        }
        for (const event of events.sort((a, b) => a.at.localeCompare(b.at))) {
          await tx.query(
            `insert into events (ward_id, patient_id, kind, at, recorded_by, details, important, task_id)
             values ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [
              ward,
              patient,
              event.kind,
              `${DAY}T${event.at}:00Z`,
              nurse,
              JSON.stringify(event.details),
              event.important ?? false,
              event.task ?? null,
            ],
          );
        }
      }
    };
    await fill(medicine, STAFF.marta, MEDICINE);
    await fill(surgery, STAFF.rita, SURGERY);
  });
}
