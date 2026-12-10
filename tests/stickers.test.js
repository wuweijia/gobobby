// §P1-3 复习贴纸落册（docs/superpowers/specs/2026-12-10-playability-evolution-design.md）
// 复习是留存的主力，但它的奖励今天是一个看不见的数字：G.review.stickers 只数一晚上，
// 回地图就没了。这里给它一个 sink —— 每答对一题，贴纸进收集册的「贴纸页」，每 6 张换一页
// 背景图案，收集册入口的红点表示"有你还没看过的贴纸"。
// 沙箱的 rectLog 只登记 fillRect、贴纸格是 rr()+arc()，所以几何与状态一律走纯函数/
// G.collSticker 暴露；"飞进来"的动效属于观感，只能真机验收。
const assert = require('assert');
const harness = require('./harness');

const M_KEY = 'ultraWordBattle.meta.v1';
const PER = 6;                        // 一页 6 格（spec：集满 6 张换一页）

// 与 review.test.js 同一手法：种 n 个"已到期"的词
function seedDue(X, getNow, n){
  const pool = X.LEVELS.flatMap(l => l.groups.flatMap(g => X.BANK[g] || []));
  const uniq = [...new Map(pool.filter(X.wordUsable).map(w => [w.w, w])).values()];
  const picked = uniq.slice(0, n);
  const now = getNow();
  picked.forEach((w, i) => { X.Store.data[w.w] = { seen:1, ok:1, streak:0, stage:1, due: now - 1000 - (n - i) }; });
  return picked;
}

// 从选关页一路点进复习，连答 k 题（每次都挑可点的正确卡），返回会话对象
function earn(X, getNow, dueN, k){
  X.Store.data = {};
  const due = seedDue(X, getNow, dueN);
  X.G.state = 'select';
  X.render();
  X.onPointer(X.G.reviewRect.x + X.G.reviewRect.w/2, X.G.reviewRect.y + X.G.reviewRect.h/2);
  assert.ok(X.G.review && !X.G.review.done, '夹具必须真的进入复习会话');
  for (let i = 0; i < k; i++){
    const opt = X.G.options.find(o => o.correct && o.state === 'idle');
    assert.ok(opt, '第 ' + (i+1) + ' 题应有可点的正确卡');
    X.G.cooldown = 0;
    X.reviewAnswer(opt);
    X.G.cooldown = 0;
    X.update(0.05, 0.05);            // 冷却归零 → 自动出下一题/下一组
  }
  return due;
}

// 打开收集册并翻到贴纸页（全程走 onPointer，不直接改 G.collTab）
function openStickerPage(X){
  X.G.state = 'select';       // 浮层只在地图上可开（render 里的 state==='select' 门）
  X.G.collection = true;
  X.render();
  const tab = (X.G.collTabs || []).find(t => t.id === 'sticker');
  assert.ok(tab, '收集册必须写出贴纸页标签');
  X.onPointer(tab.x + tab.w/2, tab.y + tab.h/2);
  X.render();
  return X;
}

