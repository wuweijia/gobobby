const assert = require('assert');
const fs = require('fs');
const path = require('path');
const harness = require('./harness');
// 与 tools/gen-audio.py:27 / index.html 的 Pron.slug 同一规则；第三份拷贝，故下方
// 「每条表扬语的两种发声文本都必须有 mp3」用例开头用断言把它钉在生产实现上。
const audioSlug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
module.exports = {
  name: 'name',
  cases: [
    ['playerName：默认/trim/空回退/12 字符截断', () => {
      const { X } = harness.load();
      X.Store.settings = {};
      assert.strictEqual(X.playerName(), 'Bobby');
      X.Store.settings = { name: '  Mia  ' };
      assert.strictEqual(X.playerName(), 'Mia');
      X.Store.settings = { name: '   ' };
      assert.strictEqual(X.playerName(), 'Bobby');
      X.Store.settings = { name: 'Bobbyannastasia' };
      assert.strictEqual(X.playerName().length, 12);
    }],
    ['praise：Bobby 命中带名 slug，改名回无名 slug，文字永远带当前名字', () => {
      const { X } = harness.load();
      X.Store.settings = {};
      let p = X.praise('great-job');
      assert.strictEqual(p.sayText, 'Great job, Bobby!');
      assert.strictEqual(p.text, 'Great job, Bobby!');
      X.Store.settings = { name: 'Mia' };
      p = X.praise('great-job');
      assert.strictEqual(p.sayText, 'Great job!', '改名后绝不请求不存在的带名音频');
      assert.strictEqual(p.text, 'Great job, Mia!');
      p = X.praise('level-clear');
      assert.strictEqual(p.sayText, 'Level clear!');
      assert.strictEqual(p.text, 'Level clear, Mia!');
      X.Store.settings = {};
      assert.strictEqual(X.praise('you-did-it').text, 'Bobby did it!');
      assert.strictEqual(X.praise('you-did-it').sayText, 'You did it, Bobby!');
      assert.strictEqual(X.praise('great-review').text, 'Bobby, great review!');
      assert.strictEqual(X.praise('great-review').sayText, 'Great review, Bobby!');
    }],
    ['wordSentence：替换 {name}，无 sent 返回 null', () => {
      const { X } = harness.load();
      X.Store.settings = {};
      assert.strictEqual(X.wordSentence({ w:'apple', sent:'{name} eats an apple.' }), 'Bobby eats an apple.');
      X.Store.settings = { name: 'Mia' };
      assert.strictEqual(X.wordSentence({ w:'apple', sent:'{name} eats an apple.' }), 'Mia eats an apple.');
      assert.strictEqual(X.wordSentence({ w:'apple' }), null);
      assert.strictEqual(X.wordSentence(null), null);
    }],
    ['360x691 下副标题/例句行/庆祝副行居中在屏内，HUD 名字标签右对齐不越屏', () => {
      const { X, sandbox, textState } = harness.load();
      sandbox.window.innerWidth = 360; sandbox.window.innerHeight = 691;
      X.resize();
      X.Store.data = {}; X.Store.settings = {};
      const frame = (setup) => {
        const from = textState.length;
        setup(); X.render();
        return textState.slice(from);
      };
      const centered = (r) => {
        assert.ok(r, '文字未画出');
        assert.strictEqual(r.align, 'center', JSON.stringify(r.t) + ' 必须居中');
        assert.strictEqual(r.baseline, 'middle', JSON.stringify(r.t) + ' 必须 middle');
        const left = r.x - r.w/2;
        assert.ok(left >= 0 && left + r.w <= 360, JSON.stringify(r.t) + ' 占位越屏');
      };
      let f = frame(() => { X.G.state = 'title'; });
      // 2026-12-09 用户裁定：大标题改成给孩子的加油语（原「品牌名不被单个用户吃掉」的裁定作废，
      // 见 spec 2026-12-09-bobby-personalization §标题）。副行 Speak·Aim 与 {name}'s Word Battle 不动。
      // 大标题画在 ctx.translate(W/2, cy) 块内（index.html:5560-5574，fillText 的 x 记为 0），
      // harness 不建模 transform，故不能走下面 centered 的屏内占位判定（同因见 index.html:5583
      // 副标题改用绝对坐标的注释）。改钉两件事：居中绘制 + 实测宽度不超过 fitFontSize 的
      // 0.90W 安全带宽（index.html:5565）；沙箱 measureText = 字符数 × 10，一旦超过该带宽，
      // 真机只能靠 12px 地板收缩，仍有被屏幕左右缘切边的风险。
      const title = f.find(r => r.t === 'GO BOBBY');
      assert.ok(title, '文字未画出');
      assert.strictEqual(title.align, 'center', '大标题必须居中');
      assert.strictEqual(title.baseline, 'middle', '大标题必须 middle');
      assert.ok(title.w <= 360 * 0.90, `大标题占位宽 ${title.w} 超过 0.90W 安全带宽`);
      assert.ok(!f.some(r => r.t === 'ULTRA WORD BATTLE'), '旧品牌名必须彻底退场，否则两行大字打架');
      centered(f.find(r => r.t === "Bobby's Word Battle"));
      X.startSelectedLevel(0);
      // HUD 名字标签刻意右对齐（对齐胶囊右缘），只验它没被屏幕右缘切掉
      f = frame(() => { X.G.state = 'play'; });
      const tag = f.find(r => r.t === 'Bobby');
      assert.ok(tag, 'HUD 未画出名字标签');
      assert.strictEqual(tag.align, 'right');
      assert.ok(tag.x <= 360 && tag.x - tag.w >= 0, '名字标签越屏');
      X.G.sentenceText = 'Bobby eats an apple.';
      f = frame(() => { X.G.state = 'play'; });
      centered(f.find(r => r.t === 'Bobby eats an apple.'));
      f = frame(() => { X.G.roundNo = 1; X.G.lastWordsRef = X.G.lastWordsRef || [];
        X.startCheer(3); X.G.cheer.t = 1; });
      centered(f.find(r => r.t === 'Bobby did it!'));
    }],
    // Task 3 修复轮 1：render 的 showBattle 门控包含 'intro'（index.html:6620），走位期
    // drawOptions 也在画例句行；startRound（每只怪兽的复位点）不清 G.sentenceText 的话，
    // 上一只答对留下的句子会孤零零浮在新怪兽的空卡带上——违反「上一题的句子绝不残留」。
    // 先钉正向：play 态句子确实画得出——否则负向断言会靠「什么都不画」白得绿。
    ['startRound 清例句：intro 走位期不得画出上一只的句子', () => {
      const { X, sandbox, textState } = harness.load();
      sandbox.window.innerWidth = 360; sandbox.window.innerHeight = 691;
      X.resize();
      X.Store.data = {}; X.Store.settings = {};
      X.startSelectedLevel(0);
      const SENT = 'Bobby eats an apple.';
      // 正向半：ask() 建好选项的 play 帧，例句行必须由 drawOptions 画出（居中对齐）
      X.ask();
      // §P0-1 之后首遇词出题会停在 meet（卡片带整拍不画）。本用例验的是 drawOptions 的
      // 例句绘制通路，与初见拍子无关，直接把状态按回作答态。
      X.G.state = 'play';
      X.G.sentenceText = SENT;
      let from = textState.length;
      X.render();
      const drawn = textState.slice(from).find(r => r.t === SENT);
      assert.ok(drawn, 'play 态答对例句行必须画出（绘制机制必须完好）');
      assert.strictEqual(drawn.align, 'center', '例句行必须走 drawOptions 的居中绘制');
      // 负向半：模拟「上一只答对后例句残留」→ 下一只 startRound 进 intro，旧句子不得再出现
      X.G.sentenceText = SENT;
      X.startRound();
      assert.strictEqual(X.G.state, 'intro', 'startRound 应停在 intro 走位态');
      from = textState.length;
      X.render();
      assert.ok(!textState.slice(from).some(r => r.t === SENT),
        'intro 走位期残留了上一只的例句：startRound 必须清 G.sentenceText');
    }],
    // Task 3 修复轮 1 / 评审 finding 1+2：例句预留带必须从带内（bandH）吸收，不能用 y0 常量下移
    // 顶出去。optH 在 bandH 之上故意再加 INSET.b + GUT，是 webview innerHeight 虚高的安全余量
    // （index.html:2498-2500）；+22*S 的位移把卡片底边推越带底、直接吃掉该留白。
    // 钉住不变量：三张卡片底边 ≤ L.optTop + bandH，双朝向、例句有无皆成立，且带内布局不因
    // 句子出现而移动（no-jump 常量预留）。bandH/S 从源码公式重算，不写死像素。
    ['卡片底边恒在选项带内：例句预留带从带内吸收，不吃底部安全留白', () => {
      const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
      const EPS = 1e-6;
      const SENT = 'Bobby eats an apple.';
      // 740x360 / 691x360 矮横屏（+22*S 位移的破口），360x691 / 320x568 / 768x1024 竖屏
      for (const [vw, vh] of [[740, 360], [691, 360], [360, 691], [320, 568], [768, 1024]]) {
        const { X, sandbox } = harness.load();
        sandbox.window.innerWidth = vw; sandbox.window.innerHeight = vh;
        X.resize();
        X.Store.data = {}; X.startSelectedLevel(0); X.G.state = 'play'; X.render();
        // resize() 的 S 公式与 LANDSCAPE 判据（index.html:2495 / 2576-2578）；
        // harness 里 safe-area INSET 恒 0，故 bandH = optH - INSET.b - GUT = max(H*0.30, K*S)。
        const land = vw >= vh * 1.02;
        const s = land ? clamp(Math.min(vw / 1200, vh / 760), 0.62, 1.65)
                       : clamp(Math.min(vw / 760, vh / 1080), 0.7, 1.6);
        const bandH = Math.max(vh * 0.30, (land ? 128 : 150) * s);
        const bandBottom = X.L.optTop + bandH;
        const probe = (tag) => {
          X.resize(); // 强制带内/带外两种句子状态下各走一次完整 computeLayout
          const L = X.L;
          assert.strictEqual(L.options.length, 3);
          for (const o of L.options) {
            assert.ok(o.y + L.card.h <= bandBottom + EPS,
              `${vw}x${vh}（${tag}）：卡片底边 ${(o.y + L.card.h).toFixed(2)} 越过带底 ${bandBottom.toFixed(2)}，吃掉了底部安全留白`);
          }
          return { bottom: L.options[0].y + L.card.h, ys: L.options.map(o => o.y), cardH: L.card.h };
        };
        X.G.sentenceText = null;
        const noSent = probe('无例句');
        X.G.sentenceText = SENT;
        const withSent = probe('有例句');
        // no-jump：预留带是常量，句子出现与否卡片位置一律不动
        assert.deepStrictEqual(withSent.ys, noSent.ys, `${vw}x${vh}：句子出现时卡片发生了跳动`);
        assert.strictEqual(withSent.cardH, noSent.cardH, `${vw}x${vh}：句子出现时卡片高度发生了跳动`);
      }
    }],
    ['L1 每个通过 wordUsable 的词都有 sent，且都含 {name} 占位符', () => {
      const { X } = harness.load();
      const l1 = X.LEVELS[0].groups.flatMap(g => X.BANK[g]).filter(X.wordUsable);
      assert.ok(l1.length > 0, 'L1 词数为 0，groups 取法错了');
      // 精确钉住词数：groups 若改名/少一组，flatMap 会吐出 undefined，被 wordUsable 的
      // !!w 静默吞掉，只断言 >0 的用例仍会绿（spec 附录 A：L1 = 103 条；2026-12-10 数字组 15 词
      // 删除、toys 20 词补位，98 → 103）。
      assert.strictEqual(l1.length, 103, 'L1 可用词数必须恰为 spec 附录 A 的 103 条');
      const missing = l1.filter(w => typeof w.sent !== 'string' || !w.sent.includes('{name}'));
      // 沙箱 realm 造出的数组原型不是宿主 realm 的，deepStrictEqual 会因原型不同而恒失败
      // （同因见 meta.test.js:16 的 plain() 注释）。扩展运算符只把值搬回宿主 realm：
      // 断言语义与 brief 完全一致——缺 sent 或缺占位符的词必须一个都不剩。
      assert.deepStrictEqual([...missing.map(w => w.w)], [], '缺 sent 或缺占位符');
    }],
    ['设置面板打开才挂 input，写盘后 playerName 跟随，关闭必须卸载', () => {
      const { X, sandbox } = harness.load();
      assert.strictEqual(sandbox.document.getElementById('nameInput'), null);
      X.Store.data = {}; X.Store.settings = {};
      X.G.teacherRects = {};
      X.setTeacherPanel(true);
      const el = sandbox.document.getElementById('nameInput');
      assert.ok(el, '面板打开应挂 input');
      assert.strictEqual(el.maxLength, 12, '必须限长 12');
      assert.strictEqual(el.value, 'Bobby', '初值应为当前名字');
      el.value = 'Mia';
      el.onblur();
      assert.strictEqual(X.playerName(), 'Mia');
      assert.strictEqual(X.Store.settings.name, 'Mia', '必须写盘');
      X.setTeacherPanel(false);
      assert.strictEqual(sandbox.document.getElementById('nameInput'), null, '关闭必须移除节点');
    }],
    ['每条表扬语的两种发声文本都必须有 mp3（防混声降级）', () => {
      const { X } = harness.load();
      // 钉住本文件顶部的 audioSlug 副本：它必须与生产实现 Pron.slug（index.html:2253，
      // 同规则还有 tools/gen-audio.py:27）逐字符一致，否则音频存在性验的是另一个 key。
      assert.strictEqual(audioSlug('Great job, Bobby!'), X.Pron.slug('Great job, Bobby!'),
        '测试内的 audioSlug 副本与生产 Pron.slug 规则不一致');
      const keys = Object.keys(X.NAMED_LINES);
      assert.strictEqual(keys.length, 4, '表扬语键数变了，音频额度需同步核查');
      const missing = [];
      for (const key of keys){
        X.Store.settings = {};
        const named = X.praise(key).sayText;
        X.Store.settings = { name: 'Mia' };
        const plain = X.praise(key).sayText;
        for (const t of [named, plain]){
          if (!fs.existsSync(path.join(__dirname, '..', 'audio', 'us', audioSlug(t) + '.mp3')))
            missing.push(key + ' -> ' + t);
        }
      }
      assert.deepStrictEqual(missing, [], '以下发声文本无 mp3，会永久走浏览器 TTS');
    }],
    // 终审 Important-1：关面板时最后一次编辑不得依赖「焦点节点被移出文档后仍派发 blur」
    // 这一隐式时序——Firefox 历史上不派发，家长改完名字直接点 ✕ 就静默丢编辑。
    // 用例刻意不调 el.onblur()：只有卸载分支自己收口写盘才可能绿。
    ['关面板不依赖 blur 时序：卸载前必须自己收口写盘', () => {
      const { X, sandbox } = harness.load();
      X.Store.data = {}; X.Store.settings = {};
      X.setTeacherPanel(true);
      const el = sandbox.document.getElementById('nameInput');
      el.value = 'Zoe';                       // 故意不调用 el.onblur()
      X.setTeacherPanel(false);
      assert.strictEqual(X.playerName(), 'Zoe', '关面板必须把最后一次编辑落盘');
      assert.strictEqual(X.Store.settings.name, 'Zoe');
      X.Store.settings = {};                   // 复原，别污染后续用例
    }],
    // 终审 Important-2（spec §4.3/§4.4）：fitFontSize 的 12px 是硬地板，收缩后仍可能宽于
    // maxW，调用点必须整行不画，而不是把孩子看得见的字裁在屏幕缘外。
    // 沙箱口径（tests/harness.js:75）：measureText = 字符数 × 10、与字号无关，故 360 宽下
    // maxW = 360*0.86 = 309.6 的触发线是 31 字符；真机 12px 约 length > maxW/6.7 才触发，
    // 口径不同、判据一致。用例只验「超宽不画 + 正常仍画」两半，后者防止把整行无条件删掉。
    ['例句撞到 12px 地板仍超宽：整行不画；正常宽度例句必须仍画出', () => {
      const { X, sandbox, textState } = harness.load();
      sandbox.window.innerWidth = 360; sandbox.window.innerHeight = 691;
      X.resize();
      X.Store.data = {}; X.Store.settings = {};
      X.startSelectedLevel(0); X.ask();
      X.G.state = 'play';   // 同上一条：跳过 §P0-1 的初见拍子，只验例句行的绘制通路
      const LONG = 'Bobby is eating a big red juicy apple today!!';
      const OK = 'Bobby eats an apple.';
      const maxW = 360 * 0.86;
      assert.ok(LONG.length * 10 > maxW && OK.length * 10 <= maxW,
        `用例选串长依据沙箱口径：LONG=${LONG.length} 字符须超 ${maxW}，OK=${OK.length} 字符须不超`);
      let from = textState.length;
      X.G.sentenceText = LONG;
      X.render();
      assert.ok(!textState.slice(from).some(r => r.t === LONG),
        '收缩到 12px 地板仍超宽的例句必须整行不画（spec §4.4 不折行、不裁字）');
      from = textState.length;
      X.G.sentenceText = OK;
      X.render();
      assert.ok(textState.slice(from).some(r => r.t === OK),
        '装得下的例句仍必须画出——不得把整行无条件删掉');
    }],
  ],
};
