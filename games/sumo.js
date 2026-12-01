/* ================= 말랑 씨름 ================= */
// 동그란 경기장에서 젤리끼리 몸통 박치기, 떨어지면 탈락 · 마지막 생존자가 라운드 승리. 좌표: 경기장 중심 (0,0), 처음 반지름 1
// 온라인: 방장이 60Hz 물리를 돌리고 상태를 초당 20번 뿌림, 손님은 키 상태만 보냄 (메시지 접두사 su). 온라인은 사람끼리만(AI 없음)
(() => {

// ---------- 시뮬레이션 (DOM 없음 · node 자체 점검에서 이 블록만 떼어 돌림) ----------
const SU_R = .11, SU_ACC = .0011, SU_FR = .955, SU_DASH = .036, SU_CD = 60, SU_HIT = .009, SU_E = .7;
const SU_COUNT = 150, SU_END = 150, SU_SHRINK = 1200;   // 카운트다운 2.5초 · 라운드 끝 2.5초 · 20초 뒤 줄어들기 시작
const SU_COL = ['#d9473b','#2f74d0','#3fae4a','#f2c230','#9b5de5','#f28c28','#f06aa6','#3cc6d8'];
const SU_NAME = ['빨강','파랑','초록','노랑','보라','주황','분홍','하늘'];
// 경기장 반지름: 20초까지 1, 그 뒤 60초에 .25, 약 67초에 0 (끝까지 버티면 다 떨어짐)
const suRadius = t => t < SU_SHRINK ? 1 : Math.max(0, 1 - (t - SU_SHRINK)*.75/2400);

// 새 게임: roster[i] = seat (사람) 또는 -1 (AI)
function suGame(roster, target, lvl){
  const G = {P:roster.map((seat, i) => ({i, seat, wins:0})), target, lvl, round:0, champ:-1, ev:[]};
  suRound(G); return G;
}
// 새 라운드: 원 위에 고르게 서서 가운데를 봄
function suRound(G){
  const n = G.P.length, a0 = Math.PI/2 + G.round*.7;
  G.round++; G.ph = 'count'; G.pt = SU_COUNT; G.t = 0; G.R = 1; G.rw = -1;
  G.P.forEach((p, i) => {
    const a = a0 + i/n*Math.PI*2;
    Object.assign(p, {x:Math.cos(a)*.6, y:Math.sin(a)*.6, vx:0, vy:0, fx:-Math.cos(a), fy:-Math.sin(a), cd:0, dt:0, want:0, fall:0, ln:undefined, ai:null});
  });
}
// 한 스텝. inp[i] = {x, y, n} (n = 지금까지 누른 대시 횟수, 바뀌면 대시)
function suStep(G, inp){
  G.ev = [];
  if(G.ph === 'over') return;
  if(G.ph === 'count'){ if(--G.pt <= 0) G.ph = 'play'; return; }
  if(G.ph === 'end' && --G.pt <= 0){ if(G.champ >= 0) G.ph = 'over'; else suRound(G); return; }
  if(G.ph === 'play'){ G.t++; G.R = suRadius(G.t); }
  const P = G.P;
  for(const p of P){
    if(p.fall){ p.fall++; p.x += p.vx; p.y += p.vy; p.vx *= .97; p.vy *= .97; continue; }
    const k = inp[p.i] || {};
    let ix = k.x || 0, iy = k.y || 0; const l = hyp(ix, iy);
    if(l > 1){ ix /= l; iy /= l; }
    if(l){ p.fx = ix/(l > 1 ? 1 : l); p.fy = iy/(l > 1 ? 1 : l); const m = hyp(p.fx, p.fy); p.fx /= m; p.fy /= m; }
    if(k.n !== undefined && k.n !== p.ln){ if(p.ln !== undefined) p.want = 10; p.ln = k.n; }   // 누른 순간 (잠깐 기다려 줌)
    if(p.cd) p.cd--; if(p.dt) p.dt--;
    if(p.want){ p.want--; if(!p.cd && G.ph === 'play'){ p.vx += p.fx*SU_DASH; p.vy += p.fy*SU_DASH; p.cd = SU_CD; p.dt = 14; p.want = 0; G.ev.push(['d', p.i]); } }
    p.vx += ix*SU_ACC; p.vy += iy*SU_ACC;
    p.vx *= SU_FR; p.vy *= SU_FR; p.x += p.vx; p.y += p.vy;
  }
  // 충돌: 탄성 + 말랑 반동, 대시 중이면 무겁고 상대를 크게 튕김
  for(let i = 0; i < P.length; i++) for(let j = i+1; j < P.length; j++){
    const a = P[i], b = P[j]; if(a.fall || b.fall) continue;
    let dx = b.x - a.x, dy = b.y - a.y, d = hyp(dx, dy);
    if(d >= 2*SU_R) continue;
    if(!d){ dx = 1; dy = 0; d = 1e-6; }
    const nx = dx/d, ny = dy/d, o = (2*SU_R - d)/2;
    a.x -= nx*o; a.y -= ny*o; b.x += nx*o; b.y += ny*o;
    const rel = (b.vx - a.vx)*nx + (b.vy - a.vy)*ny;
    if(rel >= 0) continue;
    const ma = a.dt ? 2 : 1, mb = b.dt ? 2 : 1, J = -(1 + SU_E)*rel/(1/ma + 1/mb) + .006;
    a.vx -= J/ma*nx; a.vy -= J/ma*ny; b.vx += J/mb*nx; b.vy += J/mb*ny;
    let s = -rel;
    if(a.dt){ b.vx += nx*SU_HIT; b.vy += ny*SU_HIT; a.dt = 0; s += SU_HIT; }
    if(b.dt){ a.vx -= nx*SU_HIT; a.vy -= ny*SU_HIT; b.dt = 0; s += SU_HIT; }
    G.ev.push(['h', i, j, Math.round(s*1000), Math.round((a.x + nx*SU_R)*1000), Math.round((a.y + ny*SU_R)*1000)]);
  }
  // 떨어짐: 몸 중심이 가장자리 밖
  for(const p of P) if(!p.fall && hyp(p.x, p.y) > G.R){ p.fall = 1; G.ev.push(['f', p.i]); }
  if(G.ph !== 'play') return;
  const alive = P.filter(p => !p.fall);
  if(alive.length > 1) return;
  const w = alive[0];
  G.rw = w ? w.i : -1; G.ph = 'end'; G.pt = SU_END;
  if(w && ++w.wins >= G.target) G.champ = w.i;
  G.ev.push(['r', G.rw]);
}
// AI: 가장자리 피하기 · 상대 안쪽으로 돌아가 바깥으로 밀기 · 가까우면 박치기
function suBot(G, p){
  const L = G.lvl, b = p.ai || (p.ai = {t:0, k:{x:0, y:0, n:0}});
  if(b.t-- > 0) return b.k;
  b.t = [14, 9, 3][L] + Math.random()*4 | 0;
  const look = [3, 8, 16][L], px = p.x + p.vx*look, py = p.y + p.vy*look, pd = hyp(px, py), R = G.R;
  const foes = G.P.filter(q => q !== p && !q.fall);
  let tx = -px, ty = -py, dash = false;
  if(pd > R - [.12, .26, .3][L] - SU_R || !foes.length){
    // 가장자리 위험: 가운데로 (보통·어려움은 아슬아슬하면 가운데로 대시)
    if(L && !p.cd && pd > R - SU_R*1.6 && Math.random() < [0, .4, .85][L]) dash = true;
  } else {
    // 상대 고르기: 쉬움·보통은 가장 가까운 상대, 어려움은 가장자리에 몰린 상대 우선
    const score = q => hyp(q.x - p.x, q.y - p.y) - (L === 2 ? hyp(q.x, q.y)*.6 : 0);
    const q = foes.reduce((m, f) => score(f) < score(m) ? f : m), qd = hyp(q.x, q.y) || 1;
    const qx = q.x + q.vx*look*.6, qy = q.y + q.vy*look*.6, ox = q.x/qd, oy = q.y/qd;
    const back = [0, .9, 1.6][L]*SU_R;   // 상대보다 가운데 쪽에서 접근
    tx = qx - ox*back - p.x; ty = qy - oy*back - p.y;
    const dq = hyp(qx - p.x, qy - p.y);
    if(dq < SU_R*2.6){ tx = qx - p.x; ty = qy - p.y; }
    if(!p.cd && dq < [.3, .42, .5][L] && Math.random() < [.2, .55, .9][L]){
      const ex = p.x + (qx - p.x)/dq*.45, ey = p.y + (qy - p.y)/dq*.45;   // 빗나가도 안 떨어질 만큼만 (어려움)
      if(L < 2 || hyp(ex, ey) < R - SU_R*.5){ dash = true; tx = qx - p.x; ty = qy - p.y; }
    }
  }
  const l = hyp(tx, ty) || 1, err = (Math.random() - .5)*[1.1, .4, .08][L], sp = [.68, .88, 1][L];
  const a = Math.atan2(ty, tx) + err;
  b.k = {x:Math.cos(a)*sp*Math.min(1, l*8), y:Math.sin(a)*sp*Math.min(1, l*8), n:b.k.n + (dash ? 1 : 0)};
  return b.k;
}
// ---------- 시뮬레이션 끝 ----------

addGame({
  id:'sumo', title:'말랑 씨름', desc:'젤리끼리 몸통 박치기, 동그란 경기장 밖으로 밀어내기', tag:'AI · 친구 최대 8명', keys:true,
  svg:`<svg viewBox="0 0 160 110"><rect width="160" height="110" fill="#5cc3e8"/>
    <g fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.5"><ellipse cx="22" cy="20" rx="10" ry="3"/><ellipse cx="140" cy="94" rx="12" ry="3.5"/><ellipse cx="138" cy="16" rx="7" ry="2"/></g>
    <ellipse cx="80" cy="70" rx="66" ry="30" fill="#b9773e"/><rect x="14" y="58" width="132" height="12" fill="#b9773e"/>
    <ellipse cx="80" cy="58" rx="66" ry="30" fill="#f4e2bf"/><ellipse cx="80" cy="58" rx="56" ry="25" fill="none" stroke="#d9473b" stroke-width="2.5" stroke-dasharray="6 4"/>
    <ellipse cx="56" cy="70" rx="17" ry="5" fill="#000" opacity=".18"/><ellipse cx="103" cy="70" rx="17" ry="5" fill="#000" opacity=".18"/>
    <ellipse cx="57" cy="56" rx="20" ry="16" fill="#d9473b"/><ellipse cx="51" cy="49" rx="7" ry="4" fill="#fff" opacity=".45"/>
    <ellipse cx="104" cy="57" rx="15" ry="19" fill="#2f74d0"/><ellipse cx="99" cy="48" rx="5" ry="4" fill="#fff" opacity=".45"/>
    <circle cx="62" cy="53" r="3.6" fill="#fff"/><circle cx="71" cy="53" r="3.6" fill="#fff"/><circle cx="63.5" cy="53.5" r="1.8" fill="#222"/><circle cx="72.5" cy="53.5" r="1.8" fill="#222"/>
    <path d="M59 47l6 2M74 47l-6 2" stroke="#222" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M95 52l4 3-4 3M107 52l-4 3 4 3" fill="none" stroke="#222" stroke-width="1.8" stroke-linecap="round"/><ellipse cx="101" cy="64" rx="3" ry="3.5" fill="#3a1d10"/>
    <ellipse cx="64" cy="61" rx="3" ry="1.6" fill="#ff9aa6"/><ellipse cx="96" cy="60" rx="2.5" ry="1.4" fill="#ff9aa6"/>
    <path d="M84 40l2 5 5 1-4 3 1 5-4-3-4 3 1-5-4-3 5-1z" fill="#ffd23a" stroke="#fff" stroke-width="1"/>
    <path d="M82 30l1 3M90 31l-2 3M76 33l2 2" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  html:`<div class="board-box" style="position:relative"><canvas id="suCanvas" style="display:block;width:100%;aspect-ratio:4/3;max-height:74vh;border-radius:10px" aria-label="말랑 씨름 경기장"></canvas>
      <div class="again" id="suAgain" hidden><b></b><button class="btn primary">한 판 더!</button></div></div>
    <aside class="side">
      <div class="status" id="suStatus"><div class="who"></div><div class="sub"></div></div>
      <div id="suList" style="display:flex;flex-direction:column;gap:6px"></div>
      <div class="row"><button class="btn primary" id="suNew">다시</button></div>
      <div class="tally" id="suTally"></div>
    </aside>`,
  show:() => { suUpdate(); suStart(); },
  reset:() => suNew(),
  setup:{levels:true, maxPeople:8, seat:i => SU_NAME[i], opts:[
    {id:'count', label:'상대 AI', only:'ai', def:'3', choices:[['1','1명'],['2','2명'],['3','3명'],['4','4명'],['5','5명'],['6','6명'],['7','7명']]},
    {id:'rounds', label:'우승 조건', def:'3', choices:[['1','1라운드'],['3','3라운드'],['5','5라운드']]}]}
});

const sCv = $('#suCanvas'), sctx = sCv.getContext('2d'), TILT = .58;
let G = null, suRemote = [], suN = 0, suSpace = false, suSent = '', suFrame = 0, suCounted = false;
let suLoopOn = false, suLast = 0, suAcc = 0, suRecv = 0, suGap = 50;
const sT = {w:0, l:0, d:0}, fx = {j:[], parts:[], shake:0, last:0, ph:'', msg:null};
const suSeat = () => online ? online.seat : 0;
const suMe = () => G ? G.P.findIndex(p => p.seat === suSeat()) : -1;
const suName = p => p.seat === suSeat() ? '나' : p.seat < 0 ? SU_NAME[p.i] : netNames()[p.seat] || SU_NAME[p.i];

// 새 경기 (방장·혼자). 온라인은 접속한 사람 수만큼만, 혼자면 나 + AI
function suNew(){
  if(online && !online.host){ G = null; suUpdate(); return; }
  const c = CFG.sumo, roster = online ? Array.from({length:online.seats}, (_, s) => s) : [0, ...Array(+c.count).fill(-1)];
  suBegin(roster, +c.rounds, +c.level);
  if(online) send({t:'suc', r:roster, g:+c.rounds});
}
function suBegin(roster, target, lvl){
  G = suGame(roster, target, lvl); suRemote = []; suCounted = false; suSent = '';
  fx.j = G.P.map(() => ({s:0, v:0, a:0, pop:0})); fx.parts = []; fx.msg = null;
  suUpdate();
}
// 내 키: 방향 + 대시 누른 횟수
function suMyIn(){
  const sp = keys.has('Space'); if(sp && !suSpace) suN++; suSpace = sp;
  return {x:(keys.has('ArrowRight') || keys.has('KeyD')) - (keys.has('ArrowLeft') || keys.has('KeyA')),
    y:(keys.has('ArrowDown') || keys.has('KeyS')) - (keys.has('ArrowUp') || keys.has('KeyW')), n:suN};
}

function suTick(){
  if(!G) return;
  const k = suMyIn();
  if(online && !online.host){ const j = JSON.stringify(k); if(j !== suSent){ suSent = j; send({t:'sui', k:[k.x, k.y, k.n]}); } return; }
  const was = G.ph;
  suStep(G, G.P.map(p => p.seat < 0 ? suBot(G, p) : p.seat === suSeat() ? k : suRemote[p.seat]));
  suEvents(G.ev);
  if(online){
    fx.buf = (fx.buf || []).concat(G.ev);
    if(suFrame++ % 3 === 0 || G.ph !== was){
      const q = v => Math.round(v*1000);
      send({t:'sus', p:G.P.map(p => [q(p.x), q(p.y), q(p.vx), q(p.vy), p.fall, p.cd, p.dt ? 1 : 0, p.wins]),
        s:[G.ph, G.pt, G.t, q(G.R), G.rw, G.champ, G.round], e:fx.buf});
      fx.buf = [];
    }
  }
  if(G.ph !== was) suPhase();
}
mhandlers.sui = m => { if(online?.host && Array.isArray(m.k)) suRemote[m.from] = {x:clamp(+m.k[0] || 0, -1, 1), y:clamp(+m.k[1] || 0, -1, 1), n:+m.k[2] || 0}; };
mhandlers.suc = m => { if(!online?.host) suBegin(m.r, m.g, 1); };
mhandlers.sun = () => { if(online?.host && (!G || G.ph === 'over')) suNew(); };
mhandlers.sus = m => {
  if(online?.host || !G) return;
  const now = performance.now(); suGap = clamp(now - suRecv, 30, 300); suRecv = now;
  m.p.forEach((a, i) => {
    const p = G.P[i]; if(!p) return;
    const [x, y, vx, vy, fall, cd, dt, wins] = a;
    const snap = p.rx === undefined || fall < p.fall || hyp(x/1000 - p.rx, y/1000 - p.ry) > .3;   // 새 라운드 등 순간이동은 바로
    p.ox = snap ? x/1000 : p.rx; p.oy = snap ? y/1000 : p.ry;   // 보간 시작점 = 지금 그려진 곳
    Object.assign(p, {x:x/1000, y:y/1000, sx:x/1000, sy:y/1000, vx:vx/1000, vy:vy/1000, fall, cd, dt, wins});
  });
  const was = G.ph;
  [G.ph, G.pt, G.t, G.R, G.rw, G.champ, G.round] = m.s; G.R /= 1000;
  suEvents(m.e);
  if(G.ph !== was) suPhase();
};
$('#suNew').onclick = () => { if(online && !online.host) send({t:'sun'}); else suNew(); };
$('#suAgain button').onclick = () => $('#suNew').click();

// 상태가 바뀔 때: 라운드 시작 연출 · 우승 집계
function suPhase(){
  if(G.ph === 'count') fx.j.forEach(j => Object.assign(j, {s:0, v:0, pop:0}));
  if(G.ph === 'play') fx.msg = {a:'밀어!', col:'#ffd23a', t:performance.now()};
  if(G.ph === 'over' && !suCounted){ suCounted = true; const me = suMe(); G.champ === me ? sT.w++ : sT.l++; }
  suUpdate();
}
// 사건 → 말랑 출렁·별·흔들림 (방장은 시뮬에서, 손님은 받은 걸로)
function suEvents(evs){
  for(const e of evs || []){
    if(e[0] === 'h'){
      const s = e[3]/1000, a = G.P[e[1]], b = G.P[e[2]], ang = Math.atan2(b.y - a.y, b.x - a.x);
      for(const i of [e[1], e[2]]){ const j = fx.j[i]; j.v += Math.min(.5, s*9); j.a = ang; }
      const n = Math.min(14, 3 + s*200 | 0);
      for(let k = 0; k < n; k++){ const t = Math.random()*7, v = .004 + Math.random()*s*.6;
        fx.parts.push({x:e[4]/1000, y:e[5]/1000, z:.12, vx:Math.cos(t)*v, vy:Math.sin(t)*v, vz:.01 + Math.random()*.02, life:40, star:k % 2 === 0, col:k % 3 ? '#ffd23a' : '#fff'}); }
      if(s > .04) fx.shake = Math.max(fx.shake, Math.min(14, s*160));
    } else if(e[0] === 'f') fx.shake = Math.max(fx.shake, 6);
    else if(e[0] === 'd'){ const p = G.P[e[1]]; for(let k = 0; k < 5; k++) fx.parts.push({x:p.x, y:p.y, z:.02, vx:-p.vx*.2 + (Math.random() - .5)*.01, vy:-p.vy*.2 + (Math.random() - .5)*.01, vz:.006, life:22, puff:1, col:'#fff'}); }
    else if(e[0] === 'r') fx.msg = null;
  }
}

function suUpdate(){
  const st = $('#suStatus'); tally($('#suTally'), sT);
  if(!G){ $('#suList').innerHTML = ''; againShow('#suAgain', false); return setStatus(st, '방장을 기다리는 중…', '방장이 시작하면 같이 시작해요'); }
  const me = suMe(), mp = G.P[me];
  $('#suList').innerHTML = G.P.map(p => `<div style="display:flex;align-items:center;gap:8px;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:6px 10px${p.i === me ? ';border-color:var(--accent)' : ''}">
    <span class="dot" style="background:${SU_COL[p.i]}"></span><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(suName(p))}</span>
    <span style="letter-spacing:2px;color:var(--accent)">${'★'.repeat(p.wins)}<span style="color:var(--line)">${'★'.repeat(Math.max(0, G.target - p.wins))}</span></span></div>`).join('');
  const over = G.ph === 'over', won = over && G.champ === me;
  againShow('#suAgain', over, won ? '우승!' : `${suName(G.P[G.champ] || G.P[0])} 우승`);
  if(over) setStatus(st, won ? '우승했습니다!' : `${suName(G.P[G.champ])} 우승`, '다시를 눌러 한 판 더!', 'su', won);
  else setStatus(st, `나는 ${SU_NAME[me]} · 라운드 ${G.round}`, `${G.target}라운드 먼저 이기면 우승 · 20초 뒤 경기장이 줄어요`, 'su');
  const d = st.querySelector('.dot'); if(d) d.style.background = SU_COL[over ? G.champ : me] || '';
}

// 루프: 화면이 보일 때만 60Hz 고정 스텝 + rAF 그리기
function suLoop(t){
  if($('#view-sumo').hidden){ suLoopOn = false; return; }
  suAcc += Math.min(100, t - (suLast || t)); suLast = t;
  while(suAcc >= STEP_MS){ suAcc -= STEP_MS; suTick(); }
  suDraw(); requestAnimationFrame(suLoop);
}
function suStart(){ if(!suLoopOn){ suLoopOn = true; suLast = 0; suAcc = 0; requestAnimationFrame(suLoop); } }

function suStar(c, x, y, r){ c.beginPath(); for(let k = 0; k < 10; k++){ const a = -Math.PI/2 + k*Math.PI/5, rr = k % 2 ? r*.45 : r; c.lineTo(x + Math.cos(a)*rr, y + Math.sin(a)*rr); } c.closePath(); c.fill(); }
function suDraw(){
  if(sCv.offsetParent === null) return;
  const [W, H] = fitRect(sCv, sctx), c = sctx, font = cssVar('--f-body'), now = performance.now();
  const dt = Math.min(50, now - (fx.last || now)), steps = dt/16.7; fx.last = now;
  const S = Math.min(W/2.5, H/1.75), CX = W/2, CY = H*.5, TH = S*.13;
  const X = x => CX + x*S, Y = y => CY + y*S*TILT;
  const txt = (s, x, y, size, fill) => { c.font = `900 ${size}px ${font}`; c.lineJoin = 'round'; c.lineWidth = size*.16; c.strokeStyle = 'rgba(0,0,0,.6)'; c.strokeText(s, x, y); c.fillStyle = fill; c.fillText(s, x, y); };
  c.save();
  if(fx.shake > .3){ c.translate((Math.random() - .5)*fx.shake, (Math.random() - .5)*fx.shake); fx.shake *= Math.pow(.85, steps); }
  // 물 · 물결
  let g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#4fb6e0'); g.addColorStop(1, '#2a7fb8');
  c.fillStyle = g; c.fillRect(-20, -20, W + 40, H + 40);
  c.strokeStyle = 'rgba(255,255,255,.25)'; c.lineWidth = 2;
  for(let k = 0; k < 9; k++){ const u = (now/2600 + k*.37) % 1, x = ((k*173) % 97)/97*W, y = ((k*71) % 89)/89*H;
    c.globalAlpha = 1 - u; c.beginPath(); c.ellipse(x, y, 10 + u*40, (10 + u*40)*TILT*.5, 0, 0, 7); c.stroke(); }
  c.globalAlpha = 1;
  if(!G){ c.textAlign = 'center'; c.textBaseline = 'middle'; txt('방장을 기다리는 중…', W/2, H/2, Math.round(H*.06), '#fff'); c.restore(); return; }
  const guest = online && !online.host, me = suMe();
  // 손님: 받은 위치 사이를 부드럽게 (도착 간격만큼)
  for(const p of G.P){
    if(guest && p.sx !== undefined){ const u = clamp((now - suRecv)/suGap, 0, 1.3); p.rx = p.ox + (p.sx - p.ox)*u; p.ry = p.oy + (p.sy - p.oy)*u; }
    else { p.rx = p.x; p.ry = p.y; }
  }
  const R = Math.max(0, G.R), warn = G.ph === 'play' && G.t > SU_SHRINK - 150 && G.t < SU_SHRINK;
  // 원래 경기장 자리 (줄어든 뒤 흐릿하게)
  if(R < 1){ c.setLineDash([6, 8]); c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 2; c.beginPath(); c.ellipse(CX, CY, S, S*TILT, 0, 0, 7); c.stroke(); c.setLineDash([]); }
  const fallen = (front) => { for(const p of G.P) if(p.fall && (p.ry >= 0) === front) suJelly(c, p, X, Y, S, now, me); };
  fallen(false);
  // 경기장 (옆면 + 윗면 + 씨름판 줄)
  if(R > .005){
    c.fillStyle = '#a8662f'; c.beginPath(); c.ellipse(CX, CY + TH, R*S, R*S*TILT, 0, 0, Math.PI); c.lineTo(CX - R*S, CY); c.ellipse(CX, CY, R*S, R*S*TILT, 0, Math.PI, 0, true); c.closePath(); c.fill();
    g = c.createRadialGradient(CX - R*S*.3, CY - R*S*TILT*.4, 0, CX, CY, R*S); g.addColorStop(0, '#fbeed2'); g.addColorStop(1, '#e8cf9e');
    c.fillStyle = g; c.beginPath(); c.ellipse(CX, CY, R*S, R*S*TILT, 0, 0, 7); c.fill();
    const blink = warn && Math.floor(now/180) % 2;
    c.strokeStyle = blink ? '#fff' : '#d9473b'; c.lineWidth = Math.max(2, S*.022); c.beginPath(); c.ellipse(CX, CY, Math.max(0, R*S - S*.035), Math.max(0, (R*S - S*.035)*TILT), 0, 0, 7); c.stroke();
    c.strokeStyle = 'rgba(160,100,50,.35)'; c.lineWidth = 3; c.beginPath(); c.moveTo(CX - S*.12, CY); c.lineTo(CX - S*.05, CY); c.moveTo(CX + S*.05, CY); c.lineTo(CX + S*.12, CY); c.stroke();
  }
  // 살아 있는 젤리: 그림자 → 몸 (앞쪽이 나중)
  const alive = G.P.filter(p => !p.fall).sort((a, b) => a.ry - b.ry);
  for(const p of alive){ c.fillStyle = 'rgba(60,30,0,.28)'; c.beginPath(); c.ellipse(X(p.rx), Y(p.ry), SU_R*S*1.05, SU_R*S*TILT*1.05, 0, 0, 7); c.fill(); }
  if(me >= 0 && !G.P[me].fall && G.ph !== 'over'){   // 내 대시 충전 고리
    const p = G.P[me], u = 1 - p.cd/SU_CD;
    c.strokeStyle = u >= 1 ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.4)'; c.lineWidth = 3;
    c.beginPath(); c.ellipse(X(p.rx), Y(p.ry), SU_R*S*1.35, SU_R*S*TILT*1.35, 0, -Math.PI/2, -Math.PI/2 + u*Math.PI*2); c.stroke();
  }
  for(const p of alive) suJelly(c, p, X, Y, S, now, me);
  fallen(true);
  // 파티클 (별·먼지)
  for(const q of fx.parts){
    q.x += q.vx*steps; q.y += q.vy*steps; q.z += q.vz*steps; q.vz -= .0012*steps; q.life -= steps;
    const x = X(q.x), y = Y(q.y) - q.z*S; c.globalAlpha = clamp(q.life/20, 0, 1); c.fillStyle = q.col;
    if(q.star) suStar(c, x, y, S*.03); else if(q.puff){ c.beginPath(); c.arc(x, y, S*.025*(1.5 - q.life/22), 0, 7); c.fill(); } else { c.beginPath(); c.arc(x, y, S*.012, 0, 7); c.fill(); }
  }
  c.globalAlpha = 1; fx.parts = fx.parts.filter(q => q.life > 0);
  // 글씨: 라운드 · 카운트다운 · 줄어듦 경고 · 승자
  c.textAlign = 'center'; c.textBaseline = 'middle';
  txt(`라운드 ${G.round}`, W/2, H*.06, Math.round(H*.045), '#fff');
  if(G.ph === 'count'){ const n = Math.ceil(G.pt/(SU_COUNT/3)), u = 1 - (G.pt % (SU_COUNT/3))/(SU_COUNT/3); txt(n, W/2, CY - S*.06, Math.round(H*(.2 - u*.06)), '#fff');
    if(G.round === 1 && me >= 0) txt('방향키로 밀고 Space로 박치기!', W/2, H*.9, Math.round(H*.045), '#ffd23a'); }
  if(fx.msg && G.ph === 'play'){ const u = (now - fx.msg.t)/700; if(u > 1) fx.msg = null; else { c.globalAlpha = 1 - u*u; txt(fx.msg.a, W/2, CY - S*.06, Math.round(H*(.13 + u*.05)), fx.msg.col); c.globalAlpha = 1; } }
  if(warn && Math.floor(now/250) % 2) txt('경기장이 줄어들어요!', W/2, H*.92, Math.round(H*.05), '#ff6b5a');
  if(G.ph === 'play' && G.t >= SU_SHRINK && G.t < SU_SHRINK + 90) txt('줄어든다!', W/2, H*.92, Math.round(H*.05), '#ff6b5a');
  if(G.ph === 'end'){ const w = G.P[G.rw], pop = 1 + .05*Math.sin(now/90);
    txt(w ? `${SU_NAME[w.i]}${w.i === me ? ' (나)' : ''} 승리!` : '무승부!', W/2, H*.24, Math.round(H*.1*pop), w ? SU_COL[w.i] : '#fff'); }
  c.restore();
}
// 젤리 하나: 출렁(스프링) · 대시 땐 길쭉 · 떨어지면 작아지며 퐁
function suJelly(c, p, X, Y, S, now, me){
  const j = fx.j[p.i];
  j.v += -j.s*.22; j.v *= .82; j.s += j.v;   // 출렁 스프링 (그릴 때마다)
  let sc = 1, drop = 0;
  if(p.fall){ const f = p.fall; sc = Math.max(0, 1 - f/34); drop = f*f*.00025;
    if(f >= 30 && !j.pop){ j.pop = 1; for(let k = 0; k < 10; k++){ const a = k/10*7; fx.parts.push({x:p.rx, y:p.ry, z:-drop, vx:Math.cos(a)*.008, vy:Math.sin(a)*.008, vz:.012, life:26, col:SU_COL[p.i]}); } fx.parts.push({x:p.rx, y:p.ry, z:-drop + .1, vx:0, vy:0, vz:.004, life:30, col:'#fff', star:1}); }
    if(sc <= 0) return;
  }
  const r = SU_R*S*sc, x = X(p.rx), y = Y(p.ry) + drop*S, by = y - r*.78;
  let ang = j.a, st = -clamp(j.s, -.35, .4);
  if(p.dt){ ang = Math.atan2(p.vy, p.vx); st = .22; }
  const sa = Math.atan2(Math.sin(ang)*TILT, Math.cos(ang)), breathe = 1 + .03*Math.sin(now/260 + p.i*1.7);
  c.save(); c.globalAlpha = p.fall ? Math.max(0, sc*1.2) : 1;
  if(p.dt){ for(let k = 3; k >= 1; k--){ c.globalAlpha = .12*(4 - k); c.fillStyle = SU_COL[p.i]; c.beginPath(); c.arc(x - p.vx*S*k*2.2, by - p.vy*S*TILT*k*2.2, r, 0, 7); c.fill(); } c.globalAlpha = 1; }
  // 몸통
  c.translate(x, by); c.rotate(sa); c.scale(1 + st, (1 - st*.7)); c.rotate(-sa); c.scale(1, breathe);
  c.beginPath(); c.ellipse(0, 0, r*1.05, r*.95, 0, 0, 7); c.fillStyle = SU_COL[p.i]; c.fill();
  let g = c.createRadialGradient(-r*.35, -r*.4, r*.05, 0, 0, r*1.05); g.addColorStop(0, 'rgba(255,255,255,.6)'); g.addColorStop(.45, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,.22)');
  c.fillStyle = g; c.fill();
  c.beginPath(); c.ellipse(-r*.38, -r*.48, r*.22, r*.12, -.5, 0, 7); c.fillStyle = 'rgba(255,255,255,.7)'; c.fill();
  // 눈: 가는 방향을 봄 · 대시 땐 > < · 떨어지면 X
  const lx = p.vx, ly = p.vy*TILT, ll = hyp(lx, ly) || 1, ox = lx/ll*r*.12*(ll > .002), oy = ly/ll*r*.1*(ll > .002);
  c.lineCap = 'round'; c.strokeStyle = '#1b1b1b'; c.lineWidth = Math.max(1.5, r*.09);
  for(const f of [-1, 1]){
    const ex = f*r*.32 + ox*.8, ey = -r*.12 + oy*.6;
    if(p.fall){ c.beginPath(); c.moveTo(ex - r*.1, ey - r*.1); c.lineTo(ex + r*.1, ey + r*.1); c.moveTo(ex + r*.1, ey - r*.1); c.lineTo(ex - r*.1, ey + r*.1); c.stroke(); }
    else if(p.dt){ c.beginPath(); c.moveTo(ex - f*r*.1, ey - r*.1); c.lineTo(ex + f*r*.08, ey); c.lineTo(ex - f*r*.1, ey + r*.1); c.stroke(); }
    else { c.beginPath(); c.arc(ex, ey, r*.19, 0, 7); c.fillStyle = '#fff'; c.fill(); c.beginPath(); c.arc(ex + ox, ey + oy, r*.1, 0, 7); c.fillStyle = '#1b1b1b'; c.fill();
      c.beginPath(); c.arc(ex + ox - r*.03, ey + oy - r*.04, r*.03, 0, 7); c.fillStyle = '#fff'; c.fill(); }
    c.beginPath(); c.ellipse(f*r*.56, r*.14, r*.13, r*.07, 0, 0, 7); c.fillStyle = 'rgba(255,140,160,.7)'; c.fill();
  }
  // 입: 맞으면 동그랗게
  c.beginPath();
  if(p.fall || j.s > .12){ c.ellipse(ox*.5, r*.2, r*.08, r*.11, 0, 0, 7); c.fillStyle = '#3a1d10'; c.fill(); }
  else { c.arc(ox*.5, r*.1, r*.12, .3, Math.PI - .3); c.strokeStyle = '#3a1d10'; c.lineWidth = Math.max(1.2, r*.06); c.stroke(); }
  c.restore();
  // 라운드·우승 왕관 / 내 표시
  const crown = (G.ph === 'end' && G.rw === p.i) || (G.ph === 'over' && G.champ === p.i);
  if(crown && !p.fall){ const cy = by - r*1.35 + Math.sin(now/150)*2; c.fillStyle = '#ffd23a'; c.strokeStyle = '#8a5a00'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(x - r*.45, cy + r*.2); c.lineTo(x - r*.5, cy - r*.2); c.lineTo(x - r*.22, cy); c.lineTo(x, cy - r*.3); c.lineTo(x + r*.22, cy); c.lineTo(x + r*.5, cy - r*.2); c.lineTo(x + r*.45, cy + r*.2); c.closePath(); c.fill(); c.stroke(); }
  else if(p.i === me && !p.fall){ const ty = by - r*1.25; c.fillStyle = '#fff'; c.strokeStyle = SU_COL[p.i]; c.lineWidth = 2;
    c.beginPath(); c.moveTo(x, ty + r*.2); c.lineTo(x - r*.22, ty - r*.12); c.lineTo(x + r*.22, ty - r*.12); c.closePath(); c.fill(); c.stroke(); }
}
addEventListener('resize', () => { if(!$('#view-sumo').hidden) suDraw(); });
suNew();
})();
