const assert = require('assert');
const harness = require('./harness');

// 选关页底部条带：左「今日复习」/ 右「★ COLLECTION」两颗胶囊。
// 真机上右侧标签从胶囊中心向右画、被屏幕右缘切断（手机竖屏 360x691 实测），
// 根因是绘制块内没设 textAlign/textBaseline，继承了上一帧末尾的 'left'/'alphabetic'。
module.exports = {
  name: 'select',
  cases: [
    ['save/restore 必须回滚文字对齐状态（桩的可信度前提）', () => {
      const { sandbox } = harness.load();
      const ctx = sandbox.document.getElementById('game').getContext();
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.font = '900 20px X';
      ctx.save();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '900 10px X';
      ctx.restore();
      assert.strictEqual(ctx.textAlign, 'left', 'restore 后 textAlign 必须回滚');
      assert.strictEqual(ctx.textBaseline, 'alphabetic', 'restore 后 textBaseline 必须回滚');
      assert.strictEqual(ctx.font, '900 20px X', 'restore 后 font 必须回滚');
    }],
    ['底部两颗按钮的文字居中且落在各自胶囊内', () => {
      const { X, sandbox, textState } = harness.load();
      sandbox.window.innerWidth = 360; sandbox.window.innerHeight = 691;
      X.resize();
      X.Store.data = {};                    // 无到期词 → 左胶囊为 All caught up ✓
      X.G.state = 'select'; X.G.collection = false;
      X.render();
      const from = textState.length;        // 第二帧才是稳态：帧间状态泄漏已发生
      X.render();
      const frame = textState.slice(from);
      const band = [
        ['All caught up ✓', X.G.reviewRect],
        ['★ COLLECTION', X.G.collRect],
      ];
      for (const [label, rect] of band){
        const rows = frame.filter(r => r.t === label);
        assert.strictEqual(rows.length, 1, label + ' 每帧应绘制一次');
        const r = rows[0];
        assert.strictEqual(r.align, 'center', label + ' 必须以 center 绘制（否则从锚点向右溢出）');
        assert.strictEqual(r.baseline, 'middle', label + ' 必须以 middle 绘制（否则会高出胶囊中线）');
        const left = r.x - r.w / 2, right = r.x + r.w / 2;
        assert.ok(left >= rect.x - 0.5 && right <= rect.x + rect.w + 0.5,
          label + ' 文字占位 [' + left.toFixed(1) + ',' + right.toFixed(1) + '] 超出胶囊 [' +
          rect.x.toFixed(1) + ',' + (rect.x + rect.w).toFixed(1) + ']');
        assert.ok(left >= 0 && right <= 360, label + ' 文字超出屏幕左右边缘');
      }
    }],
  ],
};
