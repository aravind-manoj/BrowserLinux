import { createStreamLink, createWland, type StreamSource, type Wland } from 'wland/client';
import wasm from 'wland/wland.wasm?url';
import { openDisplayPort } from '@/lib/display-port';
import type { VmConnection } from '@/lib/vm-client';
import type { ViewEvent } from '@/lib/vm-protocol';
import { connectDisplayBuffers } from './display-buffers';

type DisplayStream = { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> };

export function openGraphicalView(
  container: HTMLElement,
  connection: VmConnection,
  onWindow: () => void,
  onError: (message: string) => void,
) {
  let compositor: Wland | undefined;
  let displayBuffers: ReturnType<typeof connectDisplayBuffers> | undefined;
  const controller = new AbortController();
  let closed = false;
  let input: ReadableStreamDefaultController<Uint8Array> | undefined;
  let output: ReadableStreamDefaultController<DisplayStream>;
  const streams = new ReadableStream<DisplayStream>({ start(controller) { output = controller; } });
  const source: StreamSource = {
    async *[Symbol.asyncIterator]() {
      const reader = streams.getReader();
      try {
        for (;;) {
          const next = await reader.read();
          if (next.done) return;
          yield next.value;
        }
      } finally {
        reader.releaseLock();
      }
    },
  };
  const link = createStreamLink(source);

  function closeInput() {
    input?.close();
    input = undefined;
  }

  function connectStream() {
    closeInput();
    let own: ReadableStreamDefaultController<Uint8Array>;
    const readable = new ReadableStream<Uint8Array>({
      start(controller) { input = own = controller; },
      cancel() { if (input === own) input = undefined; },
    });
    const writable = new WritableStream<Uint8Array>({
      write: (bytes) => connection.send({ type: 'wayland-write', bytes }),
    });
    output.enqueue({ readable, writable });
  }

  async function open() {
    const display = await connection.request({ type: 'app-display' });
    if (closed) return;
    if (display.accelerated) {
      const key = crypto.randomUUID();
      const opening = openDisplayPort(key, 'app', controller.signal);
      try {
        const [port] = await Promise.all([opening, connection.request({ type: 'app-display', key })]);
        if (closed) { port.close(); return; }
        displayBuffers = connectDisplayBuffers(port, display);
      } catch (error) {
        void opening.then((port) => port.close(), () => {});
        if (closed) return;
        console.warn('Using the reconnectable display because the accelerated channel was unavailable.', error);
      }
    }
    const view = await createWland({
      container,
      wasm,
      link,
      scale: display.scale || undefined,
      buffers: displayBuffers?.buffers,
      gpu: displayBuffers?.gpu,
      clipboard: false,
      dnd: false,
      onWindowsChange() {
        if (compositor?.windows().length) onWindow();
      },
    });
    if (closed) {
      view.dispose();
      return;
    }
    compositor = view;
    connection.send({ type: 'open-app', accelerated: !!displayBuffers });
  }

  void open().catch((error: unknown) => {
    if (!closed) onError(error instanceof Error ? error.message : String(error));
  });

  return {
    receive(event: ViewEvent) {
      if (closed) return;
      if (event.type === 'wayland-connected') connectStream();
      else if (event.type === 'wayland-data') input?.enqueue(event.bytes);
      else if (event.type === 'wayland-closed') closeInput();
    },
    close() {
      closed = true;
      controller.abort();
      closeInput();
      output.close();
      compositor?.dispose();
      displayBuffers?.close();
    },
  };
}
