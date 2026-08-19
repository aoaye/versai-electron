declare module '@huggingface/transformers' {
  export function pipeline(
    task: string,
    model: string,
    options?: { dtype?: string }
  ): Promise<
    (
      texts: string[],
      options: { pooling: 'mean'; normalize: boolean }
    ) => Promise<{ data: Float32Array | number[]; dims: number[] }>
  >
}
