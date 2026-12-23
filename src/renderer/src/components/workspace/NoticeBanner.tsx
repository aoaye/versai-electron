import { memo, useEffect, useState, useRef, useLayoutEffect } from 'react'
import type { NoticeDraft, PublishedNotice } from '../../../../shared/production'

export const NoticeBanner = memo(function NoticeBanner({
  notice
}: {
  notice: NoticeDraft
}): React.JSX.Element {
  const { size, contrast, position, text } = notice
  const ref = useRef<HTMLDivElement>(null)
  // Word boundaries can force more lines than the same number of unbroken glyphs.
  const scale = size === 'large' ? 'min(4.5cqw,8cqh)' : 'min(3.5cqw,6.2cqh)'
  useLayoutEffect(() => {
    const banner = ref.current
    const host = banner?.parentElement
    if (!banner || !host) return
    function fit(): void {
      if (!banner || !host || !host.clientWidth || !host.clientHeight) return
      const limit = host.getBoundingClientRect().height * 0.9 - 1
      banner.style.fontSize = scale
      const fits = (): boolean =>
        banner.getBoundingClientRect().height <= limit && banner.scrollWidth <= banner.clientWidth
      if (fits()) return
      let high = parseFloat(getComputedStyle(banner).fontSize)
      let low = 1
      for (let step = 0; step < 8; step++) {
        const mid = (high + low) / 2
        banner.style.fontSize = mid + 'px'
        if (fits()) low = mid
        else high = mid
      }
      banner.style.fontSize = low + 'px'
    }
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(fit)
    observer.observe(host)
    document.fonts?.addEventListener('loadingdone', fit)
    return () => {
      observer.disconnect()
      document.fonts?.removeEventListener('loadingdone', fit)
    }
  }, [text, scale])
  return (
    <div
      ref={ref}
      dir="auto"
      data-notice-banner
      className={
        'absolute left-[5%] w-[90%] z-30 text-center font-semibold leading-tight [overflow-wrap:anywhere] ' +
        (position === 'top' ? 'top-[5%] ' : 'bottom-[5%] ') +
        (contrast === 'dark' ? 'bg-black text-white' : 'bg-white text-black')
      }
      style={{ fontSize: scale, padding: 'min(1.2cqw,2cqh)' }}
    >
      {text}
    </div>
  )
})

export function TimedBanner({ notice }: { notice: PublishedNotice }): React.JSX.Element | null {
  const [expired, setExpired] = useState(() => notice.expiresAt <= Date.now())
  useEffect(() => {
    const timer = setTimeout(() => setExpired(true), Math.max(0, notice.expiresAt - Date.now()))
    return () => clearTimeout(timer)
  }, [notice.expiresAt])
  return expired ? null : <NoticeBanner notice={notice} />
}
