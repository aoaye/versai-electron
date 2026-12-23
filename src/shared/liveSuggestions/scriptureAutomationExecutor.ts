import {
  evaluateScriptureAutomationDecision,
  SCRIPTURE_AUTOMATION_SUPPRESSION_MS,
  type ScriptureAutomationDecision,
  type ScriptureAutomationPolicyInput
} from './scriptureAutomationPolicy'

export interface ScriptureAutomationExecutorHooks {
  /** Auto-select: ordinary Accept → Preview path. Must not change Live. */
  cuePreview?: (candidateId: string) => void | Promise<void>
  /** Auto-display: ordinary Take / presentPreview. Must not write Live from ranker data. */
  takeLive?: () => void | Promise<void>
  /** Interpreted decision sink — separate from VRS-161 factual outcomes. */
  onDecision?: (decision: ScriptureAutomationDecision) => void
}

/**
 * Revalidates policy immediately before any presentation command.
 * With VRS-216 blocked/empty approved capabilities this always no-ops.
 */
export function tryExecuteScriptureAutomation(
  input: ScriptureAutomationPolicyInput,
  hooks: ScriptureAutomationExecutorHooks = {}
): ScriptureAutomationDecision {
  const evaluate = (): ScriptureAutomationDecision =>
    evaluateScriptureAutomationDecision({
      ...input,
      suppressionActive:
        input.suppressionActive || getScriptureAutomationSuppression().isActive(Date.now())
    })
  const decision = evaluate()
  hooks.onDecision?.(decision)
  if (!decision.allow) return decision

  const candidateId = input.candidateId
  if (!candidateId) {
    const denied: ScriptureAutomationDecision = {
      ...decision,
      allow: false,
      reason: 'candidate_missing'
    }
    hooks.onDecision?.(denied)
    return denied
  }

  // Re-check immediately before mutating presentation (stale race guard).
  const revalidated = evaluate()
  if (!revalidated.allow) {
    hooks.onDecision?.(revalidated)
    return revalidated
  }

  if (input.action === 'auto_select') {
    void hooks.cuePreview?.(candidateId)
  } else {
    void hooks.takeLive?.()
  }
  return revalidated
}

/**
 * Manual presentation actions cancel pending automation and open a suppression window.
 */
export class ScriptureAutomationSuppression {
  private untilMs = 0
  private pauseGeneration = 0
  get pauseVersion(): number {
    return this.pauseGeneration
  }
  private heldSince: number | null = null
  private snoozeUntil = 0
  press(now: number): void {
    if (this.heldSince === null) this.pauseGeneration++
    this.heldSince ??= now
  }
  release(now: number, seconds: number, cancel = false): void {
    if (this.heldSince == null) return
    if (!cancel && now - this.heldSince < 350)
      this.snoozeUntil = this.snoozeUntil > now ? 0 : now + seconds * 1000
    this.heldSince = null
  }
  pauseLabel(now: number): string {
    if (this.heldSince != null) return 'Paused'
    return this.snoozeUntil > now
      ? 'Paused ' + Math.ceil((this.snoozeUntil - now) / 1000) + 's'
      : 'Pause Auto-Live'
  }

  suppress(nowMs: number, windowMs = SCRIPTURE_AUTOMATION_SUPPRESSION_MS): void {
    this.untilMs = Math.max(this.untilMs, nowMs + windowMs)
  }

  isActive(nowMs: number): boolean {
    return this.heldSince != null || nowMs < this.snoozeUntil || nowMs < this.untilMs
  }

  /** True only during operator hold-to-pause or timed snooze (excludes 5 s manual-click suppression). */
  isHeldOrSnoozed(nowMs: number): boolean {
    return this.heldSince != null || nowMs < this.snoozeUntil
  }

  clear(): void {
    this.untilMs = 0
  }

  remainingMs(nowMs: number): number {
    return Math.max(0, this.untilMs - nowMs)
  }
}

let sharedSuppression: ScriptureAutomationSuppression | null = null

export function getScriptureAutomationSuppression(): ScriptureAutomationSuppression {
  if (!sharedSuppression) sharedSuppression = new ScriptureAutomationSuppression()
  return sharedSuppression
}

export function resetScriptureAutomationSuppressionForTests(): void {
  sharedSuppression = new ScriptureAutomationSuppression()
}

/**
 * Switching away from scripture automation levels returns to Suggestions Only without
 * mutating Preview/Live. Callers should only change settings; this helper documents the contract.
 */
export function scriptureAutomationFallbackLevel(): 'suggestions_only' {
  return 'suggestions_only'
}
