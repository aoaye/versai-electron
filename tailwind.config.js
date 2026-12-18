/** @type {import('tailwindcss').Config} */
/* eslint-disable @typescript-eslint/no-require-imports */
module.exports = {
  darkMode: ['class'],
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      textColor: {
        'action-primary': 'var(--text-link)',
        'action-primary-hover': 'var(--text-link)',
        'action-accent': 'var(--text-link)',
        'action-accent-hover': 'var(--text-link)'
      },
      colors: {
        foreground: 'var(--foreground)',
        card: {
          DEFAULT: 'var(--card)',
          foreground: 'var(--card-foreground)'
        },
        popover: {
          DEFAULT: 'var(--popover)',
          foreground: 'var(--popover-foreground)'
        },
        primary: {
          DEFAULT: 'var(--primary)',
          foreground: 'var(--primary-foreground)'
        },
        secondary: {
          DEFAULT: 'var(--secondary)',
          foreground: 'var(--secondary-foreground)'
        },
        muted: {
          DEFAULT: 'var(--muted)',
          foreground: 'var(--muted-foreground)'
        },
        accent: {
          DEFAULT: 'var(--accent)',
          foreground: 'var(--accent-foreground)'
        },
        destructive: {
          DEFAULT: 'var(--destructive)',
          foreground: 'var(--destructive-foreground)'
        },
        border: 'var(--border)',
        input: 'var(--input)',
        ring: 'var(--ring)',
        indigo: {
          50: '#EBEDFF',
          100: '#D9DEFF',
          200: '#B3BDFF',
          300: '#8A9DFF',
          400: '#5C7CFF',
          500: '#005BFC',
          600: '#0048CC',
          700: '#00369E',
          800: '#002572',
          900: '#001449',
          950: '#000B30'
        },
        violet: {
          50: '#F3F2FF',
          100: '#E7E6FF',
          200: '#D0CCFF',
          300: '#B7B0FF',
          400: '#A096FF',
          500: '#8A7CFF',
          600: '#6950FF',
          700: '#4800FD',
          800: '#3200B7',
          900: '#1B0070',
          950: '#10004E'
        },
        mint: {
          50: '#E7FFF8',
          100: '#CCFEF0',
          200: '#99FDE5',
          300: '#46F9D8',
          400: '#43F0CF',
          500: '#3FE4C5',
          600: '#2FB39B',
          700: '#208370',
          800: '#12584B',
          900: '#062E26',
          950: '#021C16'
        },
        amber: {
          50: '#FFF8F0',
          100: '#FFEFDB',
          200: '#FFE2BD',
          300: '#FFD299',
          400: '#FFC375',
          500: '#FFB454',
          600: '#FF960F',
          700: '#CC7300',
          800: '#8A4D00',
          900: '#422500',
          950: '#241400'
        },
        background: {
          DEFAULT: 'var(--background)',
          elevated: 'var(--background-elevated)',
          field: 'var(--background-field)',
          secondary: 'var(--background-secondary)',
          tertiary: 'var(--background-tertiary)'
        },
        text: {
          primary: 'var(--text-primary)',
          secondary: 'var(--text-secondary)',
          muted: 'var(--text-muted)',
          link: 'var(--text-link)'
        },
        'border-subtle': 'var(--border-subtle)',
        'border-strong': 'var(--border-strong)',
        action: {
          primary:
            'color-mix(in srgb, var(--action-primary) calc(<alpha-value> * 100%), transparent)',
          'primary-hover': 'var(--action-primary-hover)',
          'primary-active': 'var(--action-primary-active)',
          accent: 'var(--action-accent)',
          'accent-hover': 'var(--action-accent-hover)',
          success: 'var(--action-success)',
          warning: 'var(--action-warning)',
          danger: 'var(--action-danger)'
        },
        save: {
          success: 'var(--save-success)',
          warning: 'var(--save-warning)'
        },
        banner: {
          'info-bg': 'var(--banner-info-bg)',
          'info-border': 'var(--banner-info-border)',
          'info-fg': 'var(--banner-info-fg)',
          'warning-bg': 'var(--banner-warning-bg)',
          'warning-border': 'var(--banner-warning-border)',
          'warning-fg': 'var(--banner-warning-fg)',
          'danger-bg': 'var(--banner-danger-bg)',
          'danger-border': 'var(--banner-danger-border)',
          'danger-fg': 'var(--banner-danger-fg)',
          'success-bg': 'var(--banner-success-bg)',
          'success-border': 'var(--banner-success-border)',
          'success-fg': 'var(--banner-success-fg)'
        },
        status: {
          live: '#F43F5E',
          recording: '#c62828',
          streaming: '#2e7d32',
          connected: '#2e7d32',
          disconnected: '#9CA3AF',
          warning: '#f57f17'
        }
      },
      spacing: {
        '4xs': '1px',
        '3xs': '2px',
        '2xs': '4px',
        xs: '6px',
        sm: 'var(--ui-gap, 8px)',
        md: 'var(--ui-space, 12px)',
        lg: '16px',
        xl: '20px',
        '2xl': '24px',
        '3xl': '32px',
        '4xl': '40px',
        '5xl': '48px'
      },
      borderRadius: {
        '2xs': '1px',
        xs: '2px',
        sm: '4px',
        md: '6px',
        lg: '8px',
        xl: '12px',
        '2xl': '16px',
        '3xl': '20px',
        '4xl': '24px',
        '5xl': '32px',
        pill: '9999px',
        DEFAULT: 'var(--radius)'
      },
      boxShadow: {
        xs: '0 1px 2px rgba(0,0,0,.05)',
        sm: '0 2px 4px rgba(0,0,0,.08)',
        md: '0 4px 12px rgba(0,0,0,.12)',
        lg: '0 12px 24px rgba(0,0,0,.16)',
        xl: '0 24px 48px rgba(0,0,0,.22)'
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace']
      },
      fontSize: {
        '2xs': ['0.625rem', '0.875rem'],
        xs: ['0.75rem', '1rem'],
        sm: ['0.875rem', '1.25rem'],
        base: ['1rem', '1.5rem'],
        lg: ['1.125rem', '1.75rem'],
        xl: ['1.25rem', '1.75rem'],
        '2xl': ['1.5rem', '2rem'],
        '3xl': ['1.875rem', '2.25rem'],
        '4xl': ['2.25rem', '2.5rem'],
        '5xl': ['3rem', '1']
      },
      transitionDuration: {
        fast: '150ms',
        normal: '250ms',
        slow: '400ms'
      },
      transitionTimingFunction: {
        standard: 'cubic-bezier(.4,0,.2,1)'
      }
    }
  },
  plugins: [require('tailwindcss-animate'), require('@tailwindcss/container-queries')]
}
