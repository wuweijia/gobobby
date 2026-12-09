# 奥特曼单词大战 · P0+P1 玩法优化方案

- 日期：2026-12-08
- 版本：v1（待评审）
- 范围：P0（学习效率与玩法深度）+ P1（动机与节奏）+ 内核重构与测试地基
- 目标玩家：3–6 岁英语启蒙儿童（平板横屏，家长陪同/自主操作）
- 工程约束：`index.html` 保持单文件、无构建、拷目录即可离线玩；新增 `tests/` 用 Node vm harness 跑回归

---

## 1. 背景与问题

当前核心循环已经完整且"手感"很好：听音 → 三选一点图 → 答对随机放招 → 怪兽掉血 → 3 词杀一只 → 3 只通关。打击感（hitstop / shake / chroma / 振动）、无失败惩罚的补救复习、二次错给台阶、干扰项去重图与包含词过滤、间隔复习（SRS）都已落地。

但存在三个结构性短板（均有代码证据）：

| # | 问题 | 证据 |
|---|---|---|
| 1 | **复习数据有、复习玩法没有**：`due` 只在选关页显示成数字，孩子点不进去；到期词只能靠"恰好被抽进本关 9 词"被动遇到 | `Store.levelStat` (index.html:1002)、`drawLevelSelect` 的 due 文案 (index.html:4353)、`buildWordQueue` (index.html:1017) |
| 2 | **所有复习都是被动重听**：cheer / remedy / clear 三处只"播放 + 高亮卡片"，没有一次"再答一遍"。检索练习（testing effect）的收益远大于重复暴露 | remedy 分支 (index.html:5186)、`drawCheer` (index.html:4482)、`drawClear` (index.html:4613) |
| 3 | **难度不随能力变化，长期回报无差异**：干扰项是同长度随机图；选项恒 3、恒无文字、恒无限时；连击只改颜色；星星每关清零 | `pickDecoys` (index.html:2433)、`ask` (index.html:2463)、combo 仅用于配色 (index.html:2494, 2532)、`startGame` 清零 (index.html:2345) |

补充事实（用于数值设计）：

- 词库 731 条、去重 664 词；每关词池 L1–L7 = 98 / 160 / 182 / 194 / 30 / 39 / 28。
- 每关固定 3 只怪兽 × 3 词 = 9 词（`levelWords` 上限 9，index.html:2399）；怪兽 hp=3（index.html:2416）；奥特曼 maxHp=3（index.html:2124）。
- 每只星数 `max(1, 3 - wrongTries)`（index.html:2299）；≥5 星解锁金光（index.html:2303），每局重置。
- SRS 间隔（分钟）`[10, 30, 1440, 2880, 5760, 10080, 20160]`（index.html:933）；首次答对 stage 0→1，连对 2 次升一级，答错降一级（index.html:965）；`mastered = stage>=4`（index.html:997）。
- 调色板 6 套（index.html:1455）、怪兽造型 7 种（index.html:1243）——收集类奖励可零美术复用。
- 音频 679 个 mp3 / 8.5 MB，URL 已带批次版本号 `?v=`（index.html:1979）。

---

## 2. 目标与非目标

### 2.1 目标（可验收）

1. **学习效率**：每个复习词至少经历一次主动检索（作答或超时兜底），不再只是重听。
2. **玩法深度**：干扰项以语义/视觉近邻为主（同组占比 ≥60%）；新词/弱词首题降为 2 选项，熟练词维持 3 选项 + 近邻干扰。
3. **动机闭环**：星星跨局累计并有明确去处（解锁配色/图鉴）；连击有机械回报；每关有 Boss 高潮。
4. **回访理由**：选关页一眼看到"今日 N 词待复习"，一键进入。
5. **工程可持续**：出题-作答-结算内核可复用；`node tests/run.js` 全绿；单文件行数增幅 ≤25%。

### 2.2 非目标（本期明确不做）

拼写/字母拖拽、跟读打分、限时挑战、家长报告、每日打卡/连续记录、联网与账号、构建系统/框架、多语言、新增像素美术。
（多模态题型中仅"看词选图"留作 P2 backlog，本期不实现。）

### 2.3 设计原则（3–6 岁）

