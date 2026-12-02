import type { TailscaleControlState } from 'unkernel/web';
import { loadTailscaleIdentity, saveTailscaleIdentity } from '@/lib/debian-kernel';
import { legacyNetworkSettingsKey, loadVmConfiguration, mergeVmSettings, saveVmSettings, setupPendingKey, vmSettingsKey, type VmSettings } from '@/lib/vm-settings';

export default defineBackground(() => {
  const hostUrl = browser.runtime.getURL('/vm-host.html');
  let creatingHost: Promise<void> | undefined;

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
          justification: 'Host the local Debian VM, its bundled disk, guest sound, and user-approved camera and microphone devices.',
        });
      }
    })().finally(() => { creatingHost = undefined; });
    return creatingHost;
  }

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    let operation: Promise<unknown>;
    if (message?.type === 'ensure-vm-host') {
      operation = ensureHost();
    } else if (sender.url === hostUrl && message?.type === 'vm-boot-settings') {
      operation = Promise.all([loadVmConfiguration(), loadTailscaleIdentity()])
        .then(([{ settings }, identity]) => ({ settings, identity }));
    } else if (sender.url === hostUrl && message?.type === 'vm-save-identity') {
      const identity = message.identity as TailscaleControlState;
      operation = saveTailscaleIdentity(identity).then(async () => {
        if (!identity.authorized || !message.authKey) return;
        const { settings } = await loadVmConfiguration();
        if (settings.network.authKey === message.authKey) {
          await saveVmSettings({ ...settings, network: { ...settings.network, authKey: '' } });
        }
      });
    } else if (sender.url === hostUrl && message?.type === 'vm-open-console') {
      operation = browser.tabs.create({ url: browser.runtime.getURL('/console.html') });
    } else {
      return;
    }
    void operation.then(
      (result) => sendResponse(result ?? {}),
      (error: unknown) => sendResponse({ error: error instanceof Error ? error.message : String(error) }),
    );
    return true;
  });

  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && [vmSettingsKey, legacyNetworkSettingsKey].some((key) => key in changes)) {
      const previous = mergeVmSettings(changes[vmSettingsKey]?.oldValue as VmSettings | undefined);
      void loadVmConfiguration().then(({ settings }) => {
        const sections = ['cpu', 'memory', 'distro', 'storage', 'display', 'serial', 'bluetooth', 'usb'] as const;
        const restart = sections.some((section) => JSON.stringify(previous[section]) !== JSON.stringify(settings[section]))
          || (['playback', 'microphone', 'camera'] as const).some((device) => previous.sound[device] !== settings.sound[device])
          || JSON.stringify({ ...previous.network, authKey: '' }) !== JSON.stringify({ ...settings.network, authKey: '' })
          || (!!settings.network.authKey && settings.network.authKey !== previous.network.authKey);
        return browser.runtime.sendMessage({ type: 'vm-settings-changed', settings: { sound: settings.sound, session: settings.session }, restart });
      }).catch(() => {});
    }
  });

  browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') {
      void browser.storage.local.set({ [setupPendingKey]: true })
        .then(() => browser.tabs.create({ url: browser.runtime.getURL('/setup.html') }))
        .catch(console.error);
    }
  });

  void browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);
});
