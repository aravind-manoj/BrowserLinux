import { useEffect, useRef, useState, type ReactNode } from 'react';
import { browser } from 'wxt/browser';
import { fieldClass, SettingsGroup } from '@/components/settings-controls';
import { type SettingsSection } from '@/components/vm-settings-fields';
import { loadUnkernel } from '@/lib/unkernel';
import type { VmConnection } from '@/lib/vm-client';
import { errorMessage, type DeviceSlot, type DiskStatus, type PeripheralStatus, type VmState } from '@/lib/vm-protocol';
import { splitList, tailnetLoginUrl, type VmSettings } from '@/lib/vm-settings';
import { pairBluetooth } from './bluetooth-picker';

function bytes(value?: number) {
  if (value === undefined) return '—';
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  const unit = Math.min(4, Math.max(0, Math.floor(Math.log(Math.max(value, 1)) / Math.log(1024))));
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value / (1024 ** unit)) + ' ' + units[unit];
}

type Feedback = { error: boolean; text: string };
interface LiveProps {
  connection?: VmConnection;
  vm: VmState;
  report(feedback: Feedback): void;
}

function useAction(report: LiveProps['report']) {
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  async function perform(action: () => Promise<unknown>, success?: string) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      await action();
      if (success) report({ error: false, text: success });
    } catch (error) {
      report({ error: true, text: errorMessage(error) });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return { busy, perform };
}

function Actions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2 px-4 py-3.5 sm:px-5">{children}</div>;
}

function StorageControls({ connection, vm, report }: LiveProps) {
  const [disk, setDisk] = useState<DiskStatus>();
  const [version, setVersion] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const { busy, perform } = useAction(report);
  const releaseAllowed = ['idle', 'stopped', 'failed'].includes(vm.phase);

  useEffect(() => {
    let active = true;
    void connection?.request({ type: 'disk-status' }).then((result) => { if (active) setDisk(result); }).catch(() => {});
    return () => { active = false; };
  }, [connection, vm.phase, version]);

  async function download() {
    if (!connection) return;
    const backup = await connection.request({ type: 'disk-export' });
    const url = URL.createObjectURL(backup);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'browserlinux-data.kwsparse.gz';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  return (
    <SettingsGroup title="Browser storage">
      <dl className="grid grid-cols-2 gap-4 px-4 py-4 sm:grid-cols-4 sm:px-5">
        {([
          ['Disk capacity', bytes(disk?.size)], ['Data on disk', bytes(disk?.bytes)],
          ['Browser usage', bytes(disk?.usage)], ['Browser quota', bytes(disk?.quota)],
        ] as const).map(([label, value]) => (
          <div key={label}><dt className="text-xs text-muted">{label}</dt><dd className="mt-1 font-mono text-sm">{value}</dd></div>
        ))}
      </dl>
      <Actions>
        <button type="button" className="button button-compact" disabled={!connection || busy || !disk?.exists} onClick={() => void perform(download, 'Disk backup exported.')}>Export disk</button>
        <button type="button" className="button button-compact" disabled={!connection || busy || !releaseAllowed} onClick={() => input.current?.click()}>Import disk</button>
        <input ref={input} type="file" accept=".kwsparse,.kwsparse.gz,.gz" hidden onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file || !connection || !window.confirm('Replace the current data disk with this backup?')) return;
          void perform(async () => {
            await connection.request({ type: 'disk-import', file });
            setVersion((value) => value + 1);
          }, 'Disk imported. The next boot will use the restored files.');
        }} />
        <button type="button" className="button button-compact" disabled={!connection || busy || !releaseAllowed || !disk?.exists} onClick={() => {
          if (!connection || !window.confirm('Delete the Debian data disk and all saved files in it?')) return;
          void perform(async () => {
            await connection.request({ type: 'disk-reset' });
            setVersion((value) => value + 1);
          }, 'Data disk reset.');
        }}>Reset disk</button>
        <button type="button" className="button button-compact" disabled={!connection || busy || vm.phase !== 'running'} onClick={() => void perform(async () => {
          await connection?.request({ type: 'disk-sync' });
          setVersion((value) => value + 1);
        }, 'Guest files synced.')}>Sync</button>
        {busy && <span role="status" className="text-xs text-muted">Working…</span>}
      </Actions>
      <p className="px-4 py-3 text-xs leading-relaxed text-muted sm:px-5">
        Saved in Chrome’s origin-private file system{disk?.persistent ? ' with persistent storage.' : '.'}
        {!releaseAllowed && ' Stop the VM and discard any saved session before replacing the disk.'}
      </p>
    </SettingsGroup>
  );
}

