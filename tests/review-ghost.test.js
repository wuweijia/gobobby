const assert = require('assert');
const harness = require('./harness');

// 2026-12-17 用户需求：「review 模式 没有怪兽 只有奥特曼 看起来很奇怪」。
// 根因不是美术缺失，是三段代码的叠加：startReview 把 G.monster 置 null（:3810），
// render 却无条件画奥特曼（:7956），而 tensionTarget('play') 仍是 1——满屏战斗氛围
// （multiply 压色、裂纹、余烬、暗角）配一个空怪兽位。HUD 侧其实早就认得复习
// （REVIEW 1/3 与贴纸进度替换了心形与星级带），缺的只有场地里那一个角色。
//
// 设计取舍（关键）：**不往 G.monster 上塞东西**。战斗里有五处 `if (!m)` 守卫
// （drawMonster/impact/popMonster/drawBadge/update）全靠"复习没有怪兽"这句话成立，
// 一旦复用真怪兽就把伤害、反击、星级、暴走全拖回复习。改成独立的 G.ghost：
// 形状与怪兽同构（hp/hpMax/hpShown/scale/x/palIdx），所以血条几何与受击动效免费复用，
// 但判定链路上它是透明的——伤害仍为 0，进度仍只归 Store。
//
// 钉住的契约：
// A. 复习态场地里必须有个角色，且它不是战斗怪兽（G.monster 恒 null）。
// B. 它的格数 = 本组词数。复习按 due.slice(i, i+3) 分组，尾组只剩 1～2 词是常态，写死 3 就是回到 Boss 那个坑。
// C. 答对破一格、答错一格不破；玩家掉命与贴纸口径一律不变（复习的无惩罚契约是 review.test.js 在守的）。
// D. 血条复用战斗那一套几何判据（不压精灵、不入 HUD、不出屏），不是另画一套。
// E. 半透明冷调：它是"回忆"不是第二只真怪兽，稳态必须明显淡于真怪兽，组末消散归零。
// F. 三条出口（进战斗、重开、退出）必须掐掉它——留在地图上就是"复习的鬼缠着战斗"。
// G. 它绝不进进度真源：hp/hpMax 只在 ghost 自己身上，Store 与星级不读它。

const GONE_EPS = 1e-6;
const VIEWPORTS = [[360,691],[320,568],[375,812],[768,1024],[1024,768],[900,300],[844,390]];

// 把词种成"已到期"，与 review.test.js 同口径（stage 1，due 刚过）
function seedDue(X, getNow, n){
  const pool = X.LEVELS.flatMap(l => l.groups.flatMap(g => X.BANK[g] || []));
  const uniq = [...new Map(pool.filter(X.wordUsable).map(w => [w.w, w])).values()];
  const picked = uniq.slice(0, n);
  const now = getNow();
  picked.forEach((w, i) => { X.Store.data[w.w] = { seen:1, ok:1, streak:0, stage:1, due: now - 1000 - (n - i) }; });
  return picked;
}

async function reviewBoot(w, hh, nWords){
  const h = harness.load();
  if (w){ h.sandbox.window.innerWidth = w; h.sandbox.window.innerHeight = hh; h.X.resize(); }
  h.X.Store.data = {}; h.X.Store.settings = {};
  h.X.G.hp = h.X.G.maxHp; h.X.G.soundOn = false;
  seedDue(h.X, h.getNow, nWords || 12);
  h.X.startReview();
  for (let i = 0; i < 40 && h.X.G.cooldown > 0; i++){ h.X.update(1/60, 1/60); await h.advance(0); }
  return h;
}

// 答对当前题并让状态机推进（update 的 play 分支负责下一题与换组）
async function answerRight(h){
  const X = h.X;
  const opt = X.G.options.find(o => o.correct && o.state === 'idle');
  assert.ok(opt, '夹具: 应有可点的正确卡');
  X.G.cooldown = 0;
  X.reviewAnswer(opt);
  X.G.cooldown = 0;
  for (let i = 0; i < 20; i++){ X.update(1/60, 1/60); await h.advance(0); }
  return opt;
}

async function answerWrong(h){
  const X = h.X;
  const opt = X.G.options.find(o => !o.correct && o.state === 'idle');
  assert.ok(opt, '夹具: 应有可点的错误卡');
  X.G.cooldown = 0;
  X.reviewAnswer(opt);
  X.G.cooldown = 0;
  for (let i = 0; i < 10; i++){ X.update(1/60, 1/60); await h.advance(0); }
  return opt;
}

const ghostLayout = (X) => X.monsterHpLayout(X.viewScale(), X.G.ghost, X.monsterHeadTop(X.G.ghost));

