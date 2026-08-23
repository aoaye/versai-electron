import { render, screen } from '@testing-library/react'
import { AlignmentStatusChip } from '../../../src/renderer/src/components/workspace/AlignmentStatusChip'

describe('AlignmentStatusChip', () => {
  it('renders nothing for aligned status', () => {
    const { container } = render(<AlignmentStatusChip status="aligned" />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows operator-facing label for degraded statuses', () => {
    render(<AlignmentStatusChip status="omitted" />)
    expect(screen.getByTestId('alignment-status-chip')).toHaveAttribute('data-status', 'omitted')
    expect(screen.getByText('Secondary omitted')).toBeInTheDocument()
  })
})
