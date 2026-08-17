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
})
