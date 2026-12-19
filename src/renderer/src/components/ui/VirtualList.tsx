/* eslint-disable react-refresh/only-export-components */
import React from 'react'
import {
  List,
  Grid,
  useListRef,
  type DynamicRowHeight,
  type ListImperativeAPI,
  type RowComponentProps,
  type CellComponentProps
} from 'react-window'

const DEFAULT_OVERSCAN = 6

export interface VirtualListProps<T extends object> {
  rowCount: number
  rowHeight: number | DynamicRowHeight | ((index: number, rowProps: T) => number)
  rowProps: T
  rowComponent: (props: RowComponentProps<T>) => React.ReactElement | null
  className?: string
  style?: React.CSSProperties
  overscanCount?: number
  defaultHeight?: number
  listRef?: React.Ref<ListImperativeAPI>
  onRowsRendered?: (
    visibleRows: { startIndex: number; stopIndex: number },
    allRows: { startIndex: number; stopIndex: number }
  ) => void
  children?: React.ReactNode
}

/**
 * Thin wrapper around react-window List for vertical virtualization.
 * Fill height/width via `style` or parent flex (`className="h-full w-full"`).
 */
export function VirtualList<T extends object>({
  rowCount,
  rowHeight,
  rowProps,
  rowComponent,
  className,
  style,
  overscanCount = DEFAULT_OVERSCAN,
  defaultHeight = 320,
  listRef,
  onRowsRendered,
  children
}: VirtualListProps<T>): React.ReactElement {
  return (
    <List
      rowCount={rowCount}
      rowHeight={rowHeight}
      // react-window forbids certain keys on rowProps; callers control the shape.
      rowProps={rowProps as never}
      rowComponent={rowComponent as never}
      className={className}
      style={{ height: '100%', width: '100%', ...style }}
      overscanCount={overscanCount}
      defaultHeight={defaultHeight}
      listRef={listRef}
      onRowsRendered={onRowsRendered}
    >
      {children}
    </List>
  )
}

export interface VirtualGridProps<T extends object> {
  columnCount: number
  rowCount: number
  columnWidth: number
  rowHeight: number
  cellProps: T
  cellComponent: (props: CellComponentProps<T>) => React.ReactElement | null
  className?: string
  style?: React.CSSProperties
  overscanCount?: number
  defaultHeight?: number
  defaultWidth?: number
}

/**
 * Thin wrapper around react-window Grid for fixed-size card layouts.
 * Callers compute columnCount from measured width and map (row, col) → item index.
 */
export function VirtualGrid<T extends object>({
  columnCount,
  rowCount,
  columnWidth,
  rowHeight,
  cellProps,
  cellComponent,
  className,
  style,
  overscanCount = 2,
  defaultHeight = 320,
  defaultWidth = 400
}: VirtualGridProps<T>): React.ReactElement {
  return (
    <Grid
      cellComponent={cellComponent as never}
      cellProps={cellProps as never}
      columnCount={Math.max(1, columnCount)}
      columnWidth={columnWidth}
      rowCount={Math.max(1, rowCount)}
      rowHeight={rowHeight}
      className={className}
      style={{ height: '100%', width: '100%', ...style }}
      overscanCount={overscanCount}
      defaultHeight={defaultHeight}
      defaultWidth={defaultWidth}
    />
  )
}

/** Derive grid dimensions for a fixed card size + gap. */
export function getVirtualGridLayout(
  itemCount: number,
  containerWidth: number,
  columnWidth: number,
  gap = 12
): { columnCount: number; rowCount: number; cellStride: number } {
  const stride = columnWidth + gap
  const columnCount = Math.max(
    1,
    containerWidth > 0 ? Math.floor((containerWidth + gap) / stride) : 1
  )
  const rowCount = Math.max(1, Math.ceil(itemCount / columnCount) || 1)
  return { columnCount, rowCount, cellStride: stride }
}

export type { RowComponentProps, CellComponentProps, ListImperativeAPI }
export { useListRef }
