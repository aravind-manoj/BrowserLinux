import { browser } from 'wxt/browser';

export interface NetworkSettings {
  mode: 'offline' | 'tailscale' | 'wisp';
  wispServers: string;
  tailscaleWithWisp: boolean;
  exitNode: string;
  hostname: string;
  acceptRoutes: boolean;
  controlUrl: string;
  controlKey: string;
  authKey: string;
}

export interface VmSettings {
  cpu: { cores: number; jit: boolean; worker: boolean; verbose: boolean; cmdline: string };
  memory: { mib: number; allowFallback: boolean };
  distro: { boot: 'debian' | 'safe' | 'base' };
  storage: { enabled: boolean; gib: number };
  network: NetworkSettings;
  display: {
    enabled: boolean; resolution: string; gpu: boolean; gl: boolean; vk: boolean; va: boolean;
    appMode: 'background' | 'accelerated'; appScale: number;
  };
  sound: { playback: boolean; muted: boolean; microphone: boolean; camera: boolean };
  serial: { ports: number; reconnect: boolean };
  bluetooth: { enabled: boolean; services: string };
  usb: { ports: number; reconnect: boolean };
  appearance: { theme: 'dark' | 'light' | 'system'; wallpaper: 'plain' | 'grid' | 'bands' | 'custom'; image: string; dim: number; blur: boolean; showConsole: boolean };
  terminal: { fontSize: number; theme: 'auto' | 'dark' | 'light'; transparent: boolean };
  session: { idleSeconds: number; warnOnClose: boolean };
  keyboard: { shortcuts: boolean };
}

export const cpuChoices = [1, 2, 4, 8, 16] as const;
export const memoryChoices = [64, 128, 256, 384, 512, 768, 1024, 1536, 2048, 3072, 4096] as const;
export const displayResolutions = ['640x480', '800x600', '1024x768', '1280x720', '1600x900', '1920x1080'] as const;
export const gibibyte = 1024 ** 3;
export const minimumDiskGiB = 4;
export const dataDiskName = 'browserlinux-debian';
export const vmLockName = 'browserlinux-debian';
export const vmSettingsKey = 'vmSettings';
export const setupPendingKey = 'setupPending';
export const legacyNetworkSettingsKey = 'networkSettings';

export const defaultVmSettings: VmSettings = {
  cpu: { cores: 0, jit: true, worker: true, verbose: false, cmdline: '' },
  memory: { mib: 0, allowFallback: true },
  distro: { boot: 'debian' },
  storage: { enabled: true, gib: minimumDiskGiB },
  network: {
    mode: 'offline', wispServers: '', tailscaleWithWisp: false, exitNode: '', hostname: 'browserlinux',
    acceptRoutes: false, controlUrl: '', controlKey: '', authKey: '',
  },
  display: { enabled: false, resolution: '1024x768', gpu: true, gl: true, vk: true, va: true, appMode: 'background', appScale: 1 },
  sound: { playback: false, muted: false, microphone: false, camera: false },
  serial: { ports: 0, reconnect: false },
  bluetooth: { enabled: false, services: '' },
  usb: { ports: 0, reconnect: false },
  appearance: { theme: 'dark', wallpaper: 'grid', image: '', dim: 45, blur: false, showConsole: false },
  terminal: { fontSize: 13, theme: 'auto', transparent: false },
  session: { idleSeconds: -1, warnOnClose: false },
  keyboard: { shortcuts: true },
};

type StoredSettings = { [Section in keyof VmSettings]?: Partial<VmSettings[Section]> };

export function mergeVmSettings(current?: StoredSettings): VmSettings {
  const settings = { ...defaultVmSettings };
  function merge<Section extends keyof VmSettings>(section: Section) {
    settings[section] = { ...settings[section], ...current?.[section] };
  }
  (Object.keys(settings) as (keyof VmSettings)[]).forEach(merge);
  return settings;
}

export async function loadVmConfiguration(): Promise<{ settings: VmSettings; setupPending: boolean }> {
  const saved = await browser.storage.local.get([vmSettingsKey, legacyNetworkSettingsKey, setupPendingKey]);
  const current = saved[vmSettingsKey] as StoredSettings | undefined;
  const legacy = saved[legacyNetworkSettingsKey] as Partial<NetworkSettings> | undefined;
  return {
    settings: mergeVmSettings({ ...current, network: current?.network ?? legacy }),
    setupPending: saved[setupPendingKey] === true,
  };
}

export function saveVmSettings(settings: VmSettings, completeSetup = false) {
  return browser.storage.local.set({
    [vmSettingsKey]: settings,
    ...(completeSetup ? { [setupPendingKey]: false } : {}),
  });
}

export function tailnetEnabled(network: Pick<NetworkSettings, 'mode' | 'tailscaleWithWisp'>) {
  return network.mode === 'tailscale' || (network.mode === 'wisp' && network.tailscaleWithWisp);
}

