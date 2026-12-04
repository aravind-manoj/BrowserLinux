import type { VmConnection } from '@/lib/vm-client';

export async function downloadDiskBackup(connection: VmConnection, vmName: string) {
  const backup = await connection.request({ type: 'disk-export' });
  const url = URL.createObjectURL(backup);
  const link = document.createElement('a');
  const filename = vmName.replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '');
  link.href = url;
  link.download = `${filename || 'browserlinux'}-data.kwsparse.gz`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
