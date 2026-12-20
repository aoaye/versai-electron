import { useEffect, useState } from 'react'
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
      {frame.notice && (
        <div
          dir="auto"
          className="absolute bottom-[5%] left-[5%] w-[90%] z-30 bg-black/90 text-white text-center p-[1%] text-[4cqw] leading-tight break-words"
        >
          {frame.notice}
        </div>
      )}
    </>
  )
}
