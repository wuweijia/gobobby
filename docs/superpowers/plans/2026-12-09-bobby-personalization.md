# Bobby 个性化 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 Bobby 这个名字出现在标题、HUD、表扬语（文字+语音）与答对后的例句行，名字可在设置里改且带名音频只服务 Bobby。

**Architecture:** 集中式名字模块（`playerName`/`praise`/`wordSentence` 三个纯函数）作为唯一出口，四处呈现都从它取文案；带名音频走 `tools/gen-audio.py` 的 `PHRASES` 白名单，代码不拼名字进音频文本。前置任务先把 HUD 胶囊内几何抽成纯函数并修掉心形/读数重叠。

**Tech Stack:** 单文件 `index.html`（vanilla JS + Canvas 2D）、零依赖 Node `vm` 测试沙箱（`tests/harness.js`）、ElevenLabs 生成 mp3（`tools/gen-audio.py`）。

**Spec:** `docs/superpowers/specs/2026-12-09-bobby-personalization-design.md`

## Global Constraints

- 单文件、零构建、零第三方依赖；`file://` 下必须离线可玩（音频无查询串）。
- 测试唯一入口 `node tests/run.js`，零第三方依赖；`EXPORTS` 白名单只追加不重排。
- `index.html` 的修改一律用 Edit 工具（该文件曾被整文件重写破坏过）。
- 注释与提交信息用中文；技术标识符保持英文。
- 句子字段 `sent` 只允许人工撰写（spec §2：禁止模板自动生成）。
- 带名音频只允许 `PHRASES` 追加，绝不写成 `w:"…"`（会进题库）。

---

### Task 1: HUD 心形带与星级读数避让（前置修复）

**Files:**
- Modify: `index.html:4421-4435`（`starStripLayout` 增加可选 `heartsRight` 参数）
- Modify: `index.html:4437` 之前（新增 `hudHeartsLayout`）
- Modify: `index.html:4463-4467`（心形几何）、`:4517-4518`（写 `G.starLayout` / `G.hudHearts`）、`:4540-4553`（读数几何）、`:4565`（复习态清空）
- Test: `tests/hud.test.js`（新建）

**Interfaces:**
- Produces: `hudHeartsLayout(s, barX, barW, maxHp, reserve)` → `{ hpX0, hpGap, hpR, readX, hpRight, reserve }`；`G.hudHearts`（每帧 drawHud 写，供测试读，先例 `G.starLayout`）；`starStripLayout(s, barX, barW, maxStars, stars, maxHp, heartsRight?)`（第 7 参可选，省略时 areaX 公式与现在逐字相同）。
- Consumes: `G.maxHp`、胶囊几何 `barX/barW`。

**为什么必须动 `starStripLayout`：** 它的 `areaX = barX + 100*s + maxHp*28*s + 14*s`（`:4424`）硬编码了和心形带同一个 `100*s` 死区与 `28*s` 心距。心形带一旦按胶囊宽度收缩，星条起点若仍用旧公式，就会压在缩小后的心形上、或在宽屏白白浪费空间。二者必须共用一份几何。

**求解顺序（避免循环依赖）：** `lay.mode` 依赖 `areaX`，`areaX` 依赖心形右缘，而 `text` 模式的 `reserve` 又依赖读数宽度。所以两遍：先用 `reserve=0` 求心形带 → 用它的 `hpRight` 求星条 → 若星条落到 `text` 模式，实测读数宽度后再求一遍心形带（`pips` 模式 `reserve` 恒为 0，第一遍即终值）。

- [ ] **Step 1: 写失败测试**

