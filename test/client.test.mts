import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mock, test } from 'node:test'
import { build } from 'esbuild'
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

/**
 * The host fixture: DSH's own Turn tail and labels, so that a changed reply row fails here instead of silently leaving
 * the actual time on screen. `sync-types --check` keeps the package on the version of the running DSH.
 * Read from the sources in @deepseek-ai/dsh-client-ui-chat, because its browser entry exports neither.
 */
async function loadHost() {
  const { outputFiles } = await build({
    stdin: {
      resolveDir: import.meta.dirname,
      contents: `
        export { TurnTailNodeView } from '@deepseek-ai/dsh-client-ui-chat/src/client/chat/TurnTailNodeView.tsx'
        export * as labels from '@deepseek-ai/dsh-client-ui-chat/src/client/locale.ts'`,
    },
    bundle: true, format: 'cjs', jsx: 'automatic', write: false, outdir: 'host',
    external: ['react', 'react-dom', 'react/jsx-runtime', '@deepseek-ai/dsh-client-ui-primitives/client'],
  })
  const require = createRequire(import.meta.url)
  // A tooltip adds no element around its button, and the icons sit inside the buttons, so stand-ins keep the row's shape.
  const standIns = {
    Tooltip: ({ children }) => children, useClipboardCopy: () => ({ copied: false, onCopy() {} }), useDismissOnOutsidePointer() {},
  }
  const primitives = new Proxy(standIns, {
    get(known, name) {
      if (name in known) return known[name]
      assert.match(String(name), /^Icon/, `DSH's reply row now uses ${String(name)}; add a stand-in that keeps its elements`)
      return () => null
    },
  })
  const module = { exports: {} }
  new Function('module', 'exports', 'require', outputFiles.find(({ path }) => path.endsWith('.js')).text)(
    module, module.exports, name => name === '@deepseek-ai/dsh-client-ui-primitives/client' ? primitives : require(name))
  return module.exports
}
const host = await loadHost()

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
    /** One finished Turn, drawn by DSH's own component unless `layout` replaces it. */
    tail({ time = now - 5 * MINUTE, language = 'zh', usage = true, layout = host.TurnTailNodeView } = {}) {
      const closing = time === null ? null : { time, blocks: [], finalNode: { seq: 1, messageId: 'm1' } }
      const tokenUsage = { uncachedInputTokens: 9, outputTokens: 6, totalTokens: 15 }
      const data = source({ turn: 1, seq: 1, closing, branchUnavailable: false, tokenUsage })
      const turn = { data: { source: key => { assert.equal(key, 'turn-tail'); return data } } }
      const { component } = entries.get(TAIL)
      const view = mount(h(layout, {
        node: { kind: 'turn-tail', data: data.getSnapshot(), location: { kind: 'turn', turn } },
        openFile() {}, forkAt() {},
        // Shared words such as “copy” live in another DSH table; their keys are enough here.
        t: (key, params = {}) => (host.labels[language][key] ?? key).replace(/\{(\w+)\}/g, (_, name) => params[name]),
        useAccess: () => true,
        useChat: select => select({ locations: { getTurn: () => [] }, nodes: new Map(), timeline: { turnOrder: [1] } }),
        usePerformanceUsage: select => select(usage ? 'detailed' : 'compact'),
        renderSlot: (name, owner) => name === TAIL
          ? h(component, { ...bound.get(TAIL), ...owner, t: t9n(language) })
          : h('button', null, 'another plugin'),
      }))
      return { ...view, clock: view.container.querySelector(`[${RELATIVE}]`) }
    },
    settings(view = 'page') {
      return mount(h(entries.get(SETTINGS).component, { ...bound.get(SETTINGS), view, t: zh })).container
    },
  }
}

const marked = () => document.querySelectorAll(`[${RELATIVE}]`).length

test('DSH still draws the reply clock where the plugin looks for it', t => {
  const warn = t.mock.method(console, 'warn', () => {})
  const app = activate(t)
  const times = [
    [now - 5 * MINUTE, /^14:25$/],
    [new Date(2026, 11, 21, 9, 5).getTime(), /^(?:12\D+21|21\D+12)\D* 09:05$/],
    [new Date(2025, 0, 2, 23, 59).getTime(), /^(?:2025\D+1\D+2|2\D+1\D+2025|1\D+2\D+2025)\D* 23:59$/],
  ]
  for (const language of Object.keys(app.labels())) {
    for (const [time, native] of times) {
      for (const usage of [true, false]) {
        const { clock, container } = app.tail({ time, language, usage })
        assert.ok(clock, `DSH changed the reply row (${language}). `
          + `Update nativeClock in src/client/clock.tsx to match:\n${container.innerHTML}`)
        assert.match(clock.textContent, native)
      }
    }
  }
  assert.equal(marked(), Object.keys(app.labels()).length * times.length * 2)
  assert.equal(warn.mock.callCount(), 0)
})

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
  assert.equal(app.tail({ language: 'en' }).clock.getAttribute(RELATIVE), '7 minutes ago')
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
  assert.match(app.tail().container.textContent, /14:25$/)
  assert.equal(marked(), 0)
})

test('a tap toggles the actual time; a turn without a closing reply is left alone', t => {
  const app = activate(t)
  const { clock } = app.tail()
  clock.click()
  assert.equal(clock.hasAttribute(ACTUAL), true)
  clock.click()
  assert.equal(clock.hasAttribute(ACTUAL), false)
  app.tail({ time: null })
  assert.equal(marked(), 1)
})

test('an unknown tail structure keeps the native text and warns once', t => {
  const warn = t.mock.method(console, 'warn', () => {})
  const app = activate(t)
  const layout = ({ node, renderSlot }) => h('div', { 'data-turn-tail': 1 },
    renderSlot(TAIL, { turn: node.location.turn }), h('footer', null, h('time', null, '14:25')))
  app.tail({ layout })
  const { container } = app.tail({ layout })
  assert.equal(container.textContent, '14:25')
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
