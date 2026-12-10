// Task 8：meta.v1 跨局存档（累计星 / 解锁）+ 统一重置。终审判定的 stickers:{词→次数} 因无消费者被裁，
// 本文件同时锁住"旧档带该键 → 读取容忍、写回前剥离"的迁移行为（§P1-3 新增的复习贴纸是另一组键）。
// 分层：Store 只管数据与写盘（且绝不碰 settings.v1）；二次确认、视图清理、回地图都在
// Teacher 面板的接线里（RULING T8-1：不许把现有的 "Reset session" 改成清全档）。
const assert = require('assert');
const harness = require('./harness');

const P_KEY = 'ultraWordBattle.progress.v1';
const S_KEY = 'ultraWordBattle.settings.v1';
const M_KEY = 'ultraWordBattle.meta.v1';
// 解锁阶梯契约（spec 4.5）：写死在测试里，实现改名/换序/调阈值都必须炸（Task 9 读这些 id）
const LADDER = [[6,'pal1'],[12,'pal2'],[20,'dex1'],[30,'pal3'],[42,'dex2'],[56,'dex3']];
const ALL_IDS = LADDER.map(x => x[1]);
// 默认档形状 = index.html 的 defaultMeta()。§P1-3（spec 2026-12-10）给复习加了三个跨局键：
// 累计张数 / 已读张数 / 当前页词面。被终审裁掉的旧字段 stickers:{词→次数} 仍然不认，
// 本文件的迁移锁照旧钉它（键名不同，两件事互不覆盖）。
const EMPTY = () => ({ stars:0, unlocks:[], reviewStickers:0, reviewStickersViewed:0, reviewStickerWords:[] });

// 沙箱 realm 里造出的对象/数组，其原型不是宿主 realm 的，deepStrictEqual 会因原型不同而失败
// （既有套件因此只用值断言）。这里用 JSON 往返把值搬回宿主 realm，再严格比形状。
const plain = (v) => JSON.parse(JSON.stringify(v));

function zeroMeta(X){ X.Store.meta = EMPTY(); }
function tap(X, r){ X.onPointer(r.x + r.w/2, r.y + r.h/2); }

// 打开 Teacher 面板并让它写出命中矩形（面板控件矩形只在绘制那一帧存在）
function openTeacher(X){
  X.G.state = 'select';
  X.G.teacher = true;
  X.G.teacherRects = {};
  X.render();
  return X.G.teacherRects;
}

// 种 n 个"已到期"的词（与 review 用例同一手法），让选关页的 REVIEW · N 有真实读数
function seedDue(X, getNow, n){
  const pool = X.LEVELS.flatMap(l => l.groups.flatMap(g => X.BANK[g] || []));
  const uniq = [...new Map(pool.filter(X.wordUsable).map(w => [w.w, w])).values()].slice(0, n);
  const now = getNow();
  uniq.forEach((w, i) => { X.Store.data[w.w] = { seen:1, ok:1, streak:0, stage:1, due: now - 1000 - i }; });
  return uniq;
}

