const assert = require('assert');
const harness = require('./harness');

// P0-2 给孩子看的连击槽（docs/superpowers/specs/2026-12-10-playability-evolution-design.md §P0-2）
// 现状：连击在跑（combo>=2 触发金色重击表现、maxCombo>=5 给结算额外星），但屏幕上没有任何
// 「我再对一次会更厉害」的读数——奖励阶梯对孩子是暗箱。方案是 HUD 三格槽，档位 = 1/2/5 击。
// 三条硬约束写成断言：① 档位映射与两个真实收益点严格对齐（不许出现"亮了但没奖励"）；
// ② 三格几何不自交、不越屏、不压心形带；③ 答错掉档必须逐帧衰减，不能啪一下熄灭（频闪锁同款判据）。
const DT = 1/60;
const rgbaAlpha = (css) => {
  const m = /rgba?\(([^)]*)\)/.exec(String(css));
  if (!m) return 1;
  const p = m[1].split(',').map(s => parseFloat(s.trim()));
  return p.length >= 4 ? p[3] : 1;
};
function hudRun(){
  const h = harness.load();
  h.sandbox.window.innerWidth = 360; h.sandbox.window.innerHeight = 691;
  h.X.resize();
  h.X.Store.data = {}; h.X.Store.settings = {};
  h.X.startSelectedLevel(0);
  for (let i = 0; i < 200 && h.X.G.state === 'intro'; i++) h.X.update(DT, DT);
  if (h.X.G.state === 'meet') for (let i = 0; i < 70; i++) h.X.update(DT, DT);
  h.X.G.state = 'play';
  return h;
}

module.exports = {
  name: 'streak',
  cases: [
    ['档位映射严格对齐两个真实收益点：1/2/5 击 → 1/2/3 格', () => {
      const { X } = harness.load();
      const got = [0,1,2,3,4,5,6,12].map(c => X.streakSlots(c));
      assert.deepStrictEqual([...got], [0,1,2,2,2,3,3,3],
        '第 2 格 = 金色重击门槛 combo>=2，第 3 格 = 额外星门槛 maxCombo>=5，不得偏移');
    }],
    ['三格槽落在屏内、互不自交、且不压住心形血带', () => {
      const h = hudRun();
      h.X.G.combo = 5; h.X.G.streakLit = 3;
      h.X.render();
      const slots = h.X.L.streak;
      assert.ok(Array.isArray(slots) && slots.length === 3, '必须给出三格几何');
      for (const s of slots){
        assert.ok(s.x >= 0 && s.y >= 0 && s.x + s.w <= 360 && s.y + s.h <= 691, `槽越屏 ${JSON.stringify(s)}`);
        assert.ok(s.w >= 10 && s.h >= 10, `单格命中/辨识下限不足：${s.w}x${s.h}`);
      }
      for (let i = 1; i < slots.length; i++){
        const a = slots[i-1], b = slots[i];
        assert.ok(a.x + a.w <= b.x + 1e-6, `第 ${i} 格与前一格自交`);
      }
      const hearts = h.X.L.hearts || null;
      if (hearts) for (const s of slots) for (const hc of hearts){
        assert.ok(s.x + s.w <= hc.x || hc.x + hc.w <= s.x || s.y + s.h <= hc.y || hc.y + hc.h <= s.y,
          '连击槽与心形血带重叠，孩子分不清哪是血哪是连击');
      }
    }],
    ['掉档逐帧衰减：combo 归零时槽 alpha 单帧跳变 ≤0.20（频闪底线）', () => {
      const h = hudRun();
      h.X.G.combo = 5; h.X.G.streakLit = 3;
      for (let i = 0; i < 10; i++) h.X.update(DT, DT);
      h.X.G.combo = 0;                       // 答错瞬间归零
      const steps = [];
      for (let i = 0; i < 40; i++){
        h.X.update(DT, DT);
        h.X.render();
        steps.push(h.X.L.streak.map(s => s.lit));
      }
      assert.ok(steps[0][2] > 0.4, '掉档第一帧不得直接熄灭');
      assert.ok(Math.abs(steps[0][2] - 1) <= 0.20 + 1e-9,
        `第 3 格单帧跳变 ${(1-steps[0][2]).toFixed(3)} > 0.20（啪一下熄灭）`);
      assert.ok(steps[steps.length-1][2] < 0.05, '40 帧后必须彻底落到位');
      assert.ok(steps[steps.length-1][0] < 0.05, 'combo=0 时三格全灭');
    }],
    ['升档同样平滑：连击涨上来时不得整排瞬间点亮', () => {
      const h = hudRun();
      h.X.G.combo = 0; h.X.G.streakLit = 0;
      h.X.update(DT, DT); h.X.render();
      h.X.G.combo = 5;
      h.X.update(DT, DT); h.X.render();
      const lit = h.X.L.streak.map(s => s.lit);
      assert.ok(lit.every(v => v >= 0 && v <= 1), 'lit 必须是 [0,1] 的填充度');
      assert.ok(lit[2] < 0.6, `起步帧第 3 格填充 ${lit[2]} 过高，升档也要有节奏`);
      for (let i = 0; i < 40; i++) h.X.update(DT, DT);
      h.X.render();
      assert.ok(h.X.L.streak[2].lit > 0.95, '约 0.7s 内必须爬到满格');
    }],
  ],
};
