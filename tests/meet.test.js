const assert = require('assert');
const harness = require('./harness');

// P0-1 新词「初见仪式」（docs/superpowers/specs/2026-12-10-playability-evolution-design.md §P0-1）
// 首遇词（Store 无记录或 seen===0）出题时先走 0.9s 的 meet 态：图卡放大居中 + 读词，
// 不展开三张卡、不接受作答；0.9s 后自动进 play。非首遇词完全不进这条分支。
// 关键风险是「孩子以为已经可以点」：meet 期间点卡片位必须什么都不发生，否则等于把
// 教学拍子变成一次静默失败。这里用 onPointer 直接打卡片中心来验这条。
const DT = 1/60;
const MEET_DUR = 0.9;

function freshRun(){
  const h = harness.load();
  h.sandbox.window.innerWidth = 360; h.sandbox.window.innerHeight = 691;
  h.X.resize();
  h.X.Store.data = {}; h.X.Store.settings = {}; h.X.G.hp = h.X.G.maxHp;
  h.X.startSelectedLevel(0);
  return h;
}
// 走完 intro 走位，停在出题态（meet 或 play）
function toQuestion(h){
  for (let i = 0; i < 200 && h.X.G.state === 'intro'; i++) h.X.update(DT, DT);
  return h.X.G.state;
}
function seenEverywhere(X){
  const now = h => h;
  for (const w of X.ALL_WORDS) X.Store.data[w.w] = { seen:1, ok:1, streak:0, stage:1, due: Date.now() + 36e5 };
}

module.exports = {
  name: 'meet',
  cases: [
    ['首遇词必经 meet，0.9s 后自动进 play', () => {
      const h = freshRun();
      assert.strictEqual(toQuestion(h), 'meet', '首遇词出题必须停在 meet');
      const mt = h.X.G.meet;
      assert.ok(mt && mt.word, 'meet 必须带着要认识的那个词');
      assert.strictEqual(mt.word.w, h.X.G.question.word.w, 'meet 的词就是本题词');
      for (let i = 0; i < Math.round(MEET_DUR / DT) - 2; i++) h.X.update(DT, DT);
      assert.strictEqual(h.X.G.state, 'meet', '还没到 0.9s 不得提前放行');
      for (let i = 0; i < 4; i++) h.X.update(DT, DT);
      assert.strictEqual(h.X.G.state, 'play', '0.9s 到点必须自动进 play');
      assert.strictEqual(h.X.G.meet, null, 'meet 收场必须清空');
    }],
    ['已见过的词绝不进 meet（复习/回炉词不受打扰）', () => {
      const h = freshRun(); seenEverywhere(h.X);
      assert.strictEqual(toQuestion(h), 'play', '全库都见过 → 直接出题');
      assert.strictEqual(h.X.G.meet, null);
    }],
    // 用户可感知的唯一致命点：meet 期间点卡片位不能被判成作答
    ['meet 期间点卡片位不答题、不掉血、不读第二个词', () => {
      const h = freshRun();
      toQuestion(h);
      assert.strictEqual(h.X.G.state, 'meet');
      const hpBefore = h.X.G.monster.hp;
      const audioBefore = h.audioLog.length;
      for (const o of h.X.L.options) h.X.onPointer(o.x + o.w/2, o.y + o.h/2);
      assert.strictEqual(h.X.G.state, 'meet', 'meet 期间点卡片不得离开教学拍子');
      assert.strictEqual(h.X.G.monster.hp, hpBefore, 'meet 期间不得有任何伤害');
      assert.strictEqual(h.audioLog.length, audioBefore, 'meet 期间点卡不得另起一条读词');
      const right = h.X.G.options.find(o => o.correct);
      h.X.answer(right);
      assert.strictEqual(h.X.G.state, 'meet', 'answer() 也必须拒绝 meet');
    }],
    ['meet 大卡落在屏内、居中、且不侵入卡片带', () => {
      const h = freshRun();
      toQuestion(h);
      h.X.render();
      const r = h.X.L.meetRect;
      assert.ok(r, 'meet 必须给出可测的大卡几何');
      assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= 360 && r.y + r.h <= 691, 'meet 大卡越屏');
      const cx = r.x + r.w/2;
      assert.ok(Math.abs(cx - 180) <= 1, `meet 大卡必须水平居中，实际中心 x=${cx}`);
      assert.ok(r.y + r.h <= h.X.L.optTop, 'meet 大卡不得压进三张卡的卡片带');
    }],
    // 每词一次的 0.9s 明亮拍子如果掉张力，就是「忽明忽暗」——3–6 岁硬禁忌。
    // 裁定修订：meet 归 HOT（与 intro/play/counter 同档），不进 COLD。
    ['meet 属战斗热态：tension 不得因教学拍子回落', () => {
      const h = freshRun();
      toQuestion(h);
      assert.strictEqual(h.X.G.state, 'meet');
      for (let i = 0; i < 40; i++){ h.X.update(DT, DT); h.X.G.state = 'meet'; }
      assert.ok(Math.abs(h.X.G.tension - 1) < 1e-6, `meet 态 tension 必须保持 1，实际 ${h.X.G.tension}`);
    }],
  ],
};
