/* ================= 미식축구 ================= */
// 실시간 5:5, 플레이 중에만 흐르는 1분 30초. 좌표는 야드: x 0~120(엔드존 10씩, 빨강은 → 공격), y 0~53.3
// 온라인은 배구처럼 방장이 물리를 돌리고 상태를 보내고, 손님은 키 입력만 보냄 (메시지 접두사 f)
addGame({
  id:'football', title:'미식축구', desc:'패스·러닝·다이브 태클, 4번 안에 10야드', tag:'AI · 친구 대전', wide:true, keys:true,
  svg:`<svg viewBox="0 0 160 110"><rect width="160" height="110" fill="#3b8436"/><rect width="18" height="110" fill="#d9473b"/><rect x="142" width="18" height="110" fill="#2f74d0"/>
    <g stroke="#fff" stroke-opacity=".75" stroke-width="1.2"><line x1="18" y1="0" x2="18" y2="110"/><line x1="43" y1="0" x2="43" y2="110"/><line x1="68" y1="0" x2="68" y2="110"/><line x1="93" y1="0" x2="93" y2="110"/><line x1="118" y1="0" x2="118" y2="110"/><line x1="142" y1="0" x2="142" y2="110"/></g>
    <line x1="58" y1="0" x2="58" y2="110" stroke="#4aa3ff" stroke-width="2.5"/><line x1="104" y1="0" x2="104" y2="110" stroke="#f5d020" stroke-width="2.5"/>
    <path d="M48 58 Q80 6 112 34" fill="none" stroke="#fff" stroke-width="1.5" stroke-dasharray="3 3"/>
    <g stroke="#fff" stroke-width="1.5"><circle cx="48" cy="58" r="6" fill="#d9473b"/><circle cx="54" cy="24" r="6" fill="#d9473b"/><circle cx="54" cy="90" r="6" fill="#d9473b"/><circle cx="64" cy="58" r="6" fill="#2f74d0"/><circle cx="72" cy="28" r="6" fill="#2f74d0"/><circle cx="74" cy="86" r="6" fill="#2f74d0"/><circle cx="118" cy="40" r="6" fill="#d9473b"/></g>
    <g transform="rotate(-25 112 30)"><ellipse cx="112" cy="30" rx="8" ry="5" fill="#8a4b20" stroke="#3a1d0a"/><line x1="108" y1="30" x2="116" y2="30" stroke="#fff" stroke-width="1.2"/></g></svg>`,
  html:`<div class="board-box"><canvas class="board" id="fCanvas" style="aspect-ratio:70/59;max-height:74vh;border-radius:10px;cursor:default" aria-label="미식축구 경기장"></canvas></div>
    <aside class="side">
      <div class="score" id="fScore"></div>
      <div class="status" id="fStatus"><div class="who"></div><div class="sub"></div></div>
      <div class="group"><span class="label">AI 난이도</span>
        <div class="seg" id="fLevel"><button data-v="0" aria-pressed="true">쉬움</button><button data-v="1">보통</button><button data-v="2">어려움</button></div></div>
      <div class="group"><span class="label">내 팀</span>
        <div class="seg" id="fSide" data-side><button data-v="1" aria-pressed="true">빨강 (→ 공격)</button><button data-v="2">파랑 (← 공격)</button></div></div>
      <div class="row"><button class="btn primary" id="fNew">새 경기</button></div>
      <div class="tally" id="fTally"></div>
      <div class="note"><b>방향키</b> 이동. 공격: 공 가진 선수(패스가 날아가는 동안엔 받을 리시버)를 조작 · <b>S</b> 패스(누른 방향 리시버, 방향 없으면 가장 빈 리시버 · 파란 선 넘기 전만) · <b>D</b> 스핀(잠깐 태클 회피). 수비: <b>A</b> 다이브 태클 · <b>Q</b> 공에 가까운 선수로 바꾸기. 4번 안에 노란 선을 넘으면 퍼스트 다운, 엔드존에 들어가면 터치다운 7점. 시계는 플레이 중에만 흘러요.</div>
    </aside>`,
  show:() => { fDraw(); fStart(); },
  reset:() => fNew()
});

const fCv = $('#fCanvas'), fctx = fCv.getContext('2d');
const FL = 120, FW = 53.3, FCY = FW/2, FPR = .9, FMARG = 3.2, F_MATCH = 90*60, F_SNAP = 60, F_DEAD = 110;
const F_SPD = {QB:.12, OL:.1, WR:.14, RB:.135, DL:.115, CB:.13, LB:.125, S:.13};   // 야드/스텝
// 루트: [이름, [[앞으로, 바깥쪽], …], 끝나면 멈춤]
const F_ROUTES = [['고', [[30,0]]], ['슬랜트', [[3,0],[16,-12]]], ['아웃', [[8,0],[8,14]]], ['컬', [[11,0],[8,-1]], true], ['포스트', [[11,0],[32,-13]]]];
const F_RB_ROUTES = [['플랫', [[1,0],[4,10]]], ['컬', [[6,0],[5,-1]], true]];
let fp, fb, fScore, fTime, fOff, fLos, fLine, fDown, fPhase = 'set', fPhT, fPlayT, fMsg = null, fMsgT = 0, fNext, fCtl = [0,0,0], fPrev = [null,{},{}], fRemote = {}, fHumanTeam = [false,false,false], fCam = 60;
let fFx = {key:'', shake:0, flash:0, conf:[], hint:0, hintK:'', hintOff:0, last:0}, fStop = 0;   // 화면 효과(그리기 쪽에서만, 손님도 상태 변화로 계산)
let fLoopOn = false, fLast = 0, fAcc = 0, fFrame = 0, fSent = '';
const fT = {w:0,l:0,d:0};
const fLevel = seg($('#fLevel'), ()=>{}), fSide = seg($('#fSide'), v => { if(online) netSide(+v); else fNew(); });
const fHuman = () => online ? online.me : +fSide();
const fDir = c => c===1 ? 1 : -1;
const fRole = p => (p.c===fOff ? ['QB','OL','WR','WR','RB'] : ['DL','CB','CB','LB','S'])[p.n];
const fGoal = c => c===1 ? FL-10 : 10;                       // c팀이 넘으면 터치다운
const fOwnZone = (c, x) => c===1 ? x < 10 : x > FL-10;        // c팀 자기 엔드존
const fCarrier = () => fb.own >= 0 ? fp[fb.own] : null;
const fStartOf = c => [c, c===1 ? 35 : 85, 1, c===1 ? 45 : 75];   // 자기 25야드에서 1다운
const fDownTxt = ([c, spot, down, line]) => `${down}다운 · ${line===fGoal(c) ? '골까지 ' : ''}${Math.max(1, Math.round(Math.abs(line-spot)))}야드`;

