/**
 * @jest-environment jsdom
 */
import { act, render, screen } from '@testing-library/react'
import { LiveDiagnosticsPanel } from '../../../src/renderer/src/components/suggestions/LiveDiagnosticsPanel'
import { useLiveSuggestionStore } from '../../../src/renderer/src/stores/liveSuggestionStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'

describe('LiveDiagnosticsPanel', () => {
  beforeEach(() => {
    useSettingsStore.setState({
      liveSuggestionDiagnosticsEnabled: true,
      audioCaptureEnabled: true
    })
    act(() => {
      useLiveSuggestionStore.setState({
        diagnostics: {
          schemaVersion: 2,
          atMs: Date.now(),
          lastTrigger: {
            id: 't1',
            queryText: 'for God so loved',
            atMs: Date.now(),
            reason: 'pause',
            window: { committedLength: 10, provisionalLength: 0, estimatedPauseMs: 400 }
          },
          triggers: [
            {
              id: 't1',
              queryText: 'for God so loved',
              atMs: Date.now(),
              reason: 'pause',
              window: { committedLength: 10, provisionalLength: 0, estimatedPauseMs: 400 }
            }
          ],
          lastSearchMs: Date.now(),
          lastCandidateCount: 2,
          tracker: {
            cards: [],
            trackerByRef: {
              'JHN.3.16': {
                smoothedScore: 0.08,
                visible: true,
                rank: 1,
                promotedAtMs: Date.now(),
                lastSeenMs: Date.now()
              }
            }
          },
          retrievalPartialSemantic: false,
          semanticOutcome: 'included',
          audio: {
            droppedFrames: 3,
            queueLength: 4,
            queueCapacity: 100,
            levelRms: 0.05,
            consumerPaused: false
          },
          vad: {
            enabled: true,
            inSpeech: false,
            audioTimeMs: 500,
            recentEvents: [
              { type: 'speechEnd', audioTimeMs: 480, wallTimeMs: 1, backend: 'energy' }
            ]
          },
          transcription: {
            lastHypothesis: {
              text: 'for God so',
              kind: 'partial',
              audioTimeMs: 0,
              wallTimeMs: 0,
              backendId: 'moonshine'
            },
            displayCommitted: 'for God',
            displayProvisional: 'so',
            retrievalCommitted: 'for God'
          },
          lastFusion: {
            rrfK: 60,
            referenceHits: [],
            lexicalHits: [{ source: 'lexical', canonicalVerseId: 'JHN.3.16', rank: 1 }],
            semanticHits: [],
            fused: [
              {
                canonicalVerseId: 'JHN.3.16',
                fusedScore: 0.016,
                sources: ['lexical'],
                contributions: [{ source: 'lexical', rank: 1, rrfContribution: 0.016 }]
              }
            ]
          },
          lastCandidates: []
        }
      })
    })
  })

  it('renders pipeline sections when diagnostics are enabled', () => {
    render(<LiveDiagnosticsPanel />)
    expect(screen.getByTestId('live-diagnostics-panel')).toBeInTheDocument()
    expect(screen.getByTestId('live-diagnostics-dropped-frames')).toHaveTextContent('3')
    expect(screen.getByTestId('live-diagnostics-vad-in-speech')).toHaveTextContent('no')
    expect(screen.getByTestId('live-diagnostics-raw-hypothesis')).toHaveTextContent('for God so')
    expect(screen.getByTestId('live-diagnostics-committed')).toHaveTextContent('for God')
    expect(screen.getByTestId('live-diagnostics-fusion')).toHaveTextContent('JHN.3.16')
  })

  it('renders nothing when diagnostics toggle is off', () => {
    useSettingsStore.setState({ liveSuggestionDiagnosticsEnabled: false })
    render(<LiveDiagnosticsPanel />)
    expect(screen.queryByTestId('live-diagnostics-panel')).not.toBeInTheDocument()
  })
})
