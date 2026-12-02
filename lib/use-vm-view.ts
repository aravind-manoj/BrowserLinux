import { useEffect, useRef, useState } from 'react';
import { connectToVm, type VmConnection } from './vm-client';
import type { ViewEvent } from './vm-protocol';

export function useVmView(receive: (event: ViewEvent) => void) {
  const handler = useRef(receive);
  handler.current = receive;
  const [connection, setConnection] = useState<VmConnection>();
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    let client: VmConnection | undefined;
    void connectToVm((event) => {
      if (active) handler.current(event);
    }, () => {
      if (!active) return;
      setConnection(undefined);
      setError('The background Debian connection closed. Reload this page to reconnect.');
    }).then((opened) => {
      client = opened;
      if (active) setConnection(opened);
      else opened.close();
    }).catch((failure: unknown) => {
      if (active) setError(failure instanceof Error ? failure.message : String(failure));
    });
    return () => {
      active = false;
      client?.close();
    };
  }, []);

  return { connection, error };
}
