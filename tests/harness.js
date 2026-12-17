// Node `vm`-based headless harness for the single-file game in ../index.html.
// Loads the entire inline <script> into a sandbox with stubbed browser APIs
// (canvas ctx via Proxy, localStorage, Audio, speechSynthesis, location,
// requestAnimationFrame) plus a controllable fake clock, and exposes the game's
// internals through globalThis.__X. No third-party dependencies.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const HTML = path.join(__dirname, '..', 'index.html');

function extractScript(html){
  const m = html.match(/<script>([\s\S]*)<\/script>/);
  if (!m) throw new Error('no <script> block found');
  return m[1];
}

// Task 11 追加 miniInQuiz/CLEAR_INERT_ALPHA（通关页判定/惰性卡的可观测真源）。
// Task 5 追加 setTeacherPanel：名字输入框用例直接调开/关入口（此前面板用例都走
// G.teacher 置位或齿轮长按，未导出过该函数——brief「无需改 EXPORTS」的前提有误）。
// Task 6 追加 NAMED_LINES：带名音频覆盖用例要遍历全部表扬语键（硬编码键名等于
// 新增一条表扬语时无人检查它有没有 mp3，正是本次修掉的缺陷）。
// 本次移除 optionCount：恒 3 选项后它只是 `return 3`，函数已删；EXPORTS 里的裸标识符
// 在对象字面量求值时会 ReferenceError（整份测试全红），所以必须与实现同批摘掉。
// 2026-12-10 §P0-3 追加 monsterMoves/MONSTER_MOVES/startAdvance：招式表用例要遍历七种造型，
// 且 advance 剪影预告只能从 startAdvance 进入（游玩里它由 answer() 的击败链路触发）。
// 2026-12-10 §P1-1 追加 bossEnraged/fxSlots：暴走是每帧重算的派生态，用例必须直接问判据本身；
// 裂纹与余烬走 stroke()/circle()，沙箱的 rectLog 看不见，密度只能由纯函数暴露后断言。
// 2026-12-10 §P1-2 追加 masteryStamp/stampBox/cardArtBox/cardTextBox：掌握印是 arc/starPath，
// rectLog 与 textState 都登记不到，"印在哪个档位、遮不遮词图"只能由这四只纯函数暴露后断言。
// 2026-12-11 §P1-3 追加 stickerSheet/reviewStickerDot/STICKERS_PER_SHEET/STICKER_BGS：贴纸格是
// rr()+arc()、红点是 circle()，两条通道都看不见，落册读数只能由纯函数与 G.collSticker 断言。
// 2026-12-11 §P1-4 追加 shieldSaves/runMaxHp/BASE_MAX_HP/GENTLE_MAX_HP/SHIELD_DUR/shieldLayout/
// viewScale/hudHeartsLayout/resumeFromRemedy/teacherListFit：盾面是渐变+stroke() 的六边形，rectLog 完全看不见，
// 只能靠纯函数问几何；S 是 resize 里重赋值的 let，EXPORTS 拿不到新值，故改走 viewScale() 函数口；
// 教师面板的词表行高/行数没有发布任何矩形，只能把排版判据本身抽出来断言。
// 2026-12-11 §P2-1 追加 ZONES/zoneMix/ADVANCE_DUR：配色是 fillStyle 字符串，沙箱一条都看不见，
// "五套亮不亮、分不分得开、插值走不走得完"只能在测试侧对色值本身算。
// 2026-12-13 中文释义追加 ZH：漏词能从词条侧查，但 ZH 表里拼错的组名/词面会被合并循环静默忽略，
// 孤儿键只能反向对着表本身断——所以把表本身导出，而不是让测试去重述一遍内容。
// 2026-12-14 追逐追加 strikePoint：光束命中点是「打在移动中的怪兽身上」还是「打在出生点的空气里」
// 的唯一可读真源（drawStrike 走的是渐变+lighter，rectLog 看不见）。
// 同批追加 monsterShownX/heroShownX/CHASE_MAX：橡皮筋追逐把双方位置从「布局常量」改成了「每帧派生」，
// 越界/重叠/间距带这三条只能问函数本身；transform 在沙箱里没建模，画出来的 x 无从反查。
// 同批追加 chaseFit/BOSS_SCALE：精灵盒宽度同样画不出来，「两个角色之间到底有没有空气带」只能问这条
// 几何判据；Boss 的 ×1.25 体型是玩法契约，也是布局预算，必须能被测试引用而不是抄一遍字面量。
// 2026-12-17 血条追加 monsterHeadTop/monsterHpLayout。沙箱不建模 transform，血条的圆角仓走 rr()
// 加 clip()，rectLog 完全看不见，段数与头顶让位这两条几何判据只能导出给测试侧直接问函数本身。
// 同批追加 ghostAlpha：复习的回忆怪兽"半透明"这条语义只能落在 ctx.globalAlpha 的写入值上，
// 而 alphaLog 是全场景共用通道（氛围层、喇叭呼吸环都写它），对着它断言等于什么都没钉。
// 2026-12-17 Boss 登场追加 bossIntroLayout/bossIntroPose/BOSS_INTRO_DUR：横幅底板是 rr()+渐变、
// 暗角是渐变、震屏/缩放是 transform，rectLog 与 textState 都看不见；七档视口的避让几何与
// 三拍时间轴只能由纯函数和常量暴露后断言。
const EXPORTS = '{G,Store,BANK,LEVELS,ALL_WORDS,PALETTES,LEVEL_MONSTERS,REVIEW_STEPS,' +
  'wordUsable,picKey,artLen,wordArtWidth,drawWordArt,ZH,buildWordQueue,startGame,startRound,ask,answer,impact,onPointer,update,render,resize,L,Speech,AudioFX,startSelectedLevel,restartGame,Pron,GROUP_OF,decoyScore,pickDecoys,makeRound,roundQuestion,roundResult,startReview,startReviewGroup,reviewAnswer,finishReviewGroup,exitToSelect,startCheer,showClear,beginRemedy,startMini,miniTap,miniNext,miniTick,cheerFade,refreshDueCount,drawCollection,unlockedPalIdx,isUnlocked,PAL_UNLOCK,UNLOCK_STEPS,DEX_PAGES,awardMonsterStars,starStripLayout,nextRound,miniInQuiz,CLEAR_INERT_ALPHA,MAX_LEVEL_STARS,praise,wordSentence,playerName,setTeacherPanel,NAMED_LINES,streakSlots,MEET_DUR,monsterMoves,MONSTER_MOVES,startAdvance,bossEnraged,fxSlots,masteryStamp,stampBox,cardArtBox,cardTextBox,stickerSheet,reviewStickerDot,STICKERS_PER_SHEET,STICKER_BGS,shieldSaves,runMaxHp,BASE_MAX_HP,GENTLE_MAX_HP,SHIELD_DUR,shieldLayout,viewScale,hudHeartsLayout,resumeFromRemedy,teacherListFit,ZONES,zoneMix,ADVANCE_DUR,strikePoint,monsterShownX,heroShownX,CHASE_MAX,chaseFit,BOSS_SCALE,monsterHeadTop,monsterHpLayout,ghostAlpha,bossIntroLayout,bossIntroPose,BOSS_INTRO_DUR}';

