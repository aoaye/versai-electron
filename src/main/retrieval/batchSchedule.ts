import { MlJobCancelledError, scheduleMl } from '../transcription/mlSerialize'

export async function scheduleEmbeddingBatchWithRetry<T>(
  run: () => Promise<T>,
  options?: {
    signal?: AbortSignal
    supersedeKey?: string
    beforeAttempt?: () => void
  }
): Promise<T> {
  let attempts = 0
  while (true) {
    if (options?.signal?.aborted) {
      throw new MlJobCancelledError('abort_signal')
    }
    options?.beforeAttempt?.()
    try {
      return await scheduleMl(
        {
          class: 'embedding',
          supersedeKey: options?.supersedeKey,
          signal: options?.signal
        },
        run
      )
    } catch (error) {
      if (
        error instanceof MlJobCancelledError &&
        error.message === 'asr_priority' &&
        !options?.signal?.aborted
      ) {
        attempts += 1
        await new Promise<void>((resolve) => setTimeout(resolve, Math.min(50, 10 + attempts * 5)))
        continue
      }
      throw error
    }
  }
}
