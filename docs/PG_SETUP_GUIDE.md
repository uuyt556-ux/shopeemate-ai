# 쇼피메이트 AI — 포트원(PortOne V2) + KG이니시스 PG 연동 가이드 (v1.4.0)

> 2026-12-25 기준 · 쇼피메이트 AI `https://woncheollab.com/shopeemate-ai/` (`uuyt556-ux/shopeemate-ai`)
> 이 문서는 대표님이 포트원 콘솔에서 발급받아 등록해야 하는 값과, PG 가맹 심사 전에 홈페이지에 채워야 할 사업자 정보 체크리스트를 정리한 것입니다.

## 0. 현재 상태 (2026-12-25)

| 항목 | 상태 |
| --- | --- |
| 결제 백엔드 Worker `shopeemate-billing` | ✅ 배포 완료 — `https://shopeemate-billing.uuyt556.workers.dev` |
| D1 데이터베이스 `shopeemate-billing-db` | ✅ 생성 + 스키마 적용 (users · sessions · subscriptions · payments · webhook_events) |
| 정기결제 갱신 크론 | ✅ 매일 03:00 KST (`0 18 * * *` UTC) — 다음 결제일이 된 구독을 서버 청구 |
| 프론트엔드 v1.4.0 | ✅ 서버 회원 로그인 / 요금제·부가 서비스 결제 버튼 / PG 대기 안내 모달 / 「내 구독·결제」 모달 |
| 포트원 키 4종 (Store ID · Channel Key · API Secret · Webhook Secret) | ⏳ **아직 없음** — 등록 전까지 `/api/billing/config` 는 `mode: "unconfigured"` 이고 결제는 진행되지 않습니다 |
| PG 가맹 심사용 홈페이지 사업자 정보 | ✅ **반영 완료 (2026-12-28)** — 푸터·이용약관·개인정보처리방침·환불규정·고객센터·요금제 공시에 사업자 정보 기재 (아래 7장) |

키가 등록되지 않은 상태에서는 유료 플랜·부가 서비스 버튼을 누르면 **"PG 심사·키 등록 대기 중 (포트원 + KG이니시스)"** 안내 모달이 뜨고, 어떤 금액도 청구되지 않습니다. 결제 성공을 흉내내는 코드는 없습니다.

## 1. 연동 구조

```
브라우저 (woncheollab.com/shopeemate-ai)
  │  1) 로그인·구독 상태        → Cloudflare Worker `shopeemate-billing` (Bearer 세션 토큰)
  │  2) 결제창/카드등록창         → PortOne V2 브라우저 SDK (cdn.portone.io/v2/browser-sdk.js, 필요할 때만 지연 로드)
  │       · 정기결제: PortOne.requestIssueBillingKey (KG이니시스 카드) → billingKey 반환
  │       · 단건결제: PortOne.requestPayment (KG이니시스 카드)
  ▼
shopeemate-billing Worker (Cloudflare, D1 `shopeemate-billing-db`)
  │  3) 서버 재검증: GET https://api.portone.io/payments/{paymentId}  (Authorization: PortOne <API Secret>)
  │  4) 정기결제 첫 결제: POST /payments/{paymentId}/billing-key  → 다시 GET 으로 상태·금액 확인
  │  5) 구독·결제 저장 + 다음 결제일 계산
  ▲
PortOne V2 웹훅 → POST https://shopeemate-billing.uuyt556.workers.dev/api/billing/webhook
     (Standard Webhooks 서명 검증 + webhook_events 멱등성)
```

- **금액은 서버가 정합니다.** `worker/billing/src/catalog.js` 의 상수(프론트 요금제 카드와 동일)만 사용하며, 브라우저가 보낸 금액은 무시합니다. PortOne 조회 결과의 `status === "PAID"`, `amount.total`, `currency`, `customer.id`(=`smb_<회원ID>`)가 모두 일치해야만 구독·이용권이 등록됩니다.
- Worker 엔드포인트: `GET /health`, `GET /api/billing/config`, `POST /api/auth/signup|login|logout`, `GET /api/auth/me`, `POST /api/billing/payments/verify`, `POST /api/billing/subscriptions/activate|cancel`, `GET /api/billing/history`, `POST /api/billing/webhook`.
- 기존 `harudam-aikey-proxy` Worker(하루담·아이키 AI 프록시)와는 **완전히 별개**이며 수정하지 않았습니다.