```js
const assert = require('assert');
const harness = require('./harness');
module.exports = {
  name: 'hud',
  cases: [
    ['窄屏下心形带与星级读数互不重叠、且心形不越出胶囊', () => {
      for (const [w, h] of [[320,568],[360,691],[390,844],[412,791],[768,1024]]){
        const { X, sandbox } = harness.load();
        sandbox.window.innerWidth = w; sandbox.window.innerHeight = h;
        X.resize();
        X.Store.data = {};
        X.startSelectedLevel(0);
        X.G.state = 'play';
        X.render();
        const lay = X.G.starLayout, hl = X.G.hudHearts;
        assert.ok(lay && hl, w + 'x' + h + ' 应写出 starLayout/hudHearts');
        assert.ok(hl.hpRight <= hl.readX - hl.reserve + 0.5,
          w + ' 心形带右缘 ' + hl.hpRight.toFixed(1) + ' 压上读数左缘 ' + (hl.readX - hl.reserve).toFixed(1));
        assert.ok(hl.hpX0 - hl.hpR*1.5 >= lay.barX - 0.5, w + ' 心形越出胶囊左缘');
        assert.ok(hl.readX <= lay.barX + lay.barW + 0.5, w + ' 读数锚点越出胶囊右缘');
      }
    }],
    ['星条区起点跟随心形带右缘，不与心形重叠', () => {
      for (const [w, h] of [[320,568],[360,691],[768,1024]]){
        const { X, sandbox } = harness.load();
        sandbox.window.innerWidth = w; sandbox.window.innerHeight = h;
        X.resize();
        X.Store.data = {};
        X.startSelectedLevel(0);
        X.G.state = 'play';
        X.render();
        const lay = X.G.starLayout, hl = X.G.hudHearts;
        assert.ok(lay.areaX >= hl.hpRight - 0.5,
          w + ' 星条区起点 ' + lay.areaX.toFixed(1) + ' 落在心形带 ' + hl.hpRight.toFixed(1) + ' 之内');
        if (lay.mode === 'pips'){
          const lastPip = lay.areaX + (lay.maxStars - 0.5) * lay.spacing;
          assert.ok(lastPip <= lay.barX + lay.barW + 0.5, w + ' 最后一颗星越出胶囊');
        }
      }
    }],
    ['starStripLayout 省略第 7 参时 areaX 与旧公式逐字一致', () => {
      const { X } = harness.load();
      const s = 1, barX = 10, barW = 300, maxHp = 3;
      const lay = X.starStripLayout(s, barX, barW, 12, 4, maxHp);
      assert.strictEqual(lay.areaX, barX + 100*s + maxHp*28*s + 14*s);
      const lay2 = X.starStripLayout(s, barX, barW, 12, 4, maxHp, 120);
      assert.strictEqual(lay2.areaX, 120 + 14*s);
    }],
  ],
};
```

- [ ] **Step 2: 运行确认失败**

Run: `node tests/run.js`
Expected: `hud` 组 FAIL（`G.hudHearts` 为 undefined；第 2 条 areaX 落在心形带内）。

- [ ] **Step 3: 实现纯函数并接线**

在 `drawHud`（`:4437`）之前插入：

```js
// HUD 胶囊内几何：心形带与星级读数共用同一条胶囊，必须都从胶囊实际宽度里分配。
// 旧实现把心形锚在 barX+100*s 的固定偏移（胶囊左半整块留白），读数右对齐到胶囊
// 右缘，360 宽下两者重叠 39px。抽成纯函数是为了可测（starStripLayout 的先例）。
function hudHeartsLayout(s, barX, barW, maxHp, reserve){
  const pad = 14*s;
  const hpR0 = 11*s, hpGap0 = 28*s;
  const readX = barX + barW - pad;
  const avail = Math.max(0, (readX - reserve) - (barX + pad));
  const need = (maxHp - 1)*hpGap0 + hpR0*3;
  const k = (need > avail && avail > 0) ? avail/need : 1;
  const hpR = hpR0*Math.max(0.62, k);
  const hpGap = hpGap0*k;
  const hpX0 = barX + pad + hpR*1.5;
  return { hpX0, hpGap, hpR, readX, reserve,
           hpRight: hpX0 + (maxHp - 1)*hpGap + hpR*1.5 };
}
```

`starStripLayout`（`:4421`）改签名与 `areaX` 一行（其余不动）：

```js
function starStripLayout(s, barX, barW, maxStars, stars, maxHp, heartsRight){
  const slots = Math.max(1, Math.round(maxStars) || 0);
  const got = Math.max(0, Math.round(stars) || 0);
  // heartsRight 省略时逐字沿用旧公式：既有调用点与用例的行为一点不变
  const areaX = (heartsRight != null ? heartsRight : barX + 100*s + (maxHp || 3) * 28 * s) + 14*s;
```

在 `drawHud` 内：
1. 删除 `:4464-4466` 的 `const hpR = 11*s; const hpGap = 28*s; const hpX0 = barX + 100*s;`。
2. 把 `:4517-4518` 的星条求解改成两遍：

