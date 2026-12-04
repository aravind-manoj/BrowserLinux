import type { ReactNode } from 'react';
import type { Feedback } from '@/lib/use-vm-action';
import type { VmConnection } from '@/lib/vm-client';
import type { VmState } from '@/lib/vm-protocol';

export interface LiveControlProps {
  connection?: VmConnection;
  vm: VmState;
  report(feedback: Feedback): void;
}

export function Actions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2 px-4 py-3.5 sm:px-5">{children}</div>;
}