- **无惩罚**：答错不掉"复习模式"的命；战斗模式保留现有 remedy 兜底。
- **无计时压力**：不加倒计时；mini 题用 6s 超时兜底而非催促。
- **认知负荷克制**：选项最多 3；提示只保留现有"二次错金边"；一屏一个任务。
- **即时反馈优先**：答对立刻有动作/音效/贴纸，延迟奖励（收集册）作为次要动机。

---

## 3. 方案选型

### 3.1 复习模式如何接入（关键架构决策）

| 方案 | 做法 | 优点 | 缺点 | 结论 |
|---|---|---|---|---|
| A. 复制状态机 | 为复习新增 `reviewAsk/reviewAnswer/...` 一套 | 改动隔离、不动现有战斗 | 判定/SRS/提示逻辑双份，后续必然漂移；单文件再膨胀 ~600 行 | ✗ |
| B. **抽 Round Runner（推荐）** | 把"出题-作答-判定-SRS-提示"抽成与表现无关的内核，战斗/复习/mini 三种 mode 共用，表现层按 mode 分派 | 单一事实来源；新增模式成本低；可测试 | 需要先重构，M1 有回归风险 | ✓ |
| C. 外挂轻量卡片页 | 复习只做独立卡片页，不进战斗壳 | 最快 | 与战斗体验割裂，孩子要学两套交互；mini 改造仍要重复逻辑 | ✗ |

选 B。重构分两步降风险：先抽判定与数据（渲染仍读 `G`），再分离表现层。

### 3.2 关卡容量问题（L5–L7 词池过小）

| 方案 | 做法 | 结论 |
|---|---|---|
| A. 合并 L5–L7 进现有主题关 | 纯配置改动，7 关→5 关 | ✗ 丢失"礼貌/自理/校园安全"主题清晰度，家长价值下降；且牵动 `LEVEL_MONSTERS`/`ZONES` 的 levelIdx 映射 |
| B. **保留 7 关 + 扩充 L5–L7 词池至 ≥60 词（推荐）** | 词条用 `es:[emoji]` 即可通过 `wordUsable`，零新美术 | ✓ 内容工作可控，主题不变 |
| C. 只靠跨关复习兜底 | 不改词库 | 作为 B 完成前的短期缓解，不作为终态 |

选 B，C 作为 M2 的即时缓解。

---

## 4. 详细设计

### 4.1 内核：Round Runner（M1）

**数据模型**

```js
// 与表现无关的一轮答题数据
makeRound({ words, mode, hp, maxHp }) -> {
  words, idx: 0, mode,            // 'battle' | 'review' | 'mini'
  hp, maxHp,                      // review/mini 下仅作展示，不触发失败
  wrong: 0, qWrong: 0, combo: 0, maxCombo: 0,
  stats: {},                      // 本轮每词 ok/total
  done: false
}
```

**统一接口**

- `roundAsk(round)`：选当前词 → 生成选项（含自适应与近邻干扰）→ 写 `G.question/G.options` → 朗读。
- `roundAnswer(round, opt)`：判定 → `recordStat` → 更新 combo/qWrong/wrong → 返回 `{correct, damage, hint}`；**不直接触发攻击动画**，由表现层消费返回值。`mode='review'|'mini'` 时 `damage` 恒为 0。
- `roundAdvance(round)`：推进 idx / 判定本轮结束。
- 战斗表现层：`startAttack/impact/beginDefeat` 改为消费 `roundAnswer` 的 `damage`。
- 复习/mini 表现层：卡片高亮 + 贴纸，无攻击。

**迁移步骤**

1. 抽 `pickDecoys/ask` 的出题逻辑 → `roundAsk`（渲染不变）。
2. 抽 `answer` 的判定与 SRS → `roundAnswer`；`impact` 改读 `damage`。
3. 新增 `mode` 分派；战斗路径行为保持逐帧等价（用 tests 锁定）。

**验收**：现有整局回归（12 步）与 Pron 6 用例全绿；战斗模式 hp/星数/提示时序与重构前一致。

### 4.2 P0-3 近邻干扰 + 自适应选项（M1）

**干扰项评分**（硬约束优先，再按分排序，同分随机）

```
硬约束：picKey 不同、非题干自身、非包含关系（沿用现有 clash 规则）
score = 3 * 同 group
      + 1 * 同 artLen（像素/色卡/蜡笔/emoji 数量一致）
      + 0.5 * |词长差| <= 2
```

