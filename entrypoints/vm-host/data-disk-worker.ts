import { loadUnkernel } from '@/lib/unkernel';
import { errorMessage } from '@/lib/vm-protocol';

export type DiskJob = { name: string } & ({ type: 'export' } | { type: 'import'; file: Blob });

const worker = self as unknown as {
  onmessage: (event: MessageEvent<DiskJob>) => void;
  postMessage(message: { result: Blob | number } | { error: string }): void;
};

async function run({ data: job }: MessageEvent<DiskJob>) {
  const sdk = await loadUnkernel();
  const options = { backend: 'opfs', name: job.name } as const;
  if (job.type === 'import') {
    return (await sdk.importDataDisk(await job.file.arrayBuffer(), options)).size;
  }
  const info = await sdk.dataDiskInfo(options);
  if (!info.complete) throw new Error('Start the VM once to create its data disk.');
  const response = await fetch('/linux/unkernel/data-disk-template.base64');
  if (!response.ok) throw new Error('Could not load the data disk template.');
  const template = Uint8Array.from(atob(await response.text()), (byte) => byte.charCodeAt(0));
  const disk = await sdk.openDataDisk({ ...options, template });
  try {
    return await sdk.gzipBlob((await disk.exportParts()).parts);
  } finally {
    disk.close();
  }
}

worker.onmessage = (event) => {
  void run(event).then(
    (result) => worker.postMessage({ result }),
    (error: unknown) => worker.postMessage({ error: errorMessage(error) }),
  );
};
