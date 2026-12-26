import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { after, mock, test } from 'node:test'
import { build } from 'esbuild'
import {
  assertEightLocaleParity,
  createObservableSource,
  createTestConfigForm,
  createTestContext,
  installDomEnvironment,
  loadClientBundle,
} from '@miorin/dsh-plugin-test-kit'

const dom = installDomEnvironment({ fromUrl: import.meta.url })
after(() => { dom.restore() })

const ID = 'dsh-relative-turn-time'
const PACKAGE = `@miorin/${ID}`
const TAIL = 'conversation.chat.turnTail'
const SETTINGS = 'plugins.bundle.config'
const RELATIVE = 'data-dsh-relative-turn-time'
const ACTUAL = 'data-dsh-relative-turn-time-actual'
const now = new Date(2026, 11, 23, 14, 30).getTime()
const MINUTE = 60_000

const bundle = loadClientBundle(new URL('../client.js', import.meta.url), { expectedId: PACKAGE })
const h = bundle.react.createElement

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
    Tooltip: ({ children }: { children: unknown }) => children,
    useClipboardCopy: () => ({ copied: false, onCopy() {} }),
    useDismissOnOutsidePointer() {},
  }
  const primitives = new Proxy(standIns, {
    get(known, name) {
      if (name in known) return known[name as keyof typeof known]
      assert.match(String(name), /^Icon/, `DSH's reply row now uses ${String(name)}; add a stand-in that keeps its elements`)
      return () => null
    },
  })
  const module = { exports: {} as any }
  new Function('module', 'exports', 'require', outputFiles.find(({ path }) => path.endsWith('.js'))!.text)(
    module, module.exports, (name: string) => name === '@deepseek-ai/dsh-client-ui-primitives/client' ? primitives : require(name))
  return module.exports
}
const host = await loadHost()

interface RelativeTimePreferences {
  readonly relative: boolean
}

/** A host with the services the plugin injects, rendering its slots the way DSH binds them. */
function activate(t: test.TestContext, {
  form: initial = { status: 'ready' as const, writable: true, value: { relative: true } as RelativeTimePreferences },
  reject = false,
}: {
  form?: { status: 'loading' | 'ready' | 'unavailable'; writable: boolean; value: RelativeTimePreferences | undefined }
  reject?: boolean
} = {}) {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now })
  const form = createTestConfigForm<RelativeTimePreferences>(initial.value, {
    status: initial.status,
    writable: initial.writable,
    rejectWrites: reject,
  })
  const ctx = createTestContext({ fiberId: ID })
  ctx.configForms.register(ID, form)
  bundle.plugin.apply(ctx)

  const roots = bundle.createRootManager()
  const t9n = (language: string) => (key: string) => ctx.locale.getNamespace(ID)?.[language]?.[key] ?? key
  const zh = t9n('zh')

  let disposed = false
  const dispose = () => {
    if (disposed) return
    disposed = true
    roots.unmountAll()
    ctx.disposeSync()
    ctx.assertClean([form])
  }
  t.after(() => { try { dispose() } finally { mock.timers.reset() } })

  return {
    form,
    writes: form.setCalls,
    slots: ctx.slots,
    dispose,
    labels: () => ctx.locale.getNamespace(ID),
    /** One finished Turn, drawn by DSH's own component unless `layout` replaces it. */
    tail({ time = now - 5 * MINUTE, language = 'zh', usage = true, layout = host.TurnTailNodeView }: {
      time?: number | null
      language?: string
      usage?: boolean
      layout?: any
    } = {}) {
      const closing = time === null ? null : { time, blocks: [], finalNode: { seq: 1, messageId: 'm1' } }
      const tokenUsage = { uncachedInputTokens: 9, outputTokens: 6, totalTokens: 15 }
      const data = createObservableSource({ turn: 1, seq: 1, closing, branchUnavailable: false, tokenUsage })
      const turn = { data: { source: (key: string) => { assert.equal(key, 'turn-tail'); return data } } }
      const tailEntry = ctx.slots.require(TAIL)
      const view = roots.mount(h(layout, {
        node: { kind: 'turn-tail', data: data.getSnapshot(), location: { kind: 'turn', turn } },
        openFile() {}, forkAt() {},
        // Shared words such as “copy” live in another DSH table; their keys are enough here.
        t: (key: string, params: Record<string, string> = {}) =>
          (host.labels[language][key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => params[name]),
        useAccess: () => true,
        useChat: (select: (state: any) => any) => select({ locations: { getTurn: () => [] }, nodes: new Map(), timeline: { turnOrder: [1] } }),
        usePerformanceUsage: (select: (state: string) => any) => select(usage ? 'detailed' : 'compact'),
        renderSlot: (name: string, owner: Record<string, unknown>) => name === TAIL
          ? bundle.createSlotElement(tailEntry, { ownerProps: { ...owner, t: t9n(language) } })
          : h('button', null, 'another plugin'),
      }))
      return { ...view, clock: view.container.querySelector<HTMLElement>(`[${RELATIVE}]`) }
    },
    settings(view: 'summary' | 'page' = 'page') {
      return roots.mountSlot(ctx.slots.require(SETTINGS), {
        ownerProps: { view, t: zh },
      }).container
    },
  }
}

