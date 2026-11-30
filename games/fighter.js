/* ================= 격투 ================= */
// 1:1 옆모습 격투. 3판 2선승, 한 판 60초. 화면은 three.js 3D(카트처럼 고정 버전 CDN), 판정·AI는 아래 SIM 블록(DOM·three 없음 → node 자체 점검이 이 블록만 떼어 돌림)
// 온라인은 배구처럼 방장이 판정을 돌리고 상태를 보내고, 손님은 키만 보냄 (메시지 접두사 ft)
/*SIM*/
const FT = {W:12, G:.013, T:60*60, KO:150, IN:100};
// 캐릭터: hp 체력 · spd 걷기 · jmp 점프 · r 몸 반폭 · h 키 · fr 공격 속도 배수(작을수록 빠름) · pw 힘 · rch 팔 길이 · gd 막기 시 받는 비율 · wt 밀림
const FT_CH = [
  {n:'젤리', feel:'말랑 탱탱, 팔이 쭉쭉 늘어나요', col:'#7fdc5a', hp:98, spd:.075, jmp:.29, r:.5, h:1.05, rch:1.12,
    sp:{n:'쭈욱 펀치', st:12, act:8, rec:22, dmg:24, reach:5.2, kb:.2, lift:.16, stun:44, txt:'쭈우욱!'}},
  {n:'닌자 고양이', feel:'제일 빠르고 가벼운 암살냥', col:'#ff4d6d', hp:100, spd:.11, jmp:.27, r:.45, h:1.1, fr:.9, pw:.95,
    sp:{n:'번개 베기', st:8, act:16, rec:20, dmg:22, reach:1.1, dash:.45, kb:.14, lift:.14, stun:40, txt:'슈왁!'}},
  {n:'우산 할머니', feel:'느리지만 세고 막기 달인', col:'#ff8fd0', hp:112, spd:.052, jmp:.22, r:.5, h:1.25, fr:1.2, pw:1.1, rch:1.35, gd:.05,
    sp:{n:'우산 돌풍', st:14, act:2, rec:26, proj:{vx:.17, dmg:20, kb:.32, lift:.1, stun:40, kind:'wind', txt:'휘이잉!'}}},
  {n:'냉장고 로봇', feel:'무겁고 튼튼, 얼리는 입김', col:'#7fe3ff', hp:136, spd:.052, jmp:.2, r:.55, h:1.6, fr:1.1, pw:1.3, wt:.55,
    sp:{n:'꽁꽁 입김', st:12, act:2, rec:22, proj:{vx:.13, dmg:14, kb:.06, stun:30, slow:200, kind:'ice', txt:'꽁꽁!'}}},
  {n:'오리 복서', feel:'튼튼한 몸에 꽥꽥 연타', col:'#ffd23f', hp:112, spd:.085, jmp:.25, r:.48, h:1.1, fr:.95, pw:.95, rch:1.05,
    sp:{n:'꽥꽥 러시', st:6, act:36, rec:20, dmg:4, multi:6, reach:1.3, dash:.07, kb:.04, stun:14, txt:'꽥!'}},
  {n:'수박', feel:'데굴데굴 굴러 박치기', col:'#ff5a6a', hp:108, spd:.07, jmp:.24, r:.58, h:1.16, pw:1.02, rch:1.08,
    sp:{n:'데굴데굴', st:10, act:48, rec:20, dmg:7, multi:8, reach:.7, dash:.22, kb:.26, lift:.06, stun:20, txt:'쿵!', roll:1}},
];
const FT_P = {st:4, act:3, rec:9, dmg:6, reach:1.05, kb:.05, stun:16, hs:5, sh:1.5, txt:'퍽!'};
const FT_K = {st:7, act:4, rec:14, dmg:9, reach:1.3, kb:.09, stun:20, hs:8, sh:3, txt:'빡!'};
function ftMove(ch, k){   // k: 'p' 펀치 · 'k' 발차기 · 's' 필살
  const C = FT_CH[ch];
  if(k==='s') return {...C.sp, k, sp:true, hs:12, sh:10};
  const b = k==='p' ? FT_P : FT_K, f = C.fr || 1;
  return {...b, k, st:Math.round(b.st*f), rec:Math.round(b.rec*f), dmg:b.dmg*(C.pw||1), reach:b.reach*(C.rch||1)};
}
const ftSpRange = ch => { const m = FT_CH[ch].sp; return m.proj ? 12 : m.reach + (m.dash||0)*m.act*.6 + .5; };
function ftFighter(ch, s, m){ const C = FT_CH[ch]; return {ch, x: s===1 ? 3.5 : FT.W-3.5, y:0, vx:0, vy:0, face: s===1 ? 1 : -1, hp:C.hp, mx:C.hp, m:m||0, st:'idle', t:0, mv:null, mt:0, lh:-99, slow:0, rot:0, anim:0}; }
function ftNew(){ return {ph:'select', sel:[null, {i:0, ok:0}, {i:1, ok:0}], f:[null, null, null], ch:[0,0,0], rd:0, wins:[0,0,0], tm:FT.T, pt:0,
  stop:0, slow:0, shake:0, fx:[], pr:[], combo:[0,0,0], cb:[null, {n:0, t:0}, {n:0, t:0}], msg:'', tick:0, win:0, prev:[null, {}, {}], nfx:0, stg:0}; }
