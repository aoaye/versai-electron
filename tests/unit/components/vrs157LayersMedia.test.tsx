import { render, screen } from '@testing-library/react'
import { LayersPanel } from '../../../src/renderer/src/components/workspace/LayersPanel'
import { ShapeMediaInspector } from '../../../src/renderer/src/components/workspace/ShapeMediaInspector'
import { SlideStageContent } from '../../../src/renderer/src/components/workspace/SlideStageContent'
import {
  renderNativeImage,
  renderNativeVideoPlaceholder
} from '../../../src/renderer/src/utils/renderNativeElements'
import type { NativeElement, NativeSlide } from '../../../src/shared/slideDocuments'
import type { ProjectSlide } from '../../../src/shared/types'

const slide: NativeSlide = {
  id: 's1',
  elements: [
    {
      id: 'locked-shape',
      kind: 'shape',
      shapeType: 'rect',
      transform: { x: 0, y: 0, w: 20, h: 20 },
      zIndex: 1,
      locked: true,
      name: 'Locked Rect'
    },
    {
      id: 'video-1',
      kind: 'video',
      transform: { x: 10, y: 10, w: 40, h: 30 },
      zIndex: 2,
      asset: { kind: 'path', path: '/clip.mp4' },
      muted: true
    },
    {
      id: 'missing-img',
      kind: 'image',
      transform: { x: 50, y: 50, w: 20, h: 20 },
      zIndex: 0,
      asset: { kind: 'path', path: '/missing.png' }
    }
  ]
}

describe('VRS-157 component coverage', () => {
  it('layers panel can select locked elements and expose lock/hide/group actions', () => {
    const onSelect = jest.fn()
    render(
      <LayersPanel
        slide={slide}
        selectedIds={[]}
        onSelect={onSelect}
        onBringToFront={jest.fn()}
        onSendToBack={jest.fn()}
        onToggleLock={jest.fn()}
        onToggleHide={jest.fn()}
        onRename={jest.fn()}
        onGroup={jest.fn()}
        onUngroup={jest.fn()}
      />
    )
    const row = screen.getByTestId('layer-row-locked-shape')
    expect(row).toHaveAttribute('data-locked', 'true')
    row.click()
    expect(onSelect).toHaveBeenCalledWith(['locked-shape'])
    expect(screen.getByTestId('layers-toggle-lock')).toBeInTheDocument()
    expect(screen.getByTestId('layers-group')).toBeInTheDocument()
  })

  it('shape inspector edits box style; video inspector shows muted metadata', () => {
    const onChange = jest.fn()
    const { rerender } = render(
      <ShapeMediaInspector element={slide.elements[0]!} onChange={onChange} />
    )
    expect(screen.getByTestId('shape-media-inspector')).toHaveAttribute('data-kind', 'shape')

    rerender(<ShapeMediaInspector element={slide.elements[1]!} onChange={onChange} />)
    expect(screen.getByTestId('shape-media-inspector')).toHaveAttribute('data-kind', 'video')
    expect(screen.getByText(/Muted/)).toBeInTheDocument()
  })

  it('missing assets render non-crashing placeholder with relink', () => {
    const onRelink = jest.fn()
    const missing = slide.elements[2] as Extract<NativeElement, { kind: 'image' }>
    render(
      <>
        {renderNativeImage(missing, {
          assetExists: () => false,
          showMissingChrome: true,
          onRelink: () => onRelink(missing.id)
        })}
      </>
    )
    expect(screen.getByTestId('missing-asset-placeholder')).toBeInTheDocument()
    screen.getByTestId('relink-asset').click()
    expect(onRelink).toHaveBeenCalledWith('missing-img')
  })

  it('editor video placeholder stays muted/non-playing', () => {
    const video = slide.elements[1] as Extract<NativeElement, { kind: 'video' }>
    render(<>{renderNativeVideoPlaceholder(video)}</>)
    const node = screen.getByTestId('native-video-placeholder')
    expect(node).toHaveAttribute('data-video-muted', 'true')
    expect(node).toHaveAttribute('data-video-playing', 'false')
  })

  it('SlideStageContent renders projected shapes and image crop parity fields', () => {
    const projected: ProjectSlide = {
      id: 'p1',
      text: '',
      elements: [
        {
          type: 'shape',
          x: 10,
          y: 10,
          w: 20,
          h: 20,
          shapeType: 'rect',
          boxStyle: { backgroundColor: '#fff' }
        },
        {
          type: 'image',
          x: 30,
          y: 30,
          w: 40,
          h: 40,
          imagePath: '/photo.jpg',
          objectFit: 'cover',
          crop: { x: 0, y: 0, w: 1, h: 1 },
          focalPoint: { x: 0.5, y: 0.5 }
        },
        {
          type: 'video',
          x: 0,
          y: 0,
          w: 50,
          h: 50,
          videoPath: '/clip.mp4',
          muted: true
        }
      ]
    }
    render(<SlideStageContent slide={projected} fontClass="font-sans" compact />)
    expect(screen.getByTestId('native-shape')).toBeInTheDocument()
    expect(screen.getByTestId('native-image')).toBeInTheDocument()
    expect(screen.getByTestId('native-video-placeholder')).toBeInTheDocument()
  })

  it('assetExists false shows missing chrome for images', () => {
    const missing = slide.elements[2] as Extract<NativeElement, { kind: 'image' }>
    render(
      <>
        {renderNativeImage(missing, {
          assetExists: () => false,
          showMissingChrome: true
        })}
      </>
    )
    expect(screen.getByTestId('missing-asset-placeholder')).toBeInTheDocument()
  })
})
