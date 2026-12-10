// Task 9：星星汇入 meta（showClear → Store.addStars）+ 配色解锁门槛 + 收集册浮层。
// 分层：addStars/loadMeta 的数据语义在 meta.test.js 已锁；这里锁"生产接线"——
// 结算真的存星、取色池真的受 unlocks 约束（RULING T9-1b：基础池 0/1/2 恒可用，
// pal1/pal2/pal3 各 +1 扩池，兜底绝不越池）、收集册是选关页态且离开地图必收起。
// 注意：vm realm 造出的数组原型与宿主不同，深比较一律先 JSON 往返（同 meta.test.js 手法）。
const assert = require('assert');
const harness = require('./harness');

const M_KEY = 'ultraWordBattle.meta.v1';
// 解锁阶梯（spec 4.5 契约，meta.test.js 同款钉死）
const LADDER = [[6,'pal1'],[12,'pal2'],[20,'dex1'],[30,'pal3'],[42,'dex2'],[56,'dex3']];
const plain = (v) => JSON.parse(JSON.stringify(v));
const EMPTY = () => ({ stars:0, unlocks:[] });

function tap(X, r){ X.onPointer(r.x + r.w/2, r.y + r.h/2); }

// 连续开 n 只怪兽，返回每只的 palIdx（startRound 自己写 G.levelPals，≤3 只）
function pickPalIdxs(X, n){
  X.G.state = 'play';
  X.G.levelIdx = 0;
  X.G.levelWords = [];
  X.G.levelPals = [];
  const out = [];
  for (let i = 0; i < n; i++){ X.startRound(); out.push(X.G.monster.palIdx); }
  return out;
}

// 穷尽取色池：usedPals 手动铺满整个解锁池，逼 startRound 走 freePals 为空的兜底
function pickFromExhaustedPool(X, count){
  const pool = plain(X.unlockedPalIdx());
  X.G.state = 'play';
  X.G.levelIdx = 0;
  X.G.levelWords = [];
  X.G.levelPals = pool.map(i => ({ type:'cyclops', palIdx:i }));
  const out = [];
  for (let i = 0; i < count; i++){ X.startRound(); out.push(X.G.monster.palIdx); }
  return out;
}

