/**
 * Smoke: a real renderer component mounts under the jsdom project.
 */
import { render, screen } from '@testing-library/react'
import { Button } from '../../src/renderer/src/components/ui/Button'

describe('Button (jsdom smoke)', () => {
  it('renders a real src/renderer component', () => {
    render(<Button>Go Live</Button>)
    expect(screen.getByRole('button', { name: 'Go Live' })).toBeInTheDocument()
  })
})
