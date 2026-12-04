import { useEffect, useRef, useState } from 'react';
import { connectToVm, type VmConnection } from './vm-client';
import { errorMessage, type ViewEvent } from './vm-protocol';

export function useVmView(target: string, receive: (event: ViewEvent) => void) {
  const handler = useRef(receive);
  handler.current = receive;
  const [connection, setConnection] = useState<VmConnection>();
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    let client: VmConnection | undefined;
    setError('');
    setConnection(undefined);
    void connectToVm(target, (event) => {
      if (active) handler.current(event);
    }, () => {
      if (!active) return;
      setConnection(undefined);
      setError('The background VM connection closed. Reload this page to reconnect.');
    }).then((opened) => {
      client = opened;
      if (active) setConnection(opened);
      else opened.close();
    }).catch((failure: unknown) => {
      if (active) setError(errorMessage(failure));
    });
    return () => {
      active = false;
      client?.close();
    };
  }, [target]);

  return { connection, error };
}
