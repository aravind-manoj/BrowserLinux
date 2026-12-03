export const bundledDebian = {
  release: '0.3.0-261130-3ef745b',
  size: 77_791_232,
  sha256: '3287d779063081d036e1e616ef0b41c601736ad46ad778ad048644a26eaa7450',
} as const;

export const bundledDebianStamp = 'browserlinux-debian sha256:' + bundledDebian.sha256;
export const unkernelRepository = 'https://github.com/pithings/unkernel';
export const bundledUnkernelRelease = `${unkernelRepository}/releases/tag/v${bundledDebian.release}`;
