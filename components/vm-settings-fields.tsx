import { useRef } from 'react';
import type { TailscaleStatus } from 'unkernel/web';
import {
  cpuChoices, displayResolutions, memoryChoices, minimumDiskGiB, recommendedCpuCount, tailnetEnabled, vmNeedsWorker, withRecommendedPerformance, VmSettingsError, type VmSettings,
} from '@/lib/vm-settings';
import { CountSelect, fieldClass, SettingRow, SettingsGroup, Toggle } from './settings-controls';

export const settingsSections = [
  { id: 'cpu', label: 'CPU', description: 'Virtual processors, execution, and kernel boot arguments', symbol: 'cpu' },
  { id: 'memory', label: 'Memory', description: 'Guest RAM and allocation fallback', symbol: 'memory' },
  { id: 'distro', label: 'Debian', description: 'Choose how the bundled Debian system starts', symbol: 'distro' },
  { id: 'storage', label: 'Storage', description: 'Manage the data disk and its backups', symbol: 'storage' },
  { id: 'network', label: 'Network', description: 'Guest connectivity, tailnet routing, and local servers', symbol: 'network' },
  { id: 'display', label: 'Display', description: 'Framebuffer, guest graphics, and video decoding', symbol: 'display' },
  { id: 'sound', label: 'Sound & capture', description: 'Guest audio, microphone, and camera', symbol: 'sound' },
  { id: 'serial', label: 'Serial ports', description: 'Map browser-approved serial devices to Debian', symbol: 'serial' },
  { id: 'bluetooth', label: 'Bluetooth', description: 'Give Debian a Bluetooth Low Energy adapter', symbol: 'bluetooth' },
  { id: 'usb', label: 'USB devices', description: 'Share supported USB devices with the guest', symbol: 'usb' },
  { id: 'appearance', label: 'Appearance', description: 'Extension theme and terminal appearance', symbol: 'appearance' },
  { id: 'session', label: 'Session', description: 'Background behavior and saved sessions', symbol: 'session' },
  { id: 'keyboard', label: 'Keyboard', description: 'Keyboard shortcuts for extension actions', symbol: 'keyboard' },
  { id: 'about', label: 'About', description: 'Bundled software and VM diagnostics', symbol: 'about' },
] as const;

export type SettingsSection = (typeof settingsSections)[number]['id'];
type FieldSection = Exclude<SettingsSection, 'about'>;

interface SettingsFieldsProps {
  section: FieldSection;
  settings: VmSettings;
  onChange(settings: VmSettings): void;
  onError?(error: Error): void;
  exitNodes?: TailscaleStatus['exitNodes'];
}

const terminalFontSizes = [11, 12, 13, 14, 15, 16, 18, 20, 22, 24] as const;
const cpuValues = [[0, 'Auto'], ...cpuChoices.map((count) => [count, count + (count === 1 ? ' vCPU' : ' vCPUs')] as const)] as const;
const memoryValues = [[0, 'Auto'], ...memoryChoices.map((size) => [size, size + ' MiB'] as const)] as const;
const serialValues = [[0, 'Off'], [1, '1 port'], [2, '2 ports'], [3, '3 ports'], [4, '4 ports']] as const;
const usbValues = [[0, 'Off'], ...Array.from({ length: 8 }, (_, slot) => [slot + 1, (slot + 1) + (slot ? ' ports' : ' port')] as const)] as const;

