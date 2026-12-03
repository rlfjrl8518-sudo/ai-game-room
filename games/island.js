/* ================= 섬 쟁탈전 ================= */
// 육각 섬에서 2~8명이 매 턴 동시에 몰래 명령 → 한꺼번에 처리. 방장(혼자면 내 브라우저)이 판정, 손님은 안개 걸린 화면만 받음
// 화면은 three.js(카트와 같은 고정 CDN), 규칙·AI는 DOM 없이 node에서도 돌아감
(() => {
/* ---------- 규칙 ---------- */
const DIRS = [[1,0],[1,-1],[0,-1],[-1,0],[-1,1],[0,1]];
const COST = {troop:2, village:8, wall:4};
const COL = ['#9aa3ad', '#e5484d', '#3e8ef7', '#f5b82e', '#30a46c', '#a065e0', '#f7793b', '#ec5f9e', '#14b3a8'];   // 0 = 중립
const CNAME = ['중립', '빨강', '파랑', '노랑', '초록', '보라', '주황', '분홍', '청록'];
function rng(seed){ let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
const pass = t => t.t !== 'mount';
// 지키는 쪽 보너스: 숲·마을은 병력이 있을 때만, 성벽·본진 성은 비어 있어도
const defOf = t => (t.n > 0 ? (t.t === 'forest') + (t.b === 1) : 0) + (t.w ? 2 : 0) + (t.b === 2 ? 2 : 0);

// 칸 k에서 걸음 수 (산은 못 지나감)
function dist(T, from){
  const d = new Array(T.length).fill(1e9), q = [...from]; from.forEach(k => d[k] = 0);
  for(let h=0; h<q.length; h++){ const k = q[h]; for(const j of T[k].nb) if(pass(T[j]) && d[j] > d[k] + 1){ d[j] = d[k] + 1; q.push(j); } }
  return d;
}

// 섬 만들기: 가운데가 높은 잡음 → 육지, 숲 덩어리, 산. 가장 큰 이어진 땅만 남김
function genMap(np, seed){
  for(let tryN=0; ; tryN++){
    const rnd = rng(seed + tryN*7919), R = np <= 2 ? 4 : np <= 4 ? 5 : np <= 6 ? 6 : 7;
    const bump = n => Array.from({length:n}, () => [(rnd()*2-1)*R, (rnd()*2-1)*R*.9, (rnd()*2-1)*.45]);
    const hb = bump(9), fb = bump(7), noise = (B, x, y) => B.reduce((s, [bx, by, a]) => s + a*Math.exp(-((x-bx)**2 + (y-by)**2)/5), 0);
    let T = [];
    for(let q=-R; q<=R; q++) for(let r=Math.max(-R, -q-R); r<=Math.min(R, -q+R); r++){
      const x = q + r/2, y = r*.866, d = Math.hypot(x, y)/R, h = 1 - d**1.7 + noise(hb, x, y) + (rnd() - .5)*.18;
      if(h < .22) continue;
      const f = noise(fb, x, y) + (rnd() - .5)*.3;
      T.push({q, r, h, t: h > .95 && rnd() < .55 ? 'mount' : f > .12 ? 'forest' : 'plain', own:0, n:0, b:0, w:0});
    }
    let at = new Map(T.map((t, i) => [t.q + ',' + t.r, i]));
    T.forEach(t => t.nb = DIRS.map(([a, b]) => at.get((t.q + a) + ',' + (t.r + b))).filter(j => j !== undefined));
    // 이어진 덩어리 중 가장 큰 것 (산은 가장자리 장식으로만 남김)
    const comp = new Array(T.length).fill(-1); let best = -1, bestN = 0;
    T.forEach((t, i) => { if(comp[i] >= 0 || !pass(t)) return; const d = dist(T, [i]); let n = 0; d.forEach((v, j) => { if(v < 1e9){ comp[j] = i; n++; } }); if(n > bestN){ bestN = n; best = i; } });
    const keep = T.map((t, i) => comp[i] === best || (!pass(t) && t.nb.some(j => comp[j] === best)));
    if(bestN < np*11) continue;
    const old = T; T = []; const ni = old.map((t, i) => keep[i] ? T.push(t) - 1 : -1);
    T.forEach((t, i) => { t.i = i; t.nb = t.nb.map(j => ni[j]).filter(j => j >= 0); });
    // 본진: 서로 가장 먼 칸부터 (걸음 수 기준)
    const land = T.filter(pass).map(t => t.i), caps = [];
    let d = dist(T, [land[rnd()*land.length|0]]);
    caps.push(land.reduce((a, b) => d[b] > d[a] ? b : a));
    while(caps.length < np){ d = dist(T, caps); caps.push(land.reduce((a, b) => d[b] > d[a] ? b : a)); }
    d = dist(T, caps); if(Math.min(...caps.map(c => { const e = dist(T, [c]); return Math.min(...caps.filter(x => x !== c).map(x => e[x])); })) < (np > 4 ? 3 : 4)) continue;
    caps.forEach((k, p) => { Object.assign(T[k], {t:'plain', b:2, own:p+1, n:4}); T[k].nb.forEach(j => { if(T[j].t === 'mount') T[j].t = 'plain'; }); });
    // 중립 마을: 본진마다 2칸 거리에 하나씩(공평하게) + 남은 곳에 듬성듬성
    const vil = [], ok = k => T[k].t !== 'mount' && !T[k].b && d[k] >= 2 && vil.every(v => dist(T, [v])[k] >= 2);
    for(const c of caps){ const e = dist(T, [c]), c2 = T.filter(t => e[t.i] === 2 && ok(t.i)); if(c2.length) vil.push(c2[rnd()*c2.length|0].i); }
    const extra = Math.round(land.length/12) - np;
    for(let k=0, n=0; k<300 && n<extra; k++){ const i = land[rnd()*land.length|0]; if(ok(i) && d[i] >= 3){ vil.push(i); n++; } }
    vil.forEach(k => Object.assign(T[k], {t: T[k].t === 'forest' ? 'forest' : 'plain', b:1, n: 2 + (rnd() < .5)}));
    T.forEach(t => { delete t.h; });
    return {T, caps};
  }
}

function newGame(players, o = {}){
  const seed = o.seed ?? (Math.random()*1e9|0), {T, caps} = genMap(players.length, seed);
  return {seed, T, turn:1, maxTurn: o.turns || 16, fog: o.fog !== false, over:false, winner:0, ev:null,
    P: players.map((p, i) => ({name:p.name, ai:!!p.ai, gold:6, alive:true, cap:caps[i], ready:false})), orders: players.map(() => ({m:[], b:[]}))};
}
const income = (S, p) => { let n = 0, v = 0; for(const t of S.T) if(t.own === p){ n++; if(t.b === 1) v++; } return 2 + 2*v + (n/5|0) + (S.T[S.P[p-1].cap].own === p ? 2 : 0); };
const score = (S, p) => S.T.reduce((s, t) => s + (t.own === p ? 1 + (t.b === 1)*3 + (t.b === 2)*5 : 0), 0);
const buildOk = (t, kind) => kind === 'troop' ? t.b >= 1 : kind === 'village' ? t.b === 0 && t.t === 'plain' : !t.w;

// 명령 정리: 내 칸에서만, 돈·병력 넘치는 건 버림. 칸마다 같은 짓기는 한 번
function clean(S, p, o){
  const T = S.T, out = {m:[], b:[]}; let gold = S.P[p-1].gold; const used = new Map(), done = new Set();
  for(const x of o?.b || []){
    const [k, kind] = x, t = T[k], c = kind === 'troop' ? Math.max(1, Math.min(20, x[2]|0)) : 1;
    if(!t || t.own !== p || !COST[kind] || !buildOk(t, kind) || (kind !== 'troop' && done.has(k + kind))) continue;
    const cost = COST[kind]*c; if(cost > gold) continue;
    gold -= cost; done.add(k + kind); out.b.push(kind === 'troop' ? [k, kind, c] : [k, kind]);
  }
  for(const [f, to, n0] of o?.m || []){
    const a = T[f], b = T[to], n = Math.min(n0|0, (a?.n || 0) - (used.get(f) || 0));
    if(!a || !b || a.own !== p || !a.nb.includes(to) || !pass(b) || n < 1) continue;
    used.set(f, (used.get(f) || 0) + n);
    const same = out.m.find(m => m[0] === f && m[1] === to); same ? same[2] += n : out.m.push([f, to, n]);
  }
  return out;
}

// 한 턴 처리 → S.ev에 연출용 기록
function resolve(S){
  const T = S.T, ev = {mv:[], clash:[], fight:[], lost:[], built:[], turn:S.turn};
  const ords = S.P.map((p, i) => p.alive ? clean(S, i+1, S.orders[i]) : {m:[], b:[]});
  // 1. 사기·짓기 (바로 효과: 성벽은 이번 턴 싸움부터 막아 줌)
  ords.forEach((o, i) => o.b.forEach(([k, kind, c = 1]) => {
    S.P[i].gold -= COST[kind]*c; ev.built.push([k, kind, c, i+1]);
    if(kind === 'troop') T[k].n += c; else if(kind === 'village') T[k].b = 1; else T[k].w = 1;
  }));
  // 2. 모두 동시에 출발 (새로 산 병력은 다음 턴부터 움직임 — clean이 산 것 전 병력으로 잼)
  const mv = [];
  ords.forEach((o, i) => o.m.forEach(([f, to, n]) => { T[f].n -= n; mv.push({f, to, n, p:i+1}); }));
  ev.mv = mv.map(m => [m.f, m.to, m.n, m.p]);
  // 3. 맞부딪힘: 서로 상대 칸으로 가던 두 부대는 길 중간에서 먼저 싸움
  for(const a of mv) for(const b of mv) if(a.f === b.to && a.to === b.f && a.p !== b.p && a.n > 0 && b.n > 0){
    const k = Math.min(a.n, b.n); a.n -= k; b.n -= k; ev.clash.push([a.f, a.to, k]);
  }
  // 4. 칸마다 싸움: 제일 센 편이 차지하고 둘째 편 힘만큼 잃음. 비기면 다 쓰러지고 주인은 그대로
  const arr = new Map(); for(const m of mv) if(m.n > 0){ if(!arr.has(m.to)) arr.set(m.to, []); arr.get(m.to).push(m); }
  for(const [k, list] of arr){
    const t = T[k], side = new Map(), bonus = defOf(t);
    if(t.n > 0 || t.own || t.w || t.b === 2) side.set(t.own, t.n);
    for(const m of list) side.set(m.p, (side.get(m.p) || 0) + m.n);
    const sides = [...side].map(([p, n]) => ({p, n, e: n + (p === t.own ? bonus : 0)})).sort((a, b) => b.e - a.e);
    const [top, sec] = sides, was = t.own;
    if(!sec){ t.own = top.p; t.n = top.n; continue; }   // 우리 땅 지원 · 빈 땅 차지
    if(top.e === sec.e) t.n = 0;
    else { t.n = Math.min(top.n, top.e - sec.e); t.own = top.p; if(was !== top.p) t.w = 0; }   // 뺏긴 성벽은 무너짐
    ev.fight.push([k, sides.map(s => [s.p, s.n]), top.e === sec.e ? -1 : top.p, t.n, was]);
  }
  // 5. 본진 잃으면 탈락: 금은 뺏은 사람에게, 땅은 중립으로. 뺏긴 본진은 마을이 됨
  S.P.forEach((P, i) => {
    const p = i+1, c = T[P.cap]; if(!P.alive || c.own === p) return;
    P.alive = false; ev.lost.push([p, c.own]);
    if(c.own > 0) S.P[c.own-1].gold += P.gold;
    P.gold = 0; c.b = 1; T.forEach(t => { if(t.own === p) t.own = 0; });
  });
  // 6. 수입 · 다음 턴
  S.P.forEach((P, i) => { if(P.alive) P.gold += income(S, i+1); P.ready = false; });
  S.orders = S.P.map(() => ({m:[], b:[]}));
  const alive = S.P.map((p, i) => p.alive ? i+1 : 0).filter(Boolean);
  if(alive.length <= 1){ S.over = true; S.winner = alive[0] || 0; }
  else if(S.turn >= S.maxTurn){ S.over = true; S.winner = alive.reduce((a, b) => score(S, b) > score(S, a) ? b : a); }
  else S.turn++;
  S.ev = ev;
  return ev;
}

// 내 땅에서 2칸 안만 보임 (지형·건물은 늘 보임 — 지도는 다 앎)
function visible(S, p){
  const T = S.T, see = new Uint8Array(T.length);
  if(!S.fog || S.over || !p || !S.P[p-1].alive) return see.fill(1);
  T.forEach(t => { if(t.own !== p) return; see[t.i] = 1; for(const j of t.nb){ see[j] = 1; for(const k of T[j].nb) see[k] = 1; } });
  return see;
}
// p 번 사람에게 보낼 화면 (안개 칸은 주인·병력 -1, 남의 돈 숨김)
function view(S, p){
  const see = visible(S, p), V = JSON.parse(JSON.stringify({...S, orders:undefined}));
  V.T.forEach((t, i) => { if(!see[i]){ t.own = -1; t.n = -1; t.w = 0; } });
  V.P.forEach((P, i) => { if(i+1 !== p && !S.over) P.gold = -1; });
  if(V.ev){ const s = k => see[k]; V.ev.mv = V.ev.mv.filter(m => s(m[0]) || s(m[1])); V.ev.fight = V.ev.fight.filter(f => s(f[0])); V.ev.clash = V.ev.clash.filter(c => s(c[0]) || s(c[1])); V.ev.built = V.ev.built.filter(b => s(b[0])); }
  V.me = p; V.see = Array.from(see);
  return V;
}

// AI: 본진 지키고, 이길 수 있는 이웃을 여럿이 모여 치고, 남는 병력은 앞으로. lvl 0~2
// ponytail: AI는 안개 없이 전체를 봄 (쉬움은 실수로 보정). 공정하게 하려면 view()로 판단
function aiOrders(S, p, lvl = 1, rnd = Math.random){
  const T = S.T, o = {m:[], b:[]}, me = S.P[p-1]; let gold = me.gold;
  const enemyNear = k => T[k].nb.reduce((s, j) => s + (T[j].own > 0 && T[j].own !== p ? T[j].n : 0), 0);
  const mine = T.filter(t => t.own === p), frontD = dist(T, T.filter(t => pass(t) && t.own !== p).map(t => t.i));
  const buy = (k, c) => { c = Math.min(c, gold/COST.troop|0); if(c > 0){ o.b.push([k, 'troop', c]); gold -= c*COST.troop; T[k]._buy = (T[k]._buy || 0) + c; } };
  // 1) 돈: 위험한 본진·마을 → 마을 짓기 → 앞쪽 건물에서 병력
  const cap = T[me.cap], capNeed = enemyNear(me.cap) + (lvl ? 1 : 0) - cap.n - defOf(cap);
  if(capNeed > 0) buy(me.cap, capNeed);
  for(const t of mine) if(t.b === 1){ const need = enemyNear(t.i) - t.n - 1; if(need > 0 && rnd() < .4 + lvl*.3) buy(t.i, need); }
  const vils = mine.filter(t => t.b === 1).length, late = S.maxTurn - S.turn;
  if(gold >= COST.village && late > 4 && vils < mine.length/(5 - lvl)){
    const spot = mine.filter(t => t.t === 'plain' && !t.b && !enemyNear(t.i) && frontD[t.i] >= (lvl ? 2 : 1)).sort((a, b) => b.nb.length - a.nb.length)[0];
    if(spot && rnd() < .5 + lvl*.25){ o.b.push([spot.i, 'village']); gold -= COST.village; }
  }
  if(lvl === 2 && gold >= COST.wall + 4 && enemyNear(me.cap) > cap.n && !cap.w){ o.b.push([me.cap, 'wall']); gold -= COST.wall; }
  const spawn = mine.filter(t => t.b >= 1).sort((a, b) => frontD[a.i] - frontD[b.i]);
  if(spawn.length) buy(spawn[0].i, Math.max(0, (gold - (lvl === 2 ? 2 : 0))/COST.troop|0));
  // 2) 칸마다 남겨 둘 병력
  const free = new Map();
  for(const t of mine){
    const thr = enemyNear(t.i), keep = t.b === 2 ? Math.max(0, thr + (lvl ? 1 : 0) - defOf(t) - (t._buy || 0)) : thr && (t.b || !lvl) ? Math.ceil(thr*.4) : 0;
    free.set(t.i, Math.max(0, t.n - keep));
  }
  // 3) 공격·차지: 값어치 높은 이웃부터, 닿는 내 칸 병력 모아서
  const targ = [];
  for(const t of T) if(pass(t) && t.own !== p && t.nb.some(j => T[j].own === p)){
    const reinf = t.own > 0 ? t.nb.reduce((s, j) => s + (T[j].own === t.own ? T[j].n : 0), 0) : 0;
    const need = t.n + defOf(t) + (t.own === 0 && !t.n ? 0 : 1) + (lvl === 2 ? Math.ceil(reinf*.35) : 0);
    const val = (t.b === 2 && t.own > 0 ? 12 : t.b ? 6 : t.own > 0 ? 3 : 2) - need*.4 + rnd()*(lvl ? .5 : 2);
    targ.push({t, need: Math.max(1, need), val});
  }
  targ.sort((a, b) => b.val - a.val);
  for(const {t, need} of targ){
    if(lvl === 0 && rnd() < .25) continue;
    const src = t.nb.filter(j => T[j].own === p && free.get(j) > 0).sort((a, b) => free.get(b) - free.get(a));
    const have = (lvl ? src : src.slice(0, 1)).reduce((s, j) => s + free.get(j), 0);
    if(have < need) continue;
    let left = need + (lvl === 2 ? Math.min(2, have - need) : 0);
    for(const j of src){ if(left <= 0) break; const n = Math.min(left, free.get(j)); o.m.push([j, t.i, n]); free.set(j, free.get(j) - n); left -= n; }
  }
  // 4) 뒤에 남은 병력은 앞쪽(남의 땅에 가까운 쪽)으로
  for(const t of mine){
    const n = free.get(t.i); if(n < 1 || enemyNear(t.i) || t.nb.some(j => T[j].own !== p && pass(T[j]))) continue;
    const nx = t.nb.filter(j => T[j].own === p && frontD[j] < frontD[t.i]).sort((a, b) => frontD[a] - frontD[b])[0];
    const k = t.b === 2 ? n - 1 : n;   // 본진엔 하나는 남김
    if(nx !== undefined && k > 0) o.m.push([t.i, nx, k]);
  }
  T.forEach(t => delete t._buy);
  o.m = o.m.filter(m => m[2] > 0);
  return o;
}

if(typeof window === 'undefined'){ module.exports = {genMap, newGame, clean, resolve, view, visible, aiOrders, income, score, defOf, dist, COST}; return; }

/* ---------- 화면 ---------- */
const SQ3 = Math.sqrt(3), ANIM_MS = 2600;
const hexPts = (cx, cy, r) => [...Array(6)].map((_, k) => { const a = Math.PI/3*k - Math.PI/2; return `${(cx + r*Math.cos(a)).toFixed(1)},${(cy + r*Math.sin(a)*.62).toFixed(1)}`; }).join(' ');
const cardHex = (cx, cy, top, side, edge) => `<polygon points="${hexPts(cx, cy + 5, 13)}" fill="${side}"/><polygon points="${hexPts(cx, cy, 13)}" fill="${top}"${edge ? ` stroke="${edge}" stroke-width="2"` : ''}/>`;
const CARD = [[56,40,'#8ed067'],[78,40,'#5fae55'],[100,40,'#8ed067','#3e8ef7'],[45,54,'#8ed067','#e5484d'],[67,54,'#8ed067'],[89,54,'#5fae55'],[111,54,'#8ed067','#3e8ef7'],[56,68,'#8ed067','#e5484d'],[78,68,'#8ed067'],[100,68,'#8ed067']];
addGame({
  id:'island', title:'섬 쟁탈전', desc:'모두 동시에 몰래 명령! 3D 육각 섬 땅따먹기 전략', tag:'AI · 친구 최대 8명', wide:true,
  svg:`<svg viewBox="0 0 160 110"><defs><linearGradient id="isSeaG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6fd0f0"/><stop offset="1" stop-color="#2a86c2"/></linearGradient></defs>
    <rect width="160" height="110" fill="url(#isSeaG)"/><ellipse cx="78" cy="60" rx="66" ry="36" fill="#7fdbe0" opacity=".55"/><ellipse cx="78" cy="58" rx="56" ry="29" fill="#efd9a0"/>
    ${CARD.map(([x, y, c, e]) => cardHex(x, y, c, '#a8744a', e)).join('')}
    <g transform="translate(45 44)"><rect x="-8" y="0" width="16" height="9" fill="#ece3d1"/><rect x="-10" y="-5" width="5" height="14" fill="#f3ecdf"/><rect x="5" y="-5" width="5" height="14" fill="#f3ecdf"/>
      <path d="M-11-5-7.5-11-4-5ZM4-5 7.5-11 11-5Z" fill="#e5484d"/><rect x="-1" y="-14" width="1.4" height="14" fill="#555"/><path d="M.4-14H8L6-11.5 8-9H.4Z" fill="#e5484d"/></g>
    <g transform="translate(111 46)"><rect x="-8" y="0" width="16" height="9" fill="#ece3d1"/><rect x="-10" y="-5" width="5" height="14" fill="#f3ecdf"/><rect x="5" y="-5" width="5" height="14" fill="#f3ecdf"/>
      <path d="M-11-5-7.5-11-4-5ZM4-5 7.5-11 11-5Z" fill="#3e8ef7"/><rect x="-1" y="-14" width="1.4" height="14" fill="#555"/><path d="M.4-14H8L6-11.5 8-9H.4Z" fill="#3e8ef7"/></g>
    <g fill="#2f8f4e"><path d="M74 38l4-9 4 9Z"/><path d="M80 41l3.5-8 3.5 8Z"/><path d="M85 52l4-9 4 9Z"/></g>
    <path d="M62 50Q72 30 86 44" fill="none" stroke="#e5484d" stroke-width="3" stroke-linecap="round"/><path d="M88 46l-7 0 4-6Z" fill="#e5484d"/>
    <path d="M100 52Q90 66 76 62" fill="none" stroke="#3e8ef7" stroke-width="3" stroke-linecap="round"/><path d="M74 61l6-4 0 7Z" fill="#3e8ef7"/>
    <circle cx="70" cy="66" r="3" fill="#e5484d"/><circle cx="70" cy="62.5" r="2.2" fill="#ffd9b5"/><circle cx="76" cy="67" r="3" fill="#e5484d"/><circle cx="76" cy="63.5" r="2.2" fill="#ffd9b5"/>
    <g fill="#fff" opacity=".9"><ellipse cx="128" cy="18" rx="14" ry="6"/><ellipse cx="136" cy="14" rx="8" ry="6"/><ellipse cx="26" cy="24" rx="11" ry="5"/></g></svg>`,
  html:`<style>
    #view-island .is-stage{position:relative;width:min(100%,calc(76vh*16/9));aspect-ratio:16/9;margin:0 auto;border-radius:14px;overflow:hidden;background:#bfe6f7;box-shadow:0 18px 40px rgba(0,0,0,.45);user-select:none;-webkit-user-select:none;touch-action:none}
    #isGl{position:absolute;inset:0;width:100%;height:100%;display:block;cursor:grab} #isGl.drag{cursor:grabbing} #isGl.pt{cursor:pointer}
    .is-lab{position:absolute;inset:0;pointer-events:none;overflow:hidden}
    .is-n{position:absolute;left:0;top:0;min-width:24px;padding:1px 7px 0;border-radius:999px;color:#fff;font:16px/1.35 var(--f-body);text-align:center;border:2px solid #fff;box-shadow:0 3px 8px rgba(0,0,0,.3);text-shadow:0 1px 0 rgba(0,0,0,.3);white-space:nowrap;will-change:transform}
    .is-n.mv{background:#fff!important;font-size:14px;text-shadow:none;border-width:2.5px} .is-n.bd{font-size:13px;background:rgba(20,26,34,.82)!important;border-color:rgba(255,255,255,.6)}
    .is-n.fx{font-size:20px;background:rgba(20,26,34,.85)!important;border-color:#ffd25a;transition:opacity .4s}
    .is-top{position:absolute;left:10px;right:10px;top:10px;display:flex;gap:8px;align-items:flex-start;pointer-events:none}
    .is-chip{background:rgba(16,22,30,.74);backdrop-filter:blur(6px);color:#fff;border-radius:12px;padding:7px 12px;font-size:15px;white-space:nowrap;box-shadow:0 4px 14px rgba(0,0,0,.2)}
    .is-chip small{color:#aeb8c2;font-size:12px;margin-left:4px} .is-chip.gold b{color:#ffd25a}
    .is-pls{display:flex;gap:4px;flex-wrap:wrap;flex:1;justify-content:center}
    .is-pl{display:flex;align-items:center;gap:5px;background:rgba(16,22,30,.66);color:#fff;border-radius:999px;padding:4px 10px 4px 5px;font-size:13px}
    .is-pl i{width:14px;height:14px;border-radius:50%;border:2px solid #fff;display:inline-block} .is-pl.out{opacity:.4;text-decoration:line-through} .is-pl.me{outline:2px solid #ffd25a}
    .is-bar{position:absolute;left:0;top:0;height:4px;background:#ffd25a;transition:width .25s linear}
    .is-pop{position:absolute;right:12px;bottom:12px;width:224px;background:rgba(255,255,255,.97);color:#1b2026;border-radius:14px;padding:10px;box-shadow:0 12px 32px rgba(0,0,0,.35);font-size:13px;pointer-events:auto;will-change:transform}
    .is-pop .tt{display:flex;justify-content:space-between;align-items:baseline;font-size:16px} .is-pop .tt small{font-size:12px;color:#6b7580}
    .is-pop .sub{color:#6b7580;margin:2px 0 4px}
    .is-pop .ln{display:flex;align-items:center;gap:6px;margin-top:5px;padding:5px 6px 5px 9px;border-radius:9px;background:#eef1f4}
    .is-pop .ln span{flex:1} .is-pop .ln b{min-width:18px;text-align:center}
    .is-pop button{all:unset;cursor:pointer;border-radius:8px;text-align:center}
    .is-pop .pm{width:24px;height:24px;line-height:24px;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.15);font-size:16px}
    .is-pop .act{display:flex;justify-content:space-between;width:calc(100% - 20px);padding:7px 10px;margin-top:5px;background:#eef1f4} .is-pop .act:hover{background:#e1e7ed}
    .is-pop .act.on{background:#ffe7a8} .is-pop .act:disabled{opacity:.4;cursor:default} .is-pop .hint{color:#6b7580;font-size:12px;margin-top:6px}
    .is-ban{position:absolute;left:50%;top:42%;transform:translate(-50%,-50%) scale(.85);font:52px var(--f-display);color:#fff;text-shadow:0 4px 0 rgba(0,0,0,.35),0 0 30px rgba(0,0,0,.35);pointer-events:none;opacity:0;transition:opacity .35s,transform .35s;white-space:nowrap}
    .is-ban.on{opacity:1;transform:translate(-50%,-50%) scale(1)}
    .is-over{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);background:rgba(16,22,30,.9);backdrop-filter:blur(8px);color:#fff;border-radius:18px;padding:20px 26px;min-width:280px;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,.5)}
    .is-over h3{margin:0 0 10px;font:34px var(--f-display);color:#ffd25a} .is-over table{width:100%;border-collapse:collapse;font-size:14px;margin-bottom:12px}
    .is-over td{padding:5px 6px;border-top:1px solid rgba(255,255,255,.1);text-align:left} .is-over td:last-child{text-align:right;font-variant-numeric:tabular-nums}
    .is-over .btn{display:block}
    .is-load{position:absolute;inset:0;display:grid;place-items:center;color:#24506e;font-size:20px;background:radial-gradient(#d8f1fb,#a9dcf2)}
    .is-tip{position:absolute;left:10px;bottom:9px;font-size:12px;color:#fff;background:rgba(16,22,30,.55);padding:4px 10px;border-radius:999px;pointer-events:none}
    .is-ord{display:flex;flex-direction:column;gap:6px} .is-ord .o{display:flex;align-items:center;gap:8px;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:7px 10px;font-size:13px}
    .is-ord .o i{width:10px;height:10px;border-radius:50%;flex:none} .is-ord .o span{flex:1} .is-ord .o button{all:unset;cursor:pointer;color:var(--muted);padding:0 4px}
    .is-ord .o button:hover{color:var(--fg)} .is-ord .none{color:var(--muted);font-size:13px}
    #isEnd.wait{background:var(--line);border-color:var(--line);color:var(--fg)}
  </style>
  <div class="board-box"><div class="is-stage" id="isStage">
    <canvas id="isGl" aria-label="섬 쟁탈전 지도"></canvas>
    <div class="is-lab" id="isLab"></div>
    <div class="is-bar" id="isBar"></div>
    <div class="is-top"><div class="is-chip" id="isTurn"></div><div class="is-pls" id="isPls"></div><div class="is-chip gold" id="isGold"></div></div>
    <div class="is-pop" id="isPop" hidden></div>
    <div class="is-ban" id="isBan"></div>
    <div class="is-over" id="isOver" hidden></div>
    <div class="is-tip">끌기 이동 · 휠 확대 · 오른쪽 끌기 회전</div>
    <div class="is-load" id="isLoad">섬을 만드는 중…</div>
  </div></div>
  <aside class="side">
    <div class="status" id="isStatus"><div class="who"></div><div class="sub"></div></div>
    <div class="group"><span class="label">이번 턴 명령</span><div class="is-ord" id="isOrd"></div></div>
    <div class="group"><div class="row"><button class="btn primary" id="isEnd">명령 완료 ✓</button></div><div class="row"><button class="btn" id="isNew">새 게임</button></div></div>
    <div class="tally" id="isTally"></div>
  </aside>`,
  show:() => { loadLib(); loopStart(); if(!V && (!online || online.host)) isNew(); else { rebuild(); renderUI(); } },
  reset:() => { clearTimeout(timer); S = null; V = null; anim = null; if(!online || online.host) isNew(); else { rebuild(); renderUI(); } },
  setup:{levels:true, maxPeople:8, seat:i => CNAME[i+1], opts:[
    {id:'count', label:'인원 (나 + AI)', only:'ai', def:'4', choices:[['2','2명'],['3','3명'],['4','4명'],['6','6명'],['8','8명']]},
    {id:'turns', label:'턴 수', def:'16', choices:[['12','12 (빠름)'],['16','16'],['20','20 (길게)']]},
    {id:'fog', label:'안개 (내 땅 근처만 보임)', def:'1', choices:[['1','켬'],['0','끔']]},
    {id:'time', label:'턴 시간', only:'friends', def:'45', choices:[['30','30초'],['45','45초'],['60','60초'],['0','무제한']]}]}
});

const cv = $('#isGl'), lab = $('#isLab'), pop = $('#isPop');
let S = null, V = null, D = {m:[], b:[]}, ready = false, sel = -1, hov = -1, deadline = 0, timer = 0;
let peekP = 0, peekUsed = false, counted = false, anim = null, banT = 0;
const isT = {w:0, l:0, d:0};
const AIN = ['바다곰', '갈매기', '문어대장', '고래왕', '게장군', '펭귄', '해달'];
const me = () => online ? online.seat + 1 : 1;
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'})[c]);
const pname = p => p === me() ? '나' : esc(V.P[p-1]?.name || CNAME[p]);
const shown = () => anim ? anim.pv : V;   // 연출 중엔 이전 화면
const outOf = f => D.m.reduce((s, m) => s + (m[0] === f ? m[2] : 0), 0);
const spent = () => D.b.reduce((s, b) => s + COST[b[1]]*(b[2] || 1), 0);
const goldLeft = () => V ? V.P[me()-1].gold - spent() : 0;
const myTurn = () => V && !V.over && V.P[me()-1]?.alive && !anim;
const tName = t => t.b === 2 ? '본진' : t.b === 1 ? '마을' : t.t === 'forest' ? '숲' : t.t === 'mount' ? '산' : '들판';

// ----- 진행 (방장·혼자) -----
function isNew(){
  if(online && !online.host){ send({t:'isn'}); return; }
  clearTimeout(timer);
  const c = CFG.island, ps = online ? Array.from({length:online.seats}, (_, s) => ({name: netNames()[s] || (s ? '손님 ' + s : '방장')}))
    : [{name:'나'}, ...Array.from({length:+c.count - 1}, (_, i) => ({name:AIN[i], ai:true}))];
  S = newGame(ps, {turns:+c.turns, fog:c.fog !== '0'});
  peekUsed = false; counted = false; V = null;
  startTurn();
}
function startTurn(){
  clearTimeout(timer); peekP = 0;
  if(!S.over) S.P.forEach((p, i) => { if(p.ai && p.alive){ S.orders[i] = aiOrders(S, i+1, +CFG.island.level); p.ready = true; } });
  const sec = online && !S.over ? +CFG.island.time : 0;
  deadline = sec ? Date.now() + (S.ev ? ANIM_MS : 0) + sec*1000 : 0;
  if(deadline) timer = setTimeout(doResolve, deadline - Date.now());
  push();
}
function push(){   // 각자 안개 걸린 화면
  if(online) for(let s=1; s<online.seats; s++) sendTo(s, {t:'isv', v:view(S, s+1), left: deadline ? (deadline - Date.now())/1000 : 0});
  setView(view(S, me()), deadline);
}
const allReady = () => S.P.every(p => !p.alive || p.ready);
function doResolve(){ if(!S || S.over) return; S.orders[me()-1] = D; resolve(S); startTurn(); }
function submit(r){
  if(!V || V.over || !V.P[me()-1].alive) return;
  ready = r;
  if(online && !online.host){ send({t:'iso', o:D, r}); renderUI(); return; }
  S.orders[me()-1] = D; S.P[me()-1].ready = r;
  if(allReady()) doResolve(); else push();
}
function draftChanged(){
  if(ready) ready = false;
  if(online && !online.host) send({t:'iso', o:D, r:false});
  else if(S){ S.orders[me()-1] = D; if(S.P[me()-1].ready){ S.P[me()-1].ready = false; push(); } }
  buildArrows(); renderUI();
}
mhandlers.iso = m => {   // 손님 명령 (완료 전에도 계속 받아 둠)
  if(!online?.host || !S || S.over) return;
  const p = S.P[m.from]; if(!p || !p.alive) return;
  S.orders[m.from] = clean(S, m.from + 1, m.o && typeof m.o === 'object' ? {m:[].concat(m.o.m || []), b:[].concat(m.o.b || [])} : null);
  if(p.ready !== !!m.r){ p.ready = !!m.r; if(allReady()) doResolve(); else push(); }
};
mhandlers.isv = m => { if(!online?.host) setView(m.v, m.left ? Date.now() + m.left*1000 : 0); };
mhandlers.isn = () => { if(online?.host && (!S || S.over)) isNew(); };

function setView(v, dl){
  const prev = V, fresh = !prev || prev.seed !== v.seed, nextTurn = !fresh && (prev.turn !== v.turn || prev.over !== v.over);
  V = v; deadline = dl;
  if(fresh || nextTurn){ D = {m:[], b:[]}; sel = -1; }
  ready = !!v.P[me()-1]?.ready;
  if(nextTurn && v.ev) startAnim(prev, v.ev);
  else { if(fresh) anim = null; if(!anim) rebuild(); if(fresh) banner(`${CNAME[me()]} · 1턴`, 1600); }   // 준비 표시만 바뀐 화면은 연출을 끊지 않음
  if(v.over && !counted){ counted = true; v.winner === me() ? isT.w++ : isT.l++; }
  renderUI();
}

// ----- 클릭 -----
function clickTile(k, alt){
  if(!V || anim) return;
  const t = k >= 0 ? V.T[k] : null, my = me();
  // 히든: 방장(혼자)만, 한 판에 한 번, Alt+클릭한 남의 땅 주인의 이번 턴 명령이 보임
  if(alt && t && t.own > 0 && t.own !== my && S && !peekUsed && !V.over){ peekUsed = true; peekP = t.own; buildArrows(); return; }
  if(!myTurn()) return;
  if(sel >= 0 && t && V.T[sel].nb.includes(k) && t.t !== 'mount'){
    const left = V.T[sel].n - outOf(sel), ex = D.m.find(m => m[0] === sel && m[1] === k);
    if(left > 0){ if(ex) ex[2] += left; else D.m.push([sel, k, left]); return draftChanged(); }
    if(ex){ D.m.splice(D.m.indexOf(ex), 1); return draftChanged(); }
    // 보낼 병력이 없으면 그냥 그 칸을 고름
  }
  sel = t && t.own === my && sel !== k ? k : -1;
  buildArrows(); renderUI();
}
function addMove(f, to, d){
  const ex = D.m.find(m => m[0] === f && m[1] === to); if(!ex || (d > 0 && outOf(f) >= V.T[f].n)) return;
  ex[2] += d; if(ex[2] < 1) D.m.splice(D.m.indexOf(ex), 1);
  draftChanged();
}
function addBuild(k, kind, d = 1){
  const ex = D.b.find(b => b[0] === k && b[1] === kind);
  if(kind !== 'troop'){ if(ex) D.b.splice(D.b.indexOf(ex), 1); else if(goldLeft() >= COST[kind]) D.b.push([k, kind]); return draftChanged(); }
  if(d > 0 && goldLeft() < COST.troop) return;
  if(ex){ ex[2] += d; if(ex[2] < 1) D.b.splice(D.b.indexOf(ex), 1); } else if(d > 0) D.b.push([k, 'troop', 1]);
  draftChanged();
}
pop.addEventListener('click', e => {
  const b = e.target.closest('button'); if(!b || !myTurn()) return;
  const [a, x, y] = b.dataset.a.split(':');
  if(a === 'mv') addMove(sel, +x, +y); else if(a === 'del') { D.m = D.m.filter(m => !(m[0] === sel && m[1] === +x)); draftChanged(); } else addBuild(sel, a, +(x || 1));
});
$('#isOrd').addEventListener('click', e => {
  const b = e.target.closest('button'); if(!b || !myTurn()) return;
  const [k, i] = b.dataset.d.split(':'); (k === 'm' ? D.m : D.b).splice(+i, 1); draftChanged();
});
$('#isEnd').onclick = () => submit(!ready);
$('#isNew').onclick = () => isNew();
addEventListener('keydown', e => {
  if($('#view-island').hidden || e.target.tagName === 'INPUT') return;
  if(e.key === 'Enter'){ e.preventDefault(); submit(!ready); }
  else if(e.key === 'Escape' && sel >= 0){ sel = -1; buildArrows(); renderUI(); }
});

// ----- 옆 패널 · 위 HUD · 팝업 (HTML) -----
function moveText(f, to){
  const t = V.T[to], my = me();
  return t.own === my ? '이동' : t.own < 0 ? '안개 속으로' : t.own === 0 ? (t.n > 0 ? '중립 ' + tName(t) + ' 공격' : '빈 땅 차지') : `${pname(t.own)} ${tName(t)} 공격`;
}
function renderUI(){
  tally($('#isTally'), isT);
  const st = $('#isStatus'), my = me();
  $('#isLoad').hidden = !!(R && V) && !libErr; if(libErr) $('#isLoad').textContent = libErr;
  if(!V){ setStatus(st, '방장을 기다리는 중…', '방장이 시작하면 섬이 나타나요'); $('#isOrd').innerHTML = ''; pop.hidden = true; $('#isOver').hidden = true; return; }
  const P = V.P[my-1], alive = P?.alive;
  // 위 HUD
  $('#isTurn').innerHTML = `${V.over ? '끝' : V.turn + '턴'}<small>/ ${V.maxTurn}</small>`;
  $('#isGold').innerHTML = alive ? `💰 <b>${goldLeft()}</b><small>+${income(V, my)}/턴</small>` : '구경 중';
  $('#isPls').innerHTML = V.P.map((p, i) => `<span class="is-pl${p.alive ? '' : ' out'}${i+1 === my ? ' me' : ''}"><i style="background:${COL[i+1]}"></i>${i+1 === my ? '나' : esc(p.name)}${p.alive && !V.over && (p.ready || (i+1 === my && ready)) ? ' ✓' : ''}</span>`).join('');
  // 상태
  const ws = V.over ? V.winner : 0;
  if(V.over) setStatus(st, ws === my ? '🏆 섬을 차지했어요!' : `${pname(ws)} 승리`, '새 게임으로 한 판 더!', '', ws === my);
  else if(!alive) setStatus(st, '본진을 잃었어요', '끝날 때까지 구경해요');
  else if(anim) setStatus(st, '⚔️ 모두 동시에 움직이는 중!', '');
  else if(ready) setStatus(st, '명령 완료 · 기다리는 중', online ? '다른 사람이 다 끝내면 한꺼번에 움직여요 · 다시 누르면 고칠 수 있어요' : '');
  else setStatus(st, `<span class="dot" style="background:${COL[my]}"></span>명령을 내려요`, sel >= 0 ? '이웃 칸을 누르면 병력을 보내요' : '내 땅을 누르세요 · 본진/마을에서 병력을 사요', '');
  // 명령 목록
  const rows = [...D.m.map((m, i) => `<div class="o"><i style="background:${COL[my]}"></i><span>🪖 ${m[2]} · ${moveText(m[0], m[1])}</span><button data-d="m:${i}" aria-label="취소">✕</button></div>`),
    ...D.b.map((b, i) => `<div class="o"><i style="background:#ffd25a"></i><span>${b[1] === 'troop' ? `🪖 ${tName(V.T[b[0]])}에 병력 +${b[2]}` : b[1] === 'village' ? '🏠 마을 짓기' : '🧱 성벽 쌓기'} · ${COST[b[1]]*(b[2] || 1)}💰</span><button data-d="b:${i}" aria-label="취소">✕</button></div>`)];
  $('#isOrd').innerHTML = rows.join('') || `<div class="none">${alive && !V.over ? '아직 없어요 — 가만히 있어도 돼요' : '—'}</div>`;
  const eb = $('#isEnd'); eb.disabled = !alive || V.over || !!anim; eb.textContent = ready ? '완료 취소 (고치기)' : '명령 완료 ✓'; eb.classList.toggle('wait', ready);
  $('#isNew').hidden = !!(online && !online.host && !V.over);
  renderPop(); renderOver();
}
function renderPop(){
  if(sel < 0 || !myTurn() || V.T[sel].own !== me()){ pop.hidden = true; return; }
  const t = V.T[sel], left = t.n - outOf(sel), g = goldLeft(), has = kind => D.b.find(b => b[0] === sel && b[1] === kind);
  const buy = has('troop'), dv = (t.n > 0 ? (t.t === 'forest') + (t.b === 1) : 0) + (t.w || has('wall') ? 2 : 0) + (t.b === 2 ? 2 : 0);
  let h = `<div class="tt"><b>${tName(t)}</b><small>방어 +${dv}</small></div><div class="sub">병력 ${t.n} · 보낼 수 있는 ${left}</div>`;
  for(const m of D.m) if(m[0] === sel) h += `<div class="ln"><span>→ ${moveText(m[0], m[1])}</span><button class="pm" data-a="mv:${m[1]}:-1">−</button><b>${m[2]}</b><button class="pm" data-a="mv:${m[1]}:1"${left < 1 ? ' disabled' : ''}>+</button><button class="pm" data-a="del:${m[1]}">✕</button></div>`;
  if(t.b >= 1) h += buy ? `<div class="ln"><span>🪖 병력 사기 (다음 턴부터 출발)</span><button class="pm" data-a="troop:-1">−</button><b>${buy[2]}</b><button class="pm" data-a="troop:1"${g < COST.troop ? ' disabled' : ''}>+</button></div>`
    : `<button class="act" data-a="troop:1"${g < COST.troop ? ' disabled' : ''}><span>🪖 병력 +1</span><span>${COST.troop}💰</span></button>`;
  if(!t.b && t.t === 'plain') h += `<button class="act${has('village') ? ' on' : ''}" data-a="village"${!has('village') && g < COST.village ? ' disabled' : ''}><span>🏠 마을 짓기 <small>돈 +2/턴</small></span><span>${COST.village}💰</span></button>`;
  if(!t.w) h += `<button class="act${has('wall') ? ' on' : ''}" data-a="wall"${!has('wall') && g < COST.wall ? ' disabled' : ''}><span>🧱 성벽 <small>방어 +2</small></span><span>${COST.wall}💰</span></button>`;
  if(left > 0) h += `<div class="hint">이웃 칸을 누르면 ${left}명 출발</div>`;
  pop.innerHTML = h; pop.hidden = false;
}
function renderOver(){
  const o = $('#isOver');
  if(!V?.over || anim){ o.hidden = true; return; }
  const list = V.P.map((p, i) => ({p:i+1, s:score(V, i+1), alive:p.alive})).sort((a, b) => (b.p === V.winner) - (a.p === V.winner) || b.alive - a.alive || b.s - a.s);
  o.innerHTML = `<h3>${V.winner === me() ? '🏆 승리!' : `🏆 ${pname(V.winner)} 승리`}</h3><table>${list.map(x => `<tr><td><span style="color:${COL[x.p]}">●</span> ${pname(x.p)}${x.alive ? '' : ' <small>(탈락)</small>'}</td><td>${x.s}점</td></tr>`).join('')}</table>`
    + (!online || online.host ? '<button class="btn primary" id="isAgain">한 판 더</button>' : '<div class="note">방장이 새 게임을 열면 같이 시작해요</div>');
  o.hidden = false; $('#isAgain')?.addEventListener('click', isNew);
}
function banner(txt, ms = 1400){ const b = $('#isBan'); b.textContent = txt; b.classList.add('on'); clearTimeout(banT); banT = setTimeout(() => b.classList.remove('on'), ms); }

/* ---------- three.js ---------- */
const CDN = 'https://cdn.jsdelivr.net/npm/three@0.160.0/';
let THREE = null, BGU = null, R = null, libErr = '', loading = null;
let PX = [], PZ = [], TY = [];
function loadLib(){
  if(loading) return;
  loading = Promise.all([CDN + '+esm', CDN + 'examples/jsm/environments/RoomEnvironment.js/+esm', CDN + 'examples/jsm/utils/BufferGeometryUtils.js/+esm'].map(u => import(u)))
    .then(([t, re, bgu]) => { THREE = t; BGU = bgu; init3(re.RoomEnvironment); rebuild(); renderUI(); })
    .catch(e => { console.warn(e); libErr = THREE ? 'WebGL을 쓸 수 없는 브라우저예요. 크롬·엣지 최신판으로 열어 주세요.' : '3D 엔진을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.'; renderUI(); });
}
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
// 합칠 조각: 위치·회전·크기 + 정점 색
function part(geo, col, x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0){
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.applyMatrix4(new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V3(sx, sy, sz)));
  const c = col instanceof THREE.Color ? col : new THREE.Color(col), n = g.attributes.position.count, a = new Float32Array(n*3);
  for(let i=0; i<n; i++){ a[i*3] = c.r; a[i*3+1] = c.g; a[i*3+2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv');
  return g;
}
function mesh(parts, mat, cast = true){
  const m = new THREE.Mesh(parts.length ? BGU.mergeGeometries(parts, false) : new THREE.BufferGeometry(), mat);
  parts.forEach(p => p.dispose()); m.castShadow = cast; m.receiveShadow = true; return m;
}
const drop = o => { if(!o) return; R.scene.remove(o); o.traverse(x => { x.geometry?.dispose(); if(x.material?.userData.own) x.material.dispose(); }); };
function canvasTex(w, h, draw){ const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
function normalTex(){   // 잔물결 노멀맵 (밝기 = 높이)
  const w = 256, src = canvasTex(w, w, X => { X.fillStyle = '#808080'; X.fillRect(0, 0, w, w); for(let i=0; i<900; i++){ const x = Math.random()*w, y = Math.random()*w, r = 4 + Math.random()*14, g = X.createRadialGradient(x, y, 0, x, y, r), v = Math.random() < .5 ? 255 : 0; g.addColorStop(0, `rgba(${v},${v},${v},.22)`); g.addColorStop(1, `rgba(${v},${v},${v},0)`); X.fillStyle = g; for(const [dx, dy] of [[0,0],[w,0],[-w,0],[0,w],[0,-w]]) X.fillRect(x - r + dx, y - r + dy, r*2, r*2); } });
  const d = src.getContext('2d').getImageData(0, 0, w, w).data, out = canvasTex(w, w, () => {}), X = out.getContext('2d'), o = X.createImageData(w, w), L = (x, y) => d[(((y+w)%w)*w + (x+w)%w)*4]/255;
  for(let y=0; y<w; y++) for(let x=0; x<w; x++){ const dx = (L(x+1, y) - L(x-1, y))*3, dy = (L(x, y+1) - L(x, y-1))*3, l = Math.hypot(dx, dy, 1), i = (y*w + x)*4; o.data[i] = (-dx/l*.5+.5)*255; o.data[i+1] = (-dy/l*.5+.5)*255; o.data[i+2] = (1/l*.5+.5)*255; o.data[i+3] = 255; }
  X.putImageData(o, 0, 0); const t = new THREE.CanvasTexture(out); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(70, 70); return t;
}
function init3(RoomEnvironment){
  const r = new THREE.WebGLRenderer({canvas:cv, antialias:true, powerPreference:'high-performance'});
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = .92; r.outputColorSpace = THREE.SRGBColorSpace;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(36, 16/9, .1, 400), sky = new THREE.Color('#bfe6f7');
  scene.background = sky; scene.fog = new THREE.Fog(sky, 45, 110);
  const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromScene(new RoomEnvironment(r), .04).texture; pm.dispose();
  const hemi = new THREE.HemisphereLight(0xd8efff, 0x4d6b48, .7), sun = new THREE.DirectionalLight(0xfff1dc, 2.1);
  sun.position.set(-14, 26, 12); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .02;
  scene.add(hemi, sun, sun.target);
  const G = {hex:new THREE.CylinderGeometry(1, 1, 1, 6), taper:new THREE.CylinderGeometry(1, .78, 1, 6), cone6:new THREE.ConeGeometry(1, 1, 6), cone4:new THREE.ConeGeometry(1, 1, 4),
    box:new THREE.BoxGeometry(1, 1, 1), sph:new THREE.IcosahedronGeometry(1, 1), ico:new THREE.IcosahedronGeometry(1, 0), cyl:new THREE.CylinderGeometry(1, 1, 1, 8), dode:new THREE.DodecahedronGeometry(1, 0)};
  const mat = new THREE.MeshStandardMaterial({vertexColors:true, flatShading:true, roughness:.88, metalness:0, envMapIntensity:.5});
  const tintMat = new THREE.MeshStandardMaterial({vertexColors:true, transparent:true, opacity:.42, depthWrite:false, roughness:1, polygonOffset:true, polygonOffsetFactor:-2});
  const fogMat = new THREE.MeshStandardMaterial({color:'#e4edf5', transparent:true, opacity:.55, depthWrite:false, roughness:1});
  // 바다: 반투명 물 + 깊은 바닥 (섬 둘레 얕은 판이 비쳐 옥색 띠)
  const water = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI/2), new THREE.MeshStandardMaterial({color:'#2c9ad6', roughness:.1, metalness:.05, transparent:true, opacity:.8, normalMap:normalTex(), normalScale:new THREE.Vector2(.3, .3), envMapIntensity:.9}));
  water.receiveShadow = true;
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI/2), new THREE.MeshStandardMaterial({color:'#17507e', roughness:1}));
  bed.position.y = -1.6; scene.add(water, bed);
  // 구름: 그림자가 섬 위로 흘러감
  const clouds = [];
  for(let i=0; i<5; i++){
    const ps = []; for(let k=0; k<5; k++) ps.push(part(G.sph, '#ffffff', (k - 2)*.9 + Math.random()*.4, Math.random()*.4, Math.random()*.8 - .4, 0, .9 + Math.random()*.6, .6 + Math.random()*.3, .8));
    const c = mesh(ps, new THREE.MeshStandardMaterial({vertexColors:true, roughness:1, transparent:true, opacity:.92, flatShading:true})); c.receiveShadow = false;
    c.position.set(-30 + i*14, 7 + Math.random()*2, -12 + Math.random()*24); clouds.push(c); scene.add(c);
  }
  const ring = (a, b, col, op) => { const g = new THREE.RingGeometry(a, b, 6).rotateX(-Math.PI/2).rotateY(Math.PI/6); return new THREE.Mesh(g, new THREE.MeshBasicMaterial({color:col, transparent:true, opacity:op, depthWrite:false})); };
  const selR = ring(.74, .97, '#ffd25a', .95), hovR = ring(.86, .97, '#ffffff', .6), tgt = new THREE.InstancedMesh(new THREE.RingGeometry(.62, .9, 6).rotateX(-Math.PI/2).rotateY(Math.PI/6), new THREE.MeshBasicMaterial({color:'#ffffff', transparent:true, opacity:.5, depthWrite:false}), 6);
  [selR, hovR, tgt].forEach(m => { m.visible = false; m.renderOrder = 5; scene.add(m); });
  R = {r, scene, cam, sun, G, mat, tintMat, fogMat, water, clouds, selR, hovR, tgt, world:null, low:null, dyn:[], arr:null, mar:null, fx:[], seed:null, at:new Map(),
    view:{tx:0, tz:0, d:20, yaw:0, pitch:.96}, size:'', labT:[], labA:[], labF:[]};
}

// 섬 지형 (판마다 한 번)
function buildWorld(v){
  drop(R.world); drop(R.low);
  const G = R.G, rnd = rng(v.seed ^ 0x5bd1e995), g = [], low = [], at = new Map();
  PX = []; PZ = []; TY = [];
  for(const t of v.T){ PX[t.i] = SQ3*(t.q + t.r/2); PZ[t.i] = 1.5*t.r; TY[t.i] = (t.t === 'forest' ? .42 : t.t === 'mount' ? .5 : .34) + (rnd() - .5)*.07; at.set(t.q + ',' + t.r, t.i); }
  const C = (hex, l) => new THREE.Color(hex).offsetHSL(0, 0, (rnd() - .5)*l);
  const pine = (x, y, z, s) => { g.push(part(G.cyl, '#7a5230', x, y + .07*s, z, 0, .045*s, .14*s)); const ry = rnd()*6; g.push(part(G.cone6, C('#2f8f4e', .06), x, y + .27*s, z, ry, .21*s, .32*s, .21*s), part(G.cone6, C('#3fae5c', .06), x, y + .44*s, z, ry, .15*s, .26*s, .15*s)); };
  for(const t of v.T){
    const x = PX[t.i], z = PZ[t.i], y = TY[t.i], coast = t.nb.length < 6;
    low.push(part(G.hex, '#5cd3d6', x, -.45, z, 0, 1.9, .06, 1.9));
    if(coast) low.push(part(G.hex, C('#efd9a0', .04), x, .02, z, 0, 1.18, .16, 1.18));
    g.push(part(G.taper, C(t.t === 'mount' ? '#8c8279' : '#a8744a', .05), x, (y - .1 - .75)/2, z, 0, .96, y - .1 + .75, .96));
    g.push(part(G.hex, C(t.t === 'forest' ? '#4f9e48' : t.t === 'mount' ? '#a39d95' : '#79c150', .05), x, y - .08, z, 0, .985, .16, .985));
    const rp = (rad) => { const a = rnd()*6.283, d = rad*(.4 + rnd()*.6); return [x + Math.cos(a)*d, z + Math.sin(a)*d]; };
    if(t.t === 'forest'){ const n = 3 + (rnd()*3|0); for(let k=0; k<n; k++){ const [px, pz] = rp(.6); pine(px, y, pz, .8 + rnd()*.5); } }
    else if(t.t === 'mount'){
      const ry = rnd()*6, s = .9 + rnd()*.25;
      g.push(part(G.cone6, C('#8f8a84', .05), x, y + .62*s, z, ry, .8, 1.25*s, .8), part(G.cone6, '#f4f7fa', x, y + 1.01*s, z, ry, .33, .48*s, .33));
      g.push(part(G.cone6, C('#9a948d', .05), x + .38, y + .38, z + .28, ry + 1, .5, .76, .5), part(G.cone6, '#f4f7fa', x + .38, y + .64, z + .28, ry + 1, .2, .26, .2));
    } else if(!t.b){
      const r0 = rnd();
      if(r0 < .25){ const [px, pz] = [x + .58*Math.cos(r0*25), z + .58*Math.sin(r0*25)]; g.push(part(G.cyl, '#7a5230', px, y + .08, pz, 0, .04, .16), part(G.ico, C('#6cc05a', .08), px, y + .3, pz, rnd()*6, .2)); }
      else if(r0 < .4){ const [px, pz] = rp(.6); g.push(part(G.dode, C('#b9b4ad', .06), px, y + .03, pz, rnd()*6, .13, .08, .11)); }
      else if(r0 < .6) for(let k=0; k<3; k++){ const [px, pz] = rp(.65); g.push(part(G.sph, ['#fff3a0', '#ffc6de', '#ffffff'][k], px, y + .02, pz, 0, .035)); }
    }
  }
  R.world = mesh(g, R.mat); R.low = mesh(low, R.mat, false); R.scene.add(R.world, R.low);
  R.at = at; R.seed = v.seed;
  // 카메라: 섬 가운데, 섬 크기에 맞춤
  const n = v.T.length, cx = PX.reduce((a, b) => a + b, 0)/n, cz = PZ.reduce((a, b) => a + b, 0)/n, ext = Math.max(...v.T.map(t => Math.hypot(PX[t.i] - cx, PZ[t.i] - cz)));
  // 내 본진 쪽에서 바라봄
  const cap = v.P[me()-1] ? v.P[me()-1].cap : -1, yaw = cap >= 0 ? Math.atan2(PX[cap] - cx, PZ[cap] - cz) : 0;
  Object.assign(R.view, {tx: cap >= 0 ? cx + (PX[cap] - cx)*.4 : cx, tz: cap >= 0 ? cz + (PZ[cap] - cz)*.4 : cz, d:ext*1.9 + 6, yaw, ext, cx, cz});
  const s = R.sun.shadow.camera, e = ext + 4; Object.assign(s, {left:-e, right:e, top:e, bottom:-e, near:1, far:80}); s.updateProjectionMatrix();
  R.sun.position.set(cx - 14, 26, cz + 12); R.sun.target.position.set(cx, 0, cz);
}

const darker = (c, k = .7) => new THREE.Color(c).multiplyScalar(k);
// 땅 주인·건물·병력 (상태 바뀔 때마다)
function buildDyn(v){
  R.dyn.forEach(drop); R.dyn = [];
  const G = R.G, g = [], tint = [], fog = [], my = me(), labT = [];
  const seen = i => !v.see || v.see[i], ownOf = i => seen(i) ? v.T[i].own : -1;
  for(const t of v.T){
    const i = t.i, x = PX[i], z = PZ[i], y = TY[i], own = ownOf(i), oc = own > 0 ? COL[own] : own === 0 ? '#c46a4a' : '#8b8f96';
    if(t.b === 1){   // 마을: 집 세 채 (지붕 = 주인 색)
      const a0 = (i*2.39) % 6.28;
      for(let k=0; k<3; k++){ const a = a0 + k*2.1, hx = x + Math.cos(a)*.33, hz = z + Math.sin(a)*.33, rot = -a + Math.PI/2;
        g.push(part(G.box, '#f6eddc', hx, y + .09, hz, rot, .24, .18, .22), part(G.cone4, oc, hx, y + .25, hz, rot + Math.PI/4, .2, .15, .2), part(G.box, '#7a5230', hx + Math.cos(a)*.111, y + .06, hz + Math.sin(a)*.111, rot, .07, .11, .01)); }
      g.push(part(G.cyl, '#9aa0a6', x, y + .04, z, 0, .07, .08), part(G.cyl, '#3a6ea5', x, y + .085, z, 0, .05, .01));
    }
    if(t.b === 2){   // 본진: 성 + 깃발
      g.push(part(G.box, '#ece3d1', x, y + .14, z, 0, .64, .28, .64), part(G.box, '#f3ecdf', x, y + .3, z, 0, .32, .6, .32), part(G.cone4, oc, x, y + .72, z, Math.PI/4, .27, .26, .27));
      for(const [dx, dz] of [[-1,-1],[1,-1],[-1,1],[1,1]]) g.push(part(G.cyl, '#f6f0e4', x + dx*.31, y + .24, z + dz*.31, 0, .1, .48), part(G.cone6, oc, x + dx*.31, y + .59, z + dz*.31, 0, .14, .22));
      for(let k=-2; k<=2; k++) g.push(part(G.box, '#ece3d1', x + k*.13, y + .31, z + .31, 0, .07, .07, .04), part(G.box, '#ece3d1', x + k*.13, y + .31, z - .31, 0, .07, .07, .04));
      g.push(part(G.box, '#5b4636', x, y + .1, z + .325, 0, .14, .18, .02), part(G.cyl, '#6a6a6a', x, y + 1.02, z, 0, .015, .5), part(G.box, oc, x + .13, y + 1.17, z, 0, .26, .15, .015));
    }
    if(t.w && seen(i)){   // 성벽
      for(let d=0; d<6; d++){ const [dq, dr] = DIRS[d], ox = SQ3*(dq + dr/2)/SQ3, oz = 1.5*dr/SQ3, ry = Math.atan2(ox, oz);
        g.push(part(G.box, '#b3ada4', x + ox*.84, y + .1, z + oz*.84, ry, .84, .2, .08)); const va = d*Math.PI/3; g.push(part(G.cyl, '#c9c3ba', x + Math.sin(va)*.95, y + .14, z + Math.cos(va)*.95, 0, .07, .28)); }
    }
    if(own > 0){
      tint.push(part(G.hex, COL[own], x, y + .006, z, 0, .97, .012, .97));
      for(const [dq, dr] of DIRS){   // 나라 경계선: 이웃 주인이 다를 때만
        const j = R.at.get((t.q + dq) + ',' + (t.r + dr)); if(j !== undefined && ownOf(j) === own) continue;
        const ox = (dq + dr/2), oz = 1.5*dr/SQ3, ry = Math.atan2(ox, oz);
        g.push(part(G.box, COL[own], x + ox*.79, y + .03, z + oz*.79, ry, .92, .07, .14));
      }
    }
    if(!seen(i)) fog.push(part(G.hex, '#dfe9f2', x, 1.25, z, 0, 1.0, .06, 1.0));   // 안개: 같은 높이의 얇은 구름판
    if(seen(i) && t.n > 0){   // 병정: 5명까지 세우고 숫자는 위에
      const sc = own > 0 ? COL[own] : '#9aa3ad', hc = darker(sc, .75), fz = t.b ? .36 : 0, f = Math.min(t.n, 5);
      const F = [[0, 0], [.19, .06], [-.19, .06], [.1, -.15], [-.1, -.15]];
      for(let k=0; k<f; k++) soldier(g, x + F[k][0], y, z + F[k][1] + fz + (t.b ? .04 : 0), sc, hc, (i + k)%3 === 0);
      labT.push({p:[x, y + (t.b === 2 ? 1.45 : t.t === 'forest' ? 1 : .8), z], html:t.n, bg:sc});
    }
  }
  R.dyn = [mesh(g, R.mat), mesh(tint, R.tintMat, false), mesh(fog, R.fogMat, false)];
  R.dyn[2].renderOrder = 2; R.dyn.forEach(m => R.scene.add(m));
  R.labT = labT; labelsDirty = true;
}
function soldier(g, x, y, z, c, hc, shield){
  const G = R.G;
  g.push(part(G.cyl, c, x, y + .09, z, 0, .07, .18), part(G.sph, '#ffd9b5', x, y + .23, z, 0, .065), part(G.sph, hc, x, y + .265, z, 0, .07, .04, .07),
    part(G.box, '#6b5236', x + .085, y + .17, z, 0, .016, .34, .016), part(G.cone4, '#e1e6eb', x + .085, y + .37, z, 0, .03, .07));
  if(shield) g.push(part(G.cyl, hc, x - .07, y + .12, z + .03, 0, .06, .015, .06, Math.PI/2));
}
// 화살표: 출발 → 도착, 가운데가 솟은 곡선
function arrow(f, to, col, op = 1){
  const a = V3(PX[f], TY[f] + .3, PZ[f]), b = V3(PX[to], TY[to] + .3, PZ[to]), m = a.clone().lerp(b, .5); m.y += .95;
  const cur = new THREE.QuadraticBezierCurve3(a, m, b), pts = [...Array(14)].map((_, k) => cur.getPoint(.08 + k*.74/13));
  const mat = new THREE.MeshStandardMaterial({color:col, emissive:col, emissiveIntensity:.35, roughness:.4, transparent:op < 1, opacity:op}); mat.userData.own = true;
  const grp = new THREE.Group(), tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, .1, 10), mat);
  const dir = cur.getTangent(.82), head = new THREE.Mesh(new THREE.ConeGeometry(.25, .5, 14), mat);
  head.position.copy(cur.getPoint(.82)).addScaledVector(dir, .2); head.quaternion.setFromUnitVectors(V3(0, 1, 0), dir);
  tube.castShadow = head.castShadow = true; grp.add(tube, head);
  return {grp, end:b, cur};
}
function buildArrows(){
  if(!R || !V || PX.length !== V.T.length) return;
  drop(R.arr); R.arr = new THREE.Group(); R.labA = [];
  const my = me(), add = (mv, own, op, mine) => { for(const [f, to, n] of mv){ if(!V.T[f] || !V.T[to]) continue; const a = arrow(f, to, COL[own], op); R.arr.add(a.grp); R.labA.push({p:[a.end.x, a.end.y - .15, a.end.z + .3], html:(mine ? '' : '👁 ') + n, cls:'mv', fg:COL[own]}); } };
  if(!anim){
    add(D.m, my, 1, true);
    for(const [k, kind, c] of D.b) R.labA.push({p:[PX[k], TY[k] + .45, PZ[k] - .2], html: kind === 'troop' ? `+${c} 🪖` : kind === 'village' ? '🏠 짓는 중' : '🧱 쌓는 중', cls:'bd'});
    if(peekP && S && !V.over){ const o = S.orders[peekP-1] || {}; add(o.m || [], peekP, .7, false); for(const [k, kind, c] of o.b || []) R.labA.push({p:[PX[k], TY[k] + .45, PZ[k] - .2], html:'👁 ' + (kind === 'troop' ? `+${c} 🪖` : kind === 'village' ? '🏠' : '🧱'), cls:'bd'}); }
  }
  R.scene.add(R.arr);
  // 선택 고리 + 보낼 수 있는 이웃
  R.selR.visible = sel >= 0 && !anim; R.tgt.count = 0; R.tgt.visible = false;
  if(R.selR.visible){
    R.selR.position.set(PX[sel], TY[sel] + .03, PZ[sel]);
    const nb = V.T[sel].nb.filter(j => V.T[j].t !== 'mount'), M = new THREE.Matrix4();
    nb.forEach((j, k) => R.tgt.setMatrixAt(k, M.makeTranslation(PX[j], TY[j] + .03, PZ[j])));
    R.tgt.count = nb.length; R.tgt.visible = true; R.tgt.instanceMatrix.needsUpdate = true;
  }
  labelsDirty = true;
}
function rebuild(){
  if(!R || !V) return;
  if(R.seed !== V.seed || PX.length !== V.T.length) buildWorld(V);
  if(!anim){ drop(R.mar); R.mar = null; R.labF = []; }
  buildDyn(shown()); buildArrows();
}