module.exports = {
  name: 'review-ghost',
  cases: [
    ['复习场地有回忆怪兽，且它不是战斗怪兽（战斗守卫不被激活）', async () => {
      const h = await reviewBoot(375, 812, 12);
      const X = h.X;
      assert.ok(X.G.ghost, '复习态场地里仍然空空如也：奥特曼在对空气摆战斗姿势');
      assert.strictEqual(X.G.monster, null, 'G.monster 必须仍是 null：五处 if (!m) 守卫全靠这句话');
      assert.strictEqual(X.G.state, 'play');
      assert.strictEqual(X.G.ghost.hpMax, 3, '12 词按 3 个一组，首组该有 3 格');
      assert.strictEqual(X.G.ghost.hp, 3, '开局满格');
      assert.ok(!X.G.ghost.boss, '回忆怪兽不是 Boss（否则会把 4 格血与暴走拖进复习）');
      assert.ok(!X.G.ghost.scale || X.G.ghost.scale === 1, '回忆怪兽不吃 Boss 体型');
    }],
    ['尾组只剩 1 词时血条只有 1 格：格数跟着词数走，不写死 3', async () => {
      const h = await reviewBoot(375, 812, 4);
      const X = h.X;
      assert.strictEqual(X.G.review.queue.length, 2, '夹具: 4 词应分成 3 + 1 两组');
      assert.strictEqual(X.G.ghost.hpMax, 3);
      await answerRight(h); await answerRight(h);
      assert.strictEqual(X.G.ghost.hp, 1, '答对两题后只剩 1 格 hp=' + X.G.ghost.hp);
      await answerRight(h);                        // 第 3 题答对 = 首组结束，换组重建
      assert.ok(X.G.ghost, '换组后怪兽被清空了而不是重建');
      assert.strictEqual(X.G.ghost.hpMax, 1, '尾组只有 1 词却画了 ' + X.G.ghost.hpMax + ' 格');
      assert.strictEqual(X.G.ghost.hp, 1, '新组必须满血重建，不能把上一组的残血带过来');
      const lay = ghostLayout(X);
      assert.ok(lay, '尾组算不出血条');
      assert.strictEqual(lay.n, 1, '血条段数没跟着本组词数收缩');
    }],
    ['答对破一格、答错不破格，且复习的无惩罚契约一个字都没改', async () => {
      const h = await reviewBoot(375, 812, 12);
      const X = h.X;
      const hp0 = X.G.ghost.hp;
      await answerWrong(h);
      assert.strictEqual(X.G.ghost.hp, hp0, '答错破了回忆怪兽的格子：复习变成了有惩罚的模式');
      assert.strictEqual(X.G.hp, X.G.maxHp, '复习答错不得掉玩家命');
      assert.strictEqual(X.G.stars, 0, '复习不得给星');
      assert.strictEqual(X.G.review.stickers, 0);
      await answerRight(h);
      assert.strictEqual(X.G.ghost.hp, hp0 - 1, '答对没破格 hp=' + X.G.ghost.hp);
      assert.strictEqual(X.G.hp, X.G.maxHp, '答对也不得动玩家命（伤害恒 0 是复习的地基）');
      assert.strictEqual(X.G.review.stickers, 1, '贴纸口径必须与破格一一对应');
    }],
    ['血条与战斗共用同一套几何判据：不压精灵、不入 HUD、不出屏（七档视口）', async () => {
      for (const [w, hh] of VIEWPORTS){
        const h = await reviewBoot(w, hh, 12);
        const X = h.X;
        assert.ok(X.G.ghost, `${w}x${hh} 复习态没有回忆怪兽`);
        const lay = ghostLayout(X);
        assert.ok(lay, `${w}x${hh} 复习血条算不出布局（常见视口必须画得出来）`);
        assert.strictEqual(lay.n, X.G.ghost.hpMax, `${w}x${hh} 格数 ≠ 本组词数`);
        assert.ok(lay.bottom <= X.monsterHeadTop(X.G.ghost),
          `${w}x${hh} 复习血条底边 ${lay.bottom.toFixed(1)} 压进怪兽头顶 ${X.monsterHeadTop(X.G.ghost).toFixed(1)}`);
        assert.ok(lay.y >= X.L.battleTop, `${w}x${hh} 复习血条越进 HUD 带`);
        assert.ok(lay.x >= 0 && lay.x + lay.w <= w, `${w}x${hh} 复习血条出屏 x=${lay.x.toFixed(1)} w=${lay.w.toFixed(1)}`);
        assert.ok(X.G.ghost.x >= 0 && X.G.ghost.x <= w, `${w}x${hh} 回忆怪兽站到了屏外`);
      }
    }],
    ['半透明冷调：稳态明显淡于真怪兽，消散单调归零，且渲染真的用了这个值', async () => {
      const h = await reviewBoot(375, 812, 12);
      const X = h.X;
      assert.strictEqual(typeof X.ghostAlpha, 'function',
        'ghostAlpha 未实现/未导出：透明度只能靠刮 styleLog 猜，钉不住"回忆"这个语义');
      const a = X.ghostAlpha(X.G.ghost);
      assert.ok(a >= 0.25 && a <= 0.8, `稳态 alpha=${a.toFixed(3)}：真怪兽是不透明的 1，这个值读不出"它是回忆"`);
      X.render();
      assert.ok(h.alphaLog.some(v => Math.abs(v - a) < 1e-9),
        '渲染没有按 ghostAlpha 绘制：函数是个没人调用的摆设');
      const g = X.G.ghost;
      g.gone = 0;
      const seq = [];
      for (let i = 0; i < 30; i++){
        seq.push(X.ghostAlpha(g));
        g.gone += 1/30;
      }
      for (let i = 1; i < seq.length; i++){
        assert.ok(seq[i] <= seq[i-1] + 1e-9, `消散第 ${i} 帧 alpha 反弹 ${seq[i-1].toFixed(3)} → ${seq[i].toFixed(3)}`);
      }
      assert.ok(seq[0] > a - 1e-9, 'gone=0 时 alpha 低于稳态：一开局怪兽就是残影');
      assert.ok(X.ghostAlpha(g) <= GONE_EPS, '消散到底后 alpha 不归零：淡不干净的残影会留在场地上');
    }],
    ['组末消散：最后一组打完淡出并自清，中途换组则是满血重建', async () => {
      const h = await reviewBoot(375, 812, 4);
      const X = h.X;
      assert.strictEqual(X.G.review.queue.length, 2, '夹具: 4 词分成 3 + 1 两组');
      await answerRight(h); await answerRight(h); await answerRight(h);
      assert.ok(X.G.ghost, '夹具: 换组后应有一只满血的回忆怪兽');
      assert.ok(!X.G.ghost.gone, '换组不该触发消散');
      assert.strictEqual(X.G.ghost.hpMax, 1);
      assert.strictEqual(X.G.ghost.hp, X.G.ghost.hpMax, '换组后没回满血 hp=' + X.G.ghost.hp);
      await answerRight(h);                        // 尾组只有 1 词，答对即整轮结束
      assert.strictEqual(X.G.state, 'reviewDone', '夹具: 全部答对应进复习结束页');
      assert.ok(X.G.ghost, '整轮结束时怪兽被一帧删掉：没有"消散"这一步，孩子看不见打完');
      const a0 = X.ghostAlpha(X.G.ghost);
      assert.ok(a0 < 1, '进入消散后 alpha 仍是满的：淡出没启动');
      for (let i = 0; i < 90; i++){ X.update(1/60, 1/60); await h.advance(0); }
      assert.strictEqual(X.G.ghost, null, '跑了 1.5s 回忆怪兽还赖在场地上');
      void a0;
    }],
    ['三条出口都掐掉它：进战斗、重开、退出复习都不留残影', async () => {
      const h = await reviewBoot(375, 812, 12);
      const X = h.X;
      await answerRight(h);
      assert.ok(X.G.ghost, '夹具: 此刻应在场');
      X.startSelectedLevel(0);
      assert.strictEqual(X.G.ghost, null, '进战斗没掐掉回忆怪兽：真怪兽身后还跟着一只鬼');
      assert.ok(X.G.monster, '夹具: 战斗应建真怪兽');
      X.exitToSelect();
      assert.strictEqual(X.G.ghost, null, '退出复习后仍有残影');
      X.startReview();
      assert.ok(X.G.ghost, '夹具: 再次复习应重新建一只');
      X.restartGame();
      assert.strictEqual(X.G.ghost, null, '重开没清掉上一趟复习的怪兽');
    }],
    ['无到期词的空复习会话不建怪兽；它也不进进度真源', async () => {
      const h = await reviewBoot(375, 812, 12);
      const X = h.X;
      X.Store.data = {};
      X.startReview();
      assert.strictEqual(X.G.ghost, null, '没有到期词却在场地上立了一只空气怪兽');
      assert.ok(X.G.review && X.G.review.done);

      // 进度真源核对：整轮打完，Store 只该看到 12 次答对，与怪兽格数无因果关系
      const h2 = await reviewBoot(375, 812, 3);
      const Y = h2.X;
      const words = Y.G.review.queue.flat().map(w => w.w);
      const before = words.map(w => JSON.stringify(Y.Store.data[w]));
      for (let i = 0; i < 3; i++) await answerRight(h2);
      const after = words.map(w => JSON.stringify(Y.Store.data[w]));
      assert.notDeepStrictEqual(before, after, '夹具: 答完题 Store 必须真的写进 SRS');
      assert.strictEqual(Y.G.ghost.hp, 0, '三题答对后血条该见底 hp=' + Y.G.ghost.hp);
      assert.strictEqual(Y.G.stars, 0, '回忆怪兽给星了：表现层字段污染了进度');
    }],
  ],
};
