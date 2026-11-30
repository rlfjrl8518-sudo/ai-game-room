// 숫자 타일 (2~4인 러미). 방장(또는 혼자일 때 내 화면)이 진행자, 손님은 행동만 보냄. 메시지 접두사 tl
(() => {
/* ---------- 규칙 (DOM 없음, node에서도 돌아감) ---------- */
// 타일 id 0~105: id<104면 색 = (id/13)%4, 숫자 = id%13+1 (0~51, 52~103 두 벌), 104·105 = 조커
const JK = 104, TOTAL = 106;
const num = id => id >= JK ? 0 : id % 13 + 1;
const col = id => id >= JK ? -1 : ((id / 13) | 0) % 4;
const handPts = h => h.reduce((a, id) => a + (id >= JK ? 30 : num(id)), 0);
const key = s => s.slice().sort((a, b) => a - b).join(',');
const okBoard = b => Array.isArray(b) && b.length <= TOTAL && b.every(s => Array.isArray(s) && s.length && s.every(id => Number.isInteger(id) && id >= 0 && id < TOTAL));

// 세트 판정: 그룹(같은 숫자 다른 색 3~4) 또는 런(같은 색 연속 3+, 13 다음 1 없음). 조커는 빈자리 → {group, value, order} 또는 null
function setInfo(ids){
  const L = ids.length, ns = ids.filter(id => id < JK), js = ids.filter(id => id >= JK);
  if(L < 3 || !ns.length) return null;
  const n0 = num(ns[0]), c0 = col(ns[0]);
  if(L <= 4 && ns.every(id => num(id) === n0) && new Set(ns.map(col)).size === ns.length)
    return {group:true, value:n0 * L, order:[...ns.sort((a, b) => col(a) - col(b)), ...js]};
  if(L > 13 || !ns.every(id => col(id) === c0)) return null;
  const vs = ns.map(num), lo = Math.min(...vs), hi = Math.max(...vs);
  if(new Set(vs).size !== vs.length || hi - lo + 1 > L) return null;
  const s = Math.min(lo, 14 - L), order = [], jq = js.slice();   // 남는 조커는 위쪽으로 붙임
  let value = 0;
  for(let v = s; v < s + L; v++){ value += v; order.push(ns.find(id => num(id) === v) ?? jq.pop()); }
  return {group:false, value, order};
}

// 차례 끝 검증: 타일 보존·모든 세트 유효·1장 이상·첫 등록(기존 세트 그대로, 새 세트 합 need+) → null 또는 {msg, bad}
function check(old, hand, opened, board, used, need = 30){
  if(!okBoard(board) || !Array.isArray(used) || !used.every(id => hand.includes(id)) || new Set(used).size !== used.length) return {msg:'잘못된 이동이에요.'};
  if(!used.length) return {msg:'내 타일을 1장 이상 판에 내야 해요. 못 내면 한 장 가져오기.'};
  if(key(old.flat().concat(used)) !== key(board.flat())) return {msg:'판의 타일이 맞지 않아요.'};
  const bad = board.flatMap((s, i) => setInfo(s) ? [] : [i]);
  if(bad.length) return {bad, msg:'빨간 테두리 세트가 규칙에 맞지 않아요.'};
  if(!opened){
    const left = board.map(key);
    for(const s of old){ const k = left.indexOf(key(s)); if(k < 0) return {msg:'첫 등록 전에는 판의 세트를 건드릴 수 없어요.'}; left[k] = null; }
    const sum = board.reduce((a, s, i) => a + (left[i] !== null ? setInfo(s).value : 0), 0);
    if(sum < need) return {msg:`첫 등록은 내 타일로 합 ${need} 이상이어야 해요 (지금 ${sum}).`};
  }
  return null;
}

// quick = 빠른 판: 10장씩, 첫 등록 15 / 정식: 14장씩, 첫 등록 30
function deal(n, rnd = Math.random, quick = false){
  const pool = Array.from({length:TOTAL}, (_, i) => i);
  for(let i = pool.length - 1; i > 0; i--){ const j = (rnd() * (i + 1)) | 0; [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return {n, pool, hands:Array.from({length:n}, () => pool.splice(quick ? -10 : -14)), need:quick ? 15 : 30, board:[], opened:Array(n).fill(false),
    cur:(rnd() * n) | 0, turnNo:0, passes:0, over:false, win:null, scores:null, fresh:[]};
}
const nextTurn = G => { G.cur = (G.cur + 1) % G.n; G.turnNo++; };
function finish(G, win){ G.over = true; G.win = win; G.scores = G.hands.map(handPts); G.turnNo++; }
function play(G, p, board, used){
  const err = check(G.board, G.hands[p], G.opened[p], board, used, G.need); if(err) return err;
  G.board = board.map(s => setInfo(s).order);
  G.hands[p] = G.hands[p].filter(id => !used.includes(id));
  G.opened[p] = true; G.passes = 0; G.fresh = used.slice();
  if(!G.hands[p].length) finish(G, [p]); else nextTurn(G);
  return null;
}
// 못 내면 한 장. 더미가 비었으면 패스, 모두 연달아 패스하면 남은 점수 가장 적은 사람 승
function draw(G, p){
  G.fresh = [];
  if(G.pool.length) G.hands[p].push(G.pool.pop());
  else if(++G.passes >= G.n){ const sc = G.hands.map(handPts), m = Math.min(...sc); return finish(G, sc.flatMap((v, i) => v === m ? [i] : [])); }
  nextTurn(G);
}

// AI: 패에서 그룹·런 후보를 만들고 겹치지 않게 골라 가장 많은 장수 (첫 등록이면 합 need+)
// ponytail: 탐색 노드 수 제한 DFS + 판 끝에 붙이기만. 판 재배치까지 하려면 판+패 전체로 세트 분할 탐색
function bestMelds(hand, lvl, opened, need = 30){
  const by = {}, jq = hand.filter(id => id >= JK);
  for(const id of hand) if(id < JK) (by[col(id) * 13 + num(id)] ??= []).push(id);
  const maxJ = lvl ? jq.length : 0, C = [];
  for(let c = 0; c < 4; c++) for(let s = 1; s <= 11; s++){
    const need = []; let miss = 0;
    for(let e = s; e <= 13; e++){
      if(by[c * 13 + e]) need.push(c * 13 + e); else miss++;
      if(miss > maxJ) break;
      if(e - s >= 2 && need.length) C.push({need:need.slice(), j:miss});
    }
  }
  for(let n = 1; n <= 13; n++){
    const cs = [0, 1, 2, 3].filter(c => by[c * 13 + n]);
    for(let m = 1; m < 1 << cs.length; m++){
      const need = cs.filter((_, i) => m >> i & 1).map(c => c * 13 + n);
      for(let j = 0; j <= maxJ; j++) if(need.length + j >= 3 && need.length + j <= 4) C.push({need, j});
    }
  }
  C.sort((a, b) => b.need.length + b.j - a.need.length - a.j);
  let best = null, bestT = 0, bestV = 0, budget = [400, 4000, 20000][lvl];
  const chosen = [];
  (function dfs(i, t, v){
    if((opened || v >= need) && (t > bestT || t === bestT && v > bestV)){ best = chosen.slice(); bestT = t; bestV = v; }
    for(let k = i; k < C.length && budget-- > 0; k++){
      const c = C[k];
      if(c.j > jq.length || c.need.some(x => !by[x].length)) continue;
      const ids = c.need.map(x => by[x].pop()).concat(c.j ? jq.splice(-c.j) : []), info = setInfo(ids);
      if(info){ chosen.push(ids); dfs(k, t + ids.length, v + info.value); chosen.pop(); }
      c.need.forEach((x, q) => by[x].push(ids[q])); jq.push(...ids.slice(c.need.length));
    }
  })(0, 0, 0);
  return best || [];
}
// 쉬움: 조커 안 씀·붙이기 없음 / 보통: 끝에 붙이기·런 가운데 끼워 쪼개기 / 어려움: + 판에서 한 장 빌려 새 세트
function aiMove(G, p, lvl){
  const hand = G.hands[p], melds = bestMelds(hand, lvl, G.opened[p], G.need);
  const board = G.board.map(s => s.slice()).concat(melds), used = melds.flat();
  if(G.opened[p] && lvl){
    let left = hand.filter(id => !used.includes(id)), moved = true;
    const take = ids => { used.push(...ids); left = left.filter(x => !ids.includes(x)); moved = true; };
    while(moved){
      moved = false;
      for(const id of left.slice()){
        if(id >= JK && left.length > 1) continue;   // 조커는 마지막 한 장일 때만 붙임
        const s = board.find(s => (lvl > 1 || !setInfo(s).group) && setInfo([...s, id]));
        if(s){ s.push(id); s.splice(0, s.length, ...setInfo(s).order); take([id]); continue; }
        // 3-4-5-6-7 + 5 → 3-4-5 / 5-6-7
        for(const s of board){
          const k = s.findIndex(x => x < JK && id < JK && num(x) === num(id) && col(x) === col(id)), A = s.slice(0, k + 1), B = [id, ...s.slice(k + 1)];
          if(k < 0 || setInfo(s).group || !setInfo(A) || !setInfo(B)) continue;
          s.splice(0, s.length, ...A); board.push(B); take([id]); break;
        }
      }
      // 판 세트 끝(그룹 4장이면 아무거나)에서 한 장 빌려 패 타일과 새 세트
      for(let i = 0; lvl > 1 && !moved && i < board.length; i++){
        const s = board[i], grp = setInfo(s).group;
        for(const f of grp ? s : [s[0], s[s.length - 1]]){
          const rest = s.filter(x => x !== f);
          if(!setInfo(rest) || (grp && f >= JK)) continue;
          const m = bestMelds(left.concat(f), 1, true).find(m => m.includes(f));
          if(!m) continue;
          s.splice(0, s.length, ...setInfo(rest).order); board.push(setInfo(m).order); take(m.filter(x => x !== f)); break;
        }
      }
    }
  }
  return used.length ? {board, used} : null;
}

if(typeof module !== 'undefined'){ module.exports = {setInfo, check, deal, play, draw, aiMove, handPts, TOTAL}; return; }

/* ---------- 화면 ---------- */
const COLORS = ['#d23c32', '#2a6cc4', '#d4860f', '#24211d'];
const FACE = '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="8.5" fill="#f5c518" stroke="#3a2814" stroke-width="1.2"/><circle cx="7" cy="8" r="1.3" fill="#3a2814"/><circle cx="13" cy="8" r="1.3" fill="#3a2814"/><path d="M5.8 11.5q4.2 4.6 8.4 0" stroke="#3a2814" stroke-width="1.5" fill="none" stroke-linecap="round"/></svg>';
const tile = (id, cls = '') => id >= JK ? `<div class="tl-t jk ${cls}" data-id="${id}">${FACE}</div>` : `<div class="tl-t ${cls}" data-id="${id}" style="color:${COLORS[col(id)]}">${num(id)}</div>`;
const sv = (x, y, t) => `<rect x="${x}" y="${y}" width="16" height="22" rx="3" fill="#f6efdc"/>` + (t === 'J'
  ? `<circle cx="${x + 8}" cy="${y + 11}" r="5" fill="#f5c518" stroke="#3a2814"/><path d="M${x + 5} ${y + 12}q3 3 6 0" stroke="#3a2814" fill="none"/>`
  : `<text x="${x + 8}" y="${y + 16}" font-size="12" font-weight="700" text-anchor="middle" fill="${COLORS[t[1]]}" font-family="sans-serif">${t[0]}</text>`);
const svgTiles = (x, y, ts) => ts.map((t, i) => sv(x + i * 18, y, t)).join('');

addGame({
  id:'tiles', title:'숫자 타일', wide:true,
  desc:'숫자 타일로 그룹·런을 만들어 판에 내고, 먼저 다 털면 승리',
  tag:'AI · 2~4인 · 친구 대전',
  svg:`<svg viewBox="0 0 160 110"><rect width="160" height="110" fill="#22493b"/><rect y="80" width="160" height="30" fill="#5a3d22"/>
    ${svgTiles(10, 10, [[7, 0], [7, 1], [7, 2]])}${svgTiles(78, 10, [[3, 1], [4, 1], [5, 1], [6, 1]])}${svgTiles(30, 44, [[10, 3], [11, 3], 'J', [13, 3]])}
    ${svgTiles(8, 84, [[2, 0], [9, 2], [9, 1], [12, 0], 'J', [5, 3], [1, 2], [8, 1]])}</svg>`,
  html:`<style>
    #view-tiles .tl-box{display:flex;flex-direction:column;gap:12px}
    .tl-players{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
    .tl-p{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:6px 12px;display:flex;gap:8px;align-items:baseline;font-size:13px;color:var(--muted)}
    .tl-p b{color:var(--fg);font-size:14px} .tl-p.on{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent)}
    .tl-p .clk{color:var(--accent);font-variant-numeric:tabular-nums}
    .tl-pool{margin-left:auto;font-size:13px;color:var(--muted)}
    .tl-board{min-height:300px;background:radial-gradient(ellipse at 50% 30%,#2b5a49,#1b3a30);border-radius:12px;padding:14px;display:flex;flex-wrap:wrap;gap:10px 16px;align-content:flex-start;box-shadow:inset 0 2px 12px rgba(0,0,0,.4)}
    .tl-set{display:flex;flex-wrap:wrap;gap:2px;padding:4px;border-radius:8px;border:2px solid transparent}
    .tl-set.bad{border-color:var(--check);background:rgba(200,85,61,.18)}
    .tl-set.hot{border-color:var(--accent);border-style:dashed}
    .tl-new{min-width:120px;min-height:52px;border:2px dashed rgba(255,255,255,.18);border-radius:8px;display:grid;place-items:center;color:rgba(255,255,255,.45);font-size:12px;padding:0 10px}
    .tl-new.hot{border-color:var(--accent);color:var(--accent)}
    .tl-empty{margin:auto;color:rgba(255,255,255,.45);font-size:13px}
    .tl-t{--w:34px;width:var(--w);height:calc(var(--w)*1.36);border-radius:6px;background:linear-gradient(#fcf7ea,#e9ddc0);box-shadow:0 2px 0 #b5a47e,0 3px 6px rgba(0,0,0,.35);display:grid;place-items:center;font:700 calc(var(--w)*.58)/1 var(--f-body);cursor:grab;touch-action:none;user-select:none;flex:none}
    .tl-t.jk svg{width:72%} .tl-t.mine{box-shadow:0 2px 0 #b5a47e,0 0 0 2px var(--accent)} .tl-t.fresh{box-shadow:0 2px 0 #b5a47e,0 0 0 2px #7fc8ff}
    .tl-t.lift{opacity:.25}
    .tl-ghost{position:fixed;z-index:99;pointer-events:none;cursor:grabbing;box-shadow:0 10px 22px rgba(0,0,0,.5)}
    .tl-bar{display:flex;gap:8px;flex-wrap:wrap} .tl-bar .btn{flex:none;padding:8px 14px} .tl-bar .sp{flex:1}
    .tl-bar .btn.off{opacity:.4;pointer-events:none}
    .tl-rack{min-height:136px;box-sizing:border-box;background:linear-gradient(#6b4a2b,#4a321c);border-radius:12px;padding:10px;display:flex;flex-wrap:wrap;gap:6px 4px;align-content:flex-start;box-shadow:inset 0 -3px 0 rgba(0,0,0,.3)}
    .tl-rack .tl-t{--w:40px}
    @media (max-width:600px){.tl-t{--w:26px}.tl-rack .tl-t{--w:30px}.tl-rack{min-height:106px}}
    #tlStatus.err .sub{color:#ff8a70}
    .tl-rack .tl-t.hint{box-shadow:0 2px 0 #b5a47e,0 0 0 3px #7dff9a;animation:tlGlow .8s ease-in-out infinite alternate}
    @keyframes tlGlow{to{box-shadow:0 2px 0 #b5a47e,0 0 0 3px #7dff9a,0 0 16px #7dff9a;transform:translateY(-4px)}}
    #tlDraw.nudge{box-shadow:0 0 0 3px #7dff9a;animation:tlGlow .8s ease-in-out infinite alternate}
    #view-tiles .tl-box{position:relative;overflow:hidden}
    .tl-box.shake{animation:tlShake .45s}
    @keyframes tlShake{20%,60%{transform:translateX(-7px)}40%,80%{transform:translateX(7px)}}
    .tl-ban{position:absolute;left:50%;top:38%;z-index:5;pointer-events:none;white-space:nowrap;font:900 clamp(28px,6vw,52px)/1 var(--f-display);color:var(--accent);text-shadow:3px 3px 0 #c8553d,0 0 24px rgba(0,0,0,.6);animation:tlBan 1.8s forwards}
    .tl-ban.win{color:#fff6c8;font-size:clamp(36px,8vw,72px)}
    @keyframes tlBan{0%{transform:translate(-50%,-50%) scale(.3) rotate(-8deg);opacity:0}15%{transform:translate(-50%,-50%) scale(1.15) rotate(-3deg);opacity:1}25%,80%{transform:translate(-50%,-50%) scale(1) rotate(-3deg);opacity:1}100%{transform:translate(-50%,-50%) scale(1);opacity:0}}
    .tl-cf{position:absolute;top:-10px;width:9px;height:14px;z-index:4;pointer-events:none;animation:tlCf 2.4s ease-in forwards}
    @keyframes tlCf{to{transform:translate(var(--dx),110vh) rotate(720deg);opacity:.2}}
  </style>
  <div class="board-box tl-box">
    <div class="tl-players" id="tlPlayers"></div>
    <div class="tl-board" id="tlBoard"></div>
    <div class="tl-bar">
      <button class="btn" id="tlSort7">777 숫자순</button><button class="btn" id="tlSort1">123 색별</button><span class="sp"></span>
      <button class="btn" id="tlHint">💡 힌트</button><button class="btn" id="tlUndo">되돌리기</button><button class="btn" id="tlDraw">한 장 가져오기</button><button class="btn primary" id="tlDone">완료</button>
    </div>
    <div class="tl-rack" id="tlRack" aria-label="내 패"></div>
  </div>
  <aside class="side">
    <div class="status" id="tlStatus"><div class="who"></div><div class="sub"></div></div>
    <div class="group"><span class="label">규칙 (빠른 판 = 10장·첫 등록 15)</span>
      <div class="seg" id="tlMode"><button data-v="1" aria-pressed="true">빠른 판</button><button data-v="0">정식</button></div></div>
    <div class="group"><span class="label">인원 (혼자 할 때)</span>
      <div class="seg" id="tlN"><button data-v="2">2명</button><button data-v="3">3명</button><button data-v="4" aria-pressed="true">4명</button></div></div>
    <div class="group"><span class="label">AI 난이도</span>
      <div class="seg" id="tlLvl"><button data-v="0">쉬움</button><button data-v="1" aria-pressed="true">보통</button><button data-v="2">어려움</button></div></div>
    <div class="group"><span class="label">차례 시간 (온라인)</span>
      <div class="seg" id="tlTime"><button data-v="0">없음</button><button data-v="30" aria-pressed="true">30초</button><button data-v="60">60초</button></div></div>
    <div class="row"><button class="btn primary" id="tlNew">새 게임</button></div>
    <div class="tally" id="tlTally"></div>
    <div class="note">1~13 네 가지 색 두 벌 + 조커 2장, 빠른 판은 각자 10장(정식 14장). 그룹 = 같은 숫자 다른 색 3~4장, 런 = 같은 색 연속 3장 이상(13 다음 1 없음), 조커는 아무 타일 대신.<br>
      타일을 끌어다 판의 세트 사이나 빈 곳(새 세트)에 놓고 완료. 판의 세트도 쪼개고 붙일 수 있어요(첫 등록 후). 이번 차례에 낸 타일(금색 테두리)은 패로 되돌릴 수 있어요. 차례 끝엔 모든 세트가 맞아야 하고 1장 이상 내야 해요.<br>
      막히면 💡 힌트 — 낼 수 있는 타일이 반짝여요. 첫 등록은 내 타일로만 합 15 이상(정식 30). 못 내면 한 장 가져오기. 먼저 다 털면 승리, 더미가 떨어져 모두 못 내면 남은 점수(조커 30) 적은 사람 승. 하늘색 테두리 = 직전에 낸 타일.</div>
  </aside>`,
  show:() => render(),
  reset:() => { clearTimeout(aiTimer); clearTimeout(turnTimer); G = null; pub = null; if(isHost()) newGame(); else render(); }
});

let G = null, pub = null, myHand = [], rack = [], board = [], bad = [], err = '', waiting = false, counted = null, aiTimer = 0, turnTimer = 0, deadline = 0, drag = null, hot = null, hint = null;
const T = {w:0, l:0, d:0};
const tlN = seg($('#tlN'), () => { if(isHost()) newGame(); }), tlLvl = seg($('#tlLvl'), () => {}), tlTime = seg($('#tlTime'), () => {}), tlMode = seg($('#tlMode'), () => { if(isHost()) newGame(); });
const me = () => online ? online.seat : 0, isHost = () => !online || online.host;
const myTurn = () => pub && !pub.over && !waiting && pub.cur === me();
const merge = () => rack.filter(id => myHand.includes(id)).concat(myHand.filter(id => !rack.includes(id)));
const clone = b => b.map(s => s.slice());
const name = i => i === me() ? '나' : i < pub.humans ? `${i + 1}번${i === 0 ? '(방장)' : ''}` : `AI ${i - pub.humans + 1}`;

// 진행자: 새 게임·상태 뿌리기 (공개 상태 + 각자 자기 패만 sendTo)
function newGame(){
  if(!isHost()){ send({t:'tlnew'}); return; }
  const humans = online ? Math.min(online.seats, 4) : 1;   // 5번째 사람부터는 구경
  G = deal(online ? humans : Math.max(humans, +tlN()), Math.random,   // 온라인은 사람끼리만
    tlMode() === '1'); G.humans = humans; G.gid = Date.now();
  broadcast();
}
function broadcast(){
  clearTimeout(aiTimer); clearTimeout(turnTimer);
  const g = G, tn = g.turnNo, sec = online ? +tlTime() : 0;   // 혼자일 땐 시간 제한 없음
  let left = 0;
  if(!g.over && g.cur >= g.humans) aiTimer = setTimeout(function step(){
    if(G !== g || g.turnNo !== tn) return;
    if(!online && $('#view-tiles').hidden){ aiTimer = setTimeout(step, 500); return; }   // 혼자일 땐 화면 볼 때만 진행
    const mv = aiMove(g, g.cur, +tlLvl());
    if(!mv || play(g, g.cur, mv.board, mv.used)) draw(g, g.cur);
    broadcast();
  }, 600);
  else if(!g.over && sec){ left = sec; turnTimer = setTimeout(function out(){
    if(G !== g || g.turnNo !== tn) return;
    if(!online && $('#view-tiles').hidden){ turnTimer = setTimeout(out, 500); return; }   // 혼자일 땐 화면 볼 때만 시간 끝
    draw(g, g.cur); broadcast();
  }, sec * 1000); }
  const P = {t:'tls', board:g.board, counts:g.hands.map(h => h.length), cur:g.cur, opened:g.opened, n:g.n, humans:g.humans, pool:g.pool.length,
    turnNo:g.turnNo, over:g.over, win:g.win, scores:g.scores, fresh:g.fresh, gid:g.gid, need:g.need, left};
  if(online) for(let s = 1; s < online.seats; s++) sendTo(s, {...P, hand:g.hands[s] || []});
  recv({...P, hand:g.hands[0]});
}
// 모두: 상태 받기. 차례가 바뀌면 작업 중인 판·패를 새 상태로
function recv(P){
  const fresh = !pub || P.turnNo !== pub.turnNo || P.gid !== pub.gid, prev = pub && pub.gid === P.gid ? pub.counts : null;
  pub = P; myHand = P.hand;
  if(fresh){ board = clone(P.board); rack = merge(); bad = []; err = ''; waiting = false; hint = null; deadline = P.left ? Date.now() + P.left * 1000 : 0; }
  if(P.over && counted !== P.gid){ counted = P.gid; P.win.includes(me()) ? (P.win.length > 1 ? T.d++ : T.w++) : T.l++; }
  render();
  // 연출: 1~2장 남으면 외침 + 흔들기, 끝나면 축하
  if(P.over && prev) banner(P.win.includes(me()) ? '🎉 승리! 🎉' : `${P.win.map(name).join('·')} 승리!`, P.win.includes(me()));
  else if(prev){ const i = P.counts.findIndex((c, i) => c <= 2 && c < prev[i]); if(i >= 0) banner(`${name(i)}: ${P.counts[i] === 1 ? '마지막 한 장!' : '타일!'}`); }
}
const live = () => { if(online && myTurn()) send({t:'tledit', board, turn:pub.turnNo}); };

function doDone(){
  if(!myTurn()) return;
  const used = myHand.filter(id => !rack.includes(id)), e = check(pub.board, myHand, pub.opened[me()], board, used, pub.need);
  if(e){ bad = e.bad || []; err = e.msg; render(); return; }
  if(isHost()){ play(G, me(), board, used); broadcast(); }
  else { waiting = true; send({t:'tlplay', board, used, turn:pub.turnNo}); render(); }
}
// 힌트: 차례 시작 상태로 AI(어려움) 수를 찾아 내 패에서 낼 타일을 반짝이게
function doHint(){
  if(!myTurn()) return;
  const mv = aiMove({hands:[myHand], opened:[pub.opened[me()]], board:pub.board, need:pub.need}, 0, 2);
  hint = mv ? new Set(mv.used) : new Set();
  err = mv ? '' : '낼 게 없어요 → 한 장 가져오기';
  render();
}
function banner(txt, win){
  const box = $('#view-tiles .tl-box'), b = document.createElement('div');
  box.querySelectorAll('.tl-ban').forEach(x => x.remove());
  b.className = 'tl-ban' + (win ? ' win' : ''); b.textContent = txt; box.append(b); setTimeout(() => b.remove(), 1900);
  box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
  if(win) for(let k = 0; k < 60; k++){   // 색종이
    const c = document.createElement('i'); c.className = 'tl-cf';
    Object.assign(c.style, {left:Math.random() * 100 + '%', background:COLORS[k % 4] === '#24211d' ? '#f5c518' : COLORS[k % 4], animationDelay:Math.random() * .6 + 's'});
    c.style.setProperty('--dx', (Math.random() - .5) * 200 + 'px'); box.append(c); setTimeout(() => c.remove(), 3200);
  }
}
function revert(){ board = clone(pub.board); rack = merge(); bad = []; err = ''; live(); render(); }
function doDraw(){
  if(!myTurn()) return;
  revert();
  if(isHost()){ draw(G, me()); broadcast(); }
  else { waiting = true; send({t:'tldraw', turn:pub.turnNo}); render(); }
}

// 온라인 메시지
const hostGuard = m => online?.host && G && !G.over && m.from === G.cur && m.turn === G.turnNo;
mhandlers.tlplay = m => { if(!hostGuard(m)) return; const e = play(G, m.from, m.board, m.used); if(e) sendTo(m.from, {t:'tlbad', msg:e.msg, bad:e.bad || []}); else broadcast(); };
mhandlers.tldraw = m => { if(hostGuard(m)){ draw(G, m.from); broadcast(); } };
mhandlers.tlnew = () => { if(online?.host && (!G || G.over)) newGame(); };   // 손님은 판이 끝났을 때만 새 판
mhandlers.tls = m => { if(!online?.host) recv(m); };
mhandlers.tlbad = m => { if(online?.host) return; waiting = false; bad = m.bad || []; err = m.msg; render(); };
// 차례인 사람이 판을 고치는 중이면 다른 사람 화면에 미리 보여줌 (방장이 중계)
mhandlers.tledit = m => {
  if(!pub || pub.over || !okBoard(m.board)) return;
  if(online?.host){ if(!hostGuard(m)) return; send({t:'tledit', board:m.board, turn:m.turn}); }
  if(pub.cur !== me() && m.turn === pub.turnNo){ board = m.board; render(); }
};

/* 그리기 */
function render(){
  if($('#view-tiles').hidden) return;
  const st = $('#tlStatus');
  st.classList.remove('err');
  tally($('#tlTally'), T);
  if(!pub){ setStatus(st, '연결 중…', '방장이 게임을 시작하길 기다리는 중'); $('#tlBoard').innerHTML = $('#tlRack').innerHTML = $('#tlPlayers').innerHTML = ''; return; }
  const m = me(), mine = new Set(myHand.filter(id => !rack.includes(id))), mt = myTurn();
  $('#tlBoard').innerHTML = board.map((s, i) => `<div class="tl-set${bad.includes(i) ? ' bad' : ''}" data-s="${i}">${s.map(id => tile(id, mine.has(id) ? 'mine' : pub.fresh.includes(id) ? 'fresh' : '')).join('')}</div>`).join('')
    + (mt ? '<div class="tl-new">여기에 놓으면 새 세트</div>' : board.length ? '' : '<div class="tl-empty">아직 판이 비어 있어요</div>');
  $('#tlRack').innerHTML = rack.map(id => tile(id, hint?.has(id) ? 'hint' : '')).join('');
  $('#tlDraw').classList.toggle('nudge', !!hint && !hint.size && mt);
  $('#tlPlayers').innerHTML = pub.counts.map((c, i) => `<div class="tl-p${i === pub.cur && !pub.over ? ' on' : ''}"><b>${name(i)}</b><span>${c}장${pub.opened[i] ? '' : ' · 미등록'}</span>${i === pub.cur && deadline && !pub.over ? '<span class="clk" id="tlClock"></span>' : ''}</div>`).join('')
    + `<div class="tl-pool">더미 ${pub.pool}장</div>`;
  tick();
  for(const b of ['#tlHint', '#tlUndo', '#tlDraw', '#tlDone']) $(b).classList.toggle('off', !mt);
  if(pub.over){
    const sc = pub.scores.map((v, i) => `${name(i)} ${v}`).join(' · '), why = pub.scores[pub.win[0]] ? '더미 소진 · ' : '';
    if(pub.win.includes(m)) setStatus(st, pub.win.length > 1 ? '공동 1위' : '승리했습니다', `${why}남은 점수 ${sc}`, null, true);
    else setStatus(st, `${pub.win.map(name).join(', ')} 승리`, `${why}남은 점수 ${sc}`);
  } else if(pub.cur === m){
    // 첫 등록 전이면 지금 낸 세트 합을 보여줌
    const sum = board.reduce((a, s) => a + (s.every(id => mine.has(id)) && setInfo(s) ? setInfo(s).value : 0), 0);
    setStatus(st, '내 차례', err || (waiting ? '방장이 확인하는 중…' : hint?.size ? '반짝이는 타일을 판에 놓아 보세요' : pub.opened[m] ? '세트를 내거나 판을 고친 뒤 완료 · 막히면 💡 힌트' : `첫 등록: 내 타일로만 합 ${pub.need} 이상 (지금 ${sum})`), 'think');
    st.classList.toggle('err', !!err);
  } else setStatus(st, `${name(pub.cur)} 차례`, pub.cur >= pub.humans ? 'AI가 생각 중…' : '기다리는 중… (내 패 정렬은 언제든)', 'think');
}
function tick(){ const el = $('#tlClock'); if(el) el.textContent = Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) + '초'; }
setInterval(() => { if(deadline && !$('#view-tiles').hidden) tick(); }, 250);
addEventListener('resize', render);

/* 끌어다 놓기 (포인터 이벤트) */
// 놓을 위치: 줄바꿈된 흐름에서 포인터보다 뒤에 오는 첫 타일 앞
function insertAt(box, x, y, id){
  if(!box) return 0;
  const ts = [...box.querySelectorAll('.tl-t')].filter(t => +t.dataset.id !== id);
  for(let k = 0; k < ts.length; k++){ const r = ts[k].getBoundingClientRect(); if(y < r.top || y <= r.bottom && x < r.left + r.width / 2) return k; }
  return ts.length;
}
function target(x, y){
  const el = document.elementFromPoint(x, y);
  return el && (el.closest('#tlBoard .tl-set') || el.closest('#tlBoard .tl-new') || el.closest('#tlRack') || el.closest('#tlBoard'));
}
$('#view-tiles').addEventListener('pointerdown', e => {
  const t = e.target.closest('.tl-t'); if(!t || !pub || pub.over || drag) return;
  const id = +t.dataset.id, fromRack = !!t.closest('#tlRack');
  if(!fromRack && !(myTurn() && (myHand.includes(id) || pub.opened[me()]))) return;
  e.preventDefault();
  const r = t.getBoundingClientRect(), g = t.cloneNode(true);
  g.classList.add('tl-ghost'); g.classList.remove('mine', 'fresh');
  Object.assign(g.style, {left:r.left + 'px', top:r.top + 'px', margin:0});
  g.style.setProperty('--w', getComputedStyle(t).getPropertyValue('--w'));
  document.body.append(g); t.classList.add('lift');
  drag = {id, fromRack, g, ox:e.clientX, oy:e.clientY};
});
addEventListener('pointermove', e => {
  if(!drag) return;
  drag.g.style.transform = `translate(${e.clientX - drag.ox}px,${e.clientY - drag.oy}px)`;
  const h = target(e.clientX, e.clientY), hv = h && (h.matches('.tl-set,.tl-new') ? h : null);
  if(hv !== hot){ hot?.classList.remove('hot'); hot = hv; hot?.classList.add('hot'); }
});
function endDrag(e, ok){
  if(!drag) return;
  drag.g.remove(); hot?.classList.remove('hot'); hot = null;
  if(ok) drop(e.clientX, e.clientY);
  drag = null; render();
}
addEventListener('pointerup', e => endDrag(e, true));
addEventListener('pointercancel', e => endDrag(e, false));
function drop(x, y){
  const {id, fromRack} = drag, el = target(x, y); if(!el) return;
  const toRack = el.id === 'tlRack', setEl = el.matches('.tl-set') ? el : null;
  if(toRack ? !fromRack && !(myTurn() && myHand.includes(id)) : !myTurn()) return;
  const at = insertAt(setEl || (toRack ? el : null), x, y, id);
  if(fromRack) rack = rack.filter(v => v !== id); else board = board.map(s => s.filter(v => v !== id));
  if(toRack) rack.splice(at, 0, id);
  else if(setEl){ const s = board[+setEl.dataset.s]; s.splice(at, 0, id); const inf = setInfo(s); if(inf) s.splice(0, s.length, ...inf.order); }
  else board.push([id]);
  board = board.filter(s => s.length); bad = []; err = '';
  if(!(fromRack && toRack)) live();
}

const sortRack = f => { rack.sort((a, b) => f(a) - f(b)); render(); };
$('#tlSort7').onclick = () => sortRack(id => id >= JK ? 999 : num(id) * 4 + col(id));
$('#tlSort1').onclick = () => sortRack(id => id >= JK ? 999 : col(id) * 13 + num(id));
$('#tlHint').onclick = doHint;
$('#tlUndo').onclick = () => { if(myTurn()) revert(); };
$('#tlDraw').onclick = doDraw;
$('#tlDone').onclick = doDone;
$('#tlNew').onclick = newGame;

newGame();
})();
