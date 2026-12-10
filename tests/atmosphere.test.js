const assert = require('assert');
const harness = require('./harness');

// 2026-12-09 用户裁定：背景「太轻松、没有打怪兽的感觉」→ 不换地图，改为在战斗链路叠加
// 紧张氛围层（压暗 + 暗角 + 裂纹 + 余烬），答对瞬间回落明亮。
// 两条底线写成了断言：① 压暗层绝不越过卡片顶（单词必须是画面里最亮的东西）；
// ② 不做整屏实心覆盖、不做单帧跳变（3–6 岁，频闪与忽明忽暗是硬禁忌）。
// 背景本身沙箱画不出像素，这里验的是「覆盖层的几何与 alpha 账」，观感只能靠浏览器截图。
// meet（新词初见拍子）归 HOT：2026-12-10 裁定修订，见 docs/superpowers/specs/
// 2026-12-10-playability-evolution-design.md §P0-1 与 tests/meet.test.js 第 5 条。
const HOT = ['intro', 'meet', 'play', 'counter'];
const COLD = ['title', 'select', 'recover', 'cheer'];
const DT = 1/60;

function battle(){
  const h = harness.load();
  h.sandbox.window.innerWidth = 360; h.sandbox.window.innerHeight = 691;
  h.X.resize();
  h.X.Store.data = {}; h.X.Store.settings = {};
  h.X.startSelectedLevel(0); h.X.ask();
  h.X.G.state = 'play';
  return h;
}
// 跑 seconds 秒的 update，返回每帧的氛围层读数（render 后切片，避免把上一帧的账混进来）
function pump(h, state, seconds){
  const frames = [];
  if (state === 'cheer' && !h.X.G.cheer) h.X.startCheer(3);   // cheer 分支要读 G.cheer，空着会抛
  h.X.G.state = state;
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++){
    h.X.update(DT, DT);
    h.X.G.state = state;   // intro 会自动转 play、cheer 会自动转场：钉住状态只看氛围层
    const rn = h.rectLog.length, tn = h.textState.length;
    h.X.render();
    frames.push({ tension: h.X.G.tension, rects: h.rectLog.slice(rn), texts: h.textState.slice(tn) });
  }
  return frames;
}
const washes = (rs) => rs.filter(r => r.comp === 'multiply');
// 暗角：整屏、渐变、且首 stop 全透明（天空渐变首 stop 不透明，据此区分）
const vignettes = (rs) => rs.filter(r => r.style.kind === 'gradient' && r.w >= 360 && r.h >= 691
  && r.style.stops.length && rgbaAlpha(r.style.stops[0][1]) === 0);
function rgbaAlpha(css){
  const m = /rgba?\(([^)]*)\)/.exec(String(css));
  if (!m) return 1;
  const parts = m[1].split(',').map(s => parseFloat(s.trim()));
  return parts.length >= 4 ? parts[3] : 1;
}

