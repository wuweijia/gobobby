// Task 13（perf）出题预取：Pron.prefetch 只做浏览器预热 —— new 一个 preload:'auto' 的 Audio，
// 从不 play、从不写 miss、同一 slug 只 warm 一次（T13-3/T13-4）。出题点预热的是内核队列里
// **接下来**的词（T13-2），孩子点下一题时文件已在缓存里，首点不再空等下载。
//
// 观测口径：tests/harness.js 的 Audio stub 在**构造时**就把 src 推进 audioLog（与 play 无关），
// 所以"只构造、不播放"的预取对测试完全可见；而真实朗读走 Pron.say → 串行队列，它的 Audio
// 是在微任务里构造的。本文件的同步用例刻意不调用 advance/flushClock，因此 audioLog 里
// 只可能出现预取自己的请求 —— 这正是"哪个词被预热、哪个没有"能被钉住的原因。
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const harness = require('./harness');

// 批次号 AV 实时读 index.html：tools/gen-audio.py 每重生成一批就 +1，测试须对该值宽容。
const AV = (fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')
  .match(/const AV = '([^']+)'/) || [])[1];
if (!AV) throw new Error('无法从 index.html 读取 const AV = ... 批次号');

// URL 在测试里独立拼一遍（不复用被测的 Pron.slug）：否则"预取把 URL 拼错"这类 bug 会连预期值
// 一起被同源推导吃掉，断言就永远不可能失败。
const mp3 = (w) => 'audio/us/' + String(w).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') + '.mp3';
const nOf = (log, w) => log.filter(s => s === mp3(w) + '?v=' + AV).length;   // 默认协议 https（带批次号）
const reset = (h) => { h.audioLog.length = 0; h.speechLog.length = 0; };

// 复习用例的词源：关卡词库里前 n 个可用词，种成"已到期"且 due 依次递增以保持取词顺序
// （与 review.test.js 同一姿势，保证 Store.dueWords 的顺序可预期）
function seedDue(X, getNow, n){
  const pool = X.LEVELS.flatMap(l => l.groups.flatMap(g => X.BANK[g] || []));
  const uniq = [...new Map(pool.filter(X.wordUsable).map(w => [w.w, w])).values()];
  const picked = uniq.slice(0, n);
  const now = getNow();
  picked.forEach((w, i) => { X.Store.data[w.w] = { seen:1, ok:1, streak:0, stage:1, due: now - 1000 - (n - i) }; });
  return picked;
}

