import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { openTerminalView } from '../app/terminal-view';
import { useVmView } from '@/lib/use-vm-view';
import { useExtensionTheme, useVmPreferences, useVmShortcuts } from '@/lib/use-vm-preferences';
import type { VmState } from '@/lib/vm-protocol';
import '@/styles/global.css';
import '@xterm/xterm/css/xterm.css';

function Console() {
  const container = useRef<HTMLDivElement>(null);
  const terminal = useRef<ReturnType<typeof openTerminalView> | undefined>(undefined);
  const [vm, setVm] = useState<VmState>({ phase: 'idle' });
  const { connection, error } = useVmView((event) => {
    if (event.type === 'vm-state') setVm(event.state);
    else terminal.current?.receive(event);
  });
  const running = vm.phase === 'running';
  const preferences = useVmPreferences();
  const settingsRef = useRef(preferences);
  settingsRef.current = preferences;
  useExtensionTheme(preferences.appearance.theme);
  useVmShortcuts(preferences.keyboard.shortcuts);
  useEffect(() => { terminal.current?.configure(preferences); }, [preferences]);

  useEffect(() => {
    if (!connection || !container.current || !running) return;
    terminal.current = openTerminalView(container.current, connection, settingsRef.current);
    return () => {
      terminal.current?.close();
      terminal.current = undefined;
    };
  }, [connection, running]);

  return (
    <main className="flex h-dvh flex-col bg-terminal p-3">
      {!running && <p role="status" className="p-2 text-sm text-muted">{error || vm.error || 'The kernel console is available while Debian is running.'}</p>}
      <div ref={container} className="min-h-0 flex-1" aria-label="Debian kernel console" />
    </main>
  );
}

document.title = 'Kernel console · BrowserLinux';
createRoot(document.getElementById('root')!).render(<Console />);
