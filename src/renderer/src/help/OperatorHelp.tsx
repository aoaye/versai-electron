import React, { useRef, useState } from 'react'
import { Button, Input, Modal } from '../components/ui'
import { HelpDictation } from './HelpDictation'
import { isHelpAction, manualEdition, searchManual, type HelpAction } from './operatorManual'

export function OperatorHelp({
  context,
  onClose,
  onNavigate
}: {
  context: string
  onClose: () => void
  onNavigate: (action: HelpAction) => void
}): React.JSX.Element {
  const input = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState('')
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState('')
  const [error, setError] = useState('')
  const results = searchManual(query, context)
  return (
    <Modal
      isOpen
      title="Operator help"
      size="lg"
      onClose={onClose}
      footer={null}
      contentProps={{
        onOpenAutoFocus: (event) => {
          event.preventDefault()
          input.current?.focus()
        }
      }}
    >
      <form
        className="flex flex-col gap-sm"
        onSubmit={(event) => {
          event.preventDefault()
          setQuery(draft.trim())
          setExpanded(searchManual(draft.trim(), context)[0]?.id ?? '')
        }}
      >
        <div className="flex items-end gap-sm">
          <Input
            ref={input}
            label="What are you trying to do?"
            value={draft}
            className="w-full"
            placeholder="For example, how do I import a song?"
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button type="submit" variant="primary">
            Search
          </Button>
        </div>
        <HelpDictation
          onText={(text) => {
            setDraft((value) => [value.trim(), text].filter(Boolean).join(' '))
            input.current?.focus()
          }}
        />
      </form>
      <h3 className="mt-lg font-semibold">
        {query ? 'Search results' : 'Workflows for this workspace'}
      </h3>
      {!results.length && (
        <p role="status">No matching workflows. Try a control name such as Import Song.</p>
      )}
      {results.map((topic) => (
        <section key={topic.id} className="border-b border-border-subtle py-xs">
          <button
            type="button"
            aria-expanded={expanded === topic.id}
            className="w-full px-xs py-xs text-left text-text-primary font-semibold hover:bg-background-secondary"
            onClick={() => setExpanded(expanded === topic.id ? '' : topic.id)}
          >
            {topic.title}
          </button>
          {expanded === topic.id && (
            <div className="px-xs pb-sm">
              <p className="text-xs text-text-muted">{topic.path}</p>
              <ol className="list-decimal pl-lg my-sm space-y-xs">
                {topic.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  if (isHelpAction(topic.action)) onNavigate(topic.action)
                }}
              >
                {topic.actionLabel}
              </Button>
            </div>
          )}
        </section>
      ))}
      <div className="flex items-center justify-between mt-md">
        <span className="text-xs text-text-muted">Operator manual · Edition {manualEdition}</span>
        <Button
          type="button"
          size="sm"
          onClick={() =>
            void window.api.help
              .openManual()
              .catch(() => setError('Could not open the manual in your browser.'))
          }
        >
          Open standalone manual
        </Button>
      </div>
      {error && <p role="alert">{error}</p>}
    </Modal>
  )
}