function ftRound(G){
  G.rd++; for(const s of [1,2]) G.f[s] = ftFighter(G.ch[s], s, G.f[s] && G.f[s].m);   // 필살 게이지는 다음 판으로 이어짐
  G.tm = FT.T; G.ph = 'intro'; G.pt = FT.IN; G.pr = []; G.fx = []; G.combo = [0,0,0]; G.msg = '';
}
// 효과 기록: 그리기 쪽이 id로 새 것만 골라 터뜨림. e = {k:'hit'|'blk'|'sp'|'ko', s:때린 자리, hv:세기 0~2, pj:발사체, mk:기술}
const ftFx = (G, x, y, txt, col, n, big, e) => { G.fx.push({x, y, txt, col, n, big, t:0, id:++G.nfx, ...e}); if(G.fx.length > 12) G.fx.shift(); };
// 맞히기: a가 b를 m으로 (s = a 자리, dir = 밀리는 방향)
function ftHit(G, a, b, m, s, dir){
  const B = FT_CH[b.ch], pj = m.kind ? 1 : 0;
  if(b.inv > 0) return;   // 날아간 뒤 일어나는 동안은 무적 (무한 연타 방지)
  let dmg = m.dmg * (a.hp < a.mx*.25 ? 1.15 : 1);   // 막판 분노: 체력 적으면 조금 셈
  if(b.st==='guard'){
    dmg *= m.sp ? .35 : (B.gd || .15); b.t = m.sp ? 20 : 10; b.vx = dir*(m.kb||.05)*.7;
    G.stop = 3; ftFx(G, b.x, b.y + B.h*.7, '막음!', '#9fd8ff', 0, 0, {k:'blk', s, hv:m.sp ? 2 : 0, pj, mk:m.k});
  } else {
    G.combo[s]++; dmg *= Math.max(.5, 1 - (G.combo[s]-1)*.08);
    const pop = G.combo[s] >= 3 && !m.multi;   // 3콤보면 날려서 끊고 잠깐 무적
    b.st = 'hit'; b.t = m.stun || 16; b.mv = null; b.vx = dir*(m.kb||.05)*(B.wt||1)*(pop ? 2 : 1); b.vy = pop ? .17 : (m.lift||0);
    if(b.vy) b.y = Math.max(b.y, .01);
    if(pop) b.inv = b.t + 60;
    if(m.slow) b.slow = m.slow;
    G.stop = m.hs || 4; G.shake = Math.max(G.shake, m.sh || 1.5);
    G.cb[s] = {n:G.combo[s], t:70};
    ftFx(G, b.x - dir*.2, b.y + B.h*.65, m.txt || '퍽!', m.sp ? '#ffcf33' : '#fff', Math.max(1, Math.round(dmg)), m.sp, {k:'hit', s, hv:m.sp ? 2 : m.k==='k' ? 1 : 0, pj, mk:m.k});
  }
  b.hp = Math.max(0, b.hp - dmg);
  a.m = Math.min(100, a.m + dmg*1.6);
  b.m = Math.min(100, b.m + dmg*(b.hp < b.mx*.3 ? 2.6 : 1.2));   // 역전용: 밀릴수록 게이지가 빨리 참
  if(b.hp <= 0 && G.ph==='fight'){
    b.st = 'ko'; b.vx = dir*.13; b.vy = .27; b.y = Math.max(b.y, .01); b.slow = 0;
    G.ph = 'ko'; G.pt = FT.KO; G.slow = 70; G.stop = 18; G.shake = 14; G.wins[s]++; G.msg = 'K.O.!';
    ftFx(G, b.x, b.y + B.h, '쾅!', '#ff5a5a', 0, true, {k:'ko', s});
  }
}
function ftStart(f, k){ f.st = 'atk'; f.mv = ftMove(f.ch, k); f.mt = 0; f.lh = -99; }
function ftFighterStep(G, f, o, k, e, s){
  const C = FT_CH[f.ch], ground = f.y <= 0, sm = f.slow ? .55 : 1;
  if(f.slow) f.slow--;
  f.anim++;
  if(f.inv > 0) f.inv--;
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
    if(e.s && f.m >= 100){ f.m = 0; ftStart(f, 's'); ftFx(G, f.x, f.y + C.h + .5, C.sp.n + '!', '#ffcf33', 0, true, {k:'sp', s}); G.stop = 26; }   // 필살기: 잠깐 멈춰 연출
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
    if(G.sel[1].ok && G.sel[2].ok){ if(++G.pt > 40){ for(const s of [1,2]){ const i = G.sel[s].i; G.ch[s] = i < FT_CH.length ? i : Math.random()*FT_CH.length|0; } G.stg = Math.random()*3|0; G.f = [null, null, null]; ftRound(G); } }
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
addGame({id:ID, title:'격투', desc:'3D 캐릭터 골라 펀치·킥·필살기, 3판 2선승', tag:'AI · 친구 대전', wide:true, keys:true,
  svg:`<svg viewBox="0 0 160 110"><defs><linearGradient id="ftSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b2f6b"/><stop offset=".7" stop-color="#ff8a5c"/><stop offset="1" stop-color="#ffc27a"/></linearGradient></defs>
    <rect width="160" height="110" fill="url(#ftSky)"/><circle cx="128" cy="62" r="14" fill="#ffe2a0" opacity=".9"/>
    <g fill="#3a2550" opacity=".85"><rect x="0" y="48" width="18" height="30"/><rect x="20" y="38" width="14" height="40"/><rect x="36" y="54" width="20" height="24"/><rect x="104" y="44" width="16" height="34"/><rect x="142" y="50" width="18" height="28"/></g>
    <rect y="78" width="160" height="32" fill="#8d7f78"/><path d="M0 86H160M0 97H160" stroke="#776a64"/>
    <g fill="#2a2450"><circle cx="10" cy="72" r="5"/><circle cx="24" cy="70" r="5"/><circle cx="138" cy="71" r="5"/><circle cx="151" cy="72" r="5"/></g>
    <g stroke="#2c3160" stroke-linecap="round"><path d="M50 92 L56 76 L52 60" stroke-width="5"/><path d="M58 92 L58 76" stroke-width="5"/><path d="M54 52 L72 50" stroke-width="5"/><path d="M50 54 L44 64" stroke-width="5"/></g>
    <circle cx="54" cy="42" r="9" fill="#2c3160"/><path d="M47 36 l2 -9 l5 6z M58 34 l4 -8 l2 9z" fill="#2c3160"/><rect x="47" y="39" width="15" height="4" rx="2" fill="#f3efe6"/><path d="M50 50 q-8 2 -12 8" stroke="#e23b3f" stroke-width="3" fill="none"/>
    <circle cx="75" cy="50" r="3.6" fill="#f3efe6"/>
    <g transform="translate(104 0) scale(-1 1)"><path d="M0 92 L4 78 M8 92 L8 78" stroke="#ff8a1f" stroke-width="3"/><path d="M-4 60 Q6 52 12 62 L10 78 L-2 78 Z" fill="#ffd23f"/><rect x="-3" y="72" width="16" height="9" rx="3" fill="#d62d36"/>
      <circle cx="4" cy="46" r="10" fill="#ffd23f"/><ellipse cx="-6" cy="47" rx="6" ry="2.4" fill="#ff8a1f"/><circle cx="0" cy="44" r="1.8" fill="#15151c"/><path d="M-3 40 l5 2" stroke="#15151c" stroke-width="1.6"/>
      <path d="M8 60 L20 66" stroke="#ffd23f" stroke-width="5" stroke-linecap="round"/><circle cx="22" cy="68" r="6" fill="#e0303a"/></g>
    <path d="M72 36 l4 -10 l3 9 l8 -6 l-3 10 l10 1 l-9 5 l6 7 l-10 -2 l-1 9 l-5 -8 l-6 6 l1 -9 l-10 -1 l9 -5z" fill="#ffcf33" stroke="#fff" stroke-width="1.2"/>
    <text x="80" y="104" font-size="12" text-anchor="middle" fill="#fff" font-weight="900" stroke="#5a2a10" stroke-width=".7">퍽!</text></svg>`,
  html:`<div class="board-box"><div style="position:relative;width:min(100%,calc(74vh*16/9));aspect-ratio:16/9;margin:0 auto">
      <canvas id="ftGl" style="position:absolute;inset:0;width:100%;height:100%;border-radius:10px;background:#0d1013"></canvas>
      <canvas id="ftHud" style="position:absolute;inset:0;width:100%;height:100%;border-radius:10px;box-shadow:0 18px 40px rgba(0,0,0,.45)" aria-label="격투 무대"></canvas></div></div>
    <aside class="side">
      <div class="status" id="ftStatus"><div class="who"></div><div class="sub"></div></div>
      <div class="group"><span class="label">그래픽</span>
        <div class="seg" id="ftGfx"><button data-v="1" aria-pressed="true">고급</button><button data-v="0">빠름</button></div></div>
      <div class="row"><button class="btn primary" id="ftNew">캐릭터 다시 고르기</button></div>
      <div class="tally" id="ftTally"></div>
      <div class="note">화면이 버벅이면 그래픽을 '빠름'으로.</div>
    </aside>`,
  setup:{levels:true, opts:[{id:'side', label:'내 자리', side:true, choices:[['1','왼쪽 빨강'],['2','오른쪽 파랑']]}]},
  show:() => { ftLoadLib(); start(); }, reset:() => newGame()});

const gl = $('#ftGl'), hud = $('#ftHud'), hc = hud.getContext('2d');
const level = () => CFG[ID].level, side = () => CFG[ID].side;
const gfx = seg($('#ftGfx'), () => ftGfxApply());
const me = () => online ? online.me : +side();
function newGame(){ G = ftNew(); mem = [null, {}, {}]; counted = false; update(); }
const kin = (l, r, u, d, p, k, s) => ({l:keys.has(l), r:keys.has(r), u:keys.has(u), d:keys.has(d), p:keys.has(p), k:keys.has(k), s:keys.has(s)});
const mine = () => { const a = kin('KeyA','KeyD','KeyW','KeyS','KeyF','KeyG','KeyH'), b = kin('ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyK','KeyL','Semicolon'), o = {}; for(const n in a) o[n] = a[n] || b[n]; return o; };
function inputs(){
  if(online) return online.me===1 ? [null, mine(), remote] : [null, remote, mine()];
  const r = [null, null, null], h = me(); r[h] = mine(); r[3-h] = ftAi(G, 3-h, mem[3-h], +level()); return r;
}
// 이름표: AI · 나 · 온라인이면 닉네임
const tagOf = s => aiSides()[s] ? 'AI' : online ? (netNames()[s === online.me ? online.seat : online.seat ? 0 : 1] || (s === online.me ? '나' : '상대')) : '나';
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
// 고르기 화면: 카드 클릭 = 내 캐릭터 결정 (카드 자리는 그릴 때 cards에 기록)
let cards = [];
hud.addEventListener('click', e => {
  if(G.ph!=='select') return;
  const r = hud.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, c = cards.find(c => x > c.x && x < c.x + c.w && y > c.y && y < c.y + c.h);
  if(!c) return;
  if(online && !online.host) send({t:'ftpick', i:c.i}); else { const sl = G.sel[me()]; sl.i = c.i; sl.ok = 1; }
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

// ---------- three.js 화면 ----------
const CDN = 'https://cdn.jsdelivr.net/npm/three@0.160.0/';
let THREE = null, R3 = null, err = '', loading = null, FONT = '', HW = 0, HH = 0, prevT = 0;
// 애드온도 전부 jsDelivr +esm 빌드 → 같은 three 모듈 하나를 공유
function ftLoadLib(){
  if(loading) return;
  const add = ['geometries/RoundedBoxGeometry', 'environments/RoomEnvironment', 'utils/BufferGeometryUtils', 'postprocessing/EffectComposer', 'postprocessing/RenderPass', 'postprocessing/UnrealBloomPass', 'postprocessing/OutputPass', 'postprocessing/ShaderPass'];
  loading = Promise.all([CDN + '+esm', ...add.map(f => CDN + 'examples/jsm/' + f + '.js/+esm')].map(u => import(u)))
    .then(m => { THREE = m[0]; ftInit3(m); })
    .catch(e => { console.warn(e); err = THREE ? 'WebGL을 쓸 수 없는 브라우저예요. 크롬·엣지 최신판으로 열어 주세요.' : '3D 엔진을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.'; });
}
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const M4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V3(sx, sy, sz));
function prep(geo, m, col){   // 합치기 전: 인덱스 없애고 옮기고 꼭짓점 색 칠함
  const g = geo.index ? geo.toNonIndexed() : geo.clone(); if(m) g.applyMatrix4(m);
  const c = new THREE.Color(col ?? '#fff'), n = g.attributes.position.count, a = new Float32Array(n*3);
  for(let i = 0; i < n; i++){ a[i*3] = c.r; a[i*3+1] = c.g; a[i*3+2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
const merge = gs => R3.BGU.mergeGeometries(gs, false);
const gc = (k, f) => { let g = R3.gc.get(k); if(!g){ g = f(); R3.gc.set(k, g); } return g; };   // 지오메트리 공유 캐시
function ftTex(w, h, draw, rep = true){   // 캔버스로 그린 텍스처
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if(rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const noise = (X, w, h, n, f) => { for(let i = 0; i < n; i++){ X.fillStyle = f(Math.random()); X.fillRect(Math.random()*w, Math.random()*h, 1 + Math.random()*2.5, 1 + Math.random()*2.5); } };
function ftTextures(){
  const T = {}, R = Math.random;
  T.concrete = ftTex(512, 512, (X, w, h) => {   // 옥상 바닥 타일 (한 장 = 4m)
    X.fillStyle = '#9b8f88'; X.fillRect(0, 0, w, h); noise(X, w, h, 9000, r => `rgba(${r < .5 ? '60,52,50' : '200,190,180'},${.05 + r*.1})`);
    for(let i = 0; i < 9; i++){ X.fillStyle = `rgba(70,55,50,${.05 + R()*.08})`; X.beginPath(); X.ellipse(R()*w, R()*h, 20 + R()*60, 10 + R()*40, R()*3, 0, 7); X.fill(); }
    X.fillStyle = 'rgba(60,50,48,.55)'; for(let i = 0; i < 4; i++){ X.fillRect(i*w/4, 0, 3, h); X.fillRect(0, i*h/4, w, 3); }
  });
  T.dirt = ftTex(512, 512, (X, w, h) => {   // 공터 흙바닥
    X.fillStyle = '#b08a5e'; X.fillRect(0, 0, w, h); noise(X, w, h, 14000, r => r < .5 ? `rgba(110,80,50,${.2 + r*.3})` : `rgba(215,185,140,${.15 + r*.2})`);
    for(let i = 0; i < 160; i++){ X.fillStyle = ['#8a8580', '#c9c0b0', '#6e5a45'][i%3]; X.beginPath(); X.ellipse(R()*w, R()*h, 1.5 + R()*3, 1 + R()*2, R()*3, 0, 7); X.fill(); }
    for(let i = 0; i < 26; i++){ const x = R()*w, y = R()*h; X.strokeStyle = `rgba(${70 + R()*40|0},${120 + R()*40|0},50,.8)`; X.lineWidth = 1.4; for(let j = 0; j < 9; j++){ X.beginPath(); X.moveTo(x + j*2 - 8, y); X.lineTo(x + j*2 - 8 + (R()-.5)*6, y - 6 - R()*8); X.stroke(); } }
  });
  T.wood = ftTex(512, 512, (X, w, h) => {   // 체육관 마루 (가로 널)
    for(let i = 0; i < 16; i++){ X.fillStyle = `hsl(${30 + R()*6},${48 + R()*12}%,${58 + R()*9}%)`; X.fillRect(0, i*h/16, w, h/16); X.fillStyle = 'rgba(90,50,20,.35)'; X.fillRect(0, i*h/16, w, 1.5); const o = R()*w; X.fillRect(o, i*h/16, 1.5, h/16); }
    noise(X, w, h, 6000, r => `rgba(120,70,30,${r*.12})`);
  });
  T.win = ftTex(64, 128, (X, w, h) => { X.fillStyle = '#241c3a'; X.fillRect(0, 0, w, h); for(let y = 4; y < h; y += 12) for(let x = 4; x < w; x += 12){ X.fillStyle = R() < .5 ? `hsl(${35 + R()*20},95%,${60 + R()*25}%)` : '#2e2648'; X.fillRect(x, y, 7, 8); } });
  T.block = ftTex(256, 128, (X, w, h) => { X.fillStyle = '#b7b2a8'; X.fillRect(0, 0, w, h); for(let r = 0; r < 4; r++) for(let c = -1; c < 5; c++){ const x = c*64 + (r%2)*32; X.fillStyle = `hsl(40,6%,${62 + R()*10}%)`; X.fillRect(x + 2, r*32 + 2, 60, 28); } noise(X, w, h, 3000, r => `rgba(60,60,60,${r*.15})`); });
  T.graf = ftTex(1024, 256, (X, w, h) => {   // 담벼락 낙서
    const cols = ['#ff5a6e', '#3fc1ff', '#ffd23f', '#7be36a', '#c58cff'];
    for(let i = 0; i < 14; i++){ X.fillStyle = cols[i%5] + '99'; X.beginPath(); X.ellipse(R()*w, h*.3 + R()*h*.6, 30 + R()*70, 20 + R()*40, R()*3, 0, 7); X.fill(); }
    X.font = 'bold 120px Jua, sans-serif'; X.textAlign = 'center'; X.textBaseline = 'middle'; X.lineJoin = 'round';
    X.lineWidth = 18; X.strokeStyle = '#2a2450'; X.strokeText('공터 챔피언', w/2, h/2 + 8); X.fillStyle = '#ffcf33'; X.fillText('공터 챔피언', w/2, h/2 + 8);
    X.font = 'bold 60px Jua, sans-serif'; X.lineWidth = 10; X.strokeText('퍽!', w*.12, h*.3); X.fillStyle = '#ff5a6e'; X.fillText('퍽!', w*.12, h*.3); X.strokeText('빡!', w*.88, h*.7); X.fillStyle = '#3fc1ff'; X.fillText('빡!', w*.88, h*.7);
  }, false);
  T.board = ftTex(512, 192, (X, w, h) => {   // 체육관 전광판
    X.fillStyle = '#0c0f16'; X.fillRect(0, 0, w, h); X.font = 'bold 54px Jua, sans-serif'; X.textAlign = 'center'; X.textBaseline = 'middle';
    X.fillStyle = '#ffcf33'; X.fillText('말랑 격투 대회', w/2, h*.3); X.fillStyle = '#ff5a5a'; X.fillText('홈 07', w*.25, h*.72); X.fillStyle = '#5ab6ff'; X.fillText('원정 05', w*.75, h*.72);
  }, false);
  T.rind = ftTex(512, 256, (X, w, h) => {   // 수박 껍질 줄무늬 (구 uv: 가로 = 둘레)
    X.fillStyle = '#5fbf4a'; X.fillRect(0, 0, w, h); noise(X, w, h, 5000, r => `rgba(${r < .5 ? '40,120,40' : '150,215,110'},${.25})`);
    X.strokeStyle = '#1d5e26'; X.lineCap = 'round';
    for(let i = 0; i < 12; i++){ const x0 = i*w/12; X.lineWidth = 14 + R()*6; X.beginPath(); for(let y = 0; y <= h; y += 8) X.lineTo(x0 + Math.sin(y*.09 + i)*7 + Math.sin(y*.23)*3, y); X.stroke(); }
  });
  T.floral = ftTex(256, 256, (X, w, h) => { X.fillStyle = '#9b6fd0'; X.fillRect(0, 0, w, h); for(let i = 0; i < 60; i++){ const x = R()*w, y = R()*h, c = ['#ffd6ec', '#fff3b0', '#ffffff'][i%3]; for(let k = 0; k < 5; k++){ X.fillStyle = c; X.beginPath(); X.arc(x + Math.cos(k*1.26)*5, y + Math.sin(k*1.26)*5, 3.5, 0, 7); X.fill(); } X.fillStyle = '#ffb347'; X.beginPath(); X.arc(x, y, 2.5, 0, 7); X.fill(); } });
  T.knit = ftTex(128, 128, (X, w, h) => { X.fillStyle = '#f49ac0'; X.fillRect(0, 0, w, h); X.strokeStyle = 'rgba(160,40,90,.35)'; X.lineWidth = 2; for(let y = 0; y < h; y += 8) for(let x = 0; x < w; x += 8){ X.beginPath(); X.moveTo(x, y); X.lineTo(x + 4, y + 6); X.lineTo(x + 8, y); X.stroke(); } });
  T.dots = ftTex(128, 128, (X, w, h) => { X.fillStyle = '#ff6fae'; X.fillRect(0, 0, w, h); X.fillStyle = '#fff'; for(let y = 0; y < 4; y++) for(let x = 0; x < 4; x++){ X.beginPath(); X.arc(x*32 + (y%2)*16 + 8, y*32 + 16, 6, 0, 7); X.fill(); } });
  T.glow = ftTex(128, 128, (X, w, h) => { const g = X.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.25, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); X.fillStyle = g; X.fillRect(0, 0, w, h); }, false);
  T.burst = ftTex(256, 256, (X, w, h) => { X.translate(128, 128); for(let i = 0; i < 16; i++){ const a = i/16*Math.PI*2, l = i%2 ? 90 : 124; X.fillStyle = 'rgba(255,255,255,.95)'; X.beginPath(); X.moveTo(Math.cos(a - .06)*30, Math.sin(a - .06)*30); X.lineTo(Math.cos(a)*l, Math.sin(a)*l); X.lineTo(Math.cos(a + .06)*30, Math.sin(a + .06)*30); X.fill(); } const g = X.createRadialGradient(0, 0, 0, 0, 0, 44); g.addColorStop(0, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)'); X.fillStyle = g; X.beginPath(); X.arc(0, 0, 44, 0, 7); X.fill(); }, false);
  T.slash = ftTex(256, 256, (X, w, h) => { const g = X.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.6, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,1)'); X.fillStyle = g; X.beginPath(); X.arc(128, 128, 120, -1.3, 1.3); X.arc(100, 128, 96, 1.2, -1.2, true); X.fill(); }, false);
  T.ring = ftTex(128, 128, (X, w, h) => { const g = X.createRadialGradient(64, 64, 30, 64, 64, 62); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.7, 'rgba(255,255,255,.95)'); g.addColorStop(1, 'rgba(255,255,255,0)'); X.fillStyle = g; X.fillRect(0, 0, w, h); }, false);
  return T;
}

function ftInit3(m){
  const [, {RoundedBoxGeometry}, {RoomEnvironment}, BGU, {EffectComposer}, {RenderPass}, {UnrealBloomPass}, {OutputPass}, {ShaderPass}] = m;
  const r = new THREE.WebGLRenderer({canvas:gl, antialias:true, powerPreference:'high-performance'});
  r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(34, 16/9, .1, 500);
  const pm = new THREE.PMREMGenerator(r), env = pm.fromScene(new RoomEnvironment(r), .04).texture; pm.dispose();
  scene.environment = env;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1), sun = new THREE.DirectionalLight(0xffffff, 2.5), back = new THREE.DirectionalLight(0xffffff, 1), aura = new THREE.PointLight(0xffffff, 0, 7, 1.5);
  sun.castShadow = true; Object.assign(sun.shadow.camera, {left:-10, right:10, top:7, bottom:-5, near:1, far:60}); sun.shadow.bias = -.0004; sun.shadow.normalBias = .02;
  scene.add(hemi, sun, sun.target, back, back.target, aura);
  // 후처리: 블룸 + 필살기 때 색 번짐·주변 어둡게
  const composer = new EffectComposer(r), bloom = new UnrealBloomPass(new THREE.Vector2(480, 270), .5, .35, 1.6);
  const post = new ShaderPass({uniforms:{tDiffuse:{value:null}, amt:{value:0}, dark:{value:0}, ctr:{value:new THREE.Vector2(.5, .5)}},
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'uniform sampler2D tDiffuse;uniform float amt,dark;uniform vec2 ctr;varying vec2 vUv;void main(){vec2 d=vUv-ctr;vec2 o=d*amt;vec4 c=texture2D(tDiffuse,vUv);c.r=texture2D(tDiffuse,vUv+o).r;c.b=texture2D(tDiffuse,vUv-o).b;float r=length(d*vec2(1.78,1.));c.rgb*=1.-dark*smoothstep(.1,.5,r);gl_FragColor=c;}'});
  composer.addPass(new RenderPass(scene, cam)); composer.addPass(bloom); composer.addPass(post); composer.addPass(new OutputPass());
  R3 = {r, scene, cam, hemi, sun, back, aura, composer, bloom, post, RB:RoundedBoxGeometry, BGU, gc:new Map(), models:{}, stages:[], stage:-1, hq:1, size:'',
    seen:0, kick:0, chroma:0, cine:null, ko:null, conf:0, hev:[], cam0:null, v:[null, ftV(), ftV()], selT:0};
  R3.tex = ftTextures(); ftFxInit(); ftGfxApply();
}
function ftGfxApply(){
  if(!R3) return;
  R3.hq = +gfx(); R3.size = '';
  R3.sun.shadow.mapSize.set(R3.hq ? 2048 : 1024, R3.hq ? 2048 : 1024); R3.sun.shadow.map?.dispose(); R3.sun.shadow.map = null;
  for(const k in R3.models){ const M = R3.models[k]; if(M.jm) M.jl.forEach(o => o.material = M.jm[R3.hq ? 0 : 1]); }   // 젤리: 고급 = 투과 재질
}
const ftV = () => ({R:null, P:null, snap:0, hk:'p', flash:0, wv:0, wb:0, chip:1, chipD:0, aura:0, tr:[], st:'', t:0, dust:0, land:0, hp:0});

// ---------- 캐릭터 (코드로 만든 모델 · 관절 계층 + 손발 IK) ----------
// hip 골반 높이 · th 허벅지 · sh 정강이 · ah 발목 높이 · hw 다리 간격 · tH 골반→어깨 · sw 어깨 반폭 · up 위팔 · fo 아래팔 · nk 목 · hc 회전 중심 · ln0 기본 굽음
// top 키 · bw 몸 반폭(맞는 자리) · str 팔다리 최대 늘임 · idle 기본 자세 · tool 손에 든 것 길이
const FT_SPEC = [
  {hip:.74, th:.34, sh:.34, ah:.06, hw:.13, tH:.42, sw:.24, up:.27, fo:.27, nk:.18, hc:.95, top:1.6, bw:.22, str:1.3, idle:{h0:[.55,.05], h1:[.35,.22]}},
  {hip:.86, th:.4, sh:.4, ah:.06, hw:.1, tH:.46, sw:.17, up:.3, fo:.29, nk:.15, hc:1, top:1.76, bw:.17, str:1.22, idle:{hy:-.14, ln:.22, h0:[.62,-.12], h1:[.12,-.3], f0:[.32,0], f1:[-.34,0]}},
  {hip:.59, th:.26, sh:.27, ah:.06, hw:.09, tH:.42, sw:.16, sx:.02, up:.26, fo:.25, nk:.11, hc:.78, ln0:.42, top:1.42, bw:.2, str:1.1, tool:.62, idle:{cn:1, hy:-.05, h0:[.62,-.55], h1:[-.25,-.55], f0:[.2,0], f1:[-.2,0]}},
  {hip:.84, th:.37, sh:.38, ah:.09, hw:.17, tH:.66, sw:.36, up:.32, fo:.32, nk:.06, hc:1.15, top:2.02, bw:.26, str:1.15, idle:{hy:-.04, h0:[.45,-.05], h1:[.32,.1]}},
  {hip:.76, th:.34, sh:.37, ah:.05, hw:.11, tH:.42, sw:.21, up:.26, fo:.25, nk:.15, hc:.95, top:1.62, bw:.2, str:1.22, idle:{hy:-.1, h0:[.55,.05], h1:[.4,.15]}},
  {hip:.5, th:.21, sh:.23, ah:.06, hw:.13, tH:.56, sw:.39, up:.22, fo:.21, nk:-.06, hc:1, top:1.6, bw:.38, str:1.35, ball:.5, idle:{h0:[.55,.18], h1:[.45,.28]}},
];
// 재질에 팀 테두리빛(rim)·맞을 때 하얀 번쩍(flash) 끼워 넣기 (모든 재질이 같은 셰이더를 공유)
const ftHook = U => s => { s.uniforms.rimC = U.rimC; s.uniforms.rimK = U.rimK; s.uniforms.flash = U.flash;
  s.fragmentShader = 'uniform vec3 rimC;\nuniform float rimK,flash;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{float fr=1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);totalEmissiveRadiance+=rimC*(rimK*fr*fr*fr)+vec3(flash);}'); };
function ftSkel(S){   // 뼈대: root(위치·좌우) → spin(넘어짐·구르기) → body → hips → torso(머리·팔) / 다리
  const G3 = () => new THREE.Group(), R = {S, root:G3(), spin:G3(), body:G3(), hips:G3(), torso:G3(), head:G3()};
  R.root.add(R.spin); R.spin.add(R.body); R.spin.position.y = S.hc; R.body.position.y = -S.hc;
  R.body.add(R.hips); R.hips.position.y = S.hip; R.hips.add(R.torso); R.torso.add(R.head); R.head.position.y = S.tH + S.nk;
  R.arm = [1, -1].map(z => { const a = {sh:G3(), el:G3(), hd:G3()}; a.sh.position.set(S.sx || 0, S.tH, z*S.sw); R.torso.add(a.sh); a.sh.add(a.el); a.el.position.y = -S.up; a.el.add(a.hd); a.hd.position.y = -S.fo; return a; });
  R.leg = [1, -1].map(z => { const l = {hp:G3(), kn:G3(), ft:G3()}; l.hp.position.z = z*S.hw; R.hips.add(l.hp); l.hp.add(l.kn); l.kn.position.y = -S.th; l.kn.add(l.ft); l.ft.position.y = -S.sh; return l; });
  R.tipH = new THREE.Object3D(); R.tipH.position.y = -.12; R.arm[0].hd.add(R.tipH);
  R.tipF = new THREE.Object3D(); R.tipF.position.set(.13, -.02, 0); R.leg[0].ft.add(R.tipF);
  return R;
}
function ftModel(ch, n){
  const key = ch + ':' + n; if(R3.models[key]) return R3.models[key];
  const U = {rimC:{value:new THREE.Color()}, rimK:{value:0}, flash:{value:0}}, hook = ftHook(U), RBG = R3.RB, S = FT_SPEC[ch], R = ftSkel(S), PI = Math.PI;
  R.ch = ch; R.U = U; R.ex = {}; R.wob = [];
  const rim = m => { m.onBeforeCompile = hook; m.envMapIntensity = .55; return m; };
  const std = (c, r = .6, mt = 0, o) => rim(new THREE.MeshStandardMaterial({color:c, roughness:r, metalness:mt, ...o}));
  const phy = (c, r = .4, o) => rim(new THREE.MeshPhysicalMaterial({color:c, roughness:r, ...o}));
  const add = (geo, mat, par, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.scale.set(sx, sy, sz); o.castShadow = o.receiveShadow = true; par.add(o); return o; };
  const sph = (r, a = 18, b = 12) => gc(`s${r},${a}`, () => new THREE.SphereGeometry(r, a, b));
  const rb = (w, h, d, r) => gc(`rb${w},${h},${d},${r}`, () => new RBG(w, h, d, 3, r));
  const cyl = (a, b, h, s = 14) => gc(`c${a},${b},${h},${s}`, () => new THREE.CylinderGeometry(a, b, h, s));
  const cone = (r, h) => gc(`k${r},${h}`, () => new THREE.ConeGeometry(r, h, 14));
  const tor = (r, t, arc = PI*2) => gc(`t${r},${t},${arc}`, () => new THREE.TorusGeometry(r, t, 8, 28, arc));
  const lathe = (k, pts) => gc(k, () => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 24));
  // 팔다리 토막: 위(0)에서 아래(-L)로, 양 끝에 관절 공
  const seg = (r1, r2, L) => gc(`g${r1},${r2},${L}`, () => merge([new THREE.CylinderGeometry(r1, r2, L, 16, 1, true).translate(0, -L/2, 0), new THREE.SphereGeometry(r1, 16, 10), new THREE.SphereGeometry(r2, 16, 10).translate(0, -L, 0)]));
  const limbs = (ua, fa, th, sh, hand, foot) => {
    R.arm.forEach((a, i) => { a.um = add(seg(ua[0], ua[1], S.up), ua[2], a.sh); a.fm = add(seg(fa[0], fa[1], S.fo), fa[2], a.el); hand(a.hd, i); });
    R.leg.forEach((l, i) => { l.tm = add(seg(th[0], th[1], S.th), th[2], l.hp); l.sm = add(seg(sh[0], sh[1], S.sh), sh[2], l.kn); foot(l.ft, i); });
  };
  // 눈: 머리 중심(cx,cy) 반지름 rr 표면에 둘. az 좌우 벌림 · el 높이각 · er 크기. N 보통 · X 기절 눈
  const eyes = (par, cx, cy, rr, az, el, er, o = {}) => {
    const gn = [], gx = [], ps = [], q = new THREE.Quaternion();
    for(const s of [1, -1]){
      const a = s*az + (o.turn ?? .1), nv = V3(Math.cos(el)*Math.cos(a), Math.sin(el), Math.cos(el)*Math.sin(a)), p = nv.clone().multiplyScalar(rr*(o.d || .94)).add(V3(cx, cy, 0));
      q.setFromUnitVectors(V3(0, 0, 1), nv); ps.push({p, nv});
      const mm = new THREE.Matrix4().compose(p, q, V3(1, 1, 1)), M = (...a) => mm.clone().multiply(M4(...a));
      if(o.led){ gn.push(prep(new THREE.BoxGeometry(er*1.6, er*.9, er*.5), mm, '#fff')); }
      else gn.push(prep(new THREE.SphereGeometry(er, 16, 12), M(0, 0, 0, 0, 0, 0, 1, 1.18, .55), o.white || '#fbfbf6'), prep(new THREE.SphereGeometry(er*.6, 14, 10), M(0, -er*.06, er*.36, 0, 0, 0, 1, 1.15, .55), o.pupil || '#16161e'), prep(new THREE.SphereGeometry(er*.2, 8, 6), M(er*.22, er*.34, er*.62), '#ffffff'));
      for(const r of [.8, -.8]) gx.push(prep(new THREE.BoxGeometry(er*2.1, er*.42, er*.3), M(0, 0, er*.3, 0, 0, r), o.led ? '#fff' : '#16161e'));
    }
    const c = ps[0].p.clone().add(ps[1].p).multiplyScalar(.5), mat = o.led || new THREE.MeshStandardMaterial({vertexColors:true, roughness:.18});
    const mk = gs => { const g = merge(gs); g.translate(-c.x, -c.y, -c.z); const e = new THREE.Mesh(g, mat); e.position.copy(c); par.add(e); return e; };
    const e = {N:mk(gn), X:mk(gx), ps}; e.X.visible = false; R.eye = e; return e;
  };
  const face = (par, p, nv, mesh) => { mesh.position.copy(p); mesh.quaternion.setFromUnitVectors(V3(0, 0, 1), nv); par.add(mesh); return mesh; };
  const chain = (par, x, y, z, n, len, geo, mat, tip) => { const out = []; let p = par; for(let i = 0; i < n; i++){ const j = new THREE.Group(); j.position.set(i ? -len : x, i ? 0 : y, i ? 0 : z); p.add(j); add(i === n-1 && tip ? tip[0] : geo, i === n-1 && tip ? tip[1] : mat, j, -len/2, 0, 0); out.push(j); p = j; } return out; };
  if(ch === 0){   // 젤리: 투명 말랑 몸 + 빨간 머리띠
    const jm = [phy(0x5fe048, .08, {transmission:1, thickness:.55, ior:1.3, attenuationColor:new THREE.Color(0x2a9a1a), attenuationDistance:.5, clearcoat:1, clearcoatRoughness:.04}),
      phy(0x5fe048, .1, {transparent:true, opacity:.86, clearcoat:1, clearcoatRoughness:.04})];
    const J = jm[R3.hq ? 0 : 1], red = std(0xe8333b, .5), dk = std(0x1f6a1a, .3);
    R.jm = jm; R.jl = [];
    const j = (...a) => { const o = add(...a); R.jl.push(o); return o; };
    R.wob.push(j(gc('jt', () => new THREE.CapsuleGeometry(.2, .2, 8, 20)), J, R.torso, 0, .22, 0, 0, 0, 0, 1, 1, .88));
    j(sph(.16), J, R.hips, 0, .02, 0, 0, 0, 0, 1.15, .8, 1.15);
    R.wob.push(j(sph(.25, 28, 18), J, R.head, 0, .06, 0, 0, 0, 0, 1, .93, .98));
    for(const z of [1, -1]) j(sph(.085), J, R.head, -.04, .27, z*.15);
    j(sph(.1), J, R.head, .19, -.03, .04, 0, 0, 0, .75, .62, 1);
    add(tor(.25, .032), red, R.head, 0, .14, 0, PI/2 + .12, 0, 0);
    for(const r of [-.5, -1.1]) add(rb(.2, .06, .025, .012), red, R.head, -.3, .1, 0, 0, 0, r);
    for(const [x, y, z, s] of [[.05, .3, .05, .035], [-.06, .2, -.04, .025], [.02, .12, .08, .02], [-.03, .38, .02, .02]]){ const b = add(sph(s, 10, 8), std(0xeaffe0, .1, 0, {emissive:0x335522}), R.torso, x, y, z); b.castShadow = false; }
    const e = eyes(R.head, 0, .07, .25, .36, .12, .056);
    face(R.head, e.ps[0].p.clone().lerp(e.ps[1].p, .5).add(V3(.02, -.13, 0)), V3(1, -.2, .35).normalize(), new THREE.Mesh(tor(.045, .012, PI), dk)).rotateZ(PI);
    limbs([.075, .07, J], [.07, .065, J], [.09, .08, J], [.08, .075, J], p => j(sph(.1), J, p, 0, -.06, 0), p => j(rb(.21, .1, .15, .045), J, p, .05, -.025, 0));
  } else if(ch === 1){   // 닌자 고양이: 남색 복면·귀·빨간 목도리·꼬리
    const nv = std(0x2b3062, .85), wh = std(0xf3efe6, .7), rd = std(0xe23b3f, .55), pk = std(0xff8fa3, .5), dk = std(0x1a1d38, .7);
    add(gc('ct', () => new THREE.CapsuleGeometry(.15, .26, 6, 16)), nv, R.torso, 0, .26, 0, 0, 0, 0, .9, 1, 1.05);
    add(sph(.14), nv, R.hips, 0, .02, 0, 0, 0, 0, 1, .8, 1.15);
    add(tor(.15, .03), rd, R.hips, 0, .06, 0, PI/2);
    add(sph(.2, 26, 18), nv, R.head, 0, .05, 0, 0, 0, 0, 1.05, .95, 1.05);
    add(sph(.17, 26, 12), wh, R.head, .05, .07, 0, 0, 0, 0, .95, .42, 1.18);   // 복면 틈 (눈 자리)
    for(const z of [1, -1]){ add(cone(.075, .17), nv, R.head, -.03, .25, z*.11, z*.35); add(cone(.045, .1), pk, R.head, -.01, .24, z*.115, z*.35); }
    eyes(R.head, .05, .07, .2, .34, .03, .042, {d:1.02});
    add(sph(.022), pk, R.head, .215, .0, .03);
    for(const z of [1, -1]) for(const k of [-1, 0, 1]) add(gc('wh', () => new THREE.BoxGeometry(.15, .006, .006)), wh, R.head, .15, -.03 + k*.02, z*.13, 0, -z*.35, k*.18);
    add(tor(.13, .045), rd, R.torso, 0, S.tH - .02, 0, PI/2);
    R.ex.scarf = chain(R.torso, -.1, S.tH - .03, .05, 3, .13, rb(.13, .03, .07, .012), rd);
    R.ex.tail = chain(R.hips, -.12, .02, 0, 5, .1, gc('tl', () => new THREE.CapsuleGeometry(.032, .07, 4, 8).rotateZ(PI/2)), nv, [gc('tl', () => 0), wh]);
    limbs([.055, .05, nv], [.05, .045, nv], [.075, .06, nv], [.058, .045, nv], p => add(rb(.1, .1, .1, .04), wh, p, 0, -.05, 0), p => add(rb(.17, .07, .09, .03), dk, p, .04, -.03, 0));
  } else if(ch === 2){   // 우산 할머니: 굽은 등·숄·꽃무늬 원피스·안경·우산
    const dr = std(0xffffff, .8, 0, {map:R3.tex.floral}), sk = std(0xf5cfb0, .6), hr = std(0xf4f4f6, .9), sw = std(0xffffff, .95, 0, {map:R3.tex.knit, side:THREE.DoubleSide}), shoe = std(0x7a2f3a, .5), st = std(0xd8c2a6, .7), gd = std(0xd4a84a, .25, .9), wd = std(0x4a2e22, .5);
    add(gc('gt', () => new THREE.CapsuleGeometry(.16, .2, 6, 16)), dr, R.torso, 0, .2, 0, 0, 0, 0, 1.05, 1, 1.1);
    add(sph(.15), dr, R.torso, -.08, .3, 0, 0, 0, 0, 1, .9, 1.1);
    add(lathe('gs', [[.25, -.2], [.23, -.1], [.15, .02], [.08, .1]]), sw, R.torso, .02, S.tH, 0, 0, 0, -.2);
    add(lathe('gk', [[.27, -.36], [.25, -.3], [.19, -.1], [.15, .06]]), dr, R.hips);
    add(sph(.19, 26, 18), sk, R.head, 0, .04, 0);
    add(gc('gh', () => new THREE.SphereGeometry(.2, 24, 12, 0, PI*2, 0, 1.25)), hr, R.head, -.03, .05, 0, 0, 0, .55);
    add(sph(.09), hr, R.head, -.13, .2, 0);
    const e = eyes(R.head, 0, .05, .19, .36, .08, .036, {d:1});
    for(const {p, nv} of e.ps){ face(R.head, p.clone().addScaledVector(nv, .02), nv, new THREE.Mesh(tor(.047, .008), gd)); add(sph(.035), std(0xff9aa8, .6), R.head, p.x - .01, p.y - .07, p.z*1.05, 0, 0, 0, .5, .6, 1); }
    face(R.head, V3(.17, -.07, .07), V3(1, -.3, .4).normalize(), new THREE.Mesh(tor(.03, .008, PI), std(0xb0485a, .5))).rotateZ(PI);
    limbs([.045, .04, dr], [.035, .032, sk], [.05, .042, st], [.042, .036, st], p => add(sph(.05), sk, p, 0, -.04, 0), p => add(rb(.15, .07, .09, .03), shoe, p, .04, -.03, 0));
    const u = R.ex.umb = new THREE.Group(); R.arm[0].hd.add(u); u.position.y = -.02;   // 우산 (평소엔 지팡이)
    add(cyl(.013, .013, .64, 8), wd, u, 0, -.32, 0); add(tor(.05, .013, PI), wd, u, .05, .02, 0, 0, 0, 0);
    R.ex.umbC = add(gc('uc', () => new THREE.ConeGeometry(.06, .38, 12).rotateX(PI)), std(0xffffff, .6, 0, {map:R3.tex.dots}), u, 0, -.38, 0);
    R.ex.umbO = add(gc('uo', () => new THREE.SphereGeometry(.42, 22, 8, 0, PI*2, 0, .95).rotateX(PI)), std(0xffffff, .6, 0, {map:R3.tex.dots, side:THREE.DoubleSide}), u, 0, -.24, 0);
    add(sph(.022), gd, u, 0, -.65, 0);
    R.tipU = new THREE.Object3D(); R.tipU.position.y = -.66; u.add(R.tipU);
  } else if(ch === 3){   // 냉장고 로봇: 하얀 법랑 몸·문·손잡이·냉동칸·입김 구멍·LED 눈
    const en = phy(0xeef2f6, .2, {clearcoat:1, clearcoatRoughness:.08}), mt = std(0x9aa6b2, .3, .9), dk = std(0x2f3843, .5, .4), chr = std(0xeef3f8, .1, 1);
    const led = new THREE.MeshBasicMaterial({color:new THREE.Color(.5, 2.6, 3.2)}), ice = new THREE.MeshBasicMaterial({color:new THREE.Color(1.1, 2.2, 3)});
    add(rb(.46, .8, .6, .07), en, R.torso, 0, .3, 0);
    add(rb(.03, .46, .56, .012), en, R.torso, .235, .16, 0); add(rb(.035, .24, .035, .012), chr, R.torso, .265, .24, .22);
    for(const [y, z, c] of [[.3, -.1, 0xff5a6e], [.1, .05, 0x3fc1ff], [.22, -.18, 0xffd23f]]) add(cyl(.035, .035, .015, 12), std(c, .4), R.torso, .255, y, z, 0, 0, PI/2);
    for(let k = 0; k < 3; k++) add(rb(.03, .025, .44, .01), dk, R.torso, .24, -.04 + k*.035, 0);
    R.ex.door = new THREE.Group(); R.ex.door.position.set(.235, .55, -.28); R.torso.add(R.ex.door);   // 냉동칸 문 (경첩 = 먼 쪽)
    add(rb(.04, .23, .56, .012), en, R.ex.door, 0, 0, .28); add(rb(.035, .035, .16, .012), chr, R.ex.door, .03, -.07, .4);
    R.ex.ice = add(rb(.02, .19, .5, .01), ice, R.torso, .2, .55, 0); R.ex.ice.visible = false;
    add(rb(.34, .14, .42, .04), mt, R.hips, 0, -.02, 0);
    for(const z of [1, -1]) add(sph(.09), mt, R.torso, 0, S.tH, z*S.sw);
    add(cyl(.06, .07, .1), mt, R.head, 0, .02, 0);
    add(rb(.32, .27, .36, .06), en, R.head, 0, .16, 0); add(rb(.05, .13, .3, .03), dk, R.head, .155, .18, 0);
    eyes(R.head, .1, .19, .1, .62, 0, .045, {led, d:1, turn:0});
    for(let k = 0; k < 3; k++) add(rb(.02, .014, .17, .006), dk, R.head, .165, .065 + k*.025, 0);
    add(cyl(.01, .01, .14, 6), mt, R.head, -.04, .35, 0); add(sph(.03), new THREE.MeshBasicMaterial({color:new THREE.Color(3, .6, .5)}), R.head, -.04, .43, 0);
    limbs([.065, .065, mt], [.07, .08, mt], [.1, .09, mt], [.09, .11, mt], p => add(rb(.15, .14, .15, .03), dk, p, 0, -.07, 0), p => add(rb(.27, .1, .19, .03), dk, p, .05, -.04, 0));
  } else if(ch === 4){   // 오리 복서: 노란 몸·부리·성난 눈썹·빨간 반바지·권투 장갑
    const yl = std(0xffd23f, .75), yb = std(0xfff0b0, .8), bk = std(0xff8a1f, .4), wt = std(0xffffff, .5), bl = std(0x16161e, .5);
    const sr = phy(0xd62d36, .3, {sheen:1, sheenColor:new THREE.Color(0xff9090), clearcoat:.4}), gv = phy(0xe0303a, .22, {clearcoat:1, clearcoatRoughness:.08});
    add(lathe('dt', [[0, -.02], [.15, 0], [.16, .1], [.21, .28], [.18, .4], [0, .47]]), yl, R.torso, 0, 0, 0, 0, 0, 0, 1, 1, .95);
    add(sph(.13), yb, R.torso, .09, .2, 0, 0, 0, 0, .55, 1, 1);
    add(lathe('ds', [[.21, -.21], [.2, -.15], [.18, 0], [.165, .1]]), sr, R.hips); add(tor(.168, .026), wt, R.hips, 0, .09, 0, PI/2);
    add(cone(.07, .15), yl, R.hips, -.19, .1, 0, 0, 0, 1.2);
    add(sph(.23, 26, 18), yl, R.head, 0, .06, 0);
    add(sph(.11), bk, R.head, .24, .02, .03, 0, 0, -.1, 1.35, .32, .95); add(sph(.09), bk, R.head, .22, -.04, .03, 0, 0, .12, 1.2, .25, .85);
    for(const k of [-1, 0, 1]) add(gc('tf', () => new THREE.CapsuleGeometry(.018, .08, 4, 6)), yl, R.head, -.02 + k*.04, .31, 0, 0, 0, -.35 + k*.35);
    const e = eyes(R.head, 0, .07, .23, .34, .16, .048);
    for(const {p, nv} of e.ps) face(R.head, p.clone().addScaledVector(nv, .02).add(V3(0, .055, 0)), nv, new THREE.Mesh(gc('br', () => new THREE.BoxGeometry(.09, .022, .02)), bl)).rotateZ(p.z > 0 ? -.35 : .35);
    limbs([.07, .06, yl], [.06, .055, yl], [.06, .045, yl], [.035, .03, bk], p => { add(sph(.13), gv, p, 0, -.11, 0, 0, 0, 0, 1.1, 1, 1.05); add(sph(.05), gv, p, .06, -.07, .08); add(cyl(.075, .08, .06), wt, p, 0, -.01, 0); }, p => add(rb(.23, .04, .17, .015), bk, p, .06, -.03, 0));
  } else {   // 수박: 줄무늬 몸 = 얼굴, 잎사귀 모자, 가는 팔다리
    const rn = phy(0xffffff, .32, {map:R3.tex.rind, clearcoat:.7, clearcoatRoughness:.18}), lf = std(0x3fae4a, .6, 0, {side:THREE.DoubleSide}), stm = std(0x7a5a2a, .7), vn = std(0x2f7d35, .6), wt = std(0xffffff, .5), sn = std(0xe8423c, .4);
    R.wob.push(add(sph(.42, 36, 24), rn, R.torso, 0, .5, 0, 0, 0, 0, .95, 1.22, .95));
    const e = eyes(R.head, 0, .14, .4, .32, .14, .065, {d:1.02});
    const mo = face(R.head, V3(.36, -.1, .1), V3(.92, -.25, .3).normalize(), new THREE.Mesh(sph(.11), std(0xff4f5e, .35))); mo.scale.set(1, .55, .25);
    for(const k of [-1, 0, 1]) add(sph(.012, 6, 4), std(0x111111, .4), mo, k*.04, -.02 + Math.abs(k)*.01, .1, 0, 0, 0, 1, 1.6, 1);
    const hat = new THREE.Group(); hat.position.set(-.02, 1.02, 0); hat.rotation.z = .25; R.torso.add(hat);
    for(let k = 0; k < 4; k++) add(sph(.16), lf, hat, Math.cos(k*1.57)*.08, 0, Math.sin(k*1.57)*.08, 0, -k*1.57, .25, 1, .16, .55);
    add(tor(.05, .016, 4.5), stm, hat, 0, .08, 0);
    limbs([.032, .03, vn], [.03, .028, vn], [.036, .032, vn], [.032, .03, vn], p => add(sph(.075), wt, p, 0, -.05, 0), p => { add(rb(.17, .08, .11, .03), sn, p, .04, -.02, 0); add(rb(.18, .025, .12, .01), wt, p, .04, -.065, 0); });
  }
  R.root.traverse(o => { if(o.isMesh && R.eye && (o === R.eye.N || o === R.eye.X)) o.castShadow = false; });
  R.root.visible = false; R3.scene.add(R.root); R3.models[key] = R;
  return R;
}

// ---------- 자세 (손 = 어깨 기준 팔 길이 단위, 발 = 바닥 기준 다리 길이 단위) ----------
const EZ = t => { t = clamp(t, 0, 1); return t*t*(3 - 2*t); }, EO = t => 1 - (1 - clamp(t, 0, 1))**3;
const pz = (S, o) => Object.assign({hx:0, hy:-.07, ln:.08, tw:0, hd:0, h0:[.5, 0], h1:[.3, .12], f0:[.22, 0], f1:[-.26, 0], sa:1, sl:1, rl:0, tk:0, op:0, dr:0, fs:1, cl:0, cn:0}, S.idle, o);
function pmix(a, b, t){ const r = {}; for(const k in a){ const x = a[k], y = b[k] ?? x; r[k] = Array.isArray(x) ? [x[0] + (y[0] - x[0])*t, x[1] + (y[1] - x[1])*t] : x + (y - x)*t; } return r; }
function handRel(S, P, x, y, tool = 0){   // 바닥 기준 점(x 앞, y 위) → 어깨 기준 손 위치 (팔 길이 단위)
  const Lg = S.th + S.sh, A = S.up + S.fo, L = P.ln + (S.ln0 || 0), c = Math.cos(L), s = Math.sin(L), hx = P.hx*Lg, hy = S.hip + P.hy*Lg, sx = S.sx || 0;
  let dx = x - (hx + sx*c + S.tH*s), dy = y - (hy - sx*s + S.tH*c); const d = Math.hypot(dx, dy);
  if(tool && d > .01){ const k = Math.max(.25, d - tool)/d; dx *= k; dy *= k; }
  return [(dx*c - dy*s)/A, (dx*s + dy*c)/A];
}
function ik2(a, b, dx, dy, bend){   // 두 마디 IK: bend -1 팔(팔꿈치 뒤로) · +1 다리(무릎 앞으로)
  const d = clamp(Math.hypot(dx, dy), Math.abs(a - b) + 1e-3, a + b - 1e-4), ph = Math.atan2(dx, -dy);
  const al = Math.acos(clamp((a*a + d*d - b*b)/(2*a*d), -1, 1)), be = Math.acos(clamp((a*a + b*b - d*d)/(2*a*b), -1, 1));
  return bend > 0 ? [ph + al, -(Math.PI - be)] : [ph - al, Math.PI - be];
}
// 시뮬 상태 → 목표 자세. o = 상대, oS = 상대 체격, v = 그리기 상태. 반환 {P, snap}
function ftPose(f, o, R, oS, v, win){
  const S = R.S, t = f.anim, m = f.mv, ch = f.ch, gnd = f.y <= 0, Lg = S.th + S.sh;
  const bob = Math.sin(t*(ch === 4 ? .22 : .12));
  let P = pz(S, {}), snap = 0;
  if(f.st === 'atk' || f.st === 'guard' || f.st === 'hit' || f.st === 'ko' || win || f.y > 0) P.cn = 0;
  P.hy += bob*(ch === 0 ? .035 : .02); P.h0 = [P.h0[0], P.h0[1] + bob*.03]; P.h1 = [P.h1[0], P.h1[1] + bob*.025];
  const dist = o ? (o.x - f.x)*f.face : 2;
  if(win){
    const j = Math.abs(Math.sin(t*.14));
    P = pmix(P, {hy:-.04 + j*.06, ln:-.12, hd:-.25, h0:[.1, .98], h1:ch === 3 ? [.15, .95] : [.3, -.2], f0:[.18, 0], f1:[-.2, 0], op:ch === 2 ? 1 : 0}, 1);
  } else if(f.st === 'ko'){
    if(!gnd){ const fl = Math.sin(t*.9); P = pmix(P, {hy:0, ln:-.7, hd:-.7, tw:.4, h0:[-.1 + fl*.25, .72], h1:[.5, .6 - fl*.25], f0:[.6, .5 + fl*.15], f1:[.15, .25], sa:1}, 1); }
    else P = pmix(P, {hy:0, ln:0, hd:-.35, h0:[.55, .3], h1:[-.35, .5], f0:[.38, .18], f1:[-.12, .05]}, 1);
  } else if(f.st === 'hit'){
    const w = Math.min(1, f.t/8), body = v.hk === 'k';
    const H = body ? {hx:-.1, hy:-.16, ln:.75, hd:.45, tw:.25, h0:[.25, -.32], h1:[.12, -.28], f0:[.14, 0], f1:[-.4, 0]}
      : {hx:-.12, hy:-.06, ln:-.55, hd:-.6, tw:-.4, h0:[.0, .52], h1:[-.48, .22], f0:[.4, .12], f1:[-.3, 0]};
    if(!gnd){ H.ln = -.85; H.f0 = [.45, .35]; H.f1 = [.12, .25]; }
    P = pmix(P, H, w); P.ln += (body ? .3 : -.35)*v.snap; P.hd += (body ? .3 : -.4)*v.snap; P.hx -= .12*v.snap;
  } else if(f.st === 'guard'){
    P = pmix(P, {hy:-.17, ln:.3 - (f.t > 0 ? .15 : 0), hd:.15, h0:[.32, .34], h1:[.24, .38], f0:[.34, 0], f1:[-.36, 0], op:1}, 1);
    if(ch === 2) P.h0 = [.62, .12];
  } else if(f.st === 'atk' && m){
    const st = m.st, act = m.act, sm = f.slow ? .55 : 1, mt = f.mt, rec = Math.max(1, (st + act + m.rec)/sm - st - act);
    const ph = mt <= st ? 0 : mt <= st + act ? 1 : 2, a = ph === 0 ? mt/Math.max(1, st) : ph === 1 ? (mt - st)/act : (mt - st - act)/rec;
    const hitY = (k) => clamp(o.y - f.y + oS.top*k, S.hip*.75, S.hip + S.tH*1.3);
    let W, X;
    if(m.k === 'p'){
      W = {hx:-.06, tw:-.35, ln:.02, hy:-.1, h0:[.08, .06], h1:[.3, .2]};
      X = {hx:.16, tw:.35, ln:.28, hy:-.1, h1:[.22, .18], f0:[.42, 0], f1:[-.24, 0], sa:S.str};
      X.h0 = handRel(S, pmix(P, X, 1), clamp(dist - oS.bw*.7, .4, m.reach + .3), hitY(.8), S.tool);
    } else if(m.k === 'k'){
      W = {ln:-.12, hy:-.05, f0:[.32, .42], h0:[.38, .25], h1:[.2, .3]};
      X = {hx:.12, ln:-.38, hy:.02, tw:.2, h0:[-.15, .12], h1:[.38, .3], f1:[-.18, 0], sl:S.str};
      X.f0 = [(clamp(dist - oS.bw*.6, .5, m.reach + .25) - .12)/Lg, (clamp(o.y - f.y + oS.top*.55, S.hip*.7, S.hip*1.4) - S.ah)/Lg];
    } else if(ch === 0){   // 쭈욱 펀치: 팔을 끝까지 늘려 큰 주먹
      W = {hx:-.12, ln:-.12, tw:-.5, hy:-.16, h0:[-.3, .05], fs:1.5};
      X = {hx:.2, ln:.3, tw:.4, hy:-.08, f0:[.5, 0], sa:30, fs:2.6};
      X.h0 = handRel(S, pmix(P, X, 1), clamp(dist - oS.bw*.5, .5, m.reach + .3), hitY(.7));
    } else if(ch === 1){   // 번개 베기: 낮게 돌진하며 아래→위로 할퀴기
      const ang = -.7 + EO(a)*2.3;
      W = {hy:-.26, ln:.5, h0:[-.3, -.25], h1:[.3, -.1], f0:[.45, 0], f1:[-.48, 0]};
      X = {hy:-.22, ln:.38, hx:.1, h0:[Math.cos(ang), Math.sin(ang)], h1:[-.4, -.1], f0:[.5, 0], f1:[-.55, .12], sa:1.25, cl:1};
    } else if(ch === 2){   // 우산 돌풍: 우산 펼쳐 앞으로 내밀기
      W = {op:1, h0:[-.15, .35], ln:-.25, tw:-.3, hy:-.06};
      X = {op:1, h0:[.95, .1], ln:.12, hx:.1, tw:.3, sa:1.1};
    } else if(ch === 3){   // 꽁꽁 입김: 냉동칸 문 열고 앞으로
      W = {dr:1, ln:-.28, hd:-.3, h0:[.2, .32], h1:[.1, .36]};
      X = {dr:1, ln:.25, hd:.2, h0:[.6, -.2], h1:[.5, -.25], hx:.08};
    } else if(ch === 4){   // 꽥꽥 러시: 양손 번갈아 연타
      const k = (mt >> 1) % 2, tg = handRel(S, pmix(P, {hx:.1, ln:.3}, 1), clamp(dist - oS.bw*.7, .4, 1.6), hitY(.75));
      W = {hy:-.14, ln:.2, h0:[.2, .3], h1:[.1, .35]};
      X = {hx:.1, ln:.3, hy:-.12 + (k ? .03 : 0), tw:k ? .35 : -.25, sa:S.str, h0:k ? tg : [.2, .3], h1:k ? [.15, .3] : tg, f0:[.4, 0], f1:[-.3, 0]};
    } else {   // 데굴데굴: 몸을 말고 굴러감
      W = {tk:1, hy:-.25, ln:.45, h0:[.3, -.35], h1:[.2, -.3]};
      X = {tk:1, rl:-EZ(a)*Math.PI*6, h0:[.3, -.4], h1:[.2, -.35], f0:[.1, .35], f1:[-.05, .3], hy:-.1};
    }
    const PX = pmix(P, X, 1);
    if(ph === 0) P = pmix(P, W, EO(a));
    else if(ph === 1){ P = PX; snap = 1; }
    else { if(ch === 5 && m.k === 's') PX.rl = 0; P = pmix(PX, P, EZ((a - .22)/.78)); }
  } else if(!gnd){
    const up = f.vy > 0;
    P = pmix(P, {hy:-.02, ln:.12, h0:[.42, .3], h1:[.22, .4], f0:up ? [.25, .42] : [.24, .14], f1:up ? [-.06, .32] : [-.22, .06]}, 1);
  } else if(f.st === 'walk'){
    const d = Math.sign(f.vx)*f.face, w = t*.3;
    P.f0 = [P.f0[0] + Math.sin(w)*.2*d, Math.max(0, Math.cos(w))*.13]; P.f1 = [P.f1[0] - Math.sin(w)*.2*d, Math.max(0, -Math.cos(w))*.13];
    P.hy -= Math.abs(Math.sin(w))*.03; P.ln += d*.05;
  }
  return {P, snap};
}
function ftApply(R, P){   // 자세 → 관절 회전 (손발은 IK)
  const S = R.S, Lg = S.th + S.sh, A = S.up + S.fo, L = P.ln + (S.ln0 || 0);
  R.hips.position.set(P.hx*Lg, S.hip + P.hy*Lg, 0);
  R.torso.rotation.set(0, P.tw*.6, -L);
  R.head.rotation.set(0, -.45 - P.tw*.4, L*.6 - P.hd);   // 머리는 카메라 쪽으로, 몸 기울기는 조금 되돌림
  R.arm.forEach((a, i) => {
    const h = i ? P.h1 : P.h0, dx = h[0]*A, dy = h[1]*A, s = clamp(Math.hypot(dx, dy)/(A*.97), 1, i ? (P.sa > 1.5 ? 1 : P.sa) : P.sa);
    const [a1, a2] = ik2(S.up*s, S.fo*s, dx, dy, -1);
    a.sh.rotation.z = a1; a.el.rotation.z = a2; a.el.position.y = -S.up*s; a.hd.position.y = -S.fo*s; a.um.scale.y = a.fm.scale.y = s;
    a.hd.scale.setScalar(i ? 1 : P.fs);
    if(!i && R.ex.umb) R.ex.umb.rotation.z = P.cn*(L - a1 - a2);   // 지팡이일 땐 우산을 똑바로 세움
  });
  R.leg.forEach((l, i) => {
    const f = i ? P.f1 : P.f0, dx = f[0]*Lg - R.hips.position.x, dy = f[1]*Lg + S.ah - R.hips.position.y, s = i ? 1 : clamp(Math.hypot(dx, dy)/(Lg*.98), 1, P.sl);
    const [a1, a2] = ik2(S.th*s, S.sh*s, dx, dy, 1);
    l.hp.rotation.z = a1; l.kn.rotation.z = a2; l.kn.position.y = -S.th*s; l.ft.position.y = -S.sh*s; l.tm.scale.y = l.sm.scale.y = s; l.ft.rotation.z = -(a1 + a2);
  });
  if(R.ex.umbO){ R.ex.umbO.visible = P.op > .35; R.ex.umbO.scale.setScalar(.3 + .7*EZ(P.op)); R.ex.umbC.visible = P.op < .6; }
  if(R.ex.door){ R.ex.door.rotation.y = -P.dr*1.9; R.ex.ice.visible = P.dr > .1; }
}
// 꼬리·목도리·젤리 흔들림 · 눈
function ftSecondary(R, f, v, now, dt){
  const sp = f ? Math.abs(f.vx)*8 : 0;
  if(R.ex.tail) R.ex.tail.forEach((j, i) => { j.rotation.z = (i ? -.35 : -1.1) + Math.sin(now*3.2 - i*.7)*.22*(i ? 1 : .4) + sp*.08; });
  if(R.ex.scarf) R.ex.scarf.forEach((j, i) => { j.rotation.z = (i ? .15 : .9 - Math.min(.8, sp*.25)) + Math.sin(now*(6 + sp*3) - i*1.3)*(.18 + sp*.06); j.rotation.y = Math.sin(now*4 + i)*.15; });
  v.wv += (-v.wb*260 - v.wv*9)*dt; v.wb += v.wv*dt;   // 젤리·수박 출렁 (스프링)
  const w = clamp(v.wb, -.4, .4)*(R.ch === 0 ? 1 : .35) + (R.ch === 0 ? Math.sin(now*5)*.02 : 0);
  for(const o of R.wob){ o.userData.s0 = o.userData.s0 || o.scale.clone(); const s0 = o.userData.s0; o.scale.set(s0.x*(1 + w), s0.y*(1 - w), s0.z*(1 + w)); }
  if(R.eye){ const ko = f && f.st === 'ko', hit = f && f.st === 'hit'; R.eye.X.visible = ko; R.eye.N.visible = !ko; R.eye.N.scale.y = hit ? .22 : (now*.7 % 4 < .1 ? .15 : 1); }
}

// ---------- 무대 3곳: 옥상 노을 · 동네 공터 · 체육관 ----------
const FT_STG = [
  {n:'옥상 노을', sky:['#232a6b', '#ff8a5c', '#ffc27a'], fog:['#e88a6a', 18, 90], hemi:['#ffb59a', '#3a2850', .5], sun:['#ffd2a0', 1.7, [-.35, .75, .55]], back:['#ff8a4a', 1.8, [.2, .35, -1]], exp:.9, bl:[.5, 1.6], orb:[-.45, .07, -1, 0xffe2a0]},
  {n:'동네 공터', sky:['#3f8fe0', '#d6ecfb', '#e8e0c8'], fog:['#cfe2ef', 25, 110], hemi:['#dff0ff', '#7a6a4a', .55], sun:['#fff1d6', 2, [.35, .85, .5]], back:['#ffffff', .7, [-.3, .5, -1]], exp:.9, bl:[.35, 1.8], orb:[.3, .5, -1, 0xfff4c0]},
  {n:'체육관', bg:'#2a2620', fog:['#2a2620', 22, 60], hemi:['#fff2dc', '#5a3a1a', .5], sun:['#fff4e0', 1.9, [.1, 1, .45]], back:['#9fc4ff', 1, [.3, .6, -1]], exp:.92, bl:[.45, 1.6]},
];
function ftStage(i){
  if(R3.stages[i]) return R3.stages[i];
  const D = FT_STG[i], g = new THREE.Group(), X = R3.tex, L = {m:[], s:[], e:[]}, rnd = (a, b) => a + Math.random()*(b - a), PI = Math.PI;
  const put = (k, geo, col, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => L[k].push(prep(geo, M4(x, y, z, rx, ry, rz, sx, sy, sz), col));
  const box = (k, col, w, h, d, x, y, z, ry = 0) => put(k, new THREE.BoxGeometry(w, h, d), col, x, y, z, 0, ry);
  const cy = (k, col, r1, r2, h, x, y, z, rx = 0, rz = 0, s = 12) => put(k, new THREE.CylinderGeometry(r1, r2, h, s), col, x, y, z, rx, 0, rz);
  const mesh = (geo, mat, cast = false) => { const o = new THREE.Mesh(geo, mat); o.castShadow = cast; o.receiveShadow = true; g.add(o); return o; };
  const floor = (map, rep, col, rough = .9, extra = {}) => { const t = map.clone(); t.repeat.set(...rep); t.needsUpdate = true; const o = mesh(new THREE.PlaneGeometry(44, 22), new THREE.MeshStandardMaterial({map:t, color:col, roughness:rough, ...extra})); o.rotation.x = -PI/2; o.position.set(6, 0, -4); };
  const crowd = [];   // 관객 자리 [x, y, z, 크기]
  if(D.sky){   // 하늘 공 (위·지평선·아래 그라데이션) + 해
    const sm = new THREE.ShaderMaterial({side:THREE.BackSide, depthWrite:false, fog:false, uniforms:{a:{value:new THREE.Color(D.sky[0])}, b:{value:new THREE.Color(D.sky[1])}, c:{value:new THREE.Color(D.sky[2])}},
      vertexShader:'varying vec3 vp;void main(){vp=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:'uniform vec3 a,b,c;varying vec3 vp;void main(){float y=vp.y;vec3 col=y>0.?mix(b,a,pow(min(1.,y*2.),.6)):mix(b,c,min(1.,-y*5.));gl_FragColor=vec4(col,1.);\n#include <colorspace_fragment>\n}'});
    const sk = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 16), sm); sk.position.set(6, 0, 0); g.add(sk);
    const [ox, oy, oz, oc] = D.orb, orb = new THREE.Mesh(new THREE.SphereGeometry(9, 24, 12), new THREE.MeshBasicMaterial({color:new THREE.Color(oc).multiplyScalar(2.2), fog:false}));
    orb.position.set(6 + ox*150, oy*150, oz*150); g.add(orb);
  }
  if(i === 0){   // 옥상: 난간·물탱크·실외기·전구 줄·노을 도시
    floor(X.concrete, [11, 5.5], 0xd8c8c0);
    box('m', '#b9a99a', 46, .9, .35, 6, .45, -5.2); box('m', '#a89888', 46, .08, .45, 6, .92, -5.2);
    cy('s', '#c8ccd2', .035, .035, 46, 6, 1.45, -5.2, 0, PI/2, 8); for(let x = -16; x <= 28; x += 2) cy('s', '#c8ccd2', .03, .03, .55, x, 1.2, -5.2, 0, 0, 6);
    for(let k = -1; k <= 1; k += 2){ const x = 6 + k*10; box('m', '#d9d2c8', 2.6, 1.3, 1.3, x, .65, -3.4); box('m', '#c0b8ae', 2.65, .08, 1.35, x, 1.3, -3.4); cy('m', '#3a3a40', .45, .45, .05, x + .4, .7, -2.73, PI/2); cy('m', '#8a8f96', .08, .08, .06, x + .4, .7, -2.7, PI/2); }
    cy('s', '#9aa2aa', 1.3, 1.3, 2.4, -3.8, 3.2, -4); cy('s', '#7a828a', 1.32, 1.32, .12, -3.8, 4.4, -4); for(const [dx, dz] of [[-.9, -.9], [.9, -.9], [-.9, .9], [.9, .9]]) cy('s', '#6a7078', .06, .06, 2, -3.8 + dx, 1, -4 + dz, 0, 0, 6);
    box('m', '#cdbfae', 3.4, 2.8, 2.6, 16.5, 1.4, -3.5); box('m', '#8a6a52', 1, 1.9, .05, 16.2, .95, -2.18); box('m', '#a89888', 3.6, .15, 2.8, 16.5, 2.85, -3.5);
    const bulbs = ['#ffd23f', '#7fdc5a', '#ff6b6b', '#9fd8ff', '#ffb0f0'];
    for(const z of [-4.6, -1.8]){ cy('m', '#4a4048', .05, .05, 4.2, -2.2, 2.1, z, 0, 0, 6); cy('m', '#4a4048', .05, .05, 4.2, 14.2, 2.1, z, 0, 0, 6);
      for(let k = 0; k <= 32; k++){ const t = k/32, x = -2.2 + t*16.4, y = 4.1 - Math.sin(t*PI)*.9; put('e', new THREE.SphereGeometry(.07, 8, 6), bulbs[k%5], x, y - .1, z); if(k < 32){ const x2 = -2.2 + (k+1)/32*16.4, y2 = 4.1 - Math.sin((k+1)/32*PI)*.9; put('m', new THREE.CylinderGeometry(.008, .008, Math.hypot(x2 - x, y2 - y), 4), '#222', (x + x2)/2, (y + y2)/2, z, 0, 0, Math.atan2(y2 - y, x2 - x) - PI/2); } } }
    for(let k = 0; k < 34; k++) crowd.push([-2 + k*.48 + rnd(-.1, .1), 0, -4.2 + rnd(-.25, .25), rnd(.72, .85)]);
    for(let k = 0; k < 28; k++) crowd.push([-1.8 + k*.55 + rnd(-.1, .1), 0, -4.8 + rnd(-.1, .1), rnd(.78, .9)]);
    for(const x of [-4.3, -3.6, 15.6, 16.4]) crowd.push([x + rnd(-.1, .1), 1.3, -3.4, 1]);
    const sky = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({color:0x2c2440, emissive:0xffffff, emissiveMap:X.win, map:X.win, emissiveIntensity:.9, roughness:.7}), 60);
    for(let k = 0; k < 60; k++){ const h = rnd(6, 30), w = rnd(4, 9); sky.setMatrixAt(k, M4(-50 + k*1.9 + rnd(-1, 1), h/2 - 8, -32 - rnd(0, 40), 0, rnd(0, .6), 0, w, h, w)); }
    g.add(sky);
  } else if(i === 1){   // 공터: 블록 담·낙서·집·전봇대·타이어·고깔·나무
    floor(X.dirt, [8, 4], 0xffffff);
    const bm = new THREE.MeshStandardMaterial({map:(() => { const t = X.block.clone(); t.repeat.set(23, 1.2); t.needsUpdate = true; return t; })(), roughness:.9});
    const wall = mesh(new THREE.BoxGeometry(46, 2.4, .35), bm, true); wall.position.set(6, 1.2, -5);
    const gr = mesh(new THREE.PlaneGeometry(9, 2.2), new THREE.MeshStandardMaterial({map:X.graf, transparent:true, roughness:.85})); gr.position.set(6, 1.25, -4.81);
    box('m', '#9a958c', 46, .12, .45, 6, 2.46, -5);
    const hc = ['#e8d8c0', '#c9dff0', '#f0c9b8', '#d8e8c8', '#f2e6a8'], rc = ['#b8453a', '#3a5f8a', '#5a7a3a', '#8a4a6a', '#c8783a'];
    for(let k = 0; k < 9; k++){ const x = -14 + k*4.4 + rnd(-.6, .6), z = -9 - rnd(0, 4), w = rnd(3, 4), h = rnd(2.6, 4.2);
      box('m', hc[k%5], w, h, 3, x, h/2, z); put('m', new THREE.CylinderGeometry(.01, 2.3, 1.5, 4, 1), rc[k%5], x, h + .75, z, 0, PI/4, 0, w/3.2, 1, 1.1);
      for(const dx of [-.7, .7]) box('m', '#5a6a7a', .7, .7, .05, x + dx*w/3, h*.62, z + 1.52); }
    for(const x of [-6, 7, 20]){ cy('m', '#7a6a5a', .12, .15, 9, x, 4.5, -6.2, 0, 0, 8); box('m', '#6a5a4a', 2, .12, .12, x, 8.2, -6.2); }
    for(const y of [7.9, 8.15]) for(const [a, b] of [[-6, 7], [7, 20]]) put('m', new THREE.CylinderGeometry(.012, .012, b - a, 4), '#222', (a + b)/2, y - .3, -6.2, 0, 0, PI/2);
    for(let k = 0; k < 3; k++) put('m', new THREE.TorusGeometry(.42, .17, 10, 20), '#22252a', -2.4, .17 + k*.33, -2.6, PI/2);
    put('m', new THREE.TorusGeometry(.42, .17, 10, 20), '#22252a', -1.3, .55, -3.2, .3, 0, 1.2);
    for(const [x, z] of [[13.8, -1.6], [14.6, -2.3], [-1.2, -1.6]]){ put('m', new THREE.ConeGeometry(.2, .6, 12), '#ff6a1a', x, .34, z); put('m', new THREE.CylinderGeometry(.13, .15, .08, 12), '#f4f4f4', x, .38, z); box('m', '#ff6a1a', .45, .04, .45, x, .02, z); }
    for(const [x, z, s] of [[15.6, -3.2, 1], [16.4, -3, .8], [15.9, -2.4, .7]]) box('m', '#b08350', s*.9, s*.9, s*.9, x, s*.45, z, rnd(-.3, .3));
    for(const [x, z, s] of [[-7, -7, 1.3], [19, -7.5, 1.5], [3, -11, 1.2]]){ cy('m', '#6b4a2e', .18*s, .25*s, 2.6*s, x, 1.3*s, z); for(let k = 0; k < 4; k++) put('m', new THREE.IcosahedronGeometry(1.2*s, 1), `hsl(${100 + k*8},45%,${32 + k*4}%)`, x + rnd(-.8, .8)*s, (3 + rnd(0, 1.2))*s, z + rnd(-.6, .6)); }
    for(let k = 0; k < 34; k++) crowd.push([-2 + k*.48 + rnd(-.1, .1), 0, -4 + rnd(-.3, .3), rnd(.72, .86)]);
    for(let k = 0; k < 26; k++) crowd.push([-1.6 + k*.58 + rnd(-.1, .1), 0, -4.6 + rnd(-.1, .1), rnd(.8, .9)]);
    crowd.push([15.6, .9, -3.2, .8], [16.4, .72, -3, .8]);
  } else {   // 체육관: 마루·코트 선·관중석·전광판·천장 조명·현수막
    floor(X.wood, [8, 4], 0xffffff, .38, {metalness:.05});
    for(const z of [-2.2, 2.2]) box('m', '#f4f4f4', 30, .006, .07, 6, .003, z);
    for(const x of [-6, 6, 18]) box('m', '#f4f4f4', .07, .006, 4.4, x, .003, 0);
    put('m', new THREE.RingGeometry(1.7, 1.77, 48), '#f4f4f4', 6, .004, 0, -PI/2); put('m', new THREE.CircleGeometry(.5, 32), '#d8323a', 6, .004, 0, -PI/2);
    box('m', '#d8c49a', 50, 14, .4, 6, 7, -11); box('m', '#2f5fa8', 50, 1.6, .2, 6, .8, -10.7);
    for(let r = 0; r < 6; r++){ const y = .45 + r*.5, z = -5.4 - r*.75; box('m', r % 2 ? '#4a5a7a' : '#55678a', 40, .45, .75, 6, y - .22 + .22, z); box('m', '#c0c6d0', 40, .06, .1, 6, y + .23, z + .35);
      for(let k = 0; k < 30; k++) if(Math.random() < .82) crowd.push([-8 + k*.95 + rnd(-.15, .15) + (r%2)*.45, y + .2, z - .05, rnd(.8, .9), 1]); }
    box('m', '#3a3a44', 40, .3, .2, 6, .15, -4.95);
    const sb = mesh(new THREE.PlaneGeometry(4.6, 1.7), new THREE.MeshBasicMaterial({map:X.board, color:new THREE.Color(1.6, 1.6, 1.6)})); sb.position.set(6, 7.6, -10.75);
    box('m', '#222', 4.9, 2, .3, 6, 7.6, -10.9);
    for(let k = 0; k < 7; k++) for(const z of [-6, -1, 3]) put('e', new THREE.BoxGeometry(2.2, .08, .6), '#fff8e8', -12 + k*6, 10, z);
    const pc = ['#ff5a6e', '#ffd23f', '#3fc1ff', '#7be36a'];
    for(let k = 0; k < 36; k++){ const x = -10 + k*.9; put('m', new THREE.ConeGeometry(.22, .55, 3), pc[k%4], x, 8.6 - Math.sin(k/36*PI*3)**2*.4, -8.5, PI, 0, 0, 1, 1, .2); }
    for(const x of [-5, 17]){ box('s', '#f4f4f4', 1.8, 1.1, .06, x, 3.8, -10.55); box('s', '#d8323a', .5, .4, .07, x, 3.55, -10.5); put('s', new THREE.TorusGeometry(.24, .025, 6, 20), '#ff6a1a', x, 3.2, -10.2, PI/2); }
  }
  const mats = {m:new THREE.MeshStandardMaterial({vertexColors:true, roughness:.85}), s:new THREE.MeshStandardMaterial({vertexColors:true, roughness:.35, metalness:.55}), e:new THREE.MeshBasicMaterial({vertexColors:true, color:new THREE.Color(2.5, 2.5, 2.5)})};
  for(const k in L) if(L[k].length) mesh(merge(L[k]), mats[k], k !== 'e');
  g.traverse(o => { if(o.material && 'envMapIntensity' in o.material) o.material.envMapIntensity = .45; });
  // 관객: 몸·머리 인스턴스 두 개 (맞으면 들썩)
  const bodyG = merge([prep(new THREE.CapsuleGeometry(.17, .3, 4, 10), M4(0, .62, 0), '#fff'), prep(new THREE.CapsuleGeometry(.13, .3, 4, 8), M4(0, .25, 0, 0, 0, 0, 1.25, 1, 1), '#555a66'),
    ...[1, -1].map(s => prep(new THREE.CapsuleGeometry(.05, .32, 4, 6), M4(s*.24, 1, 0, 0, 0, s*.45), '#fff'))]);
  const headG = merge([prep(new THREE.SphereGeometry(.15, 14, 10), M4(0, 1.08, 0), '#fff'), prep(new THREE.SphereGeometry(.16, 14, 8, 0, PI*2, 0, 1.3), M4(0, 1.1, -.01), '#3a2a22')]);
  const n = crowd.length, cb = new THREE.InstancedMesh(bodyG, new THREE.MeshStandardMaterial({vertexColors:true, roughness:.8}), n), ch = new THREE.InstancedMesh(headG, new THREE.MeshStandardMaterial({vertexColors:true, roughness:.7}), n);
  const shirts = ['#ff5a6e', '#3fc1ff', '#ffd23f', '#7be36a', '#c58cff', '#ff9f43', '#f4f4f4', '#2f5fa8', '#e23b3f'], skins = ['#f6d2b4', '#e8b896', '#c99a74', '#f2c9a8'], c = new THREE.Color();
  const cr = crowd.map(([x, y, z, s, seat], k) => { cb.setColorAt(k, c.set(shirts[k % shirts.length])); ch.setColorAt(k, c.set(skins[k % 4])); return {x, y: y - (seat ? .25 : 0), z, s, ph:Math.random()*7, sp:rnd(.8, 1.3), ry:rnd(-.25, .25)}; });
  cb.castShadow = ch.castShadow = false; cb.receiveShadow = true; g.add(cb, ch);
  g.visible = false; R3.scene.add(g);
  return R3.stages[i] = {g, D, crowd:{b:cb, h:ch, list:cr, ex:0}};
}
function ftStageUse(i){
  const st = ftStage(i); if(R3.stage === i) return st;
  R3.stages.forEach(s => s && (s.g.visible = false)); st.g.visible = true; R3.stage = i;
  const D = st.D, dir = d => V3(...d).normalize();
  R3.scene.background = D.bg ? new THREE.Color(D.bg) : null; R3.scene.fog = new THREE.Fog(new THREE.Color(D.fog[0]), D.fog[1], D.fog[2]);
  R3.hemi.color.set(D.hemi[0]); R3.hemi.groundColor.set(D.hemi[1]); R3.L0 = {h:D.hemi[2], s:D.sun[1], b:D.back[1]};
  R3.sun.color.set(D.sun[0]); R3.sunDir = dir(D.sun[2]); R3.back.color.set(D.back[0]); R3.backDir = dir(D.back[2]);
  R3.r.toneMappingExposure = D.exp; R3.bloom.strength = D.bl[0]; R3.bloom.threshold = D.bl[1];
  return st;
}

// ---------- 효과: 점 입자(더하기·보통) · 휘두름 궤적 · 번쩍 스프라이트 · 발사체 ----------
function ftFxInit(){
  const mk = (max, add) => {
    const g = new THREE.BufferGeometry(), pos = new Float32Array(max*3), col = new Float32Array(max*4), size = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('col', new THREE.BufferAttribute(col, 4)); g.setAttribute('size', new THREE.BufferAttribute(size, 1));
    const m = new THREE.ShaderMaterial({transparent:true, depthWrite:false, blending:add ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms:{sc:{value:600}},
      vertexShader:'attribute float size;attribute vec4 col;varying vec4 vc;uniform float sc;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_PointSize=size*sc/-mv.z;vc=col;}',
      fragmentShader:'varying vec4 vc;void main(){float d=length(gl_PointCoord-.5);float a=smoothstep(.5,.15,d);gl_FragColor=vec4(vc.rgb,vc.a*a);\n#include <colorspace_fragment>\n}'});
    const p = new THREE.Points(g, m); p.frustumCulled = false; R3.scene.add(p);
    return {p, g, pos, col, size, max, list:[], m};
  };
  R3.fxA = mk(1200, true); R3.fxB = mk(800, false);
  R3.spr = Array.from({length:8}, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({map:R3.tex.glow, blending:THREE.AdditiveBlending, depthWrite:false, depthTest:false, transparent:true})); s.visible = false; s.renderOrder = 5; R3.scene.add(s); return {s, t:9, life:.2, sz:1}; });
  R3.trails = [1, 2].map(() => { const n = 16, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n*6*3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n*6*3), 3));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({vertexColors:true, blending:THREE.AdditiveBlending, transparent:true, depthWrite:false, side:THREE.DoubleSide})); m.frustumCulled = false; m.renderOrder = 4; R3.scene.add(m); return {m, g, n, pts:[]}; });
  R3.rings = [1, 2].map(s => { const m = new THREE.Mesh(new THREE.RingGeometry(.4, .52, 40).rotateX(-Math.PI/2), new THREE.MeshBasicMaterial({color:new THREE.Color(TEAM[s]).multiplyScalar(1.4), transparent:true, opacity:.75, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-2})); R3.scene.add(m); return m; });
  R3.auras = [1, 2].map(() => { const s = new THREE.Sprite(new THREE.SpriteMaterial({map:R3.tex.glow, blending:THREE.AdditiveBlending, depthWrite:false, transparent:true, opacity:0})); s.renderOrder = -1; R3.scene.add(s); return s; });
  R3.slash = new THREE.Sprite(new THREE.SpriteMaterial({map:R3.tex.slash, blending:THREE.AdditiveBlending, depthWrite:false, transparent:true, opacity:0})); R3.scene.add(R3.slash);
  R3.pj = [];   // 발사체 그림 묶음
  R3.ped = new THREE.Mesh(merge(Array.from({length:7}, (_, i) => prep(new THREE.CylinderGeometry(.6, .66, .14, 32), M4(6 + (i - 3)*1.55, .07, 0), i === 6 ? '#3a3550' : '#2c3140'))), new THREE.MeshStandardMaterial({vertexColors:true, roughness:.3, metalness:.6}));
  R3.ped.receiveShadow = true; R3.ped.visible = false; R3.scene.add(R3.ped);
}
function emit(S, x, y, z, vx, vy, vz, life, size, c, a = 1, grav = 0, grow = 0){ if(S.list.length < S.max) S.list.push({x, y, z, vx, vy, vz, life, l0:life, size, r:c[0], g:c[1], b:c[2], a, grav, grow}); }
function fxStep(S, dt){
  let n = 0;
  for(const q of S.list){
    q.life -= dt; if(q.life <= 0) continue;
    q.vy -= q.grav*dt; q.x += q.vx*dt; q.y += q.vy*dt; q.z += q.vz*dt; q.size += q.grow*dt; q.vx *= 1 - dt*1.5; q.vz *= 1 - dt*1.5;
    if(q.y < .03 && q.grav){ q.y = .03; q.vy *= -.35; }
    const f = q.life/q.l0; S.pos[n*3] = q.x; S.pos[n*3+1] = q.y; S.pos[n*3+2] = q.z; S.col[n*4] = q.r; S.col[n*4+1] = q.g; S.col[n*4+2] = q.b; S.col[n*4+3] = q.a*Math.min(1, f*2.5); S.size[n] = q.size;
    S.list[n++] = q;
  }
  S.list.length = n; S.g.setDrawRange(0, n);
  for(const k of ['position', 'col', 'size']) S.g.attributes[k].needsUpdate = true;
}
function flashAt(p, col, sz, life = .18, tex){ const s = R3.spr.find(s => s.t >= s.life) || R3.spr[0]; s.t = 0; s.life = life; s.sz = sz; s.s.position.copy(p); s.s.material.color.setRGB(...col); s.s.material.map = tex || R3.tex.glow; s.s.material.rotation = Math.random()*6; s.s.visible = true; }
const rr = (a = 1) => (Math.random() - .5)*2*a;
function sparks(p, dir, n, col, spd = 7){ for(let i = 0; i < n; i++){ const a = rr(1.3), v = spd*(.4 + Math.random()); emit(R3.fxA, p.x, p.y, p.z, dir*Math.cos(a)*v, Math.sin(a)*v + 1, rr(2.5), .25 + Math.random()*.25, .05 + Math.random()*.08, col, 1, 14); } }
function dust(x, z, n, big = 1){ const c = R3.stage === 2 ? [.75, .68, .58] : R3.stage === 1 ? [.72, .58, .42] : [.7, .66, .64]; for(let i = 0; i < n; i++) emit(R3.fxB, x + rr(.3*big), .05, z + rr(.3), rr(1.5*big), .4 + Math.random()*.8*big, rr(.8), .6 + Math.random()*.4, .25*big, c, .55, 0, 1.4*big); }

