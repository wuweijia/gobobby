const assert = require('assert');
const harness = require('./harness');

// P0-3 怪兽「招式表」（docs/superpowers/specs/2026-12-10-playability-evolution-design.md §P0-3）
// 现状：一关三只同造型换配色，换怪＝换皮。方案是给七种造型各配一条受击反应 + 一条待机动作，
// 全部走 transform/既有的嘴部矩形，零新美术、零数值改动；再在 advance 过场末尾给 0.6s 剪影预告。
// 表驱动（而不是 drawMonster 里的 if 链）是这条方案的全部意义：新增造型只加一行，
// 且测试能穷举七种造型各自命中自己的表项——漏一种就是当场红。
const DT = 1/60;
const MOVE_DUR = 0.3;
const ADVANCE_DUR = 1.25;
const PREVIEW_DUR = 0.6;

function battleFixture(h){
  const X = h.X;
  h.sandbox.window.innerWidth = 360; h.sandbox.window.innerHeight = 691;
  X.resize();
  X.Store.data = {}; X.Store.settings = {}; X.G.soundOn = false;
  X.startGame(); X.ask(); h.toPlay();
  return X;
}

module.exports = {
  name: 'moves',
  cases: [
    ['七种造型各有互不相同的受击标签与待机标签', () => {
      const { X } = harness.load();
      const hits = [], idles = [];
      for (const t of X.LEVEL_MONSTERS){
        const mv = X.monsterMoves(t);
        assert.ok(mv && mv.hit && mv.idle, t + ' 必须同时有受击与待机标签');
        hits.push(mv.hit); idles.push(mv.idle);
      }
      assert.strictEqual(new Set(hits).size, X.LEVEL_MONSTERS.length,
        '受击标签撞车＝两种造型挨打长得一样，"造型即性格"就白做了：' + hits.join(','));
      assert.strictEqual(new Set(idles).size, X.LEVEL_MONSTERS.length,
        '待机标签撞车：' + idles.join(','));
      // 未知造型（旧存档脏 type）必须退回表项而不是 undefined——drawMonster 直接读 .hit
      const fb = X.monsterMoves('no-such-form');
      assert.ok(fb && X.LEVEL_MONSTERS.map(t => X.monsterMoves(t).hit).indexOf(fb.hit) >= 0,
        '兜底标签必须是表里已有的合法值');
    }],
    ['impact 按造型写 m.move：反应跟着表走，且伤害仍是恰好 1 点', () => {
      const h = harness.load(); const X = battleFixture(h);
      for (const t of X.LEVEL_MONSTERS){
        X.G.monster.type = t;
        X.G.monster.hp = 3; X.G.monster.move = null;
        X.G.state = 'play'; X.G.cooldown = 0;
        const before = X.G.monster.hp;
        X.impact();
        assert.strictEqual(X.G.monster.move.kind, X.monsterMoves(t).hit,
          t + ' 的受击反应必须来自表项');
        assert.strictEqual(X.G.monster.move.t, 0);
        assert.strictEqual(before - X.G.monster.hp, 1,
          t + '：招式表是纯表现，绝不允许顺手改伤害（hp=词数的契约）');
      }
    }],
    ['受击反应 MOVE_DUR 后自动收场（不留永久姿态）', () => {
      const h = harness.load(); const X = battleFixture(h);
      X.G.state = 'recover';
      X.G.monster.type = 'fuzz'; X.G.monster.move = { kind: 'shake', t: 0 };
      for (let i = 0; i < Math.round(MOVE_DUR / DT) - 3; i++) X.update(DT, DT);
      assert.ok(X.G.monster.move, '未到时不得提前收场');
      for (let i = 0; i < 6; i++) X.update(DT, DT);
      assert.strictEqual(X.G.monster.move, null, '到时必须归 null，否则怪兽卡在挨打姿势');
    }],
    ['七种受击分支各自渲染一遍不抛；gape 真的画出嘴（rectLog 实测）', () => {
      const h = harness.load(); const X = battleFixture(h);
      X.G.state = 'play';
      for (const t of X.LEVEL_MONSTERS){
        X.G.monster.type = t;
        X.G.monster.move = { kind: X.monsterMoves(t).hit, t: 0.12 };
        const n = h.rectLog.length;
        X.render();
        assert.ok(h.rectLog.length >= n, t + ' 渲染不得吞掉绘制通路');
        const mouth = h.rectLog.slice(n).some(r => r.style.css === '#e0456a');
        assert.strictEqual(mouth, X.monsterMoves(t).hit === 'gape',
          t + '：只有 maw 的 gape 该画嘴，别的造型不得顺手张嘴');
      }
      // 反向对照：同一只 maw，没有受击反应时不许一直张着嘴
      X.G.monster.type = 'maw'; X.G.monster.move = null;
      const n2 = h.rectLog.length;
      X.render();
      assert.ok(!h.rectLog.slice(n2).some(r => r.style.css === '#e0456a'),
        'maw 平时不得张嘴，否则"受击"没有可读的差别');
    }],
    ['advance 过场末尾 0.6s 给下一只剪影预告，且只在 advance 态出现', () => {
      const h = harness.load(); const X = battleFixture(h);
      X.startAdvance();
      assert.strictEqual(X.G.state, 'advance');
      X.G.adv.t = 0.2; X.render();
      assert.strictEqual(X.L.advSil, null, '过场前段不得提前剧透');
      X.G.adv.t = ADVANCE_DUR - PREVIEW_DUR + 0.1; X.render();
      const sil = X.L.advSil;
      assert.ok(sil, '过场最后 0.6s 必须给出剪影预告几何');
      assert.ok(sil.x >= 0 && sil.y >= 0 && sil.x + sil.w <= 360 && sil.y + sil.h <= 691,
        '剪影越屏：' + JSON.stringify(sil));
      assert.ok(sil.y + sil.h <= X.L.optTop, '剪影不得压进卡片带');
      assert.strictEqual(X.G.adv.previewed, true, '预告一旦亮过就要记账，growl 不得每帧重放');
      // 剪影是"下一只"的轮廓：startAdvance 已 nextRound，造型必须跟着新怪兽
      assert.strictEqual(sil.type, X.G.monster.type);
      const st = X.G.state; X.G.state = 'play'; X.render();
      assert.strictEqual(X.L.advSil, null, st + '→play 后剪影必须撤掉');
      X.G.state = 'advance';
    }],
    ['预告只在 advance 态触发一次，且不吞点击', () => {
      const h = harness.load(); const X = battleFixture(h);
      X.startAdvance();
      X.G.adv.t = ADVANCE_DUR - PREVIEW_DUR + 0.1;
      X.render();
      const sil = X.L.advSil;
      const before = X.G.state;
      X.onPointer(sil.x + sil.w/2, sil.y + sil.h/2);
      assert.strictEqual(X.G.state, before, '剪影不是按钮，点它不得改变状态');
      // 过场里点击的既有语义：立刻跳过（G.adv.t 推到终点），与剪影无关
      assert.ok(X.G.adv.t >= ADVANCE_DUR - 1e-6, 'advance 期间点击仍应跳过过场');
    }],
  ],
};
