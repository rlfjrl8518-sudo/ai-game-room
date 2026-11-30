/* ================= 총싸움 ================= */
// 1인칭 블록 세상 팀 데스매치 (WebGL 직접, 라이브러리 없음). 1블록 = 1m, 바닥은 x·z, y는 위
// 온라인: 방장이 사람+봇 전부 시뮬을 돌리고 상태를 뿌림, 손님은 입력만 보냄 (메시지 접두사 fp)
(() => {

// ---------- 시뮬레이션 (DOM 없음 · node 자체 점검에서 이 블록만 떼어 돌림) ----------
const FP_ROOF = 5;
// 맵은 왼쪽 절반만 그리고 좌우 대칭으로 붙임 (오른쪽 R→B)
const FP_MAPS = [
  {name:'창고', roof:FP_ROOF, floor:4, rows:[
    '############################',
    '#....1..........2.......1...',
    '#..3.....====......3........',
    '#..3.....====..........22...',
    '#.............1.............',
    '#=====..=========..======...',
    '#.........................1.',
    '#..MM....1....2.......3.....',
    '#..MM.......................',
    '#.......=..=..=..=...11.....',
    '#.......=..=..=..=..........',
    '#.......=..=..=..=.....2....',
    '#RR.....=..=..=..=..........',
    '#RR.............1.......3...',
    '#RR......2..................',
    '#R..........1.......22......',
    '#R.......3..........11....1.',
    '#R..........1.......22......',
    '#RR......2..................',
    '#RR.............1.......3...',
    '#RR.....=..=..=..=..........',
    '#.......=..=..=..=.....2....',
    '#.......=..=..=..=..........',
    '#.......=..=..=..=...11.....',
    '#..MM.......................',
    '#..MM....1....2.......3.....',
    '#.........................1.',
    '#=====..=========..======...',
    '#.............1.............',
    '#..3.....====..........22...',
    '#..3.....====......3........',
    '#....1..........2.......1...',
    '############################']},
  {name:'정원', roof:0, floor:7, knife:true, rows:[
    '%%%%%%%%%%%%%%%%%%',
    '%RR,,,,H,,,,,,,ff,',
    '%R,,,,,H,,HHH,,,,,',
    '%,,HHH,H,,,,H,,,,,',
    '%,,,,H,,,,,,H,,f,,',
    '%,,,,H,,ff,,,,,,,,',
    '%,HH,,,,,,,,HHHH,.',
    '%,,H,,,,H,,,,,,,..',
    '%,,H,,,,H,,,,,,...',
    '%,,,,ff,H,,,,....o',
    '%.........,,,..ooo',
    '%R........,,,..owS',
    '%.........,,,..ooo',
    '%,,,,ff,H,,,,....o',
    '%,,H,,,,H,,,,,,...',
    '%,,H,,,,H,,,,,,,..',
    '%,HH,,,,,,,,HHHH,.',
    '%,,,,H,,ff,,,,,,,,',
    '%,,,,H,,,,,,H,,f,,',
    '%,,HHH,H,,,,H,,,,,',
    '%R,,,,,H,,HHH,,,,,',
    '%RR,,,,H,,,,,,,ff,',
    '%%%%%%%%%%%%%%%%%%']}
];
// 글자: [높이, 걷기 막힘, 옆면 타일, 윗면 타일] (-1 = 맵 바닥 타일)
const FP_CELL = {'#':[FP_ROOF,1,0,0], '=':[3,1,13,13], '1':[1,1,1,2], '2':[2,1,1,2], '3':[3,1,1,2], 'M':[3,1,3,3], '%':[3,1,13,13],
  'H':[2,1,6,14], 'f':[1,1,7,10], 'o':[1,1,8,8], 'S':[3,1,8,8], 'w':[0,1,9,9], ',':[0,0,5,5], '.':[0,0,-1,-1], 'R':[0,0,-1,-1], 'B':[0,0,-1,-1]};
function fpBuildMap(def){
  const rows = def.rows.map(r => r + [...r].reverse().join('').replace(/R/g, 'B')), W = rows[0].length, D = rows.length, N = W*D;
  const M = {name:def.name, knife:!!def.knife, roof:def.roof, W, D, h:new Uint8Array(N), blk:new Uint8Array(N), side:[], top:[], tint:[], sp:[null, [], []], walk:[]};
  for(let z=0; z<D; z++) for(let x=0; x<W; x++){
    const i = z*W + x, c = rows[z][x], [h, b, s, t] = FP_CELL[c];
    M.h[i] = h; M.blk[i] = b; M.side[i] = s < 0 ? def.floor : s; M.top[i] = t < 0 ? def.floor : t;
    M.tint[i] = c==='R' ? [1,.72,.72] : c==='B' ? [.72,.82,1] : c==='M' ? (x < W/2 ? [1,.58,.38] : [.42,.8,.86]) : [1,1,1];
    if(c==='R') M.sp[1].push(i); if(c==='B') M.sp[2].push(i);
    if(!b) M.walk.push(i);
  }
  return M;
}
const FP_M = FP_MAPS.map(fpBuildMap);
const fpAng = a => Math.atan2(Math.sin(a), Math.cos(a));
const fpCell = (M, x, z) => (z|0)*M.W + (x|0);
// 블록 하나가 차 있나 (맵 밖·바닥 아래·지붕 위는 막힘)
function fpSolid(M, x, y, z){
  if(x < 0 || z < 0 || x >= M.W || z >= M.D || y < 0) return true;
  return y < M.h[z*M.W + x] || (M.roof && y >= M.roof);
}
// 3D 격자 광선: 처음 막히는 거리 (없으면 max)
function fpRay(M, o, d, max){
  const p = [Math.floor(o[0]), Math.floor(o[1]), Math.floor(o[2])], st = [0,0,0], tm = [0,0,0], td = [0,0,0];
  for(let a=0; a<3; a++){
    if(!d[a]){ tm[a] = td[a] = Infinity; continue; }
    st[a] = d[a] > 0 ? 1 : -1; td[a] = Math.abs(1/d[a]);
    tm[a] = (d[a] > 0 ? p[a] + 1 - o[a] : o[a] - p[a]) * td[a];
  }
  let t = 0;
  while(t <= max){
    if(fpSolid(M, p[0], p[1], p[2])) return t;
    const a = tm[0] < tm[1] ? (tm[0] < tm[2] ? 0 : 2) : (tm[1] < tm[2] ? 1 : 2);
    p[a] += st[a]; t = tm[a]; tm[a] += td[a];
  }
  return max;
}
// 광선 vs 상자 [x0,y0,z0,x1,y1,z1]
function fpBox(o, d, b){
  let t0 = 0, t1 = Infinity;
  for(let a=0; a<3; a++){
    let ta = (b[a]-o[a])/d[a], tb = (b[a+3]-o[a])/d[a];
    if(ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if(!(t0 <= t1)) return Infinity;
  }
  return t0;
}
function fpLos(M, a, b){
  const d = [b[0]-a[0], b[1]-a[1], b[2]-a[2]], l = Math.hypot(...d);
  return fpRay(M, a, d.map(v => v/l), l) >= l - .01;
}
// 원(반지름 .3) vs 막힌 칸: 축마다 따로 밀어서 벽 따라 미끄러짐
function fpMove(M, p, dx, dz){
  const r = .3, y = p.y || 0, hit = (x, z) => {
    for(let cz = Math.floor(z-r); cz <= Math.floor(z+r); cz++) for(let cx = Math.floor(x-r); cx <= Math.floor(x+r); cx++){
      if(cx < 0 || cz < 0 || cx >= M.W || cz >= M.D) return true;
      const i = cz*M.W + cx; if(M.blk[i] && (!M.h[i] || M.h[i] > y + .05)) return true;   // 물(높이 0)은 늘 막힘, 블록은 발보다 높으면 막힘
    }
    return false;
  };
  if(!hit(p.x+dx, p.z)) p.x += dx;
  if(!hit(p.x, p.z+dz)) p.z += dz;
}
// 발밑 높이: 걸쳐 있는 블록 중 가장 높은 윗면
function fpGround(M, p){
  let g = 0; const r = .29;
  for(let cz = Math.floor(p.z-r); cz <= Math.floor(p.z+r); cz++) for(let cx = Math.floor(p.x-r); cx <= Math.floor(p.x+r); cx++){
    const i = cz*M.W + cx; if(M.blk[i] && M.h[i] <= p.y + .05) g = Math.max(g, M.h[i]);
  }
  return g;
}
// 점프·중력: 바닥에 있을 때 Space면 뛰어오름 (1칸 상자 위로 올라갈 만큼)
function fpJump(M, p, k){
  const g = fpGround(M, p);
  if(k.jump && p.y <= g + .001 && p.vy <= 0) p.vy = .19;
  p.vy -= .012; p.y += p.vy;
  if(p.y <= g){ p.y = g; p.vy = 0; }
  if(M.roof && p.y > M.roof - 1.85){ p.y = M.roof - 1.85; p.vy = Math.min(0, p.vy); }
}
// 입력 k(f·b·l·r·walk)대로 걷기, 움직인 거리 반환
function fpWalk(M, p, k){
  const f = (k.f|0) - (k.b|0), s = (k.r|0) - (k.l|0), n = Math.hypot(f, s); if(!n) return 0;
  const sp = (p.wpn ? 5.4 : 4.5) * (k.walk ? .5 : 1) / 60 / n, c = Math.cos(p.yaw), si = Math.sin(p.yaw), x0 = p.x, z0 = p.z;
  fpMove(M, p, (c*f - si*s)*sp, (si*f + c*s)*sp);
  const d = Math.hypot(p.x-x0, p.z-z0); p.wk += d; return d;
}
function fpPath(M, a, b){   // 칸 BFS, a 다음 칸부터 b까지
  const prev = new Int16Array(M.W*M.D).fill(-1), q = [a]; prev[a] = a;
  for(let h = 0; h < q.length && prev[b] < 0; h++){
    const c = q[h];
    for(const n of [c+1, c-1, c+M.W, c-M.W]) if(n >= 0 && n < prev.length && prev[n] < 0 && (!M.blk[n] || n === b)){ prev[n] = c; q.push(n); }
  }
  if(prev[b] < 0) return [];
  const path = []; for(let c = b; c !== a; c = prev[c]) path.unshift(c);
  return path;
}

// cfg = {map, mode(0 라이플 · 1 칼전), size, lvl}, roster = [[팀, seat(-1 봇)], …]
function fpNewGame(cfg, roster){
  const M = FP_M[cfg.map] || FP_M[0], size = cfg.size;
  const G = {cfg, M, mode: M.knife ? 1 : cfg.mode, lvl:cfg.lvl, target:[0,10,15,20,25][size] || 25, time:180*60, t:0, score:[0,0,0], over:0, overT:0, ev:[], P:[]};
  let bn = 0;
  roster.forEach(([team, seat], i) => G.P.push({i, team, seat, bn: seat < 0 ? ++bn : 0, kills:0, deaths:0, life:0, wk:0, x:0, z:0, y:0, vy:0, oy:0, yaw:0, pitch:0, hp:100, flash:0, mf:0, sw:0}));
  G.P.forEach(p => fpSpawn(G, p));
  return G;
}
function fpSpawn(G, p){   // 자기 진영에서 적과 가장 먼 칸
  const M = G.M, foes = G.P.filter(q => q.team !== p.team && q.hp > 0 && q.x);
  let best = M.sp[p.team][0], bv = -1;
  for(const c of M.sp[p.team]){
    const x = c % M.W + .5, z = (c / M.W | 0) + .5, v = Math.min(99, ...foes.map(q => Math.hypot(q.x-x, q.z-z))) + Math.random()*3;
    if(v > bv){ bv = v; best = c; }
  }
  p.x = p.ox = best % M.W + .5; p.z = p.oz = (best / M.W | 0) + .5; p.y = p.oy = p.vy = 0;
  p.yaw = Math.atan2(M.D/2 - p.z, M.W/2 - p.x); p.pitch = 0;
  Object.assign(p, {hp:100, dead:0, prot:100, ammo:30, reload:0, cd:0, wpn:G.mode, bloom:0, rc:0, mv:0, life:p.life+1, ai:null});
}
function fpHurt(G, a, v, dmg, head, w){
  if(v.hp <= 0 || v.prot > 0 || G.over) return;
  v.hp = Math.max(0, v.hp - dmg); v.flash = 8;
  G.ev.push(['h', a.i, v.i, dmg, head ? 1 : 0]);
  if(v.hp > 0) return;
  v.dead = 150; v.deaths++; a.kills++; G.score[a.team]++;
  G.ev.push(['k', a.i, v.i, w, head ? 1 : 0]);
  if(G.score[a.team] >= G.target) G.over = a.team;
}
function fpShoot(G, p){   // 소총 한 발: 움직이거나 연사하면 퍼짐, 머리 맞으면 한 방
  p.ammo--; p.cd = 6; p.mf = 3;
  const s = .004 + Math.min(p.mv, 5)*.007 + p.bloom;
  p.bloom = Math.min(.05, p.bloom + .008); p.rc = Math.min(.12, p.rc + .018);
  const yaw = p.yaw + (Math.random()-.5)*2*s, pit = p.pitch + p.rc*.5 + (Math.random()-.5)*2*s;
  const o = [p.x, p.y + 1.6, p.z], d = [Math.cos(pit)*Math.cos(yaw), Math.sin(pit), Math.cos(pit)*Math.sin(yaw)];
  let t = fpRay(G.M, o, d, 60), hit = null;
  for(const q of G.P) if(q.team !== p.team && q.hp > 0){ const u = fpBox(o, d, [q.x-.3, q.y, q.z-.3, q.x+.3, q.y + 1.8, q.z+.3]); if(u < t){ t = u; hit = q; } }
  G.ev.push(['s', p.i, Math.round((o[0]+d[0]*t)*10), Math.round((o[1]+d[1]*t)*10), Math.round((o[2]+d[2]*t)*10)]);
  if(hit){ const head = o[1] + d[1]*t - hit.y > 1.42; fpHurt(G, p, hit, head ? 100 : 25, head, 0); }
}
function fpKnife(G, p, heavy){   // 베기(빠름)·찌르기(셈), 등 뒤면 2배
  p.cd = heavy ? 55 : 24; p.sw = heavy ? -14 : 14;
  let best = null, bd = heavy ? 1.7 : 2;
  for(const q of G.P) if(q.team !== p.team && q.hp > 0){
    const dx = q.x-p.x, dz = q.z-p.z, d = Math.hypot(dx, dz);
    if(d < bd && Math.abs(q.y - p.y) < 1.3 && Math.abs(fpAng(Math.atan2(dz, dx) - p.yaw)) < .8 && fpLos(G.M, [p.x,p.y+1.4,p.z], [q.x,q.y+1.2,q.z])){ bd = d; best = q; }
  }
  if(best){ const back = Math.cos(best.yaw - Math.atan2(best.z-p.z, best.x-p.x)) > .4; fpHurt(G, p, best, (heavy ? 70 : 34) * (back ? 2 : 1), back, 1); }
}
// 한 스텝(1/60초). inp[i] = {f,b,l,r,walk,fire,alt,reload,w,yaw,pitch,life}
function fpStep(G, inp){
  if(G.over){ G.overT++; return; }
  G.t++;
  for(const p of G.P){
    p.ox = p.x; p.oz = p.z; p.oy = p.y;
    if(p.flash) p.flash--; if(p.mf) p.mf--; if(p.sw) p.sw -= Math.sign(p.sw);
    if(p.hp <= 0){ if(--p.dead <= 0) fpSpawn(G, p); continue; }
    const k = inp[p.i] || {};
    if(k.life === p.life){   // 부활 직후 옛 시선은 무시
      if(Number.isFinite(k.yaw)) p.yaw = fpAng(k.yaw);
      if(Number.isFinite(k.pitch)) p.pitch = Math.max(-1.4, Math.min(1.4, k.pitch));
    }
    p.mv = fpWalk(G.M, p, k) * 60; fpJump(G.M, p, k);
    if(p.prot) p.prot--; if(p.cd > 0) p.cd--;
    p.bloom *= .92; p.rc *= .9;
    if(G.mode) p.wpn = 1;
    else if((k.w === 0 || k.w === 1) && k.w !== p.wpn){ p.wpn = k.w; p.reload = 0; p.cd = 18; }
    if(p.reload && --p.reload === 0) p.ammo = 30;
    if(p.wpn === 0){
      if(k.reload && p.ammo < 30 && !p.reload) p.reload = 110;
      if(k.fire && p.cd <= 0 && !p.reload){ if(p.ammo > 0){ fpShoot(G, p); p.prot = 0; } else p.reload = 110; }
    } else if(p.cd <= 0 && (k.fire || k.alt)){ fpKnife(G, p, !k.fire); p.prot = 0; }
    if(G.over) return;
  }
  if(--G.time <= 0) G.over = G.score[1] > G.score[2] ? 1 : G.score[2] > G.score[1] ? 2 : 3;
}
// 봇: 보이는 적은 반응 시간 뒤 조준·사격(좌우 무빙), 안 보이면 가장 가까운 적에게 길찾기
const FP_BOT = [{re:42, er:.06, tr:.045, hd:0, sk:.5}, {re:24, er:.03, tr:.08, hd:.15, sk:.75}, {re:12, er:.012, tr:.14, hd:.35, sk:1}];
function fpBot(G, p){
  const L = FP_BOT[G.lvl] || FP_BOT[1], M = G.M, k = {life:p.life, yaw:p.yaw, pitch:p.pitch};
  if(p.hp <= 0) return k;
  const b = p.ai || (p.ai = {path:[], pt:0, tgt:-1, seen:0, sd:0, st:0, ox:0, oy:0, ay:1.2, sx:p.x, sz:p.z});
  if((G.t + p.i) % 6 === 0){
    let best = -1, bd = 45;
    for(const q of G.P) if(q.team !== p.team && q.hp > 0){ const d = Math.hypot(q.x-p.x, q.z-p.z); if(d < bd && fpLos(M, [p.x,p.y+1.6,p.z], [q.x,q.y+1.3,q.z])){ bd = d; best = q.i; } }
    if(best !== b.tgt){ b.tgt = best; b.seen = G.t; b.ay = Math.random() < L.hd ? 1.62 : 1.15; }
    if(G.t % 36 < 6){ b.ox = (Math.random()-.5)*2*L.er; b.oy = (Math.random()-.5)*L.er; }
  }
  if((G.t + p.i) % 60 === 0){   // 끼었으면 길 다시 찾고 옆으로 비킴
    if(Math.hypot(p.x-b.sx, p.z-b.sz) < .3){ b.path = []; b.sd = Math.random() < .5 ? -1 : 1; b.st = 30; }
    b.sx = p.x; b.sz = p.z;
  }
  const turn = (ty, tp, r) => { k.yaw = p.yaw + Math.max(-r, Math.min(r, fpAng(ty - p.yaw))); k.pitch = p.pitch + Math.max(-r, Math.min(r, tp - p.pitch)); };
  const q = b.tgt >= 0 && G.P[b.tgt].hp > 0 ? G.P[b.tgt] : null;
  let d = 99, engage = false;
  if(q){
    const dx = q.x-p.x, dz = q.z-p.z; d = Math.hypot(dx, dz);
    const ready = G.t - b.seen > L.re;
    if(p.wpn === 0){
      engage = true;
      const ty = Math.atan2(dz, dx) + b.ox; turn(ty, Math.atan2(q.y + b.ay - p.y - 1.6, d) + b.oy, L.tr);
      if(ready && Math.abs(fpAng(ty - k.yaw)) < Math.atan(.28/d) + .01 && Math.random() < L.sk) k.fire = 1;
      if(--b.st <= 0){ b.sd = [-1, 0, 1][Math.random()*3|0]; b.st = 30 + Math.random()*50; }
      k.f = d > 12; k.b = d < 3;
    } else if(d < 2.6){
      engage = true;
      const ty = Math.atan2(dz, dx); turn(ty, -.2, L.tr*2); k.f = d > 1.2;
      if(ready && d < 1.9 && Math.abs(fpAng(ty - k.yaw)) < .5){ if(Math.random() < .2) k.alt = 1; else k.fire = 1; }
    }
  }
  if(!engage){   // 길 따라 이동
    if(G.t >= b.pt || !b.path.length){
      b.pt = G.t + 25 + Math.random()*30;
      let goal = -1, gd = 1e9;
      for(const e of G.P) if(e.team !== p.team && e.hp > 0){ const dd = Math.hypot(e.x-p.x, e.z-p.z); if(dd < gd){ gd = dd; goal = fpCell(M, e.x, e.z); } }
      if(goal < 0) goal = M.walk[Math.random()*M.walk.length|0];
      b.path = fpPath(M, fpCell(M, p.x, p.z), goal);
    }
    while(b.path.length){
      const c = b.path[0], cx = c % M.W + .5, cz = (c / M.W | 0) + .5;
      if(Math.hypot(cx-p.x, cz-p.z) < .4){ b.path.shift(); continue; }
      const ty = Math.atan2(cz-p.z, cx-p.x); turn(ty, 0, .2); k.f = Math.abs(fpAng(ty - k.yaw)) < 1;
      break;
    }
  }
  if(b.st > 0 || engage){ b.st--; k.l = b.sd < 0; k.r = b.sd > 0; }
  if(p.wpn === 0 && !p.reload && (p.ammo === 0 || (!q && p.ammo < 12))) k.reload = 1;
  return k;
}
// ---------- 시뮬레이션 끝 ----------

addGame({
  id:'fps', title:'총싸움', desc:'블록 세상 1인칭 팀전 · 창고 총싸움, 정원 칼전', tag:'봇 · 친구 최대 8명', wide:true, keys:true,
  svg:`<svg viewBox="0 0 160 110"><rect width="160" height="110" fill="#2a313b"/><rect y="74" width="160" height="36" fill="#4b4f56"/>
    <path d="M0 74h160M40 74 20 110M80 74v36M120 74l20 36" stroke="#3b3f45" stroke-width="2"/>
    <g stroke="#5b3a1a" stroke-width="2.5"><rect x="10" y="44" width="30" height="30" fill="#b57c43"/><path d="M10 44l30 30"/><rect x="10" y="14" width="30" height="30" fill="#c08a50"/><path d="M40 14 10 44"/><rect x="40" y="48" width="26" height="26" fill="#a8723c"/><path d="M40 48l26 26"/></g>
    <rect x="112" y="30" width="44" height="44" fill="#3f8a92"/><path d="M118 30v44M124 30v44M130 30v44M136 30v44M142 30v44M148 30v44" stroke="#2c666d" stroke-width="2"/>
    <g><rect x="88" y="40" width="10" height="10" fill="#e8b98f"/><rect x="86" y="50" width="14" height="14" fill="#d9473b"/><rect x="86" y="64" width="6" height="10" fill="#8a2c25"/><rect x="94" y="64" width="6" height="10" fill="#8a2c25"/></g>
    <g stroke="#fff" stroke-width="2.5" stroke-linecap="square"><path d="M93 30v8M93 60v8M78 49h8M100 49h8"/></g><circle cx="93" cy="49" r="2" fill="#ff5b4a"/>
    <g transform="rotate(-18 120 96)"><rect x="96" y="90" width="50" height="9" fill="#2b2d31"/><rect x="146" y="92" width="14" height="4" fill="#1d1e21"/><rect x="108" y="99" width="7" height="10" fill="#5a4a2a"/><rect x="84" y="91" width="14" height="10" fill="#7a5530"/></g>
    <g transform="rotate(28 28 96)"><rect x="12" y="93" width="22" height="6" fill="#d8dde3"/><rect x="34" y="92" width="12" height="8" fill="#222"/></g></svg>`,
  html:`<div class="board-box"><div id="fpWrap" style="position:relative;width:min(100%,calc(74vh*16/9));aspect-ratio:16/9;margin:0 auto">
      <canvas id="fpGl" style="position:absolute;inset:0;width:100%;height:100%;border-radius:10px;background:#101317;image-rendering:pixelated"></canvas>
      <canvas id="fpHud" style="position:absolute;inset:0;width:100%;height:100%;border-radius:10px;cursor:crosshair;box-shadow:0 18px 40px rgba(0,0,0,.45)" aria-label="총싸움 화면 (클릭하면 마우스 조준)"></canvas></div></div>
    <aside class="side">
      <div class="score" id="fpScore"></div>
      <div class="status" id="fpStatus"><div class="who"></div><div class="sub"></div></div>
      <div class="group" id="fpGMode"><span class="label">모드</span>
        <div class="seg" id="fpMode"><button data-v="0" aria-pressed="true">라이플</button><button data-v="1">칼전</button></div></div>
      <div class="group"><span class="label">맵</span>
        <div class="seg" id="fpMap"><button data-v="0" aria-pressed="true">창고</button><button data-v="1">정원 (칼전)</button></div></div>
      <div class="group"><span class="label">인원 (팀당 · 혼자 할 때)</span>
        <div class="seg" id="fpSize"><button data-v="1">1:1</button><button data-v="2">2:2</button><button data-v="3" aria-pressed="true">3:3</button><button data-v="4">4:4</button></div></div>
      <div class="group"><span class="label">봇 난이도</span>
        <div class="seg" id="fpLvl"><button data-v="0" aria-pressed="true">쉬움</button><button data-v="1">보통</button><button data-v="2">어려움</button></div></div>
      <div class="row"><button class="btn primary" id="fpNew">새 경기</button></div>
      <div class="tally" id="fpTally"></div>
      <div class="note">화면 클릭 → 마우스로 조준(<b>Esc</b> 풀기 · 혼자면 일시정지) · <b>W A S D</b> 이동 · <b>Shift</b> 걷기(조준 안정) · 왼클릭 사격/베기 · 오른클릭 칼 찌르기 · <b>R</b> 재장전 · <b>1</b> 총 <b>2</b> 칼 · <b>Tab</b> 점수판. 머리 맞히면 한 방, 칼은 등 뒤에서 2배. 목표 킬을 먼저 채우거나 3분 뒤 더 많이 잡은 팀이 승리. 친구는 짝수·홀수 자리로 팀이 나뉘고 빈자리는 봇이 채워요.</div>
    </aside>`,
  show:() => { fpUpdate(); fpStart(); },
  reset:() => { G = null; fpNew(); }
});

const fpCv = $('#fpGl'), fpHud = $('#fpHud'), fpH = fpHud.getContext('2d');
let G = null, fpMeI = 0, fpYaw = 0, fpPitch = 0, fpLife = -1, fpCounted = false, fpSendT = 0, fpEvBuf = [], fpRemote = [];
let fpLoopOn = false, fpLast = 0, fpAcc = 0, fpPrev = null;
const fpMouse = {l:0, r:0}, fpT = {w:0, l:0, d:0}, fpPerf = {n:0, ms:0};
const fx = {tr:[], dmg:[], feed:[], hm:0, hk:0, km:null, hurt:0, kick:0, mf:0, rl:0, sw:0, ammo:30, swd:0, amp:0, wk:0, pt:[], dc:[], swx:0, swy:0, land:0, pvy:0, wt:0};
const fpSegCb = () => { if(online && !online.host){ fpSyncSegs(G?.cfg); return; } fpNew(); };
const fpMode = seg($('#fpMode'), fpSegCb), fpMap = seg($('#fpMap'), fpSegCb), fpSize = seg($('#fpSize'), fpSegCb), fpLvl = seg($('#fpLvl'), fpSegCb);
const fpSeat = () => online ? online.seat : 0;
const fpName = i => { const p = G.P[i]; return p.seat === fpSeat() ? '나' : p.seat < 0 ? '봇 ' + p.bn : p.seat ? '손님 ' + p.seat : '방장'; };
const fpRGB = h => [1,3,5].map(k => parseInt(h.slice(k, k+2), 16)/255);

function fpSyncSegs(cfg){   // 손님: 방장 설정을 그대로 보여 줌
  if(!cfg) return;
  const set = (id, v) => $(id).querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.v === v));
  set('#fpMode', FP_M[cfg.map].knife ? 1 : cfg.mode); set('#fpMap', cfg.map); set('#fpSize', cfg.size); set('#fpLvl', cfg.lvl);
}
// 새 경기 (방장·혼자). 사람은 seat 짝수 빨강·홀수 파랑, 빈자리는 봇
function fpNew(){
  if(online && !online.host){ G = null; fpUpdate(); return; }
  const humans = online ? online.seats : 1, size = online ? Math.ceil(humans/2) : +fpSize(), cnt = [0,0,0], roster = [];
  for(let s=0; s<humans; s++){ const t = s % 2 ? 2 : 1; roster.push([t, s]); cnt[t]++; }
  if(!online) for(const t of [1,2]) while(cnt[t] < size){ roster.push([t, -1]); cnt[t]++; }   // 온라인은 봇 없이 사람끼리만
  const cfg = {map:+fpMap(), mode:+fpMode(), size, lvl:+fpLvl()};
  fpBegin(cfg, roster);
  if(online) send({t:'fpc', cfg, roster});
}
function fpBegin(cfg, roster){
  G = fpNewGame(cfg, roster); fpSyncSegs(cfg);
  fpMeI = Math.max(0, G.P.findIndex(p => p.seat === fpSeat()));
  fpLife = -1; fpCounted = false; fpEvBuf = []; fpRemote = [];
  Object.assign(fx, {tr:[], dmg:[], feed:[], hm:0, hk:0, km:null, hurt:0, kick:0, mf:0, rl:0, sw:0, pt:[], dc:[]});
  fpUpdate();
}
const fpInput = () => ({f:keys.has('KeyW')|0, b:keys.has('KeyS')|0, l:keys.has('KeyA')|0, r:keys.has('KeyD')|0, walk:(keys.has('ShiftLeft') || keys.has('ShiftRight'))|0, jump:keys.has('Space')|0,
  fire:fpMouse.l, alt:fpMouse.r, reload:keys.has('KeyR')|0, w:keys.has('Digit1') ? 0 : keys.has('Digit2') ? 1 : -1, yaw:fpYaw, pitch:fpPitch, life:fpLife});
const FP_BITS = ['f','b','l','r','walk','fire','alt','reload','jump'];

// 60Hz 한 스텝: 방장·혼자는 시뮬, 손님은 내 이동만 미리 해 보고 입력 전송
function fpTick(){
  if(!G) return;
  const me = G.P[fpMeI];
  fpYaw += (keys.has('ArrowRight') - keys.has('ArrowLeft'))*.045;   // 마우스 잠금이 안 될 때 방향키로도 돌기
  fpPitch = clamp(fpPitch + (keys.has('ArrowUp') - keys.has('ArrowDown'))*.03, -1.35, 1.35);
  if(me.life !== fpLife){ fpLife = me.life; fpYaw = me.yaw; fpPitch = 0; }
  const k = fpInput();
  if(!online || online.host){
    if(!online && document.pointerLockElement !== fpHud && !G.over) return;   // 혼자일 땐 마우스 잠금 풀리면 일시정지
    fpStep(G, G.P.map(p => p.seat < 0 ? fpBot(G, p) : p.i === fpMeI ? k : fpRemote[p.seat]));
    fpEvents(G.ev);
    if(online){
      fpEvBuf.push(...G.ev);
      if(G.t % 3 === 0 || G.over){
        const q = v => Math.round(v*100);
        send({t:'fps', p:G.P.map(p => [q(p.x), q(p.z), q(p.yaw), q(p.pitch), p.hp, p.dead, p.ammo, p.wpn,
          (p.prot>0) | (p.reload>0)<<1 | (p.mf>0)<<2 | (p.sw>0)<<3 | (p.sw<0)<<4 | (p.flash>0)<<5, p.kills, p.deaths, p.life, q(p.y)]),
          s:[G.score[1], G.score[2]], tm:G.time, o:G.over, e:fpEvBuf});
        fpEvBuf = [];
      }
    }
    G.ev = [];
    if(G.over) fpFinish();
    if(G.overT > 420) fpNew();   // 7초 뒤 다음 경기
  } else {
    if(me.hp > 0){
      me.ox = me.x; me.oz = me.z; me.oy = me.y; me.yaw = fpYaw;
      fpWalk(G.M, me, k); fpJump(G.M, me, k);
      if(me.sy !== undefined && me.vy === 0 && Math.abs(me.sy - me.y) > .5) me.y = me.sy;   // 높이 어긋나면 착지 때 맞춤
      if(me.sx !== undefined){ const e = Math.hypot(me.sx-me.x, me.sz-me.z); if(e > 1.5){ me.x = me.ox = me.sx; me.z = me.oz = me.sz; } else { me.x += (me.sx-me.x)*.04; me.z += (me.sz-me.z)*.04; } }
    }
    if(++fpSendT % 2 === 0){ let bits = 0; FP_BITS.forEach((n, j) => { if(k[n]) bits |= 1 << j; }); send({t:'fpi', b:bits, w:k.w, y:Math.round(fpYaw*1000), p:Math.round(fpPitch*1000), l:fpLife}); }
  }
}
mhandlers.fpi = m => {
  if(!online?.host) return;
  const k = {w:m.w, yaw:m.y/1000, pitch:m.p/1000, life:m.l}; FP_BITS.forEach((n, j) => { k[n] = (m.b >> j) & 1; });
  fpRemote[m.from] = k;
};
mhandlers.fpc = m => { if(online?.host) return; fpBegin(m.cfg, m.roster); };
mhandlers.fpn = () => { if(online?.host && (!G || G.over)) fpNew(); };
mhandlers.fps = m => {
  if(online?.host || !G) return;
  m.p.forEach((a, i) => {
    const p = G.P[i]; if(!p) return;
    const [x, z, yaw, pit, hp, dead, ammo, wpn, fl, kills, deaths, life, y = 0] = a, born = life !== p.life;
    p.sx = x/100; p.sz = z/100; p.syaw = yaw/100; p.sy = y/100;
    if(p.rx === undefined || born){ p.rx = p.x = p.ox = p.sx; p.rz = p.z = p.oz = p.sz; p.ryaw = p.yaw = p.syaw; p.ry = p.y = p.oy = p.sy; }
    if(i !== fpMeI){ p.pitch = pit/100; }
    Object.assign(p, {hp, dead, ammo, wpn, kills, deaths, life, prot:fl & 1, reload:fl & 2 ? 1 : 0, mf:fl & 4 ? 3 : 0, sw:fl & 8 ? 7 : fl & 16 ? -7 : 0, flash:fl & 32 ? 8 : 0});
  });
  const ch = m.s[0] !== G.score[1] || m.s[1] !== G.score[2];
  G.score = [0, ...m.s]; G.time = m.tm; G.over = m.o;
  fpEvents(m.e);
  if(G.over) fpFinish(); else if(ch) fpUpdate();
};
function fpEvents(evs){   // 맞힘 표시·피격 방향·킬 로그 (방장은 시뮬에서, 손님은 받은 걸로)
  for(const e of evs){
    if(e[0] === 's'){ fx.tr.push({i:e[1], x:e[2]/10, y:e[3]/10, z:e[4]/10, t:5}); fpImpact(e[2]/10, e[3]/10, e[4]/10); }
    else if(e[0] === 'h'){
      const v = G.P[e[2]]; fpBurst(v.x, v.y + 1.25, v.z, 7, [fpRGB(TEAM[v.team]), [1,.95,.6]], .04, 2.4, .4);   // 맞으면 팀색 별가루
      if(e[1] === fpMeI) fx.hm = 10;
      if(e[2] === fpMeI){ const a = G.P[e[1]]; fx.dmg.push({x:a.x, z:a.z, t:70}); fx.hurt = 1; }
    } else if(e[0] === 'k'){
      const v = G.P[e[2]]; fpBurst(v.x, v.y + 1, v.z, 14, [fpRGB(TEAM[v.team]), FP_SKIN, [.3,.3,.32]], .07, 3, 1.6);   // 쓰러지며 블록 조각
      fx.feed.unshift({k:e[1], v:e[2], w:e[3], hd:e[4], t:360}); fx.feed.length = Math.min(fx.feed.length, 5);
      if(e[1] === fpMeI){ fx.hm = fx.hk = 16; fx.km = {n:fpName(e[2]), hd:e[4], w:e[3], t:90}; }
      fpUpdate();
    }
  }
}
function fpFinish(){
  if(fpCounted) return; fpCounted = true;
  const t = G.P[fpMeI].team; G.over === 3 ? fpT.d++ : G.over === t ? fpT.w++ : fpT.l++;
  if(document.pointerLockElement === fpHud) document.exitPointerLock();
  fpUpdate();
}
$('#fpNew').onclick = () => { if(online && !online.host) send({t:'fpn'}); else fpNew(); };

function fpUpdate(){
  const st = $('#fpStatus');
  tally($('#fpTally'), fpT);
  for(const id of ['#fpGMode', '#fpMap', '#fpSize', '#fpLvl']){ const el = $(id).closest('.group'); el.style.opacity = online && !online.host ? .55 : 1; el.style.pointerEvents = online && !online.host ? 'none' : ''; }
  if(!G){ $('#fpScore').innerHTML = '<span>빨강</span>0 : 0<span>파랑</span>'; return setStatus(st, '방장을 기다리는 중…', '방장이 맵·인원을 정해요'); }
  $('#fpGMode').style.opacity = G.M.knife ? .45 : $('#fpGMode').style.opacity;
  $('#fpScore').innerHTML = `<span>빨강</span>${G.score[1]} : ${G.score[2]}<span>파랑</span>`;
  const me = G.P[fpMeI], sub = `${G.M.name} · ${G.mode ? '칼전' : '라이플'} · ${G.cfg.size}:${G.cfg.size} · 목표 ${G.target}킬`;
  if(G.over) setStatus(st, G.over === 3 ? '무승부' : G.over === me.team ? '승리!' : '패배', '곧 다음 경기가 시작돼요 · ' + sub, G.over < 3 ? tCls(G.over) : '', G.over === me.team);
  else setStatus(st, `${tName(me.team)} 팀 · ${me.kills}킬 ${me.deaths}데스`, sub + (online && !online.host ? ' (방장이 정함)' : ''), tCls(me.team));
}

// 루프: 화면이 보일 때만 60Hz 고정 스텝 + rAF 그리기
function fpLoop(t){
  if($('#view-fps').hidden){ fpLoopOn = false; if(document.pointerLockElement === fpHud) document.exitPointerLock(); return; }
  fpAcc += Math.min(100, t - (fpLast || t)); fpLast = t;
  const t0 = performance.now();
  while(fpAcc >= STEP_MS){ fpAcc -= STEP_MS; fpTick(); }
  fpDraw(fpAcc / STEP_MS);
  fpPerf.n++; fpPerf.ms += performance.now() - t0;
  requestAnimationFrame(fpLoop);
}
function fpStart(){ if(!fpLoopOn){ fpLoopOn = true; fpLast = 0; fpAcc = 0; requestAnimationFrame(fpLoop); } }

// 조작: 클릭하면 포인터 잠금, 마우스로 시선
fpHud.addEventListener('mousedown', e => {
  e.preventDefault();
  if(document.pointerLockElement !== fpHud){ if(!G?.over){ const r = fpHud.requestPointerLock?.(); r?.catch?.(() => {}); } return; }
  if(e.button === 0) fpMouse.l = 1; if(e.button === 2) fpMouse.r = 1;
});
addEventListener('mouseup', e => { if(e.button === 0) fpMouse.l = 0; if(e.button === 2) fpMouse.r = 0; });
fpHud.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('mousemove', e => {
  if(document.pointerLockElement !== fpHud) return;
  fpYaw += e.movementX*.0024; fpPitch = clamp(fpPitch - e.movementY*.0024, -1.35, 1.35);
});
document.addEventListener('pointerlockchange', () => { if(document.pointerLockElement !== fpHud) fpMouse.l = fpMouse.r = 0; });
addEventListener('keydown', e => {   // 코어가 안 막는 키 (Tab 포커스 이동 등)
  if($('#view-fps').hidden || e.target.tagName === 'INPUT') return;
  if(['Tab', 'KeyR', 'Digit1', 'Digit2', 'ShiftLeft', 'ShiftRight'].includes(e.code)) e.preventDefault();
});

// ---------- WebGL ----------
const gl = fpCv.getContext('webgl', {antialias:false, alpha:false});
let fpVbo = null, fpDyn = null, fpSkyB = null, fpMeshOf = null, fpMeshN = 0, fpSkyN = 0, uM, uF, uFD, uL;
const m4 = (...v) => new Float32Array(v);
const m4mul = (a, b) => { const o = new Float32Array(16); for(let c=0; c<4; c++) for(let r=0; r<4; r++){ let s = 0; for(let k=0; k<4; k++) s += a[k*4+r]*b[c*4+k]; o[c*4+r] = s; } return o; };
const m4T = (x, y, z) => m4(1,0,0,0, 0,1,0,0, 0,0,1,0, x,y,z,1);
const m4Ry = a => { const c = Math.cos(a), s = Math.sin(a); return m4(c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1); };
const m4Rz = a => { const c = Math.cos(a), s = Math.sin(a); return m4(c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1); };
const m4Rx = a => { const c = Math.cos(a), s = Math.sin(a); return m4(1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1); };
const m4P = (fov, as, n, f) => { const q = 1/Math.tan(fov/2); return m4(q/as,0,0,0, 0,q,0,0, 0,0,(f+n)/(n-f),-1, 0,0,2*f*n/(n-f),0); };
function m4Look(e, f){   // 눈 e에서 방향 f(단위)로 보는 카메라
  const l = Math.hypot(f[0], f[2]) || 1, s = [-f[2]/l, 0, f[0]/l], u = [s[1]*f[2]-s[2]*f[1], s[2]*f[0]-s[0]*f[2], s[0]*f[1]-s[1]*f[0]];
  const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  return m4(s[0],u[0],-f[0],0, s[1],u[1],-f[1],0, s[2],u[2],-f[2],0, -dot(s,e),-dot(u,e),dot(f,e),1);
}
const m4Pt = (m, x, y, z) => [m[0]*x+m[4]*y+m[8]*z+m[12], m[1]*x+m[5]*y+m[9]*z+m[13], m[2]*x+m[6]*y+m[10]*z+m[14], m[3]*x+m[7]*y+m[11]*z+m[15]];
// 네모 하나 = 삼각형 2개, 꼭짓점: 위치3·uv2·색3. P = [왼위, 오른위, 오른아래, 왼아래], A = 꼭짓점별 밝기(AO·조명), tw = 타일 너비(칸)
// o = 늘어나는 Float32Array 버퍼 {a, n} (매 프레임 배열을 새로 만들지 않게)
const FP_IX = [[0,1,2,0,2,3], [1,2,3,1,3,0]], FP_ONE = [1,1,1], fpBuf = () => ({a:new Float32Array(1 << 16), n:0}), fpDynO = fpBuf(), fpVmO = fpBuf();
function fpPut(o, x, y, z, u, v, r, g, b){
  if(o.n + 8 > o.a.length){ const a = new Float32Array(o.a.length*2); a.set(o.a); o.a = a; }
  const A = o.a, i = o.n; A[i] = x; A[i+1] = y; A[i+2] = z; A[i+3] = u; A[i+4] = v; A[i+5] = r; A[i+6] = g; A[i+7] = b; o.n = i + 8;
}
function fpQuad(o, P, t, r, g, b, A, tw = 1){
  const u0 = (t & 7)/8 + .0005, v0 = (t >> 3)/8 + .0005, u1 = u0 + tw/8 - .001, v1 = v0 + .124;
  const ix = FP_IX[A && A[0][0] + A[2][0] < A[1][0] + A[3][0] ? 1 : 0];   // 어두운 모서리가 대각선 따라 번지지 않게
  for(let q=0; q<6; q++){ const j = ix[q], p = P[j], a = A ? A[j] : FP_ONE; fpPut(o, p[0], p[1], p[2], j === 1 || j === 2 ? u1 : u0, j > 1 ? v1 : v0, r*a[0], g*a[1], b*a[2]); }
}
// 해(빛 방향)와 면 방향에 따른 밝기
const FP_SUN = (v => v.map(a => a/Math.hypot(...v)))([-.5, .62, -.6]);
const fpShade = (x, y, z) => .64 + .22*y + .28*Math.max(0, x*FP_SUN[0] + y*FP_SUN[1] + z*FP_SUN[2]);
// 상자: 지역 좌표 a~b를 행렬 m으로 옮겨 6면. tiles = 숫자 또는 [+x,-x,+y,-y,+z,-z]
const FP_FACES = [[3,7,5,1],[6,2,0,4],[2,3,7,6],[0,1,5,4],[7,6,4,5],[2,3,1,0]], FP_N = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
const FP_V = new Float32Array(24);
function fpBoxMesh(o, m, a, b, tiles, c){
  for(let i=0; i<8; i++){ const x = i & 1 ? b[0] : a[0], y = i & 2 ? b[1] : a[1], z = i & 4 ? b[2] : a[2]; for(let k=0; k<3; k++) FP_V[i*3+k] = m[k]*x + m[4+k]*y + m[8+k]*z + m[12+k]; }
  for(let f=0; f<6; f++){
    const F = FP_FACES[f], [x, y, z] = FP_N[f], s = fpShade(m[0]*x + m[4]*y + m[8]*z, m[1]*x + m[5]*y + m[9]*z, m[2]*x + m[6]*y + m[10]*z), t = typeof tiles === 'number' ? tiles : tiles[f];
    const u0 = (t & 7)/8 + .0005, v0 = (t >> 3)/8 + .0005, r = c[0]*s, g = c[1]*s, bl = c[2]*s;
    for(let q=0; q<6; q++){ const j = FP_IX[0][q], k = F[j]*3; fpPut(o, FP_V[k], FP_V[k+1], FP_V[k+2], j === 1 || j === 2 ? u0 + .124 : u0, j > 1 ? v0 + .124 : v0, r, g, bl); }
  }
}
// 두 점 a→b를 잇는 굵기 w 막대 (팔 마디)
function fpLimb(o, m, a, b, w, t, c){
  const d = [b[0]-a[0], b[1]-a[1], b[2]-a[2]], l = Math.hypot(...d) || 1, e = d.map(v => v/l), s = Math.abs(e[1]) < .9 ? [0,1,0] : [1,0,0];
  const cr = (p, q) => [p[1]*q[2]-p[2]*q[1], p[2]*q[0]-p[0]*q[2], p[0]*q[1]-p[1]*q[0]], f0 = cr(e, s), fl = Math.hypot(...f0), f = f0.map(v => v/fl), g = cr(e, f);
  fpBoxMesh(o, m4mul(m, m4(...e,0, ...g,0, ...f,0, ...a,1)), [0,-w,-w], [l,w,w], t, c);
}
// 창고 천장등 빛: 점 근처 등 4개 (등은 x%6=3, z%5=2 칸)
function fpLamp(M, x, y, z){
  let s = 0;
  if(M.roof) for(let i=0; i<2; i++) for(let j=0; j<2; j++){
    const lx = (Math.floor((x-3.5)/6) + i)*6 + 3, lz = (Math.floor((z-2.5)/5) + j)*5 + 2;
    if(lx < 0 || lz < 0 || lx >= M.W || lz >= M.D || M.h[lz*M.W + lx] >= M.roof) continue;
    const d = Math.hypot(x - lx - .5, (y - M.roof + .9)*1.25, z - lz - .5)/7.5; if(d < 1) s += (1-d)*(1-d);
  }
  return s;
}
const fpHash = (x, y, z) => { const h = Math.imul(x*73856093 ^ y*19349663 ^ z*83492791, 2654435761); return ((h ^ h >>> 15) >>> 0) / 4294967296; };
const FP_VAR = {0:[16,17,16], 1:[18], 4:[19,20,4,4], 13:[23], 5:[24], 3:[40,40,3]};   // 같은 블록의 다른 무늬
const fpVar = (t, x, y, z, R) => { const v = FP_VAR[t], h = fpHash(x, y, z); return v && h < .2 && !(R && t === 13) ? v[(h*50|0) % v.length] : t; };   // 창고 벽돌엔 이끼 없음
// 맵 메시: 옆이 빈 면만 + 꼭짓점 AO·조명 굽기 + 장식
const FP_SIDES = [[1,0,[[1,1,0],[1,1,1],[1,0,1],[1,0,0]]], [-1,0,[[0,1,1],[0,1,0],[0,0,0],[0,0,1]]], [0,1,[[1,1,1],[0,1,1],[0,0,1],[1,0,1]]], [0,-1,[[0,1,0],[1,1,0],[1,0,0],[0,0,0]]]];
const FP_AO = [.42,.64,.83,1];
function fpMesh(M){
  const o = fpBuf(), R = M.roof, I = m4T(0, 0, 0), H = (x, z) => x < 0 || z < 0 || x >= M.W || z >= M.D ? 99 : M.h[z*M.W + x], S = (x, y, z) => fpSolid(M, x, y, z) ? 1 : 0;
  let sd = 11; const rn = () => (sd = sd*16807 % 2147483647) / 2147483647;
  const ao = (c, n, v) => {   // 면 바깥 칸에서 꼭짓점 옆 두 칸·대각선 칸이 막혔는지
    const t = [0,1,2].filter(k => !n[k]), p = c.map((q, k) => q + n[k]), q = p.slice(), d = t.map(k => v[k] > c[k] ? 1 : -1);
    p[t[0]] += d[0]; q[t[1]] += d[1]; const s1 = S(...p), s2 = S(...q); p[t[1]] += d[1];
    return FP_AO[s1 && s2 ? 0 : 3 - s1 - s2 - S(...p)];
  };
  const face = (c, n, P, t, col) => fpQuad(o, P, t, col[0], col[1], col[2], P.map(v => {
    const k = ao(c, n, v), s = fpShade(...n)*(R ? .46 : 1), l = fpLamp(M, ...v)*.85; return [(s + l)*k, (s + l*.9)*k, (s + l*.72)*k];
  }));
  for(let z=0; z<M.D; z++) for(let x=0; x<M.W; x++){
    const i = z*M.W + x, h = M.h[i], t = M.tint[i];
    for(let y=0; y<h; y++) for(const [dx, dz, C] of FP_SIDES) if(y >= H(x+dx, z+dz)) face([x,y,z], [dx,0,dz], C.map(([a, b, c]) => [x+a, y+b, z+c]), M.side[i] === 3 && y !== 1 ? (y ? 44 : 45) : fpVar(M.side[i], x, y, z, R), t);   // 컨테이너: 위·아래 테두리
    const w = M.top[i] === 9 ? .8 : h, lane = R && !h && (z === 6 || z === M.D-7) && x > 1 && x < M.W-2;   // 물은 조금 낮게, 통로엔 차선
    if(!R || h < R) face([x,h-1,z], [0,1,0], [[x,w,z],[x+1,w,z],[x+1,w,z+1],[x,w,z+1]], lane ? 21 : fpVar(M.top[i], x, h, z), t);
    if(R && h < R) face([x,R,z], [0,-1,0], [[x,R,z],[x+1,R,z],[x+1,R,z+1],[x,R,z+1]], 11, FP_ONE);
    if(R && !h) for(const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) if(M.side[i+dx+dz*M.W] === 3) for(let k=0; k<4; k++){   // 컨테이너 둘레 노랑·검정 띠
      const e = (u, v) => dx ? [x + .5 + dx*(.5 - v*.24), .01, z + (k + u)/4] : [x + (k + u)/4, .01, z + .5 + dz*(.5 - v*.24)];
      face([x,-1,z], [0,1,0], [e(0,1), e(1,1), e(1,0), e(0,0)], 22, FP_ONE);
    }
    if(R && x % 6 === 3 && z % 5 === 2 && h < R){   // 매달린 등
      fpBoxMesh(o, I, [x+.47,R-.72,z+.47], [x+.53,R,z+.53], 12, [.12,.12,.13]);
      fpBoxMesh(o, I, [x+.2,R-.86,z+.2], [x+.8,R-.7,z+.8], 33, [.32,.36,.34]);
      fpQuad(o, [[x+.24,R-.861,z+.24],[x+.76,R-.861,z+.24],[x+.76,R-.861,z+.76],[x+.24,R-.861,z+.76]], 35, 1.8, 1.75, 1.6);
    }
  }
  if(R){
    for(let z=5; z<M.D-1; z+=5) fpBoxMesh(o, I, [1,R-.3,z-.12], [M.W-1,R,z+.12], 41, [.75,.72,.62]);   // 천장 보
    const sign = (j, P) => fpQuad(o, P, 48 + j*2, .95, .95, .95, null, 2), y0 = 3.4, y1 = 4.4, W = M.W, D = M.D, zc = D/2 - 1;
    sign(0, [[11,y1,1.01],[13,y1,1.01],[13,y0,1.01],[11,y0,1.01]]); sign(1, [[W-13,y1,1.01],[W-11,y1,1.01],[W-11,y0,1.01],[W-13,y0,1.01]]);
    sign(2, [[13,y1,D-1.01],[11,y1,D-1.01],[11,y0,D-1.01],[13,y0,D-1.01]]); sign(3, [[W-11,y1,D-1.01],[W-13,y1,D-1.01],[W-13,y0,D-1.01],[W-11,y0,D-1.01]]);
    sign(4, [[1.01,y1,zc+2],[1.01,y1,zc],[1.01,y0,zc],[1.01,y0,zc+2]]); sign(5, [[W-1.01,y1,zc],[W-1.01,y1,zc+2],[W-1.01,y0,zc+2],[W-1.01,y0,zc]]);
    return o.a.slice(0, o.n);
  }
  // 정원: 벽 너머 나무 꼭대기(벽 3m라 아래는 안 보여 안 그림), 구름, 벽 위 등롱, 풀포기·꽃, 분수
  for(let n=0; n<70; n++){
    const x = -26 + rn()*(M.W + 52), z = -26 + rn()*(M.D + 52), h = 2 + rn()*1.6, s = .9 + rn()*.7;
    if(x > -2 && x < M.W+2 && z > -2 && z < M.D+2) continue;
    fpBoxMesh(o, I, [x-s,h-.5,z-s], [x+s,h+s*1.2,z+s], 38, [.85,1,.85]); fpBoxMesh(o, I, [x-s*.6,h+s*1.2,z-s*.6], [x+s*.6,h+s*1.8,z+s*.6], 38, [.9,1.05,.9]);
  }
  for(let n=0; n<16; n++){
    const x = -30 + rn()*(M.W + 60), z = -30 + rn()*(M.D + 60), y = 24 + rn()*5;
    for(let k=0; k<3; k++){ const ox = (rn()-.5)*8, oz = (rn()-.5)*5, w = 2 + rn()*3, d = 1.5 + rn()*2; fpBoxMesh(o, I, [x+ox-w,y,z+oz-d], [x+ox+w,y+1.2,z+oz+d], 43, [1.3,1.3,1.32]); }
  }
  M.fount = [];
  for(let z=0; z<M.D; z++) for(let x=0; x<M.W; x++){
    const i = z*M.W + x, edge = x === 0 || z === 0 || x === M.W-1 || z === M.D-1;
    if(edge && M.h[i] === 3 && ((z === 0 || z === M.D-1) ? x % 4 === 2 : z % 4 === 2)){
      fpBoxMesh(o, I, [x+.42,3,z+.42], [x+.58,3.45,z+.58], 33, [.25,.25,.27]);
      fpBoxMesh(o, I, [x+.32,3.45,z+.32], [x+.68,3.8,z+.68], 35, [1.6,1.4,1]); fpBoxMesh(o, I, [x+.27,3.8,z+.27], [x+.73,3.88,z+.73], 33, [.22,.2,.2]);
    }
    const tuft = (px, py, pz, t, s) => { for(const [a, b] of [[s,0],[0,s]]) fpQuad(o, [[px-a,py+s*1.7,pz-b],[px+a,py+s*1.7,pz+b],[px+a,py,pz+b],[px-a,py,pz-b]], t, .95, .95, .95); };
    if(M.top[i] === 5 && !M.h[i]) for(let k = rn() < .55 ? 1 + (rn() < .4) : 0; k > 0; k--){ const f = rn() < .12; tuft(x + .2 + rn()*.6, 0, z + .2 + rn()*.6, f ? (rn() < .5 ? 26 : 39) : 25, f ? .17 : .2); }
    if(M.top[i] === 10) for(let k=0; k<3; k++) tuft(x + .2 + rn()*.6, 1, z + .2 + rn()*.6, rn() < .5 ? 26 : 39, .16);
    if(M.h[i] === 3 && M.top[i] === 8 && M.top[i-1] !== 8){   // 분수 위 그릇·물줄기 (옆 칸도 기둥이면 둘을 한 그릇으로)
      const w = M.h[i+1] === 3 && M.top[i+1] === 8 ? 2 : 1, cx = x + w/2;
      fpBoxMesh(o, I, [x-.25,3,z-.25], [x+w+.25,3.22,z+1.25], 8, [.95,.95,.95]);
      fpQuad(o, [[x-.15,3.222,z-.15],[x+w+.15,3.222,z-.15],[x+w+.15,3.222,z+1.15],[x-.15,3.222,z+1.15]], 9, 1, 1, 1);
      fpBoxMesh(o, I, [cx-.14,3.22,z+.36], [cx+.14,3.8,z+.64], 9, [1.15,1.15,1.15]);
      M.fount.push([cx, 3.8, z+.5]);
    }
  }
  return o.a.slice(0, o.n);
}
// 하늘 (카메라 따라다님): 위로 갈수록 진한 파랑 + 해
function fpSkyMesh(){
  const o = fpBuf(), R = 45, top = [.36,.58,.9], hor = [.74,.86,.97], y0 = 2;
  for(const [a, b] of [[[-R,-R],[R,-R]], [[R,-R],[R,R]], [[R,R],[-R,R]], [[-R,R],[-R,-R]]]) fpQuad(o, [[a[0],R,a[1]],[b[0],R,b[1]],[b[0],y0,b[1]],[a[0],y0,a[1]]], 43, 1, 1, 1, [top, top, hor, hor]);
  fpQuad(o, [[-R,R,-R],[R,R,-R],[R,R,R],[-R,R,R]], 43, ...top);
  const d = FP_SUN, r0 = [-d[2], 0, d[0]].map(v => v/Math.hypot(d[0], d[2])), u = [d[1]*r0[2]-d[2]*r0[1], d[2]*r0[0]-d[0]*r0[2], d[0]*r0[1]-d[1]*r0[0]];
  for(const [s, c, k] of [[5, [1,.96,.8], 40], [3, [1.6,1.6,1.5], 39]]) fpQuad(o, [[-1,1],[1,1],[1,-1],[-1,-1]].map(([a, b]) => [0,1,2].map(j => d[j]*k + (r0[j]*a + u[j]*b)*s)), 43, ...c);
  return o.a.slice(0, o.n);
}
// 물 타일: 시간 따라 물결 줄이 흐름
function fpWaterTile(t){
  const d = new Uint8Array(1024);
  for(let y=0; y<16; y++) for(let x=0; x<16; x++){
    const w = Math.sin((x + y*.5)*.8 + t*2.4) + Math.sin((x*.6 - y)*.9 - t*1.7), i = (y*16 + x)*4, hl = w > 1.35;
    d[i] = hl ? 160 : 46 + w*8; d[i+1] = hl ? 210 : 112 + w*10; d[i+2] = hl ? 245 : 188 + w*10; d[i+3] = 255;
  }
  return d;
}
// 16×16 픽셀 타일 64장 (128×128 아틀라스), 직접 만든 무늬 + 캔버스 글씨 간판
function fpAtlas(){
  const d = new Uint8Array(128*128*4); let seed = 7;
  const rnd = () => (seed = seed*16807 % 2147483647) / 2147483647;
  const paint = (t, f) => { for(let y=0; y<16; y++) for(let x=0; x<16; x++){ const c = f(x, y, rnd()-.5), i = (((t>>3)*16 + y)*128 + (t&7)*16 + x)*4; for(let k=0; k<3; k++) d[i+k] = clamp(c[k], 0, 255); d[i+3] = c[3] ?? 255; } };
  const sc = (c, k) => [c[0]*k, c[1]*k, c[2]*k, c[3]], hs = (a, b) => (Math.imul(a*73856093 ^ b*19349663, 83492791) >>> 8) % 1000 / 1000;
  const conc = (x, y, n, k = 1) => { const v = 128 + n*16 - (y > 10 ? (y-10)*2 : 0) - (x===0 || y===0 ? 24 : 0) + (x===1 || y===1 ? 8 : 0) - (rnd() < .05 ? 18 : 0); return sc([v, v, v+6], k); };
  paint(0, conc);   // 콘크리트 벽
  paint(16, (x, y, n) => conc(x, y, n, (y > 2 && Math.abs(x - 8 - Math.round(Math.sin(y*.9)*1.6) - (y>>2)) < 1 ? .55 : 1) * ((x-4)**2/9 + (y-12)**2/8 < 1 ? .8 : 1)));   // 금·얼룩
  paint(17, (x, y, n) => x>2 && x<13 && y>3 && y<12 ? (x===3 || x===12 || y===4 || y===11 ? [70,72,78] : y % 2 ? [36,38,42] : [150,152,160]) : conc(x, y, n));   // 환기구
  const wood = (n, k) => sc([160+n*22, 110+n*16, 62+n*10], k), nail = (x, y) => (x===1 || x===14) && (y===1 || y===14);
  paint(1, (x, y, n) => nail(x, y) ? [210,206,196] : wood(n, x<2 || y<2 || x>13 || y>13 ? (x%15===0 || y%15===0 ? .5 : .74) : Math.abs(x-y) < 1.2 ? .8 : y % 4 === 1 ? .84 : 1));   // 상자 옆
  paint(18, (x, y, n) => (x===1 || x===14) && y % 4 === 1 ? [210,206,196] : (y > 3 && y < 12 && (x===7 || x===8)) || (y > 2 && y < 6 && Math.abs(x - 7.5) < y - 2) ? [74,48,28] : wood(n, x<2 || x>13 ? .74 : y % 4 === 3 ? .66 : 1 + (hs(x>>3, y>>2) - .5)*.2));   // 상자 옆 (화살표)
  paint(2, (x, y, n) => x % 4 === 2 && (y===1 || y===14) ? [210,206,196] : wood(n*1.1, x % 4 === 0 ? .68 : x<1 || y<1 || y>14 ? .72 : 1.05));   // 상자 위
  const cont = (x, y, n) => sc([214+n*4, 214+n*4, 214+n*4], [.68,.92,1.08,1.12,1.04,.96,.86,.78][x % 8]);   // 골진 철판
  paint(3, cont); paint(44, (x, y, n) => y < 2 ? sc([150,150,154], y ? .8 : 1.1) : cont(x, y, n)); paint(45, (x, y, n) => y > 13 ? sc([140,140,144], y > 14 ? .7 : 1) : (x===3 || x===12) && y > 5 ? [96,96,100] : cont(x, y, n));   // 컨테이너 (위·아래 테두리, 문 막대)   // 컨테이너
  paint(40, (x, y, n) => x>2 && x<13 && y>3 && y<9 ? (x===3 || x===12 || y===4 || y===8 ? [90,90,92] : y===6 && x % 2 ? [60,60,64] : [240,240,236]) : cont(x, y, n));   // 컨테이너 (표지판)
  const flr = (x, y, n) => { const v = 98 + n*12 + Math.sin(x*.7 + y*.3)*3 - (x===0 || y===0 ? 20 : 0) + (x===1 || y===1 ? 6 : 0); return [v, v+2, v+7]; };
  paint(4, flr);   // 창고 바닥
  paint(19, (x, y, n) => sc(flr(x, y, n), (x-7)**2 + (y-8)**2*1.3 < 10 + n*10 ? .72 : 1));   // 기름 얼룩
  paint(20, (x, y, n) => sc(flr(x, y, n), x > 2 && x < 14 && Math.abs(y - 4 - Math.round(x*.5 + Math.sin(x)*1.2)) < 1 ? .6 : 1));   // 금
  paint(21, (x, y, n) => y>6 && y<9 && x>1 && x<14 ? [220+n*20, 180+n*16, 46] : flr(x, y, n));   // 차선
  paint(22, (x, y, n) => ((x + y) >> 2) % 2 ? sc([40,40,44], 1+n*.3) : sc([228,186,42], 1+n*.2));   // 노랑·검정 사선
  const grs = (x, y, n) => { const b = (x*5 + (y>>1)*3 + (x*y) % 3) % 7; return [66+n*24 + (b===0 ? 14 : 0), 138+n*34 + (b===0 ? 26 : b===3 ? -18 : 0), 50+n*18]; };
  paint(5, grs); paint(24, (x, y, n) => rnd() < .05 ? [[245,245,240],[250,215,70],[235,120,170]][rnd()*3|0] : grs(x, y, n));   // 잔디 (꽃 점)
  const leaf = (x, y, n, k) => { const c = Math.sin(x*1.3 + Math.sin(y*.9)*2) + Math.cos(y*1.1 + x*.4); return sc([40+n*20, 98+n*30, 44+n*16], k*(c > 1.1 ? 1.35 : c < -1 ? .6 : 1)); };
  paint(6, (x, y, n) => leaf(x, y, n, 1)); paint(14, (x, y, n) => leaf(x, y, n, 1.18)); paint(38, (x, y, n) => leaf(x+5, y+3, n, 1.05));   // 생울타리 옆·위, 나뭇잎
  paint(7, (x, y, n) => y < 2 ? [70+n*20, 140+n*30, 52] : rnd() < .06 ? [165,152,140] : [120+n*26, 86+n*20, 56+n*14]);   // 흙 (위에 풀 테두리)
  paint(8, (x, y, n) => { const bx = (x + ((y>>3)&1)*8) % 16; return y%8===7 || bx===15 ? [112,110,104] : sc([172+n*12, 170+n*12, 162+n*12], (y%8===0 || bx===0 ? 1.12 : 1)*(.92 + hs(bx>>3 ^ (x>>3), y>>3)*.16)); });   // 돌
  const w0 = fpWaterTile(0); paint(9, (x, y) => w0.slice((y*16 + x)*4, (y*16 + x)*4 + 4));   // 물 (그릴 때 움직임)
  const FL = [[230,70,80],[250,210,60],[240,130,200],[250,250,250]];
  paint(10, (x, y, n) => (x+1) % 5 < 2 && (y + (x/5|0)*2) % 5 < 2 ? FL[((x/5|0) + (y/5|0)) % 4] : rnd() < .3 ? [60+n*20, 130+n*30, 50] : [96+n*20, 70+n*14, 46+n*10]);   // 꽃밭
  paint(11, (x, y, n) => x % 8 === 0 || y % 8 === 0 ? [46,48,54] : rnd() < .15 ? [58,60,66] : [72+n*6, 74+n*6, 80+n*6]);   // 천장 판
  paint(12, (x, y, n) => [238+n*16, 238+n*16, 238+n*16]);   // 옷감(색은 꼭짓점 색)
  const brick = (x, y, n, moss) => { const r = y>>2, o = x + (r&1)*4; if(y%4===3 || o%8===7) return [168+n*10, 160+n*10, 150+n*10]; if(moss && rnd() < (y/16)*.45) return [74+n*20, 112+n*20, 50]; return sc([150+n*18, 66+n*12, 50+n*10], .82 + hs(o>>3, r)*.3 + (y%4===0 ? .1 : 0)); };
  paint(13, (x, y, n) => brick(x, y, n)); paint(23, (x, y, n) => brick(x, y, n, 1));   // 벽돌 (이끼)
  paint(15, (x, y, n) => y===5 && (x>=3 && x<=6 || x>=9 && x<=12) ? [90,60,40] : (y===7 || y===8) && [4,5,10,11].includes(x) ? (y===7 && (x===5 || x===10) ? [250,250,250] : [25,25,35]) : y===12 && x>5 && x<10 ? [150,80,70] : y===10 && (x===3 || x===12) ? [255,196,186] : [238+n*8, 238+n*8, 238+n*8]);   // 얼굴
  paint(29, (x, y, n) => y < 11 ? sc([84,58,40], 1+n*.3) : [238,238,238]);   // 뒷머리
  paint(30, (x, y, n) => { const p = y>7 && y<14 && (x>1 && x<7 || x>8 && x<14), e = p && (y===8 || y===13 || x===2 || x===6 || x===9 || x===13); return sc([226+n*14, 226+n*14, 226+n*14], e ? .62 : p && y===10 ? .8 : x===7 || x===8 ? .72 : y<7 && (x===3 || x===12) ? .82 : 1); });   // 조끼 (주머니·지퍼)
  paint(31, (x, y, n) => sc([222+n*20, 222+n*20, 222+n*20], y===15 ? .62 : rnd() < .2 ? .8 : 1));   // 헬멧
  paint(32, (x, y, n) => sc([205+n*20, 205+n*20, 205+n*20], y>13 ? .5 : x%5===2 && y<8 ? .78 : 1));   // 가죽 (군화·장갑·허리띠)
  paint(33, (x, y, n) => sc([190+n*12, 192+n*12, 198+n*12], (x===0 || y===0 ? 1.25 : x===15 || y===15 ? .7 : 1)*((x===3 || x===12) && y===3 ? 1.3 : 1)));   // 금속
  paint(34, (x, y, n) => sc([200,140,90], .85 + .15*Math.sin(y*1.4 + Math.sin(x*.5)*2) + n*.1));   // 나뭇결
  paint(35, (x, y) => x===0 || y===0 || x===15 || y===15 ? [210,206,190] : [255,250,232]);   // 등 (빛나는 면)
  paint(41, (x, y, n) => x % 8 === 3 && (y===3 || y===12) ? [90,80,40] : sc([190+n*12, 160+n*10, 60+n*8], y<1 || y>14 ? .7 : 1));   // 천장 보
  paint(36, (x, y) => x < 1 || x > 14 || y < 3 || y > 12 || x === 7 || x === 8 ? [40,40,44] : y < 6 && x % 7 === 2 ? [255,255,255] : [150,220,250]);   // 고글 (테·렌즈)
  paint(43, () => [255,255,255]);   // 흰색 (하늘·구름·조각)
  const BL = [[2,8,-.25],[4,4,.1],[7,2,0],[9,5,.2],[12,3,.15],[14,8,-.1]];
  paint(25, (x, y, n) => BL.some(([b, t, k]) => y >= t && x === Math.round(b + (15-y)*k)) ? [60 + (15-y)*6 + n*20, 130 + (15-y)*5 + n*30, 46, 255] : [0,0,0,0]);   // 풀포기
  const flower = c => (x, y) => (x===7 || x===8) && y > 6 ? [60,130,50,255] : (y===11 && (x===5 || x===6)) || (y===10 && (x===9 || x===10)) ? [80,150,60,255] : x>4 && x<11 && y>1 && y<7 ? ((x===7 || x===8) && (y===4 || y===5) ? [250,210,60,255] : [...c, 255]) : [0,0,0,0];
  paint(26, flower([235,110,160])); paint(39, flower([245,245,250]));   // 꽃 두 가지
  paint(27, (x, y, n) => { const r = (x-7.5)**2 + (y-7.5)**2; return r < 4.5 ? [22,22,26,255] : r < 9 + n*6 ? [72,68,62,255] : [0,0,0,0]; });   // 총알 자국
  paint(28, (x, y) => [0, 0, 0, clamp((58 - (x-7.5)**2 - (y-7.5)**2)*5, 0, 100)]);   // 발밑 그림자
  // 간판 6개 (2칸 너비, 타일 48부터)
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x2 = cv.getContext('2d');
  x2.putImageData(new ImageData(new Uint8ClampedArray(d.buffer), 128, 128), 0, 0);
  [['창고 A','#2f5d8a'], ['창고 B','#2f5d8a'], ['적재 구역','#a87a22'], ['안전 제일','#2f7d4f'], ['빨강 기지','#a8392f'], ['파랑 기지','#2f5fa8']].forEach(([s, c], j) => {
    const x = (j % 4)*32, y = 96 + (j >> 2)*16;
    x2.fillStyle = '#e8e4da'; x2.fillRect(x, y, 32, 16); x2.fillStyle = c; x2.fillRect(x+1, y+1, 30, 14);
    x2.fillStyle = '#fff'; x2.font = 'bold 9px sans-serif'; x2.textAlign = 'center'; x2.textBaseline = 'middle'; x2.fillText(s, x+16, y+8.5, 28);
  });
  return cv;
}
if(gl){
  const VS = 'attribute vec3 p;attribute vec2 u;attribute vec3 c;uniform mat4 M;uniform vec4 L;varying vec2 vu;varying vec3 vc;varying float vd;varying float vl;void main(){gl_Position=M*vec4(p,1.);vu=u;vc=c;vd=gl_Position.w;vl=L.w*max(0.,1.-distance(p,L.xyz)/5.);}';
  const FS = 'precision mediump float;uniform sampler2D T;uniform vec3 F;uniform vec2 FD;varying vec2 vu;varying vec3 vc;varying float vd;varying float vl;void main(){vec4 t=texture2D(T,vu);if(t.a<.02)discard;vec3 k=t.rgb*(vc+vl*vec3(1.,.75,.4));gl_FragColor=vec4(mix(k,F,clamp((vd-FD.x)/(FD.y-FD.x),0.,.92)),t.a);}';
  const pr = gl.createProgram();
  for(const [ty, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]){ const s = gl.createShader(ty); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(pr, s); }
  ['p','u','c'].forEach((n, i) => gl.bindAttribLocation(pr, i, n));
  gl.linkProgram(pr); gl.useProgram(pr);
  uM = gl.getUniformLocation(pr, 'M'); uF = gl.getUniformLocation(pr, 'F'); uFD = gl.getUniformLocation(pr, 'FD'); uL = gl.getUniformLocation(pr, 'L');
  [0,1,2].forEach(i => gl.enableVertexAttribArray(i));
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, fpAtlas());
  for(const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  fpVbo = gl.createBuffer(); fpDyn = gl.createBuffer(); fpSkyB = gl.createBuffer();
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
}
function fpDrawBuf(buf, data, n){
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  if(data) gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 32, 12); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 32, 20);
  gl.drawArrays(gl.TRIANGLES, 0, n);
}
// 블록 군인: 헬멧·고글·얼굴·조끼·배낭·허리띠·마디 팔다리·장갑·군화. 총은 시선(pitch)대로 두 손으로, 칼은 휘두름
const FP_SKIN = [.93,.74,.58];
function fpChar(o, p, x, z, yaw, rt, L, far){   // far = 멀면 작은 장식 생략
  const f = p.flash ? .6 : p.prot && (rt/120|0) % 2 ? .35 : 0, mix = c => c.map(v => (v*(1-f) + f)*L), T = fpRGB(TEAM[p.team]);
  const col = mix(T), dk = mix(T.map(v => v*.5)), vest = mix(T.map(v => v*.62 + .08)), band = mix(T.map(v => v*.5 + .5)), skin = mix(FP_SKIN), pants = mix([.27,.28,.31]);
  const boot = mix([.24,.18,.13]), glove = mix([.36,.27,.2]), gun = mix([.26,.27,.29]), gdk = mix([.15,.15,.16]), wood = mix([.6,.4,.24]), lens = mix([1,1,1]);
  const dead = p.hp <= 0, air = dead ? 0 : p.air || 0, B = (mm, a, b, t, c) => fpBoxMesh(o, mm, a, b, t, c);
  let m = m4mul(m4T(x, p.dy || 0, z), m4Ry(-yaw));
  if(dead){ const a = Math.min(1, (150 - p.dead)/18)*1.5, sink = Math.max(0, (40 - p.dead)/40)*.4; m = m4mul(m, m4mul(m4T(0, .16*Math.sin(a) - sink, 0), m4Rz(a))); }
  else if(p.flash) m = m4mul(m, m4Rz(-p.flash*.016));   // 맞으면 뒤로 휘청
  const sw = dead ? 0 : Math.sin(p.rwk*3.2)*.6*p.amp;
  for(const s of [-1, 1]){   // 다리: 허벅지 → 정강이(무릎 굽힘) → 군화
    const th = m4mul(m, m4mul(m4T(0, .82, s*.11), m4Rz(sw*s + air*(s > 0 ? .8 : .25))));
    B(th, [-.1,-.42,-.1], [.1,0,.1], 12, pants);
    const sh = m4mul(th, m4mul(m4T(0, -.4, 0), m4Rz(-Math.max(0, -sw*s)*1.1 - air*1.1)));
    B(sh, [-.09,-.4,-.09], [.09,0,.09], 12, pants); if(!far) B(sh, [-.11,-.43,-.105], [.17,-.3,.105], 32, boot);
  }
  B(m, [-.16,.78,-.23], [.16,.88,.23], 32, boot);   // 허리띠
  B(m, [-.14,.86,-.21], [.14,1.42,.21], 12, col);
  B(m, [-.18,.94,-.235], [.18,1.37,.235], [30,30,12,12,30,30], vest);
  if(!far) B(m, [-.33,.98,-.17], [-.18,1.34,.17], 32, mix([.36,.38,.25]));   // 배낭
  B(m, [-.16,1.42,-.16], [.16,1.74,.16], [15,29,12,12,12,12], skin);
  B(m, [-.19,1.66,-.19], [.19,1.87,.19], 31, dk); B(m, [.12,1.66,-.19], [.27,1.7,.19], 31, dk);   // 헬멧·챙
  if(!far) B(m, [.19,1.72,-.16], [.215,1.8,.16], 36, lens);   // 고글
  const A = m4mul(m, m4mul(m4T(0, 1.34, 0), m4Rz(dead ? 0 : (p.pitch || 0)*.85)));   // 가슴 기준, 시선 따라 위아래
  const lerp = (a, b, k) => a.map((v, j) => v + (b[j] - v)*k);
  const arm = (mm, sh, el, hd) => { fpLimb(o, mm, sh, el, .068, 12, col); fpLimb(o, mm, el, hd, .062, 12, col); if(!far) B(m4mul(mm, m4T(...hd)), [-.06,-.06,-.06], [.06,.06,.06], 32, glove); };
  if(p.wpn === 0){
    const r = (p.mf || 0)/3, G2 = m4mul(A, m4mul(m4T(-.06*r, 0, 0), m4Rz(.12*r)));   // 쏘면 뒤로 튐
    B(G2, [-.2,-.19,.035], [.02,-.07,.105], 34, wood); B(G2, [.02,-.17,.03], [.44,-.06,.11], 33, gun);
    if(!far){ B(G2, [.1,-.3,.045], [.17,-.16,.095], 12, gdk); B(G2, [.24,-.33,.045], [.32,-.16,.095], 33, gun); }
    B(G2, [.44,-.15,.04], [.66,-.07,.1], 33, gdk); B(G2, [.52,-.155,.035], [.56,-.065,.105], 12, band); B(G2, [.66,-.125,.055], [.88,-.095,.085], 12, gdk);
    if(p.mf) B(G2, [.88,-.17,.02], [1.04,-.05,.12], 43, [3, 2.6, 1.4]);
    arm(G2, [0,.02,.28], [.08,-.24,.28], [.14,-.2,.07]); arm(G2, [0,.02,-.28], [.26,-.22,-.2], [.54,-.14,.07]);
  } else {
    const ph = p.sw > 0 ? Math.sin(p.sw/14*Math.PI) : 0, st = p.sw < 0 ? Math.sin(-p.sw/14*Math.PI) : 0, hd = [.32 + .28*st + .1*ph, -.18 + .14*ph, .2 - .5*ph];
    arm(A, [0,.02,.28], [.08,-.24,.3], hd); arm(A, [0,.02,-.28], [sw*.18,-.26,-.31], [sw*.34,-.5,-.29]);
    const K = m4mul(A, m4mul(m4T(...hd), m4Ry(-ph*.6)));
    B(K, [-.05,-.025,-.022], [.07,.025,.022], 32, mix([.3,.22,.15])); B(K, [.07,-.04,-.03], [.085,.045,.03], 12, gdk); B(K, [.085,-.012,-.007], [.36,.032,.007], 33, mix([.86,.89,.93]));
  }
}
// 1인칭 손에 든 총·칼 (카메라 좌표: x 오른쪽, y 위, -z 앞). L = 주변 밝기
function fpViewModel(o, me, L){
  const team = fpRGB(TEAM[me.team]).map(v => v*L), lt = c => c.map(v => v*L), bob = fx.amp, bx = Math.sin(fx.wk*3.2)*.014*bob + fx.swx, by = -Math.abs(Math.cos(fx.wk*3.2))*.014*bob + fx.swy - fx.land*.05;
  let m = m4mul(m4T(bx, by, fx.kick*.5), m4Rx(fx.kick*1.6));
  const B = (a, b, c, t = 12) => fpBoxMesh(o, m, a, b, t, c), glove = lt([.4,.3,.22]), arm = (a, b) => fpLimb(o, m, a, b, .055, 12, team);
  if(me.wpn === 0){
    if(fx.rl > 0){ const r = Math.sin(Math.PI*fx.rl/110); m = m4mul(m, m4mul(m4T(0, -.1*r, 0), m4Rx(-.7*r))); }
    const metal = lt([.3,.31,.33]), dk = lt([.13,.13,.14]);
    B([.135,-.245,-.6], [.205,-.165,-.24], metal, 33); B([.155,-.165,-.56], [.185,-.153,-.28], dk);   // 몸통·레일
    B([.162,-.153,-.34], [.178,-.136,-.31], dk); B([.167,-.153,-.86], [.173,-.134,-.845], dk);   // 가늠자·가늠쇠
    B([.14,-.235,-.86], [.2,-.17,-.6], lt([.21,.22,.23]), 33); B([.137,-.239,-.77], [.203,-.166,-.72], team);   // 총열 덮개·팀 테이프
    B([.157,-.212,-1.0], [.183,-.188,-.86], dk); B([.153,-.216,-1.04], [.187,-.184,-1.0], lt([.08,.08,.09]));   // 총열·소염기
    B([.15,-.38,-.53], [.19,-.245,-.45], lt([.25,.24,.22]), 33); B([.15,-.33,-.31], [.19,-.245,-.25], dk);   // 탄창·손잡이
    B([.145,-.265,-.24], [.195,-.17,-.04], lt([.62,.42,.25]), 34);   // 개머리
    B([.11,-.27,-.76], [.23,-.19,-.66], glove, 32); arm([.17,-.27,-.7], [-.02,-.5,-.38]);   // 왼손
    B([.125,-.31,-.33], [.215,-.23,-.23], glove, 32); arm([.17,-.3,-.27], [.3,-.5,-.04]);   // 오른손
    if(fx.mf > 0){ B([.12,-.25,-1.2], [.22,-.15,-1.04], [3, 2.5, 1.2], 43); B([.165,-.29,-1.16], [.175,-.11,-1.08], [3, 2.6, 1.4], 43); }
  } else {
    const s = fx.sw/14, a = Math.sin(Math.PI*Math.abs(s));
    if(s > 0) m = m4mul(m, m4mul(m4T(-.22*a, .05*a, 0), m4Rz(1.1*a)));
    if(s < 0) m = m4mul(m, m4T(-.05*a, 0, -.32*a));
    B([.168,-.19,-.76], [.182,-.13,-.45], lt([.86,.89,.93]), 33); B([.155,-.215,-.45], [.195,-.105,-.425], lt([.16,.16,.17]), 33);   // 날·코등이
    B([.16,-.2,-.425], [.19,-.14,-.27], lt([.3,.22,.15]), 32); B([.158,-.202,-.37], [.192,-.138,-.35], team);   // 손잡이 감개·팀 띠
    B([.15,-.235,-.4], [.205,-.155,-.32], glove, 32); arm([.18,-.2,-.34], [.3,-.5,-.04]);
  }
}
// 맞은 곳 효과: 작은 블록 조각 튀기기
function fpBurst(x, y, z, n, cols, s, sp, life){
  for(let i=0; i<n; i++){ const a = Math.random()*7, u = .3 + Math.random(); fx.pt.push({x, y, z, vx:Math.cos(a)*sp*u, vy:sp*(.4 + Math.random()*.8), vz:Math.sin(a)*sp*u, t:life*(.6 + Math.random()*.4), c:cols[i % cols.length], s}); }
  if(fx.pt.length > 160) fx.pt.splice(0, fx.pt.length - 160);
}
function fpImpact(x, y, z){   // 총알이 벽·바닥에 닿은 곳: 자국 + 먼지
  const v = [x, y, z];
  for(let k=0; k<3; k++){
    const r = Math.round(v[k]); if(Math.abs(v[k] - r) > .06) continue;
    const a = v.map(Math.floor), b = a.slice(); a[k] = r - 1; b[k] = r;
    const sa = fpSolid(G.M, ...a), sb = fpSolid(G.M, ...b); if(sa === sb) continue;
    const s = sa ? 1 : -1, p = v.slice(); p[k] = r;
    fx.dc.push({p, k, s}); if(fx.dc.length > 40) fx.dc.shift();
    p[k] += s*.05; fpBurst(...p, 5, [[.55,.53,.5], [.72,.7,.66], [1,.86,.45]], .03, 1.6, .45);
    return;
  }
}

