const assert = require('assert');
const harness = require('./harness');

// 2026-12-17 用户需求：「怪兽的血条不明显」。
// 沙箱实测（viewScale 取真实 S）证明"不明显"之外还藏着两条真缺陷：
//   ① 段数写死 3，而 Boss 有 4 格血（index.html:3027 `const take = boss ? 4 : 3`）。
//      Boss 满血三格全亮，答对第一题 hp=3 仍三格全亮 —— 第一下完全没有血量反馈。
//   ② 锚点 badgeBottom 不乘 m.scale，而渲染侧 BOSS_SCALE=1.25 是真乘进 transform 的
//      （RULING T11-1）。360 宽实测红点 y=345.9 落在 Boss 真实头顶 337.3 之下 8.6px —— 画在脑门上。
//   ③ 尺寸只有 6.8–10.4px 直径（同屏玩家心 20.5–31.3px），空槽还是纯白 rgba(255,255,255,0.85)
//      压在浅蓝天空渐变上，等于看不见。
//
// 钉住的契约：
// A. 段数 === m.hpMax，且每格的亮/灭只能由 hp 决定（Boss 第一击必须可见）。
// B. 血条整块躲开**缩放后**的真实头顶，绝不压精灵；也不越进 HUD 带（battleTop 之上是心形/连击槽）。
// C. 尺寸有可读地板（高 ≥11px、宽 ≥96px 或撞屏宽上限），且横向永不出屏（追逐会把 m.x 推到 ±CHASE_MAX*W）。
// D. 揭示拍（单词卡）与血条争同一段空气：塞不下就返回 null 让位，绝不为画血条而遮住单词。
//    常见视口必须画得出来——否则"显眼"这条等于没做。
// E. 空槽是深井 + 亮描边（浅天空与暗氛围层上都读得出），亮槽是红色渐变。
// F. 掉血有插值（hpShown 向 hp 收敛），但纯表现：hp / hpMax / 击杀时序 / 星级一律不变。
const DT = 1/60;
// 与 chase.test.js 同族 + 补一档 iPhone 横屏：血条的安全带必须对全部目标设备成立。
const VIEWPORTS = [[360,691],[320,568],[375,812],[768,1024],[1024,768],[900,300],[844,390]];
const WELL = 'rgba(26,36,56,0.5)';   // 空槽井色（浅底暗底都读得出）

async function boot(w, hh){
  const h = harness.load();
  h.sandbox.window.innerWidth = w; h.sandbox.window.innerHeight = hh;
  h.X.resize();
  h.X.Store.data = {}; h.X.Store.settings = {};
  h.X.G.hp = h.X.G.maxHp; h.X.G.soundOn = false;
  harness.seedSeen(h.X, h.X.ALL_WORDS);
  h.X.startSelectedLevel(0);
  let guard = 0;
  while (guard++ < 400 && h.X.G.state !== 'play'){ h.X.update(DT, DT); await h.advance(0); }
  assert.strictEqual(h.X.G.state, 'play', '夹具没有进入作答态');
  for (let i = 0; i < 200 && h.X.G.cooldown > 0; i++){ h.X.update(DT, DT); await h.advance(0); }
  return h;
}

// 把在场怪兽摆成 Boss：hp/hpMax/scale 三条都是渲染布局的输入（真实 Boss 关要连杀 2 只才拿得到，
// 而本文件验的是表现层几何，不重开一条完整关卡链路）。
function asBoss(X){
  const m = X.G.monster;
  m.boss = true; m.scale = X.BOSS_SCALE; m.hpMax = 4; m.hp = 4; m.hpShown = 4;
  return m;
}

// 答对一题并推进到反击揭示拍（recover），此时 drawBadge 走的是单词卡分支
async function toRecover(h){
  const X = h.X;
  const good = X.G.options.find(o => o.correct && o.state === 'idle');
  assert.ok(good, '夹具: 应有可点的正确卡');
  X.G.cooldown = 0;
  X.answer(good);
  let frames = 0;
  while (frames++ < 200 && X.G.state !== 'recover'){ X.update(DT, DT); await h.advance(0); }
  assert.strictEqual(X.G.state, 'recover', '夹具: 答对后应进揭示拍');
  for (let i = 0; i < 5; i++){ X.update(DT, DT); await h.advance(0); }
  X.render();
  return X;
}

const layAt = (X, m, stackTop) => X.monsterHpLayout(X.viewScale(), m, stackTop);
// segs 是 vm 沙箱里创建的数组，宿主 deepStrictEqual 会因原型不同而恒失败，先复制成宿主数组再比。
const fillsOf = lay => Array.from(lay.segs.map(s => s.fill));