// 2026-12-11 §P0-1 修订：首遇词（seen===0）这一格永远不出三选一——它走初见拍（图卡放大 + 读词），
// 孩子点大卡（或 5s 看门狗）才结算。所以"我要一道真题"的夹具必须先把词标成已认识，否则整只怪兽
// 全是教学拍、永远等不到 play。
// stage 留 0：roundQuestion 的 far 判据（新词配跨组远邻）与原口径逐字相同，夹具难度不受影响。
// due 写死到 2096 而非沙箱时钟 +N：绝不落进 Store.dueWords，复习按钮计数类断言不受污染。
function seedSeen(X, words){
  for (const w of (words || X.ALL_WORDS)){
    if (!X.Store.data[w.w]) X.Store.data[w.w] = { seen:1, ok:0, streak:0, stage:0, due: 4e12 };
  }
  return X;
}

function load(opts){
  opts = opts || {};
  const html = fs.readFileSync(HTML, 'utf8');
  const code = extractScript(html);

  // ---- controllable clock + fake timer queue ----
  let now = opts.startNow || 1700000000000;
  const FakeDate = function(){ };
  FakeDate.now = () => now;
  const timers = []; let tid = 1; let audioMode = 'ok';
  // 音频桩的"文件长度"（毫秒）。默认 600 是历史值，绝大多数用例依赖它。
  // 2026-12-09 追加：真实表扬语 mp3 ≈2.1s，比 600ms 长得多；庆祝页"读完才淡出"的
  // 回归用例必须能把朗读拖到 c.endT 之后，否则那条路径在沙箱里永远走不到。
  let audioMs = 600;
  const audioLog = []; const speechLog = [];

  // One fake scheduler shared by the sandbox's setTimeout/clearTimeout AND the
  // Audio stub's play() callbacks. If the Audio stub used Node's global
  // setTimeout instead, onended/onerror would fire on the real event loop and
  // advance()/flushClock() could never flush them (the vm realm's own timers are
  // not visible to host closures). This mirrors /tmp/pron-test.js's setTimeoutF.
  const sched = (fn, ms) => { const id = tid++; timers.push({ id, at: now + (ms || 0), fn }); return id; };
  const unsched = (id) => { const i = timers.findIndex(t => t.id === id); if (i >= 0) timers.splice(i, 1); };

  const mkGrad = () => { const g = { stops: [], addColorStop(o, c){ g.stops.push([parseFloat(o), String(c)]); } }; return g; };
  // 画面文字记录：Proxy 的兜底 noop 会让 fillText 完全不可观测（Task 10 的星条
  // "+N / ★ n/max" 读数与通关页的 x/maxStars 分母都只能从文字里验），所以在
  // target 上显式挂一个收集器——其余 ctx 方法仍走兜底 noop，行为不变。
  const textLog = [];
  // 2026-12-09 战斗氛围层追加：fillRect 通道。压暗层/暗角是纯覆盖物，既不在 textState
  // 也不在 styleLog 里，只有「矩形几何 + 当时的 globalAlpha + 合成模式 + 渐变 stop 序列」
  // 能钉住两件事：它压不压卡片带（可读性底线）、会不会一帧之内把屏幕拍黑（幼儿频闪底线）。
  // 渐变必须每次新建（旧的裸 grad 被所有 createLinearGradient 共用，stop 序列会跨调用串味）。
  // seq 与 textState 共用一个计数器：跨通道的绘制先后（暗角必须画在卡片文字之前）只能这么钉。
  const rectLog = [];
  let seq = 0;
  // globalAlpha 观测通道（Task 11 RULING T11-5）：通关页"判定集外的惰性卡以降透明度绘制"
  // 既不在 rect 也不在 text 通道里，只有 ctx.globalAlpha 的写入序列能钉住。
  // target 上挂透明 getter/setter：读仍返回最后写入值（真实 canvas 默认 1），
  // 每次写入额外进 alphaLog；其余行为与旧的裸属性完全一致。
  const alphaLog = [];
  let _lastAlpha = 1;
  // 文字绘制状态通道：除文字本身外，还记录锚点、对齐、baseline、字号与实测宽度。
  // 存在的理由：真实 canvas 的 save()/restore() 会保存并回滚 textAlign/textBaseline/font，
  // 而 Proxy 的兜底 noop 让这两个方法什么都不做，于是对齐在测试里永不回滚——"块内不设
  // textAlign、依赖上一个 save 块留下的值"这类文字错位 bug 对全部用例隐形（选关页底部
  // ★ COLLECTION 标签即此例：真机上从胶囊中心向右画、被屏幕右缘切断，测试却全绿）。
  // 已知边界：transform（translate/rotate/scale）仍未建模；fillStyle/strokeStyle 自 art 用例
  // 起只登记**写入序列**（styleLog），不模拟真实画布的状态栈——色卡"填充=词表 hex、描边=混暗色"
  // 这类断言只需要知道写过哪些颜色，不需要知道某一帧最终生效的是哪一个。
  const styleLog = [];
  const textState = [];
  const styleStack = [];
  const ctxStub = new Proxy({
    canvas: null,
    textAlign: 'start', textBaseline: 'alphabetic', font: '10px sans-serif',
    globalCompositeOperation: 'source-over',
    get globalAlpha(){ return _lastAlpha; },
    set globalAlpha(v){ _lastAlpha = v; alphaLog.push(v); },
    save(){ styleStack.push({ align: this.textAlign, baseline: this.textBaseline, font: this.font, alpha: _lastAlpha }); },
    restore(){ const s = styleStack.pop();
      // globalAlpha 也随 save/restore 回滚（真实画布如此）：氛围层的 save→设 alpha→restore
      // 若不回滚，后续 fillRect 登记的 alpha 会一直停在氛围层的值，rect 通道就成了假账。
      // 回滚走裸赋值、不进 alphaLog——alphaLog 记的是「代码显式写入」，语义与 RULING T11-5 一致。
      if (s){ this.textAlign = s.align; this.textBaseline = s.baseline; this.font = s.font; _lastAlpha = s.alpha; } },
    fillRect(x, y, w, h){
      const st = this.fillStyle;
      rectLog.push({ seq: seq++, x, y, w, h, alpha: _lastAlpha, comp: this.globalCompositeOperation,
        style: (st && typeof st === 'object' && st.stops) ? { kind:'gradient', stops: st.stops.slice() }
              : { kind:'solid', css: String(st) } });
    },
    fillText(t, x, y){ const s = String(t); textLog.push(s);
      const m = /(\d+(?:\.\d+)?)px/.exec(String(this.font));
      textState.push({ seq: seq++, t: s, x, y, align: this.textAlign, baseline: this.textBaseline,
        size: m ? parseFloat(m[1]) : NaN, w: this.measureText(s).width }); },
    strokeText(t){ textLog.push(String(t)); },
    measureText: (t) => ({ width: String(t).length * 10 }),
    createLinearGradient: mkGrad, createRadialGradient: mkGrad,
    createImageData: (w,h) => ({ data: new Uint8ClampedArray(w*h*4) }),
    getImageData: (x,y,w,h) => ({ data: new Uint8ClampedArray(w*h*4) }),
  }, { get:(t,k)=> (k in t ? t[k] : () => undefined),
       set:(t,k,v)=>{ if(k === 'fillStyle' || k === 'strokeStyle') styleLog.push({ k, v }); t[k]=v; return true; } });

  const storeData = {};
  // 名字输入框是真实 <input>（Canvas 画不出光标、唤不起软键盘），桩必须能登记/注销
  // 节点，否则"面板打开才有输入框、关闭必须卸载"这条断言无从观测。
  const domNodes = new Map();
  const makeEl = (id) => ({ id, width:0, height:0, getContext:()=>ctxStub,
    getBoundingClientRect:()=>({left:0,top:0,width:1024,height:768}), addEventListener(){}, style:{},
    value:'', type:'', maxLength:0, autocomplete:'', onblur:null, onkeydown:null,
    focus(){}, blur(){ if (this.onblur) this.onblur(); },
    remove(){ domNodes.delete(this.id); } });
  const canvasEl = makeEl('game'); ctxStub.canvas = canvasEl;

  let raf = [];
  const sandbox = {
    console, Math, JSON, Object, Array, Set, Map, String, Number, Boolean, Error, RegExp,
    Uint8Array, Uint8ClampedArray, isNaN, parseInt, parseFloat, Promise,
    Date: FakeDate,
    performance: { now: () => now },
    document: { getElementById:(id)=> id==='game' ? canvasEl : (domNodes.get(id) || null),
      createElement:()=>{const c=makeEl('c');c.width=100;c.height=100;return c;}, addEventListener(){},
      body:{ appendChild:(el)=>{ if (el && el.id) domNodes.set(el.id, el); return el; },
             removeChild:(el)=>{ if (el && el.id) domNodes.delete(el.id); } } },
    navigator: { userAgent:'test' },
    localStorage: { getItem:k=>k in storeData?storeData[k]:null,
      setItem:(k,v)=>{storeData[k]=String(v);}, removeItem:k=>{delete storeData[k];} },
    // The real game Speech module gates on `'speechSynthesis' in window`. Providing
    // it (with a recorder) is what makes Pron's browser-TTS fallback observable in
    // speechLog — otherwise Speech stays `supported=false` and never records.
    speechSynthesis: { speaking:false, pending:false, getVoices:()=>[],
      speak:(u)=>{ speechLog.push(u && u.text); }, cancel(){} },
    SpeechSynthesisUtterance: function(text){
      this.text = String(text == null ? '' : text);
      this.lang=''; this.rate=1; this.pitch=1; this.volume=1; this.voice=null;
    },
    Audio: function(src){ const self=this; this.src=src; this.volume=1; this.playbackRate=1;
      this.preload=''; this.onended=null; this.onerror=null; this.error=null; this.paused=false;
      audioLog.push(src);
      this.pause=function(){ self.paused=true; };
      this.play=function(){
        if(audioMode==='reject'){ const e=new Error('play not allowed'); e.name='NotAllowedError'; return Promise.reject(e); }
        if(audioMode==='missing'){ sched(()=>{ self.error={code:4}; if(self.onerror) self.onerror(); },50); return Promise.resolve(); }
        sched(()=>{ if(!self.paused && self.onended) self.onended(); },audioMs); return Promise.resolve();
      };
    },
    requestAnimationFrame:(fn)=>{raf.push(fn);return raf.length;},
    setTimeout: sched,
    clearTimeout: unsched,
    addEventListener(){}, removeEventListener(){},
  };
  sandbox.window = sandbox; sandbox.window.innerWidth=1024; sandbox.window.innerHeight=768;
  sandbox.window.devicePixelRatio=2; sandbox.location={protocol:opts.protocol||'https:',href:'https://x/index.html'};
  vm.createContext(sandbox);
  vm.runInContext(code + '\n;globalThis.__X=' + EXPORTS + ';', sandbox, { filename:'game.js' });

  function flushClock(step){
    step = step || 1000;
    now += step;
    const due = timers.filter(t=>t.at<=now).sort((a,b)=>a.at-b.at);
    for(const t of due){ const i=timers.indexOf(t); if(i>=0)timers.splice(i,1); t.fn(); }
  }
  // async：交替冲刷微任务 + 到期定时器，供 Promise 驱动的 Pron 用例
  async function advance(ms){
    const target = now + (ms || 0);
    for (let g = 0; g < 500; g++){
      await new Promise(r => setImmediate(r));
      const due = timers.filter(t=>t.at<=target).sort((a,b)=>a.at-b.at);
      if (!due.length) break;
      for (const t of due){ const i=timers.indexOf(t); if(i>=0)timers.splice(i,1); now = Math.max(now, t.at); t.fn(); }
    }
    now = target;
    await new Promise(r => setImmediate(r));
  }
  // 2026-12-10 §P0-1 / 2026-12-11 修订：首遇词（seen=0）出题后停在 meet，且**这一格永远不出
  // 三选一**（G.options 为空，大卡是唯一出手入口，点它或 5s 看门狗才结算）。所以只关心
  // "作答态之后"的夹具必须先把词标成已认识，否则整只怪兽都是教学拍、永远拿不到题目。
  // stage 留 0：干扰难度与真正的初学词同档（roundQuestion 的 far 判据不变），夹具语义不受影响。
  // due 写死到 2096（与沙箱假时钟无关）：绝不落进 Store.dueWords，复习按钮计数类断言不受污染。
  // 2026-12-10 §P0-1：首遇词出题后状态会先停在 meet（0.9s 初见拍子）才进 play。
  // 只关心"作答态之后"的夹具用它一步跨过，免得每个文件各写一遍循环；
  // 要验 meet 自身的用例（meet.test.js）绝不能用它——那等于把被测对象跳过去。
  // 2026-12-11 修订后首遇词永远不进 play：本函数**刻意不去点大卡**（点了就是替夹具改世界），
  // 而是原样返回 'meet'，让调用方的"应进入作答态"断言响亮地失败——那种夹具的修法是先 seedSeen。
  function toPlay(dt){
    dt = dt || 1/60;
    let guard = 0;
    while (sandbox.__X.G.state === 'meet' && guard++ < 200) sandbox.__X.update(dt, dt);
    return sandbox.__X.G.state;
  }
  return {
    X: sandbox.__X, sandbox, storeData, textLog, textState, alphaLog, styleLog, rectLog,
    flushClock, advance, toPlay, seedSeen:(w)=>seedSeen(sandbox.__X, w),
    setNow:(ms)=>{now=ms;}, getNow:()=>now,
    audioLog, speechLog,
    setAudioMode:(m)=>{audioMode=m;}, setAudioMs:(ms)=>{audioMs=ms;},
    setProtocol:(p)=>{sandbox.location.protocol=p;},
    reload:()=>load(opts),
  };
}
module.exports = { load, seedSeen };
