import type { KernelHandle, ShmFile } from 'unkernel/web';
import type { DisplayOperation, DisplayResult } from '@/lib/app-display';

const xrgb = 0x34325258;
const xbgr = 0x34324258;

export function openDisplayBuffers(vm: KernelHandle) {
  const handles = new Map<number, ShmFile>();
  let nextToken = 0;
  let closed = false;

  async function read(request: Extract<DisplayOperation, { type: 'read' }>) {
    const file = handles.get(request.token);
    if (!file) throw new Error('The app released this display buffer.');
    let total = 0;
    let previousEnd = 0;
    for (const { offset, length } of request.spans) {
      if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < previousEnd || length < 0 || offset + length > file.size) {
        throw new Error('Invalid guest display buffer range.');
      }
      previousEnd = offset + length;
      total += length;
    }
    const data = new Uint8Array(total);
    let start = 0;
    await Promise.all(request.spans.map(async ({ offset, length }) => {
      const dest = data.subarray(start, start + length);
      start += length;
      if (file.inPlace) {
        try {
          file.readSync(offset, length, dest);
          return;
        } catch (error) {
          if ((error as { code?: string })?.code !== 'EAGAIN') throw error;
        }
      }
      dest.set(await file.read(offset, length));
    }));
    return data.buffer;
  }

  async function request(operation: DisplayOperation): Promise<DisplayResult> {
    if (closed) throw new Error('The guest display closed.');
    switch (operation.type) {
      case 'open': {
        if (!vm.shm) throw new Error('The guest does not have shared display memory.');
        const file = await vm.shm.openId(operation.id);
        if (closed || file.size !== operation.size) {
          await file.close();
          throw new Error('The guest display buffer changed.');
        }
        const token = ++nextToken;
        handles.set(token, file);
        return token;
      }
      case 'read': return read(operation);
      case 'close': {
        const file = handles.get(operation.token);
        handles.delete(operation.token);
        await file?.close();
        return;
      }
      case 'gpu': {
        const { ref } = operation;
        if (ref.offset !== 0) return null;
        return await vm.gl?.gpu?.image(ref.resource, {
          width: ref.width, height: ref.height,
          opaque: ref.format === xrgb || ref.format === xbgr, flipY: (ref.flags & 1) !== 0,
        }) ?? null;
      }
      case 'vulkan': return vm.vk?.externalImage(operation.ref) ?? null;
    }
  }

  return {
    request,
    close() {
      if (closed) return;
      closed = true;
      for (const file of handles.values()) void file.close().catch(() => {});
      handles.clear();
    },
  };
}
