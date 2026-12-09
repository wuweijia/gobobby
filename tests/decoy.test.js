const assert = require('assert');
const harness = require('./harness');
module.exports = {
  name: 'decoy',
  cases: [
    // 曾经的「新词降 2 选项先建信心」已删：2 选项 = 50% 蒙对率，而蒙对同样走
    // Store.record(advance:true) 把 stage 0→1 —— 一次抛硬币被当成了掌握证据。
    // 信心改由「跨组远邻干扰 + 无限时 + 二次错金边 + 反击后重读单词」承担（见下一条用例）。
    ['选项数恒 3：新词与熟练词都是 3 张卡', () => {
      const { X } = harness.load();
      const base = X.ALL_WORDS.filter(X.wordUsable);
      const apple = base.find(w => w.w === 'apple');
      assert.ok(apple, 'fixture: 词库里应有 apple');
      X.Store.data = {};
      let q = X.roundQuestion(X.makeRound({ words:[apple], mode:'battle' }), base);
      assert.strictEqual(q.opts.length, 3, '无存档的新词也必须是 3 选项');
      X.Store.data.apple = { seen:1, ok:0, streak:0, stage:0, due:0 };
      q = X.roundQuestion(X.makeRound({ words:[apple], mode:'battle' }), base);
      assert.strictEqual(q.opts.length, 3, 'stage0 见过但没对的词同样 3 选项');
      X.Store.data.apple = { seen:4, ok:4, streak:0, stage:2, due:0 };
      q = X.roundQuestion(X.makeRound({ words:[apple], mode:'battle' }), base);
      assert.strictEqual(q.opts.length, 3);
      assert.strictEqual(q.opts.filter(o => o.w === apple.w).length, 1, '题干不得混进干扰位');
    }],
    // 出题池按关独立，小池关卡（L5–L7 只有 28–39 词）最可能因硬约束（同图/包含词）凑不满。
    // 逐词扫描而不是抽样：一旦某词的卡数掉回 2，用户看到的就是刚被否决的那个 50% 概率题。
    ['全词库 × 全关卡扫描：每词在本关词池下都凑满 3 张卡且互不同图', () => {
      const { X } = harness.load();
      X.Store.data = {};
      const short = [];
      const dup = [];
      X.LEVELS.forEach((lv, li) => {
        const pool = lv.groups.flatMap(g => X.BANK[g] || []).filter(X.wordUsable);
        for (const w of pool){
          const q = X.roundQuestion(X.makeRound({ words:[w], mode:'battle' }), pool);
          if (q.opts.length !== 3) short.push(`L${li + 1} ${w.w}=${q.opts.length}`);
          const keys = q.opts.map(X.picKey);
          if (new Set(keys).size !== keys.length) dup.push(`L${li + 1} ${w.w}`);
        }
      });
      assert.ok(short.length <= 0, `凑不满 3 卡的词：${short.slice(0, 8).join(', ')}`);
      assert.ok(dup.length <= 0, `卡面重复的同图词：${dup.slice(0, 8).join(', ')}`);
    }],
    // spec 4.2 的上下行：新词下行（远邻，靠图就能选对）、熟练词上行（近邻，真正辨义训练）。
    // 实现曾只保留选项数、把同组加权用在了所有词上，于是新词拿到"最少卡片 + 最难干扰"。
    // 阈值：新词同组占比 <15%（far 模式下跨组同 artLen 恒定压过同组，理论值 0，留随机余量）；
    // 熟练词维持 spec 验收线 ≥60%（实测现状 100%，不以此为准是因为同分随机可能抖动）。
    ['干扰难度随熟练度上下行：新词跨组远邻、熟练词同组近邻', () => {
      const { X } = harness.load();
      const base = X.ALL_WORDS.filter(X.wordUsable);
      const apple = base.find(w => w.w === 'apple');
      const sameGroupRatio = () => {
        let same = 0, tot = 0;
        for (let i = 0; i < 200; i++){
          const q = X.roundQuestion(X.makeRound({ words:[apple], mode:'battle' }), base);
          for (const o of q.opts){
            if (o.w === apple.w) continue;
            tot++;
            if (X.GROUP_OF[o.w] && X.GROUP_OF[o.w] === X.GROUP_OF.apple) same++;
          }
        }
        return same / tot;
      };
      X.Store.data = {};
      const fresh = sameGroupRatio();
      X.Store.data.apple = { seen:4, ok:4, streak:0, stage:2, due:0 };
      const practiced = sameGroupRatio();
      assert.ok(fresh < 0.15, `新词干扰应以跨组远邻为主，同组占比实得 ${(fresh * 100).toFixed(1)}%`);
      assert.ok(practiced >= 0.6, `熟练词应维持近邻干扰（spec ≥60%），实得 ${(practiced * 100).toFixed(1)}%`);
    }],
    ['decoyScore: 同 group 高于同 artLen 跨 group', () => {
      const { X } = harness.load();
      // fruit 组的 apple；pear 同 group 但 artLen 不同；cup 跨 group 但 artLen 同
      const apple = { w:'apple', es:['🍎'] };
      const pear  = { w:'pear',  es:['🍐','🍐','🍐'] };   // 同 group fruit，artLen 3≠1
      const cup   = { w:'cup',   es:['☕'] };             // 跨 group，artLen 相同
      assert.ok(X.GROUP_OF.apple !== X.GROUP_OF.cup, 'fixture: apple/cup 应不同组');
      const sPear = X.decoyScore(apple, pear);
      const sCup  = X.decoyScore(apple, cup);
      assert.ok(sPear > sCup, `同组弱视觉(${sPear}) 应 > 跨组强视觉(${sCup})`);
    }],
    ['decoyScore: 包含关系/同图/自身 = -Infinity', () => {
      const { X } = harness.load();
      const green = { w:'green', es:['🟩'] };
      const gFrog = { w:'green frog', es:['🐸'] };
      assert.strictEqual(X.decoyScore(green, gFrog), -Infinity);   // 包含
      assert.strictEqual(X.decoyScore(green, { w:'green', es:['🟢'] }), -Infinity); // 同词/同图
    }],
    ['pickDecoys: 返回 n 个且不与题干重图、彼此不重图', () => {
      const { X } = harness.load();
      const base = X.ALL_WORDS.filter(X.wordUsable).slice(0, 40);
      const target = base[0];
      const out = X.pickDecoys(target, base, 2);
      assert.strictEqual(out.length, 2);
      const keys = [X.picKey(target), ...out.map(X.picKey)];
      assert.strictEqual(new Set(keys).size, 3, '干扰图不得与题干或彼此重复');
      assert.ok(out.every(o => X.decoyScore(target, o) > -Infinity));
    }],
  ],
};
