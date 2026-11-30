/* ================= 포커 (텍사스 홀덤) ================= */
// 최대 4인 토너먼트. 방장(또는 혼자일 때 내 브라우저)이 셔플·딜·판정을 모두 하고, 손님은 공개 상태 + 자기 홀카드만 받음
(() => {
/* ---------- 카드·족보 (DOM 없이 node에서도 돌아감) ---------- */
// 카드 = 0~51, 랭크 c>>2 (0=2 … 12=A), 문양 c&3
const RANK_TXT = ['2','3','4','5','6','7','8','9','10','J','Q','K','A'], SUIT_TXT = ['♠','♥','♦','♣'];
const rk = c => c >> 2, su = c => c & 3;
const CAT = ['하이카드','원페어','투페어','트리플','스트레이트','플러시','풀하우스','포카드','스트레이트 플러시','로열 스트레이트 플러시'];
const CAT_UNIT = 16 ** 5;
const catOf = s => Math.floor(s / CAT_UNIT);
// 점수 = 족보 × 16^5 + 비교용 랭크(최대 5개, 큰 것부터). 숫자가 크면 이김
const score = (cat, rs) => { let s = cat; for(let k=0;k<5;k++) s = s*16 + (rs[k] || 0); return s; };
// 랭크 비트마스크에서 스트레이트 최고 랭크 (A-2-3-4-5 휠은 5 = 3), 없으면 -1
function straightHi(m){
  for(let h=12; h>=4; h--) if(((m >> (h-4)) & 31) === 31) return h;
  return (m & 15) === 15 && (m & 4096) ? 3 : -1;
}
// 5~7장 중 최고 5장 점수
function eval7(cards){
  const cnt = new Array(13).fill(0), bySuit = [[],[],[],[]]; let mask = 0;
  for(const c of cards){ cnt[rk(c)]++; bySuit[su(c)].push(rk(c)); mask |= 1 << rk(c); }
  const fs = bySuit.find(s => s.length >= 5);
  if(fs){ const h = straightHi(fs.reduce((m, r) => m | 1 << r, 0)); if(h >= 0) return score(h===12 ? 9 : 8, [h]); }
  const g = [];   // [장수, 랭크] 장수 많은 순 → 랭크 높은 순
  for(let r=12;r>=0;r--) if(cnt[r]) g.push([cnt[r], r]);
  g.sort((a, b) => b[0]-a[0] || b[1]-a[1]);
  const rest = n => g.slice(n).map(x => x[1]).sort((a, b) => b-a);   // 나머지 키커 후보
  if(g[0][0] === 4) return score(7, [g[0][1], rest(1)[0]]);
  if(g[0][0] === 3 && g[1] && g[1][0] >= 2) return score(6, [g[0][1], g[1][1]]);
  if(fs) return score(5, fs.sort((a, b) => b-a));
  const h = straightHi(mask); if(h >= 0) return score(4, [h]);
  if(g[0][0] === 3) return score(3, [g[0][1], ...rest(1).slice(0,2)]);
  if(g[0][0] === 2 && g[1] && g[1][0] === 2) return score(2, [g[0][1], g[1][1], rest(2)[0]]);
  if(g[0][0] === 2) return score(1, [g[0][1], ...rest(1).slice(0,3)]);
  return score(0, rest(0));
}
function shuffled(){ const d = [...Array(52).keys()]; for(let i=51;i>0;i--){ const j = Math.random()*(i+1)|0; [d[i], d[j]] = [d[j], d[i]]; } return d; }

/* ---------- 테이블 진행 ---------- */
const START = 1000, SB_LV = [10,15,25,50,75,100,150,200,300,400,500,750,1000], LV_HANDS = 5;   // 5판마다 블라인드 오름
function newTable(players){
  return {P: players.map(p => ({name:p.name, ai:!!p.ai, chips:START, bet:0, total:0, folded:false, allin:false, out:false, acted:false, say:'', hole:[]})),
    dealer:-1, hand:0, board:[], deck:[], street:0, turn:-1, curBet:0, minRaise:20, sb:10, bb:20, done:true, over:false, winner:-1, reveal:false, result:null};
}
const nextIdx = (S, i, ok) => { const n = S.P.length; for(let k=1;k<=n;k++){ const j = (i+k+n)%n; if(ok(S.P[j])) return j; } return -1; };
const inHand = p => !p.out && !p.folded;
const canAct = p => inHand(p) && !p.allin;
const needs = (S, p) => canAct(p) && (!p.acted || p.bet < S.curBet);
function pay(S, i, amt){ const p = S.P[i], a = Math.min(amt, p.chips); p.chips -= a; p.bet += a; p.total += a; if(!p.chips) p.allin = true; }
// 이번 베팅 라운드가 끝났나 (행동할 수 있는 사람이 0~1명이고 더 낼 게 없으면 끝)
function roundOver(S){
  const can = S.P.filter(canAct);
  if(can.length <= 1 && can.every(p => p.bet >= S.curBet)) return true;
  return !can.some(p => needs(S, p));
}
// 지금 차례인 사람이 할 수 있는 것 (공개 상태 V에도 그대로 씀)
function legal(V, i){
  const p = V.P[i], maxTo = p.bet + p.chips;
  return {toCall: Math.min(V.curBet - p.bet, p.chips), minTo: Math.min(V.curBet + V.minRaise, maxTo), maxTo, canRaise: maxTo > V.curBet};
}
const potOf = V => V.P.reduce((s, p) => s + p.total, 0);

function startHand(S){
  S.hand++;
  S.sb = SB_LV[Math.min(SB_LV.length-1, ((S.hand-1)/LV_HANDS)|0)]; S.bb = S.sb*2;
  for(const p of S.P) Object.assign(p, {bet:0, total:0, folded:p.out, allin:false, acted:false, say:'', hole:[]});
  S.dealer = nextIdx(S, S.dealer, p => !p.out);
  S.deck = shuffled(); S.board = []; S.street = 0; S.reveal = false; S.result = null; S.done = false;
  for(const p of S.P) if(!p.out) p.hole = [S.deck.pop(), S.deck.pop()];
  const live = S.P.filter(p => !p.out).length;
  const sbI = live === 2 ? S.dealer : nextIdx(S, S.dealer, p => !p.out), bbI = nextIdx(S, sbI, p => !p.out);   // 헤즈업은 딜러가 SB
  pay(S, sbI, S.sb); pay(S, bbI, S.bb); S.P[sbI].say = 'SB'; S.P[bbI].say = 'BB';
  S.curBet = S.bb; S.minRaise = S.bb; S.turn = bbI;
  advance(S);
}
// 행동 적용. 잘못된 행동이면 false (손님 행동 검증도 이걸로)
function act(S, i, m){
  if(S.done || i !== S.turn) return false;
  const p = S.P[i], L = legal(S, i);
  if(m.a === 'fold'){ p.folded = true; p.say = '폴드'; }
  else if(m.a === 'check'){ if(p.bet < S.curBet) return false; p.say = '체크'; }
  else if(m.a === 'call'){ pay(S, i, L.toCall); p.say = L.toCall ? (p.allin ? '올인' : '콜') : '체크'; }
  else if(m.a === 'raise'){
    if(!L.canRaise || !isFinite(m.to)) return false;
    const to = clampN(Math.round(m.to), L.minTo, L.maxTo);
    if(to - S.curBet >= S.minRaise) S.minRaise = to - S.curBet;
    pay(S, i, to - p.bet);
    p.say = p.allin ? '올인' : (S.curBet ? '레이즈' : '벳') + ' ' + to;
    S.curBet = to;
    // ponytail: 최소 레이즈 미만 올인도 액션을 다시 엶(정식 규칙은 재레이즈 불가). 대회 규칙 필요하면 reopen 플래그로
    for(const q of S.P) if(q !== p) q.acted = false;
  } else return false;
  p.acted = true;
  advance(S);
  return true;
}
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
// 다음 차례 / 다음 스트리트 / 쇼다운
function advance(S){
  if(S.P.filter(inHand).length === 1) return endHand(S);
  if(!roundOver(S)){ S.turn = nextIdx(S, S.turn, p => needs(S, p)); return; }
  for(const p of S.P){ p.bet = 0; p.acted = false; if(canAct(p)) p.say = ''; }
  S.curBet = 0; S.minRaise = S.bb;
  if(S.street === 3) return endHand(S);
  S.street++;
  S.deck.pop();   // 번 카드
  for(let k = S.street===1 ? 3 : 1; k>0; k--) S.board.push(S.deck.pop());
  if(roundOver(S)) return advance(S);   // 올인이라 더 베팅할 사람이 없으면 끝까지 깔기
  S.turn = nextIdx(S, S.dealer, p => needs(S, p));
}
function endHand(S){
  S.done = true; S.turn = -1;
  const n = S.P.length, ids = S.P.map((p, i) => i).filter(i => inHand(S.P[i])), wins = new Array(n).fill(0);
  let name = '';
  if(ids.length === 1) wins[ids[0]] = potOf(S);
  else {
    S.reveal = true;
    const sc = []; for(const i of ids) sc[i] = eval7(S.P[i].hole.concat(S.board));
    const order = i => (i - S.dealer - 1 + n) % n;   // 나머지 칩은 딜러 왼쪽부터
    const levels = [...new Set(ids.map(i => S.P[i].total))].sort((a, b) => a-b);
    let prev = 0;
    for(const L of levels){   // 메인팟 → 사이드팟
      const amt = S.P.reduce((s, p) => s + Math.min(p.total, L) - Math.min(p.total, prev), 0);
      const elig = ids.filter(i => S.P[i].total >= L), best = Math.max(...elig.map(i => sc[i]));
      const ws = elig.filter(i => sc[i] === best).sort((a, b) => order(a) - order(b));
      ws.forEach((i, k) => wins[i] += Math.floor(amt/ws.length) + (k < amt % ws.length ? 1 : 0));
      prev = L;
    }
    const left = potOf(S) - wins.reduce((a, b) => a+b, 0);   // 이론상 0 (폴드한 사람이 최고액보다 많이 낸 경우 대비)
    const top = ids.reduce((a, b) => sc[b] > sc[a] ? b : a);
    wins[top] += left;
    name = CAT[catOf(sc[top])];
  }
  S.P.forEach((p, i) => { p.chips += wins[i]; p.bet = 0; p.total = 0; if(!p.chips) p.out = true; if(wins[i]) p.say = '+' + wins[i]; });
  S.result = {wins, name, winners: wins.map((w, i) => i).filter(i => wins[i])};
  const alive = S.P.map((p, i) => i).filter(i => !S.P[i].out);
  if(alive.length <= 1){ S.over = true; S.winner = alive[0] ?? -1; }
}
// 모두에게 보내는 공개 상태: 홀카드는 쇼다운(reveal) 때 남은 사람 것만
function pub(S){
  return {hand:S.hand, sb:S.sb, bb:S.bb, dealer:S.dealer, turn:S.turn, curBet:S.curBet, minRaise:S.minRaise, street:S.street,
    board:S.board.slice(), done:S.done, over:S.over, winner:S.winner, result:S.result,
    P: S.P.map(p => ({name:p.name, ai:p.ai, chips:p.chips, bet:p.bet, total:p.total, folded:p.folded, allin:p.allin, out:p.out, say:p.say,
      has:p.hole.length > 0, cards: S.reveal && inHand(p) ? p.hole.slice() : null}))};
}

/* ---------- AI ---------- */
// 프리플랍: 첸 공식 점수 → 헤즈업 승률 근사 → 상대 수만큼 낮춤
function chen(h){
  const [a, b] = h.map(rk).sort((x, y) => y-x), v = r => r===12 ? 10 : r===11 ? 8 : r===10 ? 7 : r===9 ? 6 : (r+2)/2;
  if(a === b) return Math.max(5, v(a)*2);
  let s = v(a); if(su(h[0]) === su(h[1])) s += 2;
  const gap = a-b-1; s -= [0,1,2,4][gap] ?? 5;
  if(gap <= 1 && a < 10) s += 1;
  return Math.ceil(s);
}
const preEq = (h, opp) => clampN(.3 + chen(h)*.028, .3, .86) ** (1 + (opp-1)*.6);
// 플랍 이후: 남은 카드를 무작위로 깔아 보는 몬테카를로
function mcEq(hole, board, opp, it){
  const used = new Set(hole.concat(board)), rest = [...Array(52).keys()].filter(c => !used.has(c)), need = opp*2 + 5 - board.length;
  let win = 0;
  for(let t=0;t<it;t++){
    for(let k=0;k<need;k++){ const j = k + (Math.random()*(rest.length-k)|0); [rest[k], rest[j]] = [rest[j], rest[k]]; }
    const b = board.concat(rest.slice(opp*2, need)), me = eval7(hole.concat(b));
    let best = -1, ties = 0;
    for(let o=0;o<opp;o++){ const s = eval7([rest[o*2], rest[o*2+1]].concat(b)); if(s > best){ best = s; ties = 0; } else if(s === best) ties++; }
    win += me > best ? 1 : me === best ? 1/(ties+2) : 0;
  }
  return win / it;
}
// lvl 0 쉬움(헐렁·자주 콜) / 1 보통 / 2 어려움. 자기 홀카드·보드·공개 정보만 봄
function aiDecide(S, i, lvl){
  const p = S.P[i], L = legal(S, i), opp = S.P.filter(q => q !== p && inHand(q)).length, pot = potOf(S);
  let eq = S.street === 0 ? preEq(p.hole, opp) : mcEq(p.hole, S.board, opp, [150, 300, 500][lvl]);
  eq += (Math.random()*2-1) * [.12, .06, .03][lvl];
  const share = eq*(opp+1), odds = L.toCall / (pot + L.toCall), r = Math.random();
  const raise = x => { let to = S.curBet + Math.max(S.minRaise, Math.round(x / S.sb) * S.sb); if(to > L.maxTo*.7) to = L.maxTo; return {a:'raise', to}; };
  if(L.canRaise && share > [1.75, 1.45, 1.35][lvl] && r < [.3, .55, .7][lvl]) return raise(pot * (.5 + Math.random()*.6));   // 밸류 레이즈
  if(L.canRaise && opp <= 2 && L.toCall <= pot*.3 && r > 1 - [.03, .06, .09][lvl]) return raise(pot * .6);                  // 가끔 블러프
  if(!L.toCall) return {a:'check'};
  return eq + [.15, .04, 0][lvl] >= odds ? {a:'call'} : {a:'fold'};
}

if(typeof window === 'undefined'){ module.exports = {eval7, CAT, catOf, newTable, startHand, act, legal, pub, aiDecide, mcEq, chen, potOf}; return; }

/* ---------- 화면 ---------- */
addGame({
  id:'poker', title:'포커', desc:'텍사스 홀덤 토너먼트, 칩 1000으로 마지막 한 명까지', tag:'AI · 최대 4인 친구 대전', wide:true,
  svg:`<svg viewBox="0 0 160 110"><rect width="160" height="110" fill="#122a1b"/><ellipse cx="80" cy="56" rx="74" ry="45" fill="#5a3519"/><ellipse cx="80" cy="56" rx="67" ry="38" fill="#23784a"/>
    <g font-family="sans-serif" font-weight="700">
    <rect x="37" y="40" width="17" height="24" rx="2.5" fill="#fff"/><text x="40" y="50" font-size="8" fill="#c8323a">A</text><text x="42" y="61" font-size="10" fill="#c8323a">♥</text>
    <rect x="57" y="40" width="17" height="24" rx="2.5" fill="#fff"/><text x="60" y="50" font-size="8" fill="#111">K</text><text x="62" y="61" font-size="10" fill="#111">♠</text>
    <rect x="77" y="40" width="17" height="24" rx="2.5" fill="#fff"/><text x="80" y="50" font-size="8" fill="#c8323a">Q</text><text x="82" y="61" font-size="10" fill="#c8323a">♦</text>
    <rect x="97" y="40" width="17" height="24" rx="2.5" fill="#fff"/><text x="100" y="50" font-size="8" fill="#111">J</text><text x="102" y="61" font-size="10" fill="#111">♣</text>
    <rect x="117" y="40" width="17" height="24" rx="2.5" fill="#1d3f7a" stroke="#fff" stroke-width="1.2"/></g>
    <g stroke="#fff" stroke-width="1" stroke-dasharray="2 2"><circle cx="70" cy="82" r="6" fill="#d9473b"/><circle cx="84" cy="80" r="6" fill="#2f74d0"/><circle cx="96" cy="84" r="6" fill="#111"/></g>
    <circle cx="44" cy="28" r="6" fill="#fff"/><text x="41" y="31" font-size="8" font-weight="700" font-family="sans-serif" fill="#111">D</text></svg>`,
  html:`<style>#view-poker .btn:disabled{opacity:.35;cursor:default;filter:none} #pkAmt{flex:1;min-width:120px;accent-color:var(--accent)} #view-poker .pk-pre .btn{flex:none;padding:8px 10px;font-size:13px}</style>
    <div class="board-box"><canvas class="board court" id="pkCanvas" aria-label="포커 테이블"></canvas>
      <div class="row" style="margin-top:12px"><button class="btn" id="pkFold">폴드</button><button class="btn" id="pkCall">체크</button><button class="btn primary" id="pkRaise">레이즈</button></div>
      <div class="row pk-pre" style="margin-top:8px;align-items:center;flex-wrap:wrap"><input type="range" id="pkAmt" aria-label="레이즈 금액">
        <button class="btn" data-k="min">최소</button><button class="btn" data-k="half">½팟</button><button class="btn" data-k="pot">팟</button><button class="btn" data-k="all">올인</button></div></div>
    <aside class="side">
      <div class="status" id="pkStatus"><div class="who"></div><div class="sub"></div></div>
      <div class="group"><span class="label">인원 (혼자 할 때, 나 + AI)</span>
        <div class="seg" id="pkCount"><button data-v="2">2명</button><button data-v="3">3명</button><button data-v="4" aria-pressed="true">4명</button></div></div>
      <div class="group"><span class="label">AI 난이도</span>
        <div class="seg" id="pkLevel"><button data-v="0">쉬움</button><button data-v="1" aria-pressed="true">보통</button><button data-v="2">어려움</button></div></div>
      <div class="group"><span class="label">온라인 빈 자리</span>
        <div class="seg" id="pkFill"><button data-v="1" aria-pressed="true">AI로 채우기</button><button data-v="0">사람만</button></div></div>
      <div class="row"><button class="btn primary" id="pkNew">새 게임</button></div>
      <div class="tally" id="pkTally"></div>
      <div class="note">텍사스 홀덤, 칩 1000씩 시작 · 블라인드 10/20에서 ${LV_HANDS}판마다 오름. 아래 버튼으로 폴드·체크/콜·레이즈, 슬라이더나 최소·½팟·팟·올인으로 금액을 정해요. 칩이 0이 되면 탈락, 마지막 한 명이 우승(승). 온라인은 방장이 딜러이고 빈 자리는 AI가 앉아요.</div>
    </aside>`,
  show: () => { if(!online || online.host){ if(S) tick(); else pkNew(); } else render(); },
  reset: () => { clearTimeout(timer); S = null; V = null; myHole = []; holeHand = 0; if(!online || online.host) pkNew(); else render(); }
});

const cv = $('#pkCanvas'), cx = cv.getContext('2d');
let S = null, V = null, myHole = [], holeHand = 0, timer = 0, counted = false, amtKey = '';
const pkT = {w:0, l:0, d:0};
const level = seg($('#pkLevel'), () => {});
const count = seg($('#pkCount'), () => { if(!online) pkNew(); });
const fill = seg($('#pkFill'), () => { if(online?.host) pkNew(); });
const mySeat = () => online ? online.seat : 0;
const nm = i => i === mySeat() ? '나' : V.P[i].name;
const won = n => n.toLocaleString('ko-KR');

function pkNew(){
  if(online && !online.host){ send({t:'pknew'}); return; }
  clearTimeout(timer);
  const ps = [];
  if(!online){ ps.push({name:'나'}); for(let k=1;k<+count();k++) ps.push({name:'AI '+k, ai:true}); }
  else {
    const n = +fill() ? 4 : online.seats;
    for(let i=0;i<n;i++) ps.push(i < online.seats ? {name: i ? '손님 '+i : '방장'} : {name:'AI '+(i-online.seats+1), ai:true});
  }
  S = newTable(ps); startHand(S); tick();
}
// 방장·혼자: 상태 뿌리고 다음 진행(AI 행동 / 다음 판) 예약
function tick(){
  clearTimeout(timer);
  if(!S) return;
  if(!online && S.P[0].out && !S.over){ S.over = true; S.winner = -1; }   // 혼자 할 때 내가 탈락하면 끝
  V = pub(S); myHole = S.P[0].hole; holeHand = S.hand;
  if(online){
    send({t:'pks', s:V});
    for(let i=1;i<online.seats && i<S.P.length;i++) sendTo(i, {t:'pkh', h:S.P[i].hole, hand:S.hand});   // 자기 홀카드는 본인에게만
  }
  render();
  if(S.over || (!online && $('#view-poker').hidden)) return;
  if(S.done) timer = setTimeout(() => { startHand(S); tick(); }, 3200);
  else if(S.P[S.turn].ai) timer = setTimeout(() => { act(S, S.turn, aiDecide(S, S.turn, +level())); tick(); }, 750);
}
mhandlers.pks = m => { if(online?.host) return; V = m.s; render(); };
mhandlers.pkh = m => { if(online?.host) return; myHole = m.h; holeHand = m.hand; render(); };
mhandlers.pka = m => {   // 손님 행동: 자기 차례·사람 자리인지 방장이 검증
  if(!online?.host || !S || m.from !== S.turn || S.P[m.from].ai) return;
  if(act(S, m.from, {a:m.a, to:+m.to})) tick();
};
mhandlers.pknew = () => { if(online?.host && (!S || S.over)) pkNew(); };   // 손님은 판이 끝났을 때만 새 판

function doAct(a, to){
  const me = mySeat();
  if(!V || V.done || V.turn !== me) return;
  if(online && !online.host){ send({t:'pka', a, to}); V = {...V, turn:-1}; render(); }   // 방장 응답 올 때까지 잠금
  else if(act(S, me, {a, to})) tick();
}
$('#pkFold').onclick = () => doAct('fold');
$('#pkCall').onclick = () => { const L = legal(V, mySeat()); doAct(L.toCall ? 'call' : 'check'); };
$('#pkRaise').onclick = () => doAct('raise', +$('#pkAmt').value);
$('#pkAmt').oninput = () => render();
$('.pk-pre').addEventListener('click', e => {
  const k = e.target.closest('[data-k]')?.dataset.k; if(!k || !V) return;
  const L = legal(V, mySeat()), after = potOf(V) + L.toCall;
  const to = {min:L.minTo, half:V.curBet + after/2, pot:V.curBet + after, all:L.maxTo}[k];
  $('#pkAmt').value = clampN(Math.round(to), L.minTo, L.maxTo); render();
});
$('#pkNew').onclick = pkNew;

function render(){
  const st = $('#pkStatus'), me = mySeat(), btns = ['#pkFold','#pkCall','#pkRaise','#pkAmt'].map($).concat([...document.querySelectorAll('.pk-pre .btn')]);
  tally($('#pkTally'), pkT);
  if(!V){ btns.forEach(b => b.disabled = true); setStatus(st, '기다리는 중…', '방장이 게임을 시작하면 자리가 생겨요.', 'think'); draw(); return; }
  if(V.over && !counted){ counted = true; V.winner === me ? pkT.w++ : pkT.l++; tally($('#pkTally'), pkT); }
  if(!V.over) counted = false;
  const myTurn = !V.done && V.turn === me, L = myTurn ? legal(V, me) : null;
  btns.forEach(b => b.disabled = !myTurn);
  if(myTurn){
    const amt = $('#pkAmt'), key = V.hand + ':' + V.street + ':' + V.curBet;
    amt.min = L.minTo; amt.max = L.maxTo; amt.step = 1;
    if(key !== amtKey){ amtKey = key; amt.value = L.minTo; }
    const v = clampN(+amt.value, L.minTo, L.maxTo);
    $('#pkCall').textContent = L.toCall ? (L.toCall >= V.P[me].chips ? `콜 올인 ${won(L.toCall)}` : `콜 ${won(L.toCall)}`) : '체크';
    $('#pkRaise').textContent = v >= L.maxTo ? `올인 ${won(L.maxTo)}` : `${V.curBet ? '레이즈' : '벳'} ${won(v)}`;
    if(!L.canRaise){ $('#pkRaise').disabled = $('#pkAmt').disabled = true; document.querySelectorAll('.pk-pre .btn').forEach(b => b.disabled = true); }
  }
  const info = `${V.hand}판째 · 블라인드 ${V.sb}/${V.bb}`;
  if(V.over){
    if(V.winner === me) setStatus(st, '우승했습니다!', `${info}에서 모든 칩을 모았어요.`, 'r', true);
    else if(V.winner < 0) setStatus(st, '탈락했어요', '칩을 모두 잃었어요. 새 게임으로 다시 도전!');
    else setStatus(st, `${nm(V.winner)} 우승`, '새 게임을 눌러 다시 해보세요.');
  } else if(V.done){
    const r = V.result, ws = r.winners.map(nm).join('·');
    setStatus(st, r.winners.length > 1 ? `${ws} 나눠 가짐` : `${ws} 승리`, (r.name ? r.name + ' · ' : '모두 폴드 · ') + '곧 다음 판', r.winners.includes(me) ? 'r' : '', r.winners.includes(me));
  } else if(V.P[me]?.out) setStatus(st, '탈락 · 구경 중', info);
  else if(myTurn) setStatus(st, '내 차례', `${L.toCall ? '콜 ' + won(L.toCall) : '체크 가능'} · 팟 ${won(potOf(V))} · ${info}`, 'r');
  else setStatus(st, `${nm(V.turn)} 차례`, info, 'think');
  draw();
}

/* ---------- 그리기 ---------- */
// 자리 위치(내 자리 기준 시계방향: 아래→왼쪽→위→오른쪽), 이름판 중심
const POS = {2:[[.5,.82],[.5,.2]], 3:[[.5,.82],[.15,.38],[.85,.38]], 4:[[.5,.82],[.1,.56],[.5,.2],[.9,.56]]};
function rrect(x, y, w, h, r){ cx.beginPath(); cx.roundRect ? cx.roundRect(x, y, w, h, r) : cx.rect(x, y, w, h); }
function drawCard(c, x, y, w, h, alpha = 1){   // c = 카드 번호, null이면 뒷면. (x,y) 왼쪽 위
  cx.globalAlpha = alpha;
  cx.shadowColor = 'rgba(0,0,0,.35)'; cx.shadowBlur = h*.08; cx.shadowOffsetY = h*.03;
  rrect(x, y, w, h, w*.1); cx.fillStyle = c == null ? '#1d3f7a' : '#fbfaf6'; cx.fill();
  cx.shadowColor = 'transparent';
  if(c == null){
    cx.save(); rrect(x+w*.08, y+w*.08, w*.84, h-w*.16, w*.06); cx.clip();
    cx.strokeStyle = 'rgba(255,255,255,.28)'; cx.lineWidth = 1;
    for(let k=-h;k<w+h;k+=w*.18){ cx.beginPath(); cx.moveTo(x+k, y); cx.lineTo(x+k+h, y+h); cx.moveTo(x+k, y+h); cx.lineTo(x+k+h, y); cx.stroke(); }
    cx.restore(); rrect(x+w*.08, y+w*.08, w*.84, h-w*.16, w*.06); cx.strokeStyle = '#d4a24c'; cx.lineWidth = 1.2; cx.stroke();
  } else {
    const col = su(c) === 1 || su(c) === 2 ? '#c8323a' : '#15171a', f = cssVar('--f-body');
    cx.fillStyle = col; cx.textAlign = 'left'; cx.textBaseline = 'top';
    cx.font = `700 ${h*.26}px ${f}`; cx.fillText(RANK_TXT[rk(c)], x+w*.1, y+h*.06);
    cx.font = `${h*.2}px ${f}`; cx.fillText(SUIT_TXT[su(c)], x+w*.1, y+h*.32);
    cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.font = `${h*.42}px ${f}`; cx.fillText(SUIT_TXT[su(c)], x+w*.6, y+h*.68);
  }
  rrect(x, y, w, h, w*.1); cx.strokeStyle = 'rgba(0,0,0,.25)'; cx.lineWidth = 1; cx.stroke();
  cx.globalAlpha = 1;
}
function chip(x, y, r, amt, fs){
  cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fillStyle = '#d9473b'; cx.fill();
  cx.setLineDash([r*.5, r*.5]); cx.strokeStyle = '#fff'; cx.lineWidth = r*.3; cx.beginPath(); cx.arc(x, y, r*.82, 0, 7); cx.stroke(); cx.setLineDash([]);
  cx.fillStyle = '#fff'; cx.font = `600 ${fs}px ${cssVar('--f-body')}`; cx.textAlign = 'left'; cx.textBaseline = 'middle'; cx.fillText(won(amt), x+r*1.4, y);
}
function draw(){
  if(cv.offsetParent === null) return;
  const [W, H] = fitRect(cv, cx), f = cssVar('--f-body'), fs = Math.max(10, H*.034), acc = cssVar('--accent');
  cx.fillStyle = '#0d1013'; cx.fillRect(0, 0, W, H);
  // 레일 + 펠트
  cx.beginPath(); cx.ellipse(W/2, H*.5, W*.45, H*.44, 0, 0, 7);
  let g = cx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#6e4322'); g.addColorStop(1, '#3d2410'); cx.fillStyle = g; cx.fill();
  cx.beginPath(); cx.ellipse(W/2, H*.5, W*.425, H*.395, 0, 0, 7);
  g = cx.createRadialGradient(W/2, H*.45, H*.05, W/2, H*.5, W*.45); g.addColorStop(0, '#2f9256'); g.addColorStop(1, '#17502d'); cx.fillStyle = g; cx.fill();
  cx.beginPath(); cx.ellipse(W/2, H*.5, W*.34, H*.29, 0, 0, 7); cx.strokeStyle = 'rgba(255,255,255,.09)'; cx.lineWidth = 2; cx.stroke();
  cx.textAlign = 'center'; cx.textBaseline = 'middle';
  if(!V){ cx.fillStyle = 'rgba(255,255,255,.7)'; cx.font = `600 ${fs*1.3}px ${f}`; cx.fillText('방장을 기다리는 중…', W/2, H/2); return; }
  // 보드 5장 + 팟
  const bh = H*.17, bw = bh*.7, gap = bw*.14, bx = W/2 - (bw*5 + gap*4)/2, by = H*.46 - bh/2;
  for(let k=0;k<5;k++){
    if(V.board[k] != null) drawCard(V.board[k], bx + k*(bw+gap), by, bw, bh);
    else { rrect(bx + k*(bw+gap), by, bw, bh, bw*.1); cx.strokeStyle = 'rgba(255,255,255,.15)'; cx.lineWidth = 1.5; cx.stroke(); }
  }
  const pot = V.P.reduce((s, p) => s + p.total - p.bet, 0);
  cx.textAlign = 'center';
  if(pot && !V.done){ cx.fillStyle = '#fff'; cx.font = `600 ${fs*1.1}px ${f}`; cx.fillText(`팟 ${won(pot)}`, W/2, by - fs*1.2); }
  if(V.done && V.result){
    const r = V.result, txt = (r.winners.length > 1 ? r.winners.map(nm).join('·') + ' 나눠 가짐' : nm(r.winners[0]) + ' 승리') + (r.name ? ' · ' + r.name : '');
    cx.font = `700 ${fs*1.25}px ${f}`; const tw = cx.measureText(txt).width + fs*2;
    rrect(W/2 - tw/2, H*.6 - fs*1.1, tw, fs*2.2, fs*1.1); cx.fillStyle = 'rgba(10,12,14,.82)'; cx.fill(); cx.strokeStyle = acc; cx.lineWidth = 1.5; cx.stroke();
    cx.fillStyle = acc; cx.fillText(txt, W/2, H*.6);
  }
  if(V.over){
    const txt = V.winner < 0 ? '탈락' : nm(V.winner) + ' 우승!';
    cx.font = `900 ${H*.09}px ${f}`; cx.lineWidth = H*.012; cx.strokeStyle = 'rgba(0,0,0,.6)'; cx.strokeText(txt, W/2, H*.27); cx.fillStyle = acc; cx.fillText(txt, W/2, H*.27);
  }
  // 자리
  const n = V.P.length, me = mySeat(), pw = W*.15, ph = H*.09;
  V.P.forEach((p, i) => {
    const rel = (i - me + n) % n, [fx, fy] = POS[n][rel];
    let px = W*fx, py = H*fy;
    const mine = rel === 0, showC = mine && holeHand === V.hand && myHole.length ? myHole : p.cards;
    // 카드: 나는 크게(이름판 왼쪽), 상대는 작게(이름판 위)
    if(p.has && !p.out){
      const ch = mine ? H*.22 : H*.13, cw = ch*.7, a = p.folded ? .35 : 1;
      if(mine){ const x0 = W/2 - cw - cw*.06; for(let k=0;k<2;k++) drawCard(showC ? showC[k] : null, x0 + k*cw*1.12, H*.66, cw, ch, a); px = W/2 + cw*1.15 + pw/2; }
      else if(!p.folded || p.cards) for(let k=0;k<2;k++) drawCard(p.cards ? p.cards[k] : null, px - cw*1.05 + k*cw*1.1, py - ph/2 - ch*.82, cw, ch, a);
    }
    // 이름판
    const win = V.done && V.result?.winners.includes(i), turn = !V.done && V.turn === i;
    cx.globalAlpha = p.out || p.folded ? .5 : 1;
    rrect(px - pw/2, py - ph/2, pw, ph, ph*.3); cx.fillStyle = 'rgba(19,23,27,.92)'; cx.fill();
    if(turn || win){ cx.shadowColor = acc; cx.shadowBlur = 14; cx.strokeStyle = acc; cx.lineWidth = 2.5; cx.stroke(); cx.shadowColor = 'transparent'; }
    else { cx.strokeStyle = 'rgba(255,255,255,.12)'; cx.lineWidth = 1; cx.stroke(); }
    cx.textAlign = 'center'; cx.fillStyle = mine ? acc : '#ebe6dc'; cx.font = `600 ${fs}px ${f}`;
    cx.fillText(nm(i) + (turn && p.ai ? ' …' : ''), px, py - ph*.2);
    cx.fillStyle = '#98a1a9'; cx.font = `${fs*.9}px ${f}`; cx.fillText(p.out ? '탈락' : won(p.chips), px, py + ph*.24);
    cx.globalAlpha = 1;
    // 딜러 버튼
    if(i === V.dealer && !V.over){
      const dx = mine ? px + pw/2 + fs*.3 : px - pw/2 - fs*.3, dy = py - ph/2 + fs*.3;
      cx.beginPath(); cx.arc(dx, dy, fs*.75, 0, 7); cx.fillStyle = '#fff'; cx.fill(); cx.strokeStyle = '#333'; cx.lineWidth = 1; cx.stroke();
      cx.fillStyle = '#111'; cx.font = `800 ${fs*.85}px ${f}`; cx.fillText('D', dx, dy + 1);
    }
    // 마지막 행동 / 딴 칩
    if(p.say){ cx.font = `600 ${fs*.85}px ${f}`; cx.fillStyle = win ? acc : 'rgba(255,255,255,.8)'; cx.textAlign = 'center'; cx.fillText(p.say, px, py + ph/2 + fs*.8); }
    // 이번 라운드 베팅: 이름판에서 테이블 가운데 쪽
    if(p.bet){
      const tx = mine ? W/2 : fy < .3 ? px + pw/2 + fs*2 : px + (fx < .5 ? 1 : -1)*(pw/2 + fs*2.2) - (fx < .5 ? 0 : fs*3);
      const ty = mine ? H*.6 : fy < .3 ? py : py - ph*.1;
      chip(tx - (mine ? fs*1.5 : 0), ty, fs*.6, p.bet, fs);
    }
  });
}
addEventListener('resize', draw);
pkNew();
})();
