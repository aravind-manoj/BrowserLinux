import type { GattCentral, GattConnection, GattDeviceInfo, GattPath, GattServiceInfo } from 'unkernel/web';
import type { BluetoothMessage, BluetoothOperation } from '@/lib/bluetooth-protocol';

type Result = Extract<BluetoothMessage, { type: 'result' }>;
type Link = { device: string; disconnected(): void; notify(path: GattPath, value: Uint8Array): void };
type Unkernel = typeof import('unkernel/web');

export class BluetoothBridge implements GattCentral {
  readonly label = 'BrowserLinux Bluetooth';
  readonly #channel: BroadcastChannel;
  readonly #pending = new Map<string, (response?: Result) => void>();
  readonly #known = new Map<string, GattDeviceInfo>();
  readonly #links = new Map<string, Link>();
  readonly #add = new Set<(info: GattDeviceInfo) => void>();
  readonly #remove = new Set<(id: string) => void>();

  constructor(readonly name: string, devices: GattDeviceInfo[], private sdk: Unkernel) {
    this.#channel = new BroadcastChannel(name);
    this.update(devices);
    this.#channel.onmessage = ({ data }: MessageEvent<BluetoothMessage>) => {
      if (data.type === 'result') this.#pending.get(data.id)?.(data);
      else if (data.type === 'device') this.#remember(data.info);
      else if (data.type === 'remove') this.#forget(data.device);
      else if (data.type === 'notify') this.#links.get(data.link)?.notify(data.path, data.value);
      else if (data.type === 'disconnected') this.#links.get(data.link)?.disconnected();
    };
  }

  update(devices: GattDeviceInfo[]) {
    const ids = new Set(devices.map(({ id }) => id));
    for (const id of this.#known.keys()) if (!ids.has(id)) this.#forget(id);
    for (const device of devices) this.#remember(device);
  }

  devices() { return [...this.#known.values()]; }
  connected(id: string) { return [...this.#links.values()].some((link) => link.device === id); }
  onDevice(listener: (info: GattDeviceInfo) => void) { this.#add.add(listener); return () => { this.#add.delete(listener); }; }
  onRemove(listener: (id: string) => void) { this.#remove.add(listener); return () => { this.#remove.delete(listener); }; }
  forget(device: string) { return this.#call<void>({ type: 'forget', device }); }
  scan(enabled: boolean) { void this.#call<void>({ type: 'scan', enabled }).catch(() => {}); }

  async connect(device: string): Promise<GattConnection> {
    const link = await this.#call<string>({ type: 'connect', device });
    const notifications = new Set<(path: GattPath, value: Uint8Array) => void>();
    const disconnects = new Set<() => void>();
    this.#links.set(link, {
      device,
      notify: (path, value) => { for (const listener of notifications) listener(path, value); },
      disconnected: () => {
        this.#links.delete(link);
        for (const listener of disconnects) listener();
      },
    });
    return {
      discover: () => this.#call<GattServiceInfo[]>({ type: 'discover', link }),
      read: (path) => this.#call<Uint8Array>({ type: 'read', link, path }),
      write: (path, value, withResponse) => this.#call<void>({ type: 'write', link, path, value, withResponse }),
      subscribe: (path, enabled) => this.#call<void>({ type: 'subscribe', link, path, enabled }),
      onNotify: (listener) => { notifications.add(listener); return () => { notifications.delete(listener); }; },
      onDisconnect: (listener) => { disconnects.add(listener); return () => { disconnects.delete(listener); }; },
      disconnect: () => {
        if (this.#links.delete(link)) void this.#call<void>({ type: 'disconnect', link }).catch(() => {});
      },
    };
  }

  close() {
    for (const [id, link] of this.#links) {
      this.#channel.postMessage({ type: 'call', id: crypto.randomUUID(), operation: { type: 'disconnect', link: id } } satisfies BluetoothMessage);
      link.disconnected();
    }
    for (const settle of this.#pending.values()) settle();
    this.#channel.close();
  }

  #remember(info: GattDeviceInfo) {
    this.#known.set(info.id, info);
    for (const listener of this.#add) listener(info);
  }

  #forget(id: string) {
    this.#known.delete(id);
    for (const listener of this.#remove) listener(id);
  }

  #call<T>(operation: BluetoothOperation): Promise<T> {
    return new Promise((resolve, reject) => {
      const id = crypto.randomUUID();
      const settle = (message?: Result) => {
        clearTimeout(timeout);
        this.#pending.delete(id);
        if (!message) reject(new this.sdk.GattError('disconnected', 'Bluetooth is no longer connected to Settings.'));
        else if (message.error) reject(new this.sdk.GattError(message.errorKind ?? 'failed', message.error));
        else resolve(message.result as T);
      };
      const timeout = setTimeout(settle, 15_000);
      this.#pending.set(id, settle);
      try {
        this.#channel.postMessage({ type: 'call', id, operation } satisfies BluetoothMessage);
      } catch {
        settle();
      }
    });
  }
}
