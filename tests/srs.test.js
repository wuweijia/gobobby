const assert = require('assert');
const harness = require('./harness');
module.exports = {
  name: 'srs',
  cases: [
    ['advance=false：stage 与 streak 不变，seen/ok 更新', () => {
      const { X } = harness.load(); X.Store.data = {};
      X.Store.record('apple', true, { advance:false, now: 1000 });
      const e = X.Store.data.apple;
      assert.strictEqual(e.stage, 0);        // 不被复习刷级
      assert.strictEqual(e.seen, 1);
      assert.strictEqual(e.ok, 1);
    }],
    ['advance=true（默认）：首次答对 stage 0→1', () => {
      const { X } = harness.load(); X.Store.data = {};
      X.Store.record('apple', true, {});
      assert.strictEqual(X.Store.data.apple.stage, 1);
    }],
    ['advance=false 答错：stage 不降级', () => {
      const { X } = harness.load(); X.Store.data = {};
      X.Store.record('apple', true, { advance:true });          // stage=1
      X.Store.record('apple', false, { advance:false });
      assert.strictEqual(X.Store.data.apple.stage, 1);
    }],
  ],
};
