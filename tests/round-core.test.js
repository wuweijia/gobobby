const assert = require('assert');
const harness = require('./harness');
const W = { w:'apple', es:['🍎'] };
const D = { w:'banana', es:['🍌'] };

module.exports = {
  name: 'round-core',
  cases: [
    ['makeRound 初始状态', () => {
      const { X } = harness.load();
      const r = X.makeRound({ words:[W,D], mode:'battle' });
      assert.deepStrictEqual([r.idx, r.combo, r.wrong, r.done], [0,0,0,false]);
    }],
    ['battle 答对：combo+1、damage=1、推进 idx', () => {
      const { X } = harness.load(); X.Store.data = {};
      const r = X.makeRound({ words:[W,D], mode:'battle' });
      const q = { word:W, opts:[W,D] };
      const res = X.roundResult(r, q, true);
      assert.strictEqual(res.correct, true);
      assert.strictEqual(res.damage, 1);
      assert.strictEqual(r.combo, 1);
      assert.strictEqual(r.idx, 1);
    }],
    ['battle 答错：combo 归零、damage=0、第2次给 glow 提示', () => {
      const { X } = harness.load(); X.Store.data = {};
      const r = X.makeRound({ words:[W,D], mode:'battle' });
      const q = { word:W, opts:[W,D] };
      const a1 = X.roundResult(r, q, false);
      assert.strictEqual(a1.hint, 'voice');
      assert.strictEqual(r.idx, 0, '答错不推进');
      const a2 = X.roundResult(r, q, false);
      assert.strictEqual(a2.hint, 'glow');
      assert.strictEqual(r.combo, 0);
    }],
    ['SRS 被记录：答对把 stage 0→1', () => {
      const { X } = harness.load(); X.Store.data = {};
      const r = X.makeRound({ words:[W], mode:'battle' });
      X.roundResult(r, { word:W, opts:[W,D] }, true);
      assert.strictEqual(X.Store.data.apple.stage, 1);
    }],
  ],
};
