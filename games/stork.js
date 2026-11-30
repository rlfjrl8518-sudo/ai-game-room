/* ================= 황새 걷기 경주 ================= */
/*PHYS*/
// 몸 = 디딘 다리 위 역진자. th: 디딘 다리 기울기(앞 +), om: 각속도, ph: 든 다리 각도(앞 +), st: 디딘 다리(0 왼·1 오른)
// wob: 휘청임. 보폭이 짧거나 길면 쌓이고, 좋은 걸음이면 줄어듦. 쌓이면 몸이 앞뒤로 흔들려 직접 균형을 잡아야 함
const SK = {L:.48, GL:6, ANK:3.2, SW:3.5, PMIN:.3, PMAX:1.05, K:.5, RET:.6, KICK:.45, PUSH:2, TRIP:.6, TF:.95, TB:.6, GOAL:20, DOWN:90, BACK:1,
  G0:.6, G1:.92, WB:6, WD:.5, WA:10, WJ:1, WF:6.5, WMAX:2, BK:.8};
function skNew(){ return {foot:0, th:0, om:0, st:0, ph:0, x:0, prev:[false,false], down:0, dir:0, falls:0, steps:0, wob:0, wp:0}; }
function skStep(s, held){
  const dt = 1/60;
  if(s.down){   // 쓰러진 중: 시간 지나면 조금 뒤에서 다시 일어남
    if(--s.down === 0){ const x = Math.max(0, s.x - SK.BACK); Object.assign(s, {th:0, om:0, ph:0, dir:0, wob:0}); s.foot = x; s.x = x; }
    s.prev = held.slice(); return;
  }
  const sw = 1 - s.st;
  if(held[sw]){ s.ph = Math.min(SK.PMAX, s.ph + SK.SW*dt); s.om += SK.PUSH*dt; }   // 든 다리 앞으로 + 몸이 앞으로 쏠림
  else s.ph += (-s.th*.5 - s.ph)*.08;                                            // 놓으면 다리가 늘어짐
  s.wp += (SK.WF + Math.random()*2)*dt;
  s.om += (SK.GL*Math.sin(s.th) - SK.ANK*s.th + s.wob*SK.WA*Math.sin(s.wp))*dt;   // 중력 (발목이 조금 버팀) + 휘청임
  s.th += s.om*dt;
  s.x = s.foot + SK.L*Math.sin(s.th);
  if(s.prev[sw] && !held[sw] && s.ph > SK.PMIN){   // 키를 떼면 그 발을 디딤
    const e = Math.max(SK.G0 - s.ph, s.ph - SK.G1, 0);   // 보폭이 좋은 범위를 벗어난 만큼 휘청임이 쌓임
    s.wob = Math.min(SK.WMAX, e ? s.wob + e*SK.WB : s.wob*SK.WD);
    const th = -s.ph*SK.K;                          // 보정: 기울기 일부만 뒤로 (순수 물리면 -ph)
    s.ph = -s.th*.5; s.th = th; s.foot = s.x - SK.L*Math.sin(th);
    s.om = s.om*SK.RET + SK.KICK + (Math.random()*2-1)*s.wob*SK.WJ; s.st = sw; s.steps++;   // 휘청일수록 디딜 때 앞뒤로 튐
  } else if(s.prev[sw] && !held[sw]){ s.om -= SK.BK; s.wob = Math.min(SK.WMAX, s.wob + .35); }   // 덜 뻗고 떼면 발을 헛디뎌 뒤로 휘청
  if(held[s.st]){ s.om += .8*dt; s.wob = Math.min(SK.WMAX, s.wob + 1.5*dt); }   // 디딘 다리까지 누르고 있으면 무릎이 꺾임
  if(held[s.st] && !s.prev[s.st]){ s.om += SK.TRIP; s.wob = Math.min(SK.WMAX, s.wob + .3); }   // 디딘 다리 키를 누르면 앞으로 휘청 (번갈아 눌러야 함)
  if(s.th > SK.TF || s.th < -SK.TB){ s.dir = s.th > 0 ? 1 : -1; s.down = SK.DOWN; s.falls++; }
  s.prev = held.slice();
}
// 리듬 봇: 든 다리를 목표 각도까지 끌었다가 반응 지연 뒤 뗌. b = 봇 기억
function skBot(s, b, lvl){
  const sw = 1 - s.st, R = [[4, 6, .66, .14], [2, 3, .6, .06], [1, 1, .84, .02]][lvl];   // [반응 지연, 지연 흔들림, 목표 보폭, 보폭 오차]
  if(s.down){ b.go = null; return [false, false]; }
  if(b.leg !== sw){ b.leg = sw; b.go = null; b.aim = R[2] + (Math.random()*2-1)*R[3]; }
  if(b.go === null && (s.ph >= b.aim || s.th > .6)) b.go = R[0] + Math.floor(Math.random()*R[1]);
  if(b.go !== null && b.go-- <= 0){ if(b.go < -8) b.leg = -1; return [false, false]; }   // 못 디뎠으면 다시 시도
  return [sw===0, sw===1];
}
/*/PHYS*/