module.exports = {
  name: 'star-sink',
  cases: [
    // ===== 结算汇入 =====
    ['通关把 G.stars 累进 meta 且不减', () => {
      const { X } = harness.load(); X.Store.meta = { stars:5, unlocks:[] };
      X.G.stars = 9; X.showClear();
      assert.strictEqual(X.Store.meta.stars, 14);
    }],
    ['同一批星重复 addStars 不重复解锁（解锁集合稳定）', () => {
      const { X } = harness.load(); X.Store.meta = { stars:0, unlocks:[] };
      X.Store.addStars(6); X.Store.addStars(0);
      assert.deepStrictEqual(X.Store.meta.unlocks, ['pal1']);
    }],
    ['showClear 把 newlyUnlocked 亮给结算页（G.clearUnlock），再通关继续累加且不重复亮', () => {
      const { X, storeData } = harness.load(); X.Store.meta = EMPTY();
      X.G.stars = 9; X.showClear();
      assert.deepStrictEqual(plain(X.G.clearUnlock), ['pal1'], '9 星满关至少亮 pal1（6 阈值）');
      assert.deepStrictEqual(JSON.parse(storeData[M_KEY]).stars, 9, '汇入必须经 addStars 落盘');
      X.G.stars = 9; X.showClear();                     // 重打再通关：合法再攒一次（无防刷，RULING T9-4）
      assert.strictEqual(X.Store.meta.stars, 18);
      assert.deepStrictEqual(plain(X.G.clearUnlock), ['pal2'], '18 星：本轮新增解锁只有 pal2');
      X.G.stars = 0; X.showClear();                     // 0 星通关不产生任何解锁
      assert.deepStrictEqual(plain(X.G.clearUnlock), []);
      assert.strictEqual(X.Store.meta.stars, 18, 'addStars(0) 不改累计');
    }],
    ['结算页带新解锁图标时渲染不抛（Proxy ctx 只验通路）', () => {
      const { X } = harness.load(); X.Store.meta = EMPTY();
      X.G.stars = 9; X.showClear(); X.render();
      assert.strictEqual(X.G.state, 'clear');
    }],

    // ===== 配色解锁门槛（RULING T9-1b）=====
    ['新档一关 3 只：palIdx 互不相同且恒在基础池 [0,1,2]（不泄漏锁定配色）', () => {
      const { X } = harness.load(); X.Store.meta = EMPTY();
      for (let trial = 0; trial < 60; trial++){
        const got = pickPalIdxs(X, 3);
        assert.strictEqual(new Set(got).size, 3, '同一关 3 只配色必须互不相同：' + JSON.stringify(got));
        assert.ok(got.every(i => i >= 0 && i <= 2), '未解锁档不得出现 3/4/5 号配色：' + JSON.stringify(got));
      }
    }],
    ['unlockedPalIdx：基础池 [0,1,2]，pal1/pal2/pal3 各扩 1 池（3→4→5→6）', () => {
      const { X } = harness.load(); X.Store.meta = EMPTY();
      assert.deepStrictEqual(plain(X.unlockedPalIdx()), [0,1,2], '新档基础池就是 0/1/2');
      assert.strictEqual(X.isUnlocked('pal1'), false);
      X.Store.addStars(6);
      assert.strictEqual(X.isUnlocked('pal1'), true);
      assert.deepStrictEqual(plain(X.unlockedPalIdx()), [0,1,2,3]);
      X.Store.addStars(6);
      assert.deepStrictEqual(plain(X.unlockedPalIdx()), [0,1,2,3,4]);
      X.Store.addStars(18);                                // 30 星 → pal3
      assert.deepStrictEqual(plain(X.unlockedPalIdx()), [0,1,2,3,4,5], '解锁全部配色后池 = 6 套');
      assert.strictEqual(X.unlockedPalIdx().length, X.PALETTES.length);
    }],
    ['addStars(6) 解锁的 3 号配色在取色中可达（usedPals 铺满基础池时只能拿 3）', () => {
      const { X } = harness.load(); X.Store.meta = EMPTY();
      X.Store.addStars(6);
      X.G.state = 'play'; X.G.levelIdx = 0; X.G.levelWords = [];
      X.G.levelPals = [{ palIdx:0 },{ palIdx:1 },{ palIdx:2 }];
      X.startRound();
      assert.strictEqual(X.G.monster.palIdx, 3, 'freePals 只剩解锁池增量时必须命中 3');
      assert.strictEqual(X.G.monster.pal, X.PALETTES[3], 'pal 对象要跟着新下标走');
    }],
    ['兜底不越池：freePals 穷尽时取色仍全部落在 unlockedPalIdx() 内', () => {
      const { X } = harness.load(); X.Store.meta = EMPTY();
      const pool = plain(X.unlockedPalIdx());
      const draws = pickFromExhaustedPool(X, 300);
      const leaked = draws.filter(i => !pool.includes(i));
      assert.deepStrictEqual(leaked, [], '兜底越出解锁池（典型回归：randi 覆盖全部 6 套配色）');
    }],

    // ===== 阶梯 × 配色映射契约（C-3）=====
    ['契约：每个 palN 映射到真实配色下标（基础池之上、< PALETTES.length）；dex 分组盖 7 造型 3 页', () => {
      const { X } = harness.load();
      assert.deepStrictEqual(plain(X.UNLOCK_STEPS), LADDER, '阶梯 id/阈值/顺序是收集册契约');
      const palSteps = LADDER.filter(([, id]) => /^pal\d+$/.test(id));
      assert.strictEqual(palSteps.length, 3);
      for (const [, id] of palSteps){
        assert.ok(Object.prototype.hasOwnProperty.call(X.PAL_UNLOCK, id), id + ' 必须有 PAL_UNLOCK 映射');
        const idx = X.PAL_UNLOCK[id];
        assert.ok(Number.isInteger(idx) && idx >= 0 && idx < X.PALETTES.length, id + ' → ' + idx + ' 必须是真实配色下标');
        assert.ok(idx >= 3, id + ' 必须是扩池项（基础池 0/1/2 恒可用），解锁才看得见');
      }
      assert.strictEqual(X.DEX_PAGES.length, 3, 'spec 4.5：3 个图鉴页');
      const flat = plain(X.DEX_PAGES).flat();
      assert.strictEqual(flat.length, 7, '3 页恰好盖全 7 只造型');
      assert.strictEqual(new Set(flat).size, 7, '造型不得重复分页');
      assert.ok(flat.every(i => i >= 0 && i < X.LEVEL_MONSTERS.length), 'dex 下标必须在 LEVEL_MONSTERS 内');
    }],

    // ===== loadMeta 脏值收紧（C-2：本 Task 起 total 会被渲染）=====
    ['loadMeta 剥离旧档遗留 stickers 键、挡有限负数/非有限负 stars（只增不减档不许负初值）', () => {
      const { X, storeData } = harness.load();
      // 被裁的旧字段是 stickers:{词→次数}；§P1-3 新增的复习贴纸三件套是**另一组键**，
      // 所以这条迁移锁今天仍然成立：遗留的 stickers 键照旧剥离，合法字段一个不连坐。
      storeData[M_KEY] = JSON.stringify({ stars:12, unlocks:['pal1'], stickers:['apple'] });
      X.Store.loadMeta();
      assert.deepStrictEqual(plain(X.Store.meta),
        { stars:12, unlocks:['pal1'], reviewStickers:0, reviewStickersViewed:0, reviewStickerWords:[] },
        '遗留键不得残留；同档里合法的 stars 不能被连坐清掉');
      X.Store.saveMeta();
      assert.ok(!('stickers' in JSON.parse(storeData[M_KEY])), '剥离后再序列化，不得把遗留键写回去');
      storeData[M_KEY] = JSON.stringify({ stars:-50, unlocks:[] });
      X.Store.loadMeta();
      assert.strictEqual(X.Store.meta.stars, 0, '有限负数 stars 必须归 0');
      assert.strictEqual(X.Store.addStars(3).total, 3, '归 0 后从 0 起算，而不是从 -50 爬坑');
      storeData[M_KEY] = JSON.stringify({ stars:-Infinity, unlocks:['pal1'] });
      X.Store.loadMeta();
      assert.strictEqual(X.Store.meta.stars, 0, '-Infinity 同样归 0');
      assert.deepStrictEqual(plain(X.Store.meta.unlocks), ['pal1'], '好字段保留');
    }],

    // ===== 收集册浮层（RULING T9-3：select 态浮层，命中先于底层控件）=====
    ['G.collection 默认 false；EXPORTS 通路齐（drawCollection/unlockedPalIdx/isUnlocked/PAL_UNLOCK/UNLOCK_STEPS/DEX_PAGES）', () => {
      const { X } = harness.load();
      assert.strictEqual(X.G.collection, false, '收集册初始必须收起');
      for (const k of ['drawCollection','unlockedPalIdx','isUnlocked','PAL_UNLOCK','UNLOCK_STEPS','DEX_PAGES']){
        assert.ok(k in X, k + ' 必须经 harness EXPORTS 暴露给测试');
      }
    }],
    ['选关页 COLLECTION 入口开浮层；浮层吞掉关卡卡/复习点击；✕ 关闭后底层恢复可点', () => {
      const { X } = harness.load(); X.Store.meta = EMPTY();
      X.G.state = 'select';
      X.render();
      assert.ok(X.G.collRect, '选关页要写出 COLLECTION 入口矩形');
      tap(X, X.G.collRect);
      assert.strictEqual(X.G.collection, true, '点入口打开收集册');
      X.render();
      assert.ok(X.G.collClose, '浮层要写出 ✕ 命中矩形');
      assert.ok(X.G.collPanel, '浮层要写出面板矩形（面板内点击只吞不关）');
      assert.strictEqual(X.G.collRects.length, LADDER.length, '网格 6 格与阶梯一一对应');
      assert.deepStrictEqual(plain(X.G.collRects.map(r => r.id)), LADDER.map(x => x[1]), '格子按阶梯原序');
      // 浮层开着点关卡卡：不得穿透进战斗（面板内吞掉 / 面板外关闭，两种都不触发底层）
      tap(X, X.G.selectRects[1]);
      assert.strictEqual(X.G.state, 'select', '浮层打开时关卡卡不得被点进战斗');
      X.G.collection = true; X.render();   // 重新打开，以下断言都在"开着"状态下做
      // 面板内空白：只吞不关
      const inside = { x:X.G.collPanel.x + X.G.collPanel.w/2, y:X.G.collPanel.y + X.G.collPanel.h/2, w:1, h:1 };
      tap(X, inside);
      assert.strictEqual(X.G.collection, true, '面板内点击不得关掉浮层');
      assert.ok(X.G.collClose, '吞掉点击后 ✕ 矩形必须还在');
      // 复习按钮在面板外（底部条带）：点它只关闭浮层，不得进入复习会话
      tap(X, X.G.reviewRect);
      assert.strictEqual(X.G.state, 'select');
      assert.strictEqual(X.G.review, null, '浮层打开时点复习按钮不得 startReview');
      assert.strictEqual(X.G.collection, false, '点面板外应关闭浮层');
      assert.strictEqual(X.G.collClose, null, '关闭后必须清 ✕ 矩形');
      assert.strictEqual(X.G.collPanel, null);
      assert.deepStrictEqual(plain(X.G.collRects), []);
      // 重开再用 ✕ 关闭（另一条明确出口）
      X.G.collection = true; X.render();
      tap(X, X.G.collClose);
      assert.strictEqual(X.G.collection, false, '✕ 关闭浮层');
      assert.strictEqual(X.G.collClose, null);
      // 关闭后同一套关卡卡恢复可点（startSelectedLevel → startRound 后停在 intro）
      tap(X, X.G.selectRects[1]);
      assert.ok(X.G.state !== 'select', '关闭浮层后关卡卡要能正常点进');
      assert.strictEqual(X.G.collection, false, '进战斗时收集册保持收起');
    }],
    ['浮层外点击关闭收集册；收集册渲染 6 格不抛（Proxy ctx 只验通路）', () => {
      const { X } = harness.load(); X.Store.meta = EMPTY();
      X.Store.addStars(12);          // 混合已解锁/未解锁格
      X.G.state = 'select'; X.G.collection = true;
      X.render();
      assert.strictEqual(X.G.collRects.length, 6);
      tap(X, { x:4, y:X.G.collPanel.y - 2, w:1, h:1 });   // 面板外（顶部条带）
      assert.strictEqual(X.G.collection, false, '点浮层外要关闭（孩子随手点空白能退出）');
      assert.strictEqual(X.G.state, 'select');
      X.G.collection = true; X.render();
      assert.ok(X.G.collRects.every(r => Number.isFinite(r.x) && r.w > 0 && r.h > 0), '格子矩形必须有限且非零');
      assert.ok(X.G.collRects.every(r => r.x >= 0 && r.x + r.w <= 1024 && r.y >= 0 && r.y + r.h <= 768),
        '默认 1024×768 下格子不得跑出屏幕');
    }],
    ['离开地图一律收起收集册：startGame / restartGame / exitToSelect（Task 6 清 G.review 的先例位）', () => {
      const { X } = harness.load();
      // 先把浮层真的画出来，否则矩形还是初始空值，"清空"断言会假通过（T9-M3 的要点）。
      const openCollection = () => {
        X.G.state = 'select'; X.G.collection = true; X.render();
        assert.ok(X.G.collPanel && X.G.collClose && X.G.collRects.length === 6, '浮层矩形应已写出');
      };
      openCollection();
      X.startGame();
      assert.strictEqual(X.G.collection, false, 'startGame 收起');
      // T9-M3：三处出口都必须把浮层命中矩形一起清掉（旧写法只有 exitToSelect 清，
      // 残留的 collRects/collClose 会让下一次浮层渲染前仍有"幽灵命中区"）。
      assert.strictEqual(X.G.collPanel, null, 'startGame 清面板矩形');
      assert.strictEqual(X.G.collClose, null, 'startGame 清 ✕ 矩形');
      assert.deepStrictEqual(plain(X.G.collRects), [], 'startGame 清格子矩形');
      openCollection(); X.restartGame();
      assert.strictEqual(X.G.collection, false, 'restartGame 收起');
      assert.strictEqual(X.G.collPanel, null, 'restartGame 清面板矩形');
      assert.strictEqual(X.G.collClose, null, 'restartGame 清 ✕ 矩形');
      assert.deepStrictEqual(plain(X.G.collRects), [], 'restartGame 清格子矩形');
      openCollection(); X.exitToSelect();
      assert.strictEqual(X.G.collection, false, 'exitToSelect 收起');
      assert.strictEqual(X.G.collClose, null, '收起时清掉浮层命中矩形');
      assert.strictEqual(X.G.collPanel, null);
      assert.deepStrictEqual(plain(X.G.collRects), []);
    }],
    ['极窄/矮屏 smoke：COLLECTION 入口与浮层控件落在屏内', () => {
      const { X, sandbox } = harness.load();
      for (const [w, h] of [[320, 568], [375, 812], [1024, 768], [1280, 800], [900, 300]]){
        sandbox.window.innerWidth = w; sandbox.window.innerHeight = h;
        X.resize();
        X.G.state = 'select';
        X.render();
        assert.ok(X.G.collRect, w + 'x' + h + ' 应写出 COLLECTION 入口');
        const inScreen = (r) => Number.isFinite(r.x) && Number.isFinite(r.y) &&
          r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h;
        assert.ok(inScreen(X.G.collRect), w + 'x' + h + ' COLLECTION 入口跑出屏：' + JSON.stringify(plain(X.G.collRect)));
        X.G.collection = true; X.render();
        assert.ok(inScreen(X.G.collClose), w + 'x' + h + ' ✕ 跑出屏：' + JSON.stringify(plain(X.G.collClose)));
        assert.ok(inScreen(X.G.collPanel), w + 'x' + h + ' 面板跑出屏');
        assert.ok(X.G.collRects.length === 6 && X.G.collRects.every(inScreen),
          w + 'x' + h + ' 收集册格子跑出屏');
        // T9-M1：REVIEW / COLLECTION 是同一条带的并排两枚胶囊，"互不重叠"目前只由
        // 构造保证（colX = rvX + rvW + btnGap）。这里把它钉成断言，防止以后有人把
        // 两条按钮改成叠放或让 pairW 少算一个 gap 而让复习按钮吞掉 COLLECTION 的点击。
        assert.ok(X.G.reviewRect, w + 'x' + h + ' 应写出 REVIEW 按钮');
        assert.ok(X.G.reviewRect.x + X.G.reviewRect.w <= X.G.collRect.x,
          w + 'x' + h + ' REVIEW 与 COLLECTION 横向重叠：' +
          JSON.stringify(plain(X.G.reviewRect)) + ' vs ' + JSON.stringify(plain(X.G.collRect)));
        X.G.collection = false;
      }
    }],

    // ===== Task 10：动态格数星条（RULING T10-2；上限按 RULING T10-3 修正为可达成的 12）=====
    // 星条几何必须是纯函数：Proxy ctx 里 fillText/画圆都不可观测，只能验数学与读数文案。
    // 下面几条 starStripLayout 用例里的 13 只是"任意格数"的通用参数（函数与上限解耦），
    // 游戏实际分母是 G.maxStars=12，由五档视口实测与通关页用例钉住。
    ['starStripLayout：13 格星条永不自交（2*starR <= spacing）', () => {
      const { X } = harness.load();
      assert.strictEqual(typeof X.starStripLayout, 'function', '星条几何必须是导出的纯函数');
      for (const barW of [900, 640, 460, 300, 211, 210, 120, 0]){
        for (const s of [0.7, 0.85, 1, 1.3]){
          const lay = X.starStripLayout(s, 0, barW, 13, 7, 3);
          assert.ok(['pips','text'].includes(lay.mode), 'mode 只能是 pips/text：' + JSON.stringify(plain(lay)));
          assert.ok(Number.isFinite(lay.spacing) && Number.isFinite(lay.starR), '几何必须有限：' + barW + '/' + s);
          if (lay.mode === 'pips'){
            assert.ok(lay.starR > 0 && lay.spacing > 0, 'pips 模式下步长与半径必须为正');
            assert.ok(2*lay.starR <= lay.spacing + 1e-9,
              '星格重叠：barW=' + barW + ' s=' + s + ' → ' + JSON.stringify(plain(lay)));
          }
        }
      }
    }],
    ['starStripLayout：步长跌破可辨识下限时退化为 ★ n/max 数字读数', () => {
      const { X } = harness.load();
      const wide = X.starStripLayout(1, 0, 600, 13, 5, 3);
      assert.strictEqual(wide.mode, 'pips');
      assert.strictEqual(wide.maxStars, 13);
      assert.strictEqual(wide.count, 5);
      assert.strictEqual(wide.overflow, 0);
      assert.strictEqual(wide.areaW, 600 - 210, '星条可用宽度 = barW - 210*s（与 drawHud 的心形带一致）');
      assert.ok(Math.abs(wide.spacing - wide.areaW/13) < 1e-9, '步长按 13 格分，而不是硬编码 9');
      assert.ok(Math.abs(wide.starR - Math.min(13, wide.spacing*0.42)) < 1e-9, '半径随步长收缩');
      // 恰好落在下限上 → pips；差一点 → text
      const edge = X.starStripLayout(1, 0, 210 + 13*12, 13, 3, 3);
      assert.strictEqual(edge.mode, 'pips');
      assert.strictEqual(X.starStripLayout(1, 0, 210 + 13*12 - 1, 13, 3, 3).mode, 'text');
      // 负/零可用宽度（极窄分屏）绝不能给出负步长的星格
      assert.strictEqual(X.starStripLayout(0.7, 0, 120, 13, 3, 3).mode, 'text');
      assert.strictEqual(X.starStripLayout(0.7, 0, 0, 13, 3, 3).mode, 'text');
    }],
    ['starStripLayout：count 夹在 [0, maxStars]，溢出走 +N 而不是第 14 个格', () => {
      const { X } = harness.load();
      const over = X.starStripLayout(1, 0, 600, 13, 15, 3);
      assert.strictEqual(over.count, 13, '星格最多画 13 个');
      assert.strictEqual(over.overflow, 2, '多出来的 2 星走 +N 标签');
      assert.strictEqual(X.starStripLayout(1, 0, 600, 13, -3, 3).count, 0, '脏负数不会画出反向格');
      assert.strictEqual(X.starStripLayout(1, 0, 600, 0, 4, 3).maxStars, 1, 'maxStars 脏值兜底为 1 格');
    }],
    // T10 Minor-2：闭包偷读 G.maxHp 的 helper 不可能是纯函数——污染全局就能改结果。
    ['starStripLayout 是真纯函数：maxHp 显式传参，不读 G（T10 Minor-2）', () => {
      const { X } = harness.load();
      X.G.maxHp = 5;                                    // 故意污染全局
      const polluted = X.starStripLayout(1, 0, 600, 12, 5, 3);
      X.G.maxHp = 3;
      const clean = X.starStripLayout(1, 0, 600, 12, 5, 3);
      assert.deepStrictEqual(plain(polluted), plain(clean),
        '同参结果不得随 G.maxHp 变化 —— areaX 必须用显式 maxHp 参数');
      assert.strictEqual(clean.areaX, 100 + 3*28 + 14, 'areaX = barX + 100*s + maxHp*28*s + 14*s');
    }],
    ['五档视口实测：drawHud 写出的 12 格几何不自交（RULING T10-3 上限 + Minor-1 逐档切片）', () => {
      const { X, sandbox, textLog } = harness.load();
      const seen = {};
      for (const [w, h] of [[320, 568], [375, 812], [768, 1024], [1024, 768], [1280, 800]]){
        sandbox.window.innerWidth = w; sandbox.window.innerHeight = h;
        X.resize();
        X.startGame();
        X.G.stars = 12;
        X.G.state = 'play';
        // Minor-1：textLog 是整场的累加器，必须按视口切片，否则"读数/+N"可能只是
        // 更早视口留下的渲染在替本视口过关。
        const t0 = textLog.length;
        X.render();
        const txt = textLog.slice(t0);
        const lay = plain(X.G.starLayout);
        assert.ok(lay, w + 'x' + h + ' drawHud 必须写出星条几何（G.starLayout）');
        assert.strictEqual(lay.maxStars, 12, w + 'x' + h + ' HUD 上限 = 合法可打满的 12（RULING T10-3）');
        if (lay.mode === 'pips'){
          assert.ok(lay.starR > 0 && lay.spacing > 0, w + 'x' + h + ' 星格几何非正：' + JSON.stringify(lay));
          assert.ok(2*lay.starR <= lay.spacing + 1e-9, w + 'x' + h + ' 星格重叠：' + JSON.stringify(lay));
          assert.ok(lay.areaX + lay.spacing*(12 - 0.5) <= lay.barX + lay.barW + 1e-6,
            w + 'x' + h + ' 第 12 格越出 HUD 条：' + JSON.stringify(lay));
        } else {
          // 裁定（Task 1 ruling）后文本读数三档退化（★ n/max → ★ n → 不画），不再必画。
          // 钉真实几何：画了则文本只能是这两档之一、左缘不得压心形带；让位则必须
          // 连最小档都真装不下（harness 10px/字度量），且画面上确实一个 ★ 读数都没出现。
          const hl = plain(X.G.hudHearts);
          const sr = plain(X.G.starReadout);
          if (sr){
            assert.ok(sr.text === '★ ' + lay.total || sr.text === '★ ' + lay.total + '/' + lay.maxStars,
              w + 'x' + h + ' 读数文本非法：' + sr.text);
            assert.ok(sr.x - sr.w >= hl.hpRight - 1e-6,
              w + 'x' + h + ' 读数压上心形带：left=' + (sr.x - sr.w).toFixed(1) + ' hpRight=' + hl.hpRight.toFixed(1));
          } else {
            const room = hl.readX - 6*lay.s - hl.hpRight;
            assert.ok(room < ('★ ' + lay.total).length * 10,
              w + 'x' + h + ' room=' + room.toFixed(1) + ' 装得下最小档读数却被丢弃');
            assert.ok(!txt.some(t => t.startsWith('★')),
              w + 'x' + h + ' G.starReadout 为 null 却画出了 ★ 读数');
          }
        }
        seen[w + 'x' + h] = lay.mode;
        const t1 = textLog.length;
        X.G.stars = 14; X.render();   // 14 = 12 满 + 溢出 2 → "+2"
        const txt2 = textLog.slice(t1);
        if (seen[w + 'x' + h] === 'pips'){
          assert.ok(txt2.some(t => t === '+' + (14 - 12)), w + 'x' + h + ' pips 模式超上限要亮 +N');
        }
      }
      // 至少 3 档（平板横竖屏）真的画格子，否则这条测试等于什么都没验
      assert.ok(Object.values(seen).filter(m => m === 'pips').length >= 3, JSON.stringify(seen));
    }],
    // RULING T10-3：分母从不可达的 13 修正为可达成的 12（每只上限 3/4/5；第 1 只携带种子
    // 为 0 且只有 3 词，maxCombo 至多 3，永远吃不到连击星）。这条测试证明"整条打满"合法可达。
    ['星条可被合法游玩完全点亮：3 + 4 + 5 = 12 = G.maxStars（RULING T10-3）', () => {
      const { X, sandbox, textLog } = harness.load(); X.Store.data = {};
      sandbox.window.innerWidth = 1024; sandbox.window.innerHeight = 768;
      X.resize();
      X.startGame();
      assert.strictEqual(X.G.maxStars, 12);
      // 第 1 只：3 题全对也只能 maxCombo=3 → 无连击星，封顶 3
      X.G.round = { mode:'battle', combo:3, maxCombo:3 }; X.G.wrongTries = 0;
      assert.strictEqual(X.awardMonsterStars(), 3, '第 1 只封顶 3 星（够不到 5 连击）');
      // 第 2 只：携带 3 连击再对 2 题 → 5 连击 → 3+1=4
      X.G.round = { mode:'battle', combo:5, maxCombo:5 }; X.G.wrongTries = 0;
      assert.strictEqual(X.awardMonsterStars(), 4, '第 2 只封顶 4 星（含连击星）');
      // 第 3 只 = Task 11 的 Boss：3 + 1 连击 + 1 Boss = 5。Task 11 落地 isBoss 后，
      // 这一步从旧的 `G.stars += 5` 假记账改走**真实 Boss 结算**——星上限若漂移，这里立刻炸。
      X.G.monster = { boss: true };
      X.G.round = { mode:'battle', combo:5, maxCombo:5 }; X.G.wrongTries = 0;
      assert.strictEqual(X.awardMonsterStars(), 5, 'Boss 封顶 5（3 基础 + 连击 1 + Boss 1，真实 awardMonsterStars 通路）');
      assert.strictEqual(X.G.stars, X.G.maxStars, '一关理论最大 3+4+5=12 == 星条上限：满条可达');
      X.G.state = 'play';
      const t0 = textLog.length;
      X.render();
      const lay = plain(X.G.starLayout);
      assert.strictEqual(lay.mode, 'pips', '1024×768 应画格子');
      assert.strictEqual(lay.count, 12);
      assert.strictEqual(lay.count, lay.maxStars, '12 格全亮（drawHud 的 on = i < count 覆盖整行）');
      assert.strictEqual(lay.overflow, 0, '正好满条不算溢出');
      assert.ok(!textLog.slice(t0).some(t => /^\+\d+$/.test(t)), '满条不得画 +N 溢出标签');
    }],
    // T10 Minor-3（Task 1 修订）：text 模式数字读数的测量左缘不得压上心形带。
    // 原用例按 barX + 100*s 死区公式钉 heartsRight；hudHeartsLayout 落地后心形带从胶囊
    // 左内缘起分配、星条 areaX 跟随心形右缘，470/500 两档因此从 text 翻成 pips，旧公式
    // 成了钉死区几何的幻影位置——改读 G.hudHearts.hpRight（真实绘制的右缘），断言本身
    // （读数实测左缘 >= 心形右缘）不放宽。跳过条件同步换成"读数自己就装不进胶囊"
    // （320×568 档 harness 保守实测宽 60 > 胶囊内宽，条内任何摆位都无解，留给真机清单）。
    ['text 模式数字读数左缘不与心形带重叠（T10 Minor-3）', () => {
      const { X, sandbox } = harness.load();
      let checked = 0;
      for (const [w, h] of [[320, 568], [375, 812], [470, 812], [500, 812], [768, 1024], [1024, 768], [1280, 800]]){
        sandbox.window.innerWidth = w; sandbox.window.innerHeight = h;
        X.resize(); X.startGame();
        X.G.stars = X.G.maxStars; X.G.state = 'play';
        X.render();
        const lay = plain(X.G.starLayout);
        if (!lay || lay.mode !== 'text') continue;   // pips 模式几何由 starStripLayout 用例锁
        const hl = plain(X.G.hudHearts);
        assert.ok(hl, w + 'x' + h + ' text 模式必须写出心形带几何（G.hudHearts）');
        // Task 1 裁定后读数会三档退化（★ n/max → ★ n → 不画），不能再用"必定是长格式"
        // 反推宽度——读真实画出的 G.starReadout，断言强度不变：实测左缘 >= 心形右缘。
        const sr = plain(X.G.starReadout);
        if (sr){
          const leftEdge = sr.x - sr.w;
          if (leftEdge < lay.barX) continue;   // 读数自身越出胶囊：harness 保守高估，不是摆位的错
          assert.ok(leftEdge >= hl.hpRight - 1e-6,
            w + 'x' + h + ' 读数压上心形带：leftEdge=' + leftEdge.toFixed(1) + ' < hpRight=' + hl.hpRight.toFixed(1));
        } else {
          // 让位必须是因为连最小档都真装不下，而且心形没为它牺牲（裁定的核心不变式）
          const room = hl.readX - 6*lay.s - hl.hpRight;
          assert.ok(room < ('★ ' + lay.total).length * 10,
            w + 'x' + h + ' room=' + room.toFixed(1) + ' 装得下最小档读数却被丢弃');
          assert.ok(hl.hpR >= 0.72*11*lay.s - 0.01 || hl.hpRight >= hl.readX - 0.5,
            w + 'x' + h + ' 心形为读数让位（hpR=' + hl.hpR.toFixed(2) + '）');
        }
        checked++;
      }
      assert.ok(checked >= 1, '至少一个视口真的执行了几何断言，否则这条测试是死的');
    }],
    // T9-M2：PAL_UNLOCK 漏配一个 id 时，收集册的色板格不得每帧抛异常
    ['未映射的 palN id 只画灰格，不再让 drawCollection 每帧抛', () => {
      const { X } = harness.load();
      X.Store.meta = { stars:999, unlocks:['pal99'] };
      X.UNLOCK_STEPS.push([999,'pal99']);
      assert.strictEqual(X.isUnlocked('pal99'), true, '已解锁才会走进读 p.body 的分支');
      assert.strictEqual(X.PAL_UNLOCK['pal99'], undefined, '故意造一个没有映射的 id');
      X.G.state = 'select'; X.G.collection = true;
      X.render();   // 旧写法：PALETTES[undefined % 6] → p=undefined → p.body 抛 TypeError
      assert.strictEqual(X.G.collRects.length, 7, '6 格 + 1 个未映射格都要画出来');
    }],
    ['通关页星条分母跟 maxStars 走（RULING T10-3：12 而非 MONSTERS_PER_LEVEL*3=9）', () => {
      const { X, textLog } = harness.load();
      X.Store.meta = EMPTY();
      X.G.stars = 11; X.showClear(); X.render();
      const den = textLog.filter(t => /★ × \d+ \/ \d+/.test(t));
      assert.ok(den.length, '结算页要画星条读数');
      assert.ok(den.some(t => t.indexOf('/ 12') > 0), '分母必须是可达成的 12，实得 ' + JSON.stringify(den));
      assert.ok(!den.some(t => /\/ 9$/.test(t)), '不得再出现旧的硬编码 9 分母');
    }],
    // 终审 F7：12 曾四处手抄、退役的 9 星分母还活在脏值兜底里。常量收口后钉三件事：
    // 值就是 12（不是 spec 4.6 的 13）、每个 maxStars 入口读它、结算页兜底不得回退到 9。
    ['MAX_LEVEL_STARS 唯一真源：满关恰好 12 绝非 13，结算页脏值兜底不再回 9', () => {
      const { X, textLog } = harness.load();
      assert.strictEqual(X.MAX_LEVEL_STARS, 12, 'RULING T10-3：3+4+5 = 12；spec 4.6 的 13 已被裁定推翻');
      X.Store.meta = EMPTY(); X.G.soundOn = false;
      X.startGame();
      assert.strictEqual(X.G.maxStars, X.MAX_LEVEL_STARS, 'startGame 的星条上限必须来自常量');
      X.restartGame();
      assert.strictEqual(X.G.maxStars, X.MAX_LEVEL_STARS, 'restartGame 同样不得手抄字面量');
      // 整关打满走真实 award 通路（与 boss 全通关用例同口径）：3+4+5 = 12
      X.G.stars = 0; X.G.wrongTries = 0;
      X.G.round = { mode:'battle', combo:3, maxCombo:3 };
      assert.strictEqual(X.awardMonsterStars(), 3, '第 1 只封顶 3');
      X.G.round = { mode:'battle', combo:5, maxCombo:5 };
      assert.strictEqual(X.awardMonsterStars(), 4, '第 2 只封顶 4');
      X.G.monster = { boss:true };
      X.G.round = { mode:'battle', combo:5, maxCombo:5 };
      assert.strictEqual(X.awardMonsterStars(), 5, 'Boss 封顶 5');
      assert.strictEqual(X.G.stars, X.MAX_LEVEL_STARS, '满关恰好 12 星，13 不可达');
      // 兜底通路：maxStars 被脏成 0 时结算页分母仍读常量（旧写法 MONSTERS_PER_LEVEL*3 会画 9）
      X.G.clearUnlock = [];
      X.showClear();
      X.G.maxStars = 0;
      const t0 = textLog.length;
      X.render();
      const den = textLog.slice(t0).filter(t => /★ × \d+ \/ \d+/.test(t));
      assert.ok(den.some(t => /\/ 12$/.test(t)), '脏值兜底必须落在 MAX_LEVEL_STARS，实得 ' + JSON.stringify(den));
      assert.ok(!den.some(t => /\/ 9$/.test(t)), '已退役的 9 星分母不得借兜底复活');
    }],
  ],
};
