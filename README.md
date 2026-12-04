# BrowserLinux

BrowserLinux manages Debian 13 ARM64 virtual machines inside Chrome. Each
machine has its own [unkernel](https://github.com/pithings/unkernel) worker,
settings, and persistent disk. The extension bundles the WebAssembly kernel
and a shared read-only Debian image so machines can boot offline.

## Build and load

Use Bun and Chrome 137 or later.

```sh
bun install --frozen-lockfile
bun run build
```

The first build downloads the Debian image from the
[pinned unkernel release](https://github.com/pithings/unkernel/releases/tag/v0.3.0-261130-3ef745b)
and verifies its SHA-256. Subsequent builds reuse the verified image in
`.cache/browserlinux/`. The finished extension is about 95 MB unpacked.

1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select `.output/chrome-mv3`.
3. The welcome guide opens on installation and explains BrowserLinux and
   Unkernel. Click **Open VM manager** or use the BrowserLinux toolbar button,
   then choose **Create VM** to configure your first guest.

When you reload an existing BrowserLinux installation, its original guest
appears as **Debian**. Its disk, saved session, VM settings, and Tailscale
identity move into that entry. Load updates into the same extension in the
same Chrome profile to keep those files.

`bun run compile` checks types. `bun run zip` packages the Chrome build.

The extension controls share the monochrome Tailwind theme in
`styles/global.css`. The console and guest screen render in color.
One hidden extension page in `entrypoints/vm-host` supervises the workers.

## Manage virtual machines

The side panel lists every machine with its CPU, RAM, and power state.
Click **Create VM** to create a Debian guest. Each machine lists its controls
for starting, stopping, suspending, resuming, configuring, and deleting it. Use **Console** for the
Debian shell and **Display** for the VM’s screen. The deletion prompt
offers disk export before removing the disk and saved session.

**Extension settings** manages the theme, terminal appearance, shortcuts,
console startup, and total resource budget. Two active VMs are allowed by
default. The total vCPU and RAM limits apply to new starts and resumes.
Change an individual machine’s allocation with **Configure**. Open **About**
in Extension settings for the installed version, source, and bundled software.

## VM settings

Select a machine and click **Configure**. Save changes and use **Restart VM**
to apply its hardware and network settings.

- **Compute** controls vCPU count, RAM, allocation fallback, JIT, boot
  verbosity, and kernel arguments. New VMs start with 2 vCPUs and 2 GiB
  of RAM. Previous Auto allocations migrate to those values.
- **General and Storage** control the VM’s name and normal, safe, or recovery boot.
  The data disk starts at 4 GiB and grows to the selected capacity. Check
  Chrome’s storage quota, sync files, and export compressed sparse backups
  from Storage. Import and reset work while the VM is stopped.
- **Network** provides offline mode, Tailscale, and optional user-supplied
  Wisp servers. Open a local guest HTTP preview from the same menu. The
  preview displays static pages, links, and assets in a sandboxed frame.
- **Display and Sound & capture** control the framebuffer, resolution,
  virtio GPU, OpenGL, Vulkan, VA-API, audio playback, microphone, and
  camera. New VMs start with the framebuffer and sound playback enabled.
  Graphics acceleration, microphone, and camera start off. Use the device
  access buttons to authorize microphone or camera use in Chrome.
- **Serial ports, USB devices, and Bluetooth** configure the guest
  controllers and attach devices selected in Chrome. When Chrome keeps
  the Bluetooth grant in the picker page, keep that Settings tab open.
- **About** shows the bundled runtime and the selected VM’s kernel diagnostics.
- **Session** controls suspension when all VM views close. It can also
  save, resume, or discard a snapshot on demand. A resume restores guest
  memory and running processes.

## Networking with a Tailscale exit node

1. Advertise and approve an exit node in your tailnet. If your device is
   already configured, find its device name or Tailscale IPv4 address in
   [Tailscale Machines](https://login.tailscale.com/admin/machines).
2. In the VM wizard or under **Configure → Network**, select **Tailscale**,
   enter that device under **Exit node**, and save.
3. Select the VM in the side panel. If it is running, click **Stop**, then
   **Start**. Click **Sign in to Tailscale** when it appears and join the same
   tailnet. If your tailnet requires device approval, approve the device
   name you configured in BrowserLinux. The tailnet must grant it
   [access to the exit node](https://tailscale.com/docs/features/exit-nodes/configure).
4. Once the VM shows the selected exit node, open **Console** and run `sudo apt update` to
   check guest connectivity.

Each VM registers as a separate Tailscale device. VMs can use the same exit
node, and each identity is saved in the local Chrome profile. unkernel relays WireGuard traffic through Tailscale
DERP and sends Debian’s IPv4 traffic and DNS through the selected exit node.
Guest internet access stays blocked if that node is unavailable. Tailscale
mode uses Tailscale’s coordination and relay services.

## Files and sessions

By default, guests keep running in the background while Chrome is open,
even after the side panel, console, and display close. **Stop** flushes the
VM’s disk and shuts down the guest. Use **Suspend** to save its memory and
running processes. Saved disks and completed snapshots stay in the Chrome
profile after Chrome exits.
