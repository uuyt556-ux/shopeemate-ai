-- 쇼피메이트 AI v1.4.0 — 포트원(PortOne V2) + KG이니시스 결제 백엔드 D1 스키마
-- 대상 DB: shopeemate-billing-db (Cloudflare D1)
-- 적용 방법:
--   wrangler d1 execute shopeemate-billing-db --remote --file=schema.sql
--   또는 Cloudflare 대시보드 → D1 → shopeemate-billing-db → Console 에서 실행
-- 모든 문장은 IF NOT EXISTS 라 여러 번 실행해도 안전합니다(멱등).

-- ① 회원 (이메일 + 비밀번호 / PBKDF2-SHA256 해시만 저장)
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  phone TEXT,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- ② 로그인 세션 (토큰 원문은 저장하지 않고 SHA-256 해시만 저장)
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

-- ③ 정기결제 구독 (PortOne V2 빌링키 + 다음 결제일)
CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL,
  billing_cycle TEXT NOT NULL,
  status TEXT NOT NULL,
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'KRW',
  billing_key TEXT,
  customer_key TEXT NOT NULL,
  payment_id TEXT,
  started_at TEXT NOT NULL,
  current_period_end TEXT NOT NULL,
  next_billing_at TEXT,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  cancelled_at TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status_next ON subscriptions(status, next_billing_at);
CREATE INDEX IF NOT EXISTS idx_subscriptions_billing_key ON subscriptions(billing_key);

-- ④ 결제 내역 (구독 첫 결제·갱신 결제 + 부가 서비스 단건 결제)
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  product_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  cycle TEXT,
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'KRW',
  status TEXT NOT NULL,
  pg TEXT,
  portone_tx_id TEXT,
  receipt_url TEXT,
  data TEXT,
  created_at TEXT NOT NULL,
  paid_at TEXT,
  cancelled_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_payments_user_created ON payments(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);

-- ⑤ 웹훅 이벤트 (Standard Webhooks webhook-id 기준 멱등성 보장)
CREATE TABLE IF NOT EXISTS webhook_events (
  event_id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  received_at TEXT NOT NULL,
  payload_hash TEXT,
  status TEXT NOT NULL DEFAULT 'processed',
  detail TEXT
);
CREATE INDEX IF NOT EXISTS idx_webhook_events_type ON webhook_events(type);
