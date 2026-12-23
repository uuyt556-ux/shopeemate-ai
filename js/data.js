/* 쇼피메이트 AI v1.0.0 — 기본 데이터 (참고용 요율, 요금제, 샘플) */
window.SM = window.SM || {};

SM.VERSION = '1.0.0';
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