// 줄 서기: 공격 QB·블로커·WR 2·RB, 수비 러셔·코너백 2·LB·세이프티
function fLineup(off, los, down, line){
  fOff = off; fLos = los; fDown = down; fLine = off===1 ? Math.min(line, FL-10) : Math.max(line, 10);
  const d = fDir(off), O = [[-5,0],[-1.2,0],[-1.2,-14],[-1.2,14],[-7,2.5]], D = [[1.6,0],[6,-14],[6,14],[5,0],[13,0]];
  fp = [];
  for(const c of [1,2]) for(let n=0;n<5;n++){
    const [ax0, ay] = (c===off ? O : D)[n], ax = c===off ? Math.max(ax0, 1 - Math.abs(los-fGoal(3-off))) : ax0;   // 자기 엔드존엔 안 섬
    fp.push({x:clamp(los + d*ax, .5, FL-.5), y:FCY + ay, vx:0, vy:0, fx:fDir(c), fy:0, c, n, stun:0, dive:0, spin:0, spinCd:0, tk:0, blk:0, scr:false, route:null});
  }
  for(const n of [2,3,4]){   // 리시버마다 무작위 루트
    const p = fp[(off-1)*5+n], s = Math.sign(p.y-FCY) || 1, R = n===4 ? F_RB_ROUTES : F_ROUTES, [, pts, stop] = R[Math.random()*R.length|0];
    p.route = {sx:p.x, sy:p.y, k:0, stop, pts:pts.map(([f, l]) => [clamp(p.x + d*f, .5, FL-.5), clamp(p.y + s*l, 1, FW-1)])};
  }
  const qb = (off-1)*5;
  fb = {own:qb, x:fp[qb].x, y:fp[qb].y, z:0, thr:0, tgt:-1};
  fPhase = 'set'; fPhT = F_SNAP; fPlayT = 0;
  fCtl = [0, 3, 8]; fCtl[off] = qb;   // 수비는 LB부터
}
function fNew(){ fScore = [0,0,0]; fTime = F_MATCH; fMsg = null; fMsgT = 0; fLineup(...fStartOf(1)); fUpdate(); }

const fMyIn = () => ({x:keys.has('ArrowRight') - keys.has('ArrowLeft'), y:keys.has('ArrowDown') - keys.has('ArrowUp'),
  s:keys.has('KeyS'), d:keys.has('KeyD'), a:keys.has('KeyA'), q:keys.has('KeyQ')});
function fInputs(){
  const r = [null, null, null];
  if(online){ r[online.me] = fMyIn(); r[3-online.me] = fRemote; } else r[fHuman()] = fMyIn();
  return r;
}

