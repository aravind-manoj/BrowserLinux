import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { browser } from 'wxt/browser';
import { useVmView } from '@/lib/use-vm-view';
import type { AppListing, RunningApp, VmState } from '@/lib/vm-protocol';
import { useExtensionTheme, useVmPreferences, useVmShortcuts } from '@/lib/use-vm-preferences';
import { tailnetEnabled, tailnetLoginUrl } from '@/lib/vm-settings';
import '@/styles/global.css';

const phaseLabels = {
  idle: 'Connecting to Debian…',
  starting: 'Starting Debian…',
  running: 'Running in background',
  stopping: 'Saving disk…',
  suspending: 'Saving session…',
  suspended: 'Debian suspended',
  stopped: 'Debian stopped',
  failed: 'Debian failed',
};

function networkStatus({ settings, tailscale }: VmState) {
  if (!settings || !tailnetEnabled(settings)) return settings?.mode === 'wisp' ? 'Custom Wisp' : 'Offline';
  if (tailscale?.state === 'needs-login') return 'Sign in to join your tailnet.';
  if (tailscale?.state === 'needs-machine-auth') return `Approve ${settings.hostname} in Tailscale Machines.`;
  if (tailscale?.exitNode?.usable) return `Exit node · ${tailscale.exitNode.peer?.name ?? settings.exitNode}`;
  if (tailscale?.error) return `Tailscale · ${tailscale.error}`;
  if (tailscale?.state === 'running') return settings.exitNode ? `Exit node unavailable · ${tailscale.exitNode?.reason ?? 'connecting'}` : 'Tailnet connected';
  return 'Connecting to Tailscale…';
}