// ----- 턴 처리 연출: 행군 → 전투 펑 → 새 상태 -----
function startAnim(prev, ev){
  if(!R || PX.length !== prev.T.length){ anim = null; rebuild(); return; }
  const pv = JSON.parse(JSON.stringify(prev));
  for(const [k, kind, c] of ev.built) if(pv.T[k]){ if(kind === 'troop') pv.T[k].n = Math.max(0, pv.T[k].n) + c; else if(kind === 'village') pv.T[k].b = 1; else pv.T[k].w = 1; }
  for(const [f, , n] of ev.mv) if(pv.T[f]?.n >= n) pv.T[f].n -= n;
  anim = {t0:performance.now(), ev, pv, swapped:false, clashed:false, mar:[]};
  sel = -1; buildDyn(pv); buildArrows();
  drop(R.mar); R.mar = new THREE.Group();
  for(const [f, to, n, p] of ev.mv){
    const g = []; for(let k=0; k<Math.min(3, n); k++) soldier(g, [0, .16, -.16][k], 0, [0, -.1, -.1][k], COL[p], darker(COL[p], .75), k === 0);
    const m = mesh(g, R.mat); m.scale.setScalar(1.35); R.mar.add(m);
    const a = V3(PX[f], TY[f], PZ[f]), b = V3(PX[to], TY[to], PZ[to]);
    anim.mar.push({m, a, b, n, p, lab:{p:[0, 0, 0], html:n, bg:COL[p]}});
  }
  R.scene.add(R.mar);
  banner('⚔️ 출발!', 900);
}
function stepAnim(now){
  const t = (now - anim.t0)/1000, ev = anim.ev;
  if(!anim.swapped){
    const s = Math.min(1, t/1.25), e = s < .5 ? 2*s*s : 1 - (-2*s + 2)**2/2;
    R.labF = [];
    for(const M of anim.mar){
      const p = M.a.clone().lerp(M.b, e); p.y += Math.sin(e*Math.PI)*.55 + Math.abs(Math.sin(t*14))*.06;   // 통통 뛰며 행군
      M.m.position.copy(p); M.m.rotation.y = Math.atan2(M.b.x - M.a.x, M.b.z - M.a.z);
      R.labF.push({...M.lab, p:[p.x, p.y + .85, p.z]});
    }
    if(!anim.clashed && s > .5){ anim.clashed = true; for(const [f, to, k] of ev.clash) burst(V3((PX[f] + PX[to])/2, Math.max(TY[f], TY[to]) + .5, (PZ[f] + PZ[to])/2), '#ffffff', 10 + k*2); }
    labelsDirty = true;
    if(s >= 1){
      anim.swapped = true; drop(R.mar); R.mar = null; R.labF = [];
      buildDyn(V);
      for(const [k, sides, w, n] of ev.fight){
        burst(V3(PX[k], TY[k] + .4, PZ[k]), w > 0 ? COL[w] : '#ffffff', 22);
        R.labF.push({p:[PX[k], TY[k] + 1.5, PZ[k]], html:'⚔️ ' + sides.map(([p, c]) => `<span style="color:${p > 0 ? COL[p] : '#c7ccd1'}">${c}</span>`).join(' : '), cls:'fx'});
        if(sides.some(([p]) => p === me())) R.shake = .35;
      }
      const lost = ev.lost.map(([p, by]) => `${pname(p)} 탈락!`);
      if(lost.length) banner('🏳️ ' + lost.join(' · '), 1800);
      labelsDirty = true;
    }
  } else if(t*1000 >= ANIM_MS){
    anim = null; R.labF = []; buildArrows(); renderUI();
    if(!V.over) banner(`${V.turn}턴${V.turn === V.maxTurn ? ' · 마지막!' : ''}`, 1100);
  }
}
function burst(p, col, n){
  const g = new THREE.IcosahedronGeometry(.07, 0), mat = new THREE.MeshStandardMaterial({color:col, emissive:col, emissiveIntensity:.6, transparent:true}); mat.userData.own = true;
  const grp = new THREE.Group(), ps = [];
  for(let i=0; i<n; i++){ const m = new THREE.Mesh(g, mat); m.position.copy(p); const a = Math.random()*6.283, u = 1.5 + Math.random()*2.5; ps.push({m, v:V3(Math.cos(a)*u, 2 + Math.random()*3, Math.sin(a)*u)}); grp.add(m); }
  const rg = new THREE.Mesh(new THREE.RingGeometry(.2, .32, 24).rotateX(-Math.PI/2), new THREE.MeshBasicMaterial({color:'#ffffff', transparent:true, depthWrite:false})); rg.material.userData.own = true; rg.position.copy(p); grp.add(rg);
  R.scene.add(grp); R.fx.push({grp, ps, rg, mat, g, t:0});
}
function stepFx(dt){
  R.fx = R.fx.filter(f => {
    f.t += dt; const k = f.t/.9;
    for(const q of f.ps){ q.v.y -= 9*dt; q.m.position.addScaledVector(q.v, dt); q.m.rotation.x += dt*8; }
    f.mat.opacity = Math.max(0, 1 - k); f.rg.scale.setScalar(1 + k*6); f.rg.material.opacity = Math.max(0, .9 - k);
    if(k >= 1){ f.g.dispose(); f.mat.dispose(); f.rg.geometry.dispose(); f.rg.material.dispose(); R.scene.remove(f.grp); return false; }
    return true;
  });
}

