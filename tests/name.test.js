const assert = require('assert');
const harness = require('./harness');
module.exports = {
  name: 'name',
  cases: [
    ['playerName：默认/trim/空回退/12 字符截断', () => {
      const { X } = harness.load();
      X.Store.settings = {};
      assert.strictEqual(X.playerName(), 'Bobby');
      X.Store.settings = { name: '  Mia  ' };
      assert.strictEqual(X.playerName(), 'Mia');
      X.Store.settings = { name: '   ' };
      assert.strictEqual(X.playerName(), 'Bobby');
      X.Store.settings = { name: 'Bobbyannastasia' };
      assert.strictEqual(X.playerName().length, 12);
    }],
    ['praise：Bobby 命中带名 slug，改名回无名 slug，文字永远带当前名字', () => {
      const { X } = harness.load();
      X.Store.settings = {};
      let p = X.praise('great-job');
      assert.strictEqual(p.sayText, 'Great job, Bobby!');
      assert.strictEqual(p.text, 'Great job, Bobby!');
      X.Store.settings = { name: 'Mia' };
      p = X.praise('great-job');
      assert.strictEqual(p.sayText, 'Great job!', '改名后绝不请求不存在的带名音频');
      assert.strictEqual(p.text, 'Great job, Mia!');
      p = X.praise('level-clear');
      assert.strictEqual(p.sayText, 'Level clear!');
      assert.strictEqual(p.text, 'Level clear, Mia!');
      X.Store.settings = {};
      assert.strictEqual(X.praise('you-did-it').text, 'Bobby did it!');
      assert.strictEqual(X.praise('you-did-it').sayText, 'You did it, Bobby!');
      assert.strictEqual(X.praise('great-review').text, 'Bobby, great review!');
      assert.strictEqual(X.praise('great-review').sayText, 'Great review, Bobby!');
    }],
    ['wordSentence：替换 {name}，无 sent 返回 null', () => {
      const { X } = harness.load();
      X.Store.settings = {};
      assert.strictEqual(X.wordSentence({ w:'apple', sent:'{name} eats an apple.' }), 'Bobby eats an apple.');
      X.Store.settings = { name: 'Mia' };
      assert.strictEqual(X.wordSentence({ w:'apple', sent:'{name} eats an apple.' }), 'Mia eats an apple.');
      assert.strictEqual(X.wordSentence({ w:'apple' }), null);
      assert.strictEqual(X.wordSentence(null), null);
    }],
  ],
};
