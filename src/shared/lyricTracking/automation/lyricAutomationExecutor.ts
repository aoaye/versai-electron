import {
  evaluateLyricAutomationDecision,
  type LyricAutomationDecision,
  type LyricAutomationPolicyInput
} from './lyricAutomationPolicy'

export interface LyricAutomationExecutorHooks {
  cuePreview?: (slideId: string) => void
  takeLive?: (slideId: string) => void
  onDecision?: (decision: LyricAutomationDecision) => void
}

/**
 * Revalidates policy immediately before any presentation command.
 * With VRS-169 BLOCKED auto levels this always no-ops.
 */
export function tryExecuteLyricAutomation(
  input: LyricAutomationPolicyInput,
  hooks: LyricAutomationExecutorHooks = {}
): LyricAutomationDecision {
  const decision = evaluateLyricAutomationDecision(input)
  hooks.onDecision?.(decision)
  if (!decision.allow) return decision

  const slideId = input.mappedSlideId ?? input.suggestedSlideId
  if (!slideId) {
    const denied: LyricAutomationDecision = {
      ...decision,
      allow: false,
      reason: 'unmapped_slide'
    }
    hooks.onDecision?.(denied)
    return denied
  }

  if (input.action === 'auto_select') {
    hooks.cuePreview?.(slideId)
  } else {
    hooks.takeLive?.(slideId)
  }
  return decision
}
