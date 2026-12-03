import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { fileURLToPath } from 'node:url';
import unkernel from 'unkernel/package.json' with { type: 'json' };
import { bundledDebian, unkernelRepository } from '../lib/bundled-debian';

const cachedImagePath = fileURLToPath(new URL('../.cache/browserlinux/debian.erofs', import.meta.url));

async function matchesRelease(path: string) {
  if ((await stat(path).catch(() => undefined))?.size !== bundledDebian.size) return false;

  const hash = createHash('sha256');
  for await (const bytes of createReadStream(path)) hash.update(bytes);
  return hash.digest('hex') === bundledDebian.sha256;
}

export async function prepareDebianImage() {
  if (unkernel.version !== bundledDebian.release) {
    throw new Error('Update the pinned Debian release and checksum for this version of unkernel.');
  }
  if (await matchesRelease(cachedImagePath)) return cachedImagePath;

  const url = `${unkernelRepository}/releases/download/v${bundledDebian.release}/debian.erofs`;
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
