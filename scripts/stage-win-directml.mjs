/**
 * Stage a pinned, SHA-256-verified DirectML-enabled `sherpa-onnx-win-x64` runtime (VRS-349).
 *
 * Mirrors `scripts/stage-linux-cuda.mjs`. Fails closed until an official upstream
 * DirectML-compiled `sherpa-onnx` Windows x64 archive URL and SHA-256 hash are verified
 * for the installed `sherpa-onnx-win-x64` ABI version.
 */
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { access, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { execFileSync } from 'node:child_process'

const modules = resolve(process.argv[2] || 'node_modules')

/**
 * Upstream release metadata for DirectML-enabled `sherpa-onnx-win-x64`.
 * Standard npm `sherpa-onnx-win-x64@2.0.2` ships CPU-only DLLs (no `DirectML.dll`).
 * Populate `url` and `hash` only with a verified release compiled with
 * `-DSHERPA_ONNX_ENABLE_DIRECTML=ON`.
 */
const release = {
  package: 'sherpa-onnx-win-x64',
  version: '2.0.2',
  url: process.env.VERSAI_DIRECTML_ARCHIVE_URL || '',
  hash: process.env.VERSAI_DIRECTML_ARCHIVE_SHA256 || '',
  files: [
    'sherpa-onnx-c-api.dll',
    'sherpa-onnx-cxx-api.dll',
    'onnxruntime.dll',
    'onnxruntime_providers_shared.dll',
    'DirectML.dll'
  ]
}

if (process.platform !== 'win32' || process.arch !== 'x64') {
  throw Error('This staging command requires Windows x64.')
}

const pkg = JSON.parse(await readFile(join(modules, release.package, 'package.json'), 'utf8'))
if (pkg.version !== release.version) {
  throw Error(`No verified DirectML archive for ${pkg.name}@${pkg.version}`)
}

if (!release.url || !/^[a-f0-9]{64}$/i.test(release.hash)) {
  throw Error(
    `DirectML staging for ${release.package}@${release.version} is not yet pinned. ` +
      'Provide VERSAI_DIRECTML_ARCHIVE_URL and VERSAI_DIRECTML_ARCHIVE_SHA256 ' +
      '(from a build compiled with -DSHERPA_ONNX_ENABLE_DIRECTML=ON), ' +
      'or pin them in scripts/stage-win-directml.mjs after verification.'
  )
}

let parsedUrl
try {
  parsedUrl = new URL(release.url)
} catch {
  throw Error(`Invalid VERSAI_DIRECTML_ARCHIVE_URL: ${release.url}`)
}
if (parsedUrl.protocol !== 'https:') {
  throw Error(`VERSAI_DIRECTML_ARCHIVE_URL must use https:// (got ${parsedUrl.protocol})`)
}
const archiveName = basename(parsedUrl.pathname)
if (!archiveName || archiveName === '.' || archiveName === '..') {
  throw Error(`VERSAI_DIRECTML_ARCHIVE_URL must reference an archive filename: ${release.url}`)
}

const scratch = await mkdtemp(join(tmpdir(), 'versai-dml-'))
try {
  const cached = process.env.VERSAI_DIRECTML_ARCHIVE_DIR
  const archive = join(scratch, archiveName)
  const input = cached ? join(cached, archiveName) : archive
  if (!cached) {
    const response = await fetch(parsedUrl.toString())
    if (response.url && !response.url.startsWith('https://')) {
      throw Error(`Refusing insecure redirect to ${response.url}`)
    }
    if (!response.ok || !response.body) throw Error(`Download failed: HTTP ${response.status}`)
    await pipeline(Readable.fromWeb(response.body), createWriteStream(archive))
  }

  const hash = createHash('sha256')
  for await (const chunk of createReadStream(input)) hash.update(chunk)
  const actualHash = hash.digest('hex')
  if (actualHash.toLowerCase() !== release.hash.toLowerCase()) {
    throw Error(
      `SHA-256 mismatch for ${release.package}: expected ${release.hash}, got ${actualHash}`
    )
  }

  const extracted = join(scratch, 'extracted')
  await mkdir(extracted)
  execFileSync('tar', ['-xf', input, '-C', extracted, '--strip-components=2', '*/lib/*'])
  const target = join(modules, release.package)
  for (const name of release.files) {
    await access(join(extracted, name))
  }
  for (const name of release.files) {
    await copyFile(join(extracted, name), join(target, name))
  }
  await writeFile(
    join(target, '.versai-directml.json'),
    JSON.stringify(
      {
        version: release.version,
        archiveHash: actualHash,
        stagedAt: new Date().toISOString()
      },
      null,
      2
    ) + '\n',
    'utf8'
  )
  console.log(`Staged DirectML libraries for ${release.package}@${release.version}`)
} finally {
  await rm(scratch, { recursive: true, force: true })
}
