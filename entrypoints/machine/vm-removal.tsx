import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { ConfirmAction } from '@/components/confirm-action';
import { SettingsGroup } from '@/components/settings-controls';
import { Button } from '@/components/ui/button';
import { useVmAction, type Feedback } from '@/lib/use-vm-action';
import type { VmRecord } from '@/lib/vm-catalog';
import type { VmConnection } from '@/lib/vm-client';
import { errorMessage, type VmState } from '@/lib/vm-protocol';
import { downloadDiskBackup } from './disk-backup';

export function VmRemoval({ connection, machine, phase, disabled, feedback, report }: {
  connection?: VmConnection;
  machine: VmRecord;
  phase: VmState['phase'];
  disabled: boolean;
  feedback?: Feedback;
  report(feedback?: Feedback): void;
}) {
  const [open, setOpen] = useState(false);
  const [hasDisk, setHasDisk] = useState<boolean>();
  const { busy, perform } = useVmAction(report);
  const canRemove = ['running', 'stopped', 'suspended', 'failed'].includes(phase);
  const blocked = !connection || busy || disabled || !canRemove;
  const { deleting, name } = machine;

  useEffect(() => {
    if (!open || !connection || deleting) return;
    let active = true;
    void connection.request({ type: 'disk-status' }).then(({ exists }) => {
      if (active) setHasDisk(exists);
    }, (failure: unknown) => {
      if (active) report({ error: true, text: errorMessage(failure) });
    });
    return () => { active = false; };
  }, [connection, deleting, open, phase, report]);

  const status = feedback ? <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? 'text-sm text-destructive' : 'text-sm text-success'}>{feedback.text}</p>
    : busy ? <p role="status" className="text-sm text-muted-foreground">{open ? 'Exporting disk backup…' : 'Working…'}</p> : undefined;
  const diskStatus = !deleting && hasDisk !== true && <p role="status" className="text-sm text-muted-foreground">
    {hasDisk === undefined ? 'Checking for a data disk…' : 'This VM has no data disk to back up.'}
  </p>;

  return (
    <SettingsGroup title="Delete virtual machine">
      <div className="grid gap-3 px-4 py-3.5 sm:px-5">
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 flex-1 text-sm leading-relaxed text-muted-foreground">
            {deleting ? 'Finish removing this VM and its remaining files.'
              : 'Deleting this VM permanently removes its settings, data disk, and saved session.'}
          </p>
          <ConfirmAction
            trigger={<Button type="button" variant="destructive-outline" size="sm" disabled={blocked}>
              <Trash2 aria-hidden="true" />{deleting ? 'Retry deletion' : 'Delete VM'}
            </Button>}
            open={open}
            onOpenChange={(next) => {
              setOpen(next);
              if (next) {
                setHasDisk(undefined);
                report(undefined);
              }
            }}
            title={`Delete ${name}?`}
            description={deleting ? 'This removes the VM from your list and deletes its remaining files.'
              : 'Deleting removes the VM, its data disk, and its saved session. You can back up the disk first.'}
            confirmLabel="Delete VM and disk"
            confirmDisabled={blocked}
            onConfirm={() => {
              if (!connection) return;
              report(undefined);
              void perform(() => connection.request({ type: 'vm-delete' }));
            }}
            detail={status ?? diskStatus}
            extra={!deleting && <Button type="button" variant="outline" disabled={blocked || !hasDisk} onClick={() => {
              if (!connection) return;
              report(undefined);
              void perform(() => downloadDiskBackup(connection, name), 'Disk backup exported.');
            }}>Back up disk</Button>}
          />
        </div>
        {!open && busy && <p role="status" className="text-sm text-muted-foreground">Working…</p>}
      </div>
    </SettingsGroup>
  );
}
