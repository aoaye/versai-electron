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
