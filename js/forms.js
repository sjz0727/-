/* forms.js — 患者录入 / 编辑表单
 * 收集字段、校验必填、保存或更新，挂载到 window.Forms。
 */
(function () {
  'use strict';

  var form = null;
  var msgEl = null;
  var editingId = null;
  var followUpMode = false;   // true = 复诊模式：省略住址/过敏史，沿用基本信息
  var currentName = null;     // 当前病历对应的患者姓名，用于「引用」检索历次就诊

  var FIELDS = [
    'name', 'gender', 'age', 'visitDate', 'phone',
    'occupation', 'address', 'allergy', 'tags',
    'chiefComplaint', 'presentIllness', 'pastHistory', 'physicalExam', 'tongue', 'pulse',
    'syndrome', 'therapy', 'diagnosis', 'auxExam',
    'points', 'manipulation', 'retain', 'course',
    'vas', 'sleepScore', 'digestionScore', 'moodScore'
  ];

  /* 标签：表单里是逗号/顿号/空格分隔的字符串，存储为字符串数组 */
  function splitTags(s) {
    if (Array.isArray(s)) return s.map(function (x) { return String(x).trim(); }).filter(Boolean);
    return (s || '').toString().split(/[,，、\s]+/).map(function (x) { return x.trim(); }).filter(Boolean);
  }

  function todayStr() {
    var d = new Date();
    var m = ('0' + (d.getMonth() + 1)).slice(-2);
    var day = ('0' + d.getDate()).slice(-2);
    return d.getFullYear() + '-' + m + '-' + day;
  }

  function collect() {
    var p = {};
    // 直接读 .value：复诊模式下姓名/性别/年龄被锁定（性别用 disabled，FormData 会跳过），
    // 用 .value 仍可取到锁定字段的值，避免提交时丢失。
    FIELDS.forEach(function (k) {
      var el = form.elements[k];
      p[k] = (el ? el.value : '').toString().trim();
    });
    p.age = p.age === '' ? null : Number(p.age);
    if (!p.visitDate) p.visitDate = todayStr();
    p.tags = splitTags(p.tags);   // 字符串 → 数组，便于列表筛选与展示

    // 治疗栏目（10 个类目的勾选与明细）
    if (window.Treatment) {
      p.treatment = Treatment.collect();
      // 未勾选针灸时，不保留残留的选穴/手法/留针，避免脏数据
      if (!p.treatment.acupuncture || !p.treatment.acupuncture.on) {
        p.points = ''; p.manipulation = ''; p.retain = '';
      } else {
        p.points = p.treatment.acupuncture.points || '';
        p.manipulation = p.treatment.acupuncture.manipulation || '';
        p.retain = p.treatment.acupuncture.retain || '';
      }
    }

    // 疗效随访评分：未勾选「本次记录」则不保存（避免默认值被当成真实评分）
    var effChk = form.elements['eff-record'];
    if (!effChk || !effChk.checked) {
      p.vas = null; p.sleepScore = null; p.digestionScore = null; p.moodScore = null;
    } else {
      ['vas', 'sleepScore', 'digestionScore', 'moodScore'].forEach(function (k) {
        p[k] = (p[k] || '') === '' ? null : Number(p[k]);
      });
    }
    p.visitType = followUpMode ? '复诊' : '初诊';
    return p;
  }

  /* 复诊模式：隐藏「主诉」「住址」「过敏史」「既往史」字段（住址/过敏史/既往史数据仍保留，见 startFollowUp） */
  function applyFollowUpMode() {
    var addr = document.getElementById('field-address');
    var alg = document.getElementById('field-allergy');
    var ph = document.getElementById('field-pasthistory');
    var cc = document.getElementById('field-chiefcomplaint');
    var hint = document.getElementById('followup-hint');
    // 复诊模式：姓名 / 性别 / 年龄 / 职业锁定为不可修改（沿用初诊患者基本信息）
    // select 无 readonly 语义，用 disabled；其它输入框用 readOnly；视觉灰显由 .locked 控制。
    var lockFields = ['name', 'gender', 'age', 'occupation'];
    if (form) {
      lockFields.forEach(function (k) {
        var el = form.elements[k];
        if (!el) return;
        if (followUpMode) {
          if (el.tagName === 'SELECT') el.disabled = true;
          else el.readOnly = true;
          el.classList.add('locked');
        } else {
          if (el.tagName === 'SELECT') el.disabled = false;
          else el.readOnly = false;
          el.classList.remove('locked');
        }
      });
    }
    if (followUpMode) {
      if (addr) addr.hidden = true;
      if (alg) alg.hidden = true;
      if (ph) ph.hidden = true;
      if (cc) cc.hidden = true;
      if (hint) hint.hidden = false;
      if (form) form.classList.add('mode-followup');
    } else {
      if (addr) addr.hidden = false;
      if (alg) alg.hidden = false;
      if (ph) ph.hidden = false;
      if (cc) cc.hidden = false;
      if (hint) hint.hidden = true;
      if (form) form.classList.remove('mode-followup');
    }
  }

  /* 由详情弹窗「添加复诊」调用：带入患者基本信息，打开复诊病历表单 */
  function startFollowUp(source) {
    if (!source) return;
    resetForm();
    followUpMode = true;
    currentName = source.name || null;   // 供「引用」检索该患者历次就诊
    var set = function (k, v) { if (form.elements[k] && v != null) form.elements[k].value = v; };
    set('name', source.name);
    set('gender', source.gender);
    set('age', source.age != null ? source.age : '');
    set('phone', source.phone);
    set('occupation', source.occupation);
    // 过敏史：从初诊记录沿用（字段隐藏但保留数据，保障用药安全）
    set('allergy', source.allergy);
    // 标签：从初诊记录沿用（如「医保」「复诊重点」），可改
    set('tags', (source.tags && source.tags.join) ? source.tags.join('、') : (source.tags || ''));
    // 既往史：从初诊记录沿用（字段隐藏但保留数据）
    set('pastHistory', source.pastHistory);
    // 辨证 / 治法 / 诊断 / 辅助检查 / 体格检查：从初诊记录自动沿用（可改）
    set('syndrome', source.syndrome);
    set('therapy', source.therapy);
    set('diagnosis', source.diagnosis);
    set('auxExam', source.auxExam);
    set('physicalExam', source.physicalExam);
    set('visitDate', todayStr());
    applyFollowUpMode();
    // 治疗栏目（穴位 / 中药 / 治疗项目）：自动沿用初诊方案，可改
    if (window.Treatment) Treatment.load(source);
    setTitle('复诊病历：' + (source.name || ''));
    showMsg('已带入患者基本信息，姓名/性别/年龄/职业已锁定不可修改，主诉/住址/过敏史/既往史已省略；辨证、治法、诊断、辅助检查、体格检查及治疗方案已自动沿用初诊（可改）。请填写本次复诊的现病史、舌脉等。', true);
    if (window.App) App.go('add');
  }

  function showMsg(text, ok) {
    msgEl.textContent = text;
    msgEl.className = 'form-msg ' + (ok ? 'ok' : 'err');
  }

  function setTitle(text) {
    var t = document.getElementById('add-title');
    if (t) t.textContent = text;
  }

  function resetForm() {
    form.reset();
    ImgMgr.reset();
    if (window.Treatment) Treatment.reset();
    editingId = null;
    followUpMode = false;
    currentName = null;
    applyFollowUpMode();
    form.elements['visitDate'].value = todayStr();
    // 疗效随访区块复位
    var effChk = form.elements['eff-record'];
    if (effChk) effChk.checked = false;
    var effGrid = document.getElementById('eff-grid');
    if (effGrid) effGrid.hidden = true;
    ['vas', 'sleepScore', 'digestionScore', 'moodScore'].forEach(function (k) {
      var out = document.getElementById(k + '-val');
      if (out) out.textContent = '—';
    });
    setTitle('新增患者病历');
    showMsg('', true);
  }

  function submit(e) {
    e.preventDefault();
    var p = collect();
    if (!p.name) { showMsg('请填写患者姓名', false); return; }
    if (!p.gender) { showMsg('请选择性别', false); return; }
    if (p.age === null || isNaN(p.age) || p.age < 0) { showMsg('请填写有效的年龄', false); return; }

    p.images = ImgMgr.getImages();

    var wasEditing = !!editingId;

    // 保存成功后：清空表单 → 返回患者总览 → 刷新列表并高亮该条
    var done = function (savedId) {
      resetForm();
      if (window.App) App.go('list');
      if (window.List) List.refresh(savedId);
      if (window.Stats) Stats.refresh();
      if (window.App) {
        App.toast(wasEditing
          ? '「' + p.name + '」的病历已更新'
          : '已保存「' + p.name + '」的病历');
      }
    };

    if (editingId) {
      p.id = editingId;
      DB.updatePatient(p).then(function () { done(p.id); }).catch(function (err) {
        showMsg('保存失败：' + err.message, false);
      });
    } else {
      DB.addPatient(p).then(function (saved) {
        done(saved && saved.id);
      }).catch(function (err) {
        showMsg('保存失败：' + err.message, false);
      });
    }
  }

  // 由列表页"编辑"调用：填充表单并切换到录入页
  function loadForEdit(patient) {
    if (!patient) return;
    editingId = patient.id;
    currentName = patient.name || null;   // 供「引用」检索该患者历次就诊
    FIELDS.forEach(function (k) {
      if (form.elements[k]) form.elements[k].value = patient[k] != null ? patient[k] : '';
    });
    // 标签：数组 → 顿号分隔字符串回填输入框
    if (form.elements['tags']) {
      form.elements['tags'].value = Array.isArray(patient.tags) ? patient.tags.join('、') : (patient.tags || '');
    }
    // 编辑复诊记录时同样隐藏住址/过敏史（数据已带入）
    followUpMode = (patient.visitType === '复诊');
    applyFollowUpMode();
    if (window.Treatment) Treatment.load(patient);
    // 疗效随访：若记录含评分则自动展开区块并回填数值
    var hasEff = patient.vas != null || patient.sleepScore != null ||
      patient.digestionScore != null || patient.moodScore != null;
    var effChk = form.elements['eff-record'];
    var effGrid = document.getElementById('eff-grid');
    if (effChk) effChk.checked = hasEff;
    if (effGrid) effGrid.hidden = !hasEff;
    ['vas', 'sleepScore', 'digestionScore', 'moodScore'].forEach(function (k) {
      var out = document.getElementById(k + '-val');
      if (out) out.textContent = (patient[k] != null) ? patient[k] : '—';
    });
    ImgMgr.loadImages(patient.images);
    setTitle((followUpMode ? '编辑复诊病历：' : '编辑病历：') + (patient.name || ''));
    showMsg('', true);
    if (window.App) App.go('add');
  }

  function init() {
    form = document.getElementById('patient-form');
    msgEl = document.getElementById('form-msg');
    followUpMode = false;
    applyFollowUpMode();
    if (window.Treatment) Treatment.init(); // 必须先渲染治疗面板，后续才能取到其中的字段
    ImgMgr.init(
      document.getElementById('image-input'),
      document.getElementById('image-preview'),
      document.getElementById('camera-input'),
      document.getElementById('image-status')
    );
    if (window.OCR) {
      OCR.init(
        document.getElementById('ocr-camera'),
        document.getElementById('ocr-image'),
        document.getElementById('ocr-status')
      );
    }
    if (window.Phrases) Phrases.init();
    // 「引用」按钮：现病史/体格检查/舌象/脉象/辨证/治法/诊断/辅助检查，复制该患者历次就诊的对应字段
    var REF_LABELS = {
      presentIllness: '现病史', physicalExam: '体格检查',
      tongue: '舌象', pulse: '脉象',
      syndrome: '辨证分型', therapy: '治法',
      diagnosis: '诊断', auxExam: '辅助检查'
    };
    Array.prototype.forEach.call(form.querySelectorAll('.ref-btn'), function (btn) {
      var fname = btn.getAttribute('data-ref');
      var flabel = REF_LABELS[fname] || fname;
      btn.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        openQuote(fname, flabel);
      });
    });
    form.addEventListener('submit', submit);
    document.getElementById('reset-btn').addEventListener('click', function () {
      setTimeout(resetForm, 0); // 等原生 reset 完成
    });
    form.elements['visitDate'].value = todayStr();

    // 疗效随访：滑块数值实时显示 + 「本次记录」开关控制显隐
    var effChk = form.elements['eff-record'];
    var effGrid = document.getElementById('eff-grid');
    if (effChk && effGrid) {
      effChk.addEventListener('change', function () { effGrid.hidden = !effChk.checked; });
    }
    ['vas', 'sleepScore', 'digestionScore', 'moodScore'].forEach(function (k) {
      var inp = form.elements[k];
      var out = document.getElementById(k + '-val');
      if (inp && out) inp.addEventListener('input', function () { out.textContent = inp.value; });
    });
  }

  /* ---------- 现病史 / 体格检查「引用」：复制该患者历次就诊的对应字段 ---------- */
  var quoteOverlay = null;

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function ensureQuoteOverlay() {
    if (quoteOverlay) return quoteOverlay;
    var ov = document.createElement('div');
    ov.className = 'quote-overlay hidden';
    ov.innerHTML =
      '<div class="quote-pop">' +
        '<div class="quote-head"><span id="quote-title"></span>' +
          '<button type="button" class="quote-close" aria-label="关闭">×</button></div>' +
        '<div class="quote-list" id="quote-list"></div>' +
      '</div>';
    document.body.appendChild(ov);
    ov.addEventListener('click', function (e) { if (e.target === ov) closeQuote(); });
    ov.querySelector('.quote-close').addEventListener('click', closeQuote);
    quoteOverlay = ov;
    return ov;
  }

  function closeQuote() { if (quoteOverlay) quoteOverlay.classList.add('hidden'); }

  // 弹出该患者历次就诊列表，供选取某一就诊的 fieldName 文本
  function openQuote(fieldName, fieldLabel) {
    var ov = ensureQuoteOverlay();
    var title = ov.querySelector('#quote-title');
    title.textContent = '引用「' + fieldLabel + '」— 选择既往病历';
    var list = ov.querySelector('#quote-list');
    list.innerHTML = '';
    if (!currentName) {
      list.innerHTML = '<p class="quote-empty">未识别到患者姓名，无法检索既往病历。请通过「添加复诊」进入，或先填写姓名。</p>';
      ov.classList.remove('hidden');
      return;
    }
    DB.getAllPatients().then(function (all) {
      var visits = (all || []).filter(function (p) { return p.name === currentName; })
        .filter(function (p) { return p.id !== editingId; })   // 排除正在编辑的本条
        .sort(function (a, b) { return (a.visitDate || '').localeCompare(b.visitDate || ''); });
      if (!visits.length) {
        list.innerHTML = '<p class="quote-empty">未找到「' + escapeHtml(currentName) + '」的既往病历。</p>';
        ov.classList.remove('hidden');
        return;
      }
      visits.forEach(function (v) {
        var text = (v[fieldName] || '').toString();
        var item = document.createElement('button');
        item.type = 'button';
        item.className = 'quote-item';
        var date = v.visitDate || '日期不详';
        var type = v.visitType || '就诊';
        var diag = v.diagnosis || '（未填诊断）';
        var prev = text ? text : '（该次「' + fieldLabel + '」为空）';
        if (prev.length > 90) prev = prev.slice(0, 90) + '…';
        item.innerHTML =
          '<span class="qi-meta">' + escapeHtml(date) + ' · ' + escapeHtml(type) + '</span>' +
          '<span class="qi-diag">' + escapeHtml(diag) + '</span>' +
          '<span class="qi-prev">' + escapeHtml(prev) + '</span>';
        item.addEventListener('click', function () {
          insertField(fieldName, text);
          closeQuote();
        });
        list.appendChild(item);
      });
      ov.classList.remove('hidden');
    });
  }

  // 将引用的文本写入对应字段：空白则直接填入，已有内容则追加在下方
  function insertField(fieldName, text) {
    if (!text) {
      if (window.App) App.toast('该次病历的「' + fieldName + '」为空，未引用');
      return;
    }
    var el = form.elements[fieldName];
    if (!el) return;
    var cur = el.value || '';
    if (cur.trim() === '') {
      el.value = text;
    } else {
      el.value = cur.replace(/\s+$/, '') + '\n' + text;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    if (window.App) App.toast('已引用到「' + fieldName + '」栏（如已含内容则追加在下方）');
  }

  window.Forms = { init: init, loadForEdit: loadForEdit, resetForm: resetForm, startFollowUp: startFollowUp };
})();
