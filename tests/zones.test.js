// §P2-1 闯关区域从 3 套扩到 5 套（spec 2026-12-10-playability-evolution §P2-1）
// 3 套配色循环 7 关 = 每次进 L1 看到的都是同一片草地，打到第三只之后"前进"只剩重复。
// 新增「樱花坡」「沙丘」两套明亮系配色（不做夜景：暗场景对 3–6 岁是观感风险，
// 且与战斗氛围层的压暗语义打架——氛围层靠压暗制造紧张，底色本身是暗的就没得压）。
// 五条锁：① 五套齐且形状一致 ② 没有一套是暗的 ③ 两两分得开（否则扩套数等于没扩）
// ④ zoneMix 真在两套之间逐通道插值 ⑤ 循环覆盖：前三关内五套全部可达 + 越界下标兜底。
const assert = require('assert');
const harness = require('./harness');

const KEYS = ['sky', 'hill', 'hill2', 'g0', 'g1', 'leaf', 'leaf2', 'trunk', 'tuft'];
const SOLID_KEYS = KEYS.slice(1);

const rgb = (h) => { const v = parseInt(h.slice(1), 16); return [v >> 16 & 255, v >> 8 & 255, v & 255]; };
const hex2 = (n) => n.toString(16).padStart(2, '0');
const isHex = (h) => typeof h === 'string' && /^#[0-9a-f]{6}$/.test(h);
// 单通道均值距离（0–255）：孩子端"看得出是两个地方"大致落在 20 以上
const dist = (a, b) => { const x = rgb(a), y = rgb(b); return (Math.abs(x[0]-y[0]) + Math.abs(x[1]-y[1]) + Math.abs(x[2]-y[2])) / 3; };
const lum = (h) => { const c = rgb(h); return (0.2126*c[0] + 0.7152*c[1] + 0.0722*c[2]) / 255; };
const allColors = (z) => z.sky.concat(SOLID_KEYS.map(k => z[k]));
const midHex = (a, b) => { const x = rgb(a), y = rgb(b); return '#' + [0,1,2].map(i => hex2(Math.round((x[i]+y[i])/2))).join(''); };

