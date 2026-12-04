import { useEffect, useState } from 'react';
import { vmImageIds, type VmImageId } from './unkernel-release';
import { findVmImage, imageLibraryChannel } from './vm-images';
import { errorMessage } from './vm-protocol';

export function useImageLibrary() {
  const [library, setLibrary] = useState<{ installed?: ReadonlySet<VmImageId>; error?: string }>({});

  useEffect(() => {
    let revision = 0;
    function refresh() {
      const current = ++revision;
      void Promise.all(vmImageIds.map(async (id) => await findVmImage(id) ? id : undefined)).then((images) => {
        if (current === revision) setLibrary({ installed: new Set(images.filter((id) => id !== undefined)) });
      }, (error: unknown) => {
        if (current === revision) setLibrary({ error: errorMessage(error) });
      });
    }

    const channel = new BroadcastChannel(imageLibraryChannel);
    channel.addEventListener('message', refresh);
    window.addEventListener('focus', refresh);
    refresh();
    return () => {
      revision++;
      channel.close();
      window.removeEventListener('focus', refresh);
    };
  }, []);

  return library;
}
