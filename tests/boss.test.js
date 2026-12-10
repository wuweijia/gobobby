// Task 11：每关第 3 只怪兽 = Boss（hp4 / 词4 / 体型 1.25 / 结算 +1 星 / 通关页 10 张回顾卡）。
// 分层（对齐 Task 9/10 的可观测通道）：rects（G.clearRects）、text（textLog）、
// 新增 alpha（harness alphaLog，RULING T11-5 判定/惰性卡的绘制唯一可钉通道）、
// ctx.scale 探针（RULING T11-1 的 m.scale 进渲染乘法，mini.test 的同款手法）。
// 控制器裁决覆盖 brief：
//  - T11-2：第 3 只的判据是 G.roundNo（G.round 是 Task 3 起的 runner 对象，brief 的写法是错的）。
//  - T11-1：m.scale 必须乘进 drawMonster 的 sc（渲染器原来只读 m.inflate），否则"体型更大"静默失效。
//  - T11-3：hp = min(boss?4:3, words.length) —— 词池挤不出第 4 词时 Boss 收缩，绝不允许 hp>words 的杀不死软锁。
//  - T11-4：10 词 3 列 = 4 行，网格纵向预算从按钮行顶边 (by - bh/2) 推导，六档视口 rect 钉死。
//  - T11-5：mini 最多判 3 词（RULING T7-7），集外回顾卡用 CLEAR_INERT_ALPHA 画惰性态；真源复用 miniInQuiz。
const assert = require('assert');
const harness = require('./harness');

const EMPTY = () => ({ stars:0, unlocks:[] });
const plain = (v) => JSON.parse(JSON.stringify(v));

// 从关卡词库取 n 个不重复可用词（mini.test.js miniWords 同源手法）
function usableWords(X, n){
  const pool = X.LEVELS.flatMap(l => l.groups.flatMap(g => X.BANK[g] || []));
  const uniq = [...new Map(pool.filter(X.wordUsable).map(w => [w.w, w])).values()];
  return uniq.slice(0, n);
}

// 最坏情况逐击击杀：每次 roundResult 前把手上连击清零（等价于孩子每题之间都错一次断连击，
// 真实路径答错要走 counter 反击态，测试里不可重放），保证每一击都是 1 点普通伤害。
function singleDamageHits(X, maxHits){
  let hits = 0;
  while (X.G.monster && X.G.monster.hp > 0 && hits < maxHits){
    hits++;
    X.G.round.combo = 0;
    const word = X.G.round.words[Math.min(X.G.round.idx, X.G.round.words.length - 1)];
    X.roundResult(X.G.round, { word }, true);
    X.G.state = 'play';
    X.impact();
  }
  return hits;
}

// 自然连击击杀（不刻意断连击）。2026-12-10 起与 singleDamageHits 的伤害相同——必杀的 2 点伤害
// 已废除（会让血先于词归零，见 killflow.test.js 头部），保留这条通路是为了证明「连计不断档时
// Boss 依然会死、且死在第 4 个词上」，而不是为了比谁更快。
function streakHits(X, maxHits){
  let hits = 0;
  while (X.G.monster && X.G.monster.hp > 0 && hits < maxHits){
    hits++;
    const word = X.G.round.words[Math.min(X.G.round.idx, X.G.round.words.length - 1)];
    X.roundResult(X.G.round, { word }, true);
    X.G.state = 'play';
    X.impact();
  }
  return hits;
}

// 把第 3 只怪兽（Boss）立起来：roundNo=3（RULING T11-2 的正主字段名）
function prepBoss(X, levelIdx){
  X.G.state = 'play';
  X.G.levelIdx = levelIdx || 0;
  X.G.roundNo = 3;
  X.G.levelWords = [];
  X.G.levelPals = [];
  X.G.lastWords = [];
  X.G.lastWordsRef = [];
  X.startRound();
}