```js
    // 两遍求解：心形带 → 星条 → （text 模式）实测读数宽度后重修心形带。
    // reserve=0 的第一遍就是 pips 模式的终值，不会来回抖。
    let hl = hudHeartsLayout(s, barX, barW, G.maxHp, 0);
    const lay = starStripLayout(s, barX, barW, maxStars, G.stars, G.maxHp, hl.hpRight);
    if (lay.mode === 'text'){
      const txt0 = '★ ' + lay.total + '/' + lay.maxStars;
      const room = Math.max(20*s, hl.readX - 6*s - hl.hpRight);
      const size0 = Math.max(11, Math.min(18*s, room/Math.max(4, txt0.length*0.62)));
      ctx.font = `800 ${size0}px ${FONT}`;
      hl = hudHeartsLayout(s, barX, barW, G.maxHp, ctx.measureText(txt0).width + 6*s);
    }
    G.starLayout = lay;
    G.hudHearts = hl;
```

（`maxStars` 用该处现有变量名；若现有调用直接写字面量，保持原样只追加第 7 个实参。）
3. 心形循环改用 `hl.hpX0 / hl.hpGap / hl.hpR`（替换原 `hpX0/hpGap/hpR` 的全部引用）。
4. 读数分支（`:4547-4553`）：右锚改 `hl.readX`，字号 room 改 `hl.readX - 6*s - hl.hpRight`，`ctx.fillText(txt, hl.readX, barY + barH/2);`。
5. 复习态分支（`:4565`）在 `G.starLayout = null;` 旁补 `G.hudHearts = null;`（同因：别把上一场的几何留给测试读到）。

- [ ] **Step 4: 运行确认通过**

Run: `node tests/run.js`
Expected: 全绿（含新 `hud` 组 3 条）。

既有用例若因 `areaX` 变化而翻转（例如某视口从 `text` 变 `pips`），只允许在"该断言原本钉的就是 `100*s` 死区几何"时更新，并在提交信息里写明；**绝不放宽任何"不重叠/不越界"断言**。

- [ ] **Step 5: 提交**

```bash
git add index.html tests/hud.test.js
git commit -m "fix: HUD 心形带与星级读数在窄屏互相重叠

心形锚在 barX+100*s 的固定偏移，胶囊左半整块留白；读数右对齐到胶囊右缘，两者都不看
胶囊实际宽度，360x691 实测重叠 39.3px。抽 hudHeartsLayout 纯函数，从胶囊宽度里按
reserve 分配心形带，不够时先缩心距再缩心半径（下限 0.62）；starStripLayout 增加可选
heartsRight 参数，星条起点跟随心形带右缘，不再各自硬编码 100*s 死区。"
```

---

### Task 2: 名字模块（playerName / praise / wordSentence）

**Files:**
- Modify: `index.html:1178`（`Store.load();` 之后插入名字模块）
- Modify: `index.html` 的 `EXPORTS` 行（harness `:18-19`）追加 `praise, wordSentence, playerName`
- Modify: `index.html:3304`、`:3342-3343`、`:3420`（改走 `praise`）
- Test: `tests/name.test.js`（新建）

**Interfaces:**
- Produces: `playerName()` → 字符串（默认 `'Bobby'`，trim，≤12 字符）；`praise(key)` → `{ text, sayText }`；`wordSentence(w)` → 字符串或 `null`。
- Consumes: `Store.settings.name`。

- [ ] **Step 1: 写失败测试**

```js
const assert = require('assert');
const harness = require('./harness');
module.exports = {
  name: 'name',
  cases: [
    ['playerName：默认/trim/空回退/12 字符截断', () => {
      const { X } = harness.load();
      X.Store.settings = {};
      assert.strictEqual(X.playerName(), 'Bobby');
      X.Store.settings = { name: '  Mia  ' };
      assert.strictEqual(X.playerName(), 'Mia');
      X.Store.settings = { name: '   ' };
      assert.strictEqual(X.playerName(), 'Bobby');
      X.Store.settings = { name: 'Bobbyannastasia' };
      assert.strictEqual(X.playerName().length, 12);
    }],
    ['praise：Bobby 命中带名 slug，改名回无名 slug，文字永远带当前名字', () => {
      const { X } = harness.load();
      X.Store.settings = {};
      let p = X.praise('great-job');
      assert.strictEqual(p.sayText, 'Great job, Bobby!');
      assert.strictEqual(p.text, 'Great job, Bobby!');
      X.Store.settings = { name: 'Mia' };
      p = X.praise('great-job');
      assert.strictEqual(p.sayText, 'Great job!', '改名后绝不请求不存在的带名音频');
      assert.strictEqual(p.text, 'Great job, Mia!');
      p = X.praise('level-clear');
      assert.strictEqual(p.sayText, 'Level clear!');
      assert.strictEqual(p.text, 'Level clear, Mia!');
      X.Store.settings = {};
      assert.strictEqual(X.praise('you-did-it').text, 'Bobby did it!');
      assert.strictEqual(X.praise('you-did-it').sayText, 'You did it, Bobby!');
      assert.strictEqual(X.praise('great-review').text, 'Bobby, great review!');
      assert.strictEqual(X.praise('great-review').sayText, 'Great review, Bobby!');
    }],
    ['wordSentence：替换 {name}，无 sent 返回 null', () => {
      const { X } = harness.load();
      X.Store.settings = {};
      assert.strictEqual(X.wordSentence({ w:'apple', sent:'{name} eats an apple.' }), 'Bobby eats an apple.');
      X.Store.settings = { name: 'Mia' };
      assert.strictEqual(X.wordSentence({ w:'apple', sent:'{name} eats an apple.' }), 'Mia eats an apple.');
      assert.strictEqual(X.wordSentence({ w:'apple' }), null);
      assert.strictEqual(X.wordSentence(null), null);
    }],
  ],
};
```

