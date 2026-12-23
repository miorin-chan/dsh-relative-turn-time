import assert from 'node:assert/strict'
import { chatNode, fixtureText, pointerAway, sendDraft, type Pilot } from '@miorin/dsh-plugin-shots'

const RELATIVE = 'data-dsh-relative-turn-time'
const clock = `document.querySelector('[data-turn-tail] > [data-clock="end"] [${RELATIVE}]')`

const pilot: Pilot = {
  locales: ['zh', 'en'],
  scenes: [{
    id: 'main',
    async capture(page, { locale, pick }) {
      // The fixture replies at once, so the page's clock runs ahead to give the reply an age.
      await page.eval(`(() => { const real = Date.now.bind(Date); Date.now = () => real() + 5.5 * 60_000 })()`)
      const { prompt, reply } = fixtureText(locale)
      await sendDraft(page, prompt)
      const relative = await page.waitFor(`${clock}?.getAttribute('${RELATIVE}')`)
      assert.equal(relative, pick('5分钟前', '5 minutes ago'))

      // Pointing at the clock swaps the two texts; this also rechecks the host structure after a DSH upgrade.
      const shown = `(() => {
        const native = getComputedStyle(${clock}).webkitTextFillColor !== 'rgba(0, 0, 0, 0)'
        const overlay = getComputedStyle(${clock}, '::before').opacity === '1'
        return native === overlay ? 'both or neither' : native ? 'actual' : 'relative'
      })()`
      assert.equal(await page.eval(shown), 'relative')
      assert.notEqual(await page.hover(clock), 'not-found')
      assert.equal(await page.eval(shown), 'actual')
      await page.eval('document.activeElement?.blur?.()')
      await pointerAway(page)
      assert.equal(await page.eval(shown), 'relative')
      return { finder: chatNode(reply), frame: [chatNode(reply), `${clock}.closest('[data-turn-tail]')`], padding: 10, witness: { relative } }
    },
  }],
}

export default pilot
