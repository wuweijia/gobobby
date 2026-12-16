const assert = require('assert');
const fs = require('fs');
const path = require('path');
const harness = require('./harness');

// 2026-12-14 用户需求：「奥特曼被打死 应该有个语音说 你被打败了」
// 已确认的三条设计决定（AskUserQuestion）：
//   ① 语言 = 英文语音 + 中文屏幕字（全游戏台词都是英文美音，混一句中文会同时破语言和音色）
//   ② 时刻 = 掉最后一颗心那一刻（不是进补救页时——那读起来像页面旁白，不像被打败）
//   ③ 音频 = 本次只接代码与词表，mp3 等用户点头再跑 tools/gen-audio.py
//
// 钉住的契约：
// A. 致命一击（hp 1→0）说 'Oh no! You got beat!'，且**不再**叠 'Ouch!'。
//    Pron.say 默认先 stop()，两句会互相掐掉半句；排队则失败瞬间拖成 2s，孩子早点了下一步。
// B. 非致命挨打（hp 3→2）仍只说 'Ouch!'——这是 pron.test.js T7「反击独占一条 Ouch!」的既有编排，
//    不能被本条连带改掉；同时屏幕字不得出现（否则每挨一下都跳「被打败了」）。
// C. 护盾挡下最后一击时两句都不说：shieldSaves 分支提前 return，只留 unlock 音效与 you-did-it 屏幕字。
// D. 屏幕字是「奥特曼被打败了!」，画在奥特曼上方：不压 HUD 心带（血量必须一直读得到）、
//    不压单词卡带（单词永远是画面里最亮的一块）、整块不出屏、字号有地板、进补救页前自清。
// E. 纯表现层：hp 归零、反击收势后进 remedy、掉心与星级时序一律不变。
// F. 台词文本必须逐字出现在 tools/gen-audio.py 的 PHRASES 里——不一致 → slug 对不上 →
//    Pron 记 miss 并永久降级到浏览器 TTS（混声），而且没人会发现。
const DT = 1/60;
// 与 chase.test.js 同一组视口：屏幕字的横向/纵向安全带必须对全部目标设备成立，
// 而不是只对我随手挑的那一档成立。
const VIEWPORTS = [[360,691],[320,568],[375,812],[768,1024],[1024,768],[900,300]];
const LINE_EN = 'Oh no! You got beat!';
const LINE_ZH = '奥特曼被打败了!';
const AV = (fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')
  .match(/const AV = '([^']+)'/) || [])[1];

async function boot(w, hh){
  const h = harness.load();
  h.sandbox.window.innerWidth = w; h.sandbox.window.innerHeight = hh;
  h.X.resize();
  h.X.Store.data = {}; h.X.Store.settings = {};
  h.X.G.hp = h.X.G.maxHp; h.X.G.soundOn = true;
  harness.seedSeen(h.X, h.X.ALL_WORDS);
  h.X.startSelectedLevel(0);
  let guard = 0;
  while (guard++ < 400 && h.X.G.state !== 'play'){ h.X.update(DT, DT); await h.advance(0); }
  assert.strictEqual(h.X.G.state, 'play', '夹具没有进入作答态');
  for (let i = 0; i < 200 && h.X.G.cooldown > 0; i++){ h.X.update(DT, DT); await h.advance(0); }
  await h.advance(4000);                    // 让出题的读词彻底播完，别混进下面的窗口
  h.audioLog.length = 0; h.speechLog.length = 0;   // 只看本次窗口内的发声
  return h;
}

