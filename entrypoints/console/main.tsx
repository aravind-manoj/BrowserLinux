import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PageNotice } from '@/components/page-notice';
import { openTerminalView } from './terminal-view';
import { useVmView } from '@/lib/use-vm-view';
import { useExtensionTheme, useGlobalPreferences, useVmCatalog, useVmShortcuts } from '@/lib/use-settings';
import { startConsoleHash, vmPageId } from '@/lib/vm-route';
import { errorMessage, type VmState } from '@/lib/vm-protocol';
import '@/styles/global.css';
import '@xterm/xterm/css/xterm.css';

function Console({ vmId }: { vmId: string }) {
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
  const getAppearance = useEffectEvent(() => ({ scheme, fontSize }));
  useVmShortcuts(preferences.keyboard.shortcuts, vmId);
  useEffect(() => { terminal.current?.configure({ scheme, fontSize }); }, [scheme, fontSize]);
  useEffect(() => { document.title = `Console · ${name ?? 'BrowserLinux'}`; }, [name]);

  useEffect(() => {
    if (!connection || vm.phase === 'idle' || location.hash !== startConsoleHash) return;
    history.replaceState(null, '', location.pathname + location.search);
    void connection.request({ type: 'vm-control', vmId, action: 'start' })
      .catch((failure: unknown) => setMessage(errorMessage(failure)));
  }, [connection, vm.phase, vmId]);

  useEffect(() => {
    if (!connection || !container.current || !running) return;
    const opened = openTerminalView(container.current, connection, getAppearance());
    terminal.current = opened;
    return () => {
      opened.close();
      terminal.current = undefined;
    };
  }, [connection, running]);

  const notice = error || vm.error || message;
  const starting = vm.phase === 'starting' || location.hash === startConsoleHash;
  const status = starting ? 'Starting the VM…' : 'Start the VM to use its console.';

  if (!running) {
    return (
      <main className="grid min-h-dvh place-items-center bg-background">
        <PageNotice message={notice || status} error={!!notice} />
      </main>
    );
  }

  return (
    <main className={`flex h-dvh flex-col p-3 ${scheme === 'light' ? 'bg-white' : 'bg-black'}`}>
      <div ref={container} className="min-h-0 flex-1" aria-label="Guest kernel console" />
    </main>
  );
}

const vmId = vmPageId();
createRoot(document.getElementById('root')!).render(vmId
  ? <Console vmId={vmId} />
  : <PageNotice error message="Open the console for a specific VM from the VM manager." />);
