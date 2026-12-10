// §P1-4 第三颗心前的「护盾」+ 教师面板「温柔模式」（spec 2026-12-10-playability-evolution §P1-4）
// 3 岁孩子三次反击就整局重来：remedy 兜得住学习（回去补错词），兜不住情绪（三颗心全灭这件事本身）。
// 护盾把"差一点就没了"变成"我扛住了"：只在**最后一颗心**上挡一次，每局一次，不改变任何学习判定。
// 温柔模式是给家长的第二档：maxHp 3 → 5，落盘、重启仍在，但它只加血，不给第二面盾。
// 四条钩子：① 每局至多一次（新局重置、补救续战不回满）② 触发当帧 hp 不减
// ③ 温柔模式落盘后重进仍在 ④ 护盾用尽后失败路径仍可达（不能把失败删掉）。
const assert = require('assert');
const harness = require('./harness');

const SETTINGS_KEY = 'ultraWordBattle.settings.v1';

// 开局并跑到第一个可作答的 play 态（intro/关卡播报的等待用 1/60 逐步推，与 killflow 同款驱动）
function toBattlePlay(X){
  X.Store.data = {};
  harness.seedSeen(X);   // 初见拍永远不出三选一（§P0-1 修订）：护盾要钉的是答错反击那一拍
  X.startSelectedLevel(0);
  let guard = 0;
  while (X.G.state !== 'play' && guard++ < 600) X.update(1/60, 1/60);
  assert.strictEqual(X.G.state, 'play', '夹具应进入作答态');
}

// 答错一次并让整段反击跑完，返回这一拍的现场读数。
// hit* 读的是「反击命中的那一帧」：护盾演出只有 0.8s，而整段反击要 1.48s，
// 等反击结束再读就永远看不到 fx —— 钩子②（触发当帧 hp 不减）只能这样钉。
// stopAtHit = 命中即返回，留给用例在演出还没收掉时渲染。
function wrongOnce(X, stopAtHit){
  const opt = X.G.options.find(o => !o.correct && o.state === 'idle');
  assert.ok(opt, '夹具应有可点的错误卡');
  X.G.cooldown = 0;
  X.answer(opt);
  let at = null, guard = 0;
  while (X.G.state === 'counter' && guard++ < 600){
    X.update(1/60, 1/60);
    if (!at && X.G.counter && X.G.counter.didHit){
      at = { hitHp: X.G.hp, hitLeft: X.G.shieldLeft, hitFx: !!X.G.shieldFx };
      if (stopAtHit) return Object.assign({ state: X.G.state }, at);
    }
  }
  return Object.assign({ state: X.G.state, hp: X.G.hp, left: X.G.shieldLeft,
                         hitHp: X.G.hp, hitLeft: X.G.shieldLeft, hitFx: false }, at || {});
}

// 答错的卡会一路灰到本题结束（2 张干扰卡锁完就没得点），所以每拍之间把卡面复位。
// 复位只动 UI 的 state 字段，不碰内核 round.idx：被测的是反击链路，不是"同一题最多错两次"。
function unlockAll(X){ for (const o of X.G.options) o.state = 'idle'; }

