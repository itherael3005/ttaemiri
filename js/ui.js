/* 화면: 도트 손님 그리기, 문지르기, 패널, 저장 */
(function () {
  'use strict';
  var D = window.BathData, E = window.BathEngine, R = window.BathRules;
  var W = 120, H = 150, CX = 60, RW = 600, RH = 750;
  var SAVE_KEY = 'bathtub_save_v1';
  // 12-15 숨은 조절판: 주소에 ?tune=1 일 때만 저장된 값을 읽는다. 아니면 전부 기본값(=예전 동작).
  var TUNE_KEY = 'bathtub_tune_v1';
  var TUNE_DEF = { dirt: 1, heat: 1, rad: 1, pelSize: 1, pelN: 1, shake: 1, buzz: 1, rem: 1, time: 1, pain: 1, s1: R.STAR_MULT[0], s2: R.STAR_MULT[1], s3: R.STAR_MULT[2] };
  var TUNE_ON = /[?&]tune=1(&|$)/.test(location.search);
  var T = {}; Object.keys(TUNE_DEF).forEach(function (k) { T[k] = TUNE_DEF[k]; });
  if (TUNE_ON) {
    try {
      var tj = JSON.parse(localStorage.getItem(TUNE_KEY) || '{}');
      Object.keys(TUNE_DEF).forEach(function (k) { if (typeof tj[k] === 'number' && isFinite(tj[k])) T[k] = tj[k]; });
    } catch (e) { /* 저장값 깨짐 → 기본값 */ }
  }
  var $ = function (id) { return document.getElementById(id); };
  var REAL_IDS = ['office', 'hiker', 'suneung', 'delivery', 'leader', 'groom', 'club', 'student'];
  var realImgs = {}, realOk = {};
  REAL_IDS.forEach(function (id) {
    var im = new Image();
    realOk[id] = true;
    im.onload = function () { if (cust && cust.id === id) draw(); };
    im.onerror = function () { realOk[id] = false; if (cust && cust.id === id) buildCustomer(cust, custSeed); };
    im.src = 'img/cust_' + id + '.webp';
    realImgs[id] = im;
  });
  var bgPreload = new Image();
  bgPreload.src = 'img/bath_bg.webp';
  function isReal() { return !!(cust && realImgs[cust.id] && realOk[cust.id] !== false); }

  // 시간 가짜로 앞당기기(시험용). 평소엔 0.
  window.__timeOffset = 0;
  function now() { return Date.now() + (window.__timeOffset || 0); }

  // ---------- 상태 ----------
  var S = loadState() || E.newState(now());
  var offlineInfo = null;
  function loadState() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      return raw ? E.decodeSave(raw) : null;
    } catch (e) { return null; }
  }
  function save() {
    S.lastSeen = now();
    try { localStorage.setItem(SAVE_KEY, E.encodeSave(S)); } catch (e) { /* 저장 불가 환경 */ }
  }

  // ---------- 도트 그림 ----------
  var cv = $('cv'), cx = cv.getContext('2d');
  var baseCv = document.createElement('canvas'); baseCv.width = W; baseCv.height = H;
  var dirtCv = document.createElement('canvas'); dirtCv.width = W; dirtCv.height = H;
  var bctx = baseCv.getContext('2d'), dctx = dirtCv.getContext('2d');
  var dirtImg = dctx.createImageData(W, H);
  var thick = new Float32Array(W * H), init0 = new Float32Array(W * H);
  var back = new Uint8Array(W * H), edgeFade = new Float32Array(W * H);
  var T0 = 1, remain = 1, cust = null, custSeed = 1, done = false, doneT = 0, custIndex = 0;
  // 12-15 손맛: 문지른 자리 붉기(heat), 때 질감(grain), 밀려 나온 때 덩어리(pellets)
  var heat = new Float32Array(W * H), grain = new Float32Array(W * H), tex = new Float32Array(W * H);
  (function () { for (var i = 0; i < grain.length; i++) grain[i] = 0.82 + 0.36 * hash(i % W, (i / W) | 0, 99); })();
  var DW = 240, DH = 300;   // 실사판 때 층은 2배 해상도로 그린다
  var dirtHi = document.createElement('canvas'); dirtHi.width = DW; dirtHi.height = DH;
  var hctx = dirtHi.getContext('2d'), hImg = hctx.createImageData(DW, DH);
  var pellets = [], dScale = 1, curDirtF = 1;
  var sore = new Float32Array(W * H);   // 12-15 이미 밀린 자리를 또 문지른 정도(더 붉어짐)
  var nextDelay = 850, rd = null, lastSettle = null, nextTimer = 0, stC = 0, stD = 0;
  var OUCH_TXT = ['아야!', '따가워요!', '앗 따거!', '살살요~!'];
  // 12-15 손님마다 다른 일감: 때 모양 / 밀면 안 되는 자리(파스·반창고) / 간지럼 / 세로로만 주문
  var vary = R.plainVary('none'), lastKey = '', lineIdx = {}, history = [];
  var patchM = new Uint8Array(W * H), tickM = new Uint8Array(W * H), patchRect = null, tickRows = [];
  var tickleUntil = 0, spd = 0, lastMoveT = 0, lastWarn = 0, stP = 0, tickFast = 0;
  // 12-16 폰 터치 이벤트는 8~16ms 마다 온다. 130ms = 이벤트 8~16번 연속, 그동안 450px/s 면 약 60px 을 옆구리 안에서 움직여야 움찔.
  var TICKLE_MS = 130, TICKLE_LOCK = 500;   // 0.5초 동안 안 밀림
  var TICKLE_PX = 450;   // 옆구리에서 이 빠르기(화면 px/초)보다 빨리 밀면 움찔(폰에서 초당 7cm 안팎)
  function resetRound() {
    rd = { started: false, elapsed: 0, limit: 20, hits: 0, pain: 0, lastRise: 0, lastOuch: -1e9, order: 'none', potTotal: 0, tickles: 0, wrongDir: 0, patchHits: 0, stk: { len: 0, dx: 0, dy: 0, zero: 0, n: 0 } };
    for (var i = 0; i < sore.length; i++) sore[i] = 0;
    var fb = $('finish-btn'); if (fb) fb.hidden = true;
    var o = $('ouch'); if (o) o.hidden = true;
    var r = $('result'); if (r) r.hidden = true;
  }
  function setOrder(o) {
    rd.order = o;
    rd.base = E.manualSeconds(S, cust) * R.screenK(E.rubFactor(S)) * R.varyTimeK(vary);
    var tf = R.timeFor(rd.base, S.hand), tk = T.time * (o === 'rush' ? R.RUSH_K : 1);
    rd.limit = tf.limit * tk; rd.good = tf.good * tk; rd.measuring = tf.measuring;
    var chip = $('order-chip');
    chip.hidden = o === 'none';
    chip.className = o === 'rush' ? 'rush' : o === 'vert' ? 'vert' : '';
    chip.textContent = o === 'gentle' ? '살살 밀어 주세요' : o === 'rush' ? '바빠요, 빨리요' : o === 'vert' ? '세로로만 밀어 주세요' : '';
    var tr = [];
    if (vary.patch) tr.push(vary.patch === 'pas' ? '파스 피해서' : '반창고 피해서');
    if (vary.tickle) tr.push('간지럼 타요');
    var tc = $('trait-chip'); tc.hidden = !tr.length; tc.textContent = tr.join(' · ');
    updateMeters();
  }
  function updateMeters() {
    if (!rd) return;
    var left = Math.max(0, 1 - rd.elapsed / rd.limit), tm = $('timer');
    $('timer-bar').style.width = (left * 100).toFixed(1) + '%';
    tm.className = rd.elapsed > rd.limit ? 'over' : left < 0.2 ? 'low' : (!rd.measuring && rd.elapsed > rd.good) ? 'mid' : '';
    $('timer-txt').textContent = rd.elapsed > rd.limit ? '시간 지남(별 깎임)' : rd.measuring ? '손 속도 재는 중 ' + (R.handRead(S.hand).s.length + 1) + '/' + R.HAND_N : '시간 ' + Math.ceil(rd.limit - rd.elapsed) + '초';
    var pv = Math.min(1, rd.pain / 0.6);
    $('pain-bar').style.width = (pv * 100).toFixed(1) + '%';
    $('pain').className = pv > 0.7 ? 'hot' : '';
  }
  var SC = RW / W;
  var TOWEL_NAMES = ['기본 때수건', '초록 이태리타월', '노랑 이태리타월', '금박 이태리타월', '명장의 이태리타월', '전설의 이태리타월'];
  var TOWEL_COL = [
    { a: '#f6dcd6', b: '#d9a9a0', rib: 'rgba(160,90,80,.18)' },
    { a: '#7fd16f', b: '#3f9a3c', rib: 'rgba(20,70,20,.25)' },
    { a: '#ffe35a', b: '#d9a80f', rib: 'rgba(120,80,0,.22)' },
    { a: '#ffe9a0', b: '#c8890f', rib: 'rgba(255,255,255,.45)' },
    { a: '#e0505a', b: '#8d1620', rib: 'rgba(255,210,120,.35)' },
    { a: '#9a7bff', b: '#3a22b8', rib: 'rgba(160,255,255,.4)' }
  ];
  // 단계별 때 모양: 가루 → 짧은 때 → 긴 때국수 → 큰 덩어리
  var PEL = [
    { len: 7, th: 7, n: 1.0 }, { len: 18, th: 7, n: 1.0 }, { len: 24, th: 8, n: 1.1 },
    { len: 32, th: 9, n: 1.2 }, { len: 38, th: 10, n: 1.3 }, { len: 44, th: 12, n: 1.4 }
  ];
  var shake = 0, lastBuzz = 0;
  function buzz(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* 되는 기기만 */ } }
  function towelTier() { return E.towelTiers(S); }

  function rgb(hex) { var n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function shade(c, k) { return [Math.max(0, Math.min(255, c[0] * k)) | 0, Math.max(0, Math.min(255, c[1] * k)) | 0, Math.max(0, Math.min(255, c[2] * k)) | 0]; }
  function hash(x, y, s) { var h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function vnoise(x, y, s) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    var a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  function sizeCanvasWrap() {
    var wrap = $('canvas-wrap');
    if (isReal()) {
      var sr = $('stage').getBoundingClientRect();
      var maxH = Math.max(180, sr.height - 66), maxW = Math.max(144, sr.width);
      var w = maxW, h = w * 1.25;
      if (h > maxH) { h = maxH; w = h * 0.8; }
      wrap.style.width = Math.round(w) + 'px';
      wrap.style.height = Math.round(h) + 'px';
    } else {
      wrap.style.width = '';
      wrap.style.height = '';
    }
  }

  var REAL_BACK_ADJ = {
    delivery: { cx: 59.5, w: 0 },
    student: { cx: 59.5, w: -1 }
  };

  // 12-15 엎드린 그림: js/masks.js 의 손님별 등 다각형(120x150 격자)을 칸마다 경계 거리로 부드럽게 채운다
  function buildPolyMask(poly) {
    var minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9, i, j, n = poly.length;
    for (i = 0; i < n; i++) { minx = Math.min(minx, poly[i][0]); maxx = Math.max(maxx, poly[i][0]); miny = Math.min(miny, poly[i][1]); maxy = Math.max(maxy, poly[i][1]); }
    for (var y = Math.max(0, Math.floor(miny)); y <= Math.min(H - 1, Math.ceil(maxy)); y++) {
      for (var x = Math.max(0, Math.floor(minx)); x <= Math.min(W - 1, Math.ceil(maxx)); x++) {
        var px = x + 0.5, py = y + 0.5, inside = false, dmin = 1e9;
        for (i = 0, j = n - 1; i < n; j = i++) {
          var xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
          if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) inside = !inside;
          var vx = xj - xi, vy = yj - yi, L2 = vx * vx + vy * vy, t = L2 ? Math.max(0, Math.min(1, ((px - xi) * vx + (py - yi) * vy) / L2)) : 0;
          var ddx = px - (xi + t * vx), ddy = py - (yi + t * vy), d = Math.sqrt(ddx * ddx + ddy * ddy);
          if (d < dmin) dmin = d;
        }
        if (!inside) continue;
        var f = Math.min(1, (dmin + 0.5) / 4);
        if (f > 0.05) { back[y * W + x] = 1; edgeFade[y * W + x] = f; }
      }
    }
  }

  function buildRealBackMask(c) {
    var masks = window.BathMasks;
    if (masks && c && masks[c.id]) { buildPolyMask(masks[c.id]); return; }
    // 성인 남성(600x750)의 어깨~허리(수건 위) 등 영역 마스크 + 손님별 미세 폭/중심 보정 + 경계 부드러운 감쇠
    var adj = (c && REAL_BACK_ADJ[c.id]) || { cx: CX, w: 0 };
    var cxp = adj.cx, dw = adj.w;
    for (var y = 37; y <= 79; y++) {
      var half;
      if (y <= 43) {
        half = 10 + (y - 37) / 6 * 14;
      } else if (y <= 52) {
        half = 24 + (y - 44) / 8 * 1;
      } else if (y <= 62) {
        half = 25 - (y - 53) / 9 * 8;
      } else {
        half = 17 - (y - 63) / 16 * 1;
      }
      half = Math.max(6, half + dw);
      var yFade = Math.min(1, (y - 36) / 3, (80 - y) / 3);
      for (var x = Math.round(cxp - half); x <= Math.round(cxp + half); x++) {
        if (x < 0 || x >= W) continue;
        var dx = Math.abs(x - cxp);
        var xFade = Math.min(1, (half - dx + 0.5) / 2.5);
        var f = Math.max(0, Math.min(1, Math.min(xFade, yFade)));
        if (f > 0.05) {
          back[y * W + x] = 1;
          edgeFade[y * W + x] = f;
        }
      }
    }
  }

  function buildCustomer(c, seed) {
    var i, x, y;
    resetRound();
    for (i = 0; i < back.length; i++) { back[i] = 0; edgeFade[i] = 0; }
    var real = !!(realImgs[c.id] && realOk[c.id] !== false);
    $('stage').classList.toggle('real', real);
    if (real) {
      if (cv.width !== RW || cv.height !== RH) { cv.width = RW; cv.height = RH; }
      sizeCanvasWrap();
      buildRealBackMask(c);
    } else {
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      sizeCanvasWrap();
      var img = bctx.createImageData(W, H), d = img.data;
      var person = new Uint8Array(W * H);
      function px(x, y, col) { if (x < 0 || y < 0 || x >= W || y >= H) return; var i = (y * W + x) * 4; d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = 255; }
      var skin = rgb(c.skin), hair = rgb(c.hair), towel = rgb(c.towel);
      // 벽 타일 + 바닥
      for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
        var line = (x % 12 === 0 || y % 12 === 0), floor = y >= 140;
        var base = floor ? (((x >> 3) + (y >> 3)) % 2 ? [150, 170, 176] : [138, 158, 166]) : (line ? [170, 200, 212] : [196, 222, 232]);
        px(x, y, base);
      }
      // 머리(뒷모습): 머리카락
      for (y = 10; y < 38; y++) for (x = CX - 13; x <= CX + 13; x++) {
        var dx = (x - CX) / 12.5, dy = (y - 24) / 13.5;
        if (dx * dx + dy * dy <= 1) { px(x, y, (y > 31 && Math.abs(x - CX) < 9) ? shade(hair, 1.15) : hair); person[y * W + x] = 1; }
      }
      // 귀
      for (y = 24; y < 29; y++) { px(CX - 14, y, skin); px(CX + 14, y, skin); person[y * W + CX - 14] = 1; person[y * W + CX + 14] = 1; }
      // 목
      for (y = 34; y < 42; y++) for (x = CX - 5; x <= CX + 5; x++) { px(x, y, shade(skin, 0.9)); person[y * W + x] = 1; }
      // 등(때 밀 곳) + 팔
      for (y = 40; y < 114; y++) {
        var t = (y - 40) / 74, half = 31 - 11 * t;
        if (y < 48) half -= (48 - y) * 0.9;
        for (x = Math.round(CX - half); x <= Math.round(CX + half); x++) {
          var k = 1 - 0.06 * Math.abs(x - CX) / 31;
          px(x, y, shade(skin, k)); person[y * W + x] = 1; back[y * W + x] = 1;
        }
        px(CX, y, shade(skin, 0.84)); // 등뼈 선
        if (y > 44 && y < 100) {
          for (x = Math.round(CX - half) - 9; x < Math.round(CX - half) - 1; x++) { px(x, y, shade(skin, 0.88)); person[y * W + x] = 1; }
          for (x = Math.round(CX + half) + 2; x <= Math.round(CX + half) + 9; x++) { px(x, y, shade(skin, 0.88)); person[y * W + x] = 1; }
        }
      }
      // 수건(허리 아래 가림) + 다리
      for (y = 112; y < 134; y++) {
        var hw = 24 + (y - 112) * 0.25;
        for (x = Math.round(CX - hw); x <= Math.round(CX + hw); x++) {
          var col = ((y - 112) % 7 === 6) ? shade(towel, 0.82) : towel;
          if (y === 112 || y === 113) col = shade(towel, 1.08);
          px(x, y, col); person[y * W + x] = 1;
        }
      }
      for (y = 134; y < 149; y++) for (x = CX - 18; x <= CX + 18; x++) {
        if (Math.abs(x - CX) < 4) continue;
        px(x, y, y > 145 ? [90, 120, 150] : shade(skin, 0.86)); person[y * W + x] = 1;
      }
      // 외곽선
      for (y = 1; y < H - 1; y++) for (x = 1; x < W - 1; x++) {
        if (person[y * W + x]) continue;
        if (person[y * W + x - 1] || person[y * W + x + 1] || person[(y - 1) * W + x] || person[(y + 1) * W + x]) px(x, y, [58, 38, 30]);
      }
      bctx.putImageData(img, 0, 0);
    }

    // 때 두께 지도
    curDirtF = c.dirtF;
    dScale = (real && window.BathMasks && window.BathMasks[c.id] && window.BathDirtScale && window.BathDirtScale[c.id]) || 1;
    var dens = c.density, tot = 0;
    for (i = 0; i < thick.length; i++) { thick[i] = 0; init0[i] = 0; heat[i] = 0; patchM[i] = 0; tickM[i] = 0; }
    var bb = backBox();
    makePatch(bb, seed); makeTickle(bb);
    var pw = patWeights(bb, seed);
    pellets.length = 0; shake = 0;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) tex[y * W + x] = vnoise(x / 7, y / 7, seed + 21) * 0.62 + vnoise(x / 2.6, y / 2.6, seed + 5) * 0.38;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      if (!back[y * W + x]) continue;
      var n = vnoise(x / 9, y / 9, seed) * 0.65 + vnoise(x / 4, y / 4, seed + 7) * 0.35;
      var v = (dens + 0.15 - n) * 2.4 + (hash(x, y, seed + 3) - 0.5) * 0.25;
      v = Math.max(0, Math.min(1, v));
      if (v < 0.12) v = 0;
      thick[y * W + x] = v;
    }
    // 12-15 때 모양: 모양 밖은 깨끗, 안은 진하게. 때 총량은 '등 전체'와 같게 맞춘다(번 돈·시간이 비슷하게)
    var totAll = 0, totPat = 0;
    for (i = 0; i < thick.length; i++) {
      if (!back[i]) continue;
      totAll += thick[i];
      if (pw) { var wv = pw[i]; thick[i] = wv > 0 ? Math.max(thick[i], 0.15 + 0.6 * tex[i]) * wv : 0; if (thick[i] < 0.08) thick[i] = 0; }
      if (patchM[i]) thick[i] = 0;
      totPat += thick[i];
    }
    // 모양별 때 양: 줄무늬·군데군데는 흩어져 있어 옮겨 다니는 시간이 드니 양을 줄여 '등 전체'와 비슷한 시간이 걸리게(사람 손 모델 실측으로 맞춤)
    var kk = pw && totPat > 0 ? Math.min(3, totAll / totPat) * (PAT_VOL[vary.pat] || 1) : 1;
    for (i = 0; i < thick.length; i++) {
      if (!back[i] || thick[i] <= 0) continue;
      var vv = thick[i] * kk * c.dirtF * dScale;
      thick[i] = vv; init0[i] = vv; tot += vv;
    }
    T0 = Math.max(1, tot); remain = T0;
    renderDirt();
  }

  // ---- 12-15 손님마다 다른 일감: 등 범위 / 때 모양 / 파스 / 간지럼 자리 ----
  function backBox() {
    var b = { x0: W, x1: 0, y0: H, y1: 0, rows: {} };
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      if (!back[y * W + x]) continue;
      if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
      var r = b.rows[y] || (b.rows[y] = [x, x]); if (x < r[0]) r[0] = x; if (x > r[1]) r[1] = x;
    }
    return b;
  }
  var PAT_VOL = { shoulder: 1.1, waist: 1.1, stripe: 0.5, spots: 0.55 };
  function patWeights(bb, seed) {
    if (vary.pat === 'all') return null;
    var w = new Float32Array(W * H), bw = Math.max(1, bb.x1 - bb.x0), bh = Math.max(1, bb.y1 - bb.y0), spots = [], k;
    if (vary.pat === 'spots') for (k = 0; k < 4; k++) spots.push([bb.x0 + bw * (0.18 + 0.64 * hash(k, 1, seed)), bb.y0 + bh * (0.1 + 0.8 * hash(k, 2, seed)), 9 + 4 * hash(k, 3, seed)]);
    var flip = hash(5, 5, seed) < 0.5;
    for (var y = bb.y0; y <= bb.y1; y++) for (var x = bb.x0; x <= bb.x1; x++) {
      var i = y * W + x; if (!back[i]) continue;
      var u = (x - bb.x0) / bw, v = (y - bb.y0) / bh, a = 0, j = (vnoise(x / 5, y / 5, seed + 31) - 0.5) * 0.16 + (vnoise(x / 2, y / 2, seed + 37) - 0.5) * 0.06;
      // 가장자리는 잡음으로 들쭉날쭉하게(자로 그은 듯한 경계를 피함)
      if (vary.pat === 'shoulder') a = Math.max(0, Math.min(1, (0.42 + j - v) / 0.1));
      else if (vary.pat === 'waist') a = Math.max(0, Math.min(1, (v - 0.56 - j) / 0.1));
      else if (vary.pat === 'stripe') { var q = (((flip ? 1 - u : u) * 1.1 + v) * 2.6 + j * 1.2) % 1; a = Math.max(0, Math.min(1, Math.min(q, 0.46 - q) / 0.07)); }
      else if (vary.pat === 'spots') for (k = 0; k < spots.length; k++) { var d = Math.hypot(x - spots[k][0], y - spots[k][1]) + j * 22; if (d < spots[k][2]) a = Math.max(a, Math.min(1, (spots[k][2] - d) / 3)); }
      w[i] = a;
    }
    return w;
  }
  function makePatch(bb, seed) {
    patchRect = null;
    if (!vary.patch) return;
    var pw = vary.patch === 'pas' ? 16 : 11, ph = vary.patch === 'pas' ? 12 : 6;
    for (var t = 0; t < 60; t++) {
      var x0 = Math.round(bb.x0 + (bb.x1 - bb.x0 - pw) * hash(t, 11, seed)), y0 = Math.round(bb.y0 + 4 + (bb.y1 - bb.y0 - ph - 8) * hash(t, 12, seed)), ok = true;
      for (var y = y0 - 2; y < y0 + ph + 2 && ok; y++) for (var x = x0 - 2; x < x0 + pw + 2; x++) if (!back[y * W + x]) { ok = false; break; }
      if (!ok) continue;
      for (y = y0; y < y0 + ph; y++) for (x = x0; x < x0 + pw; x++) patchM[y * W + x] = 1;
      patchRect = { x: x0, y: y0, w: pw, h: ph, rot: (hash(t, 13, seed) - 0.5) * 0.25 };
      return;
    }
  }
  function makeTickle(bb) {
    tickRows = [];
    if (!vary.tickle) return;
    var bh = Math.max(1, bb.y1 - bb.y0);
    for (var y = bb.y0; y <= bb.y1; y++) {
      var r = bb.rows[y]; if (!r || (y - bb.y0) / bh < 0.35) continue;
      var zw = Math.max(3, Math.round((r[1] - r[0]) * 0.2));
      for (var x = r[0]; x <= r[1]; x++) if (x < r[0] + zw || x > r[1] - zw) tickM[y * W + x] = 1;
      tickRows.push([y, r[0], r[0] + zw, r[1] - zw, r[1]]);
    }
  }
  // 파스(살구색, 구멍 무늬) / 반창고(갈색, 가운데 패드) / 간지럼 자리(옆구리에 분홍 물결)
  function drawExtras(c2, k) {
    if (tickRows.length) {
      c2.save(); c2.globalAlpha = 0.16; c2.fillStyle = '#ff6fa8';
      tickRows.forEach(function (r) { c2.fillRect(r[1] * k, r[0] * k, (r[2] - r[1]) * k, k); c2.fillRect(r[3] * k, r[0] * k, (r[4] - r[3] + 1) * k, k); });
      c2.globalAlpha = 0.75; c2.strokeStyle = '#ff4f93'; c2.lineWidth = Math.max(1, k * 0.5);
      var mid = tickRows[(tickRows.length * 0.55) | 0];
      if (mid) [[(mid[1] + mid[2]) / 2, mid[0]], [(mid[3] + mid[4]) / 2, mid[0]]].forEach(function (p) {
        for (var j = 0; j < 2; j++) { c2.beginPath(); for (var a = 0; a <= 8; a++) { var xx = (p[0] - 2 + a * 0.5) * k, yy = (p[1] + j * 4 - 2 + Math.sin(a * 1.6) * 0.9) * k; if (a) c2.lineTo(xx, yy); else c2.moveTo(xx, yy); } c2.stroke(); }
      });
      c2.restore();
    }
    if (patchRect) {
      var r = patchRect, pas = vary.patch === 'pas';
      c2.save(); c2.translate((r.x + r.w / 2) * k, (r.y + r.h / 2) * k); c2.rotate(r.rot);
      var w = r.w * k, h = r.h * k;
      c2.fillStyle = 'rgba(0,0,0,.18)'; c2.fillRect(-w / 2 + k * 0.4, -h / 2 + k * 0.6, w, h);
      c2.fillStyle = pas ? '#f3dcc0' : '#d9a77a'; c2.fillRect(-w / 2, -h / 2, w, h);
      if (pas) {
        c2.fillStyle = 'rgba(150,110,80,.45)';
        for (var yy = -h / 2 + k * 2; yy < h / 2 - k; yy += k * 2.5) for (var xx = -w / 2 + k * 2; xx < w / 2 - k; xx += k * 2.5) c2.fillRect(xx, yy, Math.max(1, k * 0.6), Math.max(1, k * 0.6));
      } else { c2.fillStyle = '#f2d2b0'; c2.fillRect(-w * 0.2, -h / 2 + k, w * 0.4, h - 2 * k); }
      c2.strokeStyle = pas ? '#c9a27c' : '#9b6a42'; c2.lineWidth = Math.max(1, k * 0.4); c2.strokeRect(-w / 2, -h / 2, w, h);
      c2.restore();
    }
  }

  // 실사판 때 층: 2배 해상도. 때가 남은 곳은 진한 회갈색 때(두께·결 따라), 문지른 곳은 붉게 달아오르고 깨끗해진다.
  function renderRealDirt() {
    var d = hImg.data;
    for (var Y = 0; Y < DH; Y++) {
      var gy = (Y + 0.5) / 2 - 0.5, y0 = Math.max(0, Math.min(H - 2, Math.floor(gy))), fy = Math.max(0, Math.min(1, gy - y0));
      for (var X = 0; X < DW; X++) {
        var o = (Y * DW + X) * 4, gx = (X + 0.5) / 2 - 0.5, x0 = Math.max(0, Math.min(W - 2, Math.floor(gx))), fx0 = Math.max(0, Math.min(1, gx - x0));
        var i = y0 * W + x0, ni = (Y >> 1) * W + (X >> 1), fade = edgeFade[ni];
        if (fade <= 0) { d[o + 3] = 0; continue; }
        var t = (thick[i] * (1 - fx0) + thick[i + 1] * fx0) * (1 - fy) + (thick[i + W] * (1 - fx0) + thick[i + W + 1] * fx0) * fy;
        var h = (heat[i] * (1 - fx0) + heat[i + 1] * fx0) * (1 - fy) + (heat[i + W] * (1 - fx0) + heat[i + W + 1] * fx0) * fy;
        var gr = 0.9 + 0.2 * hash(X, Y, 41);
        if (t > 0.03 * dScale) {
          var tx = tex[ni], tn = Math.min(1, t / dScale / (0.3 + 0.7 * curDirtF) * (0.45 + 1.1 * tx) / 1.5), edge = Math.min(1, t / dScale / 0.2);
          var r = 150 - 66 * tn, g = 128 - 60 * tn, b = 108 - 52 * tn;
          // 두꺼운 때는 거칠고 어둡게(결), 얇은 가장자리는 옅게
          d[o] = (r * gr) | 0; d[o + 1] = (g * gr) | 0; d[o + 2] = (b * gr) | 0;
          d[o + 3] = Math.min(255, (40 + 150 * tn) * T.dirt * edge * fade) | 0;
        } else if (h > 0.02) {
          // 문지른 자리: 발갛게 달아오른 피부(문지를수록 진해짐)
          var hh = Math.min(1, h / 1.1);
          var so = Math.max(0, Math.min(1, (sore[ni] - 0.2) / 0.8));
          d[o] = 238 - 18 * so; d[o + 1] = 112 - 36 * hh - 50 * so; d[o + 2] = 104 - 34 * hh - 50 * so;
          d[o + 3] = Math.min(255, Math.min(1, h * 1.6) * (34 + 46 * hh + 70 * so) * T.heat * fade) | 0;
        } else d[o + 3] = 0;
      }
    }
    hctx.putImageData(hImg, 0, 0);
  }
  function renderDirt() {
    var d = dirtImg.data, real = isReal();
    if (real) { renderRealDirt(); draw(); return; }
    for (var i = 0; i < thick.length; i++) {
      var t = thick[i], o = i * 4;
      {
        if (t > 0) {
          var tn = Math.min(1, t / 1.1), k = 0.5 + 0.5 * tn;
          d[o] = 150 - 80 * k | 0; d[o + 1] = 115 - 65 * k | 0; d[o + 2] = 85 - 50 * k | 0; d[o + 3] = (90 + 120 * tn) | 0;
        } else if (init0[i] > 0) { // 밀린 자리: 발그레
          d[o] = 255; d[o + 1] = 130; d[o + 2] = 120; d[o + 3] = 70;
        } else d[o + 3] = 0;
      }
    }
    dctx.putImageData(dirtImg, 0, 0);
    draw();
  }
  // 밀려 나온 때 덩어리(롤): 타월이 지나가며 밀어낸다
  function drawPellets() {
    cx.lineCap = 'round';
    for (var i = 0; i < pellets.length; i++) {
      var p = pellets[i], dx = Math.cos(p.rot) * p.len / 2, dy = Math.sin(p.rot) * p.len / 2;
      cx.globalAlpha = Math.min(1, p.life);
      cx.strokeStyle = 'rgba(50,34,22,.38)'; cx.lineWidth = p.th + 2.5;
      var bx = -Math.sin(p.rot) * p.bend, by = Math.cos(p.rot) * p.bend;
      cx.beginPath(); cx.moveTo(p.x - dx + 1.5, p.y - dy + 2.5); cx.quadraticCurveTo(p.x + bx + 1.5, p.y + by + 2.5, p.x + dx + 1.5, p.y + dy + 2.5); cx.stroke();
      cx.strokeStyle = p.col; cx.lineWidth = p.th;
      cx.beginPath(); cx.moveTo(p.x - dx, p.y - dy); cx.quadraticCurveTo(p.x + bx, p.y + by, p.x + dx, p.y + dy); cx.stroke();
      cx.strokeStyle = 'rgba(200,170,130,.65)'; cx.lineWidth = Math.max(1.5, p.th * 0.26);
      cx.beginPath(); cx.moveTo(p.x - dx * 0.8 - 1, p.y - dy * 0.8 - p.th * 0.2); cx.quadraticCurveTo(p.x + bx - 1, p.y + by - p.th * 0.2, p.x + dx * 0.8 - 1, p.y + dy * 0.8 - p.th * 0.2); cx.stroke();
    }
    cx.globalAlpha = 1;
  }
  function draw() {
    if (isReal()) {
      cx.imageSmoothingEnabled = true;
      cx.imageSmoothingQuality = 'high';
      cx.clearRect(0, 0, RW, RH);
      var im = realImgs[cust.id];
      if (im && im.complete && im.naturalWidth > 0) cx.drawImage(im, 0, 0, RW, RH);
      cx.drawImage(dirtHi, 0, 0, RW, RH);
      drawExtras(cx, SC);
      drawPellets();
    } else {
      cx.imageSmoothingEnabled = false;
      cx.clearRect(0, 0, W, H);
      cx.drawImage(baseCv, 0, 0);
      cx.drawImage(dirtCv, 0, 0);
      drawExtras(cx, 1);
    }
  }

  // ---------- 손님 ----------
  function nextCustomer(first) {
    if (nextTimer) { clearTimeout(nextTimer); nextTimer = 0; }
    cust = first ? D.CUSTOMERS[0] : E.pickCustomer(Math.random);
    custSeed = (Math.random() * 1e6) | 0;
    vary = first ? R.plainVary('none') : R.pickVary(cust, lastKey, Math.random);   // 첫 손님은 기본 일감
    lastKey = R.varyKey(vary);
    history.push({ id: cust.id, pat: vary.pat, patch: vary.patch, tickle: vary.tickle, order: vary.order, key: lastKey });
    if (history.length > 50) history.shift();
    buildCustomer(cust, custSeed);
    done = false;
    $('cust-name').textContent = cust.name;
    $('bubble-text').textContent = '"' + nextLine(cust) + '"';
    setOrder(vary.order);
    cv.classList.remove('enter'); void cv.offsetWidth; cv.classList.add('enter');
    updatePay();
    $('progress-bar').style.width = '0%';
    $('result').hidden = true;
  }
  function nextLine(c) {
    var ls = c.lines && c.lines.length ? c.lines : [c.line], n = lineIdx[c.id] || 0;
    lineIdx[c.id] = n + 1;
    return ls[n % ls.length];
  }
  function updatePay() { $('cust-pay').textContent = E.fmt(E.customerPay(S, cust)) + '원'; }

  // ---------- 문지르기 ----------
  var drawing = false, lastX = 0, lastY = 0, popAcc = 0, popT = 0, popX = 0, popY = 0;
  function brushParams() {
    var F = E.rubFactor(S);
    var k = isReal() ? 0.72 : 1;
    var ks = isReal() ? 0.82 : 1;
    return { s: 0.13 * ks * Math.pow(F, 0.65) * T.rem, r: Math.min(14 * k, 6 * k * Math.pow(F, 0.35)) * T.rad };
  }
  function stamp(x, y, bp) {
    var r = bp.r, x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(W - 1, Math.ceil(x + r)), y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(H - 1, Math.ceil(y + r));
    var removed = 0, r2 = r * r;
    stC = 0; stD = 0; stP = 0;
    for (var yy = y0; yy <= y1; yy++) for (var xx = x0; xx <= x1; xx++) {
      var i = yy * W + xx, t = thick[i];
      var dd = (xx - x) * (xx - x) + (yy - y) * (yy - y);
      if (dd > r2) continue;
      if (patchM[i]) { if (dd <= r2 * 0.2) stP++; continue; }   // 파스는 타월 한가운데로 문질러야 '닿음'(가장자리 스침은 봐줌 — 바로 옆 때도 밀 수 있게)
      if (back[i] && heat[i] < 1.5) heat[i] = Math.min(1.5, heat[i] + 0.2 * (1 - dd / r2 * 0.5));
      if (back[i]) { if (t > 0) stD++; else if (init0[i] > 0) { stC++; if (sore[i] < 1) sore[i] = Math.min(1, sore[i] + 0.04); } }
      if (t <= 0) continue;
      var rem = Math.min(t, bp.s * (1 - dd / r2 * 0.6));
      thick[i] = t - rem; removed += rem;
    }
    return removed;
  }
  function toLogical(ev) {
    var rc = cv.getBoundingClientRect();
    return { x: (ev.clientX - rc.left) / rc.width * W, y: (ev.clientY - rc.top) / rc.height * H, px: ev.clientX - fxRect().left, py: ev.clientY - fxRect().top, sc: rc.width / W };
  }
  function fxRect() { return $('fx').getBoundingClientRect(); }
  function scrubTo(p) {
    if (done) { lastX = p.x; lastY = p.y; return; }
    var bp = brushParams(), dx = p.x - lastX, dy = p.y - lastY, dist = Math.sqrt(dx * dx + dy * dy);
    var tnow = performance.now(), mdt = Math.max(8, tnow - lastMoveT); lastMoveT = tnow;
    if (dist > 0) spd = spd * 0.5 + (dist / mdt * 1000) * 0.5;
    // 12-15 간지럼: 옆구리를 빨리 밀면 움찔하고 잠깐 안 밀린다
    if (tnow < tickleUntil) { lastX = p.x; lastY = p.y; towelTo(p, dx, dy); return; }
    var ci = (Math.floor(p.y) * W + Math.floor(p.x)) | 0;
    if (vary.tickle && dist > 0 && tickM[ci] && spd * p.sc > TICKLE_PX) tickFast += Math.min(mdt, 40); else tickFast = 0;
    if (tickFast >= TICKLE_MS) {
      tickFast = 0; tickleUntil = tnow + TICKLE_LOCK; rd.tickles++; shake = Math.max(shake, 2.4); buzz([10, 20, 10, 20, 10]);
      cv.classList.remove('squirm'); void cv.offsetWidth; cv.classList.add('squirm');
      floatText(p.px, p.py - 30, ['으히히 간지러워요!', '거긴 천천히요~', '크큭, 못 참겠어요!'][rd.tickles % 3], '#ffd0e4', 20);
      lastX = p.x; lastY = p.y; return;
    }
    // 12-15 세로로만 주문: 가로로 밀면 잘 안 밀린다
    if (rd.order === 'vert' && dist > 0.3 && Math.abs(dx) > Math.abs(dy)) {
      bp.s *= R.VERT_K; rd.wrongDir++;
      if (tnow - lastWarn > 1500) { lastWarn = tnow; floatText(p.px, p.py - 30, '세로로요~ ↕', '#fff3b0', 20); }
    }
    var steps = Math.max(1, Math.ceil(dist / (bp.r * 0.5))), removed = 0, painRise = 0, patchHit = 0;
    for (var k = 1; k <= steps; k++) {
      var rr = stamp(lastX + dx * k / steps, lastY + dy * k / steps, bp);
      removed += rr;
      if (stP > 0) patchHit++;
      if (rr <= 0 && stC > 0) { var fc = stC / (stC + stD); if (fc > 0.6) painRise += fc * 0.006; }
    }
    // 12-15 파스·반창고 자리: 닿으면 바로 아픔이 확 찬다
    if (patchHit) {
      painRise += 0.07 * patchHit; rd.patchHits++;
      if (tnow - lastWarn > 1200) { lastWarn = tnow; floatText(p.px, p.py - 30, vary.patch === 'pas' ? '거기 파스 붙였어요!' : '반창고 쓸려요!', '#ffd2c8', 20); }
    }
    lastX = p.x; lastY = p.y;
    towelTo(p, dx, dy);
    streakStep(dx, dy, dist, removed);
    if (isReal() && dist > 0.05) pushPellets(p.x, p.y, dx, dy, bp.r);
    if (painRise > 0) addPain(painRise * T.pain * (rd.order === 'gentle' ? R.GENTLE_PAIN_K : 1));
    if (removed > 0) {
      remain -= removed;
      var potPay = E.customerPay(S, cust) * removed / T0, pay = potPay * T.s1;
      rd.potTotal += potPay;
      E.earn(S, pay); popAcc += pay; popX = p.px; popY = p.py;
      spawnCrumbs(p.px, p.py, Math.min(3, 1 + (removed / 6 | 0)));
      if (isReal()) spawnPellets(p.x, p.y, dx, dy, removed, bp.r);
      renderDirt();
      var frac = Math.max(0, Math.min(1, 1 - remain / T0));
      $('progress-bar').style.width = (frac * 100).toFixed(1) + '%';
      if (remain / T0 <= 0.04) finishCustomer(false);
      else $('finish-btn').hidden = frac < 0.85;
      hideHint();
    }
  }
  // ---------- 12-15 판단 거리: 아픔 / 길게 밀기 ----------
  function addPain(v) {
    if (done) return;
    var t = performance.now();
    rd.pain = Math.min(1.2, rd.pain + v); rd.lastRise = t;
    if (rd.pain >= 0.6 && t - rd.lastOuch > 2200) {
      rd.lastOuch = t; rd.hits++; rd.pain = 0.25;
      shake = Math.max(shake, 1.6); buzz([20, 30, 20]);
      var o = $('ouch'); o.textContent = OUCH_TXT[rd.hits % OUCH_TXT.length]; o.hidden = true; void o.offsetWidth; o.hidden = false;
      setTimeout(function () { if (o.textContent) o.hidden = true; }, 900);
    }
    updateMeters();
  }
  var STREAK_LEN = 48, STREAK_CAP = 3, STREAK_PAY = 0.01;
  function streakStep(dx, dy, dist, removed) {
    var k = rd.stk;
    if (dist < 0.05) return;
    var ux = dx / dist, uy = dy / dist;
    if (k.len > 0 && ux * k.dx + uy * k.dy < 0.2) { k.len = 0; k.zero = 0; }
    if (removed > 0) {
      k.zero = 0;
      if (k.len === 0) { k.dx = ux; k.dy = uy; } else { k.dx = k.dx * 0.8 + ux * 0.2; var m = Math.sqrt(k.dx * k.dx + k.dy * k.dy) || 1; k.dx /= m; k.dy = (k.dy * 0.8 + uy * 0.2) / m; }
      k.len += dist;
      if (k.len >= STREAK_LEN * (k.n + 1) && k.n < STREAK_CAP) {
        k.n++;
        var bonus = E.customerPay(S, cust) * STREAK_PAY;
        E.earn(S, bonus);
        floatText(popX || 100, (popY || 100) - 34, '쭉! +' + E.fmt(bonus), '#b6ff9a', 24);
      }
    } else if (++k.zero > 5) { k.len = 0; k.zero = 0; }
  }
  function streakFactor() { return 1 + Math.min(1.2, rd.stk.len / STREAK_LEN); }

  // ---------- 12-15 손맛: 따라오는 타월 / 밀려 나오는 때 덩어리 ----------
  var tw = { x: 0, y: 0, tx: 0, ty: 0, ang: -0.35, tang: -0.35, on: false, a: 0, wob: 0 };
  var eq = null; // 타월 바꿈 연출 {t, tier}
  function towelTo(p, dx, dy) {
    tw.tx = p.px; tw.ty = p.py;
    if (!tw.on) { tw.on = true; tw.x = p.px; tw.y = p.py; }
    if (dx * dx + dy * dy > 0.04) { var a = Math.atan2(dy, dx); if (Math.cos(a) < 0) a += Math.PI; if (a > Math.PI) a -= 2 * Math.PI; tw.tang = a; }
  }
  function toScreen(cxp, cyp) {
    var rc = cv.getBoundingClientRect(), fr = fxRect();
    return { x: rc.left - fr.left + cxp / RW * rc.width, y: rc.top - fr.top + cyp / RH * rc.height };
  }
  function inBack(cxp, cyp) {
    var gx = Math.floor(cxp / SC), gy = Math.floor(cyp / SC);
    return gx >= 0 && gy >= 0 && gx < W && gy < H && back[gy * W + gx] === 1;
  }
  function spawnPellets(lx, ly, dx, dy, removed, r) {
    var tier = towelTier(), pp = PEL[tier];
    var n = Math.floor(removed / dScale * 0.3 * pp.n * T.pelN + Math.random());
    if (n > 3) n = 3;
    if (n <= 0) return;
    var d = Math.sqrt(dx * dx + dy * dy) || 1, ux = dx / d, uy = dy / d;
    for (var k = 0; k < n; k++) {
      var side = (Math.random() - 0.5) * 2 * r * 0.8;
      var px = (lx - ux * r * 0.5 - uy * side) * SC, py = (ly - uy * r * 0.5 + ux * side) * SC;
      if (!inBack(px, py)) continue;
      var sz = 0.75 + Math.random() * 0.5, g = 96 + (Math.random() * 40 | 0);
      pellets.push({ x: px, y: py, rot: Math.atan2(uy, ux) + Math.PI / 2 + (Math.random() - 0.5) * 0.9, len: pp.len * sz * T.pelSize * streakFactor(), th: pp.th * (0.8 + Math.random() * 0.4) * T.pelSize, life: 1, bend: (Math.random() - 0.5) * pp.len * 0.9, col: 'rgb(' + (g + 30) + ',' + (g + 12) + ',' + (g - 6) + ')' });
    }
    while (pellets.length > 48) pellets.shift();
    var t = performance.now();
    if (t - lastBuzz > 70) { lastBuzz = t; if (T.buzz > 0) buzz(Math.max(1, Math.round((5 + tier * 2) * T.buzz))); }
    shake = Math.max(shake, 1);
  }
  function pushPellets(lx, ly, dx, dy, r) {
    var gx = lx * SC, gy = ly * SC, rr2 = Math.pow(r * SC * 1.5, 2);
    for (var i = pellets.length - 1; i >= 0; i--) {
      var p = pellets[i], ex = p.x - gx, ey = p.y - gy;
      if (ex * ex + ey * ey > rr2) continue;
      p.x += dx * SC * 0.8; p.y += dy * SC * 0.8;
      p.rot += (Math.random() - 0.5) * 0.25;
      if (!inBack(p.x, p.y)) {
        var s = toScreen(p.x, p.y);
        for (var k = 0; k < 3; k++) crumbs.push({ x: s.x, y: s.y, vx: (Math.random() - 0.5) * 120, vy: -40 - Math.random() * 60, t: 0, s: 3 + (Math.random() * 3 | 0) });
        pellets.splice(i, 1);
      }
    }
  }
  function rrect(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r); c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h); c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
  }
  // 타월 그림: 단계마다 색·크기·결·장식이 다르다
  function towelHalfW(tier) { return 16 + tier * 3.5; }
  function drawTowelSprite(c, x, y, ang, tier, scale, alpha, tm) {
    var hw = towelHalfW(tier), L = hw * (tier >= 3 ? 2.3 : 2.0), col = TOWEL_COL[tier];
    c.save(); c.translate(x, y); c.rotate(ang); c.scale(scale, scale); c.globalAlpha = alpha;
    if (tier === 5) { c.shadowColor = 'rgba(130,230,255,.9)'; c.shadowBlur = 16; }
    c.fillStyle = 'rgba(0,0,0,.20)'; rrect(c, -L / 2 + 2, -hw + 5, L, hw * 2, hw * 0.4); c.fill();
    c.shadowBlur = 0;
    var g = c.createLinearGradient(0, -hw, 0, hw); g.addColorStop(0, col.a); g.addColorStop(1, col.b);
    c.fillStyle = g; rrect(c, -L / 2, -hw, L, hw * 2, hw * 0.4); c.fill();
    c.save(); rrect(c, -L / 2, -hw, L, hw * 2, hw * 0.4); c.clip();
    c.strokeStyle = col.rib; c.lineWidth = tier === 0 ? 1 : 1.6;
    var step = tier === 0 ? 9 : tier <= 2 ? 5 : 4;
    if (tier > 0) for (var u = -L; u < L; u += step) { c.beginPath(); c.moveTo(u, -hw); c.lineTo(u + hw, hw); c.stroke(); }
    if (tier >= 3) { // 금박 반짝이는 띠
      var sx = ((tm * 90) % (L * 2.2)) - L * 1.1;
      var sg = c.createLinearGradient(sx - 12, 0, sx + 12, 0); sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, 'rgba(255,255,255,.75)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = sg; c.fillRect(sx - 12, -hw, 24, hw * 2);
    }
    if (tier >= 4) { c.fillStyle = 'rgba(255,215,120,.9)'; c.fillRect(-L / 2, -hw * 0.18, L, hw * 0.36); }
    c.restore();
    c.fillStyle = tier === 0 ? '#ffffff' : 'rgba(255,255,255,.88)'; rrect(c, -L / 2 - 1, -hw * 0.9, hw * 0.55, hw * 1.8, hw * 0.2); c.fill();   // 손목 밴드
    c.lineWidth = tier >= 4 ? 3 : 2; c.strokeStyle = tier >= 4 ? '#ffd86a' : 'rgba(60,40,30,.55)'; rrect(c, -L / 2, -hw, L, hw * 2, hw * 0.4); c.stroke();
    if (tier === 5) { c.fillStyle = '#fff'; c.globalAlpha = alpha * (0.6 + 0.4 * Math.sin(tm * 8)); drawStar(c, L * 0.18, -hw * 0.2, 6); drawStar(c, -L * 0.05, hw * 0.35, 4); }
    c.restore();
  }
  function drawStar(c, x, y, r) {
    c.beginPath(); c.moveTo(x, y - r); c.quadraticCurveTo(x, y, x + r, y); c.quadraticCurveTo(x, y, x, y + r);
    c.quadraticCurveTo(x, y, x - r, y); c.quadraticCurveTo(x, y, x, y - r); c.closePath(); c.fill();
  }
  function equipFlash(tier) {
    eq = { t: 0, tier: tier };
    buzz([12, 30, 20]);
    var chip = $('towel-chip'); if (chip) { chip.classList.remove('flash'); void chip.offsetWidth; chip.classList.add('flash'); }
  }
  function refreshTowelChip() {
    var tier = towelTier(), col = TOWEL_COL[tier], chip = $('towel-chip');
    if (!chip || chip.getAttribute('data-tier') === String(tier)) return;
    $('towel-name').textContent = TOWEL_NAMES[tier];
    var sw = $('towel-sw'); sw.style.background = 'linear-gradient(135deg,' + col.a + ',' + col.b + ')';
    sw.style.width = (18 + tier * 3) + 'px';
    chip.setAttribute('data-tier', tier);
  }

  function finishCustomer(early) {
    done = true;
    var left = Math.max(0, remain / T0), cleanFrac = 1 - left;
    if (!early) {   // 100% 밀림(자동 정산): 남은 자투리 값도 쳐 준다. 일찍 끝내기는 남은 때만큼 못 받는다.
      var lp = E.customerPay(S, cust) * left;
      rd.potTotal += lp;
      var le = lp * T.s1; E.earn(S, le); popAcc += le;
    }
    for (var i = 0; i < thick.length; i++) thick[i] = 0;
    remain = 0;
    settle(cleanFrac, !!early);
    // 쌓인 때 덩어리는 한꺼번에 튀어 날아간다
    pellets.forEach(function (p) {
      var s = toScreen(p.x, p.y);
      for (var k = 0; k < 2; k++) crumbs.push({ x: s.x, y: s.y, vx: (Math.random() - 0.5) * 200, vy: -80 - Math.random() * 120, t: 0, s: 3 + (Math.random() * 4 | 0) });
    });
    pellets.length = 0; shake = 1.8;
    buzz([16, 28, 26]);
    $('progress').classList.remove('bump'); void $('progress').offsetWidth; $('progress').classList.add('bump');
    renderDirt();
    $('progress-bar').style.width = '100%';
    S.customers += 1;
    $('cust-count').textContent = '손님 ' + S.customers + '명';
    floatText(popX || 100, (popY || 100) - 20, '개운하다!', '#fff', 22);
    if (isReal()) {
      var rc = cv.getBoundingClientRect(), fr = fxRect();
      var cxp = rc.left - fr.left + rc.width * 0.5, cyp = rc.top - fr.top + rc.height * 0.40;
      for (var k = 0; k < 14; k++) {
        sparkles.push({ x: cxp + (Math.random() - 0.5) * rc.width * 0.4, y: cyp + (Math.random() - 0.5) * rc.height * 0.28, vx: (Math.random() - 0.5) * 40, vy: -20 - Math.random() * 35, t: 0, life: 0.65 + Math.random() * 0.3, s: 6 + Math.random() * 6, gold: k % 2 === 0 });
      }
    }
    flushPop();
    save();
    nextTimer = setTimeout(function () { nextTimer = 0; nextCustomer(); }, nextDelay);
  }
  // 별점 정산: 깨끗함·빠르기·안 아픔 → 별 1~3 → 배율. 밀면서 이미 T.s1 배만큼 받았으니 모자란 만큼만 더 준다.
  function settle(cleanFrac, early) {
    var ev = R.evaluate({ clean: cleanFrac, elapsed: rd.elapsed, limit: rd.limit, good: rd.good, hits: rd.hits, order: rd.order }, { s1: T.s1, s2: T.s2, s3: T.s3 });
    // 손 속도 표본: 급한 손님(일부러 서두름)·간지럼 손님(일부러 늦춤)·덜 밀고 끝낸 판·1.5초도 안 된 판은 빼고 잰다
    if (rd.order !== 'rush' && !vary.tickle && cleanFrac >= 0.9 && rd.elapsed >= 1.5) S.hand = R.handAdd(S.hand, rd.elapsed / rd.base);
    var pot = rd.potTotal, tip = pot * ev.tipFrac, eff = Math.max(ev.mult, T.s1);
    var bonus = pot * (eff - T.s1) + tip;
    E.earn(S, bonus);
    lastSettle = { stars: ev.stars, mult: ev.mult, lines: ev.lines, pot: pot, tip: tip, bonus: bonus, total: pot * eff + tip, order: rd.order, early: early, clean: cleanFrac, elapsed: rd.elapsed, limit: rd.limit, hits: rd.hits, streaks: rd.stk.n, tickles: rd.tickles, wrongDir: rd.wrongDir, patchHits: rd.patchHits };
    var WORD = ['아쉬워요', '보통', '좋아요'], st = '';
    for (var k = 1; k <= 3; k++) st += '<span class="' + (k <= ev.stars ? 'on' : 'off') + '">★</span>';
    var rs = $('result');
    rs.innerHTML = '<div class="st">' + st + '</div>' +
      '<div class="ln"><span>깨끗함 (' + Math.round(cleanFrac * 100) + '%)</span><b class="g' + ev.lines.clean + '">' + WORD[ev.lines.clean] + '</b></div>' +
      '<div class="ln"><span>빠르기 (' + rd.elapsed.toFixed(1) + '/' + rd.limit.toFixed(0) + '초)</span><b class="g' + ev.lines.speed + '">' + WORD[ev.lines.speed] + '</b></div>' +
      '<div class="ln"><span>안 아픔 (아야 ' + rd.hits + '번)</span><b class="g' + ev.lines.pain + '">' + WORD[ev.lines.pain] + '</b></div>' +
      '<div class="pay">받은 돈 ×' + ev.mult + (tip > 0 ? ' · 팁 +' + E.fmt(tip) + '원' : '') + (ev.stars === 3 ? ' · 별3 보너스' : '') + '</div>';
    rs.hidden = false;
    $('finish-btn').hidden = true; $('ouch').hidden = true;
  }
  function hideHint() { $('hint').classList.add('gone'); }

  $('finish-btn').addEventListener('click', function () {
    if (!done && 1 - remain / T0 >= 0.85) finishCustomer(true);
  });
  cv.addEventListener('pointerdown', function (ev) {
    ev.preventDefault();
    try { cv.setPointerCapture(ev.pointerId); } catch (e) { /* 합성 이벤트 등 */ }
    drawing = true; spd = 0; lastMoveT = performance.now(); if (rd && !done) rd.started = true; var p = toLogical(ev); lastX = p.x; lastY = p.y; tw.on = false; scrubTo(p); towelTo(p, 0, 0);
  });
  cv.addEventListener('pointermove', function (ev) {
    if (!drawing) return; ev.preventDefault(); scrubTo(toLogical(ev));
  });
  function endDraw() { drawing = false; tw.on = false; if (rd) { rd.stk.len = 0; rd.stk.zero = 0; } flushPop(); }
  cv.addEventListener('pointerup', endDraw);
  cv.addEventListener('pointercancel', endDraw);
  cv.addEventListener('lostpointercapture', endDraw);

  // ---------- 효과(숫자 튐, 때 부스러기, 완료 반짝임) ----------
  var fx = $('fx'), fctx = fx.getContext('2d'), floats = [], crumbs = [], sparkles = [], fxT = 0;
  function sizeFx() {
    sizeCanvasWrap();
    var r = fx.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    fx.width = Math.max(1, Math.round(r.width * dpr)); fx.height = Math.max(1, Math.round(r.height * dpr));
    fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function floatText(x, y, txt, color, size) { floats.push({ x: x, y: y, t: 0, txt: txt, color: color || '#fff', size: size || 18 }); if (floats.length > 30) floats.shift(); }
  function spawnCrumbs(x, y, n) {
    for (var i = 0; i < n; i++) crumbs.push({ x: x + (Math.random() - 0.5) * 14, y: y, vx: (Math.random() - 0.5) * 90, vy: -30 - Math.random() * 60, t: 0, s: 2 + (Math.random() * 3 | 0) });
    if (crumbs.length > 160) crumbs.splice(0, crumbs.length - 160);
  }
  function flushPop() { if (popAcc >= 1) { floatText(popX, popY - 14, '+' + E.fmt(popAcc), '#ffe36a', 20); } popAcc = 0; popT = 0; }
  function drawStar4(x, y, r) {
    fctx.beginPath();
    fctx.moveTo(x, y - r);
    fctx.quadraticCurveTo(x, y, x + r, y);
    fctx.quadraticCurveTo(x, y, x, y + r);
    fctx.quadraticCurveTo(x, y, x - r, y);
    fctx.quadraticCurveTo(x, y, x, y - r);
    fctx.closePath();
    fctx.fill();
  }
  function stepFx(dt) {
    fctx.clearRect(0, 0, fx.width, fx.height);
    var i, f, c, sp;
    for (i = crumbs.length - 1; i >= 0; i--) {
      c = crumbs[i]; c.t += dt; c.vy += 260 * dt; c.x += c.vx * dt; c.y += c.vy * dt;
      if (c.t > 0.9) { crumbs.splice(i, 1); continue; }
      fctx.globalAlpha = Math.max(0, 1 - c.t / 0.9); fctx.fillStyle = '#6b4a30'; fctx.fillRect(c.x, c.y, c.s, c.s);
    }
    for (i = sparkles.length - 1; i >= 0; i--) {
      sp = sparkles[i]; sp.t += dt; sp.x += sp.vx * dt; sp.y += sp.vy * dt;
      if (sp.t > sp.life) { sparkles.splice(i, 1); continue; }
      var p = sp.t / sp.life, sc = Math.sin(p * Math.PI);
      fctx.globalAlpha = sc * 0.95;
      fctx.fillStyle = sp.gold ? '#fff1a6' : '#ffffff';
      drawStar4(sp.x, sp.y, sp.s * (0.5 + 0.7 * sc));
    }
    fctx.globalAlpha = 1;
    fctx.textAlign = 'center'; fctx.lineJoin = 'round';
    for (i = floats.length - 1; i >= 0; i--) {
      f = floats[i]; f.t += dt;
      if (f.t > 0.9) { floats.splice(i, 1); continue; }
      fctx.globalAlpha = Math.max(0, 1 - f.t / 0.9);
      fctx.font = '800 ' + f.size + 'px sans-serif';
      fctx.lineWidth = 4; fctx.strokeStyle = '#5a3a10'; fctx.strokeText(f.txt, f.x, f.y - f.t * 50);
      fctx.fillStyle = f.color; fctx.fillText(f.txt, f.x, f.y - f.t * 50);
    }
    fctx.globalAlpha = 1;
    // 손가락을 따라오는 타월(살짝 늦게 따라오고 문지르는 방향으로 기운다)
    fxT += dt;
    var tier = towelTier();
    tw.a += ((tw.on ? 1 : 0) - tw.a) * Math.min(1, dt * (tw.on ? 18 : 9));
    if (tw.a > 0.02) {
      var k = Math.min(1, dt * 20);
      tw.x += (tw.tx - tw.x) * k; tw.y += (tw.ty - tw.y) * k;
      var da = tw.tang - tw.ang; tw.ang += da * Math.min(1, dt * 12);
      var wob = tw.on && drawing ? Math.sin(fxT * 38) * 0.07 : 0;
      drawTowelSprite(fctx, tw.x + 6, tw.y + 8, tw.ang + wob, tier, 1, tw.a, fxT);
    }
    // 타월을 바꾼 순간: 새 타월이 화면 가운데서 커졌다 줄어든다
    if (eq) {
      eq.t += dt;
      var p = eq.t / 1.3;
      if (p >= 1) eq = null;
      else {
        var sc = p < 0.25 ? 0.4 + p / 0.25 * 1.9 : 2.3 - Math.min(1, (p - 0.25) / 0.2) * 0.3, al = p > 0.8 ? (1 - p) / 0.2 : 1;
        var w = fx.width / (window.devicePixelRatio || 1), h = fx.height / (window.devicePixelRatio || 1);
        // 업그레이드 창이 열려 있으면 창 위로 보이는 무대 부분 가운데에 띄운다
        var vis = h;
        if (!$('sheet').hidden) vis = Math.max(120, $('sheet').getBoundingClientRect().top - fxRect().top);
        var fy = vis * 0.42;
        if (vis < h) sc = Math.min(sc, 1.5);
        fctx.globalAlpha = al * 0.35; fctx.fillStyle = '#fff'; fctx.fillRect(0, 0, w, h); fctx.globalAlpha = 1;
        drawTowelSprite(fctx, w / 2, fy, -0.3 + Math.sin(eq.t * 6) * 0.08, eq.tier, sc, al, fxT);
        fctx.globalAlpha = al; fctx.font = '800 20px sans-serif'; fctx.textAlign = 'center'; fctx.lineWidth = 5; fctx.strokeStyle = '#3b2a10';
        var ty = fy + Math.min(78, vis * 0.36); fctx.strokeText(TOWEL_NAMES[eq.tier] + ' 장착!', w / 2, ty); fctx.fillStyle = '#fff3b0'; fctx.fillText(TOWEL_NAMES[eq.tier] + ' 장착!', w / 2, ty);
        fctx.globalAlpha = 1;
      }
    }
    // 화면 흔들림(문지를 때 아주 살짝)
    var wrap = $('canvas-wrap');
    if (shake > 0.02) {
      var amp = shake * (1.2 + tier * 0.4) * T.shake;
      wrap.style.transform = 'translate(' + ((Math.random() - 0.5) * 2 * amp).toFixed(2) + 'px,' + ((Math.random() - 0.5) * 2 * amp).toFixed(2) + 'px)';
      shake *= Math.pow(0.001, dt);
    } else if (wrap.style.transform) wrap.style.transform = '';
  }

  // ---------- 헤더 ----------
  function refreshHeader() {
    $('money-val').textContent = E.fmt(S.money);
    var p = E.passiveRate(S);
    $('rate').textContent = '초당 +' + E.fmt(p) + '원 (자동)';
    $('fame-val').textContent = S.fame + ' · x' + (1 + D.FAME_BONUS * S.fame).toFixed(1);
    $('cust-count').textContent = '손님 ' + S.customers + '명';
    $('tabs').querySelector('[data-tab="reb"]').classList.toggle('alert', E.canRebirth(S));
    refreshTowelChip();
  }

  // ---------- 패널 ----------
  var curTab = null;
  function openTab(name) {
    if (curTab === name) { closeSheet(); return; }
    curTab = name; $('sheet').hidden = false; rebSure = false; rebMsg = '';
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === name); });
    $('sheet-title').textContent = { up: '업그레이드 (20종)', reb: '환생', save: '저장 · 옮기기' }[name];
    renderSheet(true);
  }
  function closeSheet() {
    curTab = null; $('sheet').hidden = true;
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) { b.classList.remove('on'); });
  }
  function renderSheet(full) {
    if (!curTab) return;
    var body = $('sheet-body');
    if (curTab === 'up') renderUpgrades(body, full);
    else if (curTab === 'reb') renderRebirth(body);
    else if (curTab === 'save' && full) renderSave(body);
  }
  // 화면은 0.1초마다 새로 고친다. 값이 바뀐 것만 건드려야 누르고 있는 단추가 사라지거나 흔들리지 않는다.
  function setText(el, s) { if (el.textContent !== s) el.textContent = s; }
  function renderUpgrades(body, full) {
    if (full || !body.firstChild) {
      body.innerHTML = '';
      D.UPGRADES.forEach(function (u) {
        var row = document.createElement('div'); row.className = 'row'; row.id = 'row-' + u.id;
        row.innerHTML = '<div class="info"><div class="nm"></div><div class="ds"></div></div><button class="buy" data-id="' + u.id + '"></button>';
        body.appendChild(row);
      });
    }
    D.UPGRADES.forEach(function (u) {
      var row = $('row-' + u.id), lv = E.level(S, u.id), mx = lv >= u.max;
      var nm = row.querySelector('.nm');
      if (nm.getAttribute('data-lv') !== String(lv)) { nm.setAttribute('data-lv', lv); nm.innerHTML = u.name + '<em>' + lv + '/' + u.max + '</em>'; }
      setText(row.querySelector('.ds'), u.desc);
      var b = row.querySelector('button'), txt, cls = 'buy', off = true;
      if (mx) { txt = '완료'; cls = 'buy max'; }
      else if (E.locked(S, u.id)) txt = '앞 단계 먼저';
      else { txt = E.fmt(E.nextCost(S, u.id)) + '원'; off = S.money < E.nextCost(S, u.id); }
      setText(b, txt);
      if (b.className !== cls) b.className = cls;
      if (b.disabled !== off) b.disabled = off;
    });
  }
  function renderRebirth(body) {
    var g = E.rebirthGain(S), ok = g >= 1;
    if (!body.querySelector('#reb-go')) {   // 틀은 탭을 열 때 한 번만 만든다
      body.innerHTML = '<div class="p">처음부터 다시 시작하는 대신 <b>명성</b>을 얻습니다. 명성 1점마다 모든 수입이 영구히 +' + (D.FAME_BONUS * 100) + '% 늘어납니다. 돈과 업그레이드는 사라집니다.</div>' +
        '<table class="t"><tr><td>이번 판 누적 수입</td><td id="reb-run"></td></tr>' +
        '<tr><td>환생 가능선</td><td id="reb-need"></td></tr>' +
        '<tr><td>지금 환생하면 얻는 명성</td><td id="reb-gain"></td></tr>' +
        '<tr><td>현재 명성 / 수입 배수</td><td id="reb-fame"></td></tr>' +
        '<tr><td>환생 횟수</td><td id="reb-cnt"></td></tr></table>' +
        '<button class="big" id="reb-go"></button><div class="msg" id="reb-msg"></div>';
    }
    setText($('reb-run'), E.fmt(S.runEarned) + '원');
    setText($('reb-need'), E.fmt(D.REBIRTH_MIN) + '원');
    setText($('reb-gain'), '+' + g);
    setText($('reb-fame'), S.fame + ' / x' + (1 + D.FAME_BONUS * S.fame).toFixed(1));
    setText($('reb-cnt'), S.rebirths + '회');
    if (!ok) rebSure = false;
    var b = $('reb-go');
    if (b.disabled !== !ok) b.disabled = !ok;
    setText(b, !ok ? '아직 환생할 수 없어요' : rebSure ? '정말 처음부터 다시? 한 번 더 누르면 환생' : '환생하기 (명성 +' + g + ')');
    setText($('reb-msg'), rebMsg);
  }
  var rebSure = false, rebMsg = '';
  function renderSave(body) {
    body.innerHTML = '<div class="p">폰을 바꿀 때: 아래 코드를 복사해서 새 폰에 붙여넣으세요. 서버에는 아무것도 올라가지 않습니다.</div>' +
      '<textarea id="code-out" readonly></textarea>' +
      '<button class="mid" id="code-copy">코드 복사</button><button class="mid" id="code-refresh">새로고침</button>' +
      '<div class="p" style="margin-top:10px">다른 폰에서 받은 코드 붙여넣기</div>' +
      '<textarea id="code-in" placeholder="BT1.… 코드를 여기에 붙여넣기"></textarea>' +
      '<button class="mid" id="code-load">불러오기</button><div class="msg" id="save-msg"></div>';
    $('code-out').value = E.encodeSave(S);
  }
  function msg(id, txt, err) { var m = $(id); if (m) { m.textContent = txt; m.className = 'msg' + (err ? ' err' : ''); } }

  $('sheet-body').addEventListener('click', function (ev) {
    var t = ev.target;
    if (t.classList && t.classList.contains('buy') && t.getAttribute('data-id')) {
      var bid = t.getAttribute('data-id');
      if (E.buy(S, bid)) {
        if (cust) updatePay(); refreshHeader(); renderSheet(false); save();
        if (E.byId[bid].kind === 'towel') { refreshTowelChip(); equipFlash(E.byId[bid].tier); }
      }
    } else if (t.id === 'reb-go') {
      if (!rebSure) { rebSure = true; renderSheet(true); return; }
      var g = E.rebirth(S, now());
      rebSure = false; rebMsg = '환생 완료! 명성 +' + g + ' (수입 영구 상승)';
      save(); nextCustomer(); refreshHeader(); renderSheet(true);
    } else if (t.id === 'code-copy') {
      var ta = $('code-out'); ta.value = E.encodeSave(S); ta.select();
      var okc = false;
      try { okc = document.execCommand('copy'); } catch (e) { okc = false; }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ta.value).then(function () { msg('save-msg', '복사했어요!'); }, function () { msg('save-msg', okc ? '복사했어요!' : '길게 눌러 직접 복사해 주세요', !okc); });
      else msg('save-msg', okc ? '복사했어요!' : '길게 눌러 직접 복사해 주세요', !okc);
    } else if (t.id === 'code-refresh') {
      $('code-out').value = E.encodeSave(S);
    } else if (t.id === 'code-load') {
      var o = E.decodeSave($('code-in').value);
      if (!o) { msg('save-msg', '코드가 올바르지 않아요. 처음부터 끝까지 그대로 붙여넣어 주세요.', true); return; }
      S = o; S.lastSeen = now(); save(); nextCustomer(); refreshHeader(); renderSave($('sheet-body'));
      msg('save-msg', '불러왔어요! (명성 ' + S.fame + ', 손님 ' + S.customers + '명)');
    }
  });
  $('tabs').addEventListener('click', function (ev) { var n = ev.target.getAttribute && ev.target.getAttribute('data-tab'); if (n) openTab(n); });
  $('sheet-close').addEventListener('click', closeSheet);

  // ---------- 오프라인 보상 ----------
  function showOffline(r) {
    $('modal-title').textContent = '자리를 비운 사이';
    $('modal-text').innerHTML = E.fmtTime(r.sec) + ' 동안 세신사들이 일해서<br><b>' + E.fmt(r.gain) + '원</b>을 벌었어요.' + (r.capped ? '<br>(최대 8시간까지만 쌓여요)' : '');
    $('modal').hidden = false;
  }
  $('modal-ok').addEventListener('click', function () { $('modal').hidden = true; });
  function checkOffline() {
    var r = E.applyOffline(S, now());
    if (r.gain > 0) { showOffline(r); offlineInfo = r; }
    save(); refreshHeader(); renderSheet(false);
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) save(); else checkOffline();
  });
  window.addEventListener('pagehide', save);

  // ---------- 루프 ----------
  var lastPerf = performance.now(), saveAcc = 0, hdrAcc = 0;
  function frame(tm) {
    var dt = Math.min(0.5, (tm - lastPerf) / 1000); lastPerf = tm;
    if (!document.hidden) {
      E.tick(S, dt);
      S.lastSeen = now();
      if (rd && !done) {
        if (rd.started) rd.elapsed += dt;
        if (rd.pain > 0 && performance.now() - rd.lastRise > 150) rd.pain = Math.max(0, rd.pain - dt * (drawing ? 0.06 : 0.25));
        updateMeters();
      }
      popT += dt; if (drawing && popT > 0.14 && popAcc >= 1) { floatText(popX, popY - 14, '+' + E.fmt(popAcc), '#ffe36a', 20); popAcc = 0; popT = 0; }
      hdrAcc += dt; if (hdrAcc > 0.1) { hdrAcc = 0; refreshHeader(); if (curTab === 'up') renderUpgrades($('sheet-body'), false); if (curTab === 'reb') renderRebirth($('sheet-body')); }
      saveAcc += dt; if (saveAcc > 5) { saveAcc = 0; save(); }
      stepFx(dt);
    }
    requestAnimationFrame(frame);
  }
  window.addEventListener('resize', sizeFx);

  // ---------- 시작 ----------
  var r0 = E.applyOffline(S, now());
  sizeFx(); nextCustomer(true); refreshHeader();
  if (r0.gain > 0) showOffline(r0);
  save();
  requestAnimationFrame(frame);
  if (TUNE_ON) { var ts = document.createElement('script'); ts.src = 'js/tune.js'; document.body.appendChild(ts); }

  // 시험용 손잡이(게임 규칙은 바꾸지 않음)
  window.__bath = {
    get state() { return S; }, E: E, D: D,
    setCustomer: function (id, order, vz) {
      if (nextTimer) { clearTimeout(nextTimer); nextTimer = 0; }
      vary = R.plainVary(order || 'none');
      if (vz) Object.keys(vz).forEach(function (k) { vary[k] = vz[k]; });
      vary.order = order || vary.order || 'none';
      done = false; cust = D.CUSTOMERS.filter(function (c) { return c.id === id; })[0]; buildCustomer(cust, 5); setOrder(vary.order); $('progress-bar').style.width = '0%'; $('cust-name').textContent = cust.name; $('bubble-text').textContent = '"' + cust.line + '"'; updatePay(); },
    save: save, checkOffline: checkOffline, stats: function () { return { remain: remain, T0: T0, done: done, cust: cust && cust.id }; },
    debugSet: function (patch) { Object.keys(patch).forEach(function (k) { S[k] = patch[k]; }); refreshHeader(); renderSheet(false); },
    dirtLeft: function () { var o = []; for (var i = 0; i < thick.length; i++) if (thick[i] > 0) o.push([i % W, (i / W) | 0, thick[i]]); return o; },
    tune: T, tuneDef: TUNE_DEF, tuneOn: TUNE_ON, tuneKey: TUNE_KEY,
    setNextDelay: function (ms) { nextDelay = ms; },
    next: function () { nextCustomer(); }, vary: function () { return vary; }, history: function () { return history.slice(); },
    patchRect: function () { return patchRect; }, tickCells: function () { var o = []; for (var i = 0; i < tickM.length; i++) if (tickM[i]) o.push([i % W, (i / W) | 0]); return o; },
    redraw: renderDirt, round: function () { return rd; }, lastSettle: function () { return lastSettle; },
    addTime: function (sec) { rd.elapsed += sec; updateMeters(); }, tickleSafe: function () { return TICKLE_PX * 0.8; },
    testClear: function (x0, y0, x1, y1) { for (var yy = y0; yy < y1; yy++) for (var xx = x0; xx < x1; xx++) { var i = yy * W + xx; if (thick[i] > 0) { remain -= thick[i]; thick[i] = 0; } } renderDirt(); }, brush: brushParams, refresh: function () { refreshHeader(); renderSheet(true); }
  };
})();
