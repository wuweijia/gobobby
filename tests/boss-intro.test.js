const assert = require('assert');
const fs = require('fs');
const path = require('path');
const harness = require('./harness');

// 2026-12-17 用户需求：「出现大怪兽的时候，比如说通关了几次，要来一个大怪兽的特效。要让人。玩的人知道出现了一个大BOSS。」
// 已确认的设计（用户回复「就按这个方案开工」）：不新增 G.state，Boss 登场复用现有 intro 态把它拉长成
// 约 2.05s 的三拍——警戒拍（红橙单次脉动 + 黄黑斜纹带 + 红橙横幅 BOSS! / 大怪兽来了! + 吼声 + 语音）、
// 冲入拍（Boss 从屏右冲进，落地震屏/缩放/冲击环/白闪）、退场拍（横幅淡出后进 play）。普通怪 0.72s 原样。
//
// 钉住的契约：
// A. 只有 Boss（每关第 3 只）播登场：普通怪 0.72s 照旧、无 Boss 字、不吼不喊。
// B. 演出期间 state 仍是 'intro'（不破坏既有 intro 驱动链），约 2.05s 后回 'play' 并 ask()；
//    hp/hpMax/damage/stars 等玩法数值一律不变。
// C. 横幅几何走纯函数 bossIntroLayout(s)：七档视口都落在 [battleTop, optTop] 战场带内，
//    不压 HUD 心带、不压单词卡带、左右不出屏，主标题/中文副标题都有可读字号地板。
// D. 音效与语音各恰好一次：AudioFX.bossRoar() 一次、'Big boss!' 一次；台词逐字列在
//    tools/gen-audio.py 的 PHRASES 里（与 defeat-voice 同款词表契约，否则 slug 对不上 → 永久混声）。
// E. 落地反馈只触发一次（震屏/缩放/粒子），警戒红晕是单次脉冲（0→峰→0，不频闪）；
//    G.bossIntro 纯表现：exitToSelect 与普通回合都清空。
const DT = 1/60;
const VIEWPORTS = [[360,691],[320,568],[375,812],[768,1024],[1024,768],[900,300],[844,390]];
const BOSS_TITLE = 'BOSS!';
const BOSS_ZH = '大怪兽来了!';
const VOICE_LINE = 'Big boss!';
const AV = (fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')
  .match(/const AV = '([^']+)'/) || [])[1];
const heard = h => h.audioLog.map(s => s.replace('audio/us/', '').replace('.mp3?v=' + AV, ''));

function boot(w, hh){
  const h = harness.load();
  h.sandbox.window.innerWidth = w; h.sandbox.window.innerHeight = hh;
  h.X.resize();
  h.X.Store.data = {}; h.X.Store.settings = {};
  h.X.G.hp = h.X.G.maxHp; h.X.G.soundOn = true;
  harness.seedSeen(h.X, h.X.ALL_WORDS);
  return h;
}

// 把当前怪兽立成 Boss（与 boss.test.js 的 prepBoss 同款）：roundNo=3 → startRound 停在 intro
function startBossIntro(X){
  X.G.state = 'play';
  X.G.levelIdx = 0; X.G.roundNo = 3;
  X.G.levelWords = []; X.G.levelPals = []; X.G.lastWords = []; X.G.lastWordsRef = [];
  X.startRound();
  assert.strictEqual(X.G.state, 'intro', '夹具: startRound 应停在 intro');
  assert.strictEqual(X.G.monster.boss, true, '夹具: 第 3 只必须是 Boss');
}

