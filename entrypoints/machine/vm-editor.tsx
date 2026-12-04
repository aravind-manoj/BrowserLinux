import { useEffect, useState, type FormEvent } from 'react';
import { BrandLogo } from '@/components/brand-logo';
import { OpenVmManagerButton } from '@/components/open-vm-manager-button';
import { SettingRow, SettingsGroup, SettingsMenuButton } from '@/components/settings-controls';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from '@/components/ui/native-select';
import { VmStatus } from '@/components/vm-status';
import { settingsMenu, VmSettingsFields, type SettingsSection } from '@/components/vm-settings-fields';
import { saveVm, vmNameLength, type VmRecord } from '@/lib/vm-catalog';
import { useVmView } from '@/lib/use-vm-view';
import { cn } from '@/lib/utils';
import { errorMessage, type VmControlAction, type VmState } from '@/lib/vm-protocol';
import { allowLoginServer, formatRam, loadBootImage, prepareVmSettings, vmImageLabel, VmSettingsError } from '@/lib/vm-settings';
import { LiveControls } from './live-controls';
import { registerBluetoothBridge } from './bluetooth-picker';
import { useVmAction, type Feedback } from './control-actions';

const settingsSections = settingsMenu.flatMap(({ sections }) => sections);

export function VmEditor({ machine }: { machine: VmRecord }) {
  const [section, setSection] = useState<SettingsSection>(() => settingsSections.find(({ id }) => '#' + id === location.hash)?.id ?? 'general');
  const [settings, setSettings] = useState(machine.settings);
  const [saved, setSaved] = useState(machine);
  const [name, setName] = useState(machine.name);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>();
  const [vm, setVm] = useState<VmState>({ phase: 'idle' });
  const { connection, error } = useVmView(machine.id, (event) => {
    if (event.type === 'vm-state') setVm(event.state);
    if (event.type === 'error') setFeedback({ error: true, text: event.message });
  });
  const selected = settingsSections.find(({ id }) => id === section)!;
  const dirty = name !== saved.name || (saved.settings !== settings && JSON.stringify(saved.settings) !== JSON.stringify(settings));
  const inactive = vm.phase === 'idle' || vm.phase === 'stopped' || vm.phase === 'failed' || vm.phase === 'suspended';
  const activeImage = vm.phase === 'running' ? vm.hardware?.image : undefined;
  const imageName = vmImageLabel(activeImage ?? saved.settings.image);
  const { busy, perform } = useVmAction(setFeedback);

  useEffect(() => { document.title = `${machine.name} settings · BrowserLinux`; }, [machine.name]);
  useEffect(() => {
    if (connection && vm.phase === 'running') void registerBluetoothBridge(connection).catch(() => {});
  }, [connection, vm.phase]);

  function select(id: SettingsSection) {
    setSection(id);
    setFeedback(undefined);
    history.replaceState(null, '', '#' + id);
  }

  function formError(error: unknown) {
    if (error instanceof VmSettingsError) select(error.section);
    setFeedback({ error: true, text: errorMessage(error) });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setFeedback(undefined);
    try {
      const next = prepareVmSettings(settings);
      await allowLoginServer(next.network);
      if (next.image.id !== saved.settings.image.id || next.image.boot !== saved.settings.image.boot) await loadBootImage(next.image);
      const record = await saveVm(saved, name, next);
      setSettings(record.settings);
      setSaved(record);
      setName(record.name);
      setFeedback({ error: false, text: 'Settings saved.' });
    } catch (failure) {
      formError(failure);
    } finally {
      setSaving(false);
    }
  }

  function control(action: VmControlAction) {
    if (connection) void perform(() => connection.request({ type: 'vm-control', vmId: machine.id, action }));
  }

  return (
    <div className="settings-layout min-h-dvh">
      <aside className="settings-rail">
        <div className="flex items-center gap-3 px-5 pt-6 pb-4 md:px-6 md:pt-8">
          <BrandLogo />
          <div className="min-w-0"><h1 className="truncate text-xl leading-tight font-semibold tracking-tight">{machine.name}</h1><p className="text-xs text-muted-foreground">{imageName}</p></div>
        </div>
        <div className="px-5 pb-4 md:hidden">
          <Label className="sr-only" htmlFor="setting-category">Settings category</Label>
          <NativeSelect id="setting-category" value={section} onChange={(event) => select(event.target.value as SettingsSection)}>
            {settingsMenu.map((group) => (
              <NativeSelectOptGroup key={group.label} label={group.label}>
                {group.sections.map(({ id, label }) => <NativeSelectOption key={id} value={id}>{label}</NativeSelectOption>)}
              </NativeSelectOptGroup>
            ))}
          </NativeSelect>
        </div>
        <nav aria-label="VM settings" className="hidden min-h-0 flex-1 space-y-5 overflow-y-auto px-3 pb-4 md:block">
          {settingsMenu.map((group) => (
            <div key={group.label}>
              <p className="mb-1 px-3 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{group.label}</p>
              {group.sections.map(({ id, label, icon: Icon }) => (
                <SettingsMenuButton key={id} current={section === id ? 'page' : undefined} onClick={() => select(id)}>
                  <Icon aria-hidden="true" />{label}
                </SettingsMenuButton>
              ))}
            </div>
          ))}
        </nav>
        <div className="border-t border-border px-5 py-3 md:px-5 md:py-4">
          <p className="flex flex-wrap items-center gap-2 text-xs font-medium">
            <VmStatus phase={vm.phase} />
            {vm.hardware && vm.phase === 'running' && <span className="ml-auto font-mono text-[10px] text-muted-foreground">{vm.hardware.cpus} vCPU · {formatRam(vm.hardware.memoryMiB)}</span>}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {inactive && <Button type="button" size="sm" disabled={!connection || busy} onClick={() => control('start')}>{vm.phase === 'suspended' ? 'Resume VM' : 'Start VM'}</Button>}
            {vm.phase === 'running' && <>
              <Button type="button" variant="warning" size="sm" disabled={!connection || busy} onClick={() => control('restart')}>Restart VM</Button>
              <Button type="button" variant="destructive-outline" size="sm" disabled={!connection || busy} onClick={() => control('stop')}>Stop</Button>
            </>}
          </div>
        </div>
      </aside>
      <main className="min-w-0">
        <form onSubmit={save} className="mx-auto flex min-h-full max-w-5xl flex-col px-5 pt-7 md:px-8 md:pt-11 lg:px-12">
          <div className="mb-6 border-b border-border pb-5">
            <h2 id="selected-section" className="text-3xl font-semibold tracking-tight md:text-4xl">{selected.label}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{selected.description}</p>
          </div>
          <fieldset disabled={saving} className="grid min-w-0 content-start gap-4 pb-6 disabled:opacity-70" aria-labelledby="selected-section">
            {section === 'general' && <SettingsGroup title="Virtual machine">
              <SettingRow label="VM name">
                <Input required maxLength={vmNameLength} value={name} onChange={(event) => { setName(event.target.value); setFeedback(undefined); }} />
              </SettingRow>
            </SettingsGroup>}
            {section !== 'about' && section !== 'general' && <VmSettingsFields section={section} settings={settings} onChange={(next) => { setSettings(next); setFeedback(undefined); }}
              exitNodes={vm.tailscale?.exitNodes} />}
            <LiveControls section={section} settings={settings} vmId={machine.id} vmName={machine.name} imageName={imageName} connection={connection} vm={vm} report={setFeedback} />
            {vm.settingsChanged && vm.phase === 'running' && <Alert variant="warning"><AlertDescription>Restart this VM to apply saved image, hardware, or network changes.</AlertDescription></Alert>}
            {(error || vm.error || vm.diskNotice) && <Alert variant={error || vm.error ? 'destructive' : 'warning'}><AlertDescription>{error || vm.error || vm.diskNotice}</AlertDescription></Alert>}
          </fieldset>
          <div className="sticky bottom-0 mt-auto flex flex-wrap items-center gap-2 border-t border-border bg-background py-3" aria-live="polite">
            <p role={feedback?.error ? 'alert' : 'status'} className={cn('min-w-36 basis-full text-xs text-muted-foreground md:flex-1 md:basis-auto',
              dirty && 'text-warning', feedback && (feedback.error ? 'text-destructive' : 'text-success'))}>
              {feedback?.text ?? (dirty ? 'Unsaved changes' : 'Image, hardware, and network changes apply on restart.')}
            </p>
            <div className="ml-auto flex flex-wrap justify-end gap-2">
              {dirty && <Button type="button" variant="outline" disabled={saving} onClick={() => { setSaved(machine); setSettings(machine.settings); setName(machine.name); setFeedback(undefined); }}>Discard changes</Button>}
              <OpenVmManagerButton />
              <Button type="submit" disabled={saving || !dirty}>{saving ? 'Saving…' : 'Save settings'}</Button>
            </div>
          </div>
        </form>
      </main>
    </div>
  );
}
