import type { TailscaleControlState } from 'unkernel/web';
import { extensionIcons, type ColorScheme } from '@/lib/extension-icons';
import { mergeGlobalSettings, type StoredGlobalSettings } from '@/lib/global-settings';
import {
  forgetVm, globalSettingsKey, loadGlobalSettings, loadVm, loadVmCatalog, loadVmIdentity, markVmForDeletion, saveVmIdentity,
  vmCatalogKey, type VmCatalog,
} from '@/lib/vm-catalog';
import { isVmId } from '@/lib/vm-id';
import { errorMessage } from '@/lib/vm-protocol';
import { vmPageUrl } from '@/lib/vm-route';
import { requiresVmRestart } from '@/lib/vm-settings';

async function bootSettings(vmId: string) {
  const vm = await loadVm(vmId);
  if (vm.deleting) throw new Error('This VM is waiting to be deleted.');
  const [identity, global] = await Promise.all([loadVmIdentity(vmId), loadGlobalSettings()]);
  return { settings: vm.settings, identity, global };
}

export default defineBackground(() => {
  const hostUrl = browser.runtime.getURL('/vm-host.html');
  let creatingHost: Promise<void> | undefined;
  let systemScheme: ColorScheme | undefined;
  let iconUpdate = Promise.resolve();

  function syncActionIcon() {
    iconUpdate = iconUpdate.then(async () => {
      const stored = (await browser.storage.local.get(globalSettingsKey))[globalSettingsKey] as StoredGlobalSettings | undefined;
      const { theme } = mergeGlobalSettings(stored).appearance;
      const scheme = theme === 'system' ? systemScheme : theme;
      if (scheme) await browser.action.setIcon({ path: extensionIcons(scheme) });
    }).catch(console.error);
    return iconUpdate;
  }

  function ensureHost() {
    creatingHost ??= (async () => {
      const contexts = await browser.runtime.getContexts({
        contextTypes: ['OFFSCREEN_DOCUMENT'],
        documentUrls: [hostUrl],
      });
      if (!contexts.length) {
        await browser.offscreen.createDocument({
          url: 'vm-host.html',
          reasons: ['WORKERS', 'BLOBS', 'USER_MEDIA', 'AUDIO_PLAYBACK'],
          justification: 'Host local Debian VM workers, their bundled disk, guest sound, and user-approved camera and microphone devices.',
        });
      }
    })().finally(() => { creatingHost = undefined; });
    return creatingHost;
  }

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    let operation: Promise<unknown>;
    if (message?.type === 'ensure-vm-host') {
      operation = ensureHost();
    } else if (message?.type === 'system-theme' && sender.url?.startsWith(browser.runtime.getURL('/'))) {
      if (message.scheme !== 'dark' && message.scheme !== 'light') return;
      systemScheme = message.scheme;
      operation = syncActionIcon();
    } else if (sender.url === hostUrl && message?.type === 'vm-list-records') {
      operation = loadVmCatalog().then(({ machines }) => ({ records: machines.map(({ id, deleting }) => ({ id, deleting })) }));
    } else if (sender.url === hostUrl && isVmId(message?.vmId)) {
      const { vmId } = message;
      switch (message.type) {
        case 'vm-boot-settings': operation = bootSettings(vmId); break;
        case 'vm-save-identity': operation = saveVmIdentity(vmId, message.identity as TailscaleControlState, message.authKey); break;
        case 'vm-open-console': operation = browser.tabs.create({ url: vmPageUrl('/console.html', vmId) }); break;
        case 'vm-mark-deleting': operation = markVmForDeletion(vmId); break;
        case 'vm-forget': operation = forgetVm(vmId); break;
        default: return;
      }
    } else return;
    void operation.then(
      (result) => sendResponse(result ?? {}),
      (error: unknown) => sendResponse({ error: errorMessage(error) }),
    );
    return true;
  });

  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (globalSettingsKey in changes) void syncActionIcon();
    const change = changes[vmCatalogKey];
    if (!change?.newValue) return;
    const former = (change.oldValue as VmCatalog | undefined)?.machines ?? [];
    const current = (change.newValue as VmCatalog).machines;
    if (current.length !== former.length || current.some(({ id }, index) => id !== former[index]?.id)) {
      const records = current.map(({ id, deleting }) => ({ id, deleting }));
      void browser.runtime.sendMessage({ type: 'vm-catalog-changed', records }).catch(() => {});
    }
    const previousSettings = new Map(former.map(({ id, settings }) => [id, settings]));
    for (const { id, settings } of current) {
      const previous = previousSettings.get(id);
      if (!previous || JSON.stringify(previous) === JSON.stringify(settings)) continue;
      const restart = requiresVmRestart(previous, settings);
      void browser.runtime.sendMessage({ type: 'vm-settings-changed', vmId: id, settings: { sound: settings.sound, session: settings.session }, restart }).catch(() => {});
    }
  });

  browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') {
      void browser.tabs.create({ url: browser.runtime.getURL('/setup.html') }).catch(console.error);
    }
  });

  void browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);
  void syncActionIcon();
});
