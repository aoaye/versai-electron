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
      // optionalDependencies are not in the default externalize list.
      externalizeDeps: {
        include: [
          '@huggingface/transformers',
          'onnxruntime-node',
          'onnxruntime-web',
          'sharp',
          'node-llama-cpp',
          'sherpa-onnx-node'
        ]
      },
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/index.ts'),
          recordingLyricsUtility: resolve(
            __dirname,
            'src/main/transcription/recordingLyricsUtility.ts'
          ),
          transcriptionUtility: resolve(__dirname, 'src/main/transcription/utilityEntry.ts'),
          secondPassUtility: resolve(__dirname, 'src/main/transcription/secondPassUtility.ts'),
          structuredGenerationUtility: resolve(
            __dirname,
            'src/main/structuredGeneration/utilityEntry.ts'
          ),
          embeddingUtility: resolve(__dirname, 'src/main/retrieval/utilityEntry.ts'),
          diarizationUtility: resolve(__dirname, 'src/main/speakerDiarization/utilityEntry.ts')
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
          'sharp',
          'node-llama-cpp',
          'sherpa-onnx-node'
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
      // The PCM worklet is small enough that Vite would inline it as a data:
      // URL, which production CSP (`script-src 'self'`) then blocks.
      assetsInlineLimit: (filePath, content) => {
        if (filePath.includes('pcmCaptureProcessor')) return false
        return content.length < 4096
      },
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/renderer/index.html'),
          splash: resolve(__dirname, 'src/renderer/splash.html'),
          audience: resolve(__dirname, 'src/renderer/audience.html'),
          stage: resolve(__dirname, 'src/renderer/stage.html'),
          stream: resolve(__dirname, 'src/renderer/stream.html'),
          popout: resolve(__dirname, 'src/renderer/popout.html')
        }
      }
    },
    plugins: [react()]
  }
})
