import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { PageNotice } from '@/components/page-notice';
import { loadUnkernel } from '@/lib/unkernel';
import { useExtensionTheme, useGlobalPreferences } from '@/lib/use-settings';
import { useVmView } from '@/lib/use-vm-view';
import { vmPageId } from '@/lib/vm-route';
import { errorMessage, type DisplayInput, type VmState } from '@/lib/vm-protocol';
import '@/styles/global.css';

function Display({ vmId }: { vmId: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [vm, setVm] = useState<VmState>({ phase: 'idle' });
  const [painted, setPainted] = useState(false);
  const [message, setMessage] = useState('');
  const [sdk, setSdk] = useState<typeof import('unkernel/web')>();
  const preferences = useGlobalPreferences();
  useExtensionTheme(preferences.appearance.theme);
  const { connection, error } = useVmView(vmId, (event) => {
    if (event.type === 'vm-state') setVm(event.state);
    else if (event.type === 'error') setMessage(event.message);
  });
  const available = vm.phase === 'running' && vm.hardware?.display;

  useEffect(() => {
    let active = true;
    void loadUnkernel().then(
      (sdk) => { if (active) setSdk(sdk); },
      (failure: unknown) => { if (active) setMessage(errorMessage(failure)); },
    );
    return () => { active = false; };
  }, []);

  useEffect(() => {
    setPainted(false);
    const target = canvas.current;
    if (!available || !connection || !target) return;
    const context = target.getContext('2d');
    if (!context) {
      setMessage('Could not open the VM display canvas.');
      return;
    }

    let active = true;
    let hasFrame = false;
    let frameRequest: number | undefined;
    let sequence: string | undefined;
    const draw = async () => {
      try {
        if (!document.hidden) {
          const result = await connection.request({ type: 'display-frame', since: sequence });
          if (!active) return;
          sequence = result.sequence;
          const frame = result.frame;
          if (frame) {
            if (target.width !== frame.width) target.width = frame.width;
            if (target.height !== frame.height) target.height = frame.height;
            const data = frame.data.buffer instanceof ArrayBuffer ? frame.data as Uint8ClampedArray<ArrayBuffer> : frame.data.slice();
            context.putImageData(new ImageData(data, frame.width, frame.height), 0, 0);
          }
          if (frame !== undefined && hasFrame !== !!frame) {
            hasFrame = !!frame;
            setPainted(hasFrame);
          }
        }
        if (active) frameRequest = requestAnimationFrame(() => void draw());
      } catch (failure) {
        if (active) {
          setPainted(false);
          setMessage(errorMessage(failure));
        }
      }
    };
    void draw();
    return () => {
      active = false;
      if (frameRequest !== undefined) cancelAnimationFrame(frameRequest);
    };
  }, [available, connection]);

  const send = (input: DisplayInput) => connection?.send({ type: 'display-input', input });
  const mouseButtons = sdk && [sdk.BTN_LEFT, sdk.BTN_MIDDLE, sdk.BTN_RIGHT];

  function key(event: KeyboardEvent<HTMLCanvasElement>) {
    const code = sdk?.domCodeToLinux(event.code);
    if (!code) return;
    event.preventDefault();
    send({ action: 'key', code, down: event.type === 'keydown' });
  }

  function button(event: MouseEvent<HTMLCanvasElement>) {
    const down = event.type === 'mousedown';
    if (down) event.currentTarget.focus();
    const code = mouseButtons?.[event.button];
    if (code) send({ action: 'button', code, down });
  }

  const notice = error || vm.error || message;
  const label = notice || (vm.phase !== 'running' ? 'The VM is not running.' :
    available ? 'Waiting for a guest program to draw to the display.' : 'Enable the framebuffer or virtio GPU in Settings.');

  return (
    <main className="grid min-h-dvh place-items-center bg-background">
      <canvas
        aria-label="Guest screen"
        className={painted ? 'max-h-dvh max-w-full object-contain' : 'hidden'}
        ref={canvas} tabIndex={0}
        onBlur={() => send({ action: 'release' })}
        onKeyDown={key}
        onKeyUp={key}
        onMouseMove={(event) => {
          const bounds = event.currentTarget.getBoundingClientRect();
          send({ action: 'move', x: (event.clientX - bounds.left) / bounds.width, y: (event.clientY - bounds.top) / bounds.height, dx: event.movementX, dy: event.movementY });
        }}
        onMouseDown={button}
        onMouseUp={button}
        onMouseLeave={() => send({ action: 'release' })}
        onWheel={(event) => send({ action: 'wheel', clicks: -Math.sign(event.deltaY) })}
        onContextMenu={(event) => event.preventDefault()}
      />
      {!painted && <PageNotice message={label} error={!!notice} />}
    </main>
  );
}

document.title = 'Guest display · BrowserLinux';
const vmId = vmPageId();
createRoot(document.getElementById('root')!).render(vmId
  ? <Display vmId={vmId} />
  : <PageNotice error message="Open the display for a specific VM from the VM manager." />);
