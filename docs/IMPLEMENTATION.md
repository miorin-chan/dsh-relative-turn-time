# 实现说明

产品体验与成功标准见[产品设计](../DESIGN.md)。

## 接入方式

DSH 没有为回复末尾的完成时间提供插槽，公开接口只能给出数据，画面要借助宿主的 DOM：

- **数据走公开接口。** `conversation.chat.turnTail` 插槽提供当前回合，
  `turn.data.source('turn-tail')` 的 `closing.time` 就是原生时间所用的字段。
- **画面是一处 hack。** 插槽条目只渲染一个隐藏锚点，由它找到同一回合里的原生时间元素，写入一个 `data-` 属性。
  样式表用 `::before` 画出相对时间，并把原生文字设为透明。
  插件不增删、不改写宿主的节点，悬停时只切换两段文字的可见性。

另一种做法是用同名 key 替换整个 `turn-tail` 渲染器。
那需要复制 DSH 的操作行，其他插件的按钮也依赖它，因此没有采用。

`::after` 以零高度占住相对时间的宽度。
元素宽度取两段文字中较长的一段，指针停在边缘时不会因为换成短文字而移出元素、来回闪烁。

## 更新与设置

- `src/client/elapsed.ts` 选择单位，文字由 `Intl.RelativeTimeFormat` 生成，「刚刚」取自插件文案。
- 所有时间共用一个定时器。一小时内的回复在各自满整分钟时更新，其余最迟一分钟更新一次；没有时间显示时不计时。
- 开关写入 Host 的 volatile 配置 `relative`（默认 `true`），经 `configForms` 实时读写。
  设置读取完成前保持原生时间。

## 依赖的宿主内部结构

来自 `@deepseek-ai/dsh-client-ui-chat` 的 `TurnTailNodeView.tsx` 与 `MessageIconActions.tsx`：

- 回合末尾的根元素带 `data-turn-tail`，其直接子元素 `[data-clock="end"]` 是操作行。
- 操作行最后一个 `span` 的最后一个 `span` 是时间，文字以 24 小时制 `HH:mm` 结尾。

结构对不上时插件保留原生时间，并在控制台提示一次。

## 升级 DSH 后复查

1. 运行 `npm run check`。
2. 在工作区根目录运行 `node tools/dsh-shots.mts dsh-relative-turn-time`。
   脚本在一次性 DSH Web 中发一条消息，核对相对时间和真实鼠标悬停的切换，再拍下截图。
   加 `--write` 更新预览图。
3. 在插件详情页切换开关，确认已打开的会话立即变化。

## 验证记录

2026-12-23 在一次性 DSH Web 环境中以浅色和深色各验证一遍：两轮回复的相对时间、悬停切换（含较长文字的边缘）、
较早回复的整行显隐、开关即时生效与刷新后保留、390 px 触屏点按切换且不溢出、停用后恢复，控制台无错误。
桌面版窗口未单独验证。

同日在一次性环境中与 Atlas Profile 及 `dsh-message-translate`、`dsh-session-rewind`、`dsh-session-caesura`、
`dsh-session-distill`、`dsh-next-actions` 同时启用：相对时间与悬停切换正常；插件列在「会话整理」分组中，
从那里关闭后原生时间恢复，再开启后相对时间恢复，控制台无错误。
