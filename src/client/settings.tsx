import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import { Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ConfigForm } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { KnobRow, KnobsPanel, knobsFeedbackKey, knobsFeedbackTone, useKnobSave } from '@miorin/dsh-plugin-knobs-ui'
import { useId } from 'react'
import type { Preferences } from '../host'
import type { NS } from './labels'

export const SETTINGS = 'plugins.bundle.config'
export const PACKAGE = '@miorin/dsh-relative-turn-time'

export interface SettingsInjected {
  readonly write: (relative: boolean) => Promise<boolean>
  readonly hooks: { readonly preferences: ConfigForm<Preferences> }
}

type SettingsProps = PropsRuntime<typeof SETTINGS> & PropsLocale<typeof NS> & InjectFace<SettingsInjected>

/** The plugin page's switch between the relative time and the clock DSH ships. */
export function Settings({ view, t, write, usePreferences }: SettingsProps) {
  const { status, writable, value } = usePreferences(form => form)
  const save = useKnobSave(write)
  const description = useId()
  if (view !== 'page') return null

  const saving = save.pending !== undefined
  const disabled = status !== 'ready' || !writable || saving
  const checked = save.pending ?? value?.relative === true
  const toggle = () => { if (!disabled) void save.commit(!checked) }
  const feedback = knobsFeedbackKey({ status, writable, saving, failed: save.failed })
  return (
    <KnobsPanel scope={PACKAGE} heading={t('heading')}>
      <KnobRow
        title={t('relative')}
        onTitleClick={disabled ? undefined : toggle}
        description={t('relativeHint')}
        descriptionId={description}
        feedback={feedback && { text: t(feedback), tone: knobsFeedbackTone(feedback) }}
        control={<Switch label={t('relative')} checked={checked} onChange={toggle} disabled={disabled} describedBy={description} />}
      />
    </KnobsPanel>
  )
}
