import { useEffect, useState } from 'react';
import { SettingsGroup } from '@/components/settings-controls';
import { Button } from '@/components/ui/button';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { loadUnkernel } from '@/lib/unkernel';
import type { PeripheralStatus } from '@/lib/vm-protocol';
import { splitList, type VmSettings } from '@/lib/vm-settings';
import { pairBluetooth } from './bluetooth-picker';
import { useVmAction } from '@/lib/use-vm-action';
import { Actions, type LiveControlProps } from './control-actions';

export function PeripheralControls({ connection, vm, report, kind, settings }: LiveControlProps & {
  kind: 'serial' | 'usb' | 'bluetooth'; settings: Pick<VmSettings, 'bluetooth'>;
}) {
  const [sdk, setSdk] = useState<typeof import('unkernel/web')>();
  const [devices, setDevices] = useState<PeripheralStatus>();
  const [btAvailable, setBtAvailable] = useState<boolean>();
  const [slot, setSlot] = useState(-1);
  const { busy, perform } = useVmAction(report);
  const running = vm.phase === 'running';
  const slots = kind === 'bluetooth' ? [] : devices?.[kind] ?? [];

  async function refresh() {
    if (connection) setDevices(await connection.request({ type: 'device-status' }));
  }

  useEffect(() => {
    let active = true;
    void loadUnkernel().then(async (api) => {
      if (!active) return;
      setSdk(api);
      if (kind !== 'bluetooth') return;
      const available = await api.webBluetoothAvailable();
      if (active) setBtAvailable(available);
    }).catch(() => {});
    return () => { active = false; };
  }, [kind]);

  useEffect(() => {
    if (!connection || !running) {
      setDevices(undefined);
      return;
    }
    const client = connection;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      if (!document.hidden) {
        const state = await client.request({ type: 'device-status' }).catch(() => undefined);
        if (active && state) setDevices(state);
      }
      if (active) timer = setTimeout(() => void poll(), 1500);
    }
    void poll();
    return () => { active = false; clearTimeout(timer); };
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
      {kind !== 'bluetooth' && slots.map((port) => (
        <div className="flex items-center justify-between gap-4 px-4 py-3 sm:px-5" key={port.slot}>
          <div><p className="text-sm font-medium">{port.label}</p><p className="mt-1 text-xs text-muted-foreground">{port.error ?? (port.attached ? port.state : 'Available')}</p></div>
          {port.attached && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void perform(async () => {
            await connection?.request({ type: 'device-detach', device: kind, slot: port.slot });
            await refresh();
          })}>Disconnect</Button>}
        </div>
      ))}
      {kind === 'bluetooth' && devices?.bluetooth.devices.map((device) => (
        <div className="flex items-center justify-between gap-4 px-4 py-3 sm:px-5" key={device.id}>
          <div><p className="text-sm font-medium">{device.name}</p><p className="mt-1 text-xs text-muted-foreground">{device.connected ? 'Connected to guest' : 'Available to guest'}</p></div>
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void perform(async () => {
            await connection?.request({ type: 'bluetooth-forget', id: device.id });
            await refresh();
          })}>Forget</Button>
        </div>
      ))}
      <Actions>
        {!!slots.length && <NativeSelect aria-label="Guest device slot" className="max-w-48" value={slot} onChange={(event) => setSlot(Number(event.target.value))}>
          <NativeSelectOption value={-1}>First free port</NativeSelectOption>
          {slots.map((port) => <NativeSelectOption key={port.slot} value={port.slot} disabled={port.attached}>Port {port.slot + 1}</NativeSelectOption>)}
        </NativeSelect>}
        <Button type="button" variant="outline" size="sm" disabled={!canConnect || busy || (kind !== 'bluetooth' && slots.every((item) => item.attached))} onClick={connectDevice}>
          {kind === 'bluetooth' ? 'Pair device…' : 'Connect device…'}
        </Button>
        <span className="text-xs text-muted-foreground">{blocker || (!running ? 'Start the VM to connect devices.' : !active ? 'Enable the controller and reboot the VM.' : '')}</span>
      </Actions>
      {kind === 'bluetooth' && !!sdk?.webBluetooth() && !sdk.webBluetooth()?.getDevices && (
        <p className="px-4 py-3 text-xs text-muted-foreground sm:px-5">Keep this Settings tab open while the VM uses the Bluetooth connection.</p>
      )}
    </SettingsGroup>
  );
}
