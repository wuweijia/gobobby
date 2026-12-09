// 词卡的美术分派（2026-12-09 用户裁定）：**颜色词画成纯色色卡，矢量蜡笔归 crayon 这个单词独占**。
// 起因：用户问「颜色为什么是一个画笔的图标？」——旧实现把 14 个颜色词全画成该颜色的蜡笔，
// 孩子（和家长）先读出的是"画笔"而不是"颜色"。蜡笔之所以被选中，是因为圆形 emoji 看起来像球，
// 且 beige/brown、grey/silver、blue/navy、yellow/gold 在 emoji 色板里会撞图（同图 = 同线索，
// decoyScore 直接 -Infinity 互斥）。纯色色卡同样按 hex 上色，撞图约束原样成立，
// 但"这就是红色"不再被"这是一支笔"抢走注意力。
// 观测通道：harness 的 styleLog（fillStyle/strokeStyle 写入序列）。
const assert = require('assert');
const harness = require('./harness');

function crayonEntries(X){
  return ['school', 'class_rules'].flatMap(g => (X.BANK[g] || []).filter(w => w.w === 'crayon'));
}

module.exports = {
  name: 'art',
  cases: [
    ['颜色词一律走色卡：picKey 互不相同且都是 swatch: 前缀，不再带 emoji', () => {
      const { X } = harness.load();
      const colors = X.BANK.colors;
      assert.ok(colors.length >= 14, '颜色组至少 14 词，实际 ' + colors.length);
      assert.ok(colors.every(X.wordUsable), '色卡词必须可用，否则整组被词池静默过滤');
      colors.forEach(w => assert.ok(/^swatch:/.test(X.picKey(w)),
        w.w + ' 的 picKey = ' + X.picKey(w) + '，颜色词必须是 swatch: 前缀'));
      assert.strictEqual(new Set(colors.map(X.picKey)).size, colors.length,
        '颜色之间撞图 = 题目无法用图片判断（decoyScore 会 -Infinity 互斥削薄干扰池）');
      colors.forEach(w => assert.ok(!w.es || !w.es.length, w.w + ' 不该再带 emoji 图'));
      colors.forEach(w => assert.strictEqual(X.artLen(w), 1, w.w + ' 单图'));
    }],

    ['crayon 单词独占矢量蜡笔：摘掉 emoji，两处词表仍同图同线索', () => {
      const { X } = harness.load();
      const found = crayonEntries(X);
      assert.strictEqual(found.length, 2, 'school 与 class_rules 各一条 crayon，实际 ' + found.length);
      found.forEach(w => {
        assert.ok(/^crayon:/.test(X.picKey(w)), 'picKey = ' + X.picKey(w) + '，蜡笔词必须是 crayon: 前缀');
        assert.ok(!w.es || !w.es.length, '蜡笔图改由矢量绘制，emoji 必须摘掉，否则同词两张图');
        assert.ok(X.wordUsable(w), 'crayon 必须可用');
      });
      assert.strictEqual(X.picKey(found[0]), X.picKey(found[1]),
        '同色同图：与旧的两条同 emoji 行为一致，decoyScore 互斥不变');
    }],

    ['色卡绘制：填充就是词表里的 hex，描边必须另混暗色（white 全靠描边才看得见）', () => {
      const h = harness.load(); const { X } = h;
      const white = X.BANK.colors.find(w => w.w === 'white');
      h.styleLog.length = 0;
      X.drawWordArt(white, 100, 100, 40, 0);
      const fills = h.styleLog.filter(e => e.k === 'fillStyle').map(e => e.v);
      const strokes = h.styleLog.filter(e => e.k === 'strokeStyle').map(e => e.v);
      assert.ok(fills.includes('#ffffff'), '填充必须原样是词表 hex，实际 ' + JSON.stringify(fills));
      assert.ok(strokes.length >= 1, '色卡必须有描边');
      strokes.forEach(v => assert.ok(typeof v === 'string' && v.toLowerCase() !== '#ffffff',
        'white 的描边等于填充色 → 整块在米白卡片上消失，实际 ' + v));
    }],

    ['金属色（silver/gold）仍走渐变填充，不是一块死色', () => {
      const h = harness.load(); const { X } = h;
      const metals = X.BANK.colors.filter(c => c.metal);
      assert.strictEqual(metals.length, 2, 'silver/gold 两条，实际 ' + metals.map(w => w.w));
      metals.forEach(w => {
        h.styleLog.length = 0;
        X.drawWordArt(w, 100, 100, 40, 0);
        const fills = h.styleLog.filter(e => e.k === 'fillStyle').map(e => e.v);
        assert.ok(fills.some(v => v && typeof v === 'object'),
          w.w + ' 未使用渐变填充，实际 ' + JSON.stringify(fills.map(String)));
      });
    }],

    ['色卡与蜡笔画出的宽度都不许超出预留带（卡片排版不跟着抖）', () => {
      const { X } = harness.load();
      const words = [X.BANK.colors[0], X.BANK.colors.find(w => w.w === 'gold'), ...crayonEntries(X)];
      words.forEach(w => {
        const band = X.wordArtWidth(w, 40);
        const drawn = X.drawWordArt(w, 100, 100, 40, 0);
        assert.ok(Number.isFinite(band) && band > 0, w.w + ' 预留带宽度 = ' + band);
        assert.ok(Number.isFinite(drawn) && drawn > 0, w.w + ' 实绘宽度 = ' + drawn);
        assert.ok(drawn <= band + 1e-9,
          w.w + ' 实绘 ' + drawn + ' 超出预留带 ' + band + '，例句行/卡片文字会被顶穿');
      });
    }],

    ['整词表卫生：swatch 与 crayon 两种美术互不串味，且都算可用图', () => {
      const { X } = harness.load();
      for (const g in X.BANK) for (const w of (X.BANK[g] || [])){
        if (w.swatch) assert.ok(!w.crayon && !w.es, w.w + ' 同时给了色卡与别的图，美术分派歧义');
        if (w.crayon) assert.ok(!w.swatch && !w.es, w.w + ' 同时给了蜡笔与别的图，美术分派歧义');
        if (w.swatch || w.crayon) assert.strictEqual(X.artLen(w), 1, w.w + ' 矢量图按单图计');
      }
      const swatchAll = Object.keys(X.BANK).flatMap(g => (X.BANK[g] || []).filter(w => w.swatch));
      assert.strictEqual(swatchAll.length, X.BANK.colors.length,
        'swatch 只该出现在颜色组，实际 ' + swatchAll.map(w => w.w).join(','));
    }],
  ],
};
