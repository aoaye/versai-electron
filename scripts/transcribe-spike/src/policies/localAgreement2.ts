/** LocalAgreement-2: commit the longest common prefix of two consecutive hypotheses. */
export function localAgreement2(previous: string, current: string): string {
  const a = previous.trim().split(/\s+/).filter(Boolean)
  const b = current.trim().split(/\s+/).filter(Boolean)
  const n = Math.min(a.length, b.length)
  const prefix: string[] = []
  for (let i = 0; i < n; i++) {
    if (a[i] !== b[i]) break
    prefix.push(a[i])
  }
  return prefix.join(' ')
}

export function correctionChurn(committedThen: string, committedNow: string): number {
  const prev = committedThen.trim().split(/\s+/).filter(Boolean)
  if (prev.length === 0) return 0
  const next = committedNow.trim().split(/\s+/).filter(Boolean)
  let revised = 0
  for (let i = 0; i < prev.length; i++) {
    if (next[i] !== prev[i]) revised += 1
  }
  return revised / prev.length
}