// 패스
const fOpen = r => Math.min(...fp.filter(q => q.c!==r.c && !q.stun).map(q => hyp(q.x-r.x, q.y-r.y)), 99);
function fBestRec(c){   // 가장 비고 앞쪽에 있는 리시버 [번호, 빈 거리]
  let best = -1, bv = -Infinity, bo = 0;
  for(const n of [2,3,4]){
    const i = (c-1)*5+n, r = fp[i]; if(r.stun) continue;
    const o = fOpen(r), v = Math.min(o, 8) + (r.x-fLos)*fDir(c)*.08;
    if(v > bv){ bv = v; best = i; bo = o; }
  }
  return [best, bo];
}
function fPassTgt(i, ix, iy){   // S를 누르면 받을 리시버 (방향키 쪽, 없으면 가장 빈 리시버)
  const q = fp[i], l = hyp(ix, iy);
  let tgt = fBestRec(q.c)[0], bv = -Infinity;
  if(l) for(const n of [2,3,4]){
    const r = fp[(q.c-1)*5+n], dx = r.x-q.x, dy = r.y-q.y, d = hyp(dx, dy) || 1, v = (dx*ix + dy*iy)/l/d - d*.004;
    if(v > bv){ bv = v; tgt = (q.c-1)*5+n; }
  }
  return tgt;
}
function fPass(i, ix, iy, err){ const tgt = fPassTgt(i, ix, iy); if(tgt >= 0) fThrow(i, tgt, err); }
function fThrow(i, tgt, err){   // 리시버가 지금처럼 달린다고 보고 앞질러 던짐
  const q = fp[i], r = fp[tgt]; let tx = r.x, ty = r.y, T = 20;
  for(let k=0;k<3;k++){ tx = r.x + r.vx*T; ty = r.y + r.vy*T; T = 12 + hyp(tx-q.x, ty-q.y)*1.9; }
  const a = Math.random()*7, e = err*Math.random(), d = hyp(tx-q.x, ty-q.y);
  tx += Math.cos(a)*e; ty += Math.sin(a)*e;
  fb = {own:-1, sx:q.x, sy:q.y, tx, ty, t:0, T:Math.round(T), h:1.5 + d*.13, thr:q.c, tgt, x:q.x, y:q.y, z:1.5};
  fPhase = 'air';
  if(fHumanTeam[q.c]) fCtl[q.c] = tgt;
}
function fCatch(i){ const p = fp[i]; fb = {own:i, x:p.x, y:p.y, z:0, thr:fb.thr, tgt:-1}; fPhase = 'run'; if(fHumanTeam[p.c]) fCtl[p.c] = i; }
function fLand(){   // 착지점 근처 가장 가까운 선수. 수비면 인터셉트 확률
  const {tx, ty, thr} = fb, lvl = +fLevel(); let best = -1, bd = 1.9;
  fp.forEach((p, i) => { if(p.stun) return; const d = hyp(p.x-tx, p.y-ty) - (fHumanTeam[p.c] && i===fCtl[p.c] ? .6 : 0); if(d < bd){ bd = d; best = i; } });
  if(best < 0 || tx < 0 || tx > FL || ty < 0 || ty > FW) return fEndPlay('inc');
  const p = fp[best];
  if(p.c===thr) return Math.random() < .92 ? fCatch(best) : fEndPlay('inc');
  const pi = fHumanTeam[p.c] && best===fCtl[p.c] ? .7 : fHumanTeam[thr] ? [.2,.35,.5][lvl] : .3;
  if(Math.random() >= pi) return fEndPlay('inc');
  fCatch(best); fMsg = {a:'가로챘다!', b:'인터셉트', col:TEAM[p.c]}; fMsgT = 60;
}
function fSpin(p){ p.spin = 24; p.spinCd = 150; }
function fSwitch(c){   // 공에 가장 가까운 다른 아군
  let best = fCtl[c], bd = Infinity;
  fp.forEach((p, j) => { if(p.c!==c || j===fCtl[c]) return; const d = hyp(p.x-fb.x, p.y-fb.y); if(d < bd){ bd = d; best = j; } });
  fCtl[c] = best;
}

// AI: 목표 지점을 돌려줌 (QB는 여기서 패스·스크램블 판단)
// ponytail: 규칙 기반 AI. 존 수비·핸드오프 같은 전술은 없음
const fPursue = (p, car) => { const T = clamp(hyp(car.x-p.x, car.y-p.y)/.13*.5, 0, 25); return [car.x + car.vx*T, car.y + car.vy*T]; };
function fNearDef(){ let best = -1, bd = Infinity; fp.forEach((p, i) => { if(p.c===fb.thr) return; const d = hyp(p.x-fb.tx, p.y-fb.ty); if(d < bd){ bd = d; best = i; } }); return best; }
function fAi(i, lvl){
  const p = fp[i], c = p.c, car = fCarrier(), od = fDir(fOff), qb = fp[(fOff-1)*5];
  if(car === p) return fRunAi(p, i, lvl);
  if(fPhase==='run'){
    if(c !== car.c) return fPursue(p, car);
    let t = null, td = Infinity;   // 블로킹: 내게 가장 가까운 수비수와 캐리어 사이로
    for(const d of fp) if(d.c!==c && !d.stun){ const dd = hyp(d.x-p.x, d.y-p.y); if(dd < td){ td = dd; t = d; } }
    return t ? [t.x + (car.x-t.x)*.2, t.y + (car.y-t.y)*.2] : [car.x + fDir(c)*5, car.y];
  }
  if(fPhase==='air' && (i===fb.tgt || c!==fb.thr && i===fNearDef())) return [fb.tx, fb.ty];
  const role = fRole(p), rec = n => fp[(fOff-1)*5+n];
  if(role==='QB') return [p.x, p.y];
  if(role==='OL'){ const dl = fp[(2-fOff)*5], g = car || qb, dx = g.x-dl.x, dy = g.y-dl.y, d = hyp(dx, dy) || 1; return [dl.x + dx/d*1.8, dl.y + dy/d*1.8]; }
  if(role==='WR' || role==='RB'){
    const r = p.route;
    if(r.k < r.pts.length){ const [x, y] = r.pts[r.k]; if(hyp(x-p.x, y-p.y) < 1.2) r.k++; return [x, y]; }
    if(r.stop) return [p.x, p.y];
    const [x1, y1] = r.pts[r.pts.length-1], [x0, y0] = r.pts.length > 1 ? r.pts[r.pts.length-2] : [r.sx, r.sy];
    return [p.x + (x1-x0), p.y + (y1-y0)];
  }
  if(role==='DL') return car ? [car.x, car.y] : [qb.x, qb.y];
  if(role==='CB'){ const w = rec(p.n+1); return [w.x + w.vx*6 + od*2, w.y + w.vy*6]; }   // 맨투맨
  if(role==='LB'){ if(car && (car.scr || fPlayT > 150)) return fPursue(p, car);   // 공 들고 버티면 달려듦
    const rb = rec(4); return [rb.x + rb.vx*6 + od*2.5, rb.y + rb.vy*6]; }
  const deep = Math.max((rec(2).x-fLos)*od, (rec(3).x-fLos)*od);   // 세이프티: 가장 깊은 리시버보다 뒤
  return [fLos + od*Math.max(13, deep+4), FCY + (fb.y-FCY)*.5];
}
function fRunAi(p, i, lvl){
  const d = fDir(p.c), aiT = fHumanTeam[3-p.c] && !fHumanTeam[p.c];
  const near = Math.min(...fp.filter(q => q.c!==p.c && !q.stun).map(q => hyp(q.x-p.x, q.y-p.y)), 99);
  if(fPhase==='pre' && !p.scr){   // QB: 잠깐 기다렸다 가장 빈 리시버에게, 러셔가 붙으면 빨리 던지거나 스크램블
    const [best, open] = fBestRec(p.c), wait = aiT ? [75,60,50][lvl] : 60, err = aiT ? [3,1.8,.8][lvl] : 1.5;
    if(best >= 0 && (fPlayT > wait && open > 3.5 || near < 3.2 && fPlayT > 20 && open > 1.8 || fPlayT > 160 && open > 1.2)){ fThrow(i, best, err); return [p.x, p.y]; }
    if(near < 2.4 && fPlayT > 20 || fPlayT > 200) p.scr = true;
    else return [fLos - d*Math.min(7, Math.abs(fLos-fGoal(3-p.c)) - 1.5), clamp(p.y, FCY-3, FCY+3)];   // 포켓으로 드롭백
  }
  if(near < 2.4 && !p.spinCd && Math.random() < (aiT ? [.02,.04,.06][lvl] : .04)) fSpin(p);
  let wf = 1, wy = 0;   // 러너: 앞 수비수를 옆으로 피해 엔드존으로
  for(const q of fp){
    if(q.c===p.c || q.stun) continue;
    const dx = p.x-q.x, dy = p.y-q.y, dist = hyp(dx, dy) || .1;
    if(dist > 9 || dx*d > 2) continue;   // 뒤처진 수비는 무시
    const w = 2.5/(dist*dist);
    wf += dx*d/dist*w*.5; wy += (dy || Math.random()-.5)/dist*w*1.6;
  }
  if(p.y < 4) wy += (4-p.y)*.4; if(p.y > FW-4) wy -= (p.y-FW+4)*.4;
  return [p.x + Math.max(wf, .3)*d*5, p.y + wy*5];
}

