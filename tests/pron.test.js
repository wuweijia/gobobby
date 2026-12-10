// Pron 回归用例：庆祝流程里被打断/超时/被拦的单词不应被永久降级到浏览器 TTS，
// 只有文件真缺失（media error code 3/4）才记住并回退。迁入自 /tmp/pron-test.js 的 T1–T6，
// 但改为跑在整段脚本沙箱（harness.load().X.Pron）之上，用 audioLog/speechLog + advance 驱动。
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const harness = require('./harness');

// 批次号 AV 从 index.html 实时读取（当前 'el2'），工具每次重生成会 +1，测试须对该值宽容。
const AV = (fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')
  .match(/const AV = '([^']+)'/) || [])[1];
if (!AV) throw new Error('无法从 index.html 读取 const AV = ... 批次号');

const mp3For = (w) => 'audio/us/' + w.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') + '.mp3?v=' + AV;
const count = (log, w) => log.filter(s => s === mp3For(w)).length;
// 只观测本次用例期间的行为，屏蔽 load() 引导阶段可能写入的日志。
const reset = (h) => { h.audioLog.length = 0; h.speechLog.length = 0; };

module.exports = {
  name: 'pron',
  cases: [
    // T1：朗读被打断（庆祝流程里的 Pron.stop / 紧跟的新句子），之后同一个词应继续用 mp3，且不误降级
    ['T1 打断后仍用 mp3', async () => {
      const h = harness.load(); const P = h.X.Pron; reset(h);
      P.say('butter', 'en-US', {}); await h.advance(200); P.stop(); await h.advance(6000);
      P.say('butter', 'en-US', {}); await h.advance(1500);
      assert.strictEqual(count(h.audioLog, 'butter'), 2, 'mp3 尝试应 2 次');
      assert.strictEqual(h.speechLog.length, 0, '打断不应降级到浏览器 TTS');
    }],
    // T2：首次播放被 autoplay 拦截（NotAllowedError）后，解锁时应重试 mp3 而不是永久降级
    ['T2 autoplay 被拦后仍重试 mp3', async () => {
      const h = harness.load(); const P = h.X.Pron; reset(h);
      h.setAudioMode('reject'); P.say('rabbit', 'en-US', {}); await h.advance(1500);
      h.setAudioMode('ok'); P.say('rabbit', 'en-US', {}); await h.advance(1500);
      assert.strictEqual(count(h.audioLog, 'rabbit'), 2, '被拦后下次仍应重试 mp3');
    }],
    // T3：文件真缺失（media error code 4）应记住并回退浏览器 TTS，保证不漏哑
    ['T3 文件真缺失回退浏览器 TTS', async () => {
      const h = harness.load(); const P = h.X.Pron; reset(h);
      h.setAudioMode('missing');
      P.say('zzz-missing', 'en-US', {}); await h.advance(1500);
      P.say('zzz-missing', 'en-US', {}); await h.advance(1500);
      assert.ok(h.speechLog.length >= 1, '缺失词应降级到浏览器 TTS');
      assert.ok(h.speechLog.indexOf('zzz-missing') >= 0, '回退文本应为该词');
      // 记住 miss 后，第二次 say 不再重复尝试 mp3
      assert.strictEqual(count(h.audioLog, 'zzz-missing'), 1, '真缺失应只尝试一次 mp3 后记住');
    }],
    // T4：cheer 连续朗读（Great job! + 逐词 cancel:false 排队）顺序正确且全用 mp3
    ['T4 庆祝连读顺序正确且全用 mp3', async () => {
      const h = harness.load(); const P = h.X.Pron; reset(h);
      P.say('Great job!', 'en-US', { rate: 0.9, pitch: 1.2 });
      for (const w of ['butter', 'orange', 'rabbit']) {
        await h.advance(1600);
        P.say(w, 'en-US', { rate: 0.78, pitch: 1.02, cancel: false });
      }
      await h.advance(4000);
      const order = h.audioLog.map(s => s.replace('audio/us/', '').replace('.mp3?v=' + AV, '')).join(',');
      assert.strictEqual(order, 'great-job,butter,orange,rabbit');
      assert.strictEqual(h.speechLog.length, 0, '连读不应降级到浏览器 TTS');
    }],
    // T5：串行队列不应卡死——两句排队（cancel:false）应在音频时长内播完，isBusy 归位
    ['T5 串行队列不卡死（isBusy 归位）', async () => {
      const h = harness.load(); const P = h.X.Pron; reset(h);
      P.say('apple', 'en-US', { cancel: false }); P.say('banana', 'en-US', { cancel: false });
      await h.advance(1800);
      assert.strictEqual(P.isBusy(), false, '队列应在 1.8s 内播完');
    }],
    // T6：http(s) 下 URL 必须带批次版本号；file:// 下不能带（会打断本地文件查找）
    ['T6 http 带版本号 / file:// 不带', async () => {
      const hs = harness.load({ protocol: 'https:' }); reset(hs);
      hs.X.Pron.say('lemon', 'en-US', {}); await hs.advance(1200);
      assert.strictEqual(hs.audioLog.length, 1, 'https 下应尝试一次 mp3');
      assert.ok(/[?&]v=\w+/.test(hs.audioLog[0] || ''), 'https 应带 ?v=批次号');
      const hf = harness.load({ protocol: 'file:' }); reset(hf);
      hf.X.Pron.say('lemon', 'en-US', {}); await hf.advance(1200);
      assert.strictEqual(hf.audioLog.length, 1, 'file:// 下应尝试一次 mp3');
      assert.ok((hf.audioLog[0] || '').indexOf('?') < 0, 'file:// 不应带查询串');
    }],
    // T7 战斗答错的语音编排（用户反馈"答错时多个音频交织、听不清主次"）：
    // 反击命中点 hitAt=0.58s 的 Pron.say('Ouch!') 会无条件 stop() 掐断 0s 起播的
    // 'Oops, try again!'（1.489s ÷ rate 0.82 = 1.82s，只播到 32%），把教学语音切成半句；
    // 同题第二次错时 0s 播的是目标单词，被掐掉的正是孩子最该听清的那一遍。
    // 编排改为「反击独占」：答错瞬间不说话 → 0.58s 一句说完的 'Ouch!'（0.812s，到 1.39s）
    // → 1.48s counter 收尾完整重读单词。每一句都播得完，任一时刻只有一条语音。
    // 每一步都要 await 放行微任务：Pron 的 enqueue 走 Promise 链，真机上靠 rAF 之间的轮次
    // 落地，而同步 update 循环会把上一句的任务饿死（gen 已 +1 → 该句根本不发声）。
    ['T7 战斗答错：答错瞬间不说话，反击独占一条 Ouch!，收尾完整重读单词', async () => {
      const h = harness.load(); const X = h.X;
      const heard = () => h.audioLog.map(s => s.replace('audio/us/', '').replace('.mp3?v=' + AV, ''));
      const step = async (n, stopWhen) => {
        for (let i = 0; i < n && !stopWhen(); i++){
          X.update(0.05, 0.05);
          await h.advance(0);
        }
      };
      X.Store.data = {}; X.Store.settings = {}; X.G.hp = X.G.maxHp;
      h.seedSeen();   // 初见拍不出三选一（§P0-1 修订）：本用例钉的是答错后的语音编排
      X.startSelectedLevel(0);
      await step(80, () => X.G.state === 'play');
      assert.strictEqual(X.G.state, 'play', 'fixture: 走位+初见拍子结束应进入作答态');
      await h.advance(4000);              // 让出题的读词/复读彻底播完，别混进下面的窗口
      reset(h);
      X.G.pendingSpeak = false;           // 补读通道关掉：否则 play 分支会另起一次 echo
      const word = X.G.question.word.w;
      const bad = X.G.options.find(o => !o.correct && o.state === 'idle');
      assert.ok(bad, 'fixture: 应有可点的错误卡');
      X.G.cooldown = 0;
      X.answer(bad);
      await h.advance(0);
      assert.deepStrictEqual(heard(), [],
        '答错瞬间不得请求任何语音：0.58s 的反击 stop() 必然把这句掐在半句');
      assert.strictEqual(X.G.state, 'counter', 'fixture: 答错应进入反击');
      await step(30, () => X.G.counter && X.G.counter.didHit);
      await h.advance(0);
      assert.deepStrictEqual(heard(), [X.Pron.slug('Ouch!')],
        '反击命中点必须恰好一句 Ouch!（0.812s < 剩余 0.9s 收招，播得完）');
      await step(60, () => X.G.state !== 'counter');
      assert.strictEqual(X.G.state, 'play', 'fixture: 反击应走完');
      await h.advance(0);
      assert.deepStrictEqual(heard(), [X.Pron.slug('Ouch!'), X.Pron.slug(word)],
        '反击收尾只补读目标单词这一条，且此时语音通道已空闲 → 单词永远播得完');
      assert.strictEqual(h.speechLog.length, 0, '全程不得混入浏览器 TTS 系统音');
    }],
    // T8 复习答错的 'Oops, try again!' 必须保留：复习路径没有 monsterCounter（:3406 空怪兽壳），
    // 没人会掐它（T7 删的只是战斗里注定被截断的那一处）。
    // 这条在改动前后都应为绿——它是防「把两处一起删掉」的 characterization 锁。
    ['T8 复习答错仍完整说 Oops, try again!（无反击抢占）', async () => {
      const h = harness.load(); const X = h.X;
      X.Store.data = {}; X.Store.settings = {}; X.G.hp = X.G.maxHp;
      // startReview 只吃 Store.dueWords（到期且 stage<5），所以必须种到期词才能出题
      const pool = [...new Map(X.LEVELS.flatMap(l => l.groups.flatMap(g => X.BANK[g] || []))
        .filter(X.wordUsable).map(w => [w.w, w])).values()].slice(0, 3);
      const now = h.getNow();
      pool.forEach((w, i) => { X.Store.data[w.w] = { seen:1, ok:1, streak:0, stage:1, due: now - 5000 - i }; });
      X.startReview();
      assert.strictEqual(X.G.state, 'play', 'fixture: 复习应能出题');
      await h.advance(4000);              // 出题读词播完再开测
      reset(h);
      const bad = X.G.options.find(o => !o.correct && o.state === 'idle');
      assert.ok(bad, 'fixture: 复习题应有错误卡');
      X.G.cooldown = 0;
      X.reviewAnswer(bad);
      await h.advance(50);
      assert.ok(h.audioLog.some(s => s.indexOf(X.Pron.slug('Oops, try again!')) >= 0),
        '复习答错的安慰语不能被 T7 的编排改动连带删掉');
      assert.strictEqual(h.speechLog.length, 0, '该文本有预生成 mp3，不该降级');
    }],
  ],
};