- [ ] **Step 2: 运行确认失败**

Run: `node tests/run.js`
Expected: `name` 组三条全 FAIL（`X.playerName is not a function`）。

- [ ] **Step 3: 实现模块**

在 `:1178` 的 `Store.load();` 之后插入（`const NAMED_LINES` 必须先于任何 `praise()` 调用求值，放在 Store 之后、`Pron` 之前正好）：

```js
// ---- 名字个性化（spec 2026-12-09-bobby-personalization）----
// 唯一出口：所有带名字的文案都从这三个函数取，避免名字散落在各绘制点。
const DEFAULT_NAME = 'Bobby';
function playerName(){
  const n = Store.settings && Store.settings.name;
  if (typeof n !== 'string') return DEFAULT_NAME;
  return n.trim().slice(0, 12) || DEFAULT_NAME;
}
// 带名音频白名单：只有这四条预生成过 mp3（tools/gen-audio.py 的 PHRASES）。
// 名字不是 Bobby 时语音回无名版——绝不拼名字进音频文本、绝不降级到浏览器 TTS。
// tpl 是屏幕文字（可以随界面改措辞），named/plain 是音频文本（必须与 mp3 逐字一致）。
const NAMED_LINES = {
  'great-job':    { named:'Great job, Bobby!',    plain:'Great job!',    tpl:'Great job, {n}!' },
  'level-clear':  { named:'Level clear, Bobby!',  plain:'Level clear!',  tpl:'Level clear, {n}!' },
  'you-did-it':   { named:'You did it, Bobby!',   plain:'You did it!',   tpl:'{n} did it!' },
  'great-review': { named:'Great review, Bobby!', plain:'Great review!', tpl:'{n}, great review!' },
};
function praise(key){
  const e = NAMED_LINES[key];
  const name = playerName();
  return { text: e.tpl.split('{n}').join(name),
           sayText: name === 'Bobby' ? e.named : e.plain };
}
function wordSentence(w){
  if (!w || typeof w.sent !== 'string' || !w.sent) return null;
  return w.sent.split('{name}').join(playerName());
}
```

改三处调用点：
- `:3304` → `if (G.soundOn) Pron.say(praise('great-job').sayText, 'en-US', { rate: 0.9, pitch: 1.2 });`
- `:3342-3343` → `{ text: praise('level-clear').sayText, lang:'en-US', rate:0.9, pitch:1.2 },` 与 `{ text: praise('you-did-it').sayText, lang:'en-US', rate:0.9, pitch:1.2 }`
- `:3420` → `if (G.soundOn) Pron.say(praise('great-review').sayText, 'en-US', { rate: 0.9, pitch: 1.2 });`

`EXPORTS` 行末尾追加 `,praise,wordSentence,playerName`。

- [ ] **Step 4: 运行确认通过**

Run: `node tests/run.js`
Expected: 全绿。

- [ ] **Step 5: 提交**

```bash
git add index.html tests/name.test.js
git commit -m "feat: 名字模块 playerName/praise/wordSentence 作为个性化唯一出口"
```

---

### Task 3: 四处文字呈现（标题副标题 / HUD 标签 / 庆祝副行 / 例句行）

**Files:**
- Modify: `index.html:5410`（`drawTitle` 副标题）、`:4553` 之后（`drawHud` 名字标签）、`:5548` 之后（`drawCheer` 副行）、`:6006` 之后（`drawReviewDone` 副行）、`:4302`（`drawOptions` 例句行）、`:2507`（选项带预留 22*S）、`:2868` / `:3447` / `:3266`（`G.sentenceText` 赋值与清理）
- Test: `tests/name.test.js` 追加用例

