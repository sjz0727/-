/*
 * PP-OCRv3 端侧 OCR 引擎（纯前端 / onnxruntime-web）
 * 复刻 rapidocr_onnxruntime 的 det -> cls -> rec 流水线。
 * 仅依赖 onnxruntime-web（wasm），全程本地推理，无网络请求，符合病历隐私要求。
 *
 * 用法（浏览器）：
 *   const ort = window.ort;
 *   const engine = window.PPOCR(ort);
 *   await engine.init({ detBuf, recBuf, clsBuf, dictText, useCls:true });
 *   const res = await engine.recognize(rgbaUint8ClampedArray, width, height);
 *   -> res: [{ box:[[x,y]*4], text:'...', score:0.x }]
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.PPOCR = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- 图像工具 ----------
  // img: { width, height, data:Uint8ClampedArray(RGBA) }
  function resizeBilinear(src, newW, newH) {
    const w = src.width, h = src.height, data = src.data;
    const out = new Uint8ClampedArray(newW * newH * 4);
    const xr = (w - 1) / (newW - 1 || 1);
    const yr = (h - 1) / (newH - 1 || 1);
    for (let y = 0; y < newH; y++) {
      const sy = y * yr, y0 = Math.floor(sy), y1 = Math.min(h - 1, y0 + 1), fy = sy - y0;
      for (let x = 0; x < newW; x++) {
        const sx = x * xr, x0 = Math.floor(sx), x1 = Math.min(w - 1, x0 + 1), fx = sx - x0;
        const i00 = (y0 * w + x0) * 4, i10 = (y0 * w + x1) * 4, i01 = (y1 * w + x0) * 4, i11 = (y1 * w + x1) * 4;
        const o = (y * newW + x) * 4;
        for (let c = 0; c < 3; c++) {
          const a = data[i00 + c], b = data[i10 + c], cc = data[i01 + c], d = data[i11 + c];
          out[o + c] = a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + cc * (1 - fx) * fy + d * fx * fy;
        }
        out[o + 3] = 255;
      }
    }
    return { width: newW, height: newH, data: out };
  }

  function bilinearSample(img, fx, fy) {
    const w = img.width, h = img.height, data = img.data;
    fx = Math.max(0, Math.min(w - 1, fx));
    fy = Math.max(0, Math.min(h - 1, fy));
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
    const fx2 = fx - x0, fy2 = fy - y0;
    const i00 = (y0 * w + x0) * 4, i10 = (y0 * w + x1) * 4, i01 = (y1 * w + x0) * 4, i11 = (y1 * w + x1) * 4;
    const out = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      const a = data[i00 + c], b = data[i10 + c], cc = data[i01 + c], d = data[i11 + c];
      out[c] = a * (1 - fx2) * (1 - fy2) + b * fx2 * (1 - fy2) + cc * (1 - fx2) * fy2 + d * fx2 * fy2;
    }
    return out;
  }

  function rotate90(img) { // 逆时针 90°，对应 numpy rot90
    const { width: w, height: h, data } = img;
    const nw = h, nh = w;
    const out = new Uint8ClampedArray(nw * nh * 4);
    for (let y = 0; y < nh; y++)
      for (let x = 0; x < nw; x++) {
        const sx = h - 1 - y, sy = x;
        const si = (sy * w + sx) * 4, di = (y * nw + x) * 4;
        out[di] = data[si]; out[di + 1] = data[si + 1]; out[di + 2] = data[si + 2]; out[di + 3] = 255;
      }
    return { width: nw, height: nh, data: out };
  }

  function rotate180(img) {
    const { width: w, height: h, data } = img;
    const out = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const si = (y * w + x) * 4, di = ((h - 1 - y) * w + (w - 1 - x)) * 4;
        out[di] = data[si]; out[di + 1] = data[si + 1]; out[di + 2] = data[si + 2]; out[di + 3] = 255;
      }
    return { width: w, height: h, data: out };
  }

  // ---------- 检测预处理（DetResizeForTest + NormalizeImage + ToCHW） ----------
  function detPreprocess(img, cfg) {
    const w0 = img.width, h0 = img.height;
    const limit = cfg.limitSideLen, type = cfg.limitType;
    let ratio;
    if (type === 'min') {
      if (Math.min(h0, w0) < limit) ratio = limit / Math.min(h0, w0);
      else ratio = 1;
    } else {
      if (Math.max(h0, w0) > limit) ratio = limit / Math.max(h0, w0);
      else ratio = 1;
    }
    let rh = Math.round((h0 * ratio) / 32) * 32;
    let rw = Math.round((w0 * ratio) / 32) * 32;
    rh = Math.max(32, rh); rw = Math.max(32, rw);
    const resized = resizeBilinear(img, rw, rh);
    const mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
    const out = new Float32Array(3 * rh * rw);
    const d = resized.data;
    for (let y = 0; y < rh; y++)
      for (let x = 0; x < rw; x++) {
        const si = (y * rw + x) * 4, oi = y * rw + x;
        out[oi] = (d[si] / 255 - mean[0]) / std[0];
        out[rh * rw + oi] = (d[si + 1] / 255 - mean[1]) / std[1];
        out[2 * rh * rw + oi] = (d[si + 2] / 255 - mean[2]) / std[2];
      }
    return { data: out, RH: rh, RW: rw, ratio_h: rh / h0, ratio_w: rw / w0 };
  }

  // ---------- DB 后处理（阈值 + 2x2 膨胀 + 连通域 + 有向框 + unclip） ----------
  function dilate2x2(bin, W, H) {
    const out = new Uint8Array(W * H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let v = 0;
        for (let dy = 0; dy <= 1 && !v; dy++)
          for (let dx = 0; dx <= 1 && !v; dx++) {
            const nx = x + dx, ny = y + dy;
            if (nx < W && ny < H && bin[ny * W + nx]) v = 1;
          }
        out[y * W + x] = v;
      }
    return out;
  }

  function connectedComponents(bin, W, H) {
    const parent = new Int32Array(W * H);
    for (let i = 0; i < parent.length; i++) parent[i] = i;
    function find(a) { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; }
    function union(a, b) { const ra = find(a), rb = find(b); if (ra !== rb) parent[ra] = rb; }
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!bin[i]) continue;
        if (y > 0 && bin[i - W]) union(i, i - W);
        if (y > 0 && x > 0 && bin[i - W - 1]) union(i, i - W - 1);
        if (y > 0 && x < W - 1 && bin[i - W + 1]) union(i, i - W + 1);
        if (x > 0 && bin[i - 1]) union(i, i - 1);
      }
    const comps = new Map();
    for (let i = 0; i < parent.length; i++) {
      if (!bin[i]) continue;
      const r = find(i);
      if (!comps.has(r)) comps.set(r, []);
      comps.get(r).push([i % W, Math.floor(i / W)]);
    }
    return Array.from(comps.values());
  }

  function orientedBox(points) {
    const n = points.length;
    let cx = 0, cy = 0;
    for (const p of points) { cx += p[0]; cy += p[1]; }
    cx /= n; cy /= n;
    let sxx = 0, syy = 0, sxy = 0;
    for (const p of points) {
      const dx = p[0] - cx, dy = p[1] - cy;
      sxx += dx * dx; syy += dy * dy; sxy += dx * dy;
    }
    const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy); // 主轴角度
    const cos = Math.cos(-theta), sin = Math.sin(-theta);
    let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
    const rot = [];
    for (const p of points) {
      const dx = p[0] - cx, dy = p[1] - cy;
      const rx = dx * cos - dy * sin, ry = dx * sin + dy * cos;
      rot.push([rx, ry]);
      if (rx < minx) minx = rx; if (rx > maxx) maxx = rx;
      if (ry < miny) miny = ry; if (ry > maxy) maxy = ry;
    }
    const w = maxx - minx, h = maxy - miny;
    const rc = [[minx, miny], [maxx, miny], [maxx, maxy], [minx, maxy]];
    const cb = Math.cos(theta), sb = Math.sin(theta);
    const corners = rc.map(([rx, ry]) => [rx * cb - ry * sb + cx, rx * sb + ry * cb + cy]);
    return { corners, w, h };
  }

  function polyArea(box) {
    let a = 0;
    for (let i = 0; i < 4; i++) {
      const p = box[i], q = box[(i + 1) % 4];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return Math.abs(a) / 2;
  }
  function polyPerimeter(box) {
    let p = 0;
    for (let i = 0; i < 4; i++) {
      const a = box[i], b = box[(i + 1) % 4];
      p += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    return p;
  }
  function unclip(box, ratio) {
    const area = polyArea(box), peri = polyPerimeter(box);
    const dist = (area * ratio) / (peri || 1);
    return offsetPolygon(box, dist);
  }

  // 将多边形每条边向外平移 dist（pyclipper 的 Round 偏移近似）
  function offsetPolygon(box, dist) {
    const n = box.length;
    const cx = box.reduce((s, p) => s + p[0], 0) / n;
    const cy = box.reduce((s, p) => s + p[1], 0) / n;
    const lines = [];
    for (let i = 0; i < n; i++) {
      const a = box[i], b = box[(i + 1) % n];
      let ex = b[0] - a[0], ey = b[1] - a[1];
      const len = Math.hypot(ex, ey) || 1; ex /= len; ey /= len;
      let nx = -ey, ny = ex;
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      // 确保法线朝外（远离质心）：normal · (mid - centroid) > 0
      if (nx * (mx - cx) + ny * (my - cy) < 0) { nx = -nx; ny = -ny; }
      lines.push({ px: a[0] + nx * dist, py: a[1] + ny * dist, dx: ex, dy: ey });
    }
    const out = [];
    for (let i = 0; i < n; i++) {
      const l1 = lines[i], l2 = lines[(i + 1) % n];
      const denom = l1.dx * (-l2.dy) - l1.dy * (-l2.dx);
      if (Math.abs(denom) < 1e-9) { out.push([l1.px, l1.py]); continue; }
      const b0 = l2.px - l1.px, b1 = l2.py - l1.py;
      const t = (b0 * (-l2.dy) - b1 * (-l2.dx)) / denom;
      out.push([l1.px + l1.dx * t, l1.py + l1.dy * t]);
    }
    return out;
  }
  function orderCorners(pts) {
    const sum = pts.map(p => p[0] + p[1]);
    let tli = 0, bri = 0;
    for (let i = 1; i < 4; i++) { if (sum[i] < sum[tli]) tli = i; if (sum[i] > sum[bri]) bri = i; }
    const tl = pts[tli], br = pts[bri];
    const rest = pts.filter((_, i) => i !== tli && i !== bri);
    const tr = rest[0][1] < rest[1][1] ? rest[0] : rest[1];
    const bl = rest[0][1] < rest[1][1] ? rest[1] : rest[0];
    return [tl, tr, br, bl];
  }
  function pointInConvex(box, x, y) {
    let sign = 0;
    for (let i = 0; i < 4; i++) {
      const a = box[i], b = box[(i + 1) % 4];
      const cross = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
      const s = Math.sign(cross);
      if (s !== 0) { if (sign === 0) sign = s; else if (s !== sign) return false; }
    }
    return true;
  }
  function boxScoreFast(pred, RW, RH, box) {
    let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
    for (const p of box) {
      xmin = Math.min(xmin, p[0]); xmax = Math.max(xmax, p[0]);
      ymin = Math.min(ymin, p[1]); ymax = Math.max(ymax, p[1]);
    }
    xmin = Math.max(0, Math.floor(xmin)); xmax = Math.min(RW - 1, Math.ceil(xmax));
    ymin = Math.max(0, Math.floor(ymin)); ymax = Math.min(RH - 1, Math.ceil(ymax));
    if (xmax < xmin || ymax < ymin) return 0;
    let sum = 0, cnt = 0;
    for (let y = ymin; y <= ymax; y++)
      for (let x = xmin; x <= xmax; x++) {
        if (pointInConvex(box, x, y)) { sum += pred[y * RW + x]; cnt++; }
      }
    return cnt ? sum / cnt : 0;
  }

  function detPostprocess(pred, RH, RW, shapeList, cfg) {
    const thresh = cfg.thresh, boxThresh = cfg.boxThresh, unclipRatio = cfg.unclipRatio;
    const useDilation = cfg.useDilation, minSize = 3;
    const seg = new Uint8Array(RH * RW);
    for (let i = 0; i < seg.length; i++) seg[i] = pred[i] > thresh ? 1 : 0;
    const bin = useDilation ? dilate2x2(seg, RW, RH) : seg;
    const comps = connectedComponents(bin, RW, RH);
    const src_h = shapeList[0], src_w = shapeList[1], ratio_h = shapeList[2], ratio_w = shapeList[3];
    const maxCand = cfg.maxCandidates;
    const boxes = [];
    let count = 0;
    for (const comp of comps) {
      if (count++ > maxCand) break;
      if (comp.length < minSize) continue;
      const ob = orientedBox(comp);
      if (Math.min(ob.w, ob.h) < minSize) continue;
      const score = boxScoreFast(pred, RW, RH, ob.corners);
      if (score < boxThresh) continue;
      const expanded = unclip(ob.corners, unclipRatio);
      const ob2 = orientedBox(expanded);
      if (Math.min(ob2.w, ob2.h) < minSize + 2) continue;
      let box = ob2.corners.map(([x, y]) => [x / ratio_w, y / ratio_h]);
      box = box.map(([x, y]) => [Math.max(0, Math.min(src_w - 1, x)), Math.max(0, Math.min(src_h - 1, y))]);
      box = orderCorners(box);
      const w = Math.hypot(box[0][0] - box[1][0], box[0][1] - box[1][1]);
      const h = Math.hypot(box[0][0] - box[3][0], box[0][1] - box[3][1]);
      if (w <= 3 || h <= 3) continue;
      boxes.push(box);
    }
    return boxes;
  }

  function sortBoxes(boxes) {
    const sorted = boxes.slice().sort((a, b) => (a[0][1] - b[0][1]) || (a[0][0] - b[0][0]));
    for (let i = 0; i < sorted.length - 1; i++) {
      if (Math.abs(sorted[i + 1][0][1] - sorted[i][0][1]) < 10 && sorted[i + 1][0][0] < sorted[i][0][0]) {
        const t = sorted[i]; sorted[i] = sorted[i + 1]; sorted[i + 1] = t;
      }
    }
    return sorted;
  }

  // ---------- 透视裁剪（四边形 -> 矩形，双线性） ----------
  function cropImage(img, box) {
    const p0 = box[0], p1 = box[1], p2 = box[2], p3 = box[3];
    const cropW = Math.max(
      Math.round(Math.hypot(p0[0] - p1[0], p0[1] - p1[1])),
      Math.round(Math.hypot(p2[0] - p3[0], p2[1] - p3[1])));
    const cropH = Math.max(
      Math.round(Math.hypot(p0[0] - p3[0], p0[1] - p3[1])),
      Math.round(Math.hypot(p1[0] - p2[0], p1[1] - p2[1])));
    if (cropW <= 0 || cropH <= 0) return null;
    const out = new Uint8ClampedArray(cropW * cropH * 4);
    for (let v = 0; v < cropH; v++)
      for (let u = 0; u < cropW; u++) {
        const tx = cropW > 1 ? u / (cropW - 1) : 0;
        const ty = cropH > 1 ? v / (cropH - 1) : 0;
        const topx = p0[0] + (p1[0] - p0[0]) * tx, topy = p0[1] + (p1[1] - p0[1]) * tx;
        const botx = p3[0] + (p2[0] - p3[0]) * tx, boty = p3[1] + (p2[1] - p3[1]) * tx;
        const sx = topx + (botx - topx) * ty, sy = topy + (boty - topy) * ty;
        const c = bilinearSample(img, sx, sy);
        const idx = (v * cropW + u) * 4;
        out[idx] = c[0]; out[idx + 1] = c[1]; out[idx + 2] = c[2]; out[idx + 3] = 255;
      }
    let crop = { width: cropW, height: cropH, data: out };
    if (cropH / cropW >= 1.5) crop = rotate90(crop);
    return crop;
  }

  // ---------- 识别预处理（resize + 归一化到 [-1,1] + 右padding） ----------
  function recNorm(img, batchImgW, targetH, targetW) {
    const w = img.width, h = img.height;
    let tw = Math.min(batchImgW, Math.round(targetH * (w / h)));
    tw = Math.max(1, tw);
    const resized = resizeBilinear(img, tw, targetH);
    const out = new Float32Array(3 * targetH * targetW);
    const d = resized.data;
    for (let y = 0; y < targetH; y++)
      for (let x = 0; x < tw; x++) {
        const si = (y * tw + x) * 4, ci = y * targetW + x;
        out[ci] = (d[si] / 255 - 0.5) / 0.5;
        out[targetH * targetW + ci] = (d[si + 1] / 255 - 0.5) / 0.5;
        out[2 * targetH * targetW + ci] = (d[si + 2] / 255 - 0.5) / 0.5;
      }
    return out;
  }

  // ---------- CTC 贪婪解码（blank=0，末尾补空格） ----------
  function ctcDecode(logits, T, C, dictChars) {
    let prev = -1, text = '', conf = [];
    for (let t = 0; t < T; t++) {
      let maxI = 0, maxV = -Infinity;
      const base = t * C;
      for (let c = 0; c < C; c++) { const v = logits[base + c]; if (v > maxV) { maxV = v; maxI = c; } }
      if (maxI === 0) { prev = 0; continue; }       // blank
      if (maxI === prev) continue;                   // 去除重复
      let ch;
      if (maxI === C - 1) ch = ' ';                  // 末尾空格
      else ch = dictChars[maxI - 1];
      text += ch; conf.push(maxV); prev = maxI;
    }
    const score = conf.length ? conf.reduce((a, b) => a + b, 0) / conf.length : 0;
    return { text, score };
  }

  // ---------- 工厂 ----------
  function createPPOCR(ort) {
    let detSession = null, recSession = null, clsSession = null;
    let dictChars = [], cfg = {}, outNames = {};

    async function init(o) {
      const so = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
      detSession = await ort.InferenceSession.create(o.detBuf, so);
      recSession = await ort.InferenceSession.create(o.recBuf, so);
      if (o.useCls !== false) clsSession = await ort.InferenceSession.create(o.clsBuf, so);
      dictChars = String(o.dictText).split('\n').map(s => s.replace('\r', '')).filter(s => s.length > 0);
      cfg = Object.assign({
        useCls: o.useCls !== false,
        thresh: 0.3, boxThresh: 0.5, unclipRatio: 1.6, useDilation: true,
        maxCandidates: 1000, limitSideLen: 1280, limitType: 'min',
        textScore: 0.5, clsThresh: 0.9,
        recBatchW: 640  // 识别输入更宽，长文本行识别率显著提升
      }, o.overrides || {});
      outNames = {
        det: detSession.outputNames[0],
        rec: recSession.outputNames[0],
        cls: clsSession ? clsSession.outputNames[0] : null
      };
      return outNames;
    }

    async function recognize(rgba, width, height, originalRgba) {
      if (!detSession) throw new Error('PPOCR 未初始化');
      // v24: 双检测框融合。顶部小字（姓名/性别/年龄/职业等）对增强敏感，
      // 用原图检测；中下部（现病史/辰下/辅助检查/诊断）用增强图检测以召回漏框。
      // 识别统一用原图，避免过增强伪影。
      const hasOrig = originalRgba && originalRgba !== rgba;
      const enhImg = { width, height, data: rgba };
      const recImg = hasOrig ? { width, height, data: originalRgba } : enhImg;

      const enhPre = detPreprocess(enhImg, cfg);
      const enhInput = new ort.Tensor('float32', enhPre.data, [1, 3, enhPre.RH, enhPre.RW]);
      const enhOut = await detSession.run({ x: enhInput });
      // v33: 增强图专门用于召回原图检测漏掉的浅色小字（辅助检查/现病史开头/辰下等）。
      // onnxruntime-web(WASM) 浮点精度略低于 Python onnxruntime，导致同一张图在浏览器端
      // 这些小字的 DBNet 分数刚好卡在 boxThresh=0.5 以下被丢弃。故对增强图单独放宽检测阈值，
      // 提高召回；原图仍用高阈值避免误检。
      const enhCfg = Object.assign({}, cfg, { boxThresh: Math.max(0.3, cfg.boxThresh - 0.12) });
      const enhBoxes = detPostprocess(enhOut[outNames.det].data, enhPre.RH, enhPre.RW,
        [height, width, enhPre.ratio_h, enhPre.ratio_w], enhCfg);

      let boxes = enhBoxes;
      if (hasOrig) {
        const origImg = recImg;
        const origPre = detPreprocess(origImg, cfg);
        const origInput = new ort.Tensor('float32', origPre.data, [1, 3, origPre.RH, origPre.RW]);
        const origOut = await detSession.run({ x: origInput });
        const origBoxes = detPostprocess(origOut[outNames.det].data, origPre.RH, origPre.RW,
          [height, width, origPre.ratio_h, origPre.ratio_w], cfg);
        boxes = mergeDetectionBoxes(origBoxes, enhBoxes, height, 0.12);
      }

      if (!boxes.length) return [];
      boxes = sortBoxes(boxes);
      let crops = boxes.map(b => cropImage(recImg, b)).filter(Boolean);
      if (!crops.length) return [];
      return await runRec(crops, boxes);
    }

    function boxCenterY(box) {
      return (box[0][1] + box[1][1] + box[2][1] + box[3][1]) / 4;
    }

    function boxRangeX(box) {
      let min = Infinity, max = -Infinity;
      for (const p of box) { if (p[0] < min) min = p[0]; if (p[0] > max) max = p[0]; }
      return [min, max];
    }

    function mergeDetectionBoxes(origBoxes, enhBoxes, height, splitRatio) {
      // v27: 不再按 y 比例硬切分，而是“以原图框为底，增强图框补充去重”。
      // 原图框完整保留（顶部小字不受增强伪影影响）；增强图框只加入与原图框无显著重叠的部分，
      // 用于召回原图检测漏掉的现病史/辰下/辅助检查等文字。
      function boxBounds(box) {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const p of box) {
          if (p[0] < minX) minX = p[0];
          if (p[0] > maxX) maxX = p[0];
          if (p[1] < minY) minY = p[1];
          if (p[1] > maxY) maxY = p[1];
        }
        return [minX, minY, maxX, maxY];
      }
      function intersectArea(a, b) {
        const [ax1, ay1, ax2, ay2] = boxBounds(a);
        const [bx1, by1, bx2, by2] = boxBounds(b);
        const iw = Math.max(0, Math.min(ax2, bx2) - Math.max(ax1, bx1));
        const ih = Math.max(0, Math.min(ay2, by2) - Math.max(ay1, by1));
        return iw * ih;
      }
      function boxArea(box) {
        const [, , w, h] = boxBounds(box);
        return Math.max(0, w) * Math.max(0, h);
      }
      const out = origBoxes.slice();
      for (const eb of enhBoxes) {
        const eArea = boxArea(eb);
        let dup = false;
        for (const ob of origBoxes) {
          const inter = intersectArea(eb, ob);
          const oArea = boxArea(ob);
          const iou = inter / (eArea + oArea - inter + 1e-6);
          // 重叠度高（IOU>=0.5）或增强框几乎被原图框包含（重叠占增强框>=80%）则视为重复
          if (iou >= 0.5 || inter / (eArea + 1e-6) >= 0.8) { dup = true; break; }
        }
        if (!dup) out.push(eb);
      }
      return out;
    }

    async function runRec(crops, boxes) {
      // 角度分类
      if (cfg.useCls && clsSession) {
        const clsW = 192, clsH = 48;
        const inputs = crops.map(c => recNorm(c, clsW, clsH, clsW)); // 复用归一化（同 [-1,1]）
        const batch = new Float32Array(crops.length * 3 * clsH * clsW);
        inputs.forEach((m, i) => batch.set(m, i * 3 * clsH * clsW));
        const clsOut = await clsSession.run({ x: new ort.Tensor('float32', batch, [crops.length, 3, clsH, clsW]) });
        const probs = clsOut[outNames.cls].data; // [N,2]
        crops = crops.map((c, i) => {
          const p0 = probs[i * 2], p1 = probs[i * 2 + 1];
          const label = p1 > p0 ? '180' : '0', score = Math.max(p0, p1);
          return (label === '180' && score > cfg.clsThresh) ? rotate180(c) : c;
        });
      }

      // 识别：按宽度分桶，短行与长行不共用同一 batchImgW，避免短行被过度拉伸
      const recCap = cfg.recBatchW || 320;
      // 实验发现 rec 模型在某些中间宽度（160/192/224）对短行容易误识，
      // 使用“安全宽度”列表把 natW 映射到模型更稳定的目标宽度。
      const safeWidths = [64, 96, 128, 256, 320, 384, 448, 512, 576, 640, 704, 768, 832, 896, 960, 1024];
      let buckets = {}; // key -> { indices:[], crops:[] }
      crops.forEach((c, idx) => {
        let natW = Math.max(1, Math.min(recCap, Math.round(48 * c.width / c.height)));
        let bucketW = recCap;
        for (const w of safeWidths) { if (w >= natW) { bucketW = w; break; } }
        if (!buckets[bucketW]) buckets[bucketW] = { indices: [], crops: [] };
        buckets[bucketW].indices.push(idx);
        buckets[bucketW].crops.push(c);
      });

      const results = [];
      const C = dictChars.length + 2; // blank + chars + 空格
      for (const bw in buckets) {
        const b = buckets[bw];
        const batchImgW = parseInt(bw, 10);
        const recInputs = b.crops.map(c => recNorm(c, batchImgW, 48, batchImgW));
        const rbatch = new Float32Array(b.crops.length * 3 * 48 * batchImgW);
        recInputs.forEach((m, i) => rbatch.set(m, i * 3 * 48 * batchImgW));
        const recOut = await recSession.run({ x: new ort.Tensor('float32', rbatch, [b.crops.length, 3, 48, batchImgW]) });
        const recData = recOut[outNames.rec].data; // [N, T, C]
        const N = b.crops.length;
        const total = recData.length / N;
        const T = total / C;
        for (let i = 0; i < N; i++) {
          const sample = recData.subarray(i * T * C, (i + 1) * T * C);
          const { text, score } = ctcDecode(sample, T, C, dictChars);
          if (score >= cfg.textScore) {
            const origIdx = b.indices[i];
            results.push({ box: boxes ? boxes[origIdx] : null, text, score, _idx: origIdx });
          }
        }
      }
      results.sort((a, b) => a._idx - b._idx);
      results.forEach(r => delete r._idx);
      return results;
    }

    return {
      init, recognize, runRec,
      _debug: { detPreprocess, detPostprocess, ctcDecode, recNorm, cropImage, sortBoxes, orientedBox, unclip }
    };
  }

  return createPPOCR;
});