// 把 hp 摆到指定值并答错一题，驱动到反击命中（didHit）那一刻。
// shieldLeft 显式置 0：默认一面盾会把 hp=1 的这一下整颗挡掉，用例就测不到致命分支了。
// 每帧都要 await 放行微任务：Pron 的 enqueue 走 Promise 链，同步 update 循环会让句子根本不发声
// （见 pron.test.js T7 的同款注释）。
async function fatalHit(h, hp){
  const X = h.X;
  X.G.hp = hp;
  X.G.shieldLeft = 0;
  const bad = X.G.options.find(o => !o.correct && o.state === 'idle');
  assert.ok(bad, '夹具: 应有可点的错误卡');
  X.G.cooldown = 0;
  X.answer(bad);
  assert.strictEqual(X.G.state, 'counter', '答错应进入反击');
  let frames = 0;
  while (frames++ < 200 && !(X.G.counter && X.G.counter.didHit)){
    X.update(DT, DT);
    await h.advance(0);
  }
  assert.ok(X.G.counter && X.G.counter.didHit, '反击从未命中');
  await h.advance(0);
  return X;
}

// audioLog 里的 mp3 请求 → slug（与 pron.test.js 的 heard() 同口径）
const heard = h => h.audioLog.map(s => s.replace('audio/us/', '').replace('.mp3?v=' + AV, ''));

