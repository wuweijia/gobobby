const assert = require('assert');
const harness = require('./harness');

// 2026-12-13 用户新增需求：「加上中文解释 不然有些词大人也不知道是什么意思，或者图片有歧义
// 可能理解错了」。受众是陪玩的大人，不是识字量≈0 的孩子，所以中文只服务于"看懂这张图/这个词
// 是什么意思"，绝不进入判题、发音、SRS。
//
// 四条钉住的契约：
// ① 全词库零漏网：789 条词条（含跨组重复的词面）都必须带纯中文词义，缺一个就是家长看见空白。
// ② 同词跨组多义按各自分组给义：fly ← insects 苍蝇 / actions 飞，heart ← shapes 爱心 / body 心脏。
//    按词面单键的表必然在某一组里给错释义，所以 ZH 表按「组 → 词面 → 释义」两级组织。
// ③ 出题阶段战斗卡仍然一个字都不画（drawOptions 既有契约：把单词印在题面上=送分）。
//    中文与英文一起在答后揭示出现——这条用例防止"加中文反而撤掉刚修好的不送分设计"。
// ④ 中文只在卡片内占位，且带可读地板（fitZh）：fitFontSize 的 12px 只保证"宽度收得下"，
//    不保证这行字本来就够大——沙箱实测 900x300 的选项卡会算出 7px、复习小卡只有 14px 高。
//    所以低于地板就整行不画；复习小卡额外允许"只画中文、省掉英文"的中间档。
//    任何视口下要么画得下（字号 ≥9 且不越界），要么整行不画，绝不允许压到按钮/进度条/卡片外。
//    沙箱的 measureText 与字体无关（长度×10），所以这里只能验几何逻辑，
//    真实可读性由真机/真浏览器截图验收。
// 必须带 u 标志并按码点写范围：写成字面字符区间时，正则按 UTF-16 码元比较，
// emoji 的低位代理（U+DC00–U+DFFF）会落进兼容表意文字区，整张表情都被认成中文。
const HAN = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/u;
const LATIN = /[A-Za-z]/;

function entries(X){
  const out = [];
  for (const [g, arr] of Object.entries(X.BANK)) for (const w of arr) out.push([g, w]);
  return out;
}
function zhTexts(textState){ return textState.filter(t => HAN.test(t.t) && !LATIN.test(t.t)); }
function boot(seedTo){
  const h = harness.load();
  if (seedTo){
    h.sandbox.window.innerWidth = seedTo.w; h.sandbox.window.innerHeight = seedTo.h;
    h.X.resize();
  }
  h.X.Store.data = {}; h.X.Store.settings = {}; h.X.G.hp = h.X.G.maxHp;
  return h;
}
// 初见拍：不 seedSeen，首遇词必然停在 meet（harness 的 toPlay 刻意不替夹具点大卡）
function freshMeet(seedTo){
  const h = boot(seedTo || { w: 360, h: 691 });
  h.X.startSelectedLevel(0);
  for (let i = 0; i < 200 && h.X.G.state === 'intro'; i++) h.X.update(1/60, 1/60);
  for (let i = 0; i < 400 && !(h.X.G.meet && h.X.G.meet.tap); i++) h.X.update(1/60, 1/60);
  return h;
}
// 已见过的词 → 直接进三选一作答态
function freshPlay(seedTo){
  const h = boot(seedTo || { w: 360, h: 691 });
  harness.seedSeen(h.X, h.X.ALL_WORDS);
  h.X.startSelectedLevel(0);
  for (let i = 0; i < 200 && h.X.G.state !== 'play'; i++) h.X.update(1/60, 1/60);
  return h;
}
// 点正确答案进入揭示拍：必须先等 G.cooldown 归零——answer() 在冷却里直接 return，
// 夹具若不等待就会"点了个寂寞"，整条断言链在 play 态上静默空转。
function answerRight(h){
  const X = h.X;
  for (let i = 0; i < 200 && (X.G.state !== 'play' || X.G.cooldown > 0); i++) X.update(1/60, 1/60);
  assert.strictEqual(X.G.state, 'play', '夹具应停在作答态');
  assert.ok(X.G.cooldown <= 0, `冷却未结束（${X.G.cooldown}）就点卡，answer 会直接 return`);
  X.answer(X.G.options.find(o => o.correct));
  for (let i = 0; i < 300 && X.G.state === 'play'; i++) X.update(1/60, 1/60);
  return X.G.state;
}
// 通关页：判定集 = 到期旧词，回顾墙 = 本关词（due 全在未来，不会被抽进判定集）
function freshClear(seedTo){
  const h = boot(seedTo || { w: 375, h: 812 });
  const X = h.X;
  X.G.soundOn = false;
  const pool = [...new Map(X.ALL_WORDS.filter(X.wordUsable).map(w => [w.w, w])).values()];
  const older = pool.slice(0, 3), recap = pool.slice(3, 13);
  for (const w of older) X.Store.data[w.w] = { seen:1, ok:1, streak:0, stage:1, due: h.getNow() - 1000 };
  for (const w of recap) X.Store.data[w.w] = { seen:1, ok:1, streak:0, stage:1, due: h.getNow() + 6e5 };
  X.G.levelWords = recap; X.G.levelIdx = 0;
  X.showClear();
  X.G.clear.t = 9;   // 跨过逐卡入场动画，12 张卡全部落位
  X.render();
  return { h, X, recap };
}

