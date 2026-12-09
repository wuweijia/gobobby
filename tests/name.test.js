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
    ['360x691 下副标题/例句行/庆祝副行居中在屏内，HUD 名字标签右对齐不越屏', () => {
      const { X, sandbox, textState } = harness.load();
      sandbox.window.innerWidth = 360; sandbox.window.innerHeight = 691;
      X.resize();
      X.Store.data = {}; X.Store.settings = {};
      const frame = (setup) => {
        const from = textState.length;
        setup(); X.render();
        return textState.slice(from);
      };
      const centered = (r) => {
        assert.ok(r, '文字未画出');
        assert.strictEqual(r.align, 'center', JSON.stringify(r.t) + ' 必须居中');
        assert.strictEqual(r.baseline, 'middle', JSON.stringify(r.t) + ' 必须 middle');
        const left = r.x - r.w/2;
        assert.ok(left >= 0 && left + r.w <= 360, JSON.stringify(r.t) + ' 占位越屏');
      };
      let f = frame(() => { X.G.state = 'title'; });
      centered(f.find(r => r.t === "Bobby's Word Battle"));
      X.startSelectedLevel(0);
      // HUD 名字标签刻意右对齐（对齐胶囊右缘），只验它没被屏幕右缘切掉
      f = frame(() => { X.G.state = 'play'; });
      const tag = f.find(r => r.t === 'Bobby');
      assert.ok(tag, 'HUD 未画出名字标签');
      assert.strictEqual(tag.align, 'right');
      assert.ok(tag.x <= 360 && tag.x - tag.w >= 0, '名字标签越屏');
      X.G.sentenceText = 'Bobby eats an apple.';
      f = frame(() => { X.G.state = 'play'; });
      centered(f.find(r => r.t === 'Bobby eats an apple.'));
      f = frame(() => { X.G.roundNo = 1; X.G.lastWordsRef = X.G.lastWordsRef || [];
        X.startCheer(3); X.G.cheer.t = 1; });
      centered(f.find(r => r.t === 'Bobby did it!'));
    }],
  ],
};
