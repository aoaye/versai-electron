import { defineConfig } from 'eslint/config'
import tseslint from '@electron-toolkit/eslint-config-ts'
import eslintConfigPrettier from '@electron-toolkit/eslint-config-prettier'
import eslintPluginReact from 'eslint-plugin-react'
import eslintPluginReactHooks from 'eslint-plugin-react-hooks'
import eslintPluginReactRefresh from 'eslint-plugin-react-refresh'

export default defineConfig(
  {
    ignores: [
      '**/node_modules',
      '**/dist',
      '**/out',
      '**/.agents/**',
      'scripts/transcribe-spike/results/**',
      'scripts/structured-generation-spike/results/**',
      'scripts/transcribe-spike/vendor/**',
      'scripts/transcribe-spike/.venv/**',
      'scripts/retrieval-benchmark/results/**',
      'scripts/retrieval-benchmark/corpora/**',
      'scripts/retrieval-benchmark/models/**',
      'scripts/lyric-following-benchmark/results/**',
      'src/renderer/src/audio/pcmCaptureProcessor.js',
      // Bitfocus Companion package is CommonJS and linted separately via `node --test`.
      'integrations/companion/**'
    ]
  },
  tseslint.configs.recommended,
  eslintPluginReact.configs.flat.recommended,
  eslintPluginReact.configs.flat['jsx-runtime'],
  {
    settings: {
      react: {
        version: 'detect'
      }
    }
  },
  {
    files: ['scripts/lyric-field-benchmark/*.mjs', 'scripts/live-scripture-benchmark/*.mjs'],
    rules: { '@typescript-eslint/explicit-function-return-type': 'off' }
  },
  {
    files: ['**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': eslintPluginReactHooks,
      'react-refresh': eslintPluginReactRefresh
    },
    rules: {
      ...eslintPluginReactHooks.configs.recommended.rules,
      ...eslintPluginReactRefresh.configs.vite.rules
    }
  },
  {
    files: ['src/renderer/src/components/ui/shadcn/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/explicit-function-return-type': 'off',
      'react-refresh/only-export-components': 'off'
    }
  },
  {
    files: ['src/renderer/src/App.tsx', 'src/renderer/src/components/**/*.{ts,tsx}'],
    ignores: ['src/renderer/src/components/ui/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXOpeningElement[name.name='button']",
          message:
            'Use Button from components/ui instead of raw <button>. Escape hatch: eslint-disable-next-line no-restricted-syntax -- vrs-103: <reason>'
        },
        {
          selector: "JSXOpeningElement[name.name='input']",
          message:
            'Use Input from components/ui instead of raw <input>. Escape hatch for native range/color/file: eslint-disable-next-line no-restricted-syntax -- vrs-103: <reason>'
        },
        {
          selector: "JSXOpeningElement[name.name='select']",
          message:
            'Use Select from components/ui instead of raw <select>. Escape hatch: eslint-disable-next-line no-restricted-syntax -- vrs-103: <reason>'
        },
        {
          selector: "JSXOpeningElement[name.name='textarea']",
          message:
            'Use Textarea from components/ui instead of raw <textarea>. Escape hatch: eslint-disable-next-line no-restricted-syntax -- vrs-103: <reason>'
        }
      ]
    }
  },
  eslintConfigPrettier
)
