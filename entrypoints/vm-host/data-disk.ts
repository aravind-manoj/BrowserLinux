import type { KernelHandle, WorkerKernel } from 'unkernel/web';
import { dataDiskName, vmLockName } from '@/lib/vm-settings';
import { loadUnkernel } from '@/lib/unkernel';
import type { DiskStatus } from '@/lib/vm-protocol';
import type { DiskJob } from './data-disk-worker';

const alternateDiskName = dataDiskName + '-import';
const diskPointerFile = 'browserlinux-active-disk';

export async function activeDiskName() {
  const directory = await navigator.storage.getDirectory();
  try {
    const file = await (await directory.getFileHandle(diskPointerFile)).getFile();
    return (await file.text()) === alternateDiskName ? alternateDiskName : dataDiskName;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return dataDiskName;
    throw error;
  }
}

export async function diskStatus(vm?: KernelHandle): Promise<DiskStatus> {
  const sdk = await loadUnkernel();
  const name = await activeDiskName();
  const [info, estimate, persistent] = await Promise.all([
    sdk.dataDiskInfo({ backend: 'opfs', name, bytes: true }),
    navigator.storage.estimate(),
    navigator.storage.persisted(),
  ]);
  const attached = vm && 'disks' in vm ? (vm as WorkerKernel).disks[0] : undefined;
  return {
    exists: info.exists,
    size: attached?.size ?? info.size,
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

function withStoppedDisk<T>(task: () => Promise<T>) {
  return navigator.locks.request(vmLockName, { ifAvailable: true }, (lock) => {
    if (!lock) throw new Error('Stop Debian before changing the saved data disk.');
    return task();
  });
}

export async function exportDisk(vm?: KernelHandle) {
  if (vm && 'exportDisk' in vm && (vm as WorkerKernel).disks[0]) {
    if (!(await vm.sync({ timeout: 10_000 }))) throw new Error('Debian could not confirm the disk was synced. Stop the VM and try again.');
    const sdk = await loadUnkernel();
    return sdk.gzipBlob((await (vm as WorkerKernel).exportDisk(0)).parts);
  }
  return withStoppedDisk(async () => diskJob<Blob>({ type: 'export', name: await activeDiskName() }));
}

export function importDisk(file: Blob) {
  return withStoppedDisk(async () => {
    const sdk = await loadUnkernel();
    const original = await activeDiskName();
    const name = original === dataDiskName ? alternateDiskName : dataDiskName;
    await sdk.resetDataDisk({ backend: 'opfs', name });
    const capacity = await diskJob<number>({ type: 'import', name, file });
    const directory = await navigator.storage.getDirectory();
    const handle = await directory.getFileHandle(diskPointerFile, { create: true });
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

export function resetDisk() {
  return withStoppedDisk(async () => {
    const sdk = await loadUnkernel();
    await sdk.resetDataDisk({ backend: 'opfs', name: await activeDiskName() });
  });
}
