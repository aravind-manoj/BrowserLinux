import type { KernelHandle, Pty } from 'unkernel/web';
import type { ViewEvent, ViewRequest } from '@/lib/vm-protocol';
import type { DesktopApp } from './desktop-apps';

const scrollbackLimit = 128_000;

export class GuestTerminal {
  readonly ended: Promise<void>;
  readonly #viewers = new Set<(message: ViewEvent) => void>();
  readonly #controller = new AbortController();
  #pty?: Pty;
  #scrollback = '';
  #size = { cols: 80, rows: 24 };

  get ptyId() { return this.#pty?.sessionId; }

  constructor(vm: KernelHandle, app: DesktopApp, savedId?: string) {
    this.ended = this.#run(vm, app, savedId).catch((error: unknown) => {
      if (!this.#controller.signal.aborted) {
        this.#emit({ type: 'app-ended', message: error instanceof Error ? error.message : String(error) });
      }
    }).finally(() => this.#viewers.clear());
  }

  attach(send: (message: ViewEvent) => void) {
    this.#viewers.add(send);
    if (this.#scrollback) send({ type: 'terminal-data', data: this.#scrollback });
    return () => this.#viewers.delete(send);
  }

  async receive(request: ViewRequest) {
    if (request.type === 'terminal-input') {
      await this.#pty?.write(request.data);
    } else if (request.type === 'terminal-resize') {
      this.#size = { cols: request.cols, rows: request.rows };
      this.#pty?.resize(request.cols, request.rows);
    }
  }

  close() {
    this.#controller.abort();
    if (this.#pty) void this.#pty.close().catch(() => {});
    this.#viewers.clear();
  }

  #emit(message: ViewEvent) {
    for (const send of this.#viewers) send(message);
  }

  async #run(vm: KernelHandle, app: DesktopApp, savedId?: string) {
    const { signal } = this.#controller;
    const pty = savedId ? await vm.attach(savedId, { signal }) : await vm.spawn(app.command?.[0], app.command?.slice(1), {
      ...this.#size, cwd: app.cwd, signal, detachable: true,
    });
    if (signal.aborted) {
      await pty.close();
      return;
    }

    this.#pty = pty;
    pty.resize(this.#size.cols, this.#size.rows);
    const decoder = new TextDecoder();
    const append = (data: string) => {
      if (!data) return;
      this.#scrollback = (this.#scrollback + data).slice(-scrollbackLimit);
      this.#emit({ type: 'terminal-data', data });
    };
    const output = pty.output.pipeTo(new WritableStream<Uint8Array>({
      write: (bytes) => append(decoder.decode(bytes, { stream: true })),
      close: () => append(decoder.decode()),
    }), { signal });
    try {
      await Promise.all([output, pty.ended]);
      this.#emit({ type: 'app-ended', message: 'Terminal session ended.' });
    } finally {
      this.#pty = undefined;
      await pty.close().catch(() => {});
    }
  }
}
