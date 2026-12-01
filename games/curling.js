// 컬링: 위에서 내려다본 얼음판. 끌어당겨 던지고, 미끄러지는 동안 Space/꾹 눌러 스위핑. 빨강 vs 파랑, 엔드당 팀별 4개
// ponytail: 온라인은 방장이 물리를 돌리고 돌 위치를 초당 12번 보냄(손님은 보간해서 그림). 손님 화면은 0.1~0.3초 늦을 수 있음
(() => {
// [core] 규칙·물리 (DOM 없음 — node 자체 점검은 이 블록만 떼어 씀). 단위 m, 위쪽(+y)으로 던짐
const R = .145, HR = 1.83, HY = 28, HOG = HY - 6.4, BACK = HY + HR, HW = 2.2;
const A = 1.6, CURL = .7, SW_A = .85, SW_C = .5, E = .92, SUB = 2, H = 1/120, PER = 4, DMIN = 14, DMAX = 42;
const speedOf = d => Math.sqrt(2*A*d);
const cuTurn = G => G.n % 2 ? 3 - G.first : G.first;
const cuLeft = (G, t) => PER - (t === G.first ? Math.ceil(G.n/2) : Math.floor(G.n/2));
function cuInit(ends, first){ return {ends, end:1, first, n:0, stones:[], score:[[], [], []], phase:'aim', wait:0, res:null, winner:0, by:0, ev:[]}; }
// 던지기: ang = 정면(+y)에서 오른쪽으로 기운 각(rad), d = 마찰만으로 갈 거리(m), spin +1 = 오른쪽으로 휨
function cuThrow(G, ang, d, spin){
  const v = speedOf(Math.max(DMIN, Math.min(DMAX, d)));
  G.stones.push({x:0, y:0, vx:Math.sin(ang)*v, vy:Math.cos(ang)*v, t:cuTurn(G), spin, r:0});
  G.n++; G.phase = 'run'; G.wait = 0;
}
// 60Hz 한 프레임 물리. sweep이면 마찰·휨 줄어듦. 움직이는 돌 있으면 true
function cuPhys(S, sweep, ev){
  for(let k=0; k<SUB; k++){
    for(const s of S){
      if(s.out || !(s.vx || s.vy)) continue;
      const v = Math.hypot(s.vx, s.vy), nv = v - A*(sweep ? SW_A : 1)*H;
      if(nv <= 0){ s.vx = s.vy = 0; s.spin = 0; continue; }   // 멈춘 돌은 회전도 끝 (맞아서 밀려도 곧게 감)
      const ux = s.vx/v, uy = s.vy/v, lat = s.spin*CURL/(v + 1)*(sweep ? SW_C : 1)*H;   // 느려질수록 많이 휨
      const vx = ux*nv + uy*lat, vy = uy*nv - ux*lat, f = nv/Math.hypot(vx, vy);
      s.vx = vx*f; s.vy = vy*f; s.x += s.vx*H; s.y += s.vy*H; s.r += s.spin*nv*H*.8;
      if(Math.abs(s.x) + R > HW || s.y - R > BACK){ s.out = true; ev && ev.push({k:'out', x:s.x, y:s.y}); }
    }
    // 돌끼리 충돌: 같은 무게 탄성 충돌 (반발 E)
    for(let i=0; i<S.length; i++) for(let j=i+1; j<S.length; j++){
      const a = S[i], b = S[j]; if(a.out || b.out) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d2 = dx*dx + dy*dy;
      if(d2 >= 4*R*R || d2 === 0) continue;
      const d = Math.sqrt(d2), nx = dx/d, ny = dy/d, rel = (a.vx - b.vx)*nx + (a.vy - b.vy)*ny, o = (2*R - d)/2;
      a.x -= nx*o; a.y -= ny*o; b.x += nx*o; b.y += ny*o;
      if(rel <= 0) continue;
      const jj = (1 + E)/2*rel;
      a.vx -= jj*nx; a.vy -= jj*ny; b.vx += jj*nx; b.vy += jj*ny;
      ev && ev.push({k:'hit', x:(a.x + b.x)/2, y:(a.y + b.y)/2, p:rel});
    }
  }
  return S.some(s => !s.out && (s.vx || s.vy));
}
// 멈춘 뒤 정리: 판 밖·먼 호그라인 못 넘은 돌 빼기
function cuSettle(S, ev){
  for(const s of S) if(!s.out && s.y < HOG){ s.out = true; ev && ev.push({k:'short', x:s.x, y:s.y}); }
  return S.filter(s => !s.out);
}
const bd = s => Math.hypot(s.x, s.y - HY);
// 점수: 버튼에 가장 가까운 팀이, 상대 최근접 돌보다 가까운 자기 돌 수만큼
function cuScore(S){
  const ins = S.filter(s => !s.out && bd(s) - R <= HR).sort((a, b) => bd(a) - bd(b));
  if(!ins.length) return {t:0, p:0};
  const t = ins[0].t, foe = ins.find(s => s.t !== t), lim = foe ? bd(foe) : Infinity;
  return {t, p:ins.filter(s => s.t === t && bd(s) < lim).length};
}
// 60Hz 한 스텝 (진행: aim → run → rest → (8개 다 던지면) end → 다음 엔드 / over)
function cuStep(G, sweep){
  if(G.phase === 'run'){ if(!cuPhys(G.stones, sweep, G.ev)){ G.stones = cuSettle(G.stones, G.ev); G.phase = 'rest'; G.wait = 0; } }
  else if(G.phase === 'rest'){
    if(++G.wait < 40) return;
    if(G.n < PER*2){ G.phase = 'aim'; return; }
    G.res = cuScore(G.stones);
    for(const t of [1, 2]) G.score[t][G.end-1] = G.res.t === t ? G.res.p : 0;
    G.phase = 'end'; G.wait = 0; G.ev.push({k:'end', t:G.res.t, p:G.res.p});
  } else if(G.phase === 'end'){
    if(++G.wait < 170) return;
    if(G.end >= G.ends){
      const a = cuTotal(G, 1), b = cuTotal(G, 2);
      if(a !== b || G.end >= G.ends + 2){ G.phase = 'over'; G.winner = a > b ? 1 : b > a ? 2 : 0; return; }   // 동점이면 연장 엔드 (최대 2번)
    }
    if(G.res.t) G.first = G.res.t;   // 점수 낸 팀이 다음 엔드 먼저 (상대가 마지막 돌)
    G.end++; G.n = 0; G.stones = []; G.res = null; G.phase = 'aim';
  }
}
const cuTotal = (G, t) => G.score[t].reduce((a, b) => a + (b || 0), 0);

// 돌 하나만 굴려 보기 (예상 경로·AI 조준). untilY 넘으면 멈춤, pts에 경로 점
function cuPath(ang, d, spin, untilY = Infinity, pts){
  const s = {x:0, y:0, vx:Math.sin(ang)*speedOf(d), vy:Math.cos(ang)*speedOf(d), t:0, spin, r:0}, S = [s];
  for(let n=0; n<2000 && s.y < untilY; n++){ if(pts && n % 4 === 0) pts.push(s.x, s.y); if(!cuPhys(S, false)) break; }
  if(pts) pts.push(s.x, s.y);
  return s;
}
// 이 샷을 던지면 판이 어떻게 되나 (스위핑 없이)
function cuSim(S0, ang, d, spin, t){
  const v = speedOf(d), S = S0.map(s => ({...s, vx:0, vy:0, spin:0}));
  S.push({x:0, y:0, vx:Math.sin(ang)*v, vy:Math.cos(ang)*v, t, spin, r:0});
  for(let n=0; n<2000 && cuPhys(S, false); n++);
  return cuSettle(S);
}
function cuEval(S, t){
  const r = cuScore(S); let v = (r.t === t ? r.p : -r.p)*10;
  for(const s of S){ const d = bd(s); if(d < HR + R) v += (s.t === t ? 1 : -1)*(HR + R - d); }
  return v;
}
// 목표 지점에 멈추게 / 목표 돌을 맞히게 각도·거리 맞추기 (몇 번 고쳐 쏴 보기)
function cuAimDraw(tx, ty, spin){
  let a = Math.atan2(tx, ty), d = Math.hypot(tx, ty);
  for(let i=0; i<5; i++){ const p = cuPath(a, d, spin); a += (tx - p.x)/ty; d += ty - p.y; }
  return {a, d, spin};
}
function cuAimHit(tx, ty, extra, spin){
  let a = Math.atan2(tx, ty); const d = ty + extra;
  for(let i=0; i<4; i++){ const p = cuPath(a, d, spin, ty); a += (tx - p.x)/ty; }
  return {a, d, spin};
}
// AI: 드로우(하우스 곳곳) + 테이크아웃(상대 돌마다) 후보를 다 시뮬레이션해서 제일 좋은 것. 쉬움은 가끔 대충 고르고 오차 큼
// 후보 하나 볼 때마다 yield → 화면에선 여러 프레임에 나눠 계산. 드로우 조준은 판과 상관없어 한 번만 계산해 둠
let DRAWS = null;
function* cuAIGen(G, lvl, rand){
  const t = cuTurn(G);
  if(!DRAWS){ DRAWS = []; for(const spin of [-1, 1]) for(const x of [-1, -.5, 0, .5, 1]) for(const dy of [-1, -.4, .2]) DRAWS.push(cuAimDraw(x, HY + dy, spin)); }
  const C = DRAWS.map(c => ({...c}));
  for(const spin of [-1, 1]) for(const s of G.stones) if(s.t !== t && s.y > HOG) for(const ex of [4, 12]) C.push(cuAimHit(s.x, s.y, ex, spin));
  for(const c of C){ c.v = cuEval(cuSim(G.stones, c.a, c.d, c.spin, t), t); yield; }
  C.sort((a, b) => b.v - a.v);
  const pick = lvl === 0 && rand() < .5 ? C[Math.floor(rand()*Math.min(6, C.length))] : C[0];
  const [ea, ed] = [[.022, 2.6], [.009, 1], [.0035, .35]][lvl];
  return {a:pick.a + (rand()*2 - 1)*ea, d:Math.max(DMIN, Math.min(DMAX, pick.d + (rand()*2 - 1)*ed)), spin:pick.spin};
}
function cuAI(...args){ const g = cuAIGen(...args); let r; while(!(r = g.next()).done); return r.value; }
// [/core]

if(typeof document === 'undefined') return;

/* ---------- 화면 ---------- */
const SVG = `<svg viewBox="0 0 160 110"><rect width="160" height="110" fill="#dcecf7"/>
  <g opacity=".5" fill="#fff"><circle cx="20" cy="18" r="1.5"/><circle cx="140" cy="90" r="1.5"/><circle cx="30" cy="95" r="1.2"/><circle cx="145" cy="20" r="1.2"/></g>
  <line x1="0" y1="62" x2="160" y2="62" stroke="#9fb7c9" stroke-width="1.5"/>
  <circle cx="80" cy="62" r="40" fill="#5f9fd8"/><circle cx="80" cy="62" r="29" fill="#fff"/><circle cx="80" cy="62" r="18" fill="#e46b5f"/><circle cx="80" cy="62" r="7" fill="#fff"/>
  <g transform="translate(66 52)"><circle r="11" fill="#7d838c"/><circle r="11" fill="none" stroke="#4c5158" stroke-width="2"/><circle r="7" fill="#d9473b"/><rect x="-6" y="-2" width="12" height="4" rx="2" fill="#2b2f36"/><circle cx="-3" cy="-4" r="2" fill="#fff" opacity=".5"/></g>
  <g transform="translate(103 78) rotate(25)"><circle r="11" fill="#7d838c"/><circle r="11" fill="none" stroke="#4c5158" stroke-width="2"/><circle r="7" fill="#2f74d0"/><rect x="-6" y="-2" width="12" height="4" rx="2" fill="#2b2f36"/><circle cx="-3" cy="-4" r="2" fill="#fff" opacity=".5"/></g>
  <path d="M126 104 Q124 88 104 90" stroke="#2f74d0" stroke-width="2" stroke-dasharray="3 4" fill="none"/>
  <g transform="translate(30 30) rotate(-30)"><rect x="-2" y="-16" width="4" height="22" rx="2" fill="#a0703c"/><rect x="-8" y="6" width="16" height="6" rx="3" fill="#f2c230"/></g>
  <path d="M90 22 l3 -6 l3 6 l-3 6z M120 40 l2 -4 l2 4 l-2 4z" fill="#fff"/></svg>`;
addGame({
  id:'curling', title:'컬링', desc:'끌어당겨 던지고, 꾹 눌러 스위핑! 하우스 한가운데를 차지해요', tag:'AI · 친구 2~4명', svg:SVG, keys:true,
  html:`<style>#view-curling .cu-tb{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;font-size:14px}
    #view-curling .cu-tb td,#view-curling .cu-tb th{border:1px solid var(--line);padding:5px 4px;text-align:center}
    #view-curling .cu-tb th{color:var(--muted);font-size:12px;font-weight:600} #view-curling .cu-tb .now{background:var(--line)}
    #view-curling .cu-left{display:flex;justify-content:space-between;font-size:13px;color:var(--muted)} #view-curling .cu-left i{font-style:normal;letter-spacing:2px}</style>
    <div class="board-box"><canvas class="board court" id="cuCv" style="aspect-ratio:1;cursor:grab;touch-action:none" aria-label="컬링 얼음판"></canvas></div>
    <aside class="side">
      <div class="score" id="cuScore"></div>
      <table class="cu-tb" id="cuTb"></table>
      <div class="cu-left" id="cuLeft"></div>
      <div class="status" id="cuStatus"><div class="who"></div><div class="sub"></div></div>
      <div class="group"><span class="label">회전 (Q · E)</span>
        <div class="seg" id="cuSpin"><button data-v="-1">↺ 왼쪽으로 휨</button><button data-v="1" aria-pressed="true">오른쪽으로 휨 ↻</button></div></div>
      <div class="row"><button class="btn primary" id="cuNew">다시</button></div>
      <div class="tally" id="cuTally"></div>
    </aside>`,
  show:() => { draw(); startLoop(); },
  reset:() => reset(),
  setup:{levels:true, maxPeople:4, seat:i => i % 2 ? '파랑 팀' : '빨강 팀',
    opts:[{id:'ends', label:'엔드 수', choices:[['1','1엔드'],['3','3엔드'],['5','5엔드']], def:'3'}],
    start:() => reset()},
});

const cv = $('#cuCv'), ctx = cv.getContext('2d');
const T = {w:0, l:0, d:0};
const level = () => +CFG.curling.level;
const spinSeg = seg($('#cuSpin'), () => {});
const setSpin = v => $('#cuSpin').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.v === v));
const mySeat = () => online ? online.seat : 0;
const people = () => online ? Math.min(online.seats, 4) : 2;
const teamOf = seat => seat % 2 ? 2 : 1;
const myTeam = () => mySeat() < people() ? teamOf(mySeat()) : 0;
// 팀 안에서 돌아가며 던짐: 그 팀 k번째 돌 = 팀원 k % 인원
function thrower(G){ const t = cuTurn(G), m = []; for(let i=0; i<people(); i++) if(teamOf(i) === t) m.push(i); return m[Math.floor(G.n/2) % m.length]; }
const nameOf = s => !online ? (s ? 'AI' : '나') : netNames()[s] || `${s+1}번`;
const host = () => !online || online.host;

