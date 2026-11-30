// 틀린그림 찾기: 같은 그림 두 장에서 다른 곳 7개를 먼저 찾는 대결. 그림은 시드로 매번 새로 생성
(() => {
// <gen> (node 자체 점검이 이 구간만 잘라서 돌림 — 브라우저 API 쓰지 말 것)
const PW = 1, PH = 0.75, GAP = 0.04, NDIFF = 7;   // 그림 한 장 크기(그림 단위), 두 그림 사이 간격, 틀린 곳 수
// 시드 난수 (mulberry32)
const dRng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
// [이모지, 태그] f=좌우 비대칭(반전·기울이기 가능 — 대칭 모양은 기울여도 티가 안 남), h=색 바꾸기 가능(흰색·회색 제외)
const POOL = [['🚗','fh'],['🚲','fh'],['🐟','fh'],['🐠','fh'],['🐌','fh'],['🦆','fh'],['🐓','fh'],['🦒','fh'],['🚂','fh'],['🚀','fh'],
  ['⛵','f'],['🎸','fh'],['🔑','fh'],['🍌','fh'],['🥕','fh'],['🐢','fh'],['🦔','fh'],['🐈','fh'],['🐕','fh'],['🦖','fh'],['🦜','fh'],
  ['🐝','fh'],['🐛','fh'],['🐬','fh'],['🦩','fh'],['🚜','fh'],['🚌','fh'],['🍒','fh'],['🐘','f'],['🐇','f'],['🦢','f'],
  ['🌸','h'],['🌻','h'],['🍎','h'],['⭐','h'],['🎈','h'],['🍓','h'],['🌳','h'],['🏠','h'],['🍄','h'],['🌷','h'],['🎁','h'],
  ['🍩','h'],['🦋','h'],['🍉','h'],['🧁','h'],['🌵','h'],['🦀','h'],['🐞','h'],['🍇','h'],['🎃','h'],['⛄',''],['🐑',''],['⚽',''],['🐼','']];
const KINDS = ['gone','swap','flip','big','rot','hue'];
function dGen(seed){
  const r = dRng(seed), rnd = (a, b) => a + r()*(b-a);
  const shuffle = a => { for(let i=a.length-1;i>0;i--){ const j = Math.floor(r()*(i+1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // 배경: 낮·노을·밤, 하늘·언덕 색, 해(달), 구름, 별
  const night = r() < .15, sunset = !night && r() < .3;
  const sh = Math.round(night ? rnd(220,250) : sunset ? rnd(5,35) : rnd(185,225)), gh = Math.round(rnd(60,150));
  const bg = {
    sky: night ? [`hsl(${sh},50%,10%)`, `hsl(${sh},40%,30%)`] : sunset ? [`hsl(${sh+230},45%,58%)`, `hsl(${sh},90%,72%)`] : [`hsl(${sh},70%,55%)`, `hsl(${sh},70%,86%)`],
    sun: {x:rnd(.1,.9), y:rnd(.08,.2), r:rnd(.04,.065), col: night ? '#f4f1d0' : sunset ? '#ffb347' : '#ffd84a'},
    stars: night ? Array.from({length:30}, () => [rnd(0,PW), rnd(0,PH*.55)]) : [],
    clouds: night ? [] : Array.from({length:2+Math.floor(r()*3)}, () => [rnd(.05,.95), rnd(.06,.3), rnd(.7,1.3)]),
    hills: [0,1,2].map(j => ({y:.45+j*.09+rnd(-.03,.03), amp:rnd(.015,.05), f:rnd(.6,2.2), ph:rnd(0,6.3),
      col:`hsl(${gh+j*8},${night ? 25 : 45+j*5}%,${(night ? 24 : 64) - j*11}%)`})),
  };
  // 사물: 6×4 칸 중 21칸에 하나씩, 칸 안에서 흔들림
  const em = shuffle(POOL.slice()), cw = PW/6, ch = PH/4;
  const left = shuffle([...Array(24).keys()]).slice(0, 21).map((c, k) => {
    const s = rnd(.07,.1);
    return {e:em[k][0], tag:em[k][1], s, rot:rnd(-.15,.15),
      x:clamp((c%6+.5)*cw + rnd(-.22,.22)*cw, s*.6, PW-s*.6), y:clamp((Math.floor(c/6)+.5)*ch + rnd(-.2,.2)*ch, s*.6, PH-s*.6)};
  });
  const spare = em.slice(21), right = left.map(o => ({...o})), diffs = [];
  // 오른쪽만 7곳 변형: 종류를 골고루 돌려 쓰고, 판정 동그라미끼리 겹치지 않게
  let kinds = shuffle(KINDS.slice());
  for(const i of shuffle([...left.keys()])){
    if(diffs.length === NDIFF) break;
    const o = left[i], kind = kinds.find(k => (k!=='flip' && k!=='rot' || o.tag.includes('f')) && (k!=='hue' || o.tag.includes('h')));
    if(!kind) continue;
    const grow = kind==='big' ? 1.45 : 1, rad = Math.max(.055, o.s*.75*grow);
    if(diffs.some(d => hyp(d.x-o.x, d.y-o.y) < d.r + rad + .01)) continue;
    kinds.splice(kinds.indexOf(kind), 1); if(!kinds.length) kinds = shuffle(KINDS.slice());
    const q = right[i];
    if(kind==='gone') q.gone = true;
    else if(kind==='swap') q.e = spare.pop()[0];
    else if(kind==='flip') q.flip = true;
    else if(kind==='big') q.s *= grow;
    else if(kind==='rot') q.rot += (r() < .5 ? -1 : 1)*rnd(.6,1);
    else q.hue = Math.round(rnd(100,260));
    diffs.push({x:o.x, y:o.y, r:rad, kind});
  }
  return {bg, left, right, diffs};
}
// </gen>

const SVG = `<svg viewBox="0 0 160 110"><rect width="160" height="110" fill="#22303a"/>
  <g><rect x="8" y="22" width="70" height="66" rx="4" fill="#8fd0f5"/><path d="M8 66 q18 -14 35 -4 t35 -2 v28 h-70z" fill="#6fbf5a"/>
  <rect x="20" y="58" width="16" height="13" fill="#e8d9b5"/><circle cx="52" cy="62" r="7" fill="#3f9a45"/><rect x="51" y="68" width="2.5" height="8" fill="#7a4a22"/></g>
  <circle cx="64" cy="36" r="7" fill="#ffd84a"/><path d="M18 59 l10 -9 l10 9z" fill="#d9473b"/>
  <g transform="translate(74 0)"><rect x="8" y="22" width="70" height="66" rx="4" fill="#8fd0f5"/><path d="M8 66 q18 -14 35 -4 t35 -2 v28 h-70z" fill="#6fbf5a"/>
  <rect x="20" y="58" width="16" height="13" fill="#e8d9b5"/><circle cx="52" cy="62" r="7" fill="#3f9a45"/><rect x="51" y="68" width="2.5" height="8" fill="#7a4a22"/>
  <path d="M18 59 l10 -9 l10 9z" fill="#2f74d0"/></g>
  <g fill="none" stroke="#d9473b" stroke-width="2.5"><circle cx="28" cy="58" r="11"/><circle cx="102" cy="58" r="11"/></g>
  <text x="80" y="14" text-anchor="middle" font-size="9" font-weight="700" fill="#ebe6dc">1 : 0</text></svg>`;

addGame({id:'spot', title:'틀린그림 찾기', desc:'두 그림에서 다른 곳 7개, 먼저 찾는 사람이 가져가요', tag:'AI · 친구 대전', svg:SVG, wide:true,
  html:`<div class="board-box"><canvas class="board" id="dCanvas" style="aspect-ratio:204/75;cursor:crosshair" aria-label="틀린그림 찾기 그림 두 장"></canvas></div>
  <aside class="side">
    <div class="score" id="dScore"></div>
    <div class="status" id="dStatus"><div class="who"></div><div class="sub"></div></div>
    <div class="group"><span class="label">AI 난이도</span>
      <div class="seg" id="dLevel"><button data-v="0">쉬움</button><button data-v="1" aria-pressed="true">보통</button><button data-v="2">어려움</button></div></div>
    <div class="row"><button class="btn primary" id="dNew">새 그림</button></div>
    <div class="tally" id="dTally"></div>
    <div class="note">두 그림 중 어느 쪽을 눌러도 돼요. 먼저 찾은 사람 색 동그라미가 양쪽에 쳐지고, 7곳을 다 찾으면 더 많이 찾은 쪽이 승리. 틀린 곳을 누르면 땡! 1.5초 동안 못 눌러요. 사라짐·바뀜·뒤집힘·커짐·기울어짐·색 바뀜이 섞여 있어요.</div>
  </aside>`,
  show: () => { dDraw(); if(!loopOn){ loopOn = true; last = 0; requestAnimationFrame(dLoop); } },
  reset: () => dNew()});

const cv = $('#dCanvas'), c = cv.getContext('2d'), level = seg($('#dLevel'), ()=>{});
const EF = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif', LOCK = 1500, NEAR = 2500;
// ctx.filter 없는 브라우저(옛 사파리)는 색 바뀜을 따로 그려 덧칠 — 틀린 곳 생성은 그대로라 온라인 양쪽이 같음
const FILTER = 'filter' in CanvasRenderingContext2D.prototype, tc = document.createElement('canvas'), tx = tc.getContext('2d');
// 좁은 화면(폭 640 미만)은 위아래로 쌓음. 두 번째 그림 위치(그림 단위)
const vert = () => cv.parentElement.clientWidth < 640, O2 = v => v ? [0, PH+GAP] : [PW+GAP, 0];
let P = null, seed = 0, found = [], pulse = [], wrong = [], lockUntil = 0, over = false;
let aiLeft = 0, aiTarget = -1, aiFrom = null, loopOn = false, last = 0, layV = null;
const T = {w:0,l:0,d:0};
const me = () => online ? online.me : 1, foe = () => 3 - me();

function dNew(s){
  if(online && !online.host && s === undefined){ P = null; dUpdate(); dDraw(); return; }   // 손님은 방장 시드를 기다림
  seed = s ?? Math.floor(Math.random()*2**31); P = dGen(seed);
  found = Array(NDIFF).fill(0); pulse = []; wrong = []; lockUntil = 0; over = false;
  if(online?.host) send({t:'dseed', seed});
  dAiArm(); tally($('#dTally'), T); dUpdate(); dDraw();
}
// AI 다음 찾기까지 남은 시간
function dAiArm(){ aiLeft = [15e3, 1e4, 6e3][+level()] * (.6 + Math.random()*.8); aiTarget = -1; aiFrom = null; }
// i번째 틀린 곳을 col 색이 가져감
function dClaim(i, col){
  if(found[i] === col) return;
  found[i] = col; pulse[i] = performance.now();
  if(!over && found.every(Boolean)){
    over = true;
    const n = found.filter(v => v===me()).length;
    n*2 > NDIFF ? T.w++ : n*2 < NDIFF ? T.l++ : T.d++; tally($('#dTally'), T);
  }
  dUpdate();
}

// 온라인: 방장이 시드를 정하고 판정함. 같은 곳을 동시에 찾으면 방장 쪽 기록이 이김
handlers.dseed = m => dNew(m.seed);
handlers.dfind = m => { if(!online?.host || m.seed !== seed) return; if(!found[m.i]) dClaim(m.i, 3-online.me); send({t:'dgot', seed, i:m.i, c:found[m.i]}); };
handlers.dgot = m => { if(m.seed === seed) dClaim(m.i, m.c); };
handlers.dnew = () => { if(online?.host) dNew(); };
$('#dNew').onclick = () => online && !online.host ? send({t:'dnew'}) : dNew();

cv.addEventListener('pointerdown', e => {
  const now = performance.now();
  if(!P || over || online?.seat > 1 || now < lockUntil) return;
  const r = cv.getBoundingClientRect(), v = vert(), [dx, dy] = O2(v), k = r.width/(v ? PW : 2*PW+GAP), u = (e.clientX-r.left)/k, w = (e.clientY-r.top)/k;
  const pic = u >= dx && w >= dy ? 1 : 0, x = u - pic*dx, y = w - pic*dy;
  if(x < 0 || y < 0 || x > PW || y > PH) return;   // 그림 사이 틈
  // 손가락은 14px 더 너그럽게. 판정 안에 든 곳 중 가장 가까운 안 찾은 곳
  const pad = e.pointerType === 'touch' ? 14/k : 0, m = j => hyp(P.diffs[j].x-x, P.diffs[j].y-y) - P.diffs[j].r;
  const near = [...found.keys()].filter(j => m(j) < pad).sort((a, b) => m(a) - m(b)), i = near.find(j => !found[j]) ?? -1;
  if(i < 0 && near.length) return;   // 이미 찾은 곳은 무시
  if(i < 0){ wrong.push({pic, x, y, t0:now}); lockUntil = now + LOCK; dUpdate(); return; }
  if(online && !online.host) send({t:'dfind', seed, i});
  else { dClaim(i, me()); if(online) send({t:'dgot', seed, i, c:me()}); }
});

// 루프: 화면이 보일 때만 돌고, AI 시간도 그때만 흐름
function dLoop(t){
  if($('#view-spot').hidden){ loopOn = false; return; }
  const dt = Math.min(100, t - (last || t)), now = performance.now(); last = t;
  if(lockUntil && now >= lockUntil){ lockUntil = 0; dUpdate(); }
  if(!online && P && !over){
    if(aiTarget < 0 || found[aiTarget]){ const left = [...found.keys()].filter(j => !found[j]); aiTarget = left[Math.floor(Math.random()*left.length)]; }
    const was = aiLeft; aiLeft -= dt;
    if(aiLeft <= 0){ const i = aiTarget; dAiArm(); dClaim(i, foe()); }
    else if(was > NEAR && aiLeft <= NEAR) dUpdate();
  }
  dDraw(); requestAnimationFrame(dLoop);
}

function dUpdate(){
  const n1 = found.filter(v => v===me()).length, n2 = found.filter(v => v===foe()).length, who = online ? '상대' : 'AI', st = $('#dStatus');
  $('#dScore').innerHTML = `<span>나</span>${n1} : ${n2}<span>${who}</span>`;
  if(!P) setStatus(st, '방장 그림을 기다리는 중…', '', 'think');
  else if(over) n1 > n2 ? setStatus(st, '승리했습니다', `${n1} : ${n2}, 더 많이 찾았어요`, tCls(me()), true) : setStatus(st, `${who} 승리`, '새 그림을 눌러 다시 해보세요.', tCls(foe()));
  else if(performance.now() < lockUntil) setStatus(st, '땡! 잠깐 쉬기', '1.5초 동안 못 눌러요', 'think');
  else if(!online && aiLeft <= NEAR) setStatus(st, 'AI가 뭔가 찾은 것 같아요…', `남은 곳 ${NDIFF-n1-n2}개 · 서둘러요!`, 'think');
  else setStatus(st, '틀린 곳을 찾으세요', `남은 곳 ${NDIFF-n1-n2}개 · 어느 그림을 눌러도 돼요`, tCls(me()));
}

// 그림 한 장 (ox·oy: 왼쪽 위 px, k: 그림 단위 → px)
function dPic(items, ox, oy, k){
  const B = P.bg;
  c.save(); c.translate(ox, oy); c.beginPath(); c.rect(0, 0, PW*k, PH*k); c.clip(); c.scale(k, k);
  const g = c.createLinearGradient(0, 0, 0, PH); g.addColorStop(0, B.sky[0]); g.addColorStop(1, B.sky[1]);
  c.fillStyle = g; c.fillRect(0, 0, PW, PH);
  c.fillStyle = '#fff'; for(const [x, y] of B.stars) c.fillRect(x, y, .004, .004);
  c.beginPath(); c.arc(B.sun.x, B.sun.y, B.sun.r, 0, 7); c.fillStyle = B.sun.col; c.fill();
  c.fillStyle = 'rgba(255,255,255,.85)';
  for(const [x, y, s] of B.clouds){ c.beginPath(); c.ellipse(x, y, .07*s, .025*s, 0, 0, 7); c.ellipse(x+.04*s, y-.015*s, .045*s, .025*s, 0, 0, 7); c.ellipse(x-.04*s, y-.008*s, .04*s, .02*s, 0, 0, 7); c.fill(); }
  for(const h of B.hills){
    c.beginPath(); c.moveTo(0, PH);
    for(let x=0; x<=PW+.001; x+=.025) c.lineTo(x, h.y - h.amp*Math.sin(x*h.f*6.283 + h.ph));
    c.lineTo(PW, PH); c.closePath(); c.fillStyle = h.col; c.fill();
  }
  c.scale(1/k, 1/k);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  for(const o of items){
    if(o.gone) continue;
    c.save(); c.translate(o.x*k, o.y*k); c.rotate(o.rot); if(o.flip) c.scale(-1, 1);
    const font = `${Math.round(o.s*k)}px ${EF}`;
    if(o.hue && !FILTER){   // 따로 그린 뒤 그 모양에만 색을 덧칠
      const z = Math.ceil(o.s*k*1.5), q = devicePixelRatio || 1;
      tc.width = tc.height = Math.ceil(z*q); tx.scale(q, q); tx.font = font; tx.textAlign = 'center'; tx.textBaseline = 'middle'; tx.fillText(o.e, z/2, z/2);
      tx.globalCompositeOperation = 'source-atop'; tx.fillStyle = `hsla(${o.hue},90%,50%,.6)`; tx.fillRect(0, 0, z, z);
      c.drawImage(tc, -z/2, -z/2, z, z); c.restore(); continue;
    }
    if(o.hue) c.filter = `hue-rotate(${o.hue}deg)`;
    c.font = font; c.fillText(o.e, 0, 0); c.restore();
  }
  c.restore();
}
function dTxt(s, x, y, size, fill){
  c.font = `900 ${size}px ${cssVar('--f-body')}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  c.lineWidth = size*.18; c.strokeStyle = 'rgba(0,0,0,.6)'; c.strokeText(s, x, y); c.fillStyle = fill; c.fillText(s, x, y);
}
function dDraw(){
  if(cv.offsetParent === null) return;
  const v = vert();
  if(v !== layV){ layV = v; cv.style.aspectRatio = v ? `${PW}/${2*PH+GAP}` : `${2*PW+GAP}/${PH}`; }   // 판 모양을 배치에 맞춤
  const [W, H] = fitRect(cv, c), k = W/(v ? PW : 2*PW+GAP), [ox2, oy2] = O2(v).map(n => n*k), now = performance.now();
  c.clearRect(0, 0, W, H);
  if(!P) return;
  dPic(P.left, 0, 0, k); dPic(P.right, ox2, oy2, k);
  // 찾은 곳: 찾은 사람 색 동그라미 (막 찾은 건 크게 나타났다 줄어듦)
  P.diffs.forEach((d, i) => {
    if(!found[i]) return;
    const u = Math.min(1, (now-pulse[i])/300), rr = d.r*k*(1 + (1-u)*.8);
    for(const [ox, oy] of [[0, 0], [ox2, oy2]]){
      c.beginPath(); c.arc(ox+d.x*k, oy+d.y*k, rr, 0, 7);
      c.lineWidth = 6; c.strokeStyle = 'rgba(0,0,0,.45)'; c.stroke(); c.lineWidth = 3.5; c.strokeStyle = TEAM[found[i]]; c.stroke();
    }
  });
  // 틀린 클릭: 빨간 X + 땡!
  wrong = wrong.filter(w => now-w.t0 < LOCK);
  for(const w of wrong){
    const x = w.pic*ox2 + w.x*k, y = w.pic*oy2 + w.y*k, s = .025*k;
    c.globalAlpha = 1 - (now-w.t0)/LOCK;
    c.beginPath(); c.moveTo(x-s, y-s); c.lineTo(x+s, y+s); c.moveTo(x+s, y-s); c.lineTo(x-s, y+s);
    c.lineCap = 'round'; c.lineWidth = 7; c.strokeStyle = 'rgba(0,0,0,.5)'; c.stroke(); c.lineWidth = 4; c.strokeStyle = '#ff3b30'; c.stroke();
    dTxt('땡!', x, y - s*2.2, Math.round(.045*k), '#ff3b30');
    c.globalAlpha = 1;
  }
  // AI 돋보기: 찾기 직전 2.5초 동안 오른쪽 그림에서 목표로 다가감
  if(!online && !over && aiTarget >= 0 && aiLeft <= NEAR){
    const d = P.diffs[aiTarget], u = 1 - aiLeft/NEAR, e = u*u*(3-2*u);
    aiFrom = aiFrom || {x:Math.random()*PW, y:Math.random()*PH};
    const x = aiFrom.x + (d.x-aiFrom.x)*e + Math.sin(now/180)*.04*(1-u), y = aiFrom.y + (d.y-aiFrom.y)*e + Math.cos(now/230)*.03*(1-u);
    c.save(); c.globalAlpha = .35 + .5*u; c.font = `${Math.round(.07*k)}px ${EF}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.shadowColor = TEAM[foe()]; c.shadowBlur = 12; c.fillText('🔍', ox2 + x*k, oy2 + y*k); c.restore();
  }
  if(over) dTxt(found.filter(v => v===me()).length*2 > NDIFF ? '승리!' : `${online ? '상대' : 'AI'} 승리`, W/2, H/2, Math.round(H*.14), '#fff');
}
addEventListener('resize', dDraw);

dNew();
})();
