import { useEffect, useRef, useState } from 'react';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import type { ExitResult, Pty, TailscaleStatus } from 'unkernel/web';
import { browser } from 'wxt/browser';
import { saveTailscaleIdentity, startDebian } from '@/lib/debian-kernel';
import { loadNetworkSettings, networkSettingsKey, type NetworkSettings } from '@/lib/network-settings';

interface SessionState {
  phase: 'starting' | 'running' | 'stopping' | 'stopped' | 'failed';
  settings?: NetworkSettings;
  tailscale?: TailscaleStatus;
  settingsChanged?: boolean;
  identityNotice?: string;
  diskNotice?: string;
  error?: string;
}

type StopSession = () => Promise<ExitResult>;
const startingSession: SessionState = { phase: 'starting' };

async function runTerminalSession({ terminal, signal, update, registerStop }: {
  terminal: Terminal;
  signal: AbortSignal;
  update: (state: Partial<SessionState>) => void;
  registerStop: (stop: StopSession | null) => void;
}) {
  const settings = await loadNetworkSettings();
  signal.throwIfAborted();
  update({ settings });

  let shell: Pty | undefined;
  let bootLog = '';
  let identityWrites = Promise.resolve();
  const decoder = new TextDecoder();

  try {
    const vm = await startDebian({
      settings,
      signal,
      onTailscale(event) {
        if (signal.aborted) return;
        if (event.type === 'status') {
          update({ tailscale: event.status });
        } else if (event.type === 'state') {
          identityWrites = identityWrites.then(() => saveTailscaleIdentity(event.state)).catch(() => {
            update({ identityNotice: 'Could not save the Tailscale identity. You may need to sign in again.' });
          });
        }
      },
      onDiskError() {
        update({ diskNotice: 'Debian reported a disk write error.' });
      },
      onOutput(bytes) {
        if (!shell) bootLog = (bootLog + decoder.decode(bytes, { stream: true })).slice(-8192);
      },
    });

    let stopping: Promise<ExitResult> | undefined;
    function stop() {
      stopping ??= (async () => {
        update({ phase: 'stopping' });
        if (!(await vm.sync({ timeout: 5000 }).catch(() => false))) {
          update({ diskNotice: 'Debian could not confirm that all disk writes were saved.' });
        }
        return vm.stop();
      })();
      return stopping;
    }

    try {
      const disk = vm.disks[0];
      if (!disk?.persistent) {
        throw new Error(disk?.notice ?? 'Persistent storage could not be attached.');
      }

      shell = await Promise.race([
        vm.spawn(undefined, undefined, { cols: terminal.cols, rows: terminal.rows, signal }),
        vm.exited.then(() => undefined),
      ]);

      if (shell && !signal.aborted) {
        const pty = shell;
        pty.resize(terminal.cols, terminal.rows);
        const input = terminal.onData((data) => void pty.write(data).catch(() => {}));
        const resize = terminal.onResize(({ cols, rows }) => pty.resize(cols, rows));
        registerStop(stop);
        update({ phase: 'running' });
        terminal.focus();

        try {
          const output = pty.output.pipeTo(new WritableStream<Uint8Array>({
            write: (bytes) => new Promise<void>((resolve) => terminal.write(bytes, resolve)),
          }), { signal });
          const shellExited = Promise.all([output, pty.ended]).then(() => undefined);
          const exit = await Promise.race([vm.exited, shellExited]);
          if (!exit && !signal.aborted) await stop();
        } finally {
          input.dispose();
          resize.dispose();
        }
      }

      const { kind, reason } = await vm.exited;
      if (kind !== 'halt' && kind !== 'stopped') {
        throw new Error(reason || `Debian exited (${kind}).`);
      }
    } finally {
      registerStop(null);
      await vm.stop();
    }
  } catch (error) {
    if (!signal.aborted && !shell && bootLog) terminal.write(bootLog);
    throw error;
  } finally {
    await identityWrites;
  }

  update({ phase: 'stopped' });
}

export function useTerminalSession() {
  const hostRef = useRef<HTMLDivElement>(null);
  const stopRef = useRef<StopSession>(null);
  const [session, setSession] = useState(startingSession);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const controller = new AbortController();
    const { signal } = controller;
    const theme = getComputedStyle(host);
    const background = theme.getPropertyValue('--color-terminal').trim();
    const foreground = theme.getPropertyValue('--color-foreground').trim();
    const terminal = new Terminal({
      cursorBlink: true,
      fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace',
      fontSize: 13,
      scrollback: 3000,
      theme: {
        background,
        foreground,
        cursor: foreground,
        cursorAccent: background,
        selectionBackground: theme.getPropertyValue('--color-selection').trim(),
      },
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(host);
    const observer = new ResizeObserver(() => fit.fit());
    observer.observe(host);
    fit.fit();

    function update(patch: Partial<SessionState>) {
      if (!signal.aborted) setSession((current) => ({ ...current, ...patch }));
    }

    const onSettingsChanged: Parameters<typeof browser.storage.onChanged.addListener>[0] = (changes, area) => {
      if (area === 'local' && networkSettingsKey in changes) update({ settingsChanged: true });
    };
    browser.storage.onChanged.addListener(onSettingsChanged);

    void navigator.locks.request('browserlinux-debian', { ifAvailable: true }, async (lock) => {
      signal.throwIfAborted();
      if (!lock) throw new Error('Debian is already running in another BrowserLinux panel. Close it or stop Debian there and try again.');

      await runTerminalSession({
        terminal,
        signal,
        update,
        registerStop(stop) {
          if (!signal.aborted) stopRef.current = stop;
        },
      });
    }).catch((error: unknown) => {
      update({ phase: 'failed', error: error instanceof Error ? error.message : String(error) });
    });

    return () => {
      controller.abort();
      stopRef.current = null;
      browser.storage.onChanged.removeListener(onSettingsChanged);
      observer.disconnect();
      terminal.dispose();
    };
  }, [attempt]);

  function start() {
    setSession(startingSession);
    setAttempt((current) => current + 1);
  }

  function stop() {
    void stopRef.current?.().catch(console.error);
  }

  return { hostRef, session, start, stop };
}
