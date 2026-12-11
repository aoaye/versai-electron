import { createSherpaModel } from '../ml/inferenceProvider'
import { join } from 'node:path'
import { alignTimedWords, type TimedWord } from '../../shared/songModel/lyricReview'

interface Stream {
  acceptWaveform(packet: { sampleRate: number; samples: Float32Array }): void
  inputFinished(): void
}
interface Recognizer {
  createStream(): Stream
  isReady(stream: Stream): boolean
  decode(stream: Stream): void
  getResult(stream: Stream): { tokens?: string[]; timestamps?: number[] }
}
export function createRecordingWordTimer(
  dir: string
): (samples: Float32Array, text: string, offsetMs: number) => TimedWord[] {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const sherpa = require('sherpa-onnx-node') as {
    OnlineRecognizer: new (config: unknown) => Recognizer
  }
  const file = (component: string): string =>
    join(dir, component + '-epoch-99-avg-1-chunk-16-left-128.int8.onnx')
  const recognizer = createSherpaModel(
    'Recording word timing · Zipformer',
    (provider) =>
      new sherpa.OnlineRecognizer({
        featConfig: { sampleRate: 16000, featureDim: 80 },
        modelConfig: {
          transducer: {
            encoder: file('encoder'),
            decoder: file('decoder'),
            joiner: file('joiner')
          },
          tokens: join(dir, 'tokens.txt'),
          numThreads: 1,
          provider
        },
        decodingMethod: 'greedy_search'
      })
  )
  return (samples, text, offsetMs) => {
    const { tokens, timestamps } = recognizer.run((model) => {
      const stream = model.createStream()
      stream.acceptWaveform({ sampleRate: 16000, samples })
      stream.acceptWaveform({ sampleRate: 16000, samples: new Float32Array(12800) })
      stream.inputFinished()
      while (model.isReady(stream)) model.decode(stream)
      return model.getResult(stream)
    })
    const observed: { text: string; startMs: number }[] = []
    if (!tokens || tokens.length !== timestamps?.length) return []
    tokens.forEach((token, i) => {
      if (timestamps[i] * 16000 >= samples.length || timestamps[i] < 0) return
      if (/^\s|^▁/.test(token) || !observed.length)
        observed.push({
          text: token.replace(/^▁/, '').trim(),
          startMs: offsetMs + Math.round(timestamps[i] * 1000)
        })
      else observed[observed.length - 1].text += token
    })
    return alignTimedWords(text, observed)
  }
}
