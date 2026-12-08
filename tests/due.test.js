const assert = require('assert');
const harness = require('./harness');
module.exports = {
  name: 'due',
  cases: [
    ['dueWords 只返回到期且 stage<5 的词', () => {
      const { X, getNow } = harness.load();
      const now = getNow();
      X.Store.data = {};
      const pool = X.LEVELS[0].groups.flatMap(g => X.BANK[g]).filter(X.wordUsable);
      const a = pool[0], b = pool[1], c = pool[2];
      X.Store.data[a.w] = { seen:2, ok:2, streak:0, stage:2, due: now - 1000 };   // 到期
      X.Store.data[b.w] = { seen:1, ok:1, streak:0, stage:2, due: now + 999999 };  // 未到期
      X.Store.data[c.w] = { seen:9, ok:9, streak:0, stage:5, due: now - 1000 };    // 已精通
      const due = X.Store.dueWords(20).map(d => d.w);
      assert.ok(due.includes(a.w));
      assert.ok(!due.includes(b.w), '未到期不该出现');
      assert.ok(!due.includes(c.w), 'stage>=5 不该出现');
    }],
    ['dueWords 按 due 升序 + limit', () => {
      const { X, getNow } = harness.load();
      const now = getNow(); X.Store.data = {};
      // 按 w 去重：同一词串出现在多个 BANK 组会把 Store.data 条目折叠，令断言腐烂
      const pool = [...new Map(X.ALL_WORDS.filter(X.wordUsable).map(w => [w.w, w])).values()].slice(0, 5);
      pool.forEach((w,i) => X.Store.data[w.w] = { seen:1, ok:1, streak:0, stage:1, due: now - (5-i)*1000 });
      const due = X.Store.dueWords(3);
      assert.strictEqual(due.length, 3);
      for (let i=1;i<due.length;i++) assert.ok(due[i-1].due <= due[i].due, 'due 升序');
    }],
  ],
};
