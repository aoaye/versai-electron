import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApplyTemplateDialog } from '../../src/renderer/src/components/workspace/dialogs/ApplyTemplateDialog'
import type { ServiceTemplate } from '../../src/shared/types'

const templates: ServiceTemplate[] = [
  { id: 'blank', name: 'Blank', description: 'Empty agenda.', items: [] },
  {
    id: 'full',
    name: 'Full Church Service',
    description: 'Standard liturgy.',
    items: [{ title: 'Welcome', type: 'other', slides: ['Hi'] }]
  }
]

describe('ApplyTemplateDialog', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('lists templates and applies after confirm', async () => {
    const user = userEvent.setup()
    const onSelectTemplate = jest.fn()
    jest.spyOn(window, 'confirm').mockReturnValue(true)
    render(
      <ApplyTemplateDialog
        isOpen
        onClose={jest.fn()}
        templates={templates}
        onSelectTemplate={onSelectTemplate}
      />
    )
    expect(screen.getByText('Blank')).toBeInTheDocument()
    await user.click(screen.getByText('Full Church Service'))
    expect(onSelectTemplate).toHaveBeenCalledWith('full')
  })

  it('does not apply when confirm is cancelled', async () => {
    const user = userEvent.setup()
    const onSelectTemplate = jest.fn()
    jest.spyOn(window, 'confirm').mockReturnValue(false)
    render(
      <ApplyTemplateDialog
        isOpen
        onClose={jest.fn()}
        templates={templates}
        onSelectTemplate={onSelectTemplate}
      />
    )
    await user.click(screen.getByText('Blank'))
    expect(onSelectTemplate).not.toHaveBeenCalled()
  })
})
