const assert = require('assert');
const harness = require('./harness');

// P1-1 Boss 阶段化（docs/superpowers/specs/2026-12-10-playability-evolution-design.md §P1-1）
// Boss 是关内高潮，现在只靠 1.25 倍体型撑。方案：hp 过半进「暴走」，三个**只加密度不加黑度**的
// 旋钮（tension 上升更快、裂纹/余烬更密、受击反馈更重 + 俯身姿态），惩罚语义与普通怪一字不差。
// 这条方案最大的风险是"更紧张"偷渡成"更黑/更难"，所以断言全部对着两条底线写：
// ① 数值一个字不许动（伤害 1 点、答错扣 1 血、反击照旧）；② 氛围层三条锁原样成立。
const DT = 1/60;
const rgbaAlpha = (css) => {
  const m = /rgba?\(([^)]*)\)/.exec(String(css));
  if (!m) return 1;
  const p = m[1].split(',').map(s => parseFloat(s.trim()));
  return p.length >= 4 ? p[3] : 1;
};

function mk(X, roundNo){
  X.G.state = 'play';
  X.G.levelIdx = 0;
  X.G.roundNo = roundNo;
  X.G.levelWords = []; X.G.levelPals = []; X.G.lastWords = []; X.G.lastWordsRef = [];
  X.startRound();
  X.ask();                                   // Round Runner 在 ask() 里懒建，答题通路要先立起来
  X.G.state = 'play'; X.G.cooldown = 0;
  return X.G.monster;
}
// 最坏情况逐击击杀：每击前清零连击，保证一次答对 = 一点伤害（boss.test.js 同源手法）
function hit(X, times){
  for (let i = 0; i < times; i++){
    X.G.round.combo = 0;
    const word = X.G.round.words[Math.min(X.G.round.idx, X.G.round.words.length - 1)];
    X.roundResult(X.G.round, { word }, true);
    X.G.state = 'play';
    X.impact();
    X.G.hp = X.G.maxHp;                       // 暴走用例不许牵扯玩家血量
  }
}
function battle(roundNo){
  const h = harness.load();
  h.sandbox.window.innerWidth = 360; h.sandbox.window.innerHeight = 691;
  h.X.resize();
  h.X.Store.data = {}; h.X.Store.settings = {}; h.X.G.soundOn = false;
  h.seedSeen();          // 初见拍不出选择题（§P0-1 修订）：本文件要的是真题流
  h.X.startSelectedLevel(0);
  mk(h.X, roundNo);
  return h;
}

