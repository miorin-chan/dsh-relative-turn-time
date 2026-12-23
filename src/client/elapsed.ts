/** Elapsed-time wording and the shared timer that keeps it current. */

const MINUTE = 60_000
const HOUR = 60 * MINUTE

/** How long ago an instant was, in the unit a reader would pick. */
export type Elapsed =
  | { readonly unit: 'now' }
  | { readonly unit: 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year', readonly count: number }

/** Local calendar days between two instants; rounding absorbs daylight-saving shifts. */
function calendarDays(from: number, to: number): number {
  const midnight = (ms: number) => new Date(ms).setHours(0, 0, 0, 0)
  return Math.round((midnight(to) - midnight(from)) / (24 * HOUR))
}

/**
 * Measure elapsed time. From 24 hours on it counts calendar days, so “yesterday” always names the previous date.
 * An instant ahead of the local clock counts as now.
 */
export function elapsedSince(time: number, now: number): Elapsed {
  const elapsed = now - time
  if (elapsed < MINUTE) return { unit: 'now' }
  if (elapsed < HOUR) return { unit: 'minute', count: Math.floor(elapsed / MINUTE) }
  if (elapsed < 24 * HOUR) return { unit: 'hour', count: Math.floor(elapsed / HOUR) }
  // When clocks go back, 24 hours can pass within one date.
  const days = Math.max(1, calendarDays(time, now))
  if (days < 7) return { unit: 'day', count: days }
  if (days < 30) return { unit: 'week', count: Math.floor(days / 7) }
  if (days < 365) return { unit: 'month', count: Math.floor(days / 30) }
  return { unit: 'year', count: Math.floor(days / 365) }
}

/**
 * Word an elapsed time.
 * @param now - Text for the first minute.
 * @param language - BCP 47 tag of the interface language.
 */
export function formatElapsed(elapsed: Elapsed, now: string, language: string): string {
  if (elapsed.unit === 'now') return now
  // Only days have unambiguous names: “last week” could be two or thirteen days ago.
  const numeric = elapsed.unit === 'day' ? 'auto' : 'always'
  return new Intl.RelativeTimeFormat(language, { numeric }).format(-elapsed.count, elapsed.unit)
}

/**
 * Delay until a label may change. Replies from the last hour turn exactly on their own minute;
 * the one-minute cap covers older ones and recovers after the computer sleeps.
 */
export function nextChange(times: Iterable<number>, now: number): number {
  let delay = MINUTE
  for (const time of times) {
    const elapsed = now - time
    if (elapsed >= 0 && elapsed < HOUR) delay = Math.min(delay, MINUTE - elapsed % MINUTE)
  }
  return delay
}

export interface Ticker {
  /** Call `notify` whenever the label of `time` may have changed. */
  subscribe(time: number, notify: () => void): () => void
}

/** One timer for every mounted clock; it runs only while a clock is subscribed. */
export function createTicker(): Ticker {
  const clocks = new Set<{ readonly time: number, readonly notify: () => void }>()
  let timer: ReturnType<typeof setTimeout> | undefined
  const schedule = () => {
    clearTimeout(timer)
    timer = clocks.size === 0
      ? undefined
      : setTimeout(tick, nextChange([...clocks].map(clock => clock.time), Date.now()))
  }
  const tick = () => {
    for (const clock of [...clocks]) clock.notify()
    schedule()
  }
  return {
    subscribe(time, notify) {
      const clock = { time, notify }
      clocks.add(clock)
      schedule()
      return () => {
        clocks.delete(clock)
        schedule()
      }
    },
  }
}