// 플레이 끝: 득점·다운 계산, 큰 메시지, 잠시 뒤 다시 줄 섬
function fEndPlay(kind, x){
  const car = fCarrier(), ct = car ? car.c : fOff, d = fDir(ct);
  let a, b = '', col = '#fff', next;
  if(kind!=='inc' && car && (x-fGoal(ct))*d >= 0) kind = 'td';   // 골라인 넘으며 태클돼도 터치다운
  // ponytail: 공 놓는 자리는 자기 5야드 라인까지만 (골라인 바로 앞 세이프티 남발 방지)
  const spotOk = v => ct===1 ? Math.max(v, 15) : Math.min(v, FL-15);
  if(kind==='td'){ fScore[ct] += 7; a = '터치다운!'; b = `${tName(ct)} +7점`; col = TEAM[ct]; next = fStartOf(3-ct); }
  else if(ct !== fOff){   // 인터셉트 리턴 끝 (자기 엔드존이면 터치백)
    const spot = fOwnZone(ct, x) ? fGoal(3-ct) + d*20 : spotOk(x);
    a = '공수 교대'; next = [ct, spot, 1, spot + d*10]; b = `인터셉트 · ${tName(ct)} ${fDownTxt(next)}`; col = TEAM[ct];
  } else if(kind==='safety' || kind!=='inc' && fOwnZone(ct, x)){ fScore[3-ct] += 2; a = '세이프티!'; b = `${tName(3-ct)} +2점`; col = TEAM[3-ct]; next = fStartOf(3-ct); }
  else {
    const spot = kind==='inc' ? fLos : spotOk(x), gain = Math.round((spot-fLos)*d);
    a = kind==='inc' ? '패스 실패' : kind==='out' ? '사이드 아웃' : car.n===0 && !fb.thr && gain < 0 ? '색!' : '태클!';
    if((spot-fLine)*d >= 0){ a = '퍼스트 다운!'; col = '#f5d020'; next = [ct, spot, 1, spot + d*10]; }
    else if(fDown===4){ a = '공수 교대'; next = [3-ct, spot, 1, spot - d*10]; col = TEAM[3-ct]; }
    else next = [ct, spot, fDown+1, fLine];
    if(next[0]===1) next[3] = Math.min(next[3], FL-10); else next[3] = Math.max(next[3], 10);
    b = (kind==='inc' ? '' : `${gain >= 0 ? '+' : ''}${gain}야드 → `) + (next[0]!==ct ? `${tName(next[0])} ` : '') + fDownTxt(next);
  }
  fPhase = 'dead'; fPhT = F_DEAD; fMsg = {a, b, col}; fMsgT = F_DEAD; fNext = next;
  fUpdate();
}
function fNextPlay(){
  if(fTime > 0){ fLineup(...fNext); fUpdate(); return; }
  fPhase = 'over'; fMsgT = 0; fFinish();
}
function fFinish(){
  const me = fHuman(), dd = fScore[me] - fScore[3-me];
  dd > 0 ? fT.w++ : dd < 0 ? fT.l++ : fT.d++; tally($('#fTally'), fT); fUpdate();
}

