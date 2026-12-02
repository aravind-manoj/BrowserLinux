import { useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { OpenLauncherButton } from '@/components/open-launcher-button';
import { settingsSections, VmSettingsFields, type SettingsSection } from '@/components/vm-settings-fields';
import { useExtensionTheme, useVmShortcuts } from '@/lib/use-vm-preferences';
import { useVmView } from '@/lib/use-vm-view';
import { errorMessage, type VmState } from '@/lib/vm-protocol';
import { allowLoginServer, loadVmConfiguration, prepareVmSettings, saveVmSettings, VmSettingsError, type VmSettings } from '@/lib/vm-settings';
import { LiveControls } from './live-controls';
import { registerBluetoothBridge } from './bluetooth-picker';
import '@/styles/global.css';

const menu = [
  { label: 'Machine', sections: ['cpu', 'memory', 'distro', 'storage', 'network'] },
  { label: 'Virtual hardware', sections: ['display', 'sound', 'serial', 'bluetooth', 'usb'] },
  { label: 'Preferences', sections: ['appearance', 'session', 'keyboard', 'about'] },
] as const;

const phaseLabels: Record<VmState['phase'], string> = {
  idle: 'Ready to start', running: 'Running', starting: 'Starting', stopping: 'Stopping',
  stopped: 'Powered off', suspending: 'Saving session', suspended: 'Suspended', failed: 'Boot failed',
};

function Options() {
  const [section, setSection] = useState<SettingsSection>(() => settingsSections.find(({ id }) => '#' + id === location.hash)?.id ?? 'cpu');
  const [settings, setSettings] = useState<VmSettings>();
  const [saved, setSaved] = useState<VmSettings>();
  const [saving, setSaving] = useState(false);
  const [working, setWorking] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();
  const [vm, setVm] = useState<VmState>({ phase: 'idle' });
  const { connection, error } = useVmView((event) => {
    if (event.type === 'vm-state') setVm(event.state);
  });
  const selected = settingsSections.find(({ id }) => id === section)!;
  const dirty = !!saved && JSON.stringify(saved) !== JSON.stringify(settings);
  const inactive = vm.phase === 'idle' || vm.phase === 'stopped' || vm.phase === 'failed' || vm.phase === 'suspended';

  useExtensionTheme(settings?.appearance.theme ?? 'dark');
  useVmShortcuts(saved?.keyboard.shortcuts ?? true);
  useEffect(() => {
    if (connection && vm.phase === 'running') void registerBluetoothBridge(connection).catch(() => {});
  }, [connection, vm.phase]);
  useEffect(() => {
    void loadVmConfiguration().then(({ settings: current }) => {
      setSaved(current);
      setSettings(current);
    }).catch(() => setFeedback({ error: true, text: 'Could not load VM settings. Reload to try again.' }));
  }, []);

  function select(id: SettingsSection) {
    setSection(id);
    setFeedback(undefined);
    history.replaceState(null, '', '#' + id);
  }

  function formError(error: unknown) {
    if (error instanceof VmSettingsError) select(error.section === 'terminal' ? 'appearance' : error.section);
    setFeedback({ error: true, text: errorMessage(error) });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!settings || saving) return;
    setSaving(true);
    setFeedback(undefined);
    try {
      const next = prepareVmSettings(settings);
      await allowLoginServer(next.network);
      await saveVmSettings(next);
      setSettings(next);
      setSaved(next);
      setFeedback({ error: false, text: 'Settings saved.' });
    } catch (failure) {
      formError(failure);
    } finally {
      setSaving(false);
    }
  }

  async function restart() {
    if (!connection || working) return;
    setWorking(true);
    try {
      await connection.request({ type: 'vm-restart' });
    } catch (failure) {
      formError(failure);
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="settings-layout min-h-dvh">
      <aside className="settings-rail bg-surface">
        <div className="flex items-center gap-3 px-5 pt-6 pb-4 md:px-6 md:pt-8">
          <div className="vm-icon size-9 shrink-0" aria-hidden="true"><span /></div>
          <div><h1 className="text-xl leading-tight font-semibold tracking-tight">Settings</h1><p className="text-xs text-muted">Debian 13 ARM64</p></div>
        </div>
        <div className="px-5 pb-4 md:hidden">
          <label className="sr-only" htmlFor="setting-category">Settings category</label>
          <select id="setting-category" className="w-full rounded-md border border-line bg-canvas px-3 py-2" value={section} onChange={(event) => select(event.target.value as SettingsSection)}>
            {menu.map((group) => <optgroup key={group.label} label={group.label}>{group.sections.map((id) => <option key={id} value={id}>{settingsSections.find((item) => item.id === id)?.label}</option>)}</optgroup>)}
          </select>
        </div>
        <nav aria-label="VM settings" className="hidden min-h-0 flex-1 space-y-5 overflow-y-auto px-3 pb-4 md:block">
          {menu.map((group) => (
            <div key={group.label}>
              <p className="mb-1 px-3 text-[11px] font-medium tracking-wide text-muted uppercase">{group.label}</p>
              {group.sections.map((id) => {
                const item = settingsSections.find((candidate) => candidate.id === id)!;
                return (
                  <button type="button" key={id} aria-current={section === id ? 'page' : undefined} onClick={() => select(id)} className="settings-nav-item">
                    <span className="settings-marker" data-icon={item.symbol} aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="border-t border-line px-5 py-3 md:px-5 md:py-4">
          <p className="flex items-center gap-2 text-xs font-medium" role="status">
            <span className={'size-2 rounded-full border border-muted ' + (vm.phase === 'running' ? 'bg-foreground' : '')} aria-hidden="true" />
            {phaseLabels[vm.phase]}
            {vm.hardware && vm.phase === 'running' && <span className="ml-auto font-mono text-[10px] text-muted">{vm.hardware.cpus} CPU · {vm.hardware.memoryMiB} MiB</span>}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {inactive && <button type="button" className="button button-compact" disabled={!connection} onClick={() => connection?.send({ type: 'vm-start' })}>{vm.phase === 'suspended' ? 'Resume VM' : 'Start VM'}</button>}
            {vm.phase === 'running' && <>
              <button type="button" className="button button-compact" disabled={working} onClick={() => void restart()}>Restart VM</button>
              <button type="button" className="button button-compact" onClick={() => connection?.send({ type: 'vm-stop' })}>Stop</button>
            </>}
          </div>
        </div>
      </aside>
      <main className="min-w-0">
        {settings ? (
          <form onSubmit={save} className="mx-auto flex min-h-full max-w-5xl flex-col px-5 pt-7 md:px-8 md:pt-11 lg:px-12">
            <div className="mb-6 border-b border-line pb-5">
              <h2 id="selected-section" className="text-3xl font-semibold tracking-tight md:text-4xl">{selected.label}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">{selected.description}</p>
            </div>
            <fieldset disabled={saving} className="grid min-w-0 content-start gap-4 pb-6 disabled:opacity-70" aria-labelledby="selected-section">
              {section !== 'about' && <VmSettingsFields section={section} settings={settings} onChange={(next) => { setSettings(next); setFeedback(undefined); }}
                onError={formError} exitNodes={vm.tailscale?.exitNodes} />}
              <LiveControls section={section} settings={settings} connection={connection} vm={vm} report={setFeedback} />
              {vm.settingsChanged && vm.phase === 'running' && <div className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">Restart Debian to apply saved hardware or network changes.</div>}
              {(error || vm.error || vm.diskNotice) && <p className="text-sm text-muted" role="alert">{error || vm.error || vm.diskNotice}</p>}
            </fieldset>
            <div className="settings-actions sticky bottom-0 mt-auto flex flex-wrap items-center gap-2 border-t border-line bg-canvas py-3" aria-live="polite">
              <p role={feedback?.error ? 'alert' : 'status'} className="min-w-36 basis-full text-xs text-muted md:flex-1 md:basis-auto">{feedback?.text ?? (dirty ? 'Unsaved changes' : 'Hardware and network changes apply on restart.')}</p>
              <div className="ml-auto flex flex-wrap justify-end gap-2">
                {dirty && <button type="button" className="button" disabled={saving} onClick={() => { setSettings(saved); setFeedback(undefined); }}>Discard changes</button>}
                <OpenLauncherButton />
                <button type="submit" className="button button-primary" disabled={saving || !dirty}>{saving ? 'Saving…' : 'Save settings'}</button>
              </div>
            </div>
          </form>
        ) : <p className="p-8 text-sm text-muted" role={feedback ? 'alert' : 'status'}>{feedback?.text ?? 'Loading VM settings…'}</p>}
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Options />);
