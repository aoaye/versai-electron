import React from 'react'
import { render } from '@testing-library/react'
import {
  VirtualList,
  type RowComponentProps
} from '../../../src/renderer/src/components/ui/VirtualList'

const PSALM_ROW_COUNT = 2400

function PsalmRow({
  index,
  style,
  mounted
}: RowComponentProps<{ mounted: Set<number> }>): React.ReactElement {
  mounted.add(index)
  return (
    <div style={style} data-testid="virtual-row">
      {index}
    </div>
  )
}

describe('VirtualList', () => {
  it('mounts only rows near the viewport for a Psalms-sized list', () => {
    const mounted = new Set<number>()
    render(
      <div style={{ height: 400, width: 320 }}>
        <VirtualList
          rowCount={PSALM_ROW_COUNT}
          rowHeight={56}
          defaultHeight={400}
          overscanCount={6}
          rowProps={{ mounted }}
          rowComponent={PsalmRow}
        />
      </div>
    )

    const mountedCount = document.querySelectorAll('[data-testid="virtual-row"]').length
    expect(mountedCount).toBeGreaterThan(0)
    expect(mountedCount).toBeLessThan(80)
    expect(mounted.size).toBe(mountedCount)
    expect(mountedCount).toBeLessThan(PSALM_ROW_COUNT)
  })
})
