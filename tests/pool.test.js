// Task 12：L5–L7 词池扩充。薄词池让孩子反复见到同几个词，所以每关必须
// ≥60 个「不同的、可用的」词（RULING T12-2：按 unique word string 计，不按原始条目数），
// 且 buildWordQueue 一局 16 题必须满供。第三个 case 钉住 RULING T12-3 的卫生约束：
// 同关内不得重复词（双教同词）也不得重复 picKey（decoyScore 对同图返回 -Infinity，
// 会静默削薄干扰项池）。
const assert = require('assert');
const harness = require('./harness');

module.exports = {
  name: 'pool',
  cases: [
    ['L5–L7 每关 ≥60 个不同可用词', () => {
      const { X } = harness.load();
      X.Store.data = {};
      for (const id of [5, 6, 7]) {
        const level = X.LEVELS.find(l => l.id === id);
        const entries = level.groups.flatMap(g => X.BANK[g] || []).filter(X.wordUsable);
        const distinct = new Set(entries.map(e => e.w));
        assert.ok(distinct.size >= 60, `L${id} 去重可用词只有 ${distinct.size} 个（要求 ≥60）`);
      }
    }],
    ['buildWordQueue(L5..L7, 16) 满供 16 个不重复可用词', () => {
      const { X } = harness.load();
      X.Store.data = {};
      for (const id of [5, 6, 7]) {
        const level = X.LEVELS.find(l => l.id === id);
        const q = X.buildWordQueue(level, 16);
        assert.strictEqual(q.length, 16, `L${id} 队列长度 ${q.length} ≠ 16`);
        assert.strictEqual(new Set(q.map(w => w.w)).size, 16, `L${id} 队列内出现重复词`);
        assert.ok(q.every(X.wordUsable), `L${id} 队列含不可用词`);
      }
    }],
    ['L5–L7 同关内无重复词、无重复图（picKey）', () => {
      const { X } = harness.load();
      for (const id of [5, 6, 7]) {
        const level = X.LEVELS.find(l => l.id === id);
        const entries = level.groups.flatMap(g => X.BANK[g] || []).filter(X.wordUsable);
        assert.strictEqual(new Set(entries.map(e => e.w)).size, entries.length,
          `L${id} 组间出现重复词，双教同一个词`);
        assert.strictEqual(new Set(entries.map(X.picKey)).size, entries.length,
          `L${id} 出现重复 picKey，decoyScore 会 -Infinity 互斥削薄干扰池`);
      }
    }],
  ],
};