module.exports = {
  name: 'boss',
  cases: [
    // ===== Boss 身份与词数 =====
    ['第 3 只是 Boss：hp4、词4、scale 1.25；第 1/2 只原样（RULING T11-2）', () => {
      const { X } = harness.load();
      X.Store.data = {}; X.Store.meta = EMPTY(); X.G.soundOn = false;
      prepBoss(X, 0);
      const m = X.G.monster;
      assert.strictEqual(m.boss, true, 'G.roundNo=3 → boss 标记');
      assert.strictEqual(m.words.length, 4, 'Boss 吃 4 个词（brief 的 take=4 逐字采用）');
      assert.strictEqual(m.hp, 4);
      assert.strictEqual(m.scale, 1.25);
      // 造型改为按回合轮换（spec 2026-12-10 §P0-3）：一关三只不同轮廓，换怪不再是换皮。
      // levelIdx 0 / roundNo 3 → seq = 0*3+2 = 2 → tentacle。
      assert.strictEqual(m.type, X.LEVEL_MONSTERS[2],
        'levelIdx 0 的第 3 只须是轮换表里的第 3 个造型');
      // 第 1、2 只原样：3 词 3 血、scale 1、无 boss 标记
      for (const no of [1, 2]){
        X.G.roundNo = no; X.G.levelWords = []; X.G.levelPals = []; X.G.lastWords = []; X.G.lastWordsRef = [];
        X.startRound();
        assert.strictEqual(X.G.monster.boss, false, '第 ' + no + ' 只不是 Boss');
        assert.deepStrictEqual([X.G.monster.hp, X.G.monster.words.length, X.G.monster.scale], [3, 3, 1]);
        assert.strictEqual(X.G.monster.type, X.LEVEL_MONSTERS[no - 1],
          '同一关的三只造型必须互不相同（轮换，不是按关卡固定）');
      }
      // roundNo 越界（脏值）仍按 Boss 处理：>= 判定而不是 ===
      X.G.roundNo = 4; X.G.levelPals = []; X.G.lastWords = [];
      X.startRound();
      assert.strictEqual(X.G.monster.boss, true, 'roundNo>=MONSTERS_PER_LEVEL 一律 Boss');
    }],
    ['不变量 hp <= words.length：7 关 × 2 席位 × 脏 lastWords 穷举（RULING T11-3）', () => {
      const { X } = harness.load();
      X.Store.meta = EMPTY(); X.G.soundOn = false;
      const pool = usableWords(X, 24);
      for (let trial = 0; trial < 140; trial++){
        X.Store.data = {};
        X.G.state = 'play';
        X.G.levelIdx = trial % X.LEVELS.length;
        X.G.roundNo = (trial % 3 === 0) ? 3 : (trial % 3 === 1 ? 1 : 2);
        X.G.levelWords = [];
        X.G.levelPals = [];
        X.G.lastWordsRef = [];
        // 脏 lastWords：逼 source 在 fresh/queue 两条分支间来回切换（fresh.length >= take 的门）
        X.G.lastWords = pool.slice(0, (trial * 5) % 14).map(w => w.w);
        X.startRound();
        const m = X.G.monster;
        assert.ok(m.words.length >= 1, '第 ' + trial + ' 次：词表不能空');
        assert.ok(m.hp >= 1 && m.hp <= m.words.length,
          'hp 必须落在 [1, words.length]：' + m.hp + ' vs ' + m.words.length);
        assert.strictEqual(m.hp, Math.min(m.boss ? 4 : 3, m.words.length),
          'hp = min(take, words.length) 逐字成立');
        assert.strictEqual(m.boss, X.G.roundNo >= 3);
      }
    }],
    ['全关词数 3+3+4：levelWords 回顾上限 10，可达也绝不越界', () => {
      const { X } = harness.load();
      X.Store.meta = EMPTY(); X.G.soundOn = false;
      // (a) 真实流程 40 局：每局 3 只 → 词数恒 3/3/4，回顾恒 ≤10，且至少一局打满 10
      let hit10 = false;
      for (let trial = 0; trial < 40; trial++){
        X.Store.data = {};
        X.G.levelIdx = 0; X.G.roundNo = 1; X.G.levelWords = []; X.G.levelPals = [];
        X.G.lastWords = []; X.G.lastWordsRef = []; X.G.state = 'play';
        X.startRound();
        const n1 = X.G.monster.words.length;
        X.nextRound(); const n2 = X.G.monster.words.length;
        X.nextRound(); const n3 = X.G.monster.words.length;
        assert.deepStrictEqual([n1, n2, n3], [3, 3, 4], '第 3 只吃 4 词：' + [n1, n2, n3].join('/'));
        assert.ok(X.G.levelWords.length <= 10, '回顾上限 10 被越界：' + X.G.levelWords.length);
        if (X.G.levelWords.length === 10) hit10 = true;
      }
      assert.ok(hit10, '上限 10 必须真的可达（不是把 9 换成 10 的死字面量）');
      // (b) 确定性打满：回顾已有 9 词且 lastWords 把这 9 词挡在 fresh 之外 → Boss 的 4 词全是新词，
      // 逐个入列、到 10 截断（第 4 词被上限挡下，不出现 11/13）
      X.Store.data = {}; X.G.levelIdx = 0; X.G.roundNo = 3; X.G.levelPals = []; X.G.state = 'play';
      const nine = usableWords(X, 9);
      X.G.levelWords = nine.slice();
      X.G.lastWords = nine.map(w => w.w);
      X.G.lastWordsRef = [];
      X.startRound();
      assert.strictEqual(X.G.levelWords.length, 10, '9 + min(4, 新词) 截到 10');
      assert.strictEqual(new Set(X.G.levelWords.map(w => w.w)).size, 10, '回顾 10 词互不相同');
    }],

    // ===== 不软锁（RULING T11-3）=====
    ['词池只给得出 3 词：Boss hp 收缩到 3，3 击可杀并正常进结算', () => {
      const { X } = harness.load();
      X.Store.data = {}; X.Store.meta = EMPTY(); X.G.soundOn = false;
      const three = usableWords(X, 3);
      X.BANK.__t11x3 = three;
      const saved = X.LEVELS[0].groups;
      X.LEVELS[0].groups = ['__t11x3'];
      try {
        prepBoss(X, 0);
        const m = X.G.monster;
        assert.strictEqual(m.boss, true);
        assert.strictEqual(m.words.length, 3, '3 词小池：take=4 也只能收到 3 词');
        assert.strictEqual(m.hp, 3, 'hp = min(4, 3) 收缩，不是 4');
        X.ask();
        const hits = singleDamageHits(X, 6);
        assert.strictEqual(hits, 3, '3 次答对（每击 1 血）带走收缩后的 Boss');
        assert.strictEqual(X.G.state, 'defeat', '击杀走 beginDefeat（ask 不会再向耗尽的 runner 要第 4 题）');
        for (let i = 0; i < 200 && X.G.state !== 'clear'; i++) X.update(0.05, 0.05);
        assert.strictEqual(X.G.state, 'clear', 'Boss 阵亡后第 3 只照常进通关结算');
        assert.strictEqual(X.G.stars, 4, '真实结算：3 基础 + 1 Boss（award 必须赶在 popMonster 置空 G.monster 之前）');
      } finally { X.LEVELS[0].groups = saved; }
    }],
    ['4 hp / 4 词 Boss：断连击与连击不断都是 4 击死，且死在第 4 个词上', () => {
      const { X } = harness.load();
      X.Store.data = {}; X.Store.meta = EMPTY(); X.G.soundOn = false;
      prepBoss(X, 0);
      assert.strictEqual(X.G.monster.hp, 4);
      assert.strictEqual(X.G.monster.words.length, 4);
      X.ask();
      const hits = singleDamageHits(X, 8);
      assert.strictEqual(hits, 4, '最坏情况（连击不断归零）4 次普通伤害正好打死，不多不少');
      assert.strictEqual(X.G.state, 'defeat');
      // 自然连击（combo 一路涨过 3、4、5）：改前是 1+1+2 = 3 击带走 hp4，第 4 个词永远问不到。
      // RULING T11-3 只要求证明"能死"，这里把它钉成"恰好 4 击、4 词全问到"（killflow.test.js 的同源锁）。
      const h2 = harness.load();
      h2.X.Store.data = {}; h2.X.Store.meta = EMPTY(); h2.X.G.soundOn = false;
      prepBoss(h2.X, 0);
      h2.X.ask();
      const hits2 = streakHits(h2.X, 8);
      assert.strictEqual(hits2, 4, '连击再高也是每击 1 血：4 词 Boss 必须问满 4 题');
      assert.strictEqual(h2.X.G.round.idx, 4, '词指针走满，Boss 才倒下');
      assert.strictEqual(h2.X.G.state, 'defeat');
    }],

    // ===== 结算星数 =====
    ['结算：Boss +1 封顶 5，普通怪兽仍封顶 4（RULING T10-3 的 3/4/5 闭合）', () => {
      const { X } = harness.load();
      X.Store.meta = EMPTY();
      X.G.stars = 0; X.G.wrongTries = 0; X.G.round = { maxCombo: 9 };
      X.G.monster = { boss: true };
      assert.strictEqual(X.awardMonsterStars(), 5, '3 基础 + 1 连击 + 1 Boss = 5');
      X.G.stars = 0; X.G.monster = { boss: false };
      assert.strictEqual(X.awardMonsterStars(), 4, '普通怪兽不受 +1 影响');
      X.G.stars = 0; X.G.monster = { boss: true }; X.G.round = { maxCombo: 0 }; X.G.wrongTries = 2;
      assert.strictEqual(X.awardMonsterStars(), 2, '答错亏的基础星照扣，Boss +1 叠加');
      // 任何脏输入都压不过上限 5
      X.G.monster = { boss: true }; X.G.round = { maxCombo: 99 };
      for (const wt of [0, 1, 2, 3, 9]){
        X.G.stars = 0; X.G.wrongTries = wt;
        assert.ok(X.awardMonsterStars() <= 5, 'wrongTries=' + wt + ' 时 Boss 结算越过了 5');
      }
      // G.monster 缺席（内核旁路/旧调用姿势）不得抛，退回无 Boss 星的旧语义
      X.G.stars = 0; X.G.wrongTries = 0; X.G.monster = null; X.G.round = { maxCombo: 6 };
      assert.strictEqual(X.awardMonsterStars(), 4, '内核缺席时退回 3+1');
    }],
    ['整关真实通关点亮 12 星：3+4+5 全部经真实 award 通路（不软锁 + 星数闭合）', () => {
      const { X } = harness.load();
      X.Store.data = {}; X.Store.meta = EMPTY(); X.G.soundOn = false;
      const three = usableWords(X, 3);
      X.BANK.__t11run = three;
      const saved = X.LEVELS[0].groups;
      X.LEVELS[0].groups = ['__t11run'];
      try {
        X.G.levelIdx = 0;
        X.startGame();
        assert.strictEqual(X.G.roundNo, 1);
        assert.strictEqual(X.G.monster.boss, false);
        let guard = 0;
        for (; guard < 20000 && X.G.state !== 'clear'; guard++){
          if (X.G.state === 'play' && X.G.cooldown <= 0){
            const o = X.G.options.find(oo => oo.correct && oo.state === 'idle');
            if (o) X.answer(o);
          } else if (X.G.state === 'cheer'){
            // cheer 现在是连读（不再挂 quiz）：soundOn=false 下每 0.6s 过一个词，停满 endT 自动前进
          }
          X.update(0.05, 0.05);
        }
        assert.ok(guard < 20000, '卡关：20000 帧还没走到结算（软锁红灯）');
        assert.strictEqual(X.G.state, 'clear', '第 3 只（Boss）阵亡后进通关页');
        assert.strictEqual(X.G.roundNo, 3);
        assert.strictEqual(X.G.lastStars, 5, 'Boss 经真实死亡序列结算 5 星（award 先于 popMonster）');
        assert.strictEqual(X.G.stars, 12, '一关 3+4+5 = 12');
        assert.strictEqual(X.G.stars, X.G.maxStars, '正好打满星条上限（RULING T10-3 的可达性，经真实游玩）');
        // 结算页此刻拿着本关回顾（小池全同词 → 去重后仍是判定集 3 词）：不越界即可
        assert.ok((X.G.clear.words || []).length <= 10);
      } finally { X.LEVELS[0].groups = saved; }
    }],

    // ===== 通关页网格（RULING T11-4）=====
    // 2026-12-11 判定集换源后网格上限 12 张（3 考点 + 9 回顾）：10 与 12 在 cols=3 下同占 4 行，
    // 两档都必须在六档视口里压得住按钮行顶边，卡片几何不得因为多了 2 张就崩。
    ['clear 回顾网格 10/12 卡：底边在六档视口都压在按钮行顶边之上（rect 钉死）', () => {
      const { X, sandbox, getNow } = harness.load();
      X.Store.data = {}; X.Store.meta = EMPTY(); X.G.soundOn = false;
      X.G.levelIdx = 0; X.G.hp = X.G.maxHp;
      const uniq = usableWords(X, 13);
      const ws = uniq.slice(0, 10);
      const older = uniq.slice(10);
      for (const [label, quiz, cards] of [['无到期旧词 → 10 张回顾', [], 10], ['3 个到期旧词 → 12 张', older, 12]]){
        X.Store.data = {};
        ws.forEach(w => { X.Store.data[w.w] = { seen:1, ok:1, streak:0, stage:1, due: getNow() + 6e5 }; });
        quiz.forEach(w => { X.Store.data[w.w] = { seen:1, ok:1, streak:0, stage:1, due: getNow() - 1000 }; });
        for (const [vw, vh] of [[320, 568], [375, 812], [768, 1024], [1024, 768], [1280, 800], [900, 300]]){
          sandbox.window.innerWidth = vw; sandbox.window.innerHeight = vh;
          X.resize();
          X.G.levelWords = ws.slice();
          X.G.lastWordsRef = ws.slice(7);
          X.showClear();
          assert.strictEqual(X.G.clear.words.length, cards, label + ' 网格张数');
          for (let i = 0; i < 80; i++) X.update(0.05, 0.05);   // 4s：全部卡出场
          X.render();
          const rects = plain(X.G.clearRects.words);
          assert.strictEqual(rects.length, cards, label + ' 在 ' + vw + 'x' + vh + ' 每张卡都要写出命中矩形');
          assert.ok(rects.every(r => r.w > 0 && r.h > 0), vw + 'x' + vh + ' 卡片矩形塌成零：' + JSON.stringify(rects[0]));
          const bottom = Math.max(...rects.map(r => r.y + r.h));
          const next = plain(X.G.clearRects.next), levels = plain(X.G.clearRects.levels);
          assert.ok(bottom <= next.y + 1e-9,
            label + ' 在 ' + vw + 'x' + vh + ' 第 4 行底边越压 NEXT LEVEL：bottom=' + bottom.toFixed(1) + ' > next.y=' + next.y.toFixed(1));
          assert.ok(bottom <= levels.y + 1e-9,
            label + ' 在 ' + vw + 'x' + vh + ' 第 4 行底边越压 LEVELS：bottom=' + bottom.toFixed(1) + ' > levels.y=' + levels.y.toFixed(1));
          assert.ok(bottom >= X.G.clearRects.star.y,
            label + ' 在 ' + vw + 'x' + vh + ' 网格被挤到星线之上：bottom=' + bottom.toFixed(1) + ' < star.y=' + X.G.clearRects.star.y.toFixed(1));
          // 星条读数仍是 n/12（Task 10 契约在本 Task 的渲染里不得回退）
        }
      }
    }],
    ['回顾 slice 提到 10：levelWords 超过 10 词时截到 10（showClear 侧）', () => {
      const { X } = harness.load();
      X.Store.data = {}; X.Store.meta = EMPTY(); X.G.soundOn = false;
      const ws = usableWords(X, 12);
      X.G.levelWords = ws.slice();
      X.G.lastWordsRef = ws.slice(9);
      X.G.levelIdx = 0; X.G.hp = X.G.maxHp;
      X.showClear();
      assert.strictEqual(X.G.clear.words.length, 10, 'slice(0, 9) → slice(0, 10)：12 词截到 10');
      X.render();
      // 原 `>= 0` 恒真（F8）：首帧 v.t=0 全部卡被 stagger 门挡住，命中矩形必须还没预写；
      // 推满出场动画后 10 张卡逐张写出矩形。两条都比 :280 的数据侧断言多钉一层渲染通道。
      assert.strictEqual(X.G.clearRects.words.length, 0, '首帧出场动画未启动，不得预写命中矩形');
      for (let i = 0; i < 80; i++) X.update(0.05, 0.05);   // 4s：10 张卡的 stagger 全部走完
      X.render();
      assert.strictEqual(X.G.clearRects.words.length, 10, '截到 10 的回顾卡必须逐张写出命中矩形');
    }],

    // ===== 判定 vs 惰性（RULING T11-5）=====
    ['集外回顾卡以 CLEAR_INERT_ALPHA 绘制，判定集内不降（miniInQuiz 唯一真源）', () => {
      const { X, alphaLog, getNow } = harness.load();
      X.Store.data = {}; X.Store.meta = EMPTY(); X.G.soundOn = false;
      const uniq = usableWords(X, 13);
      const ws = uniq.slice(0, 10);
      const older = uniq.slice(10);                         // 本关以外的到期旧词 = 判定集
      ws.forEach(w => { X.Store.data[w.w] = { seen:1, ok:1, streak:0, stage:1, due: getNow() + 6e5 }; });
      older.forEach(w => { X.Store.data[w.w] = { seen:1, ok:1, streak:0, stage:1, due: getNow() - 1000 }; });
      X.G.levelWords = ws.slice();
      X.G.lastWordsRef = ws.slice(7);
      X.G.levelIdx = 0; X.G.hp = X.G.maxHp;
      X.showClear();
      for (let i = 0; i < 80; i++) X.update(0.05, 0.05);
      const live = X.G.clear.words.filter(w => X.miniInQuiz(X.G.clear.quiz, w));
      assert.strictEqual(live.length, 3, '判定集最多 3 词（RULING T7-7 的既有语义）');
      assert.ok(live.every(w => older.some(o => o.w === w.w)), '亮的必须正是那 3 个到期旧词');
      assert.ok(typeof X.CLEAR_INERT_ALPHA === 'number' && X.CLEAR_INERT_ALPHA > 0 && X.CLEAR_INERT_ALPHA < 0.6,
        '惰性 alpha 必须是显著可见的减淡常数');
      const t0 = alphaLog.length;
      X.render();
      const log = alphaLog.slice(t0);
      const inertN = X.G.clearRects.words.length - live.length;
      assert.strictEqual(X.G.clearRects.words.length, 12, '用例前提：3 考点 + 9 回顾 = 12 张卡都已出场');
      const dimmed = log.filter(a => a === X.CLEAR_INERT_ALPHA).length;
      assert.strictEqual(dimmed, inertN,
        '集外 9 张卡必须逐张降 alpha、集内 3 张不许降（实得 ' + dimmed + ' 次惰性写入）');
    }],

    // ===== Boss 体型进渲染（RULING T11-1）=====
    ['Boss 的 1.25 真的进 ctx.scale，且与 inflate 相乘（普通怪兽不放大）', () => {
      const { X, sandbox } = harness.load();
      X.Store.data = {}; X.Store.meta = EMPTY(); X.G.soundOn = false;
      prepBoss(X, 0);
      X.ask();
      assert.strictEqual(X.G.monster.scale, 1.25);
      X.render();     // 首帧预热精灵烘焙缓存（bakeSprite 走同一个 ctx stub），再挂探针
      const ctx = sandbox.document.getElementById('game').getContext('2d');
      const scales = [];
      ctx.scale = (...a) => { scales.push(a); };
      X.G.banner = null; X.G.punchZoom = 0;
      X.render();
      assert.ok(scales.some(a => Math.abs(a[0] - 1.25) < 1e-9 && Math.abs(a[1] - 1.25) < 1e-9),
        'drawMonster 必须 ctx.scale(inflate*scale) —— m.scale 不进渲染就是死数据（RULING T11-1）');
      // inflate（受击/死亡挤压动画）与体型缩放共存：1.25 × 2 = 2.5，乘算而不是替换
      scales.length = 0;
      X.G.monster.inflate = 2;
      X.render();
      assert.ok(scales.some(a => Math.abs(a[0] - 2.5) < 1e-9 && Math.abs(a[1] - 2.5) < 1e-9),
        'inflate 与 scale 必须相乘：期望 2.5 一击，实得 ' + JSON.stringify(scales.filter(a => a[0] > 1).map(a => a[0].toFixed(2))));
      // 普通怪兽：整帧渲染里不得出现 1.25 倍身位
      const h2 = harness.load();
      h2.X.Store.data = {}; h2.X.Store.meta = EMPTY(); h2.X.G.soundOn = false;
      h2.X.G.state = 'play'; h2.X.G.levelIdx = 0; h2.X.G.roundNo = 1;
      h2.X.G.levelWords = []; h2.X.G.levelPals = []; h2.X.G.lastWords = []; h2.X.G.lastWordsRef = [];
      h2.X.startRound(); h2.X.ask();
      h2.X.render();
      const ctx2 = h2.sandbox.document.getElementById('game').getContext('2d');
      const scales2 = [];
      ctx2.scale = (...a) => { scales2.push(a); };
      h2.X.G.banner = null; h2.X.G.punchZoom = 0;
      h2.X.render();
      assert.ok(!scales2.some(a => Math.abs(a[0] - 1.25) < 1e-9 && Math.abs(a[1] - 1.25) < 1e-9),
        '第 1 只怪兽不该被放大（1.25 只能来自 boss）');
    }],
  ],
};
