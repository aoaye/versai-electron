import { render, screen, fireEvent } from '@testing-library/react'
import {
  SettingsSegmentedField,
  SettingsFieldLabel,
  SettingsGroup,
  SettingsRow,
  SettingsSectionChrome,
  SettingsToggleRow
} from '../../../src/renderer/src/components/settings/sections/SettingsSectionChrome'

describe('SettingsSectionChrome primitives (UI-27)', () => {
  it('names the compact field and preserves selection and disabled choices', () => {
    const change = jest.fn()
    render(
      <SettingsSegmentedField
        label="Columns"
        items={[
          { id: 'one', label: 'One' },
          { id: 'two', label: 'Two' },
          { id: 'three', label: 'Three', disabled: true }
        ]}
        value="one"
        onChange={change}
      />
    )
    expect(screen.getByRole('radiogroup', { name: 'Columns' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'One' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('radio', { name: 'Three' }))
    expect(change).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('radio', { name: 'Two' }))
    expect(change).toHaveBeenCalledWith('two')
  })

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

  it('places help beside fields by default and supports an explicit right rail', () => {
    const { container } = render(
      <>
        <SettingsFieldLabel align="right" label="Right Rail Label" tooltip="Right tooltip" />
        <SettingsFieldLabel label="Inline Label" tooltip="Inline tooltip" />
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
