# BrowserLinux

BrowserLinux runs Debian 13 arm64 in a Chrome side panel with
[unkernel](https://github.com/pithings/unkernel) and xterm.js. The extension
includes the WebAssembly kernel and the Debian disk image. Opening a shell
works offline.

## Build and load

Use Bun and Chrome 137 or later.

```sh
bun install --frozen-lockfile
bun run build
```

The first build downloads the Debian image from the
[pinned unkernel release](https://github.com/pithings/unkernel/releases/tag/v0.3.0-261130-3ef745b)
and verifies its SHA-256. Subsequent builds reuse the verified image in
`.cache/browserlinux/`. The finished extension is about 93 MB unpacked.

1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select `.output/chrome-mv3`.
3. The setup tab opens on installation. Click **Open terminal** or use the
   BrowserLinux toolbar button. Open **Settings** from the side panel or
   Chrome’s extension options to change networking and revisit the setup guide.

`bun run compile` checks types. `bun run zip` packages the Chrome build.

The three UI entrypoints live in `entrypoints/setup`, `entrypoints/options`,
and `entrypoints/sidepanel`. They share the Tailwind theme in
`styles/global.css`.

## Networking with a Tailscale exit node

1. Advertise and approve an exit node in your tailnet. If your device is
   already configured, find its device name or Tailscale IPv4 address in
   [Tailscale Machines](https://login.tailscale.com/admin/machines).
2. In **Settings**, select **Tailscale exit node**, enter that device, and save.
3. Open the terminal. If Debian is already running, click **Stop**, then
   **Start**. Click **Sign in to Tailscale** when it appears and join the same
   tailnet. Approve the **browserlinux** device if your tailnet requires
   device approval. The tailnet must grant it [access to the exit node](https://tailscale.com/docs/features/exit-nodes/configure).
4. Once the terminal shows the selected exit node, run `sudo apt update` to
   check guest connectivity.

The extension registers its own Tailscale device and saves its identity in
the local browser profile. unkernel relays WireGuard traffic through Tailscale
DERP and sends Debian’s IPv4 traffic and DNS through the selected exit node.
Guest internet access stays blocked if that node is unavailable. Tailscale
mode uses Tailscale’s coordination and relay services.

## Files and sessions

Debian’s writable disk stays in the browser profile. Use **Stop** to flush
writes before closing the side panel. Closing the panel ends the running
session. The extension opens one writable Debian session per profile.