module.exports = {
  name: 'boss-intro',
  cases: [
    ['普通怪登场保持 0.72s 原样：无 Boss 字、不吼不喊', async () => {
      const h = boot(375, 812);
      const X = h.X;
      let roars = 0;
      const origRoar = X.AudioFX.bossRoar;
      assert.strictEqual(typeof origRoar, 'function', 'AudioFX.bossRoar 未实现：Boss 登场没有吼声');
      X.AudioFX.bossRoar = function(){ roars++; return origRoar.apply(this, arguments); };
      X.startSelectedLevel(0);
      assert.strictEqual(X.G.state, 'intro', '夹具: 开局应在 intro');
      h.audioLog.length = 0; h.speechLog.length = 0;
      assert.strictEqual(X.G.bossIntro, null, '普通怪不该挂 bossIntro');
      let frames = 0, playAt = -1;
      while (frames++ < 200 && X.G.state === 'intro'){
        X.update(DT, DT);
        await h.advance(0);
        if (X.G.bossIntro !== null) assert.fail('普通怪 intro 里出现 bossIntro');
        X.render();
        if (X.G.state === 'play') playAt = frames;
      }
      assert.strictEqual(X.G.state, 'play', '普通怪 intro 没有按时结束');
      const secs = playAt * DT;
      assert.ok(secs > 0.65 && secs < 0.85, `普通怪进场被改成 ${secs.toFixed(2)}s（应保持 0.72s）`);
      assert.ok(!h.textLog.includes(BOSS_TITLE), '普通怪登场画了 BOSS! 横幅');
      assert.ok(!h.textLog.includes(BOSS_ZH), '普通怪登场画了大怪兽来了!');
      assert.strictEqual(roars, 0, '普通怪登场调了 bossRoar');
      assert.ok(!heard(h).includes(X.Pron.slug(VOICE_LINE)), '普通怪登场说了 Big boss!');
    }],
    ['Boss 登场约 2.05s：全程 state 仍是 intro，打出 BOSS! 与大怪兽来了!，结束才进 play 并出题', async () => {
      const h = boot(375, 812);
      const X = h.X;
      startBossIntro(X);
      assert.ok(X.G.bossIntro, 'Boss 登场没有挂 G.bossIntro');
      assert.strictEqual(typeof X.BOSS_INTRO_DUR, 'number', 'BOSS_INTRO_DUR 未导出');
      assert.ok(X.BOSS_INTRO_DUR > 1.5 && X.BOSS_INTRO_DUR < 2.5,
        'Boss 登场时长 ' + X.BOSS_INTRO_DUR + 's 不在合理区间');
      let sawTitle = false, sawZh = false, leftEarly = -1;
      let frames = 0, playAt = -1;
      while (frames++ < 400){
        X.update(DT, DT);
        await h.advance(0);
        if (X.G.state === 'play'){ playAt = frames; break; }
        if (X.G.state !== 'intro' && leftEarly < 0) leftEarly = frames;
        if (frames === 20 || frames === 60){   // 警戒拍与冲入拍各渲染一次
          X.render();
          if (h.textLog.includes(BOSS_TITLE)) sawTitle = true;
          if (h.textLog.includes(BOSS_ZH)) sawZh = true;
        }
      }
      assert.strictEqual(leftEarly, -1, 'Boss 登场没走完就离开了 intro 态');
      assert.strictEqual(X.G.state, 'play', 'Boss 登场没有在合理帧数内进入 play');
      const secs = playAt * DT;
      assert.ok(Math.abs(secs - X.BOSS_INTRO_DUR) <= 0.08,
        `Boss 登场用了 ${secs.toFixed(2)}s，时间轴写着 ${X.BOSS_INTRO_DUR}s`);
      assert.ok(sawTitle, 'Boss 登场画面里没有 BOSS!');
      assert.ok(sawZh, 'Boss 登场画面里没有大怪兽来了!');
      assert.strictEqual(X.G.bossIntro, null, '进入 play 后 G.bossIntro 未清空');
      assert.ok(X.G.question && X.G.options.length > 0, 'Boss 登场结束后没有调 ask() 出题');
      assert.strictEqual(X.G.monster.hp, 4, '登场演出改了 Boss 血量');
      assert.strictEqual(X.G.monster.hpMax, 4, '登场演出改了 Boss 血量上限');
    }],
    ['横幅几何：七档视口都落在战场带内、不压 HUD 与卡片带、不出屏、字号有地板', async () => {
      for (const [w, hh] of VIEWPORTS){
        const h = boot(w, hh);
        const X = h.X;
        startBossIntro(X);
        assert.strictEqual(typeof X.bossIntroLayout, 'function', 'bossIntroLayout 未实现/未导出');
        const lay = X.bossIntroLayout(X.viewScale());
        assert.ok(lay, `${w}x${hh} 算不出 Boss 横幅布局`);
        assert.ok(lay.x >= 0 && lay.x + lay.w <= w,
          `${w}x${hh} 横幅横向出屏: x=${lay.x.toFixed(1)} w=${lay.w.toFixed(1)}`);
        assert.ok(lay.y >= X.L.battleTop,
          `${w}x${hh} 横幅顶边 ${lay.y.toFixed(1)} 越进 HUD 带（battleTop ${X.L.battleTop.toFixed(1)}）`);
        assert.ok(lay.y + lay.h <= X.L.optTop,
          `${w}x${hh} 横幅底边 ${(lay.y + lay.h).toFixed(1)} 压进单词卡带（optTop ${X.L.optTop.toFixed(1)}）`);
        assert.ok(lay.h >= 40, `${w}x${hh} 横幅只有 ${lay.h.toFixed(1)}px 高，不够显眼`);
        assert.ok(lay.titleSize >= 24, `${w}x${hh} 标题字号只有 ${lay.titleSize.toFixed(1)}px：低于可读地板`);
        assert.ok(lay.zhSize >= 11, `${w}x${hh} 中文副标题字号只有 ${lay.zhSize.toFixed(1)}px：低于可读地板`);
        assert.ok(lay.bandW > 0 && lay.bandW <= w * 0.16 + 0.01,
          `${w}x${hh} 斜纹带宽度 ${lay.bandW.toFixed(1)}px 过宽`);
        // 真正画一帧：两行字的锚点与字号必须落在横幅版面内（防止布局函数与绘制各算各的）
        for (let i = 0; i < 24; i++){ X.update(DT, DT); await h.advance(0); }
        X.render();
        for (const [text, tag, wantSize] of [[BOSS_TITLE, '标题', lay.titleSize], [BOSS_ZH, '中文副标题', lay.zhSize]]){
          const t = h.textState.filter(s => s.t === text).pop();
          assert.ok(t, `${w}x${hh} 画面里没有${tag}文字 ${text}`);
          assert.ok(t.x >= lay.x && t.x <= lay.x + lay.w,
            `${w}x${hh} ${text} 中心 x=${t.x.toFixed(1)} 落在横幅外`);
          assert.ok(t.y >= lay.y && t.y <= lay.y + lay.h,
            `${w}x${hh} ${text} y=${t.y.toFixed(1)} 落在横幅外`);
          assert.ok(Math.abs(t.size - wantSize) < 0.01,
            `${w}x${hh} ${text} 实际字号 ${t.size}px 与布局 ${wantSize.toFixed(1)}px 不一致`);
        }
      }
    }],
    ['横幅与警示带配色：红橙渐变底板 + 黄描边 + 黄黑斜纹', async () => {
      const h = boot(375, 812);
      const X = h.X;
      startBossIntro(X);
      for (let i = 0; i < 18; i++){ X.update(DT, DT); await h.advance(0); }   // ~0.3s
      X.render();
      const fillGrads = h.styleLog.filter(s => s.k === 'fillStyle' && s.v && s.v.stops)
        .map(s => s.v.stops.map(x => x[1]));
      assert.ok(fillGrads.some(stops => stops.includes('#ff7a3d') && stops.includes('#d81b3c')),
        '横幅底板不是红橙渐变：styleLog 里没找到 #ff7a3d→#d81b3c');
      const strokes = h.styleLog.filter(s => s.k === 'strokeStyle').map(s => s.v);
      assert.ok(strokes.includes('#ffe45c'), '横幅没有黄色亮描边 #ffe45c');
      const fills = h.styleLog.filter(s => s.k === 'fillStyle').map(s => s.v);
      assert.ok(fills.includes('#ffc21a') && fills.includes('#20242e'), '警戒斜纹带不是黄黑两色');
    }],
    ['吼声与语音各一次：Boss 登场恰喊一次 Big boss!，进 play 不复读', async () => {
      const h = boot(375, 812);
      const X = h.X;
      let roars = 0;
      const orig = X.AudioFX.bossRoar;
      assert.strictEqual(typeof orig, 'function', 'AudioFX.bossRoar 未实现');
      X.AudioFX.bossRoar = function(){ roars++; return orig.apply(this, arguments); };
      startBossIntro(X);
      h.audioLog.length = 0; h.speechLog.length = 0;
      let frames = 0;
      while (frames++ < 400 && X.G.state === 'intro'){ X.update(DT, DT); await h.advance(0); }
      assert.strictEqual(X.G.state, 'play', 'Boss 登场没有走完');
      assert.strictEqual(roars, 1, `Boss 登场吼了 ${roars} 次（应恰好 1 次）`);
      const line = X.Pron.slug(VOICE_LINE);
      assert.ok(heard(h).includes(line),
        `Boss 登场没有说「${VOICE_LINE}」，实际音频序列: ${JSON.stringify(heard(h))}`);
      for (let i = 0; i < 60; i++){ X.update(DT, DT); await h.advance(0); }
      assert.strictEqual(heard(h).filter(s => s === line).length, 1,
        'Big boss! 说了不止一次: ' + JSON.stringify(heard(h)));
      assert.strictEqual(roars, 1, 'bossRoar 进了 play 还在响');
    }],
    ['音频词表契约：Big boss! 逐字列在 tools/gen-audio.py 的 PHRASES 里', () => {
      const py = fs.readFileSync(path.join(__dirname, '..', 'tools', 'gen-audio.py'), 'utf8');
      assert.ok(py.includes('"' + VOICE_LINE + '"'),
        `「${VOICE_LINE}」没进 gen-audio.py 的 PHRASES：slug 对不上 → 永久降级浏览器 TTS 混声`);
      const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
      assert.ok(html.includes("'" + VOICE_LINE + "'"),
        `index.html 里的台词写法与词表不一致（应为 '${VOICE_LINE}'）`);
    }],
    ['落地反馈只来一次、警戒红晕是单次脉冲：震屏/缩放/粒子 + 时间轴单调性', async () => {
      const h = boot(360, 691);
      const X = h.X;
      assert.strictEqual(typeof X.bossIntroPose, 'function', 'bossIntroPose 未实现/未导出');
      const DUR = X.BOSS_INTRO_DUR;
      assert.strictEqual(X.bossIntroPose(0).enterK, 0, 't=0 就冲进来了');
      assert.strictEqual(X.bossIntroPose(DUR).enterK, 1, '时间轴结束时还没冲到位');
      // 警戒红晕单次脉冲：0 → 峰 → 0，不能来回抖（频闪）
      let prev = -1, peak = -1, fell = false;
      for (let t = 0; t <= 0.7 + 1e-9; t += 0.02){
        const a = X.bossIntroPose(t).pulseA;
        assert.ok(a >= -1e-9 && a <= 0.8, `pulseA=${a} 越界`);
        if (a >= prev){
          if (fell) assert.fail(`pulseA 在 t=${t.toFixed(2)}s 又回升：不是单次脉冲`);
        } else fell = true;
        prev = a; peak = Math.max(peak, a);
      }
      assert.ok(peak > 0.25, `警戒红晕峰值只有 ${peak.toFixed(2)}：等于没画`);
      assert.ok(X.bossIntroPose(0.7).pulseA < 0.03, '警戒红晕在警戒拍结束没有落回 0');
      // 真跑一遍：震屏只在落地那一刻起跳一次
      startBossIntro(X);
      const s = X.viewScale();
      let shakes = 0, lastShake = 0, landT = -1, sawZoom = false, sawParticles = false, frames = 0;
      while (frames++ < 400 && X.G.state === 'intro'){
        const before = X.G.particles.length;
        X.update(DT, DT);
        await h.advance(0);
        if (X.G.shakeMag > lastShake + 6 * s){ shakes++; landT = frames * DT; }
        lastShake = X.G.shakeMag;
        if (X.G.punchZoom >= 0.02) sawZoom = true;
        if (X.G.particles.length > before + 4) sawParticles = true;
      }
      assert.strictEqual(shakes, 1, `震屏起跳了 ${shakes} 次（应只在落地那一刻一次）`);
      assert.ok(landT > 1.55 && landT < 1.85,
        `落地震屏发生在 ${landT.toFixed(2)}s（冲入拍应在 1.65s 落地）`);
      assert.ok(sawZoom, '落地没有 G.punchZoom 缩放冲击');
      assert.ok(sawParticles, '落地没有冲击粒子');
      assert.strictEqual(X.G.state, 'play', 'Boss 登场没有走完');
      assert.strictEqual(X.G.monster.hp, 4, '演出改了 Boss 血量');
      assert.strictEqual(X.G.monster.hpMax, 4, '演出改了 Boss 血量上限');
      assert.strictEqual(X.bossEnraged(X.G.monster), false, '满血 Boss 不该因登场演出就暴走');
    }],
    ['G.bossIntro 是纯表现：exitToSelect 与普通回合都清空', async () => {
      const h = boot(375, 812);
      const X = h.X;
      startBossIntro(X);
      assert.ok(X.G.bossIntro, '夹具: Boss 登场应挂上 bossIntro');
      X.exitToSelect();
      assert.strictEqual(X.G.state, 'select');
      assert.strictEqual(X.G.bossIntro, null, 'exitToSelect 没清 bossIntro');
      X.G.roundNo = 1;
      X.G.levelWords = []; X.G.levelPals = []; X.G.lastWords = []; X.G.lastWordsRef = [];
      X.startRound();
      assert.strictEqual(X.G.bossIntro, null, '普通回合带了 bossIntro');
    }],
  ],
};
