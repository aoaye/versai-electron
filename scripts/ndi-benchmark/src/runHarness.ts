import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { NdiHarnessMetrics, NdiMatrixCase, NdiRunStatus } from './schema'

const here = path.dirname(fileURLToPath(import.meta.url))
export const spikeRoot = path.resolve(here, '..')

export function resolveSdkDir(): string | null {
  if (process.env.NDI_SDK_DIR && fs.existsSync(process.env.NDI_SDK_DIR)) {
    return process.env.NDI_SDK_DIR
  }
  const vendor = path.join(spikeRoot, 'vendor', 'ndi-sdk')
  if (fs.existsSync(path.join(vendor, 'include', 'Processing.NDI.Lib.h'))) return vendor
  return null
}

export function harnessPath(): string {
  return path.join(spikeRoot, 'native', 'versai_ndi_harness')
}

export function ensureHarnessBuilt(): { ok: boolean; detail: string } {
  const sdk = resolveSdkDir()
  if (!sdk) {
    return { ok: false, detail: 'skipped-missing-sdk' }
  }
  const binary = harnessPath()
  const src = path.join(spikeRoot, 'native', 'versai_ndi_harness.cpp')
  const needsBuild =
    !fs.existsSync(binary) || fs.statSync(binary).mtimeMs < fs.statSync(src).mtimeMs
  if (!needsBuild) return { ok: true, detail: 'up-to-date' }
  const build = spawnSync('make', ['-C', path.join(spikeRoot, 'native')], {
    encoding: 'utf8',
    env: { ...process.env, SDK_DIR: sdk }
  })
  if (build.status !== 0) {
    return {
      ok: false,
      detail: `build-failed: ${(build.stderr || build.stdout || '').trim().slice(0, 400)}`
    }
  }
  return { ok: true, detail: 'built' }
}

export function runCase(matrixCase: NdiMatrixCase): NdiHarnessMetrics {
  const startedAt = new Date().toISOString()
  const hostPlatform = process.platform === 'darwin' ? 'macos' : process.platform
  const hostArch =
    process.arch === 'x64' ? 'x64' : process.arch === 'arm64' ? 'arm64' : process.arch

  if (!resolveSdkDir()) {
    return {
      status: 'skipped-missing-sdk',
      caseId: matrixCase.id,
      hostPlatform,
      hostArch,
      startedAt
    }
  }

  const built = ensureHarnessBuilt()
  if (!built.ok) {
    const status: NdiRunStatus =
      built.detail === 'skipped-missing-sdk' ? 'skipped-missing-sdk' : 'fail-spawn'
    return {
      status,
      error: built.detail,
      caseId: matrixCase.id,
      hostPlatform,
      hostArch,
      startedAt
    }
  }

  if (!fs.existsSync(harnessPath())) {
    return {
      status: 'skipped-missing-harness',
      caseId: matrixCase.id,
      hostPlatform,
      hostArch,
      startedAt
    }
  }

  const args = [
    '--width',
    String(matrixCase.width),
    '--height',
    String(matrixCase.height),
    '--fps',
    String(matrixCase.fps),
    '--seconds',
    String(matrixCase.seconds),
    '--alpha',
    matrixCase.alpha ? '1' : '0',
    '--verify',
    matrixCase.verify ? '1' : '0',
    '--sends',
    String(matrixCase.sends),
    '--name',
    `VersAI-${matrixCase.id}`
  ]

  const proc = spawnSync(harnessPath(), args, {
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
    env: process.env
  })

  const line = (proc.stdout || '').trim().split('\n').filter(Boolean).pop()

  if (!line) {
    return {
      status: 'fail-spawn',
      error: (proc.stderr || 'no stdout').trim().slice(0, 400),
      caseId: matrixCase.id,
      hostPlatform,
      hostArch,
      startedAt
    }
  }

  try {
    const parsed = JSON.parse(line) as NdiHarnessMetrics
    return {
      ...parsed,
      caseId: matrixCase.id,
      hostPlatform,
      hostArch,
      startedAt,
      hostCpu: os.cpus()[0]?.model,
      hostMemGb: Math.round(os.totalmem() / 1024 ** 3)
    } as NdiHarnessMetrics & { hostCpu?: string; hostMemGb?: number }
  } catch {
    return {
      status: 'fail-spawn',
      error: `bad-json: ${line.slice(0, 200)}`,
      caseId: matrixCase.id,
      hostPlatform,
      hostArch,
      startedAt
    }
  }
}
