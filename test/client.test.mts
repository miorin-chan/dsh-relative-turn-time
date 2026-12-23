import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>')
let registration
dom.window.__ModuleLoader__ = { load(entry) { registration = entry } }
Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true })

const React = await import('react')
const runtime = await import('react/jsx-runtime')
const { createRoot } = await import('react-dom/client')
await import('../client.js')

const h = React.createElement
const ID = 'dsh-relative-turn-time'
const PACKAGE = `@miorin/${ID}`
const TAIL = 'conversation.chat.turnTail'
const SETTINGS = 'plugins.bundle.config'
const RELATIVE = 'data-dsh-relative-turn-time'
const ACTUAL = 'data-dsh-relative-turn-time-actual'
const now = new Date(2026, 11, 23, 14, 30).getTime()
const MINUTE = 60_000

assert.equal(registration.id, PACKAGE)
const plugin = registration.factory(name => {
  if (name === 'react') return React
  if (name === 'react/jsx-runtime') return runtime
  if (name === '@deepseek-ai/dsh-client-ui-primitives') {
    return {
      Switch: ({ label, checked, onChange, disabled }) =>
        h('button', { role: 'switch', 'aria-label': label, 'aria-checked': checked, disabled, onClick: () => onChange(!checked) }),
    }
  }
  throw new Error(`Unexpected module request: ${name}`)
})

function source(initial) {
  const listeners = new Set()
  let value = initial
  return {
    listeners,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
    getSnapshot: () => value,
    publish(next) { value = next; for (const listener of [...listeners]) listener() },
  }
}

/** A host with the services the plugin injects, rendering its slots the way DSH binds them. */
function activate(t, { form: initial = { status: 'ready', writable: true, value: { relative: true } }, reject = false } = {}) {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now })
  const effects = []
  const entries = new Map()
  const roots = []
  const writes = []
  let labels
  const form = source(initial)
  form.set = async (field, value) => {
    writes.push([field, value])
    if (reject) return false
    form.publish({ ...form.getSnapshot(), value: { [field]: value } })
    return true
  }
  plugin.apply({
    effect(install) { effects.push(install()) },
    configForms: { get(key) { assert.equal(key, ID); return form } },
    locale: { register(ns, table) { assert.equal(ns, ID); labels = table; return () => { labels = undefined } } },
    slots: {
      inject(_name, mount) { effects.push(mount()) },
      register(options, component) {
        entries.set(options.name, { options, component })
        return () => entries.delete(options.name)
      },
    },
  })
  const t9n = language => key => labels[language][key]
  const zh = t9n('zh')
  const bind = name => {
    const { hooks, ...rest } = entries.get(name).options.inject()
    return {
      ...rest,
      usePreferences: select => select(React.useSyncExternalStore(hooks.preferences.subscribe, hooks.preferences.getSnapshot)),
    }
  }
  const bound = new Map([TAIL, SETTINGS].map(name => [name, bind(name)]))
  const mount = element => {
    const container = document.body.appendChild(document.createElement('div'))
    const root = createRoot(container)
    React.act(() => root.render(element))
    roots.push(() => { React.act(() => root.unmount()); container.remove() })
    return { container, root }
  }
  let disposed = false
  const dispose = () => {
    if (disposed) return
    disposed = true
    for (const unmount of roots.splice(0)) unmount()
    for (const effect of effects.reverse()) effect()
  }
  t.after(() => { dispose(); mock.timers.reset() })
  return {
    form, writes, entries, dispose, labels: () => labels,
    /** The Turn tail as `TurnTailNodeView` and `MessageIconActions` lay it out. */
    tail({ time = now - 5 * MINUTE, clock = '14:25', language = zh } = {}) {
      const data = source(time === null ? { closing: null } : { closing: { time } })
      const turn = { data: { source: key => { assert.equal(key, 'turn-tail'); return data } } }
      const { component } = entries.get(TAIL)
      const view = mount(h('div', { 'data-turn-tail': 1 },
        h('div', { style: { display: 'contents' }, 'data-slot-item': '' },
          h(component, { ...bound.get(TAIL), turn, seq: 1, t: language })),
        h('div', { 'data-clock': 'end' },
          h('button', null, 'copy'),
          h('span', null, h('span', null, 'usage'), clock === null ? null : h('span', { id: 'clock' }, clock)))))
      return { ...view, data, clock: view.container.querySelector('#clock') }
    },
    settings(view = 'page') {
      return mount(h(entries.get(SETTINGS).component, { ...bound.get(SETTINGS), view, t: zh })).container
    },
  }
}

