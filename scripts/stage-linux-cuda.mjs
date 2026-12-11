/** Install the pinned GPU variants in a dedicated Linux release staging tree. */
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { execFileSync } from 'node:child_process'

const modules = resolve(process.argv[2] || 'node_modules')
const releases = [
  {
    package: 'sherpa-onnx-linux-x64',
    version: '2.0.2',
    directory: '',
    url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.2/sherpa-onnx-v2.0.2-cuda-12.x-cudnn-9.x-onnxruntime1.28.2-linux-x64-gpu.tar.bz2',
    hash: '8bf0a836c7508e3e46f27e1507dbb41e2140fb73c94ea49dc8f2d0123b4839c3',
    files: [
      'libsherpa-onnx-c-api.so',
      'libsherpa-onnx-cxx-api.so',
      'libonnxruntime.so',
      'libonnxruntime_providers_shared.so',
      'libonnxruntime_providers_cuda.so'
    ]
  },
  {
    package: 'onnxruntime-node',
    version: '1.21.0',
    directory: 'bin/napi-v3/linux/x64',
    url: 'https://github.com/microsoft/onnxruntime/releases/download/v1.21.0/onnxruntime-linux-x64-gpu-1.21.0.tgz',
    hash: 'ef37a33ba75e457aebfd0d7b342ab20424aa6126bc5f565d247f1201b66996cf',
    files: [
      'libonnxruntime.so.1.21.0',
      'libonnxruntime.so.1',
      'libonnxruntime_providers_shared.so',
      'libonnxruntime_providers_cuda.so'
    ]
  }
]

if (process.platform !== 'linux' || process.arch !== 'x64')
  throw Error('This staging command requires Linux x64.')
// Verify both versions before modifying the release tree.
for (const release of releases) {
  const pkg = JSON.parse(await readFile(join(modules, release.package, 'package.json'), 'utf8'))
  if (pkg.version !== release.version)
    throw Error(`No verified GPU archive for ${pkg.name}@${pkg.version}`)
}
for (const release of releases) {
  const scratch = await mkdtemp(join(tmpdir(), 'versai-cuda-'))
  try {
    const archive = join(scratch, 'release.tar')
    const cached = process.env.VERSAI_CUDA_ARCHIVE_DIR
    const input = cached ? join(cached, basename(release.url)) : archive
    if (!cached) {
      const response = await fetch(release.url)
      if (!response.ok || !response.body) throw Error(`Download failed: HTTP ${response.status}`)
      await pipeline(Readable.fromWeb(response.body), createWriteStream(archive))
    }
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(input)) hash.update(chunk)
    if (hash.digest('hex') !== release.hash) throw Error(`Invalid archive for ${release.package}`)
    const extracted = join(scratch, 'lib')
    await mkdir(extracted)
    execFileSync('tar', [
      '-xf',
      input,
      '-C',
      extracted,
      '--strip-components=2',
      '--wildcards',
      '*/lib/*'
    ])
    const target = join(modules, release.package, release.directory)
    for (const name of release.files) await copyFile(join(extracted, name), join(target, name))
    console.log(`Staged CUDA libraries for ${release.package}@${release.version}`)
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
}
