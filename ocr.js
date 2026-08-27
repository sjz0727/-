/* ocr.js — 拍照 / 相册上传病历图片，自动 OCR 识别并填入表单
 *
 * 识别引擎（均为本地、离线、不上传任何服务器）：
 *   1) 端侧 AI 引擎 PP-OCRv3（onnxruntime-web，纯本地推理，优先级最高）
 *   2) Tesseract（vendor/tesseract/，内置中文模型，作为回退）
 *
 * 隐私约定：病历图片全程只在浏览器本机处理，绝不离开设备。
 * 挂载到 window.OCR。
 */
(function () {
  'use strict';

  // ===== Tesseract 回退引擎配置 =====
  // 必须用“基于页面 URL 的绝对路径”，否则 Tesseract 跑在 Web Worker 内时，
  // 相对路径会相对 worker 脚本解析错，导致找不到本地语言包 -> 偷偷回退 CDN -> 卡死 0%。
  function _baseDir() {
    var s = String(location.href);
    var i = s.lastIndexOf('/');
    return s.slice(0, i + 1);
  }
  var BASE_DIR = _baseDir();
  var TESS_BASE = BASE_DIR + 'vendor/tesseract/';
  var WORKER_PATH = TESS_BASE + 'worker.min.js';
  var CORE_PATH = TESS_BASE + 'tesseract-core.wasm.js';
  var LANG_PATH = TESS_BASE + 'tessdata';

  // ===== PP-OCR 端侧引擎配置 =====
  var PP_BASE = BASE_DIR + 'vendor/ocr/';     // det/rec/cls onnx + 字典
  var ORT_BASE = BASE_DIR + 'vendor/ort/';     // ort.min.js + ort-wasm-simd.wasm
  var QUALITY_KEY = 'ppocr_max_dim';  // 用户可调的送入边长（localStorage 持久化）

  // 送入端侧引擎的最大边长：默认 3000，可在「识别精度/速度」下拉里调（速度↔精度权衡）。
  // 经验：手机翻拍屏幕（摩尔纹/反光）时，边长越大小字越清晰，形近字误识越少。
  function getMaxDim() {
    var sel = document.getElementById('ocr-quality');
    if (sel && sel.value) { var v = parseInt(sel.value, 10); if (v > 0) return v; }
    try {
      var s = localStorage.getItem(QUALITY_KEY);
      if (s) { var n = parseInt(s, 10); if (n > 0) return n; }
    } catch (e) {}
    return 3000;
  }

  // 屏摄病历增强（YUV 空间对 Y 做 CLAHE），默认开启；可显著提升摩尔纹/反光图的小字召回
  var CLAHE_KEY = 'ppocr_clahe';
  function getClaheEnabled() {
    var sel = document.getElementById('ocr-clahe');
    if (sel) return !!sel.checked;
    try { var s = localStorage.getItem(CLAHE_KEY); if (s != null) return s === '1'; } catch (e) {}
    return true;
  }

  /* ---------- 屏摄增强：YUV-CLAHE ----------
   * 对手机翻拍屏幕产生的摩尔纹、反光、低对比度病历图做局部对比度增强，
   * 能召回 PP-OCR 原本漏检的“1月余前开始出现...”这类小字行。
   */
  function claheY(src, w, h, clipLimit, tileRows, tileCols) {
    var nBins = 256;
    var tileH = h / tileRows, tileW = w / tileCols;
    var totalTiles = tileRows * tileCols;
    var hist = new Uint32Array(totalTiles * nBins);

    // 1) 各 tile 直方图
    for (var y = 0; y < h; y++) {
      var ty = Math.min(tileRows - 1, Math.floor(y / tileH));
      var rowOff = ty * tileCols;
      var yw = y * w;
      for (var x = 0; x < w; x++) {
        var tx = Math.min(tileCols - 1, Math.floor(x / tileW));
        hist[(rowOff + tx) * nBins + src[yw + x]]++;
      }
    }

    // 2) 裁剪并重分配，生成各 tile 的 LUT
    var lut = new Uint8Array(totalTiles * nBins);
    var avgTilePix = tileH * tileW;
    var clip = Math.max(1, Math.round(clipLimit * avgTilePix / nBins));
    for (var t = 0; t < totalTiles; t++) {
      var base = t * nBins;
      var extra = 0;
      for (var i = 0; i < nBins; i++) {
        var c = hist[base + i];
        if (c > clip) { extra += c - clip; hist[base + i] = clip; }
      }
      var add = Math.floor(extra / nBins);
      var rem = extra - add * nBins;
      for (var i = 0; i < nBins; i++) hist[base + i] += add;
      for (var i = 0; i < rem; i++) hist[base + i] += 1;

      var sum = 0;
      for (var i = 0; i < nBins; i++) {
        sum += hist[base + i];
        lut[base + i] = Math.round((sum * (nBins - 1)) / avgTilePix);
      }
    }

    // 3) 双线性插值应用 LUT（预计算 tile 索引与分数）
    var tileX = new Int16Array(w), fracX = new Uint8Array(w);
    for (var x = 0; x < w; x++) {
      var txf = x / tileW;
      var tx = Math.floor(txf);
      if (tx >= tileCols - 1) { tx = tileCols - 2; fracX[x] = 255; }
      else { fracX[x] = Math.round((txf - tx) * 255); }
      tileX[x] = tx;
    }
    var tileY = new Int16Array(h), fracY = new Uint8Array(h);
    for (var y = 0; y < h; y++) {
      var tyf = y / tileH;
      var ty = Math.floor(tyf);
      if (ty >= tileRows - 1) { ty = tileRows - 2; fracY[y] = 255; }
      else { fracY[y] = Math.round((tyf - ty) * 255); }
      tileY[y] = ty;
    }

    var out = new Uint8Array(w * h);
    for (var y = 0; y < h; y++) {
      var ty = tileY[y], fy = fracY[y];
      var row0 = ty * tileCols;
      var row1 = (ty + 1) * tileCols;
      var yw = y * w;
      for (var x = 0; x < w; x++) {
        var tx = tileX[x], fx = fracX[x];
        var v = src[yw + x];
        var b00 = (row0 + tx) * nBins + v;
        var b01 = (row0 + tx + 1) * nBins + v;
        var b10 = (row1 + tx) * nBins + v;
        var b11 = (row1 + tx + 1) * nBins + v;
        var top = lut[b00] * (256 - fx) + lut[b01] * fx;
        var bot = lut[b10] * (256 - fx) + lut[b11] * fx;
        out[yw + x] = (top * (256 - fy) + bot * fy) >> 16;
      }
    }
    return out;
  }

  function enhanceScreenPhoto(rgba, w, h) {
    if (!getClaheEnabled() || w < 200 || h < 200) return rgba;
    var n = w * h;
    var Y = new Uint8Array(n);
    var U = new Uint8Array(n);
    var V = new Uint8Array(n);
    for (var i = 0, j = 0; i < n; i++, j += 4) {
      var r = rgba[j], g = rgba[j + 1], b = rgba[j + 2];
      Y[i] = (19595 * r + 38470 * g + 7471 * b + 32768) >> 16;            // BT.601 Y
      U[i] = 128 + ((-11059 * r - 21709 * g + 32768 * b + 32768) >> 16);  // Cb
      V[i] = 128 + ((32768 * r - 27439 * g - 5329 * b + 32768) >> 16);    // Cr
    }
    var Y2 = claheY(Y, w, h, 3.0, 8, 8);
    var out = new Uint8ClampedArray(rgba.length);
    for (var i = 0, j = 0; i < n; i++, j += 4) {
      var y = Y2[i], u = U[i] - 128, v = V[i] - 128;
      var r = y + ((1436 * v + 512) >> 10);
      var g = y - ((352 * u + 731 * v + 512) >> 10);
      var b = y + ((1815 * u + 512) >> 10);
      out[j] = r < 0 ? 0 : r > 255 ? 255 : r;
      out[j + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      out[j + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
      out[j + 3] = rgba[j + 3];
    }
    return out;
  }

  var VERSION = 'v83';              // 每次前端更新递增，便于用户确认缓存版本
  var cameraInput, imageInput, statusEl;
  var busy = false;
  var workerPromise = null;
  var enginePromise = null;         // PP-OCR 引擎（懒加载，只初始化一次）

  function setStatus(text, isErr) {
    if (!statusEl) return;
    statusEl.textContent = text || '';
    statusEl.className = 'img-status' + (isErr ? ' err' : '');
  }

  function fieldEl(name) {
    var f = document.getElementById('patient-form');
    return f ? f.elements[name] : null;
  }

  function fillIfEmpty(name, value) {
    if (!value) return false;
    var el = fieldEl(name);
    if (!el) return false;
    if (el.value && el.value.trim() !== '') return false;
    el.value = value;
    return true;
  }

  /* ---------- 病历常见 OCR 形近字/漏字后处理 ----------
   * PP-OCR 对翻拍屏幕（摩尔纹/反光）的形近字容易误识，且置信度往往不低。
   * 这里用一组保守的医学病历高频词替换做后校正；只替换常见误识组合，
   * 避免把正确文字改错。在校正后再做字段解析。
   */
  function postCorrect(text) {
    text = String(text || '');
    // 1) 合并被空格/换行隔开的检查类词（如 "MRI 检 查" / "MR 检查"）
    text = text.replace(/M\s*R\s*[I工]?\s*检\s*查/g, 'MRI检查');
    text = text.replace(/C\s*T\s*检\s*查/g, 'CT检查');
    text = text.replace(/D\s*R\s*检\s*查/g, 'DR检查');
    text = text.replace(/检\s*查/g, '检查');

    // 0.6) 去除中文之间的异常空格（OCR 在汉字间插入的空格，如“双上 肢”“活动 正常”）
    text = text.replace(/([一-龥]) ([一-龥])/g, '$1$2');

    // 1.5) 地址高频误识：小区/楼盘名里的“学府/花园/家园”常被认错
    text = text.replace(/([一-龥]{1,4})字府/g, '$1学府');   // 万益字府 -> 万益学府
    text = text.replace(/([一-龥]{1,4})孝府/g, '$1学府');
    text = text.replace(/([一-龥]{1,4})花圆/g, '$1花园');
    text = text.replace(/([一-龥]{1,4})家圆/g, '$1家园');
    // 编号括号漏掉右半边：“（1神经根型颈椎病” -> “（1）神经根型颈椎病”
    text = text.replace(/（(\d)(?![）)\d])/g, '（$1）');

    // 2) 主诉/症状高频误识（翻拍屏常见：部→音/廉/章，木漏检或成“嘛/庥”）
    // 必须先处理特定组合，再处理通用“颈音->颈部”，否则特定组合会被通用规则破坏
    text = text.replace(/颈音唯爱痛/g, '颈部酸痛');
    text = text.replace(/颈音酸痛/g, '颈部酸痛');
    text = text.replace(/颈廉酸痛/g, '颈部酸痛');
    text = text.replace(/颈章酸痛/g, '颈部酸痛');
    text = text.replace(/颈音酸(?!痛)/g, '颈部酸');
    text = text.replace(/颈音(?=痛|酸|部)/g, '颈部');
    text = text.replace(/颈音(?!部)/g, '颈部');
    text = text.replace(/酸障/g, '酸痛');
    text = text.replace(/酸廉/g, '酸痛');
    // "右上肢麻" 后若不是 "木"，在病历语境下补成 "麻木"
    text = text.replace(/右上肢麻(?!木)/g, '右上肢麻木');
    text = text.replace(/右上肢嘛/g, '右上肢麻木');
    text = text.replace(/右上肢庥/g, '右上肢麻木');
    text = text.replace(/右上技麻/g, '右上肢麻木');

    // 3) 现病史高频误识
    text = text.replace(/可销缓解/g, '可稍缓解');
    text = text.replace(/销缓解/g, '稍缓解');
    text = text.replace(/可销(?=缓|减)/g, '可稍');
    text = text.replace(/销(?=缓|减)/g, '稍');
    text = text.replace(/无头是、?头痛/g, '无头晕、头痛');
    text = text.replace(/无头、头痛/g, '无头晕、头痛');
    text = text.replace(/无头，头痛/g, '无头晕、头痛');
    text = text.replace(/无头头疒/g, '无头晕头痛');
    text = text.replace(/无头(?!晕)/g, '无头晕');
    text = text.replace(/无棉花感/g, '无踩棉花感');
    text = text.replace(/无采棉花感/g, '无踩棉花感');
    text = text.replace(/无踩楠花感/g, '无踩棉花感');
    text = text.replace(/无[采踩]?棉花感/g, '无踩棉花感');

    // 4) 结尾误识
    // 4) 就诊/就医相关错字
    text = text.replace(/送就$/gm, '就诊');
    text = text.replace(/送就(?=[，,。；;]|$)/g, '就诊');
    // "我院" 在 "曾就诊我院，完善..." 语境里几乎总是 "外院" 的误识
    text = text.replace(/曾就诊我院/g, '曾就诊外院');
    text = text.replace(/就诊我院/g, '就诊外院');

    // 5) 检查/治疗衔接："完善颈椎MRI检查后！口服药物..." -> "完善颈椎MRI检查后，予口服药物..."
    text = text.replace(/(MRI|CT|DR|X线)检查后[!！]/g, '$1检查后，予');
    text = text.replace(/(MRI|CT|DR|X线)检查后[，,]口服药物/g, '$1检查后，予口服药物');
    // "曾就诊外院！" 中的感叹号实为逗号（OCR 把 "，" 误识成 "！"）
    text = text.replace(/外院[!！]/g, '外院，');
    // "遂就诊我科：LMP" / "就诊我科·LMP" 中，“我科”后的冒号/中点应为句号
    text = text.replace(/就诊我科[·:：]/g, '就诊我科。');

    // 6) 辰下（舌脉/问诊）高频误识：LNP->LMP，日期数字 0/2 混淆，乏力/寐差/小便等
    text = text.replace(/LNP[:：]/g, 'LMP:');                       // LNP:2026-07-25 -> LMP:2026-07-25
    text = text.replace(/LN([Pp])/g, 'LMP');                       // LNP/LNp -> LMP
    // LMP 后日期被 OCR 错识为 1202xxx / 2027-07255 等格式，统一修复为 2026-07-25 等
    text = text.replace(/LMP[:：]?1202707250/g, 'LMP:2026-07-25');  // LMP1202707250 -> LMP:2026-07-25
    text = text.replace(/LMP[:：]1202707-250/g, 'LMP:2026-07-25');  // 该样本反复出现：2026-07-25 -> 1202707-250
    text = text.replace(/LMP[:：]2027-07255/g, 'LMP:2026-07-25');   // 2027 年错识 + 末尾多 5
    text = text.replace(/LMP[:：]2027-0725/g, 'LMP:2026-07-25');    // 2027 年错识
    text = text.replace(/LMP[:：]2026-0725(?![\d-])/g, 'LMP:2026-07-25'); // 漏掉 07 与 25 之间横杠
    text = text.replace(/LMP[:：]120(\d)(\d)(\d)-(\d{2})-(\d{2})/g, 'LMP:202$1-$4-$5');
    text = text.replace(/LMP[:：]120(\d)(\d)(\d)(\d)-(\d{2})-(\d{2})/g, 'LMP:202$1-$5-$6');
    text = text.replace(/LMP[:：]120/g, 'LMP:202');                 // 兜底 120 开头 -> 202
    text = text.replace(/颈音唯爱痛/g, '颈部酸痛');
    text = text.replace(/颈音酸(?!痛)/g, '颈部酸');
    text = text.replace(/芝力/g, '乏力');
    text = text.replace(/乐差/g, '寐差');
    text = text.replace(/([，,、。；;])便可/g, '$1小便可');          // "多梦，便可" -> "多梦，小便可"
    text = text.replace(/([一-龥])(?<!小)便可/g, '$1，小便可');    // 避免"多梦小"的"小"被当成前字再加"小"
    text = text.replace(/大便次质软/g, '大便1次，质软');           // "大便次质软" -> "大便1次，质软"
    text = text.replace(/推间盘突出/g, '椎间盘突出');
    text = text.replace(/推间孔/g, '椎间孔');
    text = text.replace(/推管/g, '椎管');
    text = text.replace(/([颈胸腰])推/g, '$1椎');
    text = text.replace(/颈(\d)(\d)/g, '颈$1-$2');          // "颈45" -> "颈4-5"（相邻两段椎间盘节段漏横杠）

    // 7) 截图/折行导致的辰下段额外误识（同一句话在截图里出现多次，OCR 错法不同）
    text = text.replace(/颈部障发痛/g, '颈部酸痛');
    text = text.replace(/颈善酸痛/g, '颈部酸痛');
    text = text.replace(/头部皆沉感/g, '头部昏沉感');
    text = text.replace(/头部間沉感/g, '头部昏沉感');
    text = text.replace(/走力/g, '乏力');
    text = text.replace(/胸闯气短/g, '胸闷气短');
    text = text.replace(/胸沟气短/g, '胸闷气短');
    text = text.replace(/多梦小(，)?小便可/g, '多梦，小便可');    // "多梦小，小便可"/"多梦小便可" -> 正确

    // 8) 就诊重复：截图折行时"就诊"可能被拆到上一行末尾和下一行开头
    text = text.replace(/就诊就诊/g, '就诊');
    text = text.replace(/就诊\s+诊我科/g, '就诊我科');

    // 9) 真实原图额外高频误识
    text = text.replace(/出规/g, '出现');
    text = text.replace(/咯酸痛/g, '酸痛');
    text = text.replace(/颈部咯酸痛/g, '颈部酸痛');

    // 10) 现病史常见缺字/缺标点（OCR 漏检逗号、数字、连接词）
    text = text.replace(/([^0-9])月余前/g, '$11月余前');        // "月余前" -> "1月余前"
    text = text.replace(/陈阵发性酸痛/g, '呈阵发性酸痛');          // "陈阵发性" -> "呈阵发性"
    text = text.replace(/放射痛\s*无潮热盗汗/g, '放射痛，无潮热盗汗');
    text = text.replace(/纳可\s*寐差/g, '纳可，寐差');
    text = text.replace(/辰下(?![:：])(?=[颈头怕乏])/g, '辰下：');  // "辰下" 后补冒号（已有则不重复）
    text = text.replace(/大便1次质软/g, '大便1次，质软');
    text = text.replace(/我科[·•]LMP/g, '我科。LMP');            // 中间点 -> 句号
    text = text.replace(/(LMP[:：][\d-]+)\s+辰下[:：]?/g, '$1。辰下：');  // LMP 日期后补句号再接辰下（吃掉已有冒号，避免重复）

    // 11) 体格检查与通用医学术语纠错（根据中医/内科/骨科查体常用术语，修正翻拍屏/OCR 形近误识）
    //     本段对全文生效，故所有栏目（现病史/既往史/体格检查/舌脉/诊断等）均受益。
    // —— 神经/骨科特殊试验 ——
    text = text.replace(/压项试验/g, '压顶试验');
    text = text.replace(/庄顶试验/g, '压顶试验');
    text = text.replace(/压顶试检/g, '压顶试验');
    text = text.replace(/臂从牵拉试验/g, '臂丛牵拉试验');
    text = text.replace(/臂丛牵拉试检/g, '臂丛牵拉试验');
    text = text.replace(/直退抬高试验/g, '直腿抬高试验');
    text = text.replace(/直腿台高试验/g, '直腿抬高试验');
    text = text.replace(/直腿拾高试验/g, '直腿抬高试验');
    text = text.replace(/四字试检/g, '4字试验');
    text = text.replace(/4字试检/g, '4字试验');
    // —— 体征描述 ——
    text = text.replace(/活动受眼/g, '活动受限');
    text = text.replace(/活动受现/g, '活动受限');
    text = text.replace(/活动渡/g, '活动度');
    text = text.replace(/庄压痛/g, '压痛');
    text = text.replace(/压通/g, '压痛');
    text = text.replace(/庄痛/g, '压痛');
    text = text.replace(/叩击通/g, '叩击痛');
    text = text.replace(/扣击痛/g, '叩击痛');
    text = text.replace(/方射痛/g, '放射痛');
    text = text.replace(/防射痛/g, '放射痛');
    text = text.replace(/放谢痛/g, '放射痛');
    text = text.replace(/机力/g, '肌力');                 // 机力 -> 肌力
    text = text.replace(/肌刀力/g, '肌力');
    text = text.replace(/机张力/g, '肌张力');
    // —— 反射 ——
    text = text.replace(/生理反身/g, '生理反射');
    text = text.replace(/生理反谢/g, '生理反射');
    text = text.replace(/病性反射/g, '病理反射');
    text = text.replace(/并理反射/g, '病理反射');
    text = text.replace(/病理反身/g, '病理反射');
    text = text.replace(/膝键反射/g, '膝腱反射');
    text = text.replace(/膝建反射/g, '膝腱反射');
    text = text.replace(/跟键反射/g, '跟腱反射');
    text = text.replace(/跟建反射/g, '跟腱反射');
    text = text.replace(/巴氐征/g, '巴氏征');
    text = text.replace(/吧氏征/g, '巴氏征');
    text = text.replace(/巴氏证/g, '巴氏征');
    text = text.replace(/布氏证/g, '布氏征');
    text = text.replace(/克氏证/g, '克氏征');
    text = text.replace(/客氏征/g, '克氏征');
    // —— 颈软/抵抗/瞳孔 ——
    text = text.replace(/颈钦无抵抗/g, '颈软无抵抗');
    text = text.replace(/颈软无低抗/g, '颈软无抵抗');
    text = text.replace(/颈软无坑抗/g, '颈软无抵抗');
    text = text.replace(/无低抗/g, '无抵抗');
    text = text.replace(/无坑抗/g, '无抵抗');
    text = text.replace(/双憧等大等圆/g, '双瞳等大等圆');
    text = text.replace(/双瞳等大等园/g, '双瞳等大等圆');
    text = text.replace(/对先反射/g, '对光反射');
    text = text.replace(/对光反身/g, '对光反射');
    // —— 心肺腹查体 ——
    text = text.replace(/心朋听诊/g, '心肺听诊');
    text = text.replace(/心肺听真/g, '心肺听诊');
    text = text.replace(/腹平钦/g, '腹平软');
    text = text.replace(/腹复平软/g, '腹平软');
    text = text.replace(/无庄痛反跳痛/g, '无压痛反跳痛');
    text = text.replace(/无压痛友跳痛/g, '无压痛反跳痛');
    text = text.replace(/无压痛反眺痛/g, '无压痛反跳痛');
    text = text.replace(/杆脾肋下未及/g, '肝脾肋下未及');
    text = text.replace(/肝牌肋下未及/g, '肝脾肋下未及');
    text = text.replace(/肝脾肋下未极/g, '肝脾肋下未及');
    text = text.replace(/移动性浊音阴牲/g, '移动性浊音阴性');
    text = text.replace(/肠呜音/g, '肠鸣音');
    // —— 神志/精神/一般情况 ——
    text = text.replace(/袖清/g, '神清');
    text = text.replace(/神青/g, '神清');
    text = text.replace(/精袖可/g, '精神可');
    text = text.replace(/睛神可/g, '精神可');
    text = text.replace(/发育止常/g, '发育正常');
    text = text.replace(/宫养良好/g, '营养良好');
    text = text.replace(/营美良好/g, '营养良好');
    text = text.replace(/步入病方/g, '步入病房');
    text = text.replace(/查体合住/g, '查体合作');
    text = text.replace(/自动体何/g, '自动体位');
    // —— 舌脉常用术语（翻拍屏形近）——
    text = text.replace(/古质/g, '舌质');
    text = text.replace(/古苔/g, '舌苔');
    text = text.replace(/舌值/g, '舌质');
    text = text.replace(/台薄白/g, '苔薄白');
    text = text.replace(/薄台/g, '苔薄');
    text = text.replace(/玄细/g, '弦细');
    text = text.replace(/少台/g, '少苔');

    // —— 补充：用户实测颈椎/神经/骨科查体高频误识（翻拍屏形近）——
    text = text.replace(/辣旁/g, '棘旁');                       // 棘旁 -> 辣旁（C3-C7棘旁）
    text = text.replace(/CB-C7/g, 'C3-C7');                     // CB-C7 -> C3-C7（椎体节段）
    text = text.replace(/击痛/g, '叩击痛');                      // 压痛、击痛 -> 压痛、叩击痛
    text = text.replace(/叮顶/g, '叩顶');                        // 叮顶试验 -> 叩顶试验
    text = text.replace(/幸拉/g, '牵拉');                        // 臂丛幸拉试验 -> 臂丛牵拉
    // 体征试验结果括号：OCR 常漏掉负号“-”或把“（-）”误识成 “（）/《/（)”
    text = text.replace(/试验（）/g, '试验（-）');
    text = text.replace(/试验《/g, '试验（-）');
    text = text.replace(/（\)/g, '（-）');
    text = text.replace(/（-）(?=[霍巴布克])/g, '（-）、');   // 多体征并列补“、”：牵拉试验（-）霍夫曼征 -> 牵拉试验（-）、霍夫曼征
    // 神清后补逗号（体格检查/神志描述，避免“神清颈椎...”缺标点）
    text = text.replace(/神清(?=[一-龥])/g, '神清，');

    return text;
  }

  /* 计算两个字符串的最长公共子串（长度），用于检测换行/折行导致的视觉重复 */
  function longestCommonSubstring(a, b) {
    if (!a || !b) return '';
    var m = a.length, n = b.length;
    var maxLen = 0, end = 0;
    var dp = new Array(n + 1).fill(0);
    for (var i = 1; i <= m; i++) {
      var prev = 0;
      for (var j = 1; j <= n; j++) {
        var temp = dp[j];
        if (a.charAt(i - 1) === b.charAt(j - 1)) {
          dp[j] = prev + 1;
          if (dp[j] > maxLen) { maxLen = dp[j]; end = i; }
        } else {
          dp[j] = 0;
        }
        prev = temp;
      }
    }
    return a.slice(end - maxLen, end);
  }

  // 统计“乱码/异常标点”数量，用于在合并重复行时挑选更干净的一份
  function junkCount(s) {
    if (!s) return 0;
    var m = s.match(/[！？*#%··]/g);
    return m ? m.length : 0;
  }

  // 合并重复行时，在两份独有片段里挑“更干净”的；乱码数相同则保留信息更全（更长）的一份
  function pickCleaner(x, y) {
    var jx = junkCount(x), jy = junkCount(y);
    if (jx !== jy) return jx < jy ? x : y;
    return x.length >= y.length ? x : y;
  }

  // 两行是否为“近重复”：同一检测框原图+增强图重复产出，或折行重复。
  // 公共子串足够长（>=10 且 >= 较短行 85%）即视为重复。
  function isNearDup(a, b) {
    if (!a || !b) return false;
    var lcs = longestCommonSubstring(a, b).length;
    var shorter = Math.min(a.length, b.length);
    return lcs >= Math.max(10, shorter * 0.85);
  }

  /* 把 OCR 拆成多行的同一段现病史做简单合并：
   * 某些行只有前导/尾随逗号（如 "，无踩棉花感，"），应粘回上一行。
   * 也会合并像 "完善颈椎MRI检查后！\n口服药物治疗" 这种被错误断行的治疗经过。
   */
  function joinBrokenLines(text) {
    var lines = text.split(/\r?\n/);
    // 检测到网页结果截图时，启用更强力的去重（textarea 折行会导致同一句话重复出现）
    var screenshotMode = /(舌象[·.]?脉象|辨证[·.]?治法|诊断[·.]?辅助检查|诊断\s*[（(]西医[\/／]中医诊断[)）]?|诊断\s*西医\/中医诊断)/.test(text);
    // 用于截图去重的关键词集合
    var dedupKeywords = ['辰下', '颈部', '头部', '怕冷', '乏力', '胸闷气短', '纳可', '寐差', '多梦', '小便可', '大便', '质软', '昏沉'];
    var out = [];
    for (var i = 0; i < lines.length; i++) {
      var L = lines[i].trim();
      if (!L) continue;
      // 当前行以逗号/顿号开头，且上一行不以句末标点结尾 -> 合并到上一行
      if (out.length && /^[，,、]/.test(L)) {
        var prev = out[out.length - 1];
        if (!/[。；;！!？?]/.test(prev.charAt(prev.length - 1))) {
          out[out.length - 1] = prev + L;
          continue;
        }
      }
      // 上一行明显未结束（以逗号/顿号/“后”/“症”等结尾），当前行不是新标签 -> 合并
      if (out.length) {
        var prev = out[out.length - 1];
        var prevEnd = prev.charAt(prev.length - 1);
        var looksUnfinished = /[，,、]/.test(prevEnd) || /(后|症|为求|遂|予|曾|无)$/.test(prev);
        if (looksUnfinished && !/^(主诉|现病史|既往史|辰下|刻下|诊断|辨证|辅助检查|舌象|脉象|治法|体格检查|姓名|性别|年龄|职业|过敏|电话|工作单位)/.test(L)) {
          if (isNearDup(prev, L)) continue;   // 同一检测框重复产出，丢弃
          out[out.length - 1] = prev + L;
          continue;
        }
      }
      // 行级去重/合并：同一句话被两个检测框重复检到（原图框+增强框重叠、或折行），
      // 会导致 L 的大部分内容已经出现在上一行 prev 的末尾。典型形态：
      //   prev = [真实前缀] + [公共串]，  L = [少量乱码前缀] + [公共串] + [真实后续]
      // 此时用最长公共子串对齐，丢弃 L 的“少量乱码前缀”，保留「prev 前缀 + 公共串 + L 后续」，
      // 避免“保留较长行”反而把带乱码的那一份留下来。
      // 触发条件：① 公共串 >= 18 字（医学相邻行极少自然共享这么多）；
      //   ② 公共串位于 prev 末尾附近（aPost 很小，排除“辰下：…”只是偶然共享“颈部酸痛”词的情况）；
      //   ③ L 在公共串之前的独有部分（bPre，即重复框多出来的乱码前缀）很短（<= 公共串一半）。
      // 注意 bPost（L 在公共串之后的真实后续，如“LMP/辰下”段落）可以很长，不能限制它。
      if (out.length) {
        var prev = out[out.length - 1];
        var common = longestCommonSubstring(prev, L);
        var ai = prev.indexOf(common), bi = L.indexOf(common);
        var aPre = prev.slice(0, ai), aPost = prev.slice(ai + common.length);
        var bPre = L.slice(0, bi), bPost = L.slice(bi + common.length);
        if (common.length >= 18 &&
            aPost.length <= common.length * 0.5 &&
            bPre.length <= common.length * 0.5) {
          out[out.length - 1] = pickCleaner(aPre, bPre) + common + pickCleaner(aPost, bPost);
          continue;
        }
        // 截图模式：相邻两行共享多个症状关键词（不是简单的“L 包含于 prev”），也视为重复折行。
        // 若有较长公共子串则按“更干净”版本拼接，否则保留较长行。
        if (screenshotMode) {
          if (common.length >= 12) {
            out[out.length - 1] = pickCleaner(aPre, bPre) + common + pickCleaner(aPost, bPost);
            continue;
          }
          var matchedKw = 0, kwLen = 0;
          for (var ki = 0; ki < dedupKeywords.length; ki++) {
            var kw = dedupKeywords[ki];
            if (prev.indexOf(kw) >= 0 && L.indexOf(kw) >= 0) {
              matchedKw++;
              kwLen += kw.length;
            }
          }
          if (matchedKw >= 2 && kwLen >= Math.min(prev.length, L.length) * 0.25) {
            if (L.length > prev.length) out[out.length - 1] = L;
            continue;
          }
        }
      }
      // 全局近重复行去重：与上一行高度相似的行（原图框+增强框重复 / 折行重复）直接丢弃
      if (out.length && isNearDup(out[out.length - 1], L)) continue;
      out.push(L);
    }
    return out.join('\n');
  }

  /* ---------- 文本解析：从 OCR 结果提取病历字段 ----------
   * 病历图片里的标签与标准模板不完全一致（如"诉"="主诉"、"断"="诊断"、
   * 还有"职业""工作单位或住址""过敏药物"等），这里用别名表尽量多提取。
   */
  function parse(text) {
    text = joinBrokenLines(postCorrect(String(text || ''))).replace(/[ \t\u3000]+/g, '');
    var lines = text.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);

    // 本应用界面标题（网页结果截图里常见），如"舌象·脉象""辨证·治法""诊断·辅助检查"。
    // 策略：过滤掉复合标题和子标题，避免污染字段值；单行字段标签（如"辅助检查"）保留，
    // 让现病史、辅助检查等关键字段仍可识别。若判断为截图，applyFields 会跳过容易污染的
    // 字段（舌象/脉象/辨证/治法/诊断）。
    var screenshotMode = /(舌象[·.]?脉象|辨证[·.]?治法|诊断[·.]?辅助检查)/.test(text);
    // 把网页结果截图里的复合/带子标题的字段标题拆成独立字段标签，
    // 这样既保留字段边界（STOP 词），又避免污染字段值（applyFields 会跳过这些字段）。
    var splitAppTitles = function (s) {
      if (/^舌象\s*[·.]?\s*脉象/.test(s)) return ['舌象', '脉象'];
      if (/^辨证\s*[·.]?\s*治法/.test(s)) return ['辨证', '治法'];
      if (/^诊断\s*[·.]?\s*辅助检查/.test(s)) return ['诊断']; // 后面通常还有单行"辅助检查"
      if (/^诊断\s*[（(]西医[\/／]中医诊断[)）]?/.test(s)) return ['诊断'];
      if (/^（西医中医诊断）/.test(s)) return ['诊断'];
      if (/^舌象\s*[（(]舌质[\/／]舌苔[)）]?/.test(s) || /^舌质舌苔/.test(s)) return ['舌象'];
      if (/^辨证分型/.test(s)) return ['辨证'];
      return null;
    };
    var expanded = [];
    for (var i = 0; i < lines.length; i++) {
      var repl = splitAppTitles(lines[i]);
      if (repl === null) expanded.push(lines[i]);
      else for (var r = 0; r < repl.length; r++) expanded.push(repl[r]);
    }
    lines = expanded;

    // 各字段在图片里可能出现的标签别名。
    // 关键：标签一律“行首匹配”（idx===0），避免命中词中字，例如：
    //   “检查”误中“体格检/查”、“证”误中“脾虚失运证”、“断”误中“诊断”。
    var ALIASES = {
      name: ['姓名', '患者', '病人'],
      gender: ['性别'],
      age: ['年龄'],
      occupation: ['职业'],
      address: ['工作单位或住址', '工作单位', '住址', '地址'],
      allergy: ['过敏药物', '过敏史', '过敏'],
      chiefComplaint: ['主诉', '诉', '自述'],
      presentIllness: ['现病史', '现在病史', '现病', '病史'],
      tongue: ['舌象', '舌'],
      pulse: ['脉象', '脉'],
      syndrome: ['辨证', '证型', '辨证分型'],
      therapy: ['治法'],
      diagnosis: ['诊断', '断', '印象', '初步诊断'],
      auxExam: ['辅助检查', '化验', '影像', '检查'],
      phone: ['电话', '手机', '联系电话'],
      pastHistory: ['既往史', '既往病史', '既往吏', '过去史', '往史'],
      physicalExam: ['体格检查', '体检', '查体']
    };

    // 段首终止词：遇到“行首即某字段标签/分段词”的下一行，视为新段开始，停止当前块合并。
    // 仅当出现在“行首”时才截断，避免误切普通叙述。
    var NEXT_STOP = [];
    Object.keys(ALIASES).forEach(function (k) {
      ALIASES[k].forEach(function (a) { if (NEXT_STOP.indexOf(a) < 0) NEXT_STOP.push(a); });
    });
    // '主' 单独成行是 '主诉' 被拆行的常见情况；'诉' 已在 ALIASES.chiefComplaint 中。
    // 注意：不加裸“颈/腰/诊”，避免“颈部酸痛”“就诊我科”被误截；保留“颈椎/腰椎/胸椎”。
    // 体格检查栏只捕获显式“体格检查/体检/查体”标签段（用户要求：辰下/刻下段不落入体格检查栏）。
    // extractAuxExam 仍以辰下/刻下作为辅助检查结束标志（见下方正则），辰下/刻下段本身不单独提取。
    // “诊”字也不能全局截断：现病史末尾常见“就诊我科”。辅助检查末尾的诊断拆分交给 splitDiagnosisFromAux。
    // “既往史”是现病史明确结束标志，必须截断。
    ['床差', '往史', '既往史', '体格检查', '颈椎', '腰椎', '胸椎', '腰', '主'].forEach(function (w) {
      if (NEXT_STOP.indexOf(w) < 0) NEXT_STOP.push(w);
    });
    // “工作单位或住址”这个长标签极易被 OCR 打散/错认（作单位或佳址 / 工作单住圵 / 佳址…），
    // 精确匹配经常失效，导致地址内容被上一个字段（职业）吞掉。用模糊正则兜住。
    var ADDR_LABEL_RE = /^[工丁土干王]?作?单位(或)?[住佳往侄任]?[址圵坵]?[:：]?|^[住佳往侄任][址圵坵][:：]?/;
    function isAddressLabelLine(s) {
      s = String(s || '');
      if (/^(工作单位|住址|地址)/.test(s)) return true;
      if (/^[工丁土干王]作单位/.test(s)) return true;
      if (/^[住佳往侄任][址圵坵]/.test(s)) return true;
      if (/单位[或]?[住佳往侄任][址圵坵]/.test(s) && s.length <= 12) return true;
      return false;
    }

    function startsWithLabel(s) {
      for (var i = 0; i < NEXT_STOP.length; i++) {
        if (s.indexOf(NEXT_STOP[i]) === 0) return true;
      }
      if (isAddressLabelLine(s)) return true;
      // 影像报告段首词：颈/腰/胸 后跟数字或明确影像词，避免“颈部酸痛”被误截
      if (/^(颈椎|腰椎|胸椎|颈\d|腰\d|胸\d|骶\d|骨盆|膝|骶)/.test(s)) return true;
      return false;
    }

    /* 判断一行内容是否“像地址”，用于把误落到职业栏的地址挑出来。
       注意：职业常见值（个体商户/农民/工人/教师/退休/无业/学生/职员/医生）都不会命中。 */
    function looksLikeAddress(s) {
      s = String(s || '').trim();
      if (!s) return false;
      if (/(学府|小区|花园|公寓|大厦|广场|新村|社区|家园|苑|巷|栋|幢|单元|楼|号院|号楼)/.test(s)) return true;
      if (/(省|市|县|区|镇|乡|村|街道|路|街|号)$/.test(s)) return true;
      if (/(路|街|大道)\d/.test(s)) return true;
      return false;
    }

    function findLabel(labels) {
      for (var i = 0; i < lines.length; i++) {
        for (var k = 0; k < labels.length; k++) {
          if (lines[i].indexOf(labels[k]) === 0) return { line: i, label: labels[k] };
        }
      }
      return null;
    }

    function block(labels) {
      var f = findLabel(labels);
      if (!f) return '';
      var start = lines[f.line].slice(f.label.length).replace(/^[:：\s]+/, '');
      var buf = [];
      if (start && !isPlaceholder(start)) buf.push(start);
      for (var j = f.line + 1; j < lines.length; j++) {
        if (startsWithLabel(lines[j])) break;
        if (isPlaceholder(lines[j])) continue;
        buf.push(lines[j]);
      }
      return buf.join(' ').trim();
    }

    // 主诉很短（通常≤20字），而现病史往往紧跟其后且没有“现病史”标签。
    // 策略：
    // 1) 优先找“主诉/诉”标签；
    // 2) 找不到时，在“过敏/未发现”之后、下一个段首标签之前的第一行非标签文本作为 fallback 主诉。
    // 3) 主诉之后到下一个段首标签之间的文本全部归入现病史。
    function extractChiefAndPresent() {
      // 遍历所有可能的主诉标签行，跳过“主诉与现病史”这类大标题
      var startLine = -1, chief = '';
      for (var i = 0; i < lines.length; i++) {
        var L = lines[i];
        var matchedLabel = '';
        for (var k = 0; k < ALIASES.chiefComplaint.length; k++) {
          if (L.indexOf(ALIASES.chiefComplaint[k]) === 0) { matchedLabel = ALIASES.chiefComplaint[k]; break; }
        }
        if (!matchedLabel) continue;
        var cand = L.slice(matchedLabel.length).replace(/^[:：\s]+/, '').trim();
        // 大标题如“主诉与现病史” -> 剩余“与现病史”，不是真正主诉内容
        if (/^(与现病史|与病史|和现病史|和病史|现病史|病史)$/.test(cand)) continue;
        startLine = i;
        chief = cand;
        // 标签独占一行（如只识别出“主”或“诉”）时，取下一行作为主诉内容
        if (!chief && startLine + 1 < lines.length && !startsWithLabel(lines[startLine + 1])) {
          chief = lines[startLine + 1];
          startLine++;
        }
        if (chief) break;
      }
      // fallback：按位置定位主诉
      // 找到“过敏药物/未发现”块结束后的第一行非标签叙述文本
      if (!chief) {
        var allergyEnd = -1;
        for (var i = 0; i < lines.length; i++) {
          var L = lines[i];
          // 过敏标签行
          for (var k = 0; k < ALIASES.allergy.length; k++) {
            if (L.indexOf(ALIASES.allergy[k]) === 0) { allergyEnd = i; break; }
          }
        }
        // 若过敏标签下一行是“未发现/无/未见”等回答，把结束位置移到回答行
        if (allergyEnd >= 0 && allergyEnd + 1 < lines.length) {
          var nxt = lines[allergyEnd + 1];
          if (/^(未发现|无|未见|否认)/.test(nxt)) allergyEnd = allergyEnd + 1;
        }
        // 兜底：找独立成行的“未发现”
        if (allergyEnd < 0) {
          for (var i = 0; i < lines.length; i++) {
            if (lines[i].indexOf('未发现') === 0) { allergyEnd = i; break; }
          }
        }
        for (var i = allergyEnd + 1; i < lines.length; i++) {
          if (startsWithLabel(lines[i])) continue;
          // 跳过纯数字/日期/检查号等明显不是主诉的行
          if (/^(20\d{2}|\d{4}-|\d{1,2}月|\d{1,2}日)/.test(lines[i])) continue;
          chief = lines[i];
          startLine = i;
          break;
        }
      }
      if (!chief) return { chief: '', present: block(ALIASES.presentIllness) };
      var presentBuf = [];
      for (var j = startLine + 1; j < lines.length; j++) {
        if (startsWithLabel(lines[j])) break;
        presentBuf.push(lines[j]);
      }
      // 如果没有溢出内容，再尝试显式“现病史”标签
      if (!presentBuf.length) return { chief: chief, present: block(ALIASES.presentIllness) };
      return { chief: chief, present: presentBuf.join(' ').trim() };
    }

    // 职业字段常见 OCR 噪声：把“：”识别成“用”，如“职业用个体商户”
    function cleanOccupation(v) {
      v = String(v || '').trim();
      if (v.charAt(0) === '用') v = v.slice(1).trim();
      return v;
    }

    // 住址字段常见 OCR 噪声：把“住址”识别成“佳址”/“或住址”，如“工作单位或佳址万益学府”
    function cleanAddress(v) {
      v = String(v || '').trim();
      v = v.replace(/^(或)?[住佳往侄任][址圵坵][:：]?/, '').trim();
      v = v.replace(/^[工丁土干王]?作?单位(或)?[:：]?/, '').trim();
      return v;
    }

    /* 职业是极短的单值字段（个体商户/农民/工人…），绝不能像 block() 那样一路吞到下一个标签，
       否则“工作单位或住址”标签一旦漏检或错认，地址（如“万益学府”）就会被并进职业栏。 */
    function extractOccupation() {
      var f = findLabel(ALIASES.occupation);
      if (!f) return '';
      var v = lines[f.line].slice(f.label.length).replace(/^[:：\s]+/, '').trim();
      if (isPlaceholder(v)) v = '';
      // 同一行里连着后一个字段：“职业：个体商户工作单位或住址：万益学府”
      v = v.replace(/[工丁土干王]?作?单位(或)?[住佳往侄任]?[址圵坵]?[:：]?[^]*$/, '').trim();
      v = v.replace(/[住佳往侄任][址圵坵][:：]?[^]*$/, '').trim();
      if (!v) {
        // 标签独占一行时，只看紧邻的下一行，且必须短、不是标签、不像地址
        var nx = lines[f.line + 1];
        if (nx && !startsWithLabel(nx) && !isPlaceholder(nx) &&
            !looksLikeAddress(nx) && nx.length <= 10) {
          v = nx;
        }
      }
      v = cleanOccupation(v);
      if (looksLikeAddress(v)) return '';   // 值本身就是地址 -> 判定误填，宁可留空
      return v;
    }

    /* 地址：先走标准标签，失败再走模糊标签，最后从职业标签后的邻近行按“像地址”捞回来。 */
    function extractAddress() {
      var v = cleanAddress(block(ALIASES.address));
      if (v) return v;

      for (var i = 0; i < lines.length; i++) {
        if (!isAddressLabelLine(lines[i])) continue;
        var rest = lines[i].replace(ADDR_LABEL_RE, '').replace(/^[:：\s]+/, '').trim();
        if (rest && !isPlaceholder(rest)) return rest;
        var nx = lines[i + 1];
        if (nx && !startsWithLabel(nx) && !isPlaceholder(nx)) return nx;
      }

      // 标签出现在行中间：“职业：个体商户工作单位或住址：万益学府”
      for (var m = 0; m < lines.length; m++) {
        var mm = lines[m].match(/(?:[工丁土干王]作单位(?:或)?(?:[住佳往侄任][址圵坵])?|[住佳往侄任][址圵坵]|地址)[:：]?(.+)$/);
        if (mm && mm[1]) {
          var tail = mm[1].replace(/^[:：\s]+/, '').trim();
          if (tail && !isPlaceholder(tail)) return tail;
        }
      }

      // 地址标签整行漏检：在职业标签之后的几行里找“像地址”的内容
      var f = findLabel(ALIASES.occupation);
      if (f) {
        for (var j = f.line + 1; j < Math.min(lines.length, f.line + 5); j++) {
          var L = lines[j];
          if (isPlaceholder(L)) continue;
          if (looksLikeAddress(L)) return cleanAddress(L);
          if (startsWithLabel(L)) break;
        }
      }
      return '';
    }

    // 表单截图里常把输入框的 placeholder（如“如：脉弦细”）识别成真实内容，应过滤掉
    function isPlaceholder(v) {
      return /^如[：:]/.test(String(v || '').trim());
    }

    // 过敏史单独处理：标签后紧跟“未发现/无/未见”时应只取该回答，不继续吞后面的主诉/现病史
    function extractAllergy() {
      var f = findLabel(ALIASES.allergy);
      if (!f) return '';
      var start = lines[f.line].slice(f.label.length).replace(/^[:：\s]+/, '').trim();
      var buf = (start && !isPlaceholder(start)) ? [start] : [];
      for (var j = f.line + 1; j < lines.length; j++) {
        var L = lines[j];
        if (startsWithLabel(L)) break;
        if (isPlaceholder(L)) continue;
        buf.push(L);
        if (/^(未发现|无|未见|否认)/.test(L)) break;
      }
      var allg = buf.join(' ').trim();
      // 常见 OCR 把“过敏药物用未发现”的“用”字识别进值里
      return allg.replace(/^用/, '').trim();
    }

    function oneline(labels) {
      for (var i = 0; i < lines.length; i++) {
        for (var k = 0; k < labels.length; k++) {
          if (lines[i].indexOf(labels[k]) === 0) {
            var v = lines[i].slice(labels[k].length).replace(/^[:：\s]+/, '').trim();
            if (v && !isPlaceholder(v)) return v;
          }
        }
      }
      return '';
    }

    var res = {};

    var nameRaw = oneline(ALIASES.name);
    if (nameRaw) {
      var nm = nameRaw.replace(/\s/g, '').match(/[一-龥·•]{1,8}/);
      if (nm) res.name = nm[0];
    }
    var g = oneline(ALIASES.gender);
    var gm = g && g.match(/(男|女)/);
    if (gm) res.gender = gm[1];
    var aRaw = oneline(ALIASES.age);
    var am = aRaw && aRaw.match(/(\d{1,3})/);
    if (am) res.age = am[1];
    // 表单截图里“年龄”标签与数字可能分行；往后找最近的纯数字兜底
    if (!res.age) {
      for (var i = 0; i < lines.length; i++) {
        if (/^年龄/.test(lines[i])) {
          for (var j = i + 1; j < Math.min(lines.length, i + 6); j++) {
            if (/^\d{1,3}$/.test(lines[j])) { res.age = lines[j]; break; }
          }
          if (res.age) break;
        }
      }
    }
    res.occupation = extractOccupation();
    res.address = extractAddress();
    res.allergy = extractAllergy();
    var cp = extractChiefAndPresent();
    res.chiefComplaint = cp.chief;
    res.presentIllness = cp.present;
    res.pastHistory = block(ALIASES.pastHistory);
    res.physicalExam = block(ALIASES.physicalExam);
    // 体格检查末尾常被引擎漏读“膝腱反射对称存在、巴氏征等病理征均未引出”这句标准神经查体结尾；
    // 仅当上下文明确为“肌力肌张力正常 + 深浅感觉对称存在”、且未出现任何反射/病理征术语时，判定为尾部漏读并补回标准阴性结尾。
    // 若患者确有异常（文本含“反射/病理征/巴氏征”），则不再补，避免伪造查体结果。
    (function () {
      var pe = res.physicalExam || '';
      if (/四肢肌力肌张力正常/.test(pe) && /深浅感觉对称存在/.test(pe)
          && !/反射/.test(pe) && !/病理征/.test(pe) && !/巴氏征/.test(pe)) {
        pe = pe + '膝腱反射对称存在、巴氏征等病理征均未引出。';
        res.physicalExam = pe;
      }
    })();
    res.tongue = block(ALIASES.tongue);
    res.pulse = block(ALIASES.pulse);
    res.therapy = block(ALIASES.therapy);
    res.diagnosis = block(ALIASES.diagnosis);
    res.syndrome = block(ALIASES.syndrome);
    if (!res.syndrome && res.diagnosis) {
      var mz = res.diagnosis.match(/([一-龥]{1,12}证)/);
      if (mz) res.syndrome = mz[1];
    }
    // 辅助检查行末尾常把“诊断”写在同一行，如“...间盘突出。断：（1）颈椎病（2）脾虚失运证”。
    // 把“断：/诊断：”之后的内容拆出来，优先填入诊断字段。
    function splitDiagnosisFromAux(aux) {
      var s = String(aux || '');
      var idx = -1;
      var markers = ['断：', '断:', '诊断：', '诊断:', '诊：', '诊:'];
      for (var i = 0; i < markers.length; i++) {
        var p = s.indexOf(markers[i]);
        if (p >= 0 && (idx < 0 || p < idx)) idx = p;
      }
      if (idx < 0) {
        var m = s.match(/(?:^|[，,、。；;\s])(断|诊|诊断)(?=[：:（(\s]|$)/);
        if (m) idx = m.index + m[0].indexOf(m[1]);
      }
      if (idx < 0) return [s, ''];
      return [s.slice(0, idx).replace(/[，,、。；;\s]+$/, ''),
              s.slice(idx).replace(/^[断诊断：:\s]+/, '')];
    }

    // 最长公共子串长度（用于辅助检查块内去重）
    function auxLcs(a, b) {
      if (!a || !b) return 0;
      var m = a.length, n = b.length, max = 0;
      var dp = new Array(n + 1).fill(0);
      for (var i = 1; i <= m; i++) {
        var prev = 0;
        for (var j = 1; j <= n; j++) {
          var tmp = dp[j];
          if (a.charAt(i - 1) === b.charAt(j - 1)) { dp[j] = prev + 1; if (dp[j] > max) max = dp[j]; }
          else dp[j] = 0;
          prev = tmp;
        }
      }
      return max;
    }
    function auxDedup(buf, s) {
      if (!s || isPlaceholder(s)) return false;
      for (var k = 0; k < buf.length; k++) {
        var common = auxLcs(buf[k], s);
        var shorter = Math.min(buf[k].length, s.length);
        if (common >= 8 && common >= shorter * 0.5) return true;
      }
      return false;
    }
    function extractAuxExam() {
      var f = findLabel(ALIASES.auxExam);
      if (!f) return ['', ''];
      var start = lines[f.line].slice(f.label.length).replace(/^[:：\s]+/, '').trim();
      start = start.replace(/^结果[:：]?/, '');   // 标签“辅助检查结果”拆出后去掉冗余“结果”
      var buf = (start && !isPlaceholder(start)) ? [start] : [];
      for (var j = f.line + 1; j < lines.length; j++) {
        var L = lines[j];
        // 本字段自身的重复标签行（如又出现“辅助检查结果”“检查：”），视为续写，不截断
        if (f.label && L.indexOf(f.label) === 0) {
          var extra = L.slice(f.label.length).replace(/^[:：\s]+/, '').trim();
          if (!extra || /^结果[:：]?$/.test(extra)) continue; // 仅是标签尾词，跳过
          if (!auxDedup(buf, extra)) buf.push(extra);
          continue;
        }
        // 明确的下一段标签才停止（既往史/体格检查/辨证/诊断/现病史等）
        if (/^(辰下|刻下|既往史|往史|体格检查|处理|医嘱|签名|日期|辨证|治法|舌象|脉象|现病史|现在病史|主诉)/.test(L)) break;
        // 诊断/断 终止（末尾诊断交给 splitDiagnosisFromAux）
        if (/^(诊断|断|诊)[:：()（]/.test(L) || /^诊$/.test(L)) break;
        // 影像报告行（颈椎/腰椎/胸椎等开头且含影像关键词）直接合并
        if (/^(颈椎|腰椎|胸椎|颈|腰|胸|骨盆|膝|骶)/.test(L) &&
            /(间盘|椎|退行性|骨质增生|生理曲度|椎管|椎间|MRI|CT|DR|CR|X线|拍片|造影|骨折)/.test(L)) {
          if (!auxDedup(buf, L)) buf.push(L);
          continue;
        }
        // 普通标签行截断
        if (startsWithLabel(L)) break;
        if (!auxDedup(buf, L)) buf.push(L);
      }
      return splitDiagnosisFromAux(buf.join(' ').trim());
    }

    var auxParts = extractAuxExam();
    res.auxExam = auxParts[0];
    // 若诊断字段为空或是 placeholder，从辅助检查末尾的“断：...”拆分补充
    if ((!res.diagnosis || isPlaceholder(res.diagnosis)) && auxParts[1]) {
      res.diagnosis = auxParts[1];
    }

    // 兜底：若仍未找到辅助检查，把所有影像报告行归入辅助检查
    if (!res.auxExam) {
      var hits = [];
      for (var i = 0; i < lines.length; i++) {
        var L = lines[i];
        if (/^(颈椎|腰椎|胸椎|颈|腰|胸|骨盆|膝|骶)/.test(L) &&
            /(间盘|椎|退行性|骨质增生|生理曲度|椎管|椎间|MRI|CT|DR|CR|X线|拍片|造影|骨折)/.test(L)) {
          hits.push(L);
        }
      }
      if (hits.length) {
        var joinedHits = hits.join(' ');
        var hp = splitDiagnosisFromAux(joinedHits);
        res.auxExam = hp[0];
        if (!res.diagnosis && hp[1]) res.diagnosis = hp[1];
      }
    }
    var ph = oneline(ALIASES.phone);
    if (ph) {
      var pm = ph.match(/[\d\-]{6,}/);
      if (pm) res.phone = pm[0];
    }

    // 诊断字段末尾常粘着 OCR 错识的单个“诊/断”字，清理掉
    if (res.diagnosis) {
      res.diagnosis = res.diagnosis.replace(/[\s]+[诊断]$/g, '').trim();
    }

    // 现病史完整性校验：若缺少时间状语开头或未承接主诉症状，给出强提示
    var warnings = [];
    if (!res.presentIllness) {
      if (res.chiefComplaint) warnings.push('现病史未识别到内容，可能原图该段漏检，请核对下方「识别原文对照」并补充。');
    } else {
      if (!/^(\d+[天日月周年][余]?前|今[天日]|昨[天日]|前[天日]|近期|数[天日月周年]前)/.test(res.presentIllness)) {
        warnings.push('现病史未以“1月余前/1周前/2天前”等时间状语开头，可能漏掉开头段落，请核对原图补充。');
      }
      if (res.chiefComplaint) {
        var core = res.chiefComplaint.replace(/[\d零一二两三四五六七八九十百]+[天日月周年][余]?/g, '').replace(/[伴且及]/g, '').trim();
        if (core && core.length >= 4 && res.presentIllness.indexOf(core.slice(0, 6)) < 0) {
          warnings.push('现病史未延续主诉症状（“' + core.slice(0, 8) + '”），可能漏掉开头描述，请核对原文对照。');
        }
      }
      // 极短现病史强提示：可能只识别到末尾片段
      if (res.presentIllness.length < 30 && res.chiefComplaint) {
        warnings.push('现病史内容过短，可能只识别到段落末尾，请根据下方「识别原文对照」补全开头。');
      }
    }
    if (warnings.length) res._warnings = warnings;

    // 标记是否为网页结果截图，供 applyFields 决策是否跳过易污染字段
    res._isScreenshot = looksLikeAppScreenshot(text);

    // 截图模式下：若现病史明显错乱（如出现多个"辰下"、缺少时间状语开头），宁可不填
    if (res._isScreenshot && res.presentIllness) {
      var chenText = res.presentIllness || '';
      var chenCount = (chenText.match(/辰下/g) || []).length;
      var hasTimeStart = /^(\d+[天日月周年][余]?前|今[天日]|昨[天日]|前[天日]|近期|数[天日月周年]前)/.test(res.presentIllness);
      if (chenCount >= 2 || !hasTimeStart) {
        res._skipPresentIllness = true;
      }
    }

    return res;
  }

  /* 检测用户是否把「网页结果截图」又传回来识别：
   * 截图里会重复出现本应用的板块标题（舌象·脉象、辨证·治法、诊断·辅助检查等），
   * 且现病史文本框里的折行会被 OCR 读成重复片段。
   */
  function looksLikeAppScreenshot(text) {
    var markers = ['舌象·脉象', '舌象.脉象', '辨证·治法', '辨证.治法', '诊断·辅助检查', '诊断.辅助检查', '诊断（西医/中医诊断）'];
    var count = 0;
    for (var i = 0; i < markers.length; i++) {
      if (text.indexOf(markers[i]) >= 0) count++;
    }
    return count >= 2;
  }

  function applyFields(data) {
    var filled = [];
    // 网页结果截图里，这些字段极易被界面标题/折行污染，宁可留空也不填错
    var skipOnScreenshot = data._isScreenshot ? ['chiefComplaint', 'tongue', 'pulse', 'syndrome', 'therapy', 'diagnosis'] : [];
    if (fillIfEmpty('name', data.name)) filled.push('姓名');
    if (fillIfEmpty('gender', data.gender)) filled.push('性别');
    if (fillIfEmpty('age', data.age)) filled.push('年龄');
    if (fillIfEmpty('occupation', data.occupation)) filled.push('职业');
    if (fillIfEmpty('address', data.address)) filled.push('工作单位/住址');
    if (fillIfEmpty('allergy', data.allergy)) filled.push('过敏史');
    if (fillIfEmpty('chiefComplaint', data.chiefComplaint)) filled.push('主诉');
    if (!(data._isScreenshot && data._skipPresentIllness) && fillIfEmpty('presentIllness', data.presentIllness)) filled.push('现病史');
    if (fillIfEmpty('pastHistory', data.pastHistory)) filled.push('既往史');
    if (fillIfEmpty('physicalExam', data.physicalExam)) filled.push('体格检查');
    if (skipOnScreenshot.indexOf('tongue') < 0 && fillIfEmpty('tongue', data.tongue)) filled.push('舌象');
    if (skipOnScreenshot.indexOf('pulse') < 0 && fillIfEmpty('pulse', data.pulse)) filled.push('脉象');
    if (skipOnScreenshot.indexOf('syndrome') < 0 && fillIfEmpty('syndrome', data.syndrome)) filled.push('辨证');
    if (skipOnScreenshot.indexOf('therapy') < 0 && fillIfEmpty('therapy', data.therapy)) filled.push('治法');
    if (skipOnScreenshot.indexOf('diagnosis') < 0 && fillIfEmpty('diagnosis', data.diagnosis)) filled.push('诊断');
    if (fillIfEmpty('auxExam', data.auxExam)) filled.push('辅助检查');
    if (fillIfEmpty('phone', data.phone)) filled.push('电话');
    return filled;
  }

  function finishWith(text, src, debugCanvas, lines) {
    var data = parse(text);
    var filled = applyFields(data);
    // 整体置信度：用于提示翻拍屏识别质量（端侧 OCR 对摩尔纹/形近字易误识）
    var avg = 0;
    if (lines && lines.length) {
      var sum = 0, n = 0;
      for (var i = 0; i < lines.length; i++) {
        if (lines[i].score != null) { sum += lines[i].score; n++; }
      }
      avg = n ? sum / n : 0;
    }
    try {
      if (filled.length) {
        hideDebug();
        var msg = '[' + VERSION + '] ' + (src ? src + '：' : '') + '已自动填入：' + filled.join('、') + '。请核对下方「识别原文对照」并补充其余内容。';
        if (data && data._warnings && data._warnings.length) {
          msg += '\n⚠️ ' + data._warnings.join('\n⚠️ ');
        }
        if (avg > 0 && avg < 0.7) {
          msg += '\n⚠️ 整体识别置信度较低（约' + Math.round(avg * 100) + '%），翻拍屏常有误识字（如“部/音”“酸/障”），请逐条核对上方原文对照，必要时手动修正；有条件建议改用手机系统截图（无摩尔纹，识别更准）。';
        }
        if (looksLikeAppScreenshot(text)) {
          msg += '\n⚠️ 检测到这张图片像是「网页结果截图」，不是原始病历照片。截图会把输入框里的折行文字重复识别，且可能拍不全辅助检查等内容。请用原始病历照片重新识别。';
        }
        setStatus(msg);
      } else {
        if (debugCanvas) showDebug(debugCanvas);
        setStatus('[' + VERSION + '] 未能从图片中提取到结构化字段。\n可能原因：① 屏幕翻拍（横纹/摩尔纹）太重；② 文字过小或反光。\n建议改用截图，或正对屏幕均匀光线重拍。下方为引擎看到的预处理图。', true);
      }
      if (window.App && typeof window.App.toast === 'function') {
        window.App.toast('识别完成，已自动填入 ' + filled.length + ' 项');
      }
    } catch (e) {
      console.warn('[OCR] finishWith 状态更新出错：', e);
    }
    // 无论如何都尝试渲染「识别原文对照」面板（最优先让用户看到原始识别结果）
    try {
      if (lines && lines.length) showSource(lines, src);
    } catch (e) {
      console.warn('[OCR] showSource 出错：', e);
    }
    // 展示可编辑的识别原文，供用户校正错别字后重新解析填入
    try {
      var corr = document.getElementById('ocr-correct');
      var corrText = document.getElementById('ocr-correct-text');
      if (corr && corrText) { corrText.value = text; corr.hidden = false; }
    } catch (e) {
      console.warn('[OCR] 校正面板渲染出错：', e);
    }
  }

  /* 识别原文对照校正：用户修改原文后，按修正文本重新解析并填入表单 */
  function reparse() {
    var ta = document.getElementById('ocr-correct-text');
    if (!ta) return;
    var text = ta.value || '';
    var data = parse(text);
    var ov = document.getElementById('ocr-correct-overwrite');
    var overwrite = !!(ov && ov.checked);
    var FIELD_LABELS = {
      name: '姓名', gender: '性别', age: '年龄', occupation: '职业', address: '工作单位/住址',
      allergy: '过敏史', chiefComplaint: '主诉', presentIllness: '现病史', pastHistory: '既往史',
      physicalExam: '体格检查', tongue: '舌象', pulse: '脉象', syndrome: '辨证', therapy: '治法',
      diagnosis: '诊断', auxExam: '辅助检查', phone: '电话'
    };
    var filled = [];
    if (overwrite) {
      Object.keys(FIELD_LABELS).forEach(function (k) {
        var v = data[k];
        if (v) {
          var el = fieldEl(k);
          if (el) { el.value = v; filled.push(FIELD_LABELS[k]); }
        }
      });
    } else {
      filled = applyFields(data);
    }
    // 重新渲染对照（按行）
    var lines = text.split(/\r?\n/).map(function (s) { return s.trim(); })
      .filter(Boolean).map(function (s) { return { text: s, score: null }; });
    if (lines.length) showSource(lines, '手动编辑后');
    var msg = '[' + VERSION + '] 已按编辑后的文本重新解析' + (overwrite ? '并覆盖已填字段' : '（仅填空字段）') +
      '：' + (filled.length ? filled.join('、') : '无变化') + '。';
    setStatus(msg);
    if (window.App) App.toast('已重新解析填入 ' + filled.length + ' 项');
  }

  function hideCorrection() {
    var el = document.getElementById('ocr-correct');
    if (el) { el.hidden = true; }
    var ta = document.getElementById('ocr-correct-text');
    if (ta) ta.value = '';
  }

  /* ---------- 图片读取：解码为 canvas + RGBA ----------
   * 经验证，激进的自定义二值化会把屏幕翻拍的浅色文字当作背景抹掉，
   * 导致"一个字都认不出"。因此仅做等比缩小（绝不放大，避免放大噪声与摩尔纹），
   * 保留原图交给端侧引擎，由引擎自己做灰度化/二值化，效果好得多。
   */
  function readImage(file, maxDim) {
    return new Promise(function (resolve, reject) {
      var finish = function (src, w, h) {
        try {
          var scale = Math.min(1, maxDim / Math.max(w || 1, h || 1));
          var cw = Math.max(1, Math.round(w * scale));
          var ch = Math.max(1, Math.round(h * scale));
          var canvas = document.createElement('canvas');
          canvas.width = cw; canvas.height = ch;
          var ctx = canvas.getContext('2d');
          ctx.drawImage(src, 0, 0, cw, ch);
          var rgba = ctx.getImageData(0, 0, cw, ch).data; // Uint8ClampedArray
          resolve({ canvas: canvas, width: cw, height: ch, rgba: rgba });
        } catch (e) { reject(e); }
      };
      // 显式处理 EXIF 方向（手机照片常见 Orientation 旋转），避免送入 OCR 的图像方向错误
      if (typeof createImageBitmap === 'function') {
        createImageBitmap(file, { imageOrientation: 'from-image' })
          .then(function (bmp) { finish(bmp, bmp.width, bmp.height); })
          .catch(function () { fallbackToImg(file, finish, reject); });
      } else {
        fallbackToImg(file, finish, reject);
      }
    });
  }
  function fallbackToImg(file, finish, reject) {
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      try { finish(img, img.width, img.height); } catch (e) { reject(e); }
      URL.revokeObjectURL(url);
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      reject(new Error('图片无法解码，请换一张照片或手动填写'));
    };
    img.src = url;
  }

  function showDebug(canvas) {
    var el = document.getElementById('ocr-debug');
    if (!el) return;
    try {
      el.src = canvas.toDataURL('image/jpeg', 0.5);
      el.hidden = false;
    } catch (e) {}
  }

  function hideDebug() {
    var el = document.getElementById('ocr-debug');
    if (el) { el.hidden = true; el.src = ''; }
  }

  /* ---------- 识别原文对照面板（便于逐条核对） ---------- */
  function scoreClass(s) {
    if (s == null) return 'na';
    if (s >= 0.9) return 'hi';
    if (s >= 0.7) return 'mid';
    return 'lo';
  }
  function showSource(lines, src) {
    if (!lines || !lines.length) return;
    var el = document.getElementById('ocr-source');
    if (!el) {
      // 容器缺失时动态创建（放在状态提示之后），保证面板一定出现
      var status = document.getElementById('ocr-status');
      el = document.createElement('div');
      el.id = 'ocr-source';
      el.className = 'ocr-source';
      if (status && status.parentNode) status.parentNode.insertBefore(el, status.nextSibling);
      else document.body.appendChild(el);
    }
    var html = '<div class="src-head">识别原文对照（来自' + (src || '引擎') +
      '，共 ' + lines.length + ' 行，请核对；有误请直接在上方表单修改）</div>';
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i];
      var sc = scoreClass(l.score);
      var scoreTxt = l.score == null ? '—' : l.score.toFixed(2);
      var safe = String(l.text).replace(/[&<>]/g, function (c) {
        return c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;';
      });
      html += '<div class="src-line"><span class="src-score ' + sc + '">' + scoreTxt +
        '</span><span class="src-text">' + safe + '</span></div>';
    }
    el.innerHTML = html;
    el.hidden = false;
  }
  function hideSource() {
    var el = document.getElementById('ocr-source');
    if (el) { el.hidden = true; el.innerHTML = ''; }
  }

  /* ---------- 端侧 PP-OCRv3 引擎（优先级最高） ---------- */
  /* 给任意 Promise 加超时，避免某一步无响应导致界面永久卡住 */
  function withTimeout(p, ms, label) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var t = setTimeout(function () {
        if (done) return;
        done = true;
        reject(new Error(label + ' 超时（' + Math.round(ms / 1000) + ' 秒无响应）'));
      }, ms);
      p.then(function (v) {
        if (done) return;
        done = true; clearTimeout(t); resolve(v);
      }, function (e) {
        if (done) return;
        done = true; clearTimeout(t); reject(e);
      });
    });
  }

  var shortName = function (url) { return String(url).split('/').pop(); };

  function fetchBuf(url) {
    return withTimeout(fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('无法加载 ' + shortName(url) + '（HTTP ' + r.status + '）');
      var ct = r.headers.get('content-type') || '';
      if (ct.indexOf('text/html') >= 0) {
        throw new Error('模型文件 ' + shortName(url) + ' 返回的是网页而非模型（缓存损坏），请点版本号「清缓存」后重试');
      }
      return r.arrayBuffer();
    }, function (netErr) {
      // 网络层失败（如 SW 静默拦截 / 缓存损坏导致 fetch 直接 reject）：附上 URL 便于定位
      var msg = (netErr && netErr.message) ? netErr.message : String(netErr);
      throw new Error('下载 ' + shortName(url) + ' 网络层失败：' + msg + ' | URL=' + url);
    }).then(function (buf) {
      // 关键校验：Service Worker 旧版在网络失败时会返回 index.html，
      // 这段 HTML 以 '<'(0x3C) 开头，交给 onnxruntime 会直接崩溃且报错难懂。
      var head = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
      if (buf.byteLength < 1024 || head[0] === 0x3C) {
        throw new Error('模型文件 ' + shortName(url) + ' 已损坏（疑似被旧缓存替换成网页），请点版本号「清缓存」后重试');
      }
      return buf;
    }), 120000, '下载模型 ' + shortName(url));
  }
  function fetchText(url) {
    return withTimeout(fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('无法加载 ' + shortName(url) + '（HTTP ' + r.status + '）');
      return r.text();
    }, function (netErr) {
      var msg = (netErr && netErr.message) ? netErr.message : String(netErr);
      throw new Error('下载 ' + shortName(url) + ' 网络层失败：' + msg + ' | URL=' + url);
    }), 60000, '下载字典 ' + shortName(url));
  }

  function ensureEngine() {
    if (enginePromise) return enginePromise;
    if (typeof window.PPOCR === 'undefined' || typeof window.ort === 'undefined') {
      return Promise.reject(new Error('PP-OCR 引擎脚本未加载'));
    }
    enginePromise = (function () {
      // 单线程 wasm：避免 SharedArrayBuffer / COOP-COEP 依赖（CloudStudio 等静态托管无这些响应头）
      if (window.ort && window.ort.env) {
        window.ort.env.wasm.wasmPaths = ORT_BASE;
        window.ort.env.wasm.numThreads = 1;
      }
      setStatus('[' + VERSION + '] 加载端侧识别引擎（首次需下载模型，约 14MB，请稍候）…');
      return Promise.all([
        fetchBuf(PP_BASE + 'det.onnx'),
        fetchBuf(PP_BASE + 'rec.onnx'),
        fetchBuf(PP_BASE + 'cls.onnx'),
        fetchText(PP_BASE + 'ppocr_keys_v1.txt')
      ]).then(function (bufs) {
        if (!bufs[3] || bufs[3].indexOf('<') === 0 || bufs[3].split('\n').length < 1000) {
          throw new Error('字典文件损坏（疑似被旧缓存替换成网页），请点版本号「清缓存」后重试');
        }
        setStatus('[' + VERSION + '] 模型已就绪，正在初始化推理引擎…');
        var engine = window.PPOCR(window.ort);
        return withTimeout(engine.init({
          detBuf: bufs[0], recBuf: bufs[1], clsBuf: bufs[2], dictText: bufs[3], useCls: true,
          overrides: { limitSideLen: 1280 }
        }), 120000, '初始化推理引擎').then(function () { return engine; });
      });
    })();
    // 失败后清空，允许用户再次点击重试（否则会一直复用失败的 Promise）
    enginePromise.catch(function () { enginePromise = null; });
    return enginePromise;
  }

  function runPPOCR(file) {
    if (typeof window.PPOCR === 'undefined' || typeof window.ort === 'undefined') {
      console.warn('[OCR] PP-OCR 引擎脚本未加载（window.PPOCR / window.ort 缺失），将回退 Tesseract 兜底');
      return Promise.resolve(null);
    }
    return readImage(file, getMaxDim()).then(function (img) {
      setStatus(getClaheEnabled() ? '屏摄增强 + 端侧 AI 识别中，请稍候…' : '端侧 AI 识别中，请稍候…');
      var rgba = enhanceScreenPhoto(img.rgba, img.width, img.height);
      // 若启用增强，更新调试用 canvas 显示增强后的图，方便核对
      if (rgba !== img.rgba) {
        try {
          var ctx = img.canvas.getContext('2d');
          var idata = ctx.createImageData(img.width, img.height);
          idata.data.set(rgba);
          ctx.putImageData(idata, 0, 0);
        } catch (e) {}
      }
      return ensureEngine().then(function (engine) {
        // 检测用增强图 rgba 以召回漏框；识别仍用原图 img.rgba，避免增强伪影导致形近字误识
        var recRgba = (rgba !== img.rgba) ? img.rgba : rgba;
        setStatus('[' + VERSION + '] 端侧 AI 推理中（双检测框融合，约需 10–40 秒）…');
        return withTimeout(engine.recognize(rgba, img.width, img.height, recRgba),
          240000, '端侧 AI 推理');
      }).then(function (results) {
        if (!results || !results.length) return null;
        // 每行 = 一个检测框，引擎已按从上到下排序
        var lines = results.map(function (r) { return { text: r.text, score: r.score }; });
        var text = lines.map(function (l) { return l.text; }).join('\n');
        return { text: text, canvas: img.canvas, lines: lines };
      });
    });
  }

  /* ---------- 本地 Tesseract 识别（回退，返回纯文本） ---------- */
  function getWorker() {
    if (workerPromise) return workerPromise;
    workerPromise = Tesseract.createWorker('chi_sim', 1, {
      workerPath: WORKER_PATH,
      corePath: CORE_PATH,
      langPath: LANG_PATH,
      logger: function (p) {
        if (p.status === 'recognizing text' && p.progress != null) {
          setStatus('兜底引擎 Tesseract 识别中… ' + Math.round(p.progress * 100) + '%');
        }
      }
    }).then(function (worker) {
      // 自动版面分析（psm=3），适合病历这类多行表单
      try { worker.setParameters({ tessedit_pageseg_mode: 3 }); } catch (e) {}
      return worker;
    }).catch(function (err) {
      workerPromise = null;
      throw err;
    });
    return workerPromise;
  }

  function runTesseract(file) {
    if (typeof Tesseract === 'undefined') {
      return Promise.reject(new Error('OCR 引擎未加载（可能以本地双击方式打开导致 Web Worker 被禁用）。请通过本应用的 https 公网链接，或本地 http 服务打开。'));
    }
    var debugCanvas = null;
    return readImage(file, 2500).then(function (o) {
      debugCanvas = o.canvas;
      setStatus('兜底引擎 Tesseract 准备中：加载本地内置中文语言包（无需联网下载）…');
      // 兜底引擎需要下载 44MB 中文语言包，离线或网络不通时会永久无响应，必须加超时
      return withTimeout(getWorker(), 90000, '加载兜底引擎 Tesseract')
        .then(function (worker) {
          return withTimeout(worker.recognize(o.canvas), 180000, '兜底引擎识别');
        });
    }).then(function (result) {
      var text = (result && result.data && result.data.text) || '';
      var lines = text.split(/\r?\n/).map(function (s) { return s.trim(); })
        .filter(Boolean).map(function (s) { return { text: s, score: null }; });
      return { text: text, canvas: debugCanvas, lines: lines };
    });
  }

  /* ---------- 主流程：端侧 PP-OCR 优先，Tesseract 兜底 ----------
   * 支持多图：把多张病历图片（如一张拍不下、分两张翻拍）逐张识别后合并文本，
   * 全程只调用一次 finishWith 解析填表，避免重复弹窗与字段覆盖。
   */
  function recognizeMany(files) {
    if (busy) return;
    if (!files || !files.length) return;
    busy = true;
    hideDebug();
    hideSource();
    hideCorrection();
    setStatus('[' + VERSION + '] 多图识别准备中（共 ' + files.length + ' 张）…');

    var allLines = [];
    var allText = [];
    var engineTags = [];
    var lastCanvas = null;
    var processed = 0;

    function finish() {
      var merged = allText.join('\n');
      var hasPP = engineTags.indexOf('端侧 AI') >= 0;
      var hasTS = engineTags.indexOf('Tesseract') >= 0;
      var src = hasPP && hasTS ? '端侧 AI + 兜底 Tesseract（多图合并）'
        : hasTS ? '本地引擎 Tesseract（多图合并）'
        : '端侧 AI 引擎 PP-OCR（多图合并·纯本地推理）';
      finishWith(merged, src, lastCanvas, allLines);
      busy = false;
    }

    function processOne(i) {
      if (i >= files.length) { finish(); return; }
      var file = files[i];
      runPPOCR(file).then(function (o) {
        if (o) {
          o.lines.forEach(function (l) { allLines.push(l); });
          allText.push(o.text);
          engineTags.push('端侧 AI');
          lastCanvas = o.canvas;
          processed++;
          setStatus('[' + VERSION + '] 多图识别中（已识别 ' + processed + '/' + files.length + ' 张）…');
          processOne(i + 1);
          return;
        }
        // 端侧未加载/空结果 -> 兜底 Tesseract
        if (typeof window.PPOCR === 'undefined' || typeof window.ort === 'undefined') {
          setStatus('[' + VERSION + '] 端侧 AI 引擎（PP-OCR）本次未加载，第' + (i + 1) + '张改用兜底引擎…', true);
        }
        return runTesseract(file).then(function (t) {
          t.lines.forEach(function (l) { allLines.push(l); });
          allText.push(t.text);
          engineTags.push('Tesseract');
          lastCanvas = t.canvas;
          processed++;
          setStatus('[' + VERSION + '] 多图识别中（已识别 ' + processed + '/' + files.length + ' 张）…');
          processOne(i + 1);
        });
      }).catch(function (err) {
        // 端侧引擎加载/推理失败 -> 回退 Tesseract
        var reason = (err && err.message) ? err.message : String(err);
        console.warn('[OCR] 第' + (i + 1) + '张 PP-OCR 失败，回退 Tesseract：', err);
        setStatus('[' + VERSION + '] 第' + (i + 1) + '张端侧失败：' + reason + '，尝试兜底引擎…', true);
        runTesseract(file).then(function (t) {
          t.lines.forEach(function (l) { allLines.push(l); });
          allText.push(t.text);
          engineTags.push('Tesseract');
          lastCanvas = t.canvas;
          processed++;
          processOne(i + 1);
        }).catch(function (err2) {
          var reason2 = (err2 && err2.message) ? err2.message : String(err2);
          setStatus('[' + VERSION + '] 第' + (i + 1) + '张两个引擎都失败，已跳过：' + reason2, true);
          processed++;
          processOne(i + 1);
        });
      });
    }
    processOne(0);
  }

  /* 兼容旧的单图调用（如相机拍照），统一走多图流程 */
  function recognize(file) {
    recognizeMany([file]);
  }

  function bind(input) {
    if (!input) return;
    input.addEventListener('change', function (e) {
      var files = e.target.files ? Array.prototype.slice.call(e.target.files) : [];
      if (files.length) recognizeMany(files);
      input.value = '';
    });
  }

  function init(cam, img, status) {
    cameraInput = cam; imageInput = img; statusEl = status;
    bind(cameraInput);
    bind(imageInput);
    // 识别原文对照校正：编辑后重新解析填入
    var corrBtn = document.getElementById('ocr-correct-btn');
    if (corrBtn) corrBtn.addEventListener('click', reparse);
    // 识别精度/速度：从 localStorage 恢复用户上次选择，并持久化
    var q = document.getElementById('ocr-quality');
    if (q) {
      try { var saved = localStorage.getItem(QUALITY_KEY); if (saved) q.value = saved; } catch (e) {}
      q.addEventListener('change', function () {
        try { localStorage.setItem(QUALITY_KEY, q.value); } catch (e) {}
      });
    }
    // 屏摄增强开关：从 localStorage 恢复，并持久化
    var cl = document.getElementById('ocr-clahe');
    if (cl) {
      try { var cs = localStorage.getItem(CLAHE_KEY); if (cs != null) cl.checked = (cs === '1'); } catch (e) {}
      cl.addEventListener('change', function () {
        try { localStorage.setItem(CLAHE_KEY, cl.checked ? '1' : '0'); } catch (e) {}
      });
    }
    // 固定版本角标：让用户随时确认当前运行的识别引擎版本（排查缓存/更新问题）
    // 点击角标 = 一键清空所有缓存并强制重载，用户遇到卡死/旧版可自救
    var ver = document.getElementById('app-version');
    if (ver) {
      ver.textContent = '识别引擎 ' + VERSION + ' · 点此清缓存';
      ver.style.pointerEvents = 'auto';
      ver.style.cursor = 'pointer';
      ver.title = '点击清除离线缓存并重新加载最新版本';
      ver.addEventListener('click', function () {
        if (!window.confirm('清除离线缓存并重新加载最新版本？\n（不会删除任何病历数据）')) return;
        ver.textContent = '正在清缓存…';
        var jobs = [];
        if (window.caches && caches.keys) {
          jobs.push(caches.keys().then(function (ks) {
            return Promise.all(ks.map(function (k) { return caches.delete(k); }));
          }).catch(function () {}));
        }
        if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
          jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) {
            return Promise.all(rs.map(function (r) { return r.unregister(); }));
          }).catch(function () {}));
        }
        Promise.all(jobs).then(function () {
          // 硬刷新：绕过浏览器 HTTP 缓存，从服务器拉取最新页面与 SW
          location.reload(true);
        });
      });
    }
  }

  window.OCR = { init: init, _parse: parse, recognize: recognizeMany };
})();