let G = null, V = null, prevV = null, recvAt = 0;   // G: 방장·혼자 진행 상태 / V: 화면에 그리는 상태(방장은 G, 손님은 받은 것)
let drag = null, ptr = false, swRemote = false, swSent = false, ai = null, fx = [], pops = [], shake = 0, cam = HY - .5, frame = 0, uiSig = '', sentSig = '', counted = false;
let loopOn = false, last = 0, acc = 0;

function reset(){
  drag = null; ai = null; fx = []; pops = []; counted = false; uiSig = ''; sentSig = ''; swRemote = false; prevV = null;
  tally($('#cuTally'), T);
  if(host()){ G = cuInit(+(CFG.curling.ends || 3), Math.random() < .5 ? 1 : 2); V = G; G.by = thrower(G); push(true); }
  else { G = null; V = null; }
  ui(); draw();
}
// 방장: 상태 보내기 (JSON 안전한 값만, 소수 3자리)
const r3 = v => Math.round(v*1000)/1000;
function snap(){
  return {ends:G.ends, end:G.end, first:G.first, n:G.n, phase:G.phase, wait:G.wait, by:G.by, winner:G.winner, sw:!!G.sw,
    score:G.score.map(a => Array.from(a, v => v || 0)), res:G.res ? {t:G.res.t, p:G.res.p} : null,
    stones:G.stones.filter(s => !s.out).map(s => ({x:r3(s.x), y:r3(s.y), t:s.t, r:r3(s.r), m:s.vx || s.vy ? 1 : 0})),
    ev:G.sent || []};
}
function push(force){
  if(!online?.host || !G) return;
  const sig = [G.phase, G.n, G.end, G.by].join();
  if(!force && sig === sentSig && (G.phase !== 'run' || frame % 5)) return;
  sentSig = sig; send({t:'cut', s:snap()}); G.sent = [];
}
mhandlers.cut = m => {
  if(online?.host) return;
  prevV = V; V = m.s; recvAt = performance.now();
  for(const e of V.ev) fxOf(e);
  if(V.phase === 'over' && !counted) count();
};
mhandlers.cus = m => {   // 손님이 던짐: 그 차례인 사람인지 방장이 확인
  if(!online?.host || !G || G.phase !== 'aim' || m.from !== G.by) return;
  const a = +m.a, d = +m.d, sp = m.c < 0 ? -1 : 1;
  if(!isFinite(a) || !isFinite(d)) return;
  swRemote = false; cuThrow(G, Math.max(-.2, Math.min(.2, a)), d, sp); push(true);
};
mhandlers.cuw = m => { if(online?.host && G && m.from === G.by) swRemote = !!m.on; };
mhandlers.cunew = () => { if(online?.host && G?.phase === 'over') reset(); };
$('#cuNew').onclick = () => { if(online?.seat >= 4) return; host() ? reset() : send({t:'cunew'}); };

