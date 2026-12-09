# Bobby 个性化设计（spec）

**日期**：2026-12-09
**状态**：待用户审阅
**作者**：QoderCN（与用户逐节确认）
**实现对象**：`/Users/zz/work/ultraman-english/index.html`（单文件、零依赖、`file://` 可离线）

## 1. 目标

把用户儿子的英文名 **Bobby** 变成游戏里的一等公民：标题、HUD、表扬语（文字+语音）、
答对后的例句行四处出现，让 3–6 岁的孩子听到"有人在叫我的名字"。名字可在设置里改
（默认 `Bobby`），但**带名字的预生成音频只服务 Bobby**——改名后文字跟随、音频退回
现有无名版短语，绝不降级到浏览器 TTS 的系统音。

## 2. 非目标（明确不做）

- 多孩子档案 / profile 切换（会牵动存档结构）。
- 句子的语音朗读（745 词 × 句型不可生成；浏览器 TTS 会造成 Jessica/系统音混声）。
- 自动模板生成句子（词库无词性/冠词信息，必产出 "a milk" 这类错误语言输入）。
- safe-area inset 修复、HUD 心形/读数重叠修复**不属于本特性**；但后者是本特性的
  **前置任务**（见 §6 依赖顺序）。

## 3. 数据与持久化

- 键：`ultraWordBattle.settings.v1`（与 `soundOn`/`echoOn`/`vibrateOn` 同一家，
  `Store.settings`，`:1016` 附近）。**不碰 `progress` 与 `meta`**：名字不是进度。
- 读取校验（`playerName()` 唯一出口）：非字符串/空/纯空白 → `'Bobby'`；trim；
  截断到 **12 字符**（HUD 标签与副标题的排版上限；超长名字被裁而不是撑破界面）。
- 设置面板加一个真实 `<input>` 覆盖层（canvas 内画键盘对家长无意义）：仅面板打开时
  挂到 DOM，`blur`/回车即写盘并 `relayout()`。面板关闭必须移除节点。
- 统一重置（spec 5，`:1092`）本就保留 `settings.v1` 一个字节不动——重置后名字仍在，
  这是刻意的：孩子不会因误触重置而"丢掉自己的游戏"。

## 4. 呈现

### 4.1 标题页（`drawTitle`，`:5375`）

> **后续修订（2026-12-09，用户裁定）：本节原裁定作废。**
> 原裁定「主标题 `ULTRA WORD BATTLE` 保留（品牌名不被单个用户吃掉）」由用户在同日
> 明确撤销，改为把大标题换成给孩子的加油语。四个落点一起改，缺一处就是两个品牌并存：
>
> | 落点 | 改前 | 改后 |
> |---|---|---|
> | 画面大标题 `titleText`（`:5564`） | `ULTRA WORD BATTLE` | `GO BOBBY` |
> | `<title>`（`:15`，浏览器标签页） | `Ultraman Word Battle` | `GO Bobby` |
> | `apple-mobile-web-app-title`（`:8`，iPad 主屏） | `Word Battle` | `GO Bobby` |
> | `manifest.json` 的 `name` / `short_name` | `Ultraman Word Battle` / `Word Battle` | 均为 `GO Bobby` |
>
> 大小写分工：画面用全大写（沿用 `fitFontSize` + 900 字重的描边大字排版，无大小写敏感
> 逻辑），系统入口名用 `GO Bobby` 首字母大写。副行 `Speak · Aim · Defeat the Monster!`
> 与 `{name}'s Word Battle` **不动**——后者是「谁的游戏」，前者是玩法说明，两行各司其职。
> 旧品牌串必须在画面彻底退场（`tests/name.test.js` 钉住），否则与 `Bobby's Word Battle`
> 上下两行大字打架。
>
> 排版风险已实测：大标题画在 `ctx.translate(W/2, cy)` 块内（`:5560`），harness 不建模
> transform，故测试改钉「居中绘制 + 实测宽度 ≤ `fitFontSize` 的 0.90W 安全带宽」；真机
> Chromium 在 360x691 / 768x1024 / 618x738 / 844x390 四档实测 `GO BOBBY` 宽度均远小于
> 0.90W，无需收缩到 12px 地板，无切边。

主标题其下新增副标题
`{name}'s Word Battle`，`fitFontSize(text, W*0.80, min(20*S, W*0.045), 800)`
（基线字号与宽度上限按实现口径修正，见 §9）。

