/** Serialize ASR decode against embedding so they do not overlap (VRS-134 #6). ASR wins the SLO. */

let chain: Promise<void> = Promise.resolve()

export async function withMlLock<T>(fn: () => Promise<T>): Promise<T> {
  const previous = chain
  let release!: () => void
  chain = new Promise<void>((resolve) => {
    release = resolve
  })
  await previous
  try {
    return await fn()
  } finally {
    release()
  }
}
