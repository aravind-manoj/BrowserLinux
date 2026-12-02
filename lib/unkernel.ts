export function loadUnkernel() {
  const sdkUrl = new URL('/linux/unkernel/web.mjs', location.href).href;
  return import(/* @vite-ignore */ sdkUrl) as Promise<typeof import('unkernel/web')>;
}
