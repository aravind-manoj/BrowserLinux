import type { CreateKernelOptions, KernelSnapshot, NetSpec, TailscaleControlState, TailscaleEvent, WorkerOption } from 'unkernel/web';
import { bundledDebian, bundledDebianStamp } from './bundled-debian';
import { loadUnkernel } from './unkernel';
import { gibibyte, memoryChoices, splitList, tailnetEnabled, type VmSettings } from './vm-settings';

export interface VmAllocation {
  cpus: number;
  memoryMiB: number;
}

let debianImage: Promise<Blob> | undefined;

function loadDebianImage() {
  debianImage ??= (async () => {
    const image = await fetch(new URL('/linux/debian.erofs', location.href));
    if (!image.ok) throw new Error('The bundled Debian image could not be opened.');
    const blob = await image.blob();
    if (blob.size !== bundledDebian.size) throw new Error('The bundled Debian image has an unexpected size.');
    return blob;
  })().catch((error: unknown) => {
    debianImage = undefined;
    throw error;
  });
  return debianImage;
}

interface StartDebianOptions {
  settings: VmSettings;
  diskName?: string;
  identity?: TailscaleControlState;
  restore?: KernelSnapshot;
  signal: AbortSignal;
  reserveResources(allocation: VmAllocation, recommendedMemoryMiB: number): void;
  onTailscale: (event: TailscaleEvent) => void;
  onDiskError: () => void;
  onOutput: (bytes: Uint8Array) => void;
  onLog: (message: string) => void;
}

function makeNetwork(settings: VmSettings['network'], identity?: TailscaleControlState): NetSpec | undefined {
  if (settings.mode === 'offline') return;
  return {
    kind: 'net',
    backend: { kind: 'wisp', servers: settings.mode === 'wisp' ? splitList(settings.wispServers) : [] },
    tailscale: tailnetEnabled(settings) ? {
      hostname: settings.hostname,
      exitNode: settings.exitNode || undefined,
      acceptRoutes: settings.acceptRoutes,
      controlURL: settings.controlUrl || undefined,
      controlPublicKey: settings.controlKey || undefined,
      authKey: settings.authKey || undefined,
      state: identity,
    } : undefined,
  };
}

export async function startDebian({
  settings, diskName, identity, restore, signal, reserveResources, onTailscale, onDiskError, onOutput, onLog,
}: StartDebianOptions) {
  const { cpu, memory, storage, display, sound, distro, network } = settings;
  const sdk = await loadUnkernel();
  const cpuBlocker = sdk.webCpuBlocker({ worker: true });
  const cores = restore ? (restore.cpus ?? 1) : cpu.cores;
  if (cores > 1 && cpuBlocker) throw new Error(cpuBlocker + ' Set this VM to one vCPU in Compute for a fresh boot.');
  const memoryMiB = restore ? restore.memory.byteLength / (1024 ** 2) : memory.mib;
  reserveResources({ cpus: cores, memoryMiB }, sdk.autoMemoryMiB().mib);

  let imageUrl: string | undefined;
  if (distro.boot !== 'base') {
    if (restore && restore.disks[0]?.stamp !== bundledDebianStamp) {
      throw new Error('The saved session belongs to a different Debian image. Discard the session to boot this image.');
    }
    const blob = await loadDebianImage();
    signal.throwIfAborted();
    // Each worker gets its own URL for the same immutable image bytes.
    imageUrl = URL.createObjectURL(blob);
    if (restore) {
      const [root, ...disks] = restore.disks;
      // The image has a pinned digest. Its temporary Blob URL changes on each boot.
      restore = { ...restore, disks: [{ ...root!, stamp: `base ${imageUrl} ${blob.size} ` }, ...disks] };
    }
  }

  const audio = sound.playback ? sdk.createAudioOut({ muted: sound.muted, log: onLog }) : undefined;
  const microphone = sound.microphone ? sdk.createAudioIn({ log: onLog }) : undefined;
  const camera = sound.camera ? sdk.createCamera({ log: onLog }) : undefined;
  async function release() {
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    await Promise.allSettled([audio?.close(), microphone?.close(), camera?.close()]);
  }

  try {
    signal.throwIfAborted();
    const [width = 1024, height = 768] = display.resolution.split('x').map(Number);
    const cmdline = [
      cpu.cmdline.trim() || 'console=hvc0 rdinit=/init',
      distro.boot === 'safe' ? 'kw.root=initramfs' : '',
      cpu.verbose ? 'ignore_loglevel' : '',
      display.gl ? 'kw.gl=1' : '',
    ].filter(Boolean).join(' ');

    const options: CreateKernelOptions & WorkerOption & { worker: true } = {
      worker: true,
      transferRestore: true,
      cpus: cores,
      jit: cpu.jit,
      cmdline,
      memoryMiB,
      memoryFallbackMiB: memory.allowFallback ? memoryChoices.filter((size) => size < memoryMiB).reverse() : [],
      distro: imageUrl,
      disks: storage.enabled ? [{ kind: 'data', backend: 'opfs', template: 'bundled', name: diskName, size: Math.floor(storage.gib * gibibyte) }] : [],
      display: display.enabled || display.gpu ? { width, height } : false,
      gpu: display.gpu,
      // A saved VM still needs the device layout it was suspended with.
      shm: restore && 'shm' in restore.devices,
      gl: display.gl,
      vk: display.vk,
      va: display.va,
      sound: audio,
      soundIn: microphone,
      camera,
      serial: settings.serial.ports,
      bluetooth: settings.bluetooth.enabled,
      usb: settings.usb.ports,
      net: makeNetwork(network, identity),
      restore,
      signal,
      onTailscale,
      onDiskError,
      onOutput,
      log: onLog,
    };
    const vm = await sdk.createKernel(options);
    void vm.exited.then(release, release);
    return { vm, audio, microphone, camera };
  } catch (error) {
    await release();
    throw error;
  }
}
