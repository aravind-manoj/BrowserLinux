import { useEffect, useEffectEvent, useState } from 'react';
import { PanelsTopLeft } from 'lucide-react';
import { browser } from 'wxt/browser';
import { Button } from './ui/button';

const managerUnavailable = 'Open the VM manager from the BrowserLinux toolbar button.';

export function OpenVmManagerButton({ variant = 'outline', reportError }: {
  variant?: 'default' | 'outline';
  reportError(message: string): void;
}) {
  const [windowId, setWindowId] = useState<number>();
  const reportUnavailable = useEffectEvent(() => reportError(managerUnavailable));

  useEffect(() => {
    // Get the ID before the click so sidePanel.open runs within the user gesture.
    let active = true;
    void browser.windows.getCurrent().then((window) => {
      if (!active) return;
      setWindowId(window.id);
      if (window.id === undefined) reportUnavailable();
    }).catch(() => { if (active) reportUnavailable(); });
    return () => { active = false; };
  }, []);

  function open() {
    if (windowId === undefined) return;
    reportError('');
    void browser.sidePanel.open({ windowId }).catch(() => reportError(managerUnavailable));
  }

  return (
    <Button type="button" variant={variant} onClick={open} disabled={windowId === undefined}>
      <PanelsTopLeft aria-hidden="true" />Open VM manager
    </Button>
  );
}
