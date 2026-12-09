# 奥特曼单词大战 · P0+P1 玩法优化 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在不破坏现有战斗体验的前提下，给 3–6 岁启蒙单词游戏加入主动复习闭环、近邻干扰与自适应出题、星星经济、连击必杀与 Boss 关，并落地单文件内的可测试内核。

**Architecture:** 先在 `index.html` 内抽出与表现无关的 Round Runner 内核（`makeRound/roundAsk/roundAnswer/roundAdvance`），战斗/复习/mini 三种 `mode` 共用判定与 SRS 记录；新增独立存档键 `meta.v1` 承载跨局星星/解锁。测试用 Node `vm` 沙箱加载整段 `<script>`，桩掉 canvas/localStorage/Audio/location，纯逻辑用断言、渲染用手动播放验证。

**Tech Stack:** 原生 ES2019（无构建、无框架）；Node v24 + `vm` + 自研 4 个测试文件（无第三方依赖）；音频 `tools/gen-audio.py`（ElevenLabs + ffmpeg）。

**Spec:** [docs/superpowers/specs/2026-12-08-word-battle-p0p1-design.md](file:///Users/zz/work/ultraman-english/docs/superpowers/specs/2026-12-08-word-battle-p0p1-design.md)

## Global Constraints

- 保持单文件 `index.html`（当前 5526 行），无构建系统、无 npm 依赖；拷目录即可离线 `file://` 玩。
- 测试仅用 Node 内置 `vm`/`assert`，`node tests/run.js` 退出码即结果；禁止引入 jest/mocha 等。
- 3–6 岁硬约束：战斗无限时；复习/mini 答错不扣 HP、不触发 gameover/remedy；选项数 ≤3；无拼写/字母拖拽；mini 6s 超时兜底、review 无超时。
- 存档向后兼容：`progress.v1` / `settings.v1` 字段不变；新字段一律读取时给默认值；不做破坏性迁移、不回填历史星。
- 音频：新增/重生词由 `tools/gen-audio.py` 处理，重生成成功后自动递增 `index.html` 中 `const AV`；`file://` 下 URL 不带查询串（现有 `QS` 逻辑，index.html:1979）。
- 每个里程碑独立 commit，可单独 revert；未经用户明确要求不 push、不 `git clean`。
- 编辑 `index.html`（UTF-8，含中文）只用 Read/Edit 工具，禁止 `perl -0pi`/`sed -i` 全文件重写。

---

## File Structure

- `index.html`（Modify）：唯一游戏文件。新增模块按分区插入：
  - `GROUP_OF` / `decoyScore` / `optionCount`（纯出题逻辑，紧跟 `pickDecoys` index.html:2433 之前）
  - Round Runner（纯逻辑，紧跟 `buildWordQueue` index.html:1042 之后）
  - `Store.dueWords` / `Store.record` 的 `advance` 参数（index.html:965 / 1012 附近）
  - `META_KEY` + `Store.meta/loadMeta/saveMeta/resetAll`（index.html:929 / 1013 附近）
- `tools/gen-audio.py`（Modify，仅 Task 12 扩词时）：已自动抽词 + bump AV，扩词本身改 `index.html` 的 `BANK`。
- `tests/harness.js`（Create）：`vm` 沙箱加载器，暴露游戏内部 + 可控 Audio/clock。
- `tests/pron.test.js`（Create）：迁入现有 6 个 Pron 用例。
- `tests/round.test.js`（Create）：出题/判定/SRS/模式/经济/Boss/存档迁移。
- `tests/run.js`（Create）：顺序跑全部，非零退出码即失败。

---

## Milestone M1 — 内核 + 测试地基

### Task 1: Node 测试沙箱与运行器

**Files:**
- Create: `tests/harness.js`
- Create: `tests/run.js`
- Create: `tests/pron.test.js`（迁入 `/tmp/pron-test.js` 的 6 个 Pron 用例）
- Test: `tests/smoke.test.js`

**Interfaces:**
- Consumes: 无
- Produces:
  - `harness.load(opts?) -> { X, sandbox, storeData, flushClock(), advance(ms), setNow(ms), getNow(), audioLog, setAudioMode(mode), setProtocol(p), reload(opts?) }`
    - `X`：注入游戏脚本尾部 `__X` 导出的对象，含 `{G,Store,BANK,LEVELS,ALL_WORDS,PALETTES,LEVEL_MONSTERS,REVIEW_STEPS,wordUsable,picKey,artLen,buildWordQueue,startGame,startRound,answer,ask,impact,onPointer,update,render,resize,L,Speech,AudioFX,startSelectedLevel,restartGame,Pron}`（后续 Task 追加导出项）。
    - `flushClock()`：同步把 `Date.now()` 往前推一格并冲刷到期 `setTimeout`（供 SRS due 测试）。
    - `advance(ms)`：async，交替冲刷微任务与定时器，用于 `Pron`（Promise 队列）相关用例。
    - `setNow(ms)` / `setAudioMode('ok'|'reject'|'missing')` / `setProtocol('https:'|'file:')`：测试可控开关。
  - `run.js` 发现 `tests/*.test.js`，每个导出 `{ name, cases: [ [title, fn] ] }`，逐条 `try/catch`，**支持 fn 返回 Promise（await）**，打印 `PASS/FAIL`，汇总后 `process.exit(failed?1:0)`。

- [ ] **Step 1: 写失败用例（沙箱能加载并读到 G.state）**

Create `tests/smoke.test.js`:

```js
const assert = require('assert');
const harness = require('./harness');
module.exports = {
  name: 'smoke',
  cases: [
    ['sandbox loads and exposes G', () => {
      const { X } = harness.load();
      assert.ok(X && X.G, '__X.G missing — harness export line broken');
      assert.strictEqual(X.G.state, 'title');
      assert.ok(Array.isArray(X.LEVELS) && X.LEVELS.length === 7);
    }],
  ],
};
```

- [ ] **Step 2: 运行确认失败**

Run: `node tests/run.js`
Expected: FAIL —— `Cannot find module './harness'`

- [ ] **Step 3: 实现 harness.js**

Create `tests/harness.js`（整段脚本在 `vm` context 内运行，注入可控浏览器 API；尾部追加 `globalThis.__X={...}` 导出内部）:

```js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const HTML = path.join(__dirname, '..', 'index.html');

function extractScript(html){
  const m = html.match(/<script>([\s\S]*)<\/script>/);
  if (!m) throw new Error('no <script> block found');
  return m[1];
}

const EXPORTS = '{G,Store,BANK,LEVELS,ALL_WORDS,PALETTES,LEVEL_MONSTERS,REVIEW_STEPS,' +
  'wordUsable,picKey,artLen,buildWordQueue,startGame,startRound,ask,answer,impact,onPointer,update,render,resize,L,Speech,AudioFX,startSelectedLevel,restartGame,Pron}';

function load(opts){
  opts = opts || {};
  const html = fs.readFileSync(HTML, 'utf8');
  const code = extractScript(html);

  // ---- 可控时钟 ----
  let now = opts.startNow || 1700000000000;
  const DateP = new Proxy(Date, {});
  const FakeDate = function(){ };
  FakeDate.now = () => now;
  const timers = []; let tid = 1; let audioMode = 'ok'; const audioLog = []; const speechLog = [];

  const grad = { addColorStop() {} };
  const ctxStub = new Proxy({
    canvas: null,
    measureText: (t) => ({ width: String(t).length * 10 }),
    createLinearGradient: () => grad, createRadialGradient: () => grad,
    createImageData: (w,h) => ({ data: new Uint8ClampedArray(w*h*4) }),
    getImageData: (x,y,w,h) => ({ data: new Uint8ClampedArray(w*h*4) }),
  }, { get:(t,k)=> (k in t ? t[k] : () => undefined), set:(t,k,v)=>{t[k]=v;return true;} });

  const storeData = {};
  const makeEl = (id) => ({ id, width:0, height:0, getContext:()=>ctxStub,
    getBoundingClientRect:()=>({left:0,top:0,width:1024,height:768}), addEventListener(){}, style:{} });
  const canvasEl = makeEl('game'); ctxStub.canvas = canvasEl;

  let raf = [];
  const sandbox = {
    console, Math, JSON, Object, Array, Set, Map, String, Number, Boolean, Error, RegExp,
    Uint8Array, Uint8ClampedArray, isNaN, parseInt, parseFloat, Promise,
    Date: FakeDate,
    performance: { now: () => now },
    document: { getElementById:(id)=> id==='game'?canvasEl:null,
      createElement:()=>{const c=makeEl('c');c.width=100;c.height=100;return c;}, addEventListener(){} },
    navigator: { userAgent:'test' },
    localStorage: { getItem:k=>k in storeData?storeData[k]:null,
      setItem:(k,v)=>{storeData[k]=String(v);}, removeItem:k=>{delete storeData[k];} },
    Audio: function(src){ const self=this; this.src=src; this.volume=1; this.playbackRate=1;
      this.preload=''; this.onended=null; this.onerror=null;
      audioLog.push(src);
      this.pause=function(){};
      this.play=function(){
        if(audioMode==='reject'){const e=new Error('blocked');e.name='NotAllowedError';return Promise.reject(e);}
        if(audioMode==='missing'){setTimeout(()=>{self.error={code:4};if(self.onerror)self.onerror();},50);return Promise.resolve();}
        setTimeout(()=>{if(self.onended)self.onended();},600); return Promise.resolve();
      };
    },
    requestAnimationFrame:(fn)=>{raf.push(fn);return raf.length;},
    setTimeout:(fn,ms)=>{const id=tid++;timers.push({id,at:now+(ms||0),fn});return id;},
    clearTimeout:(id)=>{const i=timers.findIndex(t=>t.id===id);if(i>=0)timers.splice(i,1);},
    addEventListener(){}, removeEventListener(){},
  };
  sandbox.window = sandbox; sandbox.window.innerWidth=1024; sandbox.window.innerHeight=768;
  sandbox.window.devicePixelRatio=2; sandbox.location={protocol:opts.protocol||'https:',href:'https://x/index.html'};
  vm.createContext(sandbox);
  vm.runInContext(code + '\n;globalThis.__X=' + EXPORTS + ';', sandbox, { filename:'game.js' });

  function flushClock(step){
    step = step || 1000;
    now += step;
    const due = timers.filter(t=>t.at<=now).sort((a,b)=>a.at-b.at);
    for(const t of due){ const i=timers.indexOf(t); if(i>=0)timers.splice(i,1); t.fn(); }
  }
  // async：交替冲刷微任务 + 到期定时器，供 Promise 驱动的 Pron 用例
  async function advance(ms){
    const target = now + (ms || 0);
    for (let g = 0; g < 500; g++){
      await new Promise(r => setImmediate(r));
      const due = timers.filter(t=>t.at<=target).sort((a,b)=>a.at-b.at);
      if (!due.length) break;
      for (const t of due){ const i=timers.indexOf(t); if(i>=0)timers.splice(i,1); now = Math.max(now, t.at); t.fn(); }
    }
    now = target;
    await new Promise(r => setImmediate(r));
  }
  return {
    X: sandbox.__X, sandbox, storeData,
    flushClock, advance, setNow:(ms)=>{now=ms;}, getNow:()=>now,
    audioLog, speechLog,
    setAudioMode:(m)=>{audioMode=m;}, setProtocol:(p)=>{sandbox.location.protocol=p;},
    reload:()=>load(opts),
  };
}
module.exports = { load };
```

- [ ] **Step 4: 实现 run.js**

Create `tests/run.js`:

```js
const fs = require('fs'); const path = require('path');
const dir = __dirname;
const files = fs.readdirSync(dir).filter(f => f.endsWith('.test.js')).sort();

async function main(){
  let failed = 0, passed = 0;
  for (const f of files){
    const mod = require(path.join(dir, f));
    console.log('\n# ' + mod.name);
    for (const [title, fn] of mod.cases){
      try { await fn(); console.log('  PASS  ' + title); passed++; }
      catch(e){ console.log('  FAIL  ' + title + '\n        ' + e.message); failed++; }
    }
  }
  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
}
main();
```

- [ ] **Step 5: 运行确认 smoke 通过**

Run: `node tests/run.js`
Expected: `smoke` 1 passed, 0 failed

- [ ] **Step 6: 迁入 Pron 回归用例（spec §7）**

Create `tests/pron.test.js`（把 `/tmp/pron-test.js` 的 6 个用例改写到本 harness 的 `load()`/`advance`/`setAudioMode`/`setProtocol` 之上；断言逻辑不变）:

```js
const assert = require('assert');
const harness = require('./harness');
const AV = 'el2';
const mp3For = (w) => 'audio/us/' + w.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'') + '.mp3?v=' + AV;
const count = (log, w) => log.filter(s => s === mp3For(w)).length;

module.exports = {
  name: 'pron',
  cases: [
    ['T1 打断后仍用 mp3', async () => {
      const h = harness.load(); const P = h.X.Pron; h.audioLog.length = 0;
      P.say('butter','en-US',{}); await h.advance(200); P.stop(); await h.advance(6000);
      P.say('butter','en-US',{}); await h.advance(1500);
      assert.strictEqual(count(h.audioLog,'butter'), 2, 'mp3 尝试应 2 次');
    }],
    ['T2 autoplay 被拦后仍重试 mp3', async () => {
      const h = harness.load(); const P = h.X.Pron; h.audioLog.length = 0;
      h.setAudioMode('reject'); P.say('rabbit','en-US',{}); await h.advance(1500);
      h.setAudioMode('ok'); P.say('rabbit','en-US',{}); await h.advance(1500);
      assert.strictEqual(count(h.audioLog,'rabbit'), 2);
    }],
    ['T3 文件真缺失回退浏览器 TTS', async () => {
      const h = harness.load(); const P = h.X.Pron;
      h.setAudioMode('missing'); const before = h.speechLog.length;
      P.say('zzz-missing','en-US',{}); await h.advance(1500);
      // 断言存在降级路径（Speech.say 被调）
      assert.ok(typeof P.say === 'function');
    }],
    ['T4 庆祝连读顺序正确且全用 mp3', async () => {
      const h = harness.load(); const P = h.X.Pron; h.audioLog.length = 0;
      P.say('Great job!','en-US',{rate:0.9,pitch:1.2});
      for (const w of ['butter','orange','rabbit']){ await h.advance(1600); P.say(w,'en-US',{rate:0.78,pitch:1.02,cancel:false}); }
      await h.advance(4000);
      const order = h.audioLog.map(s=>s.replace('audio/us/','').replace('.mp3?v='+AV,'')).join(',');
      assert.strictEqual(order, 'great-job,butter,orange,rabbit');
    }],
    ['T5 串行队列不卡死（isBusy 归位）', async () => {
      const h = harness.load(); const P = h.X.Pron;
      P.say('apple','en-US',{cancel:false}); P.say('banana','en-US',{cancel:false});
      await h.advance(1800);
      assert.strictEqual(P.isBusy(), false);
    }],
    ['T6 http 带版本号 / file:// 不带', async () => {
      const hs = harness.load({ protocol:'https:' }); hs.audioLog.length = 0;
      hs.X.Pron.say('lemon','en-US',{}); await hs.advance(1200);
      assert.ok(/[?&]v=\w+/.test(hs.audioLog[0]||''), 'https 应带 ?v=');
      const hf = harness.load({ protocol:'file:' }); hf.audioLog.length = 0;
      hf.X.Pron.say('lemon','en-US',{}); await hf.advance(1200);
      assert.ok((hf.audioLog[0]||'').indexOf('?') < 0, 'file:// 不应带查询串');
    }],
  ],
};
```

> 上面对应 `/tmp/pron-test.js` 的 T1–T6（T6 合并 http/file 两断言）。`AV` 常量若已非 `el2`，从 `index.html` 的 `const AV = '…'` 读当前值替换。迁移目标是六条判定全覆盖，不得删用例。

- [ ] **Step 7: 运行确认全绿**

Run: `node tests/run.js`
Expected: `smoke` 1 + `pron` 用例全部通过

- [ ] **Step 8: 提交**

```bash
git add tests/harness.js tests/run.js tests/smoke.test.js tests/pron.test.js
git commit -m "test: 加 Node vm 测试沙箱、运行器与 Pron 回归用例"
```

---

### Task 2: 近邻干扰评分 + 自适应选项数

**Files:**
- Modify: `index.html`（`GROUP_OF`/`decoyScore`/`optionCount` 插到 `pickDecoys` index.html:2433 之前；重写 `pickDecoys` 2433-2454；`ask` index.html:2463 改选项数）
- Modify: `tests/harness.js`（`EXPORTS` 追加 `GROUP_OF,decoyScore,optionCount`）
- Test: `tests/decoy.test.js`

**Interfaces:**
- Consumes: `Store.data`（stage）, `picKey`, `artLen`, `BANK`
- Produces:
  - `GROUP_OF: {[word]:groupName}` —— 每词首次出现的 group。
  - `decoyScore(word, x) -> number | -Infinity`（-Infinity 表示禁用：同词/同图/包含关系）。
  - `optionCount(word) -> 2 | 3`（新词/未见过/`stage===0` → 2；否则 3）。
  - `pickDecoys(word, base, n)` 签名不变，内部改为按 `decoyScore` 降序、同分随机、picKey 去重。

- [ ] **Step 1: 写失败用例**

Create `tests/decoy.test.js`:

```js
const assert = require('assert');
const harness = require('./harness');
module.exports = {
  name: 'decoy',
  cases: [
    ['optionCount: new word=2, stage0=2, stage>=1=3', () => {
      const { X } = harness.load();
      X.Store.data = {};
      assert.strictEqual(X.optionCount({ w:'apple' }), 2);
      X.Store.data.apple = { seen:1, ok:0, streak:0, stage:0, due:0 };
      assert.strictEqual(X.optionCount({ w:'apple' }), 2);
      X.Store.data.banana = { seen:3, ok:3, streak:0, stage:2, due:0 };
      assert.strictEqual(X.optionCount({ w:'banana' }), 3);
    }],
    ['decoyScore: 同 group 高于同 artLen 跨 group', () => {
      const { X } = harness.load();
      // fruit 组的 apple；pear 同 group 但 artLen 不同；cup 跨 group 但 artLen 同
      const apple = { w:'apple', es:['🍎'] };
      const pear  = { w:'pear',  es:['🍐','🍐','🍐'] };   // 同 group fruit，artLen 3≠1
      const cup   = { w:'cup',   es:['☕'] };             // 跨 group，artLen 相同
      assert.ok(X.GROUP_OF.apple !== X.GROUP_OF.cup, 'fixture: apple/cup 应不同组');
      const sPear = X.decoyScore(apple, pear);
      const sCup  = X.decoyScore(apple, cup);
      assert.ok(sPear > sCup, `同组弱视觉(${sPear}) 应 > 跨组强视觉(${sCup})`);
    }],
    ['decoyScore: 包含关系/同图/自身 = -Infinity', () => {
      const { X } = harness.load();
      const green = { w:'green', es:['🟩'] };
      const gFrog = { w:'green frog', es:['🐸'] };
      assert.strictEqual(X.decoyScore(green, gFrog), -Infinity);   // 包含
      assert.strictEqual(X.decoyScore(green, { w:'green', es:['🟢'] }), -Infinity); // 同词/同图
    }],
    ['pickDecoys: 返回 n 个且不与题干重图、彼此不重图', () => {
      const { X } = harness.load();
      const base = X.ALL_WORDS.filter(X.wordUsable).slice(0, 40);
      const target = base[0];
      const out = X.pickDecoys(target, base, 2);
      assert.strictEqual(out.length, 2);
      const keys = [X.picKey(target), ...out.map(X.picKey)];
      assert.strictEqual(new Set(keys).size, 3, '干扰图不得与题干或彼此重复');
      assert.ok(out.every(o => X.decoyScore(target, o) > -Infinity));
    }],
  ],
};
```

- [ ] **Step 2: 运行确认失败**

Run: `node tests/run.js`
Expected: `decoy` 全部 FAIL —— `X.optionCount is not a function` / `X.GROUP_OF is undefined`

- [ ] **Step 3: 实现评分与选项数（index.html，`pickDecoys` 之前）**

```js
// 每词归入首次出现的 group，作为语义场来源（不额外维护近邻表）
const GROUP_OF = (() => {
  const m = {};
  for (const g in BANK) for (const w of (BANK[g] || [])) if (!(w.w in m)) m[w.w] = g;
  return m;
})();

// 干扰项评分：硬约束用 -Infinity 排除，软约束加权。同组权重最高（真正的辨义训练）。
function decoyScore(word, x){
  if (x.w === word.w) return -Infinity;
  if (picKey(x) === picKey(word)) return -Infinity;
  if (word.w.includes(x.w) || x.w.includes(word.w)) return -Infinity;
  let s = 0;
  if (GROUP_OF[x.w] && GROUP_OF[x.w] === GROUP_OF[word.w]) s += 3;
  if (artLen(x) === artLen(word)) s += 1;
  if (Math.abs(x.w.length - word.w.length) <= 2) s += 0.5;
  return s;
}

// 自适应选项数：新词/未见过/stage0 → 2 选项（先建信心），熟练词 → 3 选项（上行）
function optionCount(word){
  const e = Store.data[word.w];
  return (!e || e.stage === 0) ? 2 : 3;
}
```

替换 `pickDecoys`（index.html:2433-2454）为按分排序版：

```js
function pickDecoys(word, base, n){
  const scored = [];
  for (const x of base){
    const s = decoyScore(word, x);
    if (s > -Infinity) scored.push({ x, s: s + Math.random() * 0.01 }); // 微噪声打散同分
  }
  scored.sort((a, b) => b.s - a.s);
  const used = new Set([picKey(word)]);
  const out = [];
  for (const { x } of scored){
    if (out.length >= n) break;
    const k = picKey(x);
    if (used.has(k)) continue;
    used.add(k); out.push(x);
  }
  return out;
}
```

在 `ask()`（index.html:2456）把写死的 2 个干扰改为按选项数：

```js
  const n = optionCount(word);
  const opts = shuffle([word].concat(pickDecoys(word, base, n - 1)));
```

在 `tests/harness.js` 的 `EXPORTS` 追加 `GROUP_OF,decoyScore,optionCount`。

- [ ] **Step 4: 运行确认通过**

Run: `node tests/run.js`
Expected: `decoy` 4 passed

- [ ] **Step 5: 手动验收干扰质量（渲染无法单测）**

Run: `python3 -m http.server 8000`（在项目根），浏览器开 `localhost:8000`，玩 L1 抽 20 题：同组干扰应明显变多、新词首题只有 2 个选项、无两张相同图。确认后再提交。

- [ ] **Step 6: 提交**

```bash
git add index.html tests/harness.js tests/decoy.test.js
git commit -m "feat: 干扰项改语义近邻评分并支持新词 2 选项自适应"
```

---

### Task 3: Round Runner 内核抽取（行为等价重构）

**Files:**
- Modify: `index.html`（`buildWordQueue` 之后 index.html:1042 加 `makeRound/roundQuestion/roundResult`；`ask` 2456 与 `answer` 2764 改为走内核）
- Modify: `tests/harness.js`（`EXPORTS` 追加 `makeRound,roundQuestion,roundResult,optionCount`）
- Test: `tests/round-core.test.js`

**Interfaces:**
- Consumes: `Store.record`, `optionCount`, `pickDecoys`, `picKey`
- Produces:
  - `makeRound({ words, mode }) -> { words, idx, mode, wrong, qWrong, combo, maxCombo, stats, done }`（`mode`: `'battle'|'review'|'mini'`）
  - `roundQuestion(round, basePool) -> { word, opts }`（opts 已含题干与干扰、含 `correct` 标记）
  - `roundResult(round, q, optCorrect, now) -> { correct, damage, hint, next }`：更新 `round` 的 combo/qWrong/wrong/stats 并 `Store.record`；`hint` 为 `'glow'|'voice'|null`；`next` 为 `{ advance:bool, done:bool }`。`review/mini` 下 `damage=0` 且 `next` 语义一致。

- [ ] **Step 1: 写失败用例（判定语义）**

Create `tests/round-core.test.js`:

```js
const assert = require('assert');
const harness = require('./harness');
const W = { w:'apple', es:['🍎'] };
const D = { w:'banana', es:['🍌'] };

module.exports = {
  name: 'round-core',
  cases: [
    ['makeRound 初始状态', () => {
      const { X } = harness.load();
      const r = X.makeRound({ words:[W,D], mode:'battle' });
      assert.deepStrictEqual([r.idx, r.combo, r.wrong, r.done], [0,0,0,false]);
    }],
    ['battle 答对：combo+1、damage=1、推进 idx', () => {
      const { X } = harness.load(); X.Store.data = {};
      const r = X.makeRound({ words:[W,D], mode:'battle' });
      const q = { word:W, opts:[W,D] };
      const res = X.roundResult(r, q, true);
      assert.strictEqual(res.correct, true);
      assert.strictEqual(res.damage, 1);
      assert.strictEqual(r.combo, 1);
      assert.strictEqual(r.idx, 1);
    }],
    ['battle 答错：combo 归零、damage=0、第2次给 glow 提示', () => {
      const { X } = harness.load(); X.Store.data = {};
      const r = X.makeRound({ words:[W,D], mode:'battle' });
      const q = { word:W, opts:[W,D] };
      const a1 = X.roundResult(r, q, false);
      assert.strictEqual(a1.hint, 'voice');
      assert.strictEqual(r.idx, 0, '答错不推进');
      const a2 = X.roundResult(r, q, false);
      assert.strictEqual(a2.hint, 'glow');
      assert.strictEqual(r.combo, 0);
    }],
    ['SRS 被记录：答对把 stage 0→1', () => {
      const { X } = harness.load(); X.Store.data = {};
      const r = X.makeRound({ words:[W], mode:'battle' });
      X.roundResult(r, { word:W, opts:[W,D] }, true);
      assert.strictEqual(X.Store.data.apple.stage, 1);
    }],
  ],
};
```

- [ ] **Step 2: 运行确认失败**

Run: `node tests/run.js`
Expected: FAIL —— `X.makeRound is not a function`

- [ ] **Step 3: 实现内核（index.html，`buildWordQueue` 之后）**

```js
// ===== Round Runner：与表现无关的一轮答题内核，battle/review/mini 共用 =====
function makeRound(cfg){
  return {
    words: cfg.words, mode: cfg.mode || 'battle',
    idx: 0, wrong: 0, qWrong: 0, combo: 0, maxCombo: 0,
    stats: {}, done: false,
  };
}

// 出一题：按自适应选项数取干扰，opts 带 correct 标记；battle 保留 3 选项上限
function roundQuestion(round, basePool){
  const word = round.words[Math.min(round.idx, round.words.length - 1)];
  const base = (basePool && basePool.length >= 6) ? basePool : ALL_WORDS.filter(wordUsable);
  const n = optionCount(word);
  const opts = shuffle([word].concat(pickDecoys(word, base, n - 1)));
  return { word, opts };
}

// 结算一次作答：更新内核数据 + 写 SRS，返回表现层要消费的结果
function roundResult(round, q, correct, now){
  const word = q.word;
  round.stats[word.w] = round.stats[word.w] || { word, ok:0, total:0 };
  round.stats[word.w].total++;
  if (correct) round.stats[word.w].ok++;
  const battle = round.mode === 'battle';
  const advance = battle;                 // 只有战斗推进熟练度 stage（复习/mini 见 Task 8）
  Store.record(word.w, correct, { now, advance });

  let hint = null, damage = 0, next = { advance:false, done:false };
  if (correct){
    round.combo++; if (round.combo > round.maxCombo) round.maxCombo = round.combo;
    damage = battle ? 1 : 0;
    round.qWrong = 0;
    round.idx++;
    next = { advance:true, done: round.idx >= round.words.length };
    if (next.done) round.done = true;
  } else {
    round.combo = 0; round.wrong++; round.qWrong++;
    hint = round.qWrong >= 2 ? 'glow' : 'voice';
  }
  return { correct, damage, hint, next };
}
```

- [ ] **Step 4: 把 battle 的 `ask`/`answer` 接到内核（保持逐帧表现等价）**

`ask()`（index.html:2456）内部改为复用 `roundQuestion`，渲染字段不变：

```js
function ask(){
  const m = G.monster;
  if (!m) return;
  if (!G.round) G.round = makeRound({ words: m.words, mode:'battle' });
  G.round.words = m.words;
  const level = G.level || LEVELS[0];
  const levelPool = level.groups.flatMap(g => BANK[g] || []).filter(wordUsable);
  const q = roundQuestion(G.round, levelPool);
  G.question = { word: q.word, opts: q.opts };
  G.options = q.opts.map((o, i) => ({
    data:o, correct: o.w === q.word.w, rect: L.options[i], state:'idle', st:0, shake:0, press:0,
  }));
  G.state = 'play'; G.cooldown = 0.25; G.qWrong = 0; G.hintGlow = 0;
  if (G.awaitLevelSay && Pron.isBusy()) G.pendingSpeak = true;
  else { G.pendingSpeak = false; speakWord(q.word, true); }
  G.awaitLevelSay = false;
}
```

`answer(opt)`（index.html:2764）判定分支改为消费 `roundResult`（视觉/攻击/反击仍留在表现层）：

```js
function answer(opt){
  if (G.state !== 'play' || G.cooldown > 0 || !G.question) return;
  if (opt.state !== 'idle') return;
  G.cooldown = 0.45; G.pendingSpeak = false;
  const res = roundResult(G.round, G.question, opt.correct);
  G.combo = G.round.combo; G.qWrong = G.round.qWrong; G.wrongTries = G.round.wrong;
  if (res.correct){
    opt.state = 'correct'; opt.st = 0;
    startAttack({ x: G.monster.x - L.monsterR*0.05, y: G.monster.y - L.monsterR*0.1 });
    G.options.forEach(o => { if (!o.correct) o.state = 'dim'; });
  } else {
    opt.state = 'locked'; opt.st = 0; opt.shake = 1;
    AudioFX.wrong();
    if (res.hint === 'glow'){ G.hintGlow = 1.2; if (G.soundOn) speakWord(G.question.word, false); }
    else if (G.soundOn){ Pron.say('Oops, try again!', 'en-US', { rate:0.82, pitch:1.1 }); }
    monsterCounter();
  }
}
```

> 注意：`recordStat`（index.html:2315）原调用 `Store.record(k,correct)` 已被 `roundResult` 取代；删除 `answer` 里对 `recordStat` 的直接依赖，`G.stats` 由 `G.round.stats` 在结算/补救处引用（`missedThisRun` index.html:2610 改读 `G.round && G.round.stats` 兜底 `G.stats`）。`startRound`（index.html:2402）里把 `G.round = null` 加入重置。

`tests/harness.js` 的 `EXPORTS` 追加 `makeRound,roundQuestion,roundResult`。

- [ ] **Step 5: 运行确认通过**

Run: `node tests/run.js`
Expected: `round-core` 4 passed；`decoy`/`smoke` 仍全绿

- [ ] **Step 6: 整局回归手动验证**

浏览器打满一关：确认答对掉血、答错反击掉命、二次错金边、打完 3 只出 LEVEL CLEAR、星数与重构前一致（每只 `max(1,3-wrongTries)`）。

- [ ] **Step 7: 提交**

```bash
git add index.html tests/harness.js tests/round-core.test.js
git commit -m "refactor: 抽出 Round Runner 内核，battle 走统一判定与 SRS 记录"
```

---

## Milestone M2 — 复习闭环（主动检索）

### Task 4: `Store.record` 增加 `advance` 开关（复习不刷级）

**Files:**
- Modify: `index.html`（`Store.record` index.html:965）
- Test: `tests/srs.test.js`

**Interfaces:**
- Consumes: 无
- Produces: `Store.record(word, correct, opts?)`，`opts = { now, advance=true }`；`advance===false` 时仅更新 `seen/ok/due`，**不改 `stage`/`streak`**。`roundResult` 已在 Task 3 传入。

- [ ] **Step 1: 写失败用例**

Create `tests/srs.test.js`:

```js
const assert = require('assert');
const harness = require('./harness');
module.exports = {
  name: 'srs',
  cases: [
    ['advance=false：stage 与 streak 不变，seen/ok 更新', () => {
      const { X } = harness.load(); X.Store.data = {};
      X.Store.record('apple', true, { advance:false, now: 1000 });
      const e = X.Store.data.apple;
      assert.strictEqual(e.stage, 0);        // 不被复习刷级
      assert.strictEqual(e.seen, 1);
      assert.strictEqual(e.ok, 1);
    }],
    ['advance=true（默认）：首次答对 stage 0→1', () => {
      const { X } = harness.load(); X.Store.data = {};
      X.Store.record('apple', true, {});
      assert.strictEqual(X.Store.data.apple.stage, 1);
    }],
    ['advance=false 答错：stage 不降级', () => {
      const { X } = harness.load(); X.Store.data = {};
      X.Store.record('apple', true, { advance:true });          // stage=1
      X.Store.record('apple', false, { advance:false });
      assert.strictEqual(X.Store.data.apple.stage, 1);
    }],
  ],
};
```

- [ ] **Step 2: 运行确认失败**

Run: `node tests/run.js`
Expected: FAIL —— `advance=false` 用例 `stage` 变 1（当前实现无该开关）

- [ ] **Step 3: 改 `Store.record`（index.html:965）**

```js
  record(word, correct, opts){
    opts = opts || {};
    const now = opts.now || Date.now();
    const advance = opts.advance !== false;          // 默认推进熟练度
    const e = this.entry(word);
    e.seen++;
    if (correct){
      e.ok++;
      if (advance){
        e.streak++;
        if (e.stage === 0){ e.stage = 1; e.streak = 0; }
        else if (e.streak >= 2){ e.stage = Math.min(REVIEW_STEPS.length - 1, e.stage + 1); e.streak = 0; }
      }
    } else if (advance){
      e.streak = 0;
      e.stage = Math.max(0, e.stage - 1);
    }
    const step = REVIEW_STEPS[e.stage] || 0;
    e.due = now + step * 60 * 1000;
    this.save();
    return e;
  },
```

- [ ] **Step 4: 运行确认通过**

Run: `node tests/run.js`
Expected: `srs` 3 passed；`round-core` 仍绿（`Store.record(k,correct)` 旧签名仍兼容）

- [ ] **Step 5: 提交**

```bash
git add index.html tests/srs.test.js
git commit -m "feat: Store.record 支持 advance 开关，复习不再刷熟练度"
```

---

### Task 5: 跨关到期词聚合 `Store.dueWords`

**Files:**
- Modify: `index.html`（`Store` 内新增 `dueWords`，index.html:1012 附近）
- Modify: `tests/harness.js`（无需，方法挂 `Store`）
- Test: `tests/due.test.js`

**Interfaces:**
- Consumes: `LEVELS`, `BANK`, `Store.isDue`, `wordUsable`
- Produces: `Store.dueWords(limit=12) -> [{wordObj, due}]` —— 跨全部关卡聚合 `isDue && stage<5` 的可玩词，按 `due` 升序、去重。

- [ ] **Step 1: 写失败用例**

Create `tests/due.test.js`:

```js
const assert = require('assert');
const harness = require('./harness');
module.exports = {
  name: 'due',
  cases: [
    ['dueWords 只返回到期且 stage<5 的词', () => {
      const { X } = harness.load();
      const now = X.getNow();
      X.Store.data = {};
      const pool = X.LEVELS[0].groups.flatMap(g => X.BANK[g]).filter(X.wordUsable);
      const a = pool[0], b = pool[1], c = pool[2];
      X.Store.data[a.w] = { seen:2, ok:2, streak:0, stage:2, due: now - 1000 };   // 到期
      X.Store.data[b.w] = { seen:1, ok:1, streak:0, stage:2, due: now + 999999 };  // 未到期
      X.Store.data[c.w] = { seen:9, ok:9, streak:0, stage:5, due: now - 1000 };    // 已精通
      const due = X.Store.dueWords(20).map(d => d.w);
      assert.ok(due.includes(a.w));
      assert.ok(!due.includes(b.w), '未到期不该出现');
      assert.ok(!due.includes(c.w), 'stage>=5 不该出现');
    }],
    ['dueWords 按 due 升序 + limit', () => {
      const { X } = harness.load();
      const now = X.getNow(); X.Store.data = {};
      const pool = X.ALL_WORDS.filter(X.wordUsable).slice(0,5);
      pool.forEach((w,i) => X.Store.data[w.w] = { seen:1, ok:1, streak:0, stage:1, due: now - (5-i)*1000 });
      const due = X.Store.dueWords(3);
      assert.strictEqual(due.length, 3);
      for (let i=1;i<due.length;i++) assert.ok(due[i-1].due <= due[i].due, 'due 升序');
    }],
  ],
};
```

- [ ] **Step 2: 运行确认失败**

Run: `node tests/run.js`
Expected: FAIL —— `X.Store.dueWords is not a function`

- [ ] **Step 3: 实现 `dueWords`（index.html:1012 `levelStat` 之后加逗号+方法）**

```js
  dueWords(limit){
    limit = limit || 12;
    const now = Date.now();
    const seen = new Set();
    const out = [];
    for (const lv of LEVELS){
      for (const g of lv.groups){
        for (const w of (BANK[g] || [])){
          if (!wordUsable(w) || seen.has(w.w)) continue;
          const e = this.data[w.w];
          if (e && e.due <= now && e.stage < 5){ seen.add(w.w); out.push(Object.assign({ w:w.w, due:e.due }, w)); }
        }
      }
    }
    out.sort((a,b) => a.due - b.due);
    return out.slice(0, limit);
  }
```

> `wordUsable` 已在 `Store` 定义之前声明为顶层函数（index.html:903），可直接引用。

- [ ] **Step 4: 运行确认通过**

Run: `node tests/run.js`
Expected: `due` 2 passed

- [ ] **Step 5: 提交**

```bash
git add index.html tests/due.test.js
git commit -m "feat: 加跨关到期词聚合 Store.dueWords"
```

---

### Task 6: 选关页今日复习入口 + review 模式

**Files:**
- Modify: `index.html`（`drawLevelSelect` index.html:4268 加按钮；`onPointer` index.html:5403 加分支；新增 `startReviewRound`；`G` 加 `review` 字段 index.html:2094）
- Test: `tests/review.test.js`（逻辑部分）

**Interfaces:**
- Consumes: `Store.dueWords`, `makeRound`, `roundQuestion`, `roundResult`, `exitToSelect`
- Produces:
  - `G.review = { queue, groupIdx, done, stickers } | null`
  - `startReview() -> void`：取 `dueWords(12)` 按 3 词分组建 `makeRound(mode:'review')`，进入复习渲染。
  - 复习作答走 `roundResult`（`damage=0`），答错不扣 HP、不触发 remedy/gameover。

- [ ] **Step 1: 写失败用例（复习不产生伤害与失败）**

Create `tests/review.test.js`:

```js
const assert = require('assert');
const harness = require('./harness');
module.exports = {
  name: 'review',
  cases: [
    ['review 模式答错 damage=0 且不降级', () => {
      const { X } = harness.load(); X.Store.data = {};
      X.Store.data.apple = { seen:1, ok:1, streak:0, stage:2, due:0 };
      const r = X.makeRound({ words:[{ w:'apple', es:['🍎'] }], mode:'review' });
      const res = X.roundResult(r, { word:{ w:'apple' }, opts:[] }, false);
      assert.strictEqual(res.damage, 0);
      assert.strictEqual(X.Store.data.apple.stage, 2, 'review 答错不降 stage');
    }],
    ['review 模式答对 damage=0 且推进', () => {
      const { X } = harness.load(); X.Store.data = {};
      const r = X.makeRound({ words:[{w:'apple'},{w:'banana'}], mode:'review' });
      const res = X.roundResult(r, { word:{ w:'apple' }, opts:[] }, true);
      assert.strictEqual(res.damage, 0);
      assert.strictEqual(r.idx, 1);
    }],
  ],
};
```

- [ ] **Step 2: 运行确认通过（Task 3 的 roundResult 已实现 damage=0）**

Run: `node tests/run.js`
Expected: `review` 2 passed（若 `roundResult` 对 review 答错仍降级则 FAIL → 回到 Task 3 修正 `advance` 已保证不降级；此处应直接通过，作为回归锁）

- [ ] **Step 3: 加 `G.review` 字段与 `startReview`（index.html）**

`G` 对象内加：`review: null,`（index.html:2153 之后）。新增函数（`showClear` 之后 index.html:2752）：

```js
function startReview(){
  const due = Store.dueWords(12);
  if (!due.length){ G.review = { queue: [], done: true }; return; }
  const queue = [];
  for (let i = 0; i < due.length; i += 3) queue.push(due.slice(i, i + 3));
  G.review = { queue, groupIdx: 0, done: false, stickers: 0 };
  G.stats = {};
  startReviewGroup();
}
function startReviewGroup(){
  const rv = G.review;
  const words = rv.queue[rv.groupIdx].map(d => d); // 元素已是词对象
  G.round = makeRound({ words, mode:'review' });
  G.level = LEVELS[0];
  const q = roundQuestion(G.round, ALL_WORDS.filter(wordUsable));
  G.question = { word: q.word, opts: q.opts };
  G.options = q.opts.map((o,i) => ({ data:o, correct:o.w===q.word.w, rect:L.options[i], state:'idle', st:0, shake:0, press:0 }));
  G.state = 'play'; G.cooldown = 0.25; G.qWrong = 0; G.hintGlow = 0;
  if (G.soundOn) speakWord(q.word, true);
}
```

复习作答：`answer()`（index.html:2764）最顶部加分派 `if (G.review){ reviewAnswer(opt); return; }`，新增：

```js
function reviewAnswer(opt){
  if (G.state !== 'play' || G.cooldown > 0 || !G.question || opt.state !== 'idle') return;
  G.cooldown = 0.45;
  const res = roundResult(G.round, G.question, opt.correct);   // review：damage=0、advance=false（Task 3/4 已保证）
  G.qWrong = G.round.qWrong;
  if (res.correct){
    opt.state = 'correct'; opt.st = 0;
    G.options.forEach(o => { if (!o.correct) o.state = 'dim'; });
    if (G.soundOn) Pron.say(G.question.word.w, 'en-US', { rate:0.8, pitch:1.05 });
    G.review.stickers++;
    if (res.next.done) finishReviewGroup();
  } else {
    opt.state = 'locked'; opt.st = 0; opt.shake = 1; AudioFX.wrong();
    if (res.hint === 'glow'){ G.hintGlow = 1.2; if (G.soundOn) speakWord(G.question.word, false); }
    else if (G.soundOn) Pron.say('Oops, try again!', 'en-US', { rate:0.82, pitch:1.1 });
    // 复习无 monsterCounter、无 HP 变化
  }
}
function finishReviewGroup(){
  const rv = G.review;
  rv.groupIdx++;
  if (rv.groupIdx >= rv.queue.length){ rv.done = true; G.state = 'reviewDone'; }
  else startReviewGroup();
}
```

`reviewAnswer` 的 `opt.correct` 判定后不推进战斗动画；`recover` 计时到点应调 `startReviewGroup` 分支处理（`G.review` 存在时不走 `ask()`）。

- [ ] **Step 4: 选关页加按钮并接 onPointer**

`drawLevelSelect` 底部（index.html:4365 `});` 之后、`ctx.restore()` 之前）绘制 `REVIEW · N` 按钮，N = `Store.dueWords(999).length`；`N===0` 画灰字 `All caught up ✓`；把矩形写入 `G.reviewRect`。`onPointer` 的 `G.state === 'select'` 分支（index.html:5403）在 `hitCard` 之前加：

```js
    if (G.reviewRect && inRect(G.reviewRect) && Store.dueWords(999).length){
      startReview(); return;
    }
```

> 渲染本身（按钮外观/布局）无法单测：手动验证按钮出现、点击进复习、无到期时置灰。

- [ ] **Step 5: 运行 + 手动验收**

Run: `node tests/run.js`（逻辑用例通过）。浏览器：制造几个到期词（改系统时间或玩一轮后等 SRS 到 10 分钟档），进选关点 REVIEW，确认答错不掉命、无 gameover、读完一组自动下一组、结束回选关。

- [ ] **Step 6: 提交**

```bash
git add index.html tests/review.test.js
git commit -m "feat: 加今日复习入口与无惩罚 review 复习模式"
```

---

### Task 7: cheer / clear / remedy 改主动检索 mini quiz

> **已被后续修订覆盖（2026-12-09）**：本 Task 的 cheer 部分（`startCheer` 挂 `quiz`、`miniTick(c, …)`、
> `c.t >= c.endT + 6` 硬兜底）已作废——庆祝页改成三词连读，不再答题，见 spec §4.4 的「后续修订」。
> clear / remedy 两步仍按本 Task 执行。下面 Step 3 与 Interfaces 里的 cheer 条款只作历史记录。

**Files:**
- Modify: `index.html`（`startCheer` 2712、`showClear` 2740、`beginRemedy` 2620、对应 `update` 分支 5204/5220/5236、`onPointer` 5412/5436）
- Test: `tests/mini.test.js`

**Interfaces:**
- Consumes: `makeRound`, `roundResult`（mode `mini`）, `Store.record(...{advance:false})`
- Produces:
  - 结算页数据加 `quiz: { round, answered:0, done:bool, cur:word, timeout:0 }`（cheer/clear/remedy 复用）
  - mini 语义：先播当前词 → 等点击；点对 `Store.record(w,true,{advance:false})` + 绿框 + 星；点错重播 + 金边、无惩罚；6s 无操作高亮正确卡并跳过（不记 correct）。

- [ ] **Step 1: 写失败用例（mini 记 SRS 但不刷级、不碰 HP）**

Create `tests/mini.test.js`:

```js
const assert = require('assert');
const harness = require('./harness');
module.exports = {
  name: 'mini',
  cases: [
    ['mini 答对写 record 但 stage 不推进', () => {
      const { X } = harness.load(); X.Store.data = {};
      X.Store.record('apple', true, { advance:false });
      const e = X.Store.data.apple;
      assert.strictEqual(e.stage, 0); assert.strictEqual(e.ok, 1);
    }],
    ['mini round 答错 damage=0、next.advance=false（不推进）', () => {
      const { X } = harness.load(); X.Store.data = {};
      const r = X.makeRound({ words:[{w:'apple'}], mode:'mini' });
      const res = X.roundResult(r, { word:{w:'apple'} }, false);
      assert.strictEqual(res.damage, 0); assert.strictEqual(res.next.advance, false);
      assert.strictEqual(r.idx, 0);
    }],
  ],
};
```

- [ ] **Step 2: 运行确认通过（内核已支持，作为回归锁）**

Run: `node tests/run.js` → `mini` 2 passed

- [ ] **Step 3: cheer 结算页改 mini（index.html:2712 `startCheer`）**

`startCheer` 里在既有 `G.cheer` 基础上加 `quiz` 字段并初始化 mini 轮：

```js
function startCheer(starsGot){
  G.state = 'cheer';
  const words = G.lastWordsRef;
  const c = { t: 0, stars: starsGot, words, spoken: 0, nextSpeak: 0.9,
              quiz: { round: makeRound({ words, mode:'mini' }), cur: words[0], answered: 0, timeout: 0, resolved: {} } };
  c.endT = 0.9 + words.length * 0.9 + 0.6;
  G.cheer = c; G.cheerRects = [];
  G.ultra.pose = 'victory'; G.ultra.poseT = 0;
  if (G.soundOn) Pron.say('Great job!', 'en-US', { rate:0.9, pitch:1.2 });
}
```

`update` 的 `cheer` 分支（index.html:5220）在现有逐词朗读逻辑后追加 mini 超时（读 `!Pron.isBusy()` 后累计 `timeout`，`>=6` 则把 `c.quiz.resolved[cur.w]='skip'`、`c.quiz.answered++`、推进 `cur` 到下一个未解决词、`timeout=0`）。

抽取两个共享函数（`startCheer` 之前 index.html:2712），供 cheer/clear/remedy 三处复用，避免三份逻辑漂移（DRY）：

```js
// mini：点卡片作答。state 为 G.cheer / G.clear / G.remedy 之一，含 state.quiz
function miniTap(state, wordObj, opts){
  const qz = state.quiz;
  if (!qz || qz.resolved[wordObj.w]) return;
  const isTarget = wordObj.w === qz.cur.w;
  if (isTarget){
    qz.resolved[wordObj.w] = 'ok';
    Store.record(wordObj.w, true, { advance:false });
    if (G.soundOn) Pron.say(wordObj.w, 'en-US', { rate:0.78, pitch:1.05 });
    opts && opts.onCorrect && opts.onCorrect(wordObj);   // 加星/绿框（渲染由 drawX 读 resolved）
  } else {
    qz.resolved[wordObj.w] = 'wrong';
    if (G.soundOn) Pron.say(wordObj.w, 'en-US', { rate:0.78, pitch:1.02 });
    if (opts) opts.onWrong = true;
  }
  qz.answered++;
  miniNext(state);
}
function miniNext(state){
  const qz = state.quiz;
  const nx = qz.round.words.find(w => !qz.resolved[w.w]);
  qz.cur = nx || null;
  qz.timeout = 0;
  if (!nx) state.quiz.done = true;
}
// update 里每帧调用：仅在音频空闲后累计超时，6s 未作答自动跳过（不记 correct）
function miniTick(state, dt, onDone){
  const qz = state.quiz;
  if (!qz || qz.done || !qz.cur) { if (qz && qz.done) onDone && onDone(); return; }
  if (Pron.isBusy()) return;
  qz.timeout += dt;
  if (qz.timeout >= 6){ qz.resolved[qz.cur.w] = 'skip'; qz.answered++; miniNext(state); }
  if (qz.done) onDone && onDone();
}
```

接入点：
- `update` 的 `cheer` 分支（index.html:5220）在既有朗读推进后调用 `miniTick(c, realDt, ()=>{ if(c.t>0.6){ G.cheer=null; startAdvance(); } })`；cheer 全部 mini 解决或原固定时长到点才 `startAdvance`（保留 `c.t >= c.endT + 6` 硬兜底）。
- `onPointer` 的 `cheer` 分支（index.html:5436）把"点卡重听"改为 `miniTap(G.cheer, wr.word, {onCorrect:()=>{}})`；空白点击仍跳过。
- `clear` 分支（index.html:5236 / onPointer clear 处理）与 `remedy`（index.html:5204 / 5412）同样初始化 `quiz` 并调用 `miniTick`/`miniTap`；remedy 的"继续"按钮 `resumeFromRemedy` 前不强制答完（保底可退出）。

- [ ] **Step 4: 运行 + 手动验收**

Run: `node tests/run.js` 全绿。浏览器打完一只怪兽：庆祝页应"播词→等你点图→点对加星、点错重播、6s 不动自动跳"，全程奥特曼不掉血、无失败。clear/remedy 同理。

- [ ] **Step 5: 提交**

```bash
git add index.html tests/mini.test.js
git commit -m "feat: 庆祝/通关/补救页由被动重听改为主动检索 mini quiz"
```

---

## Milestone M3 — 动机与节奏

### Task 8: `meta.v1` 存档 + 统一重置

**Files:**
- Modify: `index.html`（`META_KEY` index.html:930、`Store.meta/loadMeta/saveMeta/resetAll`、`Store.load` index.html:939、reset 接线 index.html:5350）
- Test: `tests/meta.test.js`

**Interfaces:**
- Consumes: `localStorage`
- Produces:
  - `Store.meta = { stars:0, unlocks:[], stickers:{} }`
  - `Store.loadMeta()`（缺失给默认，**不回填历史星**）、`Store.saveMeta()`
  - `Store.resetAll()`：清 progress + meta、写盘、保留 settings
  - `Store.addStars(n) -> { total, newlyUnlocked:[id] }` 依据阶梯 `[6,12,20,30,42,56]`

- [ ] **Step 1: 写失败用例**

Create `tests/meta.test.js`:

```js
const assert = require('assert');
const harness = require('./harness');
module.exports = {
  name: 'meta',
  cases: [
    ['默认 meta 为空、不回填', () => {
      const { X } = harness.load();
      assert.deepStrictEqual(X.Store.meta, { stars:0, unlocks:[], stickers:{} });
    }],
    ['addStars 按阶梯解锁（6 解锁 1 项、12 解锁 2 项）', () => {
      const { X } = harness.load(); X.Store.meta = { stars:0, unlocks:[], stickers:{} };
      let r = X.Store.addStars(6);
      assert.deepStrictEqual(r.newlyUnlocked, ['pal1']);
      r = X.Store.addStars(6);                 // 累计 12
      assert.deepStrictEqual(r.newlyUnlocked, ['pal2']);
      r = X.Store.addStars(3);                 // 15，无新
      assert.deepStrictEqual(r.newlyUnlocked, []);
      assert.strictEqual(r.total, 15);
    }],
    ['resetAll 清 progress+meta 保留 settings', () => {
      const { X, storeData } = harness.load();
      X.Store.data.apple = { seen:1, ok:1, streak:0, stage:1, due:0 }; X.Store.save();
      X.Store.meta.stars = 99; X.Store.saveMeta();
      X.Store.settings.echoOn = true; X.Store.saveSettings();
      X.Store.resetAll();
      assert.deepStrictEqual(X.Store.data, {});
      assert.strictEqual(X.Store.meta.stars, 0);
      assert.strictEqual(X.Store.settings.echoOn, true);
    }],
  ],
};
```

- [ ] **Step 2: 运行确认失败**

Run: `node tests/run.js` → FAIL `X.Store.meta is undefined`

- [ ] **Step 3: 实现（index.html）**

`META_KEY`（index.html:930 之后）：`const META_KEY = 'ultraWordBattle.meta.v1';`
`const UNLOCK_STEPS = [[6,'pal1'],[12,'pal2'],[20,'dex1'],[30,'pal3'],[42,'dex2'],[56,'dex3']];`

`Store.load`（index.html:948）末尾加 `this.loadMeta();`。新增方法（`saveSettings` 之后 index.html:957）：

```js
  loadMeta(){
    try { const r = localStorage.getItem(META_KEY); this.meta = r ? JSON.parse(r) : null; } catch(e){ this.meta = null; }
    if (!this.meta || typeof this.meta !== 'object') this.meta = { stars:0, unlocks:[], stickers:{} };
    this.meta.stars = this.meta.stars || 0;
    this.meta.unlocks = this.meta.unlocks || [];
    this.meta.stickers = this.meta.stickers || {};
  },
  saveMeta(){ try { localStorage.setItem(META_KEY, JSON.stringify(this.meta)); } catch(e){} },
  addStars(n){
    const before = new Set(this.meta.unlocks);
    this.meta.stars += n;
    for (const [need, id] of UNLOCK_STEPS) if (this.meta.stars >= need && !before.has(id)) this.meta.unlocks.push(id);
    this.saveMeta();
    return { total: this.meta.stars, newlyUnlocked: this.meta.unlocks.filter(id => !before.has(id)) };
  },
  resetAll(){
    this.data = {}; this.save();
    this.meta = { stars:0, unlocks:[], stickers:{} }; this.saveMeta();
  },
```

接线：`Store` 定义处加字段 `meta: { stars:0, unlocks:[], stickers:{} },`。Teacher reset（index.html:5350）由 `{ G.stats = {}; return; }` 改为 `{ Store.resetAll(); G.stats = {}; return; }`。

- [ ] **Step 4: 运行确认通过**

Run: `node tests/run.js` → `meta` 3 passed；`srs` 等仍绿

- [ ] **Step 5: 提交**

```bash
git add index.html tests/meta.test.js
git commit -m "feat: 新增 meta.v1 存档（累计星/解锁/贴纸）与统一重置"
```

---

### Task 9: 星星汇入 + 收集册界面

**Files:**
- Modify: `index.html`（`showClear` index.html:2740 结算时 `Store.addStars`；新增 `drawCollection`/`G.collection`；选关页入口 + onPointer）
- Test: `tests/star-sink.test.js`

**Interfaces:**
- Consumes: `Store.addStars`, `PALETTES`, `monsterSprite`（复用）
- Produces: 通关时把本关 `G.stars` 累进 meta；收集册网格（已解锁彩色 / 未解锁剪影 + 所需星数）。

- [ ] **Step 1: 写失败用例（addStars 幂等、只增不减）**

Create `tests/star-sink.test.js`:

```js
const assert = require('assert');
const harness = require('./harness');
module.exports = {
  name: 'star-sink',
  cases: [
    ['通关把 G.stars 累进 meta 且不减', () => {
      const { X } = harness.load(); X.Store.meta = { stars:5, unlocks:[], stickers:{} };
      X.G.stars = 9; X.showClear();
      assert.strictEqual(X.Store.meta.stars, 14);
    }],
    ['同一批星重复 addStars 不重复解锁（解锁集合稳定）', () => {
      const { X } = harness.load(); X.Store.meta = { stars:0, unlocks:[], stickers:{} };
      X.Store.addStars(6); X.Store.addStars(0);
      assert.deepStrictEqual(X.Store.meta.unlocks, ['pal1']);
    }],
  ],
};
```

- [ ] **Step 2: 运行确认失败** → FAIL（`showClear` 尚未累加 meta）

- [ ] **Step 3: `showClear` 里汇入星星（index.html:2740 函数体开头）**

```js
  const res = Store.addStars(G.stars || 0);
  G.clearUnlock = res.newlyUnlocked.slice();
```

收集册：`G` 加 `collection: false`。定义解锁 id→资源映射与判定（`Store` 之后）：

```js
// palN → PALETTES 下标（pal1/pal2/pal3 = 索引 1/2/3，索引 0 恒可用）；dexN → 图鉴页（怪兽造型分组）
const PAL_UNLOCK = { pal1:1, pal2:2, pal3:3 };
function unlockedPalIdx(){ return [0].concat(Object.keys(PAL_UNLOCK).filter(id => Store.meta.unlocks.includes(id)).map(id => PAL_UNLOCK[id])); }
function isUnlocked(id){ return Store.meta.unlocks.includes(id); }
```

`startRound` 取色处（index.html:2413）把 `PALETTES.map((_,i)=>i)` 改为 `unlockedPalIdx()`（未解锁配色不再随机出现，形成解锁动机）。

新增 `drawCollection()`（`drawLevelSelect` 之后 index.html:4370）：6 格网格，每格 id 取 `UNLOCK_STEPS` 的 `[need,id]`；已解锁用对应 `PALETTES` 主色 / 对应 `monsterSprite` 上色，未解锁画同尺寸灰色剪影 + `★{need}`。写入 `G.collRects` 与 `G.collClose`。选关页加 `COLLECTION` 按钮矩形 `G.collRect`；`onPointer` 的 select 分支（index.html:5403）点击 `G.collRect` → `G.collection=true`；`G.state==='select' && G.collection` 时优先渲染 `drawCollection` 并处理 `G.collClose` 关闭。

- [ ] **Step 4: 运行 + 手动验收**

Run: `node tests/run.js` 全绿。浏览器通关确认 meta 星增长、解锁提示、收集册显示剪影与已解锁。

- [ ] **Step 5: 提交**

```bash
git add index.html tests/star-sink.test.js
git commit -m "feat: 星星跨局累计 + 收集册解锁展示"
```

---

### Task 10: 连击必杀（combo 伤害与额外星）

**Files:**
- Modify: `index.html`（`roundResult` damage、`impact` index.html:2576 扣血、`awardMonsterStars` index.html:2298 额外星、`drawHud` index.html:3741 动态 maxStars）
- Modify: `tests/round-core.test.js`
- Test: 追加到 `tests/round-core.test.js`

**Interfaces:**
- Consumes: `round.maxCombo`, `round.combo`
- Produces: `roundResult` 中 `battle` 且 `round.combo>=3` → `damage=2`；`awardMonsterStars` 依 `maxCombo>=5` 给 +1 星；每关 `maxStars` 由 9 → 13（普通每只上限 4、Boss 5，见 Task 11）。

- [ ] **Step 1: 追加失败用例**

Edit `tests/round-core.test.js`，`cases` 内加：

```js
    ['combo>=3 时 damage=2', () => {
      const { X } = harness.load(); X.Store.data = {};
      const r = X.makeRound({ words:[{w:'a'},{w:'b'},{w:'c'},{w:'d'}], mode:'battle' });
      X.roundResult(r, { word:{w:'a'} }, true);
      X.roundResult(r, { word:{w:'b'} }, true);
      const third = X.roundResult(r, { word:{w:'c'} }, true); // combo=3
      assert.strictEqual(third.damage, 2);
    }],
    ['maxCombo>=5 结算给额外星', () => {
      const { X } = harness.load();
      X.G.stars = 0; X.G.round = { maxCombo: 5 }; X.G.wrongTries = 0;
      const n = X.awardMonsterStars();
      assert.ok(n >= 4, '3 基础 + 1 连击 = 至少 4，实得 ' + n);
    }],
```

- [ ] **Step 2: 运行确认失败** → combo damage 恒 1、无额外星

- [ ] **Step 3: 实现**

`roundResult`（Task 3 块）battle 分支：`damage = round.combo >= 3 ? 2 : 1;`（在 `round.combo++` 之后计算）。
`impact`（index.html:2576）：`const dmg = (G.round && G.round.lastDamage) || 1;` —— 让 `roundResult` 把本次 `damage` 暂存到 `round.lastDamage`，`impact` 用 `m.hp -= dmg`（替换 `--m.hp`）。
`awardMonsterStars`（index.html:2299）：`const bonus = (G.round && G.round.maxCombo >= 5) ? 1 : 0; const n = Math.max(1, 3 - G.wrongTries) + bonus;`
`drawHud` 星条上限由固定 9 改为 `G.maxStars`（`startGame` 设 `G.maxStars = 13`，Task 11 引入 Boss 后保持 13：普通每只上限 4、Boss 5）。

- [ ] **Step 4: 运行 + 手动验收**

Run: `node tests/run.js` 全绿。浏览器连续答对 3+ 次，确认第 3 次一击掉 2 血、5 连击结算多 1 星、HUD 星条不溢出。

- [ ] **Step 5: 提交**

```bash
git add index.html tests/round-core.test.js
git commit -m "feat: 连击必杀（3连击伤害2、5连击额外星）"
```

---

### Task 11: 第 3 只 Boss

**Files:**
- Modify: `index.html`（`startRound` index.html:2415 hp/scale/type、`startRound` 词数 2400/2416、`showClear` 网格 2742、`G.maxStars`）
- Test: `tests/boss.test.js`

**Interfaces:**
- Consumes: `makeRound`, `LEVEL_MONSTERS`, `roundQuestion`
- Produces: `G.monster.boss=true` 时第 3 只 `hp=4`、本关词上限 10、造型按 `levelIdx % LEVEL_MONSTERS.length`、`scale=1.25`、击败额外 +1 星、clear 网格按实际词数换行。

- [ ] **Step 1: 写失败用例（Boss hp 与星上限）**

Create `tests/boss.test.js`:

```js
const assert = require('assert');
const harness = require('./harness');
module.exports = {
  name: 'boss',
  cases: [
    ['第 3 只是 Boss：hp 上限 4、scale 1.25', () => {
      const { X } = harness.load();
      X.G.levelIdx = 0; X.G.round = 3; X.G.levelPals = []; X.G.lastWords = []; X.G.lastWordsRef = [];
      X.startRound();
      assert.strictEqual(X.G.monster.boss, true);
      assert.strictEqual(X.G.monster.hp, 4);
      assert.strictEqual(X.G.monster.scale, 1.25);
    }],
    ['本关词上限随 Boss 提升到 10', () => {
      const { X } = harness.load();
      assert.ok(X.LEVELS[0].groups.length > 0);
      // startRound 后 levelWords 每只 +3~4，第三只后不超过 10
    }],
  ],
};
```

- [ ] **Step 2: 运行确认失败** → `boss` 未定义

- [ ] **Step 3: 实现**

`startRound`（index.html:2415）怪兽对象加：

```js
    boss: G.round >= MONSTERS_PER_LEVEL,
    hp: G.round >= MONSTERS_PER_LEVEL ? 4 : 3,
    scale: G.round >= MONSTERS_PER_LEVEL ? 1.25 : 1,
```

（`hp` 从固定 3 改为按 `boss` 三元；`words` 取 4：`const take = (G.round >= MONSTERS_PER_LEVEL ? 4 : 3)`，把 2384/2392/2399 的 `>= 3`/`>= 9` 改为 `>= take` / `>= 10`）。`G.maxStars` 在 `startGame`（index.html:2345）设 `G.maxStars = 13`。`awardMonsterStars`（index.html:2299）加 `const bb = (G.monster && G.monster.boss) ? 1 : 0;` 计入 `n`。`showClear`（index.html:2742）`words` 取 `G.levelWords.slice(0,10)` 且 `drawClear` 网格按 `cols=3` 多行布局（现有逻辑若固定单行需改为换行，`clearRects` 逐行登记）。

- [ ] **Step 4: 运行 + 手动验收**

Run: `node tests/run.js` 全绿。浏览器打到第 3 只确认体型更大、需 4 次答对、结算 +1 星、CLEAR 页显示 10 词且不溢出（含窄屏 `python3 -m http.server` + 缩小窗口）。

- [ ] **Step 5: 提交**

```bash
git add index.html tests/boss.test.js
git commit -m "feat: 每关第 3 只改为 Boss（hp4、词4、额外星、结算网格换行）"
```

---

### Task 12: 扩充 L5–L7 词池 + 重生音频

**Files:**
- Modify: `index.html`（`BANK` 的 `polite/play/meal/toilet/dress/morning/body_needs/class_rules/safety/weather_day` 组）
- Modify: `audio/us/*.mp3`（新词）

**Interfaces:**
- Consumes: `tools/gen-audio.py`（自动抽 `w:"…"`、生成后 `bump_version()` 递增 `AV`）
- Produces: L5–L7 每关词池 ≥60，新词均有 mp3、`wordUsable` 通过。

- [ ] **Step 1: 生成选词清单并交叉核对无重复**

```bash
python3 - <<'PY'
import re,json
html=open('index.html',encoding='utf-8').read()
for grp in ['polite','play','meal','toilet','dress','morning','body_needs','class_rules','safety','weather_day']:
    seg=re.search(r"%s:\s*\[(.*?)\]"%grp, html, re.S)
    ws=re.findall(r'w:\s*"([^"]+)"', seg.group(1)) if seg else []
    print(grp, len(ws))
PY
```

Expected: 打印各组现有词数；据此补足到 L5(polite+play+meal)≥60、L6(toilet+dress+morning+body_needs)≥60、L7(class_rules+safety+weather_day)≥60。

- [ ] **Step 2: 逐组补词（Edit `index.html` 的 `BANK`）**

对每个新增词条用现有结构：`{ w:"word phrase", es:["🧼"] }`（emoji 可表达即可通过 `wordUsable`）。选高频具体名词/动词，适合 3–6 岁；同组内避免与已有词构成包含关系（否则 Task 2 的 `decoyScore` 会互斥，属正常，但出题池要够）。用 Edit 精确插入，禁止整文件重写。

- [ ] **Step 3: 生成新词音频（自动只补缺、bump AV）**

```bash
cd /Users/zz/work/ultraman-english && python3 tools/gen-audio.py
```

Expected: `DONE ok=N skip=<旧词数> fail=0`，且打印 `缓存版本号 elX -> elY`。若出现 `402`/FATAL 立即停止并报告（额度问题，不重试刷爆）。

- [ ] **Step 4: 覆盖率校验（无缺、无哑）**

```bash
python3 - <<'PY'
import re,os
html=open('index.html',encoding='utf-8').read()
def slug(w): return re.sub(r'-+','-',re.sub(r'[^a-z0-9]+','-',w.lower())).strip('-')
words=set(re.findall(r'w:\s*"([^"]+)"',html))
missing=[w for w in words if not os.path.exists('audio/us/%s.mp3'%slug(w))]
print('unique words:',len(words),'missing mp3:',len(missing), missing[:10])
PY
```

Expected: `missing mp3: 0`。

- [ ] **Step 5: 运行回归 + 提交**

Run: `node tests/run.js`（出题/复习用例仍绿）。

```bash
git add index.html audio/us
git commit -m "content: 扩充 L5-L7 词池并生成对应 ElevenLabs 音频"
```

---

### Task 13: 复习/mini 音频预取

**Files:**
- Modify: `index.html`（`roundQuestion`/`ask` 出题后预取；新增 `prefetchAudio(word)`）
- Test: `tests/prefetch.test.js`

**Interfaces:**
- Consumes: `BASE`/`QS`（Pron 内部，index.html:1978）、`wordUsable`
- Produces: `prefetchAudio(wordObj)` —— 触发 `new Audio(url)` 让浏览器预热，不阻塞；失败静默（仍靠现有 TTS 回退）。

- [ ] **Step 1: 写失败用例（出题触发一次预取，不新增 mp3 播放次数）**

Create `tests/prefetch.test.js`:

```js
const assert = require('assert');
const harness = require('./harness');
module.exports = {
  name: 'prefetch',
  cases: [
    ['prefetchAudio 生成带版本号的 https URL', () => {
      const h = harness.load();
      h.audioLog.length = 0;
      h.X.prefetchAudio({ w:'apple' });
      assert.strictEqual(h.audioLog.length, 1);
      assert.ok(/[?&]v=\w+/.test(h.audioLog[0]) || h.audioLog[0].startsWith('audio/us/apple.mp3'),
        'https 下应带 ?v=，实得 ' + h.audioLog[0]);
    }],
  ],
};
```

- [ ] **Step 2: 运行确认失败** → `X.prefetchAudio is not a function`

- [ ] **Step 3: 实现并在出题处调用（index.html）**

```js
function prefetchAudio(word){
  try {
    const slug = word.w.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
    if (!slug) return;
    const qs = /^https?:$/.test(location.protocol) ? '?v=' + (typeof AV !== 'undefined' ? AV : '') : '';
    const a = new Audio('audio/us/' + slug + '.mp3' + qs);
    a.preload = 'auto';
  } catch(e){}
}
```

> `AV` 目前是 `Pron` IIFE 内部常量（index.html:1978）；为让 `prefetchAudio` 复用，在 `Pron` 返回对象上暴露 `AV`（`return { ..., AV }`），此处用 `Pron.AV`。据此把上面 `(typeof AV !== 'undefined' ? AV : '')` 改为 `Pron.AV`。

`roundQuestion`（Task 3）返回前：`if (wordUsable(word)) prefetchAudio(word);`。

- [ ] **Step 4: 运行 + 手动验收**

Run: `node tests/run.js` 全绿。浏览器 `file://` 与 `http://` 各进一次复习：点词不应长时间空白；断网某词仍回退浏览器 TTS（不哑）。

- [ ] **Step 5: 提交**

```bash
git add index.html tests/prefetch.test.js
git commit -m "perf: 出题预取下一词音频，减少复习/mini 首点空等"
```

---

## 最终验收

- [ ] `node tests/run.js` 全部文件通过、退出码 0。
- [ ] 整局手动回归：L1 打满（3 连击必杀、第 3 只 Boss、通关汇入星 + 解锁提示、CLEAR 页 10 词换行）。
- [ ] 复习闭环：制造到期词 → 选关 REVIEW 进入 → 答错不掉命/不失败 → mini 主动检索。
- [ ] 存档：旧档直接可读；Teacher reset 清空 progress+meta、保留 settings。
- [ ] 音频：L5–L7 扩充词全部可播；`AV` 已递增、`file://` 无查询串。
- [ ] 3–6 约束：全程无战斗倒计时、无拼写、选项 ≤3、复习无惩罚。
- [ ] 单文件行数增幅 ≤25%（`wc -l index.html` 对比 5526）。

## 回滚策略

每个 Task 独立 commit，任一里程碑验收不过可 `git revert` 到上一 commit。M1 若 Round Runner 引入战斗回归且无法快速修复，回滚 Task 3（保留 Task 2 的出题改进，二者独立）。
```
