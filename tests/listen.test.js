const assert = require('assert');
const harness = require('./harness');

// 2026-12-09 用户裁定：出题态的发音喇叭不再悬在怪兽头顶，改放「三张卡正上方居中」。
// 唯一的致命风险是命中框：onPointer 里 L.listen 的判定排在卡片之前
// （index.html:6977-6991），矩形一旦压到卡片上沿，中间那张卡的上沿点击就会被喇叭偷走
// ——孩子点卡不答题、只重听单词。故逐档视口钉死「零重叠 + 底边夹在卡片顶之上」。
const VIEWPORTS = [[360,691],[320,568],[390,844],[430,932],[768,1024],[1024,768],
                   [740,360],[691,360],[844,390]];

function playFrame(w, h){
  const hh = harness.load();
  hh.sandbox.window.innerWidth = w; hh.sandbox.window.innerHeight = h;
  hh.X.resize();
  hh.X.Store.data = {}; hh.X.Store.settings = {};
  hh.X.startSelectedLevel(0); hh.X.ask();
  hh.X.G.state = 'play'; hh.X.G.sentenceText = null;
  hh.X.render();
  return hh;
}

module.exports = {
  name: 'listen',
  cases: [
    ['出题态喇叭：水平居中、落在卡片带内、与三张卡零重叠（9 档视口）', () => {
      const EPS = 1e-6;
      for (const [w, h] of VIEWPORTS){
        const { X } = playFrame(w, h);
        const L = X.L, r = L.listen;
        assert.ok(r, `${w}x${h}：出题态必须有发音入口`);
        const cx = r.x + r.w/2, cy = r.y + r.h/2;
        assert.ok(Math.abs(cx - w/2) <= 1, `${w}x${h}：喇叭中心 x=${cx.toFixed(1)} 必须居中于屏幕`);
        assert.ok(cy >= L.optTop, `${w}x${h}：喇叭中心 y=${cy.toFixed(1)} 必须落进卡片带（optTop=${L.optTop.toFixed(1)}），不得仍悬在怪兽头顶`);
        assert.ok(r.y >= 0 && r.y + r.h <= h, `${w}x${h}：喇叭越出屏幕上下缘`);
        assert.ok(r.x >= 0 && r.x + r.w <= w, `${w}x${h}：喇叭越出屏幕左右缘`);
        for (let i = 0; i < L.options.length; i++){
          const o = L.options[i];
          const overlap = r.x < o.x + o.w - EPS && r.x + r.w > o.x + EPS
                       && r.y < o.y + o.h - EPS && r.y + r.h > o.y + EPS;
          assert.ok(!overlap, `${w}x${h}：命中框与第 ${i+1} 张卡重叠，会偷走卡片点击`);
        }
        assert.ok(r.y + r.h <= L.options[0].y + EPS,
          `${w}x${h}：命中框底边 ${r.y + r.h} 必须不越过卡片顶 ${L.options[0].y}`);
      }
    }],
    ['命中框不小于 44pt（Apple HIG），矮横屏也不许缩成点不准', () => {
      for (const [w, h] of VIEWPORTS){
        const { X } = playFrame(w, h);
        const r = X.L.listen;
        assert.ok(r.w >= 44 && r.h >= 44,
          `${w}x${h}：命中框 ${r.w.toFixed(1)}x${r.h.toFixed(1)} 小于 44pt`);
      }
    }],
    ['recover 态仍是怪兽头顶的单词气泡：锚在 m.x，不跟着喇叭下来', () => {
      const { X } = playFrame(360, 691);
      X.G.state = 'recover';
      X.render();
      const r = X.L.listen, m = X.G.monster;
      assert.ok(r, 'recover 态单词气泡必须仍是发音入口');
      assert.ok(Math.abs((r.x + r.w/2) - m.x) <= 1,
        `气泡中心 x=${(r.x + r.w/2).toFixed(1)} 必须跟着怪兽 m.x=${m.x.toFixed(1)}`);
      assert.ok(r.y + r.h < X.L.optTop, '气泡不得落进卡片带——它就是单词本身，仍在头顶展示');
    }],
    // 非战斗态下 L.listen 是上一帧的残值（只有 computeLayout 会清它），真正的契约是
    // onPointer 只在 play/recover 分支消费它（index.html:7100）。这里不能笼统断言"点下去没声音"：
    // title 态点任意位置都会翻页并预热 TTS，cheer 态点按钮也会发声——那些是合法按钮。
    // 所以把当前题面换成一个真实词库里不存在的哨兵词：残值一旦被 listen 分支吃掉，
    // 哨兵必然出现在音频/语音日志里；别的处理器永远说不出它。
    ['非战斗态不吃 L.listen 残值：title / select / cheer 各自试一次', () => {
      const SENTINEL = '__stale-listen-rect__';
      const { X, audioLog, speechLog } = playFrame(360, 691);
      const stale = Object.assign({}, X.L.listen);
      const cx = stale.x + stale.w/2, cy = stale.y + stale.h/2;
      for (const st of ['title', 'select', 'cheer']){
        X.G.state = st;
        X.render();
        if (st === 'cheer' && !X.G.cheer) X.startCheer(3);
        if (!X.G.question) X.ask();
        X.G.question = Object.assign({}, X.G.question, { word: { w: SENTINEL } });
        const a = audioLog.slice(), sp = speechLog.slice();
        X.onPointer(cx, cy);
        assert.ok(!audioLog.slice(a.length).some(s => String(s).includes(SENTINEL)),
          `${st} 态点旧喇叭位重听了哨兵词——残值被吃掉了`);
        assert.ok(!speechLog.slice(sp.length).some(t => String(t).includes(SENTINEL)),
          `${st} 态点旧喇叭位走了哨兵词的 TTS——残值被吃掉了`);
      }
    }],
  ],
};