// ----- 글자 이름표 (HTML, 매 프레임 3D 위치 → 화면 위치) -----
let labelsDirty = true, labEls = [];
function placeLabels(W, H){
  const list = [...R.labT, ...R.labA, ...R.labF];
  if(labelsDirty){
    labelsDirty = false;
    while(labEls.length < list.length){ const d = document.createElement('div'); lab.appendChild(d); labEls.push(d); }
    labEls.forEach((el, k) => { const L = list[k]; if(!L){ el.style.display = 'none'; return; } el.style.display = ''; el.className = 'is-n ' + (L.cls || ''); el.innerHTML = L.html; el.style.background = L.bg || ''; el.style.color = L.fg || ''; el.style.borderColor = L.fg || ''; });
  }
  const v = new THREE.Vector3();
  list.forEach((L, k) => { v.set(...L.p).project(R.cam); const el = labEls[k]; if(v.z > 1){ el.style.transform = 'translate(-999px,0)'; return; } el.style.transform = `translate(${((v.x + 1)/2*W).toFixed(1)}px,${((1 - v.y)/2*H).toFixed(1)}px) translate(-50%,-50%)`; });
}

// ----- 카메라 · 마우스 -----
const ptr = {down:false, btn:0, x:0, y:0, moved:0, pts:new Map(), pinch:0};
function camApply(dt){
  const c = R.view, cam = R.cam, ch = Math.cos(c.pitch);
  const sh = R.shake > 0 ? (R.shake -= dt, (Math.random() - .5)*.25*R.shake) : 0;
  cam.position.set(c.tx + c.d*ch*Math.sin(c.yaw) + sh, c.d*Math.sin(c.pitch), c.tz + c.d*ch*Math.cos(c.yaw));
  cam.lookAt(c.tx + sh, 0, c.tz);
}
function pick(e){
  const r = cv.getBoundingClientRect(), nd = new THREE.Vector2((e.clientX - r.left)/r.width*2 - 1, -(e.clientY - r.top)/r.height*2 + 1), rc = new THREE.Raycaster();
  rc.setFromCamera(nd, R.cam);
  const p = new THREE.Vector3(); if(!rc.ray.intersectPlane(new THREE.Plane(V3(0, 1, 0), -.4), p)) return -1;
  // 화면 위치 → 육각 칸 (pointy-top 축 좌표 반올림)
  const qf = SQ3/3*p.x - p.z/3, rf = 2/3*p.z, sf = -qf - rf; let q = Math.round(qf), r2 = Math.round(rf); const s = Math.round(sf);
  const dq = Math.abs(q - qf), dr = Math.abs(r2 - rf), ds = Math.abs(s - sf);
  if(dq > dr && dq > ds) q = -r2 - s; else if(dr > ds) r2 = -q - s;
  return R.at.get(q + ',' + r2) ?? -1;
}
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('pointerdown', e => { if(!R) return; cv.setPointerCapture(e.pointerId); ptr.pts.set(e.pointerId, [e.clientX, e.clientY]); Object.assign(ptr, {down:true, btn:e.button, x:e.clientX, y:e.clientY, moved:0}); if(ptr.pts.size === 2) ptr.pinch = 0; });
cv.addEventListener('pointermove', e => {
  if(!R) return;
  if(ptr.pts.has(e.pointerId) && ptr.pts.size === 2){   // 두 손가락 = 확대
    ptr.pts.set(e.pointerId, [e.clientX, e.clientY]); const [a, b] = [...ptr.pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if(ptr.pinch) R.view.d = clamp(R.view.d*ptr.pinch/d, 6, 60); ptr.pinch = d; ptr.moved = 99; return;
  }
  if(ptr.down){
    const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y; ptr.x = e.clientX; ptr.y = e.clientY; ptr.moved += Math.abs(dx) + Math.abs(dy);
    if(ptr.moved < 5) return;
    cv.classList.add('drag');
    const c = R.view;
    if(ptr.btn === 2 || e.shiftKey){ c.yaw -= dx*.006; c.pitch = clamp(c.pitch + dy*.004, .55, 1.4); }
    else { const k = c.d*.0022*(1100/Math.max(400, cv.clientWidth)), s = Math.sin(c.yaw), co = Math.cos(c.yaw);
      c.tx -= (dx*co + dy*s)*k; c.tz -= (-dx*s + dy*co)*k*1.25;
      const ox = c.tx - c.cx, oz = c.tz - c.cz, L = Math.hypot(ox, oz); if(L > c.ext + 2){ c.tx = c.cx + ox/L*(c.ext + 2); c.tz = c.cz + oz/L*(c.ext + 2); } }
    return;
  }
  const k = pick(e); if(k !== hov){ hov = k; R.hovR.visible = k >= 0 && !anim; if(k >= 0) R.hovR.position.set(PX[k], TY[k] + .025, PZ[k]); }
  const t = k >= 0 && V ? V.T[k] : null;
  cv.classList.toggle('pt', !!t && myTurn() && (t.own === me() || (sel >= 0 && V.T[sel].nb.includes(k) && t.t !== 'mount')));
});
const ptrEnd = e => {
  ptr.pts.delete(e.pointerId); if(!ptr.down) return;
  if(!ptr.pts.size){ ptr.down = false; cv.classList.remove('drag'); }
  if(ptr.moved < 6 && ptr.btn === 0 && R) clickTile(pick(e), e.altKey);
};
cv.addEventListener('pointerup', ptrEnd); cv.addEventListener('pointercancel', e => { ptr.pts.delete(e.pointerId); ptr.down = false; cv.classList.remove('drag'); });
cv.addEventListener('pointerleave', () => { if(R && !ptr.down){ hov = -1; R.hovR.visible = false; } });
cv.addEventListener('wheel', e => { if(!R) return; e.preventDefault(); R.view.d = clamp(R.view.d*Math.pow(1.0015, e.deltaY), 6, 60); }, {passive:false});

// ----- 루프 -----
let loopOn = false, lastT = 0, barKey = '';
function loopStart(){ if(!loopOn){ loopOn = true; lastT = 0; requestAnimationFrame(frame); } }
function frame(now){
  if($('#view-island').hidden){ loopOn = false; return; }
  requestAnimationFrame(frame);
  const left = deadline ? Math.max(0, deadline - Date.now()) : 0, bk = deadline ? Math.ceil(left/1000) : -1;
  if(bk !== barKey){ barKey = bk; const tot = +CFG.island.time*1000 || 1; $('#isBar').style.width = deadline && V && !V.over ? Math.min(100, left/tot*100) + '%' : '0'; $('#isBar').style.background = left < 10000 ? '#ff5a4a' : ''; if(deadline && !anim && V && !V.over && left > 0) $('#isTurn').innerHTML = `${V.turn}턴<small>/ ${V.maxTurn} · ⏱ ${bk}초</small>`; }
  if(!R || !V) return;
  const dt = Math.min(.05, (now - (lastT || now))/1000); lastT = now;
  const pr = Math.min(devicePixelRatio || 1, 1.75), W = cv.clientWidth, H = cv.clientHeight, key = `${W}x${H}x${pr}`;
  if(R.size !== key){ R.size = key; R.r.setPixelRatio(pr); R.r.setSize(W, H, false); R.cam.aspect = W/H; R.cam.updateProjectionMatrix(); }
  if(anim) stepAnim(now);
  stepFx(dt);
  R.water.material.normalMap.offset.x += dt*.006; R.water.material.normalMap.offset.y += dt*.004;
  for(const c of R.clouds){ c.position.x += dt*.5; if(c.position.x > R.view.cx + 40) c.position.x = R.view.cx - 40; }
  const pulse = .5 + .5*Math.sin(now/220); R.selR.scale.setScalar(1 + pulse*.04); R.tgt.material.opacity = .25 + pulse*.35;
  camApply(dt);
  R.r.render(R.scene, R.cam);
  placeLabels(W, H);
}
addEventListener('resize', () => { if(R) R.size = ''; });
})();