// 시뮬 효과(G.fx) → 그리기 효과. 손님도 받은 상태의 id로 똑같이 터뜨림
const pv = () => new THREE.Vector3();
function ftEvents(){
  if(G.nfx < R3.seen) R3.seen = 0;
  for(const e of G.fx){
    if(e.id <= R3.seen) continue; R3.seen = e.id;
    const a = G.f[e.s], b = G.f[3 - e.s], va = R3.v[e.s], vb = R3.v[3 - e.s]; if(!a || !b || !va.R || !vb.R) continue;
    const L = FT_LOOK[a.ch], dir = Math.sign(b.x - a.x) || a.face, crowd = R3.stages[R3.stage]?.crowd;
    if(e.k === 'sp'){ R3.cine = {s:e.s, t:0, n:FT_CH[a.ch].sp.n, c:L.c}; R3.chroma = .014; va.aura = 1.6; if(crowd) crowd.ex += .4; continue; }
    let P = pv();
    const m = a.mv, melee = !e.pj && a.st === 'atk' && m;
    if(melee){ const R = va.R, tip = m.k === 'k' ? R.tipF : m.k === 'p' && R.tipU ? R.tipU : a.ch === 5 && m.k === 's' ? R.spin : a.ch === 4 && m.k === 's' ? ((a.mt >> 1) % 2 ? R.arm[0].hd : R.arm[1].hd) : R.tipH; tip.getWorldPosition(P); if(a.ch === 5 && m.k === 's') P.x += dir*.45; }
    else P.set(b.x - dir*vb.R.S.bw, b.y + vb.R.S.top*.6, .15);
    if(e.k === 'blk'){
      sparks(P, -dir, 16, [.5, 1.1, 2.2], 6); flashAt(P, [.4, .8, 1.6], 1.1, .16, R3.tex.ring); vb.flash = .3; R3.kick += .2;
      R3.hev.push({p:P, txt:e.txt, col:'#9fd8ff', n:0, hv:0, blk:1, t:0});
    } else if(e.k === 'hit'){
      const hv = e.hv || 0; vb.snap = 1; vb.hk = hv === 2 ? 's' : e.mk === 'k' ? 'k' : 'p'; vb.flash = 1.3; vb.wv += 2.2;
      sparks(P, dir, [16, 24, 40][hv], hv === 2 ? L.spark : [2, 1.7, .9], [7, 8, 11][hv]);
      flashAt(P, [2, 1.9, 1.6], [.9, 1.2, 1.6][hv], [.14, .17, .22][hv], R3.tex.burst); flashAt(P, hv === 2 ? L.spark : [1.6, 1.3, .7], [1.1, 1.5, 2][hv], .2);
      R3.kick += [.5, .75, 1.3][hv]; if(hv === 2) R3.chroma = Math.max(R3.chroma, .01); if(crowd) crowd.ex += [.1, .18, .4][hv];
      if(b.y <= .05) dust(b.x, 0, 6 + hv*4, 1 + hv*.3);
      R3.hev.push({p:P, txt:e.txt, col:hv === 2 ? '#ffcf33' : hv ? '#ffe9a0' : '#ffffff', n:e.n, hv, t:0, s:e.s});
    } else if(e.k === 'ko'){
      R3.ko = {s:3 - e.s, t:0}; R3.chroma = .022; R3.kick += 1.6; if(crowd) crowd.ex = 1.8; R3.conf = 3;
      flashAt(P, [3, 2.6, 2], 3.6, .35, R3.tex.burst); sparks(P, dir, 50, [2.2, 1.4, .5], 13);
      R3.hev.push({p:P.clone().add(V3(0, .5, 0)), txt:'쾅!', col:'#ff5a5a', n:0, hv:3, t:0});
    }
    if(R3.hev.length > 8) R3.hev.shift();
  }
}
// 캐릭터별 효과 색 (c 글자·오라, spark 불꽃, trail 궤적)
const FT_LOOK = [
  {c:'#7dff5a', spark:[.8, 2.2, .5], trail:[.35, .9, .25]},
  {c:'#ff4d6d', spark:[2.2, 1.6, 1.8], trail:[.9, .9, 1]},
  {c:'#ff8fd0', spark:[2.2, .9, 1.8], trail:[1, .5, .8]},
  {c:'#7fe3ff', spark:[.8, 1.8, 2.4], trail:[.4, .8, 1]},
  {c:'#ffd23f', spark:[2.4, 1.2, .4], trail:[1, .55, .2]},
  {c:'#ff5a6a', spark:[2.2, .6, .6], trail:[1, .35, .35]},
];

