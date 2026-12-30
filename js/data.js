/* 쇼피메이트 AI v1.5.0 — 기본 데이터 (참고용 요율, 요금제, 샘플, 원클릭 대량 소싱, 가상 모델 컷, 운영·트렌드) */
window.SM = window.SM || {};

SM.VERSION = '1.6.0';
SM.SETTINGS_KEY = 'shopeemate.settings.v1';
SM.GEMINI_KEY = 'shopeemate.gemini.v1';
SM.INPUTS_KEY = 'shopeemate.inputs.v1';
SM.OPS_KEY = 'shopeemate.ops.v1';
SM.BILLING_KEY = 'shopeemate.billing.v1';
SM.AUTH_KEY = 'shopeemate.auth.v1';
SM.FX_KEY = 'shopeemate.fx.v1';
SM.CLIENT_KEY = 'shopeemate.clientId.v1';
SM.ONBOARD_KEY = 'shopeemate.onboarding.v1';
SM.LAST_BACKUP_KEY = 'shopeemate.lastBackup.v1';
SM.TEMPLATE_KEY = 'shopeemate.templates.v1'; /* v1.5.0 — AI 현지화 설명 템플릿 (최대 10개, localStorage) */
SM.DASH_KEY = 'shopeemate.dashboard.v1'; /* v1.6.0 — 대시보드 시작하기 가이드 진행 플래그 (브라우저 로컬) */

/* ───── 실시간 환율 (v1.3.0) — open.er-api.com / KRW 기준, 6시간 캐시 ───── */
SM.FX_CONFIG = {
  url: 'https://open.er-api.com/v6/latest/KRW',
  source: 'open.er-api.com',
  sourceLabel: 'ExchangeRate-API (open.er-api.com)',
  ttlMs: 6 * 60 * 60 * 1000,
  timeoutMs: 12000,
  fallbackAsOf: '2026-12-23'
};

/* ───── 내장 AI (키리스) 프록시 (v1.3.0) ─────
 * 하루담·아이키가 함께 쓰는 운영 중인 Cloudflare Workers AI 프록시입니다.
 * appToken 은 앱 식별용 공개 값이며 Google API 키가 아닙니다(키는 서버에만 보관).
 * 하루 30회(브라우저 clientId 기준) 한도, 초과·실패 시 템플릿 엔진으로 자동 대체합니다.
 * 2026-12-25 부터 프록시가 X-App: shopeemate 를 정식 앱으로 인식해 전용 버킷으로 셉니다
 * (브라우저 30회 · IP 300회 · 쇼피메이트 전체 1,500회 / 모든 앱 공용 3,000회 안전선). */
SM.AI_PROXY = {
  url: 'https://harudam-aikey-proxy.uuyt556.workers.dev',
  app: 'shopeemate',
  version: '1.5.0',
  appToken: 'hd-ak-app-2026-1',
  timeoutMs: 26000,
  chunkSize: 4
};

/* ───── 결제·구독 백엔드 (v1.4.0 — 포트원 PortOne V2 + KG이니시스) ─────
 * Cloudflare Worker `shopeemate-billing` + D1 `shopeemate-billing-db`.
 * 브라우저 SDK(CDN)는 실제 결제를 시작할 때만 지연 로드합니다(js/billing.js).
 * 포트원 키(Store ID · Channel Key · API Secret)는 서버 시크릿에만 있으며, 여기에는 넣지 않습니다. */
SM.BILLING_API = {
  baseUrl: 'https://shopeemate-billing.uuyt556.workers.dev',
  sdkUrl: 'https://cdn.portone.io/v2/browser-sdk.js'
};

/* 기본 환율 기준일: 2026-12-23 (실시간 API 실패 시 폴백)
 * 환율: open.er-api.com (2026-12-23 00:02 UTC) — 1 현지통화 = X KRW
 * 판매수수료(SLS, VAT 포함)·거래(해외 PG) 수수료: 쇼피코리아 셀러교육허브 '쇼피 마켓별 수수료 안내'
 *   (shopee.kr/edu/article/10624, Last checked 2026/12/17)
 * 서비스수수료: 싱가포르 0.80% (SLS Plus+ 기준, 참고)
 * 고정비(플랫폼 인프라 서비스 수수료): MY 0.54 MYR / PH 5 PHP / VN 3,000 VND / TH 1.07 THB (참고)
 * 국제배송비(SLS 판매자 부담 해외배송비): 쇼피코리아 마켓별 해외 배송비 요율표 정리값 (2026-11-08 확인)
 *   싱가포르 2026.6.1~ / 그 외 2026.7.1~ 요율
 * 인출수수료: Payoneer 1.2% (쇼피코리아 경유 가입 시 0.9%)
 * ※ 모든 값은 참고용 기본값이며 최신 쇼피 공식 요율과 다를 수 있습니다. 설정에서 직접 수정할 수 있습니다.
 */
