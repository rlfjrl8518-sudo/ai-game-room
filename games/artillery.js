// 포격전: 1:1 턴제 포격 (각도·힘·바람·지형 파괴)
// ponytail: 온라인은 발사 정보(vx,vy)만 주고받고 양쪽이 같은 고정 스텝 물리로 계산(사칙연산+sqrt만 써서 결정적). 어긋나는 일이 생기면 턴 끝에 상태 동기화 추가
(() => {
// [core] 규칙·물리 (DOM 없음 — node 자체 점검은 이 블록만 떼어 씀)
const WW = 1200, WH = 500, VK = 0.12, WIND_K = 0.0025, TR = 12, FUEL = 90, SUB = 4, OUT = 'out', HP = 70;
const WEAPONS = [
  {name:'기본탄', r:30, dmg:35},
  {name:'대형탄', r:62, dmg:55},
  {name:'3연발', r:22, dmg:18},
];
const dist = (x, y) => Math.sqrt(x*x + y*y);
// 시드 난수 (mulberry32) — 지형·바람은 이것만 씀
function rng(seed){ let a = seed>>>0; return () => { a = (a + 0x6D2B79F5)>>>0; let t = a; t = Math.imul(t ^ t>>>15, t | 1); t ^= t + Math.imul(t ^ t>>>7, t | 61); return ((t ^ t>>>14)>>>0) / 4294967296; }; }
// 맵·선공: 판 시드로 정해짐(온라인도 자동으로 같음). 먼저 쏘는 쪽이 유리해서 선공은 판마다 바뀜. 지형 모양·중력·바람 세기·색이 다름
const MAPS = [
  {name:'노을 언덕', shape:'hills', grav:.12, wind:10, sky:['#22345a','#c9876a','#e8b07a'], ground:['#8a6a3c','#4b3520'], top:'#6f9a3a'},
  {name:'붉은 협곡', shape:'canyon', grav:.12, wind:8, sky:['#2b4a7a','#e9a35a','#f3c27a'], ground:['#b5552d','#6b2c17'], top:'#e08a4a'},
  {name:'눈 덮인 산', shape:'peak', grav:.12, wind:14, sky:['#3b5b8c','#a9c4e0','#e6eef6'], ground:['#8d97a6','#4c5563'], top:'#ffffff'},
  {name:'두 섬', shape:'islands', grav:.12, wind:10, sky:['#1e5a8a','#7cc3e8','#bfe6f5'], ground:['#d9c07a','#8a6a3c'], top:'#55a84a', water:true},
  {name:'달 (중력 반)', shape:'moon', grav:.06, wind:4, sky:['#05060c','#101428','#1b2040'], ground:['#9aa0aa','#4e535c'], top:'#c9ced6', stars:true},
];
const mapOf = seed => MAPS[(seed>>>0) % MAPS.length];
// 지형: 세 단계 굵기의 무작위 점을 부드럽게 이은 언덕 + 맵 모양. h[x] = 땅 표면 y (아래로 갈수록 큼, WH면 땅 없음)
function terrain(r, shape){
  const oct = (step, amp) => { const p = []; for(let i=0;i<=WW/step+1;i++) p.push((r()*2-1)*amp);
    return x => { const i = Math.floor(x/step), t = x/step - i, s = t*t*(3-2*t); return p[i] + (p[i+1]-p[i])*s; }; };
  const a = oct(300, 110), b = oct(100, 40), c = oct(40, 10), h = new Array(WW+1);
  const sm = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x-e0)/(e1-e0))); return t*t*(3-2*t); };
  for(let x=0;x<=WW;x++){
    let y = WH*.6 + a(x) + b(x) + c(x);
    if(shape==='canyon'){ const d = Math.abs(x - WW/2); y = WH*.4 + b(x)*.4 + c(x) + (WH*.45)*(1 - sm(90, 150, d)); }   // 높은 절벽 둘, 가운데 깊은 골짜기
    if(shape==='peak'){ const u = Math.min(1, Math.abs(x-WW/2)/330); y = WH*.82 + b(x)*.5 + c(x) - 300*(1-u*u)*(1-u*u); }   // 가운데 큰 산 → 넘겨 쏘기 (결정적이게 사칙연산만)
    if(shape==='islands'){ const d = Math.abs(x - WW/2); y = WH*.62 + a(x)*.4 + b(x)*.5 + c(x) + 260*(1 - sm(150, 260, d)); }   // 가운데는 바다
    if(shape==='moon'){ y = WH*.62 + a(x)*.5 + b(x)*.6 + c(x)*.5; for(const cx of [240, 600, 960]){ const d = (x-cx)/70; if(Math.abs(d) < 1) y += 45*(1-d*d); } }   // 분화구
    h[x] = Math.max(WH*.2, Math.min(shape==='islands' ? WH : WH*.88, y));
  }
  return h;
}
const surf = (G, x) => G.h[Math.max(0, Math.min(WW, Math.round(x)))];
function artInit(seed){
  const map = mapOf(seed), r = rng(seed), h = terrain(r, map.shape);
  const x1 = Math.round(WW*(.07 + r()*.12)), x2 = Math.round(WW*(.93 - r()*.12));
  const tank = (x, ang, face) => ({x, y:h[x], hp:HP, ang, face, pow:0, last:0, fuel:FUEL, ammo:[Infinity, 1, 2], dead:false});
  const G = {seed, map, h, tanks:[null, tank(x1, 45, 1), tank(x2, 135, -1)], turn:1 + (seed>>>3 & 1), n:0, wind:0, shells:[], trails:[], phase:'aim', wait:0, over:false, winner:0, ev:[]};
  artWind(G);
  return G;
}
// 바람: 판 시드 + 턴 번호로 결정 (-10 ~ 10)
function artWind(G){ G.wind = Math.round((rng(G.seed*31 + G.n*7919 + 1)()*2-1)*G.map.wind); }
const vel = (ang, pow) => { const a = ang*Math.PI/180, v = pow*VK; return [Math.cos(a)*v, -Math.sin(a)*v]; };
// 이동: 1칸씩, 연료 1 소모, 가파른 오르막은 못 감. 움직이는 쪽으로 포신도 돌아감
function artMove(G, dir){
  const t = G.tanks[G.turn], nx = t.x + dir;
  if(t.fuel <= 0 || nx < 8 || nx > WW-8 || surf(G, nx) < t.y - 4) return;
  t.x = nx; t.fuel--;
  if(t.face !== dir){ t.face = dir; t.ang = 180 - t.ang; }
}
function artFire(G, w, vx, vy){
  const t = G.tanks[G.turn], v = dist(vx, vy) || 1;
  if(!(t.ammo[w] > 0)) w = 0;
  t.ammo[w]--;
  if(surf(G, t.x) < WH) t.y = surf(G, t.x);
  G.shells = (w===2 ? [.93, 1, 1.07] : [1]).map(k => ({x:t.x + vx/v*18, y:t.y - 8 + vy/v*18, vx:vx*k, vy:vy*k, w, n:0, trail:[]}));
  G.trails[G.turn] = []; G.phase = 'fly'; G.wait = 0;
}
// 포탄 한 스텝(부분 스텝 4번). 맞으면 {x,y,direct}, 판 밖이면 OUT, 아직 날면 null
function shellTick(G, s){
  for(let k=0;k<SUB;k++){
    s.x += s.vx/SUB; s.y += s.vy/SUB;
    if(s.x < 0 || s.x > WW || s.y > WH) return OUT;
    for(const i of [1,2]){ const t = G.tanks[i]; if(!t.dead && dist(s.x-t.x, s.y-t.y+6) < TR) return {x:s.x, y:s.y, direct:i}; }
    if(s.y >= surf(G, s.x)) return {x:s.x, y:s.y, direct:0};
  }
  s.vx += G.wind*WIND_K; s.vy += G.map.grav;
  return null;
}
// 폭발: 직격은 최대 피해, 근처는 거리에 따라 줄어듦. 땅은 원 모양으로 파이고 위쪽 흙은 아래로 내려앉음
function boom(G, hit, w){
  const W = WEAPONS[w];
  for(const i of [1,2]){
    const t = G.tanks[i]; if(t.dead) continue;
    const dmg = i===hit.direct ? W.dmg : Math.round(W.dmg * Math.max(0, 1 - dist(hit.x-t.x, hit.y-t.y+6)/(W.r+TR)));
    if(dmg > 0){ t.hp = Math.max(0, t.hp - dmg); t.dead = !t.hp; G.ev.push({k:'dmg', i, dmg, x:t.x, y:t.y-34}); }
  }
  for(let x=Math.max(0, Math.ceil(hit.x-W.r)); x<=Math.min(WW, Math.floor(hit.x+W.r)); x++){
    const dy = Math.sqrt(W.r*W.r - (x-hit.x)*(x-hit.x)), top = Math.max(hit.y-dy, G.h[x]), bot = Math.min(hit.y+dy, WH);
    if(bot > top) G.h[x] = Math.min(WH, G.h[x] + bot - top);
  }
  G.ev.push({k:'boom', x:hit.x, y:hit.y, r:W.r});
}
// 탱크 낙하: 발밑이 꺼지면 내려감, 바닥까지 뚫린 구멍이면 판 밖으로 추락
function fall(G){
  let any = false;
  for(const i of [1,2]){
    const t = G.tanks[i]; if(t.dead && t.y > WH) continue;
    const s = surf(G, t.x);
    if(s >= WH){ t.y += 4; any = true; if(t.y > WH+30){ if(!t.dead) G.ev.push({k:'fell', i, x:t.x, y:WH-40}); t.dead = true; t.hp = 0; } }
    else if(t.y < s){ t.y = Math.min(s, t.y + 4); any = true; }
    else t.y = s;
  }
  return any;
}
function checkOver(G){
  const a = G.tanks[1].dead, b = G.tanks[2].dead;
  if(a || b){ G.over = true; G.winner = a && b ? 0 : a ? 2 : 1; G.phase = 'aim'; }
  return G.over;
}
// 60Hz 한 스텝
function artStep(G){
  if(G.over) return;
  const falling = fall(G);
  if(G.phase === 'aim'){ if(!falling) checkOver(G); return; }
  for(const s of G.shells){
    const r = shellTick(G, s);
    if(++s.n % 2 === 0) s.trail.push(s.x, s.y);
    if(r){ s.done = true; G.trails[G.turn] = s.trail; if(r !== OUT) boom(G, r, s.w); else G.ev.push({k:'miss'}); }
    else if(s.n > 3000) s.done = true;
  }
  G.shells = G.shells.filter(s => !s.done);
  if(G.shells.length || falling || ++G.wait < 45) return;
  if(checkOver(G)) return;
  G.phase = 'aim'; G.wait = 0; G.turn = 3 - G.turn; G.n++;
  const t = G.tanks[G.turn]; t.fuel = FUEL; t.pow = 0;
  artWind(G);
}
// AI: 4°·힘4 간격으로 훑고 가장 좋은 곳 주변을 1 단위로 다듬음. 각도 한 줄마다 yield → 화면에선 여러 프레임에 나눠 계산
// mem(쪽마다 하나): 같은 목표를 못 맞힐수록 오차가 0.6배씩 줄어듦(점점 다가옴). 맞히거나 상대가 크게 움직이면 처음 오차로
function* artAimGen(G, side, lvl, rand, mem = {}){
  const me = G.tanks[side], foe = G.tanks[3-side]; let best = {e:45, a:side===1 ? 45 : 135, p:60, d:1e9};
  // e: 상대 쪽 기준 각도. 빨강·파랑이 같은 순서로 훑어야 동점일 때 같은 샷을 골라 공평함
  const test = (e, p) => {
    const a = side===1 ? e : 180-e, [vx, vy] = vel(a, p), v = dist(vx, vy), s = {x:me.x + vx/v*18, y:me.y - 8 + vy/v*18, vx, vy};
    let r = null; for(let n=0; n<1500 && !r; n++) r = shellTick(G, s);
    if(!r || r === OUT) return;
    const d = (r.direct === 3-side ? 0 : dist(r.x-foe.x, r.y-foe.y+6)) + Math.max(0, 80 - dist(r.x-me.x, r.y-me.y))*4;
    if(d < best.d) best = {e, a, p, d};
  };
  for(let e=6; e<=174; e+=4){ for(let p=16; p<=100; p+=4) test(e, p); yield; }
  const {e:ce, p:cp} = best;
  for(let e=Math.max(0, ce-3); e<=Math.min(180, ce+3); e++){ for(let p=Math.max(10, cp-3); p<=Math.min(100, cp+3); p++) test(e, p); yield; }
  mem.k = mem.x === undefined || Math.abs(foe.x - mem.x) > 40 || foe.hp < mem.hp ? 1 : mem.k*.6;
  mem.x = foe.x; mem.hp = foe.hp;
  const [ea, ep] = [[12, 15], [6, 8], [4.5, 5.5]][lvl].map(e => e*mem.k);
  let w = 0;
  if(me.ammo[1] > 0 && best.d < 50 && rand() < [.3, .6, .9][lvl]) w = 1;
  else if(me.ammo[2] > 0 && best.d < 80 && rand() < .35) w = 2;
  return {a:Math.round(Math.max(0, Math.min(180, best.a + (rand()*2-1)*ea))), p:Math.max(10, Math.min(100, best.p + (rand()*2-1)*ep)), w};
}
// 한 번에 끝까지 (node 점검용)
function artAim(...args){ const g = artAimGen(...args); let r; while(!(r = g.next()).done); return r.value; }
// [/core]

