import { browser } from 'wxt/browser';
import type { KernelHandle, Subprocess, VsockConnection } from 'unkernel/web';
import type { AppDisplay } from '@/lib/app-display';
import type { ViewEvent, ViewRequest } from '@/lib/vm-protocol';
import type { DesktopApp } from './desktop-apps';
import { openDisplayBuffers } from './display-buffers';

const relayPath = '/run/browserlinux/wlandr';

export async function stageDisplayRelay(vm: KernelHandle) {
  const response = await fetch(browser.runtime.getURL('/linux/wland/wlandr-arm64'));
  if (!response.ok) throw new Error('The bundled display relay could not be loaded.');
  const result = await vm.exec('/bin/sh', [
    '-c', 'set -e; install -d -m 755 /run/browserlinux; cat > "$1"; chmod 755 "$1"', 'stage-relay', relayPath,
  ], { input: new Uint8Array(await response.arrayBuffer()), user: 'root' });
  if (result.exitCode !== 0) throw new Error(result.stderr || 'The display relay could not be installed.');
}

const runGraphicalApp = `
set -eu
relay="$1"
port="$2"
display="$3"
profile="$4"
buffers="$5"
gpu="$6"
vulkan="$7"
shift 7
export XDG_RUNTIME_DIR
XDG_RUNTIME_DIR="$(mktemp -d /tmp/browserlinux.XXXXXXXX)"
export WAYLAND_DISPLAY=wayland-0 XDG_SESSION_TYPE=wayland
export GDK_BACKEND=wayland,x11 QT_QPA_PLATFORM='wayland;xcb' MOZ_ENABLE_WAYLAND=1
export XCURSOR_SIZE=24

relay_pid=
cleanup() {
  [ -z "$relay_pid" ] || kill "$relay_pid" 2>/dev/null || :
  rm -rf -- "$XDG_RUNTIME_DIR"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

xwayland=()
if [ -x /usr/bin/Xwayland ] && [ -x /usr/lib/kw/xwayland-satellite ]; then
  [ -d /tmp/.X11-unix ] || sudo -n install -d -m 1777 /tmp/.X11-unix
  xwayland=(--xwayland /usr/lib/kw/xwayland-satellite --lodpi --xwayland-display "$display")
  export DISPLAY=":$display"
fi
graphics=()
if [ "$gpu" != off ] && [ -c /dev/dri/renderD128 ]; then
  graphics+=(--dmabuf "$gpu:/dev/dri/renderD128")
  if [ "$gpu" = virtgpu ]; then graphics+=(--no-fence-wait); fi
fi
if [ "$vulkan" = yes ]; then graphics+=(--external-buffers); fi
"$relay" --profile "$profile" --link "vsock:2:$port" --buffers "$buffers" --display "$WAYLAND_DISPLAY" "\${graphics[@]}" "\${xwayland[@]}" &
relay_pid=$!
for ((attempt = 0; attempt < 100; attempt++)); do
  if [ -S "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY" ]; then
    dbus-run-session -- "$@"
    exit
  fi
  kill -0 "$relay_pid" || exit 1
  sleep 0.1
done
echo 'The guest display relay did not start.' >&2
exit 1
`;

export function launchGraphicalApp(vm: KernelHandle, app: DesktopApp, display: number, graphics: AppDisplay) {
  const command = app.command;
  if (!command || !vm.vsock) throw new Error('The graphical display device is unavailable.');
  const [program, ...args] = command;
  const videoOptions = program.split('/').at(-1) === 'mpv' && vm.va
    ? graphics.accelerated && graphics.gpu
      ? ['--hwdec=vaapi', '--vo=dmabuf-wayland,gpu,']
      : ['--hwdec=vaapi-copy']
    : [];
  const gpu = graphics.gpu ? graphics.accelerated ? 'virtgpu' : 'readback' : 'off';
  const displayBuffers = graphics.accelerated ? openDisplayBuffers(vm) : undefined;

  const controller = new AbortController();
  const { signal } = controller;
  let process: Subprocess | undefined;
  let connection: VsockConnection | undefined;
  let writer: WritableStreamDefaultWriter<Uint8Array | string> | undefined;
  let viewer: ((message: ViewEvent) => void) | undefined;

  function resetConnection() {
    connection?.reset();
    connection = undefined;
    writer = undefined;
  }

  function forward() {
    if (!viewer || !connection || writer) return;
    const socket = connection;
    const send = viewer;
    writer = socket.writable.getWriter();
    send({ type: 'wayland-connected' });
    void socket.readable.pipeTo(new WritableStream<Uint8Array>({
      write: (bytes) => {
        if (connection === socket && viewer === send) send({ type: 'wayland-data', bytes });
      },
    }), { signal }).catch(() => {}).finally(() => {
      if (connection === socket) {
        resetConnection();
        if (viewer === send && !signal.aborted) send({ type: 'wayland-closed' });
      }
    });
  }

  const listener = vm.vsock.listen(2000 + display, (socket) => {
    if (signal.aborted) {
      socket.reset();
      return;
    }
    resetConnection();
    connection = socket;
    void socket.closed.then(() => {
      if (connection === socket && !writer) connection = undefined;
    });
    forward();
  });

  function close() {
    if (signal.aborted) return;
    controller.abort();
    displayBuffers?.close();
    listener.close();
    resetConnection();
    viewer = undefined;
    if (process) void process.close().catch(() => {});
  }

  function finish(message: string) {
    if (signal.aborted) return;
    viewer?.({ type: 'wayland-closed' });
    viewer?.({ type: 'app-ended', message });
    close();
  }

  const ended = (async () => {
    const child = await vm.spawn('/bin/bash', [
      '-c', runGraphicalApp, 'browserlinux-app', relayPath, String(listener.port), String(display),
      graphics.accelerated ? 'passthrough' : 'session', graphics.sharedBuffers ? 'kwshm' : 'copy',
      gpu, graphics.vulkan ? 'yes' : 'no', program, ...videoOptions, ...args,
    ], {
      pty: false, cwd: app.cwd, signal,
      env: graphics.gpu ? undefined : vm.gl
        ? { GALLIUM_DRIVER: 'virpipe', LIBGL_ALWAYS_SOFTWARE: '1' }
        : { LIBGL_ALWAYS_SOFTWARE: '1' },
    });
    if (signal.aborted) {
      await child.close();
      return;
    }
    process = child;

    const decoder = new TextDecoder();
    let diagnostics = '';
    const output = Promise.all([
      child.stdout.pipeTo(new WritableStream<Uint8Array>()),
      child.stderr.pipeTo(new WritableStream<Uint8Array>({
        write: (bytes) => { diagnostics = (diagnostics + decoder.decode(bytes, { stream: true })).slice(-1500); },
      })),
    ]);
    const [, result] = await Promise.all([output, child.ended]);
    finish(result.type === 'exit' && result.code === 0 ? 'Application closed.' : diagnostics.trim() || 'Application exited.');
  })().catch((error: unknown) => finish(error instanceof Error ? error.message : String(error)));

  return {
    ended,
    close,
    displayBuffers,
    attach(send: (message: ViewEvent) => void) {
      viewer = send;
      forward();
      return () => {
        if (viewer === send) {
          viewer = undefined;
          // End this display connection. The guest compositor keeps its apps and redials.
          resetConnection();
        }
      };
    },
    async receive(request: ViewRequest) {
      if (request.type === 'wayland-write') await writer?.write(request.bytes);
    },
  };
}
