import { render, screen } from '@testing-library/react'
import {
  BOTTOM_PANEL_HEIGHT_PX,
  LEFT_PANEL_WIDTH_PX,
  RIGHT_PANEL_WIDTH_PX,
  WorkspaceLayout
} from '../../src/renderer/src/components/ui/WorkspaceLayout'

describe('WorkspaceLayout', () => {
  it('keeps expanded panel sizes and toggle offsets at the documented 320/300/260', () => {
    const { container } = render(
      <div style={{ width: 1200, height: 800 }}>
        <WorkspaceLayout
          left={<div>left</div>}
          topCenter={<div>preview</div>}
          bottomCenter={<div>editor</div>}
          bottom={<div>browser</div>}
        />
      </div>
    )

    const leftToggle = screen.getByLabelText('Collapse left panel')
    const rightToggle = screen.getByLabelText('Collapse right panel')
    expect(leftToggle.style.left).toBe(`${LEFT_PANEL_WIDTH_PX}px`)
    expect(rightToggle.style.right).toBe(`${RIGHT_PANEL_WIDTH_PX}px`)

    const leftPanel = leftToggle.previousElementSibling as HTMLElement
    const rightColumn = container.querySelector('.border-l') as HTMLElement
    const bottomPanel = container.querySelector('.border-t') as HTMLElement
    expect(leftPanel.className).toContain('shrink-0')
    expect(rightColumn.className).toContain('shrink-0')
    expect(bottomPanel.className).toContain('shrink-0')
    expect(leftPanel.style.width).toBe(`${LEFT_PANEL_WIDTH_PX}px`)
    expect(rightColumn.style.width).toBe(`${RIGHT_PANEL_WIDTH_PX}px`)
    expect(bottomPanel.style.height).toBe(`${BOTTOM_PANEL_HEIGHT_PX}px`)
  })

  it('parks collapse toggles at 0 when panels are collapsed', () => {
    render(
      <WorkspaceLayout
        left={<div>left</div>}
        topCenter={<div>preview</div>}
        bottomCenter={<div>editor</div>}
        bottom={<div>browser</div>}
        leftCollapsed
        topCenterCollapsed
        bottomCollapsed
      />
    )
    expect(screen.getByLabelText('Expand left panel').style.left).toBe('0px')
    expect(screen.getByLabelText('Expand right panel').style.right).toBe('0px')
  })
})
