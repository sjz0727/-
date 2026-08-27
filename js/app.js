/* app.js — 入口：初始化、导航切换、备份导入导出、帮助弹窗 */
(function () {
  'use strict';

  var toastTimer = null;

  function go(page) {
    document.querySelectorAll('.page').forEach(function (p) { p.classList.remove('active'); });
    var target = document.getElementById('page-' + page);
    if (target) target.classList.add('active');
    document.querySelectorAll('.nav-btn[data-page]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.page === page);
    });

    // 浮动新增按钮只在总览页出现
    var fab = document.getElementById('fab-add');
    if (fab) fab.classList.toggle('show', page === 'list');

    if (page === 'list' && window.List) List.refresh();
    if (page === 'stats' && window.Stats) Stats.refresh();

    window.scrollTo(0, 0);
  }

  /* 顶层模块切换：病历夹 / 五行穿衣 / 子午流注 / 灵龟八法 / 知识库 */
  function goModule(mod) {
    document.querySelectorAll('.side-item[data-module]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.module === mod);
    });
    var isRecord = mod === 'record';
    var modRecord = document.getElementById('mod-record');
    if (modRecord) modRecord.style.display = isRecord ? '' : 'none';
    document.querySelectorAll('.mpage').forEach(function (p) {
      p.classList.toggle('active', !isRecord && p.id === 'page-' + mod);
    });
    var subnav = document.getElementById('record-subnav');
    if (subnav) subnav.style.display = isRecord ? '' : 'none';
    closeDrawer();
    window.scrollTo(0, 0);
  }

  /* 移动端侧边栏抽屉 */
  function openDrawer() {
    var sb = document.getElementById('sidebar');
    var ov = document.getElementById('drawer-overlay');
    if (sb) sb.classList.add('open');
    if (ov) ov.classList.add('show');
  }
  function closeDrawer() {
    var sb = document.getElementById('sidebar');
    var ov = document.getElementById('drawer-overlay');
    if (sb) sb.classList.remove('open');
    if (ov) ov.classList.remove('show');
  }

  /* 打开录入页；newRecord=true 时先清空表单，确保是全新一条 */
  function openAdd(newRecord) {
    goModule('record');
    if (newRecord && window.Forms) Forms.resetForm();
    go('add');
    var nameInput = document.querySelector('#patient-form [name="name"]');
    // 仅桌面端自动聚焦，手机端避免键盘立刻弹起遮挡页面
    if (nameInput && window.matchMedia('(min-width: 721px)').matches) nameInput.focus();
  }

  function toast(text, isErr) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = text;
    el.className = 'toast' + (isErr ? ' err' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.add('hidden'); }, 2600);
  }

  function bindNav() {
    document.querySelectorAll('.nav-btn[data-page]').forEach(function (b) {
      b.addEventListener('click', function () {
        // 从导航进入「录入」，视为新建一条记录
        if (b.dataset.page === 'add') openAdd(true);
        else go(b.dataset.page);
      });
    });

    // 侧边栏模块切换
    document.querySelectorAll('.side-item[data-module]').forEach(function (b) {
      b.addEventListener('click', function () { goModule(b.dataset.module); });
    });
    var menuToggle = document.getElementById('menu-toggle');
    if (menuToggle) menuToggle.addEventListener('click', openDrawer);
    var overlay = document.getElementById('drawer-overlay');
    if (overlay) overlay.addEventListener('click', closeDrawer);

    var fab = document.getElementById('fab-add');
    if (fab) fab.addEventListener('click', function () { openAdd(true); });

    var newBtn = document.getElementById('new-patient-btn');
    if (newBtn) newBtn.addEventListener('click', function () { openAdd(true); });

    var backBtn = document.getElementById('back-to-list');
    if (backBtn) backBtn.addEventListener('click', function () {
      goModule('record');
      if (window.Forms) Forms.resetForm();
      go('list');
    });
  }

  function bindBackup() {
    var exportBtn = document.getElementById('export-btn');
    var importInput = document.getElementById('import-input');
    var msg = document.getElementById('backup-msg');

    exportBtn.addEventListener('click', function () {
      DB.exportAll().then(function (data) {
        var json = JSON.stringify(data, null, 2);
        var blob = new Blob([json], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        var d = new Date();
        var stamp = d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2);
        a.href = url;
        a.download = 'TCMClinic-备份-' + stamp + '.json';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        URL.revokeObjectURL(url);
        var imgN = 0;
        (data.patients || []).forEach(function (p) { if (p.images) imgN += p.images.length; });
        msg.textContent = '已导出 ' + data.count + ' 条记录' + (imgN ? '（含 ' + imgN + ' 张图片）' : '') + '。建议保存到非系统盘或网盘。';
        msg.className = 'form-msg ok';
      }).catch(function (err) {
        msg.textContent = '导出失败：' + err.message;
        msg.className = 'form-msg err';
      });
    });

    importInput.addEventListener('change', function (e) {
      var file = e.target.files[0];
      if (!file) return;
      if (!confirm('导入会与现有数据按 ID 合并（同名ID将覆盖）。确定要从该文件恢复 / 合并吗？\n建议导入前先导出一份当前备份。')) {
        importInput.value = '';
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var json = JSON.parse(reader.result);
          DB.importAll(json).then(function (n) {
            msg.textContent = '成功导入 / 合并 ' + n + ' 条记录。';
            msg.className = 'form-msg ok';
            if (window.List) List.refresh();
            if (window.Stats) Stats.refresh();
          });
        } catch (err) {
          msg.textContent = '导入失败：文件格式不正确。';
          msg.className = 'form-msg err';
        }
      };
      reader.readAsText(file);
      importInput.value = '';
    });
  }

  function bindHelp() {
    var helpModal = document.getElementById('help-modal');
    document.getElementById('help-btn').addEventListener('click', function () {
      helpModal.classList.remove('hidden');
    });
    document.getElementById('help-close').addEventListener('click', function () {
      helpModal.classList.add('hidden');
    });
    helpModal.addEventListener('click', function (e) {
      if (e.target === helpModal) helpModal.classList.add('hidden');
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    DB.init().then(function () {
      Forms.init();
      List.init();
      Stats.init();
      if (window.Templates) Templates.init();
      if (window.WuXing) WuXing.init();
      if (window.ZiWuLiuZhu) ZiWuLiuZhu.init();
      if (window.LingGui) LingGui.init();
      if (window.Knowledge) Knowledge.init();
      bindNav();
      bindBackup();
      bindHelp();
      goModule('record'); // 默认进入病历夹模块
      go('list'); // 默认进入患者总览
    }).catch(function (err) {
      alert('数据库初始化失败：' + err.message + '\n请尝试用 Chrome / Edge 打开，或通过本地服务器访问。');
    });
  });

  window.App = { go: go, openAdd: openAdd, toast: toast };
})();
