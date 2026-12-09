const fs = require('fs');
const path = require('path');
const assert = require('assert');
const harness = require('./harness');

// 2026-12-10 用户裁定：数字词不适合 5 岁孩子（图是数字键帽，出题等于"认数字 + 认拼读"，
// eleven/twenty 还画成两个键帽），整组删掉、L1 用 toys 补位；shapes 里同一类"图不达意"
// 的词一起修（oval→🥚、rectangle→📺、cube→🧊、cone→🍦 的图说的是另一个名词）。
//
// 三条不显然的口径，都是这份词库的结构性约束：
// ① 只改 LEVELS 不够。ALL_WORDS（index.html:943）是**干扰项全库**（roundQuestion:1268），
//    数字组留在 BANK 就会继续作为错误卡出现在题面上——孩子照样看见 3️⃣。必须整组删除。
// ② 换进 L1 的组必须每个词都有 sent。name.test.js:171 钉住"L1 可用词全部带 {name} 例句"，
//    这是 spec 附录 A 的契约（宁缺毋错：无 sent 就不画那行）。
// ③ 词键（w）同时是 mp3 文件名（audio/us/<slug>.mp3）。改名或新增而音频不存在时，Pron 会
//    静默降级到浏览器 TTS 系统音——正是 spec §2 明令避免的混声。故最后一例穷举全库音频覆盖。
const slug = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const mp3 = (t) => path.join(__dirname, '..', 'audio', 'us', slug(t) + '.mp3');

const NUMBER_WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'twenty', 'hundred', 'zero'];
// 图与词不是同一个东西的条目：词是形状/玩具，画的是另一个名词
const BAD_ART = {
  shapes: ['oval', 'rectangle', 'cube', 'cone', 'heart pink', 'ring shape'],
  toys: ['marble', 'whistle', 'spinning top', 'seesaw'],
};

module.exports = {
  name: 'bank',
  cases: [
    ['数字词彻底退场：BANK 无该组、关卡不含它、全词库一个数字词都不剩', () => {
      const { X } = harness.load();
      assert.ok(!('numbers' in X.BANK), 'numbers 组必须整组删除，留在 BANK 会继续当干扰项');
      for (const lv of X.LEVELS){
        assert.ok(!lv.groups.includes('numbers'), `L${lv.id} 仍引用 numbers 组`);
      }
      const still = X.ALL_WORDS.filter(w => NUMBER_WORDS.includes(w.w)).map(w => w.w);
      assert.deepStrictEqual([...still], [], '以下数字词仍可被出题/当干扰项');
      // 关卡 groups 全部指向真实组名：拼错的组名会被 (BANK[g] || []) 静默吞成空池
      for (const lv of X.LEVELS){
        for (const g of lv.groups) assert.ok(X.BANK[g], `L${lv.id} 引用了不存在的组 ${g}`);
      }
    }],
    ['L1 分组：farm/pets/fruit/food/colors/toys，tag 跟着改', () => {
      const { X } = harness.load();
      assert.deepStrictEqual([...X.LEVELS[0].groups], ['farm', 'pets', 'fruit', 'food', 'colors', 'toys']);
      assert.ok(/Toys/i.test(X.LEVELS[0].tag), `L1 tag「${X.LEVELS[0].tag}」必须说明玩具组`);
      assert.ok(!X.LEVELS.some(lv => lv.groups.includes('toys') && lv.id !== 1),
        'toys 只能属于 L1：同一组挂两关会让选关页的词池归属含糊');
    }],
    ['图不达意的条目已清除，改名的两处落到有音频、有干净 emoji 的词上', () => {
      const { X } = harness.load();
      for (const [g, list] of Object.entries(BAD_ART)){
        const ws = X.BANK[g].map(w => w.w);
        for (const w of list) assert.ok(!ws.includes(w), `${g} 仍含图文不符的 ${w}`);
      }
      const toys = X.BANK.toys.map(w => w.w);
      assert.ok(toys.includes('slide'), 'swing set（画的是滑梯）必须改名为 slide');
      assert.ok(!toys.includes('swing set'), 'swing set 已改名，不得残留');
      const shapes = X.BANK.shapes.map(w => w.w);
      assert.ok(shapes.includes('heart'), 'heart shape 应归一为 heart');
      assert.ok(!shapes.includes('heart shape'), 'heart shape 已改名，不得残留');
    }],
    ['换进 L1 的 toys 组每个词都有干净 emoji 与 {name} 例句', () => {
      const { X } = harness.load();
      const l1 = X.LEVELS[0].groups.flatMap(g => X.BANK[g]).filter(X.wordUsable);
      assert.strictEqual(l1.length, 103, 'L1 可用词数 = 原 98 去掉 15 个数字词、补进 20 个玩具词');
      const noSent = l1.filter(w => typeof w.sent !== 'string' || !w.sent.includes('{name}')).map(w => w.w);
      const noArt = X.BANK.toys.filter(w => !(w.es && w.es.length)).map(w => w.w);
      // 沙箱 realm 造出的数组原型不保证是宿主 Array（flatMap/filter 走 vm 内的 ArraySpecies），
      // deepStrictEqual 会因原型不同而恒失败——同 name.test.js:175 的先例，展开运算符把值搬回宿主 realm。
      assert.deepStrictEqual([...noSent], [], 'L1 有词缺例句，附录 A 的契约破了');
      assert.deepStrictEqual([...noArt], [], 'toys 有词无图');
    }],
    // L1–L4 的同关撞图是既有的容忍项（pool.test.js 只对 L5–L7 强制唯一，pickDecoys 按 picKey
    // 去重所以永不共现），本轮不动它。这里只钉**补位带来的新增风险**：toys 不得与 L1 原有四组
    // 撞图，否则玩具卡会被 -Infinity 互斥从干扰池里削掉，L1 的干扰项变薄。
    ['toys 补位后与 L1 原有组零撞图，组内也互不相同', () => {
      const { X } = harness.load();
      const others = X.LEVELS[0].groups.filter(g => g !== 'toys')
        .flatMap(g => X.BANK[g]).filter(X.wordUsable).map(X.picKey);
      const seen = new Map();
      for (const w of X.BANK.toys.filter(X.wordUsable)){
        const k = X.picKey(w);
        assert.ok(!others.includes(k), `${w.w} 的图 ${k} 与 L1 原有词撞图`);
        assert.ok(!seen.has(k), `${w.w} 与 ${seen.get(k)} 组内撞图 ${k}`);
        seen.set(k, w.w);
      }
    }],
    ['全词库音频覆盖：词键即 mp3 文件名，改名/新增必须先生成音频', () => {
      const { X } = harness.load();
      const missing = [];
      for (const w of X.ALL_WORDS) if (!fs.existsSync(mp3(w.w))) missing.push(w.w);
      assert.deepStrictEqual(missing, [], '以下词无 mp3，会永久走浏览器 TTS 系统音');
    }],
  ],
};
