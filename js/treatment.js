/* treatment.js — 「治疗」栏目
 * 10 个治疗类目，勾选后展开对应填写项：
 *   针灸  → 选穴（含手法、留针时间）
 *   中药  → 处方（单位固定 g）+ 使用方式（水煎服 / 外用）+ 剂数
 *   其余  → 治疗部位
 * 挂载到 window.Treatment。
 */
(function () {
  'use strict';

  // 顺序即门诊习惯顺序，勿随意调整
  // 图标为统一栅格（24 栅格）的「彩色」内联 SVG，每个图标自带配色，
  // 既保留最初风格的彩色视觉、避免页面单调，又不受 Windows 桌面端 emoji 缺失影响。
  // 根节点默认 fill="none"，各形状自行声明 fill/stroke 颜色。
  var SVG_WRAP = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none">%s</svg>';
  var ICONS = {
    // 银针斜刺入穴位（银灰针体 + 红色穴点 + 肤色皮肤线）
    acupuncture: '<rect x="2.5" y="18" width="19" height="3" rx="1.5" fill="#f3d2b3"/><line x1="19" y1="3.5" x2="9.5" y2="15" stroke="#aab2bd" stroke-width="2.4" stroke-linecap="round"/><line x1="16.6" y1="1.6" x2="21.4" y2="6.4" stroke="#aab2bd" stroke-width="2.4" stroke-linecap="round"/><circle cx="9.5" cy="15" r="2.6" fill="#e2574c"/>',
    // 艾条燃烧（琥珀色火焰 + 棕色艾条）
    moxa: '<rect x="9.4" y="9.5" width="5.2" height="11" rx="2.2" fill="#b07a43"/><rect x="9.4" y="9.5" width="5.2" height="11" rx="2.2" fill="none" stroke="#8a5e30" stroke-width="0.8"/><path d="M12 2.2c2 2.3 3.2 3.6 3.2 5.8a3.2 3.2 0 0 1-6.4 0c0-1 .4-1.7.9-2.4.3.8.8 1.3 1.4 1.5-.3-1.7 0-3.1 1.1-4.5Z" fill="#e89a2c"/><path d="M12 5.8c1 .9 1.6 1.6 1.6 2.6a1.6 1.6 0 0 1-3.2 0c0-.6.2-1 .5-1.4.2.5.5.8.9.9-.2-1 .1-1.7 1-2.1Z" fill="#f6c64b"/>',
    // 玻璃罐倒扣吸附皮肤（青色罐身 + 肤色皮肤）
    cupping: '<rect x="3" y="18.5" width="18" height="2.6" rx="1.3" fill="#f3d2b3"/><path d="M7.5 18.2V11a4.5 4.5 0 0 1 9 0v7.2" fill="#3aa0b0" fill-opacity="0.85"/><path d="M7.5 18.2V11a4.5 4.5 0 0 1 9 0v7.2" fill="none" stroke="#2b8190" stroke-width="1"/><path d="M10 15.4V12.4a2.5 2.5 0 0 1 2.8-2.5" fill="none" stroke="#cdeef3" stroke-width="1.3" stroke-linecap="round"/>',
    // 中频电疗：密集方波（紫色）
    midfreq: '<path d="M2.5 17V7h3.6v10h3.6V7h3.6v10h3.6V7h3.6" fill="none" stroke="#7b5ea7" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    // 刮痧板与刮拭红痕（棕色板 + 红色痧痕）
    guasha: '<path d="M18 4.2a3.1 3.1 0 0 1 4.2 4.2l-2.9 6a3.1 3.1 0 1 1-5.6-2.6l2.9-6a3.1 3.1 0 0 1 1.4-1.6Z" fill="#b07a43"/><path d="M3 17.2c2.6-1.4 5.3-1.4 7.9 0" fill="none" stroke="#e2574c" stroke-width="1.8" stroke-linecap="round"/><path d="M3 20.6c2.2-1.2 4.5-1.2 6.7 0" fill="none" stroke="#e2574c" stroke-width="1.8" stroke-linecap="round"/>',
    // 推拿：手掌（肤色）
    tuina: '<g fill="#f3d2b3" stroke="#e0a87f" stroke-width="0.9" stroke-linejoin="round"><rect x="7.6" y="8" width="2.6" height="8.5" rx="1.3"/><rect x="10.6" y="6" width="2.6" height="10.5" rx="1.3"/><rect x="13.6" y="7.5" width="2.6" height="9" rx="1.3"/><path d="M7.6 14.6c0 2.4 1.2 4 4.4 4s4.4-1.6 4.4-4v-.6c0-1.2-1-2.2-2.2-2.2h-4.4c-1.2 0-2.2 1-2.2 2.2Z"/></g>',
    // 埋线：缝针带线（银灰针 + 蓝色羊肠线）
    catgut: '<path d="M20 4 12.5 11.5" fill="none" stroke="#aab2bd" stroke-width="2.4" stroke-linecap="round"/><path d="M12.5 11.5c-1.5 1.5-1.4 3-2.8 4.2-1.6 1.4-3.6 0-2.7-1.6.9-1.4 2.7-.3 2-1.3-.9-2-3.8-3.3-6.8-3.7" fill="none" stroke="#aab2bd" stroke-width="2.4" stroke-linecap="round"/><path d="M20 4c.9.4 1.5 1.4 1.5 2.5 0 1.5-1.2 2.7-2.7 2.7" fill="none" stroke="#3b7dd8" stroke-width="1.8" stroke-linecap="round"/>',
    // 耳廓与耳穴压豆（肤色耳廓 + 绿色籽）
    auricular: '<path d="M7 10.4a5 5 0 1 1 10 0c0 2-1.1 3.1-2 4.4-.8 1-1 1.9-1 3.1a2.2 2.2 0 0 1-4.4 0" fill="#f3d2b3" stroke="#e0a87f" stroke-width="1.2" stroke-linejoin="round"/><circle cx="11.6" cy="13.6" r="1.7" fill="#2f8f4f"/>',
    // 中药：一枝双叶（绿）
    herbs: '<path d="M12 21.4V9" fill="none" stroke="#3f7d52" stroke-width="2.2" stroke-linecap="round"/><path d="M12 14c-4 0-6-2.1-6-6.3 4 0 6 2.1 6 6.3Z" fill="#43a35c"/><path d="M12 11.8c0-4.2 2-6.3 6-6.3 0 4.2-2 6.3-6 6.3Z" fill="#2f8f4f"/>',
    // 低频电疗：舒缓长波（青色双波）
    lowfreq: '<path d="M2 12c3.2-6.4 6.4-6.4 9.6 0s6.4 6.4 9.6 0" fill="none" stroke="#3aa0b0" stroke-width="2.2" stroke-linecap="round"/><path d="M2 15.5c3.2-4 6.4-4 9.6 0s6.4 4 9.6 0" fill="none" stroke="#9ed3dc" stroke-width="1.6" stroke-linecap="round" opacity="0.7"/>'
  };
  var ITEMS = [
    { key: 'acupuncture', name: '针灸', icon: SVG_WRAP.replace('%s', ICONS.acupuncture), kind: 'acu' },
    { key: 'moxa', name: '艾灸', icon: SVG_WRAP.replace('%s', ICONS.moxa), kind: 'site' },
    { key: 'cupping', name: '拔罐', icon: SVG_WRAP.replace('%s', ICONS.cupping), kind: 'site' },
    { key: 'midfreq', name: '中频', icon: SVG_WRAP.replace('%s', ICONS.midfreq), kind: 'site' },
    { key: 'guasha', name: '刮痧', icon: SVG_WRAP.replace('%s', ICONS.guasha), kind: 'site' },
    { key: 'tuina', name: '推拿', icon: SVG_WRAP.replace('%s', ICONS.tuina), kind: 'site' },
    { key: 'catgut', name: '埋线', icon: SVG_WRAP.replace('%s', ICONS.catgut), kind: 'site' },
    { key: 'auricular', name: '耳穴', icon: SVG_WRAP.replace('%s', ICONS.auricular), kind: 'site' },
    { key: 'herbs', name: '中药', icon: SVG_WRAP.replace('%s', ICONS.herbs), kind: 'herbs' },
    { key: 'lowfreq', name: '低频', icon: SVG_WRAP.replace('%s', ICONS.lowfreq), kind: 'site' }
  ];

  var NAME_OF = {};
  ITEMS.forEach(function (it) { NAME_OF[it.key] = it.name; });

  /* ---------- 穴位库 ----------
   * 完整数据来自 js/acupoints.js（十四经全部腧穴 + 常用经外奇穴，约 400 穴）。
   * 该文件挂载 window.ACUPOINT_DATA / window.MERIDIAN_NAMES。
   * 字段：c 编号 / n 穴名 / m 经络代码 / l 定位 / i 主治 / p 拼音。
   */
  var ACUPOINTS = (window.ACUPOINT_DATA && window.ACUPOINT_DATA.length)
    ? window.ACUPOINT_DATA
    : [];
  function merName(code) {
    return (window.MERIDIAN_NAMES && window.MERIDIAN_NAMES[code]) || code || '';
  }

  var gridEl = null, panelsEl = null;
  var boxes = {};   // key -> checkbox
  var panels = {};  // key -> panel element

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function iconEl(cls, svgHtml) {
    var n = document.createElement('span');
    if (cls) n.className = cls;
    n.innerHTML = svgHtml;
    return n;
  }

  function labeled(labelText, inputNode, cls) {
    var l = el('label', cls || null);
    l.appendChild(document.createTextNode(labelText));
    l.appendChild(inputNode);
    return l;
  }

  /* ---------- 面板构建 ---------- */

  function buildAcu() {
    var wrap = el('div', 'tx-fields');

    var points = el('textarea');
    points.name = 'points';
    points.rows = 2;
    points.placeholder = '如：肾俞、大肠俞、委中、阿是穴（可点下方「穴位库」快速选穴）';
    wrap.appendChild(labeled('选穴', points, 'tx-full'));

    // 穴位库（内置常用穴，可搜经络/主治，一键插入并带侧别与手法）
    var libBtn = el('button', 'tx-acu-lib-btn');
    libBtn.type = 'button';
    libBtn.textContent = '📚 穴位库（快速选穴）';
    wrap.appendChild(libBtn);

    var libBox = el('div', 'tx-acu-lib');
    libBox.hidden = true;

    var ctrl = el('div', 'tx-acu-ctrl');
    var sideSel = el('select'); sideSel.className = 'tx-acu-side';
    ['双', '左', '右'].forEach(function (s) {
      var o = el('option'); o.value = s; o.textContent = '侧别：' + s; sideSel.appendChild(o);
    });
    var techSel = el('select'); techSel.className = 'tx-acu-tech';
    ['', '平补平泻', '补法', '泻法', '电针', '艾灸', '温针灸', '拔罐'].forEach(function (t) {
      var o = el('option'); o.value = t; o.textContent = t ? ('手法：' + t) : '手法：—'; techSel.appendChild(o);
    });
    ctrl.appendChild(sideSel); ctrl.appendChild(techSel);
    libBox.appendChild(ctrl);

    var search = el('input'); search.type = 'text'; search.className = 'tx-acu-search';
    search.placeholder = '搜索穴名 / 经络 / 主治 / 编号，如：腰痛、胃、合谷、ST36';
    libBox.appendChild(search);

    // 经络筛选下拉（仅列出数据中实际存在的经络，保持十四经顺序）
    var merSel = el('select'); merSel.className = 'tx-acu-mer-sel';
    var allOpt = el('option'); allOpt.value = ''; allOpt.textContent = '全部经络';
    merSel.appendChild(allOpt);
    ['LU','LI','ST','SP','HT','SI','BL','KI','PC','TE','GB','LR','CV','GV','EX'].forEach(function (code) {
      var has = ACUPOINTS.some(function (a) { return a.m === code; });
      if (!has) return;
      var o = el('option'); o.value = code; o.textContent = merName(code);
      merSel.appendChild(o);
    });
    libBox.appendChild(merSel);

    var results = el('div', 'tx-acu-results');
    libBox.appendChild(results);

    function fmt(name) {
      var s = sideSel.value, t = techSel.value;
      var s2 = (s && s !== '双') ? s : '';
      var parts = [name];
      if (s2) parts.push(s2);
      if (t) parts.push(t);
      return parts.join('，') + (s === '双' ? '（双）' : '');
    }
    function insert(name) {
      var cur = points.value.trim();
      var token = fmt(name);
      points.value = cur ? (cur.replace(/[、，,\s]*$/, '') + '、' + token) : token;
    }
    function renderList(q, mer) {
      q = (q || '').trim().toLowerCase();
      mer = mer || '';
      results.innerHTML = '';
      var pool = ACUPOINTS.filter(function (a) {
        if (mer && a.m !== mer) return false;
        if (!q) return true;
        // 检索：穴名 / 经络全称 / 主治 / 拼音 / 编号
        var hay = (a.n + ' ' + merName(a.m) + ' ' + a.i + ' ' + (a.p || '') + ' ' + (a.c || '')).toLowerCase();
        return hay.indexOf(q) >= 0;
      });
      if (!pool.length) { results.appendChild(el('p', 'tx-acu-empty', '无匹配穴位')); return; }
      pool.slice(0, 300).forEach(function (a) {
        var row = el('div', 'tx-acu-item');
        var info = el('div', 'tx-acu-info');
        info.innerHTML = '<b>' + a.n + '</b> <span class="tx-acu-code">' + (a.c || '') + '</span>' +
          ' <span class="tx-acu-mer">' + merName(a.m) + '</span>' +
          '<br><span class="tx-acu-loc">' + a.l + '</span> · <span class="tx-acu-ind">' + a.i + '</span>';
        var add = el('button', 'tx-acu-add'); add.type = 'button'; add.textContent = '＋';
        add.addEventListener('click', function (e) { e.stopPropagation(); insert(a.n); });
        row.appendChild(info); row.appendChild(add);
        results.appendChild(row);
      });
    }
    renderList('', '');
    search.addEventListener('input', function () { renderList(search.value, merSel.value); });
    merSel.addEventListener('change', function () { renderList(search.value, merSel.value); });
    libBtn.addEventListener('click', function () {
      libBox.hidden = !libBox.hidden;
      if (!libBox.hidden) search.focus();
    });

    wrap.appendChild(libBox);

    var row = el('div', 'grid-2');
    var manip = el('textarea');
    manip.name = 'manipulation';
    manip.rows = 2;
    manip.placeholder = '如：平补平泻，TDP 照射';
    row.appendChild(labeled('手法 / 操作', manip));

    var retain = el('input');
    retain.type = 'text';
    retain.name = 'retain';
    retain.placeholder = '如：30分钟';
    row.appendChild(labeled('留针时间', retain));
    wrap.appendChild(row);

    return wrap;
  }

  function buildHerbs() {
    var wrap = el('div', 'tx-fields');

    var formula = el('textarea');
    formula.name = 'tx_herbs_formula';
    formula.rows = 4;
    formula.placeholder = '如：柴胡 12g　白芍 15g　当归 10g　炙甘草 6g';
    var fl = labeled('中药处方', formula, 'tx-full');
    var unitTip = el('span', 'tx-unit-tip', '单位统一为 g');
    fl.insertBefore(unitTip, formula);
    wrap.appendChild(fl);

    var row = el('div', 'tx-herb-row');

    // 使用方式
    var useWrap = el('div', 'tx-radio-group');
    useWrap.appendChild(el('span', 'tx-sub-label', '使用方式'));
    var opts = el('div', 'tx-radios');
    ['水煎服', '外用'].forEach(function (v, i) {
      var lab = el('label', 'tx-radio');
      var r = el('input');
      r.type = 'radio';
      r.name = 'tx_herbs_usage';
      r.value = v;
      if (i === 0) r.checked = true;
      lab.appendChild(r);
      lab.appendChild(el('span', null, v));
      opts.appendChild(lab);
    });
    useWrap.appendChild(opts);
    row.appendChild(useWrap);

    // 剂数
    var doseWrap = el('div', 'tx-dose-group');
    doseWrap.appendChild(el('span', 'tx-sub-label', '剂数'));
    var inner = el('div', 'tx-dose');
    var dose = el('input');
    dose.type = 'number';
    dose.name = 'tx_herbs_doses';
    dose.min = '1';
    dose.step = '1';
    dose.inputMode = 'numeric';
    dose.placeholder = '7';
    inner.appendChild(dose);
    inner.appendChild(el('span', 'tx-suffix', '剂'));
    doseWrap.appendChild(inner);
    row.appendChild(doseWrap);

    wrap.appendChild(row);

    // ===== 中药库 / 方剂库 =====
    wrap.appendChild(buildHerbLib(formula));

    return wrap;
  }

  /* 中药库 / 方剂库面板：分类筛选 + 4 列药材网格 + 剂量填写 + 整方写入 */
  function buildHerbLib(formula) {
    var HERBS = window.HERB_DATA || [];
    var HCATS = window.HERB_CATS || [];
    var FORMS = window.FORMULA_DATA || [];
    var FCATS = window.FORMULA_CATS || [];

    var box = el('div', 'tx-hb');

    var libBtn = el('button', 'tx-acu-lib-btn');
    libBtn.type = 'button';
    libBtn.textContent = '🌿 中药库 / 方剂库（快速选药）';
    box.appendChild(libBtn);

    var lib = el('div', 'tx-hb-lib');
    lib.hidden = true;

    // 选项卡
    var tabs = el('div', 'tx-hb-tabs');
    var tabH = el('button', 'tx-hb-tab is-on'); tabH.type = 'button'; tabH.textContent = '中药';
    var tabF = el('button', 'tx-hb-tab'); tabF.type = 'button'; tabF.textContent = '方剂';
    tabs.appendChild(tabH); tabs.appendChild(tabF);
    lib.appendChild(tabs);

    // 搜索
    var search = el('input'); search.type = 'text'; search.className = 'tx-hb-search';
    search.placeholder = '搜索药名 / 功效 / 拼音，如：柴胡、疏肝、chaihu';
    lib.appendChild(search);

    // 分类
    var catBar = el('div', 'tx-hb-cats');
    lib.appendChild(catBar);

    // 结果区
    var grid = el('div', 'tx-hb-grid');
    lib.appendChild(grid);
    var flist = el('div', 'tx-hb-flist');
    flist.hidden = true;
    lib.appendChild(flist);

    // 已选药物区
    var selWrap = el('div', 'tx-hb-sel');
    var head = el('div', 'tx-hb-sel-head');
    head.appendChild(el('span', 'tx-hb-sel-title', '已选药物 · 填写剂量（g）'));
    var hb = el('div', 'tx-hb-sel-btns');
    var writeBtn = el('button', 'tx-hb-write'); writeBtn.type = 'button'; writeBtn.textContent = '写入处方';
    var clearBtn = el('button', 'tx-hb-clear'); clearBtn.type = 'button'; clearBtn.textContent = '清空';
    hb.appendChild(writeBtn); hb.appendChild(clearBtn);
    head.appendChild(hb);
    selWrap.appendChild(head);
    var selList = el('div', 'tx-hb-sel-list');
    selWrap.appendChild(selList);
    lib.appendChild(selWrap);

    box.appendChild(lib);

    var mode = 'herb';   // herb | formula
    var cat = '';        // 当前分类
    var picked = [];     // [{h, dose}]
    var built = false;

    /* 特殊用法精简为标签，如「先煎30-60分钟」→「先煎」 */
    function shortUse(s) {
      if (!s) return '';
      var keys = ['先煎', '后下', '包煎', '烊化', '冲服', '另煎'];
      for (var i = 0; i < keys.length; i++) {
        if (s.indexOf(keys[i]) >= 0) return keys[i];
      }
      return '';
    }

    function tokenOf(p) {
      var u = shortUse(p.h.s);
      var d = (p.dose === '' || p.dose == null) ? '' : (p.dose + 'g');
      return p.h.n + d + (u ? '(' + u + ')' : '');
    }

    /* 处方栏联动：所选中药以干净格式拼接写入处方 textarea（无标记），并保留非中药文本 */
    var leftover = '';
    function syncFormula() {
      var joined = '';
      for (var i = 0; i < picked.length; i++) {
        if (i > 0 && i % 4 === 0) joined += '\n';      // 每 4 味换行
        else if (i > 0) joined += '　';                 // 同行用全角空格分隔
        joined += tokenOf(picked[i]);
      }
      var next = leftover ? (leftover + (joined ? '\n' + joined : '')) : joined;
      if (next !== formula.value) {
        formula.value = next;
        formula.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
    /* 打开中药库时，从处方栏解析出已选中药（幂等，可拾取手动修改） */
    function restoreFromField() {
      var txt = formula.value || '';
      if (!txt.trim()) { picked = []; leftover = ''; return; }
      var parts = txt.split(/[\s　]+/).filter(Boolean);
      var herbs = [], left = [];
      parts.forEach(function (t) {
        var mm = t.match(/^([^\d(（]+?)(?:(\d+(?:\.\d+)?)g?)?(?:\s*[（(](先煎|后下|包煎|烊化|冲服|另煎)[）)])?$/);
        if (!mm) { left.push(t); return; }
        var name = mm[1].trim(), dose = mm[2] || '';
        var h = null;
        for (var jx = 0; jx < HERBS.length; jx++) { if (HERBS[jx].n === name) { h = HERBS[jx]; break; } }
        if (h) herbs.push({ h: h, dose: dose });
        else left.push(t);
      });
      picked = herbs; leftover = left.join('　');
    }

    function indexOfHerb(n) {
      for (var i = 0; i < picked.length; i++) { if (picked[i].h.n === n) return i; }
      return -1;
    }

    function renderSelected() {
      selList.innerHTML = '';
      if (!picked.length) {
        selList.appendChild(el('p', 'tx-hb-empty', '点击上方药材即自动填入处方（剂量请手动填写）'));
        return;
      }
      picked.forEach(function (p) {
        var it = el('div', 'tx-hb-sel-item');
        var nm = el('span', 'tx-hb-sel-name', p.h.n);
        if (p.h.t) nm.appendChild(el('i', 'tx-hb-tox', '毒'));
        it.appendChild(nm);
        var inp = el('input');
        inp.type = 'number'; inp.className = 'tx-hb-dose';
        inp.min = '0'; inp.step = '0.5'; inp.inputMode = 'decimal';
        inp.value = p.dose;
        inp.placeholder = '量';
        inp.title = '药典用量 ' + (p.h.r || '') + ' g（请手动填入）';
        inp.addEventListener('input', function () { p.dose = inp.value; syncFormula(); });
        it.appendChild(inp);
        it.appendChild(el('span', 'tx-hb-unit', 'g'));
        var u = shortUse(p.h.s);
        if (u) it.appendChild(el('span', 'tx-hb-use', u));
        var del = el('button', 'tx-hb-del'); del.type = 'button'; del.textContent = '✕';
        del.addEventListener('click', function () {
          var i = indexOfHerb(p.h.n);
          if (i >= 0) picked.splice(i, 1);
          renderSelected(); renderList(); syncFormula();
        });
        it.appendChild(del);
        selList.appendChild(it);
      });
    }

    function renderCats() {
      catBar.innerHTML = '';
      var list = (mode === 'herb' ? HCATS : FCATS);
      var all = el('button', 'tx-hb-cat' + (cat === '' ? ' is-on' : ''));
      all.type = 'button'; all.textContent = '全部';
      all.addEventListener('click', function () { cat = ''; renderCats(); renderList(); });
      catBar.appendChild(all);
      list.forEach(function (c) {
        var b = el('button', 'tx-hb-cat' + (cat === c ? ' is-on' : ''));
        b.type = 'button'; b.textContent = c;
        b.addEventListener('click', function () { cat = c; renderCats(); renderList(); });
        catBar.appendChild(b);
      });
    }

    function renderHerbs(q) {
      grid.innerHTML = '';
      var pool = HERBS.filter(function (h) {
        if (cat && h.c !== cat) return false;
        if (!q) return true;
        return (h.n + ' ' + h.g + ' ' + (h.p || '') + ' ' + h.c + ' ' + (h.x || '')).toLowerCase().indexOf(q) >= 0;
      });
      if (!pool.length) { grid.appendChild(el('p', 'tx-hb-empty', '无匹配药材')); return; }
      pool.forEach(function (h) {
        var on = indexOfHerb(h.n) >= 0;
        var b = el('button', 'tx-hb-item' + (on ? ' is-on' : '') + (h.t ? ' is-tox' : ''));
        b.type = 'button';
        b.textContent = h.n;
        b.title = h.n + '　' + (h.x || '') + '\n功效：' + h.g +
          '\n药典用量：' + (h.r || '') + ' g' +
          (h.s ? '\n特殊用法：' + h.s : '') + (h.t ? '\n⚠ 有毒/需慎用' : '');
        b.addEventListener('click', function () {
          var i = indexOfHerb(h.n);
          if (i >= 0) picked.splice(i, 1);
          else picked.push({ h: h, dose: '' });
          renderSelected(); renderList(); syncFormula();
        });
        grid.appendChild(b);
      });
    }

    function renderForms(q) {
      flist.innerHTML = '';
      var pool = FORMS.filter(function (f) {
        if (cat && f.c !== cat) return false;
        if (!q) return true;
        return (f.n + ' ' + f.g + ' ' + f.i + ' ' + f.cp + ' ' + f.c).toLowerCase().indexOf(q) >= 0;
      });
      if (!pool.length) { flist.appendChild(el('p', 'tx-hb-empty', '无匹配方剂')); return; }
      pool.forEach(function (f) {
        var r = el('div', 'tx-hb-frow');
        var info = el('div', 'tx-hb-finfo');
        info.innerHTML = '<b>' + f.n + '</b> <span class="tx-hb-fsrc">《' + f.s + '》</span>' +
          '<br><span class="tx-hb-ffn">' + f.g + '</span>' +
          '<br><span class="tx-hb-fcp">' + f.cp + '</span>';
        var add = el('button', 'tx-hb-fadd'); add.type = 'button'; add.textContent = '写入';
        add.title = '主治：' + f.i;
        add.addEventListener('click', function () {
          leftover = leftover ? (leftover + '　' + f.cp) : f.cp;
          syncFormula();
          if (window.App) App.toast('已写入「' + f.n + '」全方，请核对加减');
        });
        r.appendChild(info); r.appendChild(add);
        flist.appendChild(r);
      });
    }

    function renderList() {
      var q = (search.value || '').trim().toLowerCase();
      if (mode === 'herb') renderHerbs(q); else renderForms(q);
    }

    function setMode(m) {
      mode = m; cat = '';
      tabH.className = 'tx-hb-tab' + (m === 'herb' ? ' is-on' : '');
      tabF.className = 'tx-hb-tab' + (m === 'formula' ? ' is-on' : '');
      grid.hidden = (m !== 'herb');
      flist.hidden = (m !== 'formula');
      selWrap.hidden = (m !== 'herb');
      search.placeholder = (m === 'herb')
        ? '搜索药名 / 功效 / 拼音，如：柴胡、疏肝、chaihu'
        : '搜索方名 / 功用 / 主治，如：逍遥散、失眠、颈痛';
      renderCats(); renderList();
    }

    tabH.addEventListener('click', function () { setMode('herb'); });
    tabF.addEventListener('click', function () { setMode('formula'); });
    search.addEventListener('input', renderList);

    writeBtn.addEventListener('click', function () {
      if (!picked.length) { if (window.App) App.toast('请先点选药材'); return; }
      syncFormula();
      if (window.App) App.toast('已写入处方');
    });
    clearBtn.addEventListener('click', function () {
      picked = []; leftover = ''; renderSelected(); renderList(); syncFormula();
    });

    libBtn.addEventListener('click', function () {
      lib.hidden = !lib.hidden;
      if (!lib.hidden) {
        restoreFromField();
        if (!built) { built = true; setMode('herb'); }
        renderSelected();
        search.focus();
      }
    });

    return box;
  }

  function buildSite(item) {
    var wrap = el('div', 'tx-fields');
    var site = el('input');
    site.type = 'text';
    site.name = 'tx_' + item.key + '_site';
    site.placeholder = '如：腰骶部、双侧肩井';
    wrap.appendChild(labeled('治疗部位', site, 'tx-full'));
    return wrap;
  }

  function buildPanel(item) {
    var panel = el('section', 'tx-panel');
    panel.dataset.key = item.key;
    panel.hidden = true;

    var head = el('div', 'tx-panel-head');
    head.appendChild(iconEl('tx-panel-icon', item.icon));
    head.appendChild(el('h4', 'tx-panel-title', item.name));
    panel.appendChild(head);

    if (item.kind === 'acu') panel.appendChild(buildAcu());
    else if (item.kind === 'herbs') panel.appendChild(buildHerbs());
    else panel.appendChild(buildSite(item));

    return panel;
  }

  /* ---------- 勾选联动 ---------- */

  function syncPanel(key) {
    var on = boxes[key] && boxes[key].checked;
    var panel = panels[key];
    if (panel) panel.hidden = !on;
    var chip = boxes[key] && boxes[key].closest('.tx-chip');
    if (chip) chip.classList.toggle('on', !!on);
    updateEmptyTip();
  }

  function updateEmptyTip() {
    var any = ITEMS.some(function (it) { return boxes[it.key] && boxes[it.key].checked; });
    var tip = document.getElementById('tx-empty-tip');
    if (tip) tip.hidden = any;
  }

  function syncAll() {
    ITEMS.forEach(function (it) { syncPanel(it.key); });
  }

  /* ---------- 取值 / 回填 ---------- */

  function val(panelKey, fieldName) {
    var p = panels[panelKey];
    if (!p) return '';
    var n = p.querySelector('[name="' + fieldName + '"]');
    return n ? (n.value || '').trim() : '';
  }

  function setVal(panelKey, fieldName, v) {
    var p = panels[panelKey];
    if (!p) return;
    var n = p.querySelector('[name="' + fieldName + '"]');
    if (n) n.value = v != null ? v : '';
  }

  function collect() {
    var out = {};
    ITEMS.forEach(function (it) {
      var on = !!(boxes[it.key] && boxes[it.key].checked);
      var rec = { on: on, name: it.name };
      if (it.kind === 'acu') {
        rec.points = val(it.key, 'points');
        rec.manipulation = val(it.key, 'manipulation');
        rec.retain = val(it.key, 'retain');
      } else if (it.kind === 'herbs') {
        var rawFormula = val(it.key, 'tx_herbs_formula') || '';
        rec.formula = rawFormula.replace(/^\s+|\s+$/g, '').replace(/\n{2,}/g, '\n');
        var usage = panels.herbs && panels.herbs.querySelector('[name="tx_herbs_usage"]:checked');
        rec.usage = usage ? usage.value : '水煎服';
        var d = val(it.key, 'tx_herbs_doses');
        rec.doses = d === '' ? null : Number(d);
        rec.unit = 'g';
      } else {
        rec.site = val(it.key, 'tx_' + it.key + '_site');
      }
      out[it.key] = rec;
    });
    return out;
  }

  function load(patient) {
    reset();
    if (!patient) return;
    var t = patient.treatment;

    // 兼容旧数据：只有 points/manipulation/retain 的老病历，自动视为已选「针灸」
    if (!t) {
      if (patient.points || patient.manipulation || patient.retain) {
        boxes.acupuncture.checked = true;
        setVal('acupuncture', 'points', patient.points);
        setVal('acupuncture', 'manipulation', patient.manipulation);
        setVal('acupuncture', 'retain', patient.retain);
      }
      syncAll();
      return;
    }

    ITEMS.forEach(function (it) {
      var rec = t[it.key];
      if (!rec) return;
      if (boxes[it.key]) boxes[it.key].checked = !!rec.on;
      if (it.kind === 'acu') {
        setVal(it.key, 'points', rec.points);
        setVal(it.key, 'manipulation', rec.manipulation);
        setVal(it.key, 'retain', rec.retain);
      } else if (it.kind === 'herbs') {
        setVal(it.key, 'tx_herbs_formula', rec.formula);
        setVal(it.key, 'tx_herbs_doses', rec.doses != null ? rec.doses : '');
        var radios = panels.herbs ? panels.herbs.querySelectorAll('[name="tx_herbs_usage"]') : [];
        Array.prototype.forEach.call(radios, function (r) {
          r.checked = (r.value === (rec.usage || '水煎服'));
        });
      } else {
        setVal(it.key, 'tx_' + it.key + '_site', rec.site);
      }
    });
    syncAll();
  }

  function reset() {
    ITEMS.forEach(function (it) {
      if (boxes[it.key]) boxes[it.key].checked = false;
      var p = panels[it.key];
      if (!p) return;
      Array.prototype.forEach.call(p.querySelectorAll('input, textarea'), function (n) {
        if (n.type === 'radio') n.checked = (n.value === '水煎服');
        else n.value = '';
      });
    });
    syncAll();
  }

  /* ---------- 供列表 / 详情使用 ---------- */

  // 已选治疗项的名称数组，如 ['针灸','拔罐']
  function selectedNames(patient) {
    var t = patient && patient.treatment;
    if (!t) return (patient && patient.points) ? ['针灸'] : [];
    var arr = [];
    ITEMS.forEach(function (it) {
      if (t[it.key] && t[it.key].on) arr.push(it.name);
    });
    return arr;
  }

  // 详情弹窗用的 [标签, 内容] 行
  function detailRows(patient) {
    var rows = [];
    var t = patient && patient.treatment;
    if (!t) {
      if (patient.points) rows.push(['针灸 · 选穴', patient.points]);
      if (patient.manipulation) rows.push(['手法 / 操作', patient.manipulation]);
      if (patient.retain) rows.push(['留针时间', patient.retain]);
      return rows;
    }
    ITEMS.forEach(function (it) {
      var rec = t[it.key];
      if (!rec || !rec.on) return;
      if (it.kind === 'acu') {
        rows.push(['针灸 · 选穴', rec.points || '（未填写选穴）']);
        if (rec.manipulation) rows.push(['针灸 · 手法', rec.manipulation]);
        if (rec.retain) rows.push(['针灸 · 留针', rec.retain]);
      } else if (it.kind === 'herbs') {
        rows.push(['中药 · 处方', rec.formula || '（未填写处方）']);
        var extra = [];
        if (rec.usage) extra.push(rec.usage);
        if (rec.doses) extra.push(rec.doses + ' 剂');
        if (extra.length) rows.push(['中药 · 用法', extra.join('，')]);
      } else {
        rows.push([it.name + ' · 部位', rec.site || '（未填写部位）']);
      }
    });
    return rows;
  }

  // 供搜索使用的可检索文本
  function searchText(patient) {
    var parts = [];
    var t = patient && patient.treatment;
    if (t) {
      ITEMS.forEach(function (it) {
        var rec = t[it.key];
        if (!rec || !rec.on) return;
        parts.push(it.name, rec.points, rec.site, rec.formula, rec.manipulation);
      });
    }
    if (patient && patient.points) parts.push(patient.points);
    return parts.filter(Boolean).join(' ');
  }

  function init() {
    gridEl = document.getElementById('treatment-grid');
    panelsEl = document.getElementById('treatment-panels');
    if (!gridEl || !panelsEl) return;

    gridEl.innerHTML = '';
    panelsEl.innerHTML = '';
    boxes = {}; panels = {};

    ITEMS.forEach(function (it) {
      var chip = el('label', 'tx-chip');
      var cb = el('input');
      cb.type = 'checkbox';
      cb.dataset.key = it.key;
      cb.addEventListener('change', function () { syncPanel(it.key); });
      chip.appendChild(cb);
      chip.appendChild(iconEl('tx-chip-icon', it.icon));
      chip.appendChild(el('span', 'tx-chip-name', it.name));
      gridEl.appendChild(chip);
      boxes[it.key] = cb;

      var panel = buildPanel(it);
      panelsEl.appendChild(panel);
      panels[it.key] = panel;
    });

    var tip = el('p', 'tx-empty-tip', '尚未勾选治疗项目，勾选上方类目后在此填写具体内容。');
    tip.id = 'tx-empty-tip';
    panelsEl.appendChild(tip);

    syncAll();
  }

  window.Treatment = {
    ITEMS: ITEMS,
    init: init,
    collect: collect,
    load: load,
    reset: reset,
    selectedNames: selectedNames,
    detailRows: detailRows,
    searchText: searchText
  };
})();
