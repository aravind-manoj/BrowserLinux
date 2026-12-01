import { createRoot } from 'react-dom/client';
import type { TailscaleStatus } from 'unkernel/web';
import { browser } from 'wxt/browser';
import { useTerminalSession } from './use-terminal-session';
import '@/styles/global.css';
import '@xterm/xterm/css/xterm.css';

const phaseLabels = {
  starting: 'Starting Debian…',
  running: 'Shell',
  stopping: 'Saving disk…',
  stopped: 'Debian stopped',
  failed: 'Debian failed',
};

function getNetworkStatus(exitNode: string, status?: TailscaleStatus) {
  if (status?.state === 'needs-login') return 'Sign in to join your tailnet.';
  if (status?.state === 'needs-machine-auth') return 'Approve browserlinux in Tailscale Machines.';
  if (status?.exitNode?.usable) return `Exit node · ${status.exitNode.peer?.name ?? exitNode}`;
  if (status?.error) return `Tailscale · ${status.error}`;
  if (status?.state === 'running') return `Exit node unavailable · ${status.exitNode?.reason ?? 'connecting'}`;
  return 'Connecting to Tailscale…';
}

function SidePanel() {
  const { hostRef, session, start, stop } = useTerminalSession();
  const { phase, settings, tailscale } = session;
  const active = phase === 'starting' || phase === 'running';
  const loginUrl = URL.parse(tailscale?.authURL ?? '');

  return (
    <main className="flex h-dvh flex-col">
      <header className="flex shrink-0 items-center gap-2.5 border-b border-line px-3 py-3">
        <img src="/icon/32.png" width="32" height="32" alt="" className="shrink-0" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm leading-tight font-semibold">Debian 13</h1>
          <p className="truncate font-mono text-xs leading-tight text-muted">BrowserLinux</p>
        </div>
        <button
          type="button"
          className="button button-compact shrink-0"
          onClick={() => void browser.runtime.openOptionsPage().catch(console.error)}
        >
          Settings
        </button>
      </header>

      <section
        className="m-2.5 flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-line bg-terminal"
        aria-label="Terminal session"
      >
        <div className="flex min-h-11 shrink-0 items-center justify-between gap-2 border-b border-line bg-surface px-3 py-1.5">
          <div className="flex min-w-0 items-center gap-2" role="status">
            <span className={`size-2 shrink-0 rounded-full border border-muted ${phase === 'running' ? 'bg-foreground' : ''}`} aria-hidden="true" />
            <span className="truncate font-mono text-xs">{phaseLabels[phase]}</span>
          </div>
          {phase === 'running' && <button type="button" className="button button-compact shrink-0" onClick={stop}>Stop</button>}
          {(phase === 'stopped' || phase === 'failed') && (
            <button type="button" className="button button-primary button-compact shrink-0" onClick={start}>Start</button>
          )}
        </div>
        <div className="min-h-0 min-w-0 flex-1 overflow-hidden p-2.5 grayscale">
          <div ref={hostRef} className="size-full overflow-hidden" aria-label="Debian terminal" />
        </div>
      </section>

      <footer className="grid max-h-[32dvh] shrink-0 gap-2 overflow-y-auto border-t border-line px-3 py-2.5 text-xs wrap-anywhere text-muted empty:hidden" aria-live="polite">
        {active && settings && (
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
            <span className="font-medium text-foreground">Network</span>
            <span>
              {settings.mode === 'tailscale' ? getNetworkStatus(settings.exitNode, tailscale) : 'Offline'}
            </span>
          </div>
        )}
        {active && loginUrl?.origin === 'https://login.tailscale.com' && (
          <a href={loginUrl.href} target="_blank" rel="noreferrer" className="text-link justify-self-start">
            Sign in to Tailscale
          </a>
        )}
        {active && session.settingsChanged && <p>Network settings changed. Stop and start Debian to apply them.</p>}
        {session.identityNotice && <p>{session.identityNotice}</p>}
        {session.diskNotice && <p>{session.diskNotice}</p>}
        {session.error && <p role="alert" className="text-foreground">{session.error}</p>}
      </footer>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<SidePanel />);
