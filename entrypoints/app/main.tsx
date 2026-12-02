import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useVmView } from '@/lib/use-vm-view';
import { useExtensionTheme, useVmPreferences, useVmShortcuts } from '@/lib/use-vm-preferences';
import type { AppListing, ViewEvent, VmState } from '@/lib/vm-protocol';
import type { VmSettings } from '@/lib/vm-settings';
import { openTerminalView } from './terminal-view';
import '@/styles/global.css';
import '@xterm/xterm/css/xterm.css';

interface AppView {
  receive(event: ViewEvent): void;
  close(): void;
  configure?(settings: VmSettings): void;
}

const appUrl = new URL(location.href);
if (appUrl.searchParams.has('id') && !appUrl.searchParams.has('instance')) {
  appUrl.searchParams.set('instance', crypto.randomUUID());
  history.replaceState(null, '', appUrl);
}

function AppPage() {
  const container = useRef<HTMLDivElement>(null);
  const current = useRef<AppView | undefined>(undefined);
  const [state, setState] = useState<VmState>({ phase: 'idle' });
  const [app, setApp] = useState<AppListing>();
  const [instanceNumber, setInstanceNumber] = useState<number>();
  const [message, setMessage] = useState('');
  const [hasWindow, setHasWindow] = useState(false);
  const settings = useVmPreferences();
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  useExtensionTheme(settings.appearance.theme);
  useVmShortcuts(settings.keyboard.shortcuts);
  const { connection, error } = useVmView((event) => {
    if (event.type === 'vm-state') {
      setState(event.state);
      if (event.state.phase === 'starting') {
        setApp(undefined);
        setInstanceNumber(undefined);
        setMessage('');
      }
    } else if (event.type === 'app') {
      setApp(event.app);
    } else if (event.type === 'app-attached') {
      appUrl.searchParams.delete('id');
      history.replaceState(null, '', appUrl);
      setInstanceNumber(event.number);
    } else if (event.type === 'error' || event.type === 'app-ended') setMessage(event.message);
    else current.current?.receive(event);
  });
  const kind = app?.kind;
  const title = app ? `${app.name}${instanceNumber === undefined ? '' : ` #${instanceNumber}`}` : 'Debian app';
  const attached = state.phase === 'running' || state.phase === 'suspending';

  useEffect(() => { document.title = `${title} · BrowserLinux`; }, [title]);
  useEffect(() => { current.current?.configure?.(settings); }, [settings]);

  useEffect(() => {
    if (!settings.session.warnOnClose || !attached || instanceNumber === undefined || message) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [settings.session.warnOnClose, attached, instanceNumber, message]);

  useEffect(() => {
    if (!connection || !attached || !kind || !container.current) return;
    const host = container.current;
    setMessage('');
    setHasWindow(false);
    if (kind === 'terminal') {
      current.current = openTerminalView(host, connection, settingsRef.current);
    } else {
      let cancelled = false;
      void import('./graphical-view').then(({ openGraphicalView }) => {
        if (!cancelled) current.current = openGraphicalView(host, connection, () => setHasWindow(true), setMessage);
      }).catch((failure: unknown) => {
        if (!cancelled) setMessage(failure instanceof Error ? failure.message : String(failure));
      });
      return () => {
        cancelled = true;
        current.current?.close();
        current.current = undefined;
      };
    }
    return () => {
      current.current?.close();
      current.current = undefined;
    };
  }, [connection, kind, attached]);

  const suspended = state.phase === 'suspended';
  const canStart = state.phase === 'stopped' || state.phase === 'failed' || suspended;
  const waiting = !attached || !app || (kind === 'graphical' && !hasWindow);
  const notice = error || state.error || message || (waiting ? (
    suspended ? 'Debian is suspended.' : canStart ? 'Debian is stopped.' : state.phase === 'stopping' ? 'Stopping Debian…' : app ? 'Opening application…' : 'Connecting to Debian…'
  ) : '');
  const appearance = settings.appearance;
  const terminalBase = kind === 'terminal' && settings.terminal.theme !== 'auto' ? settings.terminal.theme === 'light' ? '#fff' : '#090909' : undefined;
  const image = appearance.wallpaper === 'custom' && /^data:image\/(?:png|jpeg|webp|avif);base64,/.test(appearance.image)
    ? `url("${appearance.image}")` : undefined;

  return (
    <main className="relative isolate flex h-dvh flex-col overflow-hidden bg-terminal" style={{ backgroundColor: terminalBase }}>
      <div className="app-wallpaper" aria-hidden="true" data-wallpaper={appearance.wallpaper}
        style={{ backgroundImage: image, filter: `grayscale(1)${appearance.blur ? ' blur(7px)' : ''}`, opacity: 1 - appearance.dim / 100 }} />
      {(notice || canStart) && <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-surface px-4 py-2">
        {notice && <p className="min-w-0 flex-1 text-sm wrap-anywhere text-muted" role="status">{notice}</p>}
        {canStart && connection && (
          <button type="button" className="button button-compact" onClick={() => connection.send({ type: 'vm-start' })}>
            {suspended ? 'Resume Debian' : 'Start Debian'}
          </button>
        )}
      </div>}
      <div className={`min-h-0 flex-1 overflow-hidden ${kind === 'terminal' ? 'p-3' : ''}`}>
        <div ref={container} className="relative size-full overflow-hidden" aria-label={app?.name ?? 'Debian application'} />
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<AppPage />);
