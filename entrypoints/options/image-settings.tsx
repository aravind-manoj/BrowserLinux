import { useEffect, useRef, useState } from 'react';
import { Check, Download } from 'lucide-react';
import { Progress } from 'radix-ui';
import { SettingsGroup } from '@/components/settings-controls';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { vmImageIds, vmImages, type VmImageId } from '@/lib/unkernel-release';
import { useImageLibrary } from '@/lib/use-image-library';
import { downloadVmImage } from '@/lib/vm-images';
import { errorMessage } from '@/lib/vm-protocol';

type DownloadState = { percent: number } | { error: string };

function ImageDownload({ id, installed, checking }: { id: VmImageId; installed: boolean; checking: boolean }) {
  const { name, size } = vmImages[id];
  const [state, setState] = useState<DownloadState>();
  const transfer = useRef<AbortController | undefined>(undefined);

  useEffect(() => () => {
    transfer.current?.abort();
    transfer.current = undefined;
  }, []);

  async function download() {
    if (transfer.current) return;
    const controller = new AbortController();
    transfer.current = controller;
    setState({ percent: 0 });
    try {
      await downloadVmImage(id, controller.signal, (percent) => {
        if (transfer.current === controller) setState({ percent });
      });
      if (transfer.current === controller) setState(undefined);
    } catch (error) {
      if (transfer.current !== controller) return;
      setState(controller.signal.aborted ? undefined : { error: errorMessage(error) });
    } finally {
      if (transfer.current === controller) transfer.current = undefined;
    }
  }

  const percent = state && 'percent' in state ? state.percent : undefined;

  return (
    <div className="grid gap-3 px-4 py-3.5 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-medium">{name}</h4>
          <p className="mt-1 text-xs text-muted-foreground">ARM64 · {(size / 1024 ** 2).toFixed(1)} MiB</p>
        </div>
        {percent !== undefined ? (
          <Button type="button" size="sm" variant="outline" aria-label={`Cancel download of ${name}`} onClick={() => transfer.current?.abort()}>Cancel</Button>
        ) : installed ? (
          <span role="status" className="flex items-center gap-1.5 text-xs font-medium text-success">
            <Check className="size-4" aria-hidden="true" />Downloaded
          </span>
        ) : checking ? (
          <span role="status" className="text-xs text-muted-foreground">Checking for image…</span>
        ) : (
          <Button type="button" size="sm" aria-label={`Download ${name}`} onClick={() => void download()}>
            <Download aria-hidden="true" />Download
          </Button>
        )}
      </div>
      {percent !== undefined && (
        <div className="grid gap-1.5">
          <Progress.Root aria-label={`${name} image download`} value={percent} className="h-1.5 overflow-hidden rounded-full bg-primary/15">
            <Progress.Indicator className="h-full w-full bg-primary transition-transform motion-reduce:transition-none"
              style={{ transform: `translateX(-${100 - percent}%)` }} />
          </Progress.Root>
          <p className="flex justify-between gap-2 text-xs text-muted-foreground" role="status">
            {percent === 100 ? 'Verifying image…' : 'Downloading…'}
            {percent < 100 && <span aria-hidden="true">{percent}%</span>}
          </p>
        </div>
      )}
      {!installed && state && 'error' in state && <Alert variant="destructive"><AlertDescription>{state.error}</AlertDescription></Alert>}
    </div>
  );
}

export function ImageSettings() {
  const { installed, error } = useImageLibrary();
  return (
    <div className="grid gap-4 pb-8">
      <SettingsGroup title="Available images">
        {vmImageIds.map((id) => <ImageDownload key={id} id={id} installed={installed?.has(id) ?? false} checking={!installed && !error} />)}
      </SettingsGroup>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    </div>
  );
}
