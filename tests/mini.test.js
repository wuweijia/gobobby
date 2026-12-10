// clear / remedy 的被动重听 → mode='mini' 主动检索（spec 4.4）。
// 庆祝页（cheer）2026-12-09 起**不再考孩子**：用户试玩反馈「说完 great job Bobby 后说了一个单词就像卡住了」
// —— 6s 无操作兜底让每个词之间有 6s 死寂、全程 27s。改为三个词连读（CHEER_GAP 间隔、卡片随朗读高亮、
// 点卡只排队重听），clear / remedy 的 miniTap/miniNext/miniTick 语义与 6s 兜底原样保留。
// 用例 1/2 是对 Task 3/4 内核（record advance:false、roundResult 的 mini damage/next）的回归锁，
// 按 brief 预期直接通过（sanctioned deviation from red-first）；3~11 覆盖 miniTap/miniNext/miniTick
// 与 clear/remedy 接入、HP/战斗态隔离、退出路径、帧计时兜底与渲染 smoke。
// 12~17 是 fix round 1（RULING T7-7）新增：兜底展示拍内的点击不得误判、判定集外的卡片点击只重听、
// clear/remedy 判定集 ≤3 词（显示集不变）、cheer 收页必须停满 endT、drawHud 贴纸星步长的布局探针。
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
// 2026-12-11 通关页判定集修订：判定集来自「本关以外、今天到期的旧词」，本关的词只当回顾墙。
// 所以夹具必须分成两堆，且 due 方向相反，否则"到期"与"刚答完"在 Store.dueWords 里分不开。
// 种成"刚答完的本关词"：due 落在未来 → 绝不会被 dueWords 抽进判定集。
function seedJustAnswered(X, getNow, ws){
  ws.forEach(w => { X.Store.data[w.w] = { seen:1, ok:1, streak:0, stage:1, due: getNow() + 6e5 }; });
}
// 词库里紧跟在 ws 之后的 n 个词（与 ws 必不重叠）：拿来当本关回顾墙。
function recapOf(X, ws, n){
  const pool = X.LEVELS.flatMap(l => l.groups.flatMap(g => X.BANK[g] || []));
  const uniq = [...new Map(pool.filter(X.wordUsable).map(w => [w.w, w])).values()];
  const used = new Set(ws.map(w => w.w));
  return uniq.filter(w => !used.has(w.w)).slice(0, n || 6);
}
// 与 index.html 里 Pron 的音频文件名同源：audio/us/<slug>.mp3?<QS>
const slug = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const heardSlugs = (log) => log.map(s => { const m = /\/([^/]+)\.mp3/.exec(s); return m ? m[1] : s; });
// mini 语义的宿主：clear（cheer 已改成连读，不再挂 quiz）。
// ws = 到期旧词（判定集来源，最多 3 个进 quiz.round.words），回顾墙另取一批不重叠的词。
function clearHost(X, getNow, ws){
  X.Store.data = {}; X.G.soundOn = false;
  const level = recapOf(X, ws, 6);
  seedSeen(X, getNow, ws); seedJustAnswered(X, getNow, level);
  X.G.levelWords = level; X.G.lastWordsRef = level.slice(3);
  X.G.levelIdx = 0;
  X.showClear();
  return X.G.clear;
}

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
      const ws = miniWords(X, 3);
      X.G.hp = 2; X.G.combo = 4; X.G.qWrong = 1; X.G.stats = {};
      X.G.round = X.makeRound({ words: ws, mode:'battle' });
      const v = clearHost(X, getNow, ws), qz = v.quiz;
      assert.ok(qz, 'clear 结算页应挂上 mini quiz');
      assert.strictEqual(qz.round.mode, 'mini');
      assert.strictEqual(qz.cur, ws[0], '首个待答词');
      assert.ok(X.Store.data[ws[0].w].due <= getNow(), '种子词应处于到期状态');

      X.miniTap(v, ws[0]);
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
      const ws = miniWords(X, 3);
      X.G.hp = 1;
      const v = clearHost(X, getNow, ws), qz = v.quiz;
      X.miniTick(v, 3.5);                        // 先累计一点兜底时间，验证点错会重置
      X.miniTap(v, ws[2]);                       // 误点干扰卡（不是当前待答词）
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
      X.miniTap(v, ws[0]);
      assert.strictEqual(qz.resolved[ws[0].w], 'ok');
      assert.strictEqual(qz.cur, ws[1]);
      assert.strictEqual(qz.hint, null, '推进游标后清掉金边提示');
    }],

    ['miniTick 6s 兜底：先高亮正确卡再跳过，且不记 correct', () => {
      const { X, getNow } = harness.load();
      const ws = miniWords(X, 3);
      X.G.hp = 2;
      const v = clearHost(X, getNow, ws), qz = v.quiz;
      X.miniTick(v, 5.9);
      assert.strictEqual(qz.resolved[ws[0].w], undefined, '未到 6s 不该跳过');
      assert.strictEqual(qz.cur, ws[0]);
      X.miniTick(v, 0.2);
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
      for (let i = 0; i < 20 && qz.hintT > 0; i++) X.miniTick(v, 0.1);   // 展示拍恰好走完
      assert.strictEqual(qz.hintT, 0, '展示拍走完');
      assert.strictEqual(qz.cur, ws[1], '展示拍结束后推进到下一个词');
      assert.strictEqual(qz.hint, null);
      assert.strictEqual(qz.timeout, 0, '每词重新计 6s');
      X.miniTick(v, 5.9);
      assert.strictEqual(qz.resolved[ws[1].w], undefined, '下一个词的 6s 需重新累计');
      assert.ok(!qz.done);
    }],

    // ===== cheer 连读（2026-12-09 用户裁定：庆祝页不再考孩子）=====
    // 起因：用户 Chrome 实测「说完 great job Bobby 后说了一个单词就像卡住了一样」。
    // 浏览器取证：每个词读完有整整 6.0s 无声无变化（MINI_TIMEOUT 兜底），全程 27s。
    // 现在：表扬语 → 三个词连读（CHEER_GAP 间隔）→ 停 CHEER_END_BEAT → 进下一只；点卡只排队重听。
    ['cheer 连读：表扬语后三个词按顺序紧接读完（无 6s 死寂），读完自动进下一只', async () => {
      const h = harness.load(); const { X } = h;
      X.Store.data = {};
      const ws = miniWords(X, 3); seedSeen(X, h.getNow, ws);
      X.G.hp = X.G.maxHp; X.G.lastWordsRef = ws;
      X.startCheer(3);
      h.audioLog.length = 0;            // startCheer 会预取三个词的音频（new Audio），那不是"读给孩子听"
      const t0 = h.getNow();
      const plays = [];
      let seenLen = 0;
      for (let i = 0; i < 400 && X.G.state === 'cheer'; i++){
        X.update(0.05, 0.05);
        await h.advance(50);            // 冲刷微任务 + 音频桩 onended：Pron 的 enqueue 走 Promise 链
        const fresh = h.audioLog.slice(seenLen); seenLen = h.audioLog.length;
        fresh.forEach(src => plays.push([h.getNow() - t0, heardSlugs([src])[0]]));
      }
      assert.ok(/^great-job/.test(plays[0][1]), '第一句必须是表扬语，实际 ' + plays[0][1]);
      assert.deepStrictEqual(plays.slice(1).map(p => p[1]), ws.map(w => slug(w.w)),
        '三个词必须按顺序连读，实际 ' + plays.map(p => p[1]).join(','));
      for (let i = 1; i < plays.length; i++){
        const gap = plays[i][0] - plays[i-1][0];
        assert.ok(gap <= 1500, '第 ' + (i+1) + ' 句距上一句 ' + gap + 'ms，必须紧接（6s 死寂正是用户报的"卡住"）');
      }
      assert.strictEqual(X.G.state, 'advance', '读完必须自动前进');
      assert.ok(h.getNow() - t0 <= 9000, '全程必须 ≤9s（实测 ' + (h.getNow() - t0) + 'ms；旧的点卡答题要 27s）');
      assert.strictEqual(X.G.hp, X.G.maxHp, '连读不掉血');
      assert.strictEqual(X.G.cheer, null);
      assert.strictEqual(X.G.cheerRects.length, 0);
    }],

    ['cheer 连读：卡片高亮跟着朗读走（c.reading 依次是三个词）', async () => {
      const h = harness.load(); const { X } = h;
      X.Store.data = {};
      const ws = miniWords(X, 3); seedSeen(X, h.getNow, ws);
      X.G.hp = X.G.maxHp; X.G.lastWordsRef = ws;
      X.startCheer(3);
      const seq = [];
      for (let i = 0; i < 400 && X.G.state === 'cheer'; i++){
        X.update(0.05, 0.05);
        await h.advance(50);
        const r = X.G.cheer && X.G.cheer.reading;
        if (r && seq[seq.length - 1] !== r.w) seq.push(r.w);
      }
      assert.deepStrictEqual(seq, ws.map(w => w.w), '高亮必须逐词推进，实际 ' + seq.join(','));
    }],

    ['cheer 点卡：排队重听该词，不改连读进度、不判题、不写 SRS、不掉血', async () => {
      const h = harness.load(); const { X } = h;
      X.Store.data = {};
      const ws = miniWords(X, 3); seedSeen(X, h.getNow, ws);
      X.G.hp = X.G.maxHp; X.G.lastWordsRef = ws;
      X.startCheer(3);
      h.audioLog.length = 0;                              // 预取的 new Audio 不算"读给孩子听"
      const heard = new Set();
      const pump = async (n) => {
        for (let i = 0; i < n && X.G.state === 'cheer'; i++){
          X.update(0.05, 0.05); await h.advance(50);
          heardSlugs(h.audioLog).forEach(s => heard.add(s));
        }
      };
      for (let i = 0; i < 60 && !(X.G.cheer && X.G.cheer.readIdx === 1); i++) await pump(1);
      assert.strictEqual(X.G.cheer.readIdx, 1, '第一个词应已开口');
      X.render();
      const rect = X.G.cheerRects[2];                       // 点第 3 张（此刻连读还在第 1 个词）
      const before = JSON.stringify(X.Store.data[ws[2].w]);
      X.onPointer(rect.x + rect.w/2, rect.y + rect.h/2);
      assert.strictEqual(X.G.state, 'cheer', '点卡不得跳页');
      assert.strictEqual(X.G.cheer.readIdx, 1, '点卡不改变连读进度');
      assert.strictEqual(X.G.cheer.replay, ws[2], '被点的词进入重听队列');
      await pump(400);
      ws.forEach(w => assert.ok(heard.has(slug(w.w)),
        '点卡后三个词仍必须全部读出，实际只读到 [' + [...heard].join(',') + ']'));
      assert.strictEqual(JSON.stringify(X.Store.data[ws[2].w]), before, '点卡不写 SRS（庆祝页不考孩子）');
      assert.strictEqual(X.G.hp, X.G.maxHp, '点卡不掉血');
      assert.strictEqual(X.G.state, 'advance');
    }],

    ['cheer 关声音也必须逐词推进并自动前进（不依赖音频）', () => {
      const { X } = harness.load();
      X.Store.data = {}; X.G.soundOn = false;
      const ws = miniWords(X, 3);
      X.G.hp = X.G.maxHp; X.G.lastWordsRef = ws;
      X.startCheer(2);
      const c = X.G.cheer;
      for (let i = 0; i < 200 && X.G.state === 'cheer'; i++) X.update(0.05, 0.05);
      assert.strictEqual(X.G.state, 'advance');
      assert.strictEqual(c.spoken, 3, '三个词都被读过一遍（高亮走完）');
      assert.strictEqual(X.G.hp, X.G.maxHp);
    }],

    ['cheer 零词表也不卡住', () => {
      const { X } = harness.load(); X.G.soundOn = false;
      X.G.lastWordsRef = []; X.startCheer(1);
      for (let i = 0; i < 200 && X.G.state === 'cheer'; i++) X.update(0.05, 0.05);
      assert.strictEqual(X.G.state, 'advance', '零词庆祝页不得卡住');
    }],

    ['cheer 音频彻底卡死（isBusy 永真）也必须在停摆兜底后离页', () => {
      const { X, sandbox } = harness.load();
      X.Store.data = {};
      const ws = miniWords(X, 3);
      X.G.hp = X.G.maxHp; X.G.lastWordsRef = ws;
      X.startCheer(2);
      sandbox.speechSynthesis.speaking = true;   // 浏览器 TTS 状态卡死 → Pron.isBusy() 永真，连读永不推进
      for (let i = 0; i < 600 && X.G.state === 'cheer'; i++) X.update(0.05, 0.05);
      assert.strictEqual(X.G.state, 'advance', '停摆兜底必须把页面送走（不得永久卡在庆祝页）');
    }],

    ['cheer 读完也要停满 endT 与尾部停留；空白点击仍能立刻跳过', () => {
      const { X } = harness.load();
      X.Store.data = {}; X.G.soundOn = false;
      const ws = miniWords(X, 3);
      X.G.hp = X.G.maxHp; X.G.lastWordsRef = ws;
      X.startCheer(2);
      const c = X.G.cheer;
      assert.strictEqual(c.endT, 0.9 + 3 * 0.9 + 0.6);
      for (let i = 0; i < 40; i++) X.update(0.05, 0.05);      // 2s：三个词已读完，但 endT(4.2s) 未到
      assert.strictEqual(c.spoken, 3, '三个词在 2s 内读完');
      assert.strictEqual(X.G.state, 'cheer', '读完也必须停满 endT（星幅停留）');
      for (let i = 0; i < 200 && X.G.state === 'cheer'; i++) X.update(0.05, 0.05);
      assert.strictEqual(X.G.state, 'advance');

      // 空白点击仍是这个页面主动的出口（不受 endT 门槛影响）
      const h2 = harness.load(); h2.X.G.soundOn = false;
      const ws2 = miniWords(h2.X, 3);
      h2.X.G.lastWordsRef = ws2; h2.X.startCheer(1);
      for (let i = 0; i < 15; i++) h2.X.update(0.05, 0.05);   // 0.75s：过 0.4 命中门槛
      h2.X.render();
      assert.strictEqual(h2.X.G.cheerRects.length, 3, '3 张卡片的命中矩形');
      const wr = h2.X.G.cheerRects[0];
      h2.X.onPointer(wr.x + wr.w/2, wr.y - 40);
      assert.strictEqual(h2.X.G.state, 'advance', '空白点击必须仍能立刻跳过庆祝页');
      assert.strictEqual(h2.X.G.cheer, null);
    }],

    // 2026-12-09 浏览器取证（真实 Chromium + 真实 mp3）：庆祝页全程 6.6s，但第 2 个词开口时
    // c.t 已经 4.38s > endT(4.2s)，旧 drawCheer 的 out=(endT-t)/0.32 把整层淡成透明 ——
    // 截图里卡片、横幅、"LISTEN · TAP A WORD" 全部消失，画面只剩奥特曼却还在念单词。
    // 音频桩默认 600ms 永远撞不到这一刻，所以用例把文件长度调成真实表扬语的量级。
    ['cheer 长音频：最后一个词读完之前整层不得淡出（卡片必须一直看得见）', async () => {
      const h = harness.load(); const { X } = h;
      X.Store.data = {};
      const ws = miniWords(X, 3); seedSeen(X, h.getNow, ws);
      X.G.hp = X.G.maxHp; X.G.lastWordsRef = ws;
      h.setAudioMs(2100);                          // 真实 great-job-bobby.mp3 ≈2.1s
      X.startCheer(3);
      const c = X.G.cheer;
      let overruns = 0, faded = 0;
      for (let i = 0; i < 500 && X.G.state === 'cheer'; i++){
        X.update(0.05, 0.05);
        await h.advance(50);
        if (X.G.cheer && X.G.cheer.readIdx < ws.length && c.t > c.endT){
          overruns++;
          if (X.cheerFade(c) < 0.9) faded++;
        }
      }
      assert.ok(overruns > 0, '用例必须覆盖到「朗读未完但 c.t 已过 endT」这一刻，实际 0 帧');
      assert.strictEqual(faded, 0, overruns + ' 帧里淡出 ' + faded + ' 帧：读完前淡出＝空画面还在出声');
      assert.strictEqual(c.readIdx, ws.length, '三个词都要读完');
    }],

    ['cheerFade：读完才淡出，淡出只占尾部停留的最后 0.32s', () => {
      const { X } = harness.load();
      X.Store.data = {}; X.G.soundOn = false;
      X.G.hp = X.G.maxHp; X.G.lastWordsRef = miniWords(X, 3);
      X.startCheer(3);
      const c = X.G.cheer;
      c.t = 99; c.readIdx = 0;
      assert.strictEqual(X.cheerFade(c), 1, '没读完就不该淡，t 多大都一样');
      c.readIdx = c.words.length; c.doneT = 0;
      assert.strictEqual(X.cheerFade(c), 1, '刚读完仍满画面（CHEER_END_BEAT=1s 的停留是给孩子看的）');
      c.doneT = 1.0 - 0.16;                        // 尾部停留只剩 0.16s → 淡到一半
      assert.ok(Math.abs(X.cheerFade(c) - 0.5) < 1e-9, '实际 ' + X.cheerFade(c));
      c.doneT = 1.0;
      assert.strictEqual(X.cheerFade(c), 0);
    }],

    ['clear 接入：mini 不挡退出按钮、不自动跳转、答对走内核', () => {
      const { X, getNow } = harness.load();
      const ws = miniWords(X, 3);                 // 到期旧词 = 判定集（2026-12-11 修订后不再来自 lastWordsRef）
      const v = clearHost(X, getNow, ws), qz = v.quiz;
      const hp0 = X.G.hp;
      assert.strictEqual(qz.round.mode, 'mini');
      assert.strictEqual(qz.cur, ws[0]);
      X.miniTick(v, 2);                          // 未到兜底，不应自动推进
      assert.strictEqual(qz.cur, ws[0]);
      X.miniTap(v, ws[0]);
      assert.strictEqual(qz.resolved[ws[0].w], 'ok');
      assert.strictEqual(X.Store.data[ws[0].w].stage, 1, '通关页 mini 也不刷级');
      assert.strictEqual(X.G.state, 'clear', '通关页不自动跳转（保持现状）');
      for (let i = 0; i < 30; i++) X.update(0.05, 0.05);   // 1.5s：让卡片出场（出场才写命中矩形），且未到 6s 兜底
      assert.strictEqual(qz.cur, ws[1], 'clear 页 1.5s 内不该被兜底推进');
      X.render();                                // 命中矩形由绘制写入
      assert.ok(X.G.clearRects.next && X.G.clearRects.levels, '通关页两个出口都要有矩形');
      // 3 考点 + 6 回顾 = 9 张卡全部可点（考点卡必须在网格上）
      assert.ok(Array.isArray(X.G.clearRects.words) && X.G.clearRects.words.length === 9);
      assert.strictEqual(X.G.hp, hp0, 'clear 全程不写 HP');
      const nx = X.G.clearRects.next;
      X.onPointer(nx.x + nx.w/2, nx.y + nx.h/2); // 没答完也必须能走
      assert.notStrictEqual(X.G.state, 'clear', 'NEXT LEVEL 不得被未答完的 mini 挡住');
      assert.strictEqual(X.G.hp, hp0);

      // LEVELS 出口同样可用
      const h2 = harness.load();
      const ws2 = miniWords(h2.X, 2);
      clearHost(h2.X, h2.getNow, ws2); h2.X.render();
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
      const ws = miniWords(X, 3);
      const v = clearHost(X, h.getNow, ws);
      X.G.soundOn = true;
      X.Pron.stop();                             // 掐掉庆祝语排队，只观察作答音频
      h.audioLog.length = 0;
      X.miniTap(v, ws[2]);                       // 误点第 3 张
      await h.advance(0);
      const heard = h.audioLog.join(',');
      assert.ok(new RegExp(ws[0].w + '\\.mp3').test(heard), '点错应重播当前被问的词');
      assert.ok(!new RegExp(ws[2].w + '\\.mp3').test(heard), '点错不该把误点的词当成作答播出');
      assert.strictEqual(v.quiz.cur, ws[0], '重播后游标仍是原词');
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
      // 结算页（含 HUD 的 cheer 分支）：连读走到第 2 个词，高亮分支也要过一遍
      X.G.lastWordsRef = ws; X.startCheer(2);
      for (let i = 0; i < 30; i++) X.update(0.05, 0.05);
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
      const ws = miniWords(X, 3);
      X.G.hp = 3;
      const v = clearHost(X, getNow, ws), qz = v.quiz;
      X.miniTick(v, 6.2);                          // 第一个词 6s 兜底：skip + 1.5s 展示拍
      assert.strictEqual(qz.resolved[ws[0].w], 'skip');
      assert.strictEqual(qz.hintT, 1.5, '展示拍刚开始');
      assert.strictEqual(qz.answered, 1);
      const before = X.Store.data[ws[0].w];
      const seen0 = before.seen, ok0 = before.ok, due0 = before.due;
      X.miniTap(v, ws[1]);                         // 展示拍里误点另一张（此刻问的还是已跳过的 ws[0]）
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
      for (let i = 0; i < 16 && qz.hintT > 0; i++) X.miniTick(v, 0.1);
      assert.strictEqual(qz.hintT, 0, '展示拍正常走完');
      assert.strictEqual(qz.cur, ws[1], '展示拍结束后只推进一次');
      assert.strictEqual(qz.answered, 1, '同一个词不得被兜底两次');
      X.miniTap(v, ws[1]);                         // 推进后这个词仍可正常判题
      assert.strictEqual(qz.resolved[ws[1].w], 'ok');
      assert.strictEqual(X.Store.data[ws[1].w].ok, 2);
      // 答过的卡再点 = 重听（spec 4.4 第 4 条）：绝不能把当前被问的词判成答错
      assert.strictEqual(qz.cur, ws[2]);
      X.miniTap(v, ws[0]);
      assert.strictEqual(qz.resolved[ws[2].w], undefined, '重听已答的卡不得判当前词为错');
      assert.strictEqual(qz.round.stats[ws[2].w], undefined, '重听不进当前词的内核统计');
      assert.strictEqual(X.Store.data[ws[2].w].seen, 1, '重听不写当前词的 SRS');
      assert.strictEqual(qz.answered, 2, '重听不计答');
      assert.strictEqual(qz.cur, ws[2], '重听不动游标');
    }],

    ['判定集外的卡片点击：只重听被点的那张，roundResult 零副作用', async () => {
      const h = harness.load(); const X = h.X, getNow = h.getNow;
      X.Store.data = {}; X.G.soundOn = false;
      const older = miniWords(X, 3);                        // 到期旧词 = 判定集
      const level = recapOf(X, older, 3);                   // 本关 3 词：网格上看得见，但考不到
      seedSeen(X, getNow, older); seedJustAnswered(X, getNow, level);
      X.G.levelWords = level.slice();
      X.G.lastWordsRef = level.slice(0, 3);
      X.G.hp = X.G.maxHp; X.G.levelIdx = 0;
      X.showClear();
      const v = X.G.clear, qz = v.quiz;
      assert.strictEqual(qz.round.words.length, 3, '判定集来自 round.words（唯一真源）');
      X.miniTick(v, 2);
      const timeout0 = qz.timeout;
      const outside = level[2];                            // 看得见、但不在判定集里
      X.miniTap(v, outside);
      assert.strictEqual(qz.resolved[outside.w], undefined, '集外的卡不得被标记已解决');
      assert.strictEqual(qz.resolved[qz.cur.w], undefined, '当前待答词也不得被标记');
      assert.strictEqual(qz.answered, 0, '集外的点击不计答');
      assert.strictEqual(qz.cur, older[0], '游标不动');
      assert.strictEqual(qz.timeout, timeout0, '集外的点击不重置 6s 兜底计时');
      assert.strictEqual(qz.hint, null, '集外的点击不该改金边提示');
      assert.strictEqual(X.Store.data[outside.w].seen, 1, '被点的卡不写 SRS');
      assert.strictEqual(X.Store.data[older[0].w].seen, 1, '当前词也不写 SRS（集外点击不进内核）');
      assert.strictEqual(Object.keys(qz.round.stats).length, 0, '集外点击不进内核逐词统计');
      assert.strictEqual(X.G.state, 'clear');

      // 集外点击的表现 = 重听被点那张（而不是当前被问的词）
      X.G.soundOn = true;
      X.Pron.stop(); h.audioLog.length = 0;
      X.miniTap(v, outside);
      await h.advance(0);
      const slugs = heardSlugs(h.audioLog);
      assert.ok(slugs.includes(slug(outside.w)), '集外点击应重听被点的词，实际只播了 ' + slugs.join('|'));
      assert.ok(!slugs.includes(slug(older[0].w)), '不该播当前被问的词');
    }],

    // 2026-12-11 用户试玩修订（判定集来源换了，下面的显示集/兜底/点击语义全部沿用）：
    // 通关页不再考「刚打败那只的词」——那些词一分钟前才展示、朗读、答过，考它等于送分。
    ['clear 判定集 = 本关以外的到期旧词，本关的词只当回顾墙（不判题）', () => {
      const { X, getNow } = harness.load();
      X.Store.data = {}; X.G.soundOn = false;
      const older = miniWords(X, 3);
      const level = recapOf(X, older, 10);                 // 本关 10 词（3+3+4）
      seedSeen(X, getNow, older); seedJustAnswered(X, getNow, level);
      X.G.levelWords = level.slice(); X.G.lastWordsRef = level.slice(7);
      X.G.hp = X.G.maxHp; X.G.levelIdx = 0;
      X.showClear();
      const v = X.G.clear, qz = v.quiz;
      // round.words 是 vm realm 里的数组，deepStrictEqual 会连原型一起比（跨 realm 必不等）→ 先拷成宿主数组
      assert.deepStrictEqual(Array.from(qz.round.words.map(w => w.w)).sort(), Array.from(older.map(w => w.w)).sort(),
        '考的是更早的到期词，不是刚打败那只的词');
      assert.ok(!qz.round.words.some(w => level.some(l => l.w === w.w)),
        '本关刚答过的词一个都不许进判定集（否则又回到"答案就是刚看到的图"）');
      assert.strictEqual(qz.cur.w, older[0].w, 'dueWords 按 due 升序 → 游标是最早到期的那个旧词');
      // 考点卡必须在网格上（孩子只能点看得见的卡）：3 考点 + 9 回顾 = 12 张，仍是 3 列 4 行
      assert.strictEqual(v.words.length, 12, '网格 12 张 = 3 考点 + 9 回顾（与改前 10 词同占 4 行）');
      for (const w of older) assert.ok(v.words.some(x => x.w === w.w), w.w + ' 是考点却不在网格上');
      for (let i = 0; i < 80; i++) X.update(0.05, 0.05);   // 4s：12 张卡的 stagger 全部出场
      X.render();
      assert.strictEqual(X.G.clearRects.words.length, 12, '12 张卡都要写出命中矩形');
      const snap = JSON.stringify(X.Store.data[level[0].w]);
      X.miniTap(v, level[0]);                              // 本关的词：看得见，但考不到
      assert.strictEqual(qz.answered, 0, '本关的词不得被判定集收下');
      assert.strictEqual(JSON.stringify(X.Store.data[level[0].w]), snap, '点回顾卡不改任何 SRS 读数');
      X.miniTap(v, qz.cur);                                // 考点词
      assert.strictEqual(qz.resolved[older[0].w], 'ok');
      assert.strictEqual(qz.answered, 1);
      assert.ok(X.Store.data[older[0].w].due > getNow(), '答对到期词 → due 顺延，这才是复习的价值');
      assert.strictEqual(X.Store.data[older[0].w].stage, 1, 'mini 仍不吃熟练度账（内核契约不动）');
    }],

    ['无到期旧词时通关页不凑题考刚喂过的词（与初见拍"只教不考"同一口径）', () => {
      const { X, getNow, textLog } = harness.load();
      X.Store.data = {}; X.G.soundOn = false;
      const level = miniWords(X, 10);
      seedJustAnswered(X, getNow, level);                  // 全是刚答完的本关词 → dueWords 空
      X.G.levelWords = level.slice(); X.G.lastWordsRef = level.slice(7);
      X.G.hp = X.G.maxHp; X.G.levelIdx = 0;
      X.showClear();
      const v = X.G.clear, qz = v.quiz;
      assert.strictEqual(qz.round.words.length, 0, '没有更早的到期词，就不许凑一道送分题');
      assert.strictEqual(qz.done, true);
      assert.strictEqual(v.words.length, 10, '网格退回本关 10 张回顾卡');
      X.miniTap(v, level[0]);
      assert.strictEqual(qz.answered, 0, '空判定集下任何点击都只重听');
      assert.strictEqual(X.Store.data[level[0].w].seen, 1, '回顾点击不写 SRS');
      for (let i = 0; i < 60; i++) X.update(0.05, 0.05);
      X.render();
      assert.ok(textLog.includes('REVIEW'), '空判定集的指令行必须是纯回顾文案');
      assert.strictEqual(X.G.state, 'clear', '空判定集不得让通关页自己跳走');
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

  ],
};
