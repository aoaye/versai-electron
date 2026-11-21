import { useState, type ReactElement } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SearchInput } from '../../../src/renderer/src/components/ui'

function SearchHarness({ shortcut }: { shortcut?: string }): ReactElement {
  const [value, setValue] = useState('')
  return (
    <SearchInput
      value={value}
      onChange={setValue}
      shortcut={shortcut}
      placeholder="Search songs, scriptures, media"
    />
  )
}

describe('SearchInput (UI-22)', () => {
  it('renders shortcut badge, shows clear button when non-empty, and returns focus on clear', async () => {
    const user = userEvent.setup()
    render(<SearchHarness shortcut="Ctrl+K" />)

    const input = screen.getByRole('textbox', { name: 'Search' })
    expect(screen.getByText('Ctrl+K')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clear search' })).not.toBeInTheDocument()

    await user.type(input, 'grace')
    expect(input).toHaveValue('grace')

    const clearBtn = screen.getByRole('button', { name: 'Clear search' })
    await user.click(clearBtn)
    expect(input).toHaveValue('')
    expect(input).toHaveFocus()
  })
})
