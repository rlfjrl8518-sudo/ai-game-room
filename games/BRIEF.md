# 게임 파일 공통 규칙 (미니몰래게임)

`index.html` 하나짜리 브라우저 게임 모음. 새 게임은 `games/<id>.js` 한 파일에 전부 넣는다 (index.html은 건드리지 말 것 — 이미 `<script src="games/<id>.js">`로 불러옴, 메인 스크립트 다음에 실행됨).
UI 문구는 전부 한국어. 외부 라이브러리 금지(이미 PeerJS만 있음). 빌드 없음, 바닐라 JS.

## 먼저 읽을 것
`index.html` 전체. 특히 `/* ---------- 공용 ---------- */`·`/* ---------- 온라인 */` 블록(코어 API)과 배구(`/* ===== 배구 */`, 실시간 2인 + 온라인 패턴), 오목(턴제 + AI + 온라인 패턴). 디자인 토큰·클래스(.board-box, .side, .status, .group/.label/.seg, .row/.btn.primary, .tally, .note, .score, canvas.board)를 그대로 써서 톤을 맞출 것.

## 코어 API (index.html 전역)
- `$`, `seg(el, onChange)` → 현재 값 getter, `setStatus(el, who, sub, dotCls, win)`, `tally(el, {w,l,d})`, `cssVar`, `fitCanvas(cv, ctx)`(정사각), `fitRect(cv, ctx)` → `[W,H]`(CSS px, dpr 적용됨)
- `TEAM = ['', '#d9473b'(빨강), '#2f74d0'(파랑)]`, `tName`, `tCls`, `hyp`, `clamp`, `STEP_MS`(60Hz 고정 스텝)
- `keys`: 지금 눌린 `e.code` Set. `addGame({keys:true})`면 그 화면에서 키를 받고 방향키·Space·Enter·A/D/W/S/F/Q 기본동작 막힘
- `addGame({id, title, desc, tag, svg, html, wide, keys, show, reset})`: 로비 카드(svg는 `viewBox="0 0 160 110"` 일러스트, 기존 카드처럼 직접 그린 그림)와 `<section class="game" id="view-<id>">`에 `html`을 넣음. `wide:true`면 보드가 전체 폭, 옆 패널은 아래로. `show()`는 화면 열릴 때(루프 시작·그리기), `reset()`은 온라인 연결·끊김·자리 변경 때 호출 → 새 게임 시작.
- `addGame({..., setup})`: 시작 화면 선언 (아래 "시작 화면"). 없으면 시작 화면에 AI/친구 고르기만 나오고 시작 = `reset()`.
- 화면이 숨겨졌는지: `$('#view-<id>').hidden`. 루프는 배구처럼 숨겨지면 멈추고 show()에서 다시 시작.
- 리사이즈: 각 파일이 `addEventListener('resize', 그리기)`.
- 메시지 타입 이름은 게임마다 고유 접두사(예: 미식축구 `f…`)로 다른 게임과 겹치지 않게.

## 시작 화면 (모든 게임 공용, index.html 코어가 그림)
게임에 들어오면 판 대신 시작 화면: 🤖 AI랑 하기 / 👥 친구랑 하기 → 설정 → [시작]. 게임 화면(section)은 그동안 숨겨져 루프가 멈춤.
- `setup = {levels:true, maxPeople:4, seat:i => '빨강 팀', opts:[…], start(cfg)}`
  - `levels:true` → 난이도(쉬움/보통/어려움, AI만, 기본 보통) = `cfg.level` ('0'~'2')
  - `opts`: `{id, label, choices:[['값','글'],…], def, only:'ai'|'friends', if:cfg => 보일지, side:true}`. 값은 전부 문자열
    - id `'count'` = AI 인원 (난이도 바로 다음 칸, 없으면 "1 : 1"로 표시). id `mode`·`people`은 코어가 씀 → 쓰지 말 것
    - `side:true` = 2인 게임 내 색/자리. 친구 모드면 시작할 때 코어가 `online.me`를 정함(방장=고른 값, seat 1=반대, 나머지 2)
  - `maxPeople`: 친구 모드 최대 인원(기본 2). 방장이 2~최대 중 인원을 고르고 그 수가 차면 더 안 받음
  - `seat(i)`: 대기실 참가자 옆 이름 (기본 'i+1번', side 옵션 있으면 그 색)
  - `start(cfg)`: 시작 (없으면 `reset(cfg)`). 그 뒤 코어가 `show()` 호출
