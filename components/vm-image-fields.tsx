import { ArrowUpRight } from 'lucide-react';
import { vmImageIds, vmImages, type VmImageId } from '@/lib/unkernel-release';
import { useImageLibrary } from '@/lib/use-image-library';
import { imageSettingsPath } from '@/lib/vm-route';
import { bootModeLabels, type VmImageSettings } from '@/lib/vm-settings';
import { SettingRow, SettingsGroup } from './settings-controls';
import { Button } from './ui/button';
import { NativeSelect, NativeSelectOption } from './ui/native-select';

export function VmImageFields({ image, onChange }: { image: VmImageSettings; onChange(image: VmImageSettings): void }) {
  const { installed, error } = useImageLibrary();
  const available = installed?.has(image.id);

  return (
    <div className="grid gap-4">
      <SettingsGroup title="Base image">
        <SettingRow label="Linux image" hint="Use a ARM64 image from the extension’s library.">
          <NativeSelect value={image.id} onChange={(event) => onChange({ ...image, id: event.target.value as VmImageId })}>
            {vmImageIds.map((id) => (
              <NativeSelectOption key={id} value={id}>
                {vmImages[id].name}{installed && !installed.has(id) ? ' · Download required' : ''}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </SettingRow>
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
          <p role={error ? 'alert' : 'status'} className="text-xs text-muted-foreground">
            {error || (available === undefined ? 'Checking for images…' : available ? 'This image is downloaded and ready to use.' : 'Download this image in Extension Settings.')}
          </p>
          <Button asChild size="sm" variant={available === false ? 'default' : 'outline'}>
            <a href={imageSettingsPath} target="_blank" rel="noreferrer">Manage images<ArrowUpRight aria-hidden="true" /></a>
          </Button>
        </div>
      </SettingsGroup>
      <SettingsGroup title="Boot mode">
        <SettingRow label="Startup mode" hint="Safe mode starts with a clean copy of the selected image. The recovery shell comes with Unkernel.">
          <NativeSelect value={image.boot} onChange={(event) => onChange({ ...image, boot: event.target.value as VmImageSettings['boot'] })}>
            {Object.entries(bootModeLabels).map(([mode, label]) => <NativeSelectOption key={mode} value={mode}>{label}</NativeSelectOption>)}
          </NativeSelect>
        </SettingRow>
      </SettingsGroup>
    </div>
  );
}