SM.COUNTRIES = [
  { code: 'SG', name: '싱가포르', flag: '🇸🇬', currency: 'SGD', symbol: 'S$', lang: 'en', langLabel: 'English (Singapore)',
    rate: 1028.81, commission: 15.35, transaction: 3.00, service: 0.80, fixedLocal: 0, step: 0.1, decimals: 2,
    shipEffective: '2026.6.1~', shopeeTag: '#ShopeeSG' },
  { code: 'MY', name: '말레이시아', flag: '🇲🇾', currency: 'MYR', symbol: 'RM', lang: 'en', langLabel: 'English (Malaysia)',
    rate: 320.51, commission: 16.58, transaction: 3.78, service: 0, fixedLocal: 0.54, step: 0.1, decimals: 2,
    shipEffective: '2026.7.1~', shopeeTag: '#ShopeeMY' },
  { code: 'PH', name: '필리핀', flag: '🇵🇭', currency: 'PHP', symbol: '₱', lang: 'en', langLabel: 'English (Philippines)',
    rate: 20.807, commission: 10.01, transaction: 2.24, service: 0, fixedLocal: 5, step: 1, decimals: 0,
    shipEffective: '2026.7.1~', shopeeTag: '#ShopeePH' },
  { code: 'VN', name: '베트남', flag: '🇻🇳', currency: 'VND', symbol: '₫', lang: 'vi', langLabel: 'Tiếng Việt',
    rate: 0.05131, commission: 17.00, transaction: 6.00, service: 0, fixedLocal: 3000, step: 1000, decimals: 0,
    shipEffective: '2026.7.1~', shopeeTag: '#ShopeeVN' },
  { code: 'TH', name: '태국', flag: '🇹🇭', currency: 'THB', symbol: '฿', lang: 'th', langLabel: 'ภาษาไทย',
    rate: 39.27, commission: 21.77, transaction: 3.21, service: 0, fixedLocal: 1.07, step: 1, decimals: 0,
    shipEffective: '2026.7.1~', shopeeTag: '#ShopeeTH' },
  { code: 'TW', name: '대만', flag: '🇹🇼', currency: 'TWD', symbol: 'NT$', lang: 'zh', langLabel: '繁體中文',
    rate: 40.39, commission: 14.15, transaction: 2.50, service: 0, fixedLocal: 0, step: 1, decimals: 0,
    shipEffective: '2026.7.1~', shopeeTag: '#ShopeeTW' },
  { code: 'BR', name: '브라질', flag: '🇧🇷', currency: 'BRL', symbol: 'R$', lang: 'pt', langLabel: 'Português (Brasil)',
    rate: 236.18, commission: 13.35, transaction: 2.00, service: 0, fixedLocal: 0, step: 0.1, decimals: 2,
    shipEffective: '2026.7.1~', shopeeTag: '#ShopeeBR' },
  { code: 'MX', name: '멕시코', flag: '🇲🇽', currency: 'MXN', symbol: 'MX$', lang: 'es', langLabel: 'Español (México)',
    rate: 66.97, commission: 15.35, transaction: 2.00, service: 0, fixedLocal: 0, step: 1, decimals: 0,
    shipEffective: '2026.7.1~', shopeeTag: '#ShopeeMX' }
];

