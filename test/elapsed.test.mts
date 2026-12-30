import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { createTicker, elapsedSince, formatElapsed, nextChange } from '../src/client/elapsed.ts'

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
const now = new Date(2026, 11, 23, 14, 30).getTime()

function useTimeZone(t: test.TestContext, zone: string) {
  const previous = process.env.TZ
  process.env.TZ = zone
  t.after(() => {
    if (previous === undefined) delete process.env.TZ
    else process.env.TZ = previous
  })
}

test('the first day counts elapsed minutes and hours', () => {
  const cases = [
    [0, { unit: 'now' }],
    [59 * SECOND, { unit: 'now' }],
    [MINUTE, { unit: 'minute', count: 1 }],
    [HOUR - 1, { unit: 'minute', count: 59 }],
    [HOUR, { unit: 'hour', count: 1 }],
    [24 * HOUR - 1, { unit: 'hour', count: 23 }],
  ] as const
  for (const [ago, expected] of cases) assert.deepEqual(elapsedSince(now - ago, now), expected)
})

test('a time ahead of the local clock reads as now, never as a negative age', () => {
  assert.deepEqual(elapsedSince(now + 5 * MINUTE, now), { unit: 'now' })
})

test('older replies count calendar days, so yesterday is always the previous date', () => {
  const at = (month: number, day: number, hour: number) => new Date(2026, month - 1, day, hour).getTime()
  assert.deepEqual(elapsedSince(at(12, 22, 14), now), { unit: 'day', count: 1 })
  // 39 hours ago, yet two dates back.
  assert.deepEqual(elapsedSince(at(12, 21, 23), now), { unit: 'day', count: 2 })
  assert.deepEqual(elapsedSince(at(12, 17, 9), now), { unit: 'day', count: 6 })
  assert.deepEqual(elapsedSince(at(12, 16, 9), now), { unit: 'week', count: 1 })
  assert.deepEqual(elapsedSince(at(11, 23, 9), now), { unit: 'month', count: 1 })
  assert.deepEqual(elapsedSince(at(1, 2, 9), now), { unit: 'month', count: 11 })
  assert.deepEqual(elapsedSince(new Date(2025, 11, 23, 9).getTime(), now), { unit: 'year', count: 1 })
})

test('Detroit fall back keeps 24 elapsed hours on the same date until midnight', t => {
  useTimeZone(t, 'America/Detroit')
  const time = Date.parse('2026-11-01T00:05:00-04:00')
  const late = Date.parse('2026-11-01T23:10:00-05:00')
  const midnight = Date.parse('2026-11-02T00:00:00-05:00')
  assert.equal(formatElapsed(elapsedSince(time, late), '', 'zh-CN'), '24小时前')
  assert.deepEqual(elapsedSince(time, midnight - 1), { unit: 'hour', count: 24 })
  assert.deepEqual(elapsedSince(time, midnight), { unit: 'day', count: 1 })
})

test('Detroit spring forward keeps hours across a 23-hour day, then counts local dates', t => {
  useTimeZone(t, 'America/Detroit')
  const time = Date.parse('2026-03-08T00:00:00-05:00')
  const midnight = Date.parse('2026-03-09T00:00:00-04:00')
  assert.deepEqual(elapsedSince(time, midnight), { unit: 'hour', count: 23 })
  assert.deepEqual(elapsedSince(time, midnight + HOUR), { unit: 'day', count: 1 })
  assert.deepEqual(elapsedSince(time, midnight + 24 * HOUR), { unit: 'day', count: 2 })
})

test('ordinary midnight without DST keeps short ages and uses the local date for older replies', t => {
  useTimeZone(t, 'Asia/Shanghai')
  const midnight = Date.parse('2027-01-01T00:00:00+08:00')
  assert.deepEqual(elapsedSince(midnight - MINUTE, midnight), { unit: 'minute', count: 1 })
  assert.deepEqual(elapsedSince(midnight - 24 * HOUR, midnight), { unit: 'day', count: 1 })
  assert.deepEqual(elapsedSince(midnight - 24 * HOUR - 1, midnight), { unit: 'day', count: 2 })
})

test('wording names single days and counts every other unit', () => {
  assert.equal(formatElapsed({ unit: 'now' }, '刚刚', 'zh-CN'), '刚刚')
  assert.equal(formatElapsed({ unit: 'minute', count: 5 }, '', 'zh-CN'), '5分钟前')
  assert.equal(formatElapsed({ unit: 'day', count: 1 }, '', 'zh-CN'), '昨天')
  assert.equal(formatElapsed({ unit: 'week', count: 1 }, '', 'zh-CN'), '1周前')
  assert.equal(formatElapsed({ unit: 'week', count: 1 }, '', 'en'), '1 week ago')
  assert.equal(formatElapsed({ unit: 'minute', count: 2 }, '', 'ru'), '2 минуты назад')
})

test('recent replies wake the timer on their own minute, with a one-minute cap otherwise', () => {
  assert.equal(nextChange([], now), MINUTE)
  assert.equal(nextChange([now - 5 * MINUTE - 20 * SECOND], now), 40 * SECOND)
  assert.equal(nextChange([now - 70 * SECOND, now - 45 * SECOND], now), 15 * SECOND)
  assert.equal(nextChange([now - 3 * HOUR - 59 * SECOND, now + 59 * SECOND], now), MINUTE)
})

test('the timer wakes at the 24-hour threshold and local midnight even between minute ticks', t => {
  useTimeZone(t, 'America/Detroit')
  const time = Date.parse('2026-11-01T00:05:00-04:00')
  const midnight = Date.parse('2026-11-02T00:00:00-05:00')
  assert.equal(nextChange([time], time + 24 * HOUR - SECOND), SECOND)
  assert.equal(nextChange([time], midnight - SECOND), SECOND)
  assert.equal(nextChange([time], midnight), MINUTE)
})

test('one timer serves every clock and stops with the last one', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now })
  try {
    const ticker = createTicker()
    const calls: string[] = []
    const stopRecent = ticker.subscribe(now - 45 * SECOND, () => calls.push('recent'))
    const stopOld = ticker.subscribe(now - 3 * HOUR, () => calls.push('old'))
    mock.timers.tick(14 * SECOND)
    assert.deepEqual(calls, [])
    mock.timers.tick(SECOND)
    assert.deepEqual(calls, ['recent', 'old'])
    stopRecent()
    mock.timers.tick(MINUTE)
    assert.deepEqual(calls, ['recent', 'old', 'old'])
    stopOld()
    mock.timers.tick(10 * MINUTE)
    assert.equal(calls.length, 3)
  } finally {
    mock.timers.reset()
  }
})