module.exports = {
  name: 'defeat-voice',
  cases: [
    ['致命一击说「Oh no! You got beat!」，且不再叠 Ouch!', async () => {
      const h = await boot(375, 812);
      const X = await fatalHit(h, 1);
      assert.strictEqual(X.G.hp, 0, '夹具: 这一击应把最后一颗心打掉');
      const got = heard(h);
      assert.ok(got.includes(X.Pron.slug(LINE_EN)),
        `掉最后一颗心时没有说「${LINE_EN}」，实际发声序列: ${JSON.stringify(got)}`);
      assert.deepStrictEqual(got.filter(s => s === X.Pron.slug('Ouch!')), [],
        `致命一击仍在喊 Ouch!：两句会被 Pron.say 的 stop() 互相掐掉，实际: ${JSON.stringify(got)}`);
    }],
    ['非致命挨打仍只喊 Ouch!，且不跳「被打败了」屏幕字', async () => {
      const h = await boot(375, 812);
      const X = await fatalHit(h, h.X.G.maxHp);   // 满血挨一下：3→2
      assert.strictEqual(X.G.hp, X.G.maxHp - 1, '夹具: 只该掉一颗心');
      const got = heard(h);
      assert.strictEqual(got.filter(s => s === X.Pron.slug('Ouch!')).length, 1,
        `非致命挨打应恰好一句 Ouch!（T7 的反击独占编排），实际: ${JSON.stringify(got)}`);
      assert.ok(!got.some(s => s === X.Pron.slug(LINE_EN)),
        '没打死就喊「被打败了」：每挨一下都报失败，孩子会被劝退');
      assert.strictEqual(X.G.defeatFx, null, '没掉最后一颗心就挂了 defeatFx');
    }],
    ['护盾挡下最后一击：两句都不说，也不挂屏幕字', async () => {
      const h = await boot(375, 812);
      const X = h.X;
      X.G.hp = 1;
      X.G.shieldLeft = 1;                        // 关键：盾还在，这一击必须被整颗挡下
      const bad = X.G.options.find(o => !o.correct && o.state === 'idle');
      X.G.cooldown = 0;
      X.answer(bad);
      let frames = 0;
      while (frames++ < 200 && !(X.G.counter && X.G.counter.didHit)){ X.update(DT, DT); await h.advance(0); }
      assert.ok(X.G.counter && X.G.counter.didHit, '夹具: 反击应命中（只是被挡）');
      await h.advance(0);
      assert.strictEqual(X.G.hp, 1, '护盾挡下却掉了血：§P1-4 的契约被破坏');
      assert.strictEqual(X.G.shieldLeft, 0, '护盾没有被消耗');
      const got = heard(h);
      assert.ok(!got.some(s => s === X.Pron.slug(LINE_EN)), '被盾挡下还喊「被打败了」');
      assert.ok(!got.some(s => s === X.Pron.slug('Ouch!')), '被盾挡下还喊 Ouch!（挡下不该像又挨了一下）');
      assert.strictEqual(X.G.defeatFx, null, 'G.defeatFx 未初始化或没清干净（应为 null）');
    }],
    ['屏幕字「奥特曼被打败了!」：六档视口都落在心带与卡片带之间、整块不出屏、到点自清', async () => {
      // 判据走 textState（fillText 的锚点/字号/实测宽都被登记），因为沙箱不建模 transform，
      // 只能验「写进 ctx 的坐标」这一层。注意 measureText 是假口径（长度×10），
      // 真实 CJK 宽度下的左右收口必须靠浏览器截图验收——这条不是全证。
      for (const [w, hh] of VIEWPORTS){
        const h = await boot(w, hh);
        const X = await fatalHit(h, 1);
        assert.ok(X.G.defeatFx, `${w}x${hh} 致命一击后没有 G.defeatFx：中文屏幕字缺失`);
        X.render();
        assert.ok(h.textLog.includes(LINE_ZH),
          `${w}x${hh} 画面里没有「${LINE_ZH}」这行字（textLog 末 12 条: ${JSON.stringify(h.textLog.slice(-12))}）`);
        const t = h.textState.filter(s => s.t === LINE_ZH).pop();
        assert.ok(t.size >= 10, `${w}x${hh} 屏幕字只有 ${t.size}px：低于可读地板，画了等于没画`);
        const hb = X.L.hearts.reduce((m, r) => Math.max(m, r.y + r.h), 0);
        assert.ok(t.y >= hb, `${w}x${hh} 屏幕字 y=${t.y.toFixed(1)} 压到 HUD 心带（底边 ${hb.toFixed(1)}）：血量必须一直读得到`);
        const ct = X.L.options[0].y;
        assert.ok(t.y <= ct, `${w}x${hh} 屏幕字 y=${t.y.toFixed(1)} 压到单词卡带（顶边 ${ct.toFixed(1)}）：单词必须是最亮的一块`);
        assert.ok(t.x - t.w/2 >= 0 && t.x + t.w/2 <= w,
          `${w}x${hh} 屏幕字横向出屏：中心 ${t.x.toFixed(1)}、宽 ${t.w.toFixed(1)}、屏宽 ${w}`);
      }
      // 自清：演出必须短于反击余韵，进补救页时已经收干净，不与 "LET'S REVIEW" 叠字
      const h = await boot(360, 691);
      const X = await fatalHit(h, 1);
      // 自清与进页发生在同一帧（命中 0.58s + 收势 0.9s = 1.48s），所以不能问"循环结束时"的状态，
      // 要问的是：补救页打开的那一刻，屏幕字必须已经收干净——否则红字会叠在页面标题上。
      let frames = 0, clearedAt = -1;
      while (frames++ < 400){
        X.update(DT, DT);
        await h.advance(0);
        if (clearedAt < 0 && !X.G.defeatFx) clearedAt = frames;
        if (X.G.state === 'remedy') break;
      }
      assert.ok(clearedAt > 0, `defeatFx 跑了 ${(frames*DT).toFixed(2)}s 仍未自清`);
      assert.ok(clearedAt * DT <= 1.2, `defeatFx 活了 ${(clearedAt*DT).toFixed(2)}s：反击余韵只有 0.9s，太长会盖住补救页`);
      assert.strictEqual(X.G.state, 'remedy', '致命一击后应进补救复习页（本条只动表现，不动流程）');
      assert.strictEqual(X.G.defeatFx, null, '进补救页时屏幕字还挂着：会与页面标题叠字');
    }],
    ['音频词表契约：台词逐字列在 tools/gen-audio.py 的 PHRASES 里', () => {
      const py = fs.readFileSync(path.join(__dirname, '..', 'tools', 'gen-audio.py'), 'utf8');
      assert.ok(py.includes('"' + LINE_EN + '"'),
        `「${LINE_EN}」没进 gen-audio.py 的 PHRASES：slug 对不上 → 永久降级浏览器 TTS 混声`);
      // 反向：index.html 里的发声文本必须与词表逐字一致（大小写/感叹号都算）
      const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
      assert.ok(html.includes("'" + LINE_EN + "'"),
        `index.html 里的台词写法与词表不一致（应为 '${LINE_EN}'）`);
    }],
  ],
};
