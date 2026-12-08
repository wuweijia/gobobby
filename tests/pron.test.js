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
  ],
};