if(typeof document === 'undefined') return;

/* ---------- 화면 ---------- */
const SVG = `<svg viewBox="0 0 160 110"><defs><linearGradient id="artSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a3d63"/><stop offset="1" stop-color="#e59b6a"/></linearGradient></defs>
  <rect width="160" height="110" fill="url(#artSky)"/><circle cx="128" cy="26" r="9" fill="#ffe3a8" opacity=".8"/>
  <path d="M0 80 Q25 62 48 76 T96 70 Q120 56 160 74 V110 H0Z" fill="#6b8f3a"/><path d="M0 86 Q30 72 55 84 T110 80 Q135 70 160 82 V110 H0Z" fill="#7a5a34"/>
  <path d="M30 70 Q78 -6 122 60" stroke="#fff" stroke-width="2" stroke-dasharray="3 4" fill="none" opacity=".8"/>
  <g transform="translate(30 76)"><rect x="-11" y="-5" width="22" height="6" rx="3" fill="#2b2f36"/><path d="M-9 -5 L9 -5 L6 -10 L-6 -10Z" fill="#d9473b"/><circle cy="-10" r="5" fill="#d9473b"/><line x1="0" y1="-11" x2="9" y2="-19" stroke="#2b2f36" stroke-width="3" stroke-linecap="round"/></g>
  <g transform="translate(128 70)"><rect x="-11" y="-5" width="22" height="6" rx="3" fill="#2b2f36"/><path d="M-9 -5 L9 -5 L6 -10 L-6 -10Z" fill="#2f74d0"/><circle cy="-10" r="5" fill="#2f74d0"/><line x1="0" y1="-11" x2="-9" y2="-19" stroke="#2b2f36" stroke-width="3" stroke-linecap="round"/></g>
  <g transform="translate(122 60)"><path d="M0 -12 L3 -4 L12 -5 L5 1 L9 9 L0 4 L-9 9 L-5 1 L-12 -5 L-3 -4Z" fill="#ffcf33"/><circle r="3.5" fill="#fff6d8"/></g></svg>`;
