/* ================= 격투 ================= */
// 1:1 옆모습 격투. 3판 2선승, 한 판 60초. 온라인은 배구처럼 방장이 판정을 돌리고 상태를 보내고, 손님은 키만 보냄 (메시지 접두사 ft)
/*SIM*/
const FT = {W:12, G:.013, T:60*60, KO:150, IN:100};
// 캐릭터: hp 체력 · spd 걷기 · jmp 점프 · r 몸 반폭 · h 키 · fr 공격 속도 배수(작을수록 빠름) · pw 힘 · rch 팔 길이 · gd 막기 시 받는 비율 · wt 밀림
const FT_CH = [
  {n:'젤리', feel:'통통 높이 뛰고 팔이 쭉쭉', col:'#7fdc5a', fist:'#7fdc5a', foot:'#5cb83c', hp:98, spd:.075, jmp:.29, r:.5, h:1.05, rch:1.12,
    sp:{n:'쭈욱 펀치', st:12, act:8, rec:22, dmg:24, reach:5.2, kb:.2, lift:.16, stun:44, txt:'쭈우욱!'}},
  {n:'닌자 고양이', feel:'제일 빠르고 가벼움', col:'#4b5185', fist:'#f3f0ea', foot:'#2a2d48', hp:100, spd:.11, jmp:.27, r:.45, h:1.1, fr:.9, pw:.95,
    sp:{n:'번개 베기', st:8, act:16, rec:20, dmg:22, reach:1.1, dash:.45, kb:.14, lift:.14, stun:40, txt:'슈왁!'}},
  {n:'우산 할머니', feel:'느리지만 세고 막기 달인', col:'#b48ad8', fist:'#f6d2b4', foot:'#6b4a7c', hp:112, spd:.052, jmp:.22, r:.5, h:1.25, fr:1.2, pw:1.1, rch:1.35, gd:.05,
    sp:{n:'우산 돌풍', st:14, act:2, rec:26, proj:{vx:.17, dmg:20, kb:.32, lift:.1, stun:40, kind:'wind', txt:'휘이잉!'}}},
  {n:'냉장고 로봇', feel:'무겁고 튼튼, 얼리는 입김', col:'#e8eef3', fist:'#9aa7b3', foot:'#6c7883', hp:136, spd:.052, jmp:.2, r:.55, h:1.6, fr:1.1, pw:1.3, wt:.55,
    sp:{n:'꽁꽁 입김', st:12, act:2, rec:22, proj:{vx:.13, dmg:14, kb:.06, stun:30, slow:200, kind:'ice', txt:'꽁꽁!'}}},
  {n:'오리 복서', feel:'튼튼한 몸에 꽥꽥 연타', col:'#ffd23f', fist:'#e0383b', foot:'#f08a24', hp:112, spd:.085, jmp:.25, r:.48, h:1.1, fr:.95, pw:.95, rch:1.05,
    sp:{n:'꽥꽥 러시', st:6, act:36, rec:20, dmg:4, multi:6, reach:1.3, dash:.07, kb:.04, stun:14, txt:'꽥!'}},
  {n:'수박', feel:'데굴데굴 굴러 박치기', col:'#3aa655', fist:'#2c7f40', foot:'#2c7f40', hp:108, spd:.07, jmp:.24, r:.58, h:1.16, pw:1.02, rch:1.08,
    sp:{n:'데굴데굴', st:10, act:48, rec:20, dmg:7, multi:8, reach:.7, dash:.22, kb:.26, lift:.06, stun:20, txt:'쿵!', roll:1}},
];
const FT_P = {st:4, act:3, rec:9, dmg:6, reach:1.05, kb:.05, stun:16, hs:4, sh:1.5, txt:'퍽!'};
const FT_K = {st:7, act:4, rec:14, dmg:9, reach:1.3, kb:.09, stun:20, hs:6, sh:3, txt:'뻥!'};
function ftMove(ch, k){   // k: 'p' 펀치 · 'k' 발차기 · 's' 필살
  const C = FT_CH[ch];
  if(k==='s') return {...C.sp, k, sp:true, hs:12, sh:10};
  const b = k==='p' ? FT_P : FT_K, f = C.fr || 1;
  return {...b, k, st:Math.round(b.st*f), rec:Math.round(b.rec*f), dmg:b.dmg*(C.pw||1), reach:b.reach*(C.rch||1)};
}
const ftSpRange = ch => { const m = FT_CH[ch].sp; return m.proj ? 12 : m.reach + (m.dash||0)*m.act*.6 + .5; };
function ftFighter(ch, s, m){ const C = FT_CH[ch]; return {ch, x: s===1 ? 3.5 : FT.W-3.5, y:0, vx:0, vy:0, face: s===1 ? 1 : -1, hp:C.hp, mx:C.hp, m:m||0, st:'idle', t:0, mv:null, mt:0, lh:-99, slow:0, rot:0, anim:0}; }
function ftNew(){ return {ph:'select', sel:[null, {i:0, ok:0}, {i:1, ok:0}], f:[null, null, null], ch:[0,0,0], rd:0, wins:[0,0,0], tm:FT.T, pt:0,
  stop:0, slow:0, shake:0, fx:[], pr:[], combo:[0,0,0], cb:[null, {n:0, t:0}, {n:0, t:0}], msg:'', tick:0, win:0, prev:[null, {}, {}]}; }
