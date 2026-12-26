/**
 * @jest-environment jsdom
 */
import {
  browserStageValues,
  rememberBrowserStage,
  clearBrowserStage
} from '../../src/main/localControl/browserStage'
import { StageProfileCompositor } from '../../src/renderer/src/components/stage/StageProfileCompositor'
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

  it.each([
    [75, '01:15'],
    [0, '00:00'],
    [-15, '+00:15']
  ] as const)('keeps %i seconds on confidence displays only', (seconds, formatted) => {
    const current = {
      ...snapshot,
      isTimerActive: true,
      countdownTimeLeft: seconds,
      liveOutputText: 'Meet at 9:30'
    }
    const audience = buildAudiencePayload(current)
    const stream = {
      ...buildStreamPayload(current),
      defaultTransition: 'fade' as const,
      defaultTransitionDuration: 300
    }
    for (const payload of [audience, stream]) {
      for (const compact of [false, true]) {
        const view = render(<LiveRenderer payload={payload} compact={compact} />)
        expect(view.container.textContent).toContain('Meet at 9:30')
        expect(view.container.textContent?.replace('Meet at 9:30', '')).not.toMatch(/\d+:\d+/)
        view.unmount()
      }
    }
    const stage = buildStagePayload(current)
    const confidence = render(
      <StageProfileCompositor
        profile={stage.stageProfile}
        widgetData={stage.widgetData}
        template={stage.template}
        liveOutputText="Meet at 9:30"
        activeLiveSlide={stage.activeLiveSlide}
      />
    )
    expect(confidence.container.textContent).toContain(formatted)
    try {
      rememberBrowserStage(stage)
      expect(browserStageValues().timer).toBe(seconds)
      rememberBrowserStage(buildStagePayload(snapshot))
      expect(browserStageValues().timer).toBeNull()
    } finally {
      clearBrowserStage()
    }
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
