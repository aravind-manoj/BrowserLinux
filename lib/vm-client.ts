import { browser } from 'wxt/browser';
import { vmPortPrefix, type ViewEvent, type ViewInput, type ViewRequest, type VmCommand, type VmCommandResult } from './vm-protocol';

export interface VmConnection {
  send(request: ViewInput): void;
  request<Command extends VmCommand>(command: Command): Promise<VmCommandResult<Command>>;
  close(): void;
}

export async function connectToVm(target: string, receive: (message: ViewEvent) => void, disconnect: () => void): Promise<VmConnection> {
  const response = await browser.runtime.sendMessage({ type: 'ensure-vm-host' }) as { error?: string } | undefined;
  if (response?.error) throw new Error(response.error);

  const name = `${vmPortPrefix}${target}:${crypto.randomUUID()}`;
  const channel = new BroadcastChannel(name);
  const port = browser.runtime.connect({ name });
  const pending = new Map<number, (event?: Extract<ViewEvent, { type: 'vm-result' }>) => void>();
  let closed = false;
  // Each view already has its own channel, so request IDs only need to be unique within it.
  let nextRequestId = 0;

  function closeChannel() {
    if (closed) return;
    closed = true;
    channel.close();
    for (const settle of pending.values()) settle();
  }

  channel.onmessage = ({ data }: MessageEvent<ViewEvent>) => {
    if (data.type === 'vm-result') pending.get(data.id)?.(data);
    else receive(data);
  };
  port.onDisconnect.addListener(() => {
    closeChannel();
    disconnect();
  });

  return {
    send(request) {
      if (!closed) channel.postMessage(request);
    },
    request<Command extends VmCommand>(command: Command) {
      if (closed) return Promise.reject(new Error('The VM connection closed.'));
      return new Promise<VmCommandResult<Command>>((resolve, reject) => {
        const id = ++nextRequestId;
        const timeout = setTimeout(() => rejectRequest(new Error('The VM did not respond in time.')), 120_000);
        function rejectRequest(error: unknown) {
          clearTimeout(timeout);
          pending.delete(id);
          reject(error);
        }
        pending.set(id, (event) => {
          clearTimeout(timeout);
          pending.delete(id);
          if (!event) reject(new Error('The VM connection closed.'));
          else if (event.error) reject(new Error(event.error));
          else resolve(event.result as VmCommandResult<Command>);
        });
        try {
          channel.postMessage({ type: 'vm-request', id, command } satisfies ViewRequest);
        } catch (error) {
          rejectRequest(error);
        }
      });
    },
    close() {
      port.disconnect();
      closeChannel();
    },
  };
}
