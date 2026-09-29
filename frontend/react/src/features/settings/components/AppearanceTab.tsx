import { Moon, Sun, Monitor, Info } from 'lucide-react'
import { useTheme } from '../../../shared/providers/ThemeProvider'
import { cn } from '../../../shared/utils/cn'

/**
 * Appearance tab. Not server state — the contract says so explicitly
 * (contract:736): `ThemeProvider` already persists the theme locally, and
 * density has no storage at all, so it is session-only and labelled as such.
 */
const THEME_OPTIONS = [
  { value: 'light', label: 'Light', icon: Sun, color: 'text-yellow-500' },
  { value: 'dark', label: 'Dark', icon: Moon, color: 'text-blue-400' },
  { value: 'system', label: 'System', icon: Monitor, color: 'text-green-500' },
] as const

type Density = 'comfortable' | 'compact'

export function AppearanceTab() {
  const { theme, setTheme } = useTheme()
  // Local only. The contract has no density setting and no place to store one.
  const [density, setDensity] = React.useState<Density>('comfortable')

  return (
    <div className="space-y-6">
      <section aria-labelledby="appearance-theme-heading">
        <h3 id="appearance-theme-heading" className="font-semibold mb-4">
          Theme
        </h3>
        <div className="grid gap-4 grid-cols-3" role="radiogroup" aria-labelledby="appearance-theme-heading">
          {THEME_OPTIONS.map((option) => {
            // Plain equality: the 'system' branch below is a no-op that could
            // never evaluate true, so the OR made the System tile permanently
            // unreachable as a selected state.
            const isSelected = option.value === theme
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => {
                  if (option.value === 'system') {
                    // The provider has no 'system' state, so resolve it to the
                    // OS preference and set that explicitly.
                    const prefersDark =
                      typeof window !== 'undefined' &&
                      window.matchMedia('(prefers-color-scheme: dark)').matches
                    setTheme(prefersDark ? 'dark' : 'light')
                    return
                  }
                  setTheme(option.value)
                }}
                className={cn(
                  'p-6 rounded-xl border-2 transition-all',
                  isSelected
                    ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20'
                    : 'border-border hover:border-primary-300 dark:hover:border-primary-700',
                )}
              >
                <div className="text-center">
                  <option.icon className={cn('h-8 w-8 mx-auto mb-2', option.color)} aria-hidden="true" />
                  <p className="font-medium">{option.label}</p>
                </div>
              </button>
            )
          })}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Saved in this browser only. This is not a server setting.
        </p>
      </section>

      <section aria-labelledby="appearance-density-heading">
        <h3 id="appearance-density-heading" className="font-semibold mb-4">
          Density
        </h3>
        <div className="grid gap-4 grid-cols-2" role="radiogroup" aria-labelledby="appearance-density-heading">
          {(['comfortable', 'compact'] as Density[]).map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={density === option}
              onClick={() => setDensity(option)}
              className={cn(
                'p-4 rounded-xl border-2 text-left transition-all',
                density === option
                  ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20'
                  : 'border-border hover:border-primary-300 dark:hover:border-primary-700',
              )}
            >
              <p className="font-medium capitalize">{option}</p>
              <p className="text-sm text-muted-foreground mt-1">
                {option === 'comfortable' ? 'More spacing' : 'Less spacing'}
              </p>
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted-foreground flex items-start gap-1.5">
          <Info className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" aria-hidden="true" />
          Resets when you close the tab. There is no density setting in the API yet.
        </p>
      </section>
    </div>
  )
}

import React from 'react'