**Interfaces:**
- Consumes: Task 2 的三个函数、Task 1 的 `G.hudHearts`（HUD 标签右缘对齐胶囊右缘）。
- Produces: `G.sentenceText`（战斗答对时写、出题时清）。

- [ ] **Step 1: 写失败测试**

追加到 `tests/name.test.js`：

```js
    ['360x691 下副标题/例句行/庆祝副行居中在屏内，HUD 名字标签右对齐不越屏', () => {
      const { X, sandbox, textState } = harness.load();
      sandbox.window.innerWidth = 360; sandbox.window.innerHeight = 691;
      X.resize();
      X.Store.data = {}; X.Store.settings = {};
      const frame = (setup) => {
        const from = textState.length;
        setup(); X.render();
        return textState.slice(from);
      };
      const centered = (r) => {
        assert.ok(r, '文字未画出');
        assert.strictEqual(r.align, 'center', JSON.stringify(r.t) + ' 必须居中');
        assert.strictEqual(r.baseline, 'middle', JSON.stringify(r.t) + ' 必须 middle');
        const left = r.x - r.w/2;
        assert.ok(left >= 0 && left + r.w <= 360, JSON.stringify(r.t) + ' 占位越屏');
      };
      let f = frame(() => { X.G.state = 'title'; });
      centered(f.find(r => r.t === "Bobby's Word Battle"));
      X.startSelectedLevel(0);
      // HUD 名字标签刻意右对齐（对齐胶囊右缘），只验它没被屏幕右缘切掉
      f = frame(() => { X.G.state = 'play'; });
      const tag = f.find(r => r.t === 'Bobby');
      assert.ok(tag, 'HUD 未画出名字标签');
      assert.strictEqual(tag.align, 'right');
      assert.ok(tag.x <= 360 && tag.x - tag.w >= 0, '名字标签越屏');
      X.G.sentenceText = 'Bobby eats an apple.';
      f = frame(() => { X.G.state = 'play'; });
      centered(f.find(r => r.t === 'Bobby eats an apple.'));
      f = frame(() => { X.G.roundNo = 1; X.G.lastWordsRef = X.G.lastWordsRef || [];
        X.startCheer(3); X.G.cheer.t = 1; });
      centered(f.find(r => r.t === 'Bobby did it!'));
    }],
```

- [ ] **Step 2: 运行确认失败**

Run: `node tests/run.js`
Expected: 新用例 FAIL（四处文字都不存在）。

- [ ] **Step 3: 实现四处绘制**

四处副行一律画在 `translate` 块**之外**、用绝对坐标。原因：harness 的 ctx 桩不建模 transform（`tests/harness.js:57` 已注明该边界），`translate(W/2, …)` 块内 `fillText(t, 0, y)` 记录到的 x 是 0，测试无法判断真实屏幕位置。

1. `drawTitle`（`:5379`）：在 `:5410` 的 `ctx.restore()`（标题 translate 块结束）之后、`:5412` 的 `const bw` 之前插入。副标题 `'Speak · Aim · …'` 画在 translate 空间的 `56*s`，即绝对 `cy + 56*s`，名字行放它下一行：
```js
  const subName = playerName() + "'s Word Battle";
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${fitFontSize(subName, W*0.80, Math.min(20*s, W*0.045), 800)}px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fillText(subName, W/2, cy + 88*s);
  ctx.restore();
```
2. `drawHud`：星级读数块（`:4547-4553`，绝对坐标）之后、该函数末尾 `ctx.restore()` 之前插入。标签画在胶囊**外**下方（spec §4.2：不进胶囊，避免与心形带抢宽度），右缘对齐读数锚点：
```js
  const tag = playerName();
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${fitFontSize(tag, W*0.30, 14*s, 800)}px ${FONT}`;
  ctx.fillStyle = 'rgba(40,70,100,0.55)';
  ctx.fillText(tag, hl.readX, barY + barH + 12*s);
