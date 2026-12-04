import type { WorkerKernel } from 'unkernel/web';
import { legacyVmId, vmStorageName } from '@/lib/vm-id';
import { loadUnkernel } from '@/lib/unkernel';
import type { DiskStatus } from '@/lib/vm-protocol';
import type { DiskJob } from './data-disk-worker';

function diskPointerFile(vmId: string) {
  return vmId === legacyVmId ? 'browserlinux-active-disk' : vmStorageName(vmId) + '-active-disk';
}

export async function activeDiskName(vmId: string) {
  const name = vmStorageName(vmId);
  const directory = await navigator.storage.getDirectory();
  try {
    const file = await (await directory.getFileHandle(diskPointerFile(vmId))).getFile();
    const alternate = name + '-import';
    return (await file.text()) === alternate ? alternate : name;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return name;
    throw error;
  }
}

export async function diskStatus(vmId: string, vm?: WorkerKernel): Promise<DiskStatus> {
  const sdk = await loadUnkernel();
  const name = await activeDiskName(vmId);
  const [info, estimate, persistent] = await Promise.all([
    sdk.dataDiskInfo({ backend: 'opfs', name, bytes: true }),
    navigator.storage.estimate(),
    navigator.storage.persisted(),
  ]);
  return {
    exists: info.exists,
    size: vm?.disks[0]?.size ?? info.size,
    bytes: info.bytes,
    quota: estimate.quota,
    usage: estimate.usage,
    persistent,
  };
}

function diskJob<Result extends Blob | number>(job: DiskJob): Promise<Result> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./data-disk-worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      worker.terminate();
      if (data.error) reject(new Error(data.error));
      else resolve(data.result);
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(event.message || 'The data disk worker failed.'));
    };
    worker.postMessage(job);
  });
}

export function withStoppedDisk<T>(vmId: string, task: () => Promise<T>) {
  return navigator.locks.request(vmStorageName(vmId), { ifAvailable: true }, (lock) => {
    if (!lock) throw new Error('The VM or one of its disk operations is still running.');
    return task();
  });
}

export async function exportDisk(vmId: string, vm?: WorkerKernel) {
  if (vm?.disks[0]) {
    if (!(await vm.sync({ timeout: 10_000 }))) throw new Error('Debian could not confirm the disk was synced. Stop the VM and try again.');
    const sdk = await loadUnkernel();
    return sdk.gzipBlob((await vm.exportDisk(0)).parts);
  }
  return withStoppedDisk(vmId, async () => diskJob<Blob>({ type: 'export', name: await activeDiskName(vmId) }));
}

export function importDisk(vmId: string, file: Blob) {
  return withStoppedDisk(vmId, async () => {
    const sdk = await loadUnkernel();
    const primary = vmStorageName(vmId);
    const original = await activeDiskName(vmId);
    const name = original === primary ? primary + '-import' : primary;
    await sdk.resetDataDisk({ backend: 'opfs', name });
    const capacity = await diskJob<number>({ type: 'import', name, file });
    const directory = await navigator.storage.getDirectory();
    const handle = await directory.getFileHandle(diskPointerFile(vmId), { create: true });
    const write = await handle.createWritable();
    try {
      await write.write(name);
      await write.close();
    } catch (error) {
      await write.abort().catch(() => {});
      throw error;
    }
    await sdk.resetDataDisk({ backend: 'opfs', name: original }).catch(() => {});
    return capacity;
  });
}

export function resetDisk(vmId: string) {
  return withStoppedDisk(vmId, async () => {
    const sdk = await loadUnkernel();
    await sdk.resetDataDisk({ backend: 'opfs', name: await activeDiskName(vmId) });
  });
}

// The caller holds this VM's disk lock through the deletion.
export async function deleteDisk(vmId: string) {
  const sdk = await loadUnkernel();
  const name = vmStorageName(vmId);
  await sdk.resetDataDisk({ backend: 'opfs', name });
  await sdk.resetDataDisk({ backend: 'opfs', name: name + '-import' });
  const directory = await navigator.storage.getDirectory();
  await directory.removeEntry(diskPointerFile(vmId)).catch((error: unknown) => {
    if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error;
  });
}
