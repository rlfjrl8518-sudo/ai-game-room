/* ================= 붕붕 카트 ================= */
// 3인칭 카트 레이싱. 화면은 three.js(고정 버전 CDN, 이 게임만 예외), 물리·AI·판정은 직접 짠 60Hz 고정 스텝
// 좌표: 1 = 1m, 바닥 x·z, y 위. 트랙 = 닫힌 스플라인을 약 2m 간격 샘플로 나눔. 오른쪽 = (-tz, tx)
// 온라인: 방장이 모든 카트(사람+AI) 시뮬을 돌려 상태를 뿌리고, 손님은 입력만 보내며 내 카트는 미리 움직여 봄 (메시지 접두사 kt)
(() => {

// ---------- 시뮬레이션 (DOM 없음 · node 자체 점검에서 이 블록만 떼어 돌림) ----------
const KT_DT = 1/60, KT_V = 30;
const ktAng = a => Math.atan2(Math.sin(a), Math.cos(a)), ktCl = (v, a, b) => v < a ? a : v > b ? b : v;
// 트랙: pts 조종점 [x, z], hw 도로 반폭, run 갓길 폭(그 바깥은 벽), jump 점프대 위치(바퀴 비율), boxes 아이템 상자 줄 위치
const KT_TRACKS = [
  {name:'꽃길 서킷', laps:3, hw:9, run:8, theme:0, jump:[], boxes:[.18, .5, .78],
    pts:[[0,0],[60,-5],[110,0],[150,20],[165,60],[150,100],[110,115],[80,100],[55,110],[20,120],[-20,110],[-45,80],[-50,40],[-35,10]]},
  {name:'눈꽃 고개', laps:3, hw:7.5, run:6, theme:1, jump:[.07], boxes:[.2, .46, .74],
    pts:[[0,0],[70,0],[110,-15],[140,10],[135,50],[100,60],[70,50],[50,70],[60,105],[100,115],[130,140],[100,170],[40,165],[0,140],[-25,100],[-30,50],[-20,15]]},
  {name:'달빛 항구', laps:2, hw:7, run:3.5, theme:2, jump:[.47], boxes:[.12, .4, .66, .88],
    pts:[[0,0],[80,0],[120,10],[130,40],[110,60],[70,55],[50,75],[70,100],[120,105],[150,130],[140,170],[100,180],[60,165],[30,180],[-10,175],[-40,150],[-35,110],[-60,80],[-55,40],[-30,15]]}
];
function ktBuild(def){
  const P = def.pts, n = P.length, D = [];
  for(let i=0; i<n; i++){   // Catmull-Rom으로 촘촘히
    const a = P[(i+n-1)%n], b = P[i], c = P[(i+1)%n], d = P[(i+2)%n];
    for(let s=0; s<24; s++){ const t = s/24, cr = k => .5*(2*b[k] + (c[k]-a[k])*t + (2*a[k]-5*b[k]+4*c[k]-d[k])*t*t + (3*b[k]-a[k]-3*c[k]+d[k])*t*t*t); D.push([cr(0), cr(1)]); }
  }
  const cum = [0]; for(let i=0; i<D.length; i++){ const a = D[i], b = D[(i+1)%D.length]; cum.push(cum[i] + Math.hypot(b[0]-a[0], b[1]-a[1])); }
  const len = cum[D.length], N = Math.round(len/2), F = () => new Float32Array(N);
  const T = {def, name:def.name, N, len, seg:len/N, hw:def.hw, run:def.run, x:F(), z:F(), tx:F(), tz:F(), h:F(), k:F(), line:F(), box:[], ramps:[]};
  for(let i=0, j=0; i<N; i++){   // 같은 간격으로 다시 뽑기
    const s = i*T.seg; while(cum[j+1] < s) j++;
    const a = D[j], b = D[(j+1)%D.length], u = (s-cum[j])/(cum[j+1]-cum[j] || 1);
    T.x[i] = a[0] + (b[0]-a[0])*u; T.z[i] = a[1] + (b[1]-a[1])*u;
  }
  for(let i=0; i<N; i++){ const a = (i+N-1)%N, b = (i+1)%N, dx = T.x[b]-T.x[a], dz = T.z[b]-T.z[a], l = Math.hypot(dx, dz); T.tx[i] = dx/l; T.tz[i] = dz/l; }
  for(let i=0; i<N; i++){ const b = (i+1)%N; T.k[i] = ktAng(Math.atan2(T.tz[b], T.tx[b]) - Math.atan2(T.tz[i], T.tx[i]))/T.seg; }
  // 레이싱 라인: 곡선 안쪽으로 (조금 앞을 보고)
  for(let i=0; i<N; i++){ let s = 0; for(let d=-6; d<=10; d++) s += T.k[(i+d+N)%N]; T.line[i] = ktCl(s/17*45, -1, 1)*T.hw*.6; }
  for(const f of def.jump){ const i0 = Math.round(f*N); for(let d=0; d<=7; d++) T.h[(i0+d)%N] = 1.9*d/7; T.ramps.push(i0); }
  for(const f of def.boxes){ const i = Math.round(f*N); for(const q of [-.6, -.2, .2, .6]){ const lat = q*T.hw; T.box.push({si:i, lat, x:T.x[i] - T.tz[i]*lat, z:T.z[i] + T.tx[i]*lat, y:T.h[i]}); } }
  return T;
}
const KT_T = KT_TRACKS.map(ktBuild);
// AI 난이도: pw 최고속 비율, rb 뒤처질 때 최대 고무줄, dr 드리프트 시작할 앞 곡률(0 = 안 함), err 줄 흔들림, it 아이템 쓰는 간격, sb 출발 부스터 확률
const KT_LV = [{pw:.84, rb:1.05, dr:0, err:.45, it:200, sb:.15}, {pw:.93, rb:1.08, dr:.95, err:.2, it:90, sb:.45}, {pw:1, rb:1.1, dr:.65, err:.05, it:30, sb:.9}];
// 아이템: 1 부스터 · 2 물풍선 · 3 꿀벌 미사일 · 4 방패. 1등·꼴등 확률 (사이 등수는 섞음)
const KT_W = [[20, 50, 0, 30], [46, 6, 38, 10]];

// cfg = {tr, laps(0 = 트랙 기본), lvl}, roster = 카트마다 seat (-1 = AI). AI가 앞줄, 사람은 뒷줄에서 출발
function ktNewRace(cfg, roster){
  const T = KT_T[cfg.tr] || KT_T[0], G = {cfg, T, laps:cfg.laps || T.def.laps, t:-180, K:[], ent:[], box:T.box.map(b => ({...b, t:0})), ev:[], over:0, overT:0, first:0};
  const nAI = roster.filter(s => s < 0).length; let ai = 0, hu = 0;
  roster.forEach((seat, i) => {
    const slot = seat < 0 ? ai++ : nAI + hu++, si = T.N - 3 - (slot >> 1)*3, lat = (slot & 1 ? .38 : -.38)*T.hw;
    const p = {i, seat, ai:seat < 0, si, pr:si - T.N, x:T.x[si] - T.tz[si]*lat, z:T.z[si] + T.tx[si]*lat, y:0, vy:0, h:Math.atan2(T.tz[si], T.tx[si]), vx:0, vz:0,
      lat, prog:0, pw:1, drift:0, dc:0, gauge:0, items:[], boost:0, spin:0, shield:0, ghost:0, bump:0, hop:0, air:0, cl:0, fin:0, rank:i+1, wrong:0, wh:0, st:0, vf:0, up:0};
    p.ox = p.x; p.oz = p.z; p.oy = p.y; p.oh = p.h; ktLocate(T, p); G.K.push(p);
  });
  ktRank(G);
  return G;
}
// 가까운 샘플 찾기: 앞뒤 3개만 봄 → 지름길·순간이동으로 진행도를 건너뛸 수 없음 (체크포인트를 순서대로 다 지나야 함)
function ktLocate(T, p){
  let best = p.si, bd = 1e9;
  for(let d=-3; d<=3; d++){ const i = (p.si+d+T.N)%T.N, dx = p.x-T.x[i], dz = p.z-T.z[i], e = dx*dx + dz*dz; if(e < bd){ bd = e; best = i; } }
  let dd = best - p.si; if(dd > T.N/2) dd -= T.N; if(dd < -T.N/2) dd += T.N;
  p.pr += dd; p.si = best;
  const dx = p.x-T.x[best], dz = p.z-T.z[best];
  p.lat = -dx*T.tz[best] + dz*T.tx[best];
  p.prog = p.pr + ktCl((dx*T.tx[best] + dz*T.tz[best])/T.seg, -.5, .5);
}
function ktGround(T, p){   // 도로(연석 포함) 위면 점프대 높이, 밖이면 0
  if(Math.abs(p.lat) > T.hw + 1.3) return 0;
  const f = p.prog - p.pr, j = (p.si + (f < 0 ? T.N-1 : 1)) % T.N;
  return T.h[p.si] + (T.h[j] - T.h[p.si])*Math.abs(f);
}
function ktRespawn(T, p){   // 조금 뒤 도로 한가운데로, 잠깐 유령(안 부딪힘)
  const i = (p.si + T.N - 2) % T.N; p.pr -= 2; p.si = i;
  Object.assign(p, {x:T.x[i], z:T.z[i], y:T.h[i], vx:0, vz:0, vy:0, h:Math.atan2(T.tz[i], T.tx[i]), air:0, drift:0, dc:0, spin:0, ghost:90, boost:0});
  p.ox = p.x; p.oz = p.z; p.oy = p.y; p.oh = p.h; ktLocate(T, p);
}
// 카트 한 대 한 스텝. k = {u,d,l,r,dr,rs}
function ktPhys(G, p, k){
  const T = G.T;
  p.ox = p.x; p.oz = p.z; p.oy = p.y; p.oh = p.h;
  for(const n of ['boost', 'spin', 'shield', 'ghost', 'bump', 'hop']) if(p[n] > 0) p[n]--;
  if(k.rs && !p.spin){ ktRespawn(T, p); return; }
  if(p.spin > 0){ k = {}; p.h += .3*Math.min(1, p.spin/25); p.drift = 0; }
  const st = (k.r ? 1 : 0) - (k.l ? 1 : 0), cs = Math.cos(p.h), sn = Math.sin(p.h), off = Math.abs(p.lat) > T.hw + 1.3;
  let vf = p.vx*cs + p.vz*sn; const vl = -p.vx*sn + p.vz*cs;
  if(!p.air){
    const top = KT_V*p.pw*(p.boost ? 1.32 : 1)*(off && !p.boost ? .62 : 1);
    if(p.boost) vf += 34*KT_DT;
    else if(k.u) vf += (vf < 0 ? 30 : 19*(1 - .55*vf/top))*KT_DT;
    else if(k.d) vf -= (vf > .5 ? 32 : 13)*KT_DT;
    else vf -= Math.sign(vf)*Math.min(Math.abs(vf), 6*KT_DT);
    if(vf > top) vf = Math.max(top, vf - (off ? 45 : 18)*KT_DT);
    if(vf < -9) vf = -9;
    // 드리프트: 방향키 + 드리프트 키로 시작, 떼면 모은 만큼 미니 부스터
    if(k.dr && !p.drift && st && vf > 11){ p.drift = st; p.dc = 0; p.hop = 10; }
    if(p.drift && (!k.dr || vf < 7)){
      const tier = p.dc >= 2.1 ? 3 : p.dc >= 1.3 ? 2 : p.dc >= .6 ? 1 : 0;
      if(tier){ p.boost = Math.max(p.boost, [0, 36, 58, 84][tier]); G.ev.push(['d', p.i, tier]); }
      p.drift = 0; p.dc = 0;
    }
    const sp = Math.abs(vf);
    p.h += (p.drift ? p.drift*(1.35 + .95*st*p.drift)*Math.min(1, sp/14) : st*2.5*Math.min(1, sp/6)*(1 - .28*sp/KT_V)*(vf < 0 ? -1 : 1))*KT_DT;
  } else p.h += st*.5*KT_DT;
  // 새 방향 기준으로 다시 나눠 옆미끄럼을 줄임 (드리프트 중엔 조금만 → 미끄러지되 속도는 거의 유지)
  const wx = cs*vf - sn*vl, wz = sn*vf + cs*vl, c2 = Math.cos(p.h), s2 = Math.sin(p.h);
  let f2 = wx*c2 + wz*s2, l2 = -wx*s2 + wz*c2;
  const grip = p.air ? .01 : p.drift ? .05 : off ? .14 : .24;
  if(p.drift) f2 += Math.abs(l2)*grip*.7;
  l2 *= 1 - grip;
  p.vx = c2*f2 - s2*l2; p.vz = s2*f2 + c2*l2; p.vf = f2;
  if(p.drift && !p.air){ p.dc += KT_DT*(Math.abs(l2) > 1.5 ? 1 : .45); p.gauge = Math.min(1, p.gauge + KT_DT*.11); }
  p.x += p.vx*KT_DT; p.z += p.vz*KT_DT;
  ktLocate(T, p);
  // 벽: 밀어내고 튕김, 스치면 벽 방향으로 살짝 돌려 줌
  const lim = T.hw + T.run - .9;
  if(Math.abs(p.lat) > lim){
    const s = Math.sign(p.lat), nx = -T.tz[p.si]*s, nz = T.tx[p.si]*s, e = Math.abs(p.lat) - lim, vn = p.vx*nx + p.vz*nz;
    p.x -= nx*e; p.z -= nz*e; p.lat = s*lim;
    if(vn > 0){
      p.vx -= nx*vn*1.4; p.vz -= nz*vn*1.4; p.vx *= .9; p.vz *= .9; if(vn > 4) p.bump = 12;
      const th = Math.atan2(T.tz[p.si], T.tx[p.si]), d = ktAng(th - p.h); p.h += (Math.abs(d) < 1.6 ? d : ktAng(th + Math.PI - p.h))*.12;
    }
  }
  // 높이: 점프대 끝에서 오르던 속도로 날아오름
  const g = ktGround(T, p);
  if(p.air){ p.vy -= 26*KT_DT; p.y += p.vy*KT_DT; if(p.y <= g){ p.y = g; p.air = 0; p.vy = 0; p.bump = Math.max(p.bump, 8); } }
  else if(g < p.y - .2){ p.air = 1; p.vy = Math.max(0, p.cl); p.y += p.vy*KT_DT; }
  else { p.cl = (g - p.y)/KT_DT; p.y = g; }
  p.wrong = Math.cos(p.h)*T.tx[p.si] + Math.sin(p.h)*T.tz[p.si] < -.3 && f2 > 3 ? p.wrong + 1 : 0;
  p.wh += f2*KT_DT/.34; p.st += (st - p.st)*.2;
}
function ktHit(G, p){   // 물풍선·꿀벌에 맞음: 방패면 막고, 아니면 빙글
  if(p.ghost || p.spin) return;
  if(p.shield){ p.shield = 0; G.ev.push(['s', p.i]); return; }
  p.spin = 70; p.drift = 0; p.dc = 0; p.boost = 0; p.vx *= .35; p.vz *= .35; G.ev.push(['h', p.i]);
}
function ktRoll(G, p){   // 뒤에 있을수록 센 아이템
  const f = G.K.length > 1 ? (p.rank-1)/(G.K.length-1) : 0, w = KT_W[0].map((a, j) => a + (KT_W[1][j]-a)*f);
  let r = Math.random()*w.reduce((a, b) => a + b);
  for(let j=0; j<4; j++) if((r -= w[j]) < 0) return j+1;
  return 1;
}
function ktUse(G, p){
  const it = p.items.shift(), c = Math.cos(p.h), s = Math.sin(p.h);
  if(it === 1) p.boost = Math.max(p.boost, 80);
  else if(it === 2) G.ent.push({t:2, x:p.x - c*2.6, z:p.z - s*2.6, y:p.y, life:60*25, own:p.i, safe:40});
  else if(it === 3){ const q = G.K.find(q => q.rank === p.rank - 1 && !q.fin); G.ent.push({t:3, pr:p.prog + 1, lat:p.lat, tg:q ? q.i : -1, own:p.i, life:q ? 60*8 : 60*3, x:p.x, z:p.z, y:p.y + 1.2}); }
  else if(it === 4) p.shield = 60*8;
  G.ev.push(['u', p.i, it]);
}
function ktRank(G){
  [...G.K].sort((a, b) => a.fin && b.fin ? a.fin - b.fin : a.fin ? -1 : b.fin ? 1 : b.prog - a.prog).forEach((p, r) => { p.rank = r + 1; });
}
// 한 스텝. inp[i] = {u,d,l,r,dr,it,rs} (it·rs는 누른 순간만 1)
function ktStep(G, inp){
  const T = G.T, K = G.K, N = T.N;
  G.t++;
  if(G.t <= 0){   // 출발 신호 전: 멈춤. ↑를 마지막 0.6초 안에 누르고 있으면 출발 부스터
    for(const p of K){
      const k = inp[p.i] || {}; p.ox = p.x; p.oz = p.z; p.oh = p.h; p.oy = p.y;
      p.up = k.u ? p.up || G.t : 0;
      if(G.t === 0 && k.u && p.up >= -36){ p.boost = 60; G.ev.push(['b0', p.i]); }
    }
    return;
  }
  // AI 고무줄: 가장 앞선 사람과의 거리만큼 살짝 빨라지거나 느려짐
  const L = KT_LV[G.cfg.lvl] || KT_LV[1], hum = K.filter(p => !p.ai && !p.fin), hp = hum.length ? Math.max(...hum.map(p => p.prog)) : null;
  for(const p of K){
    if(p.ai) p.pw = L.pw*(hp === null ? 1 : ktCl(1 + (hp - p.prog)*T.seg/450, .9, L.rb));
    const k = inp[p.i] || {};
    ktPhys(G, p, k);
    if(k.it && p.items.length && !p.spin && !G.over) ktUse(G, p);
    if(p.gauge >= 1 && p.items.length < 2){ p.items.push(1); p.gauge = 0; G.ev.push(['g', p.i]); }
  }
  // 카트끼리 부딪힘
  for(let a=0; a<K.length; a++) for(let c=a+1; c<K.length; c++){
    const p = K[a], q = K[c]; if(p.ghost || q.ghost || Math.abs(p.y - q.y) > 1) continue;
    const dx = q.x-p.x, dz = q.z-p.z, d2 = dx*dx + dz*dz; if(d2 > 3.42 || d2 < 1e-6) continue;
    const d = Math.sqrt(d2), nx = dx/d, nz = dz/d, e = (1.85 - d)/2, vr = (q.vx-p.vx)*nx + (q.vz-p.vz)*nz;
    p.x -= nx*e; p.z -= nz*e; q.x += nx*e; q.z += nz*e;
    if(vr < 0){ const j = -vr*.7; p.vx -= nx*j; p.vz -= nz*j; q.vx += nx*j; q.vz += nz*j; if(j > 2) p.bump = q.bump = 6; }
  }
  // 물풍선 함정·꿀벌 미사일
  for(const e of G.ent){
    e.life--;
    if(e.t === 2){
      e.safe--;
      for(const p of K) if((p.i !== e.own || e.safe <= 0) && (p.x-e.x)**2 + (p.z-e.z)**2 < 2.6 && Math.abs(p.y - e.y) < 1.2){ ktHit(G, p); e.life = 0; break; }
    } else {   // 꿀벌: 트랙을 따라 날아가 바로 앞 등수를 쫓음
      const q = e.tg >= 0 ? K[e.tg] : null;
      e.pr += 46*KT_DT/T.seg;
      if(q){ if(q.fin){ e.life = 0; continue; } if(e.pr > q.prog - .3) e.pr = q.prog - .3; e.lat += (q.lat - e.lat)*.12; }
      const fl = Math.floor(e.pr), si = (fl % N + N) % N, j = (si+1) % N, f = e.pr - fl;
      e.x = T.x[si] + (T.x[j]-T.x[si])*f - T.tz[si]*e.lat; e.z = T.z[si] + (T.z[j]-T.z[si])*f + T.tx[si]*e.lat; e.y = T.h[si] + 1.2; e.h = Math.atan2(T.tz[si], T.tx[si]);
      for(const p of K) if(p.i !== e.own && (!q || p === q) && (p.x-e.x)**2 + (p.z-e.z)**2 < 4.8 && Math.abs(p.y + .5 - e.y) < 2.5){ ktHit(G, p); e.life = 0; break; }
    }
  }
  G.ent = G.ent.filter(e => e.life > 0);
  // 아이템 상자: 먹으면 2.5초 뒤 다시 생김
  G.box.forEach((b, bi) => {
    if(b.t > 0){ b.t--; return; }
    for(const p of K) if(!p.spin && (p.x-b.x)**2 + (p.z-b.z)**2 < 4.8 && Math.abs(p.y - b.y) < 2){
      b.t = 150; if(p.items.length < 2) p.items.push(ktRoll(G, p)); G.ev.push(['x', bi, p.i]); break;
    }
  });
  if(!G.over){
    for(const p of K) if(!p.fin && p.prog >= G.laps*N){ p.fin = G.t; G.first = G.first || G.t; G.ev.push(['f', p.i]); }
    ktRank(G);
    const hs = K.filter(p => !p.ai), all = hs.length ? hs : K;
    if(all.every(p => p.fin) || (G.first && G.t - G.first > 60*20) || G.t > 60*300){ G.over = 1; G.ev.push(['o']); }
  } else G.overT++;
}
// AI: 레이싱 라인 앞쪽 점을 보고 운전, 굽은 길에서 드리프트, 끼면 후진·복귀, 아이템 사용
function ktAI(G, p){
  const T = G.T, N = T.N, L = KT_LV[G.cfg.lvl] || KT_LV[1], k = {u:1}, sp = Math.hypot(p.vx, p.vz);
  const b = p.b || (p.b = {off:0, offT:0, st:0, rev:0, it:0, pg:-1e9, pgT:0, sb:Math.random() < L.sb});
  if(G.t <= 0){ k.u = G.t > (b.sb ? -25 : -100); return k; }
  if(G.t >= b.offT){ b.offT = G.t + 90 + Math.random()*150; b.off = (Math.random()*2 - 1)*T.hw*L.err; }
  const j = (p.si + 5 + (sp*.3 | 0)) % N, tl = ktCl(T.line[j] + b.off, -T.hw*.8, T.hw*.8);
  const d = ktAng(Math.atan2(T.z[j] + T.tx[j]*tl - p.z, T.x[j] - T.tz[j]*tl - p.x) - p.h);
  let A = 0, A2 = 0; for(let q=2; q<16; q++){ const c = T.k[(p.si+q)%N]; A += c; if(q < 9) A2 += c; } A *= T.seg; A2 *= T.seg;
  k.l = d < -.03; k.r = d > .03;
  if(p.drift) k.dr = Math.abs(A2) > .22 && Math.sign(A2) === p.drift;
  else if(L.dr && Math.abs(A) > L.dr && sp > 17 && Math.sign(d) === Math.sign(A)) k.dr = 1;
  if(!L.dr && Math.abs(A) > 1.2 && sp > 22) k.u = 0;   // 쉬움: 드리프트 대신 감속
  if(Math.abs(d) > 1.2 && sp > 12) k.u = 0;
  // 끼면 후진, 오래 못 나아가면 복귀
  if(sp < 2.5 && !p.spin) b.st++; else b.st = Math.max(0, b.st - 3);
  if(b.st > 70 && !b.rev){ b.rev = 50; b.st = 0; }
  if(b.rev > 0){ b.rev--; k.u = 0; k.d = 1; [k.l, k.r] = [k.r, k.l]; k.dr = 0; }
  if(p.prog > b.pg + 1){ b.pg = p.prog; b.pgT = G.t; }
  if(G.t - b.pgT > 200){ k.rs = 1; b.pgT = G.t; b.pg = p.prog - 3; }
  if(p.items.length && G.t > b.it && !G.over){
    const it = p.items[0];
    const use = it === 1 ? Math.abs(A) < .35 && !p.drift
      : it === 2 ? G.K.some(q => q !== p && p.prog - q.prog > 1 && p.prog - q.prog < 10) || Math.random() < .003
      : it === 3 ? p.rank > 1
      : G.ent.some(e => e.t === 3 && e.tg === p.i) || Math.random() < .002;
    if(use){ k.it = 1; b.it = G.t + L.it; }
  }
  return k;
}
// ---------- 시뮬레이션 끝 ----------

const KT_COL = ['#e5484d', '#3b82f6', '#f5c518', '#34c759', '#a259ff', '#ff8c1a', '#ff6fb5', '#22c7d6'];
const KT_AIN = ['콩이', '보리', '두부', '호떡', '만두', '찰떡', '율무', '모찌'];
const KT_ITN = ['', '부스터', '물풍선', '꿀벌 미사일', '방패'];
const KT_SKY = [   // 하늘 위·지평선·아래, 안개 거리
  {top:'#3f8fe0', hor:'#cfe9f6', low:'#9fd0a0', fog:[90, 460], sun:[.5, .8, .3], si:2.6, hi:.9, env:.9, bl:[.4, .92]},
  {top:'#5f8cc8', hor:'#dfe8f2', low:'#dfe8ef', fog:[110, 480], sun:[-.4, .6, .5], si:1.5, hi:.8, env:.7, bl:[.25, 1.05]},
  {top:'#070b22', hor:'#2d3a6b', low:'#0b1228', fog:[50, 320], sun:[.3, .7, -.5], si:.55, hi:.35, env:.22, bl:[.7, .82]}
];

addGame({
  id:'kart', title:'붕붕 카트', desc:'드리프트로 부스터 모아 1등! 3D 카트 레이싱', tag:'AI · 친구 최대 8명', wide:true, keys:true,
  svg:`<svg viewBox="0 0 160 110"><defs><linearGradient id="ktSkyG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4d9fe6"/><stop offset="1" stop-color="#d4ecf8"/></linearGradient></defs>
    <rect width="160" height="110" fill="url(#ktSkyG)"/><path d="M0 60Q34 40 74 56T160 48V110H0Z" fill="#79c46a"/>
    <circle cx="20" cy="44" r="10" fill="#3f9e4d"/><rect x="18" y="52" width="4" height="9" fill="#7a5230"/><circle cx="140" cy="40" r="9" fill="#f6a6c8"/><rect x="138" y="47" width="4" height="9" fill="#7a5230"/>
    <path d="M-12 110L68 60H98L172 110Z" fill="#5c626b"/><path d="M68 60-12 110" stroke="#fff" stroke-width="6"/><path d="M68 60-12 110" stroke="#e5484d" stroke-width="6" stroke-dasharray="7 7"/>
    <path d="M98 60 172 110" stroke="#fff" stroke-width="6"/><path d="M98 60 172 110" stroke="#e5484d" stroke-width="6" stroke-dasharray="7 7"/><path d="M83 62V110" stroke="#eee" stroke-width="2" stroke-dasharray="6 6"/>
    <circle cx="40" cy="96" r="7" fill="#cfd3d8" opacity=".8"/><circle cx="30" cy="90" r="5" fill="#e3e6ea" opacity=".7"/>
    <g fill="#5ab6ff"><path d="M50 96 30 88 46 100Z"/><path d="M52 88 36 76 50 92Z"/></g><g fill="#ffa23a"><path d="M48 92 26 96 46 97Z"/></g><g fill="#c56bff"><path d="M54 99 40 108 56 101Z"/></g>
    <g transform="rotate(-9 88 82)"><rect x="58" y="62" width="16" height="5" rx="2" fill="#c7353a"/><rect x="62" y="66" width="4" height="8" fill="#333"/>
      <rect x="60" y="70" width="58" height="19" rx="9" fill="#e5484d"/><rect x="100" y="74" width="26" height="13" rx="6.5" fill="#ff6b6f"/><circle cx="124" cy="79" r="2.6" fill="#fff6c8"/>
      <circle cx="71" cy="90" r="9" fill="#24272c"/><circle cx="71" cy="90" r="4" fill="#d5dbe1"/><circle cx="111" cy="91" r="8" fill="#24272c"/><circle cx="111" cy="91" r="3.5" fill="#d5dbe1"/>
      <rect x="78" y="62" width="14" height="12" rx="5" fill="#f3f3f3"/><circle cx="86" cy="52" r="12" fill="#ffd9b8"/><path d="M74 51a12 12 0 0 1 24 0Z" fill="#3b82f6"/><path d="M84 47h14v4H84Z" fill="#9fd8ff"/>
      <circle cx="90" cy="55" r="1.8" fill="#222"/><circle cx="96" cy="55" r="1.8" fill="#222"/><circle cx="88" cy="59" r="1.6" fill="#ff9aa8"/><circle cx="95" cy="62" r="2.4" fill="#fff"/></g></svg>`,
  html:`<div class="board-box"><div style="position:relative;width:min(100%,calc(74vh*16/9));aspect-ratio:16/9;margin:0 auto">
      <canvas id="ktGl" style="position:absolute;inset:0;width:100%;height:100%;border-radius:10px;background:#0d1013"></canvas>
      <canvas id="ktHud" style="position:absolute;inset:0;width:100%;height:100%;border-radius:10px;box-shadow:0 18px 40px rgba(0,0,0,.45)" aria-label="붕붕 카트 화면"></canvas></div></div>
    <aside class="side">
      <div class="score" id="ktScore"></div>
      <div class="status" id="ktStatus"><div class="who"></div><div class="sub"></div></div>
      <div class="group"><span class="label">트랙</span>
        <div class="seg" id="ktTr"><button data-v="0" aria-pressed="true">꽃길 서킷</button><button data-v="1">눈꽃 고개</button><button data-v="2">달빛 항구</button></div></div>
      <div class="group"><span class="label">바퀴 수</span>
        <div class="seg" id="ktLaps"><button data-v="0" aria-pressed="true">트랙 기본</button><button data-v="1">1</button><button data-v="2">2</button><button data-v="3">3</button></div></div>
      <div class="group"><span class="label">카트 수 (혼자 할 때)</span>
        <div class="seg" id="ktN"><button data-v="2">2</button><button data-v="4" aria-pressed="true">4</button><button data-v="8">8</button></div></div>
      <div class="group"><span class="label">AI 난이도</span>
        <div class="seg" id="ktLvl"><button data-v="0" aria-pressed="true">쉬움</button><button data-v="1">보통</button><button data-v="2">어려움</button></div></div>
      <div class="group"><span class="label">그래픽</span>
        <div class="seg" id="ktGfx"><button data-v="1" aria-pressed="true">고급</button><button data-v="0">빠름</button></div></div>
      <div class="row"><button class="btn primary" id="ktNew">다시 (새 경주)</button></div>
      <div class="tally" id="ktTally"></div>
      <div class="note"><b>↑</b> 가속 · <b>↓</b> 브레이크/후진 · <b>← →</b> 핸들 · <b>Shift</b>(또는 <b>Space</b>) 꾹 + 방향키 = 드리프트, 떼면 미니 부스터(파랑→주황→보라) · <b>Z</b>/<b>Ctrl</b> 아이템 · <b>R</b> 트랙 복귀. 드리프트하면 부스터 게이지가 차요. 출발 신호 직전에 ↑를 누르면 출발 부스터! 1등이면 승리.</div>
    </aside>`,
  show:() => { ktUpdate(); ktLoadLib(); ktStart(); },
  reset:() => { G = null; ktNew(); }
});

const ktCv = $('#ktGl'), ktHud = $('#ktHud'), ktH = ktHud.getContext('2d');
let G = null, ktMeI = 0, ktCounted = false, ktSendT = 0, ktEvBuf = [], ktRemote = [], ktPrevK = {}, ktPress = {u:0, r:0};
let ktLoopOn = false, ktLast = 0, ktAcc = 0, ktPrevT = 0;
const ktTal = {w:0, l:0, d:0}, ktPerf = {n:0, ms:0};
const fx = {note:[], shake:0, lap:0, speed:0, conf:0};
const ktSegCb = () => { if(online && !online.host){ ktSync(G?.cfg, G?.K.length); return; } ktNew(); };
const ktTr = seg($('#ktTr'), ktSegCb), ktLaps = seg($('#ktLaps'), ktSegCb), ktN = seg($('#ktN'), ktSegCb), ktLvl = seg($('#ktLvl'), ktSegCb);
const ktGfx = seg($('#ktGfx'), () => ktGfxApply());
const ktSeat = () => online ? online.seat : 0;
const ktName = i => { const p = G.K[i]; return p.seat === ktSeat() ? '나' : p.seat < 0 ? KT_AIN[i % 8] : p.seat ? '손님 ' + p.seat : '방장'; };
const ktTime = t => { const s = Math.max(0, t)/60; return `${s/60|0}:${(s%60).toFixed(2).padStart(5, '0')}`; };
const ktNote = (s, col = '#fff', t = 90) => { fx.note.unshift({s, col, t, t0:t}); fx.note.length = Math.min(fx.note.length, 3); };

function ktSync(cfg, n){   // 손님: 방장 설정을 그대로 보여 줌
  if(!cfg) return;
  const set = (id, v) => $(id).querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.v === v));
  set('#ktTr', cfg.tr); set('#ktLaps', cfg.laps); set('#ktLvl', cfg.lvl); if([2, 4, 8].includes(n)) set('#ktN', n);
}
// 새 경주 (방장·혼자). 사람은 seat 순서대로 카트 번호 = 색, 빈자리는 AI
function ktNew(){
  if(online && !online.host){ G = null; ktUpdate(); return; }
  const humans = online ? Math.min(online.seats, 8) : 1, n = online ? humans : Math.max(+ktN(), humans), roster = [];   // 온라인은 AI 없이 사람끼리만
  for(let i=0; i<n; i++) roster.push(i < humans ? i : -1);
  const cfg = {tr:+ktTr(), laps:+ktLaps(), lvl:+ktLvl()};
  ktBegin(cfg, roster);
  if(online) send({t:'ktc', cfg, roster});
}
function ktBegin(cfg, roster){
  G = ktNewRace(cfg, roster); ktSync(cfg, roster.length);
  ktMeI = Math.max(0, G.K.findIndex(p => p.seat === ktSeat()));
  ktCounted = false; ktEvBuf = []; ktRemote = []; fx.note = []; fx.lap = 1; fx.conf = 0;
  if(R3) ktFxClear();
  ktUpdate();
}
const ktKey = (...c) => c.some(x => keys.has(x)) ? 1 : 0;
function ktInput(){
  const k = {u:ktKey('ArrowUp'), d:ktKey('ArrowDown'), l:ktKey('ArrowLeft'), r:ktKey('ArrowRight'), dr:ktKey('ShiftLeft', 'ShiftRight', 'Space')};
  const it = ktKey('KeyZ', 'KeyX', 'ControlLeft', 'ControlRight'), rs = ktKey('KeyR');
  k.it = it && !ktPrevK.it ? 1 : 0; k.rs = rs && !ktPrevK.rs ? 1 : 0; ktPrevK = {it, rs};
  return k;
}
function ktRemoteK(seat){   // 방장: 손님 입력 (아이템·복귀는 횟수로 받아 한 번씩)
  const r = ktRemote[seat]; if(!r) return {};
  const k = {u:r.b & 1, d:r.b >> 1 & 1, l:r.b >> 2 & 1, r:r.b >> 3 & 1, dr:r.b >> 4 & 1};
  if(r.qu > 0){ k.it = 1; r.qu--; } if(r.qr > 0){ k.rs = 1; r.qr--; }
  return k;
}

