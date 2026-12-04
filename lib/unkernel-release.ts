import type { DistroIndex } from 'unkernel/web';

const repository = 'pithings/unkernel';
export const unkernelRepository = `https://github.com/${repository}`;
export const unkernelReleasesUrl = `${unkernelRepository}/releases`;

// The packaged unkernel host SDK uses the kernel's version 4 ABI.
const kernelAbi = 4;
const sha256Pattern = /^[a-f0-9]{64}$/;

export interface ReleaseAsset {
  file: string;
  size: number;
  sha256: string;
}

export interface KernelRelease {
  tag: string;
  publishedAt: string;
  kernel: ReleaseAsset;
  index: ReleaseAsset;
}

export interface DistroImage extends ReleaseAsset {
  id: string;
  name: string;
}

interface GitHubRelease {
  tag_name: string;
  published_at: string;
  assets: { name: string; size: number; digest?: string }[];
}

export function isKernelTag(tag: unknown): tag is string {
  return typeof tag === 'string' && /^v\d[\w.-]{1,79}$/.test(tag);
}

export function unkernelReleaseUrl(tag: string) {
  return `${unkernelReleasesUrl}/tag/${encodeURIComponent(tag)}`;
}

export function releaseAssetUrl(tag: string, file: string) {
  return `${unkernelReleasesUrl}/download/${encodeURIComponent(tag)}/${encodeURIComponent(file)}`;
}

function releaseAsset(release: GitHubRelease, file: string): ReleaseAsset | undefined {
  const asset = release.assets.find((item) => item.name === file);
  const sha256 = asset?.digest?.match(/^sha256:([a-f0-9]{64})$/)?.[1];
  if (asset && sha256 && Number.isSafeInteger(asset.size) && asset.size > 0) return { file, size: asset.size, sha256 };
}

export async function fetchKernelReleases(signal: AbortSignal) {
  const response = await fetch(`https://api.github.com/repos/${repository}/releases?per_page=100`, { signal, credentials: 'omit' });
  if (!response.ok) throw new Error(`Could not load unkernel releases from GitHub (HTTP ${response.status}).`);
  const releases = await response.json() as GitHubRelease[];
  if (!Array.isArray(releases)) throw new Error('GitHub returned an invalid release list.');
  return releases.flatMap((release): KernelRelease[] => {
    if (!isKernelTag(release.tag_name) || !Array.isArray(release.assets)) return [];
    const kernel = releaseAsset(release, 'unkernel.wasm');
    const index = releaseAsset(release, 'distros.json');
    return kernel && index ? [{ tag: release.tag_name, publishedAt: release.published_at, kernel, index }] : [];
  });
}

export function distroName(id: string) {
  return id === 'alpine' ? 'Alpine Linux' : id.charAt(0).toUpperCase() + id.slice(1);
}

export function readDistroIndex(text: string) {
  const index = JSON.parse(text) as DistroIndex;
  if (index?.abi !== kernelAbi) throw new Error('This unkernel release uses a kernel ABI that this build cannot boot.');
  if (!Array.isArray(index.distros)) throw new Error('The release has an invalid distros.json.');
  const names = new Set<string>();
  return index.distros.map((entry): DistroImage => {
    const { name: id, file, size, sha256, image } = entry;
    if (!/^[a-z0-9]+$/.test(id) || names.has(id) || file !== `${id}.erofs`
      || !Number.isSafeInteger(size) || size <= 0 || !sha256Pattern.test(sha256) || typeof image !== 'string') {
      throw new Error('The release has an invalid image in distros.json.');
    }
    names.add(id);
    const version = image.startsWith(id + '-') ? image.slice(id.length + 1).replace(/-[a-f0-9]{16}$/, '') : '';
    return { id, name: [distroName(id), version].filter(Boolean).join(' '), file, size, sha256 };
  });
}
