/* sw.js — Service Worker：让手机添加到主屏幕后可离线使用。 */
/* 每次改动前端文件都要递增版本号，否则手机会继续用旧缓存 */
const CACHE_NAME = 'tcm-clinic-v94';

/* 核心（小体积）资源：安装即缓存 */
/* 注意：这里的查询串必须与 index.html 里的保持一致，否则 caches.match 不命中 */
const CORE_ASSETS = [
  './',
  './index.html',
  './css/styles.css?v94',
  './js/db.js?v94',
  './js/images.js?v94',
  './js/acupoints.js?v94',
  './js/herbs.js?v94',
  './js/formulas.js?v94',
  './js/treatment.js?v94',
  './js/templates.js?v94',
  './js/phrases.js?v94',
  './js/forms.js?v94',
  './js/ocr.js?v94',
  './js/ppocr.js?v94',
  './js/list.js?v94',
  './js/stats.js?v94',
  './js/wuxing.js?v94',
  './js/zwwl.js?v94',
  './js/lingui.js?v94',
  './js/meridians.js?v94',
  './js/bodymap.js?v94',
  './js/knowledge.js?v94',
  './js/app.js?v94',
  './icons/icon.svg',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './manifest.json'
];

/* 端侧 OCR 引擎（wasm/onnx/语言包）不再进 SW 缓存。
   原因：这些大二进制一旦被旧版 SW 写成损坏缓存、或 SW 内部 fetch 异常，
   页面就会收到 “Failed to fetch”，而服务器本身对这些文件返回 200 正常。
   现改为在 fetch 事件中“直连网络（network-only）”处理，与 curl 行为一致，
   彻底绕开 SW 缓存这一失效点（见下方 fetch 事件）。 */
const HEAVY_ASSETS = [];

self.addEventListener('install', function (e) {
  e.waitUntil((async function () {
    const cache = await caches.open(CACHE_NAME);
    // 逐项缓存，任一项失败都不影响其余（install 不再整体静默跳过）
    await Promise.all(CORE_ASSETS.map(function (u) {
      return cache.add(u).catch(function () {});
    }));
    await Promise.all(HEAVY_ASSETS.map(function (u) {
      return cache.add(u).catch(function () {});
    }));
  })());
  self.skipWaiting();
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys
        .filter(function (k) { return k !== CACHE_NAME; })
        .map(function (k) { return caches.delete(k); }));
    })
  );
  self.clients.claim();
});

/* 页面发来 SKIP_WAITING 时立即激活新版本 */
self.addEventListener('message', function (e) {
  if (e.data && e.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', function (e) {
  // 跳过非 GET、跨域、浏览器扩展等请求
  if (e.request.method !== 'GET' || e.request.url.indexOf(self.location.origin) !== 0) {
    return;
  }
  var url = new URL(e.request.url);

  // 关键：sw.js 自身必须永远走网络（cache-first 会让浏览器永远拿到旧版、永不更新）
  if (url.pathname.endsWith('/sw.js') || url.pathname.endsWith('/sw')) {
    e.respondWith(fetch(e.request, { cache: 'no-store' }));
    return;
  }

  // 端侧 OCR 引擎二进制（wasm / onnx / 语言包）：一律直连网络，绝不读/写 SW 缓存。
  // 这些大文件一旦被旧版 SW 写成损坏缓存、或 SW 内部 fetch 异常，页面就会收到
  // “Failed to fetch” 而服务器本身对这些文件返回 200 正常。network-only 让它们
  // 与 curl 行为一致，彻底绕开 SW 缓存这一失效点。
  if (/^\/(vendor\/ort|vendor\/ocr|vendor\/tesseract)\//.test(url.pathname)) {
    e.respondWith(fetch(e.request, { cache: 'no-store' }));
    return;
  }

  // HTML 导航：network-first，确保页面与 SW 版本保持一致
  if (e.request.mode === 'navigate' || url.pathname.endsWith('/index.html')) {
    e.respondWith(
      fetch(e.request).then(function (res) {
        var clone = res.clone();
        caches.open(CACHE_NAME).then(function (c) { c.put(e.request, clone); });
        return res;
      }).catch(function () {
        return caches.match(e.request).then(function (r) {
          return r || caches.match('./index.html');
        });
      })
    );
    return;
  }

  // 其余静态资源：cache-first + 后台静默更新缓存
  e.respondWith(
    caches.match(e.request).then(function (resp) {
      if (resp) {
        // 后台更新缓存（不阻塞返回）
        fetch(e.request).then(function (res) {
          if (res.status === 200) {
            caches.open(CACHE_NAME).then(function (c) { c.put(e.request, res.clone()); });
          }
        }).catch(function () {});
        return resp;
      }
      return fetch(e.request).then(function (res) {
        var clone = res.clone();
        caches.open(CACHE_NAME).then(function (c) {
          if (clone.status === 200 && clone.url.indexOf(self.location.origin) === 0) {
            c.put(e.request, clone);
          }
        });
        return res;
      });
      // 注意：这里绝不能 catch 后返回 index.html。
      // 旧版本这么做会让 .onnx/.wasm 请求在网络抖动时拿到一段 HTML，
      // onnxruntime 解析失败 -> 端侧引擎崩溃 -> 回退 Tesseract 卡死。
      // 失败就让请求真正失败，由页面给出明确报错。
    })
  );
});
