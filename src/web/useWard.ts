import { useCallback, useEffect, useState } from "react";
import type { Ward } from "../server/ward.ts";
import { actAs, api } from "./api.ts";

export interface Notice {
  tone: "done" | "failed";
  text: string;
}

/** The ward as one person sees it. Every write answers with the ward as it is afterwards. */
export function useWard(staffId: string) {
  const [ward, setWard] = useState<Ward | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);

  const run = useCallback(async (work: () => Promise<Ward>, done?: string) => {
    setBusy(true);
    try {
      setWard(await work());
      setNotice(done ? { tone: "done", text: done } : null);
      return true;
    } catch (error) {
      setNotice({ tone: "failed", text: (error as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    actAs(staffId);
    run(api.ward);
  }, [staffId, run]);

  return { ward, notice, busy, run };
}

export type Run = ReturnType<typeof useWard>["run"];
