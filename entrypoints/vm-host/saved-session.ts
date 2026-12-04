import type { KernelSnapshot } from 'unkernel/web';
import { vmImageStamp } from '@/lib/unkernel-release';
import { loadUnkernel } from '@/lib/unkernel';
import { vmStorageName } from '@/lib/vm-id';
import type { VmSettings } from '@/lib/vm-settings';

function sessionFileName(vmId: string) {
  return vmStorageName(vmId) + '-session.snapshot';
}

interface SavedSessionHeader {
  settings: VmSettings;
  consoleLog?: string;
}

async function savedFile(vmId: string) {
  try {
    const directory = await navigator.storage.getDirectory();
    return await (await directory.getFileHandle(sessionFileName(vmId))).getFile();
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return undefined;
    throw error;
  }
}

export async function hasSavedSession(vmId: string) {
  return !!(await savedFile(vmId))?.size;
}

export async function loadSavedSession(vmId: string) {
  const file = await savedFile(vmId);
  if (!file?.size) return;
  const headerLength = new DataView(await file.slice(0, 4).arrayBuffer()).getUint32(0);
  const snapshotOffset = 4 + headerLength;
  const header = JSON.parse(await file.slice(4, snapshotOffset).text()) as SavedSessionHeader;
  if (!header?.settings?.image) throw new Error('The saved session has invalid VM settings. Discard it to start the VM.');
  const sdk = await loadUnkernel();
  const snapshot = sdk.decodeSnapshot(new Uint8Array(await file.slice(snapshotOffset).arrayBuffer()));
  return { header, snapshot };
}

export async function clearSavedSession(vmId: string) {
  const directory = await navigator.storage.getDirectory();
  await directory.removeEntry(sessionFileName(vmId)).catch((error: unknown) => {
    if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error;
  });
}

export async function storeSavedSession(vmId: string, header: SavedSessionHeader, snapshot: KernelSnapshot, signal: AbortSignal) {
  const sdk = await loadUnkernel();
  signal.throwIfAborted();
  const json = new TextEncoder().encode(JSON.stringify(header));
  const length = new ArrayBuffer(4);
  new DataView(length).setUint32(0, json.byteLength);
  const { image } = header.settings;
  if (image.boot !== 'recovery') {
    const [root, ...disks] = snapshot.disks;
    if (!root?.identity.startsWith('distro ')) throw new Error('The snapshot is missing its boot image.');
    snapshot = { ...snapshot, disks: [{ ...root, stamp: vmImageStamp(image.id) }, ...disks] };
  }
  const directory = await navigator.storage.getDirectory();
  const handle = await directory.getFileHandle(sessionFileName(vmId), { create: true });
  const target = await handle.createWritable();
  const abort = () => { void target.abort().catch(() => {}); };
  signal.addEventListener('abort', abort, { once: true });
  try {
    signal.throwIfAborted();
    await target.write(length);
    await target.write(json);
    await target.write(sdk.encodeSnapshot(snapshot) as Uint8Array<ArrayBuffer>);
    signal.throwIfAborted();
    await target.close();
  } catch (error) {
    await target.abort().catch(() => {});
    throw error;
  } finally {
    signal.removeEventListener('abort', abort);
  }
  if (signal.aborted) await clearSavedSession(vmId);
}
