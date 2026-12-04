import type { KernelSnapshot } from 'unkernel/web';
import { notifyBootLibrary } from './boot-library';
import { loadUnkernel } from './unkernel';
import { vmStorageName } from './vm-id';
import type { VmSettings } from './vm-settings';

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

async function readSessionHeader(vmId: string) {
  const file = await savedFile(vmId);
  if (!file || file.size < 5) return;
  const headerLength = new DataView(await file.slice(0, 4).arrayBuffer()).getUint32(0);
  const snapshotOffset = 4 + headerLength;
  if (snapshotOffset >= file.size) return;
  const text = await file.slice(4, snapshotOffset).text();
  let header: SavedSessionHeader;
  try { header = JSON.parse(text) as SavedSessionHeader; }
  catch { return; }
  if (header?.settings?.boot?.kernel) return { file, header, snapshotOffset };
}

export async function savedSessionBoot(vmId: string) {
  return (await readSessionHeader(vmId))?.header.settings.boot;
}

export async function loadSavedSession(vmId: string) {
  const session = await readSessionHeader(vmId);
  if (!session) throw new Error('The saved session is unreadable. Discard it to start the VM.');
  const { file, header, snapshotOffset } = session;
  const sdk = await loadUnkernel();
  const snapshot = sdk.decodeSnapshot(new Uint8Array(await file.slice(snapshotOffset).arrayBuffer()));
  return { header, snapshot };
}

export async function clearSavedSession(vmId: string) {
  const directory = await navigator.storage.getDirectory();
  await directory.removeEntry(sessionFileName(vmId)).catch((error: unknown) => {
    if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error;
  });
  notifyBootLibrary();
}

export async function storeSavedSession(vmId: string, header: SavedSessionHeader, snapshot: KernelSnapshot, imageStamp: string | undefined, signal: AbortSignal) {
  const sdk = await loadUnkernel();
  signal.throwIfAborted();
  const json = new TextEncoder().encode(JSON.stringify(header));
  const length = new ArrayBuffer(4);
  new DataView(length).setUint32(0, json.byteLength);
  if (imageStamp) {
    const [root, ...disks] = snapshot.disks;
    if (!root?.identity.startsWith('distro ')) throw new Error('The snapshot is missing its boot image.');
    snapshot = { ...snapshot, disks: [{ ...root, stamp: imageStamp }, ...disks] };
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
