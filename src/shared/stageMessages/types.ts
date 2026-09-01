export interface StageOperatorMessage {
  id: string
  text: string
  priority: number
  /** Profile ids from stageProfiles, or all routes. */
  targetProfileIds: string[] | 'all'
  expiresAtServiceMs?: number
  createdAtServiceMs: number
}

export type StageMessageCommand =
  | { type: 'post'; text: string; targetProfileIds: string[] | 'all'; expiresInSec?: number }
  | { type: 'clear' }
  | { type: 'clear_expired' }
