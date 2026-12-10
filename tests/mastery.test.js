const assert = require('assert');
const harness = require('./harness');

// P1-2 词的「掌握印」（docs/superpowers/specs/2026-12-10-playability-evolution-design.md §P1-2）
// SRS 七档是成人逻辑：孩子打完一只怪兽，完全看不见"哪个词我已经熟了"。庆祝页的三张词卡是
// 唯一的"刚看完这三个词"的时刻，于是把 stage 翻译成三枚小印（芽/银/金）盖在卡顶。
// 三条底线写成断言：① 档位阈值一一对应（不许出现"盖了印但档位不符"）；② 印绝不遮词图——
// 图是这个年龄唯一的阅读通道；③ 印是纯视觉，一条音频都不许为它请求。
// 沙箱的 rectLog 只登记 fillRect，印是 arc/starPath，所以几何全部走纯函数暴露。
const DT = 1/60;
// AABB 相交：四边都要正向夹住，写错最后一项（b.h 当成 a.h）会让"印压住词图"永远判真
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const SEED = [
  { seen:1, ok:1, streak:0, stage:1, due:0 },   // 首遇（答完就是 seen1/stage1）
  { seen:6, ok:6, streak:0, stage:3, due:0 },   // 银
  { seen:9, ok:9, streak:0, stage:5, due:0 },   // 金
];

function words3(X){
  const pool = X.LEVELS.flatMap(l => l.groups.flatMap(g => X.BANK[g] || [])).filter(X.wordUsable);
  return [...new Map(pool.map(w => [w.w, w])).values()].slice(0, 3);
}

function cheerHost(W, H, seed){
  const h = harness.load();
  h.sandbox.window.innerWidth = W; h.sandbox.window.innerHeight = H;
  h.X.resize();
  h.X.Store.data = {}; h.X.Store.settings = {}; h.X.G.soundOn = false;
  const ws = words3(h.X);
  ws.forEach((w, i) => { h.X.Store.data[w.w] = seed[i]; });
  h.X.G.hp = h.X.G.maxHp; h.X.G.lastWordsRef = ws;
  h.X.startCheer(3);
  h.audioLog.length = 0; h.speechLog.length = 0;
  return { h, ws };
}
// 卡片按 appear = clamp((c.t-0.15-i*0.1)/0.3) 逐张入场，只渲染一帧永远只有第一张有印。
// 所以先把庆祝页跑满入场拍子（0.85s）再断言，且每帧都钉回 cheer（连读会自行收页）。
function show(h){
  h.X.G.state = 'cheer';
  for (let i = 0; i < 52; i++){ h.X.update(DT, DT); h.X.G.state = 'cheer'; h.X.render(); }
}

