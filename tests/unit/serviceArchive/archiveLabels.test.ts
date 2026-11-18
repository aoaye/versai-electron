import { computeArchiveDatePresetRange } from '../../../src/renderer/src/components/archive/labels'

describe('computeArchiveDatePresetRange', () => {
  it('computes 7-day range across month boundary in local calendar dates', () => {
    const date = new Date(2026, 2, 3, 14, 30, 0) // Mar 3, 2026
    expect(computeArchiveDatePresetRange('7d', date)).toEqual({
      dateFrom: '2026-02-25',
      dateTo: '2026-03-03'
    })
  })

  it('computes 7-day range across year boundary', () => {
    const date = new Date(2026, 0, 2, 10, 0, 0) // Jan 2, 2026
    expect(computeArchiveDatePresetRange('7d', date)).toEqual({
      dateFrom: '2025-12-27',
      dateTo: '2026-01-02'
    })
  })

  it('computes this-month range from the 1st of the month', () => {
    const date = new Date(2026, 10, 18, 9, 0, 0) // Nov 18, 2026
    expect(computeArchiveDatePresetRange('month', date)).toEqual({
      dateFrom: '2026-11-01',
      dateTo: '2026-11-18'
    })
  })
})
