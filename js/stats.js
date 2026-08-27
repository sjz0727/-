/* stats.js — 统计报表（原生 Canvas 绘图）
 * 聚合病种分布、就诊趋势、性别、年龄、复诊率，挂载到 window.Stats。
 */
(function () {
  'use strict';

  var lastList = [];   // 缓存最近一次统计的数据，供饼图下钻使用

  var COLORS = ['#2f6f4f', '#3a8fb7', '#d98b2b', '#b5563a', '#6b5b95', '#4a8c5d', '#c0627a', '#7a8c3a', '#a8703c', '#557a8c'];

  function init() {}

  function refresh() {
    return DB.getAllPatients().then(function (list) {
      lastList = list;
      renderSummary(list);
      renderCharts(list);
      renderEffectTrend(list);
    });
  }

  function renderSummary(list) {
    var names = {};
    var imgCount = 0;
    list.forEach(function (p) {
      names[p.name] = (names[p.name] || 0) + 1;
      if (p.images) imgCount += p.images.length;
    });
    var unique = Object.keys(names).length;
    var revisit = unique ? Math.round((list.length - unique) / list.length * 100) : 0;
    var box = document.getElementById('stats-summary');
    box.innerHTML = '';
    var cards = [
      ['患者总记录', list.length],
      ['唯一患者', unique],
      ['复诊率(估)', revisit + '%'],
      ['图片总数', imgCount]
    ];
    cards.forEach(function (c) {
      var d = document.createElement('div');
      d.className = 'stat-card';
      d.innerHTML = '<div class="sc-num">' + c[1] + '</div><div class="sc-label">' + c[0] + '</div>';
      box.appendChild(d);
    });
  }

  function renderCharts(list) {
    var diagnosis = groupCount(list, function (p) { return (p.diagnosis || '').trim() || '未填写'; }, 8);
    drawPie('chart-diagnosis', diagnosis, 'stats-legend-diag', drillDiagnosis);

    var trend = groupByMonth(list);
    drawBar('chart-trend', trend.labels, trend.values, 'stats-legend-trend');

    var gender = groupCount(list, function (p) { return p.gender || '未填'; }, 5);
    drawPie('chart-gender', gender, 'stats-legend-gender');

    var age = groupAge(list);
    drawBar('chart-age', age.labels, age.values, 'stats-legend-age');
  }

  function groupCount(list, keyFn, topN) {
    var map = {};
    list.forEach(function (p) { var k = keyFn(p); map[k] = (map[k] || 0) + 1; });
    var arr = Object.keys(map).map(function (k) { return { label: k, value: map[k] }; });
    arr.sort(function (a, b) { return b.value - a.value; });
    if (arr.length > topN) {
      var others = arr.slice(topN).reduce(function (s, x) { return s + x.value; }, 0);
      arr = arr.slice(0, topN);
      if (others > 0) arr.push({ label: '其他', value: others });
    }
    return arr;
  }

  function groupByMonth(list) {
    var map = {};
    list.forEach(function (p) {
      var d = p.visitDate ? new Date(p.visitDate) : new Date(p.createdAt);
      if (isNaN(d)) return;
      var key = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2);
      map[key] = (map[key] || 0) + 1;
    });
    var keys = Object.keys(map).sort();
    return { labels: keys, values: keys.map(function (k) { return map[k]; }) };
  }

  function groupAge(list) {
    var labels = ['0-17', '18-39', '40-59', '60+'];
    var values = [0, 0, 0, 0];
    list.forEach(function (p) {
      var a = Number(p.age);
      if (isNaN(a)) return;
      if (a < 18) values[0]++;
      else if (a < 40) values[1]++;
      else if (a < 60) values[2]++;
      else values[3]++;
    });
    return { labels: labels, values: values };
  }

  function drawPie(canvasId, data, legendId, onClick) {
    var canvas = document.getElementById(canvasId);
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    var total = data.reduce(function (s, d) { return s + d.value; }, 0);
    if (!total) { drawEmpty(ctx, canvas); canvas._slices = []; return renderLegend(legendId, []); }
    var cx = canvas.width / 2, cy = canvas.height / 2, r = Math.min(cx, cy) - 24;
    var start = -Math.PI / 2;
    var slices = [];
    data.forEach(function (d, i) {
      var ang = d.value / total * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, start, start + ang);
      ctx.closePath();
      ctx.fillStyle = COLORS[i % COLORS.length];
      ctx.fill();
      slices.push({ label: d.label, value: d.value, a0: start, a1: start + ang });
      start += ang;
    });
    ctx.fillStyle = '#222'; ctx.font = '15px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('共 ' + total, cx, cy + 5);
    canvas._slices = slices;
    renderLegend(legendId, data);
    // 下钻：点击某扇区 → 回调（传入该诊断标签）。仅绑定一次。
    if (onClick && !canvas._bound) {
      canvas._bound = true;
      canvas.style.cursor = 'pointer';
      canvas.addEventListener('click', function (e) {
        var rect = canvas.getBoundingClientRect();
        var x = (e.clientX - rect.left) * (canvas.width / rect.width) - cx;
        var y = (e.clientY - rect.top) * (canvas.height / rect.height) - cy;
        var a = Math.atan2(y, x);
        if (a < -Math.PI / 2) a += Math.PI * 2; // 归一化到 [-PI/2, 3PI/2)
        var s = canvas._slices || [];
        for (var i = 0; i < s.length; i++) {
          if (a >= s[i].a0 && a < s[i].a1) { onClick(s[i].label); break; }
        }
      });
    }
  }

  function drawBar(canvasId, labels, values, legendId) {
    var canvas = document.getElementById(canvasId);
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!values.length || values.every(function (v) { return v === 0; })) { drawEmpty(ctx, canvas); return renderLegend(legendId, []); }
    var W = canvas.width, H = canvas.height;
    var padL = 36, padB = 46, padT = 16, padR = 12;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var max = Math.max.apply(null, values);
    var n = labels.length;
    var bw = plotW / n * 0.6;
    var gap = plotW / n;
    // y 轴
    ctx.strokeStyle = '#ccc'; ctx.beginPath();
    ctx.moveTo(padL, padT); ctx.lineTo(padL, padT + plotH); ctx.lineTo(padL + plotW, padT + plotH);
    ctx.stroke();
    ctx.fillStyle = '#555'; ctx.font = '11px sans-serif'; ctx.textAlign = 'right';
    ctx.fillText(String(max), padL - 4, padT + 4);
    ctx.fillText('0', padL - 4, padT + plotH);
    labels.forEach(function (lb, i) {
      var v = values[i];
      var h = max ? v / max * plotH : 0;
      var x = padL + gap * i + (gap - bw) / 2;
      var y = padT + plotH - h;
      ctx.fillStyle = COLORS[i % COLORS.length];
      ctx.fillRect(x, y, bw, h);
      ctx.fillStyle = '#222'; ctx.textAlign = 'center';
      ctx.fillText(String(v), x + bw / 2, y - 4);
      ctx.save();
      ctx.translate(x + bw / 2, padT + plotH + 12);
      ctx.rotate(-Math.PI / 6);
      ctx.textAlign = 'right'; ctx.fillStyle = '#444';
      ctx.fillText(lb.length > 6 ? lb.slice(0, 6) + '…' : lb, 0, 0);
      ctx.restore();
    });
    renderLegend(legendId, []);
  }

  function drawEmpty(ctx, canvas) {
    ctx.fillStyle = '#999'; ctx.font = '14px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('暂无数据', canvas.width / 2, canvas.height / 2);
  }

  /* 疗效趋势折线图：VAS(0-10) 与 睡眠(1-5) 双线 */
  function drawLine(canvasId, labels, series) {
    var canvas = document.getElementById(canvasId);
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    var W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    var n = labels.length;
    if (!n) { drawEmpty(ctx, canvas); return; }

    var padL = 40, padR = 16, padT = 16, padB = 56;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var yMax = 10, yMin = 0; // VAS 0-10 为统一纵轴（睡眠 1-5 同坐标系）

    function xAt(i) { return padL + (n === 1 ? plotW / 2 : plotW * i / (n - 1)); }
    function yAt(v) { return padT + plotH - (v - yMin) / (yMax - yMin) * plotH; }

    // 网格 + y 轴刻度
    ctx.strokeStyle = '#ececec'; ctx.fillStyle = '#888'; ctx.font = '11px sans-serif';
    ctx.textAlign = 'right';
    [0, 2, 4, 6, 8, 10].forEach(function (g) {
      var y = yAt(g);
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + plotW, y); ctx.stroke();
      ctx.fillText(String(g), padL - 4, y + 3);
    });
    // x 轴标签
    ctx.textAlign = 'center'; ctx.fillStyle = '#444';
    labels.forEach(function (lb, i) {
      ctx.save();
      ctx.translate(xAt(i), padT + plotH + 14);
      ctx.rotate(-Math.PI / 6);
      ctx.textAlign = 'right';
      ctx.fillText(lb.length > 8 ? lb.slice(0, 8) + '…' : lb, 0, 0);
      ctx.restore();
    });

    series.forEach(function (s) {
      var pts = [];
      s.values.forEach(function (v, i) { if (v != null) pts.push([xAt(i), yAt(v)]); });
      if (pts.length < 1) return;
      // 连线
      ctx.strokeStyle = s.color; ctx.lineWidth = 2; ctx.beginPath();
      pts.forEach(function (p, i) { if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); });
      ctx.stroke();
      // 数据点
      ctx.fillStyle = s.color;
      pts.forEach(function (p) { ctx.beginPath(); ctx.arc(p[0], p[1], 3.5, 0, Math.PI * 2); ctx.fill(); });
    });
  }

  /* 填充患者下拉 + 画选中患者的疗效趋势 */
  var trendBound = false;
  function renderEffectTrend(list) {
    var sel = document.getElementById('trend-patient');
    if (!sel) return;
    // 仅列出有 ≥2 次记录且至少一条含疗效评分的患者
    var byName = {};
    list.forEach(function (p) {
      if (!p.name) return;
      if (p.vas == null && p.sleepScore == null && p.digestionScore == null && p.moodScore == null) return;
      (byName[p.name] = byName[p.name] || []).push(p);
    });
    var names = Object.keys(byName).filter(function (nm) { return byName[nm].length >= 1; });
    var prev = sel.value;
    sel.innerHTML = '<option value="">— 请选择 —</option>';
    names.forEach(function (nm) {
      var opt = document.createElement('option');
      opt.value = nm; opt.textContent = nm + '（' + byName[nm].length + ' 次）';
      sel.appendChild(opt);
    });
    if (names.indexOf(prev) >= 0) sel.value = prev;

    function paint() {
      var nm = sel.value;
      var box = document.getElementById('chart-effect');
      if (!nm) { drawLine('chart-effect', [], []); return; }
      var recs = (byName[nm] || []).slice().sort(function (a, b) {
        return (a.visitDate || '').localeCompare(b.visitDate || '');
      });
      var labels = recs.map(function (r) { return (r.visitDate || '').slice(5) || '?'; });
      var vas = recs.map(function (r) { return r.vas != null ? r.vas : null; });
      var sleep = recs.map(function (r) { return r.sleepScore != null ? r.sleepScore : null; });
      drawLine('chart-effect', labels, [
        { name: 'VAS 疼痛(0-10)', color: '#b5563a', values: vas },
        { name: '睡眠(1-5)', color: '#3a8fb7', values: sleep }
      ]);
    }

    if (!trendBound) {
      sel.addEventListener('change', paint);
      trendBound = true;
    }
    paint();
  }

  /* 诊断饼图下钻：点击某扇区 → 列出诊断字段包含该标签的全部患者，
   * 点击某患者 → 打开其详情（复用 List.openDetail）。「其他」为聚合项，单独提示。 */
  function drillDiagnosis(label) {
    if (!label) return;
    if (label === '其他') {
      if (window.App) App.toast('「其他」为聚合项（多种低频诊断合并），无法定位到具体诊断，可改用顶部「搜索诊断」筛选');
      return;
    }
    var modal = document.getElementById('drill-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'drill-modal';
      modal.className = 'modal hidden';
      modal.innerHTML =
        '<div class="modal-box" style="max-width:560px">' +
          '<button type="button" class="modal-close" id="drill-close">✕</button>' +
          '<div id="drill-content"></div>' +
        '</div>';
      document.body.appendChild(modal);
      modal.addEventListener('click', function (e) { if (e.target === modal) modal.classList.add('hidden'); });
      modal.querySelector('#drill-close').addEventListener('click', function () { modal.classList.add('hidden'); });
    }
    var content = modal.querySelector('#drill-content');
    content.innerHTML = '';
    DB.getAllPatients().then(function (all) {
      var matches = (all || []).filter(function (p) {
        var d = (p.diagnosis || '').trim();
        if (!d) return false;
        return d === label || d.indexOf(label) >= 0;
      }).sort(function (a, b) { return (b.visitDate || '').localeCompare(a.visitDate || ''); });

      var h = document.createElement('h2');
      h.textContent = '诊断下钻：' + label;
      h.style.marginTop = '0';
      content.appendChild(h);
      var sub = document.createElement('p');
      sub.className = 'detail-meta';
      sub.textContent = '共 ' + matches.length + ' 条病历符合该诊断（点击任一患者查看完整病历）';
      content.appendChild(sub);

      if (!matches.length) {
        var empty = document.createElement('p');
        empty.textContent = '没有找到诊断中包含「' + label + '」的病历。';
        content.appendChild(empty);
        modal.classList.remove('hidden');
        return;
      }

      var list = document.createElement('div');
      list.className = 'drill-list';
      matches.forEach(function (p) {
        var item = document.createElement('button');
        item.type = 'button';
        item.className = 'drill-item';
        var title = document.createElement('div');
        title.className = 'di-name';
        title.textContent = p.name + '　' + (p.gender || '') + '　' + (p.age != null ? p.age + '岁' : '');
        var meta = document.createElement('div');
        meta.className = 'di-meta';
        meta.textContent = (p.visitDate || '日期不详') + (p.visitType ? ' · ' + p.visitType : '') +
          (p.diagnosis ? '　|　' + p.diagnosis : '');
        item.appendChild(title); item.appendChild(meta);
        item.addEventListener('click', function () {
          modal.classList.add('hidden');
          if (window.List) List.openDetail(p.id);
        });
        list.appendChild(item);
      });
      content.appendChild(list);
      modal.classList.remove('hidden');
    });
  }

  function renderLegend(legendId, data) {
    var el = document.getElementById(legendId);
    if (!el) return;
    el.innerHTML = '';
    data.forEach(function (d, i) {
      var item = document.createElement('span');
      item.className = 'legend-item';
      var dot = document.createElement('i');
      dot.style.background = COLORS[i % COLORS.length];
      var txt = document.createElement('span');
      var lab = d.label.length > 14 ? d.label.slice(0, 14) + '…' : d.label;
      txt.textContent = lab + ' (' + d.value + ')';
      item.appendChild(dot); item.appendChild(txt);
      el.appendChild(item);
    });
  }

  window.Stats = { init: init, refresh: refresh };
})();
