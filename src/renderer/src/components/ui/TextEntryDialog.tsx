import { useId, useRef, useState } from 'react'
import { Button, Dialog, Input } from './index'

export interface TextEntryRequest {
  title: string
  label: string
  initialValue?: string
  allowEmpty?: boolean
  onSubmit: (value: string) => void
}

export function TextEntryDialog({
  request,
  onClose
}: {
  request: TextEntryRequest
  onClose: () => void
}): React.JSX.Element {
  const [value, setValue] = useState(request.initialValue ?? '')
  const input = useRef<HTMLInputElement>(null)
  const id = useId()
  const valid = request.allowEmpty || value.trim().length > 0
  return (
    <Dialog
      isOpen
      size="sm"
      title={request.title}
      onClose={onClose}
      contentProps={{
        onOpenAutoFocus: (event) => {
          event.preventDefault()
          input.current?.focus()
          input.current?.select()
        }
      }}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={id} disabled={!valid}>
            Save
          </Button>
        </>
      }
    >
      <form
        id={id}
        onSubmit={(event) => {
          event.preventDefault()
          if (!valid) return
          onClose()
          request.onSubmit(value.trim())
        }}
      >
        <Input
          ref={input}
          id={id + '-value'}
          label={request.label}
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      </form>
    </Dialog>
  )
}
