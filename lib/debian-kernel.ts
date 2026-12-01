import { browser } from 'wxt/browser';
import type { NetSpec, TailscaleControlState, TailscaleEvent } from 'unkernel/web';
import type { NetworkSettings } from './network-settings';

const identityKey = 'tailscaleIdentity';

interface StartDebianOptions {
  settings: NetworkSettings;
  signal: AbortSignal;
  onTailscale: (event: TailscaleEvent) => void;
  onDiskError: () => void;
  onOutput: (output: Uint8Array) => void;
}

export function saveTailscaleIdentity(state: TailscaleControlState) {
  return browser.storage.local.set({ [identityKey]: state });
}

export async function startDebian({ settings, signal, onTailscale, onDiskError, onOutput }: StartDebianOptions) {
  const sdkUrl = browser.runtime.getURL('/linux/unkernel/web.mjs');
  const sdk = await import(/* @vite-ignore */ sdkUrl) as typeof import('unkernel/web');
  const imageResponse = await fetch(browser.runtime.getURL('/linux/debian.erofs'), { signal });
  if (!imageResponse.ok) throw new Error('The bundled Debian image could not be opened.');

  // Extension resources return 200 even for Range requests. A blob URL
  // gives the SDK a local, read-only image that supports byte ranges.
  const distro = URL.createObjectURL(await imageResponse.blob());
  let net: NetSpec | undefined;
  try {
    if (settings.mode === 'tailscale') {
      const savedIdentity = (await browser.storage.local.get(identityKey))[identityKey];
      net = {
        kind: 'net',
        // An empty backend has no external fallback destinations.
        backend: { kind: 'wisp', servers: [] },
        tailscale: {
          hostname: 'browserlinux',
          exitNode: settings.exitNode,
          state: savedIdentity as TailscaleControlState | undefined,
        },
      };
    }

    signal.throwIfAborted();
    const vm = await sdk.createKernel({
      worker: true,
      memoryMiB: 512,
      memoryFallbackMiB: [384, 256],
      distro,
      disks: [{ kind: 'data', backend: 'opfs', template: 'bundled', name: 'browserlinux-debian' }],
      net,
      signal,
      onTailscale,
      onDiskError,
      onOutput,
    });
    void vm.exited.finally(() => URL.revokeObjectURL(distro));
    return vm;
  } catch (error) {
    URL.revokeObjectURL(distro);
    throw error;
  }
}