```
（`hl` 即 Task 1 的 `hudHeartsLayout` 返回值；复习态分支 `hl` 为 null，所以这段只写在战斗态分支里。）
3. `drawCheer`（`:5509`）：横幅在 `translate(W/2, H*0.18 + INSET.t)` 块内（`:5519`），块高 `bh = 74*s`。在该块的 `ctx.restore()`（`:5548` 的 `fillText` 之后）后插入（文案走 `praise`，不在绘制点手拼名字）：
```js
  ctx.save();
  ctx.globalAlpha = out;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cheerName = praise('you-did-it').text;
  ctx.font = `800 ${fitFontSize(cheerName, W*0.80, Math.min(20*s, W*0.045), 800)}px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.fillText(cheerName, W/2, H*0.18 + INSET.t + 56*s);
  ctx.restore();
```
4. `drawReviewDone`（`:5972`）：`'GREAT REVIEW!'` 在 `:6006`，坐标已是绝对的 `py + panelH*0.22`；下一行 `'You answered …'` 在 `py + panelH*0.42`。把副行插在这两者之间（`:6006` 之后）：
```js
  ctx.font = `800 ${Math.min(20*s, panelW*0.05)}px ${FONT}`;
  ctx.fillStyle = 'rgba(60,90,120,0.72)';
  ctx.fillText(praise('great-review').text, W/2, py + panelH * 0.31);
```
5. 例句行（spec §4.4：只文字、不发声、不折行，无 `sent` 就不显示）。先在选项带布局里给它留一条固定高度的带（`:2507`）：
```js
  const y0 = L.optTop + (bandH - cardH)/2 + 8*S + 22*S;
```
（`+ 22*S` 是常量预留，不随"有没有句子"变化——否则卡片会在答对瞬间跳一下。）
再在 `drawOptions`（`:4302`）函数体开头插入：
```js
  if (G.sentenceText){
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${fitFontSize(G.sentenceText, W*0.86, Math.min(18*S, W*0.045), 800)}px ${FONT}`;
    ctx.fillStyle = 'rgba(40,70,100,0.72)';
    ctx.fillText(G.sentenceText, W/2, L.optTop + 12*S);
    ctx.restore();
  }
