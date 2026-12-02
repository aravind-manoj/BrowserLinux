import { browser } from 'wxt/browser';
import type { CreateKernelOptions, KernelSnapshot, NetSpec, TailscaleControlState, TailscaleEvent } from 'unkernel/web';
import { bundledDebian, bundledDebianStamp } from './bundled-debian';
import { loadUnkernel } from './unkernel';
import { gibibyte, memoryChoices, recommendedCpuCount, splitList, tailnetEnabled, vmNeedsWorker, type VmSettings } from './vm-settings';

const identityKey = 'tailscaleIdentity';

interface StartDebianOptions {
  settings: VmSettings;
  diskName?: string;
  identity?: TailscaleControlState;
  restore?: KernelSnapshot;
  signal: AbortSignal;
  onTailscale: (event: TailscaleEvent) => void;
  onDiskError: () => void;
  onOutput: (bytes: Uint8Array) => void;
  onLog: (message: string) => void;
}

export function saveTailscaleIdentity(state: TailscaleControlState) {
  return browser.storage.local.set({ [identityKey]: state });
}

export async function loadTailscaleIdentity() {
  const saved = (await browser.storage.local.get(identityKey))[identityKey];
  return saved as TailscaleControlState | undefined;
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
  settings, diskName, identity, restore, signal, onTailscale, onDiskError, onOutput, onLog,
}: StartDebianOptions) {
  const { cpu, memory, storage, display, sound, distro, network } = settings;
  const sdk = await loadUnkernel();
  const useWorker = cpu.worker || vmNeedsWorker(settings) || (restore?.cpus ?? 1) > 1;
  const cpuBlocker = useWorker ? sdk.webCpuBlocker({ worker: true }) : undefined;
  const cores = restore ? (restore.cpus ?? 1) : cpu.cores || (useWorker && !cpuBlocker ? recommendedCpuCount(navigator.hardwareConcurrency) : 1);
  if (cores > 1 && cpuBlocker) throw new Error(cpuBlocker + ' Choose Auto or one vCPU in Settings for a fresh boot.');
  let imageUrl: string | undefined;
  if (distro.boot !== 'base') {
    const image = await fetch(new URL('/linux/debian.erofs', location.href), { signal });
    if (!image.ok) throw new Error('The bundled Debian image could not be opened.');
    const blob = await image.blob();
    if (blob.size !== bundledDebian.size) throw new Error('The bundled Debian image has an unexpected size.');
    if (restore && restore.disks[0]?.stamp !== bundledDebianStamp) {
      throw new Error('The saved session belongs to a different Debian image. Discard the session to boot this image.');
    }
    // Blob URLs support the byte ranges unkernel uses to read the bundled image.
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
    const memoryMiB = memory.mib || sdk.autoMemoryMiB().mib;
    const cmdline = [
      cpu.cmdline.trim() || 'console=hvc0 rdinit=/init',
      distro.boot === 'safe' ? 'kw.root=initramfs' : '',
      cpu.verbose ? 'ignore_loglevel' : '',
      display.gl ? 'kw.gl=1' : '',
    ].filter(Boolean).join(' ');

    const options: CreateKernelOptions = {
      cpus: cores,
      jit: cpu.jit,
      cmdline,
      memoryMiB,
      memoryFallbackMiB: memory.allowFallback ? memoryChoices.filter((size) => size < memoryMiB).reverse() : [],
      distro: imageUrl,
      disks: storage.enabled ? [{ kind: 'data', backend: 'opfs', template: 'bundled', name: diskName, size: Math.floor(storage.gib * gibibyte) }] : [],
      display: display.enabled || display.gpu ? { width, height } : false,
      gpu: display.gpu,
      shm: restore ? 'shm' in restore.devices : display.appMode === 'accelerated',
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
    const vm = useWorker
      ? await sdk.createKernel({ ...options, worker: true, transferRestore: true })
      : await sdk.createKernel({ ...options, worker: false });
    void vm.exited.then(release, release);
    return { vm, audio, microphone, camera };
  } catch (error) {
    await release();
    throw error;
  }
}
