import { useRef, useState } from 'react';
import { errorMessage } from './vm-protocol';

export type Feedback = { error: boolean; text: string };

export function useVmAction(report: (feedback: Feedback) => void) {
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
