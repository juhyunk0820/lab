import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { createManifest } from './artifact.mjs';

test('Windows manifest binds the exact archive, commit and Docker image ID', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'lab-ci-manifest-'));
  const archive = join(root, 'lab-web.tar.gz');
  const output = join(root, 'manifest.json');
  const bytes = gzipSync('synthetic archive fixture; no application or credentials');
  const input = { commit: 'a'.repeat(40), imageId: `sha256:${'b'.repeat(64)}`, archive, output };
  try {
    await writeFile(archive, bytes);
    const result = await createManifest(input);
    assert.deepEqual(result, { commit: input.commit, imageId: input.imageId, sha256: createHash('sha256').update(bytes).digest('hex') });
    assert.deepEqual(JSON.parse(await readFile(output, 'utf8')), result);
    await t.test('refuses short or malformed identity', async () => {
      await assert.rejects(createManifest({ ...input, commit: 'a'.repeat(39) }));
      await assert.rejects(createManifest({ ...input, commit: '../main' }));
      await assert.rejects(createManifest({ ...input, imageId: 'lab-web:latest' }));
    });
    await t.test('refuses overwriting a successful manifest', async () => {
      const before = await readFile(output);
      await assert.rejects(createManifest(input), { code: 'EEXIST' });
      assert.deepEqual(await readFile(output), before);
    });
    await t.test('detects different archive bytes and refuses non-gzip input', async () => {
      await writeFile(archive, gzipSync('changed fixture'));
      const second = await createManifest({ ...input, output: join(root, 'second.json') });
      assert.notEqual(second.sha256, result.sha256);
      await writeFile(archive, 'not a gzip archive');
      await assert.rejects(createManifest({ ...input, output: join(root, 'bad.json') }));
    });
  } finally {
    assert.equal(dirname(resolve(root)), resolve(tmpdir()));
    assert.ok(basename(root).startsWith('lab-ci-manifest-'));
    await rm(root, { recursive: true, force: true });
  }
});
