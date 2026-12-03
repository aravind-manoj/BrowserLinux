import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Check, SlidersHorizontal } from 'lucide-react';
import { createVm, vmName, vmNameLength, type VmRecord } from '@/lib/vm-catalog';
import { vmPageUrl } from '@/lib/vm-route';
import { allowLoginServer, formatRam, mergeVmSettings, prepareVmSettings, VmSettingsError, type VmSettings } from '@/lib/vm-settings';
import { OpenVmManagerButton } from './open-vm-manager-button';
import { BrandLogo } from './brand-logo';
import { Alert, AlertDescription } from './ui/alert';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { FlickeringGrid } from './ui/flickering-grid';
import { Input } from './ui/input';
import { SettingRow, SettingsGroup, SettingsMenuButton } from './settings-controls';
import { VmSettingsFields, type SettingsSection } from './vm-settings-fields';

const steps = [
  { label: 'Compute', description: 'Choose the processors and memory Debian can use.', sections: ['compute'] },
  { label: 'Storage', description: 'Choose a startup mode and space for your files.', sections: ['distro', 'storage'] },
  { label: 'Network', description: 'Connect Debian to your tailnet, a Wisp server, or keep it offline.', sections: ['network'] },
  { label: 'Devices', description: 'Configure the hardware available inside Debian.', sections: ['display', 'sound', 'serial', 'bluetooth', 'usb'] },
  { label: 'Review', description: 'Confirm the configuration for your first boot.', sections: [] },
] as const satisfies readonly { label: string; description: string; sections: readonly Exclude<SettingsSection, 'about'>[] }[];

function machineSpecs(settings: VmSettings) {
  return [
    ['Boot source', { debian: 'Debian 13', safe: 'Debian safe mode', base: 'Recovery shell' }[settings.distro.boot]],
    ['Processor', settings.cpu.cores + (settings.cpu.cores === 1 ? ' vCPU' : ' vCPUs')],
    ['Memory', formatRam(settings.memory.mib)],
    ['Data disk', settings.storage.enabled ? settings.storage.gib + ' GiB' : 'Off'],
    ['Network', { offline: 'Offline', tailscale: 'Tailscale', wisp: 'Custom Wisp' }[settings.network.mode]],
  ] as const;
}

export function VmWizard({ initialName }: { initialName: string }) {
  const [name, setName] = useState(initialName);
  const [settings, setSettings] = useState(() => mergeVmSettings({ network: { hostname: `browserlinux-${crypto.randomUUID().slice(0, 8)}` } }));
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<VmRecord>();
  const [error, setError] = useState('');
  const selected = steps[step]!;
  const last = step === steps.length - 1;

  function navigate(index: number) {
    setStep(index);
    setError('');
    window.scrollTo(0, 0);
  }

  async function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError('');
    try {
      const prepared = prepareVmSettings(settings);
      const savedName = vmName(name);
      if (!last) {
        setSettings(prepared);
        navigate(step + 1);
        return;
      }
      setSaving(true);
      await allowLoginServer(prepared.network);
      setCreated(await createVm(savedName, prepared));
    } catch (failure) {
      if (failure instanceof VmSettingsError) {
        const index = steps.findIndex(({ sections }) => (sections as readonly string[]).includes(failure.section));
        if (index >= 0) navigate(index);
      }
      setError(failure instanceof Error ? failure.message : 'Could not finish setup.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="setup-layout min-h-dvh">
      <aside className="setup-aside">
        <div className="mx-auto max-w-96">
          <h1 className="text-3xl font-semibold tracking-tight">{created ? 'Virtual machine created' : 'New virtual machine'}</h1>
          <Card className="mt-5 gap-0 overflow-hidden bg-surface py-0 shadow-none">
            <div className="relative isolate flex min-h-31 items-center justify-center overflow-hidden border-b border-border">
              <FlickeringGrid className="-z-10 text-foreground" />
              <BrandLogo className="size-18 rounded-2xl border border-primary/35" />
            </div>
            <dl className="grid gap-2 px-4 py-4">
              {machineSpecs(settings).map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3 text-xs"><dt className="text-muted-foreground">{label}</dt><dd className="text-right font-mono">{value}</dd></div>
              ))}
            </dl>
          </Card>
          {!created && (
            <ol aria-label="Setup progress" className="setup-steps mt-5">
              {steps.map(({ label }, index) => (
                <li key={label}>
                  <SettingsMenuButton disabled={index > step || saving} current={index === step ? 'step' : undefined}
                    onClick={() => navigate(index)}>
                    <span aria-hidden="true" className="grid size-6 place-items-center rounded-md border bg-background font-mono text-xs">
                      {index < step ? <Check className="size-3.5" /> : index + 1}
                    </span>
                    {label}
                  </SettingsMenuButton>
                </li>
              ))}
            </ol>
          )}
        </div>
      </aside>
      <div className="min-w-0 px-5 py-7 md:px-9 md:py-10 lg:px-14">
        <div className="mx-auto max-w-3xl">
          {created ? (
            <Card className="gap-5 bg-surface px-5 py-4 shadow-none">
              <p className="max-w-md text-sm leading-relaxed text-muted-foreground">{created.name} is ready to start from the VM manager.</p>
              <div className="flex flex-wrap gap-2">
                <OpenVmManagerButton variant="default" />
                <Button asChild variant="outline">
                  <a href={vmPageUrl('/machine.html', created.id)}><SlidersHorizontal aria-hidden="true" />Configure VM</a>
                </Button>
              </div>
            </Card>
          ) : (
            <form onSubmit={next}>
              <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">{selected.label}</h2>
              <p className="mt-2 mb-6 text-sm text-muted-foreground">{selected.description}</p>
              <fieldset disabled={saving} className="grid min-w-0 gap-4">
                {step === 0 && <SettingsGroup title="Virtual machine">
                  <SettingRow label="VM name">
                    <Input value={name} required maxLength={vmNameLength} onChange={(event) => { setName(event.target.value); setError(''); }} />
                  </SettingRow>
                </SettingsGroup>}
                {last ? (
                  <Card className="bg-surface px-5 py-4 shadow-none">
                    <dl className="grid gap-3 text-sm">
                      <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Name</dt><dd className="wrap-anywhere">{name}</dd></div>
                      {machineSpecs(settings).map(([label, value]) => <div className="flex justify-between gap-4" key={label}><dt className="text-muted-foreground">{label}</dt><dd className="font-mono">{value}</dd></div>)}
                      <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Sound playback</dt><dd className="font-mono">{settings.sound.playback ? 'On' : 'Off'}</dd></div>
                      <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Microphone / Camera</dt><dd className="font-mono">{settings.sound.microphone ? 'On' : 'Off'} / {settings.sound.camera ? 'On' : 'Off'}</dd></div>
                    </dl>
                  </Card>
                ) : selected.sections.map((section) => <VmSettingsFields key={section} section={section} settings={settings} onChange={(value) => { setSettings(value); setError(''); }} />)}
                <div className="sticky bottom-0 flex justify-between gap-3 border-t border-border bg-background py-4">
                  <Button type="button" variant="outline" disabled={step === 0} onClick={() => navigate(step - 1)}><ArrowLeft aria-hidden="true" />Back</Button>
                  <Button type="submit" disabled={saving}>
                    {last ? (saving ? 'Saving…' : 'Create VM') : 'Continue'}
                    {!last && <ArrowRight aria-hidden="true" />}
                  </Button>
                </div>
              </fieldset>
              {error && <Alert variant="destructive" className="mt-3"><AlertDescription>{error}</AlertDescription></Alert>}
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
