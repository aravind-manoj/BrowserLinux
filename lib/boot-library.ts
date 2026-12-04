import { isKernelTag, readDistroIndex, releaseAssetUrl, type DistroImage, type KernelRelease, type ReleaseAsset } from './unkernel-release';

export interface BootSettings {
  kernel: string;
  image: string;
  mode: 'normal' | 'safe' | 'recovery';
}

export interface BootAsset {
  kernel: string;
  image?: string;
}

interface KernelMetadata {
  publishedAt: string;
  kernel: ReleaseAsset;
  images: DistroImage[];
}

export interface InstalledKernel {
  tag: string;
  size: number;
  images: (DistroImage & { downloaded: boolean })[];
}

type Progress = (percent: number) => void;
type LibraryDirectory = FileSystemDirectoryHandle & { values(): AsyncIterableIterator<FileSystemHandle> };
export const bootLibraryChannel = 'browserlinux-boot-library';
const metadataFile = 'release.json';

export function notifyBootLibrary() {
  const channel = new BroadcastChannel(bootLibraryChannel);
  channel.postMessage('changed');
  channel.close();
}

export function selectedImage(boot: BootSettings) {
  return boot.mode === 'recovery' ? '' : boot.image;
}

export function bootAssetLock({ kernel, image }: BootAsset) {
  return `browserlinux-boot:${kernel}:${image ?? ''}`;
}

async function optionalFile<T>(open: () => Promise<T>) {
  try { return await open(); }
  catch (error) {
    if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error;
  }
}

async function libraryDirectory(create = false) {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle('boot-library', { create }) as Promise<LibraryDirectory>;
}

async function kernelDirectory(tag: string) {
  if (!isKernelTag(tag)) return;
  const library = await optionalFile(libraryDirectory);
  if (library) return optionalFile(() => library.getDirectoryHandle(tag));
}

async function fileIn(directory: FileSystemDirectoryHandle, name: string) {
  return optionalFile(async () => (await directory.getFileHandle(name)).getFile());
}

async function readAsset(directory: FileSystemDirectoryHandle, asset: ReleaseAsset) {
  const file = await fileIn(directory, asset.file);
  return file?.size === asset.size ? file : undefined;
}

async function readMetadata(directory: FileSystemDirectoryHandle) {
  const file = await fileIn(directory, metadataFile);
  if (!file?.size) return;
  return JSON.parse(await file.text()) as KernelMetadata;
}

export async function loadInstalledKernels(): Promise<InstalledKernel[]> {
  const library = await optionalFile(libraryDirectory);
  if (!library) return [];
  const installed = [];
  for await (const handle of library.values()) {
    if (handle.kind !== 'directory' || !isKernelTag(handle.name)) continue;
    const directory = handle as FileSystemDirectoryHandle;
    const metadata = await readMetadata(directory);
    if (!metadata || !(await readAsset(directory, metadata.kernel))) continue;
    const images = await Promise.all(metadata.images.map(async (image) => ({ ...image, downloaded: !!(await readAsset(directory, image)) })));
    installed.push({ tag: handle.name, size: metadata.kernel.size, publishedAt: metadata.publishedAt, images });
  }
  return installed.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

export async function findBootFiles(boot: BootSettings) {
  const directory = await kernelDirectory(boot.kernel);
  if (!directory) return {};
  const metadata = await readMetadata(directory);
  if (!metadata) return {};
  const kernel = await readAsset(directory, metadata.kernel);
  if (!kernel) return {};
  const image = metadata.images.find(({ id }) => id === selectedImage(boot));
  const file = image && await readAsset(directory, image);
  return { kernel, image: image && file ? { file, stamp: `sha256:${image.sha256}` } : undefined };
}

async function writeMetadata(directory: FileSystemDirectoryHandle, metadata: KernelMetadata) {
  const writable = await (await directory.getFileHandle(metadataFile, { create: true })).createWritable();
  try {
    await writable.write(JSON.stringify(metadata));
    await writable.close();
  } catch (error) {
    await writable.abort().catch(() => { });
    throw error;
  }
}

async function downloadAsset(directory: FileSystemDirectoryHandle, tag: string, asset: ReleaseAsset, signal: AbortSignal, progress?: Progress) {
  const partial = `${asset.file}.partial`;
  const staging = await directory.getFileHandle(partial, { create: true }) as FileSystemFileHandle & { move(name: string): Promise<void> };
  let writable: FileSystemWritableFileStream | undefined;
  try {
    writable = await staging.createWritable();
    const response = await fetch(releaseAssetUrl(tag, asset.file), { signal, credentials: 'omit', cache: 'no-store' }).catch((error: unknown) => {
      signal.throwIfAborted();
      throw new Error('Could not reach GitHub. Check your internet connection and try again.', { cause: error });
    });
    if (!response.ok || !response.body) {
      await response.body?.cancel().catch(() => { });
      throw new Error(`GitHub could not provide ${asset.file} (HTTP ${response.status}).`);
    }
    let received = 0;
    let lastPercent = 0;
    const stream = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        received += chunk.byteLength;
        if (received > asset.size) throw new Error(`Unexpected size for ${asset.file}.`);
        controller.enqueue(chunk);
        const percent = Math.min(99, Math.floor(received * 100 / asset.size));
        if (percent !== lastPercent) {
          lastPercent = percent;
          progress?.(percent);
        }
      },
    });
    await response.body.pipeThrough(stream).pipeTo(writable, { signal });
    if (received !== asset.size) throw new Error(`The ${asset.file} download was incomplete.`);
    signal.throwIfAborted();
    progress?.(100);
    const file = await staging.getFile();
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
    const digest = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    if (digest !== asset.sha256) throw new Error(`${asset.file} failed its SHA-256 check. Try downloading it again.`);
    signal.throwIfAborted();
    await staging.move(asset.file);
  } catch (error) {
    await writable?.abort().catch(() => { });
    throw error;
  } finally {
    await optionalFile(() => directory.removeEntry(partial));
  }
}

