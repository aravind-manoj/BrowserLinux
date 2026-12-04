import type { TailscaleControlState } from 'unkernel/web';
import { browser } from 'wxt/browser';
import { mergeGlobalSettings, type GlobalSettings, type StoredGlobalSettings } from './global-settings';
import { legacyDiskName, legacySnapshotName, legacyVmId } from './vm-id';
import { mergeVmSettings, type NetworkSettings, type StoredVmSettings, type VmSettings } from './vm-settings';

export interface VmRecord {
  id: string;
  name: string;
  settings: VmSettings;
  deleting?: true;
}

export interface VmCatalog {
  version: 2;
  machines: VmRecord[];
}

type StoredVmCatalog = VmCatalog | { version: 1; machines: (Omit<VmRecord, 'settings'> & { settings: StoredVmSettings })[] };

export const vmCatalogKey = 'vmCatalog';
export const globalSettingsKey = 'globalSettings';
export const vmNameLength = 64;
const catalogLock = 'browserlinux-catalog';
const legacyKeys = ['vmSettings', 'networkSettings', 'tailscaleIdentity'] as const;

type LegacySettings = StoredVmSettings & StoredGlobalSettings & { appearance?: { showConsole?: boolean } };

function identityKey(vmId: string) {
  return `tailscaleIdentity:${vmId}`;
}

async function hasLegacyStorage() {
  const root = await navigator.storage.getDirectory();
  try {
    if ((await (await root.getFileHandle(legacySnapshotName)).getFile()).size > 0) return true;
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error;
  }
  try {
    // unkernel stores the named data disk and its version in kwdisk/.
    const disks = await root.getDirectoryHandle('kwdisk') as FileSystemDirectoryHandle & { keys(): AsyncIterableIterator<string> };
    for await (const name of disks.keys()) {
      if (name.startsWith(legacyDiskName + '-')) return true;
    }
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error;
  }
  return false;
}

async function readCatalog() {
  return (await browser.storage.local.get(vmCatalogKey))[vmCatalogKey] as StoredVmCatalog | undefined;
}

export async function loadVmCatalog(): Promise<VmCatalog> {
  const current = await readCatalog();
  if (current?.version === 2) return current;
  return navigator.locks.request(catalogLock, async () => {
    const saved = await browser.storage.local.get([vmCatalogKey, globalSettingsKey, ...legacyKeys]);
    const previous = saved[vmCatalogKey] as StoredVmCatalog | undefined;
    if (previous?.version === 2) return previous;
    if (previous) {
      const catalog: VmCatalog = {
        version: 2,
        machines: previous.machines.map((machine) => ({ ...machine, settings: mergeVmSettings(machine.settings) })),
      };
      await browser.storage.local.set({ [vmCatalogKey]: catalog, [globalSettingsKey]: mergeGlobalSettings(saved[globalSettingsKey] as StoredGlobalSettings) });
      return catalog;
    }
    const legacy = saved.vmSettings as LegacySettings | undefined;
    const network = saved.networkSettings as Partial<NetworkSettings> | undefined;
    const identity = saved.tailscaleIdentity as TailscaleControlState | undefined;
    const machines: VmRecord[] = legacy || network || identity || await hasLegacyStorage() ? [{
      id: legacyVmId, name: 'Debian', settings: mergeVmSettings({ ...legacy, network: legacy?.network ?? network }),
    }] : [];
    const catalog: VmCatalog = { version: 2, machines };
    await browser.storage.local.set({
      [vmCatalogKey]: catalog,
      [globalSettingsKey]: mergeGlobalSettings((saved[globalSettingsKey] as StoredGlobalSettings | undefined) ?? { ...legacy, startup: { openConsole: !!legacy?.appearance?.showConsole } }),
      ...(identity ? { [identityKey(legacyVmId)]: identity } : {}),
    });
    await browser.storage.local.remove([...legacyKeys]);
    return catalog;
  });
}

export async function loadGlobalSettings() {
  await loadVmCatalog();
  const saved = (await browser.storage.local.get(globalSettingsKey))[globalSettingsKey] as StoredGlobalSettings | undefined;
  return mergeGlobalSettings(saved);
}

