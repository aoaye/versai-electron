import {
  advance,
  clockTarget,
  elapsed,
  runningOrder,
  printRows
} from '../../../src/shared/runningOrder'
import { projectItemsToPlanSnapshot } from '../../../src/renderer/src/serviceUnderstanding/planSnapshotFromProject'
const items = [
  {
    id: 'one',
    title: 'Prayer',
    type: 'other' as const,
    notes: 'Private',
    timing: { minutes: 3, owner: 'Pat', start: '23:59' }
  },
  { id: 'two', type: 'song' as const, title: 'Song', timing: { minutes: 1, start: '00:05' } }
]
test('rolls midnight forward, including gaps', () => {
  const now = new Date(2026, 1, 1, 23, 58).getTime()
  expect(clockTarget('00:05', now) - now).toBe(420000)
  expect(runningOrder(items, now)[1].end - now).toBe(480000)
})
test('held timers exclude the pause and loops accumulate elapsed time', () => {
  const held = { index: 1, since: null, actual: [55000], elapsed: 5000, extra: 60000 }
  expect(elapsed(held, 90000)).toBe(5000)
  expect(advance(held, 2, true, 90000)).toEqual({
    ...held,
    index: 0,
    extra: 0,
    elapsed: 0,
    actual: [55000, 5000]
  })
  expect(advance({ ...held, since: 80000 }, 2, false, 90000)).toMatchObject({
    index: 2,
    since: null,
    actual: [55000, 15000]
  })
})
test('public copies omit owners and notes, archived duration uses microseconds', () => {
  expect(printRows(items, false)[0]).toEqual(['23:59', 'Prayer', '3 min'])
  expect(printRows(items, true)[0]).toContain('Private')
  expect(projectItemsToPlanSnapshot(items).items[0].plannedDurationServiceUs).toBe(180000000)
})