export async function allowLoginServer(network: NetworkSettings) {
  if (!tailnetEnabled(network) || !network.controlUrl || network.controlKey) return;
  const url = new URL(network.controlUrl);
  if (url.origin === 'https://controlplane.tailscale.com') return;
  const granted = await browser.permissions.request({ origins: [`https://${url.hostname}/*`] });
  if (!granted) throw new VmSettingsError('network', 'Allow access to the login server or enter its public Noise key.');
}

export function tailnetLoginUrl(authUrl?: string, controlUrl?: string) {
  const url = URL.parse(authUrl ?? '');
  if (url?.protocol !== 'https:') return;
  if (url.origin === 'https://login.tailscale.com' || url.origin === URL.parse(controlUrl ?? '')?.origin) return url.href;
}

export function publicNetworkSettings({ authKey: _authKey, ...network }: NetworkSettings) {
  return network;
}

export function vmNeedsWorker(settings: VmSettings) {
  return settings.cpu.cores > 1 || settings.storage.enabled;
}

export function recommendedCpuCount(threads: number) {
  return Math.min(4, Math.max(1, Math.floor(threads / 2)));
}

export function withRecommendedPerformance(settings: VmSettings): VmSettings {
  return {
    ...settings,
    cpu: { ...settings.cpu, cores: 0, jit: true, worker: true },
    memory: { ...settings.memory, mib: 0, allowFallback: true },
    display: { ...settings.display, gpu: true, gl: true, vk: true, va: true, appScale: 1 },
  };
}

export function splitList(value: string) {
  return value.split(/[\s,]+/).filter(Boolean);
}

export class VmSettingsError extends Error {
  constructor(readonly section: keyof VmSettings, message: string) {
    super(message);
  }
}

function isValidExitNode(name: string) {
  if (!name || name.length > 253) return false;
  const parts = name.replace(/\.$/, '').split('.');
  if (!parts.every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part))) return false;
  if (!/^[\d.]+$/.test(name)) return true;
  const octets = parts.map(Number);
  const [first, second = 0] = octets;
  return octets.length === 4 && octets.every((part) => part <= 255)
    && first === 100 && second >= 64 && second <= 127;
}

function prepareNetwork(input: NetworkSettings): NetworkSettings {
  const network = {
    ...input,
    wispServers: splitList(input.wispServers).join(', '),
    exitNode: input.exitNode.trim().toLowerCase(),
    hostname: input.hostname.trim().toLowerCase(),
    controlUrl: input.controlUrl.trim().replace(/\/+$/, ''),
    controlKey: input.controlKey.trim(),
    authKey: input.authKey.trim(),
  };
  if (network.mode === 'wisp') {
    const servers = splitList(network.wispServers);
    if (!servers.length || !servers.every((server) => {
      const url = URL.parse(server);
      return url?.protocol === 'wss:' && !url.username && !url.password && !url.hash;
    })) throw new VmSettingsError('network', 'Enter one or more secure Wisp WebSocket URLs beginning with wss://.');
  }
  if (!tailnetEnabled(network)) return network;
  if (network.exitNode && !isValidExitNode(network.exitNode)) {
    throw new VmSettingsError('network', 'Enter the exit node’s device name, MagicDNS name, or Tailscale IPv4 address.');
  }
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(network.hostname)) {
    throw new VmSettingsError('network', 'Enter a device name with up to 63 letters, numbers, or hyphens.');
  }
  if (network.controlUrl) {
    const url = URL.parse(network.controlUrl);
    if (url?.protocol !== 'https:' || url.username || url.password || url.hash || url.search) {
      throw new VmSettingsError('network', 'Enter an HTTPS address for the login server.');
    }
  }
  if (network.controlKey && !/^mkey:[a-f0-9]{64}$/i.test(network.controlKey)) {
    throw new VmSettingsError('network', 'Enter the login server’s public Noise key beginning with mkey:.');
  }
  return network;
}

export function prepareVmSettings(settings: VmSettings): VmSettings {
  if (!Number.isFinite(settings.storage.gib) || settings.storage.gib < minimumDiskGiB || settings.storage.gib > 1024) {
    throw new VmSettingsError('storage', `Enter a data disk capacity between ${minimumDiskGiB} and 1024 GiB.`);
  }
  const bluetooth = { ...settings.bluetooth, services: splitList(settings.bluetooth.services).join(', ') };
  if (!splitList(bluetooth.services).every((id) => /^(?:[a-f0-9]{4}|[a-f0-9]{8}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(id))) {
    throw new VmSettingsError('bluetooth', 'Enter Bluetooth service UUIDs separated by commas.');
  }
  return { ...settings, bluetooth, network: prepareNetwork(settings.network) };
}
