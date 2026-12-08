// Task 6：今日复习（review 模式）——无伤害、无降级、无惩罚，且不得劫持战斗作答。
// 用例 1/2 是对 Task 3/4 内核（makeRound/roundResult 的 mode/damage/advance）的回归锁，
// 按 brief 预期直接通过（sanctioned deviation from red-first）；用例 3/4 覆盖本次新增的
// startReview/reviewAnswer 与 G.review 清理（复习 → 战斗交接）。
const assert = require('assert');
const harness = require('./harness');

// 从关卡词库（dueWords 的聚合范围）取 n 个去重可用词，种成"已到期、stage 1"
function seedDue(X, getNow, n){
  const pool = X.LEVELS.flatMap(l => l.groups.flatMap(g => X.BANK[g] || []));
  const uniq = [...new Map(pool.filter(X.wordUsable).map(w => [w.w, w])).values()];
  const picked = uniq.slice(0, n);
  const now = getNow();
  picked.forEach((w, i) => { X.Store.data[w.w] = { seen:1, ok:1, streak:0, stage:1, due: now - 1000 - (n - i) }; });
  return picked;
}

module.exports = {
  name: 'review',
  cases: [
    ['review 模式答错 damage=0 且不降级（内核回归锁）', () => {
      const { X } = harness.load(); X.Store.data = {};
      X.Store.data.apple = { seen:1, ok:1, streak:0, stage:2, due:0 };
      const r = X.makeRound({ words:[{ w:'apple', es:['🍎'] }], mode:'review' });
      const res = X.roundResult(r, { word:{ w:'apple' }, opts:[] }, false);
      assert.strictEqual(res.damage, 0);
      assert.strictEqual(X.Store.data.apple.stage, 2, 'review 答错不降 stage');
    }],
    ['review 模式答对 damage=0 且推进（内核回归锁）', () => {
      const { X } = harness.load(); X.Store.data = {};
      const r = X.makeRound({ words:[{w:'apple'},{w:'banana'}], mode:'review' });
      const res = X.roundResult(r, { word:{ w:'apple' }, opts:[] }, true);
      assert.strictEqual(res.damage, 0);
      assert.strictEqual(r.idx, 1);
    }],
    ['startReview：3 词分组、答错无伤无降级、答对逐题推进到 reviewDone、BACK 回选关', () => {
      const { X, getNow } = harness.load();
      X.Store.data = {};
      const due = seedDue(X, getNow, 12);
      X.G.hp = X.G.maxHp;
      // N>0：选关页渲染写入按钮矩形，onPointer 命中即进入复习
      X.G.state = 'select';
      X.render();
      const btn = X.G.reviewRect;
      assert.ok(btn, '选关页应写入复习按钮矩形');
      X.onPointer(btn.x + btn.w/2, btn.y + btn.h/2);
      const rv = X.G.review;
      assert.ok(rv && !rv.done, '点按钮应进入复习');
      assert.strictEqual(rv.queue.length, 4, '12 个到期词按 3 个一组 = 4 组');
      assert.ok(rv.queue.every(g => g.length <= 3), '每组不超过 3 词');
      assert.strictEqual(X.G.state, 'play', '复习复用 play 壳');
      assert.strictEqual(X.G.monster, null, '复习壳不建怪兽');
      assert.ok(X.G.options.length >= 1 && X.G.options.length <= 3, '选项数 ≤3');

      // 答错：不扣 HP、不进战斗失败态、SRS stage 不降级
      const bad = X.G.options.find(o => !o.correct);
      X.G.cooldown = 0;
      X.reviewAnswer(bad);
      assert.strictEqual(X.G.hp, X.G.maxHp, '复习答错不掉命');
      assert.ok(['counter', 'recover', 'defeat', 'gameover'].indexOf(X.G.state) < 0, '复习答错不进战斗态');
      assert.strictEqual(X.G.state, 'play');
      assert.strictEqual(bad.state, 'locked', '错卡锁定，可继续选');
      assert.strictEqual(rv.stickers, 0);
      assert.strictEqual(X.Store.data[due[0].w].stage, 1, '本题词 stage 不降级');

      // 12 次答对（含首组重试）应逐题、逐组自动推进到 reviewDone
      for (let i = 0; i < 12; i++){
        const opt = X.G.options.find(o => o.correct && o.state === 'idle');
        assert.ok(opt, '第 ' + (i+1) + ' 题应有可点的正确卡');
        X.G.cooldown = 0;
        X.reviewAnswer(opt);
        X.G.cooldown = 0;
        X.update(0.05, 0.05); // 冷却归零 → play 态自动出下一题/下一组
        assert.ok(['counter', 'recover', 'defeat', 'gameover'].indexOf(X.G.state) < 0);
      }
      assert.strictEqual(rv.stickers, 12, '每答对一题 1 贴纸');
      assert.strictEqual(rv.groupIdx, 4, '4 组全部完成');
      assert.strictEqual(rv.done, true);
      assert.strictEqual(X.G.state, 'reviewDone');

      // 结束页 BACK → 回选关并清 review（BACK 矩形在 drawReviewDone 时写入，先渲染一帧）
      X.render();
      const r = X.G.reviewBackRect;
      assert.ok(r, 'reviewDone 应写入 BACK 命中矩形');
      X.onPointer(r.x + r.w/2, r.y + r.h/2);
      assert.strictEqual(X.G.state, 'select');
      assert.strictEqual(X.G.review, null, 'BACK 后 G.review 必须清空');

      // 全部答对后到期词清零（record 已顺延 due）：按钮置灰、点击无反应（N=0 语义）
      X.render();
      assert.strictEqual(X.Store.dueWords(999).length, 0);
      const g = X.G.reviewRect;
      X.onPointer(g.x + g.w/2, g.y + g.h/2);
      assert.strictEqual(X.G.state, 'select', '无到期词时点灰色按钮不应进入复习');
      assert.strictEqual(X.G.review, null);
    }],
    ['复习中途退出后战斗作答不被 reviewAnswer 劫持（答错仍反击、掉 HP）', () => {
      const { X, getNow } = harness.load();
      X.Store.data = {};
      seedDue(X, getNow, 3);
      X.G.hp = X.G.maxHp;
      X.startReview();
      X.G.cooldown = 0;
      X.reviewAnswer(X.G.options.find(o => !o.correct));
      assert.strictEqual(X.G.hp, X.G.maxHp, '复习答错不掉命');
      X.exitToSelect();
      assert.strictEqual(X.G.review, null, 'exitToSelect 必须清 G.review');

      X.startSelectedLevel(0);
      assert.strictEqual(X.G.review, null, '开始战斗不得残留复习态');
      for (let i = 0; i < 60 && X.G.state === 'intro'; i++) X.update(0.05, 0.05);
      assert.strictEqual(X.G.state, 'play');
      const bad = X.G.options.find(o => !o.correct);
      X.G.cooldown = 0;
      X.answer(bad);
      assert.strictEqual(X.G.state, 'counter', '战斗答错必须走反击（未被复习分派劫持）');
      for (let i = 0; i < 60 && X.G.hp === X.G.maxHp; i++) X.update(0.05, 0.05);
      assert.strictEqual(X.G.hp, X.G.maxHp - 1, '反击命中应扣 1 HP');
    }],
    ['战斗中 exitToSelect 清掉跨回合残留：round/combo/comboFx/stars 全部归中性', () => {
      const { X } = harness.load();
      X.Store.data = {};
      X.G.hp = X.G.maxHp;
      X.startGame();
      // 手铺若干词答对后的中场态（与真实中途等价：这四个字段就是那几步写上去的）
      X.G.round = { mode:'battle', idx:1, maxCombo:3 };
      X.G.combo = 3;
      X.G.comboFx = 2;
      X.G.stars = 7;
      X.exitToSelect();
      assert.strictEqual(X.G.round, null, '内核实例不得留到地图上');
      assert.strictEqual(X.G.combo, 0, '连击计数归零');
      assert.strictEqual(X.G.comboFx, 0, '连击金色特效计数归零');
      assert.strictEqual(X.G.stars, 0, '本关星星不得泄漏给下一个模式入口');
      assert.strictEqual(X.G.state, 'select');
    }],
  ],
};