module.exports = {
  name: 'monster-hp',
  cases: [
    ['段数严格等于 hpMax：普怪 3 格、Boss 4 格', async () => {
      const h = await boot(375, 812);
      const X = h.X;
      assert.strictEqual(typeof X.monsterHpLayout, 'function',
        'monsterHpLayout 未实现/未导出：血量仍是写死 3 个的 7.7px 小白点');
      assert.strictEqual(typeof X.monsterHeadTop, 'function',
        'monsterHeadTop 未实现/未导出：血条没有可测的头顶锚点');
      const plain = X.G.monster;
      const lp = layAt(X, plain, X.monsterHeadTop(plain));
      assert.ok(lp, '普怪出题态算不出血条布局');
      assert.strictEqual(lp.n, plain.hpMax, `普怪段数 ${lp.n} ≠ hpMax ${plain.hpMax}`);
      assert.strictEqual(lp.segs.length, plain.hpMax, 'segs 数组必须与段数同长');
      const boss = asBoss(X);
      const lb = layAt(X, boss, X.monsterHeadTop(boss));
      assert.ok(lb, 'Boss 出题态算不出血条布局');
      assert.strictEqual(lb.n, 4, `Boss 满血 4 格却画了 ${lb.n} 格（旧代码写死 i<3）`);
    }],
    ['Boss 第一击必须可见：4→3 有且仅有一格熄灭', async () => {
      const h = await boot(375, 812);
      const X = h.X;
      const m = asBoss(X);
      const full = layAt(X, m, X.monsterHeadTop(m));
      assert.deepStrictEqual(fillsOf(full), [1, 1, 1, 1],
        'Boss 满血 4 格却不是一排满槽 现场 hp=' + m.hp + ' hpMax=' + m.hpMax +
        ' hpShown=' + m.hpShown + ' fills=' + JSON.stringify(fillsOf(full)));
      m.hp = 3; m.hpShown = 3;                    // 收敛后的稳态
      const hit = layAt(X, m, X.monsterHeadTop(m));
      assert.deepStrictEqual(fillsOf(hit), [1, 1, 1, 0],
        '掉一格后画面与满血一模一样 fills=' + JSON.stringify(fillsOf(hit)) +
        ' Boss 的第一击等于没打');
    }],
    ['血条绝不压精灵：底边在缩放后真实头顶之上（七档视口 × 普怪/Boss）', async () => {
      for (const [w, hh] of VIEWPORTS){
        const h = await boot(w, hh);
        const X = h.X;
        for (const boss of [false, true]){
          const m = boss ? asBoss(X) : X.G.monster;
          const lay = layAt(X, m, X.monsterHeadTop(m));
          const head = X.monsterHeadTop(m);
          assert.ok(lay, `${w}x${hh}${boss ? '/Boss' : ''} 出题态没有血条：常见视口必须画得出来`);
          assert.ok(lay.bottom <= head,
            `${w}x${hh}${boss ? '/Boss' : ''} 血条底边 ${lay.bottom.toFixed(1)} 压进真实头顶 ${head.toFixed(1)}`);
          assert.ok(lay.y >= X.L.battleTop,
            `${w}x${hh}${boss ? '/Boss' : ''} 血条顶边 ${lay.y.toFixed(1)} 越进 HUD 带（battleTop ${X.L.battleTop.toFixed(1)}）`);
        }
      }
    }],
    ['可读地板与出屏夹取：高 ≥11、宽 ≥96 或撞屏宽上限、横向永不出屏', async () => {
      for (const [w, hh] of VIEWPORTS){
        const h = await boot(w, hh);
        const X = h.X;
        const m = asBoss(X);
        const lay = layAt(X, m, X.monsterHeadTop(m));
        assert.ok(lay, `${w}x${hh} 算不出血条`);
        assert.ok(lay.h >= 11, `${w}x${hh} 血条只有 ${lay.h.toFixed(1)}px 高：低于可读地板（旧白点是 7.7px 直径）`);
        assert.ok(lay.w >= Math.min(96, w * 0.46) - 0.01,
          `${w}x${hh} 血条宽 ${lay.w.toFixed(1)}px：比怪兽还小，谈不上"不明显"的反面`);
        assert.ok(lay.segs.every(s => s.w >= 4),
          `${w}x${hh} 单格宽 ${Math.min(...lay.segs.map(s => s.w)).toFixed(1)}px：格子细到连不成血条`);
        // 追逐把 m.x 推到极值时，整块仍须在屏内
        for (const dx of [-0.06 * w, 0, 0.06 * w]){
          m.x = X.L.monsterHome.x + dx;
          const l2 = layAt(X, m, X.monsterHeadTop(m));
          assert.ok(l2 && l2.x >= 0 && l2.x + l2.w <= w,
            `${w}x${hh} 偏移 ${dx.toFixed(0)}px 时血条出屏: x=${l2 && l2.x.toFixed(1)} w=${l2 && l2.w.toFixed(1)}`);
        }
      }
    }],
    ['揭示拍与单词卡争位：让位而非遮字，且常见视口仍画得出来', async () => {
      let drawn = 0;
      for (const [w, hh] of VIEWPORTS){
        const h = await boot(w, hh);
        const X = h.X;
        asBoss(X);
        await toRecover(h);
        const card = X.L.listen;
        assert.ok(card, `${w}x${hh} 揭示拍没有发布单词卡几何`);
        const lay = layAt(X, X.G.monster, card.y);
        if (!lay) continue;
        drawn++;
        assert.ok(lay.bottom <= card.y,
          `${w}x${hh} 血条底边 ${lay.bottom.toFixed(1)} 压在单词卡（卡顶 ${card.y.toFixed(1)}）：单词必须是画面里最亮的一块`);
        assert.ok(lay.y >= X.L.battleTop,
          `${w}x${hh} 揭示拍血条越进 HUD 带`);
        assert.ok(lay.x >= 0 && lay.x + lay.w <= w, `${w}x${hh} 揭示拍血条出屏`);
      }
      assert.ok(drawn >= 5, `只有 ${drawn}/${VIEWPORTS.length} 档视口画得出揭示拍血条：让位规则太激进`);
    }],
    ['空槽必须是深井色：浅蓝天空上纯白等于没画', async () => {
      const h = await boot(375, 812);
      const X = h.X;
      const m = X.G.monster;
      m.hp = 1; m.hpShown = 1;                    // 留出两格空槽
      X.render();
      const fills = h.styleLog.filter(s => s.k === 'fillStyle').map(s => (typeof s.v === 'string' ? s.v : ''));
      assert.ok(fills.some(f => f === WELL),
        `画面里没有井色 ${WELL}：空槽仍是 rgba(255,255,255,0.85) 压在浅蓝天空上，孩子读不出掉了几个`);
      const rims = h.styleLog.filter(s => s.k === 'strokeStyle').map(s => (typeof s.v === 'string' ? s.v : ''));
      assert.ok(rims.some(f => /rgba\(255,255,255/.test(f)), '血条没有亮描边：暗氛围层上会整块融进背景');
    }],
    ['揭示拍这一帧真的画出血条：井色与白描边出现在 recover（旧代码这里只有三个白点）', async () => {
      // 上一条用例断的是出题拍，本条钉住 drawBadge 的单词卡分支确实调了绘制。
      // 反证：同一段断言跑在 HEAD 旧代码上是 井色=false 白描边=false，跑在当前代码上两者皆 true。
      const h = await boot(375, 812);
      const X = h.X;
      asBoss(X);
      await toRecover(h);
      const fills = h.styleLog.filter(s => s.k === 'fillStyle').map(s => (typeof s.v === 'string' ? s.v : ''));
      assert.ok(fills.includes(WELL),
        '揭示拍画面里没有井色 ' + WELL + '：血条只挂在出题拍，答对那一刻孩子看不到掉血');
      const rims = h.styleLog.filter(s => s.k === 'strokeStyle').map(s => (typeof s.v === 'string' ? s.v : ''));
      assert.ok(rims.some(f => /rgba\(255,255,255/.test(f)), '揭示拍血条没有亮描边');
    }],
    ['掉血有插值，且纯表现不动 hp/hpMax 与击杀时序', async () => {
      const h = await boot(360, 691);
      const X = h.X;
      const m = asBoss(X);
      const good = X.G.options.find(o => o.correct && o.state === 'idle');
      X.G.cooldown = 0;
      const hpBefore = m.hp;
      X.answer(good);
      let frames = 0;
      while (frames++ < 120 && !(X.G.strike === null && X.G.monster && X.G.monster.hp < hpBefore)){
        X.update(DT, DT); await h.advance(0);
      }
      assert.strictEqual(X.G.monster.hp, hpBefore - 1, '一次答对必须恰好掉一格（killflow 的契约）');
      assert.strictEqual(X.G.monster.hpMax, 4, 'hpMax 被表现层字段污染');
      assert.ok(X.G.monster.hpShown > X.G.monster.hp,
        `hpShown=${X.G.monster.hpShown.toFixed(2)} 没与 hp 分离：掉血仍是瞬时静默，孩子看不出"打中了"`);
      const lay = layAt(X, X.G.monster, X.monsterHeadTop(X.G.monster));
      const draining = lay.segs.filter(s => s.fill > 0 && s.fill < 1);
      assert.strictEqual(draining.length, 1, '正在滑落的那一格必须在段里可见（否则血条没有动画）');
      for (let i = 0; i < 90; i++){ X.update(DT, DT); await h.advance(0); }
      assert.ok(Math.abs(X.G.monster.hpShown - X.G.monster.hp) < 0.02,
        `hpShown 跑了 ${(90*DT).toFixed(2)}s 仍未收敛到 ${X.G.monster.hp}`);
    }],
  ],
};
