/* 한 판 규칙(순수 계산): 손님 인내심 시간, 별점, 배율, 손님마다 다른 일감. 균형 값(data.js)은 건드리지 않는다. node 와 브라우저 둘 다에서 돈다. */
(function (root) {
  'use strict';
  var STAR_MULT = [0.7, 1.0, 1.3];      // 별1·별2·별3 배율 (별2 = 예전 수입)
  var RUSH_K = 0.6;                     // "바빠요" 주문: 시간 x0.6
  var GENTLE_PAIN_K = 2;                // "살살" 주문: 아픔 2배 빨리 참
  var VERT_K = 0.2;                     // 12-15 "세로로만" 주문: 가로로 밀면 때가 x0.2 만 밀림
  var TIP_BIG = 0.3;                    // 주문 팁(요금의 30%)
  // 12-15 주문 종류를 늘림(세로로만). 팁 기대값 0.15 → 0.18
  var ORDERS = [['gentle', 0.2], ['rush', 0.2], ['vert', 0.2], ['none', 0.4]];
  // 12-15 시간 줄임: 예전 2.5x+4(넉넉) → 사람 손 모델 '보통(400px/s)'으로 밀면 막대의 85~95%, '서두름(800px/s)'이면 절반 안.
  // 근거: tests/human_time.py 실측(보고서 표). x = 봇 모델 시간(manualSeconds, 손님 바뀌는 0.8초 포함)
  var PAT_A = 1.9, PAT_B = 0;
  function patienceSec(manualSec) { return PAT_A * manualSec + PAT_B; }
  function pickOrder(rnd) {
    var r = rnd();
    for (var i = 0; i < ORDERS.length; i++) { r -= ORDERS[i][1]; if (r <= 0) return ORDERS[i][0]; }
    return 'none';
  }
  // 줄 점수: 2 좋음, 1 보통, 0 아쉬움
  function lineClean(c) { return c >= 0.96 ? 2 : c >= 0.90 ? 1 : 0; }
  function lineSpeed(elapsed, limit) { var r = elapsed / limit; return r <= 0.5 ? 2 : r <= 1 ? 1 : 0; }
  function linePain(hits) { return hits <= 0 ? 2 : hits === 1 ? 1 : 0; }
  function evaluate(o, t) {
    t = t || { s1: STAR_MULT[0], s2: STAR_MULT[1], s3: STAR_MULT[2] };
    var lines = { clean: lineClean(o.clean), speed: lineSpeed(o.elapsed, o.limit), pain: linePain(o.hits) };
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
  var TICKLE_TIME_K = 1.4, PATCH_TIME_K = 1.05;   // 천천히 밀어야 하거나 피해 가야 하는 손님은 시간을 조금 더 준다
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

  var api = { STAR_MULT: STAR_MULT, RUSH_K: RUSH_K, GENTLE_PAIN_K: GENTLE_PAIN_K, VERT_K: VERT_K, TIP_BIG: TIP_BIG, ORDERS: ORDERS, PAT_A: PAT_A, PAT_B: PAT_B,
    patienceSec: patienceSec, pickOrder: pickOrder, evaluate: evaluate, lineClean: lineClean, lineSpeed: lineSpeed, linePain: linePain,
    PATS: PATS, PAT_NAME: PAT_NAME, plainVary: plainVary, varyKey: varyKey, varyTimeK: varyTimeK, pickVary: pickVary };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BathRules = api;
})(typeof window !== 'undefined' ? window : this);
