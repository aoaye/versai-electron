import { rm } from 'node:fs/promises'
import {
  installModelFiles,
  packProgress,
  packComplete,
  type ModelFile
} from '../modelFileInstaller'
import { join } from 'node:path'
import {
  ASR_PACK_IDS,
  type AsrPackId,
  type AsrPackStatus
} from '../../shared/transcription/modelPacks'
import { downloadFile } from '../downloadFile'
import manifests from './packFiles.json'

function manifest(id: AsrPackId): (typeof manifests)[number] {
  const descriptor = manifests.find((entry) => entry.id === id)
  if (!descriptor) throw new Error('Unknown transcription model')
  return descriptor
}

export function resolveAsrPackRoot(userDataPath: string): string {
  return join(userDataPath, 'models', 'asr')
}

export function asrPackDirectory(root: string, id: AsrPackId): string {
  return join(root, id, manifest(id).revision)
}

function asrFiles(id: AsrPackId): ModelFile[] {
  const { files, repo, revision } = manifest(id)
  return files.map((file) => ({
    ...file,
    url: `https://huggingface.co/${repo}/resolve/${revision}/${file.path}`
  }))
}

export async function listAsrPacks(root: string): Promise<AsrPackStatus[]> {
  return Promise.all(
    ASR_PACK_IDS.map(async (id) => ({
      id,
      bytes: manifest(id).files.reduce((sum, file) => sum + file.bytes, 0),
      installed: await packComplete(asrPackDirectory(root, id), asrFiles(id)),
      progress: packProgress(asrPackDirectory(root, id))
    }))
  )
}

export async function installAsrPack(
  root: string,
  id: AsrPackId,
  download = downloadFile
): Promise<void> {
  const dest = asrPackDirectory(root, id)
  return installModelFiles(dest, asrFiles(id), download)
}

export async function removeAsrPack(root: string, id: AsrPackId): Promise<void> {
  const dest = asrPackDirectory(root, id)
  await rm(dest, { recursive: true, force: true })
}