/* SLS 판매자 부담 해외배송비 (현지통화, 구간 앵커값) — 구간 사이는 선형 보간, 2kg 초과는 마지막 구간 기울기로 추정 */
SM.SHIP_WEIGHTS = [50, 100, 200, 300, 500, 1000, 2000];
SM.SHIP_TABLE = {
  SG: [0.80, 1.20, 2.00, 2.80, 4.40, 8.40, 15.40],
  MY: [1.80, 2.80, 4.80, 6.80, 10.80, 20.80, 40.80],
  PH: [31, 46, 76, 106, 166, 366, 766],
  VN: [9450, 14950, 25950, 36950, 58950, 103950, 163950],
  TH: [25.20, 34.70, 53.70, 72.70, 110.70, 205.70, 395.70],
  TW: [15.10, 21.60, 34.60, 47.60, 73.60, 138.60, 268.60],
  BR: [5.00, 12.00, 26.00, 40.00, 68.00, 138.00, 278.00],
  MX: [54.60, 79.60, 119.60, 159.60, 219.60, 369.60, 669.60]
};

SM.DEFAULT_WITHDRAW = 1.2;

SM.SOURCES = [
  '환율: 실시간 open.er-api.com (KRW 기준 · 6시간 캐시 · 「환율 새로고침」으로 즉시 갱신) · API 실패 시 2026-12-23 기준 기본값 사용',
  '판매·거래 수수료: 쇼피코리아 셀러교육허브 「쇼피 마켓별 수수료 안내」(shopee.kr/edu/article/10624, 2026-12-17 확인 기준, SLS·VAT 포함)',
  '서비스 수수료: 싱가포르 0.80% (SLS Plus+ 기준, 2026년 요율표 참고)',
  '고정비(플랫폼 인프라 서비스 수수료): MY 0.54 MYR · PH 5 PHP · VN 3,000 VND · TH 1.07 THB (주문당, 참고)',
  '국제배송비(SLS 판매자 부담 해외배송비): 쇼피코리아 마켓별 해외 배송비 요율표 정리값 (2026-11-08 확인, SG 2026.6.1~ / 그 외 2026.7.1~)',
  '인출 수수료: Payoneer 1.2% (쇼피코리아 경유 가입 시 0.9%)'
];

/* 샘플 상품 3개 (샘플 CSV 다운로드와 동일) */
SM.SAMPLE_PRODUCTS = [
  { name: '제주 조각 감귤 1kg', costKrw: 8500, weightG: 1100, domesticKrw: 3000, packingKrw: 500, targetMarginPct: 20, discountPct: 15 },
  { name: '수제 부산 어묵 모둠 1kg', costKrw: 7900, weightG: 1200, domesticKrw: 3000, packingKrw: 800, targetMarginPct: 25, discountPct: 10 },
  { name: '스테인리스 텀블러 500ml', costKrw: 6200, weightG: 420, domesticKrw: 2800, packingKrw: 400, targetMarginPct: 30, discountPct: 20 }
];

SM.DEFAULT_PRODUCT = {
  name: '제주 조각 감귤 1kg', costKrw: 8500, weightG: 1100, domesticKrw: 3000, packingKrw: 500, targetMarginPct: 20, discountPct: 15
};

/* ───── 원클릭 AI 대량 소싱 (v1.1.0) ───── */
/* 한 줄 형식: 상품명, 원가(KRW), 무게(g), 카테고리, 특징( / 로 구분) */
SM.BULK_SAMPLES = [
  '제주 조각 감귤 1kg, 8500, 1100, 식품, 당도 높은 제주 감귤 / 산지직송으로 신선하게 / 무농약 재배 / 선물용 포장 가능',
  '수분 마스크팩 10매, 4200, 260, 뷰티, 저자극 테스트 완료 / 보습 성분 가득 / 비건 포뮬러 / 매일 쓰기 좋은 데일리 팩',
  '접이식 캠핑 랜턴, 6900, 380, 생활, 접이식으로 휴대 간편 / 방수 IPX4 / 무선 사용 가능 / 캠핑 필수템',
  '미니 보조배터리 10000mAh, 8900, 240, 디지털, 대용량 10000mAh / 가벼운 휴대용 / 무선 충전 가능 / 정품',
  '반려견 배변패드 50매, 5300, 900, 반려동물, 대용량 50매 / 흡수력 좋은 패드 / 레몬 향 / 반려동물 전용'
];

SM.BULK_DEFAULTS = { domesticKrw: 3000, packingKrw: 500, targetMarginPct: 20, discountPct: 15, weightG: 500 };

