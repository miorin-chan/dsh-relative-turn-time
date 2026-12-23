import { withKnobsLabels } from '@miorin/dsh-plugin-knobs-ui'

export const NS = 'dsh-relative-turn-time'

/** `language` is the tag passed to `Intl.RelativeTimeFormat`; the other keys are visible text. */
export const LABELS = withKnobsLabels({
  en: {
    language: 'en',
    now: 'just now',
    heading: 'Reply time',
    relative: 'Show relative time by default',
    relativeHint: 'Point at the time to see when the reply finished. Turn this off to always show the actual time.',
  },
  zh: {
    language: 'zh-CN',
    now: '刚刚',
    heading: '完成时间',
    relative: '默认显示相对时间',
    relativeHint: '鼠标移到时间上可查看实际时间。关闭后始终显示实际时间。',
  },
  ja: {
    language: 'ja',
    now: 'たった今',
    heading: '完了時刻',
    relative: '既定で相対時刻を表示',
    relativeHint: '時刻にマウスを重ねると実際の時刻を確認できます。オフにすると常に実際の時刻を表示します。',
  },
  de: {
    language: 'de',
    now: 'gerade eben',
    heading: 'Antwortzeit',
    relative: 'Standardmäßig relative Zeit anzeigen',
    relativeHint: 'Fahren Sie mit der Maus über die Zeit, um die tatsächliche Uhrzeit zu sehen. Ist die Option aus, wird sie immer angezeigt.',
  },
  es: {
    language: 'es',
    now: 'ahora mismo',
    heading: 'Hora de la respuesta',
    relative: 'Mostrar la hora relativa de forma predeterminada',
    relativeHint: 'Pase el cursor sobre la hora para ver la hora real. Si lo desactiva, siempre se muestra la hora real.',
  },
  fr: {
    language: 'fr',
    now: 'à l’instant',
    heading: 'Heure de la réponse',
    relative: 'Afficher l’heure relative par défaut',
    relativeHint: 'Survolez l’heure pour voir l’heure réelle. Si vous désactivez cette option, l’heure réelle est toujours affichée.',
  },
  pt: {
    language: 'pt-BR',
    now: 'agora mesmo',
    heading: 'Horário da resposta',
    relative: 'Mostrar o horário relativo por padrão',
    relativeHint: 'Passe o mouse sobre o horário para ver o horário real. Se você desativar esta opção, o horário real será sempre exibido.',
  },
  ru: {
    language: 'ru',
    now: 'только что',
    heading: 'Время ответа',
    relative: 'По умолчанию показывать относительное время',
    relativeHint: 'Наведите указатель на время, чтобы увидеть точное время. Если выключить, всегда показывается точное время.',
  },
})

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    [NS]: keyof typeof LABELS.en
  }
}
