/**
 * Attack-surface / template-inversion notes for the VRS-279 harness.
 *
 * These records are consumed by the CLI and EVALUATION.md to make the honest
 * limitations of any biometric recognition profile explicit: even a passing
 * FAR/FRR does not imply the underlying template representation is safe from
 * inversion or replay. Any real profile shipped in a future ticket must
 * append entries here (or supersede this file) before it can be enabled.
 */

export interface AttackSurfaceEntry {
  readonly id: string
  readonly summary: string
  readonly mitigation: string
  readonly severity: 'low' | 'medium' | 'high'
}

export const RECOGNITION_ATTACK_SURFACE: readonly AttackSurfaceEntry[] = [
  {
    id: 'template-inversion',
    summary:
      'A leaked template (aggregated speaker embedding) can be inverted by a purpose-built attacker to reconstruct short voice samples resembling the enrolled speaker.',
    mitigation:
      'Templates never leave the device; excluded from telemetry/export; deletion cascades from person deletion (VRS-277 identity deletion generation) and from consent revocation.',
    severity: 'high'
  },
  {
    id: 'replay-attack',
    summary:
      'A captured audio recording of the enrolled speaker can be replayed against the recognition scorer to produce a false accept without a real speaker.',
    mitigation:
      'Recognition is suggestion-only in v1 (BLOCKED). VRS-280 must add liveness/challenge before promoting recognition to enabled.',
    severity: 'high'
  },
  {
    id: 'template-swap',
    summary:
      'An attacker with disk access could swap templates between persons to redirect suggestions to the wrong person.',
    mitigation:
      'Templates live under the OS user profile with the rest of local application data; suggestions require reviewer accept before mutating identity (VRS-280 acceptance loop). Every enrolment carries a consent id (VRS-277).',
    severity: 'medium'
  },
  {
    id: 'covariate-drift',
    summary:
      'Mic / room / illness / age changes drift the embedding distribution and raise both FAR and FRR without warning.',
    mitigation:
      'Harness reports per-condition and cross-session drift (`sameSession → nextMonth`) with dedicated thresholds. A profile that widens drift beyond `maxSessionDrift` cannot PASS.',
    severity: 'medium'
  },
  {
    id: 'open-set-blindspot',
    summary:
      'A profile can pretend every trial belongs to an enrolled speaker (open-set = closed-set) and score high top-k while producing dangerous false accepts on unknown speakers.',
    mitigation:
      'Harness enforces `minOpenSetUnknownReject` + `maxOpenSetUnknownFalseAccept` alongside FAR/FRR; every profile is evaluated against a distinct unknown-speaker bucket.',
    severity: 'high'
  },
  {
    id: 'reporting-leak',
    summary:
      'A misconfigured adapter or scoring pass could include raw template vectors in the JSON report and leak them via CI logs / retained artefacts.',
    mitigation:
      'Report schema forbids vectors; scoring layer scans the serialised report for large numeric arrays and flips `templateVectorLeakedInReport` if it finds one.',
    severity: 'high'
  }
] as const

export function renderAttackSurfaceMarkdown(): string {
  const lines: string[] = ['## Attack surface / template inversion notes', '']
  lines.push('| Risk | Severity | Summary | Mitigation |')
  lines.push('| ---- | -------- | ------- | ---------- |')
  for (const row of RECOGNITION_ATTACK_SURFACE) {
    lines.push(
      `| ${row.id} | ${row.severity} | ${row.summary.replace(/\n/g, ' ')} | ${row.mitigation.replace(/\n/g, ' ')} |`
    )
  }
  return `${lines.join('\n')}\n`
}
