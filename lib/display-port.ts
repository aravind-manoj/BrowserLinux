export function openDisplayPort(key: string, side: 'app' | 'host', signal: AbortSignal): Promise<MessagePort> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new SharedWorker(new URL('./display-broker.ts', import.meta.url), {
      type: 'module', name: 'browserlinux-display',
    });
    const registration = worker.port;
    let settled = false;

    function settle(port?: MessagePort) {
      if (settled) { port?.close(); return; }
      settled = true;
      clearTimeout(timeout);
      registration.close();
      signal.removeEventListener('abort', cancelled);
      if (port) resolve(port);
      else reject(new Error('Chrome could not open the accelerated display channel.'));
    }

    const cancelled = () => settle();
    const timeout = setTimeout(cancelled, 3000);
    signal.addEventListener('abort', cancelled, { once: true });
    worker.onerror = cancelled;
    registration.onmessage = ({ data }: MessageEvent<MessagePort>) => settle(data);
    registration.postMessage({ key, side });
  });
}
