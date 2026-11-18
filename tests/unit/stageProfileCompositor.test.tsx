/**
 * @jest-environment jsdom
 */
import { render, screen } from '@testing-library/react'
import { StageProfileCompositor } from '../../src/renderer/src/components/stage/StageProfileCompositor'
import { createLegacyStageConfidenceProfile } from '../../src/shared/stageProfiles'
import { BUILTIN_DISPLAY_TEMPLATES, BUILTIN_TEMPLATE_IDS } from '../../src/shared/displayTemplates'

jest.mock('../../src/renderer/src/components/workspace/SlideStageContent', () => ({
  SlideStageContent: ({ text }: { text?: string }): React.JSX.Element => (
    <div data-testid="slide-stage-content">{text}</div>
  )
}))

jest.mock('../../src/renderer/src/utils/outputRenderGuards', () => ({
  shouldRenderSlideContent: (): boolean => true,
  getSlideStageContentProps: (args: {
    liveOutputText?: string
    activeLiveSlide?: { text?: string }
  }) => ({
    text: args.liveOutputText || args.activeLiveSlide?.text || ''
  })
}))

describe('StageProfileCompositor', () => {
  const template =
    BUILTIN_DISPLAY_TEMPLATES.find((t) => t.id === BUILTIN_TEMPLATE_IDS.stageConfidence) ??
    BUILTIN_DISPLAY_TEMPLATES[0]!

  it('renders live wall clock and hides empty countdown by default', () => {
    const profile = createLegacyStageConfidenceProfile()
    const clock = profile.widgets.find((w) => w.type === 'wall_clock')!
    const countdown = profile.widgets.find((w) => w.type === 'countdown')!
    render(
      <StageProfileCompositor
        profile={profile}
        widgetData={{
          [clock.id]: { status: 'live', value: '12:00' },
          [countdown.id]: { status: 'empty' }
        }}
        template={template}
        liveOutputText="Hello"
        activeLiveSlide={{ id: '1', text: 'Hello' }}
      />
    )
    expect(screen.getByText('12:00')).toBeTruthy()
    expect(screen.queryByText('01:00')).toBeNull()
    expect(
      screen.getByTestId('stage-profile-compositor').getAttribute('data-stage-profile-id')
    ).toBe('builtin:stage-confidence')
  })

  it('shows placeholder when emptyPolicy is placeholder', () => {
    const profile = createLegacyStageConfidenceProfile()
    const nextLike = {
      ...profile,
      widgets: [
        {
          ...profile.widgets[0]!,
          type: 'next_slide' as const,
          emptyPolicy: 'placeholder' as const,
          emptyLabel: 'End of deck'
        }
      ]
    }
    render(
      <StageProfileCompositor
        profile={nextLike}
        widgetData={{ [nextLike.widgets[0]!.id]: { status: 'empty' } }}
      />
    )
    expect(screen.getByText('End of deck')).toBeTruthy()
  })

  it('shows degraded value when degradationPolicy is show_degraded', () => {
    const profile = createLegacyStageConfidenceProfile()
    const widget = {
      ...profile.widgets[0]!,
      type: 'operator_message' as const,
      degradationPolicy: 'show_degraded' as const,
      emptyLabel: '—'
    }
    render(
      <StageProfileCompositor
        profile={{ ...profile, widgets: [widget] }}
        widgetData={{ [widget.id]: { status: 'degraded', value: 'Stale msg', reason: 'offline' } }}
      />
    )
    expect(screen.getByText('Stale msg')).toBeTruthy()
  })

  it('renders musician chord rows with suggestion kind chrome', () => {
    const profile = createLegacyStageConfidenceProfile()
    const widget = {
      ...profile.widgets[0]!,
      type: 'chords' as const,
      emptyPolicy: 'placeholder' as const,
      degradationPolicy: 'show_degraded' as const,
      emptyLabel: 'No chords'
    }
    render(
      <StageProfileCompositor
        profile={{ ...profile, widgets: [widget] }}
        widgetData={{
          [widget.id]: {
            status: 'live',
            value: {
              contentMode: 'both',
              banner: null,
              rows: [
                {
                  lineId: 'l1',
                  occurrenceId: 'o1',
                  sectionLabel: 'Verse',
                  lyricText: 'Amazing grace',
                  chords: [
                    {
                      chordId: 'c1',
                      rendered: 'G',
                      startOffset: 0,
                      endOffset: 7,
                      unsupported: false
                    }
                  ],
                  kind: 'current',
                  instrumentalOnly: false
                },
                {
                  lineId: 'l2',
                  occurrenceId: 'o2',
                  sectionLabel: 'Chorus',
                  lyricText: 'Sing',
                  chords: [],
                  kind: 'suggestion',
                  instrumentalOnly: false
                }
              ]
            }
          }
        }}
      />
    )
    expect(screen.getByTestId('musician-chord-widget')).toBeTruthy()
    expect(screen.getByText(/Amazing grace/)).toBeTruthy()
    expect(screen.getByText(/suggestion/i)).toBeTruthy()
  })

  it('shrinks widget fontSize using real widget box geometry when overflow is shrink', () => {
    const profile = createLegacyStageConfidenceProfile()
    const baseWidget = profile.widgets.find(
      (w) => w.type !== 'current_slide' && w.type !== 'chords'
    )!
    const widget = {
      ...baseWidget,
      visible: true,
      w: 20,
      h: 10,
      overflow: 'shrink' as const,
      textStyle: { fontSize: 64, lineHeight: 1.2 }
    }
    const longText =
      'Amazing grace how sweet the sound that saved a wretch like me I once was lost but now am found was blind but now I see'
    render(
      <StageProfileCompositor
        profile={{ ...profile, widgets: [widget] }}
        widgetData={{
          [widget.id]: { status: 'live', value: longText }
        }}
      />
    )
    const textEl = screen.getByText(longText)
    const px = Number.parseFloat(textEl.style.fontSize)
    expect(Number.isFinite(px)).toBe(true)
    expect(px).toBeLessThan(64)
  })
})
