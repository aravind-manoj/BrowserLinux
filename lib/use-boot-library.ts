import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { bootLibraryChannel, loadInstalledKernels, type InstalledKernel } from './boot-library';
import { loadBootUsage, vmCatalogKey } from './vm-catalog';
import { errorMessage } from './vm-protocol';

export function useBootLibrary(checkUsage = false) {
  const [library, setLibrary] = useState<{ kernels?: InstalledKernel[]; used?: ReadonlySet<string>; error?: string }>({});

  useEffect(() => {
    let revision = 0;
    function refresh() {
      const current = ++revision;
      void Promise.allSettled([loadInstalledKernels(), checkUsage ? loadBootUsage() : undefined]).then(([downloads, usage]) => {
        if (current !== revision) return;
        if (downloads.status === 'rejected') {
          setLibrary({ error: errorMessage(downloads.reason) });
        } else if (usage.status === 'rejected') {
          setLibrary({ kernels: downloads.value, error: errorMessage(usage.reason) });
        } else {
          setLibrary({ kernels: downloads.value, used: usage.value });
        }
      });
    }

    const channel = new BroadcastChannel(bootLibraryChannel);
    channel.addEventListener('message', refresh);
    window.addEventListener('focus', refresh);
    const catalogChanged: Parameters<typeof browser.storage.onChanged.addListener>[0] = (changes, area) => {
      if (area === 'local' && vmCatalogKey in changes) refresh();
    };
    if (checkUsage) browser.storage.onChanged.addListener(catalogChanged);
    refresh();
    return () => {
      revision++;
      channel.close();
      window.removeEventListener('focus', refresh);
      if (checkUsage) browser.storage.onChanged.removeListener(catalogChanged);
    };
  }, [checkUsage]);

  return library;
}
