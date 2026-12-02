import type { GattDeviceInfo, KernelHandle, UsbDeviceKey, WebBluetoothCentral, WebSerialBackend } from 'unkernel/web';
import { loadUnkernel } from '@/lib/unkernel';
import type { PeripheralStatus, SerialKey } from '@/lib/vm-protocol';
import { splitList, type VmSettings } from '@/lib/vm-settings';
import { BluetoothBridge } from './bluetooth-bridge';

function sameSerial(a: SerialKey, b: SerialKey) {
  return a.usbVendorId === b.usbVendorId && a.usbProductId === b.usbProductId
    && a.bluetoothServiceClassId === b.bluetoothServiceClassId;
}

function requireUnique<T>(matches: T[], label: string) {
  if (matches.length !== 1) {
    throw new Error(matches.length ? 'Several devices have the same identifiers. Disconnect the other devices and try again.' : label + ' was not shared with the VM.');
  }
  return matches[0]!;
}

export class Peripherals {
  #central?: WebBluetoothCentral | BluetoothBridge;

  constructor(private vm: KernelHandle, private settings: VmSettings) {}

  status(): PeripheralStatus {
    return {
      serial: (this.vm.serial?.states ?? []).map((port) => ({
        slot: port.slot,
        label: port.info?.label || port.device,
        attached: port.attached,
        state: port.phase,
        error: port.error,
      })),
      usb: (this.vm.usb?.states ?? []).map((port) => ({
        slot: port.slot,
        label: port.info?.label || 'USB port ' + (port.slot + 1),
        attached: port.attached,
        state: port.phase,
        error: port.error,
      })),
      bluetooth: {
        enabled: !!this.vm.bluetooth,
        devices: this.#central?.devices().map((device) => ({
          id: device.id,
          name: device.name || 'Bluetooth device',
          connected: this.#central?.connected(device.id) ?? false,
        })) ?? [],
      },
    };
  }

  async restore() {
    const sdk = await loadUnkernel();
    if (this.settings.serial.reconnect && this.vm.serial) {
      for (const port of await sdk.webSerial()?.getPorts() ?? []) {
        if (this.vm.serial.states.every((slot) => slot.attached)) break;
        this.vm.serial.attach(sdk.webSerialBackend(port));
      }
    }
    if (this.settings.usb.reconnect && this.vm.usb) {
      for (const device of await sdk.webUsb()?.getDevices() ?? []) {
        if (this.vm.usb.states.every((slot) => slot.attached)) break;
        await this.vm.usb.attach(sdk.webUsbBackend(device)).catch(console.warn);
      }
    }
    if (this.vm.bluetooth && !sdk.webBluetoothBlocker() && sdk.webBluetooth()?.getDevices) await this.refreshBluetooth();
  }

  async attachSerial(key: SerialKey, slot?: number) {
    const serial = this.vm.serial;
    if (!serial) throw new Error('Enable serial ports and restart Debian.');
    const sdk = await loadUnkernel();
    const ports = await sdk.webSerial()?.getPorts() ?? [];
    const port = requireUnique(ports.filter((item) => sameSerial(item.getInfo(), key)), 'The serial port');
    if (serial.states.some((state) => (serial.backend(state.slot) as WebSerialBackend | undefined)?.port === port)) {
      throw new Error('That serial port is already attached.');
    }
    return serial.attach(sdk.webSerialBackend(port), slot);
  }

  async attachUsb(key: UsbDeviceKey, slot?: number) {
    const usb = this.vm.usb;
    if (!usb) throw new Error('Enable USB ports and restart Debian.');
    const sdk = await loadUnkernel();
    const devices = await sdk.webUsb()?.getDevices() ?? [];
    const id = JSON.stringify(key);
    const device = requireUnique(devices.filter((item) => JSON.stringify(sdk.webUsbKey(item)) === id), 'The USB device');
    if (usb.states.some(({ attached, info }) => attached && info?.vendorId === key.vendorId
      && info.productId === key.productId && info.serialNumber === key.serialNumber && info.productName === key.productName)) {
      throw new Error('That USB device is already attached.');
    }
    return usb.attach(sdk.webUsbBackend(device), { slot });
  }

  detach(device: 'serial' | 'usb', slot: number) {
    return this.vm[device]?.detach(slot);
  }

  async refreshBluetooth() {
    const adapter = this.vm.bluetooth;
    if (!adapter) throw new Error('Enable the Bluetooth adapter and restart Debian.');
    const sdk = await loadUnkernel();
    const api = sdk.webBluetooth();
    if (!api?.getDevices) throw new Error('Open Settings to connect a Bluetooth device.');
    if (!(this.#central instanceof sdk.WebBluetoothCentral)) {
      if (this.#central instanceof BluetoothBridge) this.#central.close();
      this.#central = new sdk.WebBluetoothCentral({ services: splitList(this.settings.bluetooth.services) });
      await adapter.attach(new sdk.VirtualLeController({ central: this.#central }));
    }
    await this.#central.init();
  }

  async attachBluetoothBridge(channel: string, devices: GattDeviceInfo[]) {
    const adapter = this.vm.bluetooth;
    if (!adapter) throw new Error('Enable the Bluetooth adapter and restart Debian.');
    const previous = this.#central;
    if (previous instanceof BluetoothBridge && previous.name === channel) { previous.update(devices); return; }
    const sdk = await loadUnkernel();
    const bridge = new BluetoothBridge(channel, devices, sdk);
    try {
      await adapter.attach(new sdk.VirtualLeController({ central: bridge }));
      this.#central = bridge;
      if (previous instanceof BluetoothBridge) previous.close();
    } catch (error) {
      bridge.close();
      throw error;
    }
  }

  async detachBluetoothBridge(channel: string) {
    const bridge = this.#central;
    if (!(bridge instanceof BluetoothBridge) || bridge.name !== channel) return;
    this.#central = undefined;
    try { await this.vm.bluetooth?.detach(); } finally { bridge.close(); }
  }

  close() {
    if (this.#central instanceof BluetoothBridge) this.#central.close();
  }

  async forgetBluetooth(id: string) {
    await this.#central?.forget(id);
  }
}
