/* ---------- 입장 · 접속자 · 같이 하기 · 채팅 (로그인 없음: 비밀 링크 + 닉네임) ---------- */
// 주인이 보낸 링크(?k=방열쇠)로 한 번 들어오면 이 브라우저에 열쇠·닉네임이 기억돼 다음부턴(바탕화면 아이콘 포함) 바로 입장
// 접속자·부르기·채팅은 Firebase 실시간 DB rooms/방열쇠/ 아래 (규칙: database.rules.json, 열쇠 모르면 못 읽음). 게임 연결은 그대로 PeerJS
// ponytail: 로그인 없음 — 열쇠를 아는 사람은 누구나 읽고 씀(초대장 사이트와 같은 수준). 채팅은 지우지 않고 계속 쌓임(화면엔 최근 50개)
const DB_URL = 'https://minimollae-game-default-rtdb.asia-southeast1.firebasedatabase.app';
// 게임 대기실(index.html 시작 화면)이 쓰는 작은 API: lobby.people() → [{id, name}], lobby.call(id), lobby.onChange(fn), lobby.name, lobby.id
const lobby = window.lobby = {name:null, id:null, people:() => [], call(){}, subs:[], onChange(fn){ this.subs.push(fn); }};
(() => {
  const store = (k, v) => { try { if(v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch {} };
  const q = new URLSearchParams(location.search);
  const okKey = k => /^[\w-]{1,40}$/.test(k || '');   // 이상한 열쇠(따옴표·경로 문자)는 받지 않음
  if(okKey(q.get('k'))){ store('mm.key', q.get('k')); if(q.get('o')) store('mm.owner', '1'); history.replaceState(null, '', location.pathname + location.hash); }
  const KEY = okKey(store('mm.key')) ? store('mm.key') : null, OWNER = store('mm.owner') === '1';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const gate = html => { $('#gate').hidden = !html; if(html) $('#gate').innerHTML = `<div class="box"><b>미니몰래게임</b>${html}</div>`; };

  if(!KEY) return gate('<p>초대받은 링크로 들어와 주세요. 🤫</p>');
  const ID = Math.random().toString(36).slice(2, 10);   // 접속 표시용: 창마다 새 id
  let ME = store('mm.me'); if(!ME){ ME = Math.random().toString(36).slice(2, 10); store('mm.me', ME); }   // 내 채팅 구분용: 브라우저마다 고정
  firebase.initializeApp({databaseURL: DB_URL});
  const R = firebase.database().ref('rooms/' + KEY), TS = firebase.database.ServerValue.TIMESTAMP;
  lobby.R = R;

  const askName = () => {
    gate(`<p>닉네임 정하고 들어와요</p><button class="btn installBtn" ${window.installEv ? '' : 'hidden'}>📌 바탕화면에 아이콘 만들기</button><form id="nmF" class="row"><input id="nm" maxlength="12" value="${esc(store('mm.name') || '')}" placeholder="닉네임" autocomplete="off" style="background:var(--panel);color:var(--fg);border:1px solid var(--line);border-radius:8px;padding:8px 10px;font:inherit"><button class="btn primary">입장</button></form>`);
    $('#nm').focus();
    $('#nmF').onsubmit = e => { e.preventDefault(); const n = $('#nm').value.trim(); if(!n) return; store('mm.name', n); gate(null); start(n); };
  };
  if(store('mm.name')) start(store('mm.name')); else askName();

  function start(NAME){
    lobby.name = NAME; lobby.id = ID;
    $('#me').innerHTML = `🙂 <b>${esc(NAME)}</b>${OWNER ? ' <button class="btn" id="mkInv">초대 링크</button>' : ''} <button class="btn" id="rename">이름 바꾸기</button>`;
    $('#rename').onclick = () => { store('mm.name', ''); location.reload(); };
    if(OWNER) $('#mkInv').onclick = showInvite;

    // 접속 표시: 연결되면 내 이름을 쓰고, 창 닫히거나 끊기면 서버가 지움
    const people = {};
    const pres = R.child('people/' + ID);
    firebase.database().ref('.info/connected').on('value', snap => { if(snap.val()){ pres.onDisconnect().remove(); pres.set({name: NAME, at: TS}); } });
    R.child('people').on('value', snap => {
      for(const id in people) delete people[id];
      Object.entries(snap.val() || {}).forEach(([id, p]) => { if(id !== ID) people[id] = p; });
      drawPeople(); lobby.subs.forEach(f => f());
    });
    // 누가 나를 부르면
    R.child('calls/' + ID).on('child_added', snap => {
      const m = snap.val(); snap.ref.remove();
      if(!m || online || Date.now() - m.at > 60000) return;
      netMsg(`<b>${esc(m.name)}</b>님이 같이 하재요! 수락하면 대기실로 가요. <button class="btn primary" id="cYes">좋아</button> <button class="btn" id="cNo">다음에</button>`);
      $('#cYes').onclick = () => guestJoin(m.room);
      $('#cNo').onclick = () => netMsg('다음에 하기로 했어요.');
    });

    const log = [];
    let ready = false;   // 처음 불러온 지난 채팅은 알림 안 함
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
    const drawChat = () => {
      $('#chatLog').innerHTML = log.map(x => `<div class="${x.from === ME ? 'mine' : ''}"><span>${esc(x.name)}</span>${esc(x.text)}</div>`).join('');
      $('#chatLog').scrollTop = $('#chatLog').scrollHeight;
    };
    const addChat = m => {
      log.push(m); log.splice(0, Math.max(0, log.length - 50)); drawChat();
      if(!ready || m.from === ME) return;
      if($('#chat').hidden || document.hidden){ unread++; badge(); }
      if($('#chat').hidden) pop(m);
    };

    const chat = R.child('chat').orderByChild('at').limitToLast(50);
    chat.on('child_added', snap => addChat(snap.val()));
    chat.once('value', () => { ready = true; });

    function drawPeople(){
      const ps = Object.entries(people);
      $('#people').innerHTML = ps.length
        ? ps.map(([id, p]) => `<span class="who">🙂 ${esc(p.name)} <button class="btn primary" data-call="${esc(id)}">같이 하기</button></span>`).join('')
        : '<span class="who" style="color:var(--muted)">지금 접속한 친구 없음</span>';
    }
    drawPeople();
    // 부르기: 방을 열고(PeerJS) 그 방 id를 상대 calls/에 남김. 상단 목록·게임 대기실 둘 다 이걸 씀
    lobby.people = () => Object.entries(people).map(([id, p]) => ({id, name: p.name}));
    lobby.call = id => {
      const p = people[id]; if(!p) return;
      if(online && !online.host) return netMsg('방장만 친구를 부를 수 있어요.');
      if(online && online.seats >= netCap()) return netMsg(`방이 꽉 찼어요 (${netCap()}명).`);
      netMsg('방 여는 중…');
      hostOpen(room => {
        R.child(`calls/${id}/${ID}`).set({name: NAME, room, at: Date.now()});
        if(!online) netMsg(`<b>${esc(p.name)}</b>님을 불렀어요. 수락하면 대기실로 들어와요. 이 창은 닫지 마세요.`);
      });
    };
    $('#people').onclick = e => { const b = e.target.closest('[data-call]'); if(b) lobby.call(b.dataset.call); };

    // 채팅: DB에 계속 남음. 화면엔 최근 50개
    $('#chatBtn').hidden = false;
    $('#chatBtn').onclick = () => { $('#chat').hidden = !$('#chat').hidden; unread = 0; badge(); if(!$('#chat').hidden) $('#chatIn').focus(); };
    $('#chat .x').onclick = () => { $('#chat').hidden = true; };
    $('#chatForm').onsubmit = e => {
      e.preventDefault();
      const text = $('#chatIn').value.trim().slice(0, 200); if(!text) return;
      R.child('chat').push({from: ME, name: NAME, text, at: TS});
      $('#chatIn').value = '';
    };
  }

  // 주인만: 친구에게 보낼 링크
  function showInvite(){
    const url = 'https://rlfjrl8518-sudo.github.io/ai-game-room/?k=' + KEY;
    netMsg(`이 링크를 보낼 사람에게만 주세요. 열면 닉네임 적고 들어오고, 거기서 바탕화면 아이콘도 만들 수 있어요. 다음부턴 아이콘 누르면 바로 입장.
      <div class="row" style="margin-top:6px"><input id="inviteUrl" readonly value="${esc(url)}" style="flex:1;min-width:0;background:var(--bg);color:var(--fg);border:1px solid var(--line);border-radius:6px;padding:6px 8px;font:inherit">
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