```
6. 赋值与清理（三处，都在战斗路径上；复习路径 `reviewAsk` `:3383` 不动）：
   - `G` 初始对象（`:2385` 的 `question: null,` 之后）加 `sentenceText: null,`
   - `ask()` 的 `:2868`（`G.question = { … }`）之后加 `G.sentenceText = null;`（换题即清，上一题的句子绝不残留）
   - `answer()` 的正确分支（`:3443` 的 `if (res.correct){` 内、`:3447` 之后）加 `G.sentenceText = wordSentence(G.question.word);`
   - `startGame` 的战斗态 scrub 列表（`:3266` 的 `G.question = null;` 之后）加 `G.sentenceText = null;`

- [ ] **Step 4: 运行确认通过**

Run: `node tests/run.js`
Expected: 全绿。

- [ ] **Step 5: 提交**

```bash
git add index.html tests/name.test.js
git commit -m "feat: 名字进标题副标题/HUD 标签/庆祝副行/答对例句行"
```

---

### Task 4: L1 句子字段（spec 附录 A 逐条进 BANK）

**Files:**
- Modify: `index.html:54`（`BANK`）的六组：`pets:55`、`farm:67`、`fruit:155`、`food:198`、`colors:242`、`numbers:259`
- Test: `tests/name.test.js` 追加用例

**Interfaces:**
- Consumes: spec 附录 A 的 100 条句子（逐字复制，占位符 `{name}`）。
- Produces: BANK 条目的 `sent` 字段。

- [ ] **Step 1: 写失败测试**

```js
    ['L1 每个通过 wordUsable 的词都有 sent，且都含 {name} 占位符', () => {
      const { X } = harness.load();
      const l1 = X.LEVELS[0].groups.flatMap(g => X.BANK[g]).filter(X.wordUsable);
      assert.ok(l1.length > 0, 'L1 词数为 0，groups 取法错了');
      const missing = l1.filter(w => typeof w.sent !== 'string' || !w.sent.includes('{name}'));
      assert.deepStrictEqual(missing.map(w => w.w), [], '缺 sent 或缺占位符');
    }],
```

- [ ] **Step 2: 运行确认失败**

Run: `node tests/run.js`
Expected: FAIL，列出全部缺 `sent` 的词。

- [ ] **Step 3: 按 spec 附录 A 逐条加字段**

形如 `{ w:"apple", es:['🍎'], sent:"{name} eats an apple." },`。附录 A 有而词库没有的词跳过；词库有而附录 A 没有的词（若有）留空（界面不显示句子行）。

- [ ] **Step 4: 运行确认通过**

Run: `node tests/run.js`
Expected: 全绿。

- [ ] **Step 5: 提交**

```bash
git add index.html tests/name.test.js
git commit -m "feat: L1 词库补 sent 例句字段（spec 附录 A，100 条人工撰写）"
```

---

### Task 5: 设置面板的名字输入框

**Files:**
- Modify: `index.html:6051`（`setTeacherPanel`）、`index.html:6107` 之后（名字行 + 列表下移）、`index.html:6530`（面板命中分支）
- Modify: `tests/harness.js:80-91`（桩需要支持 DOM 节点登记）
- Test: `tests/name.test.js` 追加用例

**Interfaces:**
- Consumes: Task 2 的 `playerName()`、`Store.settings` / `Store.saveSettings()`。
- Produces: `G.teacherRects.nameRect`（drawTeacher 每帧写）；DOM `<input id="nameInput">`（仅面板打开时存在）。
- 说明：`setTeacherPanel` 已在 harness 的 `EXPORTS` 白名单里（`tests/harness.js:19`），本任务无需改 EXPORTS。

- [ ] **Step 1: 扩展 harness 桩，让 DOM 节点可观测**

`tests/harness.js` 里 `const storeData = {};`（`:79`）之后加：

```js
  // 名字输入框是真实 <input>（Canvas 画不出光标、唤不起软键盘），桩必须能登记/注销
  // 节点，否则"面板打开才有输入框、关闭必须卸载"这条断言无从观测。
  const domNodes = new Map();
```

`makeEl`（`:80-81`）改为带输入控件所需的最小表面：

```js
  const makeEl = (id) => ({ id, width:0, height:0, getContext:()=>ctxStub,
    getBoundingClientRect:()=>({left:0,top:0,width:1024,height:768}), addEventListener(){}, style:{},
    value:'', type:'', maxLength:0, autocomplete:'', onblur:null, onkeydown:null,
    focus(){}, blur(){ if (this.onblur) this.onblur(); },
    remove(){ domNodes.delete(this.id); } });
```

`sandbox.document`（`:90-91`）改为：

```js
    document: { getElementById:(id)=> id==='game' ? canvasEl : (domNodes.get(id) || null),
      createElement:()=>{const c=makeEl('c');c.width=100;c.height=100;return c;}, addEventListener(){},
      body:{ appendChild:(el)=>{ if (el && el.id) domNodes.set(el.id, el); return el; },
             removeChild:(el)=>{ if (el && el.id) domNodes.delete(el.id); } } },
```

- [ ] **Step 2: 写失败测试**

追加到 `tests/name.test.js`：

```js
    ['设置面板打开才挂 input，写盘后 playerName 跟随，关闭必须卸载', () => {
      const { X, sandbox } = harness.load();
      assert.strictEqual(sandbox.document.getElementById('nameInput'), null);
      X.Store.data = {}; X.Store.settings = {};
      X.G.teacherRects = {};
      X.setTeacherPanel(true);
      const el = sandbox.document.getElementById('nameInput');
      assert.ok(el, '面板打开应挂 input');
      assert.strictEqual(el.maxLength, 12, '必须限长 12');
      assert.strictEqual(el.value, 'Bobby', '初值应为当前名字');
      el.value = 'Mia';
      el.onblur();
      assert.strictEqual(X.playerName(), 'Mia');
      assert.strictEqual(X.Store.settings.name, 'Mia', '必须写盘');
      X.setTeacherPanel(false);
      assert.strictEqual(sandbox.document.getElementById('nameInput'), null, '关闭必须移除节点');
    }],
```

- [ ] **Step 3: 运行确认失败**

Run: `node tests/run.js`
Expected: FAIL（`getElementById('nameInput')` 为 null）。

- [ ] **Step 4: 实现**

1. `setTeacherPanel`（`:6051`）整体替换为：

```js
function setTeacherPanel(on){
  G.teacher = on;
  G.teacherResetArm = false;
  if (on) G.teacherRects = {};
  // 名字输入用真实 <input>：Canvas 里画不出光标、也唤不起平板软键盘。
  // 关闭面板必须卸载节点，否则它会一直盖在画面上吃掉孩子的点击与输入。
  const old = document.getElementById('nameInput');
  if (old) old.remove();
  if (!on) return;
  const el = document.createElement('input');
  el.id = 'nameInput';
  el.type = 'text';
  el.maxLength = 12;
  el.autocomplete = 'off';
  el.value = playerName();
  Object.assign(el.style, { position:'fixed', zIndex:'10', textAlign:'center',
    font:'800 16px system-ui, sans-serif', color:'#1f3145', background:'#fff',
    border:'2px solid #43c96f', borderRadius:'17px', outline:'none' });
  const commit = () => { Store.settings.name = el.value; Store.saveSettings(); };
  el.onblur = commit;
  el.onkeydown = (e) => { if (e.key === 'Enter'){ commit(); el.blur(); } };
  document.body.appendChild(el);
}
```

2. `drawTeacher`：在等级 chips 循环结束（`:6107` 的 `});`）之后插入名字行，并把统计列表整体下移一行的高度（`:6110` 的 `listTop`、`:6113` 的 `rowH`、`:6114` 的 `maxRows`）：

```js
  // 名字行：Canvas 只画标签与描边，真实 <input> 覆盖在这个矩形上（坐标即 CSS px，
  // 因为 canvas 是 position:fixed; top:0; left:0）。
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${13*s}px ${FONT}`;
  ctx.fillStyle = 'rgba(50,80,110,0.55)';
  ctx.fillText('Player name', px + 28*s, py + 133*s);
  const nh = 34*s, nx = px + 150*s, ny = py + 116*s, nw = pw - 150*s - 26*s;
  rr(nx, ny, nw, nh, nh/2);
  ctx.fillStyle = 'rgba(140,160,180,0.10)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(67,201,111,0.6)';
  ctx.lineWidth = 2*s;
  ctx.stroke();
  G.teacherRects.nameRect = { x:nx, y:ny, w:nw, h:nh };
  const nameEl = document.getElementById('nameInput');
  if (nameEl){
    nameEl.style.left = nx + 'px'; nameEl.style.top = ny + 'px';
    nameEl.style.width = nw + 'px'; nameEl.style.height = nh + 'px';
  }
```