// 60Hz 한 스텝: 방장·혼자는 시뮬, 손님은 내 카트만 미리 움직이고 입력 전송
function ktTick(){
  if(!G || !R3) return;
  const me = G.K[ktMeI], k = ktInput();
  if(!online || online.host){
    ktStep(G, G.K.map(p => p.ai || p.fin ? ktAI(G, p) : p.i === ktMeI ? k : ktRemoteK(p.seat)));
    ktEvents(G.ev);
    if(online){ ktEvBuf.push(...G.ev); if(G.t % 3 === 0) ktSendState(); }
    G.ev = [];
    if(G.over) ktFinish();
    if(G.overT > 600) ktNew();   // 10초 뒤 다음 경주
  } else {
    G.t++;
    for(const p of G.K){
      if(p === me && !me.fin && G.t > 0){
        ktPhys(G, me, {...k, it:0});
        if(me.cx){ me.x += me.cx*.1; me.z += me.cz*.1; me.cx *= .9; me.cz *= .9; }
        continue;
      }
      if(p.sx === undefined) continue;   // 남의 카트: 받은 상태 + 속도로 짐작해 부드럽게 따라감
      p.ox = p.x; p.oz = p.z; p.oy = p.y; p.oh = p.h;
      p.sx += p.svx*KT_DT; p.sz += p.svz*KT_DT;
      p.x += (p.sx - p.x)*.3; p.z += (p.sz - p.z)*.3; p.y += (p.sy - p.y)*.3; p.h += ktAng(p.sh - p.h)*.3;
      p.wh += Math.hypot(p.svx, p.svz)*KT_DT/.34;
    }
    ktEvents(G.ev); G.ev = [];
    if(k.it) ktPress.u++; if(k.rs) ktPress.r++;
    if(++ktSendT % 2 === 0) send({t:'kti', b:k.u | k.d << 1 | k.l << 2 | k.r << 3 | k.dr << 4, u:ktPress.u, r:ktPress.r});
  }
  if(G.t % 30 === 0) ktUpdate();
}
function ktSendState(){
  const q = v => Math.round(v*100);
  send({t:'kts', tm:G.t, o:G.over, k:G.K.map(p => [q(p.x), q(p.z), q(p.y), Math.round(p.h*1000), q(p.vx), q(p.vz), p.pr, (p.drift + 1) | (p.air ? 4 : 0), Math.round(p.dc*10),
    Math.round(p.gauge*100), (p.items[0] || 0) | (p.items[1] || 0) << 3, p.boost, p.spin, p.shield, p.fin, p.rank, p.ghost]),
    e:G.ent.map(e => [e.t, q(e.x), q(e.z), q(e.y), e.tg ?? -1, Math.round((e.h || 0)*100)]), b:G.box.map(b => b.t > 0 ? (b.t < 20 ? 2 : 1) : 0).join(''), ev:ktEvBuf});
  ktEvBuf = [];
}
mhandlers.kti = m => {
  if(!online?.host) return;
  const r = ktRemote[m.from] || (ktRemote[m.from] = {b:0, u:m.u, r:m.r, qu:0, qr:0});
  r.b = m.b; if(m.u !== r.u){ r.qu++; r.u = m.u; } if(m.r !== r.r){ r.qr++; r.r = m.r; }
};
mhandlers.ktc = m => { if(online?.host) return; ktBegin(m.cfg, m.roster); };
mhandlers.ktn = () => { if(online?.host && (!G || G.over)) ktNew(); };
mhandlers.kts = m => {
  if(online?.host || !G) return;
  const N = G.T.N;
  G.t = m.tm; G.over = m.o;
  m.k.forEach((a, i) => {
    const p = G.K[i]; if(!p) return;
    const [x, z, y, h, vx, vz, pr, fl, dc, ga, it, bo, sp, sh, fin, rank, gh] = a, s = {x:x/100, z:z/100, y:y/100, h:h/1000, vx:vx/100, vz:vz/100};
    Object.assign(p, {gauge:ga/100, items:[it & 7, it >> 3].filter(Boolean), shield:sh, fin, rank, ghost:gh});
    if(i === ktMeI && !fin && G.t > 0){   // 내 카트: 내가 미리 움직인 것을 방장 쪽으로 살살 맞춤
      const ex = s.x + s.vx*.06, ez = s.z + s.vz*.06, e = Math.hypot(ex - p.x, ez - p.z);
      if(e > 5){ Object.assign(p, s, {x:ex, z:ez, ox:ex, oz:ez, cx:0, cz:0, pr, si:(pr % N + N) % N}); ktLocate(G.T, p); }
      else { p.cx = ex - p.x; p.cz = ez - p.z; }
      if(sp && !p.spin) p.spin = sp; if(bo > p.boost + 10) p.boost = bo;
      if(Math.abs(p.pr - pr) > 3){ p.pr = pr; p.si = (pr % N + N) % N; }
      return;
    }
    if(p.sx === undefined || Math.hypot(s.x - p.x, s.z - p.z) > 8){ Object.assign(p, {x:s.x, z:s.z, y:s.y, h:s.h, ox:s.x, oz:s.z, oy:s.y, oh:s.h}); }
    Object.assign(p, {sx:s.x, sz:s.z, sy:s.y, sh:s.h, svx:s.vx, svz:s.vz, vx:s.vx, vz:s.vz, pr, prog:pr, drift:(fl & 3) - 1, air:fl >> 2 & 1, dc:dc/10, boost:bo, spin:sp});
  });
  G.ent = m.e.map(a => ({t:a[0], x:a[1]/100, z:a[2]/100, y:a[3]/100, tg:a[4], h:a[5]/100}));
  [...m.b].forEach((c, i) => { if(G.box[i]) G.box[i].t = c === '0' ? 0 : c === '2' ? 10 : 100; });
  ktEvents(m.ev.filter(e => !(e[0] === 'd' && e[1] === ktMeI)));
  if(G.over) ktFinish();
};
// 이벤트 → 효과·알림 (방장은 시뮬에서, 손님은 받은 걸로)
function ktEvents(evs){
  for(const e of evs){
    const p = G.K[e[1]], mine = e[1] === ktMeI;
    if(e[0] === 'h'){ ktBurst(p, 'hit'); if(mine){ fx.shake = 1; ktNote('으악! 빙글빙글~', '#7fd0ff'); } }
    else if(e[0] === 's'){ ktBurst(p, 'shield'); if(mine) ktNote('방패가 막았어요!', '#9ff0ff'); }
    else if(e[0] === 'x'){ ktBurst(p, 'box'); if(mine && p.items.length) ktNote(KT_ITN[p.items[p.items.length-1]] + '!', '#ffe27a', 60); }
    else if(e[0] === 'g' && mine) ktNote('부스터 게이지 가득! 부스터 획득', '#ffb347');
    else if(e[0] === 'd' && mine) ktNote(['', '미니 부스터!', '미니 부스터!!', '슈퍼 부스터!!!'][e[2]], ['', '#6ec1ff', '#ffa23a', '#d58bff'][e[2]], 50);
    else if(e[0] === 'b0' && mine) ktNote('출발 부스터!', '#ffe27a');
    else if(e[0] === 'u' && e[2] === 3){ const q = G.K.find(q => q.rank === p.rank - 1); if(q && q.i === ktMeI) ktNote('꿀벌이 쫓아와요!', '#ffd24a'); }
    else if(e[0] === 'f' && mine){ ktNote(`완주! ${p.rank}등`, p.rank === 1 ? '#ffd34a' : '#fff', 200); fx.conf = 3; ktUpdate(); }
    else if(e[0] === 'o') ktUpdate();
  }
}
function ktFinish(){
  if(ktCounted) return; ktCounted = true;
  G.K[ktMeI].rank === 1 ? ktTal.w++ : ktTal.l++;
  ktUpdate();
}
$('#ktNew').onclick = () => { if(online && !online.host) send({t:'ktn'}); else ktNew(); };

