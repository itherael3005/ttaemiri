/* 숨은 조절판: 주소에 ?tune=1 이 있을 때만 ui.js 가 불러온다. 값은 이 폰(localStorage)에만 남는다. */
(function () {
  'use strict';
  var B = window.__bath, T = B.tune, DEF = B.tuneDef, KEY = B.tuneKey;
  var ROWS = [
    ['dirt', '때 얼룩 진하기', 0, 2.5, 0.05],
    ['heat', '민 자리 붉은 기', 0, 3, 0.05],
    ['rad', '타월 밀리는 폭', 0.4, 2.5, 0.05],
    ['pelSize', '때 덩어리 크기', 0.3, 2.5, 0.05],
    ['pelN', '때 덩어리 개수', 0, 4, 0.1],
    ['shake', '화면 흔들림', 0, 4, 0.1],
    ['buzz', '진동 길이', 0, 6, 0.1],
    ['rem', '한 번에 지워지는 양', 0.2, 4, 0.05],
    ['time', '시간 여유(다음 손님부터)', 0.3, 3, 0.05],
    ['pain', '아픔 차는 속도', 0, 4, 0.1],
    ['s1', '별1 배율', 0.3, 1.2, 0.05],
    ['s2', '별2 배율', 0.5, 1.5, 0.05],
    ['s3', '별3 배율', 1, 2.5, 0.05]
  ];
  var css = document.createElement('style');
  css.textContent =
    '#tn-btn{position:fixed;left:6px;bottom:6px;z-index:50;height:40px;min-width:56px;padding:0 12px;border:2px solid #3b5f7a;border-radius:20px;background:#fff;color:#3b5f7a;font:700 14px sans-serif;opacity:.92}' +
    '#tn-box{position:fixed;left:0;right:0;bottom:0;z-index:49;max-width:480px;margin:0 auto;max-height:36vh;overflow-y:auto;background:#fffcf0;border-top:2px solid #3b5f7a;padding:6px 8px 8px;font:13px sans-serif;color:#2b2118;user-select:text;-webkit-user-select:text}' +
    '#tn-box[hidden]{display:none}#tn-btn[hidden]{display:none}' +
    '#tn-box .r{display:flex;align-items:center;gap:6px;min-height:40px}' +
    '#tn-box .r label{flex:0 0 128px;font-weight:700}' +
    '#tn-box .r input{flex:1;min-width:0;height:40px;margin:0}' +
    '#tn-box .r b{flex:0 0 38px;text-align:right}' +
    '#tn-box .bar{display:flex;gap:6px;margin:4px 0}' +
    '#tn-box button{height:40px;flex:1;border:2px solid #3b5f7a;border-radius:10px;background:#fff;color:#3b5f7a;font:700 14px sans-serif}' +
    '#tn-box textarea{width:100%;height:56px;font:12px monospace;user-select:text;-webkit-user-select:text}' +
    '#tn-msg{min-height:16px;color:#7a4a00}';
  document.head.appendChild(css);

  var btn = document.createElement('button'); btn.id = 'tn-btn'; btn.textContent = '조율';
  var box = document.createElement('div'); box.id = 'tn-box'; box.hidden = true;
  var bar = '<div class="bar"><button id="tn-copy">값 복사</button><button id="tn-reset">처음 값으로</button><button id="tn-fold">접기</button></div>';
  var rows = '';
  ROWS.forEach(function (r) {
    rows += '<div class="r"><label for="tn-' + r[0] + '">' + r[1] + '</label><input type="range" id="tn-' + r[0] + '" min="' + r[2] + '" max="' + r[3] + '" step="' + r[4] + '" data-k="' + r[0] + '"><b id="tv-' + r[0] + '"></b></div>';
  });
  box.innerHTML = bar + '<textarea id="tn-out" readonly></textarea><div id="tn-msg"></div>' + rows;
  document.body.appendChild(box); document.body.appendChild(btn);

  function json() { var o = {}; ROWS.forEach(function (r) { o[r[0]] = Math.round(T[r[0]] * 100) / 100; }); return JSON.stringify(o); }
  function sync() {
    ROWS.forEach(function (r) { document.getElementById('tn-' + r[0]).value = T[r[0]]; document.getElementById('tv-' + r[0]).textContent = (Math.round(T[r[0]] * 100) / 100); });
    document.getElementById('tn-out').value = json();
  }
  function persist() { try { localStorage.setItem(KEY, json()); } catch (e) { /* 저장 불가 */ } sync(); B.redraw(); }
  function say(t) { document.getElementById('tn-msg').textContent = t; }

  function toggle() { box.hidden = !box.hidden; btn.hidden = !box.hidden; }
  btn.addEventListener('click', toggle);
  box.addEventListener('input', function (ev) {
    var k = ev.target.getAttribute && ev.target.getAttribute('data-k'); if (!k) return;
    T[k] = parseFloat(ev.target.value); persist();
  });
  box.addEventListener('click', function (ev) {
    if (ev.target.id === 'tn-fold') toggle();
    else if (ev.target.id === 'tn-reset') { Object.keys(DEF).forEach(function (k) { T[k] = DEF[k]; }); persist(); say('처음 값으로 돌렸어요'); }
    else if (ev.target.id === 'tn-copy') {
      var ta = document.getElementById('tn-out'); ta.value = json(); ta.focus(); ta.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ta.value).then(function () { say('복사했어요'); }, function () { say(ok ? '복사했어요' : '아래 글 칸을 길게 눌러 직접 복사해 주세요'); });
      else say(ok ? '복사했어요' : '아래 글 칸을 길게 눌러 직접 복사해 주세요');
    }
  });
  sync();
})();
