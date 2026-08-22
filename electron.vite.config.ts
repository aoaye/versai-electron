import { resolve } from 'path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

const sharedAliases = {
  '@shared': resolve('src/shared'),
  '@assets': resolve('src/assets')
}

export default defineConfig({
  main: {
    resolve: {
      alias: {
        ...sharedAliases,
        '@main': resolve('src/main'),
        '@db': resolve('src/db'),
        '@outputs': resolve('src/outputs'),
        '@ai': resolve('src/ai'),
        '@media': resolve('src/media')
      }
    },
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/index.ts'),
          transcriptionUtility: resolve(__dirname, 'src/main/transcription/utilityEntry.ts')
        },
        // Keep WASM / CJS toolkit outside the main bundle.
        // Transformers + ONNX must stay external: bundling breaks
        // onnxruntime-node's dynamic require of the native addon
        // (utility process then reports "transformers is not installed").
        external: [
          'pptx-glimpse',
          '@resvg/resvg-wasm',
          '@pptx-glimpse/document',
          '@pptx-glimpse/editor',
          '@huggingface/transformers',
          'onnxruntime-node',
          'onnxruntime-web',
          'sharp'
        ]
      }
    }
  },
  preload: {
    resolve: {
      alias: {
        ...sharedAliases,
        '@preload': resolve('src/preload')
      }
    }
  },
  renderer: {
    resolve: {
      alias: {
        ...sharedAliases,
        '@': resolve('src/renderer/src'),
        '@renderer': resolve('src/renderer/src')
      }
    },
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/renderer/index.html'),
          splash: resolve(__dirname, 'src/renderer/splash.html'),
          audience: resolve(__dirname, 'src/renderer/audience.html'),
          stage: resolve(__dirname, 'src/renderer/stage.html'),
          stream: resolve(__dirname, 'src/renderer/stream.html')
        }
      }
    },
    plugins: [react()]
  }
})