function PeripheralControls({ connection, vm, report, kind, settings }: LiveProps & {
  kind: 'serial' | 'usb' | 'bluetooth'; settings: VmSettings;
}) {
  const [sdk, setSdk] = useState<typeof import('unkernel/web')>();
  const [devices, setDevices] = useState<PeripheralStatus>();
  const [btAvailable, setBtAvailable] = useState<boolean>();
  const [slot, setSlot] = useState(-1);
  const { busy, perform } = useAction(report);
  const running = vm.phase === 'running';
  const slots = kind === 'bluetooth' ? [] : devices?.[kind] ?? [];

  async function refresh() {
    if (connection) setDevices(await connection.request({ type: 'device-status' }));
  }

  useEffect(() => {
    let active = true;
    void loadUnkernel().then((api) => {
      if (!active) return;
      setSdk(api);
      if (kind === 'bluetooth') void api.webBluetoothAvailable().then((available) => { if (active) setBtAvailable(available); });
    }).catch(() => {});
    return () => { active = false; };
  }, [kind]);

  useEffect(() => {
    if (!connection || !running) { setDevices(undefined); return; }
    let active = true;
    const read = () => { void connection.request({ type: 'device-status' }).then((state) => { if (active) setDevices(state); }).catch(() => {}); };
    read();
    const timer = setInterval(read, 1500);
    return () => { active = false; clearInterval(timer); };
  }, [connection, running]);

  function connectDevice() {
    if (!connection || !sdk || busy) return;
    const goal = slot >= 0 ? slot : undefined;
    void perform(async () => {
      try {
        if (kind === 'serial') {
          const port = await sdk.webSerial()?.requestPort();
          if (!port) throw new Error('Web Serial is unavailable here.');
          await connection.request({ type: 'serial-attach', key: port.getInfo(), slot: goal });
        } else if (kind === 'usb') {
          const device = await sdk.webUsb()?.requestDevice({ filters: [] });
          if (!device) throw new Error('WebUSB is unavailable here.');
          await connection.request({ type: 'usb-attach', key: sdk.webUsbKey(device), slot: goal });
        } else {
          await pairBluetooth(sdk, splitList(settings.bluetooth.services), connection);
        }
        await refresh();
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error;
      }
    });
  }

  const blocker = sdk && (
    kind === 'serial' ? sdk.webSerialBlocker() : kind === 'usb' ? sdk.webUsbBlocker() :
    sdk.webBluetoothBlocker() || (btAvailable === false ? 'Chrome does not see a Bluetooth adapter.' : undefined)
  );
  const active = kind === 'bluetooth' ? devices?.bluetooth.enabled : slots.length > 0;
  const canConnect = running && active && !blocker && !!sdk;
  return (
    <SettingsGroup title={kind === 'bluetooth' ? 'Paired devices' : 'Guest ports'}>
      {slots.map((port: DeviceSlot) => (
        <div className="flex items-center justify-between gap-4 px-4 py-3 sm:px-5" key={port.slot}>
          <div><p className="text-sm font-medium">{port.label}</p><p className="mt-1 text-xs text-muted">{port.error ?? (port.attached ? port.state : 'Available')}</p></div>
          {port.attached && <button type="button" className="button button-compact" disabled={busy} onClick={() => void perform(async () => {
            if (kind === 'bluetooth') return;
            await connection?.request({ type: 'device-detach', device: kind, slot: port.slot });
            await refresh();
          })}>Disconnect</button>}
        </div>
      ))}
      {kind === 'bluetooth' && devices?.bluetooth.devices.map((device) => (
        <div className="flex items-center justify-between gap-4 px-4 py-3 sm:px-5" key={device.id}>
          <div><p className="text-sm font-medium">{device.name}</p><p className="mt-1 text-xs text-muted">{device.connected ? 'Connected to guest' : 'Available to guest'}</p></div>
          <button type="button" className="button button-compact" disabled={busy} onClick={() => void perform(async () => {
            await connection?.request({ type: 'bluetooth-forget', id: device.id });
            await refresh();
          })}>Forget</button>
        </div>
      ))}
      <Actions>
        {!!slots.length && <select aria-label="Guest device slot" className={fieldClass + ' max-w-48'} value={slot} onChange={(event) => setSlot(Number(event.target.value))}>
          <option value={-1}>First free port</option>
          {slots.map((port) => <option key={port.slot} value={port.slot} disabled={port.attached}>Port {port.slot + 1}</option>)}
        </select>}
        <button type="button" className="button button-compact" disabled={!canConnect || busy || (kind !== 'bluetooth' && slots.every((item) => item.attached))} onClick={connectDevice}>
          {kind === 'bluetooth' ? 'Pair device…' : 'Connect device…'}
        </button>
        <span className="text-xs text-muted">{blocker || (!running ? 'Start Debian to connect devices.' : !active ? 'Enable the controller and restart Debian.' : '')}</span>
      </Actions>
      {kind === 'bluetooth' && !!sdk?.webBluetooth() && !sdk.webBluetooth()?.getDevices && (
        <p className="px-4 py-3 text-xs text-muted sm:px-5">Keep this Settings tab open while Debian uses the Bluetooth connection.</p>
      )}
    </SettingsGroup>
  );
}

