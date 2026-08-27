/* zwwl.js — 子午流注针灸核心：日干支 + 时辰 → 纳甲开穴 & 纳子当令经络
 * 纯前端、无依赖、离线可用；复用 wuxing.js 的干支历内核（window.WuXing.ganzhiOf）。
 * 算法经徐凤《针灸大全》「子午流注逐日按时定穴歌」（纳甲法）+《难经》补母泻子（纳子法）核验。
 * 说明：纳甲法十日一周有 24 个「闭时」无穴可开，此时按纳子法取当令经络穴。
 */
(function () {
  'use strict';

  var GAN = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
  var ZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
  var WU_LABEL = ['井', '荥', '输', '经', '合'];

  /* 时辰 → 当令经络（纳子法，十二经流注始于寅时肺经，依次流注） */
  var MERIDIAN_BY_ZHI = {
    0: 'GB', 1: 'LR', 2: 'LU', 3: 'LI', 4: 'ST', 5: 'SP',
    6: 'HT', 7: 'SI', 8: 'BL', 9: 'KI', 10: 'PC', 11: 'TE'
  };

  /* 经络主表：wu = [井, 荥, 输, 经, 合]；yin 阴阳；yuan 原穴（阴经以输代原） */
  var MERIDIANS = {
    LU: { name: '手太阴肺经', el: '金', yin: true,  wu: ['少商', '鱼际', '太渊', '经渠', '尺泽'],     yuan: '太渊' },
    LI: { name: '手阳明大肠经', el: '金', yin: false, wu: ['商阳', '二间', '三间', '阳溪', '曲池'],     yuan: '合谷' },
    ST: { name: '足阳明胃经', el: '土', yin: false, wu: ['厉兑', '内庭', '陷谷', '解溪', '足三里'],   yuan: '冲阳' },
    SP: { name: '足太阴脾经', el: '土', yin: true,  wu: ['隐白', '大都', '太白', '商丘', '阴陵泉'],   yuan: '太白' },
    HT: { name: '手少阴心经', el: '火', yin: true,  wu: ['少冲', '少府', '神门', '灵道', '少海'],     yuan: '神门' },
    SI: { name: '手太阳小肠经', el: '火', yin: false, wu: ['少泽', '前谷', '后溪', '阳谷', '小海'],     yuan: '腕骨' },
    BL: { name: '足太阳膀胱经', el: '水', yin: false, wu: ['至阴', '足通谷', '束骨', '昆仑', '委中'],   yuan: '京骨' },
    KI: { name: '足少阴肾经', el: '水', yin: true,  wu: ['涌泉', '然谷', '太溪', '复溜', '阴谷'],     yuan: '太溪' },
    PC: { name: '手厥阴心包经', el: '火', yin: true,  wu: ['中冲', '劳宫', '大陵', '间使', '曲泽'],     yuan: '大陵' },
    TE: { name: '手少阳三焦经', el: '火', yin: false, wu: ['关冲', '液门', '中渚', '支沟', '天井'],     yuan: '阳池' },
    GB: { name: '足少阳胆经', el: '木', yin: false, wu: ['足窍阴', '侠溪', '足临泣', '阳辅', '阳陵泉'], yuan: '丘墟' },
    LR: { name: '足厥阴肝经', el: '木', yin: true,  wu: ['大敦', '行间', '太冲', '中封', '曲泉'],     yuan: '太冲' }
  };

  /* 五输穴五行（阴/阳经各异）与母子关系，用于纳子补母泻子推算 */
  var WU_WX_YIN = ['木', '火', '土', '金', '水'];   // 阴井木→荥火→输土→经金→合水
  var WU_WX_YANG = ['金', '水', '木', '火', '土'];  // 阳井金→荥水→输木→经火→合土?
  // 注：阳经合穴五行实为「土」（阳合土），上表末位为合，对应土。
  var MOTHER = { 木: '水', 火: '木', 土: '火', 金: '土', 水: '金' }; // 生我者
  var CHILD = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' }; // 我生者

  /* 纳甲法开穴表：key = 日干index + '-' + 时辰地支index
   * 字段：m 经络代码、p 开穴名、wu 五输序号(0井…4合)、yuan 返本原穴、na 气纳三焦/血归包络备注 */
  var NAJIA = {
    /* 甲日 */
    '0-10': { m: 'GB', p: '足窍阴', wu: 0 },
    '0-0':  { m: 'SI', p: '前谷', wu: 1 },
    '0-2':  { m: 'ST', p: '陷谷', wu: 2, yuan: '丘墟', yuanMer: 'GB' },
    '0-4':  { m: 'LI', p: '阳溪', wu: 3 },
    '0-6':  { m: 'BL', p: '委中', wu: 4 },
    '0-8':  { m: 'TE', p: '液门', wu: 1, na: '气纳三焦' },
    /* 乙日 */
    '1-9':  { m: 'LR', p: '大敦', wu: 0 },
    '1-11': { m: 'HT', p: '少府', wu: 1 },
    '1-1':  { m: 'SP', p: '太白', wu: 2, yuan: '太冲', yuanMer: 'LR' },
    '1-3':  { m: 'LU', p: '经渠', wu: 3 },
    '1-5':  { m: 'KI', p: '阴谷', wu: 4 },
    '1-7':  { m: 'PC', p: '劳宫', wu: 1, na: '血归包络' },
    /* 丙日 */
    '2-8':  { m: 'SI', p: '少泽', wu: 0 },
    '2-10': { m: 'ST', p: '内庭', wu: 1 },
    '2-0':  { m: 'LI', p: '三间', wu: 2, yuan: '腕骨', yuanMer: 'SI' },
    '2-2':  { m: 'BL', p: '昆仑', wu: 3 },
    '2-4':  { m: 'GB', p: '阳陵泉', wu: 4 },
    '2-6':  { m: 'TE', p: '中渚', wu: 2, na: '气纳三焦' },
    /* 丁日 */
    '3-7':  { m: 'HT', p: '少冲', wu: 0 },
    '3-9':  { m: 'SP', p: '大都', wu: 1 },
    '3-11': { m: 'LU', p: '太渊', wu: 2, yuan: '神门', yuanMer: 'HT' },
    '3-1':  { m: 'KI', p: '复溜', wu: 3 },
    '3-3':  { m: 'LR', p: '曲泉', wu: 4 },
    '3-5':  { m: 'PC', p: '大陵', wu: 2, na: '血归包络' },
    /* 戊日 */
    '4-6':  { m: 'ST', p: '厉兑', wu: 0 },
    '4-8':  { m: 'LI', p: '二间', wu: 1 },
    '4-10': { m: 'BL', p: '束骨', wu: 2, yuan: '冲阳', yuanMer: 'ST' },
    '4-0':  { m: 'GB', p: '阳辅', wu: 3 },
    '4-2':  { m: 'SI', p: '小海', wu: 4 },
    '4-4':  { m: 'TE', p: '支沟', wu: 3, na: '气纳三焦' },
    /* 己日 */
    '5-5':  { m: 'SP', p: '隐白', wu: 0 },
    '5-7':  { m: 'LU', p: '鱼际', wu: 1 },
    '5-9':  { m: 'KI', p: '太溪', wu: 2, yuan: '太白', yuanMer: 'SP' },
    '5-11': { m: 'LR', p: '中封', wu: 3 },
    '5-1':  { m: 'HT', p: '少海', wu: 4 },
    '5-3':  { m: 'PC', p: '间使', wu: 3, na: '血归包络' },
    /* 庚日 */
    '6-4':  { m: 'LI', p: '商阳', wu: 0 },
    '6-6':  { m: 'BL', p: '足通谷', wu: 1 },
    '6-8':  { m: 'GB', p: '足临泣', wu: 2, yuan: '合谷', yuanMer: 'LI' },
    '6-10': { m: 'SI', p: '阳谷', wu: 3 },
    '6-0':  { m: 'ST', p: '足三里', wu: 4 },
    '6-2':  { m: 'TE', p: '天井', wu: 4, na: '气纳三焦' },
    /* 辛日 */
    '7-3':  { m: 'LU', p: '少商', wu: 0 },
    '7-5':  { m: 'KI', p: '然谷', wu: 1 },
    '7-7':  { m: 'LR', p: '太冲', wu: 2, yuan: '太渊', yuanMer: 'LU' },
    '7-9':  { m: 'HT', p: '灵道', wu: 3 },
    '7-11': { m: 'SP', p: '阴陵泉', wu: 4 },
    '7-1':  { m: 'PC', p: '曲泽', wu: 4, na: '血归包络' },
    /* 壬日 */
    '8-2':  { m: 'BL', p: '至阴', wu: 0 },
    '8-4':  { m: 'GB', p: '侠溪', wu: 1 },
    '8-6':  { m: 'SI', p: '后溪', wu: 2, yuan: '京骨', yuanMer: 'BL' },
    '8-8':  { m: 'ST', p: '解溪', wu: 3 },
    '8-10': { m: 'LI', p: '曲池', wu: 4 },
    '8-0':  { m: 'TE', p: '关冲', wu: 0, na: '气纳三焦' },
    /* 癸日 */
    '9-11': { m: 'KI', p: '涌泉', wu: 0 },
    '9-1':  { m: 'LR', p: '行间', wu: 1 },
    '9-3':  { m: 'HT', p: '神门', wu: 2, yuan: '太溪', yuanMer: 'KI' },
    '9-5':  { m: 'SP', p: '商丘', wu: 3 },
    '9-7':  { m: 'LU', p: '尺泽', wu: 4 },
    '9-9':  { m: 'PC', p: '中冲', wu: 0, na: '血归包络' }
  };

  /* 五输穴主治提要（《难经·六十八难》） */
  var WU_USE = '井主心下满，荥主身热，输主体重节痛，经主喘咳寒热，合主逆气而泄。';

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* 时辰地支（子=23-1…） */
  function zhiIdxFromHour(h) { return Math.floor((h + 1) / 2) % 12; }
  /* 时辰起止小时 */
  function zhiRange(z) { var s = (z * 2 - 1 + 24) % 24; return [s, (s + 2) % 24]; }

  /* 日上起时（五鼠遁）：日干 index → 子时天干 index
   * 甲己起甲(0)、乙庚起丙(2)、丙辛起戊(4)、丁壬起庚(6)、戊癸起壬(8) */
  var ZI_GAN = { 0: 0, 1: 2, 2: 4, 3: 6, 4: 8, 5: 0, 6: 2, 7: 4, 8: 6, 9: 8 };

  /* 推算某经母穴/子穴/本穴/原穴 */
  function fiveShu(m) {
    var md = MERIDIANS[m];
    if (!md) return null;
    var arr = md.yin ? WU_WX_YIN : WU_WX_YANG;
    var motherWx = MOTHER[md.el], childWx = CHILD[md.el], benWx = md.el;
    var mother, child, ben;
    for (var i = 0; i < 5; i++) {
      var wx = arr[i];
      if (wx === motherWx) mother = md.wu[i];
      if (wx === childWx) child = md.wu[i];
      if (wx === benWx) ben = md.wu[i];
    }
    return { mother: mother, child: child, ben: ben, yuan: md.yuan };
  }

  function render(y, m, d, hour) {
    var el = document.getElementById('zw-result');
    if (!el) return;

    var gd = window.WuXing ? window.WuXing.ganzhiOf(y, m, d) : null;
    if (!gd) return;
    var dayIdx = GAN.indexOf(gd.gan);

    var z = zhiIdxFromHour(hour);
    var zhiGan = (ZI_GAN[dayIdx] + z) % 10;
    var zhiName = ZHI[z];
    var rng = zhiRange(z);
    var week = '日一二三四五六'[new Date(y, m - 1, d).getDay()];
    var yMod10 = ((y - 4) % 10 + 10) % 10, yMod12 = ((y - 4) % 12 + 12) % 12;
    var yearGanZhi = GAN[yMod10] + ZHI[yMod12];

    var html = '';
    html += '<div class="zw-head">';
    html += '<div class="zw-ganzhi">' + gd.ganzhi + '日 · ' + GAN[zhiGan] + zhiName + '时</div>';
    html += '<div class="zw-meta">' + y + '年' + m + '月' + d + '日 · 星期' + week +
      ' · ' + yearGanZhi + '年 · 日干五行 <b class="zw-el">' + gd.wx + '</b> · ' +
      zhiName + '时 ' + pad(rng[0]) + ':00–' + pad(rng[1]) + ':00</div>';
    html += '</div>';

    /* —— 纳甲法开穴（视觉主卡，穴名为焦点）—— */
    var key = dayIdx + '-' + z;
    var nj = NAJIA[key];
    html += '<div class="zw-card zw-card-hero">';
    html += '<div class="zw-card-title">纳甲法开穴 <span class="zw-tag">按时取穴</span></div>';
    if (nj) {
      var md = MERIDIANS[nj.m];
      html += '<div class="zw-open">';
      html += '<div class="zw-open-mer">' + md.name + '（' + md.el + '）</div>';
      html += '<div class="zw-open-point">' + nj.p + '</div>';
      html += '<div class="zw-open-wu">五输穴 · ' + WU_LABEL[nj.wu] + '穴</div>';
      html += '</div>';
      var notes = [];
      if (nj.yuan) notes.push('返本还原：' + nj.yuan + '（' + MERIDIANS[nj.yuanMer].name + '原穴）');
      if (nj.na) notes.push(nj.na);
      notes.forEach(function (t) { html += '<div class="zw-note">' + t + '</div>'; });
    } else {
      html += '<div class="zw-closed">此时辰为纳甲「闭时」<br>十日一周共 24 个时辰无穴可开<br>请取下方纳子法当令经络之穴</div>';
    }
    html += '</div>';

    /* —— 纳子法 · 当令经络 —— */
    var curM = MERIDIAN_BY_ZHI[z];
    var cmd = MERIDIANS[curM];
    var fs = fiveShu(curM);
    html += '<div class="zw-card">';
    html += '<div class="zw-card-title">纳子法当令 <span class="zw-tag zw-tag-2">本时经络</span></div>';
    html += '<div class="zw-mer-head">' + cmd.name + ' <span class="zw-el-tag">' + cmd.el + '行</span></div>';
    html += '<div class="zw-row"><span class="zw-k">实证泻子</span><span class="zw-v"><b>' + fs.child + '</b>（子穴）</span></div>';
    html += '<div class="zw-row"><span class="zw-k">虚证补母</span><span class="zw-v"><b>' + fs.mother + '</b>（母穴）</span></div>';
    html += '<div class="zw-row"><span class="zw-k">原穴 / 本穴</span><span class="zw-v">' + fs.yuan + '（原） · ' + fs.ben + '（本穴）</span></div>';
    html += '<div class="zw-wuuse">五输主治：' + WU_USE + '</div>';
    html += '</div>';

    el.innerHTML = html;
    updateNowState();
  }

  function readAndRender() {
    var dateEl = document.getElementById('zw-date');
    var timeEl = document.getElementById('zw-time');
    if (!dateEl || !dateEl.value) return;
    var p = dateEl.value.split('-');
    var y = +p[0], m = +p[1], d = +p[2];
    var hour = 12;
    if (timeEl && timeEl.value) {
      var tp = timeEl.value.split(':');
      hour = +tp[0];
    }
    render(y, m, d, hour);
  }

  /* 前后翻日（步进器） */
  function stepDay(delta) {
    var dateEl = document.getElementById('zw-date');
    if (!dateEl || !dateEl.value) return;
    var p = dateEl.value.split('-');
    var dt = new Date(+p[0], +p[1] - 1, +p[2]);
    dt.setDate(dt.getDate() + delta);
    dateEl.value = dt.getFullYear() + '-' + pad(dt.getMonth() + 1) + '-' + pad(dt.getDate());
    readAndRender();
  }

  /* 「现在」按钮智能态：所选日期+小时即当前时，则置灰为「📍 现在」 */
  function updateNowState() {
    var dateEl = document.getElementById('zw-date');
    var timeEl = document.getElementById('zw-time');
    var btn = document.getElementById('zw-now');
    if (!dateEl || !timeEl || !btn) return;
    var n = new Date();
    var sameDay = dateEl.value === (n.getFullYear() + '-' + pad(n.getMonth() + 1) + '-' + pad(n.getDate()));
    var hour = 12;
    if (timeEl.value) hour = +timeEl.value.split(':')[0];
    if (sameDay && hour === n.getHours()) {
      btn.textContent = '📍 现在';
      btn.classList.add('is-today');
    } else {
      btn.textContent = '🕐 回到现在';
      btn.classList.remove('is-today');
    }
  }

  function init() {
    var dateEl = document.getElementById('zw-date');
    var timeEl = document.getElementById('zw-time');
    if (!dateEl || !timeEl) return;
    var t = new Date();
    var y = t.getFullYear(), m = t.getMonth() + 1, d = t.getDate();
    dateEl.value = y + '-' + pad(m) + '-' + pad(d);
    timeEl.value = pad(t.getHours()) + ':' + pad(t.getMinutes());
    readAndRender();

    dateEl.addEventListener('change', readAndRender);
    timeEl.addEventListener('change', readAndRender);
    var prev = document.getElementById('zw-prev');
    var next = document.getElementById('zw-next');
    if (prev) prev.addEventListener('click', function () { stepDay(-1); });
    if (next) next.addEventListener('click', function () { stepDay(1); });
    var nowBtn = document.getElementById('zw-now');
    if (nowBtn) nowBtn.addEventListener('click', function () {
      var n = new Date();
      dateEl.value = n.getFullYear() + '-' + pad(n.getMonth() + 1) + '-' + pad(n.getDate());
      timeEl.value = pad(n.getHours()) + ':' + pad(n.getMinutes());
      readAndRender();
    });
  }

  window.ZiWuLiuZhu = { init: init, render: render };
})();
