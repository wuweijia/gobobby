const assert = require('assert');
const harness = require('./harness');

// 2026-12-14 用户需求：「我希望怪兽在前面跑，奥特曼在后面追，然后答对单词的时候奥特曼发射攻击。」
// 已确认的三条设计决定（AskUserQuestion）：
//   ① 空间模型 = 橡皮筋追逐：怪兽在右带里逃、奥特曼在左带里追，世界滚动，双方永不离开画面。
//   ② 攻击形式 = 固定发射光线：近战（拳/踢/挥手）与「追逐」在语义上冲突，整条分支删除。
//   ③ 答错演出 = 怪兽边跑边回头扔能量弹，**不再回身扑到奥特曼脸上**。
//
// 钉住的契约（都是"改了表现绝不能改玩法"的护栏）：
// A. 橡皮筋有硬边界：|d| ≤ CHASE_MAX×W，奥特曼恒在左带、怪兽恒在右带、间距永远在 [0.24W, 0.66W]
//    之内。5 岁孩子的屏幕里出现"角色跑出画面/两人重叠"= 直接看不懂谁在打谁。
// B. 答对收窄、答错拉开，且双方 x 只由 chase 写（不再有第二处赋值把位置拽回 home）。
// C. 光线必须打中**移动中的**怪兽：strikePoint().x 跟着 monsterShownX()，不是 L.monsterHome.x。
//    这是本次改造最容易悄悄坏掉的地方（六个 monsterHome.x 读取点，漏一个就是"光束打在空气里"）。
// D. 答错的命中时刻仍是 counter.hitAt（0.58s）——Ouch! 语音与掉心心都挂在这一刻；
//    弹的出手时刻是 counter.windup（0.34s），且起点按出手那一刻的怪兽手位重取。
// E. 揭示拍（recover）里双方必须站定：0.4s 内 d 归零，否则中文/英文气泡与怪兽错位。
// F. 世界滚动只在战斗态发生；选关/通关页静止（不滚动=不动的"相册"语义，和推进段区分开）。
// G. 追得开：普通关与 Boss 关（体型 ×1.25）都必须留出一条看得见的空气带，拉到两端也不出屏。
const DT = 1/60;
const VIEWPORTS = [[360,691],[320,568],[375,812],[768,1024],[1024,768],[900,300]];

function boot(w, hh){
  const h = harness.load();
  h.sandbox.window.innerWidth = w; h.sandbox.window.innerHeight = hh;
  h.X.resize();
  h.X.Store.data = {}; h.X.Store.settings = {};
  h.X.G.hp = h.X.G.maxHp; h.X.G.soundOn = false;
  harness.seedSeen(h.X, h.X.ALL_WORDS);
  return h;
}

// 六档视口的边界巡检：每一帧都问一次双方 x，越界即抛（把帧号和状态一起报出来才好定位）。
function scanBounds(h, W, run, tag){
  const X = h.X;
  let frames = 0;
  while (frames++ < run){
    X.update(DT, DT);
    if (!['play','recover','counter'].includes(X.G.state)) continue;
    const d = X.G.chase.d, mx = X.monsterShownX(), hx = X.heroShownX();
    assert.ok(Number.isFinite(d) && Number.isFinite(mx) && Number.isFinite(hx),
      `${tag} 第 ${frames} 帧出现 NaN（d=${d}, monster=${mx}, hero=${hx}）`);
    assert.ok(Math.abs(d) <= X.CHASE_MAX * W + 0.5,
      `${tag} 第 ${frames} 帧橡皮筋超出最大拉伸：d=${d.toFixed(1)} > ${(X.CHASE_MAX*W).toFixed(1)}`);
    assert.ok(hx >= 4 && hx <= W * 0.45, `${tag} 第 ${frames} 帧奥特曼跑出左带：x=${hx.toFixed(1)} / W=${W}`);
    assert.ok(mx >= W * 0.48 && mx <= W - 4, `${tag} 第 ${frames} 帧怪兽跑出右带：x=${mx.toFixed(1)} / W=${W}`);
    const gap = mx - hx;
    assert.ok(gap >= W * 0.24 && gap <= W * 0.66,
      `${tag} 第 ${frames} 帧间距 ${gap.toFixed(1)} 不在 [${(W*0.24).toFixed(0)}, ${(W*0.66).toFixed(0)}]`);
  }
  return frames;
}

