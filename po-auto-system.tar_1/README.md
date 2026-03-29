# 📋 발주·수주 자동 처리 시스템

Outlook/Microsoft 365 이메일을 자동으로 스캔하여
발주서·수주서를 Claude AI가 구조화해 DB에 등록하는 시스템입니다.

---

## ✅ 주요 기능

- **자동 감지**: 발주, 수주, PO, purchase order 등 키워드 포함 이메일 자동 식별
- **AI 데이터 추출**: PDF, Excel, 이미지, 이메일 본문 등 모든 형식 지원
- **자동 폴링**: 설정된 간격(기본 5분)마다 새 이메일 자동 확인
- **통합 대시보드**: 통계, 최근 등록, 검색/필터, 상태 관리

---

## 🚀 설치 및 실행

### 1단계 — 의존성 설치

```bash
npm install
```

### 2단계 — Azure AD 앱 등록

1. [Azure Portal](https://portal.azure.com) 접속
2. **Azure Active Directory → 앱 등록 → 새 등록**
3. 이름: `발주관리시스템` (임의)
4. 지원되는 계정: **모든 Azure AD 디렉터리 + 개인 Microsoft 계정**
5. 리디렉션 URI: **웹** → `http://localhost:3001/auth/callback`
6. 등록 후 → **클라이언트 ID** 복사
7. **인증서 및 비밀 → 새 클라이언트 암호** → 값 복사
8. **API 권한 → 권한 추가 → Microsoft Graph → 위임된 권한**
   - `Mail.Read` 체크
   - `User.Read` 체크 (기본 포함)
   - **관리자 동의 부여** 클릭

### 3단계 — 환경 변수 설정

```bash
cp .env.example .env
```

`.env` 파일을 열어서 아래 항목 수정:

```env
AZURE_CLIENT_ID=위에서_복사한_클라이언트ID
AZURE_CLIENT_SECRET=위에서_복사한_클라이언트_시크릿
AZURE_TENANT_ID=common

ANTHROPIC_API_KEY=sk-ant-...  # https://console.anthropic.com

SESSION_SECRET=아무_랜덤_문자열
POLL_INTERVAL_MINUTES=5
```

### 4단계 — 실행

**개발 모드** (백엔드 + 프론트엔드 동시 실행):
```bash
npm run dev
```

브라우저에서 `http://localhost:5173` 접속

**프로덕션 모드**:
```bash
npm run build
npm start
```

`http://localhost:3001` 접속

---

## 📁 파일 구조

```
po-auto-system/
├── server.js          # Express 서버 + 자동 폴링 크론
├── database.js        # SQLite 스키마 및 쿼리
├── graphService.js    # Microsoft Graph API (OAuth + 이메일)
├── claudeService.js   # Claude AI 데이터 추출
├── orders.db          # SQLite 데이터베이스 (자동 생성)
├── .env               # 환경 변수 (직접 작성)
├── src/
│   ├── App.jsx        # 메인 앱 (로그인, 네비게이션)
│   └── components/
│       ├── Dashboard.jsx   # 통계 대시보드
│       ├── OrderList.jsx   # 목록 + 검색/필터
│       └── OrderDetail.jsx # 상세 보기 + 상태 관리
└── package.json
```

---

## 🔄 자동 스캔 동작 방식

1. 서버 시작 시 Microsoft 365 로그인 후 즉시 첫 스캔 실행
2. 이후 `.env`의 `POLL_INTERVAL_MINUTES`마다 자동 실행
3. 키워드: `발주`, `수주`, `purchase order`, `PO`, `주문서`, `견적`
4. 이미 처리된 이메일은 재처리하지 않음 (이메일 ID로 중복 체크)
5. 첫 실행 시 최근 7일치 이메일부터 스캔

---

## 🛠 문제 해결

| 증상 | 해결 방법 |
|------|----------|
| 로그인 후 오류 | `.env`의 CLIENT_ID, CLIENT_SECRET, REDIRECT_URI 확인 |
| 이메일이 감지 안 됨 | `PO_KEYWORDS` 환경변수로 키워드 추가 |
| AI 추출 결과가 부정확함 | Claude API Key 확인, 이메일 첨부파일 형식 확인 |
| DB 초기화 필요 | `orders.db` 파일 삭제 후 재시작 |