function ftRound(G){
  G.rd++; for(const s of [1,2]) G.f[s] = ftFighter(G.ch[s], s, G.f[s] && G.f[s].m);   // 필살 게이지는 다음 판으로 이어짐
  G.tm = FT.T; G.ph = 'intro'; G.pt = FT.IN; G.pr = []; G.fx = []; G.combo = [0,0,0]; G.msg = '';
}
const ftFx = (G, x, y, txt, col, n, big) => { G.fx.push({x, y, txt, col, n, big, t:0}); if(G.fx.length > 12) G.fx.shift(); };
// 맞히기: a가 b를 m으로 (s = a 자리, dir = 밀리는 방향)
function ftHit(G, a, b, m, s, dir){
  const B = FT_CH[b.ch];
  let dmg = m.dmg * (a.hp < a.mx*.25 ? 1.15 : 1);   // 막판 분노: 체력 적으면 조금 셈
  if(b.st==='guard'){
    dmg *= m.sp ? .35 : (B.gd || .15); b.t = m.sp ? 20 : 10; b.vx = dir*(m.kb||.05)*.7;
    G.stop = 3; ftFx(G, b.x, b.y + B.h*.7, '막!', '#9fd8ff');
  } else {
    G.combo[s]++; dmg *= Math.max(.5, 1 - (G.combo[s]-1)*.08);
    const pop = G.combo[s] >= 4 && !m.multi;   // 4콤보면 띄워서 끊음
    b.st = 'hit'; b.t = m.stun || 16; b.mv = null; b.vx = dir*(m.kb||.05)*(B.wt||1)*(pop ? 2 : 1); b.vy = pop ? .17 : (m.lift||0);
    if(b.vy) b.y = Math.max(b.y, .01);
    if(m.slow) b.slow = m.slow;
    G.stop = m.hs || 4; G.shake = Math.max(G.shake, m.sh || 1.5);
    G.cb[s] = {n:G.combo[s], t:70};
    ftFx(G, b.x - dir*.2, b.y + B.h*.65, m.txt || '퍽!', m.sp ? '#ffcf33' : '#fff', Math.max(1, Math.round(dmg)), m.sp);
  }
  b.hp = Math.max(0, b.hp - dmg);
  a.m = Math.min(100, a.m + dmg*1.6);
  b.m = Math.min(100, b.m + dmg*(b.hp < b.mx*.3 ? 2.6 : 1.2));   // 역전용: 밀릴수록 게이지가 빨리 참
  if(b.hp <= 0 && G.ph==='fight'){
    b.st = 'ko'; b.vx = dir*.13; b.vy = .27; b.y = Math.max(b.y, .01); b.slow = 0;
    G.ph = 'ko'; G.pt = FT.KO; G.slow = 70; G.stop = 18; G.shake = 14; G.wins[s]++; G.msg = 'K.O.!';
  }
}
function ftStart(f, k){ f.st = 'atk'; f.mv = ftMove(f.ch, k); f.mt = 0; f.lh = -99; }
function ftFighterStep(G, f, o, k, e, s){
  const C = FT_CH[f.ch], ground = f.y <= 0, sm = f.slow ? .55 : 1;
  if(f.slow) f.slow--;
  f.anim++;
  if(f.st==='ko'){ if(!ground) f.rot += .25*Math.sign(f.vx||1); }
  else if(f.st==='hit'){ if(--f.t <= 0 && ground) f.st = 'idle'; }
  else if(f.st==='atk'){
    const m = f.mv; f.mt++;
    if(m.dash && f.mt > m.st && f.mt <= m.st+m.act) f.vx = f.face*m.dash*sm;
    else if(ground) f.vx *= .7;
    if(m.proj && f.mt===m.st) G.pr.push({x:f.x + f.face*(C.r+.3), y:f.y + C.h*.6, vx:f.face*m.proj.vx, s, m:{...m.proj, sp:true, hs:10, sh:8}, t:0});
    if(f.mt >= (m.st + m.act + m.rec)/sm){ f.st = 'idle'; f.mv = null; }
  } else if(f.st==='guard' && f.t > 0){ f.t--; f.vx *= .85; }
  else {
    const dir = (k.r?1:0) - (k.l?1:0);
    if(ground && k.d){ f.st = 'guard'; f.vx *= .6; }
    else {
      f.st = ground ? (dir ? 'walk' : 'idle') : 'jump';
      if(ground) f.vx = dir*C.spd*sm; else f.vx += (dir*C.spd*sm - f.vx)*.08;
      if(ground && e.u) f.vy = C.jmp*(f.slow ? .8 : 1);
    }
    f.face = o.x > f.x ? 1 : -1;
    if(e.s && f.m >= 100){ f.m = 0; ftStart(f, 's'); ftFx(G, f.x, f.y + C.h + .5, C.sp.n + '!', '#ffcf33', 0, true); G.stop = 14; }
    else if(e.p) ftStart(f, 'p'); else if(e.k) ftStart(f, 'k');
  }
  f.vy -= FT.G; f.x += f.vx; f.y += f.vy;
  if(f.y <= 0){ f.y = 0; f.vy = 0; if(f.st==='hit' || f.st==='ko') f.vx *= .85; if(f.st==='ko') f.rot = Math.sign(f.rot||1)*Math.PI/2; }
  f.x = clamp(f.x, C.r, FT.W - C.r);
}
// 근접 판정 (활성 프레임 동안, multi면 그 간격마다 다시)
function ftMelee(G, a, b, s){
  if(a.st!=='atk' || b.st==='ko' || (b.st==='hit' && b.y > 0)) return;
  const m = a.mv; if(m.proj || a.mt <= m.st || a.mt > m.st + m.act) return;
  if(m.multi ? a.mt - a.lh < m.multi : a.lh >= 0) return;
  const d = (b.x - a.x)*a.face;
  if(d < -.3 || d > m.reach + FT_CH[b.ch].r || Math.abs(a.y - b.y) > 1.3) return;
  a.lh = a.mt; ftHit(G, a, b, m, s, a.face);
}
const ftEdge = (k, p) => ({l:k.l, r:k.r, d:k.d, el:k.l && !p.l, er:k.r && !p.r, u:k.u && !p.u, p:k.p && !p.p, k:k.k && !p.k, s:k.s && !p.s});
// 한 스텝. inp = [null, 입력1, 입력2] ({l,r,u,d,p,k,s}), ai = [null, 빨강이 AI?, 파랑이 AI?] (캐릭터 고르기용)
function ftStep(G, inp, ai){
  G.tick++;
  const e = [null, ...[1,2].map(s => ftEdge(inp[s] || {}, G.prev[s]))];
  for(const s of [1,2]) G.prev[s] = {...(inp[s] || {})};
  if(G.ph==='select'){
    for(const s of [1,2]){
      const sl = G.sel[s], k = e[s];
      if(ai[s]){ if(!sl.ok && (G.sel[3-s].ok || ai[3-s])){ sl.i = Math.random()*FT_CH.length|0; sl.ok = 1; } continue; }
      if(!sl.ok){ if(k.el) sl.i = (sl.i + FT_CH.length) % (FT_CH.length+1); if(k.er) sl.i = (sl.i+1) % (FT_CH.length+1); if(k.p||k.k||k.s) sl.ok = 1; }
      else if(k.d) sl.ok = 0;
    }
    if(G.sel[1].ok && G.sel[2].ok){ if(++G.pt > 40){ for(const s of [1,2]){ const i = G.sel[s].i; G.ch[s] = i < FT_CH.length ? i : Math.random()*FT_CH.length|0; } G.f = [null, null, null]; ftRound(G); } }
    else G.pt = 0;
    return;
  }
  G.shake *= .86;
  for(const x of G.fx) x.t++; G.fx = G.fx.filter(x => x.t < 50);
  for(const s of [1,2]) if(G.cb[s].t) G.cb[s].t--;
  if(G.ph==='over'){ G.pt++; if(G.pt > 90 && [1,2].some(s => !ai[s] && (e[s].p || e[s].k))){ const sel = G.sel; Object.assign(G, ftNew()); G.sel = [null, {i:sel[1].i, ok:0}, {i:sel[2].i, ok:0}]; return; } }
  if(G.stop > 0){ G.stop--; return; }
  if(G.slow > 0){ G.slow--; if(G.tick % 3) return; }   // KO 슬로모션
  const [, A, B] = G.f, play = G.ph==='fight';
  ftFighterStep(G, A, B, play ? inp[1] || {} : {}, play ? e[1] : {}, 1);
  ftFighterStep(G, B, A, play ? inp[2] || {} : {}, play ? e[2] : {}, 2);
  const dashing = f => f.st==='atk' && f.mv.dash && f.mt > f.mv.st && f.mt <= f.mv.st + f.mv.act;
  const gap = FT_CH[A.ch].r + FT_CH[B.ch].r - Math.abs(A.x - B.x);   // 몸끼리 밀기 (돌진은 통과)
  if(gap > 0 && Math.abs(A.y - B.y) < 1.1 && !dashing(A) && !dashing(B) && A.st!=='ko' && B.st!=='ko'){
    const d = A.x < B.x ? 1 : -1; A.x = clamp(A.x - d*gap/2, FT_CH[A.ch].r, FT.W - FT_CH[A.ch].r); B.x = clamp(B.x + d*gap/2, FT_CH[B.ch].r, FT.W - FT_CH[B.ch].r);
  }
  ftMelee(G, A, B, 1); ftMelee(G, B, A, 2);
  for(const p of G.pr){
    p.x += p.vx; p.t++;
    const b = G.f[3-p.s], br = FT_CH[b.ch].r;
    if(b.st!=='ko' && !(b.st==='hit' && b.y > 0) && Math.abs(p.x - b.x) < br + .3 && Math.abs(p.y - (b.y + FT_CH[b.ch].h*.5)) < 1){ ftHit(G, G.f[p.s], b, p.m, p.s, Math.sign(p.vx)); p.t = 999; }
  }
  G.pr = G.pr.filter(p => p.t < 200 && p.x > -1 && p.x < FT.W + 1);
  for(const s of [1,2]) if(G.f[3-s].st!=='hit') G.combo[s] = 0;
  if(G.ph==='intro' && --G.pt <= 0){ G.ph = 'fight'; G.msg = ''; }
  else if(play && --G.tm <= 0){   // 시간 끝: 체력 비율이 높은 쪽
    const a = A.hp/A.mx, b = B.hp/B.mx;
    if(a !== b) G.wins[a > b ? 1 : 2]++;
    G.ph = 'ko'; G.pt = FT.KO; G.msg = '시간 끝!';
  } else if(G.ph==='ko' && --G.pt <= 0){
    const w = G.wins[1] >= 2 ? 1 : G.wins[2] >= 2 ? 2 : 0;
    if(w || G.rd >= 5){ G.ph = 'over'; G.pt = 0; G.win = w || (G.wins[1]===G.wins[2] ? 0 : G.wins[1] > G.wins[2] ? 1 : 2); }
    else ftRound(G);
  }
}
// AI: 일정 간격마다 판단 (쉬움일수록 느리고 덜 막음). mem = AI 기억
function ftAi(G, s, mem, lvl){
  const f = G.f[s], o = G.f[3-s];
  if(!f || G.ph!=='fight') return {};
  if(mem.t-- > 0){ const k = mem.k || {}; return {l:k.l, r:k.r, d:k.d}; }
  const L = [{re:26, gd:.12, atk:.4, sp:.25, err:.8}, {re:14, gd:.42, atk:.7, sp:.55, err:.35}, {re:8, gd:.7, atk:.88, sp:.85, err:.12}][lvl];
  mem.t = L.re + (Math.random()*L.re*.5|0);
  const dx = o.x - f.x, d = Math.abs(dx), fw = dx > 0 ? 'r' : 'l', bk = dx > 0 ? 'l' : 'r';
  const rch = ftMove(f.ch, 'p').reach + FT_CH[o.ch].r - .15;
  const threat = (o.st==='atk' && o.mt <= o.mv.st + o.mv.act && d < (o.mv.proj ? 99 : o.mv.reach + (o.mv.dash ? 4 : 0)) + 1)
    || G.pr.some(p => p.s!==s && Math.sign(f.x - p.x)===Math.sign(p.vx) && Math.abs(f.x - p.x) < 4);
  const k = {}, R = Math.random;
  if(threat && f.y <= 0 && R() < L.gd){ k.d = true; mem.t = Math.min(mem.t, 12); }
  else if(f.m >= 100 && d < ftSpRange(f.ch) && R() < L.sp) k.s = true;
  else if(o.st==='hit' && d < rch + .3 && lvl) k.p = true;   // 맞는 중이면 이어 치기
  else if(d < rch + (R()-.5)*L.err){ if(R() < L.atk) R() < .55 ? k.p = true : k.k = true; else if(R() < .3) k[bk] = true; }
  else { k[fw] = true; if(R() < .07) k.u = true; }
  mem.k = k; return k;
}
/*/SIM*/

