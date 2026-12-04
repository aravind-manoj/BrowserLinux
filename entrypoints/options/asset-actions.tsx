import { useEffect, useRef, useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { Progress } from 'radix-ui';
import { ConfirmAction } from '@/components/confirm-action';
import { Button } from '@/components/ui/button';
import type { BootAsset } from '@/lib/boot-library';
import { useVmAction } from '@/lib/use-vm-action';
import { removeUnusedBootAsset } from '@/lib/vm-catalog';
import { errorMessage } from '@/lib/vm-protocol';

export function DownloadAction({ name, transfer, reportError, onBusyChange }: {
  name: string;
  transfer(signal: AbortSignal, progress: (percent: number) => void): Promise<void>;
  reportError(message: string): void;
  onBusyChange?(busy: boolean): void;
}) {
  const [percent, setPercent] = useState<number>();
  const active = useRef<AbortController | undefined>(undefined);

  useEffect(() => () => {
    active.current?.abort();
    active.current = undefined;
    onBusyChange?.(false);
  }, [onBusyChange]);

  async function download() {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    onBusyChange?.(true);
    reportError('');
    setPercent(0);
    try {
      await transfer(controller.signal, (value) => {
        if (active.current === controller) setPercent(value);
      });
    } catch (error) {
      if (active.current === controller && !controller.signal.aborted) {
        reportError(`Could not download ${name}. ${errorMessage(error)}`);
      }
    } finally {
      if (active.current === controller) {
        active.current = undefined;
        setPercent(undefined);
        onBusyChange?.(false);
      }
    }
  }

  if (percent !== undefined) {
    return <div className="grid min-w-36 flex-1 gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground" role="status">{percent === 100 ? 'Verifying download…' : `Downloading… ${percent}%`}</p>
        <Button type="button" size="sm" variant="outline" aria-label={`Cancel download of ${name}`} onClick={() => active.current?.abort()}>Cancel</Button>
      </div>
      <Progress.Root aria-label={`Downloading ${name}`} value={percent} className="h-1.5 overflow-hidden rounded-full bg-primary/15">
        <Progress.Indicator className="h-full w-full bg-primary transition-transform motion-reduce:transition-none"
          style={{ transform: `translateX(-${100 - percent}%)` }} />
      </Progress.Root>
    </div>;
  }
  return <Button type="button" size="sm" aria-label={`Download ${name}`} onClick={() => void download()}><Download aria-hidden="true" />Download</Button>;
}

export function DeleteDownload({ asset, name, inUse, reportError }: {
  asset: BootAsset;
  name: string;
  inUse?: boolean;
  reportError(message: string): void;
}) {
  const { busy, perform } = useVmAction(({ text }) => reportError(`Could not delete ${name}. ${text}`));

  return <ConfirmAction
    trigger={<Button type="button" size="sm" variant="destructive-outline" aria-label={`Delete ${name}`} disabled={busy || inUse !== false}>
      <Trash2 aria-hidden="true" />{inUse ? 'In use' : busy ? 'Deleting…' : 'Delete'}
    </Button>}
    title={`Delete ${name}?`}
    description={asset.image ? 'You can download this image again from its unkernel release.' : 'This also removes the images downloaded for this kernel version.'}
    confirmLabel={asset.image ? 'Delete image' : 'Delete kernel'}
    onConfirm={() => void perform(async () => {
      reportError('');
      await removeUnusedBootAsset(asset);
    })}
  />;
}
