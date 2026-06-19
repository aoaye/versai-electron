import { useEffect } from 'react'
import Versions from './components/Versions'
import electronLogo from './assets/electron.svg'
import { useTheme } from './hooks/useTheme'

function App(): React.JSX.Element {
  const ipcHandle = (): void => window.electron.ipcRenderer.send('ping')
  const { theme, setTheme } = useTheme()

  useEffect(() => {
    const timer = setTimeout(() => {
      window.api.app.signalReady()
    }, 500)
    return () => clearTimeout(timer)
  }, [])

  return (
    <div className="min-h-screen bg-background text-text-primary flex flex-col items-center justify-center p-lg font-sans">
      <img
        alt="logo"
        className="logo mb-lg h-[128px] w-[128px] transition-all duration-normal hover:drop-shadow-[0_0_1.2em_rgba(105,136,230,0.66)]"
        src={electronLogo}
      />
      <div className="creator text-sm font-semibold text-text-secondary mb-xs tracking-wide">
        Powered by electron-vite
      </div>
      <div className="text text-2xl font-bold text-text-primary mb-md text-center max-w-[500px] leading-tight">
        Build an Electron app with{' '}
        <span className="react bg-gradient-to-r from-[#087ea4] to-[#7c93ee] bg-clip-text text-transparent">
          React
        </span>
        &nbsp;and{' '}
        <span className="ts bg-gradient-to-r from-[#3178c6] to-[#f0dc4e] bg-clip-text text-transparent">
          TypeScript
        </span>
      </div>
      <p className="tip text-base font-medium text-text-secondary mb-xl">
        Please try pressing{' '}
        <code className="bg-background-secondary text-xs px-xs py-[2px] rounded-xs font-mono font-semibold">
          F12
        </code>{' '}
        to open the devTool
      </p>

      {/* Theme Switcher UI */}
      <div className="mb-2xl flex flex-col items-center gap-xs">
        <span className="text-xs font-semibold uppercase tracking-wider text-text-muted">
          Theme settings
        </span>
        <div className="bg-background-elevated border border-border-subtle p-2xs rounded-pill flex gap-3xs shadow-sm">
          {(['dark', 'light', 'system'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTheme(t)}
              className={`px-lg py-xs text-xs font-semibold capitalize rounded-pill transition-all duration-fast ${
                theme === t
                  ? 'bg-action-primary text-white shadow-sm'
                  : 'text-text-secondary hover:bg-background-secondary hover:text-text-primary'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="actions flex gap-md">
        <div className="action">
          <a
            href="https://electron-vite.org/"
            target="_blank"
            rel="noreferrer"
            className="inline-block bg-background-secondary border border-border-subtle text-text-primary px-lg py-xs rounded-pill text-xs font-semibold transition-all duration-fast hover:bg-background-tertiary"
          >
            Documentation
          </a>
        </div>
        <div className="action">
          <button
            onClick={ipcHandle}
            className="inline-block bg-action-primary text-white px-lg py-xs rounded-pill text-xs font-semibold transition-all duration-fast hover:bg-action-primary-hover shadow-sm"
          >
            Send IPC
          </button>
        </div>
      </div>
      <Versions />
    </div>
  )
}

export default App
