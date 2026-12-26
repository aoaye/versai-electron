import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { installModelFiles, packComplete, packProgress } from '../modelFileInstaller'
import type { DiarizationModelPaths } from './utilityProtocol'
import type { SpeakerPackStatus } from '../../shared/ipc/versaiApi'

const PACK_RELATIVE_SUBPATH = join('models', 'speaker-detection', 'reverb-campplus-v1')

const files = [
  {
    path: 'segmentation.onnx',
    bytes: 9512223,
    sha256: '8249e2e323f8fb0566a387d94b40a73d0b75d54ee60d02dcd729a56a5ba8ecea',
    url: 'https://huggingface.co/csukuangfj/sherpa-onnx-reverb-diarization-v1/resolve/d6a516efb21b1d22cb1c7baae704acacaa3ff71a/model.onnx'
  },
  {
    path: 'embedding.onnx',
    bytes: 29596979,
    sha256: '98daf9bcf1c8abf3db374fec4c27a5eda7c58705bb3f180d057b085a72a88bb5',
    url: 'https://huggingface.co/csukuangfj/speaker-embedding-models/resolve/7829dca2f727a909e19d85983779c16db91a8f98/3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx'
  }
]
// Keep separate from discovery for cross-service speaker memory.
function directory(root: string): string {
  return join(root, PACK_RELATIVE_SUBPATH)
}

export function resolveBundledSpeakerPackDir(appPath?: string): string | null {
  const candidates: string[] = []
  const envDir = process.env.VERSAI_BUNDLED_SPEAKER_PACK_DIR?.trim()
  if (envDir) candidates.push(envDir)
  if (typeof process.resourcesPath === 'string' && process.resourcesPath.length > 0) {
    candidates.push(join(process.resourcesPath, PACK_RELATIVE_SUBPATH))
  }
  if (appPath) {
    candidates.push(join(appPath, 'resources', PACK_RELATIVE_SUBPATH))
  }
  candidates.push(join(process.cwd(), 'resources', PACK_RELATIVE_SUBPATH))

  for (const dir of candidates) {
    if (existsSync(dir)) {
      return dir
    }
  }
  return null
}

async function verifiedPaths(dir: string): Promise<DiarizationModelPaths | null> {
  if (!(await packComplete(dir, files, true))) return null
  return { segmentationModel: join(dir, files[0].path), embeddingModel: join(dir, files[1].path) }
}

export async function resolveVerifiedSpeakerPack(
  root: string,
  bundledDir: string | null = resolveBundledSpeakerPackDir()
): Promise<DiarizationModelPaths | null> {
  if (bundledDir) {
    const bundled = await verifiedPaths(bundledDir)
    if (bundled) return bundled
  }
  return verifiedPaths(directory(root))
}

export async function getSpeakerPackStatus(
  root: string,
  bundledDir: string | null = resolveBundledSpeakerPackDir()
): Promise<SpeakerPackStatus> {
  const progress = packProgress(directory(root))
  return {
    bytes: files.reduce((sum, file) => sum + file.bytes, 0),
    progress,
    installed: progress === null && Boolean(await resolveVerifiedSpeakerPack(root, bundledDir))
  }
}

export async function installSpeakerPack(root: string): Promise<SpeakerPackStatus> {
  await installModelFiles(directory(root), files, undefined, true)
  return getSpeakerPackStatus(root)
}
