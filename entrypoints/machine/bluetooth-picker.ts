import type { GattConnection, WebBluetoothCentral } from 'unkernel/web';
import { bluetoothChannelPrefix, type BluetoothMessage, type BluetoothOperation } from '@/lib/bluetooth-protocol';
import type { VmConnection } from '@/lib/vm-client';
import { errorMessage } from '@/lib/vm-protocol';

type Unkernel = typeof import('unkernel/web');

class BluetoothPicker {
  readonly central: WebBluetoothCentral;
  readonly channel = new BroadcastChannel(bluetoothChannelPrefix + crypto.randomUUID());
  readonly links = new Map<string, GattConnection>();

  constructor(private sdk: Unkernel, services: Array<string | number>) {
    this.central = new sdk.WebBluetoothCentral({ services });
    this.central.onDevice((info) => this.send({ type: 'device', info }));
    this.central.onRemove((device) => this.send({ type: 'remove', device }));
    this.channel.onmessage = ({ data }: MessageEvent<BluetoothMessage>) => {
      if (data.type !== 'call') return;
      void this.run(data.operation).then(
        (result) => this.send({ type: 'result', id: data.id, result }),
        (error: unknown) => this.send({
          type: 'result', id: data.id, error: errorMessage(error),
          errorKind: error instanceof this.sdk.GattError ? error.kind : undefined,
        }),
      );
    };
    window.addEventListener('pagehide', () => {
      for (const connection of this.links.values()) connection.disconnect();
      this.channel.close();
    }, { once: true });
  }

  send(data: BluetoothMessage) {
    this.channel.postMessage(data);
  }

  private async run(operation: BluetoothOperation) {
    switch (operation.type) {
      case 'scan': this.central.scan(operation.enabled); return;
      case 'forget': return this.central.forget(operation.device);
      case 'connect': {
        const connection = await this.central.connect(operation.device);
        const link = crypto.randomUUID();
        this.links.set(link, connection);
        connection.onNotify((path, value) => this.send({ type: 'notify', link, path, value }));
        connection.onDisconnect(() => {
          this.links.delete(link);
          this.send({ type: 'disconnected', link });
        });
        return link;
      }
    }
    const connection = this.links.get(operation.link);
    if (!connection) throw new this.sdk.GattError('disconnected');
    switch (operation.type) {
      case 'discover': return connection.discover();
      case 'read': return connection.read(operation.path);
      case 'write': return connection.write(operation.path, operation.value, operation.withResponse);
      case 'subscribe': return connection.subscribe(operation.path, operation.enabled);
      case 'disconnect':
        this.links.delete(operation.link);
        connection.disconnect();
    }
  }
}

let picker: BluetoothPicker | undefined;

export async function pairBluetooth(sdk: Unkernel, services: string[], connection: VmConnection) {
  if (sdk.webBluetooth()?.getDevices) {
    await new sdk.WebBluetoothCentral({ services }).requestDevice();
    await connection.request({ type: 'bluetooth-refresh' });
    return;
  }
  // Some Chrome versions only expose the selected device to the page that opened the chooser.
  const bridge = picker ??= new BluetoothPicker(sdk, services);
  bridge.central.services = services;
  await bridge.central.requestDevice();
  await registerBluetoothBridge(connection);
}

export async function registerBluetoothBridge(connection: VmConnection) {
  if (!picker) return;
  await connection.request({
    type: 'bluetooth-bridge',
    channel: picker.channel.name,
    devices: picker.central.devices(),
  });
}
