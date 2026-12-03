import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';
import { prepareDebianImage } from './build/debian-image';
import { prepareUnkernelAssets } from './build/unkernel-assets';
import { extensionIcons } from './lib/extension-icons';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({ plugins: [tailwindcss()] }),
  manifestVersion: 3,
  manifest: {
    name: 'BrowserLinux',
    description: 'A local Debian virtual machine manager for Chrome.',
    minimum_chrome_version: '137',
    icons: extensionIcons('dark'),
    action: { default_title: 'BrowserLinux', default_icon: extensionIcons('dark') },
    permissions: ['offscreen', 'storage', 'unlimitedStorage'],
    host_permissions: ['https://controlplane.tailscale.com/*'],
    optional_host_permissions: ['https://*/*'],
    cross_origin_opener_policy: { value: 'same-origin' },
    cross_origin_embedder_policy: { value: 'require-corp' },
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';",
    },
  },
  hooks: {
    'prepare:publicPaths': (_wxt, paths) => {
      paths.push('/linux/debian.erofs', '/linux/unkernel/web.mjs');
    },
    'build:publicAssets': async (_wxt, files) => {
      const [image, assets] = await Promise.all([prepareDebianImage(), prepareUnkernelAssets()]);
      files.push({ absoluteSrc: image, relativeDest: 'linux/debian.erofs' }, ...assets);
    },
  },
});