### 4.2 战斗 HUD（`drawHud`，`:4437`）

名字**不进白色胶囊**（胶囊内 360 宽下心形带与星级读数已互相压 39px）。做成胶囊
右下方一枚小标签：右缘对齐胶囊右缘，`y = L.hudTop + barH + 12*S`（偏移量按实现口径修正，见 §9），字号
`fitFontSize(name, W*0.30, 14*S, 800)`，颜色同 HUD 文字族。垂直方向随 `L.hudTop`
吃 `INSET.t`。

### 4.3 表扬语（文字 + 语音）

新增纯函数 `praise(key)`，返回 `{ text, sayText }`：

| key | 现有文案 | Bobby 版语音 | 调用点（改前） |
|---|---|---|---|
| `great-job` | `Great job!` | `Great job, Bobby!` | `:3304` |
| `level-clear` | `Level clear!` + `You did it!` | `Level clear, Bobby!` + `You did it, Bobby!` | `:3342-3343`（`seq` 列表） |
| `great-review` | `Great review!` | `Great review, Bobby!` | `:3420` |

规则：
- `playerName() === 'Bobby'` → 语音走带名版 slug；否则走现有无名 slug。
  白名单 `NAMED_LINES` 只有这 4 条带名短语，**代码不拼名字进音频文本**。
- 文字侧永远用当前名字：`Great job, {name}!` 等（`textState` 可观测）。
- `Oh no! Try again!` / `Oops, try again!` / `Ouch!` / `Golden beam unlocked!` /
  `Awesome!` **不加名字**：负面反馈里喊名字会被孩子读成点名批评，解锁/连击语保持短促。
- 可见标题的带名形式（文字侧，不走音频）：庆祝页主标题 `MONSTER N DEFEATED!`
  （`:5524`）下加副行 `{name} did it!`；复习完成页 `GREAT REVIEW!`（`:6006`）下加副行
  `{name}, great review!`。庆祝副行用 `fitFontSize(text, W*0.80, …)`，复习副行用
  `fitFontSize(text, panelW*0.9, …)`（改为面板宽为准，避免横向越出面板描边，见 §9）；
  两者均**超宽不显示副行**（实现为共享函数 `fitTextSize`，`:5061-5068`：撞 12px 地板仍超宽返回 0，
  调用点据此整行不画）。

### 4.4 例句行

- BANK 条目新增可选字段 `sent:"{name} eats an apple."`，占位符 `{name}` 渲染时替换。
- `wordSentence(w)`：无 `sent` → `null` → 界面不画这一行（优雅降级，宁缺毋错）。
- 显示时机：答对后，与现有"词+echo"同屏；位置在题面下方一行。
- 排版：`fitTextSize(text, W*0.86, min(18*S, W*0.045), 800)`（`fitFontSize` + 一次最终字号复测）；
  最小字号仍超宽 → 整行
  不显示，**不折行**。
- 第一期只覆盖 L1（附录 A）。后续关卡按同样流程逐批补，缺省即不显示。

## 5. 音频

- `tools/gen-audio.py` 的 `PHRASES`（`:21`）追加 **5** 条：
  `Great job, Bobby!`、`Level clear, Bobby!`、`You did it, Bobby!`、`Great review, Bobby!`
  → slug `great-job-bobby` / `level-clear-bobby` / `you-did-it-bobby` / `great-review-bobby`；
  **另加无名版 `Great review!`（slug `great-review`）** —— 改名后 `praise('great-review').sayText`
  返回它，原 spec 漏了这一条，不加则该文本必然降级到浏览器 TTS，违反 §2「不混系统音」，见 §9。
- **绝不写成 `w:"…"`**：`w:` 词条会被 `buildWordQueue` 当成可出题的词。
- 生成后脚本自动把 `AV` 从 `el4` 提到 `el5`（`:2242`），http(s) 击穿 PWA 缓存；
  `file://` 无查询串直接命中本地文件。本次生成日志：`phrases=20 ok=5 skip=760 fail=0`。
- 回归锁：`tests/name.test.js` 遍历 `NAMED_LINES` 的两种 `sayText`，断言 `audio/us/<slug>.mp3` 真实存在。
- 运行方式不变：`/tmp/el-venv/bin/python tools/gen-audio.py`；密钥只从环境变量读，
  绝不进代码或浏览器；402 立即停止并报告。
