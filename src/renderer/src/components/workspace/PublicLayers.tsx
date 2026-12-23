import { useEffect, useState } from 'react'
import { TimedBanner } from './NoticeBanner'
import type { Layers } from '../../../../shared/production'
export function PublicLayers(): React.JSX.Element {
  const [frame, set] = useState<Layers>({})
  useEffect(() => {
    let expiry: ReturnType<typeof setTimeout>
    const off = window.api.production?.listen((data) => {
      clearTimeout(expiry)
      set(data)
      expiry = setTimeout(() => set({}), 1500)
    })
    return () => {
      clearTimeout(expiry)
      off?.()
    }
  }, [])
  return (
    <>
      {frame.image && (
        <img
          alt=""
          className={
            frame.inset
              ? 'absolute right-[4%] top-[4%] w-[28%] z-20'
              : 'absolute inset-0 w-full h-full object-contain bg-black z-[5]'
          }
          src={frame.image}
        />
      )}
      {frame.notice && <TimedBanner key={frame.notice.expiresAt} notice={frame.notice} />}
    </>
  )
}