const myTurn = () => V && V.phase === 'aim' && V.by === mySeat() && myTeam();
const aiTurn = () => !online && G && G.phase === 'aim' && G.by === 1;
function shoot(a, d, spin){
  if(host()) { cuThrow(G, a, d, spin); push(true); }
  else { send({t:'cus', a:r3(a), d:r3(d), c:spin}); V = {...V, phase:'wait'}; }   // 방장 응답 올 때까지 잠금
}

// 한 스텝: 입력·AI → 물리 → 연출
function tick(){
  frame++;
  for(const k of [['KeyQ', -1], ['KeyE', 1]]) if(keys.has(k[0]) && myTurn()) setSpin(k[1]);
  const mineRun = V && V.phase === 'run' && V.by === mySeat();
  const swMe = !!(mineRun && (keys.has('Space') || ptr));
  if(online && !online.host && swMe !== swSent){ swSent = swMe; send({t:'cuw', on:swMe}); }
  if(G){
    if(aiTurn()){
      if(!ai) ai = {t:0, gen:cuAIGen(G, level(), Math.random)};
      if(ai.gen){ const t0 = performance.now(); let r; while(!(r = ai.gen.next()).done && performance.now() - t0 < 6);   // 프레임마다 6ms씩 생각
        if(r.done){ ai.gen = null; ai.s = r.value; ai.pts = []; cuPath(ai.s.a, ai.s.d, ai.s.spin, Infinity, ai.pts); } }   // 생각 끝 → 점선 보여 주고 던짐
      else if(++ai.t > 70){ const s = ai.s; ai = null; cuThrow(G, s.a, s.d, s.spin); }
    }
    G.sw = G.phase === 'run' && (G.by === 0 ? swMe : online ? swRemote : false);
    cuStep(G, G.sw);
    if(G.phase === 'aim') G.by = thrower(G);
    for(const e of G.ev){ fxOf(e); if(online) (G.sent = G.sent || []).push(e.k === 'hit' ? {k:'hit', x:r3(e.x), y:r3(e.y), p:r3(e.p)} : {k:e.k, x:r3(e.x || 0), y:r3(e.y || 0), t:e.t || 0, p:e.p || 0}); }
    G.ev.length = 0;
    push(false);
    if(G.phase === 'over' && !counted) count();
  }
  // 카메라: 겨눌 땐 하우스, 굴러가면 가장 앞선 돌을 따라감
  const L = V && V.phase === 'run' && lead();
  const tgt = L ? Math.min(HY - .5, Math.max(2, L.y + 1.6)) : HY - .5;
  cam += (tgt - cam)*(Math.abs(tgt - cam) > 6 ? .14 : .08);
  for(const f of fx){ f.t++; f.x += f.vx; f.y += f.vy; f.vx *= .93; f.vy *= .93; } fx = fx.filter(f => f.t < f.life);
  for(const p of pops) p.t++; pops = pops.filter(p => p.t < (p.long ? 160 : 70));
  if(shake > 0) shake *= .86;
  if(V && V.sw && frame % 3 === 0){ const s = lead(); if(s) fx.push({x:s.x + (Math.random() - .5)*.4, y:s.y + .35, vx:(Math.random() - .5)*.02, vy:.01, t:0, life:25, c:'#9cc7ea'}); }
}
const lead = () => { let b = null; for(const s of V.stones) if(!s.out && (s.m !== undefined ? s.m : s.vx || s.vy) && (!b || s.y > b.y)) b = s; return b; };
function count(){
  counted = true; const m = myTeam(), w = (V || G).winner;
  if(m){ !w ? T.d++ : w === m ? T.w++ : T.l++; tally($('#cuTally'), T); }
}
// 물리 이벤트 → 연출 (튕김 파편·흔들림·글자)
function fxOf(e){
  if(e.k === 'hit'){
    const n = Math.min(22, 6 + e.p*3); shake = Math.max(shake, Math.min(14, e.p*3));
    for(let i=0; i<n; i++){ const a = Math.random()*7, v = (.01 + Math.random()*.03)*(1 + e.p*.3); fx.push({x:e.x, y:e.y, vx:Math.cos(a)*v, vy:Math.sin(a)*v, t:0, life:30 + Math.random()*20, c:i % 3 ? '#e8f4ff' : '#ffd36b'}); }
    if(e.p > 2.5) pops.push({x:e.x, y:e.y, s:'쾅!', c:'#ffcf33', t:0});
  } else if(e.k === 'out') pops.push({x:Math.max(-1.6, Math.min(1.6, e.x)), y:Math.min(e.y, BACK), s:'아웃', c:'#fff', t:0});
  else if(e.k === 'short') pops.push({x:e.x, y:e.y, s:'짧아요', c:'#fff', t:0});
  else if(e.k === 'end') pops.push({x:0, y:HY, s:e.t ? `${tName(e.t)} ${e.p}점!` : '0 : 0 (블랭크)', c:e.t ? TEAM[e.t] : '#fff', t:0, long:true});
}

