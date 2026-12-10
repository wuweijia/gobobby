const assert = require('assert');
const harness = require('./harness');

// 2026-12-10 用户报障：「有时候点了二个单词就显示通关了，然后复习的时候有三个单词」。
// 根因是两条互相独立的死亡判据打架：hp = 词数（index.html:2831），但 3 连击起一击掉 2 血
// （:1279），而词指针每次答对只 +1（:1284）；连击又跨怪兽携带（:2809），于是从第 2 只起
// 第一击就是必杀，血比词掉得快，血先归零——第 3 个词从未出题，庆祝页却按 3 个词连读。
// 本文件钉的是那条不变量：**一只怪兽的每个词恰好被问一次，怪兽一定在最后一个词倒下**。
// 数学上 hp = 词数与「单击伤害可以 >1」不可能同时成立，所以修法只能是伤害恒为 1。
const DT = 1/60;

// 真机式驱动：只答正确卡，走完一整关（3 只 = 3+3+4 词），记录每次作答时的现场快照。
function playWholeLevel(h){
  const X = h.X;
  X.Store.data = {}; X.Store.settings = {}; X.G.hp = X.G.maxHp;
  // 初见拍（§P0-1 修订）会吃掉首遇词的格位而不出选择题，本文件钉的是"答对 → 1 血 → 指针 +1"
  // 那条链，必须让整关都是可考词；纯新词局的血量契约由 meet.test.js「全新一只怪兽」那条兜住。
  h.seedSeen();
  X.startSelectedLevel(0);
  const answers = [];
  const cheers = [];
  const seenCheer = {};
  let guard = 0;
  while (X.G.state !== 'clear' && guard++ < 60000){
    if (X.G.state === 'play' && X.G.question && X.G.cooldown <= 0 && X.G.round){
      const opt = X.G.options.find(o => o.correct && o.state === 'idle');
      if (opt){
        answers.push({ roundNo: X.G.roundNo, word: X.G.question.word.w,
                       hpBefore: X.G.monster.hp, idx: X.G.round.idx,
                       comboBefore: X.G.round.combo, words: X.G.round.words.length });
        X.answer(opt);
      }
    }
    if (X.G.state === 'cheer' && X.G.cheer && !seenCheer[X.G.roundNo]){
      seenCheer[X.G.roundNo] = true;
      cheers.push({ roundNo: X.G.roundNo, words: X.G.cheer.words.map(w => w && w.w) });
    }
    X.update(DT, DT);
  }
  assert.ok(guard < 60000, '整关没走完，用例驱动失效');
  return { answers, cheers };
}

const byRound = (rows) => {
  const m = new Map();
  for (const r of rows){
    if (!m.has(r.roundNo)) m.set(r.roundNo, []);
    m.get(r.roundNo).push(r);
  }
  return m;
};

module.exports = {
  name: 'killflow',
  cases: [
    // 内核契约：battle 的伤害恒为 1，连击再高也不加倍（必杀的"更重"只保留表现层）。
    ['battle 答对伤害恒 1：连击不得偷走孩子的词', () => {
      const { X } = harness.load(); X.Store.data = {};
      const r = X.makeRound({ words:[{w:'a'},{w:'b'},{w:'c'},{w:'d'}], mode:'battle' });
      const dmg = ['a','b','c','d'].map(w => X.roundResult(r, { word:{w} }, true).damage);
      assert.deepStrictEqual([...dmg], [1,1,1,1], '每击必须恰好 1 血：hp=词数时 >1 就是跳词');
      assert.strictEqual(r.lastDamage, 1, 'impact 读的是 lastDamage，这里也不能留 2');
      assert.strictEqual(r.combo, 4, '连击照常累计（金色重击表现与结算星都读它）');
    }],
    // 真局整关：3+3+4 = 10 次答对，一只不多、一只不少
    ['整关必须答满 10 个词（改前实测只有 6 个）', () => {
      const { answers } = playWholeLevel(harness.load());
      const g = byRound(answers);
      assert.strictEqual(answers.length, 10, '一关承诺 3+3+4=10 词，实答 ' + answers.length);
      assert.deepStrictEqual([...g.keys()], [1,2,3], '必须恰好打完 3 只怪兽');
      for (const n of [1,2,3]){
        assert.strictEqual(g.get(n).length, n === 3 ? 4 : 3, `第 ${n} 只答对次数不对`);
      }
      // 前置条件：必须真的踩到 3 连击以上（连击跨只携带），否则「必杀跳词」那条路径根本没走过，
      // 本用例会在一个从未触发的场景上白得绿。
      assert.ok(answers.some(a => a.comboBefore >= 3),
        'fixture: 整关必须出现过 combo>=3 的作答，否则没有验到本次故障');
    }],
    // 不变量的两半：血量逐击 -1，且每只怪兽的词互不重复（每个词恰好问一次）
    ['每击恰好掉 1 血，且每只怪兽的词一个不重、一个不少', () => {
      const { answers } = playWholeLevel(harness.load());
      for (const [n, rows] of byRound(answers)){
        assert.deepStrictEqual([...rows.map(r => r.hpBefore)],
          [...Array(rows.length).keys()].map(i => rows.length - i),
          `第 ${n} 只的血量序列不是逐击 -1：必杀会提前打死`);
        const asked = rows.map(r => r.word);
        assert.strictEqual(new Set(asked).size, asked.length, `第 ${n} 只出现了重复词`);
        assert.strictEqual(asked.length, rows[0].words, `第 ${n} 只没问满它自己的 ${rows[0].words} 个词`);
      }
    }],
    // 用户看到的直接症状：庆祝页连读的词必须就是刚答过的那几个
    ['庆祝页只读真正答过的词（改前答 2 个读 3 个）', () => {
      const { answers, cheers } = playWholeLevel(harness.load());
      assert.strictEqual(cheers.length, 2, '第 1、2 只各一次庆祝，第 3 只走结算');
      for (const c of cheers){
        const asked = byRound(answers).get(c.roundNo).map(r => r.word);
        assert.deepStrictEqual([...c.words], asked,
          `第 ${c.roundNo} 只的连读词集与答过的词不一致`);
      }
    }],
    // RULING T11-3 的"Boss 能死"仍成立：4 词 4 血，连击携带下也是 4 击带走
    ['Boss 在连击携带下仍需 4 击（4 词全问到才倒下）', () => {
      const { answers } = playWholeLevel(harness.load());
      const boss = byRound(answers).get(3);
      assert.strictEqual(boss.length, 4, 'Boss 必须问满 4 个词');
      assert.deepStrictEqual([...boss.map(r => r.hpBefore)], [4,3,2,1]);
      assert.ok(boss.every(r => r.comboBefore >= 3),
        'fixture: Boss 这几击必须全程处在必杀区间（combo>=3），改前正是这里 4 词只问 2 个');
    }],
  ],
};
