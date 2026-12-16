/* 한 판 규칙(순수 계산): 손님 인내심 시간, 별점, 배율, 손님마다 다른 일감. 균형 값(data.js)은 건드리지 않는다. node 와 브라우저 둘 다에서 돈다. */
(function (root) {
  'use strict';
  var STAR_MULT = [0.7, 1.0, 1.3];      // 별1·별2·별3 배율 (별2 = 예전 수입)
  var RUSH_K = 0.75;                    // "바빠요" 주문: 시간 x0.75 (12-16: 0.6 은 평소 속도로는 늘 별1)
  var GENTLE_PAIN_K = 2;                // "살살" 주문: 아픔 2배 빨리 참
  var VERT_K = 0.2;                     // 12-15 "세로로만" 주문: 가로로 밀면 때가 x0.2 만 밀림
  var TIP_BIG = 0.3;                    // 주문 팁(요금의 30%)
  // 12-15 주문 종류를 늘림(세로로만). 팁 기대값 0.15 → 0.18
  var ORDERS = [['gentle', 0.2], ['rush', 0.2], ['vert', 0.2], ['none', 0.4]];
  // 12-16 시간 막대를 그 사람의 손 속도에 맞춘다.
  // 기준 시간 base = 모델 시간(manualSeconds) x 화면 보정 G(타월·비누 배수) x 일감 배수.
  // G: 화면에서 400px/s 로 민 실제 시간 ÷ 모델 시간(tests/stars_sim.py mix 로 일감을 섞어 잰 중앙값). 업그레이드를 사도 손 속도 값이 틀어지지 않게 한다.
  var G_TAB = [[1, 1.56], [1.5, 1.44], [2.25, 1.2], [3.4, 0.98], [5.1, 0.82], [7.6, 0.65], [23, 0.55]];
  function screenK(f) {
    if (f <= G_TAB[0][0]) return G_TAB[0][1];
    for (var i = 1; i < G_TAB.length; i++) {
      var a = G_TAB[i - 1], b = G_TAB[i];
      if (f <= b[0]) return a[1] + (b[1] - a[1]) * (f - a[0]) / (b[0] - a[0]);
    }
    return G_TAB[G_TAB.length - 1][1];
  }
  // pace = 실제로 민 시간 ÷ base. 1 = 400px/s 쯤(200px/s 봇이 1.3 안팎, 600px/s 봇이 0.65 안팎). 평소 pace 의 0.78배 안이면 '좋아요'(뚜렷이 빠름), 1.35배를 넘으면 '아쉬워요'.
  var GOOD_K = 0.78, OVER_K = 1.35;
  var PACE_MIN = 0.5, PACE_MAX = 1.9;           // 일부러 느리게/빠르게 밀어도 기준은 이 밖으로 안 나간다
  var HAND_N = 5;                               // 처음 이만큼(손님 수) 재고 중앙값을 평소 속도로 삼는다
  var HAND_GAIN = 0.2, HAND_UP = 0.025, HAND_DOWN = 0.04;   // 이후 천천히 갱신: 느슨해지는 쪽은 한 명에 2.5%까지, 빡빡해지는 쪽은 4%까지
  function clampPace(x) { return Math.max(PACE_MIN, Math.min(PACE_MAX, x)); }
  // 저장에서 읽은 값을 믿을 수 있는 모양으로(없거나 깨졌으면 처음부터)
  function handRead(h) {
    var p = h && typeof h.p === 'number' && isFinite(h.p) ? clampPace(h.p) : null;
    var s = h && Array.isArray(h.s) ? h.s.filter(function (x) { return typeof x === 'number' && isFinite(x); }).map(clampPace).slice(0, HAND_N - 1) : [];
    return { p: p, s: p === null ? s : [] };
  }
  function handAdd(h, x) {
    var d = handRead(h);
    if (!isFinite(x) || x <= 0) return d;
    x = clampPace(x);
    if (d.p === null) {
      d.s.push(x);
      if (d.s.length >= HAND_N) { var v = d.s.slice().sort(function (a, b) { return a - b; }); d.p = v[(HAND_N - 1) >> 1]; d.s = []; }
    } else {
      var step = Math.max(-HAND_DOWN * d.p, Math.min(HAND_UP * d.p, HAND_GAIN * (x - d.p)));
      d.p = clampPace(d.p + step);
    }
    return d;
  }
  // 이번 손님의 제한 시간(limit)과 '좋아요' 시간(good). 재는 동안은 느린 손도 안 걸리게 가장 넉넉한 막대를 주고,
  // 좋아요는 400px/s 기준으로 본다.
  function timeFor(base, h) {
    var p = handRead(h).p;
    if (p === null) return { limit: base * PACE_MAX * OVER_K, good: base * GOOD_K, measuring: true };
    return { limit: base * p * OVER_K, good: base * p * GOOD_K, measuring: false };
  }
  function pickOrder(rnd) {
    var r = rnd();
    for (var i = 0; i < ORDERS.length; i++) { r -= ORDERS[i][1]; if (r <= 0) return ORDERS[i][0]; }
    return 'none';
  }
  // 줄 점수: 2 좋음, 1 보통, 0 아쉬움
  function lineClean(c) { return c >= 0.96 ? 2 : c >= 0.90 ? 1 : 0; }
  function lineSpeed(elapsed, limit, good) { if (good === undefined) good = limit * 0.5; return elapsed <= good ? 2 : elapsed <= limit ? 1 : 0; }
  function linePain(hits) { return hits <= 0 ? 2 : hits === 1 ? 1 : 0; }
  function evaluate(o, t) {
    t = t || { s1: STAR_MULT[0], s2: STAR_MULT[1], s3: STAR_MULT[2] };
    var lines = { clean: lineClean(o.clean), speed: lineSpeed(o.elapsed, o.limit, o.good), pain: linePain(o.hits) };
    var v = [lines.clean, lines.speed, lines.pain], stars = 2;
    if (v.indexOf(0) >= 0) stars = 1; else if (v.every(function (x) { return x === 2; })) stars = 3;
    var mult = [t.s1, t.s2, t.s3][stars - 1], tipFrac = 0;
    if ((o.order === 'gentle' || o.order === 'vert') && stars === 3) tipFrac = TIP_BIG;
    if (o.order === 'rush' && o.elapsed <= o.limit) tipFrac = TIP_BIG;
    return { lines: lines, stars: stars, mult: mult, tipFrac: tipFrac };
  }

  // ---- 12-15 손님마다 다른 일감 ----
  // pat: 때가 뭉친 모양(all 등 전체 / shoulder 어깨 / waist 허리 / stripe 대각 줄무늬 / spots 군데군데)
  // patch: 밀면 안 되는 자리(pas 파스 / band 반창고), tickle: 옆구리 간지럼(빨리 밀면 움찔)
  var PATS = ['all', 'shoulder', 'waist', 'stripe', 'spots'];
  var PAT_NAME = { all: '등 전체', shoulder: '어깨에 뭉침', waist: '허리에 뭉침', stripe: '줄무늬', spots: '군데군데' };
  var TICKLE_TIME_K = 1.15, PATCH_TIME_K = 1.05;   // 천천히 밀어야 하거나 피해 가야 하는 손님은 시간을 조금 더 준다
  function plainVary(order) { return { pat: 'all', patch: null, tickle: false, order: order || 'none' }; }
  function varyKey(v) { return v.pat + '|' + (v.patch || '-') + '|' + (v.tickle ? 't' : '-') + '|' + v.order; }
  function varyTimeK(v) { return (v && v.tickle ? TICKLE_TIME_K : 1) * (v && v.patch ? PATCH_TIME_K : 1); }
  function rollVary(c, rnd) {
    var vz = c.vary || {}, pats = vz.pats || PATS;
    var pat = rnd() < 0.7 ? pats[(rnd() * pats.length) | 0] : PATS[(rnd() * PATS.length) | 0];
    var patch = rnd() < (vz.patchP || 0) ? (vz.patchKind || 'pas') : null;
    var tickle = rnd() < (vz.tickleP || 0);
    return { pat: pat, patch: patch, tickle: tickle, order: pickOrder(rnd) };
  }
  // 바로 앞 손님과 하는 일이 똑같은 조합이면 다시 뽑는다(연속 같은 일감 없음)
  function pickVary(c, prevKey, rnd) {
    var v = rollVary(c, rnd);
    for (var k = 0; k < 20 && varyKey(v) === prevKey; k++) v = rollVary(c, rnd);
    return v;
  }

  var api = { STAR_MULT: STAR_MULT, RUSH_K: RUSH_K, GENTLE_PAIN_K: GENTLE_PAIN_K, VERT_K: VERT_K, TIP_BIG: TIP_BIG, ORDERS: ORDERS, G_TAB: G_TAB, GOOD_K: GOOD_K, OVER_K: OVER_K,
    PACE_MIN: PACE_MIN, PACE_MAX: PACE_MAX, HAND_N: HAND_N, screenK: screenK, handRead: handRead, handAdd: handAdd, timeFor: timeFor, pickOrder: pickOrder, evaluate: evaluate, lineClean: lineClean, lineSpeed: lineSpeed, linePain: linePain,
    PATS: PATS, PAT_NAME: PAT_NAME, plainVary: plainVary, varyKey: varyKey, varyTimeK: varyTimeK, pickVary: pickVary };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BathRules = api;
})(typeof window !== 'undefined' ? window : this);
