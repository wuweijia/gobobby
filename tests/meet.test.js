const assert = require('assert');
const harness = require('./harness');

// P0-1 新词「初见仪式」（docs/superpowers/specs/2026-12-10-playability-evolution-design.md §P0-1）
// 2026-12-11 两次试玩修订后的形态：首遇词这一格**不出选择题**，只做"认识 + 亲手打倒"。
//   0.9s 展示拍（图卡放大居中 + 读词，不接受任何点击）→ 待点拍（大卡呼吸，点它即出手）
//   → 一次攻击掉 1 血、词指针 +1，但熟练度 stage 不吃账（先看图再选图不算回忆证据）。
// 修掉的原缺陷：闪卡刚把目标图放大，紧接着同一题就考"听音选这张图"——不可能答错的题
// 既不是核心能力（音→图匹配）也不是复习，只是过场（用户原话："每次看到图片 又让你选 有什么意义"）。
// 契约不变的部分：hp = 词数（每格 1 血 1 指针）、连击、伤害、非首遇词完全不受打扰。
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
// 放行到待点拍：0.9s 展示拍结束（三张卡全程不出现）
function armMeet(X){
  for (let i = 0; i < 400 && !(X.G.meet && X.G.meet.tap); i++) X.update(DT, DT);
  return !!(X.G.meet && X.G.meet.tap);
}
// 点大卡：先渲染一帧拿 L.meetRect —— 命中判定只认这块矩形，与真机同一条路径
//（vm 沙箱里 ctx 是 Proxy 桩，几何全靠 render 写出的矩形实测）
function tapMeet(h){
  h.X.render();
  const r = h.X.L.meetRect;
  assert.ok(r, 'meet 待点态必须给出可点的大卡矩形');
  h.X.onPointer(r.x + r.w/2, r.y + r.h/2);
}
// 点三张卡的卡片带（按固定布局槽，不看 G.options —— 首遇词这一格 G.options 干脆是空的）
function tapCardBand(h){
  for (const r of (h.X.L.options || [])) h.X.onPointer(r.x + r.w/2, r.y + r.h/2);
}

