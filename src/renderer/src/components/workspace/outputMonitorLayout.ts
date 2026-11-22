export type OutputMonitorLayoutMode = 'stacked' | 'side-by-side'

export interface OutputMonitorLayoutInput {
  width: number
  height: number
  hasExtraPreviewHeader?: boolean
  singleMonitor?: boolean
}

export interface OutputMonitorLayout {
  mode: OutputMonitorLayoutMode
  monitorWidth: number
  monitorHeight: number
}

export const SIDE_BY_SIDE_MIN_WIDTH = 440
export const MIN_MONITOR_WIDTH = 96

/**
 * Computes responsive 16:9 monitor dimensions and stacked vs. side-by-side
 * arrangement for the Preview and Live monitors inside OutputPreview.
 */
export function computeOutputMonitorLayout({
  width,
  height,
  hasExtraPreviewHeader = false,
  singleMonitor = false
}: OutputMonitorLayoutInput): OutputMonitorLayout | null {
  if (width < 2 || height < 2) return null

  const extraHeaderH = hasExtraPreviewHeader ? 24 : 0

  if (singleMonitor) {
    const availW = Math.max(0, width - 24)
    const availH = Math.max(0, height - 24 - 24 - extraHeaderH)
    const fitW = Math.min(availW, Math.floor(availH * (16 / 9)))
    const monitorWidth = Math.max(MIN_MONITOR_WIDTH, fitW)
    const monitorHeight = Math.round(monitorWidth * (9 / 16))
    return { mode: 'stacked', monitorWidth, monitorHeight }
  }

  const mode: OutputMonitorLayoutMode = width >= SIDE_BY_SIDE_MIN_WIDTH ? 'side-by-side' : 'stacked'

  let maxW: number
  let maxH: number

  if (mode === 'side-by-side') {
    const availW = Math.max(0, width - 24 - 24 - 92)
    const availH = Math.max(0, height - 24 - 24 - extraHeaderH)
    maxW = Math.floor(availW / 2)
    maxH = availH
  } else {
    const availW = Math.max(0, width - 24)
    const availH = Math.max(0, height - 24 - 24 - 30 - 36 - extraHeaderH)
    maxW = availW
    maxH = Math.floor(availH / 2)
  }

  const fitW = Math.min(maxW, Math.floor(maxH * (16 / 9)))
  const monitorWidth = Math.max(MIN_MONITOR_WIDTH, fitW)
  const monitorHeight = Math.round(monitorWidth * (9 / 16))

  return { mode, monitorWidth, monitorHeight }
}
