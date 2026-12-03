import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PageNotice } from '@/components/page-notice';
import { openTerminalView } from './terminal-view';
import { useVmView } from '@/lib/use-vm-view';
import { useExtensionTheme, useGlobalPreferences, useVmCatalog, useVmShortcuts } from '@/lib/use-settings';
import { vmPageId } from '@/lib/vm-route';
import type { VmState } from '@/lib/vm-protocol';
import '@/styles/global.css';
import '@xterm/xterm/css/xterm.css';

const vmId = vmPageId();

function Console() {
  const container = useRef<HTMLDivElement>(null);
  const terminal = useRef<ReturnType<typeof openTerminalView> | undefined>(undefined);
  const [vm, setVm] = useState<VmState>({ phase: 'idle' });
  const [message, setMessage] = useState('');
  const { connection, error } = useVmView(vmId, (event) => {
    if (event.type === 'vm-state') setVm(event.state);
    else if (event.type === 'error') setMessage(event.message);
    else if (event.type === 'terminal-data') terminal.current?.write(event.data);
  });
  const running = vm.phase === 'running';
  const { catalog } = useVmCatalog();
  const name = catalog?.machines.find(({ id }) => id === vmId)?.name;
  const preferences = useGlobalPreferences();
  const extensionScheme = useExtensionTheme(preferences.appearance.theme);
  const { theme, fontSize } = preferences.terminal;
  const scheme = theme === 'auto' ? extensionScheme : theme;
  const appearance = useMemo(() => ({ scheme, fontSize }), [scheme, fontSize]);
  const appearanceRef = useRef(appearance);
  appearanceRef.current = appearance;
  useVmShortcuts(preferences.keyboard.shortcuts, vmId);
  useEffect(() => { terminal.current?.configure(appearance); }, [appearance]);
  useEffect(() => { document.title = `Console · ${name ?? 'BrowserLinux'}`; }, [name]);

  useEffect(() => {
    if (!connection || !container.current || !running) return;
    terminal.current = openTerminalView(container.current, connection, appearanceRef.current);
    return () => {
      terminal.current?.close();
      terminal.current = undefined;
    };
  }, [connection, running]);

  const notice = error || vm.error || message;

  return (
    <main className={running ? `flex h-dvh flex-col p-3 ${scheme === 'light' ? 'bg-white' : 'bg-black'}` : 'flex h-dvh flex-col'}>
      {!running && <PageNotice message={notice || 'Start the VM to use its console.'} error={!!notice} />}
      <div ref={container} className="min-h-0 flex-1" aria-label="Debian kernel console" />
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Console />);
