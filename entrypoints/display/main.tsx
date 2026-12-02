import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { loadUnkernel } from '@/lib/unkernel';
import { useVmView } from '@/lib/use-vm-view';
import type { DisplayInput, VmState } from '@/lib/vm-protocol';
import '@/styles/global.css';

function Display() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [vm, setVm] = useState<VmState>({ phase: 'idle' });
  const [painted, setPainted] = useState(false);
  const [message, setMessage] = useState('');
  const [sdk, setSdk] = useState<typeof import('unkernel/web')>();
  const { connection, error } = useVmView((event) => {
    if (event.type === 'vm-state') setVm(event.state);
  });
  const available = vm.phase === 'running' && vm.hardware?.display;

  useEffect(() => { void loadUnkernel().then(setSdk); }, []);
  useEffect(() => {
    if (!available || !connection) {
      setPainted(false);
      return;
    }
    let active = true;
    let frameRequest: number;
    let sequence: string | undefined;
    async function draw() {
      if (!active || !connection) return;
      try {
        if (!document.hidden) {
          const result = await connection.request({ type: 'display-frame', since: sequence });
          sequence = result.sequence;
          const frame = result.frame;
          const target = canvas.current;
          if (active && target && frame) {
            if (target.width !== frame.width) target.width = frame.width;
            if (target.height !== frame.height) target.height = frame.height;
            const data = frame.data.buffer instanceof ArrayBuffer ? frame.data as Uint8ClampedArray<ArrayBuffer> : frame.data.slice();
            target.getContext('2d')?.putImageData(new ImageData(data, frame.width, frame.height), 0, 0);
            setPainted(true);
          } else if (active && frame === null) {
            setPainted(false);
          }
        }
        if (active) frameRequest = requestAnimationFrame(() => void draw());
      } catch (failure) {
        if (active) setMessage(failure instanceof Error ? failure.message : String(failure));
      }
    }
    void draw();
    return () => { active = false; cancelAnimationFrame(frameRequest); };
  }, [available, connection]);

  const send = (input: DisplayInput) => connection?.send({ type: 'display-input', input });
  const label = error || vm.error || message || (vm.phase !== 'running' ? 'The VM is not running.' :
    available ? 'Waiting for a Debian program to draw to the display.' : 'Enable the framebuffer or virtio GPU in Settings.');

  return (
    <main className="grid min-h-dvh place-items-center bg-black text-white">
      <canvas
        aria-label="Debian screen"
        className={painted ? 'max-h-dvh max-w-full object-contain' : 'hidden'}
        ref={canvas} tabIndex={0}
        onBlur={() => send({ action: 'release' })}
        onKeyDown={(event) => {
          const code = sdk?.domCodeToLinux(event.code);
          if (code) { event.preventDefault(); send({ action: 'key', code, down: true }); }
        }}
        onKeyUp={(event) => {
          const code = sdk?.domCodeToLinux(event.code);
          if (code) { event.preventDefault(); send({ action: 'key', code, down: false }); }
        }}
        onMouseMove={(event) => {
          const bounds = event.currentTarget.getBoundingClientRect();
          send({ action: 'move', x: (event.clientX - bounds.left) / bounds.width, y: (event.clientY - bounds.top) / bounds.height, dx: event.movementX, dy: event.movementY });
        }}
        onMouseDown={(event) => {
          event.currentTarget.focus();
          const code = [sdk?.BTN_LEFT, sdk?.BTN_MIDDLE, sdk?.BTN_RIGHT][event.button];
          if (code) send({ action: 'button', code, down: true });
        }}
        onMouseUp={(event) => {
          const code = [sdk?.BTN_LEFT, sdk?.BTN_MIDDLE, sdk?.BTN_RIGHT][event.button];
          if (code) send({ action: 'button', code, down: false });
        }}
        onMouseLeave={() => send({ action: 'release' })}
        onWheel={(event) => send({ action: 'wheel', clicks: -Math.sign(event.deltaY) })}
        onContextMenu={(event) => event.preventDefault()}
      />
      {!painted && <p role="status" className="p-6 text-center text-sm text-neutral-400">{label}</p>}
    </main>
  );
}

document.title = 'Guest display · BrowserLinux';
createRoot(document.getElementById('root')!).render(<Display />);