/* 전용 부가 서비스 카드 — 월간 상품 등록권 (v1.4.0: 포트원 + KG이니시스 단건 결제 연동 · 키 등록 대기) */
SM.BULK_ADDON = {
  name: '원클릭 AI 대량 소싱',
  badges: ['★ 추천', '부가 서비스', '월간 구독'],
  tagline: '대량 마진·현지화 카피·썸네일·엑셀까지 원클릭으로 완성!',
  desc: '월간 상품 등록권으로 매달 필요한 만큼 사용하세요. 유료 플랜(STARTER/PRO/BUSINESS) 구독자 전용 부가 서비스입니다. 서버 AI 이미지 생성·쇼피 자동 등록은 2단계 예정입니다.',
  features: ['대량 마진·현지화·1:1 썸네일 생성', '대량등록용 CSV · XLSX(.xlsx) 내보내기', '반자동 소싱 이미지 3종 변형 + 가상 모델 컷 4종'],
  soon: ['서버 AI 실사 이미지 자동 생성', '쇼피 오픈플랫폼 원클릭 자동 등록'],
  basePrice: '₩80,000~',
  period: '/ 월 (VAT 별도)',
  quotas: [
    { count: 100, price: 80000 },
    { count: 200, price: 140000 },
    { count: 300, price: 190000 },
    { count: 500, price: 290000 }
  ],
  cta: '월간 등록권 결제하기'
};

/* 보라색 글로우 부가 서비스 카드 — AI 상품 비디오 생성 (월간 비디오 생성권, v1.4.0: 포트원 + KG이니시스 단건 결제 연동 · 키 등록 대기) */
SM.VIDEO_ADDON = {
  name: 'AI 상품 비디오 생성',
  badges: ['🎬 NEW', '부가 서비스', '월간 구독'],
  tagline: '상품 이미지 한 장으로 10초 AI 홍보 영상을 자동 생성!',
  desc: '월간 비디오 생성권으로 매달 필요한 만큼 사용하세요. 유료 플랜(STARTER/PRO/BUSINESS) 구독자 전용 부가 서비스입니다. 서버 AI 실사 영상 생성·쇼피 자동 등록은 2단계 예정입니다.',
  features: ['10초 모션 미리보기(.webm) — 지금 무료 제공', '1:1 · 9:16 썸네일 카드 — 지금 무료 제공'],
  soon: ['AI 실사 홍보 영상 자동 생성', 'Shopee Global SKU 상품 비디오 자동 등록'],
  basePrice: '₩95,000~',
  period: '/ 월 (VAT 별도)',
  quotas: [
    { count: 10, price: 95000 },
    { count: 30, price: 240000 },
    { count: 50, price: 370000 }
  ],
  cta: '월간 생성권 결제하기'
};

/* 요금제 (v1.4.0 — 정기결제: 포트원 PortOne V2 + KG이니시스 빌링키, 서버 확정 금액은 worker/billing/src/catalog.js 가 기준). 연간 = 월간 정가의 15% 할인된 월 환산 금액
 * features = 지금 v1.3.0에서 제공되는 기능 / soon = 2단계 예정 기능(정직 표기) */
