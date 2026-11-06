import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, open, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// The manifest intentionally has exactly the three keys used by the Windows importer.
export async function createManifest({ commit, imageId, archive, output }) {
  assert.match(commit, /^[0-9a-f]{40}$/, 'commit must be a full lowercase Git SHA');
  assert.match(imageId, /^sha256:[0-9a-f]{64}$/, 'imageId must be Docker image inspect .Id');
  assert.notEqual(resolve(archive), resolve(output), 'manifest must not replace its archive');
  const file = await lstat(archive);
  assert.ok(file.isFile() && !file.isSymbolicLink() && file.size > 0, 'archive must be a nonempty regular file');
  const handle = await open(archive, 'r');
  try {
    const header = Buffer.alloc(3);
    await handle.read(header, 0, 3, 0);
    assert.deepEqual(header, Buffer.from([0x1f, 0x8b, 0x08]), 'expected gzip data');
  } finally { await handle.close(); }
  const hash = createHash('sha256');
  for await (const part of createReadStream(archive)) hash.update(part);
  const manifest = { commit, imageId, sha256: hash.digest('hex') };
  await writeFile(output, `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx', mode: 0o644 });
  return manifest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  assert.equal(process.argv.length, 6, 'usage: node artifact.mjs COMMIT IMAGE_ID ARCHIVE OUTPUT');
  await createManifest({ commit: process.argv[2], imageId: process.argv[3], archive: process.argv[4], output: process.argv[5] });
  console.log('PASS: Windows artifact manifest created; archive SHA-256 recorded.');
}
