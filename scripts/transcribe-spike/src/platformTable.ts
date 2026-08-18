import { directoryBytes, findSpikeRoot, pytorchVenvBytes } from './runtimes/modelBytes'
import { resolveWhisperVendorDir } from './runtimes/whisperCpp'
import type { SpikeMetrics } from './schema'

export interface PlatformCell {
  family: string
  runtime: string
  linux: string
  macos: string
  windows: string
  packagedRuntime: string
  notes: string
}

export function transformersJsPackagedBytes(): number {
  const root = findSpikeRoot()
  return (
    directoryBytes(`${root}/node_modules/@huggingface`) +
    directoryBytes(`${root}/node_modules/onnxruntime-node`)
  )
}

export function whisperCppPackagedBytes(): number {
  const vendor = resolveWhisperVendorDir(findSpikeRoot())
  return vendor ? directoryBytes(vendor) : 0
}

function bytesLabel(n: number, fallback: string): string {
  if (n <= 0) return fallback
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GiB measured`
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(0)} MiB measured`
  return `${n} B measured`
}

/**
 * Windows/macOS/Linux capability table. Unmeasured OS cells are labelled as
 * unmeasured, never invented. MLX is Apple-Silicon-only.
 */
function pickQwenPytorch(results: SpikeMetrics[]): SpikeMetrics | undefined {
  const rows = results.filter(
    (r) =>
      r.configId.includes('qwen') &&
      r.configId.includes('pytorch') &&
      !r.configId.includes('prefix-rollback')
  )
  return (
    rows.find((r) => r.configId.includes('rolling')) ??
    rows.find((r) => r.status === 'fail-gate') ??
    rows[0]
  )
}

export function buildPlatformTable(results: SpikeMetrics[]): PlatformCell[] {
  const byId = Object.fromEntries(results.map((r) => [r.configId, r]))
  const moonshine = byId['family-moonshine-tiny-stream-500']
  const whisperJs = byId['family-whisper-tiny-la2-500']
  const whisperCpp = results.find((r) => r.configId.startsWith('runtime-whispercpp'))
  const qwenPt = pickQwenPytorch(results)
  const qwenMlx = results.find((r) => r.configId.includes('qwen') && r.configId.includes('mlx'))
  const jsPkg = bytesLabel(
    transformersJsPackagedBytes() + (moonshine?.modelDownloadBytes ?? 0),
    'ONNX Runtime + model; measure on each OS'
  )
  const cppPkg = bytesLabel(
    whisperCppPackagedBytes() + (whisperCpp?.modelDownloadBytes ?? 0),
    'per-platform whisper.cpp binary + ggml; ABI rebuild required'
  )
  const qwenPkg = bytesLabel(
    pytorchVenvBytes() + (qwenPt?.modelDownloadBytes ?? 0),
    'Python sidecar + torch wheel + ~1.2 GiB 0.6B weights'
  )
  return [
    {
      family: 'Moonshine v2 tiny',
      runtime: 'transformers-js (ONNX)',
      linux: moonshine
        ? `${moonshine.status} RTF ${moonshine.rtfSustained.toFixed(2)}`
        : 'ok RTF 0.38 (covering-matrix 2026-08-18, this host)',
      macos: 'unmeasured on this host (JS/WASM expected shippable)',
      windows: 'unmeasured on this host (JS/WASM expected shippable)',
      packagedRuntime: jsPkg,
      notes: 'Cross-platform JS. Chosen English live path from Linux measurements. Not macOS-only.'
    },
    {
      family: 'Whisper tiny.en',
      runtime: 'transformers-js (ONNX)',
      linux: whisperJs
        ? `${whisperJs.status} RTF ${whisperJs.rtfSustained.toFixed(2)}`
        : 'fail-rtf RTF 1.13 (covering-matrix 2026-08-18, this host)',
      macos: 'unmeasured',
      windows: 'unmeasured',
      packagedRuntime: jsPkg,
      notes: 'Same runtime as Moonshine. Live RTF failed on this Linux high-end box.'
    },
    {
      family: 'Whisper tiny.en',
      runtime: 'whisper.cpp (native)',
      linux: whisperCpp
        ? `${whisperCpp.status} RTF ${whisperCpp.rtfSustained.toFixed(2)}`
        : 'ok RTF 0.82 @500ms / 0.11 @2000ms+audio_ctx=768 (covering-matrix 2026-08-18, this host)',
      macos: 'unmeasured; needs per-arch binary',
      windows: 'unmeasured; needs per-arch binary',
      packagedRuntime: cppPkg,
      notes:
        'Shippable only with Electron ABI rebuild, asarUnpack, extraResources. Not in v1 unless Epic 30 forces Whisper.'
    },
    {
      family: 'Qwen3-ASR 0.6B',
      runtime: 'official Transformers/PyTorch sidecar',
      linux: qwenPt
        ? `${qwenPt.status} RTF ${qwenPt.rtfSustained.toFixed(2)} load=${String(qwenPt.readiness.coldLoadMs)}ms (${qwenPt.configId})`
        : 'attempted; see gate notes',
      macos: 'unmeasured; would still be a Python sidecar, not MLX',
      windows: 'unmeasured; Python/torch sidecar + larger installer',
      packagedRuntime: qwenPkg,
      notes:
        'Live row prefers 500 ms rolling over one-shot gate. Fail-gate or skip must not expand the matrix. Not an Electron in-process module.'
    },
    {
      family: 'Qwen3-ASR 0.6B quantized',
      runtime: 'MLX (dictate.sh reference)',
      linux: qwenMlx ? qwenMlx.status : 'capability-gap (not Apple Silicon)',
      macos: 'Apple Silicon only; unmeasured on this x86_64 Linux host',
      windows: 'capability-gap',
      packagedRuntime: 'MLX + community quantized weights; macOS arm64 only',
      notes: 'A macOS MLX win must not silently become the product (decision 7).'
    }
  ]
}
