import type { Category } from '@/lib/db/types';

// Longest match wins: 쿠팡이츠 is food, while 쿠팡 is shopping.
const groups: Record<string, string> = {
  '식비': '이마트 홈플러스 롯데마트 하나로마트 노브랜드 트레이더스 코스트코 GS25 CU 씨유 세븐일레븐 이마트24 미니스톱 편의점 배달의민족 배민 쿠팡이츠 요기요 땡겨요 김밥천국 김가네 한솥 본죽 맘스터치 롯데리아 맥도날드 버거킹 서브웨이 써브웨이 KFC 교촌치킨 굽네치킨 피자헛 도미노피자 마트 식당 음식점 구내식당 배달',
  '카페·간식': '스타벅스 메가커피 메가MGC커피 컴포즈 투썸 이디야 커피빈 할리스 폴바셋 빽다방 파스쿠찌 엔제리너스 탐앤탐스 공차 매머드커피 더벤티 파리바게뜨 파리바게트 뚜레쥬르 던킨 배스킨라빈스 설빙 와플대학 카페 커피 빵집 베이커리',
  '생활': '다이소 크린토피아 빨래방 세탁소 철물점 열쇠집 생활용품 종량제봉투 우체국택배 코인세탁',
  '교통': '카카오T 카카오택시 티머니 코레일 SRT KTX 공항철도 서울교통공사 고속버스 시외버스 지하철 택시 버스 주차장 공영주차 하이패스 통행료 주유소 SK에너지 GS칼텍스 현대오일뱅크 에쓰오일 따릉이 쏘카 그린카',
  '주거·통신': 'SKT SK텔레콤 KT 케이티 LGU+ LG유플러스 SK브로드밴드 KT스카이라이프 넷플릭스 유튜브프리미엄 디즈니플러스 티빙 웨이브 왓챠 관리비 도시가스 한국전력 전기요금 수도요금 월세 인터넷요금 통신요금',
  '의료': '병원 약국 의원 치과 한의원 보건소 건강검진 응급실 조산원',
  '경조사': '축의금 부의금 조의금 경조금 결혼축하금 돌잔치 장례식장',
  '쇼핑': '쿠팡 11번가 무신사 올리브영 지마켓 G마켓 옥션 네이버쇼핑 롯데온 SSG닷컴 오늘의집 에이블리 지그재그 W컨셉 유니클로 자라 탑텐 스파오 신세계백화점 롯데백화점 현대백화점 아울렛 교보문고 알라딘 예스24',
  '급여': '급여 월급 상여금 성과급 보너스',
  '부수입': '부수입 용돈 부업 이자수입 배당금 강의료 원고료',
};

// 가게 이름이 아닌 물건·음식 이름. 직접 쓴 메모와 말로 입력한 내역에 쓴다.
// 다른 낱말에 들어가는 한 글자(술, 책, 약, 차)는 넣지 않는다. 길이가 같으면 먼저 적은 것이 이긴다.
const nouns: [string, string][] = [
  ['카페·간식', '간식 아이스크림 빙수 호떡 붕어빵 빵 케이크 케익 도넛 쿠키 과자 초콜릿 젤리 사탕 마카롱 와플 음료 음료수 주스 라떼 아메리카노 콜드브루 디저트 콜라 사이다'],
  ['식비', '갈비 고기 삼겹살 한우 족발 보쌈 곱창 막창 치킨 통닭 피자 햄버거 파스타 돈까스 초밥 우동 국수 냉면 밀면 라면 쫄면 짜장면 짬뽕 탕수육 마라탕 국밥 곰탕 감자탕 설렁탕 샤브샤브 찌개 김밥 분식 떡볶이 엽떡 순대 오뎅 어묵 타코야끼 낙지 쭈꾸미 바지락 꽃게 꽃등심 꽃갈비 꽃빵 샐러드 도시락 반찬 과일 야채 채소 우유 두유 계란 생수 김치 냉동식품 식자재 장보기 이유식 소주 맥주 막걸리 술집 안주'],
  ['생활', '티슈 휴지 화장지 키친타월 기저귀 분유 젖병 세제 섬유유연제 샴푸 린스 바디워시 비누 치약 칫솔 로션 면도기 생리대 건전지 쓰레기봉투 수세미 고무장갑 행주 마스크 필터 방수패드 옷걸이 장난감 택배비 미용실 이발 네컷 사진관 문화센터 정수기 피시방 pc방 프린트카페 스터디카페 키즈카페 세탁'],
  ['교통', '주유 주유비 기름값 주차 주차비 톨비 톨게이트 세차 타이어 엔진오일 대리운전 항공권 기차표'],
  ['주거·통신', '통신비 가스비 전기세 전기료 수도세 수도료 핸드폰요금 휴대폰요금'],
  ['의료', '병원비 약값 진료비 비타민 영양제 소아과 소아청소년 내과 이비인후과 피부과 안과 정형외과 산부인과 예방접종 감기약'],
  ['경조사', '꽃 꽃다발 꽃집 화환 선물 축하금'],
  ['쇼핑', '옷 신발 운동화 가방 티셔츠 바지 원피스 양말 속옷 화장품 가전 가구 이케아 알리익스프레스'],
  ['식비', '점심 저녁 아침식사 외식 회식 야식'],
];
const compact = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
const toEntries = (list: [string, string][]) => list.flatMap(([category, words]) =>
  words.split(' ').map(word => ({ category, word: compact(word) })),
).sort((a, b) => b.word.length - a.word.length);
const brands = toEntries(Object.entries(groups));
const entries = toEntries([...Object.entries(groups), ...nouns]);

export function normalizeMerchant(value: string): string {
  const name = value.normalize('NFKC').trim().toLowerCase();
  const base = name.replace(/(?:\s+|\s*\()([가-힣a-z0-9]+(?:지점|점))\)?$/, '');
  if (base !== name) return compact(base);
  const key = compact(name);
  const brand = brands.find(e => key.startsWith(e.word) && /^[가-힣0-9]+점$/.test(key.slice(e.word.length)));
  return brand?.word ?? key;
}

export function dictionaryCategory(text: string, merchant: string | null, categories: Pick<Category, 'id' | 'name'>[]) {
  const allowed = new Map(categories.map(c => [c.name, c.id]));
  for (const input of [merchant, text]) {
    if (!input) continue;
    const normalized = input.normalize('NFKC').toLowerCase();
    const key = compact(normalized);
    const entry = entries.find(({ word }) => /^[a-z0-9+]+$/.test(word)
      ? new RegExp('(?<![a-z0-9])' + word.replace(/\+/g, '\\+') + '(?![a-z0-9])').test(normalized)
      : key.includes(word));
    if (entry) return allowed.get(entry.category) ?? null;
  }
  return null;
}
