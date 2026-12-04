import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Check, SlidersHorizontal, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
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

function VmCreatedDialog({ machine }: { machine: VmRecord }) {
  return (
    <Dialog.Root defaultOpen>
      <Dialog.Trigger asChild>
        <Button type="button" className="ml-auto">Next steps</Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 grid max-h-[calc(100dvh-2rem)] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-5 overflow-y-auto rounded-xl border bg-background p-5 shadow-lg sm:max-w-md sm:p-6">
          <div className="pr-8">
            <Dialog.Title className="text-xl font-semibold tracking-tight">Virtual Machine Created</Dialog.Title>
            <Dialog.Description className="mt-1 text-sm wrap-anywhere text-muted-foreground">Congratulations! {machine.name} is ready to use.</Dialog.Description>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
            <Button asChild variant="outline">
              <a href={vmPageUrl('/machine.html', machine.id)}><SlidersHorizontal aria-hidden="true" />Configure VM</a>
            </Button>
            <OpenVmManagerButton variant="default" />
          </div>
          <Dialog.Close asChild>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Close" className="absolute top-3 right-3 text-muted-foreground">
              <X aria-hidden="true" />
            </Button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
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
    if (saving || created) return;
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
          <ol aria-label="Setup progress" className="setup-steps mt-5">
            {steps.map(({ label }, index) => (
              <li key={label}>
                <SettingsMenuButton disabled={index > step || saving || !!created} current={index === step ? 'step' : undefined}
                  onClick={() => navigate(index)}>
                  <span aria-hidden="true" className="grid size-6 place-items-center rounded-md border bg-background font-mono text-xs">
                    {index < step ? <Check className="size-3.5" /> : index + 1}
                  </span>
                  {label}
                </SettingsMenuButton>
              </li>
            ))}
          </ol>
        </div>
      </aside>
      <form onSubmit={next} className="contents md:flex md:min-w-0 md:flex-col">
        <div className="min-w-0 flex-1 px-5 pt-7 pb-6 md:px-9 md:pt-10 lg:px-14">
          <div className="mx-auto max-w-3xl">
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
            </fieldset>
            {error && <Alert variant="destructive" className="mt-3"><AlertDescription>{error}</AlertDescription></Alert>}
          </div>
        </div>
        <footer className="sticky bottom-0 z-10 bg-background px-5 md:px-9 lg:px-14">
          <div className="mx-auto flex max-w-3xl justify-between gap-3 border-t border-border py-3">
            {created ? <VmCreatedDialog machine={created} /> : (
              <>
                <Button type="button" variant="outline" disabled={step === 0 || saving} onClick={() => navigate(step - 1)}><ArrowLeft aria-hidden="true" />Back</Button>
                <Button type="submit" disabled={saving}>
                  {last ? (saving ? 'Saving…' : 'Create VM') : 'Continue'}
                  {!last && <ArrowRight aria-hidden="true" />}
                </Button>
              </>
            )}
          </div>
        </footer>
      </form>
    </main>
  );
}
