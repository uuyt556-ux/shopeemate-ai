# shopeemate-billing — 쇼피메이트 AI 결제 백엔드 (Cloudflare Worker + D1)

포트원(PortOne V2) + KG이니시스 결제(정기결제 빌링키 + 단건 부가 서비스)를 처리하는 Worker 입니다.
기존 `harudam-aikey-proxy` Worker 와는 별개이며 그 Worker 를 호출·의존하지 않습니다.

- 배포 주소: `https://shopeemate-billing.uuyt556.workers.dev`
- D1: `shopeemate-billing-db` (`4b5993ff-3ec7-4c66-a7ef-ad4ddd6f0a89`), 바인딩 이름 `DB`
- 크론: `0 18 * * *` (매일 03:00 KST) — 정기결제 갱신 배치
- 프론트 설정 위치: `js/data.js` → `SM.BILLING_API.baseUrl`

## 파일

| 파일 | 역할 |
| --- | --- |
| `schema.sql` | D1 스키마 (users · sessions · subscriptions · payments · webhook_events + 인덱스, 멱등) |
| `src/index.js` | 라우팅, `/health`, 오류 처리, `scheduled()` |
| `src/catalog.js` | 서버 확정 금액(플랜·부가 서비스·주문명) — 단일 진실 원천 |
| `src/auth.js` | 회원가입·로그인·로그아웃·내 정보 (PBKDF2-SHA256 + SHA-256 세션 해시) |
| `src/billing.js` | 결제 검증 · 정기결제 활성화/해지 · 내역 · 갱신 배치 |
| `src/webhook.js` | PortOne V2 웹훅 (Standard Webhooks 서명 검증 + 멱등성) |
| `src/portone.js` | PortOne V2 REST API 클라이언트 (`Authorization: PortOne <API Secret>`) |
| `src/crypto.js` | PBKDF2·SHA-256·HMAC·Standard Webhooks 검증 |
| `src/http.js` | JSON 응답 · CORS(허용 오리진 제한) · 본문 파싱 |
| `test/` | node:test 통합·단위 테스트 (가짜 D1 = node:sqlite, 가짜 PortOne V2 = fetch 인터셉트) |
| `testlib/helpers.mjs` | 테스트 도우미 (스키마 적용, Worker 호출, 가짜 PortOne, 웹훅 서명) |

## 환경변수 (Worker 시크릿)

| 이름 | 설명 |
| --- | --- |
| `PORTONE_STORE_ID` | 포트원 상점 아이디 (브라우저 SDK 공개 값) |
| `PORTONE_CHANNEL_KEY` | KG이니시스 일반결제 채널 키 |
| `PORTONE_BILLING_CHANNEL_KEY` (선택) | 정기결제 전용 채널 키 (없으면 `PORTONE_CHANNEL_KEY` 사용) |
| `PORTONE_API_SECRET` | V2 API Secret — **서버 전용** |
| `PORTONE_WEBHOOK_SECRET` | 웹훅 시크릿 (`whsec_…`) — 서버 전용 |

`ALLOWED_ORIGINS` · `APP_BASE_URL` 은 `wrangler.toml` 의 `[vars]` 로 관리합니다.

## 명령

```bash
node --test                                              # 백엔드 테스트 전체
npx wrangler deploy                                      # Worker 배포
npx wrangler d1 execute shopeemate-billing-db --remote --file=./schema.sql   # 스키마 적용(멱등)
npx wrangler secret put PORTONE_STORE_ID                 # 시크릿 등록 (아래 4개 동일)
npx wrangler secret put PORTONE_CHANNEL_KEY
npx wrangler secret put PORTONE_API_SECRET
npx wrangler secret put PORTONE_WEBHOOK_SECRET
```

## API 요약

| 메서드 | 경로 | 인증 | 설명 |
| --- | --- | --- | --- |
| GET | `/health` | — | 버전 · DB 연결/스키마 · `portoneConfigured` · `webhookConfigured` (시크릿 값 미노출) |
| GET | `/api/billing/config` | — | 공개 설정: `mode: configured\|unconfigured`, 공개 `storeId`·`channelKey`, 플랜·부가 서비스 서버 확정 금액 |
| POST | `/api/auth/signup` | — | `{name,email,password(8~128)}` → `{user, token, expiresAt}` |
| POST | `/api/auth/login` | — | `{email,password}` → `{user, token, expiresAt}` |
| POST | `/api/auth/logout` | Bearer | 세션 삭제 |
| GET | `/api/auth/me` | Bearer | 내 정보 |
| POST | `/api/billing/payments/verify` | Bearer | `{paymentId, productId}` → PortOne 결제 조회로 상태·금액·통화·고객 검증 후 저장 |
| POST | `/api/billing/subscriptions/activate` | Bearer | `{billingKey, planId, billingCycle, phone}` → 빌링키 확인 + 첫 결제 + 재조회 검증 + 구독 저장 |
| POST | `/api/billing/subscriptions/cancel` | Bearer | 해지 예약(다음 결제 중지 + 빌링키 삭제) |
| GET | `/api/billing/history` | Bearer | 내 구독 상태 + 결제 내역 + 보유 부가 서비스 + 합계 |
| POST | `/api/billing/webhook` | 서명 | PortOne V2 웹훅 수신 (Standard Webhooks, `webhook-id` 멱등) |

상세 설정 절차와 PG 심사 체크리스트는 저장소 루트의 `docs/PG_SETUP_GUIDE.md` 를 참고하세요.