addGame({
  id:'artillery', title:'포격전', desc:'각도·힘·바람을 읽고 쏴서 상대 탱크를 부숴요', tag:'AI · 친구 대전', svg:SVG, wide:true, keys:true,
  html:`<div class="board-box"><canvas class="board court" id="artCv" style="aspect-ratio:12/5;cursor:crosshair" aria-label="포격전 전장"></canvas></div>
    <aside class="side">
      <div class="score" id="artScore"></div>
      <div class="status" id="artStatus"><div class="who"></div><div class="sub"></div></div>
      <div class="group"><span class="label">무기 (1·2·3)</span>
        <div class="seg" id="artWeap"><button data-v="0" aria-pressed="true">기본탄</button><button data-v="1">대형탄</button><button data-v="2">3연발</button></div></div>
      <div class="group"><span class="label">AI 난이도</span>
        <div class="seg" id="artLevel"><button data-v="0">쉬움</button><button data-v="1" aria-pressed="true">보통</button><button data-v="2">어려움</button></div></div>
      <div class="group"><span class="label">내 색</span>
        <div class="seg" id="artSide" data-side><button data-v="1" aria-pressed="true">빨강</button><button data-v="2">파랑</button></div></div>
      <div class="row"><button class="btn primary" id="artNew">새 게임</button></div>
      <div class="tally" id="artTally"></div>
      <div class="note">←→ 이동 (턴마다 연료 제한) · ↑↓ 또는 마우스로 포신 각도 · Space나 마우스 버튼을 누르고 있으면 힘이 차고, 떼면 발사 · 1·2·3 무기 선택. 선공은 판마다 바뀌고 바람은 턴마다 바뀌어요. 체력이 0이 되거나 뚫린 구멍으로 떨어지면 패배.</div>
    </aside>`,
  show:() => { draw(); startLoop(); },
  reset,
});

