// §P2-2 表扬语的屏幕文字变体（spec 2026-12-10-playability-evolution §P2-2）
// 一局要夸三次，同一句话第三次就变成背景噪音：变体只为"上屏那一行"而加。
// 红线是音频额度——发声文本恒等于 named/plain 那 8 条已预生成的 mp3，变体绝不允许进 Pron.say，
// 否则拼出的 slug 无 mp3，会降级成浏览器 TTS 与预生成音色混声（name 套件钉的就是这件事）。
// 四条钩子：① sayText 与 seq 无关 ② 变体句集合仍是那 8 条发声文本且都有 mp3
// ③ 同一局内上屏句连续不重复 ④ 调用点真的把序号传进来了（庆祝/护盾/复习三处）。
// 外加一条源码级红线：带 seq 的 praise 出口只准取 .text（防止以后有人把变体接去发声）。
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const harness = require('./harness');
// 与 tools/gen-audio.py:27 / index.html 的 Pron.slug 同一规则（name.test.js 已有第二份拷贝）。
const audioSlug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const KEYS = ['great-job', 'level-clear', 'you-did-it', 'great-review'];
// 音频白名单原文（tools/gen-audio.py 的 PHRASES）：任何 seq 下都不许多出一句新的发声文本。
const AUDIO_SET = [
  'Great job, Bobby!', 'Great job!',
  'Level clear, Bobby!', 'Level clear!',
  'You did it, Bobby!', 'You did it!',
  'Great review, Bobby!', 'Great review!',
].sort();

// 庆祝页 fixture：把回合序号按成第 r 只，渲染一帧，回这一帧上屏的表扬行。
// startCheer 只读 G.roundNo 用于标题、读 G.lastWordsRef 用于连读卡，不跑战斗链路。
function cheerLine(h, X, r, who){
  X.G.state = 'play';
  X.G.roundNo = r;
  X.G.lastWordsRef = X.G.lastWordsRef || [];
  X.startCheer(3);
  X.G.cheer.t = 1;
  h.textLog.length = 0;
  X.render();
  return { line: h.textLog.map(String).find(t => t.includes(who) && t !== who) };
}

// 复习结束页 fixture：G.review.stickers 固定在 3，只有跨局累计贴纸数变化 ——
// 上屏句若随 k 变了，就证明调用点读的是累计数而不是本会话数。
function reviewLine(h, X, k){
  X.Store.meta.reviewStickers = k;
  X.G.review = { queue: [], groupIdx: 0, done: true, stickers: 3, nextQ: false };
  X.G.state = 'reviewDone';
  h.textLog.length = 0;
  X.render();
  return h.textLog.map(String).find(t => t.includes('Bobby') && t !== 'Bobby');
}