- 候选池：本关词池（≥6 时）否则 `ALL_WORDS`，沿用 `ask` 现有回退。
- 不引入新数据表：group 本身即语义场，避免手工维护 664 词的近邻映射。
- 取前 n 个，同分 shuffle，保证"近邻为主但不固定"。

**自适应选项数**

```
e = Store.data[word.w]
n = (!e || e.stage === 0 || 本轮刚答错该词) ? 2 : 3
```

- 新词/弱词 → 2 选项 + 远邻干扰（下行，先建立信心）。
- 熟练词（stage>=2 且 ok/seen>=0.8）→ 3 选项 + 强制近邻（上行，真正辨音辨义）。
- 上限恒 3（3–6 岁认知负荷）。
- **计算时机**：仅在 `roundAsk` 生成新题时按最新 `Store.data` 计算。战斗内同题答错重试沿用现有"锁定→重读→二次错金边"，不重新生成选项（保持现状）；复习/mini 每次重新出题时重算。

**提示**：保留"同题第二次错 → 正确卡金边 + 慢速重读"（index.html:2786）；2 选项时不额外加提示。

**验收**：抽样 200 题，同 group 干扰占比 ≥60%；picKey 冲突 = 0；包含词冲突 = 0；新词首题选项数 = 2；熟练词选项数 = 3。

> **后续修订（2026-12-09，用户试玩反馈，已覆盖本节的选项数条款）**：本节"新词 → 2 选项"
> 已删除。3–6 岁在完全不认得时，2 选项等于抛硬币，而蒙对同样走 `Store.record(advance:true)`
> 把 stage 0→1 —— 一次 50% 的猜测被当成了掌握证据，下一题就升回 3 选项并被排进 10 分钟后的
> 长间隔。现在 `OPTION_COUNT` 恒 3，信心保护改由**干扰难度**承担：新词/stage0 的干扰降为
> 跨组远邻（`decoyScore` 的 `far` 分支，同组反向扣分），熟练词维持同组近邻（本节原意）。
> 本节"新词 2 选项 + 远邻干扰"里被实现漏掉的正是**远邻干扰**这一半。
> 回归锁：`tests/decoy.test.js`（恒 3 卡 + 全词库×全关卡扫描 + 干扰上下行）。
> 同批还改了答错语音编排（战斗答错不再说 `Oops, try again!`，语音归反击独占），见
> `tests/pron.test.js` T7/T8。

### 4.3 P0-1 今日复习入口（M2）

**聚合函数**

```js
dueWords(limit = 12)  // 跨全部 LEVELS，Store.isDue 且 stage < 5，按 due 升序，去重，过滤 wordUsable
```

**入口 UI**：选关页标题下新增按钮 `REVIEW · N`（N = 跨关到期总数）。N=0 时置灰显示 `All caught up ✓`。

**复习轮**：`mode='review'`，3 词/组、最多 12 词；复用战斗壳但**无 HP 惩罚**（hp 条替换为贴纸进度）；答对 → 贴纸 +1 + SRS；答错 → 不扣命、金边提示 + SRS(false)。**无超时**，等待孩子点击（区别于 mini 的 6s 自动兜底）。

**结束页**：`GREAT REVIEW!` + 本次答对数 + 获得贴纸 + `BACK` 回选关。不自动跳关。

**验收**：按钮 N 与 `levelStat().due` 汇总一致；复习轮全程不触发 gameover/remedy；答错后 hp 不变；到期词答对后 due 按 SRS 推后。

### 4.4 P0-2 复习改主动检索：mini quiz（M2）

把 cheer / clear / remedy 的"播放 + 高亮"升级为 `mode='mini'`：

1. 播放当前词（沿用 `Pron.say`，rate 0.78）。
2. 孩子点卡片作答：点对 → 绿框 + 星 + 贴纸；点错 → 不惩罚、重播该词、正确卡金边。
3. 6s 无操作 → 自动高亮正确卡并继续（兜底，不记为答对）。
4. 答对后的卡片可再点重听（保留现有"点卡重听"能力）。

