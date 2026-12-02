import { fitAspectBox } from '../../../../shared/outputAspectRatio'

export type OutputMonitorLayoutMode = 'stacked' | 'side-by-side'

export interface OutputMonitorLayoutInput {
  width: number
  height: number
  hasExtraPreviewHeader?: boolean
  singleMonitor?: boolean
  aspectRatio?: number
}

export interface OutputMonitorLayout {
  mode: OutputMonitorLayoutMode
  monitorWidth: number
  monitorHeight: number
}

export const SIDE_BY_SIDE_MIN_WIDTH = 440
export const MIN_MONITOR_WIDTH = 96

function resolveSafeRatio(aspectRatio: number | undefined): number {
  return typeof aspectRatio === 'number' && Number.isFinite(aspectRatio) && aspectRatio > 0
    ? aspectRatio
    : 16 / 9
}

function fitMonitorDimensions(
  maxW: number,
  maxH: number,
  ratio: number,
  preserveDefaultMinWidth: boolean
): { monitorWidth: number; monitorHeight: number } {
  const fitted = fitAspectBox({ maxWidth: maxW, maxHeight: maxH, ratio })
  if (ratio < 1) {
    return { monitorWidth: fitted.width, monitorHeight: fitted.height }
  }

  const safeMaxW = Number.isFinite(maxW) ? Math.max(1, Math.floor(maxW)) : 1
  const safeMaxH = Number.isFinite(maxH) ? Math.max(1, Math.floor(maxH)) : 1
  const canHonorMinWidth =
    preserveDefaultMinWidth || Math.round(MIN_MONITOR_WIDTH / ratio) <= safeMaxH
  if (
    canHonorMinWidth &&
    fitted.width < MIN_MONITOR_WIDTH &&
    (preserveDefaultMinWidth || MIN_MONITOR_WIDTH <= safeMaxW)
  ) {
    return {
      monitorWidth: MIN_MONITOR_WIDTH,
      monitorHeight: Math.round(MIN_MONITOR_WIDTH / ratio)
    }
  }

  return { monitorWidth: fitted.width, monitorHeight: fitted.height }
}

/**
 * Computes responsive monitor dimensions and stacked vs. side-by-side
 * arrangement for the Preview and Live monitors inside OutputPreview.
 */
export function computeOutputMonitorLayout({
  width,
  height,
  hasExtraPreviewHeader = false,
  singleMonitor = false,
  aspectRatio
}: OutputMonitorLayoutInput): OutputMonitorLayout | null {
  if (width < 2 || height < 2) return null

  const ratio = resolveSafeRatio(aspectRatio)
  const preserveDefaultMinWidth = aspectRatio === undefined
  const extraHeaderH = hasExtraPreviewHeader ? 24 : 0

  if (singleMonitor) {
    const availW = Math.max(0, width - 24)
    const availH = Math.max(0, height - 24 - 24 - extraHeaderH)
    return {
      mode: 'stacked',
      ...fitMonitorDimensions(availW, availH, ratio, preserveDefaultMinWidth)
    }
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

  return { mode, ...fitMonitorDimensions(maxW, maxH, ratio, preserveDefaultMinWidth) }
}