const marked = () => document.querySelectorAll(`[${RELATIVE}]`).length

test('DSH still draws the reply clock where the plugin looks for it', t => {
  const warn = t.mock.method(console, 'warn', () => {})
  const app = activate(t)
  const times: Array<[number, RegExp]> = [
    [now - 5 * MINUTE, /^14:25$/],
    [new Date(2026, 11, 21, 9, 5).getTime(), /^(?:12\D+21|21\D+12)\D* 09:05$/],
    [new Date(2025, 0, 2, 23, 59).getTime(), /^(?:2025\D+1\D+2|2\D+1\D+2025|1\D+2\D+2025)\D* 23:59$/],
  ]
  const labels = app.labels()!
  for (const language of Object.keys(labels)) {
    for (const [time, native] of times) {
      for (const usage of [true, false]) {
        const { clock, container } = app.tail({ time, language, usage })
        assert.ok(clock, `DSH changed the reply row (${language}). `
          + `Update nativeClock in src/client/clock.tsx to match:\n${container.innerHTML}`)
        assert.match(clock.textContent ?? '', native)
      }
    }
  }
  assert.equal(marked(), Object.keys(labels).length * times.length * 2)
  assert.equal(warn.mock.callCount(), 0)
})

test('the reply clock carries the relative time and keeps the native text for hovering', t => {
  const app = activate(t)
  const { clock } = app.tail()
  assert.ok(clock)
  assert.equal(clock.getAttribute(RELATIVE), '5分钟前')
  assert.equal(clock.textContent, '14:25')
  assert.equal(marked(), 1)
})

test('the relative time follows the clock and the interface language', t => {
  const app = activate(t)
  const { clock } = app.tail({ time: now - 30_000 })
  assert.ok(clock)
  assert.equal(clock.getAttribute(RELATIVE), '刚刚')
  bundle.react.act!(() => mock.timers.tick(30_000))
  assert.equal(clock.getAttribute(RELATIVE), '1分钟前')
  bundle.react.act!(() => mock.timers.tick(2 * MINUTE))
  assert.equal(clock.getAttribute(RELATIVE), '3分钟前')
  assert.equal(app.tail({ language: 'en' }).clock?.getAttribute(RELATIVE), '7 minutes ago')
})

test('switching the setting restores the native clock and brings the relative time back', t => {
  const app = activate(t)
  const { clock } = app.tail()
  assert.ok(clock)
  const publish = (relative: boolean) => bundle.react.act!(() => app.form.replaceValue({ relative }))
  publish(false)
  assert.equal(clock.hasAttribute(RELATIVE), false)
  assert.equal(clock.textContent, '14:25')
  publish(true)
  assert.equal(clock.getAttribute(RELATIVE), '5分钟前')
})

test('nothing changes before the setting is known', t => {
  const app = activate(t, { form: { status: 'loading', writable: false, value: undefined } })
  assert.match(app.tail().container.textContent ?? '', /14:25$/)
  assert.equal(marked(), 0)
})

test('a tap toggles the actual time; a turn without a closing reply is left alone', t => {
  const app = activate(t)
  const { clock } = app.tail()
  assert.ok(clock)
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
  const layout = ({ node, renderSlot }: any) => h('div', { 'data-turn-tail': 1 },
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
  const toggle = () => page.querySelector<HTMLButtonElement>('[role="switch"]')!
  assert.equal(app.settings('summary').childElementCount, 0)
  assert.equal(toggle().getAttribute('aria-checked'), 'true')
  await bundle.react.act!(async () => toggle().click())
  assert.deepEqual(app.writes, [['relative', false]])
  assert.equal(toggle().getAttribute('aria-checked'), 'false')
})

test('a refused save keeps the previous choice; a read-only profile cannot write', async t => {
  const app = activate(t, { reject: true })
  const page = app.settings()
  await bundle.react.act!(async () => page.querySelector<HTMLButtonElement>('[role="switch"]')!.click())
  assert.equal(page.querySelector<HTMLButtonElement>('[role="switch"]')!.getAttribute('aria-checked'), 'true')
  assert.match(page.textContent ?? '', /未能保存设置/)
  bundle.react.act!(() => app.form.publish({ status: 'ready', writable: false, value: { relative: true } }))
  assert.equal(page.querySelector<HTMLButtonElement>('[role="switch"]')!.disabled, true)
  await bundle.react.act!(async () => page.querySelector<HTMLElement>('.knobs-title')!.click())
  assert.equal(app.writes.length, 1)
})

test('every locale carries every label', t => {
  assertEightLocaleParity(activate(t).labels())
})

test('disabling the plugin releases the clock, styles, slots and labels', t => {
  const app = activate(t)
  const { clock } = app.tail()
  assert.ok(clock)
  assert.equal(document.querySelectorAll(`style[data-plugin="${PACKAGE}"]`).length, 1)
  app.dispose()
  assert.equal(clock.hasAttribute(RELATIVE), false)
  assert.equal(document.querySelectorAll(`style[data-plugin="${PACKAGE}"]`).length, 0)
  assert.equal(app.slots.size, 0)
  assert.equal(app.labels(), undefined)
  assert.equal(app.form.listenerCount, 0)
})
