/** @jest-environment jsdom */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { PrepareLyricsDialog } from '../../../src/renderer/src/components/workspace/PrepareLyricsDialog'
import { buildPersistedStructureFromLyrics } from '../../../src/shared/songModel/buildFromLyrics'

it('starts a new draft using a title-only web selection without requesting a recording', async () => {
  const searchLyricWeb = jest.fn().mockResolvedValue({
    text: 'Morning light\nSing again',
    page: 'https://example.org/song',
    title: 'Morning song'
  })
  const recordingLyrics = jest.fn()
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: { searchLyricWeb, recordingLyrics }
  })
  render(
    <PrepareLyricsDialog
      title="Morning song"
      structure={buildPersistedStructureFromLyrics({ songId: 's', lyrics: '' })}
      onApply={jest.fn()}
      onClose={jest.fn()}
    />
  )
  fireEvent.click(screen.getByText('Find lyrics by song name'))
  fireEvent.click(screen.getByRole('button', { name: 'Search the web' }))
  await waitFor(() =>
    expect((screen.getByLabelText('Lyric draft') as HTMLTextAreaElement).value).toBe(
      'Morning light\nSing again'
    )
  )
  expect(searchLyricWeb).toHaveBeenCalledWith('Morning song', '')
  expect(recordingLyrics).not.toHaveBeenCalled()
  expect(screen.getByText('https://example.org/song')).toBeTruthy()
})

it('stops reading a recording without replacing the draft if a late result arrives', async () => {
  let finish!: (value: unknown) => void
  const recordingLyrics = jest.fn().mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  const cancelRecordingLyrics = jest.fn()
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: { recordingLyrics, cancelRecordingLyrics }
  })
  render(
    <PrepareLyricsDialog
      title="Morning song"
      structure={buildPersistedStructureFromLyrics({ songId: 's', lyrics: 'Before' })}
      onApply={jest.fn()}
      onClose={jest.fn()}
    />
  )
  const draft = screen.getByLabelText('Lyric draft') as HTMLTextAreaElement
  const before = draft.value
  fireEvent.click(screen.getByText('Choose file'))
  fireEvent.click(await screen.findByText('Stop reading'))
  expect(cancelRecordingLyrics).toHaveBeenCalledWith(recordingLyrics.mock.calls[0][0].id)
  finish({ cues: [{ lines: ['After'] }] })
  await waitFor(() => expect(screen.queryByText('Stop reading')).toBeNull())
  expect(draft.value).toBe(before)
})