// 화면: 캔버스 위 반 = 빨강, 아래 반 = 파랑, 가운데 = 진행 막대. 온라인은 방장이 물리, 손님은 키만 보냄 (배구 패턴)
(() => {
const ID = 'stork', COUNT = 180;
let sk, bots, count, tm, over, slow = 0, fx = {falls:[0,0,0], shake:[0,0,0], fe:[null,[],[]], overAt:0, last:0}, remote = [false, false], loopOn = false, last = 0, acc = 0, frame = 0, sent = '';
const T = {w:0, l:0, d:0};
const grass = [8,26,44,62,80,98,116,134,152].map(x => `<line x1="${x}" y1="78" x2="${x-3}" y2="70"/><line x1="${x+6}" y1="98" x2="${x+3}" y2="90"/>`).join('');
addGame({id:ID, title:'황새 걷기 경주', desc:'똑바로 못 걷는 황새, 두 키로 균형 잡으며 20m 먼저 도착', tag:'AI · 친구 대전', wide:true, keys:true,
  svg:`<svg viewBox="0 0 160 110"><defs><linearGradient id="hSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fcdf0"/><stop offset="1" stop-color="#e3f3fb"/></linearGradient></defs>
    <rect width="160" height="110" fill="url(#hSky)"/><path d="M0 60 q40 -16 80 -4 t80 -6 v10 h-160z" fill="#9cc58a"/><rect y="64" width="160" height="46" fill="#6aa84f"/>
    <g stroke="#4f8a3a" stroke-width="2">${grass}</g>
    <rect y="80" width="160" height="5" fill="#a8d4e8" opacity=".7"/><rect x="132" y="22" width="2.5" height="46" fill="#5b4632"/>
    <g fill="#222"><rect x="134.5" y="22" width="6" height="5"/><rect x="146.5" y="22" width="6" height="5"/><rect x="140.5" y="27" width="6" height="5"/><rect x="152.5" y="27" width="6" height="5"/></g>
    <g fill="#fff"><rect x="140.5" y="22" width="6" height="5"/><rect x="152.5" y="22" width="6" height="5"/><rect x="134.5" y="27" width="6" height="5"/><rect x="146.5" y="27" width="6" height="5"/></g>
    <g stroke="#d8433a" stroke-width="2" fill="none" stroke-linecap="round"><path d="M58 50 l-6 10 l-8 10"/><path d="M58 50 l9 9 l6 11"/></g>
    <path d="M44 44 q-10 2 -10 7 q9 0 14 -4z" fill="#1d1d1d"/><ellipse cx="56" cy="45" rx="16" ry="8" fill="#fff" stroke="#ccc"/><path d="M50 44 q-6 3 -14 3 q8 -5 14 -5z" fill="#1d1d1d"/>
    <path d="M68 42 q4 -10 2 -22" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="70" cy="19" r="4.5" fill="#fff"/>
    <path d="M73 17 l17 2 l-17 2z" fill="#f08a24"/><circle cx="70.5" cy="18" r="1.1" fill="#111"/><path d="M66 36 q4 2 6 0" stroke="#d9473b" stroke-width="3" fill="none"/></svg>`,
  html:`<div class="board-box"><canvas class="board court" id="hCanvas" aria-label="황새 경주 트랙 (위 빨강, 아래 파랑)"></canvas></div>
    <aside class="side">
      <div class="status" id="hStatus"><div class="who"></div><div class="sub"></div></div>
      <div class="group"><span class="label">AI 난이도</span>
        <div class="seg" id="hLevel"><button data-v="0" aria-pressed="true">쉬움</button><button data-v="1">보통</button><button data-v="2">어려움</button></div></div>
      <div class="row"><button class="btn primary" id="hNew">새 경주</button></div>
      <div class="tally" id="hTally"></div>
      <div class="note">키를 누르는 동안 그 다리가 앞으로 뻗고, 떼면 그 발을 디뎌요. 왼다리·오른다리를 번갈아 눌러요. 다리가 앞으로 쭉 뻗었을 때 떼면 좋은 걸음. 덜 뻗고 떼면 뒤로 비틀, 너무 끌면 앞으로 엎어져요. 나쁜 걸음이 쌓이면 몸이 흔들흔들(화면이 붉어짐) — 침착하게 좋은 걸음을 이어 가면 다시 잡혀요. 두 키를 같이 누르거나 막 연타하면 꽈당!<br>조작: A·D 또는 ←·→</div>
    </aside>`,
  show:() => { draw(); start(); }, reset:() => newRace()});

const cv = $('#hCanvas'), c = cv.getContext('2d');
const level = seg($('#hLevel'), () => {});
const me = () => online ? online.me : 1;
const font = (w, px) => `${w} ${Math.round(px)}px ${cssVar('--f-body')}`;

function newRace(){ sk = [null, skNew(), skNew()]; bots = [null, {}, {}]; count = COUNT; tm = 0; over = 0; slow = 0; fx.falls = [0,0,0]; update(); }
const k2 = (a, b) => [keys.has(a), keys.has(b)];
const mine = () => { const a = k2('KeyA','KeyD'), b = k2('ArrowLeft','ArrowRight'); return [a[0]||b[0], a[1]||b[1]]; };
function inputs(){
  if(online) return online.me===1 ? [null, mine(), remote] : [null, remote, mine()];
  return [null, mine(), skBot(sk[2], bots[2], +level())];
}
function step(){
  if(over) return;
  if(count > 0){ count--; return; }
  if(slow && slow-- % 2) return;   // 넘어지면 잠깐 슬로모션 (방장이 돌리니 손님도 똑같이 보임)
  const inp = inputs(), f0 = sk[1].falls + sk[2].falls; tm++;
  for(const s of [1,2]) skStep(sk[s], inp[s]);
  if(sk[1].falls + sk[2].falls > f0) slow = 36;
  const a = sk[1].x >= SK.GOAL, b = sk[2].x >= SK.GOAL;
  if(a || b) end(a && b ? (sk[1].x === sk[2].x ? 3 : sk[1].x > sk[2].x ? 1 : 2) : a ? 1 : 2);
}
function end(w){   // w: 1 빨강, 2 파랑, 3 동시
  over = w;
  { w===3 ? T.d++ : w===me() ? T.w++ : T.l++; }
  update();
}

// 루프: 화면이 보일 때만 60Hz 고정 스텝
function loop(t){
  if($('#view-'+ID).hidden){ loopOn = false; return; }
  acc += Math.min(100, t - (last || t)); last = t;
  if(!online || online.host){
    while(acc >= STEP_MS){
      acc -= STEP_MS; step();
      if(online && (frame++ & 1)) send({t:'hs', s:[1,2].map(i => { const s = sk[i]; return [s.x, s.foot, s.th, s.ph, s.st, s.down, s.dir, s.falls, s.wob, s.wp]; }), c:count, tm, o:over});
    }
  } else {
    acc = 0;
    const k = mine(), j = JSON.stringify(k);
    if(j !== sent){ sent = j; send({t:'hin', k}); }
  }
  draw(); requestAnimationFrame(loop);
}
function start(){ if(!loopOn){ loopOn = true; last = 0; acc = 0; requestAnimationFrame(loop); } }
handlers.hin = m => { remote = m.k; };
handlers.hnew = () => { if(online?.host) newRace(); };
handlers.hs = m => {
  m.s.forEach((v, i) => { const s = sk[i+1]; [s.x, s.foot, s.th, s.ph, s.st, s.down, s.dir, s.falls, s.wob = 0, s.wp = 0] = v; });
  count = m.c; tm = m.tm;
  if(m.o && !over) end(m.o);
  else if(!m.o && over){ over = 0; update(); }
};
$('#hNew').onclick = () => { if(online && !online.host) send({t:'hnew'}); else newRace(); };

function update(){
  const st = $('#hStatus'), m = me(), sec = (tm/60).toFixed(1) + '초';
  tally($('#hTally'), T);
  if(over){
    if(over===3) setStatus(st, '동시 도착 · 무승부', sec);
    else if(over===m) setStatus(st, '승리했습니다', `${sec} 만에 ${SK.GOAL}m 도착`, tCls(m), true);
    else setStatus(st, `${online ? '상대' : 'AI'} 승리`, '새 경주를 눌러 다시 해보세요.', tCls(over));
  } else setStatus(st, `나는 ${m===1 ? '위쪽 빨강' : '아래쪽 파랑'} 황새`, `A·D 또는 ←·→ 를 번갈아 · ${SK.GOAL}m 먼저 도착`, tCls(m));
}

// 레인 하나: 하늘·먼 산·논·논두렁·거리 말뚝·깃발·황새. 카메라는 황새를 따라감
function drawLane(s, y0, h, W, team, now, dt){
  const z = over ? clamp((now - fx.overAt)/350, 0, 1) : 0, k = h/1.35, gy = y0 + h*.8;
  const cam = (s.x - W*.38/k)*(1-z) + (SK.GOAL - W*.5/k)*z, sx = wx => (wx-cam)*k;   // 사진 판정: 카메라가 결승선으로 휙
  if(s.falls > fx.falls[team]){   // 방금 넘어짐: 깃털·화면 흔들림
    fx.shake[team] = h*.06;
    for(let i = 0; i < 18; i++) fx.fe[team].push({x:s.x, y:.45, vx:(Math.random()-.5)*1.6, vy:Math.random()*1.4 + .3, r:Math.random()*7, t:0});
  }
  fx.falls[team] = s.falls;
  c.save(); c.beginPath(); c.rect(0, y0, W, h); c.clip();
  const sh = fx.shake[team]; if(sh > .5){ c.translate(Math.sin(now/30)*sh, Math.cos(now/41)*sh*.6); c.rotate(Math.sin(now/55)*sh*.0012); fx.shake[team] *= Math.pow(.92, dt/16.7); }
  let g = c.createLinearGradient(0, y0, 0, gy); g.addColorStop(0, '#8fcdf0'); g.addColorStop(1, '#e3f3fb');
  c.fillStyle = g; c.fillRect(0, y0, W, gy-y0);
  c.fillStyle = '#a9cf98'; c.beginPath(); c.moveTo(0, gy);   // 먼 산 (느리게 지나감)
  for(let x = 0; x <= W+20; x += 20){ const wx = x/k + cam*.3; c.lineTo(x, gy - h*(.16 + .06*Math.sin(wx*1.3) + .04*Math.sin(wx*3.1))); }
  c.lineTo(W+20, gy); c.fill();
  g = c.createLinearGradient(0, gy, 0, y0+h); g.addColorStop(0, '#7ab85a'); g.addColorStop(1, '#5d9a43');   // 논
  c.fillStyle = g; c.fillRect(0, gy, W, y0+h-gy);
  c.fillStyle = 'rgba(190,230,245,.55)'; c.fillRect(0, gy + h*.1, W, h*.025);
  c.strokeStyle = '#4b8435'; c.lineWidth = Math.max(1, k*.012);
  for(let wx = Math.floor(cam/.3)*.3; wx < cam + W/k + .3; wx += .3)   // 벼 포기
    for(const [dy, d] of [[.08, 0], [.15, .15]]){ const yy = gy + h*dy, xx = sx(wx) + d*k; c.beginPath(); c.moveTo(xx-k*.03, yy); c.lineTo(xx, yy-k*.07); c.lineTo(xx+k*.03, yy); c.stroke(); }
  c.fillStyle = '#b98d5a'; c.fillRect(0, gy - k*.015, W, k*.05); c.fillStyle = '#8f6a3f'; c.fillRect(0, gy + k*.035, W, k*.01);   // 논두렁 길
  c.textAlign = 'center'; c.textBaseline = 'bottom'; c.font = font(600, k*.09);
  for(let m = Math.max(0, Math.floor(cam)); m <= Math.min(SK.GOAL, cam + W/k + 1); m++){   // 1m 말뚝, 5m마다 숫자
    const big = m%5===0;
    c.fillStyle = '#f4efe2'; c.fillRect(sx(m) - k*.012, gy - k*(big ? .2 : .1), k*.024, k*(big ? .2 : .1));
    if(big && m && m < SK.GOAL){ c.fillStyle = 'rgba(40,40,40,.75)'; c.fillText(m + 'm', sx(m), gy - k*.22); }
  }
  for(const m of [0, SK.GOAL]){   // 출발선·결승선 + 결승 깃발
    const px = sx(m), q = k*.04;
    if(px < -k || px > W+k) continue;
    for(let i = 0; i < 2; i++) for(let j = 0; j < 4; j++){ c.fillStyle = (i+j)%2 ? '#222' : '#fff'; c.fillRect(px - q + i*q, gy - k*.015 + j*q*.4, q, q*.4); }
    if(!m) continue;
    c.fillStyle = '#5b4632'; c.fillRect(px - k*.012, gy - k*1.25, k*.024, k*1.25);
    const fw = k*.07, wave = performance.now()/200;
    for(let i = 0; i < 5; i++) for(let j = 0; j < 3; j++){ c.fillStyle = (i+j)%2 ? '#222' : '#fff'; c.fillRect(px + k*.012 + i*fw, gy - k*1.25 + j*fw + Math.sin(i*.9 + wave)*k*.015*i, fw, fw); }
  }
  drawStork(s, k, gy, cam, team);
  for(const f of fx.fe[team]){   // 깃털: 팔랑팔랑 떨어짐
    f.t += dt/1000; f.vy = Math.max(-.25, f.vy - 2.2*dt/1000); f.x += (f.vx + Math.sin(f.t*6 + f.r)*.25)*dt/1000; f.y = Math.max(0, f.y + f.vy*dt/1000);
    c.save(); c.translate(sx(f.x), gy - f.y*k); c.rotate(Math.sin(f.t*5 + f.r)*.8); c.globalAlpha = clamp(2.5 - f.t, 0, 1);
    c.fillStyle = f.r < 2 ? '#1d1d1d' : '#fbfbf8'; c.beginPath(); c.ellipse(0, 0, k*.07, k*.02, 0, 0, 7); c.fill(); c.restore();
  }
  fx.fe[team] = fx.fe[team].filter(f => f.t < 2.5);
  const dg = s.down ? 0 : clamp(Math.max(s.th/SK.TF, -s.th/SK.TB, s.wob/SK.WMAX) - .45, 0, .55);   // 위험할수록 붉게
  if(dg){ c.fillStyle = `rgba(220,40,30,${dg*.45})`; c.fillRect(0, y0, W, h); }
  // 이름·거리·시간
  c.textAlign = 'left'; c.textBaseline = 'top'; c.font = font(800, h*.09); c.lineWidth = 4; c.lineJoin = 'round'; c.strokeStyle = 'rgba(255,255,255,.85)';
  const txt = `${tName(team)}  ${clamp(s.x, 0, SK.GOAL).toFixed(1)}m`;
  c.strokeText(txt, 12, y0 + 8); c.fillStyle = TEAM[team]; c.fillText(txt, 12, y0 + 8);
  c.textAlign = 'right'; c.font = font(600, h*.07); c.fillStyle = 'rgba(30,30,30,.7)';
  c.fillText(`${(tm/60).toFixed(1)}초 · 넘어짐 ${s.falls}`, W - 12, y0 + 10);
  if(s.down > SK.DOWN - 60){ const u = (SK.DOWN - s.down)/60, sc = 1 + .5*Math.max(0, 1 - u*4);   // 꽈당! 뻥 튀어나왔다 줄어듦
    c.save(); c.translate(W*.38, y0 + h*.3); c.rotate(-.12 + Math.sin(u*20)*.05); c.scale(sc, sc);
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = font(900, h*.24); c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = 8;
    c.strokeText('꽈당!', 0, 0); c.fillStyle = '#ffcf33'; c.fillText('꽈당!', 0, 0); c.restore(); }
  c.restore();
}
// 황새: 흰 몸·검은 날개 끝·주황 부리·빨간 다리. 원점 = 디딘 발, y 위로 +
function drawStork(s, k, gy, cam, team){
  const L = SK.L, th = s.th, w = s.down ? 0 : s.wob, wp = s.wp;
  c.save(); c.translate((s.foot - cam)*k, gy); c.scale(k, -k);
  if(s.down) c.rotate(-(s.dir*Math.min(1.45, Math.abs(th) + (SK.DOWN - s.down)*.09) - th));   // 디딘 발을 축으로 쓰러짐
  const hx = L*Math.sin(th), hy = L*Math.cos(th);
  const leg = (fx, fy, bend) => {   // 엉덩이→발, 무릎은 살짝 굽힘
    const dx = fx-hx, dy = fy-hy, d = Math.hypot(dx, dy) || 1, kx = (hx+fx)/2 + dy/d*bend, ky = (hy+fy)/2 - dx/d*bend;
    c.beginPath(); c.moveTo(hx, hy); c.lineTo(kx, ky); c.lineTo(fx, fy); c.stroke();
    c.beginPath(); c.moveTo(fx - .05, fy); c.lineTo(fx + .06, fy); c.moveTo(fx, fy); c.lineTo(fx + .04, fy + .025); c.stroke();
  };
  c.strokeStyle = '#d8433a'; c.lineWidth = .02; c.lineCap = 'round'; c.lineJoin = 'round';
  const sl = L*.94, ph = s.down ? -th : s.ph + w*.18*Math.sin(wp*3.1);   // 휘청이면 든 다리가 허우적
  c.globalAlpha = .75; leg(hx + sl*Math.sin(ph), Math.max(.01, hy - sl*Math.cos(ph)), -.05); c.globalAlpha = 1;   // 든 다리 (뒤쪽)
  leg(0, 0, -.025);                                                                                              // 디딘 다리
  c.save(); c.translate(hx - .03, hy + .1 + w*.02*Math.sin(wp*2.3)); c.rotate(-th*.35 + w*.22*Math.sin(wp));   // 몸이 기우뚱
  c.fillStyle = '#1d1d1d'; c.beginPath(); c.moveTo(-.1, .02); c.quadraticCurveTo(-.27, .02, -.3, -.04); c.quadraticCurveTo(-.18, -.06, -.04, -.02); c.fill();   // 꼬리깃
  c.fillStyle = '#fbfbf8'; c.beginPath(); c.ellipse(0, 0, .2, .1, 0, 0, 7); c.fill(); c.strokeStyle = 'rgba(0,0,0,.18)'; c.lineWidth = .008; c.stroke();
  const fl = s.down ? .25 : w*.12*Math.sin(wp*4);   // 휘청이면 날개를 파닥
  c.fillStyle = '#1d1d1d'; c.beginPath(); c.moveTo(-.02, .03); c.quadraticCurveTo(-.15, .07 + fl, -.25, fl); c.quadraticCurveTo(-.14, fl*.5, -.02, .01); c.fill();       // 날개 끝
  const n = Math.sin(s.x*9)*.02 + w*.05*Math.sin(wp*1.7);   // 걸을 때 목이 까딱, 휘청이면 크게
  c.strokeStyle = '#fbfbf8'; c.lineWidth = .05; c.beginPath(); c.moveTo(.14, .04); c.quadraticCurveTo(.27, .2, .2 + n, .4); c.stroke();
  c.strokeStyle = TEAM[team]; c.lineWidth = .06; c.beginPath(); c.moveTo(.13, .03); c.lineTo(.17, .07); c.stroke();   // 팀 목도리
  c.fillStyle = '#fbfbf8'; c.beginPath(); c.arc(.2 + n, .41, .045, 0, 7); c.fill();
  c.fillStyle = '#f08a24'; c.beginPath(); c.moveTo(.235 + n, .43); c.lineTo(.44 + n, .39); c.lineTo(.235 + n, .395); c.fill();
  if(s.down){ c.strokeStyle = '#111'; c.lineWidth = .007; c.beginPath(); c.moveTo(.198 + n, .408); c.lineTo(.222 + n, .432); c.moveTo(.198 + n, .432); c.lineTo(.222 + n, .408); c.stroke(); }
  else { c.fillStyle = '#111'; c.beginPath(); c.arc(.21 + n, .42, .011, 0, 7); c.fill(); }
  c.restore(); c.restore();
}
function draw(){
  if(!sk || cv.offsetParent === null) return;
  const [W, H] = fitRect(cv, c), bar = Math.max(26, H*.08), h = (H - bar)/2, now = performance.now(), dt = Math.min(50, now - (fx.last || now));
  fx.last = now; if(!over) fx.overAt = now;
  drawLane(sk[1], 0, h, W, 1, now, dt);
  drawLane(sk[2], h + bar, h, W, 2, now, dt);
  // 가운데 진행 막대
  const y = h + bar/2, x0 = 48, x1 = W - 48, px = m => x0 + (x1-x0)*clamp(m/SK.GOAL, 0, 1);
  c.fillStyle = '#0d1013'; c.fillRect(0, h, W, bar);
  c.fillStyle = '#2a3139'; c.fillRect(x0, y - 2, x1-x0, 4);
  for(let m = 5; m < SK.GOAL; m += 5){ c.fillStyle = '#44505b'; c.fillRect(px(m) - 1, y - 5, 2, 10); }
  c.fillStyle = '#98a1a9'; c.font = font(600, bar*.38); c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('출발', x0 - 24, y); c.fillText('결승', x1 + 24, y);
  for(const s of [1,2]){ c.beginPath(); c.arc(px(sk[s].x), y + (s===1 ? -1 : 1)*bar*.2, bar*.19, 0, 7); c.fillStyle = TEAM[s]; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.stroke(); }
  // 3-2-1 · 결과
  const big = (t, col) => { c.font = font(900, H*.14); c.lineWidth = H*.02; c.lineJoin = 'round'; c.strokeStyle = 'rgba(0,0,0,.55)'; c.strokeText(t, W/2, H/2); c.fillStyle = col; c.fillText(t, W/2, H/2); };
  const pf = now - fx.overAt;
  if(over && pf > 250 && pf < 900){ c.fillStyle = `rgba(255,255,255,${.85*(1 - (pf-250)/650)})`; c.fillRect(0, 0, W, H); }   // 찰칵 (사진 판정)
  if(over && pf > 250){ c.strokeStyle = '#fff'; c.lineWidth = 10; c.strokeRect(5, 5, W-10, H-10); }   // 사진 테두리
  if(over && pf < 400){ c.font = font(900, H*.08); c.fillStyle = '#fff'; c.fillText('찰칵! 사진 판정', W/2, H/2); }
  else if(over) big(over===3 ? '무승부!' : `${tName(over)} 승리!`, over===3 ? '#fff' : TEAM[over]);
  else if(count > 0) big(String(Math.ceil(count/60)), '#fff');
  else if(tm < 45) big('출발!', cssVar('--accent'));
}
addEventListener('resize', draw);
newRace();
})();
