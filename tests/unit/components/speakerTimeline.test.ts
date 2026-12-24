import {
  speakerLookup,
  speakerColourRuns,
  type TimelineSpeakerSegment
} from '../../../src/renderer/src/components/archive/speakerTimeline'

function span(id: string, startSeconds: number, endSeconds: number): TimelineSpeakerSegment {
  return Object.freeze({ automaticVoiceId: id, startSeconds, endSeconds, label: id, color: 'blue' })
}
const left = span('A', 1, 12)
const mid = span('B', 12, 12.5)
const right = span('A', 12.5, 23)
const panel = Object.freeze([left, mid, right])
it('groups subpixel interruptions at service scale only, keeping raw times and trailing silence', () => {
  expect(speakerColourRuns(panel, 300, 600)).toEqual([span('A', 1, 23)])
  expect(speakerColourRuns(panel, 300, 1200)).toEqual(panel)
  expect(speakerColourRuns(panel, 30, 600)).toEqual(panel)
  expect(speakerColourRuns(panel, 300, 0)).toEqual(panel)
  expect(panel[1]).toEqual(mid)
})
it('clips to actual audio and combines adjacent same-speaker spans without filling silence', () => {
  expect(
    speakerColourRuns(
      [span('A', -1, 2), span('A', 2, 5), span('A', 6, 11), span('A', NaN, 20)],
      10,
      300
    )
  ).toEqual([span('A', 0, 5), span('A', 6, 10)])
})
it('keeps gaps, edits, group speech, distinct identities and significant turns visible', () => {
  for (const turns of [
    [{ ...left, automaticVoiceId: undefined }, mid, right],
    [left, { ...mid, automaticVoiceId: undefined }, right],
    [left, mid, { ...right, automaticVoiceId: undefined }],
    [left, mid, { ...right, automaticVoiceId: 'other' }],
    [left, mid, { ...right, label: 'Reviewer' }],
    [left, span('B', 12.2, 12.5), right],
    [left, span('B', 11.9, 12.5), right],
    [left, span('B', 12, 14), span('A', 14, 30)],
    [span('A', 11, 12), mid, right],
    [left, mid, span('A', 12.5, 13), span('B', 13, 13.2), span('A', 13.2, 20)]
  ])
    expect(speakerColourRuns(turns, 7200, 400)).toEqual(turns)
})

it('keeps unsmoothed labels at boundaries, in gaps, and on legacy overlapping turns', () => {
  const read = speakerLookup(panel)
  expect([0, 1, 12, 12.499, 12.5, 23, 300].map(read)).toEqual(['', 'A', 'B', 'B', 'A', '', ''])
  expect(speakerLookup([left, span('B', 11, 15)])(11.9)).toBe('A')
})

it('groups repeated interruptions using original flanks without cascading', () => {
  expect(speakerColourRuns([...panel, span('B', 23, 23.5), span('A', 23.5, 35)], 300, 450)).toEqual(
    [span('A', 1, 35)]
  )
})
