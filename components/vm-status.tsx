import { cn } from '@/lib/utils';
import { vmPhaseLabels, type VmState } from '@/lib/vm-protocol';

const tones = {
  neutral: 'text-muted-foreground',
  success: 'bg-success/10 text-success',
  warning: 'bg-warning/10 text-warning',
  destructive: 'bg-destructive/10 text-destructive',
};

const phaseTones: Record<VmState['phase'], keyof typeof tones> = {
  idle: 'neutral',
  starting: 'warning',
  running: 'success',
  suspending: 'warning',
  suspended: 'warning',
  stopping: 'warning',
  stopped: 'neutral',
  failed: 'destructive',
};

const transitioning = new Set<VmState['phase']>(['starting', 'suspending', 'stopping']);

export function VmStatus({ phase, deleting }: { phase: VmState['phase']; deleting?: boolean }) {
  const tone = deleting ? 'destructive' : phaseTones[phase];
  const poweredOff = phase === 'stopped' && !deleting;

  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-[11px] leading-tight font-medium', tones[tone])} role="status">
      <span className={cn('size-1.5 shrink-0 rounded-full', poweredOff ? 'border border-current' : 'bg-current',
        (deleting || transitioning.has(phase)) && 'motion-safe:animate-pulse')} aria-hidden="true" />
      {deleting ? 'Removing…' : vmPhaseLabels[phase]}
    </span>
  );
}
