import type { TailscaleControlState } from 'unkernel/web';
import { browser } from 'wxt/browser';
import { isVmId } from './vm-id';
import { withoutVmAuthKey, type VmSettings } from './vm-settings';

export interface VmRecord {
  id: string;
  name: string;
  settings: VmSettings;
  deleting?: true;
}

const catalogVersion = 3;

interface VmCatalog {
  version: typeof catalogVersion;
  machines: VmRecord[];
}

export const vmCatalogKey = 'vmCatalog';
export const vmNameLength = 64;
const catalogLock = 'browserlinux-catalog';

function identityKey(vmId: string) {
  return `tailscaleIdentity:${vmId}`;
}

export function vmCatalogFromStorage(value: unknown): VmCatalog {
  const saved = value as VmCatalog | undefined;
  const machines = saved?.version === catalogVersion && Array.isArray(saved.machines) ? saved.machines : [];
  return { version: catalogVersion, machines: machines.filter((machine) => isVmId(machine?.id)) };
}

export async function loadVmCatalog(): Promise<VmCatalog> {
  const saved = await browser.storage.local.get(vmCatalogKey);
  return vmCatalogFromStorage(saved[vmCatalogKey]);
}

export async function loadVm(vmId: string) {
  const vm = (await loadVmCatalog()).machines.find(({ id }) => id === vmId);
  if (!vm) throw new Error('This virtual machine no longer exists.');
  return vm;
}

function updateCatalog<T>(update: (catalog: VmCatalog) => Promise<T>) {
  return navigator.locks.request(catalogLock, async () => update(await loadVmCatalog()));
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

export function saveVm(previous: VmRecord, name: string, settings: VmSettings) {
  return updateCatalog(async (catalog) => {
    const current = catalog.machines.find(({ id }) => id === previous.id);
    if (!current || current.deleting) throw new Error('This virtual machine is being removed or has been deleted.');
    if (current.name !== previous.name || JSON.stringify(withoutVmAuthKey(current.settings)) !== JSON.stringify(withoutVmAuthKey(previous.settings))) {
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
      const next = { ...vm, settings: withoutVmAuthKey(vm.settings) };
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