function fStep(){
  if(fPhase==='over') return;
  const inp = fInputs(), lvl = +fLevel();
  for(const c of [1,2]) fHumanTeam[c] = !!inp[c];
  if(fMsgT) fMsgT--;
  if(fPhase==='dead'){   // 미끄러지며 멈춤, 터치다운은 슬로모션
    const sl = fMsg?.a==='터치다운!' ? .3 : 1, dr = fMsg?.a==='터치다운!' ? .985 : .85;
    for(const p of fp){ p.x += p.vx*sl; p.y += p.vy*sl; p.vx *= dr; p.vy *= dr; }
    if(--fPhT <= 0) fNextPlay(); return; }
  if(fStop > 0){ fStop--; return; }   // 히트 스톱
  if(fPhase==='set'){ for(const c of [1,2]) if(inp[c]) fPrev[c] = {...inp[c]}; if(--fPhT <= 0) fPhase = 'pre'; return; }
  fPlayT++; if(fTime > 0) fTime--;
  // 사람 행동 (누르는 순간)
  for(const c of [1,2]){
    const k = inp[c]; if(!k) continue;
    const pr = fPrev[c], car = fCarrier(); fPrev[c] = {...k};
    if(car && car.c===c){
      fCtl[c] = fb.own;
      if(k.s && !pr.s && fPhase==='pre') fPass(fb.own, k.x||0, k.y||0, .4);
      else if(k.d && !pr.d && !car.spinCd) fSpin(car);
    } else if(fPhase==='air' && fb.thr===c) fCtl[c] = fb.tgt;
    else {
      if(k.q && !pr.q) fSwitch(c);
      const p = fp[fCtl[c]], l = hyp(k.x||0, k.y||0);
      if(k.a && !pr.a && !p.dive && !p.stun){ if(l){ p.fx = k.x/l; p.fy = k.y/l; } p.dive = 20; p.vx = p.fx*.32; p.vy = p.fy*.32; }
    }
  }
  // 이동
  let car = fCarrier();
  fp.forEach((p, i) => {
    if(p.tk) p.tk--; if(p.spin) p.spin--; if(p.spinCd) p.spinCd--; if(p.blk) p.blk--;
    if(p.stun){ p.stun--; p.vx *= .8; p.vy *= .8; }
    else if(p.dive){ p.vx *= .93; p.vy *= .93; if(--p.dive === 0) p.stun = 40; }   // 빗나가면 잠깐 쓰러짐
    else {
      const k = inp[p.c], me = k && i===fCtl[p.c];
      let wx, wy;
      if(me){ wx = k.x||0; wy = k.y||0; }
      else { const [tx, ty] = fAi(i, lvl); wx = tx-p.x; wy = ty-p.y; if(hyp(wx, wy) < .3) wx = wy = 0; }
      const l = hyp(wx, wy); if(l){ wx /= l; wy /= l; p.fx = wx; p.fy = wy; }
      let spd = F_SPD[fRole(p)] * (me ? 1.05 : fHumanTeam[3-p.c] && !fHumanTeam[p.c] ? [.85,.93,1][lvl] : 1);
      if(car===p) spd *= p.spin ? .75 : .93;
      if(p.blk) spd *= .6;
      p.vx += (wx*spd - p.vx)*.25; p.vy += (wy*spd - p.vy)*.25;
    }
    p.x += p.vx; p.y += p.vy;
    if(p !== car){ p.x = clamp(p.x, -1, FL+1); p.y = clamp(p.y, .5, FW-.5); }
  });
  car = fCarrier();
  const ot = car ? car.c : fb.thr;
  for(let i=0;i<10;i++) for(let j=i+1;j<10;j++){
    const a = fp[i], b = fp[j], dx = b.x-a.x, dy = b.y-a.y, d = hyp(dx, dy);
    if(d >= 2*FPR || d === 0) continue;
    const o = (2*FPR-d)/2/d; a.x -= dx*o; a.y -= dy*o; b.x += dx*o; b.y += dy*o;
    if(a.c !== b.c) for(const [u, v] of [[a,b],[b,a]]) if(u.c===ot && u!==car && v!==car) v.blk = 8;   // 블로킹: 부딪힌 수비수는 느려짐
  }
  // 태클
  if(car) for(const d of fp){
    if(d.c===car.c || d.stun || d.tk) continue;
    if(hyp(d.x-car.x, d.y-car.y) > (d.dive ? 2.1 : 2*FPR+.15)) continue;
    if(car.spin){ d.tk = 45; if(!d.dive) d.stun = 15; fStop = 4; continue; }   // 스핀에 속음
    const hum = fHumanTeam[d.c] && fp.indexOf(d)===fCtl[d.c];
    if(Math.random() < (d.dive ? 1 : hum ? .5 : fHumanTeam[car.c] ? [.4,.55,.75][lvl] : .6)) return fEndPlay('tackle', car.x);
    d.tk = 45; if(!d.dive) d.stun = 20; fStop = 4;   // 태클 실패 (잠깐 멈칫)
  }
  // 공
  if(car){
    fb.x = car.x + car.fx*.7; fb.y = car.y + car.fy*.7; fb.z = 0;
    if(fPhase==='pre' && (car.x-fLos)*fDir(car.c) > 0) fPhase = 'run';
    if((car.x-fGoal(car.c))*fDir(car.c) >= 0) return fEndPlay('td');
    if(car.x < 0 || car.x > FL) return fEndPlay('safety', car.x);
    if(car.y < 0 || car.y > FW) return fEndPlay('out', car.x);
  } else if(fPhase==='air'){
    const u = Math.min(1, ++fb.t/fb.T);   // 포물선
    fb.x = fb.sx + (fb.tx-fb.sx)*u; fb.y = fb.sy + (fb.ty-fb.sy)*u; fb.z = 1.5*(1-u) + 4*fb.h*u*(1-u);
    if(fb.t >= fb.T) fLand();
  }
}