export function saveGlobalSettings(settings: GlobalSettings) {
  return browser.storage.local.set({ [globalSettingsKey]: settings });
}

export async function loadVm(vmId: string) {
  const vm = (await loadVmCatalog()).machines.find(({ id }) => id === vmId);
  if (!vm) throw new Error('This virtual machine no longer exists.');
  return vm;
}

async function updateCatalog<T>(update: (catalog: VmCatalog) => Promise<T>) {
  await loadVmCatalog();
  return navigator.locks.request(catalogLock, async () => {
    const catalog = await readCatalog();
    if (catalog?.version !== 2) throw new Error('Could not load the VM catalog.');
    return update(catalog);
  });
}

export function vmName(value: string) {
  const name = value.trim();
  if (!name || name.length > vmNameLength) throw new Error(`Enter a name with up to ${vmNameLength} characters.`);
  return name;
}

export function createVm(name: string, settings: VmSettings) {
  const vm: VmRecord = { id: crypto.randomUUID(), name: vmName(name), settings };
  return updateCatalog(async (catalog) => {
    await browser.storage.local.set({ [vmCatalogKey]: { ...catalog, machines: [...catalog.machines, vm] } });
    return vm;
  });
}

function withoutAuthKey(settings: VmSettings) {
  return { ...settings, network: { ...settings.network, authKey: '' } };
}

export function saveVm(previous: VmRecord, name: string, settings: VmSettings) {
  return updateCatalog(async (catalog) => {
    const current = catalog.machines.find(({ id }) => id === previous.id);
    if (!current || current.deleting) throw new Error('This virtual machine is being removed or has been deleted.');
    if (current.name !== previous.name || JSON.stringify(withoutAuthKey(current.settings)) !== JSON.stringify(withoutAuthKey(previous.settings))) {
      throw new Error('These settings changed in another tab. Reload this page before saving.');
    }
    if (settings.network.authKey === previous.settings.network.authKey) {
      settings = { ...settings, network: { ...settings.network, authKey: current.settings.network.authKey } };
    }
    const vm: VmRecord = { id: previous.id, name: vmName(name), settings };
    await browser.storage.local.set({ [vmCatalogKey]: { ...catalog, machines: catalog.machines.map((record) => record.id === vm.id ? vm : record) } });
    return vm;
  });
}

export async function loadVmIdentity(vmId: string) {
  const key = identityKey(vmId);
  return (await browser.storage.local.get(key))[key] as TailscaleControlState | undefined;
}

export function saveVmIdentity(vmId: string, identity: TailscaleControlState, authKey?: string) {
  return updateCatalog(async (catalog) => {
    const vm = catalog.machines.find(({ id }) => id === vmId);
    if (!vm || vm.deleting) return;
    const writes: Record<string, unknown> = { [identityKey(vmId)]: identity };
    if (identity.authorized && authKey && vm.settings.network.authKey === authKey) {
      const next = { ...vm, settings: withoutAuthKey(vm.settings) };
      writes[vmCatalogKey] = { ...catalog, machines: catalog.machines.map((record) => record.id === vmId ? next : record) };
    }
    await browser.storage.local.set(writes);
  });
}

export function markVmForDeletion(vmId: string) {
  return updateCatalog(async (catalog) => {
    const vm = catalog.machines.find(({ id }) => id === vmId);
    if (!vm || vm.deleting) return;
    await browser.storage.local.set({ [vmCatalogKey]: {
      ...catalog, machines: catalog.machines.map((record) => record.id === vmId ? { ...record, deleting: true } : record),
    } });
  });
}

export function forgetVm(vmId: string) {
  return updateCatalog(async (catalog) => {
    if (!catalog.machines.some((vm) => vm.id === vmId && vm.deleting)) return;
    await browser.storage.local.remove(identityKey(vmId));
    await browser.storage.local.set({ [vmCatalogKey]: { ...catalog, machines: catalog.machines.filter(({ id }) => id !== vmId) } });
  });
}
