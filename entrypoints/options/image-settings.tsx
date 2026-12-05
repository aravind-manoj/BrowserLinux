import { SettingRow, SettingsAlert, SettingsGroup } from '@/components/settings-controls';
import { Button } from '@/components/ui/button';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { bootAssetLock, downloadBootImage } from '@/lib/boot-library';
import { formatDistroName } from '@/lib/unkernel-release';
import { useBootLibrary } from '@/lib/use-boot-library';
import { DeleteDownload, DownloadAction } from './asset-actions';

export function ImageSettings({ selectedKernel, onKernelChange, onKernels, reportError }: {
  selectedKernel: string;
  onKernelChange(kernel: string): void;
  onKernels(): void;
  reportError(message: string): void;
}) {
  const { kernels, used, error } = useBootLibrary(true);
  const kernel = kernels?.find(({ tag }) => tag === selectedKernel) ?? kernels?.[0];

  return <div className="grid gap-4 pb-8">
    <SettingsAlert message={error} />
    {kernel ? <>
      <SettingsGroup title="Kernel">
        <SettingRow label="Kernel version">
          <NativeSelect value={kernel.tag} onChange={(event) => onKernelChange(event.target.value)}>
            {kernels?.map(({ tag }) => <NativeSelectOption key={tag} value={tag}>{tag}</NativeSelectOption>)}
          </NativeSelect>
        </SettingRow>
      </SettingsGroup>
      <SettingsGroup title="Available images">
        {kernel.images.map(({ id, size, downloaded }) => {
          const asset = { kernel: kernel.tag, image: id };
          const name = formatDistroName(id);
          return <div key={`${kernel.tag}:${id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
            <div>
              <h4 className="text-sm font-medium">{name}</h4>
              <p className="mt-1 text-xs text-muted-foreground">ARM64 · {(size / 1024 ** 2).toFixed(1)} MiB{downloaded && ' · Downloaded'}</p>
            </div>
            {downloaded ? <DeleteDownload name={name} asset={asset} inUse={used?.has(bootAssetLock(asset))} reportError={reportError} />
              : <DownloadAction name={name} reportError={reportError} transfer={(signal, progress) => downloadBootImage(kernel.tag, id, signal, progress)} />}
          </div>;
        })}
        {!kernel.images.length && <p className="px-4 py-3.5 text-sm text-muted-foreground sm:px-5">This release has an empty image index.</p>}
      </SettingsGroup>
    </> : <SettingsGroup title="Available images">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
        <p className="text-sm text-muted-foreground">{kernels ? 'Download a kernel to see its available images.' : 'Checking installed kernels…'}</p>
        {kernels && <Button type="button" size="sm" onClick={onKernels}>Open Kernels</Button>}
      </div>
    </SettingsGroup>}
  </div>;
}
