import { vmImages, vmImageUrl, type VmImageId } from './unkernel-release';

export const imageLibraryChannel = 'browserlinux-image-library';

function imageFilename(id: VmImageId) {
  return `${id}-${vmImages[id].sha256}.erofs`;
}

async function imageDirectory(create = false) {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle('os-images', { create });
}

export async function findVmImage(id: VmImageId) {
  try {
    const directory = await imageDirectory();
    const handle = await directory.getFileHandle(imageFilename(id));
    const file = await handle.getFile();
    if (file.size === vmImages[id].size) return file;
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error;
  }
}

export async function downloadVmImage(id: VmImageId, signal: AbortSignal, reportProgress: (percent: number) => void) {
  const { name, size, sha256 } = vmImages[id];
  signal.throwIfAborted();

  const filename = imageFilename(id);
  const partialName = `${filename}.partial`;
  await navigator.locks.request(`browserlinux-image:${filename}`, { signal }, async () => {
    if (await findVmImage(id)) return;
    const directory = await imageDirectory(true);
    const staging = await directory.getFileHandle(partialName, { create: true }) as FileSystemFileHandle & {
      move(name: string): Promise<void>;
    };

    let writable: FileSystemWritableFileStream | undefined;
    try {
      writable = await staging.createWritable();
      const response = await fetch(vmImageUrl(id), { signal, credentials: 'omit', cache: 'no-store' }).catch((error: unknown) => {
        signal.throwIfAborted();
        throw new Error('Could not reach GitHub. Check your internet connection and try again.', { cause: error });
      });
      if (!response.ok || !response.body) {
        await response.body?.cancel();
        throw new Error(`GitHub could not provide ${name} (HTTP ${response.status}).`);
      }

      let received = 0;
      let progress = 0;
      const stream = new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          received += chunk.byteLength;
          if (received > size) throw new Error(`The ${name} image has an unexpected size.`);
          controller.enqueue(chunk);
          const percent = Math.min(99, Math.floor(received * 100 / size));
          if (percent !== progress) {
            progress = percent;
            reportProgress(percent);
          }
        },
      });
      await response.body.pipeThrough(stream).pipeTo(writable, { signal });

      signal.throwIfAborted();
      if (received !== size) throw new Error(`The ${name} download was incomplete.`);
      reportProgress(100);
      const file = await staging.getFile();
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
      const actual = Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
      if (actual !== sha256) throw new Error(`The ${name} image failed its SHA-256 check. Try downloading it again.`);

      signal.throwIfAborted();
      await staging.move(filename);
    } catch (error) {
      await writable?.abort().catch(() => {});
      throw error;
    } finally {
      await directory.removeEntry(partialName).catch(() => {});
    }
  });
  const channel = new BroadcastChannel(imageLibraryChannel);
  channel.postMessage(id);
  channel.close();
}
