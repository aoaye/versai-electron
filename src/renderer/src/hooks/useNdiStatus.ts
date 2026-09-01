import { useEffect, useState } from 'react'
import type { NdiRuntimeStatus, NdiStatusPhase } from '../../../shared/ndi'

/** Subscribe to main-process NDI status for footer / panels. */
export function useNdiStatus(): {
  status: NdiRuntimeStatus | null
  phase: NdiStatusPhase | null
} {
  const [status, setStatus] = useState<NdiRuntimeStatus | null>(null)

  useEffect(() => {
    void window.api.ndi?.getStatus().then((res) => {
      if (res?.success && res.data) setStatus(res.data)
    })
    return window.api.ndi?.onChanged?.((next) => setStatus(next))
  }, [])

  return { status, phase: status?.phase ?? null }
}