module.exports = {
  name: 'zh',
  cases: [
    ['全词库 789 条都带纯中文词义，ZH 表零孤儿键', () => {
      const { X } = harness.load();
      const list = entries(X);
      assert.strictEqual(list.length, 789, '词条总数变了，中文表要同步补/删');
      const bad = list.filter(([, w]) => typeof w.zh !== 'string' || !w.zh.trim() || !HAN.test(w.zh) || LATIN.test(w.zh))
        .map(([g, w]) => `${g}/${w.w}=${JSON.stringify(w.zh)}`);
      assert.deepStrictEqual(bad, [], '以下词条缺中文或混进英文');
      // 反向：ZH 表里拼错的组名/词面会被合并循环静默忽略，只能从表这一侧查
      const orphans = [];
      for (const [g, map] of Object.entries(X.ZH)){
        const bank = X.BANK[g];
        if (!bank){ orphans.push(g + '/*'); continue; }
        const inGroup = new Set(bank.map(w => w.w));
        for (const k of Object.keys(map)) if (!inGroup.has(k)) orphans.push(g + '/' + k);
      }
      assert.deepStrictEqual(orphans, [], 'ZH 表有词库里没有的键');
    }],
    ['跨组同形词按各自分组释义，不共用一条词义', () => {
      const { X } = harness.load();
      const at = (g, w) => (X.BANK[g].find(o => o.w === w) || {}).zh;
      assert.strictEqual(at('insects', 'fly'), '苍蝇');
      assert.strictEqual(at('actions', 'fly'), '飞');
      assert.strictEqual(at('shapes', 'heart'), '爱心');
      assert.strictEqual(at('body', 'heart'), '心脏');
      assert.strictEqual(at('class_rules', 'paint'), '颜料');
      assert.ok(HAN.test(at('actions', 'paint')), 'actions 的 paint 是动作，不能没释义');
      assert.strictEqual(at('safety', 'help'), '求救');
      assert.strictEqual(at('actions', 'help'), '帮忙');
      // 同形同义的对立样本：跨组释义相同是允许的，只有真的多义才需要分叉
      assert.strictEqual(at('toys', 'slide'), at('play', 'slide'));
    }],
    ['初见大卡在英文下方画中文，落在卡片矩形内', () => {
      const h = freshMeet();
      assert.strictEqual(h.X.G.state, 'meet');
      h.X.render();
      const r = h.X.L.meetRect, word = h.X.G.meet.word;
      const en = h.textState.find(t => t.t === word.w.toUpperCase());
      const zh = h.textState.find(t => t.t === word.zh);
      assert.ok(en, '初见卡要有英文');
      assert.ok(zh, `初见卡要有中文「${word.zh}」`);
      assert.ok(zh.y > en.y, '中文排在英文下方');
      assert.ok(zh.y + zh.size / 2 <= r.y + r.h + 0.5, `中文底边 ${zh.y + zh.size/2} 越出大卡 ${r.y + r.h}`);
      assert.ok(zh.x - zh.w / 2 >= r.x - 0.5 && zh.x + zh.w / 2 <= r.x + r.w + 0.5, '中文不得横向出卡');
      assert.ok(zh.size >= 9, `中文字号 ${zh.size} 小到家长读不动`);
    }],
    ['六档视口下初见卡与选项卡的中文要么画得下、要么整行不画', () => {
      for (const [w, hh] of [[320,568],[375,812],[768,1024],[1024,768],[1280,800],[900,300]]){
        const h = freshMeet({ w, h: hh });
        h.X.render();
        const r = h.X.L.meetRect, word = h.X.G.meet.word;
        const zh = h.textState.find(t => t.t === word.zh);
        if (zh){
          assert.ok(zh.size >= 9, `${w}x${hh} 初见卡中文字号 ${zh.size} 太小`);
          assert.ok(zh.y + zh.size/2 <= r.y + r.h + 0.5, `${w}x${hh} 初见卡中文底边越界`);
          assert.ok(zh.y - zh.size/2 >= r.y - 0.5, `${w}x${hh} 初见卡中文顶边越界`);
          assert.ok(zh.x - zh.w/2 >= r.x - 0.5 && zh.x + zh.w/2 <= r.x + r.w + 0.5, `${w}x${hh} 初见卡中文横向越界`);
        }
        const p = freshPlay({ w, h: hh });
        assert.strictEqual(answerRight(p), 'recover', `${w}x${hh} 未进入揭示拍`);
        p.X.render();
        for (const o of p.X.G.options){
          for (const t of p.textState.filter(x => x.t === o.data.zh)){
            assert.ok(t.size >= 9, `${w}x${hh} 选项卡中文字号 ${t.size} 太小`);
            assert.ok(t.y + t.size/2 <= o.rect.y + o.rect.h + 0.5, `${w}x${hh} 选项卡中文底边越界`);
            assert.ok(t.x - t.w/2 >= o.rect.x - 0.5 && t.x + t.w/2 <= o.rect.x + o.rect.w + 0.5,
              `${w}x${hh} 选项卡「${o.data.w}」中文横向越界`);
          }
        }
      }
    }],
    ['出题阶段的选项卡一个字都不画；答后揭示才同时出现英文与中文', () => {
      const h = freshPlay();
      assert.strictEqual(h.X.G.state, 'play');
      h.X.render();
      const texts = h.textState.map(t => t.t);
      for (const o of h.X.G.options){
        assert.ok(!texts.includes(o.data.w), `出题阶段把单词 ${o.data.w} 印在了题面上`);
        assert.ok(!texts.includes(o.data.zh), `出题阶段把中文 ${o.data.zh} 印在了题面上`);
      }
      assert.strictEqual(answerRight(h), 'recover', '未进入揭示拍');
      h.X.render();
      const en = h.textState.find(t => t.t === h.X.G.question.word.w);
      const zh = h.textState.find(t => t.t === h.X.G.question.word.zh);
      assert.ok(en, '揭示阶段的正确卡要有英文');
      assert.ok(zh, '揭示阶段的正确卡要有中文');
      assert.ok(zh.y > en.y, '选项卡中文排在英文下方');
    }],
    ['通关页复习卡每张都带中文，排在英文下方且不越出小卡', () => {
      const { h, X } = freshClear();
      const cards = X.G.clearRects.words;
      assert.ok(cards.length >= 4, '夹具应让多张回顾卡落位');
      for (const c of cards){
        const en = h.textState.find(t => t.t === c.word.w);
        const zh = h.textState.find(t => t.t === c.word.zh);
        assert.ok(en, `${c.word.w} 卡缺英文`);
        assert.ok(zh, `${c.word.w} 卡缺中文「${c.word.zh}」`);
        assert.ok(zh.seq > en.seq, `${c.word.w} 中文必须画在英文之后`);
        assert.ok(zh.y > en.y, `${c.word.w} 中文排在英文下方`);
        // drawReviewCard 以卡心为原点绘制，textState 记的是卡片局部坐标
        assert.ok(Math.abs(zh.x) + zh.w/2 <= c.w/2 + 0.5, `${c.word.w} 中文横向出卡`);
        assert.ok(zh.y + zh.size/2 <= c.h/2 + 0.5 && zh.y - zh.size/2 >= -c.h/2 - 0.5,
          `${c.word.w} 中文纵向出卡`);
        assert.ok(zh.size >= 8, `${c.word.w} 通关页中文字号 ${zh.size} 小到读不动`);
      }
    }],
    ['家长角标词表每行带中文，且不压到正确率条', () => {
      const h = boot({ w: 375, h: 812 });
      const X = h.X;
      const pick = (g, w) => X.BANK[g].find(o => o.w === w);
      X.G.stats = {};
      for (const [g, w] of [['fruit', 'apple'], ['sea', 'squid'], ['actions', 'catchball']]){
        X.G.stats[w] = { word: pick(g, w), ok: 1, total: 2 };
      }
      X.setTeacherPanel(true);
      X.render();
      const s = X.viewScale();
      const pw = Math.min(375 * 0.86, 720 * s), px = 375/2 - pw/2;
      const barX = px + 190 * s;
      const zh = zhTexts(h.textState).filter(t => ['苹果', '乌贼', '接球'].includes(t.t));
      // catchball 词面太长，沙箱 measureText（与字体无关，长度×10）判定槽位放不下 → 整段不画。
      // 这条恰好钉住"挤不下就不画、绝不压到正确率条"的守卫；真机上该词能否带中文由截图验收。
      assert.deepStrictEqual(zh.map(t => t.t).sort(), ['乌贼', '苹果'], '短词行要有中文，超长词行整段让位');
      for (const t of zh){
        assert.ok(t.x + t.w <= barX + 0.5, `「${t.t}」右缘 ${t.x + t.w} 压到正确率条 ${barX}`);
        assert.ok(t.size >= 9, `家长词表中文字号 ${t.size} 太小`);
      }
    }],
    ['复习卡在窄屏/极扁屏按「两行→单行中文→不画」降级，画出的中文一律 ≥9px', () => {
      const tier = (w, hh, mode) => {
        const { h, X } = freshClear({ w, h: hh });
        const cards = X.G.clearRects.words;
        assert.ok(cards.length >= 4, `${w}x${hh} 回顾卡未落位`);
        let dual = 0, solo = 0, none = 0;
        for (const c of cards){
          const en = h.textState.find(t => t.t === c.word.w);
          const zh = h.textState.find(t => t.t === c.word.zh);
          if (zh){
            // 沙箱的 measureText 与字体无关（长度×10），这里钉的是"地板逻辑"而不是真机字号
            assert.ok(zh.size >= 9, `${w}x${hh} 「${c.word.w}」中文 ${zh.size.toFixed(2)}px 画了也读不动`);
            assert.ok(zh.y + zh.size/2 <= c.h/2 + 0.5 && Math.abs(zh.x) + zh.w/2 <= c.w/2 + 0.5,
              `${w}x${hh} 「${c.word.w}」单行/两行降级后越出卡片`);
            if (!en){
              assert.ok(zh.y > 0, `${w}x${hh} 单行中文应落在原英文位（卡心以下），不能压到词图`);
              solo++;
            } else dual++;
          } else {
            none++;
            assert.ok(en || c.h * X.viewScale() < 30,
              `${w}x${hh} 卡高 ${c.h} 时英文和中文都不该画——只剩色块`);
          }
        }
        assert.ok(mode === 'dual' ? dual === cards.length
          : mode === 'solo' ? solo > 0
          : none === cards.length,
          `${w}x${hh} 降级档位不符：两行 ${dual} / 单行中文 ${solo} / 无中文 ${none}`);
        return { dual, solo, none };
      };
      tier(375, 812, 'dual');   // 目标设备：图 + 英文 + 中文三样齐全
      tier(320, 568, 'solo');   // 窄屏小卡：宁可省掉孩子不看懂的英文，也保住家长的中文
      tier(900, 300, 'none');   // 极扁横屏：卡片只有十几像素高，文字一律放弃
    }],
    ['缺 zh 的词对象（旧存档/夹具构造）照常画英文、不报错', () => {
      const h = freshMeet();
      h.X.G.meet.word = { w: 'legacy', es: ['🦖'] };
      h.X.G.question.word = h.X.G.meet.word;
      h.X.render();
      assert.ok(h.textState.some(t => t.t === 'LEGACY'), '无中文的词照常画英文');
      assert.strictEqual(h.textState.filter(t => HAN.test(t.t)).length, 0, '不该凭空画出中文');
    }],
  ],
};
