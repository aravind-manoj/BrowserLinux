import { FitAddon } from '@xterm/addon-fit';
import { Terminal, type ITheme } from '@xterm/xterm';
import type { ColorScheme } from '@/lib/extension-icons';
import type { VmConnection } from '@/lib/vm-client';

interface TerminalAppearance {
  scheme: ColorScheme;
  fontSize: number;
}

const palettes: Record<ColorScheme, ITheme> = {
  dark: { background: '#000', foreground: '#fff', cursor: '#fff', cursorAccent: '#000', selectionBackground: '#424242' },
  light: {
    background: '#fff', foreground: '#000', cursor: '#000', cursorAccent: '#fff', selectionBackground: '#d6d6d9',
    black: '#181818', red: '#ad2424', green: '#256424', yellow: '#755600', blue: '#2455af', magenta: '#923170',
    cyan: '#006a76', white: '#626269', brightBlack: '#57575d', brightRed: '#b22929', brightGreen: '#336a26',
    brightYellow: '#715100', brightBlue: '#185dc0', brightMagenta: '#913076', brightCyan: '#006d7b', brightWhite: '#303032',
  },
};

function fontSizeFor(size: number) {
  return size || (window.innerWidth < 640 ? 12 : 14);
}

export function openTerminalView(container: HTMLElement, connection: VmConnection, appearance: TerminalAppearance) {
  const terminal = new Terminal({
    cursorBlink: true,
    fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace',
    scrollback: 3000,
    theme: palettes[appearance.scheme],
    fontSize: fontSizeFor(appearance.fontSize),
  });
  const fit = new FitAddon();
  terminal.loadAddon(fit);
  terminal.open(container);
  fit.fit();
  const observer = new ResizeObserver(() => fit.fit());
  observer.observe(container);

  const input = terminal.onData((data) => connection.send({ type: 'terminal-input', data }));
  const resize = terminal.onResize(({ cols, rows }) => connection.send({ type: 'terminal-resize', cols, rows }));
  connection.send({ type: 'open-console' });
  connection.send({ type: 'terminal-resize', cols: terminal.cols, rows: terminal.rows });
  terminal.focus();

  return {
    write(data: string) {
      terminal.write(data);
    },
    configure(next: TerminalAppearance) {
      terminal.options.theme = palettes[next.scheme];
      const fontSize = fontSizeFor(next.fontSize);
      if (terminal.options.fontSize !== fontSize) {
        terminal.options.fontSize = fontSize;
        fit.fit();
      }
    },
    close() {
      observer.disconnect();
      input.dispose();
      resize.dispose();
      terminal.dispose();
    },
  };
}
