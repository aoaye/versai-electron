import { Dialog } from '../ui'

interface SongEditorHelpModalProps {
  open: boolean
  onClose: () => void
}

export function SongEditorHelpModal({
  open,
  onClose
}: SongEditorHelpModalProps): React.JSX.Element {
  return (
    <Dialog
      isOpen={open}
      onClose={onClose}
      title="Editing lyrics and chords"
      size="md"
      footer={null}
    >
      <div className="space-y-md text-sm leading-relaxed text-text-secondary">
        <section>
          <h3 className="font-semibold text-text-primary">Start with a recording</h3>
          Choose <strong>Prepare lyrics from a recording</strong> for audio, video, captions or
          YouTube. Review the words and slide breaks before applying them.
        </section>
        <section>
          <h3 className="font-semibold text-text-primary">Type or paste lyrics</h3>
          Separate sections with a blank line. Use + Verse or + Chorus with the cursor in the lyrics
          field to insert a marker. You can also type [bridge], [tag] or [outro].
          <pre className="my-sm whitespace-pre-wrap rounded-md border border-border-subtle bg-background p-sm text-xs select-text">
            {'[verse]\nMorning light fills the room\n\n[chorus]\nWe sing together'}
          </pre>
          Save Song includes your edits. Choose Apply lyrics to work on individual lines and chords
          before saving. Section markers stay off audience slides.
        </section>
        <section>
          <h3 className="font-semibold text-text-primary">Add a chord</h3>
          Click a word in a lyric line, then use the music note button or Alt+click the word. Type
          the chord and press Enter. Click a chord to edit it or clear its symbol to remove it.
        </section>
      </div>
    </Dialog>
  )
}
