import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export interface InstallRawArtifactOptions {
  /** Absolute path of the staged temp file (already written by the caller). */
  tempPath: string
  /** Final destination under userData. */
  destPath: string
  expectedBytes: number
  expectedSha256: string
}

export interface InstallRawArtifactResult {
  destPath: string
  sha256: string
  byteCount: number
}

export function sha256Buffer(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex')
}

/**
 * Verify a staged raw file, then atomically rename it into place.
 * On any verification failure the destination is left untouched and the temp file is removed.
 */
export async function installRawArtifact(
  options: InstallRawArtifactOptions
): Promise<InstallRawArtifactResult> {
  const { tempPath, destPath, expectedBytes, expectedSha256 } = options
  let buffer: Buffer
  try {
    buffer = await readFile(tempPath)
  } catch (error) {
    await safeUnlink(tempPath)
    throw new Error(
      `Failed to read staged artifact: ${error instanceof Error ? error.message : String(error)}`
    )
  }

  if (buffer.byteLength !== expectedBytes) {
    await safeUnlink(tempPath)
    throw new Error(
      `Artifact size mismatch: expected ${expectedBytes} bytes, got ${buffer.byteLength}`
    )
  }

  const digest = sha256Buffer(buffer)
  if (digest.toLowerCase() !== expectedSha256.toLowerCase()) {
    await safeUnlink(tempPath)
    throw new Error(`Artifact checksum mismatch: expected ${expectedSha256}, got ${digest}`)
  }

  await mkdir(dirname(destPath), { recursive: true })
  try {
    await safeUnlink(destPath)
    await rename(tempPath, destPath)
  } catch (error) {
    await safeUnlink(tempPath)
    throw new Error(
      `Failed to atomically install artifact: ${error instanceof Error ? error.message : String(error)}`
    )
  }

  return { destPath, sha256: digest, byteCount: buffer.byteLength }
}

/** Write bytes to a temp path then install via checksum verification. */
export async function writeAndInstallRawArtifact(
  bytes: Buffer | Uint8Array,
  options: Omit<InstallRawArtifactOptions, 'tempPath'> & { tempPath: string }
): Promise<InstallRawArtifactResult> {
  await mkdir(dirname(options.tempPath), { recursive: true })
  await writeFile(options.tempPath, bytes)
  return installRawArtifact(options)
}

async function safeUnlink(filePath: string): Promise<void> {
  try {
    await unlink(filePath)
  } catch {
    // ignore missing temp
  }
}