// ---------- 그리기 ----------
const camS = {p:null, l:null};
const tmp = {a:null, b:null, c:null};
function ftDraw(dt, now){
  const pr = Math.min(devicePixelRatio || 1, R3.hq ? 1.5 : 1), cw = gl.clientWidth, ch = gl.clientHeight, key = `${cw}x${ch}x${pr}`;
  if(R3.size !== key){ R3.size = key; R3.r.setPixelRatio(pr); R3.r.setSize(cw, ch, false); R3.composer.setPixelRatio(pr); R3.composer.setSize(cw, ch); R3.cam.aspect = cw/ch; R3.cam.updateProjectionMatrix(); R3.fxA.m.uniforms.sc.value = R3.fxB.m.uniforms.sc.value = ch*pr*.9; }
  if(!tmp.a){ tmp.a = pv(); tmp.b = pv(); tmp.c = pv(); camS.p = V3(6, 2, 10); camS.l = V3(6, 1, 0); }
  const sel = G.ph === 'select' || !G.f[1], st = ftStageUse(sel ? (G.stg || 0) : G.stg), cam = R3.cam, used = new Set();
  const fxdt = dt*(G.slow > 0 ? .35 : 1);
  let cp, cl, fov = 34, focus = 6;
  if(sel){
    R3.ped.visible = true; R3.selT += dt;
    for(let i = 0; i < FT_CH.length; i++){
      const R = ftModel(i, 1); used.add(R); const on = [1, 2].filter(s => G.sel[s].i === i), ok = on.some(s => G.sel[s].ok);
      const v = R.sv || (R.sv = ftV()), f = {ch:i, x:0, y:0, vx:0, vy:0, face:1, st:'idle', anim:R3.selT*60 + i*17, t:0};
      const {P} = ftPose(f, null, R, null, v, ok); v.P = v.P ? pmix(v.P, P, 1 - Math.exp(-dt*12)) : P; ftApply(R, v.P);
      R.root.position.set(6 + (i - 3)*1.55, .14, 0); R.root.scale.set(1, 1, 1);
      const yaw = on.length ? -.55 + Math.sin(R3.selT*1.2)*.25 : R3.selT*.6 + i*1.1, cy = R.root.rotation.y, dy = Math.atan2(Math.sin(yaw - cy), Math.cos(yaw - cy)); R.root.rotation.set(0, cy + dy*(on.length ? .15 : 1), 0);
      const tc = on.length ? new THREE.Color(TEAM[on[0]]) : new THREE.Color(0x8899cc); R.U.rimC.value.copy(tc).multiplyScalar(on.length ? 2.2 : .8); R.U.rimK.value = on.length ? 1 : .5; R.U.flash.value = 0;
      ftSecondary(R, f, v, now, dt);
    }
    for(const r of R3.rings) r.visible = false; for(const a of R3.auras) a.material.opacity = 0; for(const t of R3.trails) t.m.visible = false; for(const o of R3.pj) o.g.visible = false;
    cp = V3(6, 1.75, 9.6); cl = V3(6, 1.05, 0); fov = 38;
    camS.p.copy(cp); camS.l.copy(cl);
  } else {
    R3.ped.visible = false;
    const [, A, B] = G.f, ai = aiSides();
    for(const s of [1, 2]){
      const f = G.f[s], o = G.f[3 - s], v = R3.v[s], R = ftModel(f.ch, s); used.add(R);
      if(v.R !== R){ v.R = R; v.P = null; v.chip = f.hp/f.mx; v.tr = []; }
      if(f.hp/f.mx > v.chip + .01) v.chip = f.hp/f.mx;
      const oR = ftModel(o.ch, 3 - s), win = (G.ph === 'ko' || G.ph === 'over') && f.st !== 'ko' && (o.st === 'ko' || (G.ph === 'over' && G.win === s));
      const {P, snap} = ftPose(f, o, R, oR.S, v, win);
      v.P = !v.P || snap || (f.st === 'hit' && v.snap > .9) ? P : pmix(v.P, P, 1 - Math.exp(-dt*(f.st === 'atk' ? 30 : 16)));
      v.snap *= Math.exp(-dt*12);
      ftApply(R, v.P);
      // 위치·좌우·넘어짐: 뿌리는 발 밑, spin은 몸 가운데에서 돌림
      const rz = f.st === 'ko' ? -f.rot*f.face : v.P.rl, gnd = f.y <= 0;
      let yo = 0; if(f.st === 'ko' && gnd) yo = -(R.S.hc - .17)*Math.abs(Math.sin(rz)); if(v.P.tk > 0) yo -= (R.S.hc - (R.S.ball || R.S.hc))*v.P.tk;
      const vib = G.stop > 0 && f.st === 'hit' ? Math.sin(now*95)*.045 : 0;
      R.root.position.set(f.x + vib, f.y + yo, s === 1 ? .04 : -.04); R.root.scale.set(f.face, 1, 1); R.root.rotation.set(0, -.18*f.face, 0); R.spin.rotation.z = rz;
      // 팀 테두리빛 · 맞으면 하얗게
      v.flash *= Math.exp(-dt*16); R.U.flash.value = v.flash; R.U.rimC.value.set(TEAM[s]).multiplyScalar(2); R.U.rimK.value = .9 + (f.m >= 100 ? .8 + Math.sin(now*12)*.5 : 0);
      ftSecondary(R, f, v, now, dt);
      R.root.updateMatrixWorld(true);
      // 휘두름 궤적: 주먹·발끝(끝)과 팔꿈치·무릎(밑동) 사이를 쓸어 만든 띠
      const m = f.mv, tr = R3.trails[s - 1];
      if(f.st === 'atk' && m && f.mt > m.st - 1 && f.mt <= m.st + m.act + 4 && !(m.k === 's' && (f.ch === 3 || f.ch === 5))){
        const tip = m.k === 'k' ? R.tipF : R.tipU && m.k === 'p' ? R.tipU : f.ch === 4 && m.k === 's' && (f.mt >> 1) % 2 === 0 ? R.arm[1].hd : R.tipH, base = m.k === 'k' ? R.leg[0].kn : R.tipU && m.k === 'p' ? R.arm[0].hd : tip === R.arm[1].hd ? R.arm[1].el : R.arm[0].el;
        tr.pts.unshift({a:tip.getWorldPosition(pv()), b:base.getWorldPosition(pv()).lerp(tip.getWorldPosition(pv()), m.k === 'k' ? .35 : .45), t:0});
      }
      for(const q of tr.pts) q.t += dt; tr.pts = tr.pts.filter(q => q.t < .13).slice(0, tr.n);
      ftTrail(tr, FT_LOOK[f.ch].trail);
      // 오라(필살 준비·필살기) · 고리
      v.aura = Math.max(0, v.aura - dt*.8);
      const au = R3.auras[s - 1], full = f.m >= 100, ak = Math.max(v.aura, full ? .35 + Math.sin(now*8)*.12 : 0);
      au.material.opacity = Math.min(1, ak); au.material.color.set(FT_LOOK[f.ch].c).multiplyScalar(1.5); au.position.set(f.x, f.y + R.S.top*.5, -.3); au.scale.setScalar(R.S.top*(1.6 + Math.sin(now*14)*.08));
      if(ak > .3 && Math.random() < dt*40*ak){ const c = new THREE.Color(FT_LOOK[f.ch].c); emit(R3.fxA, f.x + rr(.35), f.y + Math.random()*R.S.top*.8, rr(.3), 0, 1.5 + Math.random(), 0, .5, .08, [c.r*1.6, c.g*1.6, c.b*1.6], .9); }
      const ring = R3.rings[s - 1], hh = Math.min(1, f.y/3); ring.visible = true; ring.position.set(f.x, .012, 0); ring.scale.setScalar((R.S.bw*2.4 + .2)*(1 - hh*.5)); ring.material.opacity = .75*(1 - hh*.6);
      // 바닥 먼지: 밀려 미끄러질 때·착지할 때
      if(gnd && (f.st === 'hit' || f.st === 'ko') && Math.abs(f.vx) > .02 && Math.random() < dt*30) dust(f.x - f.face*.1, .1, 1, .8);
      if(gnd && v.land > .15) dust(f.x, 0, f.st === 'ko' ? 18 : 6, f.st === 'ko' ? 1.6 : .8), (f.st === 'ko' && (R3.kick += .8));
      v.land = gnd ? 0 : Math.max(v.land, -f.vy);
      // 특수 효과: 닌자 베기 초승달, 냉장고 입김, 수박 구르기 먼지
      if(f.st === 'atk' && m && m.k === 's'){
        const act = f.mt > m.st && f.mt <= m.st + m.act + 6;
        if(f.ch === 1 && act){ R.tipH.getWorldPosition(tmp.a); R3.slash.position.copy(tmp.a).add(V3(f.face*.2, .1, .1)); R3.slash.scale.set(1.8*f.face, 1.8, 1); R3.slash.material.opacity = .9; R3.slash.material.color.set(2, 2, 2.4); R3.slash.material.rotation = f.face > 0 ? .3 : -.3; }
        if(f.ch === 3 && f.mt > m.st - 4 && f.mt < m.st + 14){ R.ex.door.getWorldPosition(tmp.a); for(let k = 0; k < 4; k++) emit(R3.fxB, tmp.a.x + f.face*.25, tmp.a.y - .05 + rr(.08), tmp.a.z + .25 + rr(.15), f.face*(4 + Math.random()*3), rr(.6), rr(.5), .55, .18, [.85, .95, 1], .7, 0, 1.2); }
        if(f.ch === 5 && act && gnd && Math.random() < dt*40) dust(f.x - f.face*.3, .1, 1, .9);
      }
      if(R.ch === 3 && Math.random() < dt*1.5){ R.head.getWorldPosition(tmp.a); emit(R3.fxB, tmp.a.x + f.face*.17, tmp.a.y + .07, tmp.a.z + .1, f.face*.4, .2, 0, .9, .08, [.9, .97, 1], .5, 0, .25); }   // 평소 냉기 김
    }
    ftEvents();
    R3.slash.material.opacity *= Math.exp(-dt*14);
    // 발사체: 우산 바람 고리 · 얼음 조각
    G.pr.forEach((p, i) => {
      let o = R3.pj[i];
      if(!o){ o = {g:new THREE.Group(), w:[], c:[]}; const wm = new THREE.MeshBasicMaterial({color:new THREE.Color(2, 1.2, 1.8), transparent:true, opacity:.75, blending:THREE.AdditiveBlending, depthWrite:false, side:THREE.DoubleSide});
        for(let k = 0; k < 3; k++){ const t = new THREE.Mesh(new THREE.TorusGeometry(.32 - k*.07, .035, 6, 28, 5), wm); t.rotation.y = Math.PI/2; o.g.add(t); o.w.push(t); }
        const im = new THREE.MeshPhysicalMaterial({color:0xcfefff, roughness:.05, metalness:0, clearcoat:1, emissive:0x3aa8ff, emissiveIntensity:.8, transparent:true, opacity:.9});
        for(let k = 0; k < 6; k++){ const c = new THREE.Mesh(new THREE.OctahedronGeometry(.09 + Math.random()*.09, 0), im); c.position.set(rr(.18), rr(.16), rr(.16)); c.scale.y = 1.8; c.rotation.set(rr(3), rr(3), rr(3)); o.g.add(c); o.c.push(c); }
        R3.scene.add(o.g); R3.pj[i] = o; }
      const wind = p.m.kind === 'wind', y = p.y + .35; o.g.visible = true; o.g.position.set(p.x, y, .1);
      o.w.forEach((t, k) => { t.visible = wind; t.rotation.x = now*12 + k*2; t.position.x = -Math.sign(p.vx)*k*.22; t.scale.setScalar(1 + Math.sin(now*20 + k)*.1); });
      o.c.forEach(c => { c.visible = !wind; c.rotation.x += dt*5; });
      if(Math.random() < dt*50) wind ? emit(R3.fxA, p.x, y + rr(.25), .1 + rr(.2), -p.vx*20, rr(.6), rr(.4), .35, .1, [1.6, .9, 1.4], .8) : emit(R3.fxB, p.x, y + rr(.2), .1 + rr(.2), -p.vx*15, rr(.5), rr(.5), .5, .12, [.85, .95, 1], .8, 0, .4);
    });
    for(let i = G.pr.length; i < R3.pj.length; i++) R3.pj[i].g.visible = false;
    // 카메라: 둘 사이 가운데, 멀수록 뒤로. 필살기 = 확 당겨 줌, KO = 쓰러진 쪽 돌아보기, 끝 = 이긴 쪽
    const cx = clamp((A.x + B.x)/2, 3.4, 8.6), d = Math.abs(A.x - B.x), dist = clamp(4.8 + d*.62, 6, 11.5), yb = Math.max(A.y, B.y)*.45;
    cp = V3(cx - .55*dist/8, 1.55 + yb + dist*.04, dist); cl = V3(cx, 1.02 + yb*.8, 0); focus = cx;
    if(G.ph === 'intro'){ const a = 1 - EZ(1 - G.pt/FT.IN); cp.x += a*3.5; cp.z -= a*2.2; cp.y -= a*.5; }
    if(G.ph === 'over' && G.win){ const w = G.f[G.win], k = EZ(G.pt/50); cp.lerp(V3(w.x - w.face*.6, 1.5, 4.6), k); cl.lerp(V3(w.x, 1.05, 0), k); }
    if(R3.ko){
      const vf = G.f[R3.ko.s]; R3.ko.t += dt; const k = EZ(R3.ko.t/.35)*(1 - EZ((R3.ko.t - 2.6)/.6)), a = Math.min(1, R3.ko.t/2.4)*1.1;
      if(vf && G.ph === 'ko'){ const kx = vf.x + (G.f[3 - R3.ko.s].x - vf.x)*.35; cp.lerp(V3(kx + Math.sin(a*.7)*6.6*-vf.face, 1.4 + a*.3 + vf.y*.75, Math.cos(a*.7)*6.6 + .4), k); cl.lerp(V3(kx, .8 + vf.y*.85, 0), k); }
      if(G.ph !== 'ko') R3.ko = null;
    }
    if(R3.cine){
      const c = R3.cine, f = G.f[c.s], RR = R3.v[c.s].R; c.t += dt; const k = EZ(c.t/.1)*(1 - EZ((c.t - .36)/.16));
      cp.lerp(V3(f.x + f.face*.9, f.y + 1.25, 3.3), k); cl.lerp(V3(f.x + f.face*.25, f.y + RR.S.top*.55, 0), k); c.k = k;
      R3.aura.position.set(f.x + f.face*.4, f.y + RR.S.top*.6, 1); R3.aura.color.set(FT_LOOK[f.ch].c); R3.aura.intensity = k*14;
      if(c.t > .56){ R3.cine = null; R3.aura.intensity = 0; }
    }
    // 맞을 때 카메라 쿡 찌르기 (살짝 줌 + 맞은 쪽으로)
    const kk = Math.min(1.6, R3.kick); R3.kick *= Math.exp(-dt*9);
    const kp = R3.hev.length ? R3.hev[R3.hev.length - 1].p : cl;
    cp.lerp(cl, .07*kk); cl.lerp(kp, .12*kk); fov -= kk*1.5;
  }
  for(const k in R3.models){ const R = R3.models[k]; R.root.visible = used.has(R); }
  // 카메라 부드럽게 + 흔들림
  const sm = sel ? 1 : 1 - Math.exp(-dt*(R3.cine ? 14 : 6));
  camS.p.lerp(cp, sm); camS.l.lerp(cl, sm);
  const sh = (G.shake || 0)*.014 + R3.kick*.03;
  cam.position.copy(camS.p).add(V3(rr(sh), rr(sh), 0)); cam.lookAt(camS.l);
  if(Math.abs(cam.fov - fov) > .01){ cam.fov += (fov - cam.fov)*Math.min(1, dt*12); cam.updateProjectionMatrix(); }
  // 빛: 필살기 땐 주변이 어두워짐
  const dim = R3.cine?.k || 0, L0 = R3.L0;
  R3.hemi.intensity = L0.h*(1 - dim*.75); R3.sun.intensity = L0.s*(1 - dim*.6); R3.back.intensity = L0.b*(1 - dim*.5);
  R3.sun.position.copy(R3.sunDir).multiplyScalar(22).add(V3(focus, 0, 0)); R3.sun.target.position.set(focus, 0, 0); R3.sun.target.updateMatrixWorld();
  R3.back.position.copy(R3.backDir).multiplyScalar(20).add(V3(focus, 0, 0)); R3.back.target.position.set(focus, 1, 0); R3.back.target.updateMatrixWorld();
  if(!R3.cine) R3.aura.intensity = 0;
  // 관객 들썩
  const C = st.crowd, dm = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = pv(), ps = pv();
  C.ex = Math.min(2, C.ex*Math.exp(-dt*.9)); const ex = sel ? .05 : C.ex;
  C.list.forEach((p, k) => { const j = Math.abs(Math.sin(now*(5 + ex*5)*p.sp + p.ph))*(.025 + ex*.22); e.set(0, p.ry, Math.sin(now*2*p.sp + p.ph)*.06*(1 + ex)); q.setFromEuler(e); sc.setScalar(p.s); ps.set(p.x, p.y + j, p.z); dm.compose(ps, q, sc); C.b.setMatrixAt(k, dm); C.h.setMatrixAt(k, dm); });
  C.b.instanceMatrix.needsUpdate = C.h.instanceMatrix.needsUpdate = true;
  // KO 꽃가루
  if(R3.conf > 0){ R3.conf -= dt; for(let j = 0; j < 5; j++){ const c = new THREE.Color().setHSL(Math.random(), .9, .6); emit(R3.fxB, focus + rr(6), 5 + Math.random()*2, rr(2) - .5, rr(1), -1.2 - Math.random(), rr(.5), 3.5, .09, [c.r, c.g, c.b], 1, .6); } }
  for(const s of R3.spr){ if(s.t >= s.life){ s.s.visible = false; continue; } s.t += fxdt; const k = s.t/s.life; s.s.scale.setScalar(s.sz*(.35 + EO(k)*.9)); s.s.material.opacity = 1 - k*k; }
  fxStep(R3.fxA, fxdt); fxStep(R3.fxB, fxdt);
  // 후처리 값: 색 번짐 · 필살기 주변 어둡게(화면 위 위치 기준)
  R3.chroma *= Math.exp(-dt*5);
  const U = R3.post.uniforms; U.amt.value = R3.chroma + dim*.006; U.dark.value = dim*.6;
  if(R3.cine){ const f = G.f[R3.cine.s]; tmp.a.set(f.x, f.y + 1, 0).project(cam); U.ctr.value.set(tmp.a.x*.5 + .5, tmp.a.y*.5 + .5); }
  R3.r.shadowMap.needsUpdate = true;
  if(R3.hq) R3.composer.render(); else R3.r.render(R3.scene, cam);
}
function ftTrail(tr, col){   // 궤적 띠 다시 채우기 (오래된 쪽일수록 어두움 = 더하기 섞임이라 사라짐)
  const P = tr.g.attributes.position.array, Cc = tr.g.attributes.color.array, pts = tr.pts; let n = 0;
  for(let i = 0; i < pts.length - 1; i++){
    const p = pts[i], q = pts[i+1], fa = Math.max(0, 1 - p.t/.13), fb = Math.max(0, 1 - q.t/.13);
    const vs = [[p.a, fa], [p.b, fa*.15], [q.a, fb], [p.b, fa*.15], [q.b, fb*.15], [q.a, fb]];
    for(const [v, f] of vs){ P[n*3] = v.x; P[n*3+1] = v.y; P[n*3+2] = v.z; Cc[n*3] = col[0]*f*1.6; Cc[n*3+1] = col[1]*f*1.6; Cc[n*3+2] = col[2]*f*1.6; n++; }
  }
  tr.g.setDrawRange(0, n); tr.g.attributes.position.needsUpdate = tr.g.attributes.color.needsUpdate = true; tr.m.visible = n > 0;
}

