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

主标题 `ULTRA WORD BATTLE` **保留**（品牌名不被单个用户吃掉），其下新增副标题
`{name}'s Word Battle`，`fitFontSize(text, W*0.80, min(22*S, W*0.05), 800)`。

### 4.2 战斗 HUD（`drawHud`，`:4437`）

名字**不进白色胶囊**（胶囊内 360 宽下心形带与星级读数已互相压 39px）。做成胶囊
右下方一枚小标签：右缘对齐胶囊右缘，`y = L.hudTop + barH + 6*S`，字号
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
  `{name}, great review!`。两者均 `fitFontSize(text, W*0.80, …)`，超宽不显示副行。

### 4.4 例句行

- BANK 条目新增可选字段 `sent:"{name} eats an apple."`，占位符 `{name}` 渲染时替换。
- `wordSentence(w)`：无 `sent` → `null` → 界面不画这一行（优雅降级，宁缺毋错）。
- 显示时机：答对后，与现有"词+echo"同屏；位置在题面下方一行。
- 排版：`fitFontSize(text, W*0.86, min(18*S, W*0.045), 800)`；最小字号仍超宽 → 整行
  不显示，**不折行**。
- 第一期只覆盖 L1（附录 A）。后续关卡按同样流程逐批补，缺省即不显示。

## 5. 音频

- `tools/gen-audio.py` 的 `PHRASES`（`:21`）追加 4 条：
  `Great job, Bobby!`、`Level clear, Bobby!`、`You did it, Bobby!`、`Great review, Bobby!`
  → slug `great-job-bobby` / `level-clear-bobby` / `you-did-it-bobby` / `great-review-bobby`。
- **绝不写成 `w:"…"`**：`w:` 词条会被 `buildWordQueue` 当成可出题的词。
- 生成后脚本自动把 `AV` 从 `el4` 提到 `el5`（`:2214`），http(s) 击穿 PWA 缓存；
  `file://` 无查询串直接命中本地文件。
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
- 4 条带名音频真发声（Network panel 见 `great-job-bobby.mp3` 200）。
- 改名后：文字全跟随、语音回无名版、无 404 刷屏。
- L1 句子行可读性由用户与 Bobby 验收。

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

**numbers**
- one: `{name} has one star.`
- two: `{name} has two stars.`
- three: `{name} has three stars.`
- four: `{name} has four stars.`
- five: `{name} has five stars.`
- six: `{name} has six stars.`
- seven: `{name} has seven stars.`
- eight: `{name} has eight stars.`
- nine: `{name} has nine stars.`
- ten: `{name} has ten stars.`
- eleven: `{name} has eleven stars.`
- twelve: `{name} has twelve stars.`
- twenty: `{name} has twenty stars.`
- hundred: `{name} has a hundred stars.`
- zero: `{name} has zero stars.`
