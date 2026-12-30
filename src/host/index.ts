import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-settings'
// Bundled from @deepseek-ai/schemastery 3.20.1, src/index.ts (object, boolean).
import z from '@deepseek-ai/schemastery'
import { disableAutoSettingsForm } from '@miorin/dsh-plugin-knobs-ui/host'

export interface Preferences {
  /** Show the relative time by default; off keeps the clock DSH ships. */
  relative: boolean
}

export const Config = z.object({
  relative: z.boolean().default(true).volatile(),
})

/** The plugin page draws its own switch, so the generated settings form stays off. */
export function apply(ctx: Pick<Context, 'fiber' | 'inject'>): void {
  disableAutoSettingsForm(ctx)
}
