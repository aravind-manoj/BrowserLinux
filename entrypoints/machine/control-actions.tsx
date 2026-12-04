import { useRef, useState, type ReactNode } from 'react';
import type { VmConnection } from '@/lib/vm-client';
import { errorMessage, type VmState } from '@/lib/vm-protocol';

export type Feedback = { error: boolean; text: string };

export interface LiveControlProps {
  connection?: VmConnection;
  vm: VmState;
  report(feedback: Feedback): void;
}

export function useVmAction(report: LiveControlProps['report']) {
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  async function perform(action: () => Promise<unknown>, success?: string) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      await action();
      if (success) report({ error: false, text: success });
    } catch (error) {
      report({ error: true, text: errorMessage(error) });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return { busy, perform };
}

export function Actions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2 px-4 py-3.5 sm:px-5">{children}</div>;
}