function fpDraw(a){
  const [W, H] = fitRect(fpHud, fpH), X = fpH;
  X.clearRect(0, 0, W, H);
  if(!gl){ fpHudText(W/2, H/2, 'WebGL을 쓸 수 없는 브라우저예요. 크롬·엣지 최신판으로 열어 주세요.', 16, '#fff'); return; }
  const q = Math.min(devicePixelRatio || 1, 1.25), cw = Math.round(fpCv.clientWidth*q), ch = Math.round(fpCv.clientHeight*q);
  if(fpCv.width !== cw || fpCv.height !== ch){ fpCv.width = cw; fpCv.height = ch; }
  gl.viewport(0, 0, cw, ch);
  if(!G){ gl.clearColor(.06,.07,.09,1); gl.clear(gl.COLOR_BUFFER_BIT); fpHudText(W/2, H/2, '방장이 경기를 여는 중…', 20, '#fff'); return; }
  const M = G.M, rt = performance.now(), guest = online && !online.host, dt = fpPrev ? Math.min(.1, (rt - fpPrev)/1000) : .016; fpPrev = rt;
  if(fpMeshOf !== M){
    fpMeshOf = M; const d = fpMesh(M), s = M.roof ? new Float32Array(0) : fpSkyMesh(); fpMeshN = d.length/8; fpSkyN = s.length/8;
    gl.bindBuffer(gl.ARRAY_BUFFER, fpVbo); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    if(fpSkyN){ gl.bindBuffer(gl.ARRAY_BUFFER, fpSkyB); gl.bufferData(gl.ARRAY_BUFFER, s, gl.STATIC_DRAW); }
  }
  if(!M.roof && (fx.wt += dt) > .08){ fx.wt = 0; gl.texSubImage2D(gl.TEXTURE_2D, 0, 16, 0, 16, 16, gl.RGBA, gl.UNSIGNED_BYTE, fpWaterTile(rt/1000)); }   // 물결
  // 그릴 위치: 방장은 스텝 사이 보간, 손님은 받은 상태 쪽으로 부드럽게
  const me = G.P[fpMeI], sm = 1 - Math.exp(-dt*14);
  for(const p of G.P){
    if(guest && p.i !== fpMeI && p.rx !== undefined){ p.rx += (p.sx - p.rx)*sm; p.rz += (p.sz - p.rz)*sm; p.ryaw += fpAng(p.syaw - p.ryaw)*sm; p.ry += (p.sy - p.ry)*sm; p.dx = p.rx; p.dz = p.rz; p.dyaw = p.ryaw; p.dy = p.ry; }
    else { p.dx = p.ox + (p.x - p.ox)*a; p.dz = p.oz + (p.z - p.oz)*a; p.dy = (p.oy || 0) + ((p.y || 0) - (p.oy || 0))*a; p.dyaw = p.yaw; }
    const mv = p.lx === undefined ? 0 : Math.hypot(p.dx - p.lx, p.dz - p.lz); p.lx = p.dx; p.lz = p.dz;
    p.rwk = (p.rwk || 0) + mv; p.amp = (p.amp || 0) + ((mv > dt*.8 ? 1 : 0) - (p.amp || 0))*sm;
    p.air = (p.air || 0) + ((Math.abs(p.dy - (p.ldy ?? p.dy)) > dt*.3 ? 1 : 0) - (p.air || 0))*sm; p.ldy = p.dy;   // 공중 자세
  }
  fx.wk = me.rwk; fx.amp = me.amp;
  // 내 총 효과: 탄이 줄면 반동·불꽃, 칼 휘두름 시작
  if(me.ammo < fx.ammo && me.wpn === 0){ fx.kick = Math.min(.09, fx.kick + .022); fx.mf = 2; }
  fx.ammo = me.ammo;
  if(me.reload && fx.rl <= 0 && !fx.rlOn){ fx.rl = 110; fx.rlOn = 1; } if(!me.reload) fx.rlOn = 0;
  if(me.sw && Math.sign(me.sw) !== fx.swd && !fx.sw) fx.sw = 14*Math.sign(me.sw);
  fx.swd = Math.sign(me.sw);
  const k60 = dt*60, ks = 1 - Math.exp(-dt*10);
  fx.kick *= Math.pow(.86, k60); fx.mf = Math.max(0, fx.mf - k60); fx.rl = Math.max(0, fx.rl - k60); fx.sw = fx.sw > 0 ? Math.max(0, fx.sw - k60) : Math.min(0, fx.sw + k60);
  // 손 흔들림: 시선 돌리면 총이 살짝 늦게 따라옴, 착지하면 출렁
  const dyw = fpAng(fpYaw - (fx.lyaw ?? fpYaw)), dpt = fpPitch - (fx.lpit ?? fpPitch), vy = (me.dy - (fx.ldy ?? me.dy))/dt; fx.lyaw = fpYaw; fx.lpit = fpPitch; fx.ldy = me.dy;
  fx.swx += (clamp(-dyw*.8, -.05, .05) - fx.swx)*ks; fx.swy += (clamp(-dpt*.8, -.04, .04) - fx.swy)*ks;
  if(fx.pvy < -2 && vy > -.5) fx.land = 1; fx.pvy = vy; fx.land *= Math.pow(.88, k60);
  // 카메라 (죽으면 바닥으로)
  const dead = me.hp <= 0, eyeY = (me.dy || 0) + (dead ? 1.6 - Math.min(1, (150 - me.dead)/25)*1.2 : 1.6 - fx.land*.06), yaw = fpYaw, pit = fpPitch + fx.kick*.6;
  const f = [Math.cos(pit)*Math.cos(yaw), Math.sin(pit), Math.cos(pit)*Math.sin(yaw)], P = m4P(1.2, cw/ch, .05, 90), VP = m4mul(P, m4Look([me.dx, eyeY, me.dz], f));
  const fog = M.roof ? [.08,.085,.1] : [.74,.86,.97];
  gl.clearColor(...fog, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.uniform3fv(uF, fog); gl.uniform4f(uL, 0, 0, 0, 0);
  if(fpSkyN){ gl.depthMask(false); gl.uniform2f(uFD, 1e4, 2e4); gl.uniformMatrix4fv(uM, false, m4mul(VP, m4T(me.dx, eyeY, me.dz))); fpDrawBuf(fpSkyB, null, fpSkyN); gl.depthMask(true); }
  // 총구 불빛: 내 총 또는 쏘고 있는 다른 사람 하나
  let lt = null;
  if(fx.mf > 0 && me.wpn === 0 && !dead) lt = [me.dx + f[0], eyeY - .2 + f[1], me.dz + f[2], 1];
  else for(const p of G.P) if(p.mf && p.wpn === 0 && p.hp > 0 && p.i !== fpMeI){ lt = [p.dx + Math.cos(p.dyaw)*.9, p.dy + 1.25, p.dz + Math.sin(p.dyaw)*.9, .8]; break; }
  if(lt) gl.uniform4f(uL, ...lt);
  gl.uniformMatrix4fv(uM, false, VP); gl.uniform2f(uFD, M.roof ? 8 : 20, M.roof ? 36 : 75);
  fpDrawBuf(fpVbo, null, fpMeshN);
  const o = fpDynO, sh = [], lamp = (x, z) => M.roof ? .55 + fpLamp(M, x, 1.3, z)*.8 : 1; o.n = 0;
  for(const p of G.P) if(p.i !== fpMeI && !(p.hp <= 0 && p.dead < 2)){
    const ex = p.dx - me.dx, ez = p.dz - me.dz, dd = Math.hypot(ex, ez);
    if(dd > 1.5 && (ex*Math.cos(yaw) + ez*Math.sin(yaw))/dd < .35) continue;   // 화면 밖(옆·뒤)은 안 그림
    fpChar(o, p, p.dx, p.dz, p.dyaw, rt, lamp(p.dx, p.dz), dd > 14);
    if(p.hp > 0){ const g = fpGround(M, {x:p.dx, z:p.dz, y:p.dy}) + .015, r = .4; sh.push([[p.dx-r,g,p.dz-r],[p.dx+r,g,p.dz-r],[p.dx+r,g,p.dz+r],[p.dx-r,g,p.dz+r]]); }
  }
  // 분수 물방울
  if(M.fount) for(const [x, y, z] of M.fount) if(Math.random() < .5){ const a = Math.random()*7; fx.pt.push({x, y, z, vx:Math.cos(a)*.7, vy:1.4 + Math.random(), vz:Math.sin(a)*.7, t:.9, c:[.6,.8,1], s:.035}); }
  for(const q of fx.pt){
    q.vy -= 9.8*dt; const nx = q.x + q.vx*dt, ny = q.y + q.vy*dt, nz = q.z + q.vz*dt;
    if(fpSolid(M, Math.floor(nx), Math.floor(ny), Math.floor(nz))){ q.vy *= -.35; q.vx *= .5; q.vz *= .5; } else { q.x = nx; q.y = ny; q.z = nz; }
    q.t -= dt; const s = q.s*Math.min(1, q.t*4); fpBoxMesh(o, m4T(q.x, q.y, q.z), [-s,-s,-s], [s,s,s], 43, q.c);
  }
  fx.pt = fx.pt.filter(q => q.t > 0);
  for(const d of fx.dc){ const k = d.k, u = (k+1) % 3, w = (k+2) % 3; fpQuad(o, [[-1,1],[1,1],[1,-1],[-1,-1]].map(([a, b]) => { const v = d.p.slice(); v[k] += d.s*.012; v[u] += a*.08; v[w] += b*.08; return v; }), 27, 1, 1, 1); }
  for(const P of sh) fpQuad(o, P, 28, 1, 1, 1);   // 반투명 그림자는 맨 끝에
  if(o.n) fpDrawBuf(fpDyn, o.a.subarray(0, o.n), o.n/8);
  if(!dead){
    gl.clear(gl.DEPTH_BUFFER_BIT); gl.uniformMatrix4fv(uM, false, P); gl.uniform4f(uL, .17, -.2, -1.1, fx.mf > 0 ? 1.4 : 0);
    const v = fpVmO; v.n = 0; fpViewModel(v, me, lamp(me.dx, me.dz)); fpDrawBuf(fpDyn, v.a.subarray(0, v.n), v.n/8);
  }
  fpDrawHud(W, H, VP, me, dt);
}
function fpHudText(x, y, s, size, col, align = 'center'){
  const X = fpH; X.font = `600 ${size}px Jua, system-ui, sans-serif`; X.textAlign = align; X.textBaseline = 'middle';
  X.lineWidth = 3; X.strokeStyle = 'rgba(0,0,0,.6)'; X.strokeText(s, x, y); X.fillStyle = col; X.fillText(s, x, y);
}
function fpDrawHud(W, H, VP, me, dt){
  const X = fpH, cx = W/2, cy = H/2, k60 = dt*60, red = TEAM[1], blue = TEAM[2], S = Math.max(.75, W/1000);
  const scr = (x, y, z) => { const v = m4Pt(VP, x, y, z); return v[3] < .1 ? null : [(v[0]/v[3]*.5 + .5)*W, (.5 - v[1]/v[3]*.5)*H]; };
  // 총알 자국 선
  X.lineWidth = 1.5;
  for(const t of fx.tr){
    const p = G.P[t.i], a = t.i === fpMeI ? [cx + 60*S, H*.86] : scr(p.dx + Math.cos(p.dyaw)*.8, p.dy + 1.18, p.dz + Math.sin(p.dyaw)*.8), b = scr(t.x, t.y, t.z);
    if(a && b){ X.strokeStyle = `rgba(255,230,140,${t.t/6})`; X.beginPath(); X.moveTo(...a); X.lineTo(...b); X.stroke(); }
    t.t -= k60;
  }
  fx.tr = fx.tr.filter(t => t.t > 0);
  // 같은 팀 머리 위 표시
  for(const p of G.P) if(p.i !== fpMeI && p.team === me.team && p.hp > 0){ const s = scr(p.dx, p.dy + 2.15, p.dz); if(s){ X.fillStyle = TEAM[p.team]; X.beginPath(); X.moveTo(s[0]-6, s[1]-8); X.lineTo(s[0]+6, s[1]-8); X.lineTo(s[0], s[1]); X.fill(); } }
  // 피격: 붉은 테두리 + 맞은 방향
  if(fx.hurt > 0){ const g = X.createRadialGradient(cx, cy, Math.min(W, H)*.3, cx, cy, Math.max(W, H)*.7); g.addColorStop(0, 'rgba(200,0,0,0)'); g.addColorStop(1, `rgba(200,0,0,${fx.hurt*.45})`); X.fillStyle = g; X.fillRect(0, 0, W, H); fx.hurt = Math.max(0, fx.hurt - dt*2); }
  for(const d of fx.dmg){
    const r = fpAng(Math.atan2(d.z - me.dz, d.x - me.dx) - fpYaw) - Math.PI/2;
    X.strokeStyle = `rgba(255,60,40,${Math.min(1, d.t/30)})`; X.lineWidth = 6*S; X.beginPath(); X.arc(cx, cy, 90*S, r - .3, r + .3); X.stroke();
    d.t -= k60;
  }
  fx.dmg = fx.dmg.filter(d => d.t > 0);
  if(me.hp > 0){
    // 조준선 (움직이거나 쏘면 벌어짐)
    X.strokeStyle = '#fff'; X.lineWidth = 2; X.lineCap = 'square';
    if(me.wpn === 0){ const g = (6 + me.amp*7 + fx.kick*120)*S, l = 7*S; X.beginPath(); for(const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]){ X.moveTo(cx + dx*g, cy + dy*g); X.lineTo(cx + dx*(g+l), cy + dy*(g+l)); } X.stroke(); }
    else { X.beginPath(); X.arc(cx, cy, 3*S, 0, 7); X.stroke(); }
    if(fx.mf > 0){ X.fillStyle = 'rgba(255,220,120,.18)'; X.fillRect(0, 0, W, H); }
  }
  if(fx.hm > 0){ X.strokeStyle = fx.hk > 0 ? '#ff4a3a' : '#fff'; X.lineWidth = 2.5; const a = 6*S, b = 13*S; X.beginPath(); for(const [dx, dy] of [[1,1],[1,-1],[-1,1],[-1,-1]]){ X.moveTo(cx + dx*a, cy + dy*a); X.lineTo(cx + dx*b, cy + dy*b); } X.stroke(); fx.hm -= k60; fx.hk -= k60; }
  if(fx.km){ fpHudText(cx, H*.66, (fx.km.hd ? (fx.km.w ? '등 찌르기! ' : '헤드샷! ') : '처치! ') + fx.km.n, 22*S, fx.km.hd ? '#ffd34a' : '#fff'); if((fx.km.t -= k60) <= 0) fx.km = null; }
  // 위: 점수·시간
  const tm = Math.max(0, Math.ceil(G.time/60)), pad = 14*S;
  X.fillStyle = 'rgba(10,12,15,.6)'; X.fillRect(cx - 120*S, 8*S, 240*S, 40*S);
  fpHudText(cx - 70*S, 28*S, G.score[1], 26*S, red); fpHudText(cx + 70*S, 28*S, G.score[2], 26*S, blue);
  fpHudText(cx, 22*S, `${tm/60|0}:${String(tm%60).padStart(2, '0')}`, 18*S, '#fff'); fpHudText(cx, 40*S, `목표 ${G.target}`, 11*S, '#bbb');
  // 오른쪽 위: 킬 로그
  fx.feed.forEach((e, j) => {
    const y = (22 + j*24)*S, kp = G.P[e.k], vp = G.P[e.v], t = `${fpName(e.k)}   총·헤드   ${fpName(e.v)}`;   // 폭 재기용
    X.font = `600 ${14*S}px Jua, sans-serif`; const w = X.measureText(t).width + 16;
    X.fillStyle = e.k === fpMeI || e.v === fpMeI ? 'rgba(212,162,76,.45)' : 'rgba(10,12,15,.55)'; X.fillRect(W - pad - w, y - 11*S, w, 22*S);
    fpHudText(W - pad - w + 8, y, fpName(e.k), 14*S, TEAM[kp.team], 'left'); fpHudText(W - pad - 8, y, fpName(e.v), 14*S, TEAM[vp.team], 'right');
    fpHudText(W - pad - w/2, y, (e.w ? '칼' : '총') + (e.hd ? (e.w ? '·등' : '·헤드') : ''), 11*S, '#ddd');
    e.t -= k60;
  });
  fx.feed = fx.feed.filter(e => e.t > 0);
  // 왼쪽 위: 작은 지도 (나·같은 팀만)
  const M = G.M, ms = Math.min(5*S, 150*S/M.W);
  if(!M.mini){ const c = document.createElement('canvas'); c.width = M.W; c.height = M.D; const x2 = c.getContext('2d'); for(let i=0; i<M.W*M.D; i++){ x2.fillStyle = M.blk[i] ? (M.h[i] ? (M.h[i] > 1 ? '#8b8f96' : '#6a6e75') : '#3d6fb0') : M.sp[1].includes(i) ? '#5a2a28' : M.sp[2].includes(i) ? '#263a5a' : '#2b2f35'; x2.fillRect(i % M.W, i / M.W | 0, 1, 1); } M.mini = c; }
  X.globalAlpha = .8; X.imageSmoothingEnabled = false; X.drawImage(M.mini, pad, pad, M.W*ms, M.D*ms); X.globalAlpha = 1;
  for(const p of G.P) if(p.team === me.team && p.hp > 0){ X.fillStyle = p.i === fpMeI ? '#fff' : TEAM[p.team]; X.beginPath(); X.arc(pad + p.dx*ms, pad + p.dz*ms, (p.i === fpMeI ? 3 : 2.4)*S, 0, 7); X.fill(); }
  X.strokeStyle = '#fff'; X.lineWidth = 1.5; X.beginPath(); X.moveTo(pad + me.dx*ms, pad + me.dz*ms); X.lineTo(pad + (me.dx + Math.cos(fpYaw)*2.2)*ms, pad + (me.dz + Math.sin(fpYaw)*2.2)*ms); X.stroke();
  // 아래: 체력·탄약
  X.fillStyle = 'rgba(10,12,15,.6)'; X.fillRect(pad, H - 50*S, 170*S, 38*S); X.fillRect(W - pad - 150*S, H - 50*S, 150*S, 38*S);
  X.fillStyle = me.hp > 30 ? '#6fd36a' : '#ff5040'; X.fillRect(pad + 58*S, H - 36*S, 104*S*me.hp/100, 10*S);
  fpHudText(pad + 30*S, H - 31*S, Math.ceil(me.hp), 24*S, '#fff');
  fpHudText(W - pad - 75*S, H - 31*S, me.wpn ? '칼' + (G.mode ? ' · 칼전' : '') : me.reload ? '재장전…' : `${me.ammo} / 30`, (me.wpn || me.reload ? 18 : 24)*S, me.wpn === 0 && me.ammo < 8 && !me.reload ? '#ff8a5a' : '#fff');
  if(me.prot && me.hp > 0) fpHudText(cx, H - 70*S, '부활 보호 중', 14*S, '#9fe0ff');
  if(me.hp <= 0) { X.fillStyle = 'rgba(0,0,0,.35)'; X.fillRect(0, 0, W, H); fpHudText(cx, cy - 20*S, '처치당했어요', 28*S, '#fff'); fpHudText(cx, cy + 14*S, `${Math.ceil(me.dead/60)}초 뒤 부활`, 16*S, '#ddd'); }
  const locked = document.pointerLockElement === fpHud;
  if(!locked && !G.over){ if(!online){ X.fillStyle = 'rgba(0,0,0,.3)'; X.fillRect(0, 0, W, H); } fpHudText(cx, cy + 46*S, online ? '클릭하면 마우스로 조준 (Esc 풀기)' : '클릭하면 시작 · 마우스로 조준 (Esc 일시정지)', 17*S, '#ffe9a8'); }
  if(keys.has('Tab') || G.over) fpBoard(W, H, S, me);
}
function fpBoard(W, H, S, me){   // 점수판 (Tab · 경기 끝)
  const X = fpH, w = 460*S, rows = G.cfg.size + Math.max(0, ...[1,2].map(t => G.P.filter(p => p.team === t).length - G.cfg.size)), h = (110 + rows*26)*S, x0 = (W - w)/2, y0 = (H - h)/2;
  X.fillStyle = 'rgba(12,14,18,.86)'; X.fillRect(x0, y0, w, h);
  if(G.over) fpHudText(W/2, y0 + 26*S, G.over === 3 ? '무승부' : G.over === me.team ? '승리!' : '패배…', 28*S, G.over === 3 ? '#fff' : TEAM[G.over]);
  else fpHudText(W/2, y0 + 26*S, '점수판', 20*S, '#fff');
  [1, 2].forEach((t, j) => {
    const x = x0 + (j ? w/2 : 0) + 18*S, ps = G.P.filter(p => p.team === t).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    fpHudText(x, y0 + 60*S, `${tName(t)} ${G.score[t]}`, 17*S, TEAM[t], 'left'); fpHudText(x + w/2 - 40*S, y0 + 60*S, '킬 / 데스', 11*S, '#aaa', 'right');
    ps.forEach((p, r) => {
      const y = y0 + (88 + r*26)*S;
      fpHudText(x, y, fpName(p.i), 15*S, p.i === fpMeI ? '#ffd34a' : '#eee', 'left'); fpHudText(x + w/2 - 40*S, y, `${p.kills} / ${p.deaths}`, 15*S, '#eee', 'right');
    });
  });
  if(G.over) fpHudText(W/2, y0 + h - 14*S, '곧 다음 경기', 12*S, '#aaa');
}
addEventListener('resize', () => { if(!$('#view-fps').hidden) fpDraw(0); });
fpNew();
})();
