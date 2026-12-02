import type { DisplayFrame, GattDeviceInfo, TailscaleStatus, UsbDeviceKey } from 'unkernel/web';
import type { AppDisplay } from './app-display';
import type { publicNetworkSettings } from './vm-settings';

export const vmPortPrefix = 'browserlinux-view:';

export interface AppListing {
  id: string;
  name: string;
  description?: string;
  kind: 'terminal' | 'graphical';
}

export interface VmState {
  phase: 'idle' | 'starting' | 'running' | 'suspending' | 'suspended' | 'stopping' | 'stopped' | 'failed';
  settings?: ReturnType<typeof publicNetworkSettings>;
  hardware?: { cpus: number; memoryMiB: number; transport: string; display: boolean; audio: boolean };
  tailscale?: Pick<TailscaleStatus, 'state' | 'authURL' | 'error' | 'exitNode' | 'exitNodes'>;
  settingsChanged?: boolean;
  identityNotice?: string;
  diskNotice?: string;
  error?: string;
}

export interface RunningApp {
  instanceId: string;
  name: string;
  number: number;
  tabId?: number;
}

export interface DiskStatus {
  exists: boolean;
  size?: number;
  bytes?: number;
  quota?: number;
  usage?: number;
  persistent: boolean;
}

export interface DeviceSlot {
  slot: number;
  label: string;
  attached: boolean;
  state: string;
  error?: string;
}

export type SerialKey = { usbVendorId?: number; usbProductId?: number; bluetoothServiceClassId?: number | string };

export interface PeripheralStatus {
  serial: DeviceSlot[];
  usb: DeviceSlot[];
  bluetooth: { enabled: boolean; devices: { id: string; name: string; connected: boolean }[] };
}

interface VmCommands {
  'app-display': { args: { key?: string }; result: AppDisplay };
  'diagnostics': { args: object; result: { log: string; cmdline?: string } };
  'disk-status': { args: object; result: DiskStatus };
  'disk-export': { args: object; result: Blob };
  'disk-import': { args: { file: Blob }; result: number };
  'disk-reset': { args: object; result: void };
  'vm-restart': { args: object; result: void };
  'vm-suspend': { args: object; result: void };
  'vm-discard-session': { args: object; result: void };
  'disk-sync': { args: object; result: void };
  'device-status': { args: object; result: PeripheralStatus };
  'serial-attach': { args: { key: SerialKey; slot?: number }; result: number };
  'usb-attach': { args: { key: UsbDeviceKey; slot?: number }; result: number };
  'device-detach': { args: { device: 'serial' | 'usb'; slot: number }; result: void };
  'bluetooth-refresh': { args: object; result: void };
  'bluetooth-bridge': { args: { channel: string; devices: GattDeviceInfo[] }; result: void };
  'bluetooth-forget': { args: { id: string }; result: void };
  'audio-resume': { args: object; result: void };
  'tailscale-logout': { args: object; result: void };
  'display-frame': { args: { since?: string }; result: { sequence?: string; frame?: DisplayFrame | null } };
  'preview-fetch': { args: { path: string }; result: { status: number; contentType: string; body: Blob; location?: string } };
}

export type VmCommand = {
  [Type in keyof VmCommands]: { type: Type } & VmCommands[Type]['args'];
}[keyof VmCommands];

export type VmCommandResult<Command extends VmCommand = VmCommand> = VmCommands[Command['type']]['result'];

export type DisplayInput =
  | { action: 'key' | 'button'; code: number; down: boolean }
  | { action: 'move'; x: number; y: number; dx: number; dy: number }
  | { action: 'wheel'; clicks: number }
  | { action: 'release' };

export type GraphicsEvent =
  | { type: 'wayland-connected' }
  | { type: 'wayland-data'; bytes: Uint8Array }
  | { type: 'wayland-closed' };

export type ViewRequest =
  | { type: 'vm-start' }
  | { type: 'vm-stop' }
  | { type: 'refresh-apps' }
  | { type: 'open-app'; accelerated?: boolean }
  | { type: 'end-app'; instanceId: string }
  | { type: 'terminal-input'; data: string }
  | { type: 'terminal-resize'; cols: number; rows: number }
  | { type: 'wayland-write'; bytes: Uint8Array }
  | { type: 'display-input'; input: DisplayInput }
  | { type: 'vm-request'; id: string; command: VmCommand };

export type ViewEvent =
  | { type: 'vm-state'; state: VmState }
  | { type: 'apps'; apps: AppListing[] }
  | { type: 'running-apps'; apps: RunningApp[] }
  | { type: 'app'; app: AppListing }
  | { type: 'app-attached'; number: number }
  | { type: 'app-ended'; message: string }
  | { type: 'error'; message: string }
  | { type: 'terminal-data'; data: string }
  | { type: 'vm-result'; id: string; result?: VmCommandResult; error?: string }
  | GraphicsEvent;

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
