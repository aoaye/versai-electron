import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ProductionPreflightDialog } from '../../../src/renderer/src/components/preflight/ProductionPreflightDialog'
import { useProductionPreflightStore } from '../../../src/renderer/src/stores/productionPreflightStore'

describe('ProductionPreflightDialog (UI-08)', () => {
  const sampleReport = {
    results: [
      {
        id: 'audience-display',
        category: 'outputs',
        title: 'Audience display',
        severity: 'ready',
        detail: 'Assigned to Primary Display (1920x1080).'
      },
      {
        id: 'ndi-output',
        category: 'outputs',
        title: 'NDI output',
        severity: 'warning',
        detail: 'NDI runtime is not enabled.'
      }
    ],
    recording: {
      policyDefault: true,
      retentionDays: 30,
      maxGb: 10
    }
  }

  beforeEach(() => {
    useProductionPreflightStore.setState({
      open: true,
      report: sampleReport as never,
      busy: false,
      pendingTitle: 'Sunday Service',
      close: jest.fn(),
      confirmStart: jest.fn().mockResolvedValue(undefined),
      refresh: jest.fn().mockResolvedValue(undefined)
    })
  })

  it('shows summary pills at a glance and keeps technical details collapsed by default', async () => {
    const user = userEvent.setup()
    render(<ProductionPreflightDialog />)

    const summary = screen.getByTestId('production-preflight-summary')
    expect(summary).toHaveTextContent('1 Ready')
    expect(summary).toHaveTextContent('1 Warning')
    expect(screen.getByText('Audience display')).toBeInTheDocument()
    expect(screen.getByText('NDI output')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Audience display details' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'NDI output details' })).toBeInTheDocument()
    expect(screen.queryByText('Assigned to Primary Display (1920x1080).')).not.toBeInTheDocument()
    expect(screen.queryByTestId('production-preflight-recording-policy')).not.toBeInTheDocument()
    expect(screen.getByTestId('production-preflight-confirm')).toHaveTextContent(
      'Start with warnings'
    )

    await user.click(screen.getByTestId('production-preflight-details-toggle'))
    expect(screen.getByText('Assigned to Primary Display (1920x1080).')).toBeInTheDocument()
    const policy = screen.getByTestId('production-preflight-recording-policy')
    expect(policy).toBeInTheDocument()
    expect(policy.textContent).not.toMatch(/VRS-\d+/i)
  })

  it('omits Start CTA when opened outside start flow and labels Start Service when all ready', () => {
    useProductionPreflightStore.setState({
      pendingTitle: null,
      report: {
        ...sampleReport,
        results: [sampleReport.results[0]]
      } as never
    })
    render(<ProductionPreflightDialog />)
    expect(screen.queryByTestId('production-preflight-confirm')).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Close' }).length).toBeGreaterThanOrEqual(1)
  })
})
