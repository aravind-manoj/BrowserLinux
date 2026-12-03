import { useEffect, useRef, useState } from 'react';
import { ConfirmAction } from '@/components/confirm-action';
import { SettingsGroup } from '@/components/settings-controls';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { DiskStatus } from '@/lib/vm-protocol';
import { Actions, useVmAction, type LiveControlProps } from './control-actions';

const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
const byteFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

function bytes(value?: number) {
  if (value === undefined) return '—';
  const unit = Math.min(units.length - 1, Math.floor(Math.log(Math.max(value, 1)) / Math.log(1024)));
  return byteFormat.format(value / (1024 ** unit)) + ' ' + units[unit];
}

export function StorageControls({ connection, vm, vmName, report }: LiveControlProps & { vmName: string }) {
  const [disk, setDisk] = useState<DiskStatus>();
  const [revision, setRevision] = useState(0);
  const [backup, setBackup] = useState<File>();
  const input = useRef<HTMLInputElement>(null);
  const { busy, perform } = useVmAction(report);
  const canReplaceDisk = ['idle', 'stopped', 'failed'].includes(vm.phase);

  useEffect(() => {
    let active = true;
    void connection?.request({ type: 'disk-status' }).then((result) => { if (active) setDisk(result); }).catch(() => {});
    return () => { active = false; };
  }, [connection, vm.phase, revision]);

  async function download() {
    if (!connection) return;
    const backup = await connection.request({ type: 'disk-export' });
    const url = URL.createObjectURL(backup);
    const link = document.createElement('a');
    link.href = url;
    const filename = vmName.replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '');
    link.download = `${filename || 'browserlinux'}-data.kwsparse.gz`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  function importBackup() {
    if (!connection || !backup || !canReplaceDisk) return;
    void perform(async () => {
      await connection.request({ type: 'disk-import', file: backup });
      setRevision((value) => value + 1);
    }, 'Disk imported. The next boot will use the restored files.');
  }

  return (
    <SettingsGroup title="Browser storage">
      <dl className="grid grid-cols-2 gap-4 px-4 py-4 sm:grid-cols-4 sm:px-5">
        {([
          ['Disk capacity', bytes(disk?.size)], ['Data on disk', bytes(disk?.bytes)],
          ['Browser usage', bytes(disk?.usage)], ['Browser quota', bytes(disk?.quota)],
        ] as const).map(([label, value]) => (
          <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 font-mono text-sm">{value}</dd></div>
        ))}
      </dl>
      <Actions>
        <Button type="button" variant="outline" size="sm" disabled={!connection || busy || !disk?.exists} onClick={() => void perform(download, 'Disk backup exported.')}>Export disk</Button>
        <Button type="button" variant="outline" size="sm" disabled={!connection || busy || !canReplaceDisk} onClick={() => input.current?.click()}>Import disk</Button>
        <Input ref={input} type="file" accept=".kwsparse,.kwsparse.gz,.gz" className="hidden" tabIndex={-1} onChange={(event) => {
          setBackup(event.target.files?.[0]);
          event.target.value = '';
        }} />
        <ConfirmAction
          open={!!backup}
          onOpenChange={(open) => { if (!open) setBackup(undefined); }}
          title="Restore disk backup?"
          description={`${backup?.name ?? 'The backup'} will replace the VM’s current data disk.`}
          confirmLabel="Replace disk"
          onConfirm={importBackup}
        />
        <ConfirmAction
          trigger={<Button type="button" size="sm" variant="outline" disabled={!connection || busy || !canReplaceDisk || !disk?.exists}>Reset disk</Button>}
          title="Reset the data disk?"
          description="This permanently deletes the Debian data disk and all files saved on it."
          confirmLabel="Reset disk"
          onConfirm={() => void perform(async () => {
            await connection?.request({ type: 'disk-reset' });
            setRevision((value) => value + 1);
          }, 'Data disk reset.')}
        />
        <Button type="button" variant="outline" size="sm" disabled={!connection || busy || vm.phase !== 'running'} onClick={() => void perform(async () => {
          await connection?.request({ type: 'disk-sync' });
          setRevision((value) => value + 1);
        }, 'Guest files synced.')}>Sync</Button>
        {busy && <span role="status" className="text-xs text-muted-foreground">Working…</span>}
      </Actions>
      <p className="px-4 py-3 text-xs leading-relaxed text-muted-foreground sm:px-5">
        Saved in Chrome’s origin-private file system{disk?.persistent ? ' with persistent storage.' : '.'}
        {!canReplaceDisk && ' Stop the VM and discard any saved session before replacing the disk.'}
      </p>
    </SettingsGroup>
  );
}