**防刷级规则（重要）**：mini/review 的答对调用 `Store.record(word, true, { advance: false })` —— 只更新 `seen/ok/due`，**不推进 stage**。避免复习把熟练度刷满、破坏 SRS 曲线。战斗模式仍 `advance: true`。

**验收**：每个复习词至少一次主动点击或超时兜底；mini 模式不写 HP；`advance:false` 时 stage 不变、due 更新；超时兜底不记 correct。

> **后续修订（2026-12-09，用户试玩裁定，已把 cheer 从本节移出）**：本节开头的"cheer / clear / remedy"三者
> 共用 mini，实际只剩 **clear / remedy**。庆祝页改成**连读**：表扬语播完 → 三个单词按顺序紧接读完
> （`CHEER_GAP=0.6s` 间隔）→ 卡片随朗读逐张金边高亮 → 停 `CHEER_END_BEAT=1.0s` 进下一只；点卡只
> `cancel:false` 排队重听该词（不掐断连读、不改进度、不判题、不写 SRS），点空白仍可立刻跳过。
> 取证依据：真实 Chromium + 真实 mp3 下，答题式庆祝页全程 **27s**，其中每个词读完到下一次高亮之间有
> 整整 **6.0s** 无声无变化（正是本节的 6s 无操作兜底），用户报「说完 great job Bobby 后说了一个单词就像
> 卡住了一样」。3–6 岁在庆祝页被要求"听音选图"是纯负担：这一只的三个词刚刚在战斗里答过，庆祝页的
> 职责是奖励而不是第二次测验。代价：庆祝页不再产生逐词的对错信号（复习数据仍由战斗与 clear/remedy
> 承担）。连带修复：庆祝层的淡出系数改由 `cheerFade(c)`（跟"读完"走）给出，旧的 `(endT - t)/0.32`
> 将 `endT` 当成实际时长，在第 2 个词还没读完时就把整层淡成透明——截图证据是空画面还在出声。
> 回归锁见 `tests/mini.test.js` 的 9 条 cheer 用例（含 `h.setAudioMs(2100)` 模拟真实文件长度）。

### 4.5 P1 星星经济（M3）

**新存档键** `ultraWordBattle.meta.v1`（独立于 progress，避免污染词表遍历）：

```js
{ stars: 0,            // 累计星，只增不减
  unlocks: [] }        // 已解锁 id
```

**终审修订（裁掉 `stickers`）**：原 schema 定义了 `stickers: {}  // word -> count`，但本节 sink 表只落
stars→解锁，没有任何写入/读取该持久字段的消费者——§4.4 要求的只是逐点贴纸反馈，会话态
`G.review.stickers` 与 mini 层已满足。真正的持久贴纸集需要给 `drawCollection` 新增展示面并做设备级
视觉验收，超出本 harness 可验证范围，故推迟为后续任务而不是带死字段上线。后果：`v1` 键在读取时会
按已知键拷贝，静默剥离任何本地旧档遗留的 `stickers` 字段（迁移锁见 `tests/meta.test.js`）。

**来源**：每只怪兽所得星之和（含 Boss/连击加成）累加进 `meta.stars`；本关星条仍按局显示，上限 12 而非
本稿最初的 13——连击星跨怪兽携带后第 1 只 `maxCombo` 封顶 3，吃不到 5 连击奖励，真实上限 3+4+5=12
（RULING T10-3，唯一真源 `MAX_LEVEL_STARS`；§4.6 的 13 同步作废）。

**去处（sink）**：固定阶梯解锁，温和不劝退：

| 阈值 | 6 | 12 | 20 | 30 | 42 | 56 |
|---|---|---|---|---|---|---|
| 解锁 | 配色 A | 配色 B | 图鉴页 1 | 配色 C | 图鉴页 2 | 图鉴页 3 |

- 配色复用 `PALETTES`（6 套）+ `heroSprite`；图鉴复用 `monsterSprite`（7 种）。零新美术。
- 收集册入口：选关页 `COLLECTION` 按钮 → 网格，未解锁显示剪影 + 所需星数。
- 节奏：1 关满星（9 星）解锁第一项（6）；2 关（18 星）解锁前两项（6/12）；3 关（27 星）解锁前三项（6/12/20）。保证早期正反馈。

