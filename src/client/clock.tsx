/**
 * Puts the relative time over the clock DSH draws at the end of a finished reply.
 *
 * DSH has no slot for that clock. The public `conversation.chat.turnTail` slot supplies the Turn and its finish time
 * and places a hidden anchor inside the same Turn tail; from there this module finds the native clock and sets one
 * attribute on it. CSS draws the attribute over the native text, which stays in place for pointing at it.
 *
 * Internal shape, read from @deepseek-ai/dsh-client-ui-chat 0.4.0-alpha.1 (TurnTailNodeView.tsx, MessageIconActions.tsx):
 * `[data-turn-tail] > [data-clock="end"] > span:last-child > span:last-child`. When it does not match, the native
 * clock stays as shipped and the console gets one warning.
 */
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type { ConfigForm } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { useCallback, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import type { Preferences } from '../host'
import { elapsedSince, formatElapsed, type Ticker } from './elapsed'
import type { NS } from './labels'

export const TAIL = 'conversation.chat.turnTail'

/** Carries the relative time on the native clock. */
export const RELATIVE = 'data-dsh-relative-turn-time'
/** Set while a tap shows the actual time on a device that cannot hover. */
export const ACTUAL = 'data-dsh-relative-turn-time-actual'

/**
 * The native text keeps its box and turns transparent through its fill, so `color` still reaches `::before`.
 * `::after` reserves the relative text's width: the pointer stays inside when the two texts differ in length.
 */
export const CLOCK_STYLES = `
[${RELATIVE}] { position: relative; -webkit-text-fill-color: transparent; }
[${RELATIVE}]::before { content: attr(${RELATIVE}); position: absolute; inset: 0 auto auto 0; -webkit-text-fill-color: currentColor; }
[${RELATIVE}]::after { content: attr(${RELATIVE}); display: block; height: 0; overflow: hidden; visibility: hidden; }
@media (hover: hover) {
  [${RELATIVE}]:hover { -webkit-text-fill-color: currentColor; }
  [${RELATIVE}]:hover::before { opacity: 0; }
}
@media (hover: none) {
  [${ACTUAL}] { -webkit-text-fill-color: currentColor; }
  [${ACTUAL}]::before { opacity: 0; }
}
`

/** The native clock ends in 24-hour time, optionally after a date. */
const CLOCK_TEXT = /\d{2}:\d{2}$/

function nativeClock(anchor: Element | null): Element | undefined {
  const clock = anchor?.closest('[data-turn-tail]')
    ?.querySelector(':scope > [data-clock="end"] > span:last-child > span:last-child')
  return clock && CLOCK_TEXT.test(clock.textContent ?? '') ? clock : undefined
}

let warned = false
function warnOnce(): void {
  if (warned) return
  warned = true
  console.warn('dsh-relative-turn-time: the reply clock was not found; DSH keeps showing the actual time.')
}

export interface ClockInjected {
  readonly ticker: Ticker
  readonly hooks: { readonly preferences: ConfigForm<Preferences> }
}

type ClockProps = PropsRuntime<typeof TAIL> & PropsLocale<typeof NS> & InjectFace<ClockInjected>

export function RelativeClock({ turn, ticker, t, usePreferences }: ClockProps) {
  const enabled = usePreferences(form => form.value?.relative === true)
  const tail = useMemo(() => turn.data.source('turn-tail'), [turn.data])
  // DSH draws the clock from the same field; a Turn without a closing reply has none.
  const time = useSyncExternalStore(tail.subscribe, () => tail.getSnapshot()?.closing?.time)
  return enabled && time !== undefined ? <Overlay time={time} ticker={ticker} t={t} /> : null
}

function Overlay({ time, ticker, t }: { time: number } & Pick<ClockProps, 'ticker' | 't'>) {
  const anchor = useRef<HTMLSpanElement>(null)
  const subscribe = useCallback((notify: () => void) => ticker.subscribe(time, notify), [ticker, time])
  const label = useSyncExternalStore(
    subscribe, () => formatElapsed(elapsedSince(time, Date.now()), t('now'), t('language')),
  )

  useLayoutEffect(() => {
    const clock = nativeClock(anchor.current)
    if (clock === undefined) { warnOnce(); return }
    const toggle = () => { clock.toggleAttribute(ACTUAL) }
    clock.addEventListener('click', toggle)
    return () => {
      clock.removeEventListener('click', toggle)
      clock.removeAttribute(ACTUAL)
      clock.removeAttribute(RELATIVE)
    }
  }, [time])
  useLayoutEffect(() => { nativeClock(anchor.current)?.setAttribute(RELATIVE, label) }, [time, label])

  return <span ref={anchor} hidden />
}