## 2. 대표님이 발급해 주셔야 할 값 (포트원 콘솔)

| 값 | 포트원 관리자콘솔 위치 (2026-12 기준) | Worker 시크릿 이름 |
| --- | --- | --- |
| **Store ID** (상점 아이디, `store-…` 형식) | 관리자콘솔 → 결제연동 → 연동 정보 우측 상단 | `PORTONE_STORE_ID` |
| **Channel Key** (KG이니시스 일반결제 채널) | 관리자콘솔 → 결제연동 → 채널 관리 → 채널 추가 → PG사 **KG이니시스** → 채널 키 복사 | `PORTONE_CHANNEL_KEY` |
| **Channel Key (정기결제용, 선택)** | KG이니시스 정기결제(빌링키) 전용 채널을 따로 만든 경우에만 | `PORTONE_BILLING_CHANNEL_KEY` (없으면 위 Channel Key 사용) |
| **V2 API Secret** | 관리자콘솔 → 결제연동 → 연동 정보 → **V2 API Secret** 발급 | `PORTONE_API_SECRET` |
| **웹훅 시크릿** (`whsec_…`) | 관리자콘솔 → 결제연동 → 연동 정보 → 결제알림(Webhook) 관리 → V2 실연동/테스트 선택 → 웹훅 시크릿 발급 | `PORTONE_WEBHOOK_SECRET` |

> ⚠️ 포트원 콘솔에 입력하는 **PG사 시크릿(Secret Key·OTP 등)** 은 API 인증용이 아닙니다. V2 API 인증에는 반드시 콘솔에서 발급한 **V2 API Secret** 을 사용합니다.

### 등록 방법 (둘 중 하나)

**A. Cloudflare 대시보드 (브라우저)**
1. https://dash.cloudflare.com → 계정 `Uuyt556@gmail.com's Account` → Workers & Pages → `shopeemate-billing` → Settings → Variables and Secrets
2. 위 표의 이름으로 Secret 추가 (값은 포트원 콘솔에서 복사)
3. 저장 후 `https://shopeemate-billing.uuyt556.workers.dev/health` 에서 `portoneConfigured: true`, `webhookConfigured: true` 확인

**B. wrangler 명령 (터미널)**
```bash
cd worker/billing
npx wrangler login                # 또는 CLOUDFLARE_API_TOKEN 환경변수
npx wrangler secret put PORTONE_STORE_ID
npx wrangler secret put PORTONE_CHANNEL_KEY
npx wrangler secret put PORTONE_API_SECRET
npx wrangler secret put PORTONE_WEBHOOK_SECRET
# 정기결제 전용 채널을 따로 만들었다면:
# npx wrangler secret put PORTONE_BILLING_CHANNEL_KEY
```

### 웹훅 설정 (PortOne 콘솔)
- URL: `https://shopeemate-billing.uuyt556.workers.dev/api/billing/webhook`
- Content-Type: `application/json`
- 웹훅 버전: **`2024-04-25`** (Standard Webhooks 형식 — 서명 검증에 필요)
- 테스트 환경과 실연동 환경은 웹훅 URL·시크릿이 각각 다릅니다. 테스트할 때는 테스트 환경의 시크릿을 `PORTONE_WEBHOOK_SECRET` 에, 실결제 전환 시 실연동 시크릿으로 교체하세요.
- 콘솔의 「호출 테스트」로 웹훅을 보내면 Worker 가 서명을 검증하고 `200` 을 돌려줍니다(알 수 없는 이벤트 타입도 200으로 무시 — 포트원 권장).

## 3. 테스트 순서 (키 등록 후)

