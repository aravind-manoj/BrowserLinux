import type { KernelHandle, TailscaleControlState, WorkerKernel } from 'unkernel/web';
import { browser } from 'wxt/browser';
import { startDebian } from '@/lib/debian-kernel';
import { bluetoothChannelPrefix } from '@/lib/bluetooth-protocol';
import { openDisplayPort } from '@/lib/display-port';
import type { AppDisplay, DisplayReply, DisplayRequest } from '@/lib/app-display';
import { mergeVmSettings, publicNetworkSettings, vmLockName, type VmSettings } from '@/lib/vm-settings';
import {
  errorMessage, vmPortPrefix, type DisplayInput, type RunningApp, type ViewEvent, type ViewRequest,
  type VmCommand, type VmCommandResult, type VmState,
} from '@/lib/vm-protocol';
import { activeDiskName, diskStatus, exportDisk, importDisk, resetDisk } from './data-disk';
import { listApps, terminalApp, type DesktopApp } from './desktop-apps';
import { launchGraphicalApp, stageDisplayRelay } from './graphical-app';
import { GuestTerminal } from './guest-terminal';
import { Peripherals } from './peripherals';
import { clearSavedSession, hasSavedSession, loadSavedSession, storeSavedSession, type SavedTerminal } from './saved-session';
import { fetchGuestPage } from './guest-preview';

type ViewPage = '/sidepanel.html' | '/app.html' | '/options.html' | '/display.html' | '/console.html' | '/preview.html';
const viewPages: readonly string[] = ['/sidepanel.html', '/app.html', '/options.html', '/display.html', '/console.html', '/preview.html'];

interface View {
  page: ViewPage;
  signal: AbortSignal;
  displayPort?: MessagePort;
  port?: number;
  bluetoothChannel?: string;
  appId: string | null;
  instanceId?: string;
  tabId?: number;
  send(message: ViewEvent): void;
  instance?: Instance;
  detach?: () => void;
}

interface AppSession {
  ended: Promise<void>;
  close(): void;
  attach(send: (message: ViewEvent) => void): () => void;
  receive(request: ViewRequest): Promise<void>;
  ptyId?: string;
  displayBuffers?: ReturnType<typeof launchGraphicalApp>['displayBuffers'];
}

interface Instance {
  id: string;
  number: number;
  app: DesktopApp;
  accelerated: boolean;
  session: Promise<AppSession>;
  viewer?: View;
}

