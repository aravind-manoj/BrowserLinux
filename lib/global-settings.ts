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

export type StoredGlobalSettings = { [Section in keyof GlobalSettings]?: Partial<GlobalSettings[Section]> };

export function mergeGlobalSettings(current?: StoredGlobalSettings): GlobalSettings {
  const { theme } = { ...defaultGlobalSettings.appearance, ...current?.appearance };
  const { fontSize, theme: terminalTheme } = { ...defaultGlobalSettings.terminal, ...current?.terminal };
  return {
    appearance: { theme },
    terminal: { fontSize, theme: terminalTheme },
    keyboard: { ...defaultGlobalSettings.keyboard, ...current?.keyboard },
    startup: { ...defaultGlobalSettings.startup, ...current?.startup },
    resources: { ...defaultGlobalSettings.resources, ...current?.resources },
  };
}