- 成本：4 条短音频，一次性。

## 6. 依赖顺序与前置任务

1. **前置**：修 HUD 心形带/星级读数在 ≤390 宽下的重叠（已量化：360×691 压 39.3px，
   根因 `hpX0 = barX + 100*s` 与读数右对齐都不看胶囊实际宽度）。独立提交。
2. 本特性：name 模块 → 四处呈现 → 句子字段与附录 A → 音频生成 → 测试。
3. safe-area inset 修复**另行立项**，不与本特性混。

## 7. 测试

- 新增 `tests/name.test.js`：
  - `playerName()`：默认、trim、空回退、12 字符截断。
  - `praise(key)`：名字为 Bobby → `sayText` 命中带名 slug；改名 → 命中无名 slug；
    `text` 永远含当前名字。
  - `wordSentence(w)`：替换 `{name}`；无 `sent` 返回 `null`。
  - 360×691 下用 `textState` 通道断言：副标题、HUD 标签、句子行、表扬文字四条
    `align==='center'` 且占位在屏内（复用本轮新增的 save/restore 状态栈）。
- `EXPORTS` **追加** `praise, wordSentence, playerName`（append-only，不重排）。
- 全量 `node tests/run.js` 必须全绿。

## 8. 真机验收清单

- 设置面板输入框在 iPad Safari / 安卓 Chrome 唤起键盘、写盘、重进仍在。
- **不按 Enter、不打 blur，直接点 ✕ 关面板后重进：名字必须已留存**（终审 Important-1 改为卸载前显式
  收口，需在非 Chromium 浏览器与 WebView 上各验一次）。
- **输入框双层描边观感**：真实 input 是 content-box 且带 2px 边框，外框比 Canvas 画的胶囊每边多 4px；
  `borderRadius` 固定 17px vs 画布 `nh/2 = 17*s`（s 可到 1.65）→ 大 iPad 上错位最明显（parked T5-2）。
- 4 条带名音频真发声（Network panel 见 `great-job-bobby.mp3` 200）；**听感过耳**：发音清晰、无吞字、
  "Bobby" 重音自然（沙箱只能证文件存在与响度，证不了听感）。
- 改名后：文字全跟随、语音回无名版、无 404 刷屏。
- L1 句子行可读性由用户与 Bobby 验收。**横屏尤甚**：740×360 / 568×320 下 `S=0.62`，例句基线字号
  11.16px、HUD 名字标签 8.68px，都低于 `fitFontSize` 的 12px 地板（parked T4-2，公式源自 §4.4 原文）。
- **非 ASCII 长名（如 12 字中文）**：标题副标题与 HUD 标签刻意未加"超宽不画"抑制（§9 第 4 条），需真机
  确认不被屏幕左右缘裁字；若确证被裁，应回到 spec 补抑制条款而不是悄悄改代码。
- 庆祝副行与下一颗开始按钮的间距（面板/横幅最窄视口实测 26.7–30.4px 属正常）。

## 9. 实现口径修正（交付时回写，代码为准的四处 + 一处刻意不做）

1. **§4.1 标题副标题字号**：spec 原写 `min(22*S, W*0.05)`，实现用 `min(20*s, W*0.045)`
   （`index.html:5524`）。差异是视觉量级、实现内部自洽，按实现回写。
2. **§4.2 HUD 名字标签纵向偏移**：spec 原写 `barH + 6*S`，实现用 `barH + 12*s`。理由：6*s 会与
   胶囊下缘的描边/心形带贴脸，12*s 才留出可读气口（Task 3 评审实测）。
3. **§4.3 复习副行宽度上限**：spec 原写 `W*0.80`，实现用 `panelW*0.9`。理由：该行属于面板内元素，
   以面板宽为准才不会横向越出面板描边（W 比 panelW 宽）。
4. **§4.3/§4.4 的"超宽不显示"已实现，但只覆盖 spec 点名的三处**：例句行、庆祝副行、复习副行，
   统一走 `fitTextSize`（`index.html:5061-5068`）。**标题副标题与 HUD 名字标签刻意不加抑制** ——
   spec §4.1/§4.2 未写该语义，且抑制会让孩子在极端情况下彻底丢掉身份行；改与不改都应有真机证据，
   见 §8 最后一条。
