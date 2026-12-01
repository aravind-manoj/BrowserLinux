import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { fileURLToPath } from 'node:url';
import unkernel from 'unkernel/package.json' with { type: 'json' };

const releaseVersion = '0.3.0-261130-3ef745b';
const imageSize = 77_791_232;
const imageSha256 = '3287d779063081d036e1e616ef0b41c601736ad46ad778ad048644a26eaa7450';
const cachedImagePath = fileURLToPath(new URL('../.cache/browserlinux/debian.erofs', import.meta.url));

async function matchesRelease(path: string) {
  if ((await stat(path).catch(() => undefined))?.size !== imageSize) return false;

  const hash = createHash('sha256');
  for await (const bytes of createReadStream(path)) hash.update(bytes);
  return hash.digest('hex') === imageSha256;
}

export async function prepareDebianImage() {
  if (unkernel.version !== releaseVersion) {
    throw new Error('Update the pinned Debian release and checksum for this version of unkernel.');
  }
  if (await matchesRelease(cachedImagePath)) return cachedImagePath;

  const url = `https://github.com/pithings/unkernel/releases/download/v${releaseVersion}/debian.erofs`;
  await mkdir(dirname(cachedImagePath), { recursive: true });
  const temporary = `${cachedImagePath}.${randomUUID()}.tmp`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(300_000) });
    if (!response.ok || !response.body) {
      throw new Error(`Debian image download failed (HTTP ${response.status}).`);
    }
    const body = Readable.fromWeb(response.body as unknown as NodeReadableStream<Uint8Array>);
    await pipeline(body, createWriteStream(temporary));
    if (!(await matchesRelease(temporary))) {
      throw new Error('The downloaded Debian image failed verification.');
    }
    await rename(temporary, cachedImagePath);
    return cachedImagePath;
  } finally {
    await rm(temporary, { force: true });
  }
}
