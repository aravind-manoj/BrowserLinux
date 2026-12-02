import type { GpuSource, HandleSource } from 'wland/engine';
import type { AppDisplay, DisplayOperation, DisplayReply, DisplayRequest, DisplayResult } from '@/lib/app-display';

export function connectDisplayBuffers(port: MessagePort, display: AppDisplay) {
  const pending = new Map<number, (reply?: DisplayReply) => void>();
  let nextId = 0;
  let closed = false;

  function close() {
    if (closed) return;
    closed = true;
    port.close();
    for (const settle of pending.values()) settle();
  }
  port.onmessage = ({ data }: MessageEvent<DisplayReply>) => {
    const settle = pending.get(data.id);
    if (settle) settle(data);
    else if ('result' in data && data.result instanceof ImageBitmap) data.result.close();
  };
  port.onmessageerror = close;

  function request<Operation extends DisplayOperation>(operation: Operation) {
    if (closed) return Promise.reject<DisplayResult<Operation>>(new Error('The accelerated display channel closed.'));
    return new Promise<DisplayResult<Operation>>((resolve, reject) => {
      const id = ++nextId;
      const timeout = setTimeout(() => settle(), 10_000);
      function settle(reply?: DisplayReply) {
        clearTimeout(timeout);
        pending.delete(id);
        if (!reply) reject(new Error('The guest display did not respond.'));
        else if ('error' in reply) reject(new Error(reply.error));
        else resolve(reply.result as DisplayResult<Operation>);
      }
      pending.set(id, settle);
      port.postMessage({ id, operation } satisfies DisplayRequest);
    });
  }

  const buffers: HandleSource<number> | undefined = display.sharedBuffers ? {
    open(handle) {
      if (handle.kind !== 'kwshm') throw new Error('Unexpected guest display buffer.');
      return request({ type: 'open', id: handle.id, size: handle.size });
    },
    async read(token, offset, dst) {
      dst.set(new Uint8Array(await request({ type: 'read', token, spans: [{ offset, length: dst.length }] })));
    },
    async readv(token, spans) {
      const data = new Uint8Array(await request({
        type: 'read', token, spans: spans.map(({ offset, dst }) => ({ offset, length: dst.length })),
      }));
      let start = 0;
      for (const { dst } of spans) {
        dst.set(data.subarray(start, start + dst.length));
        start += dst.length;
      }
    },
    close(token) { void request({ type: 'close', token }).catch(() => {}); },
  } : undefined;

  const gpu: GpuSource<ImageBitmap> | undefined = display.gpu || display.vulkan ? {
    resolve: display.gpu ? (ref) => request({ type: 'gpu', ref }) : undefined,
    resolveExternal: display.vulkan ? (ref) => request({ type: 'vulkan', ref }) : undefined,
    release: (image) => image.close(),
  } : undefined;

  return { buffers, gpu, close };
}
