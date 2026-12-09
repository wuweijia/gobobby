// Task 7：cheer / clear / remedy 的被动重听 → mode='mini' 主动检索（spec 4.4）。
// 用例 1/2 是对 Task 3/4 内核（record advance:false、roundResult 的 mini damage/next）的回归锁，
// 按 brief 预期直接通过（sanctioned deviation from red-first）；3~11 覆盖本次新增的
// miniTap/miniNext/miniTick 与三页接入、HP/战斗态隔离、退出路径、帧计时兜底与渲染 smoke。
// 12~17 是 fix round 1（RULING T7-7）新增：兜底展示拍内的点击不得误判、判定集外的卡片点击只重听、
// 三页判定集 ≤3 词（显示集不变）、cheer 收页必须停满 endT、drawHud 贴纸星步长的布局探针。
const assert = require('assert');
const harness = require('./harness');

// 从关卡词库取 n 个去重可用词（mini 的词来自结算页，不受关卡限制）
function miniWords(X, n){
  const pool = X.LEVELS.flatMap(l => l.groups.flatMap(g => X.BANK[g] || []));
  const uniq = [...new Map(pool.filter(X.wordUsable).map(w => [w.w, w])).values()];
  return uniq.slice(0, n);
}
// 种成"已看过、已到期、stage 1"：便于同时断言 ok/seen/due 变化与 stage 不变
function seedSeen(X, getNow, ws){
  ws.forEach(w => { X.Store.data[w.w] = { seen:1, ok:1, streak:0, stage:1, due: getNow() - 1000 }; });
}
// 与 index.html 里 Pron 的音频文件名同源：audio/us/<slug>.mp3?<QS>
const slug = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const heardSlugs = (log) => log.map(s => { const m = /\/([^/]+)\.mp3/.exec(s); return m ? m[1] : s; });