module.exports = {
  name: 'meta',
  cases: [
    // ===== Store 数据层 =====
    ['默认 meta 为空：旧档只有 progress.v1 也不回填历史星', () => {
      const { X, storeData } = harness.load();
      // 模拟升级前留下的老档：一堆词已经练到很高熟练度，但完全没有 meta.v1
      storeData[P_KEY] = JSON.stringify({
        apple:{ seen:9, ok:9, streak:3, stage:6, due:0 },
        banana:{ seen:6, ok:6, streak:2, stage:5, due:0 },
      });
      X.Store.load();
      assert.ok(X.Store.meta, 'Store.meta 必须存在（boot 时 loadMeta 给默认）');
      assert.deepStrictEqual(plain(X.Store.meta), EMPTY(), '缺 meta 必须给默认空档');
      assert.strictEqual(X.Store.data.apple.stage, 6, '旧 progress.v1 语义不变、直接可读');
      assert.strictEqual(storeData[M_KEY], undefined, 'boot 读档不得顺手写 meta（不回填）');
    }],
    ['addStars 按阶梯解锁（6 解锁 1 项、12 解锁 2 项、15 无新）', () => {
      const { X } = harness.load(); zeroMeta(X);
      let r = X.Store.addStars(6);
      assert.deepStrictEqual(plain(r.newlyUnlocked), ['pal1']);
      r = X.Store.addStars(6);                 // 累计 12
      assert.deepStrictEqual(plain(r.newlyUnlocked), ['pal2']);
      r = X.Store.addStars(3);                 // 15，无新
      assert.deepStrictEqual(plain(r.newlyUnlocked), []);
      assert.strictEqual(r.total, 15);
    }],
    ['阈值边界：恰好 5 不解锁、恰好 6/12 各解锁一项（spec 4.5 验收）', () => {
      const { X } = harness.load(); zeroMeta(X);
      assert.deepStrictEqual(plain(X.Store.addStars(5).newlyUnlocked), [], '差 1 星不能提前解锁');
      assert.strictEqual(X.Store.meta.unlocks.length, 0);
      assert.strictEqual(X.Store.addStars(1).newlyUnlocked.length, 1, '恰好 6 星');
      assert.strictEqual(X.Store.meta.stars, 6);
      assert.deepStrictEqual(plain(X.Store.addStars(5).newlyUnlocked), [], '11 星仍只有 1 项');
      assert.deepStrictEqual(plain(X.Store.addStars(1).newlyUnlocked), ['pal2'], '恰好 12 星');
      assert.deepStrictEqual(plain(X.Store.meta.unlocks), ['pal1','pal2']);
    }],
    ['addStars 只增不减：0 / 负数 / 非有限数都不掉星、不重复解锁', () => {
      const { X } = harness.load(); zeroMeta(X);
      X.Store.addStars(20);
      assert.deepStrictEqual(plain(X.Store.addStars(0)), { total:20, newlyUnlocked:[] }, 'addStars(0) 不重复解锁');
      X.Store.addStars(-100);
      X.Store.addStars(NaN);
      assert.strictEqual(X.Store.meta.stars, 20, '累计星只增不减');
      assert.deepStrictEqual(plain(X.Store.meta.unlocks), ['pal1','pal2','dex1'], '已解锁项不重锁、不重复追加');
      assert.deepStrictEqual(plain(X.Store.addStars(1).newlyUnlocked), [], '同一批星再加 1 不该冒出重复解锁');
    }],
    ['完整阶梯 6 项按契约顺序解锁；56 之后不再有新 id', () => {
      const { X } = harness.load(); zeroMeta(X);
      const first = X.Store.addStars(56);
      assert.strictEqual(first.total, 56);
      assert.deepStrictEqual(plain(first.newlyUnlocked), ALL_IDS, '阶梯 id/顺序是 Task 9 的契约');
      assert.deepStrictEqual(plain(X.Store.meta.unlocks), ALL_IDS);
      assert.deepStrictEqual(plain(X.Store.addStars(40).newlyUnlocked), [], '阶梯走完后再加星不产生 id');
      assert.deepStrictEqual(Object.keys(X.Store.meta).sort(), Object.keys(EMPTY()).sort(),
        'meta 形状锁死为默认那几键：addStars 不得复活任何幽灵字段');
      // 小额累加必须得到同一集合（证明解锁只看累计值，与加注方式无关）
      zeroMeta(X);
      for (let i = 0; i < 57; i++) X.Store.addStars(1);
      assert.deepStrictEqual(plain(X.Store.meta.unlocks), ALL_IDS);
      assert.strictEqual(X.Store.meta.stars, 57);
    }],
    ['loadMeta 对垃圾存档回默认、不抛（与 settings 同一防御姿势）', () => {
      const { X, storeData } = harness.load();
      const garbage = ['17', '[1,2,3]', '[{"stars":9}]', '{oops', 'true', 'false', '"9"', 'null', ''];
      for (const raw of garbage){
        storeData[M_KEY] = raw;
        assert.doesNotThrow(() => X.Store.loadMeta(), 'loadMeta 遇到 ' + JSON.stringify(raw) + ' 不能抛');
        assert.deepStrictEqual(plain(X.Store.meta), EMPTY(), '垃圾存档 ' + JSON.stringify(raw) + ' 必须回默认');
      }
      // 字段级损坏（对象本体是好的）+ 旧档遗留的 stickers 键（终审已裁）：损坏字段归默认、
      // 遗留键容忍读取但当场剥离，且回写永不再带它 —— 这就是迁移锁。
      storeData[M_KEY] = JSON.stringify({ stars:'9', unlocks:null, stickers:{ apple:3 } });
      assert.doesNotThrow(() => X.Store.loadMeta(), '带遗留 stickers 键的脏档同样不许抛');
      assert.deepStrictEqual(plain(X.Store.meta), EMPTY(), '字段级损坏逐项回默认，stickers 键不得残留在内存档');
      X.Store.saveMeta();
      assert.deepStrictEqual(JSON.parse(storeData[M_KEY]), EMPTY(), 'saveMeta 必须写出无 stickers 键的两键档');
      assert.strictEqual(X.Store.addStars(6).total, 6, '被污染的星数不能参与字符串拼接');
      // 部分字段缺失（旧版 meta 演进）按默认补齐，且不丢已有数据
      storeData[M_KEY] = JSON.stringify({ stars:13, unlocks:['pal1'] });
      X.Store.loadMeta();
      assert.strictEqual(X.Store.meta.stars, 13, '合法的 stars/unlocks 必须保留');
      assert.deepStrictEqual(plain(X.Store.meta), Object.assign(EMPTY(), { stars:13, unlocks:['pal1'] }), '缺档补齐后的形状恰好就是默认那几键');
    }],
    ['saveMeta 真的把 meta.v1 写进 localStorage 并能读回', () => {
      const { X, storeData } = harness.load(); zeroMeta(X);
      X.Store.addStars(12);
      X.Store.saveMeta();
      assert.ok(typeof storeData[M_KEY] === 'string', 'meta 必须落盘（key 独立于 progress）');
      assert.deepStrictEqual(JSON.parse(storeData[M_KEY]), Object.assign(EMPTY(), { stars:12, unlocks:['pal1','pal2'] }));
      // 只写 meta 键：addStars 不得顺手把成长档混进 progress.v1（词表遍历会被污染）
      const progRaw = storeData[P_KEY];
      assert.ok(progRaw === undefined || progRaw === '{}', 'addStars 不该写 progress.v1（实得 ' + progRaw + '）');
      assert.ok(!/unlocks|"stars"/.test(progRaw || ''), 'meta 字段不得污染 progress 存档');
      X.Store.meta = null;
      X.Store.loadMeta();
      assert.strictEqual(X.Store.meta.stars, 12, '重启后读回累计星');
      assert.deepStrictEqual(plain(X.Store.meta.unlocks), ['pal1','pal2'], '重启后读回解锁（不会重新锁上）');
      assert.deepStrictEqual(plain(X.Store.meta), Object.assign(EMPTY(), { stars:12, unlocks:['pal1','pal2'] }),
        '往返后的形状仍是默认那几键，被裁的 stickers:{词→次数} 不许复活');
    }],
    ['resetAll 清 progress+meta 并写盘、保留 settings、不动视图态', () => {
      const { X, storeData } = harness.load(); zeroMeta(X);
      X.Store.data.apple = { seen:2, ok:2, streak:1, stage:2, due:0 };
      X.Store.save();
      X.Store.addStars(30);
      X.Store.settings.echoOn = false;
      X.Store.settings.soundOn = true;
      X.Store.saveSettings();
      const settingsRaw = storeData[S_KEY];
      assert.ok(settingsRaw, '前置：settings 已落盘');
      // 视图态属于接线，Store.resetAll 必须不越界去清
      X.G.review = { queue:[[]], groupIdx:0 };
      X.G.round = { idx:3, combo:2 };
      X.G.stats = { apple:{ total:2, ok:2 } };
      X.Store.resetAll();
      assert.deepStrictEqual(plain(X.Store.data), {}, 'progress 清空');
      assert.deepStrictEqual(plain(X.Store.meta), EMPTY(), 'meta 回到默认空档');
      assert.strictEqual(storeData[P_KEY], '{}', '清空要写盘，否则重启又复活');
      assert.deepStrictEqual(JSON.parse(storeData[M_KEY]), EMPTY(), 'meta 清空要写盘');
      assert.strictEqual(storeData[S_KEY], settingsRaw, 'settings.v1 一个字节都不许变');
      assert.strictEqual(X.Store.settings.echoOn, false, '内存里的 settings 也保持原样');
      assert.deepStrictEqual(plain(X.G.review), { queue:[[]], groupIdx:0 }, 'Store 层保持纯数据');
      assert.strictEqual(X.G.round.idx, 3);
      assert.deepStrictEqual(plain(X.G.stats.apple), { total:2, ok:2 });
      // 清完再攒星：从 0 开始重新走阶梯
      assert.deepStrictEqual(plain(X.Store.addStars(6).newlyUnlocked), ['pal1']);
    }],

    // ===== Teacher 面板接线 =====
    ['Reset session 仍只清本轮统计，不碰 progress/meta（RULING T8-1）', () => {
      const { X } = harness.load(); zeroMeta(X);
      X.Store.data.apple = { seen:1, ok:1, streak:0, stage:1, due:0 };
      X.Store.save();
      X.Store.addStars(9);
      X.G.stats = { apple:{ word:{ w:'apple', es:['🍎'] }, total:2, ok:1 } };
      const T = openTeacher(X);
      assert.ok(T.reset, '原有 Reset session 控件必须还在');
      assert.ok(T.resetAll, '需要一条独立的全量重置控件');
      tap(X, T.reset);
      assert.deepStrictEqual(plain(X.G.stats), {}, 'Reset session 清本轮统计');
      assert.strictEqual(X.Store.data.apple.seen, 1, '复习进度不能被 Reset session 清掉');
      assert.strictEqual(X.Store.meta.stars, 9, '累计星不能被 Reset session 清掉');
      assert.strictEqual(X.G.teacher, true, '清完面板保持打开');
      assert.strictEqual(X.G.state, 'select', '不该把孩子踢出地图');
    }],
    ['全量重置第一点只武装，第二点才清档（单点绝不清档）', () => {
      const { X } = harness.load(); zeroMeta(X);
      X.Store.data.apple = { seen:1, ok:1, streak:0, stage:1, due:0 };
      X.Store.save();
      X.Store.addStars(9);
      const T = openTeacher(X);
      tap(X, T.resetAll);
      assert.strictEqual(X.G.teacherResetArm, true, '第一点应进入待确认');
      assert.strictEqual(X.Store.data.apple.seen, 1, '第一点不得清复习进度');
      assert.strictEqual(X.Store.meta.stars, 9, '第一点不得清累计星');
      assert.strictEqual(X.G.teacher, true);
      // 重画一帧：控件矩形必须仍然写在同一处，第二点才落得下去
      X.render();
      tap(X, X.G.teacherRects.resetAll);
      assert.deepStrictEqual(plain(X.Store.data), {}, '第二点才真的清 progress');
      assert.strictEqual(X.Store.meta.stars, 0, '第二点才真的清 meta');
    }],
    ['全量重置第二点：清档后保留 settings、回地图、REVIEW · N 立刻归零', () => {
      const { X, storeData, getNow } = harness.load(); zeroMeta(X);
      const due = seedDue(X, getNow, 6);
      X.Store.save();
      X.Store.addStars(30);
      X.Store.settings.echoOn = true;
      X.Store.saveSettings();
      const settingsRaw = storeData[S_KEY];
      X.G.state = 'select';
      // relayout 在 boot 时已经把缓存刷成 0 了，这里强制对齐一次，让 N=6 成为"重置前"的真实读数
      assert.strictEqual(X.refreshDueCount(true), due.length, '前置：地图上 REVIEW · N 有数');
      X.G.stats = { apple:{ word:{ w:'apple', es:['🍎'] }, total:1, ok:1 } };
      X.G.review = { queue:[[]], groupIdx:0 };
      X.G.round = { idx:2, combo:1 };
      const T = openTeacher(X);
      assert.strictEqual(X.refreshDueCount(false), due.length, '前置：缓存里的 N 仍是清档前的读数');
      tap(X, T.resetAll);
      tap(X, X.G.teacherRects.resetAll);
      assert.deepStrictEqual(plain(X.Store.data), {});
      assert.strictEqual(X.Store.meta.stars, 0);
      assert.deepStrictEqual(plain(X.Store.meta.unlocks), []);
      assert.strictEqual(storeData[S_KEY], settingsRaw, '统一重置保留 settings.v1（spec 数据迁移）');
      assert.strictEqual(X.Store.settings.echoOn, true);
      assert.deepStrictEqual(plain(X.G.stats), {}, '接线清本轮统计');
      assert.strictEqual(X.G.review, null, '接线清复习会话');
      assert.strictEqual(X.G.round, null, '接线清 Round Runner');
      assert.strictEqual(X.G.teacher, false, '面板关闭');
      assert.strictEqual(X.G.teacherResetArm, false, '执行后武装态归零');
      assert.strictEqual(X.G.state, 'select', '回到地图（本局已无意义）');
      assert.strictEqual(X.G.dueCount, 0, 'REVIEW · N 必须立刻反映清档（强制失效缓存）');
      assert.strictEqual(X.refreshDueCount(false), 0);
      assert.strictEqual(X.G.dueData, X.Store.data, '到期数缓存必须重新对齐到清档后的词表');
      assert.strictEqual(X.Store.dueWords(999).length, 0, '到期词真的没了');
      assert.deepStrictEqual(JSON.parse(storeData[M_KEY]), EMPTY(), '清档结果必须落盘');
      assert.deepStrictEqual(JSON.parse(storeData[P_KEY]), {}, '清档结果必须落盘');
    }],
    ['关掉面板作废待确认；重新打开必须从头再来', () => {
      const { X } = harness.load(); zeroMeta(X);
      X.Store.data.apple = { seen:1, ok:1, streak:0, stage:1, due:0 };
      X.Store.save();
      X.Store.addStars(9);
      const T = openTeacher(X);
      tap(X, T.resetAll);
      assert.strictEqual(X.G.teacherResetArm, true);
      tap(X, X.G.teacherRects.close);          // 家长关面板
      assert.strictEqual(X.G.teacher, false);
      assert.strictEqual(X.G.teacherResetArm, false, '关面板即作废待确认');
      // 长按齿轮重新打开（真实开面板路径），必须回到未武装状态
      X.G.gearHold = { t:0, need:0 };
      X.update(0.05, 0.05);
      assert.strictEqual(X.G.teacher, true, '齿轮长按打开面板');
      assert.strictEqual(X.G.teacherResetArm, false);
      X.render();
      tap(X, X.G.teacherRects.resetAll);        // 单点：只武装，不清档
      assert.strictEqual(X.Store.data.apple.seen, 1, '重开面板后第一点仍不清档');
      assert.strictEqual(X.Store.meta.stars, 9);
      // 切关（另一条关面板路径）同样作废武装
      X.render();
      tap(X, X.G.teacherRects.levels[1]);
      assert.strictEqual(X.G.teacher, false);
      assert.strictEqual(X.G.teacherResetArm, false, '点关卡切关也要作废待确认');
      assert.strictEqual(X.Store.data.apple.seen, 1, '切关本身绝不清全档');
      assert.strictEqual(X.Store.meta.stars, 9);
    }],
    ['极窄/宽屏 smoke：全量重置控件落在屏内且不与其它控件重叠', () => {
      const { X, sandbox } = harness.load(); zeroMeta(X);
      const disjoint = (a, b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
      for (const [w, h] of [[150, 260], [320, 568], [768, 1024], [1280, 800]]){
        sandbox.window.innerWidth = w; sandbox.window.innerHeight = h;
        X.resize();
        // 塞满统计，逼列表行高收缩到最低，看控件行会不会和列表/开关叠在一起
        X.G.stats = {};
        ['apple','banana','cat','dog','egg','fish','goat','hat','ice','jug','kite','lion'].forEach(k => {
          X.G.stats[k] = { word:{ w:k, es:['🍎'] }, total:3, ok:1 };
        });
        const T = openTeacher(X);
        const R = T.resetAll;
        assert.ok(R, w + 'x' + h + ' 应写出全量重置控件矩形');
        assert.ok([R.x, R.y, R.w, R.h].every(Number.isFinite), '控件坐标必须有限');
        assert.ok(R.w > 0 && R.h > 0, '控件不可为 0 尺寸');
        assert.ok(R.x >= 0 && R.y >= 0 && R.x + R.w <= w && R.y + R.h <= h,
          w + 'x' + h + ' 下控件不得跑出屏幕：' + JSON.stringify(R));
        assert.ok(disjoint(R, T.reset), '两枚重置按钮矩形不得重叠（误触点在安全的那枚上）');
        assert.ok(disjoint(R, T.close), '不得与关闭 ✕ 重叠');
        for (const t of T.toggles) assert.ok(disjoint(R, t), '不得与设置开关重叠');
        // 武装态只改文案，不改几何：第二点一定还落得下去
        X.G.teacherResetArm = true;
        X.render();
        const A = X.G.teacherRects.resetAll;
        assert.deepStrictEqual(plain(A), plain(R), '文案翻转不得移动控件矩形');
        X.G.teacherResetArm = false;
      }
    }],
  ],
};