module.exports = {
  name: 'praise-variants',
  cases: [
    // 钩子 ①：变体只动 .text，.sayText 一个字符都不动；缺省 seq 必须回到原句
    ['变体只换上屏文字：sayText 与 seq 无关，无 seq 时保持原句', () => {
      const { X } = harness.load();
      X.Store.settings = {};
      for (const key of KEYS){
        const base = X.praise(key);
        for (const seq of [0, 1, 2, 3, 7, -1, 99]){
          const p = X.praise(key, seq);
          assert.strictEqual(p.sayText, base.sayText, `${key}/${seq} 发声文本被变体改写了`);
          assert.ok(typeof p.text === 'string' && p.text.length > 0);
        }
      }
      // 既有断言（name/shield 套件）依赖"不带 seq 就是原句"
      assert.strictEqual(X.praise('you-did-it').text, 'Bobby did it!');
      assert.strictEqual(X.praise('you-did-it', 0).text, 'Bobby did it!');
      assert.strictEqual(X.praise('great-review').text, 'Bobby, great review!');
      assert.strictEqual(X.praise('great-review', 0).text, 'Bobby, great review!');
      // 无屏显消费者的键不参与轮换（great-job/level-clear 只出声，不上屏）
      for (const key of ['great-job', 'level-clear']){
        const texts = [0, 1, 2, 3].map(i => X.praise(key, i).text);
        assert.strictEqual(new Set(texts).size, 1, `${key} 无屏显消费者，不该有变体`);
      }
    }],
    // 钩子 ②：变体只能上屏——发声集合仍是那 8 条、每条都有 mp3；且变体句本身确实无 mp3
    //（这正是"绝不喂给 Pron.say"的理由，把它钉成断言而不是注释）
    ['音频额度锁：发声集合仍为 8 条且有 mp3，变体句一律无 mp3 只准上屏', () => {
      const { X } = harness.load();
      const spoken = new Set();
      for (const name of [{}, { name: 'Mia' }]){
        X.Store.settings = name;
        for (const key of KEYS) for (let seq = 0; seq < 4; seq++){
          spoken.add(X.praise(key, seq).sayText);
        }
      }
      X.Store.settings = {};
      assert.deepStrictEqual([...spoken].sort(), AUDIO_SET, '发声文本集合变了，音频额度需同步核查');
      for (const t of AUDIO_SET){
        assert.ok(fs.existsSync(path.join(__dirname, '..', 'audio', 'us', audioSlug(t) + '.mp3')),
          `${t} 无 mp3，会永久走浏览器 TTS`);
      }
      // 有屏显消费者的键必须真的多出变体（否则本套件全绿也只是"什么都没改"）
      const extra = [];
      for (const key of ['you-did-it', 'great-review']){
        const texts = [0, 1, 2, 3].map(i => X.praise(key, i).text);
        assert.strictEqual(new Set(texts).size, 3, `${key} 的变体周期应为 3`);
        extra.push(...texts.slice(1).filter(t => t !== texts[0]));
      }
      assert.strictEqual(extra.length, 4, `两个上屏键各应有 2 条变体，实际 ${extra.length} 条`);
      // 变体句的 slug 无 mp3：证明它只能上屏，一旦被送进 Pron.say 就是混声
      const wouldMiss = extra.filter(t =>
        !fs.existsSync(path.join(__dirname, '..', 'audio', 'us', audioSlug(t) + '.mp3')));
      assert.strictEqual(wouldMiss.length, extra.length, '变体句竟然已有 mp3：需复核音频额度');
      // 宽度地板：变体不得比原句更长，否则窄屏整行被 fitTextSize 放弃（真机已验的是原句）
      for (const key of ['you-did-it', 'great-review']){
        const canon = X.praise(key, 0).text.length;
        for (let seq = 1; seq < 4; seq++){
          assert.ok(X.praise(key, seq).text.length <= canon,
            `${key}/${seq} 比原句长，窄屏会整行不画：${X.praise(key, seq).text}`);
        }
      }
    }],
    // 钩子 ③：纯函数层面的"连续不重复"
    ['同一键的轮换在相邻序号上永不重复', () => {
      const { X } = harness.load();
      X.Store.settings = {};
      for (const key of ['you-did-it', 'great-review']){
        let prev = X.praise(key, 0).text;
        for (let seq = 1; seq <= 9; seq++){
          const cur = X.praise(key, seq).text;
          assert.notStrictEqual(cur, prev, `${key} 在 ${seq-1}→${seq} 连续重复`);
          prev = cur;
        }
        assert.strictEqual(X.praise(key, 3).text, X.praise(key, 0).text, '轮换应回到周期起点');
      }
    }],
    // 钩子 ④：庆祝页按关内序号真的换行，且这一拍送进出声通道的仍是那 8 条之一
    ['一局三只怪兽的庆祝行依次不同，发声通道只收到已预生成那句', () => {
      const h = harness.load(); const X = h.X;
      X.Store.data = {}; X.Store.settings = {};
      X.startSelectedLevel(0);
      // 沙箱里 Pron 的 mp3 解码不会回来，发声文本只能从"入口参数"这一侧钉：
      // 包住 Pron/Speech 的 say/seq，任何被变体污染的请求都会现形。
      const said = [];
      const oPronSay = X.Pron.say, oPronSeq = X.Pron.seq;
      const oSpSay = X.Speech.say, oSpSeq = X.Speech.seq;
      X.Pron.say = (t, l, o) => { said.push(t); return oPronSay.call(X.Pron, t, l, o); };
      X.Pron.seq = (items) => { items.forEach(it => said.push(it.text)); return oPronSeq.call(X.Pron, items); };
      X.Speech.say = (t, o) => { said.push(t); return oSpSay.call(X.Speech, t, o); };
      X.Speech.seq = (items) => { items.forEach(it => said.push(it.text)); return oSpSeq.call(X.Speech, items); };
      const lines = [];
      for (const r of [1, 2, 3]){
        const got = cheerLine(h, X, r, 'Bobby');
        assert.ok(got.line, `第 ${r} 只的庆祝页没有上屏表扬行`);
        lines.push(got.line);
      }
      assert.strictEqual(new Set(lines).size, 3, `三只怪兽的庆祝行没换：${lines.join(' | ')}`);
      assert.strictEqual(lines[0], 'Bobby did it!', '首只保持原句');
      assert.deepStrictEqual([...new Set(said)].sort(), ['Great job, Bobby!'],
        `庆祝页只该出声那一条，实际收到：${JSON.stringify(said)}`);
      assert.ok(!said.some(t => lines.includes(t)), '变体上屏句被送进了发声通道');
      // 改名后变体照样带当前名字，出声回退到无名版
      X.Store.settings = { name: 'Mia' };
      const mia = [1, 2, 3].map(r => cheerLine(h, X, r, 'Mia').line);
      assert.strictEqual(new Set(mia).size, 3, '改名后轮换应照常工作');
      assert.ok(mia.every(l => l.includes('Mia')), `变体没走 playerName 出口：${mia.join(' | ')}`);
      assert.ok(!mia.some(l => l.includes('Bobby')), '变体里不得硬编码 Bobby');
    }],
    // 源码级红线：带序号的 praise 只准取 .text；发声出口恒为无序号的 named/plain。
    // 钉的是"未来任何人加调用点时不能把变体喂给音频"，这条比任何一次跑测都稳。
    ['源码锁：带 seq 的 praise 只取 .text，四个发声点一律不带 seq', () => {
      const src = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
      const uses = src.match(/praise\((?:[^()]|\([^()]*\))*\)\.(text|sayText)/g) || [];
      assert.strictEqual(uses.length, 7, `praise 出口调用点数变了（含定义处则说明写法漂移）：${uses.join(' | ')}`);
      const spoken = uses.filter(u => u.endsWith('.sayText'));
      assert.strictEqual(spoken.length, 4, '发声点必须是 4 处');
      assert.ok(spoken.every(u => !/,/.test(u.replace(/^praise\('[^']*'/, ''))),
        `发声点带了轮换序号：${spoken.filter(u => /,/.test(u.replace(/^praise\('[^']*'/, ''))).join(' | ')}`);
      assert.ok(uses.filter(u => u.endsWith('.text')).every(u => /,/.test(u.replace(/^praise\('[^']*'/, ''))),
        '上屏点必须都传序号，否则变体永远不生效');
    }],
    // 钩子 ④的另一半：复习结束页按跨局累计贴纸数换行
    ['复习结束页随累计贴纸数换行，本会话贴纸数不参与', () => {
      const h = harness.load(); const X = h.X;
      X.Store.data = {}; X.Store.settings = {};
      const got = [];
      for (const k of [0, 1, 2]){
        const line = reviewLine(h, X, k);
        assert.ok(line, `k=${k} 复习页没有上屏表扬行`);
        got.push(line);
      }
      assert.strictEqual(got[0], 'Bobby, great review!', '累计 0 张贴纸时保持原句');
      assert.strictEqual(new Set(got).size, 3, `复习行没跟着累计数换：${got.join(' | ')}`);
      // 同一累计数重复渲染必须稳定（每帧求值，抖一下就是闪字）
      const again = reviewLine(h, X, 1);
      assert.strictEqual(again, got[1], '同一帧内上屏句不得抖动');
    }],
    // 护盾那句同样走序号出口（盾只在回合内触发，roundNo 就是它的自然序号）
    ['护盾上屏句复用同一个带名出口，随关内序号换行', () => {
      const h = harness.load(); const X = h.X;
      X.Store.data = {}; X.Store.settings = {};
      harness.seedSeen(X);   // 初见拍不出三选一（§P0-1 修订）：盾要钉的是答错反击那一拍
      X.startSelectedLevel(0);
      const toPlay = () => { let g = 0;
        while (X.G.state !== 'play' && g++ < 600) X.update(1/60, 1/60);
        assert.strictEqual(X.G.state, 'play', '夹具应进入作答态'); };
      // 盾句取自"命中的那一帧"：演出只有 0.8s，等反击收掉就读不到了（同 shield.test.js 口径）
      const shieldLine = (r) => {
        X.G.roundNo = r; X.G.hp = 1; X.G.shieldLeft = 1; X.G.shieldFx = null;
        for (const o of X.G.options) o.state = 'idle';
        X.G.cooldown = 0;
        X.answer(X.G.options.find(o => !o.correct));
        let g = 0;
        while (X.G.state === 'counter' && g++ < 600){
          X.update(1/60, 1/60);
          if (X.G.shieldFx) return X.G.shieldFx.line;
        }
        return null;
      };
      toPlay();
      assert.strictEqual(shieldLine(1), 'Bobby did it!', '第 1 只的盾句保持原句');
      toPlay();
      const second = shieldLine(2);
      assert.ok(second, '第 2 只的盾句应仍在');
      assert.notStrictEqual(second, 'Bobby did it!', '盾句也得跟着关内序号换');
    }],
  ],
};