**验收**：累计星只增不减；阈值边界（恰好 6/12）解锁正确；Teacher's Corner 重置进度同步清 meta；旧档无 meta 时默认空、不回填历史星。

### 4.6 P1 连击必杀（M3）

```
combo >= 3 -> 本次攻击 damage = 2（普通 1）
combo >= 5 -> 本只结算额外 +1 星 + 全屏金色特效
```

- 星数公式：`stars = clamp(3 - wrongTries, 1, 3) + (maxCombo >= 5 ? 1 : 0) + (isBoss ? 1 : 0)`。
- HUD 星条上限改为动态 `maxStars`：普通怪每只上限 4（3 基础 +1 连击），Boss 上限 5（3+1 连击 +1 Boss），本关上限 4+4+5=13；不再硬编码 9。
  - **终审修订（改为 12）**：上式的 13 建立在第 1 只怪兽也拿到连击星的前提上，而跨怪兽携带后第 1 只的 `maxCombo` 最多为 3，永远吃不到 5 连击星，故真实上限是 3+4+5=**12**（RULING T10-3）。实现取唯一真源 `const MAX_LEVEL_STARS = 12`，`G.maxStars` 初始化/复位与通关页分母全部引用它，脏值兜底同样落 12，`MONSTERS_PER_LEVEL*3` = 9 已退役。回归锁见 `tests/star-sink.test.js`。
- combo 答错归零（沿用现状）。

**验收**：combo=3 时 hp 减 2；combo=5 额外星生效；答错后 combo=0；HUD 星条不溢出。

### 4.7 P1 Boss（M3）

- 第 3 只固定为 Boss：造型按 `levelIdx % LEVEL_MONSTERS.length` 映射（与普通怪一致）、`scale 1.25`、`hp 4`、`words 4`。
- 登场专属音效 + 震屏；击败额外 +1 星（见 4.6）。
- 每关词数 3+3+4 = 10；`levelWords` 上限 9 → 10；clear 页网格 3 列 × 4 行需布局校验（小屏不溢出）。

**验收**：第 3 只 hp=4、词数 4；clear 页 10 词在 1024×768 与窄屏均不溢出；Boss 星数加成正确。

### 4.8 P1 关卡词池扩充（M3 内容子任务）

- L5（polite/play/meal，30 词）、L6（toilet/dress/morning/body_needs，39 词）、L7（class_rules/safety/weather_day，28 词）各扩充至 ≥60 词。
- 词条用 `es:[emoji]` 即可通过 `wordUsable`（index.html:903），零新美术；新增词需同步生成音频（`tools/gen-audio.py` 会自动抽取 `w:"…"` 并递增 `AV`）。
- 扩充前由跨关复习（4.3）兜底重复感。

**验收**：L5–L7 词池各 ≥60；新词全部有对应 mp3；`wordUsable` 通过率 100%。

### 4.9 音频预取（M3）

- 复习/mini 跨关取词会触发大量首次下载：在 `roundAsk` 出题后预取下一题音频（`new Audio(src); preload='auto'`）。
- 失败仍回退浏览器 TTS（现有 Pron 机制，已修复误降级）。

**验收**：连续复习 12 词无"点了没声"；预取不阻塞主线程。

---

## 5. 数据与存档迁移

| 键 | 变更 | 兼容策略 |
|---|---|---|
| `ultraWordBattle.progress.v1` | 不变（seen/ok/streak/stage/due） | 旧档直接可读 |
| `ultraWordBattle.settings.v1` | 不变（echoOn/soundOn/vibrateOn） | 旧档直接可读 |
| `ultraWordBattle.meta.v1` | **新增**（stars/unlocks） | 缺失时默认空；不回填历史星；按已知键拷贝，静默剥离终审裁掉的 `stickers` |

- `Store.record(word, correct, opts)` 增加第三参 `{ advance = true }`；旧调用点行为不变。
- Teacher's Corner 重置：同时清 progress + meta（settings 保留）。
- 不做破坏性迁移；任何新字段读取都带默认值。

---

## 6. 里程碑与交付

