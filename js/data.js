/* 쇼피메이트 AI v1.1.0 — 기본 데이터 (참고용 요율, 요금제, 샘플, 원클릭 대량 소싱) */
window.SM = window.SM || {};

SM.VERSION = '1.1.0';
SM.SETTINGS_KEY = 'shopeemate.settings.v1';
SM.GEMINI_KEY = 'shopeemate.gemini.v1';
SM.INPUTS_KEY = 'shopeemate.inputs.v1';

/* 기준일: 2026-12-23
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
  '환율: open.er-api.com 기준 2026-12-23 00:02 UTC (KRW 기준)',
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

/* 전용 부가 서비스 카드 — 월간 상품 등록권 선택 시 예상 요금 미리보기 전용 (실결제 미연동) */
SM.BULK_ADDON = {
  name: '원클릭 AI 대량 소싱',
  badges: ['★ 추천', '부가 서비스', '월간 구독'],
  tagline: 'AI 이미지 생성부터 상품 등록 준비까지 원클릭으로 완성!',
  desc: '월간 상품 등록권으로 매달 필요한 만큼 사용하세요. 유료 플랜(STARTER/PRO) 구독자 전용 부가 서비스입니다.',
  features: ['AI 이미지 자동 생성', '상품 정보 자동 작성', '원클릭 AI 대량 등록', '반자동 소싱 AI 이미지 생성'],
  basePrice: '₩80,000~',
  period: '/ 월 (VAT 별도)',
  quotas: [
    { count: 100, price: 80000 },
    { count: 200, price: 140000 },
    { count: 300, price: 190000 },
    { count: 500, price: 290000 }
  ],
  cta: '사전 신청 / 도입 문의'
};

/* 요금제 (프로토타입 — 결제 미연동) */
SM.PLANS = [
  {
    id: 'free', name: 'FREE', icon: '★', price: '0원', period: '평생 무료',
    desc: '마진 계산 무제한 · AI 월 5회 체험',
    badge: null,
    features: ['8개국 마진 계산 무제한', 'CSV 샘플·참고용 내보내기', 'AI 현지화 카피 월 5회 체험', '썸네일 1:1 · 9:16 무료 렌더'],
    cta: '무료로 시작하기'
  },
  {
    id: 'starter', name: 'STARTER', icon: '⚡', price: '월 29,000원', period: '월간 구독',
    desc: '가볍게 시작하는 셀러',
    badge: '추천',
    features: ['8개국 마진 계산 · CSV 일괄 변환', 'AI 현지화 100건/월', '내 Gemini API 키(BYO) 연결', '썸네일·숏폼 카드 무제한', '요율 설정 저장(브라우저)'],
    cta: 'STARTER 선택하기'
  },
  {
    id: 'pro', name: 'PRO', icon: '♛', price: '월 59,000원', period: '월간 구독',
    desc: '본격적인 마스터 셀러',
    badge: null,
    features: ['AI 현지화 500건/월', '대량 일괄 처리 (CSV 100건+)', '우선 기능 업데이트', '애드온 크레딧 10% 할인'],
    cta: 'PRO 선택하기'
  },
  {
    id: 'addon', name: '애드온', icon: '🎬', price: '9,900원~', period: '크레딧팩',
    desc: '10초 영상 · 이미지 크레딧',
    badge: '2단계 예정',
    addon: true,
    features: ['10초 AI 홍보 영상 1건', '1:1 · 9:16 이미지 크레딧', '크레딧 소진형 · 유료 플랜 전용', '실제 AI 영상 생성은 2단계 오픈 예정'],
    cta: '사전 신청하기'
  }
];
