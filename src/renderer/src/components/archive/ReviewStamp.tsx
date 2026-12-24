import type { ReviewClock } from '../../../../shared/serviceReview/dualClock'
import { formatElapsedMs } from '../../../../shared/timeFormat'

export function ReviewStamp({
  clock,
  us
}: {
  clock?: ReviewClock
  us: number | null
}): React.ReactElement {
  if (us == null) return <>—</>
  const time = clock?.resolve(us)
  return (
    <span title={time && time.source + ' ' + time.absolute}>
      {formatElapsedMs(time?.relativeMs ?? us / 1000, { padMinutes: true })}
      {time && time.absolute !== '—' && (
        <span aria-hidden="true" className="block text-[10px] font-normal text-text-muted">
          {time.absolute}
        </span>
      )}
    </span>
  )
}