export async function downloadKernel(release: KernelRelease, signal: AbortSignal, progress: Progress) {
  const { tag, publishedAt, kernel, index } = release;
  if (!isKernelTag(tag)) throw new Error('Select an unkernel release first.');
  await navigator.locks.request(bootAssetLock({ kernel: tag }), { signal }, async () => {
    const library = await libraryDirectory(true);
    const directory = await library.getDirectoryHandle(tag, { create: true });
    const installed = await readMetadata(directory);
    if (installed) {
      if (!(await readAsset(directory, installed.kernel))) {
        await downloadAsset(directory, tag, installed.kernel, signal, progress);
      }
      return;
    }
    try {
      await downloadAsset(directory, tag, kernel, signal, progress);
      await downloadAsset(directory, tag, index, signal);
      const manifest = await (await directory.getFileHandle(index.file)).getFile();
      const images = readDistroIndex(await manifest.text());
      signal.throwIfAborted();
      await writeMetadata(directory, { publishedAt, kernel, images });
    } catch (error) {
      await library.removeEntry(tag, { recursive: true }).catch(() => { });
      throw error;
    }
  });
  notifyBootLibrary();
}

export async function downloadBootImage(kernel: string, image: string, signal: AbortSignal, progress: Progress) {
  await navigator.locks.request(bootAssetLock({ kernel }), { mode: 'shared', signal }, () =>
    navigator.locks.request(bootAssetLock({ kernel, image }), { signal }, async () => {
      const directory = await kernelDirectory(kernel);
      const metadata = directory && await readMetadata(directory);
      if (!directory || !metadata || !(await readAsset(directory, metadata.kernel))) throw new Error('Download this kernel first.');
      const asset = metadata.images.find(({ id }) => id === image);
      if (!asset) throw new Error('This image is unavailable for the selected kernel.');
      if (!(await readAsset(directory, asset))) await downloadAsset(directory, kernel, asset, signal, progress);
    }));
  notifyBootLibrary();
}

export async function withBootAssets(boot: BootSettings, run: () => Promise<void>) {
  const image = selectedImage(boot);
  function notifyAndRun() {
    notifyBootLibrary();
    return run();
  }
  try {
    await navigator.locks.request(bootAssetLock({ kernel: boot.kernel }), { mode: 'shared' }, () => image
      ? navigator.locks.request(bootAssetLock({ kernel: boot.kernel, image }), { mode: 'shared' }, notifyAndRun)
      : notifyAndRun());
  } finally {
    notifyBootLibrary();
  }
}

export async function withBootAssetRemoval(asset: BootAsset, remove: () => Promise<void>) {
  const exclusive = () => navigator.locks.request(bootAssetLock(asset), { ifAvailable: true }, (lock) => {
    if (!lock) throw new Error('This download is currently in use.');
    return remove();
  });
  if (asset.image) await navigator.locks.request(bootAssetLock({ kernel: asset.kernel }), { mode: 'shared' }, exclusive);
  else await exclusive();
  notifyBootLibrary();
}

export async function removeBootAssetFiles({ kernel, image }: BootAsset) {
  if (!isKernelTag(kernel)) return;
  const library = await optionalFile(libraryDirectory);
  if (!library) return;
  if (!image) {
    await optionalFile(() => library.removeEntry(kernel, { recursive: true }));
    return;
  }
  const directory = await kernelDirectory(kernel);
  const metadata = directory && await readMetadata(directory);
  const asset = metadata?.images.find(({ id }) => id === image);
  if (directory && asset) await optionalFile(() => directory.removeEntry(asset.file));
}