SM.PLANS = [
  {
    id: 'free', name: 'FREE', icon: '★', badge: null,
    desc: '무료로 핵심 도구부터 시작',
    monthly: 0, yearly: 0, period: '평생 무료',
    features: ['8개국 마진 계산 무제한 (반품·손실률 · 광고비 · 목표 순이익률 역산)', 'CSV · XLSX(.xlsx) 내보내기', '내장 AI 현지화 체험 (하루 30회) · 과장 표현 검출', '썸네일 1:1 · 9:16 무료 렌더', '가상 모델 컷 합성 4종 (초상권 0원)', '5초/10초 모션 미리보기(.webm)', '옵션 자동 변환기 · 등록 전 자동 검수 · 가격·품절 변동 비교'],
    soon: [],
    cta: '무료로 시작하기'
  },
  {
    id: 'starter', name: 'STARTER', icon: '⚡', badge: '추천',
    desc: '가볍게 시작하는 셀러',
    monthly: 29000, yearly: 24650,
    features: ['8개국 마진 계산 · CSV/.xlsx 일괄 변환', '실시간 환율 자동 반영 (6시간 캐시)', '내장 AI 현지화(키리스) + 내 Gemini 키(BYO)', '썸네일·숏폼 카드 무제한', '데이터 JSON 백업·복원'],
    soon: ['AI 현지화 월 100건 전용 한도'],
    cta: 'STARTER 선택하기'
  },
  {
    id: 'pro', name: 'PRO', icon: '♛', badge: null,
    desc: '본격적인 마스터 셀러',
    monthly: 59000, yearly: 50150,
    features: ['STARTER의 모든 현재 기능', '원클릭 대량 소싱 (마진·카피·썸네일·CSV/.xlsx)', '운영·트렌드 7기능 (브라우저 저장)', '우선 기능 업데이트'],
    soon: ['AI 현지화 월 500건 전용 한도', '대량 일괄 처리 (CSV 100건+)', '부가 서비스 10% 할인'],
    cta: 'PRO 선택하기'
  },
  {
    id: 'business', name: 'BUSINESS', icon: 'rocket', badge: null,
    desc: '대규모 운영을 위한 엔터프라이즈',
    monthly: 196800, yearly: 166400,
    specs: [['지원 지역', '8개국 전체'], ['주문 수집', '무제한 (API 연동 후)'], ['반자동 소싱', '750건/월 (출시 기준)']],
    featTitle: '지금 쓸 수 있는 기능',
    features: ['통합 대시보드', '상품 매입가 관리', '스마트 마진 계산', '대량 할인 캠페인 시뮬레이터', '자동 부스팅 스케줄러 (시뮬레이션)', '플래시딜 자동화 설정', 'AI 트렌드 샘플 탐색'],
    soon: ['쇼피 오픈플랫폼 API 실연동 (자동 부스팅·플래시딜 자동 실행)', '주문 수집 · 실시간 트렌드 크롤링'],
    cta: 'BUSINESS 선택하기'
  }
];

/* 정직한 기능 제공 범위 표 (요금제 섹션) */
SM.FEATURE_MATRIX = [
  ['8개국 마진·판매가 계산 + CSV/.xlsx', '지금 제공', ''],
  ['정밀 마진 — 반품·손실률 · 주문당 광고비 반영', '지금 제공', ''],
  ['목표 순이익률 → 적정 쇼피 판매가 자동 역산 (8개국)', '지금 제공', ''],
  ['URL 목록 정리 · 쿠팡/네이버/1688/알리익스프레스 빠른 검색 링크', '지금 제공', '실시간 자동 크롤링은 공식 API 승인·백엔드 서버 연동 후 2단계 예정'],
  ['수집·업로드 상품 수익성 필터 (최소 마진율 · 최대 매입가 · 저수익 숨김)', '지금 제공', ''],
  ['상품 옵션 자동 변환기 (한→영 표준화 · 조합 생성 · 오류 감지 · CSV)', '지금 제공', ''],
  ['과장·허위 효능 표현 검출 · 원본 vs AI 비교 · 설명 템플릿 저장', '지금 제공', ''],
  ['쇼피 등록 전 자동 검수 (상품명·이미지·가격·무게·옵션·위험 키워드)', '지금 제공', ''],
  ['가격·품절 변동 비교 (이전 기준표 vs 최신 CSV Diff)', '지금 제공', ''],
  ['쿠팡·네이버 실시간 자동 크롤링 · 쇼피 Open API 주문·재고 자동 동기화', '2단계 예정', '공식 API 승인·백엔드 서버 연동 후 지원'],
  ['실시간 환율 (open.er-api.com · 6시간 캐시)', '지금 제공', ''],
  ['내장 AI 현지화 (키리스 · 하루 30회)', '지금 제공', '유료 플랜 월 건수 확대'],
  ['내 Gemini API 키(BYO) 연결', '지금 제공', ''],
  ['1:1 · 9:16 썸네일 · 5~10초 모션 .webm', '지금 제공', '서버 AI 실사 영상'],
  ['가상 모델 컷 4종 합성 (초상권 0원 · AI 생성 가상 모델)', '지금 제공', ''],
  ['원클릭 대량 소싱 (마진·카피·썸네일·CSV/.xlsx)', '지금 제공', '쇼피 자동 등록'],
  ['운영·트렌드 7기능 (브라우저 저장)', '지금 제공 (시뮬레이션)', '쇼피 API 실연동'],
  ['데이터 JSON 백업 · 복원', '지금 제공', ''],
  ['유료 결제(PG) · 구독 관리 (포트원 + KG이니시스)', '지금 제공 (PG 심사·키 등록 대기)', '키 등록 후 결제 개시'],
  ['Google/카카오 소셜 로그인', '2단계 예정', '이메일 서버 회원 로그인은 지금 제공']
];

