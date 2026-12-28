import type { WireRequest, WireResponse } from "../demo/worker.ts";
import type { Statement } from "../domain/handover.ts";
import type { Vitals } from "../domain/score.ts";
import type { Ward } from "../server/ward.ts";

type Transport = (
  path: string,
  init: WireRequest["init"],
) => Promise<{ status: number; body: string }>;

/** Without `VITE_API_URL` the app talks to the worker in this tab, and anyone can be anyone. */
export const isDemo = !import.meta.env.VITE_API_URL;
const transport: Transport = isDemo ? throughWorker() : overHttp;

/** Against a real server, the sign-in page sends people back with a token after the `#`. */
const token = new URLSearchParams(location.hash.slice(1)).get("token");
if (token) history.replaceState(null, "", location.pathname);

let person = "";
export const actAs = (staffId: string) => {
  person = staffId;
};

export const api = {
  ward: () => call("GET", "/v1/ward"),
  record: (patientId: string, vitals: Vitals) =>
    call("POST", `/v1/patients/${patientId}/observations`, vitals),
  complete: (taskId: number) => call("POST", `/v1/tasks/${taskId}/done`),
  draft: (patientId: string) => call("POST", `/v1/patients/${patientId}/handover`),
  edit: (id: string, version: number, statements: Statement[]) =>
    call("PUT", `/v1/handovers/${id}`, { version, statements }),
  sign: (id: string, version: number) => call("POST", `/v1/handovers/${id}/signature`, { version }),
  accept: (id: string, version: number) =>
    call("POST", `/v1/handovers/${id}/acceptance`, { version }),
};

async function call(method: string, path: string, body?: unknown): Promise<Ward> {
  const response = await transport(path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(isDemo ? { "x-demo-staff": person } : { authorization: `Bearer ${token}` }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const payload = JSON.parse(response.body);
  if (response.status >= 400) throw new Error(payload.detail);
  return payload;
}

async function overHttp(path: string, init: WireRequest["init"]) {
  const response = await fetch(path, init);
  return { status: response.status, body: await response.text() };
}

function throughWorker(): Transport {
  const worker = new Worker(new URL("../demo/worker.ts", import.meta.url), { type: "module" });
  const waiting = new Map<number, (response: WireResponse) => void>();
  let lastId = 0;
  worker.onmessage = ({ data }: MessageEvent<WireResponse>) => {
    waiting.get(data.id)?.(data);
    waiting.delete(data.id);
  };
  return (path, init) =>
    new Promise((resolve) => {
      const id = ++lastId;
      waiting.set(id, resolve);
      worker.postMessage({ id, path, init } satisfies WireRequest);
    });
}
