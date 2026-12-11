/** @jest-environment jsdom */
import React from 'react'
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
