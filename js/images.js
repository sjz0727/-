/* images.js — 图片上传 / 自动压缩 / 预览 / 类型标注 / 删除
 * 维护录入表单中的待保存图片数组（含 Blob），挂载到 window.ImgMgr。
 * 手机拍照动辄 3~5MB，直接入库会迅速撑爆浏览器存储配额，
 * 因此所有图片在入库前统一经过 canvas 压缩（长边限制 + JPEG 质量）。
 */
(function () {
  'use strict';

  var IMAGE_TYPES = ['影像化验单', '舌象', '皮损穴位', '其他'];
  var MAX_EDGE = 1600;      // 长边上限（px），足够看清化验单文字与舌象细节
  var JPEG_QUALITY = 0.82;  // 压缩质量
  var COMPRESS_THRESHOLD = 300 * 1024; // 小于 300KB 的图片不再压缩

  var pending = []; // { id, type, caption, blob, url, rawSize }
  var inputEl = null;
  var cameraEl = null;
  var previewEl = null;
  var statusEl = null;

  function genId() {
    return 'img_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function fmtSize(bytes) {
    if (!bytes && bytes !== 0) return '';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
    return (bytes / 1024 / 1024).toFixed(1) + ' MB';
  }

  function setStatus(text, isErr) {
    if (!statusEl) return;
    statusEl.textContent = text || '';
    statusEl.className = 'img-status' + (isErr ? ' err' : '');
  }

  /* 将 File 压缩为较小的 JPEG Blob；失败时回退为原文件 */
  function compress(file) {
    return new Promise(function (resolve) {
      // 小图 或 非位图（如 SVG）直接放行
      if (file.size <= COMPRESS_THRESHOLD || file.type === 'image/svg+xml') {
        resolve({ blob: file, rawSize: file.size });
        return;
      }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          var w = img.naturalWidth || img.width;
          var h = img.naturalHeight || img.height;
          var scale = Math.min(1, MAX_EDGE / Math.max(w, h));
          var cw = Math.max(1, Math.round(w * scale));
          var ch = Math.max(1, Math.round(h * scale));

          var canvas = document.createElement('canvas');
          canvas.width = cw; canvas.height = ch;
          var ctx = canvas.getContext('2d');
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, cw, ch);

          canvas.toBlob(function (blob) {
            URL.revokeObjectURL(url);
            // 压缩反而变大就用原图
            if (!blob || blob.size >= file.size) {
              resolve({ blob: file, rawSize: file.size });
            } else {
              resolve({ blob: blob, rawSize: file.size });
            }
          }, 'image/jpeg', JPEG_QUALITY);
        } catch (e) {
          URL.revokeObjectURL(url);
          resolve({ blob: file, rawSize: file.size });
        }
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        resolve({ blob: file, rawSize: file.size });
      };
      img.src = url;
    });
  }

  function render() {
    if (!previewEl) return;
    previewEl.innerHTML = '';
    pending.forEach(function (img) {
      var item = document.createElement('div');
      item.className = 'img-item';
      item.dataset.id = img.id;

      var thumb = document.createElement('img');
      thumb.src = img.url;
      thumb.className = 'img-thumb';
      thumb.loading = 'lazy';
      thumb.alt = img.caption || img.type;
      item.appendChild(thumb);

      var meta = document.createElement('div');
      meta.className = 'img-meta';

      var sel = document.createElement('select');
      sel.className = 'img-type';
      IMAGE_TYPES.forEach(function (t) {
        var o = document.createElement('option');
        o.value = t; o.textContent = t;
        if (t === img.type) o.selected = true;
        sel.appendChild(o);
      });
      sel.addEventListener('change', function () { img.type = sel.value; });

      var cap = document.createElement('input');
      cap.type = 'text';
      cap.className = 'img-caption';
      cap.placeholder = '图片说明';
      cap.value = img.caption || '';
      cap.addEventListener('input', function () { img.caption = cap.value; });

      var size = document.createElement('div');
      size.className = 'img-size';
      if (img.blob && img.rawSize && img.rawSize > img.blob.size) {
        size.textContent = fmtSize(img.rawSize) + ' → ' + fmtSize(img.blob.size) + ' 已压缩';
      } else if (img.blob) {
        size.textContent = fmtSize(img.blob.size);
      }

      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'img-del';
      del.textContent = '删除';
      del.addEventListener('click', function () { remove(img.id); });

      meta.appendChild(sel);
      meta.appendChild(cap);
      meta.appendChild(size);
      meta.appendChild(del);
      item.appendChild(meta);
      previewEl.appendChild(item);
    });
  }

  function addFiles(files) {
    var list = Array.prototype.filter.call(files, function (f) {
      return f.type && f.type.indexOf('image/') === 0;
    });
    if (!list.length) return Promise.resolve();

    setStatus('正在处理 ' + list.length + ' 张图片…');
    var saved = 0;

    return Promise.all(list.map(function (file) {
      return compress(file).then(function (res) {
        saved += Math.max(0, res.rawSize - res.blob.size);
        pending.push({
          id: genId(),
          type: '影像化验单', // 用户主要用途，默认选中
          caption: '',
          blob: res.blob,
          rawSize: res.rawSize,
          url: URL.createObjectURL(res.blob)
        });
      });
    })).then(function () {
      render();
      setStatus(saved > 0
        ? '已添加 ' + list.length + ' 张，自动压缩节省 ' + fmtSize(saved) + ' 存储空间。'
        : '已添加 ' + list.length + ' 张图片。');
    }).catch(function () {
      setStatus('部分图片处理失败，请重试。', true);
    });
  }

  function remove(id) {
    var idx = -1;
    for (var i = 0; i < pending.length; i++) {
      if (pending[i].id === id) { idx = i; break; }
    }
    if (idx >= 0) {
      if (pending[idx].url) URL.revokeObjectURL(pending[idx].url);
      pending.splice(idx, 1);
      render();
      setStatus('');
    }
  }

  function reset() {
    pending.forEach(function (x) { if (x.url) URL.revokeObjectURL(x.url); });
    pending = [];
    if (previewEl) previewEl.innerHTML = '';
    if (inputEl) inputEl.value = '';
    if (cameraEl) cameraEl.value = '';
    setStatus('');
  }

  // 编辑时载入已有图片（来自 IndexedDB，含 blob）
  function loadImages(images) {
    reset();
    (images || []).forEach(function (img) {
      pending.push({
        id: img.id || genId(),
        type: img.type || '影像化验单',
        caption: img.caption || '',
        blob: img.blob,
        rawSize: img.blob ? img.blob.size : 0,
        url: img.blob ? URL.createObjectURL(img.blob) : ''
      });
    });
    render();
  }

  function getImages() {
    return pending.map(function (x) {
      return { id: x.id, type: x.type, caption: x.caption, blob: x.blob };
    });
  }

  function init(input, preview, camera, status) {
    inputEl = input; previewEl = preview; cameraEl = camera || null; statusEl = status || null;

    function onPick(el) {
      if (!el) return;
      el.addEventListener('change', function (e) {
        addFiles(e.target.files);
        el.value = ''; // 允许重复选择同一文件
      });
    }
    onPick(inputEl);
    onPick(cameraEl);
  }

  window.ImgMgr = {
    init: init,
    addFiles: addFiles,
    remove: remove,
    reset: reset,
    loadImages: loadImages,
    getImages: getImages
  };
})();
