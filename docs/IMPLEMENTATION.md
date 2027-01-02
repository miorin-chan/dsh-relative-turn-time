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
- 所有时间共用一个定时器。一小时内的回复在各自满整分钟时更新，满 24 小时和之后的本地零点也会触发更新。
  其余变化最迟一分钟更新一次，没有时间显示时不计时。
- 开关写入 Host 的 volatile 配置 `relative`（默认 `true`），经 `configForms` 实时读写。
  设置读取完成前保持原生时间。

## 依赖的宿主内部结构

来自 `@deepseek-ai/dsh-client-ui-chat` 的 `TurnTailNodeView.tsx` 与 `MessageIconActions.tsx`：

- 回合末尾的根元素带 `data-turn-tail`，其直接子元素 `[data-clock="end"]` 是操作行。
- 操作行最后一个 `span` 的最后一个 `span` 是时间，文字以 24 小时制 `HH:mm` 结尾。

结构对不上时插件保留原生时间，并在控制台提示一次。
用户很难注意到这种回退，所以由夹具在开发检查中提前报错。

[客户端测试](../test/client.test.mts)用 `esbuild` 载入 `@deepseek-ai/dsh-client-ui-chat` 源码中的 `TurnTailNodeView`
与文案表，让插件在 DSH 自己渲染的回合末尾里找时间，覆盖八种语言、当天与更早的日期，以及有无用量标签。
找不到时测试失败，并打印当时的 DOM。
基础组件（提示气泡、图标等）用替身；DSH 用到新的基础组件时测试同样失败，需要补一个保持元素结构的替身。
类型包版本由 `sync-types --check` 钉到运行中的 DSH，因此升级后不重钉就无法通过检查，重钉后夹具测的就是新版组件。
夹具不加载样式，悬停和遮盖效果仍由下面的截图脚本在真实浏览器中核对。

## 升级 DSH 后复查

1. 运行 `node scripts/sync-types.mjs`，按它打印的命令重钉版本，再运行 `pnpm run check`。
   提示 “DSH changed the reply row” 时，按打印的 DOM 更新 `src/client/clock.tsx` 中的 `nativeClock`。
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

同日用内存中改动的 DSH 源码验证夹具：两个 `data-` 属性改名、时间外多包一层、时间后多一个标签、时间移到最前、
改成 12 小时制，六种改动均使测试失败，未改动时通过。
