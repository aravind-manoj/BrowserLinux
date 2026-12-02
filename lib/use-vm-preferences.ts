import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { defaultVmSettings, legacyNetworkSettingsKey, loadVmConfiguration, vmSettingsKey, type VmSettings } from './vm-settings';

export function useVmPreferences() {
  const [settings, setSettings] = useState(defaultVmSettings);
  useEffect(() => {
    let active = true;
    function refresh() {
      void loadVmConfiguration().then(({ settings: saved }) => { if (active) setSettings(saved); }).catch(() => {});
    }
    const listen: Parameters<typeof browser.storage.onChanged.addListener>[0] = (changes, area) => {
      if (area === 'local' && (vmSettingsKey in changes || legacyNetworkSettingsKey in changes)) refresh();
    };
    refresh();
    browser.storage.onChanged.addListener(listen);
    return () => { active = false; browser.storage.onChanged.removeListener(listen); };
  }, []);
  return settings;
}

export function useExtensionTheme(theme: VmSettings['appearance']['theme']) {
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
}

export function useVmShortcuts(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    function shortcut(event: KeyboardEvent) {
      if (!event.ctrlKey || !event.altKey || event.metaKey || event.shiftKey || event.repeat || event.getModifierState('AltGraph')) return;
      const page: string | undefined = {
        KeyT: '/app.html?id=terminal&instance=' + crypto.randomUUID(),
        KeyC: '/console.html',
        KeyD: '/display.html',
      }[event.code];
      if (event.code === 'KeyS') {
        event.preventDefault();
        void browser.runtime.openOptionsPage();
      } else if (page) {
        event.preventDefault();
        void browser.tabs.create({ url: browser.runtime.getURL(page as '/app.html') });
      }
    }
    window.addEventListener('keydown', shortcut, true);
    return () => window.removeEventListener('keydown', shortcut, true);
  }, [enabled]);
}
