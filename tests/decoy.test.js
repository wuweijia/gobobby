const assert = require('assert');
const harness = require('./harness');
module.exports = {
  name: 'decoy',
  cases: [
    ['optionCount: new word=2, stage0=2, stage>=1=3', () => {
      const { X } = harness.load();
      X.Store.data = {};
      assert.strictEqual(X.optionCount({ w:'apple' }), 2);
      X.Store.data.apple = { seen:1, ok:0, streak:0, stage:0, due:0 };
      assert.strictEqual(X.optionCount({ w:'apple' }), 2);
      X.Store.data.banana = { seen:3, ok:3, streak:0, stage:2, due:0 };
      assert.strictEqual(X.optionCount({ w:'banana' }), 3);
    }],
    ['decoyScore: 同 group 高于同 artLen 跨 group', () => {
      const { X } = harness.load();
      // fruit 组的 apple；pear 同 group 但 artLen 不同；cup 跨 group 但 artLen 同
      const apple = { w:'apple', es:['🍎'] };
      const pear  = { w:'pear',  es:['🍐','🍐','🍐'] };   // 同 group fruit，artLen 3≠1
      const cup   = { w:'cup',   es:['☕'] };             // 跨 group，artLen 相同
      assert.ok(X.GROUP_OF.apple !== X.GROUP_OF.cup, 'fixture: apple/cup 应不同组');
      const sPear = X.decoyScore(apple, pear);
      const sCup  = X.decoyScore(apple, cup);
      assert.ok(sPear > sCup, `同组弱视觉(${sPear}) 应 > 跨组强视觉(${sCup})`);
    }],
    ['decoyScore: 包含关系/同图/自身 = -Infinity', () => {
      const { X } = harness.load();
      const green = { w:'green', es:['🟩'] };
      const gFrog = { w:'green frog', es:['🐸'] };
      assert.strictEqual(X.decoyScore(green, gFrog), -Infinity);   // 包含
      assert.strictEqual(X.decoyScore(green, { w:'green', es:['🟢'] }), -Infinity); // 同词/同图
    }],
    ['pickDecoys: 返回 n 个且不与题干重图、彼此不重图', () => {
      const { X } = harness.load();
      const base = X.ALL_WORDS.filter(X.wordUsable).slice(0, 40);
      const target = base[0];
      const out = X.pickDecoys(target, base, 2);
      assert.strictEqual(out.length, 2);
      const keys = [X.picKey(target), ...out.map(X.picKey)];
      assert.strictEqual(new Set(keys).size, 3, '干扰图不得与题干或彼此重复');
      assert.ok(out.every(o => X.decoyScore(target, o) > -Infinity));
    }],
  ],
};
