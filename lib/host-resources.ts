import { browser } from 'wxt/browser';

export interface HostResources {
  cpus: number;
  memoryMiB: number;
}

export const minimumGuestMemoryMiB = 64;

// Supported unkernel SMP count and Chrome's 64-bit WebAssembly memory limit.
const maxGuestCpus = 16;
const maxGuestMemoryMiB = 16 * 1024;

export async function loadHostResources(): Promise<HostResources> {
  const [cpu, memory] = await Promise.all([browser.system.cpu.getInfo(), browser.system.memory.getInfo()]);
  const cpus = cpu.numOfProcessors;
  const memoryMiB = Math.floor(memory.capacity / 1024 ** 2);
  if (!Number.isSafeInteger(cpus) || cpus < 1 || !Number.isSafeInteger(memoryMiB) || memoryMiB < minimumGuestMemoryMiB) {
    throw new Error('Chrome could not detect the host CPU count and RAM capacity.');
  }
  return { cpus, memoryMiB };
}

export function guestResourceLimits(host?: HostResources) {
  return {
    cpus: Math.min(host?.cpus ?? maxGuestCpus, maxGuestCpus),
    memoryMiB: Math.min(host?.memoryMiB ?? maxGuestMemoryMiB, maxGuestMemoryMiB),
  };
}
