export const unkernelVersion = '0.3.0-261130-3ef745b';
export const unkernelRepository = 'https://github.com/pithings/unkernel';
export const unkernelReleaseUrl = `${unkernelRepository}/releases/tag/v${unkernelVersion}`;

// Sizes and digests come from distros.json in this Unkernel release.
export const vmImages = {
  debian: {
    name: 'Debian 13.7',
    size: 77_791_232,
    sha256: '3287d779063081d036e1e616ef0b41c601736ad46ad778ad048644a26eaa7450',
  },
  alpine: {
    name: 'Alpine Linux 3.24.4',
    size: 4_046_848,
    sha256: 'b7f5c84d35dbcb999a8b59e57928fc3411e5f153d7cbf8422dd8efee60da15af',
  },
} as const;

export type VmImageId = keyof typeof vmImages;
export const vmImageIds = Object.keys(vmImages) as VmImageId[];

export function vmImageUrl(id: VmImageId) {
  return `${unkernelRepository}/releases/download/v${unkernelVersion}/${id}.erofs`;
}

export function vmImageStamp(id: VmImageId) {
  // A snapshot identifies its image independently of the boot URL.
  return `browserlinux-${id} sha256:${vmImages[id].sha256}`;
}