const cv = $('#artCv'), ctx = cv.getContext('2d');
const T = {w:0, l:0, d:0};
const level = seg($('#artLevel'), ()=>{}), weap = seg($('#artWeap'), ()=>{});
const side = seg($('#artSide'), v => { if(online) netSide(+v); else start(newSeed()); });
const me = () => online ? (online.seat > 1 ? 0 : online.me) : +side();
const newSeed = () => { let s; do s = Math.floor(Math.random()*2147483647); while(G && mapOf(s) === G.map); return s; };   // 매판 다른 맵
let G = null, mapAt = 0, ai = null, aiMem = [],  charging = false, mouseDown = false, fx = [], nums = [], shake = 0, cloud = 0, sentM = '', frame = 0, uiSig = '', counted = false;
let loopOn = false, last = 0, acc = 0;

function start(seed){
  G = artInit(seed); mapAt = performance.now(); ai = null; aiMem = [null, {}, {}]; charging = false; fx = []; nums = []; counted = false; uiSig = '';
  setWeap(0); tally($('#artTally'), T); ui(); draw();
}
// 온라인: 방장이 시드를 정해 보냄 (손님은 받을 때까지 대기)
function reset(){
  if(!online || online.host){ const s = newSeed(); start(s); send({t:'artn', seed:s}); }
  else { G = null; uiSig = ''; setStatus($('#artStatus'), '판 만드는 중…', '방장이 지형을 보내는 중이에요.', 'think'); draw(); }
}
handlers.artn = m => start(m.seed);
handlers.artm = m => {
  if(!G || G.phase !== 'aim' || G.turn === me()) return;
  Object.assign(G.tanks[G.turn], {x:m.x, ang:m.ang, face:m.face, fuel:m.fuel, pow:m.pow});
};
handlers.artf = m => {
  if(!G) return;
  for(let n=0; n<20000 && G.phase !== 'aim' && !G.over; n++){ artStep(G); drain(); }   // 내 화면이 늦으면 끝까지 돌려 맞춤
  if(G.over || G.turn === me()) return;
  const t = G.tanks[G.turn]; Object.assign(t, {x:m.x, ang:m.ang, face:m.face, fuel:m.fuel, pow:0, last:m.p});
  artFire(G, m.w, m.vx, m.vy);
};
$('#artNew').onclick = () => { if(online?.seat > 1) return; online && !online.host ? send({t:'artnew'}) : reset(); };   // 새 판은 방장이 정함
handlers.artnew = () => { if(online?.host) reset(); };

