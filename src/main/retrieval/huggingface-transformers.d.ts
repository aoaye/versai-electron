declare module '@huggingface/transformers' {
  export function pipeline(
    task: 'feature-extraction',
    model: string,
    options?: { dtype?: string }
  ): Promise<
    (
      texts: string[],
      options: { pooling: 'mean'; normalize: boolean }
    ) => Promise<{ data: Float32Array | number[]; dims: number[] }>
  >

  export function pipeline(
    task: 'automatic-speech-recognition',
    model: string,
    options?: { dtype?: string }
  ): Promise<
    (
      audio: Float32Array,
      options?: { sampling_rate?: number }
    ) => Promise<{ text?: string } | Array<{ text?: string }>>
  >

  export function pipeline(
    task: string,
    model: string,
    options?: { dtype?: string }
  ): Promise<unknown>
}