function ktUpdate(){
  const st = $('#ktStatus'), ro = online && !online.host;
  tally($('#ktTally'), ktTal);
  for(const id of ['#ktTr', '#ktLaps', '#ktN', '#ktLvl']){ const el = $(id).closest('.group'); el.style.opacity = ro ? .55 : 1; el.style.pointerEvents = ro ? 'none' : ''; }
  if(!G){ $('#ktScore').innerHTML = '<span>순위</span>- / -'; return setStatus(st, '방장을 기다리는 중…', '방장이 트랙·바퀴 수를 정해요'); }
  const me = G.K[ktMeI], n = G.K.length;
  $('#ktScore').innerHTML = `<span>순위</span>${me.rank} / ${n}<span>등</span>`;
  const sub = `${G.T.name} · ${G.laps}바퀴 · ${n}대 · AI ${['쉬움', '보통', '어려움'][G.cfg.lvl]}` + (ro ? ' (방장이 정함)' : '');
  if(G.over) setStatus(st, me.rank === 1 ? '우승! 🏁' : `${me.rank}등`, '곧 다음 경주 · ' + sub, '', me.rank === 1);
  else if(me.fin) setStatus(st, `완주! ${me.rank}등`, '다른 카트를 기다리는 중 · ' + sub, '', me.rank === 1);
  else setStatus(st, G.t <= 0 ? '출발 준비!' : '경주 중', sub);
}

