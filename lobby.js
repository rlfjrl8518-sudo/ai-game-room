/* ---------- 입장 · 접속자 · 같이 하기 · 채팅 (로그인 없음: 비밀 링크 + 닉네임) ---------- */
// 주인이 보낸 링크(?k=방열쇠)로 한 번 들어오면 이 브라우저에 기억됨. 닉네임만 적고 입장
// 접속자·부르기·채팅은 공용 MQTT 서버로 주고받음(저장 없음) (토픽 = minimollae/방열쇠/…). 게임 연결은 그대로 PeerJS
// ponytail: 공용 무료 서버라 열쇠를 아는 사람은 누구나 볼 수 있음(초대장 사이트와 같은 수준). 끊기면 다른 공용 서버로 BROKER만 교체
const BROKER = 'wss://broker.emqx.io:8084/mqtt';
(() => {
  const store = (k, v) => { try { if(v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch {} };
  const q = new URLSearchParams(location.search);
  if(q.get('k')){ store('mm.key', q.get('k')); if(q.get('o')) store('mm.owner', '1'); history.replaceState(null, '', location.pathname + location.hash); }
  const KEY = store('mm.key'), OWNER = store('mm.owner') === '1';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const gate = html => { $('#gate').hidden = !html; if(html) $('#gate').innerHTML = `<div class="box"><b>미니몰래게임</b>${html}</div>`; };

  if(!KEY) return gate('<p>초대받은 링크로 들어와 주세요. 🤫</p>');
  const ID = Math.random().toString(36).slice(2, 10);   // 창마다 새 id (같은 브라우저 탭 둘도 따로 보임)
  const T = 'minimollae/' + KEY + '/';

  const askName = () => {
    gate(`<p>닉네임 정하고 들어와요</p><form id="nmF" class="row"><input id="nm" maxlength="12" value="${esc(store('mm.name') || '')}" placeholder="닉네임" autocomplete="off" style="background:var(--panel);color:var(--fg);border:1px solid var(--line);border-radius:8px;padding:8px 10px;font:inherit"><button class="btn primary">입장</button></form>`);
    $('#nm').focus();
    $('#nmF').onsubmit = e => { e.preventDefault(); const n = $('#nm').value.trim(); if(!n) return; store('mm.name', n); gate(null); start(n); };
  };
  askName();

  function start(NAME){
    $('#me').innerHTML = `🙂 <b>${esc(NAME)}</b>${OWNER ? ' <button class="btn" id="mkInv">초대 링크</button>' : ''} <button class="btn" id="rename">이름 바꾸기</button>`;
    $('#rename').onclick = () => location.reload();
    if(OWNER) $('#mkInv').onclick = showInvite;

    // 서버는 아무것도 저장 안 함: 들어오면 'who'로 물어보고, 있는 사람들이 자기 이름(+최근 채팅)을 다시 알려줌
    // 창 닫힘은 will(빈 메시지)로, 놓친 경우는 30초 하트비트가 75초 끊기면 목록에서 뺌
    const c = mqtt.connect(BROKER, {clientId: 'mm_' + ID, clean: true, will: {topic: T + 'p/' + ID, payload: '', qos: 1}});
    const pub = (t, m) => c.publish(T + t, JSON.stringify(m), {qos: 1});
    const hello = () => pub('p/' + ID, {name: NAME});
    const people = {};
    c.on('connect', () => {
      c.subscribe([T + 'p/+', T + 'who', T + 'c/' + ID, T + 'chat', T + 'hist'], () => { hello(); pub('who', {from: ID}); });
    });
    c.on('error', () => netMsg('친구 목록 서버 연결이 불안정해요. 잠시 후 다시 시도해요.'));
    window.addEventListener('pagehide', () => c.publish(T + 'p/' + ID, ''));
    setInterval(() => {
      hello();
      for(const id in people) if(Date.now() - people[id].seen > 75000) delete people[id];
      drawPeople();
    }, 30000);

    const log = [], seen = new Set();
    let unread = 0;
    // 안 읽은 채팅: 버튼 깜빡 + 왼쪽 아래 말풍선 잠깐 + 다른 창 보고 있으면 탭 제목 깜빡
    const TITLE = document.title;
    let blink = null, popT = null;
    const badge = () => {
      $('#chatBtn').textContent = unread ? `💬 채팅 ${unread}` : '💬 채팅';
      $('#chatBtn').classList.toggle('blink', !!unread);
      if(unread && document.hidden && !blink) blink = setInterval(() => { document.title = document.title === TITLE ? `💬 새 채팅 ${unread}` : TITLE; }, 900);
      if(!unread || !document.hidden){ clearInterval(blink); blink = null; document.title = TITLE; }
    };
    const pop = m => {
      $('#chatPop').innerHTML = `<span>${esc(m.name)}</span>${esc(m.text)}`; $('#chatPop').hidden = false;
      clearTimeout(popT); popT = setTimeout(() => { $('#chatPop').hidden = true; }, 5000);
    };
    $('#chatPop').onclick = () => { $('#chatPop').hidden = true; $('#chatBtn').click(); };
    document.addEventListener('visibilitychange', () => { if(!document.hidden && !$('#chat').hidden) unread = 0; badge(); });
    const keep = m => { if(!m?.id || seen.has(m.id)) return false; seen.add(m.id); log.push(m); log.sort((a, b) => a.at - b.at); log.splice(0, Math.max(0, log.length - 50)); return true; };
    const drawChat = () => {
      $('#chatLog').innerHTML = log.map(x => `<div class="${x.from === ID ? 'mine' : ''}"><span>${esc(x.name)}</span>${esc(x.text)}</div>`).join('');
      $('#chatLog').scrollTop = $('#chatLog').scrollHeight;
    };
    const addChat = m => {
      if(!keep(m)) return; drawChat();
      if(m.from === ID) return;
      if($('#chat').hidden || document.hidden){ unread++; badge(); }
      if($('#chat').hidden) pop(m);
    };

    c.on('message', (topic, buf) => {
      const t = topic.slice(T.length); let m = null;
      try { m = buf.length ? JSON.parse(buf) : null; } catch { return; }
      if(t.startsWith('p/')){ const id = t.slice(2); if(m && id !== ID) people[id] = {name: m.name, seen: Date.now()}; else delete people[id]; drawPeople(); }
      else if(t === 'who' && m?.from !== ID){ hello(); if(log.length) pub('hist', log); }
      else if(t === 'chat') addChat(m);
      else if(t === 'hist' && Array.isArray(m)){ m.forEach(keep); drawChat(); }
      else if(t === 'c/' + ID && m && !online && Date.now() - m.at < 60000){
        netMsg(`<b>${esc(m.name)}</b>님이 같이 하재요! <button class="btn primary" id="cYes">좋아</button> <button class="btn" id="cNo">다음에</button>`);
        $('#cYes').onclick = () => guestJoin(m.room);
        $('#cNo').onclick = () => netMsg('다음에 하기로 했어요.');
      }
    });

    function drawPeople(){
      const ps = Object.entries(people);
      $('#people').innerHTML = ps.length
        ? ps.map(([id, p]) => `<span class="who">🙂 ${esc(p.name)} <button class="btn primary" data-call="${esc(id)}">같이 하기</button></span>`).join('')
        : '<span class="who" style="color:var(--muted)">지금 접속한 친구 없음</span>';
    }
    drawPeople();
    $('#people').onclick = e => {
      const b = e.target.closest('[data-call]'); if(!b) return;
      const p = people[b.dataset.call]; if(!p) return;
      if(online && !online.host) return netMsg('방장만 친구를 부를 수 있어요.');
      if(online && online.seats >= 4) return netMsg('방이 꽉 찼어요 (최대 4명).');
      netMsg('방 여는 중…');
      hostOpen(room => {
        pub('c/' + b.dataset.call, {name: NAME, room, at: Date.now()});
        if(!online) netMsg(`<b>${esc(p.name)}</b>님을 불렀어요. 수락하면 바로 시작해요. 이 창은 닫지 마세요.`);
      });
    };

    // 채팅: 최근 50개. 새로 들어온 사람은 접속 중인 사람에게서 받음 (모두 나가면 사라짐)
    $('#chatBtn').hidden = false;
    $('#chatBtn').onclick = () => { $('#chat').hidden = !$('#chat').hidden; unread = 0; badge(); if(!$('#chat').hidden) $('#chatIn').focus(); };
    $('#chat .x').onclick = () => { $('#chat').hidden = true; };
    $('#chatForm').onsubmit = e => {
      e.preventDefault();
      const text = $('#chatIn').value.trim().slice(0, 200); if(!text) return;
      const m = {id: ID + Date.now(), from: ID, name: NAME, text, at: Date.now()};
      pub('chat', m); addChat(m);
      $('#chatIn').value = '';
    };
  }

  // 주인만: 친구에게 보낼 링크
  function showInvite(){
    const url = 'https://rlfjrl8518-sudo.github.io/ai-game-room/?k=' + KEY;
    netMsg(`이 링크를 보낼 사람에게만 주세요. 열면 닉네임 적고 바로 들어와요 (바탕화면 설치 버튼도 거기 있어요).
      <div class="row" style="margin-top:6px"><input id="inviteUrl" readonly value="${url}" style="flex:1;min-width:0;background:var(--bg);color:var(--fg);border:1px solid var(--line);border-radius:6px;padding:6px 8px;font:inherit">
      <button class="btn primary" id="copyUrl" style="flex:none;padding:6px 14px">복사</button></div>`);
    const inp = $('#inviteUrl'), btn = $('#copyUrl');
    inp.onfocus = () => inp.select();
    btn.onclick = () => {
      inp.focus(); inp.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch {}
      if(!ok) navigator.clipboard?.writeText(url).catch(() => {});
      btn.textContent = ok ? '복사됨' : '선택됨 · Ctrl+C'; setTimeout(() => btn.textContent = '복사', 1800);
    };
  }
})();
