import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { OperatorHelp } from '../../src/renderer/src/help/OperatorHelp'
import { isHelpAction, searchManual } from '../../src/renderer/src/help/operatorManual'

it('ranks a task above the current context and rejects out-of-catalog actions', () => {
  expect(searchManual('where can I import my ChordPro file?', 'scriptures')[0].id).toBe(
    'import-song'
  )
  expect(searchManual('', 'scriptures')[0].id).toBe('scriptures')
  expect(searchManual('webgl backgrounds', '')[0].id).toBe('motion-backgrounds')
  expect(searchManual('display templates', '')[0].id).toBe('display-templates')
  expect(searchManual('deck themes', '')[0].id).toBe('deck-themes')
  expect(searchManual('zzzz', 'songs')).toEqual([])
  expect(searchManual('', '').every((topic) => isHelpAction(topic.action))).toBe(true)
  expect(searchManual('webcam', '')[0].action).toBe('camera')
  expect(searchManual('public notice', '')[0].action).toBe('notices')
  expect(isHelpAction('go-live')).toBe(false)
})

it('dictates into an editable question and only navigates after explicit search and selection', async () => {
  const user = userEvent.setup()
  const navigate = jest.fn()
  const stop = jest.fn()
  const dictate = jest.fn().mockResolvedValue('import a song')
  Object.assign(window, { api: { help: { dictate, cancel: jest.fn() } } })
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: jest.fn().mockResolvedValue({ getTracks: () => [{ stop }] }) }
  })
  let port: { onmessage?: (event: unknown) => void } = {}
  Object.assign(window, {
    AudioContext: class {
      state = 'running'
      audioWorklet = { addModule: async () => {} }
      createMediaStreamSource = (): { connect: () => void } => ({ connect: () => {} })
      resume = async (): Promise<void> => {}
      close = async (): Promise<void> => {
        this.state = 'closed'
      }
    },
    AudioWorkletNode: class {
      port = (port = {})
      disconnect = (): void => {}
    }
  })
  Object.defineProperty(window.crypto, 'randomUUID', {
    configurable: true,
    value: () => 'help-question'
  })
  render(<OperatorHelp context="songs" onClose={() => {}} onNavigate={navigate} />)
  await user.click(screen.getByRole('button', { name: 'Dictate question' }))
  await screen.findByRole('button', { name: 'Finish dictation' })
  act(() => port.onmessage?.({ data: { samples: new Float32Array(5000).fill(0.1) } }))
  await user.click(screen.getByRole('button', { name: 'Finish dictation' }))
  const question = await screen.findByDisplayValue('import a song')
  expect(stop).toHaveBeenCalled()
  expect(dictate).toHaveBeenCalledTimes(1)
  expect(navigate).not.toHaveBeenCalled()
  expect(screen.queryByText('Search results')).toBeNull()
  fireEvent.change(question, { target: { value: 'new song' } })
  await user.click(screen.getByRole('button', { name: 'Search', exact: true }))
  await user.click(screen.getByRole('button', { name: 'Show New Song' }))
  expect(navigate.mock.calls).toEqual([['new-song']])
})

it('keeps the downloadable manual synchronized with the operator workflow catalog', () => {
  const { execFileSync } =
    jest.requireActual<typeof import('node:child_process')>('node:child_process')
  expect(() =>
    execFileSync(process.execPath, ['scripts/build-operator-manual.mjs', '--check'])
  ).not.toThrow()
})

it('links the keyboard expandable workflow to the instructions inside the scroll region', async () => {
  const user = userEvent.setup()
  render(<OperatorHelp context="songs" onClose={jest.fn()} onNavigate={jest.fn()} />)
  const region = screen.getByRole('region', { name: 'Workflow instructions' })
  expect(region).toHaveAttribute('tabindex', '0')
  const topic = screen.getByRole('button', { name: 'Create a song' })
  topic.focus()
  await user.keyboard('{Enter}')
  const instructions = document.getElementById(topic.getAttribute('aria-controls')!)
  expect(region).toContainElement(instructions)
  expect(instructions?.querySelectorAll('li')).toHaveLength(3)
  await user.keyboard(' ')
  expect(topic).toHaveAttribute('aria-expanded', 'false')
  expect(topic).not.toHaveAttribute('aria-controls')
})
