/**
 * Browser half of `dsh-relative-turn-time`: the clock at the end of a finished reply reads “5 minutes ago”, and
 * pointing at it shows the time DSH prints. `clock.tsx` explains the host structure it depends on.
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { Preferences } from '../host'
import { CLOCK_STYLES, RelativeClock, TAIL, type ClockInjected } from './clock'
import { createTicker } from './elapsed'
import { LABELS, NS } from './labels'
import { PACKAGE, SETTINGS, Settings, type SettingsInjected } from './settings'

export const inject = ['slots', 'locale', 'configForms']

export function apply(ctx: Context): void {
  const preferences = ctx.configForms.get<Preferences>(NS)
  const ticker = createTicker()

  ctx.effect(() => ctx.locale.register(NS, LABELS))
  ctx.effect(() => {
    const style = document.createElement('style')
    style.dataset.plugin = PACKAGE
    style.textContent = CLOCK_STYLES
    document.head.append(style)
    return () => style.remove()
  })
  ctx.slots.inject(TAIL, () => ctx.slots.register({
    name: TAIL, id: PACKAGE, locale: NS, inject: (): ClockInjected => ({ ticker, hooks: { preferences } }),
  }, RelativeClock))
  ctx.slots.inject(SETTINGS, () => ctx.slots.register({
    name: SETTINGS, key: PACKAGE, locale: NS,
    inject: (): SettingsInjected => ({ write: relative => preferences.set('relative', relative), hooks: { preferences } }),
  }, Settings))
}
