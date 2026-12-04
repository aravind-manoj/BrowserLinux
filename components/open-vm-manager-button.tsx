import { useEffect, useState } from 'react';
import { PanelsTopLeft } from 'lucide-react';
import { browser } from 'wxt/browser';
import { Button } from './ui/button';

export function OpenVmManagerButton({ variant = 'outline' }: { variant?: 'default' | 'outline' }) {
  const [windowId, setWindowId] = useState<number>();
  const [error, setError] = useState(false);

  useEffect(() => {
    // Get the ID before the click so sidePanel.open runs within the user gesture.
    void browser.windows.getCurrent().then((window) => {
      setWindowId(window.id);
      if (window.id === undefined) setError(true);
    }).catch(() => setError(true));
  }, []);

  function open() {
    if (windowId === undefined) return;
    setError(false);
    void browser.sidePanel.open({ windowId }).catch(() => setError(true));
  }

  return (
    <>
      <Button
        type="button"
        variant={variant}
        onClick={open}
        disabled={windowId === undefined}
      >
        <PanelsTopLeft aria-hidden="true" />Open VM manager
      </Button>
      {error && (
        <p className="basis-full text-sm text-foreground" role="alert">
          Open the VM manager from the BrowserLinux toolbar button.
        </p>
      )}
    </>
  );
}