// 루프: 화면이 보일 때만 60Hz 고정 스텝
function fLoop(t){
  if($('#view-football').hidden){ fLoopOn = false; return; }
  fAcc += Math.min(100, t - (fLast || t)); fLast = t;
  if(!online || online.host){
    while(fAcc >= STEP_MS){
      fAcc -= STEP_MS; fStep();
      if(online && (fFrame++ & 1)) send({t:'fs', p:fp.map(p => [p.x, p.y, p.fx, p.fy, p.stun, p.dive, p.spin]), b:[fb.x, fb.y, fb.z, fb.own, fb.tx||0, fb.ty||0],
        sc:fScore, tm:fTime, st:[fOff, fLos, fLine, fDown], ph:fPhase, m:fMsgT ? fMsg : null, ctl:fCtl});
    }
  } else {
    fAcc = 0;
    const k = fMyIn(), j = JSON.stringify(k);
    if(j !== fSent){ fSent = j; send({t:'fin', k}); }
  }
  fDraw(); requestAnimationFrame(fLoop);
}
function fStart(){ if(!fLoopOn){ fLoopOn = true; fLast = 0; fAcc = 0; requestAnimationFrame(fLoop); } }
handlers.fin = m => { fRemote = m.k; };
handlers.fnew = () => { if(online?.host) fNew(); };
handlers.fs = m => {
  m.p.forEach((a, i) => { const p = fp[i]; [p.x, p.y, p.fx, p.fy, p.stun, p.dive, p.spin] = a; });
  [fb.x, fb.y, fb.z, fb.own, fb.tx, fb.ty] = m.b;
  const ch = m.ph !== fPhase || m.sc[1] !== fScore[1] || m.sc[2] !== fScore[2] || m.st[0] !== fOff || m.st[3] !== fDown, was = fPhase;
  fScore = m.sc; fTime = m.tm; [fOff, fLos, fLine, fDown] = m.st; fPhase = m.ph; fCtl = m.ctl; fMsg = m.m; fMsgT = m.m ? 1 : 0;
  if(fPhase==='over' && was!=='over') fFinish(); else if(ch) fUpdate();
};
$('#fNew').onclick = () => { if(online && !online.host) send({t:'fnew'}); else fNew(); };

function fUpdate(){
  const st = $('#fStatus'), me = fHuman(), foe = online ? '상대' : 'AI';
  $('#fScore').innerHTML = `<span>빨강</span>${fScore[1]} : ${fScore[2]}<span>파랑</span>`;
  if(fPhase==='over'){
    const dd = fScore[me] - fScore[3-me];
    if(dd > 0) setStatus(st, '승리했습니다', `${fScore[1]} : ${fScore[2]}`, tCls(me), true);
    else if(dd < 0) setStatus(st, `${foe} 승리`, '새 경기를 눌러 다시 해보세요.', tCls(3-me));
    else setStatus(st, '무승부', '새 경기를 눌러 다시 해보세요.');
  } else setStatus(st, `나는 ${tName(me)} · ${fOff===me ? '공격 중' : '수비 중'}`, `${fDownTxt([fOff, fLos, fDown, fLine])} · 흰 화살표가 내가 조작하는 선수`, tCls(me));
}

