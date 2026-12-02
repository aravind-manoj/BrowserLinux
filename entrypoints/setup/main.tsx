import { useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { OpenLauncherButton } from '@/components/open-launcher-button';
import { VmSettingsFields, type SettingsSection } from '@/components/vm-settings-fields';
import { allowLoginServer, loadVmConfiguration, prepareVmSettings, saveVmSettings, VmSettingsError, type VmSettings } from '@/lib/vm-settings';
import '@/styles/global.css';

const steps = [
  { label: 'Compute', description: 'Choose the processors and memory Debian can use.', sections: ['cpu', 'memory'] },
  { label: 'Storage', description: 'Choose a startup mode and space for your files.', sections: ['distro', 'storage'] },
  { label: 'Network', description: 'Connect Debian to your tailnet, a Wisp server, or keep it offline.', sections: ['network'] },
  { label: 'Devices', description: 'Configure the hardware available inside Debian.', sections: ['display', 'sound', 'serial', 'bluetooth', 'usb'] },
  { label: 'Review', description: 'Confirm the configuration for your first boot.', sections: [] },
] as const satisfies readonly { label: string; description: string; sections: readonly Exclude<SettingsSection, 'about'>[] }[];

function machineSpecs(settings: VmSettings) {
  return [
    ['Boot source', { debian: 'Debian 13', safe: 'Debian safe mode', base: 'Recovery shell' }[settings.distro.boot]],
    ['Processor', settings.cpu.cores ? settings.cpu.cores + (settings.cpu.cores === 1 ? ' vCPU' : ' vCPUs') : 'Auto'],
    ['Memory', settings.memory.mib ? settings.memory.mib + ' MiB' : 'Auto'],
    ['Data disk', settings.storage.enabled ? settings.storage.gib + ' GiB' : 'Off'],
    ['Network', { offline: 'Offline', tailscale: 'Tailscale', wisp: 'Custom Wisp' }[settings.network.mode]],
  ] as const;
}

function Setup() {
  const [settings, setSettings] = useState<VmSettings>();
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState('');
  const selected = steps[step]!;
  const last = step === steps.length - 1;

  useEffect(() => {
    void loadVmConfiguration().then(({ setupPending, settings: saved }) => {
      if (setupPending) setSettings(saved);
      else location.replace('./options.html');
    }).catch(() => setError('Could not load first-run setup. Reload this tab to try again.'));
  }, []);

  function navigate(index: number) {
    setStep(index);
    setError('');
    window.scrollTo(0, 0);
  }

  async function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!settings || saving) return;
    setError('');
    try {
      const prepared = prepareVmSettings(settings);
      if (!last) {
        setSettings(prepared);
        navigate(step + 1);
        return;
      }
      setSaving(true);
      await allowLoginServer(prepared.network);
      await saveVmSettings(prepared, true);
      setComplete(true);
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
      <aside className="setup-aside border-line bg-surface">
        <div className="setup-rail mx-auto max-w-96">
          <h1 className="text-3xl font-semibold tracking-tight">{complete ? 'Debian is ready' : 'Set up Debian'}</h1>
          {settings && (
            <div className="vm-blueprint mt-5 overflow-hidden rounded-2xl border border-line">
              <div className="blueprint-grid flex min-h-31 items-center justify-center border-b border-line">
                <div className="vm-icon vm-icon-large size-18" aria-hidden="true"><span /></div>
              </div>
              <dl className="grid gap-2 px-4 py-4">
                {machineSpecs(settings).map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-3 text-xs"><dt className="text-muted">{label}</dt><dd className="text-right font-mono">{value}</dd></div>
                ))}
              </dl>
            </div>
          )}
          {!complete && (
            <ol aria-label="Setup progress" className="setup-steps mt-5">
              {steps.map(({ label }, index) => (
                <li key={label}>
                  <button type="button" disabled={index > step || saving} aria-current={index === step ? 'step' : undefined}
                    onClick={() => navigate(index)} className="setup-step">
                    <span className="setup-step-number">{index + 1}</span><span>{label}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>
      </aside>
      <div className="min-w-0 px-5 py-7 md:px-9 md:py-10 lg:px-14">
        <div className="mx-auto max-w-3xl">
          {complete ? (
            <div className="grid gap-5">
              <p className="max-w-md text-sm leading-relaxed text-muted">Your VM configuration is saved. Open the launcher to use Debian.</p>
              <div><OpenLauncherButton className="button-primary" /></div>
            </div>
          ) : settings ? (
            <form onSubmit={next}>
              <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">{selected.label}</h2>
              <p className="mt-2 mb-6 text-sm text-muted">{selected.description}</p>
              <fieldset disabled={saving} className="grid min-w-0 gap-4">
                {last ? (
                  <div className="rounded-xl border border-line bg-surface px-5 py-4">
                    <dl className="grid gap-3 text-sm">
                      {machineSpecs(settings).map(([label, value]) => <div className="flex justify-between gap-4" key={label}><dt className="text-muted">{label}</dt><dd className="font-mono">{value}</dd></div>)}
                      <div className="flex justify-between gap-4"><dt className="text-muted">Sound playback</dt><dd className="font-mono">{settings.sound.playback ? 'On' : 'Off'}</dd></div>
                      <div className="flex justify-between gap-4"><dt className="text-muted">Microphone / Camera</dt><dd className="font-mono">{settings.sound.microphone ? 'On' : 'Off'} / {settings.sound.camera ? 'On' : 'Off'}</dd></div>
                    </dl>
                  </div>
                ) : selected.sections.map((section) => <VmSettingsFields key={section} section={section} settings={settings} onChange={(value) => { setSettings(value); setError(''); }} />)}
                <div className="sticky bottom-0 flex justify-between gap-3 border-t border-line bg-canvas py-4">
                  <button type="button" className="button" disabled={step === 0} onClick={() => navigate(step - 1)}>Back</button>
                  <button type="submit" className="button button-primary">{last ? (saving ? 'Saving…' : 'Finish setup') : 'Continue'}</button>
                </div>
              </fieldset>
              {error && <p role="alert" className="mt-3 text-sm">{error}</p>}
            </form>
          ) : <p role={error ? 'alert' : 'status'} className="text-sm text-muted">{error || 'Loading setup…'}</p>}
        </div>
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Setup />);
