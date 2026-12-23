import { memo, useEffect, useState } from 'react'
import type { NoticeDraft, PublishedNotice } from '../../../../shared/production'

export const NoticeBanner = memo(function NoticeBanner({
  notice
}: {
  notice: NoticeDraft
}): React.JSX.Element {
  const { size, contrast, position, text } = notice
  // Leave room for 120 wide glyphs even on a wide, shallow output.
  const scale = size === 'large' ? 'min(4.5cqw,8cqh)' : 'min(3.5cqw,6.2cqh)'
  return (
    <div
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
