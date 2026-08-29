/**
 * @jest-environment jsdom
 */
import { render, screen } from '@testing-library/react'
import { ServiceFlow } from '../../../src/renderer/src/components/workspace/ServiceFlow'

describe('ServiceFlow collapse', () => {
  const base = {
    items: [] as const,
    activeId: '',
    liveId: '',
    onSelect: jest.fn()
  }

  it('keeps the Agenda header and hides the empty list when collapsed', () => {
    render(<ServiceFlow {...base} collapsed />)
    expect(screen.getByText('Agenda')).toBeInTheDocument()
    expect(screen.queryByText('No items in service')).not.toBeInTheDocument()
  })

  it('shows the empty list when expanded', () => {
    render(<ServiceFlow {...base} />)
    expect(screen.getByText('No items in service')).toBeInTheDocument()
  })
})