module.exports = {
  name: 'mastery',
  cases: [
    ['档位映射：首遇芽印、stage≥2 银印、stage≥4 金印，stage1 复遇不盖章', () => {
      const { X } = harness.load();
      assert.strictEqual(X.masteryStamp(undefined), 'new', '连记录都没有 = 真·首遇');
      assert.strictEqual(X.masteryStamp({ seen:1, stage:1 }), 'new', '首遇答完就是 seen1/stage1（record 里 0→1）');
      assert.strictEqual(X.masteryStamp({ seen:3, stage:0 }), 'new', '答错掉回 stage0：仍是"没掌握"，不许偷偷升银');
      assert.strictEqual(X.masteryStamp({ seen:4, stage:1 }), null, '见过但只走了一档：没有可宣告的进度');
      assert.strictEqual(X.masteryStamp({ seen:6, stage:2 }), 'silver');
      assert.strictEqual(X.masteryStamp({ seen:6, stage:3 }), 'silver');
      assert.strictEqual(X.masteryStamp({ seen:9, stage:4 }), 'gold');
      assert.strictEqual(X.masteryStamp({ seen:9, stage:6 }), 'gold', '毕业档仍是金印，不再加第四档');
    }],
    ['印的几何：横向不越进邻卡、绝不与词图/词语文本相交（五种视口 × 实际卡形）', () => {
      const { X } = harness.load();
      for (const [W, H] of [[320, 568], [360, 691], [618, 844], [820, 1180], [1280, 800]]){
        const h = cheerHost(W, H, SEED).h;
        show(h);
        const rects = h.X.G.cheerRects;
        assert.strictEqual(rects.length, 3, `${W}x${H}：夹具必须真的画出三张卡`);
        assert.strictEqual(h.X.G.cheerStamps.length, 3, `${W}x${H}：三张卡都要盖到印`);
        for (const r of rects){
          const cw = r.w, chh = r.h;
          const b = X.stampBox(cw, chh);
          const art = X.cardArtBox(cw, chh);
          const txt = X.cardTextBox(cw, chh);
          assert.ok(b.w >= 10 && b.h >= 10, `${W}x${H}：印边长 ${b.w.toFixed(1)} 太小，5 岁看不见`);
          assert.ok(b.x >= -cw/2 - 1e-9 && b.x + b.w <= cw/2 + 1e-9,
            `${W}x${H}：印横向越出卡片，会压到邻卡`);
          assert.ok(b.y >= -chh, `${W}x${H}：印上沿越出一整张卡高，会撞上指令行`);
          assert.ok(!overlaps(b, art), `${W}x${H}：印压住词图 ${JSON.stringify(b)} vs ${JSON.stringify(art)}`);
          assert.ok(!overlaps(b, txt), `${W}x${H}：印压住单词文字`);
        }
      }
    }],
    ['庆祝页按 stage 盖章：三张卡的印与 Store 档位一一对应', () => {
      const { h, ws } = cheerHost(360, 691, SEED);
      show(h);
      assert.deepStrictEqual([...h.X.G.cheerStamps.map(s => s.tier)], ['new', 'silver', 'gold'],
        '印必须跟着档位走，实际 ' + JSON.stringify(h.X.G.cheerStamps.map(s => s.tier)));
      assert.deepStrictEqual([...h.X.G.cheerStamps.map(s => s.word)], [...ws.map(w => w.w)]);
      assert.strictEqual(h.X.G.cheerStamps.length, h.X.G.cheerRects.length, '每张卡一枚印，不许漏盖');
    }],
    ['印落在自己那张卡里：绝对坐标不出屏、不越到别的卡上、实页坐标下也不压词图', () => {
      const { h } = cheerHost(618, 844, SEED);
      show(h);
      const W = h.sandbox.window.innerWidth, H = h.sandbox.window.innerHeight;
      assert.strictEqual(h.X.G.cheerStamps.length, 3, '用例必须真的画到印');
      for (const st of h.X.G.cheerStamps){
        const card = h.X.G.cheerRects.find(r => r.word && r.word.w === st.word);
        assert.ok(card, st.word + ' 的印找不到对应的卡');
        assert.ok(st.x >= card.x - 1e-9 && st.x + st.w <= card.x + card.w + 1e-9,
          `${st.word} 的印越出卡片水平范围`);
        assert.ok(st.x >= 0 && st.x + st.w <= W && st.y >= 0 && st.y + st.h <= H,
          `${st.word} 的印出屏`);
        const ab = h.X.cardArtBox(card.w, card.h);
        assert.ok(!overlaps(st, { x: card.x + card.w/2 + ab.x, y: card.y + card.h/2 + ab.y, w: ab.w, h: ab.h }),
          `${st.word} 的印在实页坐标下压住词图`);
        for (const other of h.X.G.cheerRects){
          if (other === card) continue;
          assert.ok(!overlaps(st, other), `${st.word} 的印压到别的卡片上`);
        }
      }
    }],
    ['印是纯视觉：盖章之后每多渲染一帧都不许多请求一条音频', () => {
      const { h } = cheerHost(360, 691, SEED);
      show(h);
      assert.strictEqual(h.X.G.cheerStamps.length, 3, '用例必须真的画到印，否则"零音频"是空断言');
      const a0 = h.audioLog.length, s0 = h.speechLog.length;
      for (let i = 0; i < 10; i++){ h.X.update(DT, DT); h.X.G.state = 'cheer'; h.X.render(); }
      assert.strictEqual(h.audioLog.length, a0, '盖章不得新建音频');
      assert.strictEqual(h.speechLog.length, s0, '盖章不得朗读');
    }],
    ['结算/复习的 mini 卡不盖章：印只属于庆祝页，没打过的词不算掌握', () => {
      // drawReviewCard 是 cheer / clear / remedy 三页共用的绘制体，印章只写在 drawCheer 的循环里。
      // 有人把它挪进共用的那张卡，下面两页都会红；反过来漏盖由用例 3 钉住。
      const mk = (enter) => {
        const h = harness.load(); const X = h.X;
        h.sandbox.window.innerWidth = 360; h.sandbox.window.innerHeight = 691;
        X.resize();
        X.Store.data = {}; X.Store.settings = {}; X.G.soundOn = false;
        const ws = words3(X);
        ws.forEach((w, i) => { X.Store.data[w.w] = SEED[i]; });   // 银/金档位齐备，等着被误盖
        X.G.stats = {}; ws.forEach(w => { X.G.stats[w.w] = { word: w, ok: 0, total: 1 }; });
        X.G.hp = X.G.maxHp; X.G.levelWords = ws.slice(); X.G.lastWordsRef = ws; X.G.levelIdx = 0;
        if (enter === 'remedy') X.G.hp = 0;
        enter === 'clear' ? X.showClear() : X.beginRemedy();
        // 两页的词卡都是"出场才写命中矩形"（mini.test 同款），0.05s × 30 帧 = 1.5s 让它画出来
        for (let i = 0; i < 30; i++){ X.G.state = enter; X.update(0.05, 0.05); X.render(); }
        return X;
      };
      const cl = mk('clear');
      assert.ok(Array.isArray(cl.G.clearRects.words) && cl.G.clearRects.words.length >= 3,
        '通关页必须真的画出词卡，否则"不盖章"是空断言');
      assert.deepStrictEqual([...(cl.G.cheerStamps || [])], [], '通关页的词卡不许带掌握印');
      const rm = mk('remedy');
      assert.ok(Array.isArray(rm.G.remedyRects) && rm.G.remedyRects.length >= 1, '补救页必须真的画出词卡');
      assert.deepStrictEqual([...(rm.G.cheerStamps || [])], [], '补救页的词卡不许带掌握印');
    }],
  ],
};
