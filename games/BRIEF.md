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
- 화면이 숨겨졌는지: `$('#view-<id>').hidden`. 루프는 배구처럼 숨겨지면 멈추고 show()에서 다시 시작.
- 리사이즈: 각 파일이 `addEventListener('resize', 그리기)`.
- 메시지 타입 이름은 게임마다 고유 접두사(예: 미식축구 `f…`)로 다른 게임과 겹치지 않게.

## 온라인
- `online`: null(혼자) 또는 `{host, seat, seats, me}`. seat 0=방장, 1~3=손님. seats=사람 수(2~4).
- 2인 게임: `online.me`(1/2)가 내 색. 방장(seat 0)이 물리·판정을 돌리고 상태를 `send`, 손님은 입력만 `send` (배구 vLoop 패턴). `handlers[t] = m => …` 로 받음 — 방장은 seat 1이 보낸 것만 받는다(seat 2·3은 구경). 색 고르는 `.seg`에는 `data-side` 속성을 달고 onChange에서 `if(online) netSide(+v); else 새게임()`.
- 여러 명 게임(포커·타일): `mhandlers[t] = m => …` 로 받음. 방장이 받을 때 `m.from` = 보낸 seat. `send(m)`(방장→모두 / 손님→방장), `sendTo(seat, m)`(방장→한 명). 방장이 진행자: 손님은 행동만 보내고 방장이 검증·적용 후 상태를 뿌림. 빈 자리는 AI가 채움. 비공개 정보(손패)는 `sendTo`로 본인에게만.
- 테스트는 혼자(AI) 모드 위주로. 온라인 코드는 패턴만 정확히 따라 짜면 됨.

## 품질
- 혼자 AI 상대로 바로 재미있게 할 수 있어야 함. AI 난이도 쉬움/보통/어려움(.seg) 있으면 좋음. 승/패/무 tally.
- 조작법은 `.note`에 짧게. 마우스·키보드 조작 명확히.
- 실시간 게임은 고정 60Hz 스텝 + rAF 그리기(배구 참고).
- 끝나면 `node --check games/<id>.js` 통과. 규칙·물리·AI 같은 핵심 로직은 node로 돌려볼 수 있는 작은 자체 점검 스크립트를 scratchpad에 만들어 돌려볼 것(파일로 남길 필요 없음). 예: AI끼리 한 판 끝까지 돌아가는지, 판정이 맞는지.
- 코드는 짧고 읽기 쉽게, 주석은 한국어 한 줄씩. 불필요한 추상화 금지.
- git commit/push 하지 말 것. 다른 games/*.js 파일 건드리지 말 것.
- 끝나면 보고: 만든 것, 조작법, 자체 점검 결과, 알려진 한계. 짧게.
