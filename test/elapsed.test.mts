import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { createTicker, elapsedSince, formatElapsed, nextChange } from '../src/client/elapsed.ts'

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
const now = new Date(2026, 11, 23, 14, 30).getTime()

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

test('wording names single days and counts every other unit', () => {
  assert.equal(formatElapsed({ unit: 'now' }, '刚刚', 'zh-CN'), '刚刚')
  assert.equal(formatElapsed({ unit: 'minute', count: 5 }, '', 'zh-CN'), '5分钟前')
  assert.equal(formatElapsed({ unit: 'day', count: 1 }, '', 'zh-CN'), '昨天')
  assert.equal(formatElapsed({ unit: 'week', count: 1 }, '', 'zh-CN'), '1周前')
  assert.equal(formatElapsed({ unit: 'week', count: 1 }, '', 'en'), '1 week ago')
  assert.equal(formatElapsed({ unit: 'minute', count: 2 }, '', 'ru'), '2 минуты назад')
})

test('recent replies wake the timer on their own minute; old and future ones only cap it', () => {
  assert.equal(nextChange([], now), MINUTE)
  assert.equal(nextChange([now - 5 * MINUTE - 20 * SECOND], now), 40 * SECOND)
  assert.equal(nextChange([now - 70 * SECOND, now - 45 * SECOND], now), 15 * SECOND)
  assert.equal(nextChange([now - 3 * HOUR - 59 * SECOND, now + 59 * SECOND], now), MINUTE)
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
