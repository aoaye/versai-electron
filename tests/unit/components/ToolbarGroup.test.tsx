import { render, screen } from '@testing-library/react'
import { Button, ToolbarGroup } from '../../../src/renderer/src/components/ui'

describe('ToolbarGroup (UI-22)', () => {
  it('renders grouped buttons with hairline dividers when divided is true', () => {
    const { container } = render(
      <ToolbarGroup divided aria-label="Style actions">
        <Button size="xs" variant="ghost">
          New Song
        </Button>
        <Button size="xs" variant="ghost">
          Import Song
        </Button>
      </ToolbarGroup>
    )

    expect(screen.getByRole('group', { name: 'Style actions' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Style actions' }).className).toContain(
      '[&>button]:rounded-pill'
    )
    expect(screen.getByRole('button', { name: 'New Song' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import Song' })).toBeInTheDocument()
    expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(1)
  })
})
