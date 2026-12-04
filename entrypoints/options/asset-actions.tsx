import { useEffect, useRef, useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { Progress } from 'radix-ui';
import { ConfirmAction } from '@/components/confirm-action';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import type { BootAsset } from '@/lib/boot-library';
import { useVmAction } from '@/lib/use-vm-action';
import { removeUnusedBootAsset } from '@/lib/vm-catalog';
import { errorMessage } from '@/lib/vm-protocol';

type DownloadState = { percent: number } | { error: string };

export function DownloadAction({ name, transfer, onBusyChange }: {
  name: string;
  transfer(signal: AbortSignal, progress: (percent: number) => void): Promise<void>;
  onBusyChange?(busy: boolean): void;
}) {
  const [state, setState] = useState<DownloadState>();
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
    setState({ percent: 0 });
    try {
      await transfer(controller.signal, (percent) => {
        if (active.current === controller) setState({ percent });
      });
      if (active.current === controller) setState(undefined);
    } catch (error) {
      if (active.current === controller) setState(controller.signal.aborted ? undefined : { error: errorMessage(error) });
    } finally {
      if (active.current === controller) {
        active.current = undefined;
        onBusyChange?.(false);
      }
    }
  }

  const percent = state && 'percent' in state ? state.percent : undefined;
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
  return <div className="grid justify-items-start gap-2">
    <Button type="button" size="sm" aria-label={`Download ${name}`} onClick={() => void download()}><Download aria-hidden="true" />Download</Button>
    {state && 'error' in state && <Alert variant="destructive"><AlertDescription>{state.error}</AlertDescription></Alert>}
  </div>;
}

export function DeleteDownload({ asset, name, inUse }: { asset: BootAsset; name: string; inUse?: boolean }) {
  const [error, setError] = useState('');
  const { busy, perform } = useVmAction(({ text }) => setError(text));

  return <div className="grid justify-items-start gap-2">
    <ConfirmAction
      trigger={<Button type="button" size="sm" variant="destructive-outline" aria-label={`Delete ${name}`} disabled={busy || inUse !== false}>
        <Trash2 aria-hidden="true" />{inUse ? 'In use' : busy ? 'Deleting…' : 'Delete'}
      </Button>}
      title={`Delete ${name}?`}
      description={asset.image ? 'You can download this image again from its unkernel release.' : 'This also removes the images downloaded for this kernel version.'}
      confirmLabel={asset.image ? 'Delete image' : 'Delete kernel'}
      onConfirm={() => void perform(async () => {
        setError('');
        await removeUnusedBootAsset(asset);
      })}
    />
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
  </div>;
}