// 连打 n 题：只在 state==='play' 且冷却归零时点击（answer 在冷却里直接 return，
// 夹具不等冷却就会静默空转整轮）。被打死/通关时把关卡续上，保证跑满 n 题。
function answerMany(h, n, pickRight){
  const X = h.X;
  let done = 0, guard = 0;
  while (done < n && guard++ < 30000){
    if (X.G.state === 'play' && X.G.cooldown <= 0){
      const opt = X.G.options.find(pickRight ? o => o.correct : o => !o.correct);
      if (opt){ X.answer(opt); done++; }
    }
    if (X.G.state === 'clear'){ X.startSelectedLevel(0); }
    X.update(DT, DT);
  }
  assert.strictEqual(done, n, `只答了 ${done}/${n} 题，夹具卡住了`);
  return X;
}

module.exports = {
  name: 'chase',
  cases: [
    ['橡皮筋追逐：六档视口连打 20 题，双方永不离屏、间距恒在带内', () => {
      for (const [w, hh] of VIEWPORTS){
        const h = boot(w, hh);
        assert.ok(h.X.G.chase, 'G.chase 不存在：橡皮筋追逐还没有实现');
        assert.strictEqual(typeof h.X.monsterShownX, 'function', 'monsterShownX 未导出：六个怪兽位置读取点还没有收口');
        assert.strictEqual(typeof h.X.heroShownX, 'function', 'heroShownX 未导出：奥特曼位置还没有收口');
        assert.strictEqual(typeof h.X.CHASE_MAX, 'number', 'CHASE_MAX 未导出：橡皮筋的最大拉伸没有可断言的真源');
        h.X.startSelectedLevel(0);
        for (let i = 0; i < 400 && h.X.G.state !== 'play'; i++) h.X.update(DT, DT);
        answerMany(h, 20, true);
        scanBounds(h, w, 600, `${w}x${hh}`);
      }
    }],
    ['答对立刻收窄间距，答错立刻拉开，且都留在边界内', () => {
      const h = boot(375, 812); const X = h.X;
      X.startSelectedLevel(0);
      for (let i = 0; i < 400 && X.G.state !== 'play'; i++) X.update(DT, DT);
      for (let i = 0; i < 200 && X.G.cooldown > 0; i++) X.update(DT, DT);

      const d0 = X.G.chase.d;
      X.answer(X.G.options.find(o => o.correct));
      for (let i = 0; i < 6; i++) X.update(DT, DT);
      assert.ok(X.G.chase.d < d0 - 1, `答对后间距应收窄：d 从 ${d0.toFixed(2)} 变成 ${X.G.chase.d.toFixed(2)}`);

      for (let i = 0; i < 400 && X.G.state !== 'play'; i++) X.update(DT, DT);
      for (let i = 0; i < 200 && X.G.cooldown > 0; i++) X.update(DT, DT);
      const d1 = X.G.chase.d;
      X.answer(X.G.options.find(o => !o.correct));
      for (let i = 0; i < 12; i++) X.update(DT, DT);
      assert.ok(X.G.chase.d > d1 + 1, `答错后间距应拉开：d 从 ${d1.toFixed(2)} 变成 ${X.G.chase.d.toFixed(2)}`);
    }],
    ['攻击固定为光线：20 题的 G.attack 与 G.strike.kind 全是 beam，出手姿势是 fire', () => {
      const h = boot(360, 691); const X = h.X;
      X.startSelectedLevel(0);
      for (let i = 0; i < 400 && X.G.state !== 'play'; i++) X.update(DT, DT);
      const seen = [];
      let done = 0, guard = 0;
      while (seen.length < 20 && guard++ < 30000){
        if (X.G.state === 'play' && X.G.cooldown <= 0){
          const opt = X.G.options.find(o => o.correct);
          if (opt){ X.answer(opt); done++; }
        }
        if (X.G.strike && !seen.some(s => s.n === done)) seen.push({ n: done, kind: X.G.strike.kind, pose: X.G.ultra.pose });
        if (X.G.state === 'clear') X.startSelectedLevel(0);
        X.update(DT, DT);
      }
      assert.strictEqual(done, 20, `只答了 ${done}/20 题`);
      assert.strictEqual(seen.length, 20, '有题目没有产生光束');
      for (const s of seen){
        assert.strictEqual(s.kind, 'beam', `第 ${s.n} 题的攻击类型是 ${s.kind}：近战分支应随追逐一起删除`);
        assert.strictEqual(s.pose, 'fire', `第 ${s.n} 题出手姿势是 ${s.pose}：追逐中只能举臂发射`);
      }
      assert.strictEqual(X.G.attack, 'beam');
    }],
    ['光束命中点跟随移动中的怪兽，不是钉在出生点', () => {
      const h = boot(360, 691); const X = h.X;
      X.startSelectedLevel(0);
      for (let i = 0; i < 400 && X.G.state !== 'play'; i++) X.update(DT, DT);
      for (let i = 0; i < 200 && X.G.cooldown > 0; i++) X.update(DT, DT);
      X.answer(X.G.options.find(o => o.correct));
      for (let i = 0; i < 4; i++) X.update(DT, DT);   // 拉开到明显非零的 d
      assert.ok(Math.abs(X.G.chase.d) > 1, `夹具没能让怪兽离开 home（d=${X.G.chase.d}）`);
      const p = X.strikePoint();
      assert.ok(Math.abs(p.x - X.monsterShownX()) <= X.L.monsterR * 0.5,
        `命中点 ${p.x.toFixed(1)} 偏离怪兽 ${X.monsterShownX().toFixed(1)} 超过半身位`);
      assert.ok(p.x !== X.L.monsterHome.x, '命中点仍等于 home：说明还指着出生点打空气');
    }],
    ['答错不回身扑脸：怪兽边跑边回头扔能量弹，命中时刻仍是 hitAt', () => {
      const h = boot(375, 812); const X = h.X;
      X.startSelectedLevel(0);
      for (let i = 0; i < 400 && X.G.state !== 'play'; i++) X.update(DT, DT);
      for (let i = 0; i < 200 && X.G.cooldown > 0; i++) X.update(DT, DT);
      X.answer(X.G.options.find(o => !o.correct));
      for (let i = 0; i < 200 && X.G.state !== 'counter'; i++) X.update(DT, DT);
      assert.strictEqual(X.G.state, 'counter', '答错应进入反击拍');
      assert.ok(X.G.counterShot, '缺少能量弹（G.counterShot）：答错演出还没改成回掷');
      assert.ok(Math.abs(X.G.counterShot.hitAt - X.G.counter.hitAt) < 1e-9,
        `能量弹命中时刻 ${X.G.counterShot.hitAt} 必须与 counter.hitAt ${X.G.counter.hitAt} 同源（语音契约挂在这一刻）`);
      assert.ok(X.G.counterShot.x1 >= X.heroShownX() - 1 && X.G.counterShot.x1 <= X.G.monster.x,
        `能量弹落点 ${X.G.counterShot.x1} 不在奥特曼与怪兽之间`);
      // 出手时刻：弹必须在怪兽真正回过头（windup 结束）那一刻才出现，且起点按**当时**的手位重取。
      // 浏览器取证（360×720）实测旧写法在 t=0 就快照：橡皮筋还没把怪兽送出去，弹已经凭空
      // 亮在它身后 60px 的空气里——「回头扔」读成了「地上自己发光」。
      assert.ok(Math.abs(X.G.counterShot.releaseAt - X.G.counter.windup) < 1e-9,
        `能量弹出手时刻 ${X.G.counterShot.releaseAt} 应与回身预备 ${X.G.counter.windup} 对齐`);
      assert.notStrictEqual(X.G.counterShot.released, true, '反击一开始弹就已经出手：预备拍白做了');
      // 双方不得重叠：反击全程"被展示出来的怪兽"至少隔 0.22W 才投弹
      const c = X.G.counter; let frames = 0; let hits = 0; let hitT = NaN; let released = false;
      while (frames++ < 400 && X.G.state === 'counter'){
        const shown = X.G.counterShownX == null ? X.G.monster.x : X.G.counterShownX;
        assert.ok(shown - X.heroShownX() >= 375 * 0.22,
          `反击第 ${frames} 帧怪兽贴到脸上了：间距 ${(shown - X.heroShownX()).toFixed(1)}px`);
        if (c && c.didHit && !hits){ hits = 1; hitT = c.t; }
        X.update(DT, DT);
        if (!released && X.G.counterShot && c.t >= X.G.counter.windup + 1e-6){
          released = true;
          const hand = X.G.monster.x - X.L.monsterR * 0.45;
          assert.ok(Math.abs(X.G.counterShot.x0 - hand) <= 1,
            `windup 结束时弹的起点没跟上手位：${X.G.counterShot.x0.toFixed(1)} vs ${hand.toFixed(1)}——弹会从空气里飞出来`);
        }
      }
      assert.ok(released, '反击全程没有「出手」这一刻（弹从 t=0 就在飞）');
      assert.ok(hits, '反击拍里从未命中');
      assert.ok(Math.abs(hitT - 0.58) < 0.05, `命中时刻 ${hitT.toFixed(3)}s 偏离 0.58s（Ouch! 语音对不上）`);
      assert.strictEqual(X.G.counterShot, null, '反击结束后能量弹未清理');
    }],
    ['揭示拍站定：进入 recover 后 0.4s 内橡皮筋归零，双方不再漂移', () => {
      const h = boot(360, 691); const X = h.X;
      X.startSelectedLevel(0);
      for (let i = 0; i < 400 && X.G.state !== 'play'; i++) X.update(DT, DT);
      for (let i = 0; i < 200 && X.G.cooldown > 0; i++) X.update(DT, DT);
      X.answer(X.G.options.find(o => o.correct));
      for (let i = 0; i < 6; i++) X.update(DT, DT);
      assert.ok(Math.abs(X.G.chase.d) > 1, '夹具未拉开橡皮筋');
      for (let i = 0; i < 400 && X.G.state !== 'recover'; i++) X.update(DT, DT);
      assert.strictEqual(X.G.state, 'recover', '未进入揭示拍');
      for (let i = 0; i < 24; i++) X.update(DT, DT);            // 0.4s
      assert.ok(Math.abs(X.G.chase.d) <= 1, `0.4s 后 d 仍有 ${X.G.chase.d.toFixed(2)}px：揭示气泡会与怪兽错位`);
      const mx = X.monsterShownX(), hx = X.heroShownX();
      for (let i = 0; i < 60; i++) X.update(DT, DT);
      assert.strictEqual(X.monsterShownX(), mx, '揭示拍里怪兽还在滑');
      assert.strictEqual(X.heroShownX(), hx, '揭示拍里奥特曼还在滑');
    }],
    ['世界只在战斗态滚动；选关/通关页静止，推进段更快', () => {
      const h = boot(375, 812); const X = h.X;
      // 选关页：静止
      X.G.state = 'select';
      const w0 = X.G.worldX;
      for (let i = 0; i < 120; i++) X.update(DT, DT);
      assert.strictEqual(X.G.worldX, w0, '选关页世界在滚动：静态相册语义被破坏');

      // 战斗作答态：滚动，且慢于推进段
      X.startSelectedLevel(0);
      for (let i = 0; i < 400 && X.G.state !== 'play'; i++) X.update(DT, DT);
      const w1 = X.G.worldX;
      for (let i = 0; i < 60; i++) X.update(DT, DT);
      const battle = X.G.worldX - w1;
      assert.ok(battle > 0, '战斗态世界没有滚动，追逐就没有"跑起来"的参照');
      assert.ok(battle < 375 * 0.9, `战斗滚动过快（${battle.toFixed(1)}px/s），卡片会糊`);

      X.startAdvance();
      const w2 = X.G.worldX;
      for (let i = 0; i < 30; i++) X.update(DT, DT);
      assert.ok(X.G.worldX - w2 > battle, '推进段应当比常规战斗跑得更快');

      // 通关页：静止
      const h2 = boot(375, 812); const Y = h2.X;
      Y.G.soundOn = false;
      const pool = [...new Map(Y.ALL_WORDS.filter(Y.wordUsable).map(w => [w.w, w])).values()];
      Y.G.levelWords = pool.slice(0, 6); Y.G.levelIdx = 0;
      Y.showClear();
      const v0 = Y.G.worldX;
      for (let i = 0; i < 120; i++) Y.update(DT, DT);
      assert.strictEqual(Y.G.worldX, v0, '通关页世界在滚动');
    }],
    ['追得开：六档视口含 Boss 体型，精灵之间必须有看得见的空气带，扑到最紧也不重叠', () => {
      // 浏览器取证（360×720 截图）暴露的问题：旧几何把怪兽画到 0.67W 宽、奥特曼 0.40W 宽，
      // 两个精灵盒**重叠 23px**——画面读起来是贴身互殴，不是「前面跑后面追」，
      // 而橡皮筋再怎么拉也拉不出一条看得见的缝。追逐要成立，先得把空气买回来。
      // 判据走 chaseFit() 纯几何（rectLog 看不见精灵盒），四条都是"画得下才算追"：
      //   air   静止空气带 ≥ 0.08W（360 宽 ≈ 29px，一眼能看出中间是空的）
      //   tight 答对扑到最紧仍 ≥ 0.03W（光线得有距离可飞，不能又变成一拳）
      //   monsterEdge / heroEdge 拉到最远时精灵盒仍在屏幕里（逃不出画面，也退不出画面）
      for (const [w, hh] of VIEWPORTS){
        const h = boot(w, hh); const X = h.X;
        assert.strictEqual(typeof X.chaseFit, 'function',
          `${w}x${hh} chaseFit 未导出：追逐的空气带判据还没有真源`);
        // 必须进到战斗态再量：标题页有独立的怪兽锚点（0.75W），拿它当战斗带判据是自欺欺人。
        X.startSelectedLevel(0);
        for (let i = 0; i < 400 && X.G.state !== 'play'; i++) X.update(DT, DT);
        assert.strictEqual(X.G.state, 'play', `${w}x${hh} 夹具没有进入作答态`);
        const f = X.chaseFit();
        const check = (tag, g) => {
          assert.ok(g.air >= w * 0.08,
            `${w}x${hh}${tag} 静止空气带只有 ${g.air.toFixed(1)}px（需 ≥ ${(w * 0.08).toFixed(1)}）：两个精灵重叠，读出来是互殴不是追逐`);
          assert.ok(g.tight >= w * 0.03,
            `${w}x${hh}${tag} 扑到最紧只剩 ${g.tight.toFixed(1)}px（需 ≥ ${(w * 0.03).toFixed(1)}）：答对时奥特曼撞进怪兽身上，光线没有飞行的距离`);
          assert.ok(g.monsterEdge <= w,
            `${w}x${hh}${tag} 怪兽逃到最远时精灵盒右缘在 ${g.monsterEdge.toFixed(1)}，已经出了屏幕`);
          assert.ok(g.heroEdge >= 0,
            `${w}x${hh}${tag} 奥特曼退到最远时精灵盒左缘在 ${g.heroEdge.toFixed(1)}，已经出了屏幕`);
        };
        check('', f);
        // Boss 关怪兽大 25%（玩法契约，不能动）。判据必须跟着体型走，且布局要提前把这份宽度
        // 从宽度带里扣掉——否则第 3 只怪兽就又是贴身互殴，空气带只在普通关成立。
        assert.strictEqual(typeof X.BOSS_SCALE, 'number', 'BOSS_SCALE 未导出：Boss 体型倍率没有可断言的真源');
        X.G.monster.scale = X.BOSS_SCALE;
        const fb = X.chaseFit();
        assert.ok(Math.abs(fb.monsterW - f.monsterW * X.BOSS_SCALE) < 1e-6,
          `chaseFit 没跟着体型缩放（${f.monsterW.toFixed(1)} → ${fb.monsterW.toFixed(1)}）：Boss 关的空气带是假账`);
        check('（Boss 体型）', fb);
        X.G.monster.scale = 1;
      }
    }],
  ],
};
