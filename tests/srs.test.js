const assert = require('assert');
const harness = require('./harness');
module.exports = {
  name: 'srs',
  cases: [
    ['advance=false：stage/streak 原样、due 推前；同种子 advance=true 立刻升级（对照证明守卫隔离）', () => {
      const { X, getNow } = harness.load(); X.Store.data = {};
      const now = getNow();
      // 先用合法作答造出 stage=1、streak=1 的种子：裸新词两者本就为 0，"不变"断言是空的
      X.Store.record('apple', true, { advance:true, now });
      X.Store.record('apple', true, { advance:true, now });
      assert.strictEqual(X.Store.data.apple.stage, 1, '前置：种子 stage=1');
      assert.strictEqual(X.Store.data.apple.streak, 1, '前置：种子 streak=1');
      const beforeDue = X.Store.data.apple.due;
      const later = now + 60 * 1000;
      X.Store.record('apple', true, { advance:false, now: later });
      const e = X.Store.data.apple;
      assert.strictEqual(e.stage, 1, '复习作答不刷级');
      assert.strictEqual(e.streak, 1, '复习作答不涨也不清 streak（advance 守卫外多一句 e.streak++ 必须在这里炸）');
      assert.strictEqual(e.seen, 3);
      assert.strictEqual(e.ok, 3);
      assert.ok(e.due > beforeDue, 'advance=false 同样把 due 推前（复习也进 SRS 窗口）');
      assert.strictEqual(e.due, later + X.REVIEW_STEPS[1] * 60 * 1000, '步长按现有 stage 取档');
      // 对照：同一颗种子走 advance=true，stage/streak 当场被改写——两次记录唯一的差别就是这个守卫
      X.Store.record('apple', true, { advance:true, now: later });
      assert.strictEqual(X.Store.data.apple.stage, 2, 'advance=true：两连对把 stage 推上去');
      assert.strictEqual(X.Store.data.apple.streak, 0, 'advance=true：streak 被升级吃掉');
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
