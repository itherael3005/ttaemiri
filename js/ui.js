/* 화면: 도트 손님 그리기, 문지르기, 패널, 저장 */
(function () {
  'use strict';
  var D = window.BathData, E = window.BathEngine;
  var W = 120, H = 150, CX = 60, RW = 600, RH = 750;
  var SAVE_KEY = 'bathtub_save_v1';
  var $ = function (id) { return document.getElementById(id); };
  var custImg = new Image();
  custImg.onload = function () { if (isReal()) draw(); };
  custImg.src = 'img/cust_office.webp';
  var bgPreload = new Image();
  bgPreload.src = 'img/bath_bg.webp';
  function isReal() { return !!(cust && cust.id === 'office'); }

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

  function buildRealBackMask() {
    // 성인 남성(cust_office.webp, 4:5)의 어깨~허리(수건 위) 등 영역 마스크 + 경계 부드러운 감쇠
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
      var yFade = Math.min(1, (y - 36) / 3, (80 - y) / 3);
      for (var x = Math.round(CX - half); x <= Math.round(CX + half); x++) {
        if (x < 0 || x >= W) continue;
        var dx = Math.abs(x - CX);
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
    for (i = 0; i < back.length; i++) { back[i] = 0; edgeFade[i] = 0; }
    var real = c.id === 'office';
    $('stage').classList.toggle('real', real);
    if (real) {
      if (cv.width !== RW || cv.height !== RH) { cv.width = RW; cv.height = RH; }
      sizeCanvasWrap();
      buildRealBackMask();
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
    var dens = c.density, tot = 0;
    for (i = 0; i < thick.length; i++) { thick[i] = 0; init0[i] = 0; }
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      if (!back[y * W + x]) continue;
      var n = vnoise(x / 9, y / 9, seed) * 0.65 + vnoise(x / 4, y / 4, seed + 7) * 0.35;
      var v = (dens + 0.15 - n) * 2.4 + (hash(x, y, seed + 3) - 0.5) * 0.25;
      v = Math.max(0, Math.min(1, v));
      if (v < 0.12) v = 0;
      v *= c.dirtF;
      thick[y * W + x] = v; init0[y * W + x] = v; tot += v;
    }
    T0 = Math.max(1, tot); remain = T0;
    renderDirt();
  }

  function renderDirt() {
    var d = dirtImg.data, real = isReal();
    for (var i = 0; i < thick.length; i++) {
      var t = thick[i], o = i * 4;
      if (real) {
        var fade = edgeFade[i];
        if (t > 0 && fade > 0) {
          var tn = Math.min(1, t / 0.9);
          var scrubbed = init0[i] > 0 ? Math.max(0, 1 - t / init0[i]) : 0;
          // 지저분하지 않은 은은한 세신 각질/얼룩 톤 + 문지른 경계 하얀 비누거품 기운
          // 팀장 12-14: 피부색과 비슷해 옅게 보여서 회갈색으로 진하게
          var r = 122 - 34 * tn + 110 * scrubbed * tn;
          var g = 100 - 30 * tn + 130 * scrubbed * tn;
          var b = 82 - 26 * tn + 150 * scrubbed * tn;
          var a = (84 + 112 * tn + 30 * scrubbed * tn) * fade;
          d[o] = r | 0; d[o + 1] = g | 0; d[o + 2] = b | 0; d[o + 3] = Math.min(235, a) | 0;
        } else if (init0[i] > 0 && fade > 0) {
          // 밀린 자리: 보송하고 혈색 도는 깨끗한 피부 톤
          d[o] = 255; d[o + 1] = 175; d[o + 2] = 160; d[o + 3] = (30 * fade) | 0;
        } else d[o + 3] = 0;
      } else {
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
  function draw() {
    if (isReal()) {
      cx.imageSmoothingEnabled = true;
      cx.imageSmoothingQuality = 'high';
      cx.clearRect(0, 0, RW, RH);
      if (custImg.complete && custImg.naturalWidth > 0) cx.drawImage(custImg, 0, 0, RW, RH);
      cx.drawImage(dirtCv, 0, 0, RW, RH);
    } else {
      cx.imageSmoothingEnabled = false;
      cx.clearRect(0, 0, W, H);
      cx.drawImage(baseCv, 0, 0);
      cx.drawImage(dirtCv, 0, 0);
    }
  }

  // ---------- 손님 ----------
  function nextCustomer(first) {
    cust = first ? D.CUSTOMERS[0] : E.pickCustomer(Math.random);
    custSeed = (Math.random() * 1e6) | 0;
    buildCustomer(cust, custSeed);
    done = false;
    $('cust-name').textContent = cust.name;
    $('bubble').textContent = '"' + cust.line + '"';
    cv.classList.remove('enter'); void cv.offsetWidth; cv.classList.add('enter');
    updatePay();
    $('progress-bar').style.width = '0%';
  }
  function updatePay() { $('cust-pay').textContent = E.fmt(E.customerPay(S, cust)) + '원'; }

  // ---------- 문지르기 ----------
  var drawing = false, lastX = 0, lastY = 0, popAcc = 0, popT = 0, popX = 0, popY = 0;
  function brushParams() {
    var F = E.rubFactor(S);
    return { s: 0.13 * Math.pow(F, 0.65), r: Math.min(14, 6 * Math.pow(F, 0.35)) };
  }
  function stamp(x, y, bp) {
    var r = bp.r, x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(W - 1, Math.ceil(x + r)), y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(H - 1, Math.ceil(y + r));
    var removed = 0, r2 = r * r;
    for (var yy = y0; yy <= y1; yy++) for (var xx = x0; xx <= x1; xx++) {
      var i = yy * W + xx, t = thick[i];
      if (t <= 0) continue;
      var dd = (xx - x) * (xx - x) + (yy - y) * (yy - y);
      if (dd > r2) continue;
      var rem = Math.min(t, bp.s * (1 - dd / r2 * 0.6));
      thick[i] = t - rem; removed += rem;
    }
    return removed;
  }
  function toLogical(ev) {
    var rc = cv.getBoundingClientRect();
    return { x: (ev.clientX - rc.left) / rc.width * W, y: (ev.clientY - rc.top) / rc.height * H, px: ev.clientX - fxRect().left, py: ev.clientY - fxRect().top };
  }
  function fxRect() { return $('fx').getBoundingClientRect(); }
  function scrubTo(p) {
    if (done) { lastX = p.x; lastY = p.y; return; }
    var bp = brushParams(), dx = p.x - lastX, dy = p.y - lastY, dist = Math.sqrt(dx * dx + dy * dy);
    var steps = Math.max(1, Math.ceil(dist / (bp.r * 0.5))), removed = 0;
    for (var k = 1; k <= steps; k++) removed += stamp(lastX + dx * k / steps, lastY + dy * k / steps, bp);
    lastX = p.x; lastY = p.y;
    if (removed > 0) {
      remain -= removed;
      var pay = E.customerPay(S, cust) * removed / T0;
      E.earn(S, pay); popAcc += pay; popX = p.px; popY = p.py;
      spawnCrumbs(p.px, p.py, Math.min(3, 1 + (removed / 6 | 0)));
      renderDirt();
      var frac = Math.max(0, Math.min(1, 1 - remain / T0));
      $('progress-bar').style.width = (frac * 100).toFixed(1) + '%';
      if (remain / T0 <= 0.04) finishCustomer();
      hideHint();
    }
  }
  function finishCustomer() {
    done = true;
    // 남은 때 값 정산
    var left = Math.max(0, remain / T0);
    var pay = E.customerPay(S, cust) * left;
    E.earn(S, pay); popAcc += pay;
    for (var i = 0; i < thick.length; i++) thick[i] = 0;
    remain = 0;
    renderDirt();
    $('progress-bar').style.width = '100%';
    S.customers += 1;
    $('cust-count').textContent = '손님 ' + S.customers + '명';
    floatText(popX || 100, (popY || 100) - 20, '개운하다!', '#fff', 22);
    if (isReal()) {
      var rc = cv.getBoundingClientRect(), fr = fxRect();
      var cxp = rc.left - fr.left + rc.width * 0.5, cyp = rc.top - fr.top + rc.height * 0.40;
      for (var k = 0; k < 14; k++) {
        bubbles.push({ x: cxp + (Math.random() - 0.5) * rc.width * 0.42, y: cyp + (Math.random() - 0.5) * rc.height * 0.3, vx: (Math.random() - 0.5) * 70, vy: -35 - Math.random() * 65, t: 0, life: 0.75 + Math.random() * 0.35, r: 4 + Math.random() * 6 });
        sparkles.push({ x: cxp + (Math.random() - 0.5) * rc.width * 0.4, y: cyp + (Math.random() - 0.5) * rc.height * 0.28, vx: (Math.random() - 0.5) * 40, vy: -20 - Math.random() * 35, t: 0, life: 0.65 + Math.random() * 0.3, s: 6 + Math.random() * 6, gold: k % 2 === 0 });
      }
    }
    flushPop();
    save();
    setTimeout(function () { nextCustomer(); }, 650);
  }
  function hideHint() { $('hint').classList.add('gone'); }

  cv.addEventListener('pointerdown', function (ev) {
    ev.preventDefault();
    try { cv.setPointerCapture(ev.pointerId); } catch (e) { /* 합성 이벤트 등 */ }
    drawing = true; var p = toLogical(ev); lastX = p.x; lastY = p.y; scrubTo(p);
  });
  cv.addEventListener('pointermove', function (ev) {
    if (!drawing) return; ev.preventDefault(); scrubTo(toLogical(ev));
  });
  function endDraw() { drawing = false; flushPop(); }
  cv.addEventListener('pointerup', endDraw);
  cv.addEventListener('pointercancel', endDraw);
  cv.addEventListener('lostpointercapture', endDraw);

  // ---------- 효과(숫자 튐, 때 부스러기 / 거품·반짝임) ----------
  var fx = $('fx'), fctx = fx.getContext('2d'), floats = [], crumbs = [], bubbles = [], sparkles = [];
  function sizeFx() {
    sizeCanvasWrap();
    var r = fx.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    fx.width = Math.max(1, Math.round(r.width * dpr)); fx.height = Math.max(1, Math.round(r.height * dpr));
    fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function floatText(x, y, txt, color, size) { floats.push({ x: x, y: y, t: 0, txt: txt, color: color || '#fff', size: size || 18 }); if (floats.length > 30) floats.shift(); }
  function spawnCrumbs(x, y, n) {
    if (isReal()) {
      var cnt = Math.max(2, n + 1);
      for (var i = 0; i < cnt; i++) {
        bubbles.push({ x: x + (Math.random() - 0.5) * 30, y: y + (Math.random() - 0.5) * 20, vx: (Math.random() - 0.5) * 60, vy: -24 - Math.random() * 52, t: 0, life: 0.6 + Math.random() * 0.35, r: 4 + Math.random() * 6 });
        if (Math.random() < 0.7) {
          sparkles.push({ x: x + (Math.random() - 0.5) * 34, y: y + (Math.random() - 0.5) * 24, vx: (Math.random() - 0.5) * 28, vy: -14 - Math.random() * 26, t: 0, life: 0.5 + Math.random() * 0.25, s: 4.5 + Math.random() * 5.5, gold: Math.random() < 0.45 });
        }
      }
      if (bubbles.length > 140) bubbles.splice(0, bubbles.length - 140);
      if (sparkles.length > 90) sparkles.splice(0, sparkles.length - 90);
      return;
    }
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
    var i, f, c, b, sp;
    for (i = crumbs.length - 1; i >= 0; i--) {
      c = crumbs[i]; c.t += dt; c.vy += 260 * dt; c.x += c.vx * dt; c.y += c.vy * dt;
      if (c.t > 0.9) { crumbs.splice(i, 1); continue; }
      fctx.globalAlpha = Math.max(0, 1 - c.t / 0.9); fctx.fillStyle = '#6b4a30'; fctx.fillRect(c.x, c.y, c.s, c.s);
    }
    for (i = bubbles.length - 1; i >= 0; i--) {
      b = bubbles[i]; b.t += dt; b.x += b.vx * dt + Math.sin(b.t * 9 + i) * 14 * dt; b.y += b.vy * dt; b.vy -= 18 * dt;
      if (b.t > b.life) { bubbles.splice(i, 1); continue; }
      var a = Math.max(0, 1 - b.t / b.life), rad = b.r * (0.85 + 0.35 * (b.t / b.life));
      fctx.globalAlpha = a * 0.85;
      fctx.fillStyle = 'rgba(240, 250, 255, 0.72)';
      fctx.beginPath(); fctx.arc(b.x, b.y, rad, 0, Math.PI * 2); fctx.fill();
      fctx.lineWidth = 1.2; fctx.strokeStyle = 'rgba(255, 255, 255, 0.95)'; fctx.stroke();
      fctx.fillStyle = '#ffffff';
      fctx.beginPath(); fctx.arc(b.x - rad * 0.32, b.y - rad * 0.32, Math.max(1, rad * 0.24), 0, Math.PI * 2); fctx.fill();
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
  }

  // ---------- 헤더 ----------
  function refreshHeader() {
    $('money-val').textContent = E.fmt(S.money);
    var p = E.passiveRate(S);
    $('rate').textContent = '초당 +' + E.fmt(p) + '원 (자동)';
    $('fame-val').textContent = S.fame + ' · x' + (1 + D.FAME_BONUS * S.fame).toFixed(1);
    $('cust-count').textContent = '손님 ' + S.customers + '명';
    $('tabs').querySelector('[data-tab="reb"]').classList.toggle('alert', E.canRebirth(S));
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
      row.querySelector('.nm').innerHTML = u.name + '<em>' + lv + '/' + u.max + '</em>';
      row.querySelector('.ds').textContent = u.desc;
      var b = row.querySelector('button');
      if (mx) { b.textContent = '완료'; b.className = 'buy max'; b.disabled = true; }
      else if (E.locked(S, u.id)) { b.textContent = '앞 단계 먼저'; b.className = 'buy'; b.disabled = true; }
      else { b.textContent = E.fmt(E.nextCost(S, u.id)) + '원'; b.className = 'buy'; b.disabled = S.money < E.nextCost(S, u.id); }
    });
  }
  function renderRebirth(body) {
    var g = E.rebirthGain(S), ok = g >= 1;
    var h = '<div class="p">처음부터 다시 시작하는 대신 <b>명성</b>을 얻습니다. 명성 1점마다 모든 수입이 영구히 +' + (D.FAME_BONUS * 100) + '% 늘어납니다. 돈과 업그레이드는 사라집니다.</div>';
    h += '<table class="t"><tr><td>이번 판 누적 수입</td><td>' + E.fmt(S.runEarned) + '원</td></tr>' +
      '<tr><td>환생 가능선</td><td>' + E.fmt(D.REBIRTH_MIN) + '원</td></tr>' +
      '<tr><td>지금 환생하면 얻는 명성</td><td>+' + g + '</td></tr>' +
      '<tr><td>현재 명성 / 수입 배수</td><td>' + S.fame + ' / x' + (1 + D.FAME_BONUS * S.fame).toFixed(1) + '</td></tr>' +
      '<tr><td>환생 횟수</td><td>' + S.rebirths + '회</td></tr></table>';
    if (!ok) rebSure = false;
    h += '<button class="big" id="reb-go"' + (ok ? '' : ' disabled') + '>' + (!ok ? '아직 환생할 수 없어요' : rebSure ? '정말 처음부터 다시? 한 번 더 누르면 환생' : '환생하기 (명성 +' + g + ')') + '</button>';
    h += '<div class="msg" id="reb-msg">' + rebMsg + '</div>';
    body.innerHTML = h;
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
      if (E.buy(S, t.getAttribute('data-id'))) { if (cust) updatePay(); refreshHeader(); renderSheet(false); save(); }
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

  // 시험용 손잡이(게임 규칙은 바꾸지 않음)
  window.__bath = {
    get state() { return S; }, E: E, D: D,
    setCustomer: function (id) { cust = D.CUSTOMERS.filter(function (c) { return c.id === id; })[0]; buildCustomer(cust, 5); $('cust-name').textContent = cust.name; $('bubble').textContent = '"' + cust.line + '"'; updatePay(); },
    save: save, checkOffline: checkOffline, stats: function () { return { remain: remain, T0: T0, done: done, cust: cust && cust.id }; },
    debugSet: function (patch) { Object.keys(patch).forEach(function (k) { S[k] = patch[k]; }); refreshHeader(); renderSheet(false); },
    dirtLeft: function () { var o = []; for (var i = 0; i < thick.length; i++) if (thick[i] > 0) o.push([i % W, (i / W) | 0, thick[i]]); return o; },
    brush: brushParams, refresh: function () { refreshHeader(); renderSheet(true); }
  };
})();
