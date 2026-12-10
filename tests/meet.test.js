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
  for (const w of X.ALL_WORDS) X.Store.data[w.w] = { seen:1, ok:1, streak:0, stage:1, due: Date.now() + 36e5 };
}
// 对照组：全部词都"见过但没掌握"（stage 0）。这样答对若推进了 stage，只能是本题吃了账。
function seenAllStage0(X){
  for (const w of X.ALL_WORDS) X.Store.data[w.w] = { seen:1, ok:0, streak:0, stage:0, due: Date.now() + 36e5 };
}
// 放行 meet 到 play（0.9s 到点自动进作答态）
function passMeet(X){
  for (let i = 0; i < 200 && X.G.state === 'meet'; i++) X.update(DT, DT);
  return X.G.state;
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
    // 用户报障（2026-12-11）：闪卡先把目标图放大展示，紧接着同一题就考"听音选这张图"，
    // 等于先看答案再考试。教学拍子本身要留（3 岁首遇挫败率最高），修的是**记账口径**：
    // 这一题答对不许推进 stage、不许点亮掌握印；stage 留在 0 → 下次到期重抽时没有闪卡，
    // 那一次才是真首考。战斗数值（伤害/指针/连击）一字不动，孩子侧完全无感。
    ['初见拍不吃账：答对不推进 stage，但伤害与指针照常', () => {
      const h = freshRun();
      toQuestion(h);
      assert.strictEqual(passMeet(h.X), 'play', '夹具应放行到作答态');
      const w = h.X.G.question.word.w;
      assert.strictEqual(h.X.G.round.mode, 'battle', '本用例只验战斗口径');
      assert.strictEqual(h.X.Store.data[w], undefined, 'fixture: 首遇词此前无记录');
      const hpBefore = h.X.G.monster.hp;
      const right = h.X.G.options.find(o => o.correct);
      h.X.G.cooldown = 0;
      h.X.answer(right);
      const e = h.X.Store.data[w];
      assert.ok(e, '答完必须留下 SRS 记录');
      assert.strictEqual(e.seen, 1);
      assert.strictEqual(e.ok, 1, '跟读对了照样记练习次数');
      assert.strictEqual(e.stage, 0, '先看答案的一题不得推进熟练度');
      assert.strictEqual(e.streak, 0, '也不许攒连击正确数');
      const mins = (e.due - h.getNow()) / 6e4;
      assert.ok(mins > 9 && mins < 11, `stage 0 应 10 分钟后重考，实际 ${mins.toFixed(1)} 分钟`);
      assert.strictEqual(h.X.G.round.idx, 1, '词指针照常推进（hp=词数 的契约不许动）');
      // 伤害的唯一事实来源是 round.lastDamage（impact 才落到 monster.hp，answer 这一拍还没命中）
      assert.strictEqual(h.X.G.round.lastDamage, 1, '伤害照常');
      for (let i = 0; i < 200 && h.X.G.monster.hp === hpBefore; i++) h.X.update(DT, DT);
      assert.strictEqual(h.X.G.monster.hp, hpBefore - 1, '攻击落点后血量照常掉 1');
      assert.strictEqual(h.X.G.combo, 1, '连击照常');
      assert.strictEqual(h.X.masteryStamp(e), 'new', '刚跟读过的词仍算没考过');
    }],
    // 反向对照：没有闪卡泄底的题照旧吃账，否则上一条会因为"整条链路都不吃账"而白得绿
    ['非首遇题照旧吃账：stage 0→1（证明不是整条不吃账）', () => {
      const h = freshRun(); seenAllStage0(h.X);
      assert.strictEqual(toQuestion(h), 'play', 'fixture: 全库见过 → 不该有 meet');
      const w = h.X.G.question.word.w;
      h.X.G.cooldown = 0;
      h.X.answer(h.X.G.options.find(o => o.correct));
      assert.strictEqual(h.X.Store.data[w].stage, 1, '无闪卡的正常首考必须照常推进');
    }],
    // 初见拍不吃账的落点：第二次遇到这个词（无闪卡）才是真首考
    ['首考在第二次相遇：无闪卡那一题才把 stage 推上去', () => {
      const h = freshRun();
      toQuestion(h);
      assert.strictEqual(passMeet(h.X), 'play');
      const w = h.X.G.question.word.w;
      h.X.G.cooldown = 0;
      h.X.answer(h.X.G.options.find(o => o.correct));
      assert.strictEqual(h.X.Store.data[w].stage, 0, 'fixture: 初见题不吃账');
      // 把词指针拨回同一题：ask() 按 round.words[round.idx] 取词，复遇（seen>0）不再出闪卡
      h.X.Store.data[w] = { seen:2, ok:1, streak:0, stage:0, due: Date.now() - 1000 };
      h.X.G.round.idx = 0;
      h.X.ask();
      assert.strictEqual(h.X.G.state, 'play', '复遇词不得再走 meet');
      assert.strictEqual(h.X.G.question.word.w, w, '夹具：本题仍是该词');
      h.X.G.cooldown = 0;
      h.X.answer(h.X.G.options.find(o => o.correct));
      assert.strictEqual(h.X.Store.data[w].stage, 1, '无闪卡的首考应推进熟练度');
      assert.strictEqual(h.X.masteryStamp(h.X.Store.data[w]), null,
        'stage 1 的复遇词按 §P1-2 不盖章（宁可不盖）');
    }],
  ],
};
