import { useEffect, useState } from 'react';
import { loadHostResources, type HostResources } from './host-resources';
import { errorMessage } from './vm-protocol';

export function useHostResources() {
  const [state, setState] = useState<{ host?: HostResources; error?: string }>({});

  useEffect(() => {
    let active = true;
    void loadHostResources().then((host) => {
      if (active) setState({ host });
    }, (failure: unknown) => {
      if (active) setState({ error: errorMessage(failure) });
    });
    return () => { active = false; };
  }, []);

  return state;
}
