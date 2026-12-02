# BrowserLinux

BrowserLinux runs Debian 13 arm64 inside Chrome. The side panel lists
installed applications, and each app opens in a tab backed by the same
[unkernel](https://github.com/pithings/unkernel) instance. The extension
includes the WebAssembly kernel and Debian disk image so the guest boots
offline.

## Build and load

Use Bun and Chrome 137 or later.

```sh
bun install --frozen-lockfile
bun run build
```

The first build downloads the Debian image from the
[pinned unkernel release](https://github.com/pithings/unkernel/releases/tag/v0.3.0-261130-3ef745b)
and verifies its SHA-256. Subsequent builds reuse the verified image in
`.cache/browserlinux/`. The finished extension is about 97 MB unpacked.

1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select `.output/chrome-mv3`.
3. The setup wizard opens on installation. Configure compute, storage,
   networking, and virtual devices, then review and save your choices.
   Click **Open launcher** or use the BrowserLinux toolbar button.

`bun run compile` checks types. `bun run zip` packages the Chrome build.

The extension controls share the monochrome Tailwind theme in
`styles/global.css`. Guest terminals and graphical apps render in color.
The hidden VM host lives in `entrypoints/vm-host`.

## Open apps

Click an app under **Installed apps** to start a new instance in a tab.
Each **Terminal** instance has its own Debian shell. All apps share the
same guest filesystem. The launcher reads visible Debian desktop entries.
Use **Refresh** after installing an app.

Under **Running apps**, **Reopen** focuses an instance’s tab. With the
reconnectable display mode, it also opens a new tab for a graphical app
whose tab was closed. **End** stops that instance. X11 apps need Debian’s
`xwayland` package. [wland display modes](https://github.com/pithings/wland)

## Video and demanding apps

In **Settings → Display**, select **Use recommended hardware**, save, and
restart the VM to update an existing installation. Auto CPU leaves room
for Chrome by using half the reported host threads, up to four. Auto RAM
uses unkernel’s browser recommendation. This also enables JIT, OpenGL,
Vulkan, VA-API, and a 100% app scale. App scale can follow your browser for
sharper text on high-density screens.

Choose **Accelerated** under **App display mode** for the fastest app tabs.
This uses shared Wayland buffers and transfers rendered GPU images to the
tab. Keep the tab open while the app runs. Closing or reloading it ends the
graphical instance. The Debian VM and its other apps keep running.

For video, the launcher enables VA-API for mpv when Chrome has a decoder
available. In accelerated mode, mpv can pass decoded frames directly to
the compositor. Video and graphics acceleration depend on the browser’s
GPU, codec support, and the Debian app’s own capabilities.
[unkernel graphics and video support](https://github.com/pithings/unkernel#video-in-the-guest-browsers-with-webcodecs)

## VM settings

Open **Settings** from the launcher or Chrome’s extension options.
Save changes and use **Restart VM** to apply hardware and network settings.

- **CPU and Memory** control vCPU count, RAM, allocation fallback, JIT,
  kernel worker mode, boot verbosity, and kernel arguments. The persistent
  disk and multi-CPU boots require the worker.
- **Debian and Storage** control normal, safe, and recovery boot modes.
  The data disk starts at 4 GiB and grows to the selected capacity. Check
  Chrome’s storage quota, sync files, and export compressed sparse backups
  from Storage. Import and reset work while the VM is stopped.
- **Network** provides offline mode, Tailscale, and optional user-supplied
  Wisp servers. Open a local guest HTTP preview from the same menu. The
  preview displays static pages, links, and assets in a sandboxed frame.
- **Display and Sound & capture** control the framebuffer, resolution,
  virtio GPU, OpenGL, Vulkan, VA-API, audio playback, microphone, and
  camera. Open the framebuffer in its own tab. Use the device access
  buttons to authorize microphone or camera use in Chrome.
- **Serial ports, USB devices, and Bluetooth** configure the guest
  controllers and attach devices selected in Chrome. When Chrome keeps
  the Bluetooth grant in the picker page, keep that Settings tab open.
- **Appearance and Keyboard** control the monochrome theme, wallpaper,
  terminal palette and font, console startup, and keyboard shortcuts.
  **About** shows the bundled runtime and kernel diagnostics.
- **Session** controls suspension when all VM views close. It can also
  save, resume, or discard a snapshot on demand. A resume restores guest
  memory and detachable terminals. Graphical streams and network
  connections end at suspend.

## Networking with a Tailscale exit node

1. Advertise and approve an exit node in your tailnet. If your device is
   already configured, find its device name or Tailscale IPv4 address in
   [Tailscale Machines](https://login.tailscale.com/admin/machines).
2. In the setup wizard or under **Settings → Network**, select **Tailscale**,
   enter that device under **Exit node**, and save.
3. Open the launcher. If Debian is already running, click **Stop**, then
   **Start**. Click **Sign in to Tailscale** when it appears and join the same
   tailnet. If your tailnet requires device approval, approve the device
   name you configured in BrowserLinux. The tailnet must grant it
   [access to the exit node](https://tailscale.com/docs/features/exit-nodes/configure).
4. Once the launcher shows the selected exit node, open **Terminal** and run `sudo apt update` to
   check guest connectivity.

The extension registers its own Tailscale device and saves its identity in
the local browser profile. unkernel relays WireGuard traffic through Tailscale
DERP and sends Debian’s IPv4 traffic and DNS through the selected exit node.
Guest internet access stays blocked if that node is unavailable. Tailscale
mode uses Tailscale’s coordination and relay services.

## Files and sessions

Chrome hosts one Debian VM per browser profile in a hidden extension page.
By default, the guest keeps running after the launcher and app tabs close.
**Stop** flushes the disk and shuts down the VM along with its apps. Saved
disk files and completed session snapshots stay in the Chrome profile.