function NetworkControls({ connection, vm, report }: LiveProps) {
  const [port, setPort] = useState(8000);
  const { busy, perform } = useAction(report);
  const url = tailnetLoginUrl(vm.tailscale?.authURL, vm.settings?.controlUrl);
  return (
    <>
      {vm.tailscale && (
        <SettingsGroup title="Tailnet status">
          <Actions>
            <span className="mr-auto text-sm text-muted">{vm.tailscale.error || vm.tailscale.state.replaceAll('-', ' ')}</span>
            {url && <a className="button button-compact" href={url} target="_blank" rel="noreferrer">Sign in to Tailscale</a>}
            <button type="button" className="button button-compact" disabled={busy || vm.tailscale.state !== 'running'} onClick={() => {
              if (window.confirm('Sign the Debian guest out of its tailnet?')) void perform(async () => { await connection?.request({ type: 'tailscale-logout' }); });
            }}>Sign out</button>
          </Actions>
        </SettingsGroup>
      )}
      <SettingsGroup title="Guest web server">
        <div className="grid gap-2 px-4 py-3.5 sm:px-5">
          <p className="text-xs leading-relaxed text-muted">Preview a server listening in Debian, such as python3 -m http.server 8000.</p>
          <div className="flex items-center gap-2">
            <input aria-label="Guest server port" type="number" min={1} max={65535} value={Number.isNaN(port) ? '' : port} className={fieldClass + ' max-w-27 font-mono'} onChange={(event) => setPort(event.target.valueAsNumber)} />
            <button type="button" className="button" disabled={!Number.isInteger(port) || port < 1 || port > 65535}
              onClick={() => void browser.tabs.create({ url: browser.runtime.getURL('/preview.html') + '?port=' + port })}>Open preview</button>
          </div>
        </div>
      </SettingsGroup>
    </>
  );
}

function MediaControls({ connection, vm, report }: LiveProps) {
  const { busy, perform } = useAction(report);
  function request(kind: 'audio' | 'video') {
    void perform(async () => {
      const stream = await navigator.mediaDevices.getUserMedia({ [kind]: true });
      stream.getTracks().forEach((track) => track.stop());
      await connection?.request({ type: 'audio-resume' }).catch(() => {});
    }, kind === 'audio' ? 'Microphone authorization updated.' : 'Camera authorization updated.');
  }
  return (
    <SettingsGroup title="Chrome device access">
      <Actions>
        <button type="button" className="button button-compact" disabled={busy || !navigator.mediaDevices} onClick={() => request('audio')}>Allow microphone</button>
        <button type="button" className="button button-compact" disabled={busy || !navigator.mediaDevices} onClick={() => request('video')}>Allow camera</button>
        <button type="button" className="button button-compact" disabled={busy || !connection || vm.phase !== 'running' || !vm.hardware?.audio} onClick={() => void perform(async () => { await connection?.request({ type: 'audio-resume' }); })}>Resume audio</button>
      </Actions>
    </SettingsGroup>
  );
}

