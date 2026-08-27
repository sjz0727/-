/* knowledge.js — 中医知识库：经络 / 穴位 / 中药 / 方剂 速查
 * 复用既有本地数据：MERIDIAN_DATA(meridians.js)、ACUPOINT_DATA(acupoints.js)、
 *                   HERB_DATA(herbs.js)、FORMULA_DATA(formulas.js)。
 * 纯前端、离线可用、数据不出设备。挂载：window.Knowledge
 */
(function () {
  'use strict';

  var MERIDIAN_NAMES = (window.MERIDIAN_NAMES) || {};

  /* 通用键值对（详情元信息行） */
  function kv(k, v) {
    if (!v && v !== 0) v = '—';
    return '<div class="kb-d-row"><span class="kb-d-k">' + k + '</span><span class="kb-d-v">' + v + '</span></div>';
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  /* 经络循行实物图（6/14 条经有准确教材级图，其余 fallback BodyMap SVG）
   * 来源：Bing 图搜 → 699pic.com 中医教材图系列（HT/KI/PC/TE/ST/CV）
   * 文件：public/vendor/img/meridians/<code>.jpg */
  var MERIDIAN_IMG = {
    'HT': 'HT', 'KI': 'KI', 'PC': 'PC', 'TE': 'TE', 'ST': 'ST', 'CV': 'CV'
  };

  /* 中药饮片实物图：全部 ~400 味用 o.p（拼音 slug）直接映射
   * 文件：public/vendor/img/herbs/<pinyin>.jpg；缺失者 onerror 优雅占位 */

  /* 取穴位在本经路径上的比例位置（0~1），用于人体图定位 */
  function numOfCode(c) { var m = /(\d+)/.exec(c || ''); return m ? parseInt(m[1], 10) : 0; }
  function acuFrac(o) {
    var pts = (window.ACUPOINT_DATA || []).filter(function (x) { return x.m === o.m; });
    if (pts.length < 2) return 0.5;
    pts.sort(function (a, b) { return numOfCode(a.c) - numOfCode(b.c); });
    var idx = -1;
    for (var i = 0; i < pts.length; i++) { if (pts[i].c === o.c) { idx = i; break; } }
    if (idx < 0) return 0.5;
    return idx / (pts.length - 1);
  }

  /* —— 四类内容的配置（数据来源 / 分组 / 检索 / 列表行 / 详情） —— */
  var CATS = {
    meridian: {
      label: '经络',
      groups: ['手三阴', '手三阳', '足三阴', '足三阳', '奇经'],
      data: function () { return window.MERIDIAN_DATA || []; },
      groupOf: function (o) { return o.group; },
      match: function (o, q) {
        q = q.toLowerCase();
        return (o.name || '').indexOf(q) >= 0 || (o.pinyin || '').indexOf(q) >= 0 ||
          (o.couple || '').indexOf(q) >= 0 || (o.luShu || '').indexOf(q) >= 0 ||
          (o.summary || '').indexOf(q) >= 0;
      },
      row: function (o) {
        return { title: o.name, badge: o.code, sub: o.group + ' · ' + o.time + ' · ' + o.total + '穴' };
      },
      detail: function (o) {
        return '<h3 class="kb-d-title">' + esc(o.name) + ' <span class="kb-d-code">' + esc(o.code) + '</span></h3>' +
          '<div class="kb-d-meta">' +
          kv('分类', o.group) + kv('表里相合', o.couple) + kv('流注时辰', o.time) +
          kv('本经穴数', o.total + ' 穴') + kv('脏腑络属', o.luShu) +
          '</div>' +
          '<div class="kb-d-sec"><div class="kb-d-h">主治概要</div><p>' + esc(o.summary) + '</p></div>';
      },
      visual: function (o) {
        var code = MERIDIAN_IMG[o.code];
        if (code) {
          return '<div class="kb-vis"><div class="kb-vis-cap">经络循行图（教材标准图）</div>' +
            '<img class="kb-merid-img" src="vendor/img/meridians/' + code +
            '.jpg" alt="' + esc(o.name) + ' 循行图" loading="lazy" ' +
            'onerror="this.style.display=\'none\'">' +
            (window.BodyMap ? '<div class="kb-vis-cap">循行路线（气血流注示意）</div>' +
            BodyMap.build(BodyMap.viewOf(o.code) || 'front', o.code) : '') + '</div>';
        }
        if (!window.BodyMap) return '';
        var view = BodyMap.viewOf(o.code);
        if (!view) return '';
        return '<div class="kb-vis"><div class="kb-vis-cap">循行路线（气血流注示意 · ' +
          (view === 'back' ? '背面' : '正面') + '）</div>' + BodyMap.build(view, o.code) + '</div>';
      }
    },

    acupoint: {
      label: '穴位',
      groups: ['手太阴肺经', '手阳明大肠经', '足阳明胃经', '足太阴脾经', '手少阴心经', '手太阳小肠经',
        '足太阳膀胱经', '足少阴肾经', '手厥阴心包经', '手少阳三焦经', '足少阳胆经', '足厥阴肝经',
        '任脉', '督脉', '经外奇穴'],
      data: function () { return window.ACUPOINT_DATA || []; },
      groupOf: function (o) { return MERIDIAN_NAMES[o.m] || o.m; },
      match: function (o, q) {
        q = q.toLowerCase();
        return (o.n || '').indexOf(q) >= 0 || (o.p || '').indexOf(q) >= 0 ||
          (o.c || '').indexOf(q) >= 0 || (MERIDIAN_NAMES[o.m] || '').indexOf(q) >= 0 ||
          (o.l || '').indexOf(q) >= 0 || (o.i || '').indexOf(q) >= 0;
      },
      row: function (o) {
        return { title: o.n, badge: o.c, sub: (MERIDIAN_NAMES[o.m] || o.m) + ' · ' + o.p };
      },
      detail: function (o) {
        return '<h3 class="kb-d-title">' + esc(o.n) + ' <span class="kb-d-code">' + esc(o.c) + '</span></h3>' +
          '<div class="kb-d-meta">' +
          kv('归经', MERIDIAN_NAMES[o.m] || o.m) + kv('国际编号', o.c) + kv('拼音', o.p) +
          '</div>' +
          '<div class="kb-d-sec"><div class="kb-d-h">定位</div><p>' + esc(o.l) + '</p></div>' +
          '<div class="kb-d-sec"><div class="kb-d-h">主治</div><p>' + esc(o.i) + '</p></div>';
      },
      visual: function (o) {
        if (!window.BodyMap || !BodyMap.viewOf(o.m)) return '';
        var view = BodyMap.viewOf(o.m);
        var pt = BodyMap.sample(o.m, acuFrac(o));
        return '<div class="kb-vis"><div class="kb-vis-cap">穴位体表定位（' +
          (view === 'back' ? '背面' : '正面') + '）</div>' +
          BodyMap.build(view, o.m, { point: pt ? { x: pt.x, y: pt.y, name: o.n } : null }) + '</div>';
      }
    },

    herb: {
      label: '中药',
      groups: ['解表', '清热', '泻下', '祛风湿', '化湿', '利水渗湿', '温里', '理气', '消食', '驱虫',
        '止血', '活血化瘀', '化痰止咳', '安神', '平肝息风', '开窍', '补虚', '收涩', '外用'],
      data: function () { return window.HERB_DATA || []; },
      groupOf: function (o) { return o.c; },
      match: function (o, q) {
        q = q.toLowerCase();
        return (o.n || '').indexOf(q) >= 0 || (o.p || '').indexOf(q) >= 0 ||
          (o.x || '').indexOf(q) >= 0 || (o.g || '').indexOf(q) >= 0 || (o.c || '').indexOf(q) >= 0;
      },
      row: function (o) {
        var extra = o.t ? ' · 有毒' : '';
        return { title: o.n, badge: o.c, sub: o.x + ' · 常 ' + o.d + 'g' + extra };
      },
      detail: function (o) {
        var special = o.s ? ('（' + o.s + '）') : '';
        var tox = o.t ? ' <span class="kb-d-tox">有毒·慎用</span>' : '';
        return '<h3 class="kb-d-title">' + esc(o.n) + tox + ' <span class="kb-d-code">' + esc(o.c) + '</span></h3>' +
          '<div class="kb-d-meta">' +
          kv('分类', o.c) + kv('性味', o.x) + kv('药典用量', o.r + ' g') + kv('临床常量', o.d + ' g') +
          (o.s ? kv('用法', o.s) : '') +
          '</div>' +
          '<div class="kb-d-sec"><div class="kb-d-h">功效</div><p>' + esc(o.g) + special + '</p></div>';
      },
      visual: function (o) {
        if (!o.p) return '';
        return '<div class="kb-vis"><div class="kb-vis-cap">饮片实物</div>' +
          '<div class="kb-herb"><img class="kb-herb-img" src="vendor/img/herbs/' + o.p +
          '.jpg" alt="' + esc(o.n) + ' 饮片实物" loading="lazy" ' +
          'onerror="this.parentNode.classList.add(\'kb-herb-miss\')"></div></div>';
      }
    },

    formula: {
      label: '方剂',
      groups: ['解表', '泻下', '和解', '清热', '祛暑', '温里', '补益', '固涩', '安神', '理气',
        '理血', '治风', '治燥', '祛湿', '祛痰', '消食'],
      data: function () { return window.FORMULA_DATA || []; },
      groupOf: function (o) { return o.c; },
      match: function (o, q) {
        q = q.toLowerCase();
        return (o.n || '').indexOf(q) >= 0 || (o.p || '').indexOf(q) >= 0 ||
          (o.g || '').indexOf(q) >= 0 || (o.i || '').indexOf(q) >= 0 || (o.cp || '').indexOf(q) >= 0 ||
          (o.s || '').indexOf(q) >= 0;
      },
      row: function (o) {
        return { title: o.n, badge: o.c, sub: '出处：' + o.s };
      },
      detail: function (o) {
        return '<h3 class="kb-d-title">' + esc(o.n) + ' <span class="kb-d-code">' + esc(o.c) + '</span></h3>' +
          '<div class="kb-d-meta">' + kv('分类', o.c) + kv('出处', o.s) + '</div>' +
          '<div class="kb-d-sec"><div class="kb-d-h">功用</div><p>' + esc(o.g) + '</p></div>' +
          '<div class="kb-d-sec"><div class="kb-d-h">主治</div><p>' + esc(o.i) + '</p></div>' +
          '<div class="kb-d-sec"><div class="kb-d-h">组成</div><p class="kb-d-cp">' + esc(o.cp) + '</p></div>';
      }
    }
  };

  var state = { cat: 'meridian', q: '', group: '' };
  var els = {};

  function buildFilter() {
    var cat = CATS[state.cat];
    var sel = els.filter;
    sel.innerHTML = '<option value="">全部' + cat.label + '</option>';
    (cat.groups || []).forEach(function (g) {
      var op = document.createElement('option');
      op.value = g; op.textContent = g;
      sel.appendChild(op);
    });
    if (state.group) sel.value = state.group;
  }

  function render() {
    var cat = CATS[state.cat];
    var all = cat.data();
    var q = (state.q || '').trim().toLowerCase();
    var list = all.filter(function (o) {
      if (state.group && cat.groupOf(o) !== state.group) return false;
      if (q && !cat.match(o, q)) return false;
      return true;
    });
    els.list.innerHTML = '';
    if (!list.length) {
      els.list.innerHTML = '<p class="kb-empty">未找到匹配的内容，换个关键词试试。</p>';
    } else {
      var frag = document.createDocumentFragment();
      list.forEach(function (o) {
        var r = cat.row(o);
        var div = document.createElement('button');
        div.type = 'button';
        div.className = 'kb-row';
        div.innerHTML =
          '<span class="kb-row-badge">' + esc(r.badge) + '</span>' +
          '<span class="kb-row-main"><span class="kb-row-title">' + esc(r.title) + '</span>' +
          '<span class="kb-row-sub">' + esc(r.sub) + '</span></span>' +
          '<span class="kb-row-arrow">›</span>';
        div.addEventListener('click', function () { openDetail(o); });
        frag.appendChild(div);
      });
      els.list.appendChild(frag);
    }
    els.count.textContent = '共 ' + list.length + ' 条';
  }

  function openDetail(o) {
    var cat = CATS[state.cat];
    var modal = document.getElementById('detail-modal');
    var content = document.getElementById('detail-content');
    if (!modal || !content) return;
    var vis = cat.visual ? cat.visual(o) : '';
    content.innerHTML = '<div class="kb-detail">' + vis + cat.detail(o) + '</div>';
    modal.classList.remove('hidden');
  }

  function setCat(cat) {
    if (!CATS[cat]) return;
    state.cat = cat; state.group = ''; state.q = '';
    if (els.search) els.search.value = '';
    document.querySelectorAll('.kb-tab').forEach(function (b) {
      b.classList.toggle('active', b.dataset.cat === cat);
    });
    buildFilter();
    render();
  }

  function init() {
    els.tabs = document.getElementById('kb-tabs');
    els.search = document.getElementById('kb-search');
    els.filter = document.getElementById('kb-filter');
    els.list = document.getElementById('kb-list');
    els.count = document.getElementById('kb-count');
    if (!els.tabs || !els.list) return;
    if (window.BodyMap) BodyMap.init(); // 预建隐藏 SVG，供人体图定位/动画

    els.tabs.addEventListener('click', function (e) {
      var btn = e.target.closest('.kb-tab');
      if (btn) setCat(btn.dataset.cat);
    });
    if (els.search) els.search.addEventListener('input', function () {
      state.q = els.search.value; render();
    });
    if (els.filter) els.filter.addEventListener('change', function () {
      state.group = els.filter.value; render();
    });

    setCat('meridian'); // 默认显示经络
  }

  window.Knowledge = { init: init };
})();