const marked = () => document.querySelectorAll(`[${RELATIVE}]`).length

test('the reply clock carries the relative time and keeps the native text for hovering', t => {
  const app = activate(t)
  const { clock } = app.tail()
  assert.equal(clock.getAttribute(RELATIVE), '5分钟前')
  assert.equal(clock.textContent, '14:25')
  assert.equal(marked(), 1)
})

test('the relative time follows the clock and the interface language', t => {
  const app = activate(t)
  const { clock } = app.tail({ time: now - 30_000 })
  assert.equal(clock.getAttribute(RELATIVE), '刚刚')
  React.act(() => mock.timers.tick(30_000))
  assert.equal(clock.getAttribute(RELATIVE), '1分钟前')
  React.act(() => mock.timers.tick(2 * MINUTE))
  assert.equal(clock.getAttribute(RELATIVE), '3分钟前')
  assert.equal(app.tail({ language: key => app.labels().en[key] }).clock.getAttribute(RELATIVE), '7 minutes ago')
})

test('switching the setting restores the native clock and brings the relative time back', t => {
  const app = activate(t)
  const { clock } = app.tail()
  const publish = relative => React.act(() => app.form.publish({ ...app.form.getSnapshot(), value: { relative } }))
  publish(false)
  assert.equal(clock.hasAttribute(RELATIVE), false)
  assert.equal(clock.textContent, '14:25')
  publish(true)
  assert.equal(clock.getAttribute(RELATIVE), '5分钟前')
})

test('nothing changes before the setting is known', t => {
  const app = activate(t, { form: { status: 'loading', writable: false, value: undefined } })
  assert.equal(app.tail().clock.hasAttribute(RELATIVE), false)
})

test('a tap toggles the actual time; a turn without a closing reply is left alone', t => {
  const app = activate(t)
  const { clock } = app.tail()
  clock.click()
  assert.equal(clock.hasAttribute(ACTUAL), true)
  clock.click()
  assert.equal(clock.hasAttribute(ACTUAL), false)
  app.tail({ time: null, clock: null })
  assert.equal(marked(), 1)
})

test('an unknown tail structure keeps the native text and warns once', t => {
  const warn = t.mock.method(console, 'warn', () => {})
  const app = activate(t)
  app.tail({ clock: null })
  app.tail({ clock: null })
  assert.equal(marked(), 0)
  assert.equal(warn.mock.callCount(), 1)
})

test('the plugin page saves the switch; the summary view stays empty', async t => {
  const app = activate(t)
  const page = app.settings()
  const toggle = () => page.querySelector('[role="switch"]')
  assert.equal(app.settings('summary').childElementCount, 0)
  assert.equal(toggle().getAttribute('aria-checked'), 'true')
  await React.act(async () => toggle().click())
  assert.deepEqual(app.writes, [['relative', false]])
  assert.equal(toggle().getAttribute('aria-checked'), 'false')
})

test('a refused save keeps the previous choice; a read-only profile cannot write', async t => {
  const app = activate(t, { reject: true })
  const page = app.settings()
  await React.act(async () => page.querySelector('[role="switch"]').click())
  assert.equal(page.querySelector('[role="switch"]').getAttribute('aria-checked'), 'true')
  assert.match(page.textContent, /未能保存设置/)
  React.act(() => app.form.publish({ status: 'ready', writable: false, value: { relative: true } }))
  assert.equal(page.querySelector('[role="switch"]').disabled, true)
  await React.act(async () => page.querySelector('.knobs-title').click())
  assert.equal(app.writes.length, 1)
})

test('every locale carries every label', t => {
  const labels = activate(t).labels()
  assert.deepEqual(Object.keys(labels).sort(), ['de', 'en', 'es', 'fr', 'ja', 'pt', 'ru', 'zh'])
  for (const table of Object.values(labels)) assert.deepEqual(Object.keys(table), Object.keys(labels.en))
})

test('disabling the plugin releases the clock, styles, slots and labels', t => {
  const app = activate(t)
  const { clock } = app.tail()
  assert.equal(document.querySelectorAll(`style[data-plugin="${PACKAGE}"]`).length, 1)
  app.dispose()
  assert.equal(clock.hasAttribute(RELATIVE), false)
  assert.equal(document.querySelectorAll(`style[data-plugin="${PACKAGE}"]`).length, 0)
  assert.equal(app.entries.size, 0)
  assert.equal(app.labels(), undefined)
  assert.equal(app.form.listeners.size, 0)
})
