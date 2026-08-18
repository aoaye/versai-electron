export interface AlignAttProbe {
  status: 'measured' | 'capability-gap' | 'not-applicable'
  gap?: string
}

export function probeAlignAtt(runtime: 'transformers-js' | 'whisper-cpp' | 'fake'): AlignAttProbe {
  if (runtime === 'fake') {
    return {
      status: 'capability-gap',
      gap: 'Fake backend has no encoder-decoder cross-attention; AlignAtt cannot stop a decode loop.'
    }
  }
  if (runtime === 'transformers-js') {
    return {
      status: 'capability-gap',
      gap: 'Transformers.js automatic-speech-recognition pipeline and standard ONNX Whisper exports do not expose per-step cross-attention inside a controllable decode loop (output_attentions is typically stripped). WhisperTextStreamer streams tokens of one finished window, not AlignAtt.'
    }
  }
  return {
    status: 'capability-gap',
    gap: 'whisper.cpp DTW alignment heads produce post-decode timestamps, not Simul-Whisper AlignAtt stop-on-danger-zone during decoding. The high-level node bindings do not expose a user-controlled decode loop with attention tensors.'
  }
}
