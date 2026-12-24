/* 쇼피메이트 AI v1.2.3 — 즉시 체험 모드(템플릿 엔진) 다국어 데이터
 * 언어 순서: [en, vi, th, zh(번체), pt, es]
 */
window.SM = window.SM || {};

SM.L10N = {
  LANGS: ['en', 'vi', 'th', 'zh', 'pt', 'es'],
  LANG_LABEL: { en: 'English', vi: 'Tiếng Việt', th: 'ภาษาไทย', zh: '繁體中文', pt: 'Português', es: 'Español' },

  /* 핵심 소구점/특징 키워드 사전 (한국어 부분 일치) */
  FEATURES: [
    { k: '당도', t: ['Naturally sweet & juicy', 'Vị ngọt tự nhiên, mọng nước', 'หวานฉ่ำตามธรรมชาติ', '自然香甜多汁', 'Naturalmente doce e suculento', 'Naturalmente dulce y jugoso'] },
    { k: '산지직송', t: ['Direct from the farm', 'Gửi trực tiếp từ nông trại', 'ส่งตรงจากฟาร์ม', '產地直送', 'Direto da fazenda', 'Directo de la granja'] },
    { k: '무농약', t: ['Pesticide-free', 'Không thuốc trừ sâu', 'ปลอดสารเคมี', '無農藥', 'Sem agrotóxicos', 'Sin pesticidas'] },
    { k: '유기농', t: ['Certified organic', 'Hữu cơ', 'ออร์แกนิก', '有機認證', 'Orgânico', 'Orgánico'] },
    { k: '신선', t: ['Freshly harvested', 'Tươi mới thu hoạch', 'สดใหม่', '新鮮現採', 'Fresco', 'Recién cosechado'] },
    { k: '국내산', t: ['Made in Korea', 'Xuất xứ Hàn Quốc', 'ผลิตจากเกาหลี', '韓國製造', 'Fabricado na Coreia', 'Hecho en Corea'] },
    { k: '수제', t: ['Handmade', 'Thủ công', 'ทำมือ', '手工製作', 'Feito à mão', 'Hecho a mano'] },
    { k: '천연', t: ['Natural ingredients', 'Thành phần thiên nhiên', 'ส่วนผสมจากธรรมชาติ', '天然成分', 'Ingredientes naturais', 'Ingredientes naturales'] },
    { k: '냉동', t: ['Frozen at peak freshness', 'Cấp đông tươi ngon', 'แช่แข็งคงความสด', '急速冷凍保鮮', 'Congelado no ponto', 'Congelado en su punto'] },
    { k: '건조', t: ['Naturally dried', 'Sấy khô tự nhiên', 'ตากแห้งธรรมชาติ', '自然風乾', 'Seco naturalmente', 'Secado natural'] },
    { k: '무료배송', t: ['Free shipping', 'Miễn phí vận chuyển', 'ส่งฟรี', '免運費', 'Frete grátis', 'Envío gratis'] },
    { k: '빠른배송', t: ['Fast dispatch', 'Giao hàng nhanh', 'จัดส่งรวดเร็ว', '快速出貨', 'Envio rápido', 'Envío rápido'] },
    { k: '선물포장', t: ['Gift wrapping available', 'Có gói quà', 'มีบริการห่อของขวัญ', '提供禮盒包裝', 'Embalagem para presente', 'Embalaje para regalo'] },
    { k: '선물', t: ['Gift-ready', 'Sẵn sàng làm quà tặng', 'เหมาะเป็นของขวัญ', '送禮首選', 'Pronto para presentear', 'Ideal para regalar'] },
    { k: '대용량', t: ['Large value pack', 'Gói dung tích lớn', 'แพ็กใหญ่คุ้มค่า', '大容量超值組', 'Embalagem econômica', 'Paquete grande'] },
    { k: '가정용', t: ['Family size', 'Cỡ gia đình', 'ขนาดครอบครัว', '家庭號', 'Tamanho família', 'Tamaño familiar'] },
    { k: '휴대', t: ['Portable', 'Tiện mang theo', 'พกพาสะดวก', '方便攜帶', 'Portátil', 'Portátil'] },
    { k: '방수', t: ['Waterproof', 'Chống nước', 'กันน้ำ', '防水', 'À prova d\'água', 'Resistente al agua'] },
    { k: '무선', t: ['Wireless', 'Không dây', 'ไร้สาย', '無線', 'Sem fio', 'Inalámbrico'] },
    { k: '저자극', t: ['Gentle on sensitive skin', 'Dịu nhẹ cho da nhạy cảm', 'อ่อนโยนต่อผิวแพ้ง่าย', '溫和低敏', 'Suave para pele sensível', 'Suave para piel sensible'] },
    { k: '보습', t: ['Deep hydration', 'Cấp ẩm sâu', 'กักเก็บความชุ่มชื้น', '深層保濕', 'Hidratação profunda', 'Hidratación profunda'] },
    { k: '비건', t: ['Vegan formula', 'Công thức thuần chay', 'สูตรวีแกน', '純素配方', 'Fórmula vegana', 'Fórmula vegana'] },
    { k: '친환경', t: ['Eco-friendly', 'Thân thiện môi trường', 'เป็นมิตรกับสิ่งแวดล้อม', '環保材質', 'Ecológico', 'Ecológico'] },
    { k: '어린이', t: ['For kids', 'Dành cho trẻ em', 'สำหรับเด็ก', '兒童適用', 'Para crianças', 'Para niños'] },
    { k: '반려동물', t: ['For pets', 'Dành cho thú cưng', 'สำหรับสัตว์เลี้ยง', '寵物適用', 'Para pets', 'Para mascotas'] },
    { k: '캠핑', t: ['Camping essential', 'Phụ kiện cắm trại', 'อุปกรณ์แคมป์ปิ้ง', '露營必備', 'Essencial de camping', 'Esencial para camping'] },
    { k: '주방', t: ['Kitchen essential', 'Tiện ích nhà bếp', 'อุปกรณ์ครัว', '廚房必備', 'Essencial de cozinha', 'Básico de cocina'] },
    { k: '세트', t: ['Full set', 'Bộ đầy đủ', 'เซ็ตครบชุด', '完整套組', 'Kit completo', 'Set completo'] },
    { k: '가벼', t: ['Lightweight', 'Siêu nhẹ', 'น้ำหนักเบา', '輕量設計', 'Leve', 'Ligero'] },
    { k: '튼튼', t: ['Durable build', 'Bền chắc', 'ทนทาน', '堅固耐用', 'Durável', 'Resistente'] },
    { k: '간편', t: ['Easy to use', 'Dễ sử dụng', 'ใช้งานง่าย', '操作簡單', 'Fácil de usar', 'Fácil de usar'] },
    { k: '보온', t: ['Keeps hot & cold', 'Giữ nhiệt nóng lạnh', 'เก็บความร้อน-เย็น', '保溫保冷', 'Mantém quente e frio', 'Mantiene frío y calor'] },
    { k: '접이식', t: ['Foldable design', 'Thiết kế gấp gọn', 'พับเก็บได้', '可折疊', 'Dobrável', 'Plegable'] },
    { k: '수납', t: ['Space-saving storage', 'Tiện lợi sắp xếp', 'ประหยัดพื้นที่จัดเก็บ', '省空間收納', 'Organização prática', 'Ahorra espacio'] },
    { k: '정품', t: ['Authentic product', 'Hàng chính hãng', 'สินค้าของแท้', '正品保證', 'Produto original', 'Producto original'] },
    { k: '한정', t: ['Limited edition', 'Phiên bản giới hạn', 'รุ่นจำกัด', '限量版', 'Edição limitada', 'Edición limitada'] }
  ],

  /* 상품명 명사 사전 */
  NOUNS: [
    { k: '감귤', t: ['tangerine', 'quýt', 'ส้ม', '柑橘', 'tangerina', 'mandarina'] },
    { k: '한라봉', t: ['hallabong', 'hallabong', 'ฮัลลาบง', '漢拏峰', 'hallabong', 'hallabong'] },
    { k: '어묵', t: ['fish cake', 'chả cá', 'ฟิชเค้ก', '魚板', 'bolinho de peixe', 'pastel de pescado'] },
    { k: '김치', t: ['kimchi', 'kimchi', 'กิมจิ', '泡菜', 'kimchi', 'kimchi'] },
    { k: '김', t: ['laver', 'rong biển', 'สาหร่าย', '海苔', 'alga', 'alga'] },
    { k: '멸치', t: ['dried anchovy', 'cá cơm khô', 'ปลากะตักแห้ง', '小魚乾', 'anchova seca', 'anchoa seca'] },
    { k: '젓갈', t: ['salted seafood', 'mắm hải sản', 'ปลาเค็ม', '醃漬海鮮', 'conserva de frutos do mar', 'encurtido de mariscos'] },
    { k: '고추장', t: ['chili paste', 'tương ớt', 'ซอสพริก', '辣椒醬', 'pasta de pimenta', 'pasta de chile'] },
    { k: '마스크팩', t: ['sheet mask', 'mặt nạ giấy', 'แผ่นมาส์ก', '面膜', 'máscara facial', 'mascarilla facial'] },
    { k: '세럼', t: ['serum', 'serum', 'เซรั่ม', '精華液', 'sérum', 'sérum'] },
    { k: '크림', t: ['cream', 'kem dưỡng', 'ครีม', '乳霜', 'creme', 'crema'] },
    { k: '립밤', t: ['lip balm', 'son dưỡng', 'ลิปบาล์ม', '護唇膏', 'protetor labial', 'bálsamo labial'] },
    { k: '비누', t: ['soap', 'xà phòng', 'สบู่', '香皂', 'sabonete', 'jabón'] },
    { k: '향초', t: ['scented candle', 'nến thơm', 'เทียนหอม', '香氛蠟燭', 'vela aromática', 'vela aromática'] },
    { k: '양말', t: ['socks', 'tất', 'ถุงเท้า', '襪子', 'meias', 'calcetines'] },
    { k: '스카프', t: ['scarf', 'khăn quàng cổ', 'ผ้าพันคอ', '圍巾', 'lenço', 'bufanda'] },
    { k: '모자', t: ['cap', 'mũ', 'หมวก', '帽子', 'boné', 'gorra'] },
    { k: '가방', t: ['bag', 'túi xách', 'กระเป๋า', '包包', 'bolsa', 'bolso'] },
    { k: '텀블러', t: ['tumbler', 'bình giữ nhiệt', 'แก้วเก็บอุณหภูมิ', '保溫杯', 'garrafa térmica', 'termo'] },
    { k: '수세미', t: ['dish scrubber', 'miếng rửa bát', 'ฝอยขัดจาน', '菜瓜布', 'esponja de louça', 'esponja de cocina'] },
    { k: '도시락통', t: ['lunch box', 'hộp cơm', 'ปิ่นโต', '便當盒', 'marmita', 'lonchera'] },
    { k: '랜턴', t: ['lantern', 'đèn lồng', 'ตะเกียง', '露營燈', 'lanterna', 'linterna'] },
    { k: '선풍기', t: ['fan', 'quạt', 'พัดลม', '電風扇', 'ventilador', 'ventilador'] },
    { k: '보조배터리', t: ['power bank', 'sạc dự phòng', 'พาวเวอร์แบงก์', '行動電源', 'carregador portátil', 'batería portátil'] },
    { k: '거치대', t: ['phone stand', 'giá đỡ điện thoại', 'ขาตั้งโทรศัพท์', '手機支架', 'suporte para celular', 'soporte para celular'] },
    { k: '장난감', t: ['toy', 'đồ chơi', 'ของเล่น', '玩具', 'brinquedo', 'juguete'] },
    { k: '인형', t: ['plush doll', 'búp bê bông', 'ตุ๊กตานุ่ม', '玩偶', 'boneca de pelúcia', 'peluche'] },
    { k: '사료', t: ['pet food', 'thức ăn thú cưng', 'อาหารสัตว์', '寵物飼料', 'ração', 'alimento para mascotas'] },
    { k: '배변패드', t: ['pee pad', 'tã lót thú cưng', 'แผ่นรองฉี่', '寵物尿墊', 'tapete higiênico', 'empapador'] },
    { k: '목줄', t: ['leash', 'dây dắt', 'สายจูง', '牽繩', 'coleira', 'correa'] },
    { k: '우산', t: ['umbrella', 'ô', 'ร่ม', '雨傘', 'guarda-chuva', 'paraguas'] }
  ],

  /* 수식어 사전 */
  MODIFIERS: [
    { k: '제주', t: ['Jeju', 'Jeju', 'เชจู', '濟州', 'Jeju', 'Jeju'] },
    { k: '프리미엄', t: ['premium', 'cao cấp', 'พรีเมียม', '頂級', 'premium', 'premium'] },
    { k: '제철', t: ['seasonal', 'theo mùa', 'ตามฤดูกาล', '當季', 'da estação', 'de temporada'] },
    { k: '냉동', t: ['frozen', 'đông lạnh', 'แช่แข็ง', '冷凍', 'congelado', 'congelado'] },
    { k: '건조', t: ['dried', 'sấy khô', 'แบบแห้ง', '風乾', 'seco', 'seco'] },
    { k: '대용량', t: ['large size', 'cỡ lớn', 'แพ็กใหญ่', '大容量', 'tamanho grande', 'tamaño grande'] },
    { k: '미니', t: ['mini', 'mini', 'มินิ', '迷你', 'mini', 'mini'] },
    { k: '유기농', t: ['organic', 'hữu cơ', 'ออร์แกนิก', '有機', 'orgânico', 'orgánico'] },
    { k: '무농약', t: ['pesticide-free', 'không thuốc trừ sâu', 'ปลอดสารเคมี', '無農藥', 'sem agrotóxicos', 'sin pesticidas'] },
    { k: '선물용', t: ['gift', 'làm quà', 'สำหรับเป็นของขวัญ', '送禮用', 'para presente', 'para regalo'] },
    { k: '가정용', t: ['family', 'gia đình', 'สำหรับครอบครัว', '家庭用', 'uso familiar', 'uso familiar'] },
    { k: '어린이용', t: ['kids', 'cho bé', 'สำหรับเด็ก', '兒童用', 'infantil', 'infantil'] }
  ],

  /* 수량 단위 */
  UNITS: {
    kg: ['kg', 'kg', 'กก.', '公斤', 'kg', 'kg'],
    g: ['g', 'g', 'กรัม', '公克', 'g', 'g'],
    ml: ['ml', 'ml', 'มล.', '毫升', 'ml', 'ml'],
    l: ['L', 'L', 'ลิตร', '公升', 'L', 'L'],
    '매': ['sheets', 'miếng', 'แผ่น', '片', 'unid.', 'unid.'],
    '개': ['pcs', 'cái', 'ชิ้น', '入', 'un.', 'pzs'],
    '입': ['pcs', 'cái', 'ชิ้น', '入', 'un.', 'pzs'],
    '종': ['types', 'loại', 'ชนิด', '種', 'tipos', 'tipos'],
    '박스': ['box', 'hộp', 'กล่อง', '盒', 'caixa', 'caja'],
    '팩': ['pack', 'gói', 'แพ็ก', '包', 'pacote', 'paquete'],
    '세트': ['set', 'bộ', 'เซ็ต', '組', 'kit', 'set'],
    '봉': ['bag', 'túi', 'ถุง', '袋', 'saco', 'bolsa'],
    '병': ['bottle', 'chai', 'ขวด', '瓶', 'frasco', 'botella'],
    '캔': ['can', 'lon', 'กระป๋อง', '罐', 'lata', 'lata'],
    '포': ['pack', 'gói', 'แพ็ก', '包', 'pacote', 'paquete']
  },

  /* 언어별 문장 틀 */
  MISC: {
    en: { featIntro: 'Key highlights: {list}.', sep: ', ', ship: 'Shipped from Korea via Shopee cross-border delivery (SLS). Delivery time and customs may vary by country.' },
    vi: { featIntro: 'Điểm nổi bật: {list}.', sep: ', ', ship: 'Gửi từ Hàn Quốc qua dịch vụ vận chuyển xuyên biên giới của Shopee (SLS). Thời gian giao hàng có thể khác nhau tùy quốc gia.' },
    th: { featIntro: 'จุดเด่น: {list}', sep: ' • ', ship: 'จัดส่งจากเกาหลีผ่านบริการขนส่งข้ามพรมแดนของ Shopee (SLS) ระยะเวลาจัดส่งอาจแตกต่างกันไปในแต่ละประเทศ' },
    zh: { featIntro: '產品亮點：{list}。', sep: '、', ship: '由韓國透過 Shopee 跨境物流 (SLS) 出貨，配送時間依國家而異。' },
    pt: { featIntro: 'Destaques: {list}.', sep: ', ', ship: 'Enviado da Coreia pelo serviço transfronteiriço da Shopee (SLS). O prazo de entrega pode variar conforme o país.' },
    es: { featIntro: 'Puntos destacados: {list}.', sep: ', ', ship: 'Enviado desde Corea a través del servicio transfronterizo de Shopee (SLS). El tiempo de entrega puede variar según el país.' }
  },

  /* 카테고리별 템플릿 — [키]: {ko, t:{en,vi,th,zh,pt,es}} */
  CATEGORIES: {
    food: {
      ko: '식품·농수산',
      t: {
        en: { seo: 'Korean Food & Snacks', intro: 'Bring the authentic taste of Korea to your table with {name}.', extra: 'Each batch is hygienically sealed and shipped directly from Korea so it arrives fresh and full of flavor.', points: ['Hygienically packed and quality checked before shipping', 'Great for everyday meals, snacks or as a gift', 'A convenient taste of Korea delivered to your door'], tags: ['#KoreanFood', '#KFood', '#KoreanSnack', '#Foodie', '#TasteOfKorea', '#ShopeeFinds'], noun: 'Korean Specialty Food' },
        vi: { seo: 'Thực phẩm Hàn Quốc', intro: 'Mang hương vị chuẩn Hàn Quốc đến bàn ăn của bạn với {name}.', extra: 'Sản phẩm được đóng gói kín, đảm bảo vệ sinh và gửi trực tiếp từ Hàn Quốc nên luôn tươi ngon.', points: ['Đóng gói kín, kiểm tra chất lượng trước khi giao', 'Dùng hằng ngày hay làm quà tặng đều phù hợp', 'Hương vị Hàn Quốc chuẩn ngay tại nhà'], tags: ['#ĐồHànQuốc', '#ThựcPhẩmHànQuốc', '#MónNgon', '#ĂnVặt', '#HàngHànQuốc', '#ShopeeFinds'], noun: 'Đặc sản Hàn Quốc' },
        th: { seo: 'อาหารเกาหลี', intro: 'นำรสชาติเกาหลีแท้ ๆ มาสู่โต๊ะอาหารของคุณด้วย {name}', extra: 'บรรจุภัณฑ์ปิดสนิทอย่างถูกสุขอนามัยและจัดส่งตรงจากเกาหลี เพื่อให้คงความสดใหม่และรสชาติดี', points: ['บรรจุอย่างดีและตรวจคุณภาพก่อนจัดส่ง', 'เหมาะสำหรับทานทุกวันหรือมอบเป็นของขวัญ', 'รสชาติเกาหลีแท้ถึงบ้าน'], tags: ['#อาหารเกาหลี', '#ขนมเกาหลี', '#ของอร่อย', '#KoreanFood', '#สินค้าเกาหลี', '#ShopeeFinds'], noun: 'อาหารพิเศษเกาหลี' },
        zh: { seo: '韓國進口食品', intro: '用 {name} 把道地韓國滋味帶上餐桌。', extra: '每批商品皆經衛生密封包裝並由韓國直送，保持新鮮與完整風味。', points: ['出貨前逐批檢查並密封包裝', '日常料理、零食或送禮都合適', '把韓國的味道送到家'], tags: ['#韓國食品', '#韓國零食', '#韓系美食', '#必買好物', '#韓國直送', '#ShopeeFinds'], noun: '韓國特色食品' },
        pt: { seo: 'Comida Coreana', intro: 'Leve o sabor autêntico da Coreia para a sua mesa com {name}.', extra: 'Cada lote é embalado com higiene e enviado diretamente da Coreia para chegar fresco e saboroso.', points: ['Embalado com higiene e qualidade verificada', 'Ótimo para o dia a dia ou para presentear', 'Sabor da Coreia entregue na sua casa'], tags: ['#ComidaCoreana', '#KFood', '#Petiscos', '#SaboresDaCoreia', '#Importados', '#ShopeeFinds'], noun: 'Especialidade Coreana' },
        es: { seo: 'Comida Coreana', intro: 'Lleva el auténtico sabor de Corea a tu mesa con {name}.', extra: 'Cada lote se empaca de forma higiénica y se envía directamente desde Corea para que llegue fresco.', points: ['Empacado higiénicamente y revisado', 'Ideal para el día a día o para regalar', 'El sabor de Corea en tu casa'], tags: ['#ComidaCoreana', '#KFood', '#Botanas', '#SaboresDeCorea', '#Importados', '#ShopeeFinds'], noun: 'Especialidad Coreana' }
      }
    },
    beauty: {
      ko: '뷰티·스킨케어',
      t: {
        en: { seo: 'K-Beauty Skincare', intro: 'Give your skin the K-beauty glow with {name}.', extra: 'A gentle daily formula designed for consistent use, with simple steps that fit right into your routine.', points: ['Gentle formula for daily use', 'Easy to use morning and night', 'K-beauty care delivered from Korea'], tags: ['#KBeauty', '#Skincare', '#KoreanSkincare', '#GlowingSkin', '#BeautyRoutine', '#ShopeeFinds'], noun: 'K-Beauty Skincare' },
        vi: { seo: 'Mỹ phẩm Hàn Quốc', intro: 'Tặng làn da bạn vẻ rạng rỡ chuẩn K-beauty với {name}.', extra: 'Công thức dịu nhẹ dùng được hằng ngày, các bước đơn giản dễ đưa vào routine.', points: ['Dịu nhẹ, phù hợp dùng hằng ngày', 'Dễ dùng buổi sáng và buổi tối', 'Chăm sóc da chuẩn Hàn Quốc'], tags: ['#MỹPhẩmHàn', '#KBeauty', '#Skincare', '#ChămSócDa', '#HàngHànQuốc', '#ShopeeFinds'], noun: 'Mỹ phẩm K-Beauty' },
        th: { seo: 'เครื่องสำอางเกาหลี', intro: 'มอบผิวดูกระจ่างใสแบบ K-beauty ด้วย {name}', extra: 'สูตรอ่อนโยนใช้ได้ทุกวัน ขั้นตอนง่ายเข้ากับ שגרתผิวของคุณ', points: ['อ่อนโยนต่อผิว ใช้ได้ทุกวัน', 'ใช้ง่ายทั้งเช้าและเย็น', 'ดูแลผิวสไตล์เกาหลี'], tags: ['#KBeauty', '#สกินแคร์', '#เครื่องสำอางเกาหลี', '#ผิวใส', '#สินค้าเกาหลี', '#ShopeeFinds'], noun: 'สกินแคร์เกาหลี' },
        zh: { seo: '韓系美妝保養', intro: '用 {name} 讓肌膚散發韓系光澤。', extra: '溫和配方適合每日使用，步驟簡單輕鬆融入日常保養。', points: ['溫和配方，早晚皆可使用', '簡單步驟融入日常保養', '韓國直送韓系保養'], tags: ['#韓系美妝', '#保養品', '#KBeauty', '#肌膚保養', '#韓國直送', '#ShopeeFinds'], noun: '韓系保養品' },
        pt: { seo: 'Skincare K-Beauty', intro: 'Deixe sua pele com o brilho K-beauty usando {name}.', extra: 'Fórmula suave para uso diário, com passos simples que cabem na sua rotina.', points: ['Suave para uso diário', 'Fácil de usar de manhã e à noite', 'Skincare coreano entregue em casa'], tags: ['#KBeauty', '#Skincare', '#SkincareCoreano', '#PeleSaudável', '#Beleza', '#ShopeeFinds'], noun: 'Skincare K-Beauty' },
        es: { seo: 'Skincare K-Beauty', intro: 'Dale a tu piel el brillo K-beauty con {name}.', extra: 'Fórmula suave para uso diario, con pasos sencillos que se adaptan a tu rutina.', points: ['Suave para uso diario', 'Fácil de usar día y noche', 'Cuidado coreano a domicilio'], tags: ['#KBeauty', '#Skincare', '#SkincareCoreano', '#PielSana', '#Belleza', '#ShopeeFinds'], noun: 'Skincare K-Beauty' }
      }
    },
    fashion: {
      ko: '패션·잡화',
      t: {
        en: { seo: 'Korean Style & Accessories', intro: 'Add a clean Korean touch to your everyday look with {name}.', extra: 'Made with everyday comfort in mind — easy to match with casual and weekend outfits.', points: ['Easy to style for daily outfits', 'Comfortable wear all day', 'Trendy Korean style'], tags: ['#KoreanStyle', '#Fashion', '#OOTD', '#Trendy', '#Accessories', '#ShopeeFinds'], noun: 'Korean Style Accessory' },
        vi: { seo: 'Phụ kiện & Thời trang Hàn', intro: 'Thêm nét Hàn Quốc tinh tế cho trang phục hằng ngày với {name}.', extra: 'Thiết kế chú trọng sự thoải mái, dễ phối với nhiều phong cách.', points: ['Dễ phối đồ hằng ngày', 'Thoải mái khi sử dụng cả ngày', 'Phong cách Hàn Quốc thời thượng'], tags: ['#ThờiTrangHàn', '#PhụKiện', '#OOTD', '#HànQuốc', '#ThờiTrang', '#ShopeeFinds'], noun: 'Phụ kiện phong cách Hàn' },
        th: { seo: 'แฟชั่นสไตล์เกาหลี', intro: 'เพิ่มความเก๋สไตล์เกาหลีให้ลุคประจำวันด้วย {name}', extra: 'ออกแบบมาเพื่อความสบาย ใส่ได้ทุกวัน เข้ากับทุกลุค', points: ['แมตช์ง่ายกับลุคประจำวัน', 'ใส่สบายได้ทั้งวัน', 'สไตล์เกาหลีทันสมัย'], tags: ['#แฟชั่นเกาหลี', '#แฟชั่น', '#OOTD', '#สไตล์เกาหลี', '#สินค้าเกาหลี', '#ShopeeFinds'], noun: 'เครื่องประดับสไตล์เกาหลี' },
        zh: { seo: '韓系穿搭小物', intro: '用 {name} 為日常穿搭加一點韓系風格。', extra: '兼顧舒適與百搭，輕鬆搭配休閒或假日造型。', points: ['日常穿搭百搭好配', '舒適一整天', '韓系潮流風格'], tags: ['#韓系穿搭', '#時尚配件', '#OOTD', '#韓國流行', '#穿搭分享', '#ShopeeFinds'], noun: '韓系風格配件' },
        pt: { seo: 'Estilo Coreano e Acessórios', intro: 'Adicione um toque coreano ao seu look diário com {name}.', extra: 'Feito para o conforto do dia a dia, combina fácil com looks casuais.', points: ['Fácil de combinar no dia a dia', 'Conforto para usar o dia todo', 'Estilo coreano moderno'], tags: ['#EstiloCoreano', '#Moda', '#OOTD', '#Acessórios', '#Tendência', '#ShopeeFinds'], noun: 'Acessório Estilo Coreano' },
        es: { seo: 'Estilo Coreano y Accesorios', intro: 'Agrega un toque coreano a tu look diario con {name}.', extra: 'Diseñado para la comodidad diaria, combina fácil con outfits casuales.', points: ['Fácil de combinar a diario', 'Cómodo para todo el día', 'Estilo coreano moderno'], tags: ['#EstiloCoreano', '#Moda', '#OOTD', '#Accesorios', '#Tendencia', '#ShopeeFinds'], noun: 'Accesorio Estilo Coreano' }
      }
    },
    living: {
      ko: '생활·주방',
      t: {
        en: { seo: 'Korean Home & Kitchen', intro: 'Make everyday life a little easier with {name}.', extra: 'A practical, thoughtfully designed item for the home that feels right at first use.', points: ['Practical design for everyday home use', 'Easy to clean and store', 'A neat gift idea for home lovers'], tags: ['#HomeEssentials', '#Kitchen', '#HomeDecor', '#LifeHacks', '#KoreanHome', '#ShopeeFinds'], noun: 'Korean Home Essential' },
        vi: { seo: 'Đồ gia dụng Hàn Quốc', intro: 'Làm cuộc sống hằng ngày tiện lợi hơn với {name}.', extra: 'Thiết kế thực tế, dễ dùng, dễ vệ sinh và tiết kiệm không gian.', points: ['Thiết kế tiện dụng cho gia đình', 'Dễ vệ sinh và cất giữ', 'Món quà thiết thực cho người yêu nhà'], tags: ['#GiaDụng', '#NhàBếp', '#ĐồGiaDụngHàn', '#MẹoHay', '#HàngHànQuốc', '#ShopeeFinds'], noun: 'Đồ gia dụng Hàn Quốc' },
        th: { seo: 'ของใช้ในบ้านเกาหลี', intro: 'ทำให้ชีวิตประจำวันง่ายขึ้นด้วย {name}', extra: 'ดีไซน์ใช้งานจริง ทำความสะอาดง่าย และประหยัดพื้นที่', points: ['ดีไซน์ใช้งานได้จริงในบ้าน', 'ทำความสะอาดและจัดเก็บง่าย', 'ของขวัญที่ถูกใจคนรักบ้าน'], tags: ['#ของใช้ในบ้าน', '#ของใช้ในครัว', '#แต่งบ้าน', '#ไอเท็มเด็ด', '#สินค้าเกาหลี', '#ShopeeFinds'], noun: 'ของใช้ในบ้านสไตล์เกาหลี' },
        zh: { seo: '韓國居家好物', intro: '用 {name} 讓日常生活更方便。', extra: '設計實用、好清潔、好收納，一用就順手。', points: ['日常居家實用設計', '好清潔、好收納', '送禮自用都合適'], tags: ['#居家好物', '#廚房用品', '#生活小物', '#韓國居家', '#韓國直送', '#ShopeeFinds'], noun: '韓國居家好物' },
        pt: { seo: 'Casa e Cozinha Coreana', intro: 'Deixe o dia a dia mais prático com {name}.', extra: 'Design prático para o dia a dia, fácil de limpar e guardar.', points: ['Design prático para a casa', 'Fácil de limpar e guardar', 'Ótima opção de presente'], tags: ['#CasaECozinha', '#UtilidadesDomésticas', '#CasaCoreana', '#Organização', '#Importados', '#ShopeeFinds'], noun: 'Utilidade Coreana para Casa' },
        es: { seo: 'Hogar y Cocina Coreana', intro: 'Haz tu día a día más práctico con {name}.', extra: 'Diseño práctico para el hogar, fácil de limpiar y guardar.', points: ['Diseño práctico para el hogar', 'Fácil de limpiar y guardar', 'Excelente opción para regalar'], tags: ['#Hogar', '#Cocina', '#ArtículosParaCasa', '#CasaCoreana', '#Importados', '#ShopeeFinds'], noun: 'Artículo Coreano para el Hogar' }
      }
    },
    digital: {
      ko: '디지털·가전',
      t: {
        en: { seo: 'Tech & Gadgets', intro: 'Upgrade your everyday routine with {name}.', extra: 'Compact, easy to set up and ready to use right out of the box.', points: ['Plug & play — ready in seconds', 'Compact, travel-friendly design', 'Reliable everyday performance'], tags: ['#Tech', '#Gadgets', '#MustHave', '#TechFinds', '#KoreanTech', '#ShopeeFinds'], noun: 'Tech Gadget' },
        vi: { seo: 'Đồ công nghệ Hàn Quốc', intro: 'Nâng cấp nhịp sống hằng ngày với {name}.', extra: 'Nhỏ gọn, dễ cài đặt và dùng được ngay sau khi mở hộp.', points: ['Cắm là dùng, sẵn sàng trong vài giây', 'Thiết kế gọn gàng, dễ mang theo', 'Hiệu năng ổn định mỗi ngày'], tags: ['#ĐồCôngNghệ', '#PhụKiệnTech', '#HàngHànQuốc', '#TiệnÍch', '#Gadget', '#ShopeeFinds'], noun: 'Thiết bị công nghệ' },
        th: { seo: 'แกดเจ็ตและอุปกรณ์ไอที', intro: 'อัปเกรดกิจวัตรประจำวันด้วย {name}', extra: 'กะทัดรัด ตั้งค่าง่าย พร้อมใช้งานทันทีเมื่อเปิดกล่อง', points: ['เสียบแล้วใช้ได้ทันที', 'พกพาสะดวก ขนาดกะทัดรัด', 'ทำงานเสถียรทุกวัน'], tags: ['#แกดเจ็ต', '#อุปกรณ์ไอที', '#ไอเท็มเด็ด', '#ของมันต้องมี', '#สินค้าเกาหลี', '#ShopeeFinds'], noun: 'แกดเจ็ตไอที' },
        zh: { seo: '科技數碼配件', intro: '用 {name} 升級你的日常體驗。', extra: '體積輕巧、安裝簡單，開箱即可使用。', points: ['隨插即用，幾秒完成', '輕巧攜帶方便', '日常使用穩定可靠'], tags: ['#科技配件', '#數碼好物', '#開箱必備', '#韓國科技', '#3C配件', '#ShopeeFinds'], noun: '科技數碼配件' },
        pt: { seo: 'Tecnologia e Gadgets', intro: 'Melhore sua rotina com {name}.', extra: 'Compacto, fácil de configurar e pronto para usar.', points: ['Plug and play em segundos', 'Design compacto e portátil', 'Desempenho confiável no dia a dia'], tags: ['#Tecnologia', '#Gadgets', '#AchadosTech', '#CoreiaTech', '#Importados', '#ShopeeFinds'], noun: 'Gadget Tecnológico' },
        es: { seo: 'Tecnología y Gadgets', intro: 'Mejora tu rutina diaria con {name}.', extra: 'Compacto, fácil de configurar y listo para usar.', points: ['Plug and play en segundos', 'Diseño compacto y portátil', 'Rendimiento confiable'], tags: ['#Tecnología', '#Gadgets', '#Hallazgos', '#CoreaTech', '#Importados', '#ShopeeFinds'], noun: 'Gadget Tecnológico' }
      }
    },
    kids: {
      ko: '키즈·유아',
      t: {
        en: { seo: 'Kids & Family', intro: 'A safe, fun pick for little ones: {name}.', extra: 'Made with kid-friendly materials and simple to use for parents too.', points: ['Kid-friendly design', 'Easy for parents to use', 'Great gift for children'], tags: ['#Kids', '#BabyItems', '#MomLife', '#KidsFinds', '#Parenting', '#ShopeeFinds'], noun: 'Kids & Baby Item' },
        vi: { seo: 'Đồ cho bé & gia đình', intro: 'Lựa chọn an toàn, vui tươi cho bé yêu với {name}.', extra: 'Chất liệu thân thiện, dễ dùng cho cả bố mẹ.', points: ['Thiết kế thân thiện với trẻ', 'Bố mẹ dễ dàng sử dụng', 'Món quà ý nghĩa cho bé'], tags: ['#ĐồChoBé', '#MẹVàBé', '#GiaĐình', '#ThânThiện', '#HàngHànQuốc', '#ShopeeFinds'], noun: 'Đồ dùng cho bé' },
        th: { seo: 'ของใช้เด็กและครอบครัว', intro: 'ตัวเลือกปลอดภัยและสนุกสำหรับเด็ก ๆ ด้วย {name}', extra: 'วัสดุเป็นมิตรกับเด็ก ใช้งานง่ายสำหรับคุณพ่อคุณแม่', points: ['ดีไซน์เป็นมิตรกับเด็ก', 'พ่อแม่ใช้งานง่าย', 'ของขวัญที่ใช่สำหรับเด็ก'], tags: ['#ของใช้เด็ก', '#แม่และเด็ก', '#ของเล่นเด็ก', '#ครอบครัว', '#สินค้าเกาหลี', '#ShopeeFinds'], noun: 'ของใช้สำหรับเด็ก' },
        zh: { seo: '親子育兒好物', intro: '給孩子安全又有趣的選擇：{name}。', extra: '採用親子友善材質，爸媽使用起來也輕鬆。', points: ['兒童友善設計', '爸媽輕鬆使用', '送禮自用都適合'], tags: ['#親子好物', '#育兒', '#兒童用品', '#媽媽必備', '#韓國直送', '#ShopeeFinds'], noun: '母嬰親子用品' },
        pt: { seo: 'Infantil e Família', intro: 'Uma escolha segura e divertida para os pequenos: {name}.', extra: 'Feito com materiais amigos das crianças e fácil de usar pelos pais.', points: ['Design amigável para crianças', 'Fácil para os pais usarem', 'Ótimo presente infantil'], tags: ['#Infantil', '#Kids', '#Maternidade', '#PresenteInfantil', '#Importados', '#ShopeeFinds'], noun: 'Item Infantil' },
        es: { seo: 'Niños y Familia', intro: 'Una opción segura y divertida para los pequeños: {name}.', extra: 'Hecho con materiales amigables y fácil de usar para los papás.', points: ['Diseño amigable para niños', 'Fácil de usar para padres', 'Gran regalo infantil'], tags: ['#Niños', '#Infantil', '#Maternidad', '#RegaloInfantil', '#Importados', '#ShopeeFinds'], noun: 'Artículo Infantil' }
      }
    },
    pet: {
      ko: '반려동물',
      t: {
        en: { seo: 'Pet Supplies', intro: 'Keep tails wagging with {name}.', extra: 'Designed for everyday pet care — sturdy, easy to clean and loved by pets.', points: ['Made for daily pet care', 'Easy to clean & store', 'Happy pet, happy home'], tags: ['#PetLover', '#PetSupplies', '#DogLover', '#CatLover', '#PetCare', '#ShopeeFinds'], noun: 'Pet Supply' },
        vi: { seo: 'Đồ dùng thú cưng', intro: 'Chăm sóc thú cưng vui khỏe mỗi ngày với {name}.', extra: 'Thiết kế bền chắc, dễ vệ sinh, phù hợp dùng hằng ngày.', points: ['Dành cho chăm sóc thú cưng hằng ngày', 'Dễ vệ sinh và cất giữ', 'Thú cưng vui, nhà thêm vui'], tags: ['#ThúCưng', '#ĐồThúCưng', '#ChóMèo', '#YêuThúCưng', '#HàngHànQuốc', '#ShopeeFinds'], noun: 'Đồ dùng thú cưng' },
        th: { seo: 'อุปกรณ์สัตว์เลี้ยง', intro: 'ดูแลสัตว์เลี้ยงให้มีความสุขทุกวันด้วย {name}', extra: 'ออกแบบให้ทนทาน ทำความสะอาดง่าย เหมาะกับการใช้ทุกวัน', points: ['สำหรับการดูแลสัตว์เลี้ยงทุกวัน', 'ทำความสะอาดและจัดเก็บง่าย', 'สัตว์เลี้ยงมีความสุข บ้านน่าอยู่ขึ้น'], tags: ['#สัตว์เลี้ยง', '#อุปกรณ์สัตว์เลี้ยง', '#หมาแมว', '#คนรักสัตว์', '#สินค้าเกาหลี', '#ShopeeFinds'], noun: 'อุปกรณ์สัตว์เลี้ยง' },
        zh: { seo: '寵物用品', intro: '用 {name} 陪毛孩開心過每一天。', extra: '耐用、好清潔，適合每天使用。', points: ['日常寵物照護適用', '好清潔、好收納', '毛孩開心，全家開心'], tags: ['#寵物用品', '#毛小孩', '#貓狗日常', '#鏟屎官', '#韓國直送', '#ShopeeFinds'], noun: '寵物用品' },
        pt: { seo: 'Produtos para Pets', intro: 'Deixe seu pet feliz com {name}.', extra: 'Feito para o cuidado diário, resistente e fácil de limpar.', points: ['Para o cuidado diário do seu pet', 'Fácil de limpar e guardar', 'Pet feliz, casa feliz'], tags: ['#PetLovers', '#PetShop', '#Cachorro', '#Gato', '#Importados', '#ShopeeFinds'], noun: 'Produto para Pet' },
        es: { seo: 'Artículos para Mascotas', intro: 'Haz feliz a tu mascota con {name}.', extra: 'Diseñado para el cuidado diario, resistente y fácil de limpiar.', points: ['Para el cuidado diario de tu mascota', 'Fácil de limpiar y guardar', 'Mascota feliz, hogar feliz'], tags: ['#Mascotas', '#PetLovers', '#Perros', '#Gatos', '#Importados', '#ShopeeFinds'], noun: 'Artículo para Mascota' }
      }
    },
    other: {
      ko: '기타',
      t: {
        en: { seo: 'Korean Picks', intro: 'A must-have pick from Korea: {name}.', extra: 'Selected for quality and everyday usefulness, and shipped directly from Korea.', points: ['Quality checked before shipping', 'Useful for everyday life', 'Shipped directly from Korea'], tags: ['#KoreanFinds', '#MustHave', '#ShopeeFinds', '#Korea', '#Trending', '#OnlineShopping'], noun: 'Korean Pick' },
        vi: { seo: 'Hàng Hàn Quốc chọn lọc', intro: 'Món đồ Hàn Quốc đáng sở hữu: {name}.', extra: 'Được chọn lọc về chất lượng, hữu ích hằng ngày và gửi trực tiếp từ Hàn Quốc.', points: ['Kiểm tra chất lượng trước khi gửi', 'Tiện ích cho cuộc sống hằng ngày', 'Gửi trực tiếp từ Hàn Quốc'], tags: ['#HàngHànQuốc', '#ĐồHàn', '#SảnPhẩmHot', '#ĐángMua', '#ShopeeFinds'], noun: 'Sản phẩm Hàn Quốc' },
        th: { seo: 'สินค้าเกาหลีคัดสรร', intro: 'ของดีจากเกาหลีที่ต้องมี: {name}', extra: 'คัดสรรคุณภาพ ใช้งานได้จริงในชีวิตประจำวัน และจัดส่งตรงจากเกาหลี', points: ['ตรวจคุณภาพก่อนจัดส่ง', 'ใช้งานได้จริงทุกวัน', 'จัดส่งตรงจากเกาหลี'], tags: ['#สินค้าเกาหลี', '#ของดี', '#ไอเท็มเด็ด', '#ของมันต้องมี', '#ShopeeFinds'], noun: 'สินค้าเกาหลีคัดสรร' },
        zh: { seo: '韓國精選好物', intro: '來自韓國的人氣選品：{name}。', extra: '精挑細選、日常實用，韓國直送出貨。', points: ['出貨前品質檢查', '日常實用性滿分', '韓國直送'], tags: ['#韓國好物', '#必買清單', '#韓國直送', '#好物推薦', '#ShopeeFinds'], noun: '韓國精選好物' },
        pt: { seo: 'Seleção Coreana', intro: 'Um achado da Coreia: {name}.', extra: 'Selecionado pela qualidade e utilidade no dia a dia, enviado diretamente da Coreia.', points: ['Qualidade verificada antes do envio', 'Útil no dia a dia', 'Enviado diretamente da Coreia'], tags: ['#Achados', '#Coreia', '#Importados', '#MustHave', '#ShopeeFinds'], noun: 'Achado Coreano' },
        es: { seo: 'Selección Coreana', intro: 'Un hallazgo de Corea: {name}.', extra: 'Seleccionado por su calidad y utilidad diaria, enviado directamente desde Corea.', points: ['Calidad verificada antes del envío', 'Útil para el día a día', 'Enviado directamente desde Corea'], tags: ['#Hallazgos', '#Corea', '#Importados', '#MustHave', '#ShopeeFinds'], noun: 'Hallazgo Coreano' }
      }
    }
  },

  /* 예시 입력 */
  SAMPLES: [
    { name: '제주 조각 감귤 1kg', category: 'food', features: '당도 높은 제주 감귤\n산지직송으로 신선하게\n무농약 재배\n선물용 포장 가능' },
    { name: '수분 마스크팩 10매', category: 'beauty', features: '저자극 테스트 완료\n보습 성분 가득\n비건 포뮬러\n매일 쓰기 좋은 데일리 팩' },
    { name: '접이식 캠핑 랜턴', category: 'living', features: '접이식으로 휴대 간편\n방수 IPX4\n무선 사용 가능\n캠핑 필수템' }
  ]
};
