import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NewProjectDialog } from '../../src/renderer/src/components/workspace/dialogs/NewProjectDialog'
import type { ServiceTemplate } from '../../src/shared/types'

const templates: ServiceTemplate[] = [
  { id: 'blank', name: 'Blank', description: 'Empty agenda.', items: [] },
  { id: 'full', name: 'Full Church Service', description: 'Standard liturgy.', items: [] }
]

const baseProps = {
  isOpen: true,
  onClose: jest.fn(),
  name: '',
  path: '',
  error: '',
  templateId: 'blank',
  templates,
  onNameChange: jest.fn(),
  onTemplateChange: jest.fn(),
  onBrowseDirectory: jest.fn(),
  onCreate: jest.fn()
}

describe('NewProjectDialog', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('renders the create title and selected template', () => {
    render(<NewProjectDialog {...baseProps} />)
    expect(screen.getByRole('heading', { name: 'Create New Worship Project' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Order of service template' })).toHaveTextContent(
      /Blank/
    )
  })

  it('shows the selected template name when the template id changes', () => {
    const { rerender } = render(<NewProjectDialog {...baseProps} />)
    rerender(<NewProjectDialog {...baseProps} templateId="full" />)
    expect(screen.getByRole('combobox', { name: 'Order of service template' })).toHaveTextContent(
      /Full Church Service/
    )
  })

  it('fires create, close, and browse callbacks', async () => {
    const user = userEvent.setup()
    render(<NewProjectDialog {...baseProps} />)
    await user.click(screen.getByRole('button', { name: 'Create Project' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Browse...' }))
    expect(baseProps.onCreate).toHaveBeenCalledTimes(1)
    expect(baseProps.onClose).toHaveBeenCalledTimes(1)
    expect(baseProps.onBrowseDirectory).toHaveBeenCalledTimes(1)
  })

  it('shows an error string', () => {
    render(<NewProjectDialog {...baseProps} error="Project name is required" />)
    expect(screen.getByText('Project name is required')).toBeInTheDocument()
  })

  it('displays pre-populated default directory and allows creating without browsing', async () => {
    const user = userEvent.setup()
    const onCreate = jest.fn()
    const defaultDir = 'C:/Users/Operator/Documents/VersAI'
    render(
      <NewProjectDialog
        {...baseProps}
        name="Sunday Service"
        path={defaultDir}
        onCreate={onCreate}
      />
    )
    expect(screen.getByDisplayValue(defaultDir)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Create Project' }))
    expect(onCreate).toHaveBeenCalledTimes(1)
    expect(baseProps.onBrowseDirectory).not.toHaveBeenCalled()
  })
})