const myTurn = () => G && !G.over && G.phase === 'aim' && G.turn === me();
const aiTurn = () => G && !G.over && G.phase === 'aim' && !online && G.turn !== me();
function setWeap(w){ $('#artWeap').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.v === w)); }
function shoot(w, ang, pow){
  const t = G.tanks[G.turn], [vx, vy] = vel(ang, pow);
  if(!(t.ammo[w] > 0)) w = 0;
  t.ang = ang; t.pow = 0; t.last = pow;
  if(online) send({t:'artf', x:t.x, ang, face:t.face, fuel:t.fuel, p:pow, w, vx, vy});
  artFire(G, w, vx, vy);
  if(w) setWeap(0);
}

// 한 스텝: 입력·AI → 물리 → 연출
function tick(){
  if(!G) return;
  if(myTurn()){
    const t = G.tanks[G.turn];
    if(keys.has('ArrowLeft') !== keys.has('ArrowRight')) artMove(G, keys.has('ArrowLeft') ? -1 : 1);
    if(keys.has('ArrowUp') !== keys.has('ArrowDown')){
      const el = Math.max(0, Math.min(90, (t.face > 0 ? t.ang : 180 - t.ang) + (keys.has('ArrowUp') ? .5 : -.5)));
      t.ang = t.face > 0 ? el : 180 - el;
    }
    for(const k of [0,1,2]) if(keys.has('Digit'+(k+1)) || keys.has('Numpad'+(k+1))) setWeap(k);
    const held = keys.has('Space') || mouseDown;
    if(held){ charging = true; t.pow = Math.min(100, t.pow + 1.1); }
    else if(charging){ charging = false; shoot(+weap(), Math.round(t.ang*10)/10, Math.max(5, Math.round(t.pow*10)/10)); }
    if(online && G.phase === 'aim' && frame % 4 === 0){
      const m = {t:'artm', x:t.x, ang:t.ang, face:t.face, fuel:t.fuel, pow:t.pow}, j = JSON.stringify(m);
      if(j !== sentM){ sentM = j; send(m); }
    }
  } else charging = false;
  if(aiTurn()){
    const t = G.tanks[G.turn];
    if(!ai) ai = {wait:40, gen:artAimGen(G, G.turn, +level(), Math.random, aiMem[G.turn])};
    else if(ai.gen){ ai.wait--; const r = ai.gen.next(); if(r.done){ ai.gen = null; Object.assign(ai, r.value); } }   // 생각하는 동안 프레임마다 조금씩 계산
    else if(ai.wait > 0) ai.wait--;
    else if(Math.abs(t.ang - ai.a) > .5) t.ang += t.ang < ai.a ? .5 : -.5;
    else if(t.pow < ai.p){ t.ang = ai.a; t.pow = Math.min(ai.p, t.pow + 1.1); }
    else { const p = ai.p, w = ai.w; ai = null; shoot(w, t.ang, p); }
  }
  artStep(G); drain(); frame++;
  for(const f of fx) f.t++; fx = fx.filter(f => f.t < 45);
  for(const n of nums) n.t++; nums = nums.filter(n => n.t < 80);
  if(shake > 0) shake *= .88;
  if(G.over && !counted){ counted = true; const m = me(); if(m){ G.winner === 0 ? T.d++ : G.winner === m ? T.w++ : T.l++; tally($('#artTally'), T); } }
}
// 물리 쪽 이벤트 → 화면 연출
function drain(){
  for(const e of G.ev){
    if(e.k === 'boom'){ fx.push({x:e.x, y:e.y, r:e.r, t:0, parts:Array.from({length:14}, () => ({a:Math.random()*Math.PI*2, v:1+Math.random()*3}))}); shake = Math.max(shake, e.r/5); }
    else if(e.k === 'dmg') nums.push({x:e.x, y:e.y, s:'-'+e.dmg, c:TEAM[e.i], t:0});
    else if(e.k === 'fell') nums.push({x:e.x, y:e.y, s:'추락!', c:TEAM[e.i], t:0});
  }
  G.ev.length = 0;
}

