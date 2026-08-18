import { existsSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export function directoryBytes(dir: string): number {
  if (!existsSync(dir)) return 0
  let total = 0
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name)
    if (entry.isDirectory()) total += directoryBytes(p)
    else total += statSync(p).size
  }
  return total
}

export function huggingfaceHubBytes(modelId: string): number {
  const safe = modelId.replaceAll('/', '--')
  return directoryBytes(join(homedir(), '.cache/huggingface/hub', `models--${safe}`))
}

export function findSpikeRoot(): string {
  const candidates = [join(process.cwd(), 'scripts/transcribe-spike'), process.cwd()]
  for (const dir of candidates) {
    if (existsSync(join(dir, 'package.json'))) return dir
  }
  return join(process.cwd(), 'scripts/transcribe-spike')
}

export function pytorchVenvBytes(): number {
  return directoryBytes(join(findSpikeRoot(), '.venv'))
}
