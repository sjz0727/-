/* db.js — IndexedDB 数据层（患者病历 + 图片 Blob）
 * 挂载到全局 window.DB，供其他脚本（普通 <script> 加载）调用。
 */
(function () {
  'use strict';

  var DB_NAME = 'TCMClinic';
  var STORE = 'patients';
  var VERSION = 1;
  var dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = function (e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return dbPromise;
  }

  function tx(mode) {
    return openDB().then(function (db) {
      return db.transaction(STORE, mode).objectStore(STORE);
    });
  }

  function reqToPromise(request) {
    return new Promise(function (resolve, reject) {
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error); };
    });
  }

  function genId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'p_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  // ===== 基础 CRUD =====
  function addPatient(patient) {
    patient.id = patient.id || genId();
    patient.createdAt = patient.createdAt || Date.now();
    patient.updatedAt = Date.now();
    return tx('readwrite').then(function (store) {
      return reqToPromise(store.put(patient));
    }).then(function () { return patient; });
  }

  function getPatient(id) {
    return tx('readonly').then(function (store) {
      return reqToPromise(store.get(id));
    });
  }

  function getAllPatients() {
    return tx('readonly').then(function (store) {
      return reqToPromise(store.getAll());
    }).then(function (list) {
      // visitDate 是 "YYYY-MM-DD" 字符串，需转为时间戳后再比较，
      // 否则字符串直接相减得到 NaN，排序会失效。
      function keyOf(p) {
        if (p.visitDate) {
          var t = new Date(p.visitDate + 'T00:00:00').getTime();
          if (!isNaN(t)) return t;
        }
        return p.createdAt || 0;
      }
      list.sort(function (a, b) {
        var d = keyOf(b) - keyOf(a);
        // 同一天就诊时，后录入的排前面
        return d !== 0 ? d : (b.createdAt || 0) - (a.createdAt || 0);
      });
      return list;
    });
  }

  function updatePatient(patient) {
    patient.updatedAt = Date.now();
    return tx('readwrite').then(function (store) {
      return reqToPromise(store.put(patient));
    });
  }

  function deletePatient(id) {
    return tx('readwrite').then(function (store) {
      return reqToPromise(store.delete(id));
    });
  }

  // ===== 图片 Blob <-> dataURL 互转（用于导出/导入）=====
  function blobToDataURL(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onloadend = function () { resolve(reader.result); };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  function dataURLToBlob(dataURL) {
    var parts = dataURL.split(',');
    var meta = parts[0];
    var b64 = parts[1];
    var mime = (meta.match(/:(.*?);/) || [])[1] || 'image/png';
    var bin = atob(b64);
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  // ===== 导出 / 导入 =====
  // 导出：把图片 Blob 转为 dataURL，确保 JSON 可序列化
  function exportAll() {
    return getAllPatients().then(function (list) {
      var jobs = list_toArray(list);
      return Promise.all(jobs.map(function (p) {
        if (!p.images || !p.images.length) return Promise.resolve(p);
        return Promise.all(p.images.map(function (img) {
          if (img.blob && typeof img.blob !== 'string') {
            return blobToDataURL(img.blob).then(function (url) {
              return Object.assign({}, img, { blob: url });
            });
          }
          return Promise.resolve(img);
        })).then(function (imgs) {
          return Object.assign({}, p, { images: imgs });
        });
      })).then(function (patients) {
        return {
          app: 'TCMClinic',
          version: 1,
          exportedAt: new Date().toISOString(),
          count: patients.length,
          patients: patients
        };
      });
    });
  }

  function list_toArray(list) { return Array.prototype.slice.call(list); }

  // 导入：把 dataURL 还原为 Blob 后 put（合并，已存在 id 则覆盖）
  function importAll(json) {
    var patients = (json && json.patients) || (Array.isArray(json) ? json : []);
    var normalized = patients.map(function (p) {
      if (p.images && p.images.length) {
        p.images = p.images.map(function (img) {
          if (typeof img.blob === 'string') {
            return Object.assign({}, img, { blob: dataURLToBlob(img.blob) });
          }
          return img;
        });
      }
      return p;
    });
    return tx('readwrite').then(function (store) {
      return Promise.all(normalized.map(function (p) {
        return reqToPromise(store.put(p));
      }));
    }).then(function () { return normalized.length; });
  }

  window.DB = {
    init: openDB,
    addPatient: addPatient,
    getPatient: getPatient,
    getAllPatients: getAllPatients,
    updatePatient: updatePatient,
    deletePatient: deletePatient,
    exportAll: exportAll,
    importAll: importAll
  };
})();
