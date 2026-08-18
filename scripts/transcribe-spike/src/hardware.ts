import { cpus, loadavg } from 'node:os'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

export function cpusAllowedList(): string {
  try {
    const status = readFileSync('/proc/self/status', 'utf8')
    const line = status.split('\n').find((row) => row.startsWith('Cpus_allowed_list:'))
    return line?.split(':')[1]?.trim() ?? 'unknown'
  } catch {
    return 'unknown'
  }
}

export function hardwareSnapshot(): string {
  const cpu = cpus()[0]
  return `${cpu?.model ?? 'unknown'} × ${cpus().length} logical; cpus_allowed=${cpusAllowedList()}; loadavg=${loadavg().join(',')}`
}

export function restrictAffinity(tier: 'low' | 'mid' | 'high'): {
  approximated: boolean
  restriction?: string
} {
  if (tier === 'high') return { approximated: false }
  const n = tier === 'low' ? 2 : 6
  const list = Array.from({ length: n }, (_, i) => String(i)).join(',')
  return { approximated: true, restriction: `taskset -c ${list}` }
}

export function maybeTasksetPrefix(restriction?: string): string[] {
  if (!restriction) return []
  const match = restriction.match(/^taskset -c ([0-9,-]+)$/)
  if (!match) return []
  return ['taskset', '-c', match[1]]
}

export function spawnRestricted(
  command: string,
  args: string[],
  restriction?: string
): ReturnType<typeof spawnSync> {
  const prefix = maybeTasksetPrefix(restriction)
  const env = {
    ...process.env,
    ...(restriction ? { SPIKE_RESTRICTED: restriction } : {})
  }
  if (prefix.length > 0) {
    return spawnSync(prefix[0], [...prefix.slice(1), command, ...args], { encoding: 'utf8', env })
  }
  return spawnSync(command, args, { encoding: 'utf8', env })
}

export function cpuPercentSince(start: NodeJS.CpuUsage, elapsedMs: number): number {
  const delta = process.cpuUsage(start)
  const used = (delta.user + delta.system) / 1000
  return elapsedMs <= 0 ? 0 : (used / elapsedMs) * 100
}

export function acceleratorSnapshot(): { accelerator: string; gpuMemoryBytes?: number } {
  const nvidia = spawnSync(
    'nvidia-smi',
    ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'],
    { encoding: 'utf8' }
  )
  if (nvidia.status === 0 && nvidia.stdout.trim()) {
    const [name, mem] = nvidia.stdout
      .trim()
      .split(',')
      .map((s) => s.trim())
    const gpuMemoryBytes = Number(mem) > 0 ? Number(mem) * 1024 * 1024 : undefined
    return { accelerator: `cuda:${name}`, gpuMemoryBytes }
  }
  if (process.platform === 'darwin' && process.arch === 'arm64') {
    return { accelerator: 'mlx-or-cpu (Apple Silicon)' }
  }
  return { accelerator: 'cpu' }
}

export function restrictionCoreCount(restriction?: string): number | null {
  const match = restriction?.match(/^taskset -c ([0-9,-]+)$/)
  if (!match) return null
  let n = 0
  for (const part of match[1].split(',')) {
    const range = part.split('-')
    if (range.length === 2) n += Number(range[1]) - Number(range[0]) + 1
    else if (part) n += 1
  }
  return n
}