function SidePanel() {
  const [state, setState] = useState<VmState>({ phase: 'idle' });
  const [apps, setApps] = useState<AppListing[]>([]);
  const [runningApps, setRunningApps] = useState<RunningApp[]>([]);
  const [filter, setFilter] = useState('');
  const [message, setMessage] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const preferences = useVmPreferences();
  useExtensionTheme(preferences.appearance.theme);
  useVmShortcuts(preferences.keyboard.shortcuts);
  const { connection, error } = useVmView((event) => {
    if (event.type === 'vm-state') {
      setState(event.state);
      if (event.state.phase !== 'running') setRefreshing(false);
    } else if (event.type === 'apps') {
      setApps(event.apps);
      setRefreshing(false);
      setMessage('');
    } else if (event.type === 'running-apps') {
      setRunningApps(event.apps);
    } else if (event.type === 'error') {
      setRefreshing(false);
      setMessage(event.message);
    }
  });
  const { phase } = state;
  const running = phase === 'running';
  const canStart = phase === 'stopped' || phase === 'failed' || phase === 'suspended';
  const loginUrl = tailnetLoginUrl(state.tailscale?.authURL, state.settings?.controlUrl);
  const query = filter.trim().toLowerCase();
  const visibleApps = apps.filter(({ name, description }) => `${name} ${description ?? ''}`.toLowerCase().includes(query));

  function refreshApps() {
    if (!connection) return;
    setRefreshing(true);
    setMessage('');
    connection.send({ type: 'refresh-apps' });
  }

  function launch(app: AppListing) {
    const id = encodeURIComponent(app.id);
    const instance = crypto.randomUUID();
    void browser.tabs.create({ url: browser.runtime.getURL(`/app.html?id=${id}&instance=${instance}`) })
      .catch(() => setMessage('The application tab could not be opened.'));
  }

  async function reopen(app: RunningApp) {
    try {
      if (app.tabId !== undefined) {
        const tab = await browser.tabs.update(app.tabId, { active: true }).catch(() => undefined);
        if (tab) {
          if (tab.windowId !== undefined) await browser.windows.update(tab.windowId, { focused: true });
          return;
        }
      }
      await browser.tabs.create({ url: browser.runtime.getURL(`/app.html?instance=${encodeURIComponent(app.instanceId)}`) });
    } catch {
      setMessage('The running application could not be reopened.');
    }
  }

  return (
    <main className="flex h-dvh flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-line bg-surface px-3 py-2">
        <p className="mr-auto flex min-w-0 items-center gap-2 text-xs text-muted" role="status">
          <span className={`size-2 shrink-0 rounded-full border border-muted ${running ? 'bg-foreground' : ''}`} aria-hidden="true" />
          {phaseLabels[phase]}
        </p>
        {connection && running && (
          <button type="button" className="button button-compact" onClick={() => connection.send({ type: 'vm-stop' })}>Stop</button>
        )}
        {connection && canStart && (
          <button type="button" className="button button-primary button-compact" onClick={() => connection.send({ type: 'vm-start' })}>{phase === 'suspended' ? 'Resume' : 'Start'}</button>
        )}
        <button type="button" className="button button-compact" onClick={() => void browser.runtime.openOptionsPage().catch(console.error)}>Settings</button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
      {running && (
        <section aria-labelledby="running-title" className="border-b border-line p-3">
          <h2 id="running-title" className="text-base font-semibold tracking-tight">Running apps</h2>
          {runningApps.length ? (
            <ul className="mt-2 grid gap-1.5">
              {runningApps.map((app) => (
                <li key={app.instanceId} className="flex min-w-0 items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate text-sm font-medium">{app.name} #{app.number}</strong>
                    <span className="block text-xs text-muted">{app.tabId === undefined ? 'In background' : 'In a tab'}</span>
                  </span>
                  <button type="button" className="button button-compact" aria-label={`Reopen ${app.name} #${app.number}`} onClick={() => void reopen(app)}>Reopen</button>
                  <button type="button" className="button button-compact" aria-label={`End ${app.name} #${app.number}`} onClick={() => connection?.send({ type: 'end-app', instanceId: app.instanceId })}>End</button>
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-xs text-muted">No running apps</p>}
        </section>
      )}
      <section aria-labelledby="apps-title" className="p-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id="apps-title" className="text-lg font-semibold tracking-tight">Installed apps</h2>
          {running && (
            <button type="button" className="button button-compact" onClick={refreshApps} disabled={!connection || refreshing}>
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
          )}
        </div>
        {running && apps.length > 0 && (
          <>
            <label htmlFor="app-search" className="sr-only">Search installed apps</label>
            <input
              id="app-search"
              type="search"
              placeholder="Search installed apps"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              className="mt-3 w-full rounded-md border border-line bg-canvas px-3 py-2 text-sm placeholder:text-muted"
            />
            <ul className="mt-3 grid gap-2">
              {visibleApps.map((app) => (
                <li key={app.id}>
                  <button
                    type="button"
                    aria-label={`Launch new ${app.name}`}
                    onClick={() => launch(app)}
                    className="flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-lg border border-line bg-surface p-3 text-left hover:border-muted hover:bg-raised"
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center rounded border border-line font-mono text-sm" aria-hidden="true">
                      {app.id === 'terminal' ? '>_' : app.name[0]?.toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate text-sm font-medium">{app.name}</strong>
                      {app.description && <span className="block truncate text-xs text-muted">{app.description}</span>}
                    </span>
                    <span className="text-muted" aria-hidden="true">↗</span>
                  </button>
                </li>
              ))}
            </ul>
            {!visibleApps.length && <p className="mt-4 text-sm text-muted">No apps match this search.</p>}
          </>
        )}
        {running && !apps.length && <p className="mt-3 text-sm text-muted">Reading installed apps…</p>}
        {canStart && <p className="mt-3 text-sm text-muted">Start Debian to open your apps.</p>}
      </section>
      </div>

      <footer className="grid max-h-[32dvh] shrink-0 gap-2 overflow-y-auto border-t border-line px-3 py-2.5 text-xs wrap-anywhere text-muted empty:hidden" aria-live="polite">
        {running && state.hardware && <p>{state.hardware.cpus} vCPU · {state.hardware.memoryMiB} MiB RAM</p>}
        {state.settings && (phase === 'running' || phase === 'starting') && (
          <p className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
            <span className="font-medium text-foreground">Network</span>
            <span>{networkStatus(state)}</span>
          </p>
        )}
        {(phase === 'running' || phase === 'starting') && loginUrl && (
          <a href={loginUrl} target="_blank" rel="noreferrer" className="text-link justify-self-start">
            Sign in to Tailscale
          </a>
        )}
        {running && state.settingsChanged && <p>VM settings changed. Stop and start Debian to apply them.</p>}
        {state.identityNotice && <p>{state.identityNotice}</p>}
        {state.diskNotice && <p>{state.diskNotice}</p>}
        {(error || state.error || message) && <p role="alert" className="text-foreground">{error || state.error || message}</p>}
      </footer>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<SidePanel />);
