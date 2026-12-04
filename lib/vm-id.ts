export function isVmId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
}

export function vmStorageName(vmId: string) {
  return `browserlinux-${vmId}`;
}
