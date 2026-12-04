# BrowserLinux

BrowserLinux manages ARM64 Linux virtual machines inside Chrome. Each machine
has its own [Unkernel](https://github.com/pithings/unkernel) worker, settings,
and persistent disk. The extension bundles the Unkernel runtime. Debian and
Alpine images are downloaded into the Chrome profile and shared across VMs.

## Build and load

Use Bun and Chrome 137 or later.

```sh
bun install --frozen-lockfile
bun run build
```

1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select `.output/chrome-mv3`.
3. Open **Extension Settings → Images** and download Debian or Alpine.
   BrowserLinux downloads the image from the matching Unkernel release,
   verifies its SHA-256, and stores it for offline use.
   [Unkernel release](https://github.com/pithings/unkernel/releases/tag/v0.3.0-261130-3ef745b)
4. Open the VM manager and choose **Create VM**. Select the downloaded image
   in the **Image** step, then finish configuring the guest.

`bun run compile` checks types. `bun run zip` packages the Chrome build.

The extension controls share the monochrome Tailwind theme in
`styles/global.css`. The console and guest screen render in color.
One hidden extension page in `entrypoints/vm-host` supervises the workers.

## Manage virtual machines

The side panel lists every machine with its CPU, RAM, and power state.
Each machine displays its image and has controls for starting, stopping,
suspending, resuming, configuring, and deleting it. Use **Console** for the
guest shell and **Display** for its screen. The deletion prompt offers disk
export before removing the disk and saved session.

**Extension Settings** manages shared images, the theme, terminal appearance, shortcuts,
console startup, and total resource budget. Two active VMs are allowed by
default. The total vCPU and RAM limits apply to new starts and resumes.
Change an individual machine’s allocation with **Configure**. Open **About**
in Extension settings for the installed version, source, and bundled software.

## VM settings

Select a machine and click **Configure**. Save changes and use **Restart VM**
to apply its hardware and network settings.

- **Compute** controls vCPU count, RAM, allocation fallback, JIT, boot
  verbosity, and kernel arguments. New VMs start with 2 vCPUs and 2 GiB
  of RAM.
- **General** controls the VM’s name.
- **Image** selects the Linux image and startup mode. Image changes take
  effect on a fresh boot. Unkernel stores each distro’s filesystem changes
  separately on the VM’s data disk. Resuming a saved session uses the image
  it was suspended with.
- **Storage** controls the data disk, which starts at 4 GiB and grows to the
  selected capacity. Check Chrome’s storage quota, sync files, and export
  compressed sparse backups from Storage. Import and reset work while the VM
  is stopped.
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
4. Once the VM shows the selected exit node, open **Console** and run
   `sudo apt update` on Debian or `sudo apk update` on Alpine to check guest connectivity.

Each VM registers as a separate Tailscale device. VMs can use the same exit
node, and each identity is saved in the local Chrome profile. unkernel relays WireGuard traffic through Tailscale
DERP and sends the guest’s IPv4 traffic and DNS through the selected exit node.
Guest internet access stays blocked if that node is unavailable. Tailscale
mode uses Tailscale’s coordination and relay services.

## Files and sessions

By default, guests keep running in the background while Chrome is open,
even after the side panel, console, and display close. **Stop** flushes the
VM’s disk and shuts down the guest. Use **Suspend** to save its memory and
running processes. Saved disks and completed snapshots stay in the Chrome
profile after Chrome exits.
