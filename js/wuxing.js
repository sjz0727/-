/* wuxing.js — 五行穿衣核心：日期 → 干支 → 五行 → 五色五等级
 * 纯前端、无依赖、离线可用；同时作为后续「子午流注 / 灵龟八法」共用的干支历内核。
 * 干支算法经 2026-08-03（己酉·土日）多源老黄历核验一致。 */
(function () {
  'use strict';

  var GAN = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
  var ZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
  // 天干五行：甲乙木、丙丁火、戊己土、庚辛金、壬癸水
  var GAN_WX = ['木', '木', '火', '火', '土', '土', '金', '金', '水', '水'];
  // 地支五行（正五行，五行穿衣取此）：子亥水、寅卯木、巳午火、申酉金、辰未戌丑土
  var ZHI_WX = ['水', '土', '木', '木', '土', '火', '火', '土', '金', '金', '土', '水'];
  var WX = ['木', '火', '土', '金', '水'];

  /* 五行对应色系（五色）：每行为 [主色, 辅色, 点缀色] 与俗称 */
  var COLORS = {
    '木': { label: '青绿色系', names: ['青', '绿', '翠绿'], hex: ['#2f8f5b', '#5aa86f', '#1f7a52'] },
    '火': { label: '红紫色系', names: ['红', '紫', '粉'], hex: ['#c0392b', '#e05545', '#8e44ad'] },
    '土': { label: '黄棕色系', names: ['黄', '棕', '米'], hex: ['#d9a441', '#b8860b', '#8b6f47'] },
    '金': { label: '白金色系', names: ['白', '银', '金'], hex: ['#f4f1ea', '#d4af37', '#e8e2d4'] },
    '水': { label: '黑蓝色系', names: ['黑', '蓝', '藏青'], hex: ['#2c3e50', '#2980b9', '#1b2838'] }
  };

  /* 五行穿衣取「日支五行」为"我"（民俗通行规则，详见 365zyg/黄历88/time163 等多家核验一致）。
   * 生克以日支五行为我：我生=(i+1)%5、同我=i、我克=(i+2)%5、克我=(i+3)%5、生我=(i+4)%5。
   * 五档（大吉→忌）：大吉=我生(贵人色)、次吉=同我(合作色)、平=克我(招财色)、慎用=生我(消耗色)、忌=我克(不利色)。 */
  var REL = {
    shengBy: { wxOf: function (i) { return WX[(i + 1) % 5]; }, title: '我生·贵人色', desc: '被当日五行所生，易招贵人、得扶助，诸事顺遂、人缘增旺，最宜作主调大面积穿着。' },
    same:    { wxOf: function (i) { return WX[i]; },           title: '同我·合作色', desc: '与当日五行相同，幸运眷顾、行事顺遂，利合作谈判与商务沟通，宜作搭配或主色。' },
    beKe:    { wxOf: function (i) { return WX[(i + 3) % 5]; }, title: '克我·招财色', desc: '克当日五行，需多付努力但奋斗可进财，利于求财，可作辅助色。' },
    sheng:   { wxOf: function (i) { return WX[(i + 4) % 5]; }, title: '生我·消耗色', desc: '生当日五行，万事较累、精力消耗大，仅宜内心强大者少量尝试，避免大面积。' },
    ke:      { wxOf: function (i) { return WX[(i + 2) % 5]; }, title: '我克·不利色', desc: '被当日五行所克，阻碍多、事倍功半，尽量避免大面积穿着，仅可作极少量配饰。' }
  };
  /* 五档（由吉到凶）：大吉 / 次吉 / 平 / 慎用 / 忌 */
  var GRADES = [
    { badge: '大吉', cls: 'lv-best' },
    { badge: '次吉', cls: 'lv-good' },
    { badge: '平',   cls: 'lv-flat' },
    { badge: '慎用', cls: 'lv-caution' },
    { badge: '忌',   cls: 'lv-avoid' }
  ];
  /* 固定流派：五行穿衣「日支为尊·我生为吉」（用户校订 2026-08-05）。
   * 大吉=我生 > 次吉=同我 > 平=克我 > 慎用=生我 > 忌=我克。
   * 白(金)大吉仅在日支为土(辰戌丑未)时出现，故白大吉严格每 3 天一次（白XX白XX白XX）。 */
  var ORDER = ['shengBy', 'same', 'beKe', 'sheng', 'ke'];

  /* 儒略日（JDN）计算：Gregorian → JDN */
  function jdn(y, m, d) {
    var a = Math.floor((14 - m) / 12);
    var yy = y + 4800 - a;
    var mm = m + 12 * a - 3;
    return d + Math.floor((153 * mm + 2) / 5) + 365 * yy +
      Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
  }

  /* 干支锚点：2000-01-07 为甲子日（JDN 2451551）。60 天一循环。 */
  var ANCHOR = 2451551;

  /* 给定公历日期，返回 {gan, zhi, ganzhi, wx} */
  function ganzhiOf(y, m, d) {
    var n = (jdn(y, m, d) - ANCHOR) % 60;
    if (n < 0) n += 60;
    var g = n % 10, z = n % 12;
    return { gan: GAN[g], zhi: ZHI[z], ganzhi: GAN[g] + ZHI[z], wx: GAN_WX[g], zhiWx: ZHI_WX[z] };
  }

  /* 由日干五行推导五色五等级（固定「财星为尊」顺序）。
   * 档位（大吉/次吉/平/忌）由排序位置决定，与具体关系解耦。 */
  function buildRecommend(wx) {
    var i = WX.indexOf(wx);
    return ORDER.map(function (key, idx) {
      var r = REL[key];
      var w = r.wxOf(i);
      return { badge: GRADES[idx].badge, gradeCls: GRADES[idx].cls, wx: w, color: COLORS[w] };
    });
  }

  /* 年干支（用于页面展示上下文，与五行穿衣主逻辑无关） */
  function yearGanzhi(y) {
    var g = (y - 4) % 10; if (g < 0) g += 10;
    var z = (y - 4) % 12; if (z < 0) z += 12;
    return GAN[g] + ZHI[z];
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* 相对亮度（用于色块文字取黑/白以保可读） */
  function lum(hex) {
    var r = parseInt(hex.slice(1, 3), 16) / 255,
        g = parseInt(hex.slice(3, 5), 16) / 255,
        b = parseInt(hex.slice(5, 7), 16) / 255;
    var f = function (c) { return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }
  /* 选与背景对比更高的文字色（黑 #222 / 白 #fff），保证小字清晰可读 */
  function bestText(hex) {
    var L = lum(hex);
    var cw = 1.05 / (L + 0.05);   // 与白色对比
    var cb = (L + 0.05) / 0.05;   // 与黑色对比
    return cw >= cb ? '#fff' : '#222';
  }

  function isToday(y, m, d) {
    var t = new Date();
    return t.getFullYear() === y && (t.getMonth() + 1) === m && t.getDate() === d;
  }

  function render(y, m, d) {
    var el = document.getElementById('wx-result');
    if (!el) return;
    var gd = ganzhiOf(y, m, d);
    var rec = buildRecommend(gd.zhiWx);
    var week = '日一二三四五六'[new Date(y, m - 1, d).getDay()];
    var yg = yearGanzhi(y);

    var html = '<div class="wx-day">';
    html += '<div class="wx-ganzhi">' + gd.ganzhi + '日</div>';
    html += '<div class="wx-meta">' + y + '年' + m + '月' + d + '日 · 星期' + week +
      ' · ' + yg + '年 · 日支五行 <b class="wx-wx">' + gd.zhiWx + '</b></div>';
    html += '</div>';

    html += '<div class="wx-levels">';
    rec.forEach(function (r) {
      html += '<div class="wx-level ' + r.gradeCls + '">';
      html += '<div class="wx-level-head"><span class="wx-badge">' + r.badge + '</span>' +
        '<span class="wx-cname">' + r.color.label + '</span></div>';
      html += '<div class="wx-swatches">';
      r.color.hex.forEach(function (hx, k) {
        html += '<span class="wx-swatch" style="background:' + hx + ';color:' + bestText(hx) + '" title="' + r.color.names[k] + '">' + r.color.names[k] + '</span>';
      });
      html += '</div>';
      html += '</div>';
    });
    html += '</div>';

    var best = rec[0].color, good = rec[1].color, avoid = rec[4].color;
    html += '<div class="wx-tip">💡 今日日支五行属<b>' + gd.zhiWx + '</b>：以 <b>' + best.label + '</b>（' +
      best.names.join('、') + '）为主调大面积穿着，<b>' + good.label + '</b> 作搭配增旺；<b>' +
      avoid.label + '</b>（' + avoid.names.join('、') + '）为本日不利色，尽量避免大面积穿着。</div>';

    el.innerHTML = html;

    /* 「回到今天」按钮：已是今天则显示「今天」并置灰，否则提示可一键回到今天 */
    var tb = document.getElementById('wx-today');
    if (tb) {
      if (isToday(y, m, d)) { tb.textContent = '📍 今天'; tb.classList.add('is-today'); }
      else { tb.textContent = '📍 回到今天'; tb.classList.remove('is-today'); }
    }
  }

  function step(delta) {
    var dateEl = document.getElementById('wx-date');
    if (!dateEl || !dateEl.value) return;
    var p = dateEl.value.split('-');
    var dt = new Date(+p[0], +p[1] - 1, +p[2]);
    dt.setDate(dt.getDate() + delta);
    var yy = dt.getFullYear(), mm = dt.getMonth() + 1, dd = dt.getDate();
    dateEl.value = yy + '-' + pad(mm) + '-' + pad(dd);
    render(yy, mm, dd);
  }

  function init() {
    var dateEl = document.getElementById('wx-date');
    if (!dateEl) return;
    var t = new Date();
    var y = t.getFullYear(), m = t.getMonth() + 1, d = t.getDate();
    dateEl.value = y + '-' + pad(m) + '-' + pad(d);
    render(y, m, d);
    dateEl.addEventListener('change', function () {
      if (!dateEl.value) return;
      var p = dateEl.value.split('-');
      render(+p[0], +p[1], +p[2]);
    });
    var todayBtn = document.getElementById('wx-today');
    if (todayBtn) todayBtn.addEventListener('click', function () {
      dateEl.value = y + '-' + pad(m) + '-' + pad(d);
      render(y, m, d);
    });
    var prev = document.getElementById('wx-prev');
    if (prev) prev.addEventListener('click', function () { step(-1); });
    var next = document.getElementById('wx-next');
    if (next) next.addEventListener('click', function () { step(1); });
  }

  window.WuXing = { init: init, ganzhiOf: ganzhiOf, buildRecommend: buildRecommend };
})();
