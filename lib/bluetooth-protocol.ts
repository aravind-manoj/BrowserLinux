import type { GattDeviceInfo, GattErrorKind, GattPath, GattServiceInfo } from 'unkernel/web';

export const bluetoothChannelPrefix = 'browserlinux-bluetooth:';

export type BluetoothOperation =
  | { type: 'connect' | 'forget'; device: string }
  | { type: 'discover' | 'disconnect'; link: string }
  | { type: 'read'; link: string; path: GattPath }
  | { type: 'write'; link: string; path: GattPath; value: Uint8Array; withResponse: boolean }
  | { type: 'subscribe'; link: string; path: GattPath; enabled: boolean }
  | { type: 'scan'; enabled: boolean };

export type BluetoothMessage =
  | { type: 'call'; id: string; operation: BluetoothOperation }
  | { type: 'result'; id: string; result?: string | Uint8Array | GattServiceInfo[] | void; error?: string; errorKind?: GattErrorKind }
  | { type: 'device'; info: GattDeviceInfo }
  | { type: 'remove'; device: string }
  | { type: 'notify'; link: string; path: GattPath; value: Uint8Array }
  | { type: 'disconnected'; link: string };
