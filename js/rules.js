/* 한 판 규칙(순수 계산): 손님 인내심 시간, 별점, 배율. 균형 값(data.js)은 건드리지 않는다. node 와 브라우저 둘 다에서 돈다. */
(function (root) {
  'use strict';
  var STAR_MULT = [0.7, 1.0, 1.3];      // 별1·별2·별3 배율 (별2 = 예전 수입)
  var RUSH_K = 0.6;                     // "바빠요" 주문: 시간 x0.6
  var GENTLE_PAIN_K = 2;                // "살살" 주문: 아픔 2배 빨리 참
  var TIP_BIG = 0.3;                    // 주문 팁(요금의 30%)
  var ORDERS = [['gentle', 0.25], ['rush', 0.25], ['none', 0.5]];
  // 넉넉한 기준 시간(초): 열심히 문지르는 사람 모델 시간의 2.5배 + 4초
  function patienceSec(manualSec) { return 2.5 * manualSec + 4; }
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
    if (o.order === 'gentle' && stars === 3) tipFrac = TIP_BIG;
    if (o.order === 'rush' && o.elapsed <= o.limit) tipFrac = TIP_BIG;
    return { lines: lines, stars: stars, mult: mult, tipFrac: tipFrac };
  }
  var api = { STAR_MULT: STAR_MULT, RUSH_K: RUSH_K, GENTLE_PAIN_K: GENTLE_PAIN_K, TIP_BIG: TIP_BIG, ORDERS: ORDERS, patienceSec: patienceSec, pickOrder: pickOrder, evaluate: evaluate, lineClean: lineClean, lineSpeed: lineSpeed, linePain: linePain };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BathRules = api;
})(typeof window !== 'undefined' ? window : this);