function SessionControls({ connection, vm, report }: LiveProps) {
  const { busy, perform } = useAction(report);
  return (
    <SettingsGroup title="Saved session">
      <Actions>
        <button type="button" className="button button-compact" disabled={!connection || busy || vm.phase !== 'running'} onClick={() => void perform(async () => {
          await connection?.request({ type: 'vm-suspend' });
        }, 'Session saved.')}>Suspend now</button>
        <button type="button" className="button button-compact" disabled={!connection || busy || vm.phase !== 'suspended'} onClick={() => connection?.send({ type: 'vm-start' })}>Resume session</button>
        <button type="button" className="button button-compact" disabled={!connection || busy || vm.phase !== 'suspended'} onClick={() => {
          if (window.confirm('Discard the saved memory and running processes? Disk files will be kept.')) {
            void perform(async () => { await connection?.request({ type: 'vm-discard-session' }); }, 'Saved session discarded.');
          }
        }}>Discard session</button>
      </Actions>
      <p className="px-4 py-3 text-xs leading-relaxed text-muted sm:px-5">Resume restores guest memory and detachable terminals. Graphical tabs and open network connections end at suspend.</p>
    </SettingsGroup>
  );
}

function Diagnostics({ connection, vm, report }: LiveProps) {
  const [data, setData] = useState<{ log: string; cmdline?: string }>();
  const { busy, perform } = useAction(report);
  return (
    <>
      <SettingsGroup title="Bundled system">
        <dl className="grid gap-3 px-4 py-4 text-sm sm:px-5">
          <div className="flex justify-between gap-4"><dt>Guest</dt><dd className="text-muted">Debian 13 · ARM64</dd></div>
          <div className="flex justify-between gap-4"><dt>Runtime</dt><dd><a className="text-link" href="https://github.com/pithings/unkernel/releases/tag/v0.3.0-261130-3ef745b" target="_blank" rel="noreferrer">unkernel 3ef745b</a></dd></div>
          <div className="flex justify-between gap-4"><dt>Transport</dt><dd className="text-muted">{vm.hardware?.transport ?? 'VM stopped'}</dd></div>
        </dl>
      </SettingsGroup>
      <SettingsGroup title="Kernel diagnostics">
        <Actions>
          <button type="button" className="button button-compact" disabled={!connection || busy} onClick={() => void perform(async () => {
            if (connection) setData(await connection.request({ type: 'diagnostics' }));
          })}>Read log</button>
          <button type="button" className="button button-compact" onClick={() => void browser.tabs.create({ url: browser.runtime.getURL('/console.html') })}>Open console</button>
          {data?.log && <button type="button" className="button button-compact" onClick={() => void perform(() => navigator.clipboard.writeText(data.log), 'Copied the kernel log.')}>Copy log</button>}
        </Actions>
        {data && <pre className="max-h-96 overflow-auto p-4 font-mono text-xs wrap-anywhere whitespace-pre-wrap text-muted sm:px-5">{data.cmdline && data.cmdline + '\n\n'}{data.log.trim() || 'The VM has no log yet.'}</pre>}
      </SettingsGroup>
    </>
  );
}

export function LiveControls({ section, settings, ...props }: LiveProps & { section: SettingsSection; settings: VmSettings }) {
  switch (section) {
    case 'storage': return <StorageControls {...props} />;
    case 'serial': case 'usb': case 'bluetooth': return <PeripheralControls key={section} kind={section} settings={settings} {...props} />;
    case 'network': return <NetworkControls {...props} />;
    case 'sound': return <MediaControls {...props} />;
    case 'session': return <SessionControls {...props} />;
    case 'display': return (
      <SettingsGroup title="Guest screen">
        <Actions><button type="button" className="button button-compact" onClick={() => void browser.tabs.create({ url: browser.runtime.getURL('/display.html') })}>Open display</button></Actions>
      </SettingsGroup>
    );
    case 'about': return <Diagnostics {...props} />;
    default: return null;
  }
}
