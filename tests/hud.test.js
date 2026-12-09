const assert = require('assert');
const harness = require('./harness');

// 按裁定装好一帧战斗态，读出三个观测口：G.starLayout / G.hudHearts / G.starReadout
function frameAt(w, h){
  const { X, sandbox, textLog } = harness.load();
  sandbox.window.innerWidth = w; sandbox.window.innerHeight = h;
  X.resize();
  X.Store.data = {};
  X.startSelectedLevel(0);
  X.G.state = 'play';
  X.render();
  return { X, textLog, lay: X.G.starLayout, hl: X.G.hudHearts, sr: X.G.starReadout };
}

module.exports = {
  name: 'hud',
  cases: [
    // 裁定（task-1-ruling）：心形可读性优先，星级读数让位。不重叠不变式改按真实画出的
    // G.starReadout 断言（让位时无读数可比）；心形不越胶囊的原断言逐字保留；
    // 追加心形可读性断言——半径必须 > 0，且非胶囊确实塞满时不得低于 0.72 下限。
    ['心形保可读、读数让位：互不重叠、心形不越出胶囊', () => {
      for (const [w, h] of [[320,568],[360,691],[390,844],[412,791],[768,1024]]){
        const { lay, hl, sr } = frameAt(w, h);
        assert.ok(lay && hl, w + 'x' + h + ' 应写出 starLayout/hudHearts');
        if (sr) assert.ok(hl.hpRight + 6*lay.s <= sr.x - sr.w + 0.5,
          w + ' 心形带右缘 ' + hl.hpRight.toFixed(1) + ' 压上读数左缘 ' + (sr.x - sr.w).toFixed(1));
        assert.ok(hl.hpX0 - hl.hpR*1.5 >= lay.barX - 0.5, w + ' 心形越出胶囊左缘');
        assert.ok(hl.hpRight <= hl.readX + 0.5,
          w + ' 心形带右缘 ' + hl.hpRight.toFixed(1) + ' 越过读数锚点 ' + hl.readX.toFixed(1));
        assert.ok(hl.readX <= lay.barX + lay.barW + 0.5, w + ' 读数锚点越出胶囊右缘');
        assert.ok(hl.hpR > 0, w + 'x' + h + ' 心形塌缩到不可见（hpR=0）');
        assert.ok(hl.hpR >= 0.72*11*lay.s - 0.01 || hl.hpRight >= hl.readX - 0.5,
          w + ' 心形被压到下限以下而胶囊仍有余量（hpR=' + hl.hpR.toFixed(2) + '）');
      }
    }],
    ['星条区起点跟随心形带右缘，不与心形重叠', () => {
      for (const [w, h] of [[320,568],[360,691],[768,1024]]){
        const { lay, hl } = frameAt(w, h);
        assert.ok(lay.areaX >= hl.hpRight - 0.5,
          w + ' 星条区起点 ' + lay.areaX.toFixed(1) + ' 落在心形带 ' + hl.hpRight.toFixed(1) + ' 之内');
        // 评审 Minor-2：不等式之外再钉死调用点接线——areaX 必须恰为心形右缘 + 14*s
        assert.strictEqual(lay.areaX, hl.hpRight + 14*lay.s, w + ' 星条起点没有接到心形带右缘');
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
    // 裁定的三档退化契约：★ n/max → ★ n → 不画。装得下就必须存在（钉"退不该退的"），
    // 让位必须是真装不下（钉"该退才退"），且任何一档心形都不得被牺牲。
    ['读数三档退化：装得下必须画，让位必须因为真装不下', () => {
      // 768×1024：胶囊宽裕走 pips——星级信息完整可见，且不得留文本读数
      {
        const { lay, sr } = frameAt(768, 1024);
        assert.strictEqual(lay.mode, 'pips', '768×1024 应画格子');
        assert.strictEqual(sr, null, 'pips 模式不得留文本读数');
      }
      // 390×844 / 412×791（harness 10px/字度量）：心形带拿满自然尺寸后 room 仍装得下
      // 最小档 "★ n"，读数必须存在且不压心形带
      for (const [w, h] of [[390,844],[412,791]]){
        const { lay, hl, sr } = frameAt(w, h);
        assert.strictEqual(lay.mode, 'text', w + 'x' + h + ' 应走文本读数分支');
        assert.ok(sr, w + 'x' + h + ' 装得下时读数必须存在');
        assert.ok(sr.x - sr.w >= hl.hpRight + 6*lay.s - 0.5,
          w + 'x' + h + ' 读数压上心形带：left=' + (sr.x - sr.w).toFixed(1) + ' hpRight=' + hl.hpRight.toFixed(1));
        assert.ok(sr.w <= hl.readX - 6*lay.s - hl.hpRight + 0.5,
          w + 'x' + h + ' 读数宽度 ' + sr.w.toFixed(1) + ' 超出剩余 room');
      }
      // 320×568 / 360×691：harness 保守度量下 room 连 "★ n" 都装不下，读数按第三档让位
      // （真机字体下 360 档 room≈53px、读数存在——见报告的真机清单）；让位必须是真的
      // 装不下，且心形不得被牺牲。
      for (const [w, h] of [[320,568],[360,691]]){
        const { lay, hl, sr } = frameAt(w, h);
        if (!sr){
          const room = hl.readX - 6*lay.s - hl.hpRight;
          const minW = ('★ ' + lay.total).length * 10;   // harness 度量下最小档读数的宽度
          assert.ok(room < minW,
            w + 'x' + h + ' room=' + room.toFixed(1) + ' 装得下最小档读数却被丢弃');
          assert.ok(hl.hpR >= 0.72*11*lay.s - 0.01 || hl.hpRight >= hl.readX - 0.5,
            w + 'x' + h + ' 心形为读数让位牺牲（hpR=' + hl.hpR.toFixed(2) + '）');
        }
      }
    }],
  ],
};