function fDraw(){
  if(!fp || fCv.offsetParent===null) return;
  const [W, H] = fitRect(fCv, fctx), c = fctx, k = H/(FW + 2*FMARG), vis = W/k, font = cssVar('--f-body');
  const now = performance.now(), dt = Math.min(50, now - (fFx.last || now)), me = fHuman(); fFx.last = now;
  // 새 큰 메시지가 뜨는 순간 효과 (손님도 상태 메시지로 똑같이 계산)
  const mk = fMsgT && fMsg ? fMsg.a + '|' + fMsg.b : '';
  if(mk && mk !== fFx.key){
    const a = fMsg.a;
    if(a==='터치다운!'){ fFx.shake = 8; fFx.flash = .5; fFx.conf = Array.from({length:90}, (_, i) => ({x:W/2, y:H*.42, vx:(Math.random()-.5)*W*.0016, vy:-Math.random()*H*.0016, c:['#f5d020','#fff',TEAM[1],TEAM[2],'#5fd068'][i%5], r:Math.random()*6, t:0})); }
    else if(a==='가로챘다!'){ fFx.shake = 9; fFx.flash = .35; }
    else if(a==='태클!' || a==='색!' || a==='세이프티!'){ fFx.shake = a==='태클!' ? 9 : 13; fFx.flash = .2; }
  }
  fFx.key = mk;
  // 줄 설 때마다 조작 안내 (첫 플레이·공수 교대 땐 길게)
  const hk = [fOff, fLos, fDown, fScore[1], fScore[2], fTime===F_MATCH].join();
  if(fPhase==='set' && hk !== fFx.hintK){ const big = fOff !== fFx.hintOff || fTime===F_MATCH; fFx.hintK = hk; fFx.hintOff = fOff; fFx.hint = now + (big ? 4200 : 2300); fFx.sticky = big ? now + 2600 : 0; }
  if(fPhase!=='set' && now > fFx.sticky && keys.size) fFx.hint = Math.min(fFx.hint, now + 300);   // 손대면 금방 사라짐
  c.save();
  if(fFx.shake > .3){ c.translate((Math.random()-.5)*fFx.shake, (Math.random()-.5)*fFx.shake); fFx.shake *= Math.pow(.86, dt/16.7); }
  // 카메라: 공을 따라 가로로만 움직임 (공 가진 팀이 나아가는 쪽을 조금 더 보여줌)
  const bt = fb.own >= 0 ? fp[fb.own].c : fb.thr || fOff;
  const want = vis > FL+6 ? FL/2 : clamp(fb.x + fDir(bt)*6, vis/2-3, FL-vis/2+3);
  fCam += (want-fCam)*.1;
  const X = x => (x-fCam)*k + W/2, Y = y => (y+FMARG)*k;
  const line = (x0, y0, x1, y1) => { c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); };
  c.textAlign = 'center'; c.textBaseline = 'middle';
  // 잔디·엔드존
  c.fillStyle = '#2a5f28'; c.fillRect(0, 0, W, H);
  for(let x=10;x<110;x+=5){ c.fillStyle = (x/5)%2 ? '#3b8436' : '#41903c'; c.fillRect(X(x), Y(0), 5*k+1, FW*k); }
  for(const t of [1,2]){
    const x0 = t===1 ? 0 : FL-10;
    c.fillStyle = TEAM[t]; c.globalAlpha = .8; c.fillRect(X(x0), Y(0), 10*k, FW*k); c.globalAlpha = 1;
    c.save(); c.translate(X(x0+5), Y(FCY)); c.rotate(t===1 ? -Math.PI/2 : Math.PI/2);
    c.font = `900 ${k*5}px ${font}`; c.fillStyle = 'rgba(255,255,255,.85)'; c.fillText(tName(t), 0, 0); c.restore();
  }
  // 야드 라인·눈금·숫자
  c.strokeStyle = 'rgba(255,255,255,.8)';
  for(let x=10;x<=110;x+=5){ c.lineWidth = x%10 ? 1 : 2; line(X(x), Y(0), X(x), Y(FW)); }
  c.lineWidth = 1;
  for(let x=11;x<110;x++) if(x%5) for(const y of [0, 17.8, 34.8, FW-1]) line(X(x), Y(y), X(x), Y(y+.8));
  c.font = `700 ${k*2.6}px ${font}`; c.fillStyle = 'rgba(255,255,255,.85)';
  for(let x=20;x<=100;x+=10){
    const n = x <= 60 ? x-10 : 110-x;
    c.fillText(n, X(x), Y(7));
    c.save(); c.translate(X(x), Y(FW-7)); c.rotate(Math.PI); c.fillText(n, 0, 0); c.restore();
  }
  c.lineWidth = 3; c.strokeStyle = '#fff'; c.strokeRect(X(0), Y(0), FL*k, FW*k);
  // 스크리미지 라인(파랑)·퍼스트다운 라인(노랑)
  if(fPhase !== 'over'){
    c.lineWidth = 3; c.strokeStyle = '#4aa3ff'; line(X(fLos), Y(0), X(fLos), Y(FW));
    c.strokeStyle = '#f5d020'; line(X(fLine), Y(0), X(fLine), Y(FW));
  }
  // 패스 착지점
  if(fb.own < 0 && fPhase==='air'){ c.lineWidth = 2; c.strokeStyle = 'rgba(255,255,255,.6)'; c.setLineDash([4,4]); c.beginPath(); c.arc(X(fb.tx), Y(fb.ty), 1.9*k, 0, 7); c.stroke(); c.setLineDash([]); }
  // S 누르면 받을 리시버: 노란 고리 (내가 공격, QB가 공 들고 파란 선 넘기 전)
  const r = FPR*k, shown = online ? [1,2] : [fHuman()], qb = (me-1)*5;
  if(fOff===me && fPhase==='pre' && fb.own===qb){
    const mi = fMyIn(), t = fPassTgt(qb, mi.x, mi.y);
    if(t >= 0){ const p = fp[t], x = X(p.x), y = Y(p.y), pu = 1 + .15*Math.sin(now/110);
      c.lineWidth = 3; c.strokeStyle = '#f5d020'; c.beginPath(); c.arc(x, y, r*2*pu, 0, 7); c.stroke();
      c.font = `900 ${Math.round(r*1.3)}px ${font}`; c.lineWidth = 4; c.strokeStyle = 'rgba(0,0,0,.7)'; c.strokeText('S', x, y - r*3); c.fillStyle = '#f5d020'; c.fillText('S', x, y - r*3); }
  }
  c.font = `700 ${Math.round(r*.9)}px ${font}`;
  fp.forEach((p, i) => {
    const x = X(p.x), y = Y(p.y), ang = Math.atan2(p.fy, p.fx);
    c.save(); c.translate(x, y); c.rotate(ang);
    const rx = p.dive || p.stun ? r*1.45 : r, ry = p.dive || p.stun ? r*.75 : r;   // 다이브·쓰러짐은 길쭉하게
    c.beginPath(); c.ellipse(2, 3, rx, ry, 0, 0, 7); c.fillStyle = 'rgba(0,0,0,.3)'; c.fill();
    c.globalAlpha = p.stun ? .6 : 1;
    c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, 7); c.fillStyle = TEAM[p.c]; c.fill();
    c.lineWidth = 1.5; c.strokeStyle = '#fff'; c.stroke();
    c.beginPath(); c.arc(rx*.6, 0, r*.22, 0, 7); c.fillStyle = 'rgba(255,255,255,.9)'; c.fill();   // 바라보는 쪽
    c.restore(); c.globalAlpha = 1;
    if(p.spin){ c.lineWidth = 2; c.strokeStyle = '#fff'; c.beginPath(); c.arc(x, y, r*1.5, p.spin*.5, p.spin*.5 + 4); c.stroke(); }
    c.fillStyle = '#fff'; c.fillText(fRole(p)[0], x - p.fx*r*.15, y - p.fy*r*.15 + 1);
    if(shown.includes(p.c) && i===fCtl[p.c] && fPhase!=='over'){
      c.beginPath(); c.moveTo(x, y-r-4); c.lineTo(x-7, y-r-14); c.lineTo(x+7, y-r-14); c.closePath();
      c.fillStyle = '#fff'; c.fill(); c.strokeStyle = TEAM[p.c]; c.lineWidth = 2; c.stroke();
    }
  });
  // 공 (날아갈 땐 그림자 + 높이)
  const bx = X(fb.x), by = Y(fb.y), fa = fb.own < 0 && fb.T ? Math.atan2(fb.ty-fb.sy, fb.tx-fb.sx) : 0;
  if(fb.own < 0){ c.beginPath(); c.ellipse(bx, by, .5*k, .3*k, 0, 0, 7); c.fillStyle = 'rgba(0,0,0,.35)'; c.fill(); }
  c.save(); c.translate(bx, by - fb.z*k*.6); c.rotate(fa);
  const s = (fb.own < 0 ? 1 + fb.z*.05 : .8)*k;
  c.beginPath(); c.ellipse(0, 0, .6*s, .36*s, 0, 0, 7); c.fillStyle = '#8a4b20'; c.fill(); c.strokeStyle = '#3a1d0a'; c.lineWidth = 1; c.stroke();
  c.strokeStyle = '#fff'; c.lineWidth = 1.2; line(-.25*s, 0, .25*s, 0); c.restore();
  // 위: 점수·시계 / 아래: 다운
  const sec = Math.ceil(fTime/60), clock = `${sec/60|0}:${String(sec%60).padStart(2,'0')}`, hy = FMARG*k/2;
  c.font = `800 ${Math.round(hy*1.1)}px ${font}`;
  c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(W/2-hy*7, hy*.2, hy*14, hy*1.6);
  c.fillStyle = TEAM[1]; c.fillText(`빨강 ${fScore[1]}`, W/2-hy*4.4, hy+1);
  c.fillStyle = '#f5c518'; c.fillText(clock, W/2, hy+1);
  c.fillStyle = TEAM[2]; c.fillText(`${fScore[2]} 파랑`, W/2+hy*4.4, hy+1);
  if(fPhase !== 'over'){
    c.font = `700 ${Math.round(hy*.95)}px ${font}`; c.fillStyle = '#fff';
    c.fillText(`${tName(fOff)} 공격 ${fOff===1 ? '→' : '←'} · ${fDownTxt([fOff, fLos, fDown, fLine])}`, W/2, H-hy);
  }
  // 큰 메시지
  let big = null;
  if(fPhase==='over'){ const w = fScore[1]===fScore[2] ? 0 : fScore[1] > fScore[2] ? 1 : 2; big = {a: w ? `${tName(w)} 승리!` : '무승부', b:`${fScore[1]} : ${fScore[2]}`, col: w ? TEAM[w] : '#fff'}; }
  else if(fMsgT && fMsg) big = fMsg;
  // 조작 안내 (화면 아래쪽, 서서히 사라짐)
  const ha = fPhase==='over' || big ? 0 : clamp((fFx.hint - now)/600, 0, 1);
  if(ha){
    const off = fOff===me, l1 = off ? '방향키 뛰기 · S 패스 · D 피하기' : 'A 다이브 태클 · Q 선수 바꾸기', l2 = off ? '노란 선까지 4번 안에!' : '공 가진 선수를 잡아라!';
    c.globalAlpha = ha; c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(W*.2, H*.57, W*.6, H*.13);
    c.font = `900 ${Math.round(H*.045)}px ${font}`; c.fillStyle = '#fff'; c.fillText(l1, W/2, H*.61);
    c.font = `800 ${Math.round(H*.034)}px ${font}`; c.fillStyle = off ? '#f5d020' : TEAM[3-me]; c.fillText(l2, W/2, H*.665); c.globalAlpha = 1;
  }
  if(big){
    const pop = big.a==='터치다운!' || big.a==='가로챘다!' ? 1.35 + .06*Math.sin(now/90) : 1;
    c.lineJoin = 'round'; c.lineWidth = 8; c.strokeStyle = 'rgba(0,0,0,.8)';
    c.font = `900 ${Math.round(H*.1*pop)}px ${font}`; c.strokeText(big.a, W/2, H*.42); c.fillStyle = big.col; c.fillText(big.a, W/2, H*.42);
    if(big.b){ c.lineWidth = 6; c.font = `800 ${Math.round(H*.045)}px ${font}`; c.strokeText(big.b, W/2, H*.53); c.fillStyle = '#fff'; c.fillText(big.b, W/2, H*.53); }
  }
  // 색종이·번쩍
  for(const q of fFx.conf){ q.t += dt; q.vy += .0000035*H*dt; q.x += q.vx*dt; q.y += q.vy*dt; c.fillStyle = q.c; c.fillRect(q.x, q.y, 5 + q.r, 3 + q.r*.4); }
  fFx.conf = fFx.conf.filter(q => q.t < 2500 && q.y < H + 20);
  if(fFx.flash > .02){ c.fillStyle = `rgba(255,255,255,${fFx.flash})`; c.fillRect(-20, -20, W+40, H+40); fFx.flash *= Math.pow(.85, dt/16.7); }
  c.restore();
}
addEventListener('resize', fDraw);
fNew();