module.exports = {
  name: 'meet',
  cases: [
    ['首遇词必经 meet：0.9s 展示拍结束后停在待点拍，绝不进三选一', () => {
      const h = freshRun();
      assert.strictEqual(toQuestion(h), 'meet', '首遇词出题必须停在 meet');
      const mt = h.X.G.meet;
      assert.ok(mt && mt.word, 'meet 必须带着要认识的那个词');
      assert.strictEqual(mt.word.w, h.X.G.question.word.w, 'meet 的词就是本格词');
      assert.ok(!mt.tap, '展示拍（0.9s 内）不得武装成可点');
      for (let i = 0; i < Math.round(MEET_DUR / DT) - 2; i++) h.X.update(DT, DT);
      assert.strictEqual(h.X.G.state, 'meet', '还没到 0.9s 不得武装');
      assert.ok(armMeet(h.X), '0.9s 到点必须武装成大卡可点');
      assert.strictEqual(h.X.G.state, 'meet', '武装后仍停在 meet —— 首遇词这一格没有选择题');
    }],
    ['已见过的词绝不进 meet（复习/回炉词不受打扰）', () => {
      const h = freshRun(); seenEverywhere(h.X);
      assert.strictEqual(toQuestion(h), 'play', '全库都见过 → 直接出题');
      assert.strictEqual(h.X.G.meet, null);
    }],
    // 孩子以为"已经能点"是这类教学拍子的唯一致命失败模式：静默无响应。
    // 展示拍期间点大卡、点卡片带、走 answer() 三条路都必须完全不发生。
    ['展示拍期间点大卡与卡片带都不出手、不掉血、不读第二个词', () => {
      const h = freshRun();
      toQuestion(h);
      assert.strictEqual(h.X.G.state, 'meet');
      const hpBefore = h.X.G.monster.hp;
      const audioBefore = h.audioLog.length;
      assert.strictEqual(h.X.G.options.length, 0, '首遇词这一格三张卡从头到尾不该建出来');
      tapCardBand(h);
      tapMeet(h);
      assert.strictEqual(h.X.G.state, 'meet', '展示拍期间点任何位置都不得离开教学拍子');
      assert.ok(!h.X.G.meet.tap, '展示拍期间点大卡不得提前武装');
      assert.strictEqual(h.X.G.monster.hp, hpBefore, '展示拍期间不得有任何伤害');
      assert.strictEqual(h.X.G.round.idx, 0, '展示拍期间词指针不得推进');
      assert.strictEqual(h.X.G.round.lastDamage, 0, '展示拍期间不得留下伤害');
      assert.strictEqual(h.audioLog.length, audioBefore, '展示拍期间点卡不得另起一条读词');
      h.X.answer({ state:'idle', correct:true, rect:{ x:0, y:0, w:0, h:0 } });
      assert.strictEqual(h.X.G.state, 'meet', 'answer() 也必须拒绝 meet');
      assert.strictEqual(h.X.G.round.idx, 0, 'answer() 不得推动首遇词的词指针');
    }],
    ['待点拍只认大卡：点卡片带仍然不出手', () => {
      const h = freshRun();
      toQuestion(h);
      assert.ok(armMeet(h.X), 'fixture: 应已武装');
      const hpBefore = h.X.G.monster.hp;
      tapCardBand(h);
      assert.strictEqual(h.X.G.state, 'meet', '卡片带从未展开，点它不该有反应');
      assert.strictEqual(h.X.G.monster.hp, hpBefore, '点卡片带不得造成伤害');
      assert.strictEqual(h.X.G.round.idx, 0);
      assert.ok(h.X.G.meet && h.X.G.meet.tap, '误点卡片带不得消耗掉待点武装');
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
      // 可点性地板：3 岁的手指按不准 44px 以下的目标（iPad HIG 也建议 44pt）
      assert.ok(r.w >= 44 && r.h >= 44, `meet 大卡过小，无法作为唯一出手入口：${r.w}x${r.h}`);
      // 待点拍的呼吸（±3.5%）逐帧都必须留在屏内、留在卡片带之上：大卡现在是唯一的出手入口，
      // 任何一帧越界都等于把孩子的指尖送进死区
      armMeet(h.X);
      for (let i = 0; i < Math.round(3 / DT); i++){
        h.X.update(DT, DT);
        h.X.render();
        const b = h.X.L.meetRect;
        assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= 360 && b.y + b.h <= 691,
          `呼吸第 ${i} 帧大卡越屏：${JSON.stringify(b)}`);
        assert.ok(b.y + b.h <= h.X.L.optTop, `呼吸第 ${i} 帧大卡压进卡片带：${JSON.stringify(b)}`);
      }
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
    // 待点拍没有超时压力，但也不能成为死局：孩子走开时这一格必须自己走过去
    ['待点拍武装后若一直没人点：5s 看门狗自动出手，绝不卡死', () => {
      const h = freshRun();
      toQuestion(h);
      assert.ok(armMeet(h.X), 'fixture: 应已武装');
      for (let i = 0; i < Math.round(4.5 / DT); i++) h.X.update(DT, DT);
      assert.ok(h.X.G.meet, '4.5s 还不该自动出手（给足孩子反应时间）');
      for (let i = 0; i < Math.round(1 / DT); i++) h.X.update(DT, DT);
      assert.strictEqual(h.X.G.meet, null, '5s 看门狗必须收掉这一格');
      assert.strictEqual(h.X.G.round.idx, 1, '自动出手同样消耗一个词');
      assert.strictEqual(h.X.Store.data[h.X.G.monster.words[0].w].stage, 0, '自动出手也不吃账');
    }],
    // 核心用例：点大卡 = 一次真实出手，战斗数值全照常，只有熟练度账不吃。
    ['点大卡出手：掉血/指针/连击照常，stage 与掌握印不吃账', () => {
      const h = freshRun();
      toQuestion(h);
      assert.ok(armMeet(h.X), 'fixture: 应已武装');
      const w = h.X.G.question.word.w;
      assert.strictEqual(h.X.G.round.mode, 'battle', '本用例只验战斗口径');
      assert.strictEqual(h.X.Store.data[w], undefined, 'fixture: 首遇词此前无记录');
      const hpBefore = h.X.G.monster.hp;
      tapMeet(h);
      assert.strictEqual(h.X.G.meet, null, '出手后 meet 必须收场');
      assert.notStrictEqual(h.X.G.state, 'play', '首遇词这一格绝不允许出现三选一');
      const e = h.X.Store.data[w];
      assert.ok(e, '出手后必须留下 SRS 记录（否则下次还是首遇，永远只教不考）');
      assert.strictEqual(e.seen, 1);
      assert.strictEqual(e.ok, 1, '认识了照样记一次练习');
      assert.strictEqual(e.stage, 0, '先看图再点图的一格不得推进熟练度');
      assert.strictEqual(e.streak, 0, '也不许攒连击正确数');
      const mins = (e.due - h.getNow()) / 6e4;
      assert.ok(mins > 9 && mins < 11, `stage 0 应 10 分钟后重考，实际 ${mins.toFixed(1)} 分钟`);
      assert.strictEqual(h.X.masteryStamp(e), 'new', '刚认识过的词仍算没考过');
      // 战斗契约：伤害的唯一事实来源是 round.lastDamage（impact 才落到 monster.hp）
      assert.strictEqual(h.X.G.round.idx, 1, '词指针照常推进（hp=词数 的契约不许动）');
      assert.strictEqual(h.X.G.round.lastDamage, 1, '伤害照常');
      assert.strictEqual(h.X.G.combo, 1, '连击照常');
      for (let i = 0; i < 300 && h.X.G.monster && h.X.G.monster.hp === hpBefore; i++) h.X.update(DT, DT);
      assert.strictEqual(h.X.G.monster.hp, hpBefore - 1, '攻击落点后血量照常掉 1');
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
    // 初见拍的落点：第二次遇到这个词（无闪卡）才是真首考
    ['首考在第二次相遇：无闪卡那一题才把 stage 推上去', () => {
      const h = freshRun();
      toQuestion(h);
      assert.ok(armMeet(h.X), 'fixture: 应已武装');
      const w = h.X.G.question.word.w;
      tapMeet(h);
      assert.strictEqual(h.X.Store.data[w].stage, 0, 'fixture: 初见拍不吃账');
      // 把词指针拨回同一题：ask() 按 round.words[round.idx] 取词，复遇（seen>0）不再出闪卡
      h.X.Store.data[w] = { seen:2, ok:1, streak:0, stage:0, due: Date.now() - 1000 };
      h.X.G.round.idx = 0;
      h.X.ask();
      assert.strictEqual(h.X.G.state, 'play', '复遇词必须直接进三选一');
      assert.strictEqual(h.X.G.question.word.w, w, '夹具：本题仍是该词');
      h.X.G.cooldown = 0;
      h.X.answer(h.X.G.options.find(o => o.correct));
      assert.strictEqual(h.X.Store.data[w].stage, 1, '无闪卡的首考应推进熟练度');
      assert.strictEqual(h.X.masteryStamp(h.X.Store.data[w]), null,
        'stage 1 的复遇词按 §P1-2 不盖章（宁可不盖）');
    }],
    // 整只怪兽都是新词（L1 首局）是最坏情形：每一格都是教学拍，血量必须照样被打空
    ['全新一只怪兽：整局都是教学拍也照样打通，且一个词都没被考', () => {
      const h = freshRun();
      const words = h.X.G.monster.words.map(w => w.w);
      for (let g = 0; g < 60; g++){
        if (h.X.G.state === 'meet'){
          if (armMeet(h.X)) tapMeet(h);
        }
        for (let i = 0; i < 200 && h.X.G.state === 'meet'; i++) h.X.update(DT, DT);
        for (let i = 0; i < 400 && h.X.G.state !== 'meet' && h.X.G.state !== 'play'
             && h.X.G.state !== 'defeat' && h.X.G.state !== 'cheer'; i++) h.X.update(DT, DT);
        if (['defeat', 'cheer', 'advance', 'clear'].indexOf(h.X.G.state) >= 0) break;
      }
      assert.ok(['defeat', 'cheer', 'advance', 'clear'].indexOf(h.X.G.state) >= 0,
        `纯新词局也必须能收掉这只怪兽，实际停在 ${h.X.G.state}`);
      assert.strictEqual(h.X.G.round.idx, words.length, '每一格都消耗了一个词');
      for (const w of words){
        const e = h.X.Store.data[w];
        assert.ok(e, `${w} 应已认识（seen 必须写，否则永远只教不考）`);
        assert.strictEqual(e.seen, 1, `${w} 只见过一次`);
        assert.strictEqual(e.stage, 0, `${w} 还没被真正考过`);
      }
    }],
  ],
};