// ---------- 화면 위 표시 (HUD) ----------
function tx(s, x, y, px, fill, stroke = 'rgba(0,0,0,.65)', al = 'center', lw = .16){ const X = hc; X.font = `${Math.round(px)}px ${FONT}`; X.textAlign = al; X.textBaseline = 'middle'; X.lineJoin = 'round'; X.lineWidth = Math.max(2, px*lw); X.strokeStyle = stroke; X.strokeText(s, x, y); X.fillStyle = fill; X.fillText(s, x, y); }
function scr(x, y, z){ tmp.c.set(x, y, z).project(R3.cam); return [(tmp.c.x*.5 + .5)*HW, (.5 - tmp.c.y*.5)*HH, tmp.c.z < 1]; }
function rrect(x, y, w, h, r, fill){ hc.beginPath(); hc.roundRect(x, y, w, h, r); if(fill){ hc.fillStyle = fill; hc.fill(); } }
function star(x, y, r, n, fill, rot = 0){ const X = hc; X.beginPath(); for(let i = 0; i < n*2; i++){ const a = rot + i*Math.PI/n, q = i % 2 ? r*.62 : r*(1 + (i*7 % 5)*.04); X.lineTo(x + Math.cos(a)*q, y + Math.sin(a)*q); } X.closePath(); X.fillStyle = fill; X.fill(); }
function hpBar(s, f, v, dt, Z){
  const W = HW, bw = W*.37, bh = 22*Z, y = 18*Z, x0 = s === 1 ? W*.06 : W*.94 - bw, hp = f.hp/f.mx, X = hc, sk = 10*Z, dir = s === 1 ? 1 : -1;
  if(hp < v.chip){ v.chipD -= dt; if(v.chipD <= 0) v.chip = Math.max(hp, v.chip - dt*.55); } if(v.hp !== f.hp){ if(f.hp < v.hp) v.chipD = .45; v.hp = f.hp; }
  const bar = (a, b, fill) => { const L = s === 1 ? x0 + bw*(1 - b) : x0 + bw*a, R = s === 1 ? x0 + bw*(1 - a) : x0 + bw*b; X.beginPath(); X.moveTo(L + sk, y); X.lineTo(R + sk, y); X.lineTo(R, y + bh); X.lineTo(L, y + bh); X.closePath(); X.fillStyle = fill; X.fill(); };
  X.save(); X.shadowColor = 'rgba(0,0,0,.5)'; X.shadowBlur = 8*Z; bar(-.012, 1.012, '#14141f'); X.restore();
  bar(0, 1, '#2a1a22'); bar(0, v.chip, '#fff6e8');
  const g = X.createLinearGradient(0, y, 0, y + bh), low = hp < .3; g.addColorStop(0, low ? '#ff9a7a' : hp < .55 ? '#ffe27a' : '#9cff8a'); g.addColorStop(1, low ? '#d8262c' : hp < .55 ? '#f0a020' : '#2fb84a');
  bar(0, hp, low && (performance.now()/180 | 0) % 2 ? '#ff4a4a' : g);
  const C = FT_CH[f.ch], nx = s === 1 ? x0 + 4*Z : x0 + bw - 4*Z, ai = aiSides();
  tx(C.n, nx, y + bh + 14*Z, 17*Z, '#fff', 'rgba(0,0,0,.7)', s === 1 ? 'left' : 'right');
  const tag = ai[s] ? 'AI' : online ? (s === online.me ? '나' : '상대') : '나', tw = 30*Z, tx0 = s === 1 ? x0 - tw - 6*Z : x0 + bw + 6*Z;
  rrect(tx0, y - 2*Z, tw, bh + 4*Z, 6*Z, TEAM[s]); tx(tag, tx0 + tw/2, y + bh/2, 14*Z, '#fff', 'rgba(0,0,0,.35)');
  for(let i = 0; i < 2; i++){ const cx = s === 1 ? x0 + bw - 12*Z - i*22*Z : x0 + 12*Z + i*22*Z, cy = y + bh + 14*Z; X.beginPath(); X.arc(cx, cy, 7.5*Z, 0, 7); X.fillStyle = '#14141f'; X.fill(); X.beginPath(); X.arc(cx, cy, 5.5*Z, 0, 7); X.fillStyle = i < G.wins[s] ? '#ffcf33' : '#3a3a4a'; X.fill(); }
  const mw = bw*.6, mh = 9*Z, mx = s === 1 ? x0 : x0 + bw - mw, my = y + bh + 30*Z, full = f.m >= 100;   // 필살 게이지
  rrect(mx - 2*Z, my - 2*Z, mw + 4*Z, mh + 4*Z, 5*Z, '#14141f');
  const mg = X.createLinearGradient(mx, 0, mx + mw, 0); mg.addColorStop(0, '#8a5cff'); mg.addColorStop(1, full ? '#ffcf33' : '#d89bff');
  const fw = mw*f.m/100; rrect(s === 1 ? mx : mx + mw - fw, my, fw, mh, 4*Z, full && (performance.now()/120 | 0) % 2 ? '#fff' : mg);
  for(let k = 1; k < 4; k++){ X.fillStyle = 'rgba(0,0,0,.45)'; X.fillRect(mx + mw*k/4 - Z, my, 2*Z, mh); }
  if(full) tx(s === me() || ai[s] === false ? '필살 준비! (H · ;)' : '필살 준비!', s === 1 ? mx + mw + 8*Z : mx - 8*Z, my + mh/2, 13*Z, '#ffcf33', 'rgba(60,20,0,.8)', s === 1 ? 'left' : 'right');
}
function ftHud(dt){
  const X = hc, W = HW, H = HH, Z = Math.max(.65, W/1000);
  X.clearRect(0, 0, W, H);
  if(G.ph === 'select' || !G.f[1]) return ftHudSel(W, H, Z);
  const [, A, B] = G.f, ai = aiSides();
  if(G.ph === 'ko' && G.slow){ X.fillStyle = 'rgba(0,0,0,.6)'; X.fillRect(0, 0, W, H*.07); X.fillRect(0, H*.93, W, H*.07); }   // 슬로모션 영화 띠
  // 맞은 자리: 방사선·별 터짐·의성어·피해 숫자 (3D 위치 따라감)
  for(const e of R3.hev){
    e.t += dt*(G.slow > 0 ? .5 : 1); const [x, y, ok] = scr(e.p.x, e.p.y, e.p.z); if(!ok) continue;
    const life = e.hv === 3 ? 1.2 : .75, a = 1 - EZ((e.t - life*.65)/(life*.35)); if(a <= 0) continue;
    X.globalAlpha = a;
    if(e.t < .16 && !e.blk){ const k = e.t/.16, n = 14; X.fillStyle = `rgba(255,250,220,${1 - k})`; for(let i = 0; i < n; i++){ const an = i/n*Math.PI*2 + e.hv, r0 = (18 + k*60)*Z*(1 + e.hv*.3), r1 = r0 + (40 + (i%3)*18)*Z*(1 + e.hv*.4); X.beginPath(); X.moveTo(x + Math.cos(an - .05)*r0, y + Math.sin(an - .05)*r0); X.lineTo(x + Math.cos(an)*r1, y + Math.sin(an)*r1); X.lineTo(x + Math.cos(an + .05)*r0, y + Math.sin(an + .05)*r0); X.fill(); } }
    const pop = 1 + Math.max(0, 1 - e.t/.1)*.6, sz = (e.blk ? 26 : [34, 42, 56, 92][e.hv])*Z*pop, ox = x + (e.s === 2 ? -1 : 1)*sz*.5, oy = y - sz*.9 - e.t*30*Z;
    if(!e.blk) star(ox, oy, sz*1.05, 9, e.hv === 3 ? '#ffe14d' : e.hv === 2 ? '#ff5a3c' : e.hv ? '#ff8a2a' : '#ffcf33', e.t*.5 + e.hv);
    else { X.beginPath(); X.arc(ox, oy, sz*.95, 0, 7); X.fillStyle = 'rgba(40,110,200,.75)'; X.fill(); }
    tx(e.txt, ox, oy, sz, e.blk ? '#e6f6ff' : '#fff', e.blk ? '#16406e' : '#5a1a08', 'center', .2);
    if(e.n) tx('-' + e.n, ox + sz*.9, oy - sz*.7 - e.t*20*Z, (18 + e.hv*5)*Z, '#ff4a4a', '#fff', 'center', .22);
    X.globalAlpha = 1;
  }
  R3.hev = R3.hev.filter(e => e.t < (e.hv === 3 ? 1.2 : .75));
  // 머리 위 이름표 · 콤보
  for(const s of [1, 2]){
    const f = G.f[s], R = R3.v[s].R; if(!R) continue;
    const [x, y, ok] = scr(f.x, f.y + R.S.top + .28, 0); if(!ok) continue;
    if(G.ph !== 'over' && f.st !== 'ko'){ const t = tagOf(s); X.beginPath(); X.moveTo(x - 6*Z, y + 6*Z); X.lineTo(x + 6*Z, y + 6*Z); X.lineTo(x, y + 13*Z); X.fillStyle = TEAM[s]; X.fill(); tx(t, x, y - 2*Z, 15*Z, '#fff', TEAM[s]); }
    const cb = G.cb[s]; if(cb.n >= 2 && cb.t){ const k = 1 + Math.max(0, cb.t - 62)*.06, cx = x + (s === 1 ? -1 : 1)*60*Z; tx(cb.n + '', cx, y - 34*Z, 44*Z*k, '#ffcf33', '#5a1a08', 'center', .2); tx('콤보!', cx, y - 6*Z, 18*Z*k, '#fff', '#5a1a08'); }
  }
  hpBar(1, A, R3.v[1], dt, Z); hpBar(2, B, R3.v[2], dt, Z);
  // 시간
  const tm = Math.ceil(G.tm/60), tcx = W/2;
  rrect(tcx - 34*Z, 8*Z, 68*Z, 56*Z, 14*Z, 'rgba(20,20,31,.85)'); X.strokeStyle = 'rgba(255,255,255,.25)'; X.lineWidth = 2; X.stroke();
  tx(String(tm), tcx, 37*Z, 36*Z, tm <= 10 && (performance.now()/250 | 0) % 2 ? '#ff6b6b' : '#fff');
  tx(`라운드 ${G.rd}`, tcx, 74*Z, 12*Z, '#ddd');
  // 필살기 이름 띠 (컷인)
  if(R3.cine && R3.cine.k > .02){
    const c = R3.cine, k = c.k, f = G.f[c.s], y = H*.7, sl = (1 - EO(Math.min(1, c.t/.18)))*W*(f.face > 0 ? -1 : 1);
    X.save(); X.globalAlpha = k; X.translate(sl, 0); X.fillStyle = 'rgba(10,10,20,.75)'; X.beginPath(); X.moveTo(0, y - 40*Z); X.lineTo(W, y - 60*Z); X.lineTo(W, y + 20*Z); X.lineTo(0, y + 40*Z); X.fill();
    X.fillStyle = c.c; X.fillRect(0, y + 36*Z, W, 4*Z); tx(c.n + '!', W/2, y - 10*Z, 54*Z, '#fff', c.c, 'center', .14); tx(FT_CH[f.ch].n, W/2, y + 28*Z, 15*Z, c.c); X.restore();
  }
  // 가운데 큰 글자: 라운드 시작 · KO · 끝
  if(G.ph === 'intro'){ const go = G.pt <= 40, k = go ? 1 + (40 - G.pt)/40*.2 : 1 + Math.max(0, G.pt - 85)*.04; tx(go ? '싸워라!' : `라운드 ${G.rd}`, W/2, H*.42, (go ? 110 : 84)*Z*k, go ? '#ffcf33' : '#fff', '#5a1a08', 'center', .14); }
  if(G.ph === 'ko'){
    const t = FT.KO - G.pt, k = 1 + Math.max(0, 10 - t)*.08, j = G.slow ? rr(4*Z) : 0;
    tx(G.msg, W/2 + j, H*.42 + j, 150*Z*k, G.msg === 'K.O.!' ? '#ff4a4a' : '#ffcf33', '#fff', 'center', .1);
  }
  if(G.ph === 'over'){
    const w = G.win, m = me();
    tx(!w ? '무승부!' : w === m ? '이겼다!' : online ? '상대 승리!' : 'AI 승리!', W/2, H*.36, 110*Z, w ? TEAM[w] : '#fff', '#fff', 'center', .1);
    if(w) tx(`${FT_CH[G.ch[w]].n} 승리 · ${G.wins[1]} : ${G.wins[2]}`, W/2, H*.5, 24*Z, '#fff');
    if(G.pt > 90) tx('펀치를 누르면 다시', W/2, H*.6, 20*Z, '#ffcf33');
  }
}
function ftHudSel(W, H, Z){
  const ai = aiSides(), n = FT_CH.length + 1, X = hc; cards = [];
  X.fillStyle = 'rgba(10,10,25,.35)'; X.fillRect(0, 0, W, H*.14);
  tx('캐릭터 고르기', W/2, H*.075, 46*Z, '#ffcf33', '#5a1a08', 'center', .14);
  for(let i = 0; i < n; i++){
    const [cx] = scr(6 + (i - 3)*1.55, 0, 0), [, top] = scr(6 + (i - 3)*1.55, 2.35, 0), [, bot] = scr(6 + (i - 3)*1.55, -.1, 0), w = W/n*.9, x = cx - w/2, y = top, h = bot - top + 58*Z;
    const on = [1, 2].filter(s => G.sel[s].i === i);
    rrect(x, y, w, h, 12*Z, on.length ? 'rgba(255,255,255,.12)' : 'rgba(10,12,24,.25)');
    on.forEach((s, j) => { X.lineWidth = (G.sel[s].ok ? 6 : 3)*Z; X.strokeStyle = TEAM[s]; X.beginPath(); X.roundRect(x + j*6*Z, y + j*6*Z, w - j*12*Z, h - j*12*Z, 12*Z); X.stroke(); });
    if(i < FT_CH.length){ tx(FT_CH[i].n, cx, bot + 16*Z, 17*Z, '#fff'); X.font = `${Math.round(11*Z)}px ${FONT}`; const fl = FT_CH[i].feel.split(', '); fl.forEach((t, k) => tx(t, cx, bot + 36*Z + k*14*Z, 11*Z, '#d8dcef', 'rgba(0,0,0,.6)')); }
    else { tx('?', cx, (top + bot)/2, 120*Z, '#ffcf33', '#5a1a08'); tx('랜덤', cx, bot + 16*Z, 17*Z, '#fff'); tx('누가 나올까?', cx, bot + 36*Z, 11*Z, '#d8dcef'); }
    for(const s of on) tx(tagOf(s), cx + (on.length > 1 ? (s === 1 ? -w*.22 : w*.22) : 0), y - 12*Z, 16*Z, '#fff', TEAM[s]);
    for(const s of on) if(G.sel[s].ok) tx('결정!', cx + (on.length > 1 ? (s === 1 ? -w*.22 : w*.22) : 0), y + 18*Z, 15*Z, '#ffcf33', '#5a1a08');
    cards.push({i, x, y, w, h});
  }
  for(const s of [1, 2]){   // 아래: 고른 캐릭터 설명
    const i = G.sel[s].i, C = FT_CH[i], x = s === 1 ? W*.25 : W*.75, y = H*.9;
    rrect(x - W*.22, y - 26*Z, W*.44, 52*Z, 12*Z, 'rgba(10,12,24,.7)'); X.fillStyle = TEAM[s]; X.fillRect(s === 1 ? x - W*.22 : x + W*.22 - 6*Z, y - 26*Z, 6*Z, 52*Z);
    tx(C ? `${C.n} · 필살기 ${C.sp.n}` : '랜덤 · 누가 나올까?', x, y - 9*Z, 17*Z, '#fff', TEAM[s]);
    tx(G.sel[s].ok ? '결정! (막기로 취소)' : ai[s] ? 'AI가 고르는 중…' : '←→ 고르기 · 펀치로 결정 · 클릭도 돼요', x, y + 13*Z, 12*Z, G.sel[s].ok ? '#ffcf33' : '#ccd');
  }
}
function draw(){
  if(hud.offsetParent === null) return;
  const [W, H] = fitRect(hud, hc); HW = W; HH = H;
  if(!FONT) FONT = cssVar('--f-body') || 'sans-serif';
  if(err || !R3){
    hc.fillStyle = '#0d1013'; hc.fillRect(0, 0, W, H);
    tx(err || '3D 격투장 불러오는 중…', W/2, H/2, 20, err ? '#ffb0a0' : '#fff');
    if(!err) tx('처음 한 번은 몇 초 걸려요', W/2, H/2 + 30, 13, '#aaa');
    return;
  }
  const now = performance.now(), dt = prevT ? Math.min(.1, (now - prevT)/1000) : .016; prevT = now;
  ftDraw(dt, now/1000); ftHud(dt);
}
addEventListener('resize', () => { if(!$('#view-'+ID).hidden) draw(); });
update();
})();