class VmHost {
  #state: VmState = { phase: 'idle' };
  #views = new Set<View>();
  #vm?: KernelHandle;
  #devices?: Peripherals;
  #media?: Awaited<ReturnType<typeof startDebian>>;
  #activeSettings?: VmSettings;
  #log = '';
  #consoleLog = '';
  #lifecycle?: Promise<void>;
  #idleTimer?: ReturnType<typeof setTimeout>;
  #idleSeconds = -1;
  #autoResume = false;
  #apps?: DesktopApp[];
  #refresh?: Promise<void>;
  #instances = new Map<string, Instance>();
  #appNumbers = new Map<string, number>();
  #relay?: Promise<void>;
  #nextDisplay = 20;
  #ready = hasSavedSession().then((saved) => {
    if (saved) this.#update({ phase: 'suspended' });
  }).catch((error: unknown) => this.#update({ diskNotice: errorMessage(error) }));

  connect(view: View) {
    this.#views.add(view);
    view.send({ type: 'vm-state', state: this.#state });
    this.#sendApps(view);
    if (view.page === '/sidepanel.html') this.#sendRunningApps(view);
    if (view.page === '/options.html') return;
    clearTimeout(this.#idleTimer);
    void this.#ready.then(() => {
      if (!this.#views.has(view)) return;
      if (this.#state.phase === 'idle' || (this.#state.phase === 'suspended' && this.#autoResume)) this.start();
    });
  }

  disconnect(view: View) {
    this.#views.delete(view);
    if (view.instance?.accelerated) this.#removeInstance(view.instance);
    else this.#detach(view);
    if (view.page === '/display.html') this.#vm?.evdev?.releaseAll();
    if (view.bluetoothChannel) void this.#devices?.detachBluetoothBridge(view.bluetoothChannel).catch(() => {});
    this.#publishRunningApps();
    this.#scheduleIdleSuspend();
  }

  settingsChanged(settings: Pick<VmSettings, 'session' | 'sound'>, restart: boolean) {
    this.#idleSeconds = settings.session.idleSeconds;
    if (this.#media?.audio) this.#media.audio.muted = settings.sound.muted;
    if (this.#state.phase === 'running' || this.#state.phase === 'starting') {
      if (restart) this.#update({ settingsChanged: true });
      this.#scheduleIdleSuspend();
    }
  }

  async receive(view: View, request: ViewRequest) {
    switch (request.type) {
      case 'vm-start':
        await this.#ready;
        this.start();
        break;
      case 'vm-stop':
        await this.stop();
        break;
      case 'refresh-apps':
        if (view.page === '/sidepanel.html') await this.#refreshApps();
        break;
      case 'open-app':
        if (view.page === '/console.html') view.send({ type: 'terminal-data', data: this.#consoleLog });
        else await this.#openApp(view, request.accelerated === true);
        break;
      case 'end-app': {
        const instance = this.#instances.get(request.instanceId);
        if (instance && view.page === '/sidepanel.html') this.#removeInstance(instance, 'Application ended.');
        break;
      }
      case 'display-input':
        if (view.page === '/display.html') this.#displayInput(request.input);
        break;
      case 'vm-request':
        try {
          const result = await this.#command(view, request.command);
          view.send({ type: 'vm-result', id: request.id, result });
        } catch (error) {
          view.send({ type: 'vm-result', id: request.id, error: errorMessage(error) });
        }
        break;
      default:
        if (view.page === '/console.html' && request.type === 'terminal-input') this.#vm?.write(request.data);
        else if (view.page === '/console.html' && request.type === 'terminal-resize') this.#vm?.resize(request.cols, request.rows);
        else if (view.instance && view.detach) await (await view.instance.session).receive(request);
    }
  }

  start(resume = this.#state.phase === 'suspended') {
    if (this.#lifecycle) return;
    this.#state = { phase: 'starting' };
    this.#update({});
    this.#lifecycle = this.#run(resume).then(
      () => this.#update({ phase: this.#state.phase === 'suspending' ? 'suspended' : 'stopped' }),
      async (error: unknown) => this.#update({
        phase: resume && await hasSavedSession().catch(() => false) ? 'suspended' : 'failed', error: errorMessage(error),
      }),
    ).finally(() => { this.#lifecycle = undefined; });
  }

  async stop() {
    const vm = this.#vm;
    if (!vm || this.#state.phase !== 'running') return;
    this.#update({ phase: 'stopping' });
    if (!(await vm.sync({ timeout: 5000 }).catch(() => false))) {
      this.#update({ diskNotice: 'Debian could not confirm that all disk writes were saved.' });
    }
    await vm.stop();
    await this.#lifecycle;
  }

  async suspend(auto = false) {
    const vm = this.#vm;
    if (!vm || !this.#activeSettings || this.#state.phase !== 'running') throw new Error('Start Debian before suspending it.');
    const settings = this.#activeSettings;
    this.#update({ phase: 'suspending' });
    try {
      await vm.snapshot({
        commitTimeoutMs: 60_000,
        commit: async (snapshot, signal) => {
          const savedIds = new Set(snapshot.ttys?.map((tty) => tty.id));
          const terminals: SavedTerminal[] = [];
          for (const { id, number, app, session } of this.#instances.values()) {
            if (app.kind !== 'terminal') continue;
            const ptyId = (await session.catch(() => undefined))?.ptyId;
            if (ptyId && savedIds.has(ptyId)) terminals.push({ id, number, app, ptyId });
          }
          await storeSavedSession({ settings: { ...settings, network: { ...settings.network, authKey: '' } }, terminals }, snapshot, signal);
          this.#autoResume = auto;
        },
      });
      await this.#lifecycle;
      if (auto && this.#hasActiveViews()) this.start();
    } catch (error) {
      if (this.#vm === vm) this.#update({ phase: 'running' });
      throw error;
    }
  }

  #hasActiveViews() {
    return [...this.#views].some((view) => view.page !== '/options.html');
  }

  #scheduleIdleSuspend() {
    clearTimeout(this.#idleTimer);
    if (this.#idleSeconds < 0 || this.#hasActiveViews() || this.#state.phase !== 'running') return;
    this.#idleTimer = setTimeout(() => {
      void this.suspend(true).catch((error: unknown) => this.#update({ error: errorMessage(error) }));
    }, this.#idleSeconds * 1000);
  }

  #displayInput(input: DisplayInput) {
    const devices = this.#vm?.evdev;
    if (!devices) return;
    if (input.action === 'key') devices.key(input.code, input.down);
    else if (input.action === 'button') {
      if (devices.tabletOpen) devices.tabletButton(input.code, input.down);
      else devices.button(input.code, input.down);
    } else if (input.action === 'move') {
      if (devices.tabletOpen) devices.moveTo(input.x, input.y);
      else devices.move(input.dx, input.dy);
    } else if (input.action === 'wheel') {
      if (devices.tabletOpen) devices.tabletWheel(input.clicks);
      else devices.wheel(input.clicks);
    } else devices.releaseAll();
  }

  async #command(view: View, command: VmCommand): Promise<VmCommandResult> {
    await this.#ready;
    const vm = this.#vm;
    if (view.page === '/app.html' && command.type === 'app-display' && vm) {
      const display = this.#appDisplay(vm, true);
      if (display.accelerated && command.key) await this.#connectDisplay(view, command.key);
      return display;
    }
    if (view.page === '/display.html' && command.type === 'display-frame') {
      let sequence: string | undefined;
      const scanout = vm?.gl?.gpu?.scanout;
      if (scanout) {
        sequence = `gpu:${scanout.resource}:${scanout.seq}`;
      } else if (vm && 'frameSeq' in vm) {
        const worker = vm as WorkerKernel;
        const mode = worker.display?.mode;
        sequence = mode ? `fb:${mode.width}:${mode.height}:${worker.frameSeq}` : 'blank';
        if (sequence === command.since) worker.requestFrame();
      }
      if (sequence !== undefined && sequence === command.since) return { sequence };
      return { sequence, frame: vm?.frame() ?? null };
    }
    if (view.page === '/preview.html' && command.type === 'preview-fetch' && view.port && vm) {
      return fetchGuestPage(vm, view.port, command.path);
    }
    if (view.page !== '/options.html' && view.page !== '/sidepanel.html') throw new Error('This action is available in VM settings.');
    if (command.type === 'diagnostics') return { log: this.#log + '\n' + this.#consoleLog, cmdline: vm?.cmdline };
    if (command.type === 'disk-status') return diskStatus(vm);
    if (command.type === 'disk-export') return exportDisk(vm);
    if (command.type === 'vm-discard-session') {
      if (this.#state.phase !== 'suspended') return;
      await navigator.locks.request(vmLockName, { ifAvailable: true }, async (lock) => {
        if (!lock || this.#state.phase !== 'suspended') throw new Error('The VM is already resuming.');
        await clearSavedSession();
        this.#update({ phase: 'stopped', error: undefined });
      });
      return;
    }
    if (command.type === 'disk-import' || command.type === 'disk-reset') {
      if (this.#state.phase === 'suspended') throw new Error('Discard or resume the saved session before changing this disk.');
      return command.type === 'disk-import' ? importDisk(command.file) : resetDisk();
    }
    if (command.type === 'vm-restart') {
      if (this.#state.phase === 'suspended') throw new Error('Resume or discard the saved session first.');
      await this.stop();
      this.start(false);
      return;
    }
    if (command.type === 'vm-suspend') return this.suspend();
    if (command.type === 'device-status') return this.#devices?.status() ?? { serial: [], usb: [], bluetooth: { enabled: false, devices: [] } };
    if (!vm || this.#state.phase !== 'running') throw new Error('Start Debian first.');
    switch (command.type) {
      case 'disk-sync':
        if (!(await vm.sync({ timeout: 10_000 }))) throw new Error('The guest did not confirm a disk sync.');
        return;
      case 'audio-resume':
        this.#media?.audio?.resume();
        this.#media?.microphone?.retry();
        this.#media?.camera?.retry();
        return;
      case 'tailscale-logout':
        if (!vm.tailscale) throw new Error('Tailscale is disabled in this session.');
        await vm.tailscale.logout();
        return;
      case 'serial-attach': return this.#devices?.attachSerial(command.key, command.slot);
      case 'usb-attach': return this.#devices?.attachUsb(command.key, command.slot);
      case 'device-detach': return this.#devices?.detach(command.device, command.slot);
      case 'bluetooth-refresh': return this.#devices?.refreshBluetooth();
      case 'bluetooth-bridge': {
        if (view.page !== '/options.html' || !command.channel.startsWith(bluetoothChannelPrefix)) throw new Error('Pair devices from Settings.');
        view.bluetoothChannel = command.channel;
        await this.#devices?.attachBluetoothBridge(command.channel, command.devices);
        if (!this.#views.has(view)) await this.#devices?.detachBluetoothBridge(command.channel);
        return;
      }
      case 'bluetooth-forget': return this.#devices?.forgetBluetooth(command.id);
      default: throw new Error('The VM action is unavailable in this view.');
    }
  }

  #update(patch: Partial<VmState>) {
    this.#state = { ...this.#state, ...patch };
    for (const view of this.#views) view.send({ type: 'vm-state', state: this.#state });
  }

  #sendApps(view: View) {
    if (view.page === '/sidepanel.html') {
      const installed = this.#apps ?? (this.#state.phase === 'running' ? [terminalApp] : []);
      const apps = installed.map(({ id, name, description, kind }) => ({ id, name, description, kind }));
      view.send({ type: 'apps', apps });
    } else if (view.instanceId !== undefined) {
      const instance = this.#instances.get(view.instanceId);
      const app = instance?.app ?? (view.appId && this.#findApp(view.appId));
      if (app) {
        const { id, name, description, kind } = app;
        view.send({ type: 'app', app: { id, name, description, kind } });
      } else if (this.#state.phase === 'running' && (view.appId === null || this.#apps)) {
        view.send({ type: 'error', message: view.appId ? 'This application is no longer installed in Debian.' : 'This instance has exited.' });
      }
    }
  }

  #findApp(id: string) {
    return id === terminalApp.id ? terminalApp : this.#apps?.find((app) => app.id === id);
  }

  #refreshApps() {
    const vm = this.#vm;
    if (!vm || this.#state.phase !== 'running') return;
    this.#refresh ??= listApps(vm).then((apps) => {
      if (this.#vm !== vm || this.#state.phase !== 'running') return;
      this.#apps = apps;
      for (const view of this.#views) this.#sendApps(view);
    }).finally(() => { if (this.#vm === vm) this.#refresh = undefined; });
    return this.#refresh;
  }

  #sendRunningApps(view: View) {
    const apps: RunningApp[] = Array.from(this.#instances.values(), (instance) => ({
      instanceId: instance.id,
      name: instance.app.name,
      number: instance.number,
      tabId: instance.viewer?.tabId,
    }));
    view.send({ type: 'running-apps', apps });
  }

  #publishRunningApps() {
    for (const view of this.#views) {
      if (view.page === '/sidepanel.html') this.#sendRunningApps(view);
    }
  }

  #detach(view: View) {
    if (view.instance?.viewer === view) view.instance.viewer = undefined;
    view.detach?.();
    view.detach = undefined;
    view.instance = undefined;
    view.displayPort?.close();
    view.displayPort = undefined;
  }

  #removeInstance(instance: Instance, message?: string) {
    if (this.#instances.get(instance.id) !== instance) return;
    this.#instances.delete(instance.id);
    if (instance.viewer) {
      if (message) instance.viewer.send({ type: 'app-ended', message });
      this.#detach(instance.viewer);
    }
    void instance.session.then((session) => session.close(), () => {});
    this.#publishRunningApps();
  }

  #createInstance(vm: KernelHandle, id: string, app: DesktopApp, saved?: SavedTerminal, accelerated = false) {
    const lastNumber = this.#appNumbers.get(app.id) ?? 0;
    const number = saved?.number ?? lastNumber + 1;
    this.#appNumbers.set(app.id, Math.max(lastNumber, number));
    const instance: Instance = {
      id,
      number,
      app,
      accelerated,
      session: app.kind === 'terminal' ? Promise.resolve(new GuestTerminal(vm, app, saved?.ptyId))
        : this.#launchGraphical(vm, id, app, accelerated),
    };
    this.#instances.set(id, instance);
    void instance.session.then(
      (session) => {
        void session.ended.then(() => this.#removeInstance(instance));
      },
      (error: unknown) => this.#removeInstance(instance, errorMessage(error)),
    );
    return instance;
  }

  #appDisplay(vm: KernelHandle, allowAcceleration: boolean): AppDisplay {
    const display = this.#activeSettings?.display;
    const accelerated = allowAcceleration && display?.appMode === 'accelerated';
    return {
      accelerated,
      scale: display?.appScale ?? 1,
      sharedBuffers: accelerated && !!vm.shm,
      gpu: !!vm.gl?.gpu,
      vulkan: accelerated && !!vm.vk,
    };
  }

  async #connectDisplay(view: View, key: string) {
    const port = await openDisplayPort(key, 'host', view.signal);
    if (view.signal.aborted) { port.close(); return; }
    view.displayPort?.close();
    view.displayPort = port;
    port.onmessage = ({ data }: MessageEvent<DisplayRequest>) => {
      void this.#replyToDisplay(view, port, data);
    };
  }

  async #replyToDisplay(view: View, port: MessagePort, { id, operation }: DisplayRequest) {
    let image: ImageBitmap | undefined;
    try {
      const session = await view.instance?.session;
      if (view.displayPort !== port || !session?.displayBuffers) throw new Error('The accelerated display is closed.');
      const result = await session.displayBuffers.request(operation);
      if (result instanceof ImageBitmap) image = result;
      if (view.displayPort !== port) return;
      port.postMessage({ id, result } satisfies DisplayReply, result instanceof ImageBitmap || result instanceof ArrayBuffer ? [result] : []);
      image = undefined;
    } catch (error) {
      if (view.displayPort === port) port.postMessage({ id, error: errorMessage(error) } satisfies DisplayReply);
    } finally {
      image?.close();
    }
  }

  async #launchGraphical(vm: KernelHandle, id: string, app: DesktopApp, accelerated: boolean) {
    this.#relay ??= stageDisplayRelay(vm).catch((error: unknown) => {
      if (this.#vm === vm) this.#relay = undefined;
      throw error;
    });
    await this.#relay;
    if (this.#vm !== vm || !this.#instances.has(id)) throw new Error('Application launch was cancelled.');
    return launchGraphicalApp(vm, app, this.#nextDisplay++, this.#appDisplay(vm, accelerated));
  }

  async #openApp(view: View, accelerated: boolean) {
    const vm = this.#vm;
    const id = view.instanceId;
    if (!vm || this.#state.phase !== 'running' || view.instance || !id) return;
    const app = view.appId && this.#findApp(view.appId);
    const fast = app && app.kind === 'graphical' && !!view.displayPort && this.#appDisplay(vm, accelerated).accelerated;
    const instance = this.#instances.get(id) ?? (app ? this.#createInstance(vm, id, app, undefined, !!fast) : undefined);
    if (!instance) throw new Error('This instance has exited.');
    if (instance.viewer) {
      if (instance.accelerated) throw new Error('This accelerated instance is open in another tab.');
      instance.viewer.send({ type: 'app-ended', message: 'This instance is open in another tab.' });
      this.#detach(instance.viewer);
    }

    instance.viewer = view;
    view.instance = instance;
    this.#publishRunningApps();
    const session = await instance.session;
    if (instance.viewer === view && this.#instances.get(id) === instance) {
      view.detach = session.attach(view.send);
      view.appId = null;
      view.send({ type: 'app-attached', number: instance.number });
    }
  }

  async #run(resume: boolean) {
    await navigator.locks.request(vmLockName, { ifAvailable: true }, async (lock) => {
      if (!lock) throw new Error('The Debian disk is already in use.');

      const config = await browser.runtime.sendMessage({ type: 'vm-boot-settings' }) as {
        settings?: VmSettings;
        identity?: TailscaleControlState;
        error?: string;
      };
      if (!config?.settings) throw new Error(config?.error ?? 'Could not load VM settings.');
      const saved = resume ? await loadSavedSession() : undefined;
      if (resume && !saved) throw new Error('The saved session is missing.');
      const { identity } = config;
      const settings = saved ? mergeVmSettings(saved.header.settings) : config.settings;
      this.#idleSeconds = config.settings.session.idleSeconds;
      this.#log = '';
      this.#consoleLog = '';
      const controller = new AbortController();
      const consoleDecoder = new TextDecoder();
      this.#update({ settings: publicNetworkSettings(settings.network) });
      let identityWrites = Promise.resolve();
      let vm: KernelHandle | undefined;
      try {
        const runtime = await startDebian({
          settings,
          diskName: settings.storage.enabled ? await activeDiskName() : undefined,
          identity,
          restore: saved?.snapshot,
          signal: controller.signal,
          onDiskError: () => this.#update({ diskNotice: 'Debian reported a disk write error.' }),
          onLog: (message) => { this.#log = (this.#log + message + '\n').slice(-80_000); },
          onOutput: (bytes) => {
            const data = consoleDecoder.decode(bytes, { stream: true });
            this.#consoleLog = (this.#consoleLog + data).slice(-128_000);
            for (const view of this.#views) {
              if (view.page === '/console.html' && this.#state.phase === 'running') view.send({ type: 'terminal-data', data });
            }
          },
          onTailscale: (event) => {
            if (event.type === 'status') {
              const { state, authURL, error, exitNode, exitNodes } = event.status;
              this.#update({ tailscale: { state, authURL, error, exitNode, exitNodes } });
            } else if (event.type === 'state') {
              identityWrites = identityWrites.then(async () => {
                const response = await browser.runtime.sendMessage({
                  type: 'vm-save-identity', identity: event.state, authKey: event.state.authorized ? settings.network.authKey : undefined,
                });
                if (response?.error) throw new Error(response.error);
              }).catch(() => {
                this.#update({ identityNotice: 'Could not save the Tailscale identity. You may need to sign in again.' });
              });
            }
          },
        });

        vm = runtime.vm;
        if (settings.storage.enabled) {
          const disk = (vm as WorkerKernel).disks[0];
          if (!disk?.persistent) throw new Error(disk?.notice ?? 'Persistent storage could not be attached.');
        }
        this.#vm = vm;
        this.#media = runtime;
        this.#activeSettings = settings;
        this.#devices = new Peripherals(vm, settings);
        void this.#devices.restore().catch((error: unknown) => { this.#log += '\n' + errorMessage(error); });
        if (saved) {
          await clearSavedSession();
          for (const terminal of saved.header.terminals) this.#createInstance(vm, terminal.id, terminal.app, terminal);
        } else if (settings.appearance.showConsole && ![...this.#views].some(({ page }) => page === '/console.html')) {
          void browser.runtime.sendMessage({ type: 'vm-open-console' }).catch(() => {});
        }
        this.#update({ phase: 'running', hardware: {
          cpus: vm.stats().cpus, memoryMiB: vm.memoryMiB, transport: vm.transport,
          display: !!vm.display, audio: !!runtime.audio,
        } });
        for (const view of this.#views) this.#sendApps(view);
        this.#publishRunningApps();
        this.#scheduleIdleSuspend();
        void this.#refreshApps()?.catch((error: unknown) => {
          for (const view of this.#views) if (view.page === '/sidepanel.html') view.send({ type: 'error', message: errorMessage(error) });
        });

        const { kind, reason } = await vm.exited;
        if (kind !== 'halt' && kind !== 'stopped') throw new Error(reason || `Debian exited (${kind}).`);
      } finally {
        this.#devices?.close();
        this.#vm = undefined;
        this.#media = undefined;
        this.#devices = undefined;
        this.#activeSettings = undefined;
        clearTimeout(this.#idleTimer);
        this.#refresh = undefined;
        this.#apps = undefined;
        this.#relay = undefined;
        for (const instance of this.#instances.values()) this.#removeInstance(instance, this.#state.phase === 'suspending' ? 'Debian suspended.' : 'Debian stopped.');
        this.#appNumbers.clear();
        this.#nextDisplay = 20;
        controller.abort();
        await vm?.stop();
        await identityWrites;
      }
    });
  }
}

const host = new VmHost();

browser.runtime.onMessage.addListener((message) => {
  if (message?.type === 'vm-settings-changed') host.settingsChanged(message.settings, message.restart);
});

browser.runtime.onConnect.addListener((port) => {
  if (!port.name.startsWith(vmPortPrefix) || !port.sender?.url) return;
  const sender = new URL(port.sender.url);
  const extension = browser.runtime.getURL('/');
  if (!sender.href.startsWith(extension) || !viewPages.includes(sender.pathname)) return;

  const channel = new BroadcastChannel(port.name);
  const controller = new AbortController();
  let connected = true;
  const view: View = {
    page: sender.pathname as ViewPage,
    signal: controller.signal,
    port: sender.pathname === '/preview.html' ? Number(sender.searchParams.get('port')) : undefined,
    appId: sender.searchParams.get('id'),
    instanceId: sender.pathname === '/app.html' ? sender.searchParams.get('instance') ?? '' : undefined,
    tabId: port.sender.tab?.id,
    send(message) {
      if (connected) channel.postMessage(message);
    },
  };
  channel.onmessage = (event: MessageEvent<ViewRequest>) => {
    void host.receive(view, event.data).catch((error: unknown) => {
      view.send({ type: 'error', message: errorMessage(error) });
    });
  };
  port.onDisconnect.addListener(() => {
    connected = false;
    controller.abort();
    channel.close();
    host.disconnect(view);
  });
  host.connect(view);
});
