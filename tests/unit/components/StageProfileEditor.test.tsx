/**
 * @jest-environment jsdom
 */
import { createEvent, fireEvent, render, screen } from '@testing-library/react'
import { StageProfileEditor } from '../../../src/renderer/src/components/stageProfileEditor/StageProfileEditor'
import { createLegacyStageConfidenceProfile } from '../../../src/shared/stageProfiles'

const baseProfile = createLegacyStageConfidenceProfile()
const customProfile = {
  ...baseProfile,
  id: 'custom-stage-1',
  name: 'Custom Stage',
  isBuiltIn: false,
  widgets: [
    { ...baseProfile.widgets[0]!, id: 'w-a', x: 10, y: 10, w: 30, h: 30, zIndex: 1, visible: true },
    { ...baseProfile.widgets[1]!, id: 'w-b', x: 60, y: 60, w: 30, h: 30, zIndex: 2, visible: true }
  ]
}

function dispatchPointer(
  node: Element,
  type: 'pointerDown' | 'pointerUp',
  clientX: number,
  clientY: number,
  extras: { shiftKey?: boolean } = {}
): void {
  const event = createEvent[type](node, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
    buttons: type === 'pointerUp' ? 0 : 1
  })
  Object.defineProperties(event, {
    clientX: { get: () => clientX },
    clientY: { get: () => clientY },
    pointerId: { get: () => 1 },
    shiftKey: { get: () => Boolean(extras.shiftKey) }
  })
  fireEvent(node, event)
}

jest.mock('../../../src/renderer/src/hooks/useStageProfiles', () => ({
  useStageProfiles: () => ({
    profiles: [customProfile],
    activeProfileId: customProfile.id,
    saveProfile: jest.fn().mockResolvedValue(undefined),
    duplicate: jest.fn().mockResolvedValue(null),
    resetBuiltin: jest.fn().mockResolvedValue(null),
    removeCustom: jest.fn().mockResolvedValue(undefined),
    setActive: jest.fn().mockResolvedValue(undefined),
    exportJson: jest.fn().mockReturnValue('{}'),
    importJson: jest.fn().mockResolvedValue({ ok: false, error: 'unused' })
  })
}))

jest.mock('../../../src/renderer/src/stores/entitlementStore', () => ({
  useCapabilityDecision: () => ({ allowed: true, lockMessage: '' })
}))

describe('StageProfileEditor (InteractiveBoxCanvas integration)', () => {
  beforeAll(() => {
    if (!Element.prototype.setPointerCapture) {
      Element.prototype.setPointerCapture = jest.fn()
    }
    if (!Element.prototype.releasePointerCapture) {
      Element.prototype.releasePointerCapture = jest.fn()
    }
  })

  it('renders widgets inside InteractiveBoxCanvas and supports selecting & multi-selecting widgets', () => {
    render(<StageProfileEditor isOpen onClose={jest.fn()} initialProfileId={customProfile.id} />)
    const canvas = screen.getByTestId('stage-profile-editor-canvas')
    Object.defineProperty(canvas, 'getBoundingClientRect', {
      value: () => ({
        left: 0,
        top: 0,
        width: 640,
        height: 360,
        right: 640,
        bottom: 360,
        x: 0,
        y: 0,
        toJSON: () => ({})
      })
    })

    const w0 = customProfile.widgets[0]!
    const w1 = customProfile.widgets[1]!
    const box0 = canvas.querySelector(`[data-stage-widget-id="${w0.id}"]`) as HTMLElement
    const box1 = canvas.querySelector(`[data-stage-widget-id="${w1.id}"]`) as HTMLElement
    expect(box0).toBeTruthy()
    expect(box1).toBeTruthy()

    const px0 = ((w0.x + w0.w / 2) / 100) * 640
    const py0 = ((w0.y + w0.h / 2) / 100) * 360
    dispatchPointer(canvas, 'pointerDown', px0, py0)
    dispatchPointer(canvas, 'pointerUp', px0, py0)
    expect(box0.getAttribute('aria-selected')).toBe('true')

    const px1 = ((w1.x + w1.w / 2) / 100) * 640
    const py1 = ((w1.y + w1.h / 2) / 100) * 360
    dispatchPointer(canvas, 'pointerDown', px1, py1, { shiftKey: true })
    dispatchPointer(canvas, 'pointerUp', px1, py1, { shiftKey: true })

    // Both widgets remain selected (multi-selection does not collapse)
    expect(box0.getAttribute('aria-selected')).toBe('true')
    expect(box1.getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('button', { name: 'Align left' }).hasAttribute('disabled')).toBe(false)
  })
})
