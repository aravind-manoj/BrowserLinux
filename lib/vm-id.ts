export const legacyVmId = 'legacy-debian';
export const legacyDiskName = 'browserlinux-debian';
export const legacySnapshotName = 'browserlinux-session.snapshot';

export function isVmId(value: unknown): value is string {
  return typeof value === 'string' && (value === legacyVmId || /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value));
}

export function vmStorageName(vmId: string) {
  return vmId === legacyVmId ? legacyDiskName : `browserlinux-${vmId}`;
}
