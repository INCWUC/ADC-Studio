import { useLayoutEffect, useState } from 'react'
import { Sun, Moon, Monitor, Check } from 'lucide-react'
import { IconBtn } from './ui'

const choices = [
  ['light', '浅色', Sun],
  ['dark', '深色', Moon],
  ['system', '跟随系统', Monitor],
] as const
type Mode = (typeof choices)[number][0]
const media = matchMedia('(prefers-color-scheme: dark)')
function saved(): Mode {
  try {
    const value = localStorage.getItem('adc-appearance')
    return choices.find(([key]) => key === value)?.[0] ?? 'light'
  } catch {
    return 'light'
  }
}

export function useAppearance() {
  const [mode, select] = useState(saved)
  const [night, setNight] = useState(media.matches)
  const dark = mode === 'system' ? night : mode === 'dark'
  useLayoutEffect(() => {
    const update = () => setNight(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0e1524' : '#ffffff')
  }, [dark])
  const choose = (next: Mode) => {
    select(next)
    try {
      localStorage.setItem('adc-appearance', next)
    } catch {}
  }
  return { dark, mode, choose }
}

type Appearance = ReturnType<typeof useAppearance>
export function AppearanceButton({ dark, choose }: Appearance) {
  return (
    <IconBtn
      cls="switch-mode"
      label={dark ? '切换至浅色外观' : '切换至深色外观'}
      action={() => choose(dark ? 'light' : 'dark')}
    >
      {dark ? <Sun /> : <Moon />}
    </IconBtn>
  )
}

export function AppearancePicker({ mode, choose }: Appearance) {
  return (
    <div className="looks" role="group" aria-label="外观">
      {choices.map(([key, label, Icon]) => (
        <button key={key} aria-pressed={mode === key} onClick={() => choose(key)}>
          <span className={'look look-' + key} aria-hidden="true">
            <i />
            <i />
            <i />
            <svg viewBox="0 0 106 32" preserveAspectRatio="none">
              <path
                d="M0 28 L7 26 10 28 14 25 17 27 18 5 19 26 25 28 27 26 29 28 33 25 34 18 35 25 39 27 43 26 47 24 51 26 52 21 53 26 59 25 63 27 68 24 71 26 74 24 79 27 82 25 85 26 89 24 93 27 96 25 99 26 103 23 106 25"
                stroke="#53cdf4"
                strokeWidth="1.7"
                fill="none"
              />
            </svg>
            {mode === key && (
              <b>
                <Check />
              </b>
            )}
          </span>
          <span>
            <Icon />
            {label}
          </span>
        </button>
      ))}
    </div>
  )
}