module.exports = {
  name: 'enrage',
  cases: [
    ['切换点恰在 hp 过半那一击：Boss 第 2 击暴走，第 1 击不暴走；普通怪永不暴走', () => {
      const h = battle(3); const X = h.X;
      assert.strictEqual(X.G.monster.boss, true, '第 3 只必须是 Boss');
      assert.strictEqual(X.G.monster.hpMax, 4);
      assert.strictEqual(X.bossEnraged(X.G.monster), false, '满血不暴走');
      hit(X, 1);
      assert.strictEqual(X.G.monster.hp, 3);
      assert.strictEqual(X.bossEnraged(X.G.monster), false, '4→3 还没过半，不得提前');
      hit(X, 1);
      assert.strictEqual(X.G.monster.hp, 2, '过半 = 恰好 2 血');
      assert.strictEqual(X.bossEnraged(X.G.monster), true, 'hp<=hpMax/2 那一击必须切换');
      hit(X, 1);
      assert.strictEqual(X.bossEnraged(X.G.monster), true, '切换之后不许回头');
      // 普通怪（第 1/2 只，3 血）永远不暴走：高潮只属于 Boss，不给孩子额外的压迫感
      for (const no of [1, 2]){
        const hh = battle(no); const m = mk(hh.X, no);
        assert.strictEqual(m.boss, false);
        hit(hh.X, 2);
        assert.strictEqual(hh.X.bossEnraged(hh.X.G.monster), false, '第 ' + no + ' 只不得暴走');
      }
    }],
    ['暴走不改任何数值：伤害仍 1 点，答错仍扣 1 血，反击语义与普通怪一致', () => {
      const boss = battle(3); const X = boss.X;
      const hp0 = X.G.monster.hp;
      X.G.combo = 0;
      const word = X.G.round.words[X.G.round.idx];
      X.roundResult(X.G.round, { word }, true);
      X.impact();
      assert.strictEqual(X.G.monster.hp, hp0 - 1, '暴走态一击仍只掉 1 点血（hp=词数的契约）');
      // 答错扣血：暴走 Boss 与普通怪必须给出同一个结果（反击伤害在 strike 落地时才结算，
      // 所以要把 update 跑过整个反击拍子，而不是只看 answer() 返回的那一刻）
      const wrong = (h) => {
        const x = h.X;
        x.G.state = 'play'; x.G.cooldown = 0; x.G.hp = x.G.maxHp;
        x.G.wrongTries = 0; x.G.qWrong = 0; x.G.round.combo = 0; x.G.round.wrong = 0;
        const bad = x.G.options.find(o => !o.correct);
        x.answer(bad);
        for (let i = 0; i < 150 && x.G.hp === x.G.maxHp; i++){
          x.update(DT, DT);
          if (x.G.state === 'counter' || x.G.state === 'recover' || x.G.state === 'play') continue;
          if (x.G.state === 'defeat' || x.G.state === 'gameover') break;
        }
        return { hp: x.G.hp, maxHp: x.G.maxHp };
      };
      const a = wrong(battle(3));
      const b = wrong(battle(1));
      assert.strictEqual(a.hp, a.maxHp - 1, '暴走 Boss 答错仍只扣 1 颗心');
      assert.strictEqual(b.hp, b.maxHp - 1, '普通怪答错扣 1 颗心（对照基准）');
      assert.strictEqual(a.hp, b.hp, '暴走不得多扣血');
    }],
    ['密度 ×1.5 只在暴走态生效，非暴走与今天逐格相同', () => {
      const { X } = harness.load();
      assert.strictEqual(X.fxSlots(14, false), 14, '非暴走：余烬基数一字不改');
      assert.strictEqual(X.fxSlots(14, true), 21, '暴走：14 × 1.5 = 21');
      assert.strictEqual(X.fxSlots(5, false), 5, '非暴走：裂纹基数一字不改');
      assert.strictEqual(X.fxSlots(5, true), 8, '暴走：5 × 1.5 = 7.5 → 8（取整不许变少）');
      // 粒子池必须装得下暴走所需，否则"密度"只是画同一批粒子两遍
      const h = battle(3);
      assert.ok(h.X.G.embers.length >= X.fxSlots(14, true),
        '余烬池要按暴走上限生成：' + h.X.G.embers.length);
    }],
    ['暴走态氛围层三条锁原样成立：alpha ≤0.55、底边不越卡片顶、逐帧跳变 ≤0.20', () => {
      const h = battle(3); const X = h.X;
      hit(X, 2);                                   // 打到过半，真的进暴走
      assert.strictEqual(X.bossEnraged(X.G.monster), true);
      X.G.tension = 0; X.G.state = 'play';
      const frames = [];
      for (let i = 0; i < 40; i++){
        X.update(DT, DT); X.G.state = 'play';
        const rn = h.rectLog.length;
        X.render();
        frames.push({ t: X.G.tension, rects: h.rectLog.slice(rn) });
      }
      const washes = frames.map(f => f.rects.filter(r => r.comp === 'multiply'));
      assert.ok(washes.some(ws => ws.length), '暴走态必须仍画压暗层');
      for (const ws of washes) for (const r of ws){
        assert.ok(r.alpha <= 0.55 + 1e-6, `暴走不许更黑：压暗 alpha ${r.alpha} > 0.55`);
        assert.ok(r.y + r.h <= X.L.options[0].y + 1e-6, '压暗层底边不得越过卡片顶');
      }
      const alphas = washes.map(ws => ws.length ? ws[0].alpha : 0);
      for (let i = 1; i < alphas.length; i++){
        assert.ok(Math.abs(alphas[i] - alphas[i-1]) <= 0.20 + 1e-9,
          `第 ${i} 帧跳变 ${Math.abs(alphas[i]-alphas[i-1]).toFixed(3)} > 0.20（频闪底线）`);
      }
      for (const f of frames) for (const r of f.rects){
        if (r.style.kind !== 'solid') continue;
        if (r.w < 360 || r.h < 691) continue;
        const eff = r.alpha * rgbaAlpha(r.style.css);
        assert.ok(eff <= 0.5, `整屏实心覆盖有效 alpha ${eff.toFixed(3)} > 0.5`);
      }
    }],
    ['tension 上升 0.35s → 0.25s（只改上升，回落仍 0.7s：更紧张不等于更暗）', () => {
      const ramp = (roundNo, seconds, from, to) => {
        const h = battle(roundNo); const X = h.X;
        if (roundNo === 3) hit(X, 2);
        X.G.tension = from;
        // 先把状态钉住再跑：hit() 把 state 留在 recover（目标 0），不钉的话第 1 帧按上一拍子走，
        // 斜坡少算一帧，"0.25s 刚好拉满"就变成 0.933（atmosphere 的 pump 同款姿势）。
        X.G.state = to;
        const n = Math.round(seconds / DT);
        for (let i = 0; i < n; i++){ X.update(DT, DT); X.G.state = to; }
        return X.G.tension;
      };
      assert.ok(Math.abs(ramp(3, 0.25, 0, 'play') - 1) < 1e-6, '暴走：0.25s 必须刚好拉满');
      const half = ramp(1, 0.18, 0, 'play');
      assert.ok(half > 0.4 && half < 0.6, `普通怪半程仍该在 0.5 附近（0.35s 不变），实际 ${half}`);
      const eHalf = ramp(3, 0.12, 0, 'play');
      assert.ok(eHalf > 0.4 && eHalf < 0.6, `暴走半程（0.12s / 0.25s）应约 0.5，实际 ${eHalf}`);
      // 回落一个字不许改：庆祝/结算的亮度恢复必须和普通怪同步
      const down = ramp(3, 0.35, 1, 'title');
      assert.ok(down > 0.4 && down < 0.6, `回落半程仍应约 0.5（0.7s 不变），实际 ${down}`);
    }],
    ['受击反馈加重一档：同一种招式，暴走态的形变严格更大（伤害不变）', () => {
      const probe = (roundNo) => {
        const h = battle(roundNo); const X = h.X;
        if (roundNo === 3) hit(X, 2);                 // 打到 hp 过半
        const m = X.G.monster;
        const enraged = X.bossEnraged(m);
        X.G.attack = 'punch'; X.G.combo = 0; X.G.gold = false;
        m.squash = 0; m.knock = 0;
        X.G.state = 'play'; X.G.cooldown = 0;
        const hp0 = m.hp;
        X.impact();
        return { squash: m.squash, knock: m.knock, dmg: hp0 - m.hp, enraged };
      };
      const plain = probe(1);
      const rage = probe(3);
      assert.strictEqual(plain.enraged, false); assert.strictEqual(rage.enraged, true);
      assert.ok(rage.squash > plain.squash, `暴走受击形变必须更大：${rage.squash} vs ${plain.squash}`);
      assert.ok(rage.knock > plain.knock, `暴走击退必须更大：${rage.knock} vs ${plain.knock}`);
      assert.strictEqual(plain.dmg, 1); assert.strictEqual(rage.dmg, 1, '两边都只掉 1 点血');
    }],
    ['到顶钉住：满坡之后逐帧恒等，不许留 1↔0.976 的锯齿（真浏览器实测发现的老缺陷）', () => {
      // 旧写法 `tt > tension ? 升 : 降` 在 tt === tension 时掉进回落支：压暗每帧掉 0.024 再爬回来，
      // 画面亮度以 30Hz 来回抖。沙箱的旧用例只看"最后一帧"，正好被奇偶帧骗过去，所以这里逐帧钉。
      const hold = (roundNo) => {
        const h = battle(roundNo); const X = h.X;
        if (roundNo === 3) hit(X, 2);
        X.G.tension = 0; X.G.state = 'play'; X.G.monster.enrageK = 0;
        const ts = [], ks = [];
        for (let i = 0; i < 60; i++){ X.update(DT, DT); X.G.state = 'play'; ts.push(X.G.tension); ks.push(X.G.monster.enrageK); }
        return { ts, ks };
      };
      for (const rn of [1, 3]){
        const { ts, ks } = hold(rn);
        const plateau = ts.slice(24);          // 0.4s 后必定到位（上升最长 0.35s）
        assert.ok(plateau.every(v => v === 1), `第 ${rn} 只：tension 满坡后应恒为 1，实际有 ${plateau.filter(v => v !== 1).length} 帧偏离`);
        if (rn === 3) assert.ok(ks.every((v, i) => i < 24 || v === 1), `第 ${rn} 只：暴走坡度满坡后不许锯齿`);
        else assert.ok(ks.every(v => v === 0), `第 ${rn} 只：普通怪的俯身坡度必须一直是 0`);
      }
      // 归零端同理：切到明亮态后必须停在 0，不能 0↔负钳位来回跳
      const h = battle(3); const X = h.X;
      hit(X, 2); X.G.tension = 1; X.G.state = 'title';
      for (let i = 0; i < 60; i++){ X.update(DT, DT); X.G.state = 'title'; }
      const tail = [];
      for (let i = 0; i < 20; i++){ X.update(DT, DT); X.G.state = 'title'; tail.push(X.G.tension); }
      assert.ok(tail.every(v => v === 0), '回落到底后必须恒为 0');
    }],
  ],
};