同处三行常量改为（列表让出 36*s）：`const listTop = py + 164*s;`、`Math.min(40*s, (ph - 292*s) / …)`、`Math.floor((ph - 302*s) / …)`。

3. `onPointer` 的面板分支（`:6530` 的 `hit(T.close)` 之后）插入：

```js
    if (hit(T.nameRect)){
      const el = document.getElementById('nameInput');
      if (el) el.focus();
      return;
    }
```

- [ ] **Step 5: 运行确认通过**

Run: `node tests/run.js`
Expected: 全绿（含既有 teacher 面板用例——`setTeacherPanel` 的行为只增不改）。

- [ ] **Step 6: 提交**

```bash
git add index.html tests/harness.js tests/name.test.js
git commit -m "feat: 设置面板加名字输入框（真实 input 覆盖层，关闭即卸载）"
```

---

### Task 6: 带名音频生成与收尾

**Files:**
- Modify: `tools/gen-audio.py:21`（`PHRASES` 追加 **5** 条：四条 named + 无名版 `Great review!`）
- Modify: `index.html:2242`（`AV` 由脚本自动 bump）
- Verify: `audio/us/great-job-bobby.mp3` 等 **5** 个文件

> **执行回写（交付时）**：本节原写「4 条 / `phrases=18` / `:2214` / 4 个文件」均为误算 ——
> `PHRASES` 实有 15 条故期望 20；`AV` 在 `:2242`；漏了改名孩子实际会念的 `Great review!`。
> 理由与验收见 spec §5 / §9。

**Interfaces:**
- Consumes: Task 2 的 `NAMED_LINES` 白名单（slug 必须一一对应）。

- [ ] **Step 1: 追加 PHRASES**

```python
    "Great job, Bobby!", "Level clear, Bobby!", "You did it, Bobby!", "Great review, Bobby!",
```

- [ ] **Step 2: 生成（需用户当次点头后才跑）**

Run: `/tmp/el-venv/bin/python tools/gen-audio.py`
Expected: 输出 `phrases=20`；新增 5 个 mp3（`ok=5 skip=760 fail=0`）；`index.html` 的 `AV` 变 `el5`。
402 立即停止并报告，不重试。**绝不允许加 `--force`**（会把 764 条全部重生成，额度 ×150）。

- [ ] **Step 3: 校验 slug 对应**

Run: `ls audio/us/ | grep bobby`
Expected: `great-job-bobby.mp3  great-review.mp3  great-review-bobby.mp3  level-clear-bobby.mp3  you-did-it-bobby.mp3`

- [ ] **Step 4: 全量测试 + 提交**

Run: `node tests/run.js`
Expected: 全绿。

```bash
git add tools/gen-audio.py audio/us/great-job-bobby.mp3 audio/us/level-clear-bobby.mp3 audio/us/you-did-it-bobby.mp3 audio/us/great-review-bobby.mp3 audio/us/great-review.mp3 index.html tests/name.test.js tests/harness.js
git commit -m "feat: 生成 5 条表扬语音频（AV el4→el5）"
```

- [ ] **Step 5: 真机清单交回用户**

iPad Safari / 安卓 Chrome 各过一遍：输入框唤起键盘、带名音频真发声、改名后文字跟随且语音回无名版、L1 句子行可读性。