5. **§5 音频条目数 4 → 5**（多出的是无名版 `Great review!`），理由见 §5 正文。附录 A 的句子数原为
   **98 条进库**（列 99 行；`color` 一行词库无对应词已跳过，`orange` 在 `colors` 组的实际词键是
   `orange color`，两组各挂各句），提交信息与测试计数均按 98。**2026-12-10 起为 103 条**（数字组 15 条
   删除、toys 20 条补位，见 §10），`tests/name.test.js` 与 `tests/bank.test.js` 的钉值同步。

## 附录 A：L1 句子清单（待用户审定）

规则：动物组统一 `sees/has a(n) X`；不可数食物零冠词 `eats X`；复数形式词（fries）
零冠词；颜色 `sees something X`；数字 `has N star(s)`。占位符 `{name}`。

**farm**
- cow: `{name} sees a cow.`
- pig: `{name} sees a pig.`
- sheep: `{name} sees a sheep.`
- horse: `{name} rides a horse.`
- duck: `{name} sees a duck.`
- chicken: `{name} sees a chicken.`
- goat: `{name} sees a goat.`
- donkey: `{name} sees a donkey.`
- rooster: `{name} hears a rooster.`
- chick: `{name} sees a chick.`

**pets**
- dog: `{name} has a dog.`
- cat: `{name} has a cat.`
- rabbit: `{name} has a rabbit.`
- hamster: `{name} has a hamster.`
- turtle: `{name} has a turtle.`
- puppy: `{name} has a puppy.`
- kitten: `{name} has a kitten.`
- mouse: `{name} has a mouse.`
- pony: `{name} has a pony.`
- goldfish: `{name} has a goldfish.`

**fruit**
- apple: `{name} eats an apple.`
- banana: `{name} eats a banana.`
- orange: `{name} eats an orange.`
- grape: `{name} eats a grape.`
- strawberry: `{name} eats a strawberry.`
- watermelon: `{name} eats a watermelon.`
- peach: `{name} eats a peach.`
- pear: `{name} eats a pear.`
- cherry: `{name} eats a cherry.`
- lemon: `{name} eats a lemon.`
- mango: `{name} eats a mango.`
- pineapple: `{name} eats a pineapple.`
- kiwi: `{name} eats a kiwi.`
- coconut: `{name} eats a coconut.`
- blueberry: `{name} eats a blueberry.`
- melon: `{name} eats a melon.`
- olive: `{name} eats an olive.`

**food**
- bread: `{name} eats bread.`
- cake: `{name} eats a cake.`
- cookie: `{name} eats a cookie.`
- cheese: `{name} eats cheese.`
- egg: `{name} eats an egg.`
- rice: `{name} eats rice.`
- noodle: `{name} eats a noodle.`
- pizza: `{name} eats pizza.`
- burger: `{name} eats a burger.`
- sandwich: `{name} eats a sandwich.`
- soup: `{name} eats soup.`
- salad: `{name} eats salad.`
- meat: `{name} eats meat.`
- hotdog: `{name} eats a hotdog.`
- fries: `{name} eats fries.`
- pancake: `{name} eats a pancake.`
- toast: `{name} eats toast.`
- donut: `{name} eats a donut.`
- pie: `{name} eats a pie.`
- candy: `{name} eats a candy.`
- chocolate: `{name} eats chocolate.`
- popcorn: `{name} eats popcorn.`
- icecream: `{name} eats icecream.`
- lollipop: `{name} eats a lollipop.`
- honey: `{name} likes honey.`
- butter: `{name} eats butter.`
- salt: `{name} likes salt.`
- flour: `{name} bakes with flour.`
- cereal: `{name} eats cereal.`
- yogurt: `{name} eats yogurt.`
- jam: `{name} likes jam.`

**colors**
- red: `{name} sees something red.`
- blue: `{name} sees something blue.`
- green: `{name} sees something green.`
- yellow: `{name} sees something yellow.`
- pink: `{name} sees something pink.`
- black: `{name} sees something black.`
- white: `{name} sees something white.`
- purple: `{name} sees something purple.`
- brown: `{name} sees something brown.`
- grey: `{name} sees something grey.`
- orange: `{name} sees something orange.`
- color: `{name} picks a color.`
- silver: `{name} sees something silver.`
- gold: `{name} sees something gold.`
- beige: `{name} sees something beige.`
- navy: `{name} sees something navy.`