module.exports = {
  name: 'shield',
  cases: [
    // 判据本身：只有"这一击会把最后一点血打空"且本局盾还在时才挡
    ['shieldSaves 只在最后一颗心上生效，runMaxHp 只有两档', () => {
      const { X } = harness.load();
      assert.strictEqual(X.shieldSaves(1, 1), true, '1 心 + 有盾 = 必须挡下');
      assert.strictEqual(X.shieldSaves(2, 1), false, '2 心不挡：护盾是最后一道，不能提前吃账');
      assert.strictEqual(X.shieldSaves(1, 0), false, '盾用过了就是没了');
      assert.strictEqual(X.shieldSaves(0, 1), false, '空血不复活');
      assert.strictEqual(X.runMaxHp(false), X.BASE_MAX_HP);
      assert.strictEqual(X.runMaxHp(true), X.GENTLE_MAX_HP);
      assert.strictEqual(X.BASE_MAX_HP, 3, '默认仍是三颗心');
      assert.ok(X.GENTLE_MAX_HP > X.BASE_MAX_HP);
    }],
    // 钩子 ①②④：三心局连错四次 —— 前两击照常掉血，第三击被挡（血不动），第四击真的掉空进补救
    ['护盾挡下最后一击（当帧 hp 不减），用尽后失败路径仍可达', () => {
      const { X } = harness.load();
      toBattlePlay(X);
      assert.strictEqual(X.G.maxHp, 3);
      assert.strictEqual(X.G.shieldLeft, 1, '开局就带着盾');
      assert.strictEqual(wrongOnce(X).hitHp, 2, '第一击照常掉血');
      unlockAll(X);
      assert.strictEqual(wrongOnce(X).hitHp, 1, '第二击照常掉血');
      unlockAll(X);
      const blocked = wrongOnce(X);
      assert.strictEqual(blocked.hitHp, 1, '触发当帧 hp 必须不减');
      assert.strictEqual(blocked.hitLeft, 0, '本局盾已用尽');
      assert.ok(blocked.hitFx, '挡下必须留下演出');
      assert.strictEqual(blocked.state, 'play', '1 心不该进补救，回到本题继续作答');
      unlockAll(X);
      const gone = wrongOnce(X);
      assert.strictEqual(gone.hitHp, 0, '第二面盾不存在：这一击该掉血');
      assert.strictEqual(gone.state, 'remedy', '血尽仍进补救（护盾不能把失败删掉）');
    }],
    // 钩子 ①的另一半：同一局的补救续战不回满，新局/再战回满
    ['每局一面盾：补救续战不回盾，新局与再战都回盾', () => {
      const { X } = harness.load();
      toBattlePlay(X);
      wrongOnce(X); unlockAll(X); wrongOnce(X); unlockAll(X);
      assert.strictEqual(wrongOnce(X).hitHp, 1, 'fixture: 第三击应被护盾挡下');
      unlockAll(X);
      assert.strictEqual(wrongOnce(X).state, 'remedy', 'fixture: 第四击掉空进补救');
      X.resumeFromRemedy();
      assert.strictEqual(X.G.shieldLeft, 0, '补救后是同一局的再战，不得回盾');
      assert.strictEqual(X.G.hp, X.G.maxHp, '但血照常回满（护盾不改补救的既有语义）');
      X.startSelectedLevel(0);
      assert.strictEqual(X.G.shieldLeft, 1, '第二局必须重新有一面盾');
      X.G.shieldLeft = 0;
      X.restartGame();
      assert.strictEqual(X.G.shieldLeft, 1, '再战按钮同样回盾');
    }],
    // 钩子 ③：教师面板开关 → 落盘 → 重启仍在 → 下一局 5 颗心
    ['温柔模式落盘、重启仍在，且下一局才生效', () => {
      const h = harness.load(); const X = h.X;
      toBattlePlay(X);
      assert.strictEqual(X.G.maxHp, 3, '默认三颗心');
      X.exitToSelect();
      X.setTeacherPanel(true);
      X.render();
      const tg = (X.G.teacherRects.toggles || []).find(t => t.key === 'gentleOn');
      assert.ok(tg, '教师面板应有 Gentle Mode 开关');
      X.onPointer(tg.x + tg.w/2, tg.y + tg.h/2);
      assert.strictEqual(X.G.gentleOn, true);
      assert.strictEqual(X.Store.settings.gentleOn, true, '必须写进 settings');
      assert.ok((h.storeData[SETTINGS_KEY] || '').includes('gentleOn'), '必须落盘');
      X.startSelectedLevel(0);
      assert.strictEqual(X.G.maxHp, 5, '开关后下一局就是 5 心');
      assert.strictEqual(X.G.hp, 5);
      assert.strictEqual(X.G.shieldLeft, 1, '温柔模式只加血，不给第二面盾');
      // 模拟重启：重新读 localStorage（与 boot 的 Store.load() 同一条路）
      X.Store.load();
      assert.strictEqual(X.Store.settings.gentleOn, true, '重启后档里仍在');
      X.startSelectedLevel(0);
      assert.strictEqual(X.G.maxHp, 5, '重启后开局仍是 5 心');
      // 关掉 → 回到 3 心
      X.exitToSelect();
      X.setTeacherPanel(true); X.render();
      const tg2 = (X.G.teacherRects.toggles || []).find(t => t.key === 'gentleOn');
      X.onPointer(tg2.x + tg2.w/2, tg2.y + tg2.h/2);
      assert.strictEqual(X.G.gentleOn, false);
      X.startSelectedLevel(0);
      assert.strictEqual(X.G.maxHp, 3, '关掉后回到默认三颗心');
    }],
    // 演出与文字：0.8s 自动收、只上屏不朗读（零新音频），挡下那一拍不喊 Ouch!
    ['挡下的一拍：屏幕文字上屏、到期自动收、不新增朗读', () => {
      const h = harness.load(); const X = h.X;
      toBattlePlay(X);
      wrongOnce(X); unlockAll(X); wrongOnce(X); unlockAll(X);
      const before = h.speechLog.length;
      const hit = wrongOnce(X, true);
      assert.strictEqual(hit.state, 'counter', 'fixture: 命中即返回，演出还没收掉');
      assert.ok(X.G.shieldFx, 'fixture: 必须真的触发护盾');
      assert.deepStrictEqual([...h.speechLog.slice(before).filter(t => t === 'Ouch!')], [],
        '挡下就不该喊疼');
      const spoken = h.speechLog.length;
      X.render();
      assert.ok(h.textLog.some(t => String(t).includes('did it')), '护盾要有一句上屏的表扬文字');
      assert.strictEqual(h.speechLog.length, spoken, '护盾句只上屏，不请求朗读');
      const dur = X.SHIELD_DUR;
      assert.ok(dur > 0.5 && dur <= 1.0, '演出时长要落在"看得见但不挡路"的区间');
      let guard = 0;
      while (X.G.shieldFx && guard++ < 300) X.update(1/60, 1/60);
      assert.ok(guard * (1/60) >= dur - 1/60, 'fixture: 确实跑满了演出时长');
      h.textLog.length = 0;
      X.render();
      assert.ok(!h.textLog.some(t => String(t).includes('did it')), '过期后不得继续占屏');
    }],
    // 列表让高：开关折行吃掉底部两块高度后，词表行高仍要有地板，否则标签互相压字
    ['教师面板折行后列表仍可读：行高有地板、行数不越界', () => {
      const { X } = harness.load();
      const cases = [[392, 0.7, 61.6], [392, 0.7, 0], [589, 1.053, 0], [330, 0.6, 92.4]];
      for (const [ph, s, extra] of cases){
        for (const n of [0, 1, 3, 8, 14, 40]){
          const f = X.teacherListFit(ph, s, n, extra);
          assert.ok(f.rowH >= 22*s - 0.01, `${ph}/${n} 行高跌破可读地板：${f.rowH}`);
          assert.ok(f.rowH <= 40*s + 0.01, `${ph}/${n} 行高超出上限：${f.rowH}`);
          assert.ok(f.maxRows >= Math.min(n, 1), `${ph}/${n} 一行都画不下`);
          assert.ok(f.maxRows * f.rowH <= ph - 227*s - extra + 0.01,
            `${ph}/${n} 列表顶进底部按钮块：${f.maxRows}×${f.rowH}`);
        }
      }
      const tight = X.teacherListFit(392, 0.7, 14, 61.6);
      assert.ok(tight.maxRows >= 5, '320 宽竖屏折出三行开关后仍要列得出至少 5 个词');
    }],
    // 几何：盾整个落在战斗带内（不压 HUD 心带、不压单词卡），五颗心仍排得下
    ['盾的演出落在战斗带内，五心 HUD 仍不越界', () => {
      const h = harness.load(); const X = h.X;
      const sizes = [[320,568],[360,691],[618,738],[150,260],[900,300],[1280,800]];
      for (const [w, hh] of sizes){
        h.sandbox.window.innerWidth = w; h.sandbox.window.innerHeight = hh;
        X.resize();
        const s = X.viewScale();
        toBattlePlay(X);
        const b = X.shieldLayout(s);
        assert.ok(b.rx >= 16 * s && b.ry >= 16 * s, `${w}×${hh} 盾小到读不出：${b.rx}×${b.ry}`);
        assert.ok(b.y - b.ry >= X.L.battleTop - 1, `${w}×${hh} 盾压到 HUD 心带`);
        assert.ok(b.y + b.ry <= X.L.optTop + 1, `${w}×${hh} 盾压到单词卡`);
        assert.ok(Math.abs(b.x - X.L.ultra.x) <= b.rx * 2.2, `${w}×${hh} 盾飞离了奥特曼`);
        assert.ok(b.y <= X.L.ultra.y, `${w}×${hh} 盾沉到脚底以下`);
        X.exitToSelect();
      }
      for (const maxHp of [3, 5]){
        const lay = X.hudHeartsLayout(X.viewScale(), X.L.safeX, X.L.safeW, maxHp);
        assert.ok(lay.hpRight <= lay.readX + 0.5, `${maxHp} 颗心挤到星级读数`);
        assert.ok(lay.hpR > 0 && lay.hpGap > 0, `${maxHp} 颗心缩成零`);
        assert.ok(lay.hpRight - lay.hpX0 > 0);
      }
    }],
  ],
};
