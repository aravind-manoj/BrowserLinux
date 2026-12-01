import { browser } from 'wxt/browser';

export interface NetworkSettings {
  mode: 'offline' | 'tailscale';
  exitNode: string;
}

export const networkSettingsKey = 'networkSettings';
const defaultSettings: NetworkSettings = { mode: 'offline', exitNode: '' };

export async function loadNetworkSettings(): Promise<NetworkSettings> {
  const saved = (await browser.storage.local.get(networkSettingsKey))[networkSettingsKey];
  return (saved as NetworkSettings | undefined) ?? defaultSettings;
}

export function saveNetworkSettings(settings: NetworkSettings) {
  return browser.storage.local.set({ [networkSettingsKey]: settings });
}

export function isValidExitNode(name: string) {
  if (!name || name.length > 253) return false;
  const parts = name.replace(/\.$/, '').split('.');
  if (!parts.every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part))) return false;
  if (!/^[\d.]+$/.test(name)) return true;
  const octets = parts.map(Number);
  const [first, second = 0] = octets;
  return octets.length === 4 && octets.every((part) => part <= 255)
    && first === 100 && second >= 64 && second <= 127;
}