- 현재 설정은 언제나 `CFG[id]` = `{mode:'ai'|'friends', people, level, …opts}` (브라우저에 기억). 게임은 `.seg` 대신 `() => CFG.<id>.level` 같은 getter로 읽음
- 옆 패널엔 시작 화면으로 옮긴 설정(난이도·인원·맵·색)을 두지 말 것. 점수·상태·[다시]·게임 중 조작(무기 등)만. 조작법은 `HELP`(❓ 설명보기)에
- 헤더 ⚙ 설정 = 시작 화면으로(혼자·방장, Esc/돌아가기로 이어서), 손님은 나가기
- 친구: 방장 대기실에 접속자 목록 + [부르기](`lobby.call`), 2명 이상이면 [시작] → `{t:'go', v, cfg}`로 모두 같은 cfg로 시작. 손님은 읽기 전용 대기실. 사람이 들고 나면 모두 대기실로
- 이름: `netNames()[seat]` (방장·손님 닉네임)

## 온라인
- `online`: null(혼자) 또는 `{host, seat, seats, me}`. seat 0=방장, 1~3=손님. seats=사람 수(2~4).
- 2인 게임: `online.me`(1/2)가 내 색. 방장(seat 0)이 물리·판정을 돌리고 상태를 `send`, 손님은 입력만 `send` (배구 vLoop 패턴). `handlers[t] = m => …` 로 받음 — 방장은 seat 1이 보낸 것만 받는다(seat 2·3은 구경). 색 고르는 `.seg`에는 `data-side` 속성을 달고 onChange에서 `if(online) netSide(+v); else 새게임()`.
- 여러 명 게임(포커·타일): `mhandlers[t] = m => …` 로 받음. 방장이 받을 때 `m.from` = 보낸 seat. `send(m)`(방장→모두 / 손님→방장), `sendTo(seat, m)`(방장→한 명). 방장이 진행자: 손님은 행동만 보내고 방장이 검증·적용 후 상태를 뿌림. 빈 자리는 AI가 채움. 비공개 정보(손패)는 `sendTo`로 본인에게만.
- 온라인 연결만으로 게임이 시작되진 않음: 연결·자리 변경 때 `reset()`이 불리지만 화면은 대기실, 방장 [시작]의 go에서 다시 `start/reset`.
- 테스트는 혼자(AI) 모드 위주로. 온라인 코드는 패턴만 정확히 따라 짜면 됨.

## 품질
- 혼자 AI 상대로 바로 재미있게 할 수 있어야 함. AI 난이도는 `setup.levels`. 승/패/무 tally.
- 조작법은 `HELP`에 (`.note`는 꼭 필요할 때 한 줄).
- 실시간 게임은 고정 60Hz 스텝 + rAF 그리기(배구 참고).
- 끝나면 `node --check games/<id>.js` 통과. 규칙·물리·AI 같은 핵심 로직은 node로 돌려볼 수 있는 작은 자체 점검 스크립트를 scratchpad에 만들어 돌려볼 것(파일로 남길 필요 없음). 예: AI끼리 한 판 끝까지 돌아가는지, 판정이 맞는지.
- 코드는 짧고 읽기 쉽게, 주석은 한국어 한 줄씩. 불필요한 추상화 금지.
- git commit/push 하지 말 것. 다른 games/*.js 파일 건드리지 말 것.
- 끝나면 보고: 만든 것, 조작법, 자체 점검 결과, 알려진 한계. 짧게.
