/**
 * @jest-environment jsdom
 */
import { render } from '@testing-library/react'
import {
  buildAudiencePayload,
  buildStagePayload,
  buildStreamPayload,
  type OutputSnapshot
} from '../../src/renderer/src/utils/outputPayloads'
import { SlideStageContent } from '../../src/renderer/src/components/workspace/SlideStageContent'
import { LiveRenderer } from '../../src/renderer/src/components/workspace/LiveRenderer'
import { getSlideStageContentProps } from '../../src/renderer/src/utils/outputRenderGuards'

jest.mock('framer-motion', () => ({
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  motion: {
    div: ({ children, className }: React.PropsWithChildren<{ className?: string }>) => (
      <div className={className}>{children}</div>
    )
  }
}))

jest.mock('../../src/renderer/src/components/workspace/NeatGradientBg', () => ({
  NeatGradientBg: () => null
}))

jest.mock('../../src/renderer/src/stores/mediaStore', () => ({
  useMediaStore: { getState: () => ({ mediaList: [], recentUploads: [] }) }
}))

jest.mock('../../src/renderer/src/stores/serviceFlowStore', () => ({
  useServiceFlowStore: { getState: () => ({ items: [] }) }
}))

const snapshot: OutputSnapshot = {
  isBlackout: false,
  isLogoOnly: false,
  isClear: false,
  liveOutputText: '',
  liveSlideId: 'slide-1',
  liveSlides: [{ id: 'slide-1', text: 'Welcome everyone', layout: 'text-only' }],
  isTimerActive: false,
  countdownTimeLeft: 0,
  defaultTransition: 'fade',
  defaultTransitionDuration: 300,
  defaultPresentationFont: 'sans',
  currentTime: new Date('2026-08-17T12:00:00.000Z'),
  outputs: {
    audience: { id: 'audience', backgroundMode: 'theme' },
    stage: { id: 'stage', backgroundMode: 'black' },
    stream: { id: 'stream', backgroundMode: 'black' }
  }
}

function renderSlideText(props: ReturnType<typeof getSlideStageContentProps>): string {
  const { container } = render(<SlideStageContent {...props} />)
  return container.textContent ?? ''
}

describe('output rendering parity', () => {
  it('audience, stage, and stream payloads map to the same slide text via shared props helper', () => {
    const audience = buildAudiencePayload(snapshot)
    const stage = buildStagePayload(snapshot)
    const stream = buildStreamPayload({ ...snapshot, liveOutputText: 'Welcome everyone' })

    const audienceText = renderSlideText(getSlideStageContentProps(audience))
    const stageText = renderSlideText(getSlideStageContentProps(stage))
    const streamText = renderSlideText(getSlideStageContentProps(stream))

    expect(audienceText).toContain('Welcome everyone')
    expect(stageText).toContain('Welcome everyone')
    expect(streamText).toContain('Welcome everyone')
  })

  it('LiveRenderer renders the same slide text as SlideStageContent for the audience payload', () => {
    const audience = buildAudiencePayload(snapshot)
    const direct = renderSlideText(getSlideStageContentProps({ ...audience, compact: true }))

    const { container } = render(<LiveRenderer payload={audience} compact />)
    expect(container.textContent).toContain('Welcome everyone')
    expect(container.textContent).toContain(direct.trim())
  })

  it('stage payload carries a resolved display template and stage profile', () => {
    const stage = buildStagePayload(snapshot)
    expect(stage.template).toBeDefined()
    expect(stage.template.regions.some((r) => r.role === 'body')).toBe(true)
    expect(stage.profile).not.toHaveProperty('layout')
    expect(stage.stageProfile.id).toBe('builtin:stage-confidence')
    expect(stage.widgetData).toBeDefined()
  })
})