function loop(t){
  if($('#view-curling').hidden){ loopOn = false; return; }
  acc += Math.min(100, t - (last || t)); last = t;
  while(acc >= STEP_MS){ acc -= STEP_MS; tick(); }
  ui(); draw(); requestAnimationFrame(loop);
}
function startLoop(){ if(!loopOn){ loopOn = true; last = 0; acc = 0; requestAnimationFrame(loop); } }

/* ---------- 입력: 아무 데나 누르고 뒤로 끌었다 놓기 · 굴러갈 땐 꾹 = 스위핑 ---------- */
const DRAG = 170;
const evPos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
// 끈 만큼 → 각도·거리 (뒤로 당긴 반대 방향으로 나감)
function dragShot(){
  const dx = drag.x - drag.x0, dy = drag.y - drag.y0, len = Math.hypot(dx, dy);
  if(len < 14 || dy < 4) return null;
  const p = Math.min(1, len/DRAG), a = Math.max(-.2, Math.min(.2, Math.atan2(-dx, dy)*.12));
  return {a, d:DMIN + p*(DMAX - DMIN), p, spin:+spinSeg()};
}
cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId);
  if(myTurn()){ const [x, y] = evPos(e); drag = {x0:x, y0:y, x, y, pts:null}; }
  else ptr = true;
});
cv.addEventListener('pointermove', e => {
  if(!drag) return; [drag.x, drag.y] = evPos(e);
  const s = dragShot(); drag.pts = null;
  if(s){ drag.pts = []; cuPath(s.a, s.d, s.spin, Infinity, drag.pts); }
});
cv.addEventListener('pointerup', () => {
  ptr = false; if(!drag) return;
  const s = myTurn() && dragShot(); drag = null;
  if(s) shoot(s.a, s.d, s.spin);
});
cv.addEventListener('pointercancel', () => { ptr = false; drag = null; });