/* ───── 운영·트렌드 (v1.2.2) — BUSINESS 7개 기능 실사용 프로토타입 (브라우저 localStorage) ───── */
SM.OPS_SAMPLES = {
  purchases: [
    { id: 'p1', name: '제주 조각 감귤 1kg', supplier: '제주 산지직송', costKrw: 8500, weightG: 1100, memo: '겨울 시즌 · 산지직송', domesticKrw: 3000, packingKrw: 500, targetMarginPct: 20 },
    { id: 'p2', name: '수분 마스크팩 10매', supplier: '부산 코스메틱', costKrw: 4200, weightG: 260, memo: '뷰티 데일리 · 재구매 높음', domesticKrw: 2500, packingKrw: 300, targetMarginPct: 25 },
    { id: 'p3', name: '접이식 캠핑 랜턴', supplier: '김해 캠핑몰', costKrw: 6900, weightG: 380, memo: '캠핑 시즌 · 수요 꾸준', domesticKrw: 2800, packingKrw: 400, targetMarginPct: 40 }
  ],
  boost: {
    country: 'SG',
    slots: [
      { productId: 'p1', active: true },
      { productId: 'p2', active: true },
      { productId: 'p3', active: false },
      { productId: '', active: false },
      { productId: '', active: false }
    ]
  },
  flash: { band: '20:00–22:00', discountPct: 15, stockQuota: 30, minMarginPct: 5 },
  sim: { discountPct: 20, minMarginPct: 8 }
};
SM.FLASH_BANDS = ['00:00–02:00', '08:00–10:00', '12:00–14:00', '18:00–20:00', '20:00–22:00', '22:00–24:00'];
SM.BOOST_INTERVAL_HOURS = 4;
SM.BOOST_MAX_SLOTS = 5;

/* AI 트렌드 상품 탐색 — 샘플 큐레이션 6종 (실시간 크롤링 아님 · 샘플 데이터 정직 표기) */
SM.TREND_SAMPLES = [
  { id: 't1', name: '실리콘 접이식 물병 750ml', category: 'living', categoryKo: '생활', countries: ['SG', 'MY'], costKrw: 3800, weightG: 240, features: '접이식으로 휴대 간편 / 식품용 실리콘 / 누수 방지 캡', reason: '싱가포르·말레이시아 친환경 리필 수요 증가' },
  { id: 't2', name: '비건 수분 마스크팩 10매', category: 'beauty', categoryKo: '뷰티', countries: ['PH', 'VN'], costKrw: 4200, weightG: 260, features: '저자극 테스트 완료 / 보습 성분 가득 / 비건 포뮬러', reason: 'K-뷰티 데일리 마스크팩 재구매율 높음' },
  { id: 't3', name: '미니 무선 손선풍기', category: 'digital', categoryKo: '디지털', countries: ['TH', 'VN'], costKrw: 5900, weightG: 310, features: '3단 풍속 / USB-C 충전 / 휴대용 스트랩', reason: '태국·베트남 연중 무더위 시즌 상시 수요' },
  { id: 't4', name: '반려견 배변패드 50매', category: 'pet', categoryKo: '반려동물', countries: ['TW', 'MY'], costKrw: 5300, weightG: 900, features: '대용량 50매 / 흡수력 좋은 패드 / 레몬 향', reason: '대만·말레이시아 반려동물 소모품 반복 구매' },
  { id: 't5', name: '캠핑 접이식 랜턴', category: 'living', categoryKo: '생활', countries: ['TH', 'MY'], costKrw: 6900, weightG: 380, features: '접이식으로 휴대 간편 / 방수 IPX4 / 무선 사용 가능', reason: '동남아 캠핑·아웃도어 트렌드 상승' },
  { id: 't6', name: '저자극 톤업 선크림 SPF50', category: 'beauty', categoryKo: '뷰티', countries: ['TW', 'SG'], costKrw: 6400, weightG: 120, features: 'SPF50+ PA++++ / 저자극 / 워터프루프', reason: '대만·싱가포르 자외선 차단 K-스킨케어 인기' }
];