function loop(t){
  if($('#view-artillery').hidden){ loopOn = false; return; }
  acc += Math.min(100, t - (last || t)); last = t;
  while(acc >= STEP_MS){ acc -= STEP_MS; tick(); }
  ui(); draw(); requestAnimationFrame(loop);
}
function startLoop(){ if(!loopOn){ loopOn = true; last = 0; acc = 0; requestAnimationFrame(loop); } }

// 마우스: 움직이면 포신이 커서를 향함, 누르고 있으면 힘 모으기
const worldPos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX-r.left)/r.width*WW, (e.clientY-r.top)/r.height*WH]; };
cv.addEventListener('pointermove', e => {
  if(!myTurn()) return;
  const t = G.tanks[G.turn], [x, y] = worldPos(e), dx = x - t.x, dy = t.y - 14 - y;
  let a = Math.atan2(dy, dx)*180/Math.PI; if(a < 0) a = dx > 0 ? 0 : 180;
  t.ang = Math.round(a*2)/2; t.face = t.ang <= 90 ? 1 : -1;
});
cv.addEventListener('pointerdown', e => { if(myTurn()){ cv.setPointerCapture(e.pointerId); mouseDown = true; } });
cv.addEventListener('pointerup', () => { mouseDown = false; });
cv.addEventListener('pointercancel', () => { mouseDown = false; charging = false; if(G) G.tanks[G.turn].pow = 0; });

const windTxt = w => w ? `${w < 0 ? '←' : '→'} ${Math.abs(w)}` : '없음';
function ui(){
  if(!G) return;
  const t = G.tanks[G.turn], m = me(), mine = m ? G.tanks[m] : null;
  const sig = [G.phase, G.turn, G.over, G.tanks[1].hp, G.tanks[2].hp, G.wind, Math.ceil(t.fuel/10), mine && mine.ammo.join(), !!ai].join();
  if(sig === uiSig) return; uiSig = sig;
  $('#artScore').innerHTML = `<span>빨강</span>${G.tanks[1].hp} : ${G.tanks[2].hp}<span>파랑</span>`;
  if(mine) $('#artWeap').querySelectorAll('button').forEach((b, i) => { const n = mine.ammo[i]; b.textContent = WEAPONS[i].name + (n === Infinity ? '' : ` ×${n}`); });
  const st = $('#artStatus'), foe = online ? '상대' : 'AI', wind = `바람 ${windTxt(G.wind)}`;
  if(G.over){
    if(!G.winner) setStatus(st, '무승부', '두 탱크가 함께 쓰러졌어요.');
    else if(G.winner === m) setStatus(st, '승리했습니다', `${G.n+1}턴 만에 격파`, tCls(m), true);
    else setStatus(st, m ? `${foe} 승리` : `${tName(G.winner)} 승리`, '새 게임을 눌러 다시 해보세요.', tCls(G.winner));
  } else if(G.phase !== 'aim') setStatus(st, '포탄 비행 중…', wind, tCls(G.turn));
  else if(G.turn === m) setStatus(st, `내 차례 (${tName(m)})`, `${wind} · 연료 ${Math.ceil(t.fuel/FUEL*100)}%`, tCls(m));
  else setStatus(st, online ? (m ? '상대 차례' : `${tName(G.turn)} 차례`) : 'AI가 조준 중…', wind, 'think');
}