(() => {
const ID = 'fighter';
let G = ftNew(), mem = [null, {}, {}], remote = {}, loopOn = false, last = 0, acc = 0, frame = 0, sent = '', counted = false, lastPh = '';
const T = {w:0, l:0, d:0};
addGame({id:ID, title:'격투', desc:'말랑 캐릭터 골라 펀치·킥·필살기, 3판 2선승', tag:'AI · 친구 대전', wide:true, keys:true,
  svg:`<svg viewBox="0 0 160 110"><defs><linearGradient id="ftSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b3f8f"/><stop offset="1" stop-color="#f58fa8"/></linearGradient></defs>
    <rect width="160" height="110" fill="url(#ftSky)"/><path d="M0 14 Q40 26 80 16 T160 14" stroke="#222" fill="none"/>
    <g><circle cx="20" cy="20" r="2.5" fill="#ffd23f"/><circle cx="44" cy="22" r="2.5" fill="#7fdc5a"/><circle cx="68" cy="17" r="2.5" fill="#ff6b6b"/><circle cx="92" cy="17" r="2.5" fill="#9fd8ff"/><circle cx="116" cy="21" r="2.5" fill="#ffd23f"/><circle cx="140" cy="16" r="2.5" fill="#ff6b6b"/></g>
    <g fill="#2a2450" opacity=".7"><circle cx="12" cy="74" r="7"/><circle cx="28" cy="72" r="6"/><circle cx="130" cy="73" r="7"/><circle cx="148" cy="71" r="6"/></g>
    <rect y="78" width="160" height="32" fill="#c98d55"/><g stroke="#a86f3d"><line x1="0" y1="88" x2="160" y2="88"/><line x1="0" y1="99" x2="160" y2="99"/></g>
    <ellipse cx="54" cy="60" rx="20" ry="19" fill="#7fdc5a" opacity=".95"/><ellipse cx="47" cy="52" rx="5" ry="4" fill="#fff" opacity=".5"/>
    <circle cx="60" cy="55" r="3" fill="#fff"/><circle cx="61" cy="55" r="1.6"/><path d="M57 63 q4 3 8 0" stroke="#234" fill="none" stroke-width="1.5"/>
    <path d="M70 58 L84 54" stroke="#7fdc5a" stroke-width="7" stroke-linecap="round"/><circle cx="86" cy="54" r="6" fill="#7fdc5a" stroke="#4d9a32"/>
    <ellipse cx="112" cy="62" rx="16" ry="18" fill="#ffd23f"/><path d="M98 54 l-8 3 l8 3z" fill="#f08a24"/><circle cx="104" cy="51" r="2.6" fill="#fff"/><path d="M102.5 50 l3 2 M105.5 50 l-3 2" stroke="#111"/>
    <circle cx="100" cy="72" r="5.5" fill="#e0383b"/><path d="M106 42 q2 -6 6 -4" stroke="#f0b020" fill="none" stroke-width="2"/>
    <path d="M88 44 l3 -8 l2 7 l6 -5 l-2 8 l8 1 l-7 4 l5 6 l-8 -2 l-1 8 l-4 -7 l-5 5 l1 -8 l-8 -1 l7 -4z" fill="#ffcf33" stroke="#fff" stroke-width="1"/>
    <text x="80" y="104" font-size="11" text-anchor="middle" fill="#fff" font-weight="900" stroke="#5a2a10" stroke-width=".6">퍽!</text></svg>`,
  html:`<div class="board-box"><canvas class="board court" id="ftCanvas" aria-label="격투 무대"></canvas></div>
    <aside class="side">
      <div class="status" id="ftStatus"><div class="who"></div><div class="sub"></div></div>
      <div class="group"><span class="label">AI 난이도</span>
        <div class="seg" id="ftLevel"><button data-v="0" aria-pressed="true">쉬움</button><button data-v="1">보통</button><button data-v="2">어려움</button></div></div>
      <div class="group"><span class="label">내 자리</span>
        <div class="seg" id="ftSide" data-side><button data-v="1" aria-pressed="true">왼쪽 빨강</button><button data-v="2">오른쪽 파랑</button></div></div>
      <div class="row"><button class="btn primary" id="ftNew">캐릭터 다시 고르기</button></div>
      <div class="tally" id="ftTally"></div>
      <div class="note">이동 A·D / ←→ · 점프 W / ↑ · 막기 S / ↓ 꾹 · 펀치 F / K · 발차기 G / L · 필살기 H / ; (게이지 가득 찼을 때). 때리거나 맞으면 게이지가 차고, 체력이 적을수록 더 빨리 차요. 캐릭터는 ←→ 로 고르고 펀치로 결정 (클릭도 돼요). 3판 2선승, 한 판 60초.</div>
    </aside>`,
  show:() => { draw(); start(); }, reset:() => newGame()});

const cv = $('#ftCanvas'), c = cv.getContext('2d');
const level = seg($('#ftLevel'), () => {}), side = seg($('#ftSide'), v => { if(online) netSide(+v); else newGame(); });
const me = () => online ? online.me : +side();
const font = (w, px) => `${w} ${Math.round(px)}px ${cssVar('--f-body')}`;
function newGame(){ G = ftNew(); mem = [null, {}, {}]; counted = false; update(); }
const kin = (l, r, u, d, p, k, s) => ({l:keys.has(l), r:keys.has(r), u:keys.has(u), d:keys.has(d), p:keys.has(p), k:keys.has(k), s:keys.has(s)});
const mine = () => { const a = kin('KeyA','KeyD','KeyW','KeyS','KeyF','KeyG','KeyH'), b = kin('ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyK','KeyL','Semicolon'), o = {}; for(const n in a) o[n] = a[n] || b[n]; return o; };
function inputs(){
  if(online) return online.me===1 ? [null, mine(), remote] : [null, remote, mine()];
  const r = [null, null, null], h = me(); r[h] = mine(); r[3-h] = ftAi(G, 3-h, mem[3-h], +level()); return r;
}
const aiSides = () => online ? [null, false, false] : [null, me()!==1, me()!==2];

function loop(t){
  if($('#view-'+ID).hidden){ loopOn = false; return; }
  acc += Math.min(100, t - (last || t)); last = t;
  if(!online || online.host){
    while(acc >= STEP_MS){
      acc -= STEP_MS; ftStep(G, inputs(), aiSides());
      if(online && (frame++ & 1)) send({t:'fts', g:G});   // ponytail: 상태 통째로 보냄(~1KB×30/초). 무거우면 필요한 값만
    }
  } else {
    acc = 0;
    const k = mine(), j = JSON.stringify(k);
    if(j !== sent){ sent = j; send({t:'ftin', k}); }
  }
  if(G.ph==='over' && !counted){ counted = true; G.win===0 ? T.d++ : G.win===me() ? T.w++ : T.l++; }
  if(G.ph!=='over') counted = false;
  if(G.ph + G.rd !== lastPh){ lastPh = G.ph + G.rd; update(); }
  draw(); requestAnimationFrame(loop);
}
function start(){ if(!loopOn){ loopOn = true; last = 0; acc = 0; requestAnimationFrame(loop); } }
handlers.ftin = m => { remote = m.k; };
handlers.ftnew = () => { if(online?.host) newGame(); };
handlers.ftpick = m => { if(online?.host && G.ph==='select'){ const sl = G.sel[3-online.me]; sl.i = m.i; sl.ok = 1; } };
handlers.fts = m => { G = m.g; };
$('#ftNew').onclick = () => { if(online && !online.host) send({t:'ftnew'}); else newGame(); };
// 고르기 화면: 카드 클릭 = 내 캐릭터 결정
const cardAt = (W, H, x, y) => { const n = FT_CH.length+1, w = W/(n+.6), i = Math.floor((x - w*.3)/w); return y > H*.22 && y < H*.62 && i >= 0 && i < n ? i : -1; };
cv.addEventListener('click', e => {
  if(G.ph!=='select') return;
  const r = cv.getBoundingClientRect(), i = cardAt(r.width, r.height, e.clientX - r.left, e.clientY - r.top); if(i < 0) return;
  if(online && !online.host) send({t:'ftpick', i}); else { const sl = G.sel[me()]; sl.i = i; sl.ok = 1; }
});

function update(){
  const st = $('#ftStatus'), m = me(), opp = online ? '상대' : 'AI';
  tally($('#ftTally'), T);
  if(G.ph==='select') setStatus(st, '캐릭터를 고르세요', `←→ 또는 A·D 로 고르고 펀치(F·K)로 결정, 막기(S·↓)로 취소`, tCls(m));
  else if(G.ph==='over'){
    if(!G.win) setStatus(st, '무승부', '펀치를 누르면 캐릭터 고르기');
    else if(G.win===m) setStatus(st, '승리했습니다', `${G.wins[1]} : ${G.wins[2]} · 펀치를 누르면 다시`, tCls(m), true);
    else setStatus(st, `${opp} 승리`, `${G.wins[1]} : ${G.wins[2]} · 펀치를 누르면 다시`, tCls(3-m));
  } else setStatus(st, `라운드 ${G.rd} · 나는 ${FT_CH[G.ch[m]].n}`, `상대 ${FT_CH[G.ch[3-m]].n} · 필살기 ${FT_CH[G.ch[m]].sp.n} (H 또는 ;)`, tCls(m));
}

// 그리기 도우미 (캐릭터 좌표: 발 = 원점, y 위로 +, x 앞으로 +)
const ell = (x, y, rx, ry, col) => { c.beginPath(); c.ellipse(x, y, Math.abs(rx), Math.abs(ry), 0, 0, 7); c.fillStyle = col; c.fill(); };
const ln = (x1, y1, x2, y2, w, col) => { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.lineWidth = w; c.strokeStyle = col; c.lineCap = 'round'; c.stroke(); };
function eyes(x, y, s, mood){
  for(const dx of [-s*1.3, s*1.3]){
    const ex = x + dx;
    if(mood==='ko'){ ln(ex-s, y-s, ex+s, y+s, s*.45, '#111'); ln(ex-s, y+s, ex+s, y-s, s*.45, '#111'); }
    else if(mood==='hit'){ c.beginPath(); c.moveTo(ex - s*Math.sign(dx), y+s); c.lineTo(ex + s*Math.sign(dx)*.6, y); c.lineTo(ex - s*Math.sign(dx), y-s); c.lineWidth = s*.45; c.strokeStyle = '#111'; c.stroke(); }
    else { ell(ex, y, s, s*1.15, '#fff'); ell(ex + s*.35, y, s*.55, s*.65, '#1b1b1b'); ell(ex + s*.15, y + s*.35, s*.2, s*.2, '#fff'); }
  }
}
function drawFighter(f, px, py, k, team, label, alpha){
  const C = FT_CH[f.ch], m = f.mv, r = C.r, h = C.h, ground = f.y <= 0, mood = f.st==='ko' ? 'ko' : f.st==='hit' ? 'hit' : '';
  let pe = 0, ke = 0, sp = 0;   // 펀치·발차기·필살 뻗은 정도
  if(f.st==='atk' && m){ const p = f.mt <= m.st ? -.3*f.mt/m.st : f.mt <= m.st + m.act ? 1 : Math.max(0, 1 - (f.mt - m.st - m.act)/m.rec*1.5); if(m.k==='p') pe = p; else if(m.k==='k') ke = p; else sp = p; }
  const bob = f.st==='idle' ? Math.sin(f.anim*.12)*.025 : f.st==='walk' ? Math.abs(Math.sin(f.anim*.3))*.06 : 0;
  const sq = !ground ? 1.08 : f.st==='guard' ? .88 : 1 + bob, sx = 2 - sq;
  c.save(); c.globalAlpha = alpha || 1; c.translate(px, py); c.scale(k*f.face, -k);
  if(f.rot) { c.translate(0, h*.4); c.rotate(-f.rot*f.face); c.translate(0, -h*.4); }
  if(f.st==='hit') c.rotate(-.18);
  const roll = C.sp.roll && sp > 0 && f.mt > m.st;
  const fx = r*.75 + pe*((m ? m.reach : 1) - r*.5), fy = h*.5;   // 앞 주먹
  const footX = r*.35 + ke*((m ? m.reach : 1.3) - r*.3), footY = .07 + ke*h*.3;
  if(!roll){ ell(-r*.4, .07, .2, .09, C.foot); ell(footX, footY, .2, .09, C.foot); }
  // 뒤 주먹
  if(!roll && f.ch!==2) ell(-r*.75, h*.45, .14, .14, C.fist);
  c.save(); c.scale(sx, sq);
  if(roll){ c.translate(0, r); c.rotate(-f.anim*.45); c.translate(0, -r); }
  if(f.ch===0){   // 젤리
    const w = Math.sin(f.anim*.2)*.04;
    ell(0, h*.5, r*(1+w), h*.5*(1-w), 'rgba(127,220,90,.92)'); ell(-r*.35, h*.72, r*.25, h*.12, 'rgba(255,255,255,.5)');
    eyes(r*.35, h*.58, .07, mood); c.beginPath(); c.arc(r*.35, h*.38, .1, Math.PI+.4, -.4); c.lineWidth = .035; c.strokeStyle = '#234'; c.stroke();
  } else if(f.ch===1){   // 닌자 고양이
    ell(0, h*.48, r, h*.48, C.col);
    for(const ex of [-r*.5, r*.45]){ c.beginPath(); c.moveTo(ex - .17, h*.85); c.lineTo(ex, h*1.12); c.lineTo(ex + .17, h*.85); c.fillStyle = C.col; c.fill(); }
    ln(-r*.95, h*.74, r*.98, h*.74, .1, '#e04646'); ln(-r*.9, h*.74, -r*1.5, h*.62 + Math.sin(f.anim*.3)*.06, .06, '#e04646');
    ell(r*.5, h*.42, r*.38, h*.17, '#f3f0ea'); eyes(r*.35, h*.6, .065, mood); ell(r*.75, h*.47, .05, .04, '#ff8fa0');
    if(sp > 0 && f.mt > m.st){ c.beginPath(); c.arc(r*.5, h*.5, 1.1, -1.2, 1.2); c.lineWidth = .12; c.strokeStyle = 'rgba(255,255,255,.85)'; c.stroke(); }
  } else if(f.ch===2){   // 우산 할머니
    c.beginPath(); c.moveTo(-r, .1); c.quadraticCurveTo(0, h*.95, r, .1); c.fillStyle = C.col; c.fill();
    ell(0, h*.72, r*.62, r*.6, C.fist); ell(-r*.15, h*.72 + r*.55, r*.5, r*.22, '#f4f4f4'); ell(-r*.35, h*.72 + r*.75, r*.25, r*.22, '#f4f4f4');
    eyes(r*.25, h*.75, .05, mood);
    if(!mood) for(const dx of [-.085, .085]){ c.beginPath(); c.arc(r*.25 + dx, h*.75, .075, 0, 7); c.lineWidth = .02; c.strokeStyle = '#5a3a20'; c.stroke(); }
    ell(r*.55, h*.66, .06, .04, '#ff9aa8');
  } else if(f.ch===3){   // 냉장고 로봇
    c.beginPath(); c.roundRect(-r, .1, r*2, h - .1, .16); c.fillStyle = C.col; c.fill(); c.lineWidth = .03; c.strokeStyle = '#9aa7b3'; c.stroke();
    ln(-r, h*.62, r, h*.62, .03, '#9aa7b3'); ln(r*.75, h*.3, r*.75, h*.5, .06, '#9aa7b3');
    if(sp > 0){ c.fillStyle = '#bfe6ff'; c.fillRect(-r*.9, h*.64, r*1.8, h*.32); }
    if(mood) eyes(r*.3, h*.82, .06, mood); else for(const ex of [r*.05, r*.55]){ c.fillStyle = '#29c4ff'; c.fillRect(ex - .07, h*.79, .14, .07); }
    ell(r*.3, h*.7, sp > 0 ? .12 : .08, sp > 0 ? .07 : .02, '#4a5866'); ell(-r*.2, h*.72, .06, .03, '#ffb0c0'); ell(r*.8, h*.72, .05, .03, '#ffb0c0');
  } else if(f.ch===4){   // 오리 복서
    ell(0, h*.48, r, h*.48, C.col); ell(r*.05, h*.3, r*.6, h*.22, '#fff1b0');
    c.beginPath(); c.moveTo(r*.75, h*.66); c.lineTo(r*1.35, h*.6); c.lineTo(r*.75, h*.52); c.fillStyle = '#f08a24'; c.fill();
    eyes(r*.35, h*.74, .06, mood); c.beginPath(); c.moveTo(0, h*.95); c.quadraticCurveTo(.1, h*1.15, .22, h*1.05); c.lineWidth = .04; c.strokeStyle = '#f0b020'; c.stroke();
  } else {   // 수박
    ell(0, r, r, r, C.col);
    c.save(); c.beginPath(); c.arc(0, r, r, 0, 7); c.clip();
    for(const dx of [-.6, -.2, .2, .6]){ c.beginPath(); c.moveTo(dx*r, 0); c.quadraticCurveTo(dx*r*1.6, r, dx*r, r*2); c.lineWidth = .08; c.strokeStyle = '#1d6b2e'; c.stroke(); }
    c.restore(); ln(0, r*2, .05, r*2 + .15, .05, '#6b4a20'); ell(.14, r*2 + .1, .1, .05, '#5cc25a');
    eyes(r*.35, r*1.15, .065, mood); ell(r*.38, r*.75, .13, .06, '#ff5a6a');
  }
  c.restore();
  if(roll){ c.restore(); return; }
  // 앞 주먹 · 무기
  const G2 = f.st==='guard';
  if(f.ch===0 && (sp > 0 || pe > 0)){ const ex = sp > 0 ? r*.6 + sp*(m.reach - .3) : fx; ln(r*.5, fy, ex, fy, sp > 0 ? .22 : .14, 'rgba(127,220,90,.92)'); ell(ex, fy, sp > 0 ? .4 : .15, sp > 0 ? .4 : .15, '#7fdc5a'); }
  else if(f.ch===2){   // 우산: 찌르기, 필살이면 펼침
    const hx = G2 ? r*.6 : r*.5 + pe*.4, ux = hx + .25 + pe*.9;
    ln(hx - .1, fy, ux + .6, fy + (G2 ? .5 : 0), .05, '#7a3d5a'); ell(hx, fy, .1, .1, C.fist);
    if(sp > 0 || G2){ c.beginPath(); c.ellipse(ux + .55, fy + (G2 ? .5 : 0), .2, .65, G2 ? -.5 : 0, -Math.PI/2, Math.PI/2); c.fillStyle = '#ff7eb6'; c.fill(); }
    else { c.beginPath(); c.moveTo(ux, fy + .09); c.lineTo(ux + .55, fy); c.lineTo(ux, fy - .09); c.fillStyle = '#ff7eb6'; c.fill(); }
  } else if(f.ch===4 && sp > 0){ for(let i = 0; i < 3; i++){ const e2 = Math.abs(Math.sin(f.anim*.5 + i*2)); ell(r*.6 + e2*.8, fy + (i-1)*.22, .17, .17, C.fist); } }
  else ell(G2 ? r*.95 : fx, G2 ? h*.6 : fy, f.ch===4 ? .19 : .14, f.ch===4 ? .19 : .14, C.fist);
  if(G2 && f.ch!==2) ell(r*.95, h*.38, f.ch===4 ? .19 : .14, f.ch===4 ? .19 : .14, C.fist);
  c.restore();
  if(f.slow){ c.save(); c.globalAlpha = .35; c.fillStyle = '#9fd8ff'; c.beginPath(); c.ellipse(px, py - h*k*.5, r*k*1.3, h*k*.6, 0, 0, 7); c.fill(); c.restore(); }
  if(f.st==='ko' && ground) for(let i = 0; i < 3; i++){ const a = f.anim*.12 + i*2.1; star(px + Math.cos(a)*k*.5 + f.face*h*k*.6, py - k*.45 + Math.sin(a)*k*.12, k*.1, '#ffd23f'); }
  if(label){ const ty = py - (h + .35)*k; c.font = font(900, k*.26); c.textAlign = 'center'; c.textBaseline = 'bottom'; c.lineWidth = 4; c.strokeStyle = '#fff'; c.strokeText(label, px, ty); c.fillStyle = TEAM[team]; c.fillText(label, px, ty); }
}
function star(x, y, r, col){ c.beginPath(); for(let i = 0; i < 10; i++){ const a = i*Math.PI/5 - Math.PI/2, rr = i%2 ? r*.45 : r; c.lineTo(x + Math.cos(a)*rr, y + Math.sin(a)*rr); } c.fillStyle = col; c.fill(); }
const txt = (s, x, y, px, fill, stroke) => { c.font = font(900, px); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineWidth = px*.18; c.strokeStyle = stroke || 'rgba(0,0,0,.6)'; c.strokeText(s, x, y); c.fillStyle = fill; c.fillText(s, x, y); };

// 무대: 노을 하늘 · 전구 줄 · 관객 · 나무 마루
function drawStage(W, H, gy){
  let g = c.createLinearGradient(0, 0, 0, gy); g.addColorStop(0, '#34387f'); g.addColorStop(1, '#f58fa8');
  c.fillStyle = g; c.fillRect(0, 0, W, gy);
  ell(W*.85, gy*.3, H*.06, H*.06, 'rgba(255,220,150,.85)');
  c.beginPath(); c.moveTo(0, H*.13); c.quadraticCurveTo(W*.25, H*.22, W*.5, H*.14); c.quadraticCurveTo(W*.75, H*.22, W, H*.13); c.lineWidth = 1.5; c.strokeStyle = '#222'; c.stroke();
  const bulbs = ['#ffd23f','#7fdc5a','#ff6b6b','#9fd8ff'];
  for(let i = 0; i < 16; i++){ const t = (i + .5)/16, x = W*t, y = H*(.13 + .06*Math.abs(Math.sin(t*Math.PI*2))); ell(x, y + 4, 4, 5, bulbs[i%4]); }
  const jump = Math.min(8, G.shake*1.5);
  for(let i = 0; i < 26; i++){ const x = (i + .5)*W/26, b = Math.abs(Math.sin(G.tick*.08 + i*1.7))*jump; ell(x, gy - H*.05 - b, H*.04, H*.045, i%2 ? 'rgba(42,36,80,.5)' : 'rgba(59,47,99,.5)'); }
  g = c.createLinearGradient(0, gy, 0, H); g.addColorStop(0, '#d39a62'); g.addColorStop(1, '#a86f3d');
  c.fillStyle = g; c.fillRect(0, gy - H*.02, W, H - gy + H*.02);
  c.strokeStyle = 'rgba(90,50,20,.35)'; c.lineWidth = 1;
  for(let i = 1; i < 4; i++){ c.beginPath(); c.moveTo(0, gy + (H-gy)*i/4); c.lineTo(W, gy + (H-gy)*i/4); c.stroke(); }
}
function drawSelect(W, H){
  drawStage(W, H, H*.86);
  c.fillStyle = 'rgba(15,15,35,.55)'; c.fillRect(0, 0, W, H);
  txt('캐릭터 고르기', W/2, H*.1, H*.08, '#ffcf33');
  const n = FT_CH.length + 1, w = W/(n+.6), ai = aiSides();
  for(let i = 0; i < n; i++){
    const x = w*.3 + i*w, y = H*.22, ch = H*.4, on = [1,2].filter(s => G.sel[s].i===i);
    c.fillStyle = on.length ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.08)'; c.beginPath(); c.roundRect(x + 4, y, w - 8, ch, 10); c.fill();
    on.forEach((s, j) => { c.lineWidth = G.sel[s].ok ? 6 : 3; c.strokeStyle = TEAM[s]; c.beginPath(); c.roundRect(x + 4 + j*5, y + j*5, w - 8 - j*10, ch - j*10, 10); c.stroke(); });
    if(i < FT_CH.length){
      const C = FT_CH[i], k = Math.min(w*.62, ch*.52/C.h);
      drawFighter({ch:i, x:0, y:0, face:1, st:'idle', anim:G.tick + i*20, rot:0}, x + w/2, y + ch*.78, k);
      txt(C.n, x + w/2, y + ch*.9, Math.min(H*.038, w*.15), '#fff');
    } else txt('?', x + w/2, y + ch*.45, H*.14, '#ffcf33'), txt('랜덤', x + w/2, y + ch*.9, H*.038, '#fff');
    for(const s of on) txt(ai[s] ? 'AI' : online ? (s===online.me ? '나' : '상대') : '나', x + w/2 + (s===1 ? -w*.22 : w*.22), y - H*.03, H*.035, TEAM[s], '#fff');
  }
  for(const s of [1,2]){   // 아래: 고른 캐릭터 설명
    const i = G.sel[s].i, x = s===1 ? W*.27 : W*.73, C = FT_CH[i];
    txt(C ? `${C.n} · ${C.feel}` : '랜덤 · 누가 나올까?', x, H*.72, H*.04, TEAM[s], '#fff');
    if(C) txt(`필살기 ${C.sp.n}`, x, H*.79, H*.033, '#fff');
    txt(G.sel[s].ok ? '결정!' : ai[s] ? '' : '←→ 고르기 · 펀치로 결정', x, H*.87, H*.03, G.sel[s].ok ? '#ffcf33' : '#ddd');
  }
}
function draw(){
  if(cv.offsetParent === null) return;
  const [W, H] = fitRect(cv, c);
  if(G.ph==='select' || !G.f[1]) return drawSelect(W, H);
  const k = W/FT.W, gy = H*.86, X = x => x*k, Y = y => gy - y*k;
  c.save();
  if(G.shake > .5) c.translate((Math.random()-.5)*G.shake*2, (Math.random()-.5)*G.shake*2);
  drawStage(W, H, gy);
  for(const s of [1,2]){ const f = G.f[s], C = FT_CH[f.ch], hh = Math.min(1, f.y/3); ell(X(f.x), gy + 4, C.r*k*(1 - hh*.4), C.r*k*.2*(1 - hh*.4), 'rgba(60,30,10,.35)'); c.lineWidth = 3; c.strokeStyle = TEAM[s]; c.stroke(); }
  for(const p of G.pr){   // 바람 · 얼음 입김
    const x = X(p.x), y = Y(p.y), R = k*.35;
    if(p.m.kind==='wind') for(let i = 0; i < 3; i++){ c.beginPath(); c.arc(x - Math.sign(p.vx)*i*R*.6, y, R*(1 - i*.25), p.t*.4 + i, p.t*.4 + i + 4.5); c.lineWidth = 4; c.strokeStyle = i ? 'rgba(255,190,220,.8)' : '#fff'; c.stroke(); }
    else { for(let i = 0; i < 4; i++) ell(x - Math.sign(p.vx)*i*R*.5, y + Math.sin(p.t*.3 + i)*R*.2, R*(1 - i*.15), R*.8*(1 - i*.15), `rgba(170,225,255,${.9 - i*.18})`); star(x, y, R*.4, '#fff'); }
  }
  const ai = aiSides();
  for(const s of [2,1]){
    const f = G.f[s], win = (G.ph==='ko' || G.ph==='over') && f.st!=='ko' && G.f[3-s].st==='ko';
    if(f.st==='atk' && f.mv.dash && f.mt > f.mv.st) for(let n = 3; n >= 1; n--) drawFighter(f, X(f.x - f.vx*n*3), Y(f.y), k, s, '', .18*(4-n)/3);   // 돌진 잔상
    drawFighter(f, X(f.x), Y(f.y + (win ? Math.abs(Math.sin(G.tick*.15))*.4 : 0)), k, s, ai[s] ? 'AI' : online ? (s===online.me ? '나' : '상대') : '나');
  }
  for(const e of G.fx){   // 맞은 자리: 별 터짐 + 말풍선 + 숫자
    const x = X(e.x), y = Y(e.y) - e.t*1.2, a = Math.max(0, 1 - e.t/50);
    c.globalAlpha = a;
    if(e.n && e.t < 10){ c.strokeStyle = '#fff'; c.lineWidth = 3; for(let i = 0; i < 8; i++){ const an = i*Math.PI/4, r1 = k*.15 + e.t*k*.04, r2 = r1 + k*.25; ln(x + Math.cos(an)*r1, y + Math.sin(an)*r1, x + Math.cos(an)*r2, y + Math.sin(an)*r2, 3, '#fff6c0'); } }
    const s = (e.big ? k*.6 : k*.38)*(1 + Math.max(0, 6 - e.t)*.06);
    txt(e.txt, x, y - k*.3, s, e.col, '#5a2a10');
    if(e.n) txt('-' + e.n, x + k*.6, y - k*.75, k*.26, '#ff5a5a', '#fff');
    c.globalAlpha = 1;
  }
  c.restore();
  // 위쪽 표시: 체력 · 게이지 · 판 수 · 시간
  const bw = W*.38, bh = H*.045, ty = H*.05;
  for(const s of [1,2]){
    const f = G.f[s], C = FT_CH[f.ch], x0 = s===1 ? W*.04 : W*.96 - bw, hp = f.hp/f.mx, low = hp < .3;
    c.fillStyle = '#1a1a2a'; c.beginPath(); c.roundRect(x0 - 3, ty - 3, bw + 6, bh + 6, 8); c.fill();
    c.fillStyle = low && G.tick % 20 < 10 ? '#ff4040' : hp < .5 ? '#ffb020' : '#5fe06a';
    const fw = bw*hp; c.beginPath(); c.roundRect(s===1 ? x0 + bw - fw : x0, ty, Math.max(0, fw), bh, 6); c.fill();
    c.font = font(800, H*.035); c.textBaseline = 'top'; c.textAlign = s===1 ? 'left' : 'right'; c.fillStyle = '#fff';
    c.fillText(`${C.n}`, s===1 ? x0 : x0 + bw, ty + bh + 6);
    const mw = bw*.55, mx = s===1 ? x0 : x0 + bw - mw, my = ty + bh + H*.055, full = f.m >= 100;   // 필살 게이지
    c.fillStyle = '#1a1a2a'; c.fillRect(mx, my, mw, H*.022);
    c.fillStyle = full ? (G.tick % 16 < 8 ? '#ffcf33' : '#fff') : '#c89bff'; c.fillRect(s===1 ? mx : mx + mw - mw*f.m/100, my, mw*f.m/100, H*.022);
    if(full) txt('필살 준비!', s===1 ? mx + mw + H*.08 : mx - H*.08, my + H*.011, H*.028, '#ffcf33');
    for(let i = 0; i < 2; i++){ const cx = s===1 ? x0 + bw - 10 - i*20 : x0 + 10 + i*20; ell(cx, ty + bh + H*.045, 7, 7, i < G.wins[s] ? '#ffcf33' : '#333'); }
    if(G.cb[s].n >= 2 && G.cb[s].t) txt(`${G.cb[s].n} 콤보!`, s===1 ? W*.16 : W*.84, H*.32, H*.06*(1 + Math.max(0, G.cb[s].t - 62)*.04), '#ffcf33');
  }
  txt(String(Math.ceil(G.tm/60)), W/2, ty + bh*.6, H*.075, G.tm < 600 ? '#ff6b6b' : '#fff');
  if(G.ph==='intro') txt(G.pt > 40 ? `라운드 ${G.rd}` : '싸워라!', W/2, H*.42, H*.13, G.pt > 40 ? '#fff' : '#ffcf33');
  if(G.ph==='ko'){
    if(G.slow){ c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(0, 0, W, H*.04); c.fillRect(0, H*.96, W, H*.04); }
    txt(G.msg, W/2, H*.42, H*(.16 + Math.max(0, G.pt - FT.KO + 15)*.01), '#ff5a5a', '#fff');
  }
  if(G.ph==='over'){
    const w = G.win, m = me();
    txt(!w ? '무승부!' : w===m ? '이겼다!' : online ? '상대 승리!' : 'AI 승리!', W/2, H*.4, H*.15, w ? TEAM[w] : '#fff', '#fff');
    if(G.pt > 90) txt('펀치를 누르면 다시', W/2, H*.56, H*.045, '#fff');
  }
}
addEventListener('resize', draw);
update();
})();
