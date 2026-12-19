import { Microphone, Stop } from '@phosphor-icons/react'
import React, { useEffect, useRef, useState } from 'react'
import { Button } from '../components/ui/Button'
import workletUrl from '../audio/pcmCaptureProcessor.js?url&no-inline'
import { AUDIO_SAMPLE_RATE } from '../../../shared/audioCapture'
import { HELP_DICTATION_MAX_SAMPLES, HELP_DICTATION_SECONDS } from '../../../shared/helpDictation'
import { computeRms } from '../../../shared/audioPcm'

type Phase = 'idle' | 'requesting' | 'listening' | 'transcribing'
export function HelpDictation({ onText }: { onText: (text: string) => void }): React.JSX.Element {
  const [phase, setPhase] = useState<Phase>('idle')
  const [notice, setNotice] = useState('')
  const session = useRef<AbortController | null>(null)
  const finish = useRef<() => void>(() => {})
  useEffect(() => () => session.current?.abort(), [])

  async function start(): Promise<void> {
    if (session.current) return
    const controller = new AbortController()
    session.current = controller
    const signal = controller.signal
    const id = crypto.randomUUID()
    let stream: MediaStream | undefined
    let context: AudioContext | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let node: AudioWorkletNode | undefined
    let decoding = false
    const release = (): void => {
      clearTimeout(timer)
      if (node) {
        node.port.onmessage = null
        node.disconnect()
      }
      stream?.getTracks().forEach((track) => track.stop())
      if (context && context.state !== 'closed') void context.close().catch(() => {})
    }
    function cancel(): void {
      release()
      if (decoding) void window.api.help.cancel(id).catch(() => {})
    }
    signal.addEventListener('abort', cancel, { once: true })
    setNotice('')
    setPhase('requesting')
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      signal.throwIfAborted()
      context = new AudioContext({ sampleRate: AUDIO_SAMPLE_RATE })
      await context.audioWorklet.addModule(workletUrl)
      signal.throwIfAborted()
      node = new AudioWorkletNode(context, 'pcm-capture-processor', { numberOfOutputs: 0 })
      const buffer = new Float32Array(HELP_DICTATION_MAX_SAMPLES)
      let count = 0
      const stopped = new Promise<void>((resolve) => {
        finish.current = resolve
      })
      signal.addEventListener('abort', finish.current, { once: true })
      node.port.onmessage = (event) => {
        const samples = event.data.samples as Float32Array
        const part = samples.subarray(0, buffer.length - count)
        buffer.set(part, count)
        count += part.length
        if (count === buffer.length) finish.current()
      }
      context.createMediaStreamSource(stream).connect(node)
      await context.resume()
      signal.throwIfAborted()
      setPhase('listening')
      timer = setTimeout(finish.current, HELP_DICTATION_SECONDS * 1000)
      await stopped
      signal.throwIfAborted()
      const samples = buffer.slice(0, count)
      release()
      if (count < 4000 || computeRms(samples) < 0.0001)
        throw new Error('No speech captured. Try again or type your question.')
      setPhase('transcribing')
      decoding = true
      const text = await window.api.help.dictate(id, samples)
      signal.throwIfAborted()
      onText(text)
      setNotice('Review your question, then choose Search.')
    } catch (error) {
      if (!signal.aborted)
        setNotice(
          error instanceof Error ? error.message : 'Dictation unavailable. Type your question.'
        )
    } finally {
      signal.removeEventListener('abort', cancel)
      signal.removeEventListener('abort', finish.current)
      release()
      if (session.current === controller) session.current = null
      if (!signal.aborted) setPhase('idle')
    }
  }

  return (
    <div className="flex items-center flex-wrap gap-xs">
      <Button
        type="button"
        size="sm"
        variant={phase === 'listening' ? 'danger' : 'ghost'}
        leftIcon={
          phase === 'listening' ? <Stop size={16} weight="fill" /> : <Microphone size={16} />
        }
        disabled={phase === 'requesting' || phase === 'transcribing'}
        onClick={() => (phase === 'listening' ? finish.current() : void start())}
      >
        {phase === 'listening'
          ? 'Finish dictation'
          : phase === 'transcribing'
            ? 'Transcribing…'
            : phase === 'requesting'
              ? 'Opening microphone…'
              : 'Dictate question'}
      </Button>
      <span role="status" className="text-xs text-text-secondary">
        {notice ||
          (phase === 'listening'
            ? 'Listening on your default microphone (15 seconds maximum).'
            : 'Local English dictation')}
      </span>
    </div>
  )
}
