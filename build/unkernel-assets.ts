import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const packageDirectory = dirname(require.resolve('unkernel/package.json'));

export async function prepareUnkernelAssets() {
  const prefix = 'linux/unkernel/';
  const dist = join(packageDirectory, 'dist');
  const workers = new Map<string, string>();

  // The SDK embeds its workers as string literals. Emit them as packaged module
  // files so Manifest V3 can load them under its extension script policy.
  function externalizeWorkers(source: string): string {
    const workerCall = /\b\w+\(("(?:\/\*unkernel-worker:([a-z]+)\*\/)(?:\\.|[^"\\\r\n])*")\)/g;
    return source.replace(workerCall, (_call, literal: string, kind: string) => {
      const file = `worker-${kind}.mjs`;
      const contents = externalizeWorkers(JSON.parse(literal));
      const existing = workers.get(file);
      if (existing !== undefined && existing !== contents) {
        throw new Error(`Conflicting unkernel worker sources for ${file}.`);
      }
      workers.set(file, contents);
      return `new URL("./${file}", import.meta.url)`;
    });
  }

  const web = externalizeWorkers(await readFile(join(dist, 'web.mjs'), 'utf8'));
  if (!workers.has('worker-web.mjs')) {
    throw new Error('The pinned unkernel SDK does not contain the expected browser worker.');
  }

  return [
    { relativeDest: `${prefix}web.mjs`, contents: web },
    ...Array.from(workers, ([file, contents]) => ({ relativeDest: prefix + file, contents })),
    ...['unkernel.wasm', '_chunks/core.mjs', '_chunks/client.mjs'].map((file) => ({
      absoluteSrc: join(dist, file),
      relativeDest: prefix + file,
    })),
    ...['LICENSE', 'LICENSE-MIT', 'THIRD-PARTY.md'].map((file) => ({
      absoluteSrc: join(packageDirectory, file),
      relativeDest: prefix + file,
    })),
  ];
}
