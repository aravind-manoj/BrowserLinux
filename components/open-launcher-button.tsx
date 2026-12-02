import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';

export function OpenLauncherButton({ className = '' }: { className?: string }) {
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
      <button
        type="button"
        onClick={open}
        disabled={windowId === undefined}
        className={`button ${className}`}
      >
        Open launcher
      </button>
      {error && (
        <p className="basis-full text-sm text-foreground" role="alert">
          Open the launcher from the BrowserLinux toolbar button.
        </p>
      )}
    </>
  );
}