module.exports = {
  name: 'atmosphere',
  cases: [
    ['tension 状态机：战斗链路拉满，其余归零', () => {
      for (const st of HOT){
        const h = battle();
        pump(h, st, 0.5);
        assert.ok(Math.abs(h.X.G.tension - 1) < 1e-6, `${st} 态 tension 必须为 1，实际 ${h.X.G.tension}`);
      }
      for (const st of COLD){
        const h = battle();
        pump(h, 'play', 0.5);
        pump(h, st, 1.0);
        assert.strictEqual(h.X.G.tension, 0, `${st} 态 tension 必须归 0，实际 ${h.X.G.tension}`);
      }
    }],
    ['tension 恒在 [0,1]，且长时间停留不越界', () => {
      const h = battle();
      const fr = pump(h, 'play', 3).concat(pump(h, 'title', 3));
      for (const f of fr){
        assert.ok(f.tension >= 0 && f.tension <= 1, `tension 越界：${f.tension}`);
      }
      assert.strictEqual(fr[fr.length-1].tension, 0);
    }],
    ['上升 0.35s、回落 0.7s：回落必须比压暗慢，不做「啪」一下的黑白跳', () => {
      const h = battle();
      const up = pump(h, 'play', 0.35);
      assert.ok(up[0].tension > 0 && up[0].tension < 0.2, `起步帧不该直接拉满：${up[0].tension}`);
      assert.ok(Math.abs(up[up.length-1].tension - 1) < 1e-6, '0.35s 必须刚好拉满');
      // 每一段都从已知张力起算：上一段把 tension 留在了 1（或 0.5），直接续跑看到的是平台期不是斜坡。
      h.X.G.tension = 0;
      const mid = pump(h, 'play', 0.18);
      assert.ok(mid[mid.length-1].tension > 0.4 && mid[mid.length-1].tension < 0.6,
        `半程应在 0.5 附近，实际 ${mid[mid.length-1].tension}`);
      h.X.G.tension = 1;
      const down = pump(h, 'title', 0.35);
      const after = down[down.length-1].tension;
      assert.ok(after > 0.4 && after < 0.6, `回落半程（0.35s / 0.7s）应约 0.5，实际 ${after}`);
      const full = pump(h, 'title', 0.36);
      assert.strictEqual(full[full.length-1].tension, 0, '再 0.36s 必须归零');
    }],
    ['压暗层：整宽、盖住战场、底边绝不越过卡片顶；alpha 上限 0.55', () => {
      const h = battle();
      const fr = pump(h, 'play', 0.5);
      const last = fr[fr.length-1];
      const ws = washes(last.rects);
      assert.ok(ws.length >= 1, 'tension=1 时必须有压暗层，否则「紧张」无从谈起');
      const L = h.X.L;
      for (const r of ws){
        assert.ok(r.w >= 360, `压暗层必须整宽，实际 w=${r.w}`);
        assert.ok(r.y <= L.battleTop + 1e-6, `压暗层顶到不了战场顶：y=${r.y} vs battleTop=${L.battleTop}`);
        assert.ok(r.y + r.h >= L.groundY, `压暗层没盖住地面：底边 ${r.y + r.h} vs groundY=${L.groundY}`);
        assert.ok(r.y + r.h <= L.options[0].y + 1e-6,
          `压暗层底边 ${r.y + r.h} 越过卡片顶 ${L.options[0].y}——单词会被压暗，可读性底线`);
        assert.ok(r.alpha <= 0.55 + 1e-6, `压暗层 alpha ${r.alpha} 超过 0.55 上限`);
      }
    }],
    ['tension=0 时一条氛围层都不画：明亮区域与标题页不受影响', () => {
      const h = battle();
      pump(h, 'title', 1.2);
      const rn = h.rectLog.length, tn = h.textState.length;
      h.X.render();
      const rects = h.rectLog.slice(rn);
      assert.strictEqual(washes(rects).length, 0, 'title 态不得画压暗层');
      assert.strictEqual(vignettes(rects).length, 0, 'title 态不得画暗角');
    }],
    ['暗角：首 stop 全透明、末 stop alpha ≤ 0.40，且必须画在卡片文字之前', () => {
      const h = battle();
      const fr = pump(h, 'play', 0.5);
      const last = fr[fr.length-1];
      const vs = vignettes(last.rects);
      assert.ok(vs.length >= 1, 'tension=1 时必须有暗角');
      for (const r of vs){
        const as = r.style.stops.map(s => rgbaAlpha(s[1]));
        assert.strictEqual(as[0], 0, '暗角中心必须全透明，否则画面正中也被压暗');
        assert.ok(Math.max(...as) <= 0.40 + 1e-6, `暗角边缘 alpha ${Math.max(...as)} 超过 0.40`);
        assert.ok(r.y <= 0 && r.y + r.h >= 691, '暗角应覆盖整屏高度（中心透明，不伤可读性）');
      }
      assert.ok(last.texts.length > 0, '这一帧必须有 UI 文字，否则先后判定是空的');
      const firstTextSeq = Math.min(...last.texts.map(t => t.seq));
      for (const r of vs){
        assert.ok(r.seq < firstTextSeq,
          `暗角 seq=${r.seq} 必须早于第一笔 UI 文字 seq=${firstTextSeq}，否则卡片被暗角盖住`);
      }
    }],
    ['频闪底线：氛围层 alpha 逐帧跳变 ≤ 0.20，且没有整屏实心覆盖', () => {
      const h = battle();
      const fr = pump(h, 'play', 0.6);
      const alphas = fr.map(f => { const ws = washes(f.rects); return ws.length ? ws[0].alpha : 0; });
      assert.ok(alphas.some(a => a > 0), '用例必须真的采到氛围层由 0 爬到 1 的过程');
      for (let i = 1; i < alphas.length; i++){
        assert.ok(Math.abs(alphas[i] - alphas[i-1]) <= 0.20,
          `第 ${i} 帧氛围层 alpha 跳变 ${Math.abs(alphas[i]-alphas[i-1]).toFixed(3)} > 0.20（单帧黑白跳）`);
      }
      for (let i = 1; i < alphas.length; i++){
        assert.ok(alphas[i] >= alphas[i-1] - 1e-9, `压暗过程中氛围层不该回头：第 ${i} 帧 ${alphas[i]} < ${alphas[i-1]}`);
      }
      for (const f of fr){
        for (const r of f.rects){
          if (r.style.kind !== 'solid') continue;
          if (r.w < 360 || r.h < 691) continue;
          const eff = r.alpha * rgbaAlpha(r.style.css);
          assert.ok(eff <= 0.5, `整屏实心覆盖有效 alpha ${eff.toFixed(3)} > 0.5——黑屏/闪白禁忌`);
        }
      }
    }],
  ],
};