// 루프: 화면이 보일 때만 60Hz 고정 스텝 + rAF 그리기
function ktLoop(t){
  if($('#view-kart').hidden){ ktLoopOn = false; return; }
  ktAcc += Math.min(100, t - (ktLast || t)); ktLast = t;
  const t0 = performance.now();
  while(ktAcc >= STEP_MS){ ktAcc -= STEP_MS; ktTick(); }
  ktDraw(ktAcc / STEP_MS);
  ktPerf.n++; ktPerf.ms += performance.now() - t0;
  requestAnimationFrame(ktLoop);
}
function ktStart(){ if(!ktLoopOn){ ktLoopOn = true; ktLast = 0; ktAcc = 0; requestAnimationFrame(ktLoop); } }
addEventListener('keydown', e => {   // 코어가 안 막는 키 (Ctrl+R 새로고침 등)
  if($('#view-kart').hidden || e.target.tagName === 'INPUT') return;
  if(['KeyR', 'KeyZ', 'KeyX', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight'].includes(e.code)) e.preventDefault();
});

// ---------- three.js 화면 ----------
const KT_CDN = 'https://cdn.jsdelivr.net/npm/three@0.160.0/';
let THREE = null, R3 = null, ktErr = '', ktLoading = null;
// 모든 애드온은 jsDelivr +esm 빌드 → 같은 three 모듈 하나를 공유
function ktLoadLib(){
  if(ktLoading) return;
  const add = ['geometries/RoundedBoxGeometry', 'environments/RoomEnvironment', 'utils/BufferGeometryUtils', 'postprocessing/EffectComposer', 'postprocessing/RenderPass', 'postprocessing/UnrealBloomPass', 'postprocessing/OutputPass'];
  ktLoading = Promise.all([KT_CDN + '+esm', ...add.map(f => KT_CDN + 'examples/jsm/' + f + '.js/+esm')].map(u => import(u)))
    .then(m => { THREE = m[0]; ktInit3(m); })
    .catch(e => { console.warn(e); ktErr = THREE ? 'WebGL을 쓸 수 없는 브라우저예요. 크롬·엣지 최신판으로 열어 주세요.' : '3D 엔진을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.'; });
}
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const ktM4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V3(sx, sy, sz));
function ktPrep(geo, m, col){   // 합치기 전 준비: 위치 옮기고, 색 칠하고, 인덱스 없앰
  const g = geo.index ? geo.toNonIndexed() : geo; if(m) g.applyMatrix4(m);
  if(col !== undefined){ const c = new THREE.Color(col), n = g.attributes.position.count, a = new Float32Array(n*3); for(let i=0; i<n; i++){ a[i*3] = c.r; a[i*3+1] = c.g; a[i*3+2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); }
  return g;
}
const ktMerge = gs => R3.BGU.mergeGeometries(gs, false);
function ktTex(w, h, draw, rep = true){   // 캔버스로 그린 텍스처
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if(rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function ktNoise(X, w, h, n, f){ for(let i=0; i<n; i++){ X.fillStyle = f(Math.random()); X.fillRect(Math.random()*w, Math.random()*h, 1 + Math.random()*2.5, 1 + Math.random()*2.5); } }
function ktNormal(src, k = 2){   // 밝기를 높이로 보고 노멀맵 만들기
  const w = src.width, h = src.height, d = src.getContext('2d').getImageData(0, 0, w, h).data, c = document.createElement('canvas'); c.width = w; c.height = h;
  const X = c.getContext('2d'), o = X.createImageData(w, h), L = (x, y) => d[(((y+h)%h)*w + (x+w)%w)*4]/255;
  for(let y=0; y<h; y++) for(let x=0; x<w; x++){ const dx = (L(x+1, y) - L(x-1, y))*k, dy = (L(x, y+1) - L(x, y-1))*k, l = Math.hypot(dx, dy, 1), i = (y*w + x)*4; o.data[i] = (-dx/l*.5+.5)*255; o.data[i+1] = (-dy/l*.5+.5)*255; o.data[i+2] = (1/l*.5+.5)*255; o.data[i+3] = 255; }
  X.putImageData(o, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function ktTextures(){
  const T = {};
  T.road = ktTex(256, 256, (X, w, h) => {   // 아스팔트 + 가장자리 흰 선 + 가운데 점선 (한 장 = 10m)
    X.fillStyle = '#5a5f66'; X.fillRect(0, 0, w, h);
    ktNoise(X, w, h, 7000, r => `rgba(${r < .5 ? '40,42,46' : '120,124,130'},${.06 + r*.12})`);
    for(let i=0; i<6; i++){ X.fillStyle = 'rgba(40,42,46,.18)'; X.beginPath(); X.ellipse(Math.random()*w, Math.random()*h, 20 + Math.random()*40, 10 + Math.random()*30, Math.random()*3, 0, 7); X.fill(); }
    X.fillStyle = '#eef0f2'; X.fillRect(w*.025, 0, w*.018, h); X.fillRect(w*.957, 0, w*.018, h);
    X.fillStyle = 'rgba(245,240,225,.85)'; X.fillRect(w*.492, 0, w*.016, h*.45);
  });
  T.roadN = ktNormal(T.road.image, 3);
  T.curb = ktTex(32, 64, (X, w, h) => { X.fillStyle = '#d8262c'; X.fillRect(0, 0, w, h/2); X.fillStyle = '#f4f4f4'; X.fillRect(0, h/2, w, h/2); X.fillStyle = 'rgba(0,0,0,.12)'; X.fillRect(0, 0, w, 2); X.fillRect(0, h/2, w, 2); });
  T.grass = ktTex(256, 256, (X, w, h) => { X.fillStyle = '#4f9a3c'; X.fillRect(0, 0, w, h); ktNoise(X, w, h, 9000, r => r < .5 ? `rgba(40,110,40,.6)` : `rgba(130,190,80,.5)`); for(let i=0; i<200; i++){ X.fillStyle = ['#fff3a0', '#ffd0e8', '#ffffff'][i%3]; X.fillRect(Math.random()*w, Math.random()*h, 2, 2); } });
  T.snow = ktTex(256, 256, (X, w, h) => { X.fillStyle = '#eef3f8'; X.fillRect(0, 0, w, h); ktNoise(X, w, h, 6000, r => r < .5 ? 'rgba(180,200,225,.35)' : 'rgba(255,255,255,.8)'); });
  T.wood = ktTex(256, 256, (X, w, h) => { for(let i=0; i<8; i++){ X.fillStyle = `hsl(28,${35 + i%3*6}%,${30 + (i*7)%10}%)`; X.fillRect(i*w/8, 0, w/8, h); X.fillStyle = 'rgba(0,0,0,.4)'; X.fillRect(i*w/8, 0, 2, h); X.fillRect(i*w/8, (i*53)%h, w/8, 2); } ktNoise(X, w, h, 3000, r => `rgba(0,0,0,${r*.15})`); });
  T.water = ktTex(256, 256, (X, w, h) => { X.fillStyle = '#7f7f7f'; X.fillRect(0, 0, w, h); for(let i=0; i<400; i++){ X.strokeStyle = `rgba(${Math.random() < .5 ? 255 : 0},${Math.random() < .5 ? 255 : 0},255,.25)`; X.beginPath(); const x = Math.random()*w, y = Math.random()*h; X.moveTo(x, y); X.quadraticCurveTo(x+8, y-4, x+16, y); X.stroke(); } });
  T.waterN = ktNormal(T.water.image, 4);
  T.checker = ktTex(128, 32, (X, w, h) => { for(let y=0; y<2; y++) for(let x=0; x<8; x++){ X.fillStyle = (x+y) % 2 ? '#111' : '#fafafa'; X.fillRect(x*16, y*16, 16, 16); } });
  T.chev = ktTex(128, 64, (X, w, h) => { X.fillStyle = '#ffcc1a'; X.fillRect(0, 0, w, h); X.fillStyle = '#222'; for(let i=-2; i<6; i++){ X.beginPath(); X.moveTo(i*32, h); X.lineTo(i*32+16, h); X.lineTo(i*32+40, 0); X.lineTo(i*32+24, 0); X.fill(); } });
  T.q = ktTex(128, 128, (X, w, h) => { X.fillStyle = '#fff'; X.font = 'bold 104px Jua, sans-serif'; X.textAlign = 'center'; X.textBaseline = 'middle'; X.lineWidth = 10; X.strokeStyle = '#ff7ab8'; X.strokeText('?', 64, 70); X.fillText('?', 64, 70); }, false);
  T.banner = ktTex(1024, 128, (X, w, h) => {
    const g = X.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#ff5a6e'); g.addColorStop(.5, '#ffb347'); g.addColorStop(1, '#ff5a6e'); X.fillStyle = g; X.fillRect(0, 0, w, h);
    for(let y=0; y<4; y++) for(let x=0; x<4; x++){ X.fillStyle = (x+y) % 2 ? '#111' : '#fff'; X.fillRect(x*24, y*32, 24, 32); X.fillRect(w - 96 + x*24, y*32, 24, 32); }
    X.font = 'bold 84px Jua, sans-serif'; X.textAlign = 'center'; X.textBaseline = 'middle'; X.lineWidth = 10; X.strokeStyle = '#7a1f2c'; X.strokeText('붕붕 그랑프리', w/2, h/2 + 4); X.fillStyle = '#fff'; X.fillText('붕붕 그랑프리', w/2, h/2 + 4);
  }, false);
  T.arrow = [0, 1].map(dir => ktTex(256, 128, (X, w, h) => {   // 굽은 길 화살표 표지 (0 왼쪽 · 1 오른쪽)
    X.fillStyle = '#ffd21f'; X.fillRect(0, 0, w, h); X.fillStyle = '#1d1d1d'; X.fillRect(0, 0, w, 10); X.fillRect(0, h-10, w, 10);
    for(let i=0; i<3; i++){ const x = 50 + i*70; X.beginPath(); if(dir){ X.moveTo(x-22, 22); X.lineTo(x+10, 64); X.lineTo(x-22, 106); X.lineTo(x+2, 106); X.lineTo(x+34, 64); X.lineTo(x+2, 22); } else { X.moveTo(x+22, 22); X.lineTo(x-10, 64); X.lineTo(x+22, 106); X.lineTo(x-2, 106); X.lineTo(x-34, 64); X.lineTo(x-2, 22); } X.fill(); }
  }, false));
  T.win = ktTex(64, 128, (X, w, h) => { X.fillStyle = '#20263a'; X.fillRect(0, 0, w, h); for(let y=4; y<h; y+=12) for(let x=4; x<w; x+=12){ X.fillStyle = Math.random() < .55 ? `hsl(${40 + Math.random()*15},90%,${60 + Math.random()*25}%)` : '#2b3350'; X.fillRect(x, y, 7, 8); } });
  T.stripe = ktTex(64, 16, (X, w, h) => { X.fillStyle = '#e8eaec'; X.fillRect(0, 0, w, h); X.fillStyle = '#d8262c'; X.fillRect(0, 0, w/2, h); });
  return T;
}

function ktInit3(m){
  const [, {RoundedBoxGeometry}, {RoomEnvironment}, BGU, {EffectComposer}, {RenderPass}, {UnrealBloomPass}, {OutputPass}] = m;
  const r = new THREE.WebGLRenderer({canvas:ktCv, antialias:true, powerPreference:'high-performance'});
  r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(66, 16/9, .1, 1600);
  const pm = new THREE.PMREMGenerator(r), env = pm.fromScene(new RoomEnvironment(r), .04).texture; pm.dispose();
  scene.environment = env;
  const hemi = new THREE.HemisphereLight(0xdff0ff, 0x5a6a40, 1), sun = new THREE.DirectionalLight(0xfff2dc, 2.5);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, {left:-45, right:45, top:45, bottom:-45, near:1, far:220});
  sun.shadow.bias = -.0005; sun.shadow.normalBias = .03;
  scene.add(hemi, sun, sun.target);
  const composer = new EffectComposer(r), bloom = new UnrealBloomPass(new THREE.Vector2(480, 270), .45, .5, .9);
  composer.addPass(new RenderPass(scene, cam)); composer.addPass(bloom); composer.addPass(new OutputPass());
  R3 = {r, scene, cam, hemi, sun, composer, bloom, RB:RoundedBoxGeometry, BGU, world:null, worldOf:null, karts:[], ents:{2:[], 3:[]}, boxes:[], cam0:null, size:'', hq:1};
  R3.tex = ktTextures();
  ktKartParts(); ktFxInit(); ktGfxApply();
}
function ktGfxApply(){
  if(!R3) return;
  R3.hq = +ktGfx(); R3.r.shadowMap.autoUpdate = false; R3.size = '';
  R3.sun.shadow.mapSize.set(R3.hq ? 2048 : 1024, R3.hq ? 2048 : 1024); R3.sun.shadow.map?.dispose(); R3.sun.shadow.map = null;
}

// 트랙을 따라 단면 prof [옆거리, 높이, 도로높이 따름]을 쓸어 만든 띠. side = ±1 (왼·오른쪽)
function ktRibbon(T, prof, side, vs, i0 = 0, i1 = T.N){
  const pos = [], uv = [], idx = [], m = prof.length;
  for(let i=i0; i<=i1; i++){
    const s = i % T.N;
    for(let j=0; j<m; j++){ const [l, y, f] = prof[j], L = l*side; pos.push(T.x[s] - T.tz[s]*L, y + (f ? T.h[s] : 0), T.z[s] + T.tx[s]*L); uv.push(j/(m-1), (i - i0)*T.seg/vs); }
  }
  for(let i=0; i<i1-i0; i++) for(let j=0; j<m-1; j++){ const a = i*m + j, b = a + m; side > 0 ? idx.push(a, a+1, b, a+1, b+1, b) : idx.push(a, b, a+1, a+1, b, b+1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const ktStd = o => new THREE.MeshStandardMaterial(o);
function ktMesh(g, mat, cast = false, recv = true){ const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = recv; return m; }
// 인스턴스 메시: list = [[x, y, z, 크기, 색?, 회전?, 세로 크기?], ...]
function ktInst(geo, mat, list, cast = true){
  const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)), c = new THREE.Color();
  list.forEach(([x, y, z, s, col, ry = 0, sy = s, sz = s], i) => { im.setMatrixAt(i, ktM4(x, y, z, 0, ry, 0, s, sy, sz)); if(col !== undefined) im.setColorAt(i, c.set(col)); });
  im.count = list.length; im.castShadow = cast; im.receiveShadow = true; im.computeBoundingSphere();
  return im;
}
// 트랙 하나의 세상: 도로·연석·갓길·벽·땅·하늘·경치·출발문·표지·상자
function ktWorld(T){
  const S = R3.scene, X = R3.tex, th = T.def.theme, sky = KT_SKY[th], hw = T.hw, run = T.run, W = new THREE.Group();
  if(R3.world){ S.remove(R3.world); R3.world.remove(R3.fxObj, ...R3.karts.map(k => k.g), ...R3.ents[2], ...R3.ents[3]); R3.world.traverse(o => { o.geometry?.dispose(); if(o.material && !o.material.keep) [].concat(o.material).forEach(m => m.dispose()); }); }
  R3.world = W; R3.worldOf = T; S.add(W);
  const rep = (t, x, y) => { const c = t.clone(); c.repeat.set(x, y); c.needsUpdate = true; return c; };
  // 도로·연석·출발선·점프대
  W.add(ktMesh(ktRibbon(T, [[-hw, 0, 1], [-hw/2, 0, 1], [0, 0, 1], [hw/2, 0, 1], [hw, 0, 1]], 1, 10), ktStd({map:X.road, normalMap:X.roadN, normalScale:new THREE.Vector2(.6, .6), roughness:.86, color:th === 2 ? 0x8890a0 : 0xffffff})));
  const curbM = ktStd({map:X.curb, roughness:.55});
  for(const s of [1, -1]){
    W.add(ktMesh(ktRibbon(T, [[hw-.05, .005, 1], [hw+.65, .11, 1], [hw+1.3, .005, 1]], s, 4), curbM));
    W.add(ktMesh(ktRibbon(T, [[hw+1.3, .005, 0], [hw+run+.4, .005, 0]], s, 8), th === 0 ? ktStd({map:rep(X.grass, run/6, 1), roughness:.95, color:0xf0e6c0}) : th === 1 ? ktStd({map:rep(X.snow, run/6, 1), roughness:.8, color:0xd8e0ea}) : ktStd({map:rep(X.wood, run/3, 1), roughness:.8})));
  }
  const ck = ktMesh(ktRibbon(T, [[-hw-1.3, .02, 1], [hw+1.3, .02, 1]], 1, T.seg, 0, 1), ktStd({map:X.checker, roughness:.6, polygonOffset:true, polygonOffsetFactor:-2}));
  W.add(ck);
  for(const i0 of T.ramps){
    W.add(ktMesh(ktRibbon(T, [[-hw, .03, 1], [hw, .03, 1]], 1, 3, i0, i0 + 7), ktStd({map:X.chev, roughness:.5, polygonOffset:true, polygonOffsetFactor:-2})));
    for(const s of [1, -1]) W.add(ktMesh(ktRibbon(T, [[hw+1.3, 0, 1], [hw+1.3, 0, 0]], s, 3, i0, i0 + 7), ktStd({map:X.chev, side:THREE.DoubleSide})));
  }
  // 벽: 꽃길 = 가드레일, 눈꽃 = 눈 둔덕, 항구 = 콘크리트 방벽
  const L = hw + run, wallM = th === 0 ? ktStd({color:0xd5dbe2, metalness:.85, roughness:.32, side:THREE.DoubleSide}) : th === 1 ? ktStd({map:rep(X.snow, 1, 1), roughness:.75}) : ktStd({map:X.stripe, roughness:.6});
  const wp = th === 0 ? [[L, .42, 0], [L+.04, .62, 0], [L, .82, 0]] : th === 1 ? [[L-.5, 0, 0], [L-.1, .55, 0], [L+.4, .8, 0], [L+1, .45, 0], [L+1.5, 0, 0]] : [[L-.35, 0, 0], [L-.3, .25, 0], [L-.12, .42, 0], [L-.1, 1.05, 0], [L+.1, 1.05, 0], [L+.12, .42, 0], [L+.3, .25, 0], [L+.35, 0, 0]];
  for(const s of [1, -1]) W.add(ktMesh(ktRibbon(T, wp, s, th === 2 ? 6 : 12), wallM, true));
  const posts = [], lamps = [];
  for(let i=0; i<T.N; i+=2) for(const s of [1, -1]){ const L2 = (L + .25)*s, x = T.x[i] - T.tz[i]*L2, z = T.z[i] + T.tx[i]*L2; if(th === 0) posts.push([x, .45, z, 1, undefined, 0]); if(th === 2 && i % 10 === 0) lamps.push([T.x[i] - T.tz[i]*(L+.8)*s, 0, T.z[i] + T.tx[i]*(L+.8)*s, 1]); }
  if(posts.length) W.add(ktInst(new THREE.BoxGeometry(.14, .9, .14), ktStd({color:0x8a939c, metalness:.7, roughness:.4}), posts, false));
  // 땅·하늘·안개
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for(let i=0; i<T.N; i++){ x0 = Math.min(x0, T.x[i]); x1 = Math.max(x1, T.x[i]); z0 = Math.min(z0, T.z[i]); z1 = Math.max(z1, T.z[i]); }
  const cx = (x0+x1)/2, cz = (z0+z1)/2, GS = 1400;
  const gm = th === 2 ? ktStd({color:0x1a3352, roughness:.18, metalness:.35, normalMap:rep(X.waterN, 60, 60), normalScale:new THREE.Vector2(.5, .5)}) : ktStd({map:rep(th ? X.snow : X.grass, 120, 120), roughness:.95, color:th ? 0xd0d9e4 : 0xb8d8a0});
  const ground = ktMesh(new THREE.PlaneGeometry(GS, GS), gm); ground.rotation.x = -Math.PI/2; ground.position.set(cx, -.06, cz); W.add(ground); R3.water = th === 2 ? gm.normalMap : null;
  if(th === 2){   // 부두 바닥: 트랙 주변 나무판
    const dock = ktMesh(new THREE.PlaneGeometry(x1-x0+60, z1-z0+60), ktStd({map:rep(X.wood, (x1-x0+60)/5, (z1-z0+60)/5), roughness:.85, color:0x9a8a7a})); dock.rotation.x = -Math.PI/2; dock.position.set(cx, -.03, cz); W.add(dock);
  }
  const skyM = new THREE.ShaderMaterial({side:THREE.BackSide, depthWrite:false, fog:false, uniforms:{a:{value:new THREE.Color(sky.top)}, b:{value:new THREE.Color(sky.hor)}, c:{value:new THREE.Color(sky.low)}},
    vertexShader:'varying vec3 vp;void main(){vp=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'uniform vec3 a,b,c;varying vec3 vp;void main(){float y=vp.y;vec3 col=y>0.?mix(b,a,pow(min(1.,y*1.6),.7)):mix(b,c,min(1.,-y*4.));gl_FragColor=vec4(col,1.);\n#include <colorspace_fragment>\n}'});
  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 16), skyM); skyMesh.frustumCulled = false; R3.sky = skyMesh; W.add(skyMesh);
  S.fog = new THREE.Fog(new THREE.Color(sky.hor), sky.fog[0], sky.fog[1]);
  R3.sunDir = V3(...sky.sun).normalize(); R3.sun.intensity = sky.si; R3.hemi.intensity = sky.hi;
  R3.sun.color.set(th === 2 ? 0x9fb4ff : 0xfff2dc); R3.hemi.color.set(th === 2 ? 0x6f86c8 : 0xdff0ff); R3.hemi.groundColor.set(th === 1 ? 0xb8c4d0 : th === 2 ? 0x1a2030 : 0x5a6a40);
  R3.r.toneMappingExposure = th === 2 ? 1.15 : th === 1 ? .9 : 1; R3.bloom.strength = sky.bl[0]; R3.bloom.threshold = sky.bl[1];
  // 해·달·별
  const orb = new THREE.Mesh(new THREE.SphereGeometry(th === 2 ? 30 : 40, 24, 12), new THREE.MeshBasicMaterial({color:th === 2 ? 0xfdf6d8 : 0xfff4c0, fog:false}));
  orb.position.copy(R3.sunDir).multiplyScalar(1000); R3.orb = orb; W.add(orb);
  if(th === 2){ const sp = []; for(let i=0; i<700; i++){ const a = Math.random()*7, e = .08 + Math.random()*.9, r = 1100; sp.push(Math.cos(a)*Math.cos(e)*r, Math.sin(e)*r, Math.sin(a)*Math.cos(e)*r); } const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); const st = new THREE.Points(sg, new THREE.PointsMaterial({color:0xffffff, size:2.2, sizeAttenuation:false, fog:false})); st.frustumCulled = false; R3.stars = st; W.add(st); } else R3.stars = null;
  // 경치: 트랙에서 떨어진 자리만
  const free = (x, z, r) => { for(let i=0; i<T.N; i+=2){ const dx = x - T.x[i], dz = z - T.z[i]; if(dx*dx + dz*dz < (L + 1.5 + r)**2) return false; } return true; };
  const spots = (n, d0, d1, r) => { const o = []; for(let t=0; o.length < n && t < n*12; t++){ const i = Math.random()*T.N | 0, s = Math.random() < .5 ? 1 : -1, d = (L + d0 + Math.random()*(d1 - d0))*s, x = T.x[i] - T.tz[i]*d, z = T.z[i] + T.tx[i]*d; if(free(x, z, r)) o.push([x, z]); } return o; };
  const ring = (n, r0, r1) => { const o = []; for(let i=0; i<n; i++){ const a = i/n*Math.PI*2 + Math.random()*.2, r = Math.max(x1-x0, z1-z0)/2 + r0 + Math.random()*(r1-r0); o.push([cx + Math.cos(a)*r, cz + Math.sin(a)*r]); } return o; };
  const rnd = (a, b) => a + Math.random()*(b - a);
  const flat = c => ktStd({color:c, flatShading:true, roughness:.85});
  if(th === 0){   // 동글 나무(초록·벚꽃), 꽃, 바위, 먼 언덕
    const tr = spots(150, 3, 45, 3), trunk = [], leaf = [], fl = [], rock = [];
    tr.forEach(([x, z]) => { const s = rnd(.8, 1.5); trunk.push([x, 1.2*s, z, s]); leaf.push([x, 3.2*s, z, 2.1*s, Math.random() < .3 ? new THREE.Color().setHSL(.93, .7, rnd(.72, .82)) : new THREE.Color().setHSL(rnd(.25, .34), .55, rnd(.32, .45)), rnd(0, 6)]); });
    spots(70, 2, 30, 1).forEach(([x, z]) => { for(let j=0; j<9; j++) fl.push([x + rnd(-2, 2), .22, z + rnd(-2, 2), rnd(.16, .24), ['#ff6f91', '#ffd23f', '#ffffff', '#c58cff', '#ff9f43'][Math.random()*5|0]]); });
    spots(30, 2, 40, 1.5).forEach(([x, z]) => rock.push([x, .3, z, rnd(.6, 1.4), '#9aa0a6', rnd(0, 6)]));
    W.add(ktInst(new THREE.CylinderGeometry(.22, .32, 2.4, 7), flat(0x8b5a33), trunk), ktInst(new THREE.IcosahedronGeometry(1, 1), flat(0xffffff), leaf), ktInst(new THREE.IcosahedronGeometry(1, 0), flat(0xffffff), fl, false), ktInst(new THREE.DodecahedronGeometry(1, 0), flat(0xffffff), rock));
    W.add(ktInst(new THREE.SphereGeometry(1, 20, 10), ktStd({color:0x6fb85a, roughness:1}), ring(26, 160, 300).map(([x, z]) => [x, -10, z, rnd(40, 80), new THREE.Color().setHSL(rnd(.24, .32), .45, rnd(.35, .5)), 0, rnd(18, 40)]), false));
  } else if(th === 1){   // 눈 덮인 전나무, 눈사람, 먼 설산
    const tr = spots(180, 2, 45, 2.5), cone = [], cap = [], trunk = [], ball = [], nose = [];
    tr.forEach(([x, z]) => { const s = rnd(.8, 1.6); trunk.push([x, .6*s, z, s]); cone.push([x, 2.6*s, z, s*1.8, new THREE.Color().setHSL(rnd(.36, .42), .45, rnd(.18, .26)), rnd(0, 6), s*3.2]); cap.push([x, 3.9*s, z, s*.85, '#ffffff', rnd(0, 6), s*1.5]); });
    spots(10, 3, 18, 2).forEach(([x, z]) => { ball.push([x, .7, z, .8], [x, 1.75, z, .55], [x, 2.5, z, .38]); nose.push([x + .38, 2.5, z, .1, '#ff8a1a', 0, .1, .1]); });
    const sn = new THREE.ConeGeometry(1, 1, 8);
    W.add(ktInst(new THREE.CylinderGeometry(.2, .26, 1.2, 6), flat(0x6b4a2e), trunk), ktInst(sn, flat(0xffffff), cone), ktInst(sn, flat(0xffffff), cap), ktInst(new THREE.SphereGeometry(1, 16, 10), ktStd({color:0xffffff, roughness:.7}), ball), ktInst(new THREE.ConeGeometry(1, 5, 6).rotateZ(-Math.PI/2), flat(0xffffff), nose, false));
    const mt = ring(22, 200, 330), mg = new THREE.ConeGeometry(1, 1, 7, 3), mpos = mg.attributes.position, mcol = [];
    for(let i=0; i<mpos.count; i++){ const y = mpos.getY(i); const c = new THREE.Color(y > .1 ? 0xffffff : y > -.2 ? 0xb9c6d6 : 0x6b7a8c); mcol.push(c.r, c.g, c.b); }
    mg.setAttribute('color', new THREE.Float32BufferAttribute(mcol, 3));
    W.add(ktInst(mg, ktStd({vertexColors:true, flatShading:true, roughness:.9}), mt.map(([x, z]) => { const h = rnd(90, 170); return [x, h/2 - 5, z, rnd(70, 120), undefined, rnd(0, 6), h]; }), false));
  } else {   // 항구: 컨테이너, 가로등, 먼 도시, 등대
    const box = [];
    spots(40, 2, 24, 4).forEach(([x, z]) => { const r = rnd(0, 3), c = ['#d1495b', '#2e86ab', '#f2a541', '#3c9d5d', '#8e6bd6'][Math.random()*5|0]; for(let j=0; j < 1 + (Math.random()*3|0); j++) box.push([x, 1.3 + j*2.6, z, 1, c, r, 1, 1]); });
    const cg = new R3.RB(6, 2.6, 2.4, 2, .12);
    W.add(ktInst(cg, ktStd({color:0xffffff, roughness:.55, metalness:.4}), box));
    W.add(ktInst(new THREE.CylinderGeometry(.09, .12, 5.2, 8).translate(0, 2.6, 0), ktStd({color:0x3a4250, metalness:.7, roughness:.4}), lamps, false));
    W.add(ktInst(new THREE.SphereGeometry(.32, 12, 8).translate(0, 5.3, 0), ktStd({color:0xffe9a8, emissive:0xffd27a, emissiveIntensity:4}), lamps, false));
    const bl = ring(70, 120, 260).map(([x, z]) => { const h = rnd(25, 90); return [x, h/2, z, rnd(14, 26), undefined, rnd(0, 6), h, rnd(14, 26)]; });
    W.add(ktInst(new THREE.BoxGeometry(1, 1, 1), ktStd({color:0x2a3048, emissive:0xffffff, emissiveMap:rep(X.win, 2, 5), map:rep(X.win, 2, 5), emissiveIntensity:1.2, roughness:.6}), bl, false));
    const [lx, lz] = ring(1, 40, 40)[0], lh = new THREE.Group();
    const ls = X.stripe.clone(); ls.rotation = Math.PI/2; ls.repeat.set(1, 6); ls.needsUpdate = true;
    lh.add(ktMesh(new THREE.CylinderGeometry(2, 3, 24, 16, 1).translate(0, 12, 0), ktStd({map:ls, roughness:.5}), true));
    lh.add(ktMesh(new THREE.SphereGeometry(2.2, 16, 10).translate(0, 25.5, 0), ktStd({color:0xfff2b0, emissive:0xffe08a, emissiveIntensity:5})));
    lh.position.set(lx, 0, lz); W.add(lh);
  }
  // 굽은 길 화살표 표지: 곡률이 큰 곳의 바깥쪽
  const arrows = [[], []], apost = [];
  let last = -99;
  for(let i=0; i<T.N; i++){
    let ks = 0; for(let d=0; d<8; d++) ks += T.k[(i+d) % T.N];
    if(Math.abs(ks)*T.seg > .55 && i - last > 25){
      last = i; const dir = ks > 0 ? 1 : 0, s = ks > 0 ? -1 : 1;
      for(const d of [-6, -3, 0]){ const j = (i + d + T.N) % T.N, lt = (L - .3 + (th === 1 ? 1.6 : 0))*s, x = T.x[j] - T.tz[j]*lt, z = T.z[j] + T.tx[j]*lt, ry = Math.atan2(-T.tx[j], -T.tz[j]); arrows[dir].push([x, 1.5, z, 1, undefined, ry]); apost.push([x, .5, z, 1]); }
    }
  }
  const ag = new THREE.PlaneGeometry(2.4, 1.1);
  arrows.forEach((a, d) => a.length && W.add(ktInst(ag, ktStd({map:X.arrow[d], roughness:.5, side:THREE.DoubleSide}), a, false)));
  if(apost.length) W.add(ktInst(new THREE.BoxGeometry(.12, 1, .12), ktStd({color:0x444a52}), apost, false));
  // 출발문(현수막)과 아치
  const gate = new THREE.Group(), gw = hw + 2.2, paint = ktStd({color:0xff5a6e, roughness:.35, metalness:.2});
  for(const s of [-1, 1]) gate.add(ktMesh(new R3.RB(1.1, 7.6, 1.1, 3, .3).translate(0, 3.8, s*gw), paint, true));
  const bm = ktStd({map:R3.tex.banner, roughness:.5}), bside = ktStd({color:0xffb347, roughness:.5});
  gate.add(ktMesh(new THREE.BoxGeometry(.5, 1.8, gw*2 + 1.1).translate(0, 7, 0), [bm, bm, bside, bside, bside, bside], true));
  gate.position.set(T.x[0] + T.tx[0]*1.2, 0, T.z[0] + T.tz[0]*1.2); gate.rotation.y = -Math.atan2(T.tz[0], T.tx[0]); W.add(gate);
  const archM = ktStd({map:rep(X.stripe, 14, 1), roughness:.4});
  for(const f of [.3, .64]){ const i = Math.round(f*T.N), a = ktMesh(new THREE.TorusGeometry(hw + 2.6, .45, 10, 40, Math.PI), archM, true); a.position.set(T.x[i], T.h[i], T.z[i]); a.rotation.y = -Math.atan2(T.tz[i], T.tx[i]) + Math.PI/2; W.add(a); }
  // 아이템 상자 (빛나는 반투명 상자 + 속 물음표)
  R3.boxes = T.box.map(b => {
    const g = new THREE.Group(); g.add(new THREE.Mesh(R3.kc.boxOut, R3.kc.boxOutM), new THREE.Mesh(R3.kc.boxIn, R3.kc.boxInM));
    g.position.set(b.x, b.y + 1.1, b.z); W.add(g); return g;
  });
  // 미니맵
  const mc = document.createElement('canvas'), ms = 150/Math.max(x1-x0, z1-z0); mc.width = mc.height = 170;
  const mx = mc.getContext('2d'), mp = i => [10 + (T.x[i]-x0)*ms + (150 - (x1-x0)*ms)/2, 10 + (T.z[i]-z0)*ms + (150 - (z1-z0)*ms)/2];
  mx.lineJoin = 'round'; for(const [w, c] of [[9, 'rgba(0,0,0,.5)'], [5, 'rgba(255,255,255,.85)']]){ mx.lineWidth = w; mx.strokeStyle = c; mx.beginPath(); for(let i=0; i<=T.N; i++) mx[i ? 'lineTo' : 'moveTo'](...mp(i % T.N)); mx.stroke(); }
  const [sx, sz] = mp(0); mx.fillStyle = '#111'; mx.fillRect(sx-4, sz-4, 8, 8); mx.fillStyle = '#fff'; mx.fillRect(sx-4, sz-4, 4, 4); mx.fillRect(sx, sz, 4, 4);
  R3.mini = {c:mc, x0, z0, ms, ox:10 + (150 - (x1-x0)*ms)/2, oz:10 + (150 - (z1-z0)*ms)/2};
  // 눈 내림
  R3.snow = null;
  if(th === 1){ const n = 900, a = new Float32Array(n*3); for(let i=0; i<n*3; i++) a[i] = Math.random()*80 - 40; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); R3.snow = new THREE.Points(g, new THREE.PointsMaterial({color:0xffffff, size:.22, transparent:true, opacity:.9, depthWrite:false})); R3.snow.frustumCulled = false; W.add(R3.snow); }
  // 반사(환경맵) 세기: 밤엔 약하게
  W.traverse(o => o.material && [].concat(o.material).forEach(m => { if('envMapIntensity' in m) m.envMapIntensity = sky.env; }));
  for(const m of [...R3.kc.paintM, ...Object.values(R3.kc).filter(v => v && v.isMaterial)]) m.envMapIntensity = sky.env;
  for(const k of R3.karts) W.add(k.g);
  for(const t of [2, 3]) for(const e of R3.ents[t]) W.add(e);
  W.add(R3.fxObj);
}

// 카트 부품 지오메트리 (한 번만 만들고 카트끼리 공유)
function ktKartParts(){
  const RB = R3.RB, C = R3.kc = {};
  const sh = new THREE.Shape();   // 옆에서 본 몸통 윤곽 (x 앞, y 위)
  sh.moveTo(-1.05, .22); sh.lineTo(1.05, .22); sh.quadraticCurveTo(1.45, .24, 1.4, .42); sh.quadraticCurveTo(1.22, .6, .7, .6); sh.lineTo(.28, .62);
  sh.quadraticCurveTo(.02, .48, -.45, .52); sh.quadraticCurveTo(-.86, .55, -1.0, .8); sh.quadraticCurveTo(-1.14, .72, -1.13, .45); sh.lineTo(-1.05, .22);
  const body = new THREE.ExtrudeGeometry(sh, {depth:1, bevelEnabled:true, bevelThickness:.15, bevelSize:.1, bevelSegments:4, curveSegments:12}).translate(0, 0, -.5);
  C.paint = ktMerge([ktPrep(body), ktPrep(new RB(.5, .08, 1.55, 2, .04), ktM4(-1.18, 1.12, 0)), ...[-1, 1].map(s => ktPrep(new RB(.55, .3, .06, 2, .025), ktM4(-1.18, 1.06, s*.78))),
    ...[-1, 1].map(s => ktPrep(new RB(1.2, .26, .3, 3, .12), ktM4(.05, .38, s*.74)))]);
  const dark = '#2a2e35', blk = '#15171a';
  C.trim = ktMerge([ktPrep(new RB(.28, .24, 1.45, 3, .1), ktM4(1.42, .24, 0), blk), ktPrep(new RB(.3, .2, 1.5, 3, .09), ktM4(-1.2, .24, 0), blk),
    ktPrep(new RB(.5, .6, .86, 3, .14), ktM4(-.6, .8, 0, 0, 0, .28), dark), ...[-1, 1].map(s => ktPrep(new RB(.07, .36, .07), ktM4(-1.14, .93, s*.42), dark)),
    ktPrep(new THREE.TorusGeometry(.19, .04, 8, 24), ktM4(.28, .95, 0, 0, Math.PI/2, -.5), blk), ktPrep(new THREE.CylinderGeometry(.035, .035, .45, 8), ktM4(.42, .8, 0, 0, 0, -1), blk),
    ktPrep(new THREE.BoxGeometry(.35, .02, .9), ktM4(-.1, .225, 0), blk)]);
  C.chrome = ktMerge([-1, 1].map(s => ktPrep(new THREE.CylinderGeometry(.09, .11, .5, 14, 1, true), ktM4(-1.25, .62, s*.3, 0, 0, Math.PI/2))));
  C.lights = ktMerge([-1, 1].map(s => ktPrep(new THREE.SphereGeometry(.11, 12, 8), ktM4(1.36, .42, s*.42, 0, 0, 0, .6, 1, 1.3))));
  C.flame = ktMerge([-1, 1].map(s => ktPrep(new THREE.ConeGeometry(.12, .9, 10, 1, true), ktM4(-1.95, .62, s*.3, 0, 0, Math.PI/2))));
  // 바퀴: 타이어 + 은색 휠 + 바큇살 (굴러가는 게 보이게)
  const tire = '#1c1d20', rim = '#d8dde3', hub = '#6a7078';
  C.wheel = ktMerge([ktPrep(new THREE.CylinderGeometry(.34, .34, .32, 24), ktM4(0, 0, 0, Math.PI/2), tire), ktPrep(new THREE.TorusGeometry(.3, .05, 6, 24), ktM4(0, 0, .14), tire), ktPrep(new THREE.TorusGeometry(.3, .05, 6, 24), ktM4(0, 0, -.14), tire),
    ktPrep(new THREE.CylinderGeometry(.21, .21, .34, 18), ktM4(0, 0, 0, Math.PI/2), rim), ...[0, 1, 2].map(j => ktPrep(new THREE.BoxGeometry(.06, .4, .36), ktM4(0, 0, 0, 0, 0, j*Math.PI/3), hub)),
    ktPrep(new THREE.CylinderGeometry(.07, .07, .37, 10), ktM4(0, 0, 0, Math.PI/2), rim)]);
  // 운전사: 큰 머리, 눈, 볼, 몸, 팔, 장갑 (색은 꼭짓점 색)
  const skin = '#ffd9b8', suit = '#f4f1ea', glove = '#ffffff', arm = (s) => { const a = V3(-.42, 1.05, s*.27), b = V3(.24, .96, s*.19), d = b.clone().sub(a), q = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d.clone().normalize()), m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(.5), q, V3(1, 1, 1)); return ktPrep(new THREE.CapsuleGeometry(.085, d.length() - .1, 4, 8), m, suit); };
  C.drv = ktMerge([ktPrep(new THREE.CapsuleGeometry(.25, .28, 6, 14), ktM4(-.5, .92, 0, 0, 0, .25), suit), arm(1), arm(-1), ...[-1, 1].map(s => ktPrep(new THREE.SphereGeometry(.105, 12, 8), ktM4(.25, .96, s*.19), glove)),
    ktPrep(new THREE.SphereGeometry(.42, 28, 18), ktM4(-.45, 1.58, 0), skin), ...[-1, 1].map(s => ktPrep(new THREE.SphereGeometry(.065, 12, 8), ktM4(-.06, 1.6, s*.15, 0, 0, 0, .6, 1.35, 1), '#1d1d22')),
    ...[-1, 1].map(s => ktPrep(new THREE.SphereGeometry(.024, 8, 6), ktM4(-.03, 1.64, s*.135), '#ffffff')), ...[-1, 1].map(s => ktPrep(new THREE.SphereGeometry(.06, 10, 6), ktM4(-.1, 1.47, s*.25, 0, 0, 0, .4, .7, 1), '#ff9aa8')),
    ktPrep(new THREE.TorusGeometry(.05, .014, 6, 12, Math.PI), ktM4(-.04, 1.46, 0, 0, Math.PI/2, Math.PI), '#b0485a')]);
  C.helmet = ktMerge([ktPrep(new THREE.SphereGeometry(.47, 28, 14, 0, Math.PI*2, 0, 1.45), ktM4(-.5, 1.6, 0, 0, 0, .55)), ktPrep(new THREE.SphereGeometry(.09, 12, 8), ktM4(-.62, 2.08, 0))]);
  C.visor = new THREE.SphereGeometry(.49, 24, 8, Math.PI - 1.1, 2.2, .95, .42).rotateZ(.25).translate(-.47, 1.6, 0);
  C.bubble = new THREE.SphereGeometry(1.9, 32, 16);
  C.boxOut = new RB(1.4, 1.4, 1.4, 4, .22); C.boxIn = new THREE.BoxGeometry(.8, .8, .8);
  const keep = o => { const m = new THREE.MeshPhysicalMaterial(o); m.keep = 1; return m; };
  C.paintM = KT_COL.map(c => keep({color:c, metalness:.3, roughness:.3, clearcoat:1, clearcoatRoughness:.06}));
  C.trimM = keep({vertexColors:true, roughness:.55, metalness:.2}); C.chromeM = keep({color:0xe9edf2, metalness:1, roughness:.15, side:THREE.DoubleSide});
  C.lightM = keep({color:0xfff6d6, emissive:0xfff0c0, emissiveIntensity:2.5}); C.wheelM = keep({vertexColors:true, roughness:.6, metalness:.35});
  C.drvM = keep({vertexColors:true, roughness:.6}); C.visorM = keep({color:0x9fdcff, metalness:.1, roughness:.05, transparent:true, opacity:.6, side:THREE.DoubleSide});
  C.flameM = new THREE.MeshBasicMaterial({color:0xff8a2a, transparent:true, opacity:.9, blending:THREE.AdditiveBlending, depthWrite:false}); C.flameM.keep = 1;
  C.bubbleM = keep({color:0x7fe8ff, emissive:0x2aa8d8, emissiveIntensity:.5, transparent:true, opacity:.22, roughness:.05, depthWrite:false});
  C.boxOutM = keep({color:0xff9ad5, emissive:0xff5fb0, emissiveIntensity:.6, transparent:true, opacity:.5, roughness:.1, clearcoat:1, depthWrite:false});
  C.boxInM = keep({color:0xffffff, map:R3.tex.q, emissive:0xffffff, emissiveMap:R3.tex.q, emissiveIntensity:1.2, transparent:true, alphaTest:.3});
  // 꿀벌 미사일·물풍선 모양
  C.bee = ktMerge([ktPrep(new THREE.SphereGeometry(.4, 18, 12), ktM4(0, 0, 0, 0, 0, 0, 1.4, 1, 1), '#ffc81e'), ...[-.18, .18].map(x => ktPrep(new THREE.CylinderGeometry(.405, .405, .12, 18, 1, true), ktM4(x, 0, 0, 0, 0, Math.PI/2, 1, 1, 1), '#1d1d1d')),
    ktPrep(new THREE.ConeGeometry(.1, .3, 8), ktM4(-.68, 0, 0, 0, 0, Math.PI/2), '#1d1d1d'), ...[-1, 1].map(s => ktPrep(new THREE.SphereGeometry(.09, 8, 6), ktM4(.45, .12, s*.16), '#111'))]);
  C.wing = new THREE.SphereGeometry(.3, 12, 8).scale(1, .08, .55);
  C.beeM = keep({vertexColors:true, roughness:.4}); C.wingM = keep({color:0xffffff, transparent:true, opacity:.6, roughness:.1});
  C.ball = new THREE.SphereGeometry(.75, 24, 16); C.ballM = keep({color:0x46b8ff, roughness:.05, metalness:0, clearcoat:1, transparent:true, opacity:.8});
  C.knot = new THREE.SphereGeometry(.14, 10, 8).scale(1, 1.3, 1).translate(0, .8, 0);
}
function ktKartMesh(ci){
  const C = R3.kc, g = new THREE.Group(), add = (geo, mat, par = g, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; par.add(m); return m; };
  const paint = C.paintM[ci % 8];
  add(C.paint, paint); add(C.trim, C.trimM); add(C.chrome, C.chromeM, g, false); add(C.lights, C.lightM, g, false);   // 그림자는 큰 부품만 (그리기 횟수 절약)
  const flame = add(C.flame, C.flameM, g, false); flame.visible = false;
  const wheels = [], steer = [];
  for(const [x, s, f] of [[.82, 1, 1], [.82, -1, 1], [-.78, 1, 0], [-.78, -1, 0]]){
    const piv = new THREE.Group(); piv.position.set(x, .34, s*.8); g.add(piv);
    const w = add(C.wheel, C.wheelM, piv, false); if(!f){ w.scale.set(1.1, 1.1, 1.15); piv.position.y = .37; }
    wheels.push(w); if(f) steer.push(piv);
  }
  const drv = new THREE.Group(); drv.position.set(-.45, .6, 0); g.add(drv);
  for(const [geo, mat, c] of [[C.drv, C.drvM, 1], [C.helmet, paint, 1], [C.visor, C.visorM, 0]]){ const m = add(geo, mat, drv, !!c); m.position.set(.45, -.6, 0); }
  const shield = add(C.bubble, C.bubbleM, g, false); shield.position.y = .8; shield.visible = false;
  g.rotation.order = 'YXZ';
  return {g, wheels, steer, drv, flame, shield, v:{roll:0, pitch:0, yaw:0, lean:0, air:0}};
}

// 파티클: 점 스프라이트 (크기·투명도 하나씩), 더하기(불꽃)·보통(연기) 두 묶음 + 스키드 자국
function ktFxInit(){
  const mk = (max, add) => {
    const g = new THREE.BufferGeometry(), pos = new Float32Array(max*3), col = new Float32Array(max*4), size = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('col', new THREE.BufferAttribute(col, 4)); g.setAttribute('size', new THREE.BufferAttribute(size, 1));
    const m = new THREE.ShaderMaterial({transparent:true, depthWrite:false, blending:add ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms:{sc:{value:600}},
      vertexShader:'attribute float size;attribute vec4 col;varying vec4 vc;uniform float sc;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_PointSize=size*sc/-mv.z;vc=col;}',
      fragmentShader:'varying vec4 vc;void main(){float d=length(gl_PointCoord-.5);float a=smoothstep(.5,.12,d);gl_FragColor=vec4(vc.rgb,vc.a*a);\n#include <colorspace_fragment>\n}'});
    const p = new THREE.Points(g, m); p.frustumCulled = false;
    return {p, g, pos, col, size, max, list:[], m};
  };
  R3.fxA = mk(1400, true); R3.fxB = mk(700, false);
  const SK = 1600, sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SK*18), 3));
  R3.skid = {m:new THREE.Mesh(sg, new THREE.MeshBasicMaterial({color:0x101014, transparent:true, opacity:.45, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-4})), g:sg, n:0, max:SK, used:0};
  R3.skid.m.frustumCulled = false;
  R3.fxObj = new THREE.Group(); R3.fxObj.add(R3.fxA.p, R3.fxB.p, R3.skid.m);
}
function ktFxClear(){ R3.fxA.list = []; R3.fxB.list = []; R3.skid.used = 0; R3.skid.g.attributes.position.array.fill(0); R3.skid.g.attributes.position.needsUpdate = true; for(const k of R3.karts) k.sk = null; }
function ktEmit(S, x, y, z, vx, vy, vz, life, size, c, a = 1, grav = 0, grow = 0){ if(S.list.length < S.max) S.list.push({x, y, z, vx, vy, vz, life, l0:life, size, r:c[0], g:c[1], b:c[2], a, grav, grow}); }
function ktFxStep(S, dt){
  let n = 0;
  for(const q of S.list){
    q.life -= dt; if(q.life <= 0) continue;
    q.vy -= q.grav*dt; q.x += q.vx*dt; q.y += q.vy*dt; q.z += q.vz*dt; q.size += q.grow*dt;
    if(q.y < .05 && q.grav){ q.y = .05; q.vy *= -.3; }
    const f = q.life/q.l0; S.pos[n*3] = q.x; S.pos[n*3+1] = q.y; S.pos[n*3+2] = q.z; S.col[n*4] = q.r; S.col[n*4+1] = q.g; S.col[n*4+2] = q.b; S.col[n*4+3] = q.a*Math.min(1, f*2); S.size[n] = q.size;
    S.list[n++] = q;
  }
  S.list.length = n; S.g.setDrawRange(0, n);
  for(const k of ['position', 'col', 'size']) S.g.attributes[k].needsUpdate = true;
}
function ktSkid(x0, z0, x1, z1, y){   // 바닥 스키드 자국 한 칸
  const K = R3.skid, a = K.g.attributes.position.array, dx = x1-x0, dz = z1-z0, l = Math.hypot(dx, dz) || 1, nx = -dz/l*.13, nz = dx/l*.13, o = K.n*18, yy = y + .03;
  a.set([x0-nx, yy, z0-nz, x1-nx, yy, z1-nz, x1+nx, yy, z1+nz, x0-nx, yy, z0-nz, x1+nx, yy, z1+nz, x0+nx, yy, z0+nz], o);
  K.n = (K.n + 1) % K.max; K.used = Math.min(K.max, K.used + 1); K.dirty = 1;
}
const KT_TIER = [[1, 1, 1], [.35, .7, 1.6], [1.7, .75, .2], [1.3, .45, 1.9]];
function ktBurst(p, kind){
  if(!R3 || !p) return;
  const A = R3.fxA, B = R3.fxB, r = (a = 1) => (Math.random() - .5)*2*a;
  if(kind === 'hit'){ for(let i=0; i<26; i++) ktEmit(B, p.x, p.y + .8, p.z, r(5), 3 + Math.random()*5, r(5), .9, .5, [.45, .75, 1], .8, 14); for(let i=0; i<12; i++) ktEmit(A, p.x, p.y + 1.6, p.z, r(3), 2 + r(1), r(3), .8, .45, [1.6, 1.4, .3]); }
  else if(kind === 'shield') for(let i=0; i<30; i++) ktEmit(A, p.x + r(1.5), p.y + .8 + r(1), p.z + r(1.5), r(4), r(4), r(4), .6, .4, [.4, 1.4, 1.8]);
  else if(kind === 'box') for(let i=0; i<24; i++){ const c = new THREE.Color().setHSL(Math.random(), 1, .6); ktEmit(A, p.x, p.y + 1.1, p.z, r(6), Math.random()*6, r(6), .7, .35, [c.r*1.5, c.g*1.5, c.b*1.5], 1, 9); }
}