module.exports = {
  name: 'prefetch',
  cases: [
    // P1 一次预取 = 一条请求，且没有任何"播放过"的痕迹（连延迟副作用都没有）
    ['P1 一个词 = 一条预热 URL：不播放、不朗读、无延迟副作用', async () => {
      const h = harness.load(); reset(h);
      h.X.Pron.prefetch('apple');
      assert.strictEqual(h.audioLog.length, 1, '应恰好 new 一个 Audio：' + JSON.stringify(h.audioLog));
      assert.strictEqual(h.audioLog[0], mp3('apple') + '?v=' + AV, 'URL 应由 BASE+slug+QS 拼成');
      await h.advance(2000);
      assert.strictEqual(h.audioLog.length, 1, '预取不该过一会儿再冒出一次请求/播放');
      assert.strictEqual(h.speechLog.length, 0, '预取不得走浏览器 TTS（那是朗读失败的回退）');
    }],

    // P2 T13-3 去重：出题渲染/模式切换会反复跑，同一个文件只允许 warm 一次
    ['P2 同一 slug 只预热一次，换词才新增，空文本不发垃圾请求', () => {
      const h = harness.load(); reset(h);
      const P = h.X.Pron;
      P.prefetch('apple'); P.prefetch('apple'); P.prefetch(' Apple!');
      assert.strictEqual(nOf(h.audioLog, 'apple'), 1, '重复词不应再发第二次请求');
      P.prefetch('banana');
      assert.strictEqual(nOf(h.audioLog, 'banana'), 1, '新的词仍应预热');
      assert.strictEqual(h.audioLog.length, 2, '实得 ' + JSON.stringify(h.audioLog));
      P.prefetch(''); P.prefetch(null); P.prefetch('！！！');
      assert.strictEqual(h.audioLog.length, 2, '空/非字母数字不该发出 audio/us/undefined.mp3 这类请求');
    }],

    // P3 T13-4 的主证据：预取过 ≠ 已判死。真要说这个词时仍必须再去试 mp3。
    // 若 prefetch 写了 miss[slug]=true，file() 会在入口直接返回 false：audioLog 停在 1 条、
    // speechLog 冒出该词 —— 两条断言都会红，所以这不是永真断言。
    ['P3 预取后 say 仍尝试该 mp3（预取没污染回退）', async () => {
      const h = harness.load(); reset(h);
      const P = h.X.Pron;
      P.prefetch('grape');
      assert.strictEqual(nOf(h.audioLog, 'grape'), 1, '预取自身发了 1 条请求');
      P.say('grape', 'en-US', {}); await h.advance(1500);
      assert.strictEqual(nOf(h.audioLog, 'grape'), 2, 'say 必须再试一次 mp3：预取不得把词写进 miss');
      assert.strictEqual(h.speechLog.length, 0, '文件可播时不该降级到浏览器 TTS');
    }],

    // P4 预取的构造失败（stub 造不出"加载失败"，见报告）必须被吞掉，且不留后遗症
    ['P4 Audio 构造被炸时静默失败，且不因此永久降级该词', async () => {
      const h = harness.load(); reset(h);
      const P = h.X.Pron, Real = h.sandbox.Audio;
      h.sandbox.Audio = function(){ throw new Error('stub: Audio 构造不可用'); };
      P.prefetch('melon'); P.prefetch('kiwi');   // 不得把异常抛给出题路径
      h.sandbox.Audio = Real;
      assert.strictEqual(h.audioLog.length, 0, '构造失败时不该有请求');
      assert.strictEqual(h.speechLog.length, 0, '预取失败不该出声/降级（静默，仍靠现有回退）');
      P.say('melon', 'en-US', {}); await h.advance(1500);
      assert.strictEqual(nOf(h.audioLog, 'melon'), 1, '一次失败的预取不得把好文件永久打成 miss');
    }],

    // P5 钉住实现本身：miss 只有 file() 的 onerror（code 3/4）能写，所以预取必须
    // 既没有回调也没有 play —— 有回调就有写 miss 的通道，有 play 就会抢正在读的那句。
    ['P5 预取对象 preload=auto、零回调、从未 play', () => {
      const h = harness.load(); reset(h);
      const Real = h.sandbox.Audio, made = [];
      let plays = 0;
      h.sandbox.Audio = function(src){
        Real.call(this, src); made.push(this);
        const p = this.play; this.play = function(){ plays++; return p.call(this); };
      };
      h.X.Pron.prefetch('cherry');
      h.sandbox.Audio = Real;
      assert.strictEqual(made.length, 1, '应只构造一个预热对象');
      const a = made[0];
      assert.strictEqual(a.preload, 'auto', '预热靠 preload=auto 让浏览器提前取文件');
      assert.strictEqual(a.onerror, null, '预取不得挂 onerror：那是写 miss 的唯一通道');
      assert.strictEqual(a.onended, null, '预取不该挂任何播放回调');
      assert.strictEqual(plays, 0, '预取绝不 play()：不能和正在朗读的词抢声道');
    }],

    // P6 URL 规则复用 Pron 内部的 QS（T13-1）：https 带批次号，file:// 必须不带查询串。
    // QS 在 IIFE 加载时算一次，所以换协议只能重新 load（= harness 的 reload 姿势）。
    ['P6 http 带批次号 / file:// 不带查询串', () => {
      const hs = harness.load({ protocol: 'https:' }); reset(hs);
      hs.X.Pron.prefetch('lemon');
      assert.strictEqual(hs.audioLog[0], mp3('lemon') + '?v=' + AV, 'https 下应带 ?v=批次号，实得 ' + hs.audioLog[0]);
      const hf = harness.load({ protocol: 'file:' }); reset(hf);
      hf.X.Pron.prefetch('lemon');
      assert.strictEqual(hf.audioLog[0], mp3('lemon'), 'file:// 下查询串会打断本地文件查找，必须不带');
    }],

    // P7 复习出题（本次要治的首点空等就在这里）：预热本组后两个词，重出题不重发
    ['P7 复习出题预热接下来两词，反复出题不重复发', () => {
      const h = harness.load(); const X = h.X; X.Store.data = {};
      seedDue(X, h.getNow, 6);
      X.G.hp = X.G.maxHp;
      reset(h);
      X.startReview();   // 同步 → startReviewGroup → reviewAsk
      const r = X.G.round;
      assert.strictEqual(r.idx, 0, '首题应从本组第 1 词开始');
      const g1 = r.words.map(w => w.w);
      assert.strictEqual(nOf(h.audioLog, g1[1]), 1, '下一词应被预热：' + JSON.stringify(h.audioLog));
      assert.strictEqual(nOf(h.audioLog, g1[2]), 1, '下下词应被预热');
      assert.strictEqual(nOf(h.audioLog, g1[0]), 0, '正在被读的词由 say 负责，预取不该重复发（T13-2）');
      // 答对 → 冷却后出第 2 题：此时"后两词"只剩 g1[2]（已 warm）→ 一条新请求都不该发
      X.G.cooldown = 0;
      X.reviewAnswer(X.G.options.find(o => o.correct));
      X.G.cooldown = 0;
      X.update(0.05, 0.05);
      assert.strictEqual(X.G.round.idx, 1, '内核应推进到本组第 2 词');
      assert.strictEqual(h.audioLog.length, 2, '第二次出题不得重复预热同一批文件：' + JSON.stringify(h.audioLog));
    }],

    // P8 通关页 mini：显示 10 张回顾卡，判定集只有 ≤3 张（RULING T7-7）。
    // 只 warm 判定集 —— 集外的惰性卡点了只重听、永远不会被"要求去点"。
    ['P8 mini 只预热判定集，集外惰性卡不发请求', () => {
      const h = harness.load(); const X = h.X; X.Store.data = {};
      const words = ['apple','banana','orange','grape','lemon','melon','peach','plum','pear','kiwi']
        .map(w => ({ w, es:['🍎'] }));
      X.G.levelWords = words;
      X.G.lastWordsRef = words.slice(0, 3);   // showClear 的判定集来源：刚被击败那只的词表
      X.G.stars = 3;
      reset(h);
      X.showClear();
      const qz = X.G.clear.quiz;
      const judged = qz.round.words.map(w => w.w);
      assert.ok(judged.length >= 1 && judged.length <= 3, '判定集仍受 MINI_QUIZ_MAX 约束');
      judged.forEach(w => assert.strictEqual(nOf(h.audioLog, w), 1, '判定集里的卡都可能被点，应预热：' + w));
      words.filter(w => judged.indexOf(w.w) < 0).forEach(w =>
        assert.strictEqual(nOf(h.audioLog, w.w), 0, '判定集外的卡不该发请求：' + w.w));
      assert.ok(judged.every(w => X.miniInQuiz(qz, { w })), '用例的判定集口径应与 miniInQuiz 一致');
    }],

    // P9 战斗出题同样预热"下一只/下一题要问的词"，且不动内核
    ['P9 战斗出题预热接下来两词', () => {
      const h = harness.load(); const X = h.X; X.Store.data = {};
      reset(h);
      X.startSelectedLevel(0);
      for (let i = 0; i < 60 && X.G.state === 'intro'; i++) X.update(0.05, 0.05);
      assert.strictEqual(X.G.state, 'play', 'intro 跑完应进入 ask()');
      const r = X.G.round;
      assert.strictEqual(r.idx, 0);
      assert.strictEqual(r.words.length, 3, '第 1 只怪兽仍是 3 词（本任务不改玩法）');
      r.words.slice(1, 3).forEach(w =>
        assert.strictEqual(nOf(h.audioLog, w.w), 1, '应预热接下来的词：' + w.w));
      assert.strictEqual(nOf(h.audioLog, r.words[0].w), 0, '正在读的词由 say 负责，预取不重复');
    }],
  ],
};
