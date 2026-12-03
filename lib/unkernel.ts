let sdk: Promise<typeof import('unkernel/web')> | undefined;

export function loadUnkernel() {
  if (!sdk) {
    const sdkUrl = new URL('/linux/unkernel/web.mjs', location.href).href;
    sdk = (import(/* @vite-ignore */ sdkUrl) as Promise<typeof import('unkernel/web')>).catch((error: unknown) => {
      sdk = undefined;
      throw error;
    });
  }
  return sdk;
}
