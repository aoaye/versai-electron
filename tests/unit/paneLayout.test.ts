import {
  persistPaneSize,
  restorePaneIfCollapsedAway,
  shouldApplyPersistedSize,
  syncPersistedCollapse,
  syncPersistedPane
} from '../../src/renderer/src/components/ui/paneLayout'
import type { PanelImperativeHandle } from 'react-resizable-panels'

describe('persistPaneSize', () => {
  it('marks a pane collapsed at or below the collapse floor', () => {
    const onPaneChange = jest.fn()
    persistPaneSize(0.4, onPaneChange)
    expect(onPaneChange).toHaveBeenCalledWith({ collapsed: true })
  })

  it('persists rounded percentages when the pane is still open', () => {
    const onPaneChange = jest.fn()
    persistPaneSize(31.6, onPaneChange)
    expect(onPaneChange).toHaveBeenCalledWith({ collapsed: false, sizePct: 32 })
  })

  it('clamps persisted sizes to the shared max', () => {
    const onPaneChange = jest.fn()
    persistPaneSize(88, onPaneChange)
    expect(onPaneChange).toHaveBeenCalledWith({ collapsed: false, sizePct: 60 })
  })

  it('ignores missing callbacks and non-finite sizes', () => {
    expect(() => persistPaneSize(20)).not.toThrow()
    const onPaneChange = jest.fn()
    persistPaneSize(Number.NaN, onPaneChange)
    expect(onPaneChange).not.toHaveBeenCalled()
  })
})

describe('shouldApplyPersistedSize', () => {
  it('applies restored sizes that differ by at least one percent', () => {
    expect(shouldApplyPersistedSize(26, 40)).toBe(true)
    expect(shouldApplyPersistedSize(40.2, 40)).toBe(false)
  })
})

describe('syncPersistedPane', () => {
  function createPanel(): PanelImperativeHandle & {
    collapse: jest.Mock
    expand: jest.Mock
    resize: jest.Mock
    isCollapsed: jest.Mock
    getSize: jest.Mock
  } {
    return {
      collapse: jest.fn(),
      expand: jest.fn(),
      resize: jest.fn(),
      isCollapsed: jest.fn(() => false),
      getSize: jest.fn(() => ({ asPercentage: 26, inPixels: 320 }))
    }
  }

  it('resizes an expanded pane when persisted size differs from the live layout', () => {
    const panel = createPanel()
    syncPersistedPane(panel, false, 40)
    expect(panel.resize).toHaveBeenCalledWith('40%')
  })

  it('forces resize when percentage already matches but the pane is zero pixels', () => {
    const panel = createPanel()
    panel.getSize.mockReturnValue({ asPercentage: 26, inPixels: 0 })
    syncPersistedPane(panel, false, 26)
    expect(panel.resize).toHaveBeenCalledWith('26%')
  })

  it('collapses without resizing', () => {
    const panel = createPanel()
    syncPersistedPane(panel, true, 40)
    expect(panel.collapse).toHaveBeenCalled()
    expect(panel.resize).not.toHaveBeenCalled()
  })

  it('expands then resizes when restoring an open pane from a collapsed live state', () => {
    const panel = createPanel()
    panel.isCollapsed.mockReturnValue(true)
    panel.getSize.mockReturnValue({ asPercentage: 1, inPixels: 0 })
    syncPersistedPane(panel, false, 28)
    expect(panel.expand).toHaveBeenCalled()
    expect(panel.resize).toHaveBeenCalledWith('28%')
  })
})

describe('syncPersistedCollapse', () => {
  it('retries collapse without resizing', () => {
    const panel = {
      collapse: jest.fn(),
      expand: jest.fn(),
      resize: jest.fn(),
      isCollapsed: jest.fn(() => false),
      getSize: jest.fn(() => ({ asPercentage: 26, inPixels: 320 }))
    }
    syncPersistedCollapse(panel, true)
    expect(panel.collapse).toHaveBeenCalled()
    expect(panel.resize).not.toHaveBeenCalled()
  })
})

describe('restorePaneIfCollapsedAway', () => {
  it('expands and resizes when the library auto-collapsed an open pane', () => {
    const panel = {
      collapse: jest.fn(),
      expand: jest.fn(),
      resize: jest.fn(),
      isCollapsed: jest.fn(() => true),
      getSize: jest.fn(() => ({ asPercentage: 0, inPixels: 0 }))
    }
    restorePaneIfCollapsedAway(panel, false, 26)
    expect(panel.expand).toHaveBeenCalled()
    expect(panel.resize).toHaveBeenCalledWith('26%')
  })

  it('restores a zero-pixel expanded pane to the persisted size', () => {
    const panel = {
      collapse: jest.fn(),
      expand: jest.fn(),
      resize: jest.fn(),
      isCollapsed: jest.fn(() => false),
      getSize: jest.fn(() => ({ asPercentage: 0, inPixels: 0 }))
    }
    restorePaneIfCollapsedAway(panel, false, 26)
    expect(panel.resize).toHaveBeenCalledWith('26%')
  })

  it('forces resize when percentage already matches but pixels are zero', () => {
    const panel = {
      collapse: jest.fn(),
      expand: jest.fn(),
      resize: jest.fn(),
      isCollapsed: jest.fn(() => false),
      getSize: jest.fn(() => ({ asPercentage: 26, inPixels: 0 }))
    }
    restorePaneIfCollapsedAway(panel, false, 26)
    expect(panel.resize).toHaveBeenCalledWith('26%')
  })

  it('does not expand a pane the user collapsed', () => {
    const panel = {
      collapse: jest.fn(),
      expand: jest.fn(),
      resize: jest.fn(),
      isCollapsed: jest.fn(() => false),
      getSize: jest.fn(() => ({ asPercentage: 0, inPixels: 0 }))
    }
    restorePaneIfCollapsedAway(panel, true, 26)
    expect(panel.collapse).toHaveBeenCalled()
    expect(panel.expand).not.toHaveBeenCalled()
    expect(panel.resize).not.toHaveBeenCalled()
  })

  it('does not resize an already-visible expanded pane', () => {
    const panel = {
      collapse: jest.fn(),
      expand: jest.fn(),
      resize: jest.fn(),
      isCollapsed: jest.fn(() => false),
      getSize: jest.fn(() => ({ asPercentage: 26, inPixels: 320 }))
    }
    restorePaneIfCollapsedAway(panel, false, 26)
    expect(panel.expand).not.toHaveBeenCalled()
    expect(panel.resize).not.toHaveBeenCalled()
  })
})