1. `GET https://shopeemate-billing.uuyt556.workers.dev/health` → `portoneConfigured: true`, `db.connected: true`, `db.schemaReady: true` 확인
2. `GET https://shopeemate-billing.uuyt556.workers.dev/api/billing/config` → `mode: "configured"`, `storeId`·`channelKey`가 공개 값으로 내려옴(API Secret 은 내려오지 않음)
3. 사이트(`https://woncheollab.com/shopeemate-ai/?v=1.4.0`)에서 이메일 회원가입·로그인 → 요금제 배지가 "✅ 결제 연동됨 — 포트원(PortOne V2) · KG이니시스" 로 바뀌는지 확인
4. **포트원 테스트 채널**의 테스트 결제 수단으로 STARTER 월간 결제 1건 진행 → PortOne 콘솔에 결제가 PAID 로 보이는지, 사이트 「내 구독·결제」에 구독·결제 내역·다음 결제일이 표시되는지 확인
   - 결제창 호출 중 문제가 나면 서버가 PortOne 조회 결과를 검증하지 못한 것이므로 구독은 등록되지 않습니다(가짜 성공 없음).
5. 「정기결제 해지 예약」 → 다음 결제일이 "해지 예약 — 다음 결제 없음"으로 바뀌고 빌링키가 삭제되는지 확인
6. 테스트 결제는 포트원 콘솔에서 취소(환불) 처리 — 필요 시 Worker 관리자 콘솔/DB에서도 정리

> 참고: 테스트 카드 번호·테스트 결제 방법은 포트원 테스트 채널 안내를 따르세요(여기서 임의로 적지 않습니다).

## 4. 배포·변경 방법

```bash
cd worker/billing
node --test                            # 백엔드 테스트 15개 (node:sqlite 가짜 D1 + 가짜 PortOne V2)
npx wrangler deploy                    # Worker 재배포 (wrangler.toml: shopeemate-billing / D1 바인딩 DB)
npx wrangler d1 execute shopeemate-billing-db --remote --file=./schema.sql   # 스키마(멱등)
```

- `wrangler.toml` 에 D1 바인딩(`DB` → `4b5993ff-3ec7-4c66-a7ef-ad4ddd6f0a89`)과 크론(`0 18 * * *`)이 들어 있습니다.
- 프론트엔드만 바꿀 때는 저장소 루트(`uuyt556-ux/shopeemate-ai`)를 커밋·푸시하면 됩니다. `js/data.js` 의 `SM.BILLING_API.baseUrl` 이 Worker 주소입니다.
- 스키마는 `schema.sql` 이 단일 원본이며, 여러 번 실행해도 안전(IF NOT EXISTS)합니다.

## 5. 정기결제 갱신·해지 동작

- **첫 결제**: 카드 등록(빌링키 발급) → Worker 가 `POST /payments/{id}/billing-key` 로 즉시 첫 결제 → `GET /payments/{id}` 재조회로 금액·상태 검증 → 구독 저장, `nextBillingAt` = 오늘 + 1개월(연간은 +12개월)
- **갱신**: 매일 03:00 KST 크론이 `next_billing_at <= now` 인 구독을 최대 20건 청구 → 성공 시 기간 연장, 실패 시 `past_due` + 24시간 후 재시도
- **해지 예약**: 다음 결제 중지(`next_billing_at = NULL`) + PortOne 빌링키 삭제 → 이용 기간(`currentPeriodEnd`)까지 사용, 기간이 지나면 `expired`
- **웹훅**: `Transaction.Paid`(브라우저 검증 전에 도착한 결제 보정) · `Transaction.Cancelled`(결제 취소 → 구독 해지) · `Transaction.Failed` · `BillingKey.Deleted`(빌링키 삭제 → 구독 해지) — `webhook-id` 기준 멱등 처리

## 6. 보안 요약

- 비밀번호: Web Crypto **PBKDF2-SHA256**(랜덤 16바이트 솔트, 100,000회) 해시만 D1 저장
- 세션: 32바이트 랜덤 토큰(클라이언트 localStorage) → D1 에는 **SHA-256 해시**만 저장, 30일 만료, 로그아웃 시 삭제
- CORS: `https://woncheollab.com`, `https://www.woncheollab.com`, `https://uuyt556-ux.github.io`, 로컬 `http://127.0.0.1:8912`·`8914` 만 허용
- 시크릿은 Worker secret 에만 있고, `/health`·`/api/billing/config` 어느 응답에도 내려가지 않음(불리언 여부만 노출)
- 웹훅: Standard Webhooks 서명(HMAC-SHA256, `webhook-id.webhook-timestamp.body`) + ±5분 타임스탬프 허용 + `webhook_events` 멱등성
- 결제·구독은 **서버 회원 로그인 후에만** 진행. 브라우저 데모 체험(localStorage)은 결제와 분리되어 있습니다.