| 里程碑 | 内容 | 验收门槛 |
|---|---|---|
| **M1 内核 + 地基** | Round Runner 抽取；`tests/` 落地；P0-3 近邻干扰 + 自适应选项 | 整局回归 + Pron 6 用例全绿；干扰统计达标；战斗行为逐帧等价 |
| **M2 复习闭环** | `dueWords` + REVIEW 入口 + review 模式；cheer/clear/remedy 改 mini quiz；`record(advance:false)` | 复习轮无惩罚；每词主动检索；stage 不被复习刷级 |
| **M3 动机与节奏** | meta 存档 + 星星 sink + 收集册；连击必杀；Boss；L5–L7 扩充；音频预取 | 累计星/解锁边界正确；Boss hp/词数正确；新词音频齐全 |

每个里程碑独立 commit，可单独 revert。M1 是 M2/M3 的前置（内核不抽好，复习模式会复制状态机）。

---

## 7. 测试计划

新增 `tests/`（Node，无第三方依赖，`node tests/run.js`）：

- `tests/harness.js`：vm 沙箱加载 index.html 脚本，桩掉 canvas/localStorage/Audio/location（复用已验证的 /tmp harness 思路）。
- `tests/pron.test.js`：迁入现有 6 用例（打断不降级、autoplay 重试、真缺失回退、庆祝连读顺序、队列不卡死、URL 版本号）。
- `tests/round.test.js`：
  - 出题：picKey 去重、包含词过滤、同 group 占比、选项数自适应。
  - 判定：SRS 升降、`advance:false` 不升 stage、combo 伤害、二次错提示。
  - 模式：review/mini 不扣 hp、不触发 gameover、超时兜底不记 correct。
  - 经济：累计星只增、解锁阈值边界、reset 清 meta。
  - Boss：hp=4、词数 4、星数加成。
  - 迁移：旧档无 meta 默认空、levelIdx 不越界。
- `tests/run.js`：顺序跑全部，非零退出码即失败。

回归基线：现有整局 12 步状态机回归（start → 3 只 → clear → NEXT）必须保持全绿。

---

## 8. 风险与缓解

| 风险 | 影响 | 缓解 |
|---|---|---|
| 单文件继续膨胀（5526 → ~6800） | 可维护性下降 | IIFE 模块边界 + 注释分区；行数增幅 ≤25% 作为门槛；超出则把 round/meta 抽成独立 `<script>` 块（仍单文件） |
| M1 重构引入战斗回归 | 核心体验受损 | 先抽数据后抽表现；tests 锁定逐帧等价；独立 commit 可 revert |
| 复习刷级破坏 SRS | 学习效率失真 | `advance:false` 硬规则 + 测试覆盖 |
| 3–6 岁认知超载 | 挫败/流失 | 选项 ≤3、无限时、无拼写、失败无惩罚、mini 6s 兜底 |
| 存档兼容 | 老用户进度丢失 | 新键独立、默认值兜底、不回填、reset 同步 |
| 跨关音频首次下载 | "点了没声" | 预取下一题 + 现有 TTS 回退 |
| L5–L7 扩充内容质量 | 词不适合启蒙 | 选高频具体名词/动词，emoji 可表达；家长可经由 Teacher's Corner 跳关 |

---

## 9. 成功指标（上线后观察）

- 复习主动检索覆盖率：100%（每个复习词至少一次作答或兜底）。
- 近邻干扰占比：≥60%（抽样）。
- 早期解锁达成：≤1 关满星（9 星）即可解锁第一项（6 星）。
- 工程：`node tests/run.js` 全绿；单文件行数增幅 ≤25%。
- 体验：复习/mini 全程无 HP 惩罚、无倒计时、无拼写。

---

## 10. 已定默认值（评审时可调整）

为消除歧义，以下取默认值，方案按此可实施；评审若改动只需调对应数值/配置：

1. 解锁阶梯 `[6,12,20,30,42,56]`，6 个解锁项 = 3 套配色（复用 PALETTES）+ 3 页怪兽图鉴（复用 monsterSprite）。
2. Boss 造型按 `levelIdx % LEVEL_MONSTERS.length` 映射（与现有普通怪一致），固定 `scale 1.25 / hp 4 / words 4`，不单独硬编码 kaiju。
3. L5–L7 扩充词条 + emoji 清单作为 M3 内容子任务单独列出后再评审，不阻塞 M1/M2。
4. mini quiz 超时兜底 6s（自动高亮正确卡并继续，不记答对、不惩罚）；review 模式无超时。