module.exports = {
  name: 'zones',
  cases: [
    // ① 形状：五套齐、键集一致、色值全为 6 位小写 hex（hexLerp 对 '#rgb'/大写会算错）
    ['ZONES 有 5 套且每套形状完全一致', () => {
      const { X } = harness.load();
      assert.strictEqual(X.ZONES.length, 5, '区域配色必须扩到 5 套');
      X.ZONES.forEach((z, i) => {
        assert.deepStrictEqual([...Object.keys(z)].sort(), [...KEYS].sort(), `第 ${i} 套键集与约定不一致`);
        assert.strictEqual(z.sky.length, 4, `第 ${i} 套 sky 必须 4 档（drawSky 写死 4 个色标）`);
        allColors(z).forEach(c => assert.ok(isHex(c), `第 ${i} 套有非法色值：${c}`));
      });
    }],
    // ② 明亮系：天空顶、地平线、最深地面、整板均值四道地板
    ['五套全是明亮系，没有任何一套是夜景', () => {
      const { X } = harness.load();
      X.ZONES.forEach((z, i) => {
        assert.ok(lum(z.sky[0]) > 0.55, `第 ${i} 套天空顶太暗：${lum(z.sky[0]).toFixed(3)}`);
        assert.ok(lum(z.sky[3]) > 0.70, `第 ${i} 套地平线太暗：${lum(z.sky[3]).toFixed(3)}`);
        assert.ok(lum(z.g1) > 0.45, `第 ${i} 套最深地面太暗：${lum(z.g1).toFixed(3)}`);
        const cs = allColors(z);
        const mean = cs.reduce((a, c) => a + lum(c), 0) / cs.length;
        assert.ok(mean > 0.60, `第 ${i} 套整板偏暗：${mean.toFixed(3)}`);
      });
    }],
    // ③ 两两分得开：整板均值距离 + 「天空顶或地面至少一个主带差得明显」
    ['五套区域两两彼此分得开', () => {
      const { X } = harness.load();
      const Z = X.ZONES;
      for (let i = 0; i < Z.length; i++){
        for (let j = i + 1; j < Z.length; j++){
          const pairs = [0,1,2,3].map(k => dist(Z[i].sky[k], Z[j].sky[k]))
            .concat(SOLID_KEYS.map(k => dist(Z[i][k], Z[j][k])));
          const mean = pairs.reduce((a, b) => a + b, 0) / pairs.length;
          const ground = ['hill','hill2','g0','g1'].reduce((a, k) => a + dist(Z[i][k], Z[j][k]), 0) / 4;
          const skyTop = dist(Z[i].sky[0], Z[j].sky[0]);
          assert.ok(mean >= 22, `第 ${i}/${j} 套整板距离仅 ${mean.toFixed(1)}，扩套数等于没扩`);
          assert.ok(skyTop >= 12 || ground >= 25,
            `第 ${i}/${j} 套天空与地面同时雷同（skyTop ${skyTop.toFixed(1)} / ground ${ground.toFixed(1)}）`);
        }
      }
    }],
    // ④ 插值：端点精确命中、中点是逐算术中值、idx 跟着落点、非 advance 态不许漏旧色
    ['zoneMix 在两套之间逐通道插值，端点精确命中', () => {
      const { X } = harness.load();
      const mixAt = (from, to, t) => {
        X.G.zoneFrom = from; X.G.zoneTo = to; X.G.state = 'advance'; X.G.adv = { t: t };
        return X.zoneMix();
      };
      const A = X.ZONES[1], B = X.ZONES[4];
      const at0 = mixAt(1, 4, 0);
      assert.strictEqual(at0.hill, A.hill, 't=0 必须就是旧区域');
      assert.deepStrictEqual([...at0.sky], [...A.sky], 't=0 天空必须就是旧区域');
      const at1 = mixAt(1, 4, X.ADVANCE_DUR);
      assert.strictEqual(at1.hill, B.hill, '跑完必须就是新区域');
      assert.deepStrictEqual([...at1.sky], [...B.sky], '跑完天空必须就是新区域');
      const mid = mixAt(1, 4, X.ADVANCE_DUR / 2);   // easeInOut(0.5) === 0.5
      assert.strictEqual(mid.hill, midHex(A.hill, B.hill), `中点不是线性中值：${mid.hill}`);
      assert.strictEqual(mid.g1, midHex(A.g1, B.g1), `中点地面不是线性中值：${mid.g1}`);
      assert.strictEqual(mid.idx, 4, 'idx 必须跟新区域走（景物配色跟着落点）');
      X.G.state = 'play'; X.G.adv = null;
      assert.strictEqual(X.zoneMix().g0, B.g0, 'play 态必须直接是新区域配色，不许漏上一区');
    }],
    // ⑤ 循环与兜底
    ['区域循环覆盖五套：开局取模、advance 递增、前三关全部可达', () => {
      const { X } = harness.load();
      const N = X.ZONES.length;
      const seen = new Set();
      for (let lv = 0; lv < 3; lv++){
        X.startSelectedLevel(lv);
        assert.strictEqual(X.G.zone, lv % N, `L${lv + 1} 开局区域应为 ${lv % N}，实为 ${X.G.zone}`);
        const chain = [X.G.zone];
        for (let m = 1; m < 3; m++){
          X.startAdvance();
          assert.strictEqual(X.G.zoneFrom, chain[m-1], 'zoneFrom 必须接住上一段落点');
          assert.strictEqual(X.G.zoneTo, (chain[m-1] + 1) % N, 'advance 必须逐 +1 取模');
          chain.push(X.G.zoneTo);
        }
        chain.forEach(z => seen.add(z));
      }
      assert.strictEqual(seen.size, 5, `前三关只见到 ${seen.size} 套区域，内容保鲜没生效`);
      for (let lv = 0; lv < X.LEVELS.length; lv++){
        X.startSelectedLevel(lv);
        assert.ok(X.G.zone >= 0 && X.G.zone < N, `L${lv + 1} 区域下标越界：${X.G.zone}`);
      }
      // 3 套时代存下的 zone 值与任何越界值都不能让 zoneMix 抛
      X.G.zoneFrom = -1; X.G.zoneTo = 99; X.G.state = 'play'; X.G.adv = null;
      const zc = X.zoneMix();
      assert.ok(isHex(zc.hill) && zc.sky.length === 4, '越界区域下标必须被取模兜住');
    }],
  ],
};