export function VmSettingsFields({ section, settings, onChange, onError, exitNodes }: SettingsFieldsProps) {
  const wallpaperInput = useRef<HTMLInputElement>(null);
  function update<Key extends keyof VmSettings>(key: Key, changes: Partial<VmSettings[Key]>) {
    onChange({ ...settings, [key]: { ...settings[key], ...changes } });
  }

  function text(label: string, value: string, onInput: (value: string) => void, options: {
    hint?: string; placeholder?: string; secret?: boolean; maxLength?: number; code?: boolean;
  } = {}) {
    return (
      <SettingRow label={label} hint={options.hint}>
        <input className={fieldClass + (options.code ? ' font-mono' : '')}
          type={options.secret ? 'password' : 'text'} value={value} placeholder={options.placeholder}
          maxLength={options.maxLength} autoComplete="off" spellCheck={false}
          onChange={(event) => onInput(event.target.value)} />
      </SettingRow>
    );
  }

  const { cpu, memory, distro, storage, network, display, sound, serial, bluetooth, usb, appearance, terminal, session, keyboard } = settings;

  switch (section) {
    case 'cpu':
      return (
        <SettingsGroup title="Processor and execution">
          <CountSelect label="Virtual CPUs" hint={'Auto uses up to ' + recommendedCpuCount(navigator.hardwareConcurrency) + ' vCPUs on this device.'} value={cpu.cores} choices={cpuValues} onChange={(cores) => update('cpu', { cores })} />
          <Toggle label="JIT compiler" hint="Compile frequently used ARM instructions to WebAssembly." checked={cpu.jit} onChange={(jit) => update('cpu', { jit })} />
          <Toggle label="Kernel worker" hint={vmNeedsWorker(settings) ? 'Required for the persistent OPFS disk and for multiple CPUs.' : 'Run the kernel on a separate browser thread.'}
            checked={cpu.worker || vmNeedsWorker(settings)} disabled={vmNeedsWorker(settings)} onChange={(worker) => update('cpu', { worker })} />
          <Toggle label="Verbose boot" hint="Include all kernel messages in the console." checked={cpu.verbose} onChange={(verbose) => update('cpu', { verbose })} />
          {text('Kernel command line', cpu.cmdline, (cmdline) => update('cpu', { cmdline }), { placeholder: 'console=hvc0 rdinit=/init', hint: 'Leave blank to use the bundled kernel arguments.', maxLength: 2048, code: true })}
        </SettingsGroup>
      );
    case 'memory':
      return (
        <SettingsGroup title="Guest allocation">
          <CountSelect label="Guest RAM" hint="Auto uses unkernel’s recommendation for this browser." value={memory.mib} choices={memoryValues} onChange={(mib) => update('memory', { mib })} />
          <Toggle label="Allow smaller allocation" hint="Try lower RAM values when the requested amount cannot be reserved." checked={memory.allowFallback} onChange={(allowFallback) => update('memory', { allowFallback })} />
        </SettingsGroup>
      );
    case 'distro':
      return (
        <SettingsGroup title="Boot source">
          <SettingRow label="Startup mode" hint="Safe mode uses the original Debian root. The data disk stays attached for recovery.">
            <select className={fieldClass} value={distro.boot} onChange={(event) => update('distro', { boot: event.target.value as VmSettings['distro']['boot'] })}>
              <option value="debian">Debian 13</option>
              <option value="safe">Debian safe mode</option>
              <option value="base">unkernel recovery shell</option>
            </select>
          </SettingRow>
        </SettingsGroup>
      );
    case 'storage':
      return (
        <SettingsGroup title="Persistent data disk">
          <Toggle label="Attach data disk" hint="Save Debian packages and files in this Chrome profile under /data." checked={storage.enabled} onChange={(enabled) => update('storage', { enabled })} />
          <SettingRow label="Disk capacity (GiB)" hint="Grows on restart. Chrome allocates storage as the disk is written.">
            <input type="number" min={minimumDiskGiB} max={1024} step="any" className={fieldClass} disabled={!storage.enabled} value={Number.isNaN(storage.gib) ? '' : storage.gib} onChange={(event) => update('storage', { gib: event.target.valueAsNumber })} />
          </SettingRow>
        </SettingsGroup>
      );
    case 'network':
      return (
        <div className="grid gap-4">
          <SettingsGroup title="Internet access">
            <SettingRow label="Connection" hint="Choose how Debian reaches the network.">
              <select className={fieldClass} value={network.mode} onChange={(event) => update('network', { mode: event.target.value as VmSettings['network']['mode'] })}>
                <option value="offline">Offline</option>
                <option value="tailscale">Tailscale</option>
                <option value="wisp">Custom Wisp servers</option>
              </select>
            </SettingRow>
            {network.mode === 'wisp' && (
              <>
                {text('Wisp servers', network.wispServers, (wispServers) => update('network', { wispServers }), { placeholder: 'wss://wisp.example.com/', hint: 'Separate server URLs with commas.', code: true })}
                <Toggle label="Join Tailscale as well" hint="Use your tailnet alongside the Wisp connection." checked={network.tailscaleWithWisp} onChange={(tailscaleWithWisp) => update('network', { tailscaleWithWisp })} />
              </>
            )}
          </SettingsGroup>
          {tailnetEnabled(network) && (
            <SettingsGroup title="Tailscale">
              <SettingRow label="Exit node" hint="Use a device name, MagicDNS name, or Tailscale IPv4 address. Leave blank for tailnet access.">
                <input
                  className={fieldClass + ' font-mono'} list="available-exit-nodes" value={network.exitNode} placeholder="my-device or 100.64.0.10"
                  onChange={(event) => update('network', { exitNode: event.target.value })}
                  autoComplete="off" spellCheck={false} maxLength={253}
                />
                <datalist id="available-exit-nodes">
                  {exitNodes?.map((node) => <option key={node.id} value={node.name} />)}
                </datalist>
              </SettingRow>
              {text('Guest device name', network.hostname, (hostname) => update('network', { hostname }), { hint: 'The name shown in your tailnet.', maxLength: 63 })}
              <Toggle label="Accept subnet routes" checked={network.acceptRoutes} onChange={(acceptRoutes) => update('network', { acceptRoutes })} />
              {text('Login server', network.controlUrl, (controlUrl) => update('network', { controlUrl }), { placeholder: 'https://controlplane.tailscale.com', hint: 'Set an HTTPS Headscale server to use a different coordinator.', code: true })}
              {text('Server public key', network.controlKey, (controlKey) => update('network', { controlKey }), { placeholder: 'mkey:…', hint: 'Optional Noise public key for your login server.', code: true, maxLength: 69 })}
              {text('Authentication key', network.authKey, (authKey) => update('network', { authKey }), { placeholder: 'Optional', hint: 'Used to register the guest and cleared from storage after registration.', secret: true })}
              <p className="px-4 py-3 text-xs leading-relaxed text-muted sm:px-5">
                Sign in from the launcher after Debian starts. Approve the exit route and guest device in your tailnet if required.{' '}
                <a className="text-link" href="https://tailscale.com/docs/features/exit-nodes/configure" target="_blank" rel="noreferrer">Exit node setup</a>
              </p>
            </SettingsGroup>
          )}
        </div>
      );
    case 'display':
      return (
        <div className="grid gap-4">
          <SettingsGroup title="App rendering">
            <SettingRow label="App display mode" hint={display.appMode === 'accelerated'
              ? 'Use shared buffers and GPU images. Closing or reloading the app tab ends that graphical instance.'
              : 'Graphical apps can keep running after their tabs close and reopen from the launcher.'}>
              <select className={fieldClass} value={display.appMode} onChange={(event) => update('display', { appMode: event.target.value as VmSettings['display']['appMode'] })}>
                <option value="background">Reconnectable</option>
                <option value="accelerated">Accelerated</option>
              </select>
            </SettingRow>
            <CountSelect label="App scale" hint="100% reduces the number of pixels apps draw on high-density screens." value={display.appScale}
              choices={[[1, '100%'], [0, 'Match browser']]} onChange={(appScale) => update('display', { appScale })} />
            <SettingRow label="Recommended hardware" hint="Sets CPU and memory to Auto, enables JIT and graphics acceleration, and uses 100% app scale.">
              <button type="button" className="button justify-self-start sm:justify-self-end" onClick={() => onChange(withRecommendedPerformance(settings))}>Use recommended hardware</button>
            </SettingRow>
          </SettingsGroup>
          <SettingsGroup title="Virtual screen">
            <Toggle label="Framebuffer and input" hint="Expose /dev/fb0 and a virtual keyboard and pointer." checked={display.enabled || display.gpu} disabled={display.gpu} onChange={(enabled) => update('display', { enabled })} />
            <SettingRow label="Requested resolution" hint="The guest can negotiate a smaller mode.">
              <select className={fieldClass} value={display.resolution} onChange={(event) => update('display', { resolution: event.target.value })}>
                {displayResolutions.map((size) => <option key={size} value={size}>{size.replace('x', ' × ')}</option>)}
              </select>
            </SettingRow>
            <Toggle label="Virtio GPU" hint="Expose DRM and KMS devices for the guest desktop." checked={display.gpu} onChange={(gpu) => update('display', { gpu })} />
          </SettingsGroup>
          <SettingsGroup title="Graphics acceleration">
            <Toggle label="Guest OpenGL" hint="Render Mesa workloads through the browser’s WebGL2 device." checked={display.gl} onChange={(gl) => update('display', { gl })} />
            <Toggle label="Guest Vulkan" hint="Translate guest Vulkan commands through WebGPU." checked={display.vk} onChange={(vk) => update('display', { vk })} />
            <Toggle label="VA-API video decoding" hint="Expose the guest decoder through browser WebCodecs." checked={display.va} onChange={(va) => update('display', { va })} />
          </SettingsGroup>
        </div>
      );
    case 'sound':
      return (
        <SettingsGroup title="Media devices">
          <Toggle label="Sound playback" hint="Play the guest’s ALSA and OSS audio through Chrome." checked={sound.playback} onChange={(playback) => update('sound', { playback })} />
          <Toggle label="Mute playback" checked={sound.muted} onChange={(muted) => update('sound', { muted })} />
          <Toggle label="Microphone" hint="Expose ALSA capture after you grant microphone access." checked={sound.microphone} onChange={(microphone) => update('sound', { microphone })} />
          <Toggle label="Camera" hint="Expose the browser camera at /dev/video0." checked={sound.camera} onChange={(camera) => update('sound', { camera })} />
        </SettingsGroup>
      );
    case 'serial':
      return (
        <SettingsGroup title="Virtual serial controller">
          <CountSelect label="Serial port count" hint="Debian enumerates the ports as /dev/ttyACM devices." value={serial.ports} choices={serialValues} onChange={(ports) => update('serial', { ports })} />
          <Toggle label="Reconnect approved ports" hint="Attach available browser-approved serial devices at boot." checked={serial.reconnect} disabled={!serial.ports} onChange={(reconnect) => update('serial', { reconnect })} />
        </SettingsGroup>
      );
    case 'bluetooth':
      return (
        <SettingsGroup title="Bluetooth adapter">
          <Toggle label="Bluetooth Low Energy" hint="Expose a virtual HCI adapter for approved GATT devices." checked={bluetooth.enabled} onChange={(enabled) => update('bluetooth', { enabled })} />
          {text('Extra GATT services', bluetooth.services, (services) => update('bluetooth', { services }), { hint: 'Enter service UUIDs separated by commas.', placeholder: '180d, ffe0', code: true })}
        </SettingsGroup>
      );
    case 'usb':
      return (
        <SettingsGroup title="Virtual USB controller">
          <CountSelect label="USB port count" hint="Reserve ports on the guest’s virtual root hub." value={usb.ports} choices={usbValues} onChange={(ports) => update('usb', { ports })} />
          <Toggle label="Reconnect approved USB devices" hint="Attach available browser-approved USB devices at boot." checked={usb.reconnect} disabled={!usb.ports} onChange={(reconnect) => update('usb', { reconnect })} />
        </SettingsGroup>
      );
    case 'appearance':
      return (
        <div className="grid gap-4">
          <SettingsGroup title="Workspace">
            <SettingRow label="Extension theme">
              <select className={fieldClass} value={appearance.theme} onChange={(event) => update('appearance', { theme: event.target.value as VmSettings['appearance']['theme'] })}>
                <option value="dark">Dark</option><option value="light">Light</option><option value="system">System</option>
              </select>
            </SettingRow>
            <SettingRow label="App tab wallpaper">
              <select className={fieldClass} value={appearance.wallpaper} onChange={(event) => update('appearance', { wallpaper: event.target.value as VmSettings['appearance']['wallpaper'] })}>
                <option value="plain">Solid</option><option value="grid">Grid</option><option value="bands">Bands</option><option value="custom">Custom image</option>
              </select>
            </SettingRow>
            {appearance.wallpaper === 'custom' && (
              <div className="flex items-center justify-between gap-4 px-4 py-3.5 sm:px-5">
                <span className="text-sm">{appearance.image ? 'Image selected' : 'Wallpaper image'}</span>
                <button type="button" className="button button-compact" onClick={() => wallpaperInput.current?.click()}>Choose image</button>
                <input ref={wallpaperInput} type="file" hidden accept="image/png,image/jpeg,image/webp,image/avif" onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (!file) return;
                  if (file.size > 2 * 1024 * 1024) { onError?.(new VmSettingsError('appearance', 'Choose a wallpaper smaller than 2 MiB.')); return; }
                  const reader = new FileReader();
                  reader.onload = () => update('appearance', { image: String(reader.result) });
                  reader.onerror = () => onError?.(new VmSettingsError('appearance', 'Could not read the wallpaper file.'));
                  reader.readAsDataURL(file);
                }} />
              </div>
            )}
            <SettingRow label={'Wallpaper dimming · ' + appearance.dim + '%'}>
              <input type="range" min={0} max={90} value={appearance.dim} className="accent-foreground" onChange={(event) => update('appearance', { dim: Number(event.target.value) })} />
            </SettingRow>
            <Toggle label="Blur wallpaper" checked={appearance.blur} onChange={(blur) => update('appearance', { blur })} />
            <Toggle label="Open kernel console on boot" checked={appearance.showConsole} onChange={(showConsole) => update('appearance', { showConsole })} />
          </SettingsGroup>
          <SettingsGroup title="Terminal">
            <CountSelect label="Font size" value={terminal.fontSize} choices={[[0, 'Auto'], ...terminalFontSizes.map((size) => [size, size + ' px'] as const)]} onChange={(fontSize) => update('terminal', { fontSize })} />
            <SettingRow label="Terminal colors" hint="ANSI colors are available in each palette.">
              <select className={fieldClass} value={terminal.theme} onChange={(event) => update('terminal', { theme: event.target.value as VmSettings['terminal']['theme'] })}>
                <option value="auto">Follow extension</option><option value="dark">Dark</option><option value="light">Light</option>
              </select>
            </SettingRow>
            <Toggle label="Transparent terminal background" hint="Show the app tab wallpaper beneath terminal text." checked={terminal.transparent} onChange={(transparent) => update('terminal', { transparent })} />
          </SettingsGroup>
        </div>
      );
    case 'session':
      return (
        <SettingsGroup title="When VM views close">
          <CountSelect label="Suspend in the background" hint="Save a snapshot after the last launcher, app, display, or console view closes."
            value={session.idleSeconds} choices={[[-1, 'Keep running'], [0, 'Immediately'], [30, 'After 30 seconds'], [300, 'After 5 minutes']]}
            onChange={(idleSeconds) => update('session', { idleSeconds })} />
          <Toggle label="Confirm closing app tabs" hint="Chrome asks for confirmation while an app has a live session." checked={session.warnOnClose} onChange={(warnOnClose) => update('session', { warnOnClose })} />
        </SettingsGroup>
      );
    case 'keyboard':
      return (
        <SettingsGroup title="Page shortcuts">
          <Toggle label="Enable extension shortcuts" hint="Shortcuts work while a BrowserLinux page has focus." checked={keyboard.shortcuts} onChange={(shortcuts) => update('keyboard', { shortcuts })} />
          <dl className="grid gap-2 px-4 py-3.5 text-sm sm:px-5">
            {Object.entries({ 'New terminal': 'T', 'Open Settings': 'S', 'Kernel console': 'C', 'Guest display': 'D' }).map(([action, key]) => (
              <div key={key} className="flex items-center justify-between gap-3">
                <dt>{action}</dt><dd><kbd className="rounded border border-line bg-canvas px-2 py-0.5 font-mono text-xs text-muted">Ctrl + Alt + {key}</kbd></dd>
              </div>
            ))}
          </dl>
        </SettingsGroup>
      );
  }
}
