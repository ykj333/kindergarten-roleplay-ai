# 유치원 역할놀이 AI

첨부 시안 흐름을 바탕으로 만든 브라우저 음성 역할놀이 앱입니다. 사용자가 주제와 목소리 스타일을 고르면 OpenAI Realtime WebRTC 세션을 열고, AI가 먼저 유아 중심의 짧은 대화로 역할놀이를 시작합니다.

## 실행

```powershell
cd D:\Documents\vscode\codex-app2\kindergarten-roleplay-ai
copy .env.example .env
```

`.env` 또는 현재 셸에 `OPENAI_API_KEY`를 설정한 뒤 실행합니다.

```powershell
$env:OPENAI_API_KEY="sk-proj-..."
npm start
```

브라우저에서 `http://localhost:3000`을 엽니다.

## 모델

공식 OpenAI Realtime 문서의 현재 모델명은 `gpt-realtime`입니다. 계정에서 `gpt-realtime-2` 모델 ID를 사용할 수 있다면 아래처럼 바꿔 실행할 수 있습니다.

```powershell
$env:OPENAI_REALTIME_MODEL="gpt-realtime-2"
npm start
```

## 구조

- `server.js`: 정적 파일 서버와 `/api/realtime/session` WebRTC SDP 프록시
- `public/index.html`: 앱 마크업
- `public/styles.css`: 첨부 이미지 기반 유치원 역할놀이 UI
- `public/app.js`: 주제 선택, 마이크 연결, WebRTC 세션, AI 선발화 이벤트

## Netlify 배포

Netlify에서는 `server.js` 대신 `netlify/functions/realtime-session.mjs`가 `/api/realtime/session`을 처리합니다.

Netlify 대시보드의 Environment variables에 아래 값을 설정하세요.

```text
OPENAI_API_KEY=sk-proj-...
OPENAI_REALTIME_MODEL=gpt-realtime
```

`.env` 파일은 배포하거나 Git에 올리지 마세요.