## 7. PG 가맹 심사 전 홈페이지에 넣어야 할 사업자 정보 체크리스트 (2026-12-28 반영 완료)

PG 가맹 심사(KG이니시스)에서는 홈페이지 하단(푸터)에 사업자 정보를 표시하도록 요구합니다. 2026-12-28 발급된 사업자등록증(일반과세자, 등록번호 `449-15-03109`)과 대표님 지시(공개 연락처는 이메일만)에 따라 아래 값을 푸터·법적 모달 4종·요금제 공시에 반영했습니다.

| # | 항목 | 현재 상태 | 기재 값 |
| --- | --- | --- | --- |
| 1 | 상호명 | ✅ 기재됨 | `원철프로그램연구소` |
| 2 | 대표자 성명 | ✅ 기재됨 | `이원철` |
| 3 | 사업자등록번호 | ✅ 기재됨 | `449-15-03109` (일반과세자, 개업 2026-05-25) |
| 4 | 통신판매업신고번호 | ✅ 기재됨 | `제15-부산남구-0278호` (기존 도두수산 명의 신고번호 — 대표님이 솔찬이네농수산과 함께 사용 중이라고 하신 번호 그대로 사용. 상호·주소 변경에 따른 변경신고는 별도 진행 필요) |
| 5 | 사업장 소재지(주소) | ⚠️ 미기재 (대표님 요청으로 공개 사이트에서 제외) | 공개 사이트·약관·푸터에는 주소를 넣지 않았습니다. KG이니시스 전자상거래 심사에서 사업장 주소 표기가 반려 사유가 될 수 있어, 심사 요청 시 비상주/가상오피스 또는 최소 표기 여부를 재확인해야 합니다 |
| 6 | 대표 연락처(전화번호) | ⚠️ 미기재 (이메일만 공개) | 사이트에는 전화번호를 넣지 않았습니다. KG이니시스 심사 신청서의 대표번호 입력란에는 다른 번호가 필요할 수 있으니 대표님께서 직접 입력해 주세요 |
| 7 | 이메일(고객센터) | ✅ 기재됨 | `uuyt556@gmail.com` |
| 8 | 호스팅 서비스 제공자 | ✅ 기재됨 | `GitHub Pages (정적 웹 페이지) / Cloudflare Workers (결제·AI 중계 서버)` |
| 9 | 이용약관 · 개인정보처리방침 · 환불규정 | ✅ 링크 있음 (푸터·요금제·로그인 화면) + 각 모달 하단에 사업자 정보 블록 | — |
| 10 | 결제대행사 표기 | ✅ `포트원(PortOne V2) + KG이니시스` | — |
| 11 | 고객센터 · FAQ | ✅ 있음 (운영사 사업자 정보 포함) | — |
| 12 | 서비스명·단가·과금주기·제공기간·청약철회 제한 | ✅ 요금제 섹션 「결제 · 제공 · 환불 안내」 공시 | FREE 0원 / STARTER 월 29,000원 / PRO 월 59,000원 / BUSINESS 월 196,800원(연간 15% 할인), 부가 서비스 단건 80,000~370,000원 (VAT 별도) |

> 사업자 정보는 실제 사실과 일치해야 하며, 변경 시 즉시 갱신해야 합니다.

## 8. 아직 확인되지 않은 것 (정직 고지)

- 포트원 키 등록 후 **실제 포트원 테스트 채널 결제창 호출·첫 결제·웹훅 수신은 아직 실측하지 못했습니다.** (현재는 백엔드 단위·통합 테스트 15개와 가짜 PortOne V2 API 로만 검증됨)
- KG이니시스 정기결제는 별도 계약·채널 설정에 따라 빌링키 발급 PG사가 다를 수 있습니다. 콘솔에서 KG이니시스 신용카드 빌링키(정기결제) 채널이 발급 가능한지 확인이 필요합니다.
- 사업자 정보·통신판매업 신고·PG 가맹 심사는 대표님 몫이며, 심사 통과 전에는 실결제를 켜지 않는 것을 권장합니다.
