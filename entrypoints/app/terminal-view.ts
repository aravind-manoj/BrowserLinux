import { FitAddon } from '@xterm/addon-fit';
import { Terminal, type ITheme } from '@xterm/xterm';
import type { VmConnection } from '@/lib/vm-client';
import type { ViewEvent } from '@/lib/vm-protocol';
import { defaultVmSettings, type VmSettings } from '@/lib/vm-settings';

type TerminalPreferences = Pick<VmSettings, 'terminal' | 'appearance'>;

function terminalTheme(settings: TerminalPreferences): ITheme {
  const preference = settings.terminal.theme;
  const extension = settings.appearance.theme;
  const light = preference === 'light' || (preference === 'auto' &&
    (extension === 'light' || (extension === 'system' && window.matchMedia('(prefers-color-scheme: light)').matches)));
  const base = light ? '#fff' : '#090909';
  const text = light ? '#18181b' : '#f2f2f2';
  return {
    background: settings.terminal.transparent ? '#00000000' : base,
    foreground: text,
    cursor: text,
    cursorAccent: base,
    selectionBackground: light ? '#d6d6d9' : '#424242',
    ...(light ? {
      black: '#181818', red: '#ad2424', green: '#256424', yellow: '#755600', blue: '#2455af', magenta: '#923170',
      cyan: '#006a76', white: '#626269', brightBlack: '#57575d', brightRed: '#b22929', brightGreen: '#336a26',
      brightYellow: '#715100', brightBlue: '#185dc0', brightMagenta: '#913076', brightCyan: '#006d7b', brightWhite: '#303032',
    } : {}),
  };
}

export function openTerminalView(container: HTMLElement, connection: VmConnection, settings: TerminalPreferences = defaultVmSettings) {
  const terminal = new Terminal({
    cursorBlink: true,
    allowTransparency: true,
    fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace',
    scrollback: 3000,
    theme: terminalTheme(settings),
    fontSize: settings.terminal.fontSize || (window.innerWidth < 640 ? 12 : 14),
  });
  const fit = new FitAddon();
  terminal.loadAddon(fit);
  terminal.open(container);
  fit.fit();
  const observer = new ResizeObserver(() => fit.fit());
  observer.observe(container);

  const input = terminal.onData((data) => connection.send({ type: 'terminal-input', data }));
  const resize = terminal.onResize(({ cols, rows }) => connection.send({ type: 'terminal-resize', cols, rows }));
  connection.send({ type: 'open-app' });
  connection.send({ type: 'terminal-resize', cols: terminal.cols, rows: terminal.rows });
  terminal.focus();

  return {
    receive(event: ViewEvent) {
      if (event.type === 'terminal-data') terminal.write(event.data);
    },
    configure(next: TerminalPreferences) {
      terminal.options.theme = terminalTheme(next);
      terminal.options.fontSize = next.terminal.fontSize || (window.innerWidth < 640 ? 12 : 14);
      fit.fit();
    },
    close() {
      observer.disconnect();
      input.dispose();
      resize.dispose();
      terminal.dispose();
    },
  };
}