/* ---------- 그리기 (월드 좌표 1200×500) ---------- */
function tankDraw(c, t, i){
  if(t.y > WH + 30) return;
  const l = G.h[Math.max(0, t.x-8)], r = G.h[Math.min(WW, t.x+8)], tilt = t.y < WH ? Math.atan2(r - l, 16)*.6 : 0, col = TEAM[i];
  c.save(); c.translate(t.x, t.y); c.rotate(tilt);
  // 포신
  const a = -t.ang*Math.PI/180;
  c.save(); c.translate(0, -13); c.rotate(a - tilt); c.fillStyle = '#2b2f36'; c.fillRect(0, -2.2, 19, 4.4); c.fillRect(16, -3, 4, 6); c.restore();
  // 바퀴·궤도
  c.fillStyle = '#2b2f36'; c.beginPath(); c.roundRect(-14, -8, 28, 8, 4); c.fill();
  c.fillStyle = '#596271'; for(const x of [-9, -3, 3, 9]){ c.beginPath(); c.arc(x, -4, 2.3, 0, 7); c.fill(); }
  // 몸체·포탑
  c.fillStyle = col; c.beginPath(); c.moveTo(-12, -8); c.lineTo(12, -8); c.lineTo(9, -14); c.lineTo(-9, -14); c.closePath(); c.fill();
  c.beginPath(); c.arc(0, -14, 7, Math.PI, 0); c.fill();
  c.fillStyle = 'rgba(255,255,255,.3)'; c.beginPath(); c.arc(-2, -16, 3, 0, 7); c.fill();
  c.restore();
  if(t.dead) return;
  // 체력 막대
  c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(t.x-18, t.y-36, 36, 6);
  c.fillStyle = t.hp > HP*.5 ? '#5fcf6b' : t.hp > HP*.25 ? '#f2c230' : '#e5533d'; c.fillRect(t.x-17, t.y-35, 34*t.hp/HP, 4);
  // 차례 표시
  if(!G.over && G.turn === i && G.phase === 'aim'){
    const b = Math.sin(performance.now()/180)*3;
    c.fillStyle = col; c.beginPath(); c.moveTo(t.x-6, t.y-48+b); c.lineTo(t.x+6, t.y-48+b); c.lineTo(t.x, t.y-41+b); c.fill();
  }
}
function txt(c, s, x, y, size, fill){
  c.font = `900 ${size}px ${cssVar('--f-body')}`; c.lineWidth = size*.18; c.strokeStyle = 'rgba(0,0,0,.6)';
  c.strokeText(s, x, y); c.fillStyle = fill; c.fillText(s, x, y);
}
function draw(){
  if(cv.offsetParent === null) return;
  const [W] = fitRect(cv, ctx), c = ctx, k = W/WW;
  c.scale(k, k);
  if(shake > .3) c.translate((Math.random()-.5)*shake, (Math.random()-.5)*shake);
  // 하늘·해·구름 (구름은 바람 따라 흐름)
  const M = G ? G.map : MAPS[0];
  let g = c.createLinearGradient(0, 0, 0, WH); g.addColorStop(0, M.sky[0]); g.addColorStop(.7, M.sky[1]); g.addColorStop(1, M.sky[2]);
  c.fillStyle = g; c.fillRect(-20, -20, WW+40, WH+40);
  if(M.stars){ c.fillStyle = 'rgba(255,255,255,.8)'; for(let i=0;i<60;i++) c.fillRect((i*197)%WW, (i*89)%(WH*.6), 2, 2); c.fillStyle = 'rgba(120,170,255,.8)'; c.beginPath(); c.arc(960, 90, 30, 0, 7); c.fill(); }   // 별 + 지구
  else { c.fillStyle = 'rgba(255,227,168,.75)'; c.beginPath(); c.arc(960, 90, 34, 0, 7); c.fill(); }
  if(G) cloud = (cloud + G.wind*.04 + WW+300) % (WW+300);
  c.fillStyle = M.stars ? 'rgba(0,0,0,0)' : 'rgba(255,255,255,.22)';
  for(const [x, y, s] of [[100, 70, 1], [480, 45, .7], [820, 110, 1.2], [1100, 60, .8]]){
    const cx = (x + cloud) % (WW+300) - 150;
    c.beginPath(); c.ellipse(cx, y, 60*s, 16*s, 0, 0, 7); c.ellipse(cx+30*s, y-10*s, 36*s, 16*s, 0, 0, 7); c.fill();
  }
  if(!G) return;
  // 지형
  c.beginPath(); c.moveTo(0, WH+20);
  for(let x=0; x<=WW; x+=2) c.lineTo(x, G.h[x]);
  c.lineTo(WW, WH+20); c.closePath();
  g = c.createLinearGradient(0, WH*.25, 0, WH); g.addColorStop(0, M.ground[0]); g.addColorStop(1, M.ground[1]);
  c.fillStyle = g; c.fill();
  c.beginPath(); for(let x=0; x<=WW; x+=2) G.h[x] < WH ? c.lineTo(x, G.h[x]) : c.moveTo(x, WH);
  c.strokeStyle = M.top; c.lineWidth = 5; c.stroke();
  if(M.water){ const t = performance.now()/600; c.fillStyle = 'rgba(40,120,200,.75)'; c.beginPath(); c.moveTo(0, WH+20);   // 출렁이는 바다
    for(let x=0; x<=WW; x+=10) c.lineTo(x, WH-16 + Math.sin(x/40 + t)*3); c.lineTo(WW, WH+20); c.fill(); }
  // 궤적
  c.fillStyle = 'rgba(255,255,255,.55)';
  for(const tr of [...G.trails.filter(Boolean), ...G.shells.map(s => s.trail)]) for(let j=0; j<tr.length; j+=6){ c.beginPath(); c.arc(tr[j], tr[j+1], 1.6, 0, 7); c.fill(); }
  // 탱크
  for(const i of [1,2]) tankDraw(c, G.tanks[i], i);
  // 내 차례면 조준선
  if(myTurn()){
    const t = G.tanks[G.turn], a = t.ang*Math.PI/180;
    c.setLineDash([5, 6]); c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(t.x + Math.cos(a)*22, t.y-13 - Math.sin(a)*22); c.lineTo(t.x + Math.cos(a)*70, t.y-13 - Math.sin(a)*70); c.stroke(); c.setLineDash([]);
    c.textAlign = 'center'; c.textBaseline = 'middle'; txt(c, Math.round(t.ang)+'°', t.x + Math.cos(a)*84, t.y-13 - Math.sin(a)*84, 15, '#fff');
  }
  // 포탄 (화면 위로 나가면 위쪽 가장자리에 표시)
  for(const s of G.shells){
    if(s.y < 0){ c.fillStyle = '#ffcf33'; c.beginPath(); c.moveTo(s.x, 4); c.lineTo(s.x-7, 16); c.lineTo(s.x+7, 16); c.fill(); continue; }
    c.fillStyle = 'rgba(255,200,80,.35)'; c.beginPath(); c.arc(s.x, s.y, 8, 0, 7); c.fill();
    c.fillStyle = '#1d2026'; c.beginPath(); c.arc(s.x, s.y, s.w === 1 ? 6 : 4, 0, 7); c.fill();
  }
  // 폭발
  for(const f of fx){
    const u = f.t/45;
    c.fillStyle = `rgba(255,240,190,${Math.max(0, .9 - u*3)})`; c.beginPath(); c.arc(f.x, f.y, f.r*(.6 + u*.8), 0, 7); c.fill();
    c.fillStyle = `rgba(255,120,40,${Math.max(0, .8 - u*1.2)})`; c.beginPath(); c.arc(f.x, f.y, f.r*(.3 + u*.6), 0, 7); c.fill();
    c.strokeStyle = `rgba(255,255,255,${1-u})`; c.lineWidth = 3*(1-u)+.5; c.beginPath(); c.arc(f.x, f.y, f.r*(.5 + u*1.1), 0, 7); c.stroke();
    c.fillStyle = `rgba(70,50,30,${1-u})`;
    for(const p of f.parts){ const d = p.v*f.t*1.6; c.beginPath(); c.arc(f.x + Math.cos(p.a)*d, f.y - Math.abs(Math.sin(p.a))*d + u*u*60, 3, 0, 7); c.fill(); }
  }
  // 데미지 숫자
  c.textAlign = 'center'; c.textBaseline = 'middle';
  for(const n of nums){ c.globalAlpha = Math.min(1, (80 - n.t)/25); txt(c, n.s, n.x, n.y - n.t*.6, 26, n.c); } c.globalAlpha = 1;
  // 바람
  const wx = WW/2, wl = G.wind*9;
  txt(c, `바람 ${windTxt(G.wind)}`, wx, 22, 16, '#fff');
  if(G.wind){ c.strokeStyle = '#fff'; c.fillStyle = '#fff'; c.lineWidth = 4; c.beginPath(); c.moveTo(wx - wl/2, 44); c.lineTo(wx + wl/2, 44); c.stroke();
    const d = Math.sign(wl); c.beginPath(); c.moveTo(wx + wl/2 + d*10, 44); c.lineTo(wx + wl/2 - d*2, 37); c.lineTo(wx + wl/2 - d*2, 51); c.fill(); }
  // 힘 게이지 (지금 차례 탱크, 지난번 힘은 흰 눈금)
  if(!G.over){
    const t = G.tanks[G.turn], gx = 20, gy = WH - 30, gw = 260;
    c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(gx-4, gy-4, gw+8, 22);
    g = c.createLinearGradient(gx, 0, gx+gw, 0); g.addColorStop(0, '#f2c230'); g.addColorStop(1, '#e5533d');
    c.fillStyle = g; c.fillRect(gx, gy, gw*t.pow/100, 14);
    if(t.last){ c.fillStyle = '#fff'; c.fillRect(gx + gw*t.last/100 - 1, gy-4, 2, 22); }
    c.textAlign = 'left'; txt(c, `힘 ${Math.round(t.pow)}`, gx + gw + 14, gy + 8, 15, TEAM[G.turn]);
  }
  const mt = (performance.now() - mapAt)/2200;
  if(mt < 1){ c.save(); c.globalAlpha = Math.min(1, (1-mt)*3); c.textAlign = 'center'; txt(c, '🗺 ' + G.map.name, WW/2, WH*.22, 40, '#fff'); c.restore(); }
  if(G.over){ c.textAlign = 'center'; txt(c, G.winner ? `${tName(G.winner)} 승리!` : '무승부', WW/2, WH*.4, 56, '#fff'); }
}
addEventListener('resize', draw);
start(newSeed());
})();
