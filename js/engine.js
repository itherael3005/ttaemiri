/* 순수 계산 (화면 없음). node 와 브라우저 둘 다에서 돈다. */
(function (root) {
  'use strict';
  var D = (typeof module !== 'undefined' && module.exports) ? require('./data.js') : root.BathData;
  var byId = {};
  D.UPGRADES.forEach(function (u) { byId[u.id] = u; });

  function newState(now) {
    var lv = {};
    D.UPGRADES.forEach(function (u) { lv[u.id] = 0; });
    return { v: 1, money: 0, runEarned: 0, totalEarned: 0, lv: lv, fame: 0, rebirths: 0, customers: 0, lastSeen: now || 0, runStart: now || 0 };
  }
  function level(s, id) { return s.lv[id] || 0; }

  function towelTiers(s) {
    var n = 0;
    for (var i = 1; i <= 5; i++) if (level(s, 't' + i) > 0) n = i;
    return n;
  }
  function fameMult(s) { return 1 + D.FAME_BONUS * s.fame; }
  // 문지르기 속도 배수(손맛 크기와 시간 모델)
  function rubFactor(s) { return Math.pow(1.5, towelTiers(s)) * (1 + 0.2 * level(s, 'soap')); }
  // 손님 요금 배수
  function payMult(s) {
    return Math.pow(1.3, towelTiers(s)) * Math.pow(1.4, level(s, 'price')) * Math.pow(1.25, level(s, 'coupon')) *
      Math.pow(1.5, level(s, 'sign')) * fameMult(s);
  }
  // 자동 수입(원/초). 온라인일 때 그대로, 오프라인은 효율을 곱한다.
  function passiveRate(s) {
    var sum = D.BASE_PASSIVE;
    D.UPGRADES.forEach(function (u) { if (u.kind === 'auto') sum += level(s, u.id) * u.inc; });
    return sum * Math.pow(1.25, level(s, 'boiler')) * Math.pow(1.5, level(s, 'sign')) * fameMult(s);
  }
  function offlineEff(s) { return Math.min(1, D.OFFLINE_BASE_EFF + 0.1 * level(s, 'ledger')); }
  function cost(id, lv) { var u = byId[id]; return Math.ceil(u.base * Math.pow(u.growth, lv)); }
  function nextCost(s, id) { return cost(id, level(s, id)); }
  function isMax(s, id) { return level(s, id) >= byId[id].max; }
  function locked(s, id) { var u = byId[id]; return u.kind === 'towel' && u.tier > 1 && level(s, 't' + (u.tier - 1)) === 0; }
  function canBuy(s, id) { return !isMax(s, id) && !locked(s, id) && s.money >= nextCost(s, id); }
  function buy(s, id) {
    if (!canBuy(s, id)) return false;
    s.money -= nextCost(s, id);
    s.lv[id] += 1;
    return true;
  }
  function earn(s, amt) { s.money += amt; s.runEarned += amt; s.totalEarned += amt; }
  function tick(s, dt) { earn(s, passiveRate(s) * dt); }
  function offlineGain(s, elapsedSec) {
    if (!(elapsedSec > 5)) return { sec: 0, gain: 0, capped: false };
    var sec = Math.min(elapsedSec, D.OFFLINE_CAP_SEC);
    return { sec: sec, gain: passiveRate(s) * offlineEff(s) * sec, capped: elapsedSec > D.OFFLINE_CAP_SEC };
  }
  function applyOffline(s, now) {
    var r = offlineGain(s, Math.max(0, (now - s.lastSeen) / 1000));
    if (r.gain > 0) earn(s, r.gain);
    s.lastSeen = now;
    return r;
  }

  function rebirthGain(s) {
    if (s.runEarned < D.REBIRTH_MIN) return 0;
    return Math.floor(Math.sqrt(s.runEarned / D.REBIRTH_MIN));
  }
  function canRebirth(s) { return rebirthGain(s) >= 1; }
  function rebirth(s, now) {
    var g = rebirthGain(s);
    if (g < 1) return 0;
    var keep = { fame: s.fame + g, rebirths: s.rebirths + 1, totalEarned: s.totalEarned, customers: s.customers };
    var n = newState(now);
    n.fame = keep.fame; n.rebirths = keep.rebirths; n.totalEarned = keep.totalEarned; n.customers = keep.customers;
    if (s.hand) n.hand = s.hand;   // 손 속도(사람에 딸린 값)는 환생해도 남는다
    Object.keys(s).forEach(function (k) { delete s[k]; });
    Object.keys(n).forEach(function (k) { s[k] = n[k]; });
    return g;
  }

  // ---- 손님 ----
  function pickCustomer(rnd) {
    var tot = 0, i;
    for (i = 0; i < D.CUSTOMERS.length; i++) tot += D.CUSTOMERS[i].w;
    var r = rnd() * tot;
    for (i = 0; i < D.CUSTOMERS.length; i++) { r -= D.CUSTOMERS[i].w; if (r <= 0) return D.CUSTOMERS[i]; }
    return D.CUSTOMERS[0];
  }
  function customerPay(s, c) { return c.pay * payMult(s); }
  // 열심히 문지르는 사람 모델: 한 손님에 걸리는 시간(초)
  function manualSeconds(s, c) {
    return Math.max(D.MANUAL.minSec, D.MANUAL.baseSec * c.dirtF / rubFactor(s)) + D.MANUAL.switchSec;
  }
  function manualRate(s) { // 원/초
    var pay = 0, t = 0;
    D.CUSTOMERS.forEach(function (c) { pay += c.w * customerPay(s, c); t += c.w * manualSeconds(s, c); });
    return pay / t;
  }

  // ---- 저장 코드 ----
  function checksum(str) { var h = 7; for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 1000003; return h.toString(36); }
  function b64enc(str) {
    if (typeof Buffer !== 'undefined') return Buffer.from(str, 'utf8').toString('base64');
    return btoa(unescape(encodeURIComponent(str)));
  }
  function b64dec(str) {
    if (typeof Buffer !== 'undefined') return Buffer.from(str, 'base64').toString('utf8');
    return decodeURIComponent(escape(atob(str)));
  }
  function encodeSave(s) { var j = JSON.stringify(s); return 'BT1.' + b64enc(j) + '.' + checksum(j); }
  function decodeSave(code) {
    try {
      var p = String(code).trim().split('.');
      if (p.length !== 3 || p[0] !== 'BT1') return null;
      var j = b64dec(p[1]);
      if (checksum(j) !== p[2]) return null;
      var o = JSON.parse(j);
      if (!o || o.v !== 1 || typeof o.money !== 'number' || !o.lv) return null;
      var base = newState(o.lastSeen);
      Object.keys(base).forEach(function (k) { if (o[k] === undefined) o[k] = base[k]; });
      Object.keys(base.lv).forEach(function (k) { if (o.lv[k] === undefined) o.lv[k] = 0; });
      return o;
    } catch (e) { return null; }
  }

  // ---- 한국식 큰 숫자 ----
  var UNITS = [[1e20, '해'], [1e16, '경'], [1e12, '조'], [1e8, '억'], [1e4, '만']];
  function fmt(n) {
    if (!isFinite(n)) return '∞';
    n = Math.floor(n);
    if (n < 10000) return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    for (var i = 0; i < UNITS.length; i++) {
      if (n >= UNITS[i][0]) {
        var v = n / UNITS[i][0];
        var big = v >= 10000 ? Math.floor(v) : v;
        if (v >= 10000) return String(big).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + UNITS[i][1];
        var txt = v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2);
        if (txt.indexOf('.') >= 0) txt = txt.replace(/\.?0+$/, '');
        return txt + UNITS[i][1];
      }
    }
    return String(n);
  }
  function fmtTime(sec) {
    sec = Math.round(sec);
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), r = sec % 60;
    if (h > 0) return h + '시간 ' + m + '분';
    if (m > 0) return m + '분 ' + r + '초';
    return r + '초';
  }

  var api = {
    newState: newState, level: level, towelTiers: towelTiers, rubFactor: rubFactor, payMult: payMult, passiveRate: passiveRate,
    offlineEff: offlineEff, cost: cost, nextCost: nextCost, isMax: isMax, locked: locked, canBuy: canBuy, buy: buy, earn: earn,
    tick: tick, offlineGain: offlineGain, applyOffline: applyOffline, rebirthGain: rebirthGain, canRebirth: canRebirth, rebirth: rebirth,
    pickCustomer: pickCustomer, customerPay: customerPay, manualSeconds: manualSeconds, manualRate: manualRate,
    encodeSave: encodeSave, decodeSave: decodeSave, fmt: fmt, fmtTime: fmtTime, byId: byId
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BathEngine = api;
})(typeof window !== 'undefined' ? window : this);