**toys**（2026-12-10 补位，替换原 numbers 组，裁定见 §10）
- ball: `{name} kicks a ball.`
- doll: `{name} hugs a doll.`
- kite: `{name} flies a kite.`
- balloon: `{name} has a balloon.`
- blocks: `{name} builds with blocks.`
- teddy: `{name} hugs a teddy.`
- puzzle: `{name} does a puzzle.`
- robot: `{name} has a robot.`
- game: `{name} plays a game.`
- yoyo: `{name} plays with a yoyo.`
- drum: `{name} plays the drum.`
- guitar: `{name} plays the guitar.`
- toy car: `{name} pushes a toy car.`
- toy train: `{name} rides a toy train.`
- toy plane: `{name} throws a toy plane.`
- dice: `{name} rolls the dice.`
- cards: `{name} plays cards.`
- chess: `{name} plays chess.`
- bucket: `{name} fills the bucket.`
- slide: `{name} plays on the slide.`

## 10. 后续修订（2026-12-10，用户裁定）：数字词退场，toys 补位 L1

**起因**：用户「不要数字单词 不适合 5 岁小朋友 换成其他的单词 或者有没有专业的词库 可以用」。

**诊断**：`numbers` 组 15 个词的画卡是数字键帽（`three`→3️⃣，`eleven`→两个 1️⃣，`twenty`→2️⃣0️⃣），
出的题实际是"认数字 + 认拼读"而不是看图识词；`hundred`→💯 更是符号而非物体。

**裁定**（AskUserQuestion 三问三答）：
1. **整组删除**，不是移出关卡。`ALL_WORDS`（`:943`）是**干扰项全库**（`roundQuestion:1268`），
   组留在 BANK 里数字卡会继续作为错误选项出现，孩子照样看见 3️⃣。删组后残留的 `one.mp3` 等
   成为孤儿文件，无害（`gen-audio.py` 只按 BANK 生成，不会误删也不会重建）。
2. **L1 用 `toys` 补位**（从 L2 整组挪过去，不双挂）。L1 tag 改为 `Animals · Food · Toys`。
3. **同一把尺子量 `shapes`**：删掉 `oval`→🥚、`rectangle`→📺、`cube`→🧊、`cone`→🍦、
   `heart pink`、`ring shape`（后两个是为避开 ❤️/💍 撞图造的假词），`heart shape` 归一为 `heart`；
   顺带消掉 L3 三处同图（television/rectangle、fridge/cube、ring/ring shape）。
   `toys` 进 L1 前同样清掉 `marble`→🔮、`whistle`→📢、`spinning top`→🌀、`seesaw`→⚖️，
   `swing set` 改名 `slide`（🛝 画的本来就是滑梯）。

**关于"专业词库"**：最贴合 3–6 岁 ESL 的是 **Cambridge Pre-A1 Starters**（约 250 词、主题分组），
其次 Oxford Word Skills Basic / DK Picture Dictionary；**Dolch/Fry 视觉词表不适用**——全是
`the`/`is`/`here` 这类画不出来的功能词。本仓库 BANK 有 814 词 / 36 组，主题覆盖已≥ Starters，
所以正确动作是拿 Starters 当**查漏清单**而不是推倒重做。

**硬约束（决定了改名只能用已有音频的词）**：词键 `w` 同时是音频文件名 `audio/us/<slug>.mp3`。
新增或改名而 mp3 不存在时，`Pron` 会静默降级到浏览器 TTS 系统音——正是 §2 明令避免的混声。
`slide.mp3` / `heart.mp3` 已存在故可改名；`video-game.mp3` / `teddy-bear.mp3` / `race-car.mp3`
不存在，故 `game` / `teddy` / `toy car` 保持原词。`tests/bank.test.js` 新增一条穷举全库音频覆盖的用例
把它钉住（改前 814 词零缺失）。**补新词必须跑 `tools/gen-audio.py`，那要用户当次点头。**

**测试**：新文件 `tests/bank.test.js` 6 条（数字词退场 / L1 分组与 tag / 图文不符条目清除 /
L1 词数 103 且全部带 `{name}` 例句 / toys 与 L1 原有组零撞图 / 全库音频覆盖）；
`tests/name.test.js` 的 L1 词数钉值 98 → **103**（98 − 15 数字 + 20 玩具）。
L1–L4 既有的同关撞图（horse/pony、bread/toast 等）本轮不动，`pool.test.js` 只对 L5–L7 强制唯一，
`pickDecoys` 按 picKey 去重所以两张永不同屏。

