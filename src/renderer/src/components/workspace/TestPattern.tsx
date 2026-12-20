import { useEffect, useState } from 'react'
export function TestPattern({ role, until }: { role: string; until: number }): React.JSX.Element {
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    const timer = setTimeout(() => tick(Date.now()), Math.max(0, until - Date.now()) + 10)
    return () => clearTimeout(timer)
  }, [until])
  return (
    <div className="relative w-screen h-screen bg-black">
      {now < until && (
        <>
          <div className="flex h-full">
            {['white', 'yellow', 'cyan', 'lime', 'magenta', 'red', 'blue'].map((background) => (
              <div key={background} className="flex-1" style={{ background }} />
            ))}
          </div>
          <div className="absolute inset-[5%] border-4 border-black flex items-center justify-center">
            <div className="rounded-full size-[60vmin] bg-black text-white text-[6vmin] flex items-center justify-center">
              {role} test
            </div>
          </div>
        </>
      )}
    </div>
  )
}
