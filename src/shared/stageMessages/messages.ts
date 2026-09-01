import type { StageMessageCommand, StageOperatorMessage } from './types'

export function messageForProfile(
  message: StageOperatorMessage | null,
  profileId: string,
  nowServiceMs: number | null
): string | null {
  if (!message?.text.trim()) return null
  if (
    message.expiresAtServiceMs != null &&
    nowServiceMs != null &&
    nowServiceMs >= message.expiresAtServiceMs
  ) {
    return null
  }
  if (message.targetProfileIds === 'all') return message.text.trim()
  if (message.targetProfileIds.includes(profileId)) return message.text.trim()
  return null
}

export function applyStageMessageCommand(
  current: StageOperatorMessage | null,
  command: StageMessageCommand,
  nowServiceMs: number | null,
  idSeed = `msg:${Date.now()}`
): StageOperatorMessage | null {
  switch (command.type) {
    case 'post': {
      const text = command.text.trim()
      if (!text) return null
      const expiresAtServiceMs =
        command.expiresInSec != null && nowServiceMs != null
          ? nowServiceMs + command.expiresInSec * 1000
          : undefined
      return {
        id: idSeed,
        text,
        priority: 1,
        targetProfileIds: command.targetProfileIds,
        expiresAtServiceMs,
        createdAtServiceMs: nowServiceMs ?? Date.now()
      }
    }
    case 'clear':
      return null
    case 'clear_expired':
      if (!current) return null
      if (
        current.expiresAtServiceMs != null &&
        nowServiceMs != null &&
        nowServiceMs >= current.expiresAtServiceMs
      ) {
        return null
      }
      return current
    default: {
      const _exhaustive: never = command
      return _exhaustive
    }
  }
}
