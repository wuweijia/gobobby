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

    // ===== Task 10 连击回报（combo≥5 → 该只结算 +1 星）=====
    // 伤害只在 roundResult 里决定一次并暂存到 round.lastDamage，impact 只是消费方（单一事实来源）。
    // 2026-12-10 修订：spec 4.6 原写「3 连击起掉 2 血」，实测会让血先于词归零、后面的词永远问不到
    // （用户报障「点两个单词就通关、复习却有三个词」）。伤害恒 1 的完整论证与回归锁见 killflow.test.js。
    ['combo>=3 时伤害仍是 1（必杀不再跳词）', () => {
      const { X } = harness.load(); X.Store.data = {};
      const r = X.makeRound({ words:[{w:'a'},{w:'b'},{w:'c'},{w:'d'}], mode:'battle' });
      const d1 = X.roundResult(r, { word:{w:'a'} }, true).damage;
      const d2 = X.roundResult(r, { word:{w:'b'} }, true).damage;
      const third = X.roundResult(r, { word:{w:'c'} }, true); // combo=3
      assert.deepStrictEqual([d1, d2], [1, 1], '第 1、2 次答对仍是普通 1 点');
      assert.strictEqual(r.combo, 3, '连击照常累计：金色重击与结算星都读它');
      assert.strictEqual(third.damage, 1, '3 连击也只掉 1 血：hp=词数时 2 点就是吃掉一个词');
    }],
    ['round.lastDamage 暂存本次伤害；答错归 0（不留余量）', () => {
      const { X } = harness.load(); X.Store.data = {};
      const r = X.makeRound({ words:[{w:'a'},{w:'b'},{w:'c'}], mode:'battle' });
      X.roundResult(r, { word:{w:'a'} }, true);
      X.roundResult(r, { word:{w:'b'} }, true);
      X.roundResult(r, { word:{w:'c'} }, true);
      assert.strictEqual(r.lastDamage, 1, 'impact 只能拿到本次这一点的伤害');
      X.roundResult(r, { word:{w:'a'} }, false);
      assert.strictEqual(r.lastDamage, 0, '答错不伤害，且不能残留上一次的值');
    }],
    ['非 battle 模式连击不加成伤害（review/mini 仍 0）', () => {
      const { X } = harness.load(); X.Store.data = {};
      for (const mode of ['review', 'mini']){
        const r = X.makeRound({ words:[{w:'a'},{w:'b'},{w:'c'}], mode });
        const dmg = [0,1,2].map(i => X.roundResult(r, { word:{w:'abc'[i]} }, true).damage);
        assert.deepStrictEqual(dmg, [0,0,0], mode + ' 永不造成伤害');
        assert.strictEqual(r.combo, 3, mode + ' 连击照常累计（只是不带伤害）');
        assert.strictEqual(r.lastDamage, 0, mode + ' 不得写进 lastDamage 污染战斗扣血');
      }
    }],
    ['impact 按 lastDamage 扣血：combo=3 的一击仍只掉 1 血', () => {
      const { X } = harness.load(); X.Store.data = {};
      X.startGame(); X.ask();
      for (let i = 0; i < 3; i++) X.roundResult(X.G.round, { word: X.G.round.words[i] }, true);
      assert.strictEqual(X.G.round.lastDamage, 1);
      X.G.combo = X.G.round.combo;          // answer() 的显示同步位
      const before = X.G.monster.hp;
      X.impact();
      assert.strictEqual(before - X.G.monster.hp, 1, '第 3 击（combo=3）仍只掉 1 血，词才问得满');
    }],
    ['impact 在内核缺席/无伤害时兜底掉 1 血（保持旧语义）', () => {
      const { X } = harness.load(); X.Store.data = {};
      X.startGame(); X.ask();
      X.G.round.lastDamage = 0;
      const before = X.G.monster.hp;
      X.impact();
      assert.strictEqual(before - X.G.monster.hp, 1, '无 lastDamage 时仍是 1 点');
      X.G.round = null;
      const hp2 = X.G.monster.hp;
      X.impact();
      assert.strictEqual(hp2 - X.G.monster.hp, 1, '内核缺席也不能变成 0 血');
    }],
    ['真局推进（update 驱动）：三连击逐击掉 1 血，第 3 词才带走 hp=3', () => {
      const { X } = harness.load(); X.Store.data = {}; harness.seedSeen(X);
      X.startGame();
      const drain = [];
      let hp = X.G.monster.hp;
      for (let g = 0; g < 400; g++){
        // 只在前 3 击期间作答，之后让庆祝/结算自己走完（否则第 2 只怪兽会混进 drain）
        if (drain.length < 3 && X.G.state === 'play' && X.G.cooldown <= 0){
          const opt = X.G.options.find(o => o.correct && o.state === 'idle');
          if (opt) X.answer(opt);
        }
        X.update(0.02, 0.02);   // (dt, realDt)：strike/hitstop/cooldown 都读 realDt
        if (X.G.monster && X.G.monster.hp !== hp){ drain.push(hp - X.G.monster.hp); hp = X.G.monster.hp; }
        if (drain.length >= 3 && X.G.stars > 0) break;   // 击杀 + 结算都已完成
      }
      assert.strictEqual(X.G.roundNo, 1, '第 2 只怪兽不得混进本用例');
      assert.deepStrictEqual(drain, [1, 1, 1], '三击各掉 1 血：3 连击那击也必须问满第 3 个词才带走 hp=3');
      assert.strictEqual(X.G.stars, 3, 'maxCombo 只有 3：结算仍是 3 星，不发额外星');
    }],
    ['maxCombo>=5 结算给额外星', () => {
      const { X } = harness.load();
      X.G.stars = 0; X.G.round = { maxCombo: 5 }; X.G.wrongTries = 0;
      const n = X.awardMonsterStars();
      assert.ok(n >= 4, '3 基础 + 1 连击 = 至少 4，实得 ' + n);
      assert.strictEqual(n, 4);
    }],
    ['maxCombo<5 不给额外星；连击补不回答错丢的星之上限', () => {
      const { X } = harness.load();
      X.G.stars = 0; X.G.wrongTries = 0; X.G.round = { maxCombo: 4 };
      assert.strictEqual(X.awardMonsterStars(), 3, '差一个连击就是没有奖励星');
      X.G.stars = 0; X.G.wrongTries = 2; X.G.round = { maxCombo: 7 };
      assert.strictEqual(X.awardMonsterStars(), 2, '基础 1 星 + 连击 1 星');
      X.G.stars = 0; X.G.round = null; X.G.wrongTries = 0;
      assert.strictEqual(X.awardMonsterStars(), 3, '内核缺席时退回 3 星公式');
    }],
    ['makeRound 的 carryCombo 同时种子 combo 与 maxCombo', () => {
      const { X } = harness.load();
      const plain = X.makeRound({ words:[W,D], mode:'battle' });
      assert.deepStrictEqual([plain.combo, plain.maxCombo], [0, 0], '不携带时仍是 0/0');
      const carry = X.makeRound({ words:[W,D], mode:'battle', carryCombo: 3 });
      assert.deepStrictEqual([carry.combo, carry.maxCombo], [3, 3],
        'maxCombo 必须跟着种子，否则第 2 只怪兽的结算永远够不到 5 连击');
    }],
    ['连击跨怪兽携带：第 2 只从第 1 只的 3 连击起步并能在本只拿到额外星', () => {
      const { X } = harness.load(); X.Store.data = {}; harness.seedSeen(X);
      X.startGame();
      X.ask();
      assert.strictEqual(X.G.round.mode, 'battle');
      // 第 1 只：3 词全对 → combo=maxCombo=3
      for (let i = 0; i < 3; i++){
        X.G.state = 'play'; X.G.cooldown = 0;
        X.answer(X.G.options.find(o => o.correct));
        X.G.monster.hp = 3;                 // 表现层扣血由 update 驱动，这里只锁内核/携带
        X.ask();                            // 同一 runner 的下一题
      }
      assert.strictEqual(X.G.round.combo, 3);
      assert.strictEqual(X.G.roundNo, 1);
      X.nextRound();                        // → 第 2 只怪兽，startRound 重开一个 runner
      X.ask();
      assert.strictEqual(X.G.roundNo, 2);
      assert.strictEqual(X.G.round.combo, 3, '连击必须跨怪兽携带');
      assert.strictEqual(X.G.round.maxCombo, 3, 'maxCombo 也要带上，否则 5 连击是死内容');
      assert.strictEqual(X.G.wrongTries, 0, '错题数仍是每只怪兽独立（星数公式按只算）');
      // 本只再答对 2 题 → combo 5 → 结算 3+1=4 星
      for (let i = 0; i < 2; i++){
        X.roundResult(X.G.round, { word: X.G.round.words[i] }, true);
        X.G.wrongTries = X.G.round.wrong;
      }
      assert.strictEqual(X.G.round.maxCombo, 5);
      assert.strictEqual(X.awardMonsterStars(), 4, '跨携带后第 2 只就能吃到 5 连击额外星');
    }],
    ['携带只认 battle 回合：review/mini 的连击不得带进下一只怪兽', () => {
      const { X } = harness.load(); X.Store.data = {};
      for (const mode of ['review', 'mini']){
        X.startGame();
        X.ask();
        X.G.round = X.makeRound({ words:[W,D], mode });
        X.G.round.combo = 9; X.G.round.maxCombo = 9;
        X.nextRound();
        X.ask();
        assert.strictEqual(X.G.round.combo, 0, mode + ' 回合不能给战斗连击充能');
        assert.strictEqual(X.G.round.maxCombo, 0, mode + ' 回合不得抬 maxCombo');
        assert.strictEqual(X.G.combo, 0, '显示位同样归零，不产生第二条连击事实来源');
      }
    }],
    ['答错清零会带走携带（combo 是奖励，答错只清连击不欠债）', () => {
      const { X } = harness.load(); X.Store.data = {}; harness.seedSeen(X);
      X.startGame(); X.ask();
      for (let i = 0; i < 2; i++){                       // 连对 2 题
        X.G.state = 'play';                             // §P0-1：首遇词出题停在 meet，这里只验连击账
        X.G.cooldown = 0;
        X.answer(X.G.options.find(o => o.correct));
        X.ask();
      }
      assert.strictEqual(X.G.round.combo, 2);
      X.G.state = 'play';
      X.G.cooldown = 0;
      X.answer(X.G.options.find(o => !o.correct));       // 第 3 题答错
      assert.strictEqual(X.G.round.maxCombo, 2, '本只历史最高连击仍是 2');
      assert.strictEqual(X.G.wrongTries, 1);
      X.nextRound(); X.ask();
      assert.strictEqual(X.G.round.combo, 0, '携带的是当前连击，不是历史峰值');
      assert.strictEqual(X.G.round.maxCombo, 0, '第 2 只从 0 起步（旧峰值不跨只复算，避免白送额外星）');
      assert.strictEqual(X.G.wrongTries, 0, '错题数按只清零：答错不会拖累下一只的星数');
    }],
    ['startGame / restartGame 把携带连击与 maxStars 归位', () => {
      const { X } = harness.load(); X.Store.data = {};
      X.startGame(); X.ask();
      assert.strictEqual(X.G.maxStars, 12, 'RULING T10-3：一关最多 3+4+5=12 星（第 1 只够不到连击星），星条不再硬编码 9');
      X.roundResult(X.G.round, { word: X.G.round.words[0] }, true);
      X.restartGame(); X.ask();
      assert.strictEqual(X.G.round.combo, 0, '重开一局必须从 0 连击起步');
      assert.strictEqual(X.G.round.maxCombo, 0);
      assert.strictEqual(X.G.combo, 0);
      assert.strictEqual(X.G.maxStars, 12, 'restartGame 后星条上限仍是 12');
    }],

    // ===== RULING T10 修复轮 Minor-1：spec 4.6 的 "combo≥5 → 本只结算全屏金色特效" =====
    // 零新美术：复用 spawnConfetti / burst(GOLD.glow) / flashFrame+flashAlpha / shakeMag 既有原语，
    // 衰减走 update 既有通路。G.comboFx 是测试观测钩子（与 G.starLayout 同姿势），
    // 与"每局一次"的 G.gold 解锁事件刻意解耦：同一帧结算可以两者都亮，互不吞并。
    ['combo>=5 结算触发全屏金色特效；combo<5 一律不触发', () => {
      const { X } = harness.load(); X.Store.data = {};
      X.G.comboFx = 3;   // 故意弄脏计数：startGame 必须真的把它归零，而不只是字面量的初始 0
      X.startGame();
      X.G.flashFrame = 0; X.G.flashAlpha = 0; X.G.shakeMag = 0;
      const confetti = () => X.G.particles.filter(p => p.kind === 'confetti').length;
      assert.strictEqual(X.G.comboFx, 0, '新局 comboFx 必须归零');
      // maxCombo=4：不给奖励星，也不许放任何结算特效
      X.G.stars = 0; X.G.wrongTries = 0; X.G.round = { mode:'battle', maxCombo: 4 };
      const c0 = confetti();
      X.awardMonsterStars();
      assert.strictEqual(confetti(), c0, 'maxCombo<5 不得撒彩纸');
      assert.strictEqual(X.G.comboFx, 0, 'maxCombo<5 计数不动');
      assert.strictEqual(X.G.flashFrame, 0, 'maxCombo<5 不白闪');
      assert.strictEqual(X.G.shakeMag, 0, 'maxCombo<5 不震屏');
      // maxCombo=5：特效整组落地（全屏彩纸 + 金色冲击环 + 白闪 + 震屏 + 计数）
      X.G.stars = 0; X.G.wrongTries = 0; X.G.round = { mode:'battle', maxCombo: 5 };
      const c1 = confetti();
      X.awardMonsterStars();
      assert.ok(confetti() >= c1 + 1, 'combo≥5 结算必须撒全屏彩纸雨（spawnConfetti）');
      assert.ok(X.G.particles.some(p => p.kind === 'ring' && p.color === '#ffb62e'),
        '要出现金色冲击环（burst 的 GOLD.glow，零新美术）');
      assert.strictEqual(X.G.comboFx, 1, '5 连击结算让 FX 计数 +1');
      assert.ok(X.G.flashFrame > 0 && X.G.flashAlpha > 0, '全屏白闪必须点亮');
      assert.ok(X.G.shakeMag > 0, '震屏必须点亮');
    }],
    ['combo>=5 金色特效与每局一次的 G.gold 解锁互不干扰', () => {
      const { X } = harness.load(); X.Store.data = {};
      X.startGame();
      X.G.stars = 3; X.G.wrongTries = 0; X.G.round = { mode:'battle', maxCombo: 6 };
      const n = X.awardMonsterStars();   // 3+1=4 → 累计 7 ≥ 5：两个事件同一帧都要成立
      assert.strictEqual(n, 4);
      assert.strictEqual(X.G.comboFx, 1, '连击特效计数 +1');
      assert.strictEqual(X.G.gold, true, 'G.gold 每局一次解锁语义原样保留');
      assert.ok(X.G.banner, '金色横幅仍由 G.gold 块发出（连击特效不得吞掉或改写它）');
      X.restartGame();
      assert.strictEqual(X.G.comboFx, 0, 'comboFx 随 restartGame 归零');
    }],
  ],
};
