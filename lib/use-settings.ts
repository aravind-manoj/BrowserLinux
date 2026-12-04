import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { defaultGlobalSettings, globalSettingsKey, loadGlobalSettings, type GlobalSettings } from './global-settings';
import { extensionIcons, type ColorScheme } from './extension-icons';
import { loadVmCatalog, vmCatalogKey } from './vm-catalog';
import { errorMessage } from './vm-protocol';
import { vmPageUrl, type VmPage } from './vm-route';

const vmShortcuts: Partial<Record<string, VmPage>> = { KeyC: '/console.html', KeyD: '/display.html' };

function useStoredSettings<T>(key: string, load: () => Promise<T>) {
  const [value, setValue] = useState<T>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    let revision = 0;
    function refresh() {
      const current = ++revision;
      void load().then((saved) => {
        if (!active || current !== revision) return;
        setValue(saved);
        setError('');
      }, (failure: unknown) => {
        if (active && current === revision) setError(errorMessage(failure));
      });
    }
    const listen: Parameters<typeof browser.storage.onChanged.addListener>[0] = (changes, area) => {
      if (area === 'local' && key in changes) refresh();
    };
    browser.storage.onChanged.addListener(listen);
    refresh();
    return () => { active = false; browser.storage.onChanged.removeListener(listen); };
  }, [key, load]);
  return { value, error };
}

export function useVmCatalog() {
  const { value: catalog, error } = useStoredSettings(vmCatalogKey, loadVmCatalog);
  return { catalog, error };
}

export function useGlobalPreferences() {
  return useStoredSettings(globalSettingsKey, loadGlobalSettings).value ?? defaultGlobalSettings;
}

export function useExtensionTheme(theme: GlobalSettings['appearance']['theme']) {
  const [system, setSystem] = useState<ColorScheme>(() => window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  const scheme = theme === 'system' ? system : theme;

  useEffect(() => {
    if (theme !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: light)');
    const update = () => setSystem(media.matches ? 'light' : 'dark');
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [theme]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', scheme === 'dark');
    const favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (favicon) favicon.href = '/' + extensionIcons(scheme)[32];
    if (theme === 'system') void browser.runtime.sendMessage({ type: 'system-theme', scheme }).catch(() => {});
  }, [scheme, theme]);

  return scheme;
}

export function useVmShortcuts(enabled: boolean, vmId?: string) {
  useEffect(() => {
    if (!enabled) return;
    function shortcut(event: KeyboardEvent) {
      if (!event.ctrlKey || !event.altKey || event.metaKey || event.shiftKey || event.repeat || event.getModifierState('AltGraph')) return;
      const page = vmShortcuts[event.code];
      if (event.code === 'KeyS') {
        event.preventDefault();
        void browser.runtime.openOptionsPage();
      } else if (page && vmId) {
        event.preventDefault();
        void browser.tabs.create({ url: vmPageUrl(page, vmId) });
      }
    }
    window.addEventListener('keydown', shortcut, true);
    return () => window.removeEventListener('keydown', shortcut, true);
  }, [enabled, vmId]);
}
