/* lingui.js — 灵龟八法（奇经纳卦法）核心：日干支 + 时辰 → 八脉交会穴开穴
 * 纯前端、无依赖、离线可用；复用 wuxing.js 的干支历内核（window.WuXing.ganzhiOf）。
 * 算法经徐凤《针灸大全》「八法歌 / 八法逐日干支歌 / 八法临时干支歌」核验。
 *
 * 关键：日支与時支使用「两套不同」的代数表（逐日干支歌 vs 临时干支歌），
 *       且阳日(甲丙戊庚壬)除9、阴日(乙丁己辛癸)除6，整除时阳取9、阴取6。
 * 经典例题复核：甲子日戊辰时→列缺(9)、乙丑日壬午时→足临泣(4)、甲子日甲子时→内关(8)，均吻合。
 */
(function () {
  'use strict';

  var GAN = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
  var ZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  /* 时辰地支（子=23-1…） */
  function zhiIdxFromHour(h) { return Math.floor((h + 1) / 2) % 12; }
  function zhiRange(z) { var s = (z * 2 - 1 + 24) % 24; return [s, (s + 2) % 24]; }
  /* 日上起时（五鼠遁）：日干 index → 子时天干 index */
  var ZI_GAN = { 0: 0, 1: 2, 2: 4, 3: 6, 4: 8, 5: 0, 6: 2, 7: 4, 8: 6, 9: 8 };

  /* —— 干支代数（两套表，切勿混用） ——
   * 逐日干支歌：甲己辰戌丑未十，乙庚申酉九为期，丁壬寅卯八成数，戊癸巳午七相宜，丙辛亥子亦七数
   * 临时干支歌：甲己子午九，乙庚丑未八，丙辛寅申七，丁壬卯酉六，戊癸辰戌五，巳亥四 */
  var DAY_GAN_NUM  = { '甲':10,'己':10, '乙':9,'庚':9, '丙':7,'辛':7, '丁':8,'壬':8, '戊':7,'癸':7 };
  var DAY_ZHI_NUM  = { '辰':10,'戌':10,'丑':10,'未':10, '申':9,'酉':9, '寅':8,'卯':8, '巳':7,'午':7, '亥':7,'子':7 };
  var HOUR_GAN_NUM = { '甲':9,'己':9, '乙':8,'庚':8, '丙':7,'辛':7, '丁':6,'壬':6, '戊':5,'癸':5 };
  var HOUR_ZHI_NUM = { '子':9,'午':9, '丑':8,'未':8, '寅':7,'申':7, '卯':6,'酉':6, '辰':5,'戌':5, '巳':4,'亥':4 };

  /* —— 九宫配穴（八法歌：坎一联申脉，照海坤二五，震三属外关，巽四临泣数，
   *     乾六是公孙，兑七后溪府，艮八系内关，离九列缺主）—— 2 与 5 同归照海 —— */
  var PALACE = {
    1: { point: '申脉',   mer: '足太阳膀胱经', ba: '坎', mai: '阳跷脉', role: '妻' },
    2: { point: '照海',   mer: '足少阴肾经',   ba: '坤', mai: '阴跷脉', role: '客' },
    5: { point: '照海',   mer: '足少阴肾经',   ba: '坤', mai: '阴跷脉', role: '客' },
    3: { point: '外关',   mer: '手少阳三焦经', ba: '震', mai: '阳维脉', role: '女' },
    4: { point: '足临泣', mer: '足少阳胆经',   ba: '巽', mai: '带脉',   role: '男' },
    6: { point: '公孙',   mer: '足太阴脾经',   ba: '乾', mai: '冲脉',   role: '父' },
    7: { point: '后溪',   mer: '手太阳小肠经', ba: '兑', mai: '督脉',   role: '夫' },
    8: { point: '内关',   mer: '手厥阴心包经', ba: '艮', mai: '阴维脉', role: '母' },
    9: { point: '列缺',   mer: '手太阴肺经',   ba: '离', mai: '任脉',   role: '主' }
  };

  /* —— 八脉交会配对（上下相应四对，父母/夫妻/男女/主客） —— */
  var PAIRS = {
    '公孙': '内关', '内关': '公孙',
    '后溪': '申脉', '申脉': '后溪',
    '足临泣': '外关', '外关': '足临泣',
    '列缺': '照海', '照海': '列缺'
  };
  /* —— 八法交会八穴歌（主治范围） —— */
  var INDICATION = {
    '公孙':   '冲脉——主治胃、心、胸（与内关相配，心胃胸同调）',
    '内关':   '阴维脉——主治胃、心、胸（与公孙相配，心胃胸同调）',
    '后溪':   '督脉——目内眦、颈项、耳、肩膊、小肠、膀胱（与申脉相配）',
    '申脉':   '阳跷脉——目内眦、颈项、耳、肩膊、膀胱（与后溪相配）',
    '足临泣': '带脉——目锐眦、耳后、颊、颈、肩（与外关相配）',
    '外关':   '阳维脉——目锐眦、耳后、颊、颈、肩（与足临泣相配）',
    '列缺':   '任脉——肺系、咽喉、胸膈（与照海相配）',
    '照海':   '阴跷脉——肺系、咽喉、胸膈（与列缺相配）'
  };

  /* 核心推算：返回开穴全部信息 */
  function computeOpen(y, m, d, hour) {
    var gd = window.WuXing ? window.WuXing.ganzhiOf(y, m, d) : null;
    if (!gd) return null;
    var dayGan = gd.gan, dayZhi = gd.zhi;
    var dayIdx = GAN.indexOf(dayGan);
    var yang = (dayIdx % 2 === 0);                 // 甲丙戊庚壬=阳日
    var z = zhiIdxFromHour(hour);
    var zhiGan = (ZI_GAN[dayIdx] + z) % 10;
    var shiGan = GAN[zhiGan], shiZhi = ZHI[z];

    var nDayGan = DAY_GAN_NUM[dayGan], nDayZhi = DAY_ZHI_NUM[dayZhi];
    var nHrGan = HOUR_GAN_NUM[shiGan], nHrZhi = HOUR_ZHI_NUM[shiZhi];
    var sum = nDayGan + nDayZhi + nHrGan + nHrZhi;
    var div = yang ? 9 : 6;
    var rem = sum % div;
    if (rem === 0) rem = div;                      // 整除 → 阳9 / 阴6
    var open = PALACE[rem];
    var pairName = PAIRS[open.point];
    var pairInfo = null;
    for (var pk in PALACE) { if (PALACE[pk].point === pairName) { pairInfo = PALACE[pk]; break; } }
    return {
      dayGan: dayGan, dayZhi: dayZhi, shiGan: shiGan, shiZhi: shiZhi,
      yang: yang, sum: sum, div: div, rem: rem,
      point: open.point, mer: open.mer, ba: open.ba, mai: open.mai, role: open.role,
      pair: pairName, pairMer: pairInfo ? pairInfo.mer : '', pairMai: pairInfo ? pairInfo.mai : '',
      indication: INDICATION[open.point],
      nDayGan: nDayGan, nDayZhi: nDayZhi, nHrGan: nHrGan, nHrZhi: nHrZhi
    };
  }

  function render(y, m, d, hour) {
    var el = document.getElementById('lg-result');
    if (!el) return;
    var r = computeOpen(y, m, d, hour);
    if (!r) return;
    var z = zhiIdxFromHour(hour);
    var rng = zhiRange(z);
    var week = '日一二三四五六'[new Date(y, m - 1, d).getDay()];
    var yMod10 = ((y - 4) % 10 + 10) % 10, yMod12 = ((y - 4) % 12 + 12) % 12;
    var yg = GAN[yMod10] + ZHI[yMod12];

    var html = '';
    html += '<div class="zw-head">';
    html += '<div class="zw-ganzhi">' + r.dayGan + r.dayZhi + '日 · ' + r.shiGan + r.shiZhi + '时</div>';
    html += '<div class="zw-meta">' + y + '年' + m + '月' + d + '日 · 星期' + week +
      ' · ' + yg + '年 · ' + (r.yang ? '阳日' : '阴日') + ' · ' + r.shiZhi + '时 ' +
      pad(rng[0]) + ':00–' + pad(rng[1]) + ':00</div>';
    html += '</div>';

    /* —— 主卡：开穴（视觉焦点，复用 .zw-card-hero） —— */
    html += '<div class="zw-card zw-card-hero">';
    html += '<div class="zw-card-title">灵龟八法 · 开穴 <span class="zw-tag">奇经纳卦</span></div>';
    html += '<div class="lg-pts">';
    html += '<div class="lg-pt lg-pt-main">';
    html += '<span class="lg-pt-cap">主穴</span>';
    html += '<div class="zw-open-point">' + r.point + '</div>';
    html += '<div class="lg-pt-mer">' + r.mer + '（' + r.mai + '）</div>';
    html += '</div>';
    if (r.pair) {
      html += '<div class="lg-pt-divider"></div>';
      html += '<div class="lg-pt lg-pt-pair">';
      html += '<span class="lg-pt-cap">配穴</span>';
      html += '<span class="lg-pair-point">' + r.pair + '</span>';
      html += '<div class="lg-pt-mer">' + r.pairMer + '（' + r.pairMai + '）</div>';
      html += '</div>';
    }
    html += '</div>';
    html += '</div>';

    /* —— 推算过程卡 —— */
    html += '<div class="zw-card">';
    html += '<div class="zw-card-title">推算过程 <span class="zw-tag zw-tag-2">干支代数</span></div>';
    html += '<div class="zw-row"><span class="zw-k">日干支基数</span><span class="zw-v">' + r.dayGan + '=' + r.nDayGan + ' ，' + r.dayZhi + '=' + r.nDayZhi + '</span></div>';
    html += '<div class="zw-row"><span class="zw-k">时干支基数</span><span class="zw-v">' + r.shiGan + '=' + r.nHrGan + ' ，' + r.shiZhi + '=' + r.nHrZhi + '</span></div>';
    html += '<div class="zw-row"><span class="zw-k">基数和</span><span class="zw-v">' + r.nDayGan + '+' + r.nDayZhi + '+' + r.nHrGan + '+' + r.nHrZhi + ' = <b>' + r.sum + '</b></span></div>';
    html += '<div class="zw-row"><span class="zw-k">除法取余</span><span class="zw-v">' + (r.yang ? '阳日 ÷9' : '阴日 ÷6') +
      ' → 余 <b>' + r.rem + '</b>' + (r.rem === r.div ? '（整除取' + r.div + '）' : '') + '</span></div>';
    html += '<div class="zw-row"><span class="zw-k">九宫对应</span><span class="zw-v">' + r.ba + '宫(' + r.rem + ') → <b>' + r.point + '</b></span></div>';
    html += '</div>';

    /* —— 主治卡 —— */
    html += '<div class="zw-card">';
    html += '<div class="zw-card-title">主治范围</div>';
    html += '<div class="zw-mer-head">' + r.point + ' · ' + r.mai + '</div>';
    html += '<div class="zw-wuuse" style="margin-top:8px;border-top:none;padding-top:0">' + r.indication + '</div>';
    html += '</div>';

    /* —— 九宫配穴对照（洛书方位图，2·5 同归照海） —— */
    var GRID = [
      { n: '2', p: '照海', ba: '坤' }, { n: '9', p: '列缺', ba: '离' }, { n: '4', p: '足临泣', ba: '巽' },
      { n: '3', p: '外关', ba: '震' }, { n: '5', p: '照海', ba: '中' }, { n: '7', p: '后溪', ba: '兑' },
      { n: '8', p: '内关', ba: '艮' }, { n: '1', p: '申脉', ba: '坎' }, { n: '6', p: '公孙', ba: '乾' }
    ];
    html += '<div class="lg-grid-wrap">';
    html += '<div class="lg-grid-cap">九宫方位 · 八法开穴</div>';
    html += '<div class="lg-grid">';
    GRID.forEach(function (c) {
      var act = (c.p === r.point) ? ' is-open' : '';
      html += '<div class="lg-cell' + act + '">';
      html += '<span class="lg-cell-num">' + c.n + '宫</span>';
      html += '<span class="lg-cell-pn">' + c.p + '</span>';
      html += '<span class="lg-cell-ba">' + c.ba + '</span>';
      html += '</div>';
    });
    html += '</div>';
    html += '<div class="lg-grid-note">当前开穴已高亮 · 2·5 同归照海</div>';
    html += '</div>';

    el.innerHTML = html;
    updateNowState();
  }

  /* —— 控件交互（复用与子午流注一致的 .zw-* 样式类） —— */
  function stepDay(delta) {
    var dateEl = document.getElementById('lg-date');
    if (!dateEl || !dateEl.value) return;
    var p = dateEl.value.split('-');
    var t = new Date(+p[0], +p[1] - 1, +p[2]);
    t.setDate(t.getDate() + delta);
    dateEl.value = t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate());
    readAndRender();
  }
  function readAndRender() {
    var dateEl = document.getElementById('lg-date');
    var timeEl = document.getElementById('lg-time');
    if (!dateEl || !dateEl.value) return;
    var p = dateEl.value.split('-');
    var y = +p[0], m = +p[1], d = +p[2];
    var hour = 12;
    if (timeEl && timeEl.value) hour = +timeEl.value.split(':')[0];
    render(y, m, d, hour);
  }
  function updateNowState() {
    var dateEl = document.getElementById('lg-date');
    var timeEl = document.getElementById('lg-time');
    var btn = document.getElementById('lg-now');
    if (!dateEl || !timeEl || !btn) return;
    var n = new Date();
    var nowStr = n.getFullYear() + '-' + pad(n.getMonth() + 1) + '-' + pad(n.getDate());
    var nowHour = n.getHours();
    var isNow = dateEl.value === nowStr && (+timeEl.value.split(':')[0]) === nowHour;
    if (isNow) { btn.classList.add('is-today'); btn.textContent = '📍 现在'; }
    else { btn.classList.remove('is-today'); btn.textContent = '🕐 回到现在'; }
  }
  function init() {
    var dateEl = document.getElementById('lg-date');
    var timeEl = document.getElementById('lg-time');
    if (!dateEl || !timeEl) return;
    var t = new Date();
    dateEl.value = t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate());
    timeEl.value = pad(t.getHours()) + ':' + pad(t.getMinutes());
    readAndRender();

    dateEl.addEventListener('change', readAndRender);
    timeEl.addEventListener('change', readAndRender);
    var prev = document.getElementById('lg-prev');
    if (prev) prev.addEventListener('click', function () { stepDay(-1); });
    var next = document.getElementById('lg-next');
    if (next) next.addEventListener('click', function () { stepDay(1); });
    var nowBtn = document.getElementById('lg-now');
    if (nowBtn) nowBtn.addEventListener('click', function () {
      var n = new Date();
      dateEl.value = n.getFullYear() + '-' + pad(n.getMonth() + 1) + '-' + pad(n.getDate());
      timeEl.value = pad(n.getHours()) + ':' + pad(n.getMinutes());
      readAndRender();
    });
  }

  window.LingGui = { init: init, computeOpen: computeOpen };
})();
