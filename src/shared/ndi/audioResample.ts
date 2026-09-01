import { AUDIO_SAMPLE_RATE } from '../audioCapture'
import { pcm16ToFloat32 } from '../audioPcm'
import { NDI_AUDIO_SAMPLE_RATE } from './types'

/** Upsample live capture PCM (16 kHz mono) to NDI stereo @ 48 kHz by 3× sample repeat. */
export function resamplePcm16kMonoToNdi48kStereo(pcm16: Int16Array): Float32Array {
  const mono = pcm16ToFloat32(pcm16)
  const factor = Math.round(NDI_AUDIO_SAMPLE_RATE / AUDIO_SAMPLE_RATE)
  const outSamples = mono.length * factor
  const stereo = new Float32Array(outSamples * 2)
  for (let i = 0; i < mono.length; i++) {
    const sample = mono[i]!
    for (let f = 0; f < factor; f++) {
      const o = (i * factor + f) * 2
      stereo[o] = sample
      stereo[o + 1] = sample
    }
  }
  return stereo
}
