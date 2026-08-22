import { isAutomationEnabled } from '../../../src/shared/liveSuggestions/automation'

describe('automation level gate', () => {
  it('defaults to suggestions only', () => {
    expect(isAutomationEnabled(undefined, 'suggestions')).toBe(true)
    expect(isAutomationEnabled('suggestions_only', 'suggestions')).toBe(true)
  })

  it('blocks higher automation capabilities in v1', () => {
    expect(isAutomationEnabled('auto_display_scripture', 'auto_display_scripture')).toBe(false)
    expect(isAutomationEnabled('fully_automatic', 'fully_automatic')).toBe(false)
    expect(isAutomationEnabled('auto_select_slides', 'auto_select_slides')).toBe(false)
  })
})
