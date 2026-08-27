/* list.js — 患者列表、搜索筛选、详情查看、编辑、删除
 * 挂载到 window.List。
 */
(function () {
  'use strict';

  var listEl, searchName, filterGender, filterFrom, filterTo, clearBtn, filterTag;
  var statsEl, subEl;
  var modal, modalContent, modalClose;
  var current = [];
  var holdingUrls = [];
  var highlightId = null;
  var currentDetailId = null;

  function fmtDate(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    if (isNaN(d)) return '';
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  /* 就诊日期（统一成 YYYY-MM-DD 字符串） */
  function visitOf(p) {
    return p.visitDate || fmtDate(p.createdAt) || '';
  }

  /* 相对日期描述，如「今天」「3天前」 */
  function relDay(dateStr) {
    if (!dateStr) return '';
    var t = new Date(dateStr + 'T00:00:00').getTime();
    if (isNaN(t)) return dateStr;
    var today = new Date(todayStr() + 'T00:00:00').getTime();
    var diff = Math.round((today - t) / 86400000);
    if (diff === 0) return '今天';
    if (diff === 1) return '昨天';
    if (diff > 1 && diff <= 30) return diff + '天前';
    if (diff < 0) return dateStr; // 未来日期直接显示
    return dateStr;
  }

  /* 患者状态：今日就诊 / 复诊 / 初诊 —— 复诊记录以 visitType 为准，否则同名多条记录中最早一条为初诊 */
  function statusOf(p, nameCount) {
    if (p.visitType === '复诊') return { text: '复诊', cls: 'repeat' };
    var v = visitOf(p);
    if (v === todayStr()) return { text: '今日就诊', cls: 'today' };
    if ((nameCount[p.name] || 0) > 1) {
      var earliest = current.filter(function (x) { return x.name === p.name; })
        .sort(function (a, b) { return (a.visitDate || '').localeCompare(b.visitDate || ''); })[0];
      return (earliest && earliest.id === p.id)
        ? { text: '初诊', cls: 'first' }
        : { text: '复诊', cls: 'repeat' };
    }
    return { text: '初诊', cls: 'first' };
  }

  function init() {
    listEl = document.getElementById('patient-list');
    searchName = document.getElementById('search-name');
    filterGender = document.getElementById('filter-gender');
    filterFrom = document.getElementById('filter-from');
    filterTo = document.getElementById('filter-to');
    filterTag = document.getElementById('filter-tag');
    clearBtn = document.getElementById('clear-filter');
    statsEl = document.getElementById('overview-stats');
    subEl = document.getElementById('overview-sub');

    searchName.addEventListener('input', applyAndRender);
    filterGender.addEventListener('change', applyAndRender);
    if (filterTag) filterTag.addEventListener('change', applyAndRender);
    filterFrom.addEventListener('change', applyAndRender);
    filterTo.addEventListener('change', applyAndRender);
    clearBtn.addEventListener('click', function () {
      searchName.value = ''; filterGender.value = '';
      if (filterTag) filterTag.value = '';
      filterFrom.value = ''; filterTo.value = '';
      applyAndRender();
    });

    modal = document.getElementById('detail-modal');
    modalContent = document.getElementById('detail-content');
    modalClose = document.getElementById('modal-close');
    modalClose.addEventListener('click', closeModal);
    modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
  }

  function refresh(focusId) {
    if (focusId) highlightId = focusId;
    return DB.getAllPatients().then(function (list) {
      current = list;
      renderOverview();
      refreshTagFilter();
      applyAndRender();
    });
  }

  /* 标签筛选下拉：汇总全部患者去重后的标签 */
  function refreshTagFilter() {
    if (!filterTag) return;
    var cur = filterTag.value;
    var set = {};
    current.forEach(function (p) {
      (p.tags || []).forEach(function (t) { set[t] = true; });
    });
    var tags = Object.keys(set).sort();
    filterTag.innerHTML = '<option value="">全部标签</option>';
    tags.forEach(function (t) {
      var o = document.createElement('option');
      o.value = t; o.textContent = t;
      filterTag.appendChild(o);
    });
    if (cur && set[cur]) filterTag.value = cur;   // 数据刷新后保留当前选择
  }

  /* 顶部概览：总人数 / 今日就诊 / 本月人次 / 复诊人数 */
  function renderOverview() {
    if (!statsEl) return;
    var today = todayStr();
    var month = today.slice(0, 7);

    var nameSet = {}, todayCount = 0, monthCount = 0, repeatNames = {};
    current.forEach(function (p) {
      var v = visitOf(p);
      if (v === today) todayCount++;
      if (v.slice(0, 7) === month) monthCount++;
      if (p.name) {
        nameSet[p.name] = (nameSet[p.name] || 0) + 1;
        if (nameSet[p.name] > 1) repeatNames[p.name] = true;
      }
    });

    var stats = [
      { num: Object.keys(nameSet).length, label: '在册患者' },
      { num: todayCount, label: '今日就诊' },
      { num: monthCount, label: '本月人次' },
      { num: Object.keys(repeatNames).length, label: '复诊患者' }
    ];

    statsEl.innerHTML = '';
    stats.forEach(function (s) {
      var box = document.createElement('div');
      box.className = 'ov-stat';
      var n = document.createElement('div'); n.className = 'ov-num'; n.textContent = s.num;
      var l = document.createElement('div'); l.className = 'ov-label'; l.textContent = s.label;
      box.appendChild(n); box.appendChild(l);
      statsEl.appendChild(box);
    });

    if (subEl) {
      subEl.textContent = current.length
        ? '共 ' + current.length + ' 条病历记录，按就诊日期由近及远排列'
        : '还没有患者记录，点击右下角「＋」开始录入';
    }
  }

  function applyAndRender() {
    var kw = (searchName.value || '').trim().toLowerCase();
    var g = filterGender.value || '';
    var tag = filterTag ? (filterTag.value || '') : '';
    var from = filterFrom.value || '';
    var to = filterTo.value || '';
    var filtered = current.filter(function (p) {
      if (g && p.gender !== g) return false;
      if (tag && (p.tags || []).indexOf(tag) < 0) return false;
      if (from && (p.visitDate || '') < from) return false;
      if (to && (p.visitDate || '') > to) return false;
      if (kw) {
        var hay = [p.name, p.diagnosis, p.syndrome, p.chiefComplaint, (p.tags || []).join(' '),
          window.Treatment ? Treatment.searchText(p) : p.points]
          .join(' ').toLowerCase();
        if (hay.indexOf(kw) < 0) return false;
      }
      return true;
    });
    renderList(filtered);
  }

  function renderList(list) {
    listEl.innerHTML = '';

    if (!list.length) {
      var empty = document.createElement('div');
      empty.className = 'empty-state';
      var hasAny = current.length > 0;
      var icon = document.createElement('div');
      icon.className = 'es-icon';
      icon.textContent = hasAny ? '🔍' : '🗂️';
      var tip = document.createElement('p');
      tip.className = 'es-title';
      tip.textContent = hasAny ? '没有符合条件的患者' : '还没有患者记录';
      var desc = document.createElement('p');
      desc.className = 'es-desc';
      desc.textContent = hasAny ? '试试调整搜索关键词或筛选条件。' : '点击下方按钮，录入第一位患者的病历。';
      empty.appendChild(icon); empty.appendChild(tip); empty.appendChild(desc);
      if (!hasAny) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-primary';
        btn.textContent = '＋ 录入第一位患者';
        btn.addEventListener('click', function () { if (window.App) App.openAdd(true); });
        empty.appendChild(btn);
      }
      listEl.appendChild(empty);
      return;
    }

    // 统计同名次数，用于判断初诊/复诊
    var nameCount = {};
    current.forEach(function (p) {
      if (p.name) nameCount[p.name] = (nameCount[p.name] || 0) + 1;
    });

    list.forEach(function (p) {
      var card = document.createElement('div');
      card.className = 'patient-card';
      if (highlightId && p.id === highlightId) card.classList.add('flash');

      var head = document.createElement('div');
      head.className = 'pc-head';

      // 姓氏头像
      var avatar = document.createElement('span');
      avatar.className = 'pc-avatar' + (p.gender === '女' ? ' female' : '');
      avatar.textContent = (p.name || '?').trim().charAt(0);

      var info = document.createElement('div');
      info.className = 'pc-info';
      var title = document.createElement('div');
      title.className = 'pc-name';
      title.textContent = p.name || '未命名';
      var sub = document.createElement('div');
      sub.className = 'pc-sub';
      sub.textContent = (p.gender || '-') + ' · ' + (p.age != null ? p.age + '岁' : '年龄未填') +
        ' · ' + relDay(visitOf(p));
      info.appendChild(title); info.appendChild(sub);

      var st = statusOf(p, nameCount);
      var badge = document.createElement('span');
      badge.className = 'pc-status ' + st.cls;
      badge.textContent = st.text;

      head.appendChild(avatar); head.appendChild(info); head.appendChild(badge);

      var diag = document.createElement('div');
      diag.className = 'pc-diag';
      diag.textContent = '诊断：' + (p.diagnosis || '未填写');

      // 辨证 / 选穴摘要，便于快速回忆病情
      var extraText = [];
      if (p.syndrome) extraText.push('辨证：' + p.syndrome);
      if (p.points) extraText.push('选穴：' + p.points);
      if (extraText.length) {
        var extra = document.createElement('div');
        extra.className = 'pc-extra';
        extra.textContent = extraText.join('　|　');
        diag.appendChild(extra);
      }

      // 本次治疗项目标签
      var txNames = window.Treatment ? Treatment.selectedNames(p) : [];
      if (txNames.length) {
        var txWrap = document.createElement('div');
        txWrap.className = 'pc-tx';
        txNames.forEach(function (n) {
          var tag = document.createElement('span');
          tag.className = 'pc-tx-tag';
          tag.textContent = n;
          txWrap.appendChild(tag);
        });
        diag.appendChild(txWrap);
      }

      // 患者标签（自行分类，如「医保」「复诊重点」）
      if (p.tags && p.tags.length) {
        var tagWrap = document.createElement('div');
        tagWrap.className = 'pc-tags';
        p.tags.forEach(function (t) {
          var tg = document.createElement('span');
          tg.className = 'pc-tag';
          tg.textContent = t;
          tagWrap.appendChild(tg);
        });
        diag.appendChild(tagWrap);
      }

      var foot = document.createElement('div');
      foot.className = 'pc-foot';
      var imgCount = (p.images && p.images.length) ? '🖼 ' + p.images.length + ' 张' : '无图片';
      var ic = document.createElement('span');
      ic.className = 'pc-img';
      ic.textContent = imgCount;
      foot.appendChild(ic);

      var btns = document.createElement('div');
      btns.className = 'pc-btns';
      var viewBtn = document.createElement('button');
      viewBtn.className = 'btn-small'; viewBtn.textContent = '查看';
      viewBtn.addEventListener('click', function (e) { e.stopPropagation(); openDetail(p.id); });
      var editBtn = document.createElement('button');
      editBtn.className = 'btn-small'; editBtn.textContent = '编辑';
      editBtn.onclick = function (e) { e.stopPropagation(); var full = current.find(function (x) { return x.id === p.id; }); Forms.loadForEdit(full); };
      var delBtn = document.createElement('button');
      delBtn.className = 'btn-small danger'; delBtn.textContent = '删除';
      delBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (confirm('确定删除「' + (p.name || '') + '」的病历？此操作不可撤销。')) {
          DB.deletePatient(p.id).then(function () {
            refresh();
            if (window.Stats) Stats.refresh();
            if (window.App) App.toast('已删除「' + (p.name || '') + '」的病历');
          });
        }
      });
      btns.appendChild(viewBtn); btns.appendChild(editBtn); btns.appendChild(delBtn);
      foot.appendChild(btns);

      card.appendChild(head); card.appendChild(diag); card.appendChild(foot);
      card.addEventListener('click', function () { openDetail(p.id); });
      listEl.appendChild(card);
    });

    // 新增/更新后滚动定位到该条并短暂高亮
    if (highlightId) {
      var flashed = listEl.querySelector('.patient-card.flash');
      if (flashed) {
        flashed.scrollIntoView({ block: 'center', behavior: 'smooth' });
        setTimeout(function () { flashed.classList.remove('flash'); }, 2200);
      }
      highlightId = null;
    }
  }

  function openDetail(id) {
    var p = current.find(function (x) { return x.id === id; });
    if (!p) return;
    currentDetailId = id;
    holdingUrls.forEach(function (u) { URL.revokeObjectURL(u); });
    holdingUrls = [];
    modalContent.innerHTML = '';

    var h = document.createElement('h2');
    h.textContent = p.name + '　' + (p.gender || '') + '　' + (p.age != null ? p.age + '岁' : '');
    modalContent.appendChild(h);
    // 操作区：添加复诊 / 编辑
    var actions = document.createElement('div');
    actions.className = 'detail-actions';
    var fuBtn = document.createElement('button');
    fuBtn.className = 'btn-small followup-add';
    fuBtn.textContent = '＋ 添加复诊';
    fuBtn.addEventListener('click', function () {
      closeModal();
      if (window.Forms) Forms.startFollowUp(p);
    });
    var editBtn2 = document.createElement('button');
    editBtn2.className = 'btn-small';
    editBtn2.textContent = '编辑此记录';
    editBtn2.addEventListener('click', function () {
      closeModal();
      Forms.loadForEdit(p);
    });
    actions.appendChild(fuBtn); actions.appendChild(editBtn2);
    modalContent.appendChild(actions);

    var meta = document.createElement('p');
    meta.className = 'detail-meta';
    meta.textContent = '就诊日期：' + (p.visitDate ? fmtDate(p.visitDate) : fmtDate(p.createdAt)) +
      (p.phone ? '　电话：' + p.phone : '') +
      (p.visitType ? '　· ' + p.visitType : '');
    modalContent.appendChild(meta);

    var rows = [
      ['职业', p.occupation],
      ['标签', (p.tags && p.tags.length) ? p.tags.join('、') : ''],
      ['工作单位/住址', p.address],
      ['过敏史', p.allergy],
      ['主诉', p.chiefComplaint],
      ['现病史', p.presentIllness],
      ['既往史', p.pastHistory],
      ['舌象', p.tongue],
      ['脉象', p.pulse],
      ['辨证', p.syndrome],
      ['治法', p.therapy],
      ['诊断', p.diagnosis],
      ['辅助检查', p.auxExam]
    ];

    // 治疗栏目明细
    var txNames2 = window.Treatment ? Treatment.selectedNames(p) : [];
    if (txNames2.length) rows.push(['治疗项目', txNames2.join('、')]);
    if (window.Treatment) {
      Treatment.detailRows(p).forEach(function (r) { rows.push(r); });
    }
    rows.push(['疗程', p.course]);

    // 疗效随访评分（若有记录）
    var effItems = [];
    if (p.vas != null) effItems.push('VAS 疼痛 ' + p.vas + '/10');
    if (p.sleepScore != null) effItems.push('睡眠 ' + p.sleepScore + '/5');
    if (p.digestionScore != null) effItems.push('二便/消化 ' + p.digestionScore + '/5');
    if (p.moodScore != null) effItems.push('情志 ' + p.moodScore + '/5');
    if (effItems.length) rows.push(['本次疗效评分', effItems.join('　|　')]);

    rows.forEach(function (r) {
      if (!r[1]) return;
      var row = document.createElement('div');
      row.className = 'detail-row';
      var k = document.createElement('span'); k.className = 'dr-key'; k.textContent = r[0];
      var v = document.createElement('span'); v.className = 'dr-val'; v.textContent = r[1];
      row.appendChild(k); row.appendChild(v);
      modalContent.appendChild(row);
    });

    // 该患者历次就诊时间线（同名记录合并，按就诊日期升序）
    var siblings = current.filter(function (x) { return x.name === p.name; })
      .sort(function (a, b) { return (a.visitDate || '').localeCompare(b.visitDate || ''); });
    if (siblings.length > 1) {
      var tlTitle = document.createElement('h3');
      tlTitle.className = 'timeline-title';
      tlTitle.textContent = '「' + p.name + '」历次就诊（' + siblings.length + ' 次）';
      modalContent.appendChild(tlTitle);

      var tl = document.createElement('div');
      tl.className = 'timeline';
      siblings.forEach(function (s) {
        var item = document.createElement('div');
        item.className = 'tl-item' + (s.id === p.id ? ' current' : '');
        var dot = document.createElement('span'); dot.className = 'tl-dot';
        var body = document.createElement('div'); body.className = 'tl-body';
        var when = document.createElement('div'); when.className = 'tl-when';
        when.textContent = fmtDate(s.visitDate) + (s.visitType ? ' · ' + s.visitType : '') + (s.id === p.id ? '（本次）' : '');
        var desc = document.createElement('div'); desc.className = 'tl-desc';
        var parts = [];
        if (s.diagnosis) parts.push('诊断：' + s.diagnosis);
        if (s.vas != null) parts.push('VAS ' + s.vas);
        if (s.sleepScore != null) parts.push('睡眠 ' + s.sleepScore);
        if (s.points) parts.push('选穴：' + s.points);
        desc.textContent = parts.join('　|　') || '（无摘要）';
        body.appendChild(when); body.appendChild(desc);
        item.appendChild(dot); item.appendChild(body);
        tl.appendChild(item);
      });
      modalContent.appendChild(tl);
    }

    // 舌象照片对比时间线：仅当≥2次就诊各自都拍了舌象类照片时展示，便于跨次对比舌象变化
    var tongueTl = renderTongueTimeline(siblings);
    if (tongueTl) modalContent.appendChild(tongueTl);

    if (p.images && p.images.length) {
      var ig = document.createElement('div');
      ig.className = 'detail-images';
      p.images.forEach(function (img) {
        if (!img.blob) return;
        var wrap = document.createElement('figure');
        var url = URL.createObjectURL(img.blob);
        holdingUrls.push(url);
        var im = document.createElement('img');
        im.src = url;
        var cap = document.createElement('figcaption');
        cap.textContent = (img.type || '图片') + (img.caption ? '：' + img.caption : '');
        wrap.appendChild(im); wrap.appendChild(cap);
        ig.appendChild(wrap);
      });
      modalContent.appendChild(ig);
    }

    modal.classList.remove('hidden');
  }

  function closeModal() {
    modal.classList.add('hidden');
    holdingUrls.forEach(function (u) { URL.revokeObjectURL(u); });
    holdingUrls = [];
  }

  /* 舌象照片对比时间线：跨就诊次展示舌象类照片，方便直观对比舌象变化
   * （舌淡红 → 舌淡暗 等）。仅当≥2次就诊各自有舌象照片时才渲染，避免与底部附件列表重复。 */
  function renderTongueTimeline(siblings) {
    if (!siblings || siblings.length < 2) return null;
    var groups = [];
    siblings.forEach(function (s) {
      var imgs = (s.images || []).filter(function (img) {
        return img.blob && img.type && img.type.indexOf('舌') >= 0;
      });
      if (imgs.length) {
        groups.push({
          date: fmtDate(s.visitDate) || fmtDate(s.createdAt),
          visitType: s.visitType,
          isCurrent: s.id === currentDetailId,
          imgs: imgs
        });
      }
    });
    if (groups.length < 2) return null;

    var wrap = document.createElement('div');
    var title = document.createElement('h3');
    title.className = 'timeline-title';
    title.textContent = '舌象照片对比（' + groups.length + ' 次就诊）';
    wrap.appendChild(title);

    groups.forEach(function (g) {
      var item = document.createElement('div');
      item.className = 'tongue-tl-item' + (g.isCurrent ? ' current' : '');

      var date = document.createElement('div');
      date.className = 'tongue-tl-date';
      date.textContent = g.date + (g.visitType ? ' · ' + g.visitType : '') + (g.isCurrent ? '（本次）' : '');

      var imgs = document.createElement('div');
      imgs.className = 'tongue-tl-imgs';
      g.imgs.forEach(function (img) {
        var fig = document.createElement('figure');
        var url = URL.createObjectURL(img.blob);
        holdingUrls.push(url);
        var im = document.createElement('img');
        im.src = url;
        im.alt = img.type || '舌象';
        fig.appendChild(im);
        var cap = document.createElement('figcaption');
        cap.textContent = img.caption || img.type || '舌象';
        fig.appendChild(cap);
        imgs.appendChild(fig);
      });

      item.appendChild(date);
      item.appendChild(imgs);
      wrap.appendChild(item);
    });
    return wrap;
  }

  window.List = { init: init, refresh: refresh };
})();
