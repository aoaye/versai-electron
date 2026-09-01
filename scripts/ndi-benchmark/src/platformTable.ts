import type { NdiHarnessMetrics, PlatformDecision, PlatformVerdict } from './schema'

function hostKey(m: NdiHarnessMetrics): string {
  return `${m.hostPlatform ?? m.platform ?? 'unknown'}/${m.hostArch ?? m.arch ?? 'unknown'}`
}

export function decideHostPlatform(results: NdiHarnessMetrics[]): PlatformDecision {
  const measured = results.filter((r) => r.status !== 'skipped-missing-sdk')
  const platform = results[0]?.hostPlatform ?? results[0]?.platform ?? process.platform
  const arch = results[0]?.hostArch ?? results[0]?.arch ?? process.arch

  if (measured.length === 0) {
    return {
      platform,
      arch,
      verdict: 'DEFER',
      evidence: ['No SDK/harness measurements on this host'],
      remediation: 'Run setup-sdk.sh (Linux) or set NDI_SDK_DIR, then npm run spike'
    }
  }

  const fails = measured.filter((r) => r.status.startsWith('fail'))
  const oks = measured.filter((r) => r.status === 'ok')
  const evidence = measured.map(
    (r) =>
      `${r.caseId ?? '?'}: ${r.status}` +
      (r.achievedFps != null ? ` fps=${r.achievedFps.toFixed(1)}` : '') +
      (r.verify ? ` recvV=${r.verify.videoFrames}` : '')
  )

  let verdict: PlatformVerdict = 'PASS'
  if (fails.length > 0 && oks.length === 0) verdict = 'DEFER'
  else if (fails.length > 0) verdict = 'CONDITIONAL'

  return {
    platform,
    arch,
    verdict,
    evidence,
    remediation:
      verdict === 'PASS'
        ? undefined
        : 'Investigate Avahi/firewall, CPU headroom, or reduce multi-send/4K scope for v1'
  }
}

/** Unmeasured ship targets are explicit DEFER cells — never invented PASS. */
export function buildPlatformTable(results: NdiHarnessMetrics[]): PlatformDecision[] {
  const byHost = new Map<string, NdiHarnessMetrics[]>()
  for (const r of results) {
    const key = hostKey(r)
    const list = byHost.get(key) ?? []
    list.push(r)
    byHost.set(key, list)
  }

  const decisions = [...byHost.values()].map(decideHostPlatform)

  const required = [
    { platform: 'linux', arch: 'x64' },
    { platform: 'windows', arch: 'x64' },
    { platform: 'macos', arch: 'x64' },
    { platform: 'macos', arch: 'arm64' }
  ]

  for (const req of required) {
    const found = decisions.find((d) => d.platform === req.platform && d.arch === req.arch)
    if (!found) {
      decisions.push({
        platform: req.platform,
        arch: req.arch,
        verdict: 'DEFER',
        evidence: ['Unmeasured on this spike host'],
        remediation: `Run the same harness on ${req.platform}/${req.arch} with NDI SDK + network permissions`
      })
    }
  }

  return decisions
}