function ui(){
  const v = V;
  if(!v){ setStatus($('#cuStatus'), '판 만드는 중…', '방장이 시작하길 기다리는 중', 'think'); return; }
  const sig = [v.phase, v.n, v.end, v.by, v.winner, v.sw, !!drag, v.score.join('|')].join();
  if(sig === uiSig) return; uiSig = sig;
  const tot = t => v.score[t].reduce((a, b) => a + (b || 0), 0), m = myTeam();
  $('#cuScore').innerHTML = `<span>빨강</span>${tot(1)} : ${tot(2)}<span>파랑</span>`;
  // 엔드별 점수표 (🔨 = 이번 엔드 마지막 돌)
  const ham = 3 - v.first, cols = Array.from({length:Math.max(v.ends, v.end)}, (_, i) => i);   // 연장 엔드면 칸 늘어남
  $('#cuTb').innerHTML = `<tr><th></th>${cols.map(i => `<th class="${i === v.end-1 ? 'now' : ''}">${i+1}</th>`).join('')}<th>계</th></tr>`
    + [1, 2].map(t => `<tr><td style="color:${TEAM[t]}">${tName(t)}${v.phase !== 'over' && t === ham ? ' 🔨' : ''}</td>${cols.map(i => `<td class="${i === v.end-1 ? 'now' : ''}">${i < v.score[t].length ? v.score[t][i] : ''}</td>`).join('')}<td><b>${tot(t)}</b></td></tr>`).join('');
  const dots = t => '●'.repeat(cuLeft(v, t)) + '○'.repeat(PER - cuLeft(v, t));
  $('#cuLeft').innerHTML = `<span style="color:${TEAM[1]}">빨강 <i>${dots(1)}</i></span><span style="color:${TEAM[2]}">파랑 <i>${dots(2)}</i></span>`;
  const st = $('#cuStatus'), bt = teamOf(v.by), who = nameOf(v.by);
  if(v.phase === 'over'){
    if(!v.winner) setStatus(st, '무승부', '다시를 눌러 한 판 더!');
    else if(v.winner === m) setStatus(st, '승리했습니다', `${tot(1)} : ${tot(2)}`, tCls(m), true);
    else setStatus(st, `${tName(v.winner)} 승리`, '다시를 눌러 한 판 더!', tCls(v.winner));
  } else if(v.phase === 'end') setStatus(st, `${v.end}엔드 끝`, v.res && v.res.t ? `${tName(v.res.t)} ${v.res.p}점` : '아무도 점수를 못 냈어요', v.res && v.res.t ? tCls(v.res.t) : '');
  else if(v.phase === 'run' || v.phase === 'wait') setStatus(st, v.by === mySeat() ? (v.sw ? '스위핑 중!' : '꾹 눌러 스위핑!') : (v.sw ? `${who} 스위핑 중!` : '미끄러지는 중…'), v.by === mySeat() ? 'Space 또는 마우스 꾹 = 더 멀리, 덜 휨' : `${tName(bt)}의 돌`, tCls(bt));
  else if(v.phase === 'rest') setStatus(st, '멈췄어요', `${v.end}엔드 · ${v.n} / ${PER*2}`, tCls(bt));
  else if(v.by === mySeat() && m) setStatus(st, `내 차례 (${tName(m)})`, `${v.end}엔드 · 판을 누르고 뒤로 끌었다 놓기`, tCls(m));
  else setStatus(st, online ? `${who} 차례 (${tName(bt)})` : 'AI가 겨누는 중…', `${v.end}엔드 · ${v.n+1}번째 돌`, online ? tCls(bt) : 'think');
}

