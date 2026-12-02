interface Rendezvous {
  key: string;
  side: 'app' | 'host';
}

const waiting = new Map<string, { port: MessagePort; side: Rendezvous['side']; timer: ReturnType<typeof setTimeout> }>();

const worker = self as unknown as { onconnect: (event: MessageEvent) => void };

worker.onconnect = ({ ports: [incoming] }) => {
  if (!incoming) return;
  incoming.onmessage = ({ data }: MessageEvent<Rendezvous>) => {
    incoming.onmessage = null;
    const { key, side } = data;
    const entry = waiting.get(key);
    if (entry?.side === side) {
      incoming.close();
      return;
    }
    if (entry) {
      waiting.delete(key);
      clearTimeout(entry.timer);
      const { port1, port2 } = new MessageChannel();
      entry.port.postMessage(port1, [port1]);
      incoming.postMessage(port2, [port2]);
      entry.port.close();
      incoming.close();
      return;
    }
    const timer = setTimeout(() => {
      waiting.delete(key);
      incoming.close();
    }, 5000);
    waiting.set(key, { port: incoming, side, timer });
  };
};
