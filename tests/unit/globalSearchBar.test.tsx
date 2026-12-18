import React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { GlobalSearchBar } from '../../src/renderer/src/components/workspace/GlobalSearchBar'

describe('GlobalSearchBar', () => {
  it('renders a search button when collapsed and focuses the existing input on click', async () => {
    const user = userEvent.setup()
    const inputRef = React.createRef<HTMLInputElement>()
    render(
      <GlobalSearchBar
        inputRef={inputRef}
        query=""
        onQueryChange={jest.fn()}
        onSearch={jest.fn().mockResolvedValue([])}
        onSelectResult={jest.fn()}
        collapsed
      />
    )

    expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Search' }))
    await waitFor(() => {
      expect(inputRef.current).toHaveFocus()
    })
  })

  it('uses compact placeholder and renders readable shortcut hint legend with results', async () => {
    const user = userEvent.setup()
    render(
      <GlobalSearchBar
        query="grace"
        onQueryChange={jest.fn()}
        onSearch={jest.fn().mockResolvedValue([
          {
            id: 'song-1',
            type: 'song',
            title: 'Amazing Grace',
            subtitle: 'Hymn'
          }
        ])}
        onSelectResult={jest.fn()}
        debounceMs={0}
      />
    )

    const input = screen.getByPlaceholderText('Search workspace…')
    expect(input).toBeInTheDocument()
    expect(screen.getByText('Ctrl+K')).toBeInTheDocument()
    await user.click(input)

    const legend = await screen.findByText(/Enter preview/)
    expect(legend.className).toContain('text-[10px]')
    expect(legend.className).toContain('text-text-secondary')
  })

  it('shows filter prefix hints in the dropdown when focused with an empty query', async () => {
    const user = userEvent.setup()
    render(
      <GlobalSearchBar
        query=""
        onQueryChange={jest.fn()}
        onSearch={jest.fn().mockResolvedValue([])}
        onSelectResult={jest.fn()}
      />
    )

    await user.click(screen.getByPlaceholderText('Search workspace…'))
    expect(screen.getByRole('button', { name: 'song:' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'media:' })).toBeInTheDocument()
  })
})

it('cannot take the previous result live while a new query is pending', async () => {
  const user = userEvent.setup()
  const onResultAction = jest.fn()
  const props = {
    onSelectResult: jest.fn(),
    onQueryChange: jest.fn(),
    onResultAction,
    debounceMs: 0,
    onSearch: jest
      .fn()
      .mockResolvedValueOnce([
        { id: 'first', type: 'song', title: 'Previous result', subtitle: 'Song', score: 90 }
      ])
      .mockImplementation(() => new Promise(() => {}))
  }
  const { rerender } = render(<GlobalSearchBar query="previous" {...props} />)
  await user.click(screen.getByLabelText('Search workspace'))
  expect(await screen.findByText('Previous result')).toBeVisible()
  rerender(<GlobalSearchBar query="replacement" {...props} />)
  expect(screen.queryByText('Previous result')).not.toBeInTheDocument()
  await user.keyboard('{Shift>}{Enter}{/Shift}')
  expect(onResultAction).not.toHaveBeenCalled()
})
