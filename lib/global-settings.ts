import { browser } from 'wxt/browser';

export interface GlobalSettings {
  appearance: { theme: 'dark' | 'light' | 'system' };
  terminal: { fontSize: number; theme: 'auto' | 'dark' | 'light' };
  keyboard: { shortcuts: boolean };
  startup: { openConsole: boolean };
  resources: { maxRunning: number; maxCpus: number; maxMemoryMiB: number };
}

export const defaultGlobalSettings: GlobalSettings = {
  appearance: { theme: 'dark' },
  terminal: { fontSize: 13, theme: 'auto' },
  keyboard: { shortcuts: true },
  startup: { openConsole: false },
  resources: { maxRunning: 2, maxCpus: 0, maxMemoryMiB: 0 },
};

export const globalSettingsKey = 'globalSettings';

export async function loadGlobalSettings(): Promise<GlobalSettings> {
  const saved = (await browser.storage.local.get(globalSettingsKey))[globalSettingsKey] as GlobalSettings | undefined;
  return saved ?? defaultGlobalSettings;
}

export function saveGlobalSettings(settings: GlobalSettings) {
  return browser.storage.local.set({ [globalSettingsKey]: settings });
}
