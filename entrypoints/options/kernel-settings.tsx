import { useEffect, useState } from 'react';
import { SettingRow, SettingsAlert, SettingsGroup } from '@/components/settings-controls';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { bootAssetLock, downloadKernel } from '@/lib/boot-library';
import { fetchKernelReleases, type KernelRelease } from '@/lib/unkernel-release';
import { useBootLibrary } from '@/lib/use-boot-library';
import { errorMessage } from '@/lib/vm-protocol';
import { DeleteDownload, DownloadAction } from './asset-actions';

export function KernelSettings({ onImages, reportError }: {
  onImages(tag: string): void;
  reportError(message: string): void;
}) {
  const { kernels, used, error } = useBootLibrary(true);
  const [releases, setReleases] = useState<KernelRelease[]>();
  const [releaseError, setReleaseError] = useState('');
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setReleaseError('');
    void fetchKernelReleases(controller.signal).then((results) => {
      if (!controller.signal.aborted) setReleases(results);
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setReleaseError(errorMessage(failure));
    });
    return () => controller.abort();
  }, [retry]);

  const installed = new Set(kernels?.map(({ tag }) => tag));
  const available = releases?.filter(({ tag }) => !installed.has(tag));
  const release = available?.find(({ tag }) => tag === selected) ?? available?.[0];

  return <div className="grid gap-4 pb-8">
    <SettingsAlert message={error} />
    {releaseError && <Alert variant="destructive">
      <AlertDescription className="gap-2 wrap-anywhere">
        <p>{releaseError}</p>
        <Button type="button" size="sm" variant="outline" onClick={() => setRetry((attempt) => attempt + 1)}>Retry</Button>
      </AlertDescription>
    </Alert>}
    {(!releaseError || release) && <SettingsGroup title="Download kernel">
      {release ? <>
        <SettingRow label="Unkernel release" hint={`${(release.kernel.size / 1024 ** 2).toFixed(1)} MiB · Kernel and image index`}>
          <NativeSelect value={release.tag} disabled={busy} onChange={(event) => setSelected(event.target.value)}>
            {available?.map(({ tag }) => <NativeSelectOption key={tag} value={tag}>{tag}</NativeSelectOption>)}
          </NativeSelect>
        </SettingRow>
        <div className="px-4 py-3.5 sm:px-5">
          <DownloadAction key={release.tag} name={`Unkernel ${release.tag}`} reportError={reportError} onBusyChange={setBusy}
            transfer={(signal, progress) => downloadKernel(release, signal, progress)} />
        </div>
      </> : <p role="status" className="px-4 py-3.5 text-sm text-muted-foreground sm:px-5">
          {!releases ? 'Loading releases from GitHub…' : releases.length ? 'All available releases are downloaded.' : 'No downloadable releases found.'}
        </p>}
    </SettingsGroup>}
    <SettingsGroup title="Installed kernels">
      {kernels?.map(({ tag, size }) => {
        const asset = { kernel: tag };
        return <div key={tag} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
          <div>
            <h4 className="text-sm font-medium wrap-anywhere">Unkernel {tag}</h4>
            <p className="mt-1 text-xs text-muted-foreground">{(size / 1024 ** 2).toFixed(1)} MiB · Downloaded</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => onImages(tag)}>View images</Button>
            <DeleteDownload asset={asset} name={`Unkernel ${tag}`} inUse={used?.has(bootAssetLock(asset))} reportError={reportError} />
          </div>
        </div>;
      })}
      {!kernels?.length && <p className="px-4 py-3.5 text-sm text-muted-foreground sm:px-5">{kernels ? 'Download a kernel to get started.' : 'Checking local downloads…'}</p>}
    </SettingsGroup>
  </div>;
}
