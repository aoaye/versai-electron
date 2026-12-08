import { render, screen } from '@testing-library/react'
import {
  SettingsFieldLabel,
  SettingsGroup,
  SettingsRow,
  SettingsSectionChrome,
  SettingsToggleRow
} from '../../../src/renderer/src/components/settings/sections/SettingsSectionChrome'

describe('SettingsSectionChrome primitives (UI-27)', () => {
  it('hides SettingsGroup when visible is false and renders children when visible', () => {
    render(
      <SettingsSectionChrome title="Test Section" description="Section description">
        <SettingsGroup visible={false}>
          <SettingsRow id="hidden-row" visible={true}>
            <span>Hidden Group Content</span>
          </SettingsRow>
        </SettingsGroup>
        <SettingsGroup visible={true}>
          <SettingsRow id="shown-row" visible={true}>
            <span>Visible Group Content</span>
          </SettingsRow>
        </SettingsGroup>
      </SettingsSectionChrome>
    )

    expect(screen.queryByText('Hidden Group Content')).toBeNull()
    expect(screen.getByText('Visible Group Content')).toBeInTheDocument()
  })

  it('defaults SettingsFieldLabel align="right" to full width and align="inline" to inline-flex', () => {
    const { container } = render(
      <>
        <SettingsFieldLabel label="Right Rail Label" tooltip="Right tooltip" />
        <SettingsFieldLabel label="Inline Label" align="inline" tooltip="Inline tooltip" />
      </>
    )

    const wrappers = container.querySelectorAll('div')
    expect(wrappers[0].className).toContain('w-full')
    expect(wrappers[0].className).toContain('justify-between')
    expect(wrappers[1].className).toContain('inline-flex')
    expect(wrappers[1].className).not.toContain('w-full')
  })

  it('renders SettingsToggleRow with info tooltip and accessible switch', () => {
    const onCheckedChange = jest.fn()
    render(
      <SettingsToggleRow
        id="sample-toggle"
        visible={true}
        htmlFor="sample-toggle-input"
        label="Sample Toggle"
        tooltip="Helpful explanation"
        checked={true}
        onCheckedChange={onCheckedChange}
        testId="sample-toggle-input"
      />
    )

    expect(screen.getByRole('button', { name: 'Sample Toggle information' })).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Sample Toggle' })).toHaveAttribute(
      'aria-checked',
      'true'
    )
  })
})