// ---------- 그리기 ----------
const ktCam = {x:0, y:0, z:0, h:0, fov:66, init:0};
function ktDraw(a){
  const [W, H] = fitRect(ktHud, ktH), X = ktH;
  X.clearRect(0, 0, W, H);
  if(ktErr || !R3){
    X.fillStyle = '#0d1013'; X.fillRect(0, 0, W, H);
    ktHudT(W/2, H/2, ktErr || '3D 카트 불러오는 중…', 18, ktErr ? '#ffb0a0' : '#fff');
    if(!ktErr) ktHudT(W/2, H/2 + 30, '처음 한 번은 몇 초 걸려요', 13, '#aaa');
    return;
  }
  const rt = performance.now(), dt = ktPrevT ? Math.min(.1, (rt - ktPrevT)/1000) : .016; ktPrevT = rt;
  const pr = Math.min(devicePixelRatio || 1, R3.hq ? 1.5 : 1), cw = ktCv.clientWidth, ch = ktCv.clientHeight, key = `${cw}x${ch}x${pr}`;
  if(R3.size !== key){ R3.size = key; R3.r.setPixelRatio(pr); R3.r.setSize(cw, ch, false); R3.composer.setPixelRatio(pr); R3.composer.setSize(cw, ch); R3.cam.aspect = cw/ch; R3.cam.updateProjectionMatrix(); R3.fxA.m.uniforms.sc.value = R3.fxB.m.uniforms.sc.value = ch*pr*.9; }
  if(!G){ R3.r.setClearColor(0x0d1013); R3.r.clear(); ktHudT(W/2, H/2, '방장이 경주를 여는 중…', 20, '#fff'); return; }
  const T = G.T;
  if(R3.worldOf !== T) ktWorld(T);
  while(R3.karts.length < G.K.length){ const k = ktKartMesh(R3.karts.length); R3.karts.push(k); R3.world.add(k.g); }
  const me = G.K[ktMeI], A = R3.fxA, B = R3.fxB, th = T.def.theme;
  // 카트: 스텝 사이 보간 + 기울기·바퀴·불꽃·방패
  R3.karts.forEach((k, i) => {
    const p = G.K[i]; k.g.visible = !!p; if(!p) return;
    const x = p.ox + (p.x - p.ox)*a, z = p.oz + (p.z - p.oz)*a, y = (p.oy ?? p.y) + (p.y - (p.oy ?? p.y))*a, h = p.oh + ktAng(p.h - p.oh)*a, v = k.v, sm = 1 - Math.exp(-dt*10);
    p.dx = x; p.dy = y; p.dz = z;
    v.roll += ((p.drift ? -p.drift*.13 : 0) - p.st*.04 - v.roll)*sm; v.yaw += ((p.drift ? p.drift*.22 : 0) - v.yaw)*sm;
    v.pitch += ((p.air ? ktCl(p.vy*.05, -.3, .3) : 0) - v.pitch)*sm; v.lean += (p.st*.22 + (p.drift ? p.drift*.12 : 0) - v.lean)*sm;
    const hop = p.hop > 0 ? Math.sin(p.hop/10*Math.PI)*.35 : 0, spin = p.spin > 0 ? (70 - p.spin)*.32 : 0;
    k.g.position.set(x, y + hop, z); k.g.rotation.set(v.roll, -(h + v.yaw + spin), v.pitch);
    for(const w of k.wheels) w.rotation.z = -p.wh;
    for(const s of k.steer) s.rotation.y = -(p.drift ? -p.drift*.35 : p.st*.45);
    k.drv.rotation.x = v.lean; k.drv.rotation.z = -Math.min(.15, Math.hypot(p.vx, p.vz)*.004);
    k.flame.visible = p.boost > 0; if(p.boost > 0) k.flame.scale.set(1 + Math.random()*.5, 1, 1);
    k.shield.visible = p.shield > 0; k.shield.rotation.y = rt*.002;
    k.g.visible = !(p.ghost > 0 && (rt/80 | 0) % 2);
    // 효과: 드리프트 불꽃·연기·스키드, 부스터 불꽃, 풀밭 흙
    const near = Math.hypot(x - me.dx, z - me.dz) < 70, sp = Math.hypot(p.vx, p.vz);
    if(!near) return;
    k.g.updateMatrixWorld(true);
    const wp = s => V3(-.78, .02, s*.8).applyMatrix4(k.g.matrixWorld), rate = dt*60;
    if(p.drift && !p.air){
      const tier = p.dc >= 2.1 ? 3 : p.dc >= 1.3 ? 2 : p.dc >= .6 ? 1 : 0, ws = [wp(1), wp(-1)];
      k.sk = k.sk || ws.map(w => w.clone());
      ws.forEach((w, j) => { if(w.distanceTo(k.sk[j]) > .35){ ktSkid(k.sk[j].x, k.sk[j].z, w.x, w.z, y); k.sk[j].copy(w); } });
      for(const w of ws){
        if(Math.random() < .5*rate) ktEmit(B, w.x, w.y + .2, w.z, (Math.random()-.5)*2, 1 + Math.random(), (Math.random()-.5)*2, 1.1, .9, th === 1 ? [.95, .97, 1] : [.82, .82, .85], .35, 0, 1.6);
        if(tier) for(let j=0; j < 2*rate; j++) ktEmit(A, w.x, w.y + .15, w.z, -p.vx*.15 + (Math.random()-.5)*6, 2 + Math.random()*4, -p.vz*.15 + (Math.random()-.5)*6, .3, .13, KT_TIER[tier].map(c => c*1.4), 1, 18);
      }
    } else k.sk = null;
    if(p.boost > 0){
      const e = V3(-1.9, .62, 0).applyMatrix4(k.g.matrixWorld);
      for(let j=0; j < 3*rate; j++) ktEmit(A, e.x, e.y, e.z, -Math.cos(h)*8 + (Math.random()-.5)*2, Math.random(), -Math.sin(h)*8 + (Math.random()-.5)*2, .25, .55, Math.random() < .5 ? [1.8, .7, .15] : [1.6, 1.3, .4]);
    }
    if(!p.air && sp > 8 && Math.abs(p.lat) > T.hw + 1.3 && Math.random() < .6*rate){ const w = wp(Math.random() < .5 ? 1 : -1); ktEmit(B, w.x, w.y + .2, w.z, (Math.random()-.5)*3, 2 + Math.random()*2, (Math.random()-.5)*3, .6, .35, th === 0 ? [.35, .55, .2] : th === 1 ? [.95, .97, 1] : [.5, .42, .35], .8, 12); }
    if(v.air && !p.air) for(let j=0; j<14; j++) ktEmit(B, x + (Math.random()-.5)*2, y + .2, z + (Math.random()-.5)*2, (Math.random()-.5)*5, 1 + Math.random()*2, (Math.random()-.5)*5, .8, 1, th === 1 ? [1, 1, 1] : [.75, .72, .66], .45, 0, 2);
    v.air = p.air;
  });
  // 아이템 상자·함정·꿀벌
  const hue = (rt*.0001) % 1;
  R3.kc.boxOutM.color.setHSL(hue, .8, .7); R3.kc.boxOutM.emissive.setHSL(hue, .9, .5);
  G.box.forEach((b, i) => { const g = R3.boxes[i]; if(!g) return; const s = b.t > 0 ? (b.t < 20 ? 1 - b.t/20 : 0) : 1; g.visible = s > 0; g.scale.setScalar(s); g.rotation.set(rt*.0007 + i, rt*.0012 + i, 0); g.position.y = b.y + 1.1 + Math.sin(rt*.003 + i)*.15; });
  const used = {2:0, 3:0};
  for(const e of G.ent){
    const pool = R3.ents[e.t]; let o = pool[used[e.t]];
    if(!o){
      o = new THREE.Group();
      if(e.t === 2){ o.add(ktMesh(R3.kc.ball, R3.kc.ballM, true), ktMesh(R3.kc.knot, R3.kc.ballM)); }
      else { o.add(ktMesh(R3.kc.bee, R3.kc.beeM, true)); for(const s of [-1, 1]){ const w = new THREE.Mesh(R3.kc.wing, R3.kc.wingM); w.position.set(0, .35, s*.3); o.add(w); } }
      pool.push(o); R3.world.add(o);
    }
    used[e.t]++; o.visible = true;
    if(e.t === 2){ const w = 1 + Math.sin(rt*.008)*.06; o.position.set(e.x, e.y + .75, e.z); o.scale.set(w, 2 - w, w); }
    else { o.position.set(e.x, e.y + Math.sin(rt*.02)*.15, e.z); o.rotation.y = -(e.h || 0); o.children[1].rotation.x = Math.sin(rt*.06)*.8; o.children[2].rotation.x = -Math.sin(rt*.06)*.8; if(Math.random() < .5) ktEmit(A, e.x, e.y, e.z, 0, .5, 0, .4, .25, [1.6, 1.3, .3]); }
  }
  for(const t of [2, 3]) R3.ents[t].forEach((o, i) => { if(i >= used[t]) o.visible = false; });
  // 완주 꽃가루
  if(fx.conf > 0){ fx.conf -= dt; for(let j=0; j<4; j++){ const c = new THREE.Color().setHSL(Math.random(), .9, .6); ktEmit(B, me.dx + (Math.random()-.5)*14, me.dy + 9, me.dz + (Math.random()-.5)*14, (Math.random()-.5)*2, -2, (Math.random()-.5)*2, 3, .35, [c.r, c.g, c.b], 1, 1.5); } }
  ktFxStep(A, dt); ktFxStep(B, dt);
  if(R3.skid.dirty){ R3.skid.dirty = 0; R3.skid.g.attributes.position.needsUpdate = true; R3.skid.g.setDrawRange(0, R3.skid.used*6); }
  // 카메라: 뒤에서 부드럽게 따라감, 드리프트 때 옆으로 살짝, 부스터 때 시야 넓어짐, 부딪히면 흔들림
  const sp = Math.hypot(me.vx, me.vz), mh = me.oh + ktAng(me.h - me.oh)*a, vh = sp > 4 ? Math.atan2(me.vz, me.vx) : mh;
  const tgt = mh + ktAng(vh - mh)*.55 - (me.drift ? me.drift*.12 : 0);
  if(!ktCam.init || ktCam.of !== G){ Object.assign(ktCam, {h:tgt, y:me.dy + 2.6, init:1, of:G, fov:66}); }
  ktCam.h += ktAng(tgt - ktCam.h)*(1 - Math.exp(-dt*(me.spin ? 1.5 : 5)));
  ktCam.y += (me.dy + 2.5 - ktCam.y)*(1 - Math.exp(-dt*5));
  if(me.bump > 6) fx.shake = Math.max(fx.shake, .5);
  const dist = 6.2 + sp*.035 + (me.boost > 0 ? .8 : 0), f = [Math.cos(ktCam.h), Math.sin(ktCam.h)], sk = fx.shake*.25;
  fx.shake = Math.max(0, fx.shake - dt*2.5);
  const cam = R3.cam;
  cam.position.set(me.dx - f[0]*dist + (Math.random()-.5)*sk, Math.max(ktCam.y, me.dy + 1.4) + (Math.random()-.5)*sk, me.dz - f[1]*dist + (Math.random()-.5)*sk);
  cam.lookAt(me.dx + f[0]*4, me.dy + 1.1, me.dz + f[1]*4);
  const fov = 66 + Math.min(8, sp*.18) + (me.boost > 0 ? 12 : 0);
  ktCam.fov += (fov - ktCam.fov)*(1 - Math.exp(-dt*4)); if(Math.abs(cam.fov - ktCam.fov) > .01){ cam.fov = ktCam.fov; cam.updateProjectionMatrix(); }
  // 해 그림자는 내 카트 주변만, 하늘·눈은 카메라를 따라감
  R3.sun.position.set(me.dx + R3.sunDir.x*100, me.dy + R3.sunDir.y*100, me.dz + R3.sunDir.z*100); R3.sun.target.position.set(me.dx + f[0]*15, me.dy, me.dz + f[1]*15); R3.sun.target.updateMatrixWorld();
  R3.sky.position.copy(cam.position); R3.orb.position.copy(R3.sunDir).multiplyScalar(1000).add(cam.position); if(R3.stars) R3.stars.position.copy(cam.position);
  if(R3.water){ R3.water.offset.x = rt*.00002; R3.water.offset.y = rt*.000013; }
  if(R3.snow){ const s = R3.snow.geometry.attributes.position, ar = s.array; for(let i=0; i<ar.length; i+=3){ ar[i+1] -= dt*3; ar[i] += Math.sin(rt*.001 + i)*dt*.3; if(ar[i+1] < -5) ar[i+1] += 40; } s.needsUpdate = true; R3.snow.position.set(Math.round(cam.position.x/80)*80, cam.position.y - 10, Math.round(cam.position.z/80)*80); }
  R3.r.shadowMap.needsUpdate = R3.hq || (R3.frame = (R3.frame || 0) + 1) % 2 === 0;   // 빠름: 그림자는 두 프레임에 한 번
  if(R3.hq) R3.composer.render(); else R3.r.render(R3.scene, cam);
  ktDrawHud(W, H, dt, me);
}
function ktHudT(x, y, s, size, col, align = 'center', base = 'middle'){
  const X = ktH; X.font = `${size}px Jua, system-ui, sans-serif`; X.textAlign = align; X.textBaseline = base;
  X.lineWidth = Math.max(3, size/7); X.lineJoin = 'round'; X.strokeStyle = 'rgba(0,0,0,.55)'; X.strokeText(s, x, y); X.fillStyle = col; X.fillText(s, x, y);
}
const ktWc = new Map();   // 글자 폭 캐시 (measureText가 매 프레임 비쌈)
function ktMW(t, font){ const k = font + t; let w = ktWc.get(k); if(w === undefined){ if(ktWc.size > 600) ktWc.clear(); ktH.font = font; w = ktH.measureText(t).width; ktWc.set(k, w); } return w; }
function ktRound(X, x, y, w, h, r, fill){ X.beginPath(); X.roundRect(x, y, w, h, r); X.fillStyle = fill; X.fill(); }
function ktItemIcon(X, it, x, y, s){   // 아이템 그림 (HUD)
  X.save(); X.translate(x, y); X.scale(s, s);
  if(it === 1){ const g = X.createLinearGradient(0, -20, 0, 20); g.addColorStop(0, '#ffe36e'); g.addColorStop(1, '#ff6a1a'); X.fillStyle = g; X.beginPath(); X.moveTo(-16, 16); X.lineTo(0, -20); X.lineTo(16, 16); X.lineTo(0, 6); X.closePath(); X.fill(); X.fillStyle = '#fff6c0'; X.beginPath(); X.moveTo(-6, 8); X.lineTo(0, -6); X.lineTo(6, 8); X.lineTo(0, 3); X.fill(); }
  else if(it === 2){ const g = X.createRadialGradient(-6, -8, 2, 0, 0, 18); g.addColorStop(0, '#d8f3ff'); g.addColorStop(1, '#2d9ce8'); X.fillStyle = g; X.beginPath(); X.ellipse(0, 2, 15, 17, 0, 0, 7); X.fill(); X.fillStyle = '#2d9ce8'; X.beginPath(); X.moveTo(-4, -16); X.lineTo(4, -16); X.lineTo(0, -12); X.fill(); }
  else if(it === 3){ X.fillStyle = 'rgba(255,255,255,.75)'; X.beginPath(); X.ellipse(-4, -12, 6, 10, -.5, 0, 7); X.ellipse(6, -12, 6, 10, .5, 0, 7); X.fill(); X.fillStyle = '#ffc81e'; X.beginPath(); X.ellipse(0, 2, 17, 12, 0, 0, 7); X.fill(); X.fillStyle = '#1d1d1d'; X.fillRect(-6, -9, 4, 22); X.fillRect(3, -10, 4, 23); X.beginPath(); X.moveTo(-17, 2); X.lineTo(-24, 0); X.lineTo(-17, -2); X.fill(); X.beginPath(); X.arc(11, -1, 2.2, 0, 7); X.fill(); }
  else if(it === 4){ const g = X.createRadialGradient(-5, -6, 2, 0, 0, 18); g.addColorStop(0, 'rgba(220,255,255,.95)'); g.addColorStop(1, 'rgba(40,190,230,.6)'); X.fillStyle = g; X.beginPath(); X.arc(0, 0, 17, 0, 7); X.fill(); X.strokeStyle = '#bff6ff'; X.lineWidth = 2.5; X.stroke(); X.fillStyle = '#fff'; X.beginPath(); X.moveTo(0, -9); X.lineTo(8, -5); X.lineTo(6, 6); X.lineTo(0, 10); X.lineTo(-6, 6); X.lineTo(-8, -5); X.fill(); }
  X.restore();
}
const ktV = {x:0, y:0, z:0};
function ktDrawHud(W, H, dt, me){
  const X = ktH, S = Math.max(.7, W/1000), N = G.T.N, n = G.K.length, pad = 16*S, cam = R3.cam, v = new THREE.Vector3(), k60 = dt*60;
  // 부스터 속도선
  if(me.boost > 0){ X.strokeStyle = 'rgba(255,255,255,.35)'; X.lineWidth = 2*S; X.beginPath(); for(let i=0; i<26; i++){ const a = Math.random()*7, r0 = (.35 + Math.random()*.2)*W, r1 = r0 + (40 + Math.random()*90)*S; X.moveTo(W/2 + Math.cos(a)*r0, H*.55 + Math.sin(a)*r0*.6); X.lineTo(W/2 + Math.cos(a)*r1, H*.55 + Math.sin(a)*r1*.6); } X.stroke(); }
  // 다른 카트 이름표
  for(const p of G.K) if(p !== me){
    v.set(p.dx, p.dy + 2.5, p.dz).project(cam); const d = Math.hypot(p.dx - me.dx, p.dz - me.dz);
    if(v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 && d < 90){
      const x = (v.x*.5 + .5)*W, y = (.5 - v.y*.5)*H, s = Math.round(ktCl(30/d, .55, 1)*S*20)/20, t = ktName(p.i), w = ktMW(t, `${13*s}px Jua, system-ui, sans-serif`) + 14*s;
      ktRound(X, x - w/2, y - 11*s, w, 20*s, 10*s, 'rgba(10,12,16,.55)'); X.fillStyle = KT_COL[p.i % 8]; X.beginPath(); X.arc(x - w/2 + 8*s, y - 1*s, 3.5*s, 0, 7); X.fill(); ktHudT(x + 4*s, y, t, 13*s, '#fff');
    }
  }
  // 왼쪽 위: 순위·바퀴·시간
  const lap = ktCl(Math.floor(Math.max(0, me.prog)/N) + 1, 1, G.laps), rc = me.rank === 1 ? '#ffd34a' : me.rank === 2 ? '#e3e8ee' : me.rank === 3 ? '#ffb07a' : '#fff';
  if(lap > fx.lap && !me.fin){ fx.lap = lap; ktNote(lap === G.laps ? '마지막 바퀴!' : `${lap}바퀴째`, lap === G.laps ? '#ff8a7a' : '#fff', 110); }
  ktRound(X, pad, pad, 190*S, 104*S, 14*S, 'rgba(10,12,16,.5)');
  ktHudT(pad + 14*S, pad + 52*S, me.rank, 62*S, rc, 'left', 'alphabetic'); const rw = ktMW(String(me.rank), `${62*S}px Jua, system-ui, sans-serif`);
  ktHudT(pad + 18*S + rw, pad + 52*S, `등 / ${n}`, 20*S, '#ddd', 'left', 'alphabetic');
  ktHudT(pad + 14*S, pad + 76*S, `바퀴 ${lap} / ${G.laps}`, 17*S, '#fff', 'left');
  ktHudT(pad + 14*S, pad + 94*S, ktTime(me.fin || G.t), 14*S, '#cfd6dd', 'left');
  // 오른쪽 위: 아이템 두 칸 + 부스터 게이지
  const ix = W - pad - 76*S;
  ktRound(X, ix, pad, 76*S, 76*S, 16*S, 'rgba(10,12,16,.55)'); ktRound(X, ix - 58*S, pad + 6*S, 50*S, 50*S, 12*S, 'rgba(10,12,16,.45)');
  X.strokeStyle = 'rgba(255,255,255,.5)'; X.lineWidth = 2; X.beginPath(); X.roundRect(ix, pad, 76*S, 76*S, 16*S); X.stroke();
  if(me.items[0]) ktItemIcon(X, me.items[0], ix + 38*S, pad + 38*S, 1.45*S);
  if(me.items[1]) ktItemIcon(X, me.items[1], ix - 33*S, pad + 31*S, .95*S);
  if(me.items[0]) ktHudT(ix + 38*S, pad + 90*S, KT_ITN[me.items[0]] + ' (Z)', 13*S, '#fff');
  const gy = pad + 104*S, gw = 134*S;
  ktRound(X, W - pad - gw, gy, gw, 14*S, 7*S, 'rgba(10,12,16,.6)');
  if(me.gauge > 0){ const g = X.createLinearGradient(W - pad - gw, 0, W - pad, 0); g.addColorStop(0, '#ffb347'); g.addColorStop(1, '#ff5a3c'); ktRound(X, W - pad - gw + 2, gy + 2, (gw - 4)*me.gauge, 10*S, 5*S, g); }
  ktHudT(W - pad - gw/2, gy + 26*S, '부스터 게이지', 11*S, '#ddd');
  // 아래 가운데: 드리프트 충전 (3단)
  if(me.drift){
    const bw = 220*S, bx = W/2 - bw/2, by = H - 52*S, tc = ['#6ec1ff', '#ffa23a', '#d58bff'], lim = [.6, 1.3, 2.1];
    ktRound(X, bx - 6*S, by - 6*S, bw + 12*S, 26*S, 12*S, 'rgba(10,12,16,.55)');
    for(let j=0; j<3; j++){ const a0 = j ? lim[j-1] : 0, f = ktCl((me.dc - a0)/(lim[j] - a0), 0, 1), x = bx + j*bw/3 + 2; ktRound(X, x, by, bw/3 - 4, 14*S, 6*S, 'rgba(255,255,255,.12)'); if(f > 0) ktRound(X, x, by, (bw/3 - 4)*f, 14*S, 6*S, tc[j]); }
    ktHudT(W/2, by - 16*S, '드리프트!', 15*S, me.dc >= 2.1 ? tc[2] : me.dc >= 1.3 ? tc[1] : me.dc >= .6 ? tc[0] : '#fff');
  }
  // 왼쪽 아래: 속도
  const kmh = Math.round(Math.hypot(me.vx, me.vz)*4.2);
  ktHudT(pad + 8*S, H - pad - 6*S, kmh, 44*S, me.boost > 0 ? '#ffb347' : '#fff', 'left', 'alphabetic');
  ktHudT(pad + 14*S + ktMW(String(kmh), `${44*S}px Jua, system-ui, sans-serif`), H - pad - 8*S, 'km/h', 14*S, '#ddd', 'left', 'alphabetic');
  // 오른쪽 아래: 미니맵
  const M = R3.mini, ms = 1*S, mx0 = W - pad - 170*ms, my0 = H - pad - 170*ms;
  X.globalAlpha = .9; X.drawImage(M.c, mx0, my0, 170*ms, 170*ms); X.globalAlpha = 1;
  for(const p of [...G.K].reverse()){ const x = mx0 + (M.ox + (p.dx - M.x0)*M.ms)*ms, y = my0 + (M.oz + (p.dz - M.z0)*M.ms)*ms; X.fillStyle = KT_COL[p.i % 8]; X.beginPath(); X.arc(x, y, (p === me ? 6 : 4.2)*S, 0, 7); X.fill(); X.strokeStyle = p === me ? '#fff' : 'rgba(0,0,0,.6)'; X.lineWidth = p === me ? 2.5 : 1.2; X.stroke(); }
  // 가운데: 출발 신호·알림·역주행
  if(G.t <= 50){
    const c = G.t <= 0 ? Math.ceil(-G.t/60) : 0, ph = G.t <= 0 ? (-G.t % 60)/60 : 1 - G.t/50;
    if(c > 0 || G.t > 0){ ktHudT(W/2, H*.36, c > 0 ? c : '출발!', (c > 0 ? 96 : 84)*S*(1 + (c > 0 ? ph*.25 : 0)), c > 0 ? ['', '#7dff8a', '#ffd34a', '#ff7a6a'][c] : '#7dff8a'); }
    if(G.t <= 0){ [0, 1, 2].forEach(j => { X.fillStyle = 'rgba(10,12,16,.6)'; X.beginPath(); X.arc(W/2 + (j-1)*44*S, H*.2, 17*S, 0, 7); X.fill(); X.fillStyle = j < 4 - c ? ['', '#7dff8a', '#ffd34a', '#ff5a4a'][c] : '#333'; X.beginPath(); X.arc(W/2 + (j-1)*44*S, H*.2, 13*S, 0, 7); X.fill(); }); ktHudT(W/2, H*.5, '↑ 신호에 맞춰 누르면 출발 부스터!', 15*S, '#eee'); }
  }
  fx.note.forEach((o, j) => { const al = Math.min(1, o.t/20), up = (1 - o.t/o.t0)*10*S; X.globalAlpha = al; ktHudT(W/2, H*.3 + j*34*S - up, o.s, (j ? 20 : 30)*S, o.col); X.globalAlpha = 1; o.t -= k60; });
  fx.note = fx.note.filter(o => o.t > 0);
  if(me.wrong > 40 && !me.fin) ktHudT(W/2, H*.44, '역주행! 돌아서 가요 (R 트랙 복귀)', 22*S, '#ff7a6a');
  if(me.fin && !G.over) ktHudT(W/2, H*.6, '완주! 다른 카트를 기다리는 중…', 17*S, '#fff');
  if(G.over) ktBoard(W, H, S, me);
}
function ktBoard(W, H, S, me){   // 결과표
  const X = ktH, ps = [...G.K].sort((a, b) => a.rank - b.rank), w = 380*S, h = (96 + ps.length*30)*S, x0 = (W - w)/2, y0 = (H - h)/2;
  ktRound(X, x0, y0, w, h, 18*S, 'rgba(12,14,18,.86)');
  ktHudT(W/2, y0 + 32*S, me.rank === 1 ? '우승! 🏁' : `${me.rank}등으로 완주`, 28*S, me.rank === 1 ? '#ffd34a' : '#fff');
  ps.forEach((p, r) => {
    const y = y0 + (70 + r*30)*S, mine = p === me;
    if(mine) ktRound(X, x0 + 12*S, y - 13*S, w - 24*S, 26*S, 8*S, 'rgba(212,162,76,.3)');
    ktHudT(x0 + 34*S, y, `${p.rank}`, 18*S, r === 0 ? '#ffd34a' : '#eee');
    X.fillStyle = KT_COL[p.i % 8]; X.beginPath(); X.arc(x0 + 62*S, y, 7*S, 0, 7); X.fill();
    ktHudT(x0 + 78*S, y, ktName(p.i), 17*S, mine ? '#ffd34a' : '#eee', 'left');
    ktHudT(x0 + w - 24*S, y, p.fin ? ktTime(p.fin) : '-', 16*S, '#cfd6dd', 'right');
  });
  ktHudT(W/2, y0 + h - 16*S, `곧 다음 경주 · '다시' 버튼으로 바로 시작`, 12*S, '#aaa');
}
addEventListener('resize', () => { if(!$('#view-kart').hidden) ktDraw(0); });
ktNew();
})();