module.exports = {
  name: 'mini',
  cases: [
    ['mini 答对写 record 但 stage 不推进（内核回归锁）', () => {
      const { X } = harness.load(); X.Store.data = {};
      X.Store.record('apple', true, { advance:false });
      const e = X.Store.data.apple;
      assert.strictEqual(e.stage, 0); assert.strictEqual(e.ok, 1);
    }],
    ['mini round 答错 damage=0、next.advance=false（内核回归锁）', () => {
      const { X } = harness.load(); X.Store.data = {};
      const r = X.makeRound({ words:[{w:'apple'}], mode:'mini' });
      const res = X.roundResult(r, { word:{w:'apple'} }, false);
      assert.strictEqual(res.damage, 0); assert.strictEqual(res.next.advance, false);
      assert.strictEqual(r.idx, 0);
    }],

    ['miniTap 点对：内核记 stats + 顺延 due，但 stage 不刷、HP 与战斗态零污染', () => {
      const { X, getNow } = harness.load();
      X.Store.data = {};
      X.G.soundOn = false;                       // 关掉音频：兜底计时用显式 dt 驱动（不依赖 isBusy）
      const ws = miniWords(X, 3); seedSeen(X, getNow, ws);
      X.G.hp = 2; X.G.combo = 4; X.G.qWrong = 1; X.G.stats = {};
      X.G.round = X.makeRound({ words: ws, mode:'battle' });
      X.G.lastWordsRef = ws;
      X.startCheer(2);
      const c = X.G.cheer, qz = c.quiz;
      assert.ok(qz, 'cheer 结算页应挂上 mini quiz');
      assert.strictEqual(qz.round.mode, 'mini');
      assert.strictEqual(qz.cur, ws[0], '首个待答词');
      assert.ok(X.Store.data[ws[0].w].due <= getNow(), '种子词应处于到期状态');

      X.miniTap(c, ws[0]);
      assert.strictEqual(qz.resolved[ws[0].w], 'ok', '点对记为已解决');
      assert.strictEqual(qz.answered, 1);
      assert.strictEqual(qz.cur, ws[1], '点对后推进到下一个未解决词');
      const st = qz.round.stats[ws[0].w];
      assert.ok(st && st.ok === 1 && st.total === 1, '逐词统计走内核');
      const e = X.Store.data[ws[0].w];
      assert.strictEqual(e.stage, 1, 'advance:false 不刷熟练度');
      assert.strictEqual(e.ok, 2, '答对仍记 ok');
      assert.ok(e.due > getNow(), 'due 按 SRS 顺延');
      // 不写 HP、不污染战斗：G.stats / G.round / combo / qWrong 全部原封不动
      assert.strictEqual(X.G.hp, 2, 'mini 不写 HP');
      assert.strictEqual(X.G.combo, 4, 'mini 不动连击');
      assert.strictEqual(X.G.qWrong, 1, 'mini 不动本题错题数');
      assert.deepStrictEqual(X.G.stats, {}, 'mini 统计不并进本局战斗统计');
      assert.strictEqual(X.G.round.idx, 0, '战斗内核进度不被 mini 作答推进');
      assert.strictEqual(X.G.round.stats[ws[0].w], undefined, '战斗内核统计不混入 mini');
    }],

    ['miniTap 点错：不 retire 任何词、游标不动、正确卡金边、重给兜底时间', () => {
      const { X, getNow } = harness.load();
      X.Store.data = {}; X.G.soundOn = false;
      const ws = miniWords(X, 3); seedSeen(X, getNow, ws);
      X.G.hp = 1; X.G.lastWordsRef = ws;
      X.startCheer(2);
      const c = X.G.cheer, qz = c.quiz;
      X.miniTick(c, 3.5);                        // 先累计一点兜底时间，验证点错会重置
      X.miniTap(c, ws[2]);                       // 误点干扰卡（不是当前待答词）
      assert.strictEqual(qz.resolved[ws[2].w], undefined, '点错不得把被点的干扰卡标记为已解决');
      assert.strictEqual(qz.resolved[ws[0].w], undefined, '被问的词必须仍然待答');
      assert.strictEqual(qz.cur, ws[0], '游标不动：点错绝不能跳过这次检索练习');
      assert.strictEqual(qz.hint, ws[0].w, '正确卡进入金边提示');
      assert.strictEqual(qz.hintT, 0, '点错只给提示，不进兜底展示拍');
      assert.strictEqual(qz.timeout, 0, '点错后重新给满 6s，不构成时间压力');
      assert.strictEqual(qz.answered, 0);
      assert.ok(!qz.done, '点错绝不能结束 mini');
      const st = qz.round.stats[ws[0].w];
      assert.ok(st && st.total === 1 && st.ok === 0, '误点按当前词记一次错题');
      const e = X.Store.data[ws[0].w];
      assert.strictEqual(e.stage, 1, '点错不降级（不惩罚）');
      assert.strictEqual(e.ok, 1, '点错不记 ok');
      assert.strictEqual(e.seen, 2, '点错只累计 seen');
      assert.strictEqual(X.Store.data[ws[2].w].seen, 1, '误点的干扰卡不该被记 SRS');
      assert.strictEqual(X.G.hp, 1, '点错不掉命');
      assert.notStrictEqual(X.G.state, 'remedy', '点错不进补救');
      assert.notStrictEqual(X.G.state, 'gameover', '点错不进失败');
      // 之后仍能把当前词点对
      X.miniTap(c, ws[0]);
      assert.strictEqual(qz.resolved[ws[0].w], 'ok');
      assert.strictEqual(qz.cur, ws[1]);
      assert.strictEqual(qz.hint, null, '推进游标后清掉金边提示');
    }],

    ['miniTick 6s 兜底：先高亮正确卡再跳过，且不记 correct', () => {
      const { X, getNow } = harness.load();
      X.Store.data = {}; X.G.soundOn = false;
      const ws = miniWords(X, 3); seedSeen(X, getNow, ws);
      X.G.lastWordsRef = ws; X.G.hp = 2;
      X.startCheer(2);
      const c = X.G.cheer, qz = c.quiz;
      X.miniTick(c, 5.9);
      assert.strictEqual(qz.resolved[ws[0].w], undefined, '未到 6s 不该跳过');
      assert.strictEqual(qz.cur, ws[0]);
      X.miniTick(c, 0.2);
      assert.strictEqual(qz.resolved[ws[0].w], 'skip', '6s 无操作 → 兜底跳过');
      assert.strictEqual(qz.hint, ws[0].w, '兜底必须自动高亮正确卡');
      assert.ok(qz.hintT > 0, '兜底有展示拍，不能一帧静默跳过');
      assert.strictEqual(qz.cur, ws[0], '展示拍结束前游标不动');
      assert.strictEqual(qz.answered, 1);
      const e = X.Store.data[ws[0].w];
      assert.strictEqual(e.ok, 1, '超时兜底不记 correct');
      assert.strictEqual(e.seen, 1, '兜底不是一次作答，也不记 wrong');
      assert.strictEqual(e.stage, 1, '兜底不改熟练度');
      assert.strictEqual(qz.round.stats[ws[0].w], undefined, '兜底不进内核逐词统计');
      assert.strictEqual(X.G.hp, 2, '兜底不写 HP');
      for (let i = 0; i < 20 && qz.hintT > 0; i++) X.miniTick(c, 0.1);   // 展示拍恰好走完
      assert.strictEqual(qz.hintT, 0, '展示拍走完');
      assert.strictEqual(qz.cur, ws[1], '展示拍结束后推进到下一个词');
      assert.strictEqual(qz.hint, null);
      assert.strictEqual(qz.timeout, 0, '每词重新计 6s');
      X.miniTick(c, 5.9);
      assert.strictEqual(qz.resolved[ws[1].w], undefined, '下一个词的 6s 需重新累计');
      assert.ok(!qz.done);
    }],

    ['cheer 接入：答完自动前进、全程不掉血；完全不动手也会被 mini 逐词兜底送走', () => {
      const { X, getNow } = harness.load();
      X.Store.data = {}; X.G.soundOn = false;
      const ws = miniWords(X, 3); seedSeen(X, getNow, ws);
      X.G.hp = 3; X.G.maxHp = 3; X.G.lastWordsRef = ws;
      X.startCheer(2);
      const c = X.G.cheer, qz = c.quiz;
      for (let i = 0; i < 5 && qz.cur; i++) X.miniTap(c, qz.cur);
      assert.strictEqual(qz.done, true, '三个词全部点对');
      assert.strictEqual(qz.answered, 3);
      assert.strictEqual(c.spoken, 3, '朗读计数与已解决词数同步（endT 兜底读它）');
      // RULING T7-7 之后的收页节奏：答完也要停满 endT（4.2s）才前进，所以留够帧数（7s）
      for (let i = 0; i < 140 && X.G.state === 'cheer'; i++) X.update(0.05, 0.05);
      assert.notStrictEqual(X.G.state, 'cheer', 'mini 答完后庆祝页应自动前进');
      assert.strictEqual(X.G.state, 'advance');
      assert.strictEqual(X.G.cheer, null);
      assert.strictEqual(X.G.cheerRects.length, 0);
      assert.strictEqual(X.G.hp, 3, 'cheer 全程不掉血');

      // 空词表也不卡：quiz 直接 done，页面按兜底前进
      const h2 = harness.load(); h2.X.G.soundOn = false;
      h2.X.G.lastWordsRef = []; h2.X.startCheer(1);
      assert.strictEqual(h2.X.G.cheer.quiz.done, true, '无词时 mini 轮应为空且已完成');
      for (let i = 0; i < 40 && h2.X.G.state === 'cheer'; i++) h2.X.update(0.05, 0.05);
      assert.notStrictEqual(h2.X.G.state, 'cheer', '零词庆祝页不得卡住');

      // 一个都不点：mini 自己的「6s 无操作 → 1.5s 高亮 → 下一词」兜底逐词推进，
      // 三个词全部走完才收页（被动节奏 3×(6+1.5)+0.9 ≈ 23.4s），绝不把孩子留在庆祝页。
      const h3 = harness.load(); h3.X.G.soundOn = false;
      const ws3 = miniWords(h3.X, 3);
      h3.X.Store.data = {}; seedSeen(h3.X, h3.getNow, ws3);
      h3.X.G.hp = 2; h3.X.G.lastWordsRef = ws3;
      h3.X.startCheer(3);
      const c3 = h3.X.G.cheer;
      for (let i = 0; i < 100; i++) h3.X.update(0.05, 0.05);     // 5s：已过 endT(4.2s)，第一个词还在等点击
      assert.strictEqual(h3.X.G.state, 'cheer', 'mini 进行中不被固定时长提前收页，否则复习词永远等不到点击');
      assert.strictEqual(c3.quiz.resolved[ws3[0].w], undefined, '6s 未到，第一个词还不该被兜底');
      for (let i = 0; i < 900 && h3.X.G.state === 'cheer'; i++) h3.X.update(0.05, 0.05);
      assert.notStrictEqual(h3.X.G.state, 'cheer', '无操作时庆祝页必须自动前进');
      assert.strictEqual(c3.spoken, 3, '三个词必须全部走完（被动兜底不是提前切页）');
      assert.strictEqual(h3.X.G.hp, 2, '被动兜底同样不掉血');
    }],

    // 用户试玩反馈（Chromium 实测两次）：打完怪兽后庆祝页三个单词只复读了一两个。
    // 根因是 case 'cheer' 的 `c.t >= c.endT + 6` 硬断（3 词 endT=4.2s → 10.2s）：
    // 被动节奏是「播一词 → 6s 无操作 → 1.5s 高亮 → 下一词」，3 个词要 22s+，10.2s 就把后面的词掐掉
    // （实测第 1、2 词读完，第 3 词永不出声）。硬断必须只在 mini 真正停摆时生效。
    ['cheer 被动停留：三个词必须全部读出，且读完仍会自动前进（绝不卡住）', async () => {
      const h = harness.load(); const { X } = h;
      X.Store.data = {};
      const ws = miniWords(X, 3); seedSeen(X, h.getNow, ws);
      X.G.hp = X.G.maxHp; X.G.lastWordsRef = ws;
      X.startCheer(3);
      h.audioLog.length = 0;            // startMini 会为判定集预取音频，那不是"读给孩子听"，必须排除
      const seen = new Set();
      for (let i = 0; i < 1400 && X.G.state === 'cheer'; i++){
        X.update(0.05, 0.05);
        await h.advance(50);          // 冲刷微任务 + 音频桩 onended：Pron 的 enqueue 走 Promise 链
        heardSlugs(h.audioLog).forEach(s => seen.add(s));
      }
      ws.forEach(w => assert.ok(seen.has(slug(w.w)),
        '被动停留也必须读出 ' + w.w + '，实际只读到 [' + [...seen].join(',') + ']'));
      assert.notStrictEqual(X.G.state, 'cheer', '三个词读完必须自动前进（绝不卡住）');
    }],

    ['clear 接入：mini 不挡退出按钮、不自动跳转、答对走内核', () => {
      const { X, getNow } = harness.load();
      X.Store.data = {}; X.G.soundOn = false;
      const ws = miniWords(X, 3); seedSeen(X, getNow, ws);
      X.G.levelWords = ws.slice(); X.G.hp = X.G.maxHp; X.G.levelIdx = 0;
      X.showClear();
      const v = X.G.clear, qz = v.quiz;
      assert.strictEqual(qz.round.mode, 'mini');
      assert.strictEqual(qz.cur, ws[0]);
      X.miniTick(v, 2);                          // 未到兜底，不应自动推进
      assert.strictEqual(qz.cur, ws[0]);
      X.miniTap(v, ws[0]);
      assert.strictEqual(qz.resolved[ws[0].w], 'ok');
      assert.strictEqual(X.Store.data[ws[0].w].stage, 1, '通关页 mini 也不刷级');
      assert.strictEqual(X.G.state, 'clear', '通关页不自动跳转（保持现状）');
      assert.strictEqual(X.G.hp, X.G.maxHp, 'clear 全程不写 HP');
      for (let i = 0; i < 30; i++) X.update(0.05, 0.05);   // 1.5s：让卡片出场（出场才写命中矩形），且未到 6s 兜底
      assert.strictEqual(qz.cur, ws[1], 'clear 页 1.5s 内不该被兜底推进');
      X.render();                                // 命中矩形由绘制写入
      assert.ok(X.G.clearRects.next && X.G.clearRects.levels, '通关页两个出口都要有矩形');
      assert.ok(Array.isArray(X.G.clearRects.words) && X.G.clearRects.words.length === 3);
      const nx = X.G.clearRects.next;
      X.onPointer(nx.x + nx.w/2, nx.y + nx.h/2); // 没答完也必须能走
      assert.notStrictEqual(X.G.state, 'clear', 'NEXT LEVEL 不得被未答完的 mini 挡住');
      assert.strictEqual(X.G.hp, X.G.maxHp);

      // LEVELS 出口同样可用
      const h2 = harness.load(); h2.X.G.soundOn = false;
      const ws2 = miniWords(h2.X, 2); seedSeen(h2.X, h2.getNow, ws2);
      h2.X.G.levelWords = ws2.slice(); h2.X.showClear(); h2.X.render();
      const lb = h2.X.G.clearRects.levels;
      h2.X.onPointer(lb.x + lb.w/2, lb.y + lb.h/2);
      assert.strictEqual(h2.X.G.state, 'select');
      assert.strictEqual(h2.X.G.clear, null, '退出通关页要清掉 mini 会话');
    }],

    ['remedy 接入：保底可 CONTINUE 退出、不回血也不扣血、答错不循环进补救', () => {
      const { X, getNow } = harness.load();
      X.Store.data = {}; X.G.soundOn = false;
      const ws = miniWords(X, 2); seedSeen(X, getNow, ws);
      X.G.round = null; X.G.stats = {};
      X.G.stats[ws[0].w] = { word: ws[0], ok: 0, total: 1 };
      X.G.stats[ws[1].w] = { word: ws[1], ok: 0, total: 1 };
      X.G.hp = 0; X.G.state = 'play';
      X.beginRemedy();
      assert.strictEqual(X.G.state, 'remedy');
      const r = X.G.remedy, qz = r.quiz;
      assert.ok(qz, '补救页应挂上 mini quiz');
      // 注意：sandbox 数组 map 出来是 vm realm 的 Array，只能比字符串（deepStrictEqual 会因原型不同而失败）
      assert.strictEqual(qz.round.words.map(w => w.w).join(','), ws.map(w => w.w).join(','),
        'mini 考的就是本局错词');
      X.miniTick(r, 7);                          // 第一个词超时兜底
      assert.strictEqual(qz.resolved[ws[0].w], 'skip');
      assert.strictEqual(X.Store.data[ws[0].w].ok, 1, '补救兜底也不记 correct');
      for (let i = 0; i < 10; i++) X.miniTick(r, 0.2);
      X.miniTap(r, qz.cur);
      assert.strictEqual(qz.resolved[ws[1].w], 'ok');
      assert.strictEqual(X.G.hp, 0, 'remedy 里的 mini 既不扣血也不回血');
      for (let i = 0; i < 20; i++) X.update(0.05, 0.05);   // 过 0.6s 命中门槛
      assert.strictEqual(X.G.state, 'remedy', '答完也不自动离开补救页');
      X.render();
      assert.ok(X.G.remedyBtn, 'CONTINUE 按钮矩形应在');
      const b = X.G.remedyBtn;
      X.onPointer(b.x + b.w/2, b.y + b.h/2);     // 保底可退出（这里已答完）
      assert.strictEqual(X.G.state, 'play');
      assert.strictEqual(X.G.hp, X.G.maxHp, 'CONTINUE 才回满命');
      assert.strictEqual(X.G.remedy, null);

      // 中途退出：一题不答也能 CONTINUE
      const h2 = harness.load(); h2.X.G.soundOn = false;
      const w2 = miniWords(h2.X, 2); seedSeen(h2.X, h2.getNow, w2);
      h2.X.G.round = null; h2.X.G.stats = {};
      h2.X.G.stats[w2[0].w] = { word: w2[0], ok: 0, total: 1 };
      h2.X.G.hp = 0; h2.X.G.state = 'play';
      h2.X.beginRemedy();
      for (let i = 0; i < 20; i++) h2.X.update(0.05, 0.05);
      h2.X.render();
      assert.ok(!h2.X.G.remedy.quiz.done, '此时 mini 仍未答完');
      const b2 = h2.X.G.remedyBtn;
      h2.X.onPointer(b2.x + b2.w/2, b2.y + b2.h/2);
      assert.strictEqual(h2.X.G.state, 'play', '没答完也能退出补救页');
      assert.strictEqual(h2.X.G.remedy, null);
    }],

    ['soundOn 时点错：重播被问的词而不是被误点的卡', async () => {
      const h = harness.load(); const X = h.X;
      X.Store.data = {}; X.G.soundOn = true;
      const ws = miniWords(X, 3); seedSeen(X, h.getNow, ws);
      X.G.lastWordsRef = ws;
      X.startCheer(2);
      X.Pron.stop();                             // 掐掉庆祝语排队，只观察作答音频
      h.audioLog.length = 0;
      X.miniTap(X.G.cheer, ws[2]);               // 误点第 3 张
      await h.advance(0);
      const heard = h.audioLog.join(',');
      assert.ok(new RegExp(ws[0].w + '\\.mp3').test(heard), '点错应重播当前被问的词');
      assert.ok(!new RegExp(ws[2].w + '\\.mp3').test(heard), '点错不该把误点的词当成作答播出');
      assert.strictEqual(X.G.cheer.quiz.cur, ws[0], '重播后游标仍是原词');
    }],

    ['选关页到期数走缓存，但播种与显式刷新都能对齐真值（Task 6 review 修补）', () => {
      const { X, getNow } = harness.load();
      X.Store.data = {};
      const ws = miniWords(X, 12); seedSeen(X, getNow, ws);
      X.G.state = 'select';
      assert.strictEqual(X.refreshDueCount(false), 12, '整表被换掉 → 立刻重算，N 与 dueWords 一致');
      ws.forEach(w => X.Store.record(w.w, true, { advance:false }));   // mini/review 的写库方式：原地改
      assert.strictEqual(X.refreshDueCount(false), 12, '同秒原地改写走缓存（不再每帧聚合）');
      assert.strictEqual(X.refreshDueCount(true), 0, '显式刷新后归零');
      assert.strictEqual(X.Store.dueWords(999).length, 0, '真值同样为 0');
      assert.strictEqual(X.G.dueCount, 0);
    }],

    ['渲染 smoke：mini/review 会话在极窄视口下不得产生非法坐标或抛错', () => {
      const { X, sandbox, getNow } = harness.load();
      X.Store.data = {}; X.G.soundOn = false;
      const ws = miniWords(X, 6); seedSeen(X, getNow, ws);
      const ctx = sandbox.document.getElementById('game').getContext('2d');
      const pts = [];
      ctx.translate = (x, y) => { pts.push([x, y]); };
      sandbox.window.innerWidth = 150; sandbox.window.innerHeight = 260;
      X.resize();
      const finite = () => {
        assert.ok(pts.length > 0, '渲染应发生 translate（探针生效）');
        for (const [x, y] of pts) assert.ok(Number.isFinite(x) && Number.isFinite(y), 'HUD/卡片坐标不得为 NaN/Infinity');
        pts.length = 0;
      };
      // 结算页（含 HUD 的 cheer 分支）
      X.G.lastWordsRef = ws; X.startCheer(2);
      X.miniTap(X.G.cheer, ws[0]); X.miniTap(X.G.cheer, ws[2]); X.miniTick(X.G.cheer, 6);
      X.render(); finite();
      // 通关页
      X.G.levelWords = ws.slice(); X.showClear(); X.miniTap(X.G.clear, ws[0]); X.render(); finite();
      // 补救页
      X.G.round = null; X.G.stats = {};
      ws.slice(0, 2).forEach(w => { X.G.stats[w.w] = { word: w, ok: 0, total: 1 }; });
      X.G.hp = 0; X.beginRemedy(); X.miniTick(X.G.remedy, 6); X.render(); finite();
      // 复习进行中（drawHud 的贴纸进度分支）
      X.G.hp = X.G.maxHp; X.startReview(); X.render(); finite();
    }],

    // ===== Task 7 fix round 1（RULING T7-7：判定集最多 3 词 + 集外点击只重听）=====

    ['兜底展示拍内的点击：只重听，不判题、不打断高亮、不重复计答', () => {
      const { X, getNow } = harness.load();
      X.Store.data = {}; X.G.soundOn = false;
      const ws = miniWords(X, 3); seedSeen(X, getNow, ws);
      X.G.lastWordsRef = ws; X.G.hp = 3;
      X.startCheer(2);
      const c = X.G.cheer, qz = c.quiz;
      X.miniTick(c, 6.2);                          // 第一个词 6s 兜底：skip + 1.5s 展示拍
      assert.strictEqual(qz.resolved[ws[0].w], 'skip');
      assert.strictEqual(qz.hintT, 1.5, '展示拍刚开始');
      assert.strictEqual(qz.answered, 1);
      const before = X.Store.data[ws[0].w];
      const seen0 = before.seen, ok0 = before.ok, due0 = before.due;
      X.miniTap(c, ws[1]);                         // 展示拍里误点另一张（此刻问的还是已跳过的 ws[0]）
      assert.strictEqual(qz.hintT, 1.5, '点击绝不能抹掉兜底高亮展示拍（spec 4.4 第 3 条）');
      assert.strictEqual(qz.cur, ws[0], '游标仍是展示中的词');
      assert.strictEqual(qz.resolved[ws[1].w], undefined, '被误点的卡不判题');
      assert.strictEqual(qz.resolved[ws[0].w], 'skip', '已跳过的词不得被改判');
      assert.strictEqual(qz.answered, 1, '展示拍内的点击不重复计答');
      const e = X.Store.data[ws[0].w];
      assert.strictEqual(e.seen, seen0, '不再问这个词，就不该再写 seen');
      assert.strictEqual(e.ok, ok0, '不再问这个词，就不该再写 ok');
      assert.strictEqual(e.due, due0, '不再问这个词，就不该再推 due');
      assert.strictEqual(X.Store.data[ws[1].w].seen, 1, '被误点的卡不该被记 SRS');
      assert.strictEqual(Object.keys(qz.round.stats).length, 0, '展示拍内不得进内核逐词统计');
      assert.strictEqual(X.G.hp, 3, '不掉血');
      for (let i = 0; i < 16 && qz.hintT > 0; i++) X.miniTick(c, 0.1);
      assert.strictEqual(qz.hintT, 0, '展示拍正常走完');
      assert.strictEqual(qz.cur, ws[1], '展示拍结束后只推进一次');
      assert.strictEqual(qz.answered, 1, '同一个词不得被兜底两次');
      X.miniTap(c, ws[1]);                         // 推进后这个词仍可正常判题
      assert.strictEqual(qz.resolved[ws[1].w], 'ok');
      assert.strictEqual(X.Store.data[ws[1].w].ok, 2);
      // 答过的卡再点 = 重听（spec 4.4 第 4 条）：绝不能把当前被问的词判成答错
      assert.strictEqual(qz.cur, ws[2]);
      X.miniTap(c, ws[0]);
      assert.strictEqual(qz.resolved[ws[2].w], undefined, '重听已答的卡不得判当前词为错');
      assert.strictEqual(qz.round.stats[ws[2].w], undefined, '重听不进当前词的内核统计');
      assert.strictEqual(X.Store.data[ws[2].w].seen, 1, '重听不写当前词的 SRS');
      assert.strictEqual(qz.answered, 2, '重听不计答');
      assert.strictEqual(qz.cur, ws[2], '重听不动游标');
    }],

    ['判定集外的卡片点击：只重听被点的那张，roundResult 零副作用', async () => {
      const h = harness.load(); const X = h.X, getNow = h.getNow;
      X.Store.data = {}; X.G.soundOn = false;
      const ws = miniWords(X, 6); seedSeen(X, getNow, ws);
      X.G.levelWords = ws.slice();                 // 页面显示 6 张卡
      X.G.lastWordsRef = ws.slice(0, 3);           // 刚打败那只的 3 个词 = 判定集
      X.G.hp = X.G.maxHp; X.G.levelIdx = 0;
      X.showClear();
      const v = X.G.clear, qz = v.quiz;
      assert.strictEqual(qz.round.words.length, 3, '判定集来自 round.words（唯一真源）');
      X.miniTick(v, 2);
      const timeout0 = qz.timeout;
      const outside = ws[5];                       // 看得见、但不在判定集里
      X.miniTap(v, outside);
      assert.strictEqual(qz.resolved[outside.w], undefined, '集外的卡不得被标记已解决');
      assert.strictEqual(qz.resolved[qz.cur.w], undefined, '当前待答词也不得被标记');
      assert.strictEqual(qz.answered, 0, '集外的点击不计答');
      assert.strictEqual(qz.cur, ws[0], '游标不动');
      assert.strictEqual(qz.timeout, timeout0, '集外的点击不重置 6s 兜底计时');
      assert.strictEqual(qz.hint, null, '集外的点击不该改金边提示');
      assert.strictEqual(X.Store.data[outside.w].seen, 1, '被点的卡不写 SRS');
      assert.strictEqual(X.Store.data[ws[0].w].seen, 1, '当前词也不写 SRS（集外点击不进内核）');
      assert.strictEqual(Object.keys(qz.round.stats).length, 0, '集外点击不进内核逐词统计');
      assert.strictEqual(X.G.state, 'clear');

      // 集外点击的表现 = 重听被点那张（而不是当前被问的词）
      X.G.soundOn = true;
      X.Pron.stop(); h.audioLog.length = 0;
      X.miniTap(v, outside);
      await h.advance(0);
      const slugs = heardSlugs(h.audioLog);
      assert.ok(slugs.includes(slug(outside.w)), '集外点击应重听被点的词，实际只播了 ' + slugs.join('|'));
      assert.ok(!slugs.includes(slug(ws[0].w)), '不该播当前被问的词');
    }],

    ['clear 判定集 = 刚打败那只的 ≤3 词，页面仍显示本关 9 张卡', () => {
      const { X, getNow } = harness.load();
      X.Store.data = {}; X.G.soundOn = false;
      const ws = miniWords(X, 9); seedSeen(X, getNow, ws);
      const last3 = ws.slice(6);                   // 刻意与显示列表的开头错开，证明判定集来自 lastWordsRef
      X.G.levelWords = ws.slice(); X.G.lastWordsRef = last3; X.G.hp = X.G.maxHp; X.G.levelIdx = 0;
      X.showClear();
      const v = X.G.clear, qz = v.quiz;
      assert.strictEqual(v.words.length, 9, '通关页仍显示本关学过的 9 个词');
      assert.strictEqual(qz.round.words.length, 3, '判定集最多 3 词（3–6 岁选项上限 / 空转 ~22.5s 而非 ~67s）');
      assert.strictEqual(qz.round.words.map(w => w.w).join(','), last3.map(w => w.w).join(','));
      assert.strictEqual(qz.cur, last3[0]);
      assert.ok(qz.round.words.length * (6 + 1.5) <= 23, '无操作最坏停留必须被词数上限压住');
      for (let i = 0; i < 60; i++) X.update(0.05, 0.05);   // 3s：9 张卡出场，且未到 6s 兜底
      X.render();
      assert.strictEqual(X.G.clearRects.words.length, 9, '9 张卡片的命中矩形仍在');
      X.miniTap(v, ws[0]);                         // 集外（显示但考不到）
      assert.strictEqual(qz.answered, 0, '集外卡片不判题');
      assert.strictEqual(Object.keys(qz.round.stats).length, 0);
      assert.strictEqual(X.Store.data[ws[0].w].seen, 1);
      X.miniTap(v, last3[0]);                      // 集内当前词
      assert.strictEqual(qz.resolved[last3[0].w], 'ok');
      assert.strictEqual(qz.answered, 1);
    }],

    ['remedy 判定集 = 错得最多的 ≤3 词，卡片仍显示本局全部错词', () => {
      const { X, getNow } = harness.load();
      X.Store.data = {}; X.G.soundOn = false;
      const ws = miniWords(X, 5); seedSeen(X, getNow, ws);
      X.G.round = null; X.G.stats = {};
      const stat = [
        { total: 2, ok: 1 },   // miss 1
        { total: 4, ok: 1 },   // miss 3  ← 最该考
        { total: 3, ok: 1 },   // miss 2
        { total: 2, ok: 0 },   // miss 2（同分保持原顺序）
        { total: 1, ok: 0 },   // miss 1
      ];
      ws.forEach((w, i) => { X.G.stats[w.w] = { word: w, ok: stat[i].ok, total: stat[i].total }; });
      X.G.hp = 0; X.G.state = 'play';
      X.beginRemedy();
      const r = X.G.remedy, qz = r.quiz;
      assert.strictEqual(r.words.length, 5, '补救页仍显示本局全部错词');
      assert.strictEqual(qz.round.words.length, 3, '判定集压到 3 词（无操作最坏 ~22.5s）');
      assert.strictEqual(qz.round.words.map(w => w.w).join(','), [ws[1].w, ws[2].w, ws[3].w].join(','),
        '考的是错得最多的 3 个词，同分按原顺序');
      X.miniTap(r, ws[0]);                         // 集外（卡片可见但考不到）
      assert.strictEqual(qz.resolved[ws[0].w], undefined);
      assert.strictEqual(qz.answered, 0);
      assert.strictEqual(X.Store.data[ws[0].w].seen, 1, '集外点击不写 SRS');
      assert.strictEqual(X.Store.data[ws[1].w].seen, 1, '集外点击也不写当前词');
      X.miniTap(r, ws[1]);                         // 集内当前词
      assert.strictEqual(qz.resolved[ws[1].w], 'ok');
      assert.strictEqual(qz.cur, ws[2]);
      assert.strictEqual(X.G.hp, 0, '补救页不回血不扣血');
    }],

    ['cheer 答得再快也要停满 endT：星幅停留 + 答对后重听窗口', () => {
      const { X, getNow } = harness.load();
      X.Store.data = {}; X.G.soundOn = false;
      const ws = miniWords(X, 3); seedSeen(X, getNow, ws);
      X.G.hp = 3; X.G.maxHp = 3; X.G.lastWordsRef = ws;
      X.startCheer(2);
      const c = X.G.cheer;
      assert.strictEqual(c.endT, 0.9 + 3 * 0.9 + 0.6);
      while (c.quiz.cur) X.miniTap(c, c.quiz.cur);   // 一帧内全部点对（最快通关）
      assert.strictEqual(c.quiz.done, true);
      for (let i = 0; i < 40; i++) X.update(0.05, 0.05);   // 2s < endT(4.2s)
      assert.strictEqual(X.G.state, 'cheer', '答完也必须等满 endT，否则重听窗口被砍到 ~0.9s');
      assert.strictEqual(X.G.hp, 3);
      for (let i = 0; i < 120 && X.G.state === 'cheer'; i++) X.update(0.05, 0.05);
      assert.strictEqual(X.G.state, 'advance', '停满 endT 后应自动前进');
      assert.strictEqual(X.G.cheer, null);
      // 空白点击仍是这个页面主动的出口（不受 endT 门槛影响）
      const h2 = harness.load(); h2.X.G.soundOn = false;
      const ws2 = miniWords(h2.X, 3); seedSeen(h2.X, h2.getNow, ws2);
      h2.X.G.lastWordsRef = ws2; h2.X.startCheer(1);
      for (let i = 0; i < 15; i++) h2.X.update(0.05, 0.05);   // 0.75s：过 0.4 命中门槛，远未到 endT
      h2.X.render();
      assert.strictEqual(h2.X.G.cheerRects.length, 3, '3 张卡片的命中矩形');
      const wr = h2.X.G.cheerRects[0];                        // 卡片上沿之外、字幕之下的空白处
      h2.X.onPointer(wr.x + wr.w/2, wr.y - 40);
      assert.strictEqual(h2.X.G.state, 'advance', '空白点击必须仍能立刻跳过庆祝页');
      assert.strictEqual(h2.X.G.cheer, null);
    }],

    ['drawHud 复习贴纸星行：极窄视口下步长被 clamp，绝不反向排到屏幕外', () => {
      const { X, sandbox, getNow } = harness.load();
      X.Store.data = {}; X.G.soundOn = false;
      const ws = miniWords(X, 12); seedSeen(X, getNow, ws);   // 12 词 4 组：贴纸星行是最长的一行
      const ctx = sandbox.document.getElementById('game').getContext('2d');
      const ops = [];
      for (const name of ['translate','moveTo','lineTo','arc','bezierCurveTo','quadraticCurveTo','beginPath','scale']){
        ctx[name] = (...a) => ops.push({ name, a });
      }
      sandbox.window.innerWidth = 150; sandbox.window.innerHeight = 260;
      X.resize();
      X.startReview();
      X.render();
      // 贴纸星 = translate 之后紧跟 beginPath + 单个 moveTo + ≥3 lineTo（starPath），
      // 用来和同 y 的组进度点（beginPath + arc）、卡片圆角矩形（quadraticCurveTo）区分开
      const starX = [];
      for (let i = 0; i < ops.length; i++){
        if (ops[i].name !== 'translate') continue;
        const win = [];
        for (let j = i + 1; j < Math.min(ops.length, i + 16) && ops[j].name !== 'translate'; j++) win.push(ops[j].name);
        if (win[0] !== 'beginPath') continue;
        if (win.filter(x => x === 'moveTo').length !== 1 || win.indexOf('moveTo') !== 1) continue;
        if (win.filter(x => x === 'lineTo').length < 3) continue;
        if (win.some(x => x === 'arc' || x === 'quadraticCurveTo' || x === 'bezierCurveTo')) continue;
        starX.push(ops[i].a[0]);
      }
      assert.ok(starX.length >= 3, '探针必须抓到贴纸星行（抓到 ' + starX.length + ' 个说明布局变了，本用例失去意义）');
      assert.ok(starX.every(Number.isFinite), '贴纸星坐标必须有限');
      for (let i = 1; i < starX.length; i++){
        assert.ok(starX[i] >= starX[i-1], '第 ' + (i+1) + ' 颗贴纸星不得排在上一颗左边（barW/step 的 Math.max(0,…) 守卫）');
      }
    }],

    ['cheer 判定集同样受 3 词上限：词表异常时显示与判定分离，集外只重听', () => {
      const { X, getNow } = harness.load();
      X.Store.data = {}; X.G.soundOn = false;
      const ws = miniWords(X, 5); seedSeen(X, getNow, ws);
      X.G.hp = 3; X.G.lastWordsRef = ws;            // 异常词表（正常是 3 个），上限不能依赖调用方自觉
      X.startCheer(2);
      const c = X.G.cheer, qz = c.quiz;
      assert.strictEqual(c.words.length, 5, '庆祝页仍按词表显示 5 张卡');
      assert.strictEqual(qz.round.words.length, 3, '判定集恒定 ≤3 词');
      assert.strictEqual(qz.cur, ws[0]);
      X.miniTap(c, ws[4]);                          // 集外的卡
      assert.strictEqual(qz.resolved[ws[4].w], undefined);
      assert.strictEqual(qz.resolved[ws[0].w], undefined);
      assert.strictEqual(qz.answered, 0);
      assert.strictEqual(X.Store.data[ws[4].w].seen, 1);
      assert.strictEqual(X.Store.data[ws[0].w].seen, 1);
      assert.strictEqual(Object.keys(qz.round.stats).length, 0);
      X.miniTap(c, ws[0]);                          // 集内当前词照常判题
      assert.strictEqual(qz.resolved[ws[0].w], 'ok');
      assert.strictEqual(qz.answered, 1);
      assert.strictEqual(qz.round.words.map(w => w.w).join(','), ws.slice(0, 3).map(w => w.w).join(','));
    }],
  ],
};
