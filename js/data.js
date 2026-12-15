/* 동네 목욕탕 때밀이 키우기 - 값 표 (균형은 tests/bot.js 로 잰다) */
(function (root) {
  'use strict';

  // 손님 8종: dirtF=때 양 배수, pay=기본 요금(원), w=오는 빈도, density=등에 때가 퍼진 정도, hair/skin/towel 도트 색
  var CUSTOMERS = [
    { id: 'office', name: '야근 회사원', pay: 150, dirtF: 0.8, w: 20, density: 0.55, hair: '#2b2b33', skin: '#e8b890', towel: '#6aa6d8', line: '어깨에 부장님이 앉아 계신 것 같아요.' },
    { id: 'hiker', name: '등산 아저씨', pay: 260, dirtF: 1.1, w: 15, density: 0.75, hair: '#6b6b6b', skin: '#c98f62', towel: '#e8e8e8', line: '이 땀과 흙이 정상 인증샷이지요.' },
    { id: 'suneung', name: '수능 감독 끝낸 선생님', pay: 220, dirtF: 1.0, w: 15, density: 0.7, hair: '#1f1f26', skin: '#f0c8a0', towel: '#f4a6c0', line: '하루 종일 서 있었더니 등이 굳었어요.' },
    { id: 'delivery', name: '택배 기사님', pay: 340, dirtF: 1.3, w: 12, density: 0.8, hair: '#33281f', skin: '#c58a5c', towel: '#f2c94c', line: '오늘 상자 400개 날랐습니다.' },
    { id: 'leader', name: '동네 이장님', pay: 240, dirtF: 1.0, w: 10, density: 0.65, hair: '#9a9a9a', skin: '#dba980', towel: '#8fcf8f', line: '허허, 시원하게 밀어 주게나.' },
    { id: 'groom', name: '내일 장가가는 새신랑', pay: 130, dirtF: 0.7, w: 10, density: 0.5, hair: '#222222', skin: '#f0c8a0', towel: '#ffffff', line: '내일 결혼식이라 광 좀 내 주세요!' },
    { id: 'club', name: '조기축구회 총무', pay: 420, dirtF: 1.5, w: 10, density: 0.85, hair: '#3b2a1a', skin: '#b87a50', towel: '#e85d5d', line: '오늘도 후반전에 졌어요.' },
    { id: 'student', name: '방학 맞아 3개월 만에 온 대학생', pay: 700, dirtF: 2.0, w: 8, density: 0.95, hair: '#4a3a6a', skin: '#e8b890', towel: '#b58ae8', line: '시험 기간엔 씻는 게 사치였어요.' }
  ];
  // 12-15 손님마다 대사 4개(번갈아 나옴)와 잘 생기는 일감(때 모양·파스/반창고·간지럼). 요금·때 양·빈도는 그대로.
  var CUST_MORE = {
    office: { lines: ['어깨에 부장님이 앉아 계신 것 같아요.', '오늘도 막차 타고 왔어요.', '아직도 메일 알림 소리가 들려요.', '월요일이 또 온다니 믿기지 않네요.'], vary: { pats: ['shoulder', 'all'], patchP: 0.35, patchKind: 'pas', tickleP: 0.1 } },
    hiker: { lines: ['이 땀과 흙이 정상 인증샷이지요.', '오늘 봉우리 세 개 넘었소.', '하산주는 꾹 참고 왔어요.', '배낭 멘 자리부터 밀어 주시오.'], vary: { pats: ['waist', 'spots'], patchP: 0.5, patchKind: 'pas', tickleP: 0.1 } },
    suneung: { lines: ['하루 종일 서 있었더니 등이 굳었어요.', '시험장 시계 소리가 귀에 남았어요.', '감독 끝나면 꼭 여기 오기로 했어요.', '오늘은 기침 한 번 못 하고 버텼어요.'], vary: { pats: ['shoulder', 'stripe'], patchP: 0.3, patchKind: 'pas', tickleP: 0.2 } },
    delivery: { lines: ['오늘 상자 400개 날랐습니다.', '계단만 있는 5층 빌라 세 곳 다녀왔어요.', '어깨에 상자 모서리 자국 났어요.', '문 앞에 두고 갈게요, 제 피로도요.'], vary: { pats: ['shoulder', 'stripe'], patchP: 0.5, patchKind: 'pas', tickleP: 0.1 } },
    leader: { lines: ['허허, 시원하게 밀어 주게나.', '마을 방송 하고 바로 왔네.', '자네 솜씨 소문 다 났어.', '이번 반상회 안건은 목욕탕 할인일세.'], vary: { pats: ['all', 'spots'], patchP: 0.3, patchKind: 'band', tickleP: 0.3 } },
    groom: { lines: ['내일 결혼식이라 광 좀 내 주세요!', '턱시도 입으면 등은 안 보이겠죠?', '청첩장 돌리느라 땀 엄청 흘렸어요.', '긴장해서 그런지 간지럼을 더 타요.'], vary: { pats: ['all', 'stripe'], patchP: 0.1, patchKind: 'band', tickleP: 0.7 } },
    club: { lines: ['오늘도 후반전에 졌어요.', '태클은 제가 다 받았습니다.', '잔디 흙탕물이 등까지 튀었어요.', '다음 주엔 꼭 이깁니다!'], vary: { pats: ['stripe', 'spots'], patchP: 0.45, patchKind: 'band', tickleP: 0.25 } },
    student: { lines: ['시험 기간엔 씻는 게 사치였어요.', '기숙사 샤워실 줄이 너무 길었어요.', '엄마가 목욕탕 가라고 등을 떠밀었어요.', '석 달 치니까 각오하세요.'], vary: { pats: ['all', 'spots', 'waist'], patchP: 0.15, patchKind: 'band', tickleP: 0.5 } }
  };
  CUSTOMERS.forEach(function (c) { var m = CUST_MORE[c.id]; c.lines = m.lines; c.vary = m.vary; });

  // 사람이 열심히 문지를 때 한 손님에 걸리는 시간(초) 모델 (봇용). 화면의 실제 값은 e2e 에서 따로 잰다.
  var MANUAL = { baseSec: 6.5, minSec: 3.5, switchSec: 0.8 };

  var OFFLINE_CAP_SEC = 8 * 3600;
  var OFFLINE_BASE_EFF = 0.5;     // 장부 0단계에서 오프라인 효율
  var BASE_PASSIVE = 2;           // 카운터 기본 수입(원/초)
  var FAME_BONUS = 0.5;           // 명성 1점당 영구 배수 +0.5
  var REBIRTH_MIN = 1e7;          // 환생 가능한 이번 판 누적 수입(원)

  // kind: towel(단계), rub(문지르기 속도 +20%/단계), price(요금), coupon(요금), sign(전체), boiler(자동수입), offline(장부), auto(초당 수입)
  var UPGRADES = [
    { id: 't1', name: '초록 이태리타월', kind: 'towel', tier: 1, max: 1, base: 400, growth: 1, desc: '문지르기 속도 x1.5, 요금 x1.3' },
    { id: 't2', name: '노랑 이태리타월', kind: 'towel', tier: 2, max: 1, base: 6000, growth: 1, desc: '문지르기 속도 x1.5, 요금 x1.3' },
    { id: 't3', name: '금박 이태리타월', kind: 'towel', tier: 3, max: 1, base: 120000, growth: 1, desc: '문지르기 속도 x1.5, 요금 x1.3' },
    { id: 't4', name: '명장의 이태리타월', kind: 'towel', tier: 4, max: 1, base: 3e6, growth: 1, desc: '문지르기 속도 x1.5, 요금 x1.3' },
    { id: 't5', name: '전설의 이태리타월', kind: 'towel', tier: 5, max: 1, base: 9e7, growth: 1, desc: '문지르기 속도 x1.5, 요금 x1.3' },
    { id: 'soap', name: '비누칠 거품', kind: 'rub', max: 10, base: 250, growth: 2.1, desc: '문지르기 속도 +20%' },
    { id: 'price', name: '때밀이 요금 인상', kind: 'price', max: 10, base: 1500, growth: 4.0, desc: '손님 요금 x1.4' },
    { id: 'coupon', name: '단골 쿠폰북', kind: 'coupon', max: 8, base: 150000, growth: 5.0, desc: '손님 요금 x1.25' },
    { id: 'sign', name: '새 간판', kind: 'sign', max: 6, base: 400000, growth: 12, desc: '모든 수입 x1.5' },
    { id: 'boiler', name: '온수 풀가동', kind: 'boiler', max: 10, base: 40000, growth: 4.2, desc: '자동 수입 x1.25' },
    { id: 'ledger', name: '단골 장부', kind: 'offline', max: 5, base: 3000, growth: 3.0, desc: '오프라인 효율 +10%p (기본 50%)' },
    { id: 'staff1', name: '세신사 고용', kind: 'auto', max: 60, base: 150, growth: 1.28, inc: 4, desc: '자동 수입 +4원/초' },
    { id: 'staff2', name: '베테랑 세신사', kind: 'auto', max: 40, base: 20000, growth: 1.36, inc: 100, desc: '자동 수입 +150원/초' },
    { id: 'staff3', name: '세신 팀장', kind: 'auto', max: 30, base: 1.5e6, growth: 1.42, inc: 2500, desc: '자동 수입 +6천원/초' },
    { id: 'staff4', name: '세신 학원 원장', kind: 'auto', max: 20, base: 1e8, growth: 1.5, inc: 1e5, desc: '자동 수입 +30만원/초' },
    { id: 'drink', name: '식혜 판매', kind: 'auto', max: 30, base: 700, growth: 1.3, inc: 12, desc: '자동 수입 +12원/초' },
    { id: 'egg', name: '구운 계란', kind: 'auto', max: 30, base: 60000, growth: 1.36, inc: 250, desc: '자동 수입 +500원/초' },
    { id: 'sauna', name: '사우나', kind: 'auto', max: 25, base: 5e6, growth: 1.45, inc: 6000, desc: '자동 수입 +2만원/초' },
    { id: 'jjim', name: '찜질방 확장', kind: 'auto', max: 20, base: 3e8, growth: 1.55, inc: 2e5, desc: '자동 수입 +100만원/초' },
    { id: 'massage', name: '안마의자 코너', kind: 'auto', max: 15, base: 2e10, growth: 1.65, inc: 6e6, desc: '자동 수입 +5천만원/초' }
  ];

  var api = {
    CUSTOMERS: CUSTOMERS, UPGRADES: UPGRADES, MANUAL: MANUAL,
    OFFLINE_CAP_SEC: OFFLINE_CAP_SEC, OFFLINE_BASE_EFF: OFFLINE_BASE_EFF,
    BASE_PASSIVE: BASE_PASSIVE, FAME_BONUS: FAME_BONUS, REBIRTH_MIN: REBIRTH_MIN
  };
  if (process_env_override()) api.REBIRTH_MIN = process_env_override();
  function process_env_override() {
    if (typeof process !== 'undefined' && process.env && process.env.REBIRTH_MIN) return Number(process.env.REBIRTH_MIN);
    return 0;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BathData = api;
})(typeof window !== 'undefined' ? window : this);
