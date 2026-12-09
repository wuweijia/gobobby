const assert = require('assert');
const harness = require('./harness');
module.exports = {
  name: 'hud',
  cases: [
    ['窄屏下心形带与星级读数互不重叠、且心形不越出胶囊', () => {
      for (const [w, h] of [[320,568],[360,691],[390,844],[412,791],[768,1024]]){
        const { X, sandbox } = harness.load();
        sandbox.window.innerWidth = w; sandbox.window.innerHeight = h;
        X.resize();
        X.Store.data = {};
        X.startSelectedLevel(0);
        X.G.state = 'play';
        X.render();
        const lay = X.G.starLayout, hl = X.G.hudHearts;
        assert.ok(lay && hl, w + 'x' + h + ' 应写出 starLayout/hudHearts');
        assert.ok(hl.hpRight <= hl.readX - hl.reserve + 0.5,
          w + ' 心形带右缘 ' + hl.hpRight.toFixed(1) + ' 压上读数左缘 ' + (hl.readX - hl.reserve).toFixed(1));
        assert.ok(hl.hpX0 - hl.hpR*1.5 >= lay.barX - 0.5, w + ' 心形越出胶囊左缘');
        assert.ok(hl.readX <= lay.barX + lay.barW + 0.5, w + ' 读数锚点越出胶囊右缘');
      }
    }],
    ['星条区起点跟随心形带右缘，不与心形重叠', () => {
      for (const [w, h] of [[320,568],[360,691],[768,1024]]){
        const { X, sandbox } = harness.load();
        sandbox.window.innerWidth = w; sandbox.window.innerHeight = h;
        X.resize();
        X.Store.data = {};
        X.startSelectedLevel(0);
        X.G.state = 'play';
        X.render();
        const lay = X.G.starLayout, hl = X.G.hudHearts;
        assert.ok(lay.areaX >= hl.hpRight - 0.5,
          w + ' 星条区起点 ' + lay.areaX.toFixed(1) + ' 落在心形带 ' + hl.hpRight.toFixed(1) + ' 之内');
        if (lay.mode === 'pips'){
          const lastPip = lay.areaX + (lay.maxStars - 0.5) * lay.spacing;
          assert.ok(lastPip <= lay.barX + lay.barW + 0.5, w + ' 最后一颗星越出胶囊');
        }
      }
    }],
    ['starStripLayout 省略第 7 参时 areaX 与旧公式逐字一致', () => {
      const { X } = harness.load();
      const s = 1, barX = 10, barW = 300, maxHp = 3;
      const lay = X.starStripLayout(s, barX, barW, 12, 4, maxHp);
      assert.strictEqual(lay.areaX, barX + 100*s + maxHp*28*s + 14*s);
      const lay2 = X.starStripLayout(s, barX, barW, 12, 4, maxHp, 120);
      assert.strictEqual(lay2.areaX, 120 + 14*s);
    }],
  ],
};