module.exports = {
  name: 'stickers',
  cases: [
    ['答对才落册：复习答对 k 题 = 跨局档里 k 张贴纸，答错不落册', () => {
      const { X, getNow } = harness.load();
      assert.strictEqual(X.Store.meta.reviewStickers, 0, '新档必须从 0 张贴纸开始');
      X.Store.data = {};
      seedDue(X, getNow, 3);
      X.G.state = 'select'; X.render();
      X.onPointer(X.G.reviewRect.x + X.G.reviewRect.w/2, X.G.reviewRect.y + X.G.reviewRect.h/2);
      X.G.cooldown = 0;
      X.reviewAnswer(X.G.options.find(o => !o.correct));
      assert.strictEqual(X.Store.meta.reviewStickers, 0, '答错不落册');
      assert.strictEqual(X.G.review.stickers, 0, '会话计数也不涨');

      earn(X, getNow, 3, 3);
      assert.strictEqual(X.G.review.stickers, 3, '前置：会话里 3 张');
      assert.strictEqual(X.Store.meta.reviewStickers, 3, '落册 3 张（会话计数与跨局档同源）');
      assert.strictEqual(X.Store.meta.reviewStickerWords.length, 3, '每张贴纸带自己的词面');
    }],
    ['换页阈值：恰满 6 张仍是第一页，第 7 张才换页、背景图案才变', () => {
      const { X } = harness.load();
      const sh = X.stickerSheet;
      assert.strictEqual(X.STICKERS_PER_SHEET, PER);
      assert.ok(Array.isArray(X.STICKER_BGS) && X.STICKER_BGS.length >= 2, '至少两种页背景，否则"换页"看不见');
      assert.strictEqual(sh(0).sheet, 0, '0 张：第一页');
      assert.strictEqual(sh(0).fill, 0, '0 张：0 格亮');
      assert.strictEqual(sh(0).bg, X.STICKER_BGS[0], '没贴纸时也是第一页的图案');
      for (let k = 1; k <= 6; k++){
        assert.strictEqual(sh(k).sheet, 0, k + ' 张仍在第一页');
        assert.strictEqual(sh(k).fill, k, k + ' 张点亮 ' + k + ' 格');
        assert.strictEqual(sh(k).bg, X.STICKER_BGS[0], '第一页背景固定');
      }
      assert.strictEqual(sh(7).sheet, 1, '第 7 张换到第二页');
      assert.strictEqual(sh(7).fill, 1, '新页从头贴');
      assert.strictEqual(sh(7).bg, X.STICKER_BGS[1], '换页=换背景，这是孩子读"又一页集满了"的唯一线索');
      assert.notStrictEqual(sh(7).bg, sh(6).bg, '6→7 必须真的换图案');
      assert.strictEqual(sh(12).sheet, 1); assert.strictEqual(sh(12).fill, 6);
      assert.strictEqual(sh(13).sheet, 2, '第三页');
      assert.strictEqual(sh(13).bg, X.STICKER_BGS[2 % X.STICKER_BGS.length], '图案按页序取模循环');
    }],
    ['贴纸数与落册格数一致：册里点亮的格子数 = stickerSheet 的应得格数（含跨页）', () => {
      const { X, getNow } = harness.load();
      earn(X, getNow, 12, 4);
      openStickerPage(X);
      const cs = X.G.collSticker;
      assert.ok(cs, '贴纸页必须写出落册状态');
      assert.strictEqual(cs.rects.length, PER, '一页恒 6 格（不满也留位，孩子看得见"还差几张"）');
      assert.strictEqual(cs.rects.filter(r => r.lit).length, 4, '亮 4 格');
      assert.strictEqual(cs.words.length, 4);
      assert.strictEqual(cs.fill, X.stickerSheet(X.Store.meta.reviewStickers).fill, '落册格数跟档位同源');
      assert.ok(cs.rects.every(r => Number.isFinite(r.x) && r.w > 0 && r.h > 0), '格子矩形有限');

      // 跨页：再攒到 7 张（直接走 Store 公共入口，避免为夹具重跑一整个会话）
      X.Store.addReviewSticker('cat');
      X.Store.addReviewSticker('dog');
      X.Store.addReviewSticker('egg');
      X.Store.addReviewSticker('fish');
      X.Store.addReviewSticker('lion');   // 9 张 → 第二页第 3 格
      X.G.collection = true; X.render();
      const cs2 = X.G.collSticker;
      assert.strictEqual(cs2.sheet, 1, '9 张在第二页');
      assert.strictEqual(cs2.fill, 3);
      assert.strictEqual(cs2.rects.filter(r => r.lit).length, 3, '换页后旧页的格子不许留在新页上');
      assert.strictEqual(cs2.words.length, 3);
      assert.strictEqual(cs2.bg, X.stickerSheet(9).bg);
    }],
    ['红点：只在新贴纸未看时亮；翻到贴纸页即灭，只看成长页不算看', () => {
      const { X, getNow } = harness.load();
      assert.strictEqual(X.reviewStickerDot(), false, '一张贴纸都没有时不许亮红点（否则是骗点击）');
      earn(X, getNow, 3, 2);
      assert.strictEqual(X.reviewStickerDot(), true, '落册 2 张 → 有新东西可看');
      X.G.state = 'select'; X.G.collection = true; X.render();
      assert.ok((X.G.collTabs || []).length === 2, '收集册要有两个页标签');
      assert.strictEqual(X.reviewStickerDot(), true, '停在成长页 = 还没看贴纸，红点必须继续亮');
      const grow = X.G.collTabs.find(t => t.id === 'grow');
      X.onPointer(grow.x + grow.w/2, grow.y + grow.h/2); X.render();
      assert.strictEqual(X.reviewStickerDot(), true, '点成长页标签不构成"看过"');
      openStickerPage(X);
      assert.strictEqual(X.reviewStickerDot(), false, '贴纸页画出来即算看完，红点灭');
      assert.strictEqual(X.Store.meta.reviewStickersViewed, 2, '已读进度落进档位');
      for (let i = 0; i < 10; i++){ X.G.collection = true; X.render(); }
      assert.strictEqual(X.reviewStickerDot(), false, '反复渲染不得让红点复活');
      X.Store.addReviewSticker('hat');
      assert.strictEqual(X.reviewStickerDot(), true, '又有新贴纸落册 → 红点重新亮');
    }],
    ['落盘/清档/写盘抖动：重进仍在，resetAll 归零，逐帧渲染不重复写 localStorage', () => {
      const { X, getNow, storeData } = harness.load();
      earn(X, getNow, 12, 5);
      const raw = JSON.parse(storeData[M_KEY]);
      assert.strictEqual(raw.reviewStickers, 5, '贴纸必须落盘，否则重启就清零');
      X.Store.meta = null; X.Store.loadMeta();
      assert.strictEqual(X.Store.meta.reviewStickers, 5, '重进读回累计张数');
      assert.strictEqual(X.Store.meta.reviewStickerWords.length, 5, '页内容也读回');
      assert.strictEqual(X.reviewStickerDot(), true, '重进后红点仍亮（还没看过）');
      openStickerPage(X);
      assert.strictEqual(JSON.parse(storeData[M_KEY]).reviewStickersViewed, 5, '"看完"也要落盘');
      // 逐帧渲染不得每帧写盘（真机上 localStorage 同步写会让低配平板掉帧）
      let writes = 0;
      const orig = X.Store.saveMeta.bind(X.Store);
      X.Store.saveMeta = function(){ writes++; return orig(); };
      for (let i = 0; i < 20; i++){ X.G.collection = true; X.render(); }
      X.Store.saveMeta = orig;
      assert.ok(writes <= 1, '已读后重复渲染不该再写盘，实际 ' + writes + ' 次');
      X.Store.resetAll();
      assert.strictEqual(X.Store.meta.reviewStickers, 0, '统一重置清复习贴纸');
      assert.strictEqual(X.Store.meta.reviewStickersViewed, 0);
      assert.deepStrictEqual([...X.Store.meta.reviewStickerWords], []);
      assert.strictEqual(JSON.parse(storeData[M_KEY]).reviewStickers, 0, '清档结果落盘');
    }],
    ['脏档钳制：张数非数字归 0、已读不越过总数、词面不越过一页格数，且绝不抛', () => {
      const { X, storeData } = harness.load();
      const words = ['apple','banana','cat','dog','egg','fish','goat','hat','ice'];
      storeData[M_KEY] = JSON.stringify({ stars:5, unlocks:['pal1'],
        reviewStickers:'9', reviewStickersViewed:100, reviewStickerWords:words });
      assert.doesNotThrow(() => X.Store.loadMeta(), '脏的复习贴纸档不许抛');
      assert.strictEqual(X.Store.meta.reviewStickers, 0, '字符串张数不是数字 → 归 0');
      assert.strictEqual(X.Store.meta.reviewStickersViewed, 0, '已读夹进 [0, 总数]');
      assert.deepStrictEqual([...X.Store.meta.reviewStickerWords], [], '总数 0 时页内容必须空，否则画出幽灵贴纸');
      storeData[M_KEY] = JSON.stringify({ stars:5, unlocks:[], reviewStickers:9,
        reviewStickersViewed:99, reviewStickerWords:words });
      X.Store.loadMeta();
      assert.strictEqual(X.Store.meta.reviewStickersViewed, 9, '已读夹到总数（红点不得反向常亮）');
      assert.strictEqual(X.Store.meta.reviewStickerWords.length, X.stickerSheet(9).fill,
        '词面夹进当前页格数，脏档也不能让格子数超过应得');
      assert.ok(X.Store.meta.reviewStickerWords.every(w => typeof w === 'string'), '非词面对象丢弃');
      for (const raw of ['7', 'null', '[]', 'true', '{oops', '{"reviewStickers":null,"reviewStickerWords":"x"}']){
        storeData[M_KEY] = raw;
        assert.doesNotThrow(() => X.Store.loadMeta(), '垃圾档 ' + raw + ' 不许抛');
        assert.strictEqual(X.Store.meta.reviewStickers, 0);
        assert.deepStrictEqual([...X.Store.meta.reviewStickerWords], []);
      }
    }],
    ['战斗答对不落复习贴纸：sink 只挂在 reviewAnswer 上，配色/图鉴阶梯不受影响', () => {
      const { X } = harness.load();
      X.Store.data = {}; X.Store.settings = {}; X.G.hp = X.G.maxHp;
      harness.seedSeen(X);
      X.startSelectedLevel(0);
      let asked = 0, guard = 0;
      // killflow 同款真机式驱动：只在 play 态答正确卡，其余交给 update 走演出
      while (asked < 4 && guard++ < 20000){
        if (X.G.state === 'play' && X.G.question && X.G.cooldown <= 0 && X.G.round){
          const opt = X.G.options.find(o => o.correct && o.state === 'idle');
          if (opt){ X.answer(opt); asked++; }
        }
        X.update(1/60, 1/60);
      }
      assert.strictEqual(asked, 4, '战斗夹具应真的答对 4 题');
      assert.strictEqual(X.Store.meta.reviewStickers, 0, '战斗答对一张复习贴纸都不给');
      assert.deepStrictEqual([...X.Store.meta.reviewStickerWords], []);
      assert.strictEqual(X.reviewStickerDot(), false, '战斗不该点亮收集册红点');
      assert.deepStrictEqual([...X.Store.meta.unlocks], [], '贴纸档与星数阶梯互不干涉');
    }],
    ['小屏两页都画得开：页签与格子落在面板内、互不自交（页签条挤占的高度不许把格子压没）', () => {
      const { X, getNow, sandbox } = harness.load();
      const disjoint = (a, b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + a.h <= a.y;
      earn(X, getNow, 12, 4);
      for (const [w, h] of [[150, 260], [320, 568], [360, 691], [900, 300], [618, 844], [1280, 800]]){
        sandbox.window.innerWidth = w; sandbox.window.innerHeight = h;
        X.resize();
        X.G.state = 'select';
        X.G.collection = true; X.G.collTab = 'grow'; X.render();
        const panel = X.G.collPanel;
        assert.ok(panel, w + 'x' + h + '：浮层矩形要写出');
        assert.strictEqual(X.G.collTabs.length, 2, w + 'x' + h + '：两个页签');
        for (const tb of X.G.collTabs){
          assert.ok(tb.w > 0 && tb.h > 0, w + 'x' + h + '：页签不可 0 尺寸');
          assert.ok(tb.x >= panel.x && tb.y >= panel.y && tb.x + tb.w <= panel.x + panel.w && tb.y + tb.h <= panel.y + panel.h,
            w + 'x' + h + '：页签越出面板');
        }
        assert.ok(disjoint(X.G.collTabs[0], X.G.collTabs[1]), w + 'x' + h + '：两页签自交会点错一页');
        assert.strictEqual(X.G.collRects.length, 6, w + 'x' + h + '：成长页 6 格不受影响');
        X.G.collTab = 'sticker'; X.render();
        const cs = X.G.collSticker;
        assert.strictEqual(cs.rects.length, PER, w + 'x' + h + '：贴纸页恒 6 格');
        assert.ok(cs.rects.every(r => r.w > 0 && r.h > 0), w + 'x' + h + '：贴纸格被压成 0 尺寸');
        assert.ok(cs.rects.every(r => r.w >= 24 && r.h >= 24 && r.w/r.h <= 1.8), w + 'x' + h +
          '：贴纸格小到读不出词图/被拉成横条 ' + cs.rects.map(r => (r.w|0) + 'x' + (r.h|0)).join(' '));
        assert.ok(cs.rects.every(r => r.x >= panel.x - 1e-6 && r.y >= panel.y - 1e-6
          && r.x + r.w <= panel.x + panel.w + 1e-6 && r.y + r.h <= panel.y + panel.h + 1e-6),
          w + 'x' + h + '：贴纸格越出面板');
        for (let i = 0; i < cs.rects.length; i++)
          for (let j = i + 1; j < cs.rects.length; j++)
            assert.ok(disjoint(cs.rects[i], cs.rects[j]), w + 'x' + h + '：第 ' + i + '/' + j + ' 格自交');
        for (const tb of X.G.collTabs) assert.ok(disjoint(tb, cs.rects[0]), w + 'x' + h + '：贴纸格压住页签，翻页翻不动');
      }
    }],
  ],
};