/* ---------- 그리기 ---------- */
function stoneDraw(c, x, y, r, t, rot, a = 1){
  c.globalAlpha = a;
  c.fillStyle = 'rgba(20,40,60,.25)'; c.beginPath(); c.arc(x + r*.12, y + r*.18, r, 0, 7); c.fill();
  const g = c.createRadialGradient(x - r*.3, y - r*.35, r*.1, x, y, r); g.addColorStop(0, '#b4bac2'); g.addColorStop(1, '#5d636b');
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
  c.strokeStyle = '#3d4248'; c.lineWidth = Math.max(1, r*.12); c.stroke();
  c.fillStyle = TEAM[t]; c.beginPath(); c.arc(x, y, r*.62, 0, 7); c.fill();
  c.save(); c.translate(x, y); c.rotate(rot);
  c.fillStyle = '#23272d'; c.beginPath(); c.roundRect(-r*.5, -r*.14, r*.85, r*.28, r*.14); c.fill();
  c.restore();
  c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.arc(x - r*.3, y - r*.35, r*.18, 0, 7); c.fill();
  c.globalAlpha = 1;
}
// 얼음판 (월드 → 화면 변환 X, Y, 배율 k)
function sheetDraw(c, X, Y, k, y0, y1){
  c.fillStyle = '#eef6fb'; c.fillRect(X(-HW), Y(y1), HW*2*k, (y1 - y0)*k);
  if(k > 40){ c.fillStyle = 'rgba(160,190,215,.35)'; for(let i=0; i<160; i++){ const wx = ((i*1.37) % (HW*2)) - HW, wy = Math.floor(y0) + ((i*2.71) % (y1 - y0 + 1)); c.fillRect(X(wx), Y(wy), 1.5, 1.5); } }
  for(const [rr, col] of [[HR, '#5f9fd8'], [1.22, '#ffffff'], [.61, '#e46b5f'], [.15, '#ffffff']]){ c.fillStyle = col; c.beginPath(); c.arc(X(0), Y(HY), rr*k, 0, 7); c.fill(); }
  c.strokeStyle = 'rgba(60,80,100,.45)'; c.lineWidth = Math.max(1, k*.02);
  const hl = (y, col, w) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(X(-HW), Y(y)); c.lineTo(X(HW), Y(y)); c.stroke(); };
  hl(HY, 'rgba(60,80,100,.5)', Math.max(1, k*.015)); hl(BACK, 'rgba(60,80,100,.5)', Math.max(1, k*.015));
  hl(HOG, 'rgba(217,71,59,.75)', Math.max(1.5, k*.05)); hl(0, 'rgba(217,71,59,.45)', Math.max(1, k*.03));
  c.strokeStyle = 'rgba(60,80,100,.3)'; c.lineWidth = 1; c.beginPath(); c.moveTo(X(0), Y(y0)); c.lineTo(X(0), Y(y1)); c.stroke();
  c.fillStyle = '#2b2f36'; c.fillRect(X(-.15), Y(-.5), .3*k, .2*k);   // 핵(발판)
  // 옆 벽: 2m마다 색 띠 (따라갈 때 속도감)
  const bw = Math.max(3, k*.08);
  for(let y = Math.floor(y0/2)*2; y < y1; y += 2){ c.fillStyle = (y/2) % 2 ? '#9fb7c9' : '#5f7f99'; c.fillRect(X(-HW) - bw, Y(Math.min(y1, y + 2)), bw, Math.min(2, y1 - y)*k); c.fillRect(X(HW), Y(Math.min(y1, y + 2)), bw, Math.min(2, y1 - y)*k); }
}
function txt(c, s, x, y, size, fill){
  c.font = `900 ${size}px ${cssVar('--f-body')}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.lineWidth = size*.18; c.strokeStyle = 'rgba(0,0,0,.55)'; c.strokeText(s, x, y); c.fillStyle = fill; c.fillText(s, x, y);
}
// 손님: 직전·지금 받은 위치 사이를 이어 그림
function shown(){
  if(!V) return [];
  if(host()) return V.stones.filter(s => !s.out);
  if(!prevV || prevV.stones.length !== V.stones.length) return V.stones;
  const u = Math.min(1, (performance.now() - recvAt)/85);
  return V.stones.map((s, i) => { const p = prevV.stones[i]; return {...s, x:p.x + (s.x - p.x)*u, y:p.y + (s.y - p.y)*u}; });
}
function draw(){
  if(cv.offsetParent === null) return;
  const [W, Hh] = fitRect(cv, ctx), c = ctx;
  const mw = Math.max(60, W*.15), MW = W - mw - 10, k = MW/(HW*2 + .3);
  c.fillStyle = '#0d1013'; c.fillRect(0, 0, W, Hh);
  // 큰 화면 (카메라)
  c.save(); c.beginPath(); c.rect(0, 0, MW, Hh); c.clip();
  if(shake > .3) c.translate((Math.random() - .5)*shake, (Math.random() - .5)*shake);
  const X = x => MW/2 + x*k, Y = y => Hh*.5 - (y - cam)*k, top = cam + Hh*.5/k + .5, bot = cam - Hh*.5/k - .5;
  c.fillStyle = '#c7d6e2'; c.fillRect(-20, -20, MW + 40, Hh + 40);
  sheetDraw(c, X, Y, k, Math.max(-1, bot), Math.min(BACK + 1.2, top));
  const S = shown();
  if(drag && drag.pts) pathDraw(c, X, Y, k, drag.pts, teamOf(V.by));
  if(ai && ai.t > 15 && ai.pts) pathDraw(c, X, Y, k, ai.pts, teamOf(V.by), Math.min(1, (ai.t - 15)/30));
  for(const s of S) stoneDraw(c, X(s.x), Y(s.y), R*k, s.t, s.r);
  // 스위핑: 돌 앞에서 빗자루 두 개가 왔다 갔다
  if(V && V.sw){ const s = lead(); if(s){ const w = Math.sin(performance.now()/45)*.18;
    for(const sx of [-1, 1]){ c.save(); c.translate(X(s.x + sx*.12 + w*sx), Y(s.y + .38)); c.fillStyle = '#f2c230'; c.beginPath(); c.roundRect(-.13*k, -.04*k, .26*k, .08*k, .04*k); c.fill(); c.restore(); }
    txt(c, '스윕!', X(s.x), Y(s.y + .8), 18, '#fff'); } }
  for(const f of fx){ c.globalAlpha = Math.max(0, 1 - f.t/f.life); c.fillStyle = f.c; c.beginPath(); c.arc(X(f.x), Y(f.y), Math.max(1.5, k*.03), 0, 7); c.fill(); } c.globalAlpha = 1;
  for(const p of pops){ const L = p.long ? 160 : 70; c.globalAlpha = Math.min(1, (L - p.t)/20); txt(c, p.s, X(p.x), Y(p.y) - p.t*(p.long ? .15 : .5), p.long ? 44 : 22, p.c); } c.globalAlpha = 1;
  // 겨누기: 아래쪽에 던질 돌 + 고무줄
  if(V && V.phase === 'aim'){
    const bx = MW/2, by = Hh - 48, t = teamOf(V.by), mine = myTurn();
    let ox = 0, oy = 0;
    if(drag){ const dx = drag.x - drag.x0, dy = drag.y - drag.y0, l = Math.hypot(dx, dy), q = Math.min(l, 40)/(l || 1); ox = dx*q; oy = dy*q; }
    if(mine && !drag){ c.strokeStyle = cssVar('--accent'); c.lineWidth = 3; c.beginPath(); c.arc(bx, by, R*k + 6 + Math.sin(performance.now()/200)*3, 0, 7); c.stroke(); }
    if(drag){ c.strokeStyle = 'rgba(40,50,60,.6)'; c.lineWidth = 2; c.beginPath(); c.moveTo(bx - 22, by); c.lineTo(bx + ox, by + oy); c.lineTo(bx + 22, by); c.stroke(); }
    stoneDraw(c, bx + ox, by + oy, R*k, t, 0);
    const s = drag && dragShot();
    if(s) txt(c, `힘 ${Math.round(s.p*100)}% · ${s.d < HY - HR - 1 ? '가드' : s.d < BACK + 2 ? '드로우' : '테이크아웃'}`, bx, by - R*k - 22, 16, '#fff');
    else if(mine) txt(c, '아무 데나 누르고 뒤로 끌었다 놓기', bx, by - R*k - 22, 15, '#fff');
  }
  c.restore();
  // 작은 지도: 판 전체
  const mx = MW + 10, mk = Math.min(mw/(HW*2), (Hh - 8)/(BACK + 2)), mX = x => mx + mw/2 + x*mk, mY = y => Hh - 4 - (y + 1)*mk;
  sheetDraw(c, mX, mY, mk, -1, BACK + 1);
  c.strokeStyle = cssVar('--accent'); c.lineWidth = 1.5; c.strokeRect(mX(-HW), mY(top), HW*2*mk, (top - bot)*mk);
  if(drag && drag.pts) pathDraw(c, mX, mY, mk, drag.pts, teamOf(V.by));
  if(ai && ai.pts) pathDraw(c, mX, mY, mk, ai.pts, teamOf(V.by), Math.min(1, ai.t/30));
  for(const s of S){ c.fillStyle = TEAM[s.t]; c.beginPath(); c.arc(mX(s.x), mY(s.y), Math.max(2.5, R*mk), 0, 7); c.fill(); }
  if(V && V.phase === 'over') txt(c, V.winner ? `${tName(V.winner)} 승리!` : '무승부', MW/2, Hh*.32, 52, V.winner ? TEAM[V.winner] : '#fff');
}
// 예상 진행 점선 (끝에 유령 돌)
function pathDraw(c, X, Y, k, pts, t, a = 1){
  c.globalAlpha = a; c.setLineDash([Math.max(2, k*.08), Math.max(3, k*.12)]); c.strokeStyle = TEAM[t]; c.lineWidth = Math.max(1.2, k*.03);
  c.beginPath(); for(let i=0; i<pts.length; i+=2) i ? c.lineTo(X(pts[i]), Y(pts[i+1])) : c.moveTo(X(pts[i]), Y(pts[i+1])); c.stroke(); c.setLineDash([]);
  const n = pts.length; c.globalAlpha = a*.45; c.fillStyle = TEAM[t]; c.beginPath(); c.arc(X(pts[n-2]), Y(pts[n-1]), Math.max(2.5, R*k), 0, 7); c.fill(); c.globalAlpha = 1;
}
addEventListener('resize', draw);
reset();
})();
