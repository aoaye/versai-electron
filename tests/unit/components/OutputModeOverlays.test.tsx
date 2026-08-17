/**
 * @jest-environment jsdom
 */
import React from 'react'
import { render, screen } from '@testing-library/react'
import { OutputModeOverlays } from '../../../src/renderer/src/components/workspace/OutputModeOverlays'

jest.mock('framer-motion', () => ({
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  motion: {
    div: ({ children, className }: React.PropsWithChildren<{ className?: string }>) => (
      <div className={className}>{children}</div>
    )
  }
}))

describe('OutputModeOverlays', () => {
  it('renders logo overlay when logo-only and not blackout', () => {
    render(<OutputModeOverlays isBlackout={false} isLogoOnly logoSrc="/logo.png" animate={false} />)
    expect(screen.getByAltText('Logo')).toHaveAttribute('src', '/logo.png')
  })

  it('renders blackout overlay above logo', () => {
    const { container } = render(
      <OutputModeOverlays isBlackout isLogoOnly logoSrc="/logo.png" animate={false} />
    )
    const blackout = container.querySelector('.z-20.bg-black')
    expect(blackout).toBeTruthy()
    expect(screen.queryByAltText('Logo')).toBeNull()
  })
})
