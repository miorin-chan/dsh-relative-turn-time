import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Config } from '../index.js'

test('relative time is on by default and changes without restarting the plugin', () => {
  for (const input of [undefined, {}, { relative: true }, { relative: false }]) {
    const result = Config['~standard'].validate(input)
    assert.equal(result.issues, undefined)
    assert.equal(result.value.relative.get(), input?.relative ?? true)
  }
})

test('a non-boolean preference is rejected at its field', () => {
  for (const relative of ['false', 0, {}]) {
    const result = Config['~standard'].validate({ relative })
    assert.equal(result.value, undefined)
    assert.ok(result.issues.some(issue => issue.path?.includes('relative')))
  }
})
