/* eslint-disable @typescript-eslint/explicit-function-return-type */
import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const dir = await mkdtemp(fileURLToPath(new URL('../.tier-test-', import.meta.url)))
test.after(() => rm(dir, { recursive: true, force: true }))
const outfile = join(dir, 'runner.mjs')
await build({
  entryPoints: [fileURLToPath(new URL('tier-runner.mjs', import.meta.url))],
  platform: 'node',
  bundle: true,
  format: 'esm',
  packages: 'external',
  outfile
})
const { pool, verify, prefix } = await import(outfile)
test('first, last and mean skip padding on both sides', () => {
  const output = { dims: [2, 3, 2], data: [99, 99, 1, 0, 0, 1, 0, 1, 1, 0, 99, 99] }
  const mask = { dims: [2, 3], data: [0n, 1n, 1n, 1n, 1n, 0n] }
  const vectors = (mode) => pool(output, mask, mode, 2).map((v) => [...v])
  assert.deepEqual(vectors('cls'), [
    [127, 0],
    [0, 127]
  ])
  assert.deepEqual(vectors('last'), [
    [0, 127],
    [127, 0]
  ])
  assert.deepEqual(vectors('mean'), [
    [90, 90],
    [90, 90]
  ])
  assert.throws(() => vectors('sentence_embedding'), /Expected output/)
  assert.throws(() => pool(output, { ...mask, data: [] }, 'last', 2), /Invalid vector/)
})
test('projected embeddings use each sentence exactly once', () => {
  const mask = { dims: [2, 3] }
  assert.deepEqual(
    pool({ dims: [2, 2], data: [0, 1, 1, 0] }, mask, 'sentence_embedding', 2).map((v) => [...v]),
    [
      [0, 127],
      [127, 0]
    ]
  )
  assert.throws(
    () => pool({ dims: [2, 2], data: [1, NaN, 1, 0] }, mask, 'sentence_embedding', 2),
    /Invalid vector/
  )
})
test('asymmetric retrieval prompts', () => {
  assert.equal(prefix({ prefix: 'query' }, 'query', 'peace'), 'query: peace')
  assert.equal(prefix({ prefix: 'instruct' }, 'passage', 'peace'), 'peace')
  assert.equal(
    prefix({ prefix: 'gemma-retrieval' }, 'passage', 'peace'),
    'title: none | text: peace'
  )
})
test('incomplete and corrupt files fail before inference', async () => {
  const file = join(dir, 'fixture')
  await writeFile(file, 'abc')
  const digest = createHash('sha256').update('abc').digest('hex')
  assert.equal((await verify(file, { size: 3, digest })).sha256, digest)
  await assert.rejects(verify(file, { size: 4, digest }), /Size mismatch/)
  await writeFile(file, 'xyz')
  await assert.rejects(verify(file, { size: 3, digest }), /Digest mismatch/)
})
test('MRL truncation normalizes again and preserves the native row stride', () => {
  const output = { dims: [2, 3], data: [1, 0, 9, 0, 1, 9] }
  const mask = { dims: [2, 3] }
  assert.deepEqual(
    pool(output, mask, 'sentence_embedding', 3, 2).map((v) => [...v]),
    [
      [127, 0],
      [0, 127]
    ]
  )
  assert.throws(() => pool(output, mask, 'sentence_embedding', 3, 4), /Invalid index width/)
})
