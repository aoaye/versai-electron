import { fireEvent, render, screen } from '@testing-library/react'
import { ServiceFlow } from '../../../src/renderer/src/components/workspace/ServiceFlow'

describe('ServiceFlow external OS file drop (CLN-19)', () => {
  afterEach(() => {
    delete (window as unknown as { api?: unknown }).api
  })

  it('shows drop overlay and forwards resolved file paths on OS file drop', () => {
    const onDropFiles = jest.fn()
    const f1 = new File(['video'], 'intro.mp4')
    const f2 = new File(['deck'], 'sermon.pptx')
    ;(window as unknown as { api: unknown }).api = {
      fs: {
        getPathForFile: (f: File) => `/dropped/${f.name}`
      }
    }

    render(
      <ServiceFlow
        items={[]}
        activeId=""
        liveId=""
        onSelect={jest.fn()}
        onDropFiles={onDropFiles}
      />
    )

    const flow = screen.getByTestId('service-flow')
    fireEvent.dragOver(flow, {
      dataTransfer: { types: ['Files'], files: [f1, f2] }
    })
    expect(screen.getByTestId('service-flow-drop-overlay')).toBeInTheDocument()

    fireEvent.drop(flow, {
      dataTransfer: { types: ['Files'], files: [f1, f2] }
    })
    expect(screen.queryByTestId('service-flow-drop-overlay')).not.toBeInTheDocument()
    expect(onDropFiles).toHaveBeenCalledWith(['/dropped/intro.mp4', '/dropped/sermon.pptx'])
  })

  it('ignores non-file drags (e.g., internal dnd-kit / text drags)', () => {
    const onDropFiles = jest.fn()
    const onDropUnresolved = jest.fn()

    render(
      <ServiceFlow
        items={[]}
        activeId=""
        liveId=""
        onSelect={jest.fn()}
        onDropFiles={onDropFiles}
        onDropUnresolved={onDropUnresolved}
      />
    )

    const flow = screen.getByTestId('service-flow')
    fireEvent.dragOver(flow, {
      dataTransfer: { types: ['text/plain'], files: [] }
    })
    expect(screen.queryByTestId('service-flow-drop-overlay')).not.toBeInTheDocument()

    fireEvent.drop(flow, {
      dataTransfer: { types: ['text/plain'], files: [] }
    })
    expect(onDropFiles).not.toHaveBeenCalled()
    expect(onDropUnresolved).not.toHaveBeenCalled()
  })
})
