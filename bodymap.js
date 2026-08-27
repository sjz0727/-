/* bodymap.js — 人体经络/穴位可视化引擎
 * 提供：前/后视图人体轮廓 + 14 经循行路线（含气血流动动画）+ 穴位定位采样。
 * 用法：
 *   BodyMap.init()                              // 预建隐藏 SVG 供 getPointAtLength
 *   BodyMap.viewOf('LU')                       // -> 'front' | 'back'
 *   BodyMap.sample('LU', 0.5)                  // -> {x,y}（沿该经路径按比例采样）
 *   BodyMap.build('front', 'LU')               // -> SVG 字符串（仅高亮 LU，含流动点）
 *   BodyMap.build('front', 'LU', {point:{x,y,name:'尺泽'}})  // 附加穴位标记
 * 挂载：window.BodyMap
 */
(function () {
  'use strict';

  var SVGNS = 'http://www.w3.org/2000/svg';
  var XLINK = 'http://www.w3.org/1999/xlink';

  // 每经：code / 视图 / 颜色 / 路径 d（viewBox 0 0 360 760 坐标系）
  var DEFS = [
    /* ===== 前视图 ===== */
    { code: 'LU', view: 'front', color: '#2e86c1',
      d: 'M155,150 C150,175 125,210 100,250 C88,290 80,330 78,355 L74,405' },
    { code: 'LI', view: 'front', color: '#e67e22',
      d: 'M74,405 C82,365 96,300 115,255 C150,200 205,155 230,130 C246,115 232,100 212,95' },
    { code: 'ST', view: 'front', color: '#d4a017',
      d: 'M212,95 C214,130 210,160 210,180 C208,220 206,250 205,265 C210,360 214,440 218,560 C222,650 226,690 226,700 L232,742' },
    { code: 'SP', view: 'front', color: '#27ae60',
      d: 'M150,742 L148,700 C150,620 152,560 154,500 C156,420 158,340 158,265 C160,220 160,185 162,158' },
    { code: 'CV', view: 'front', color: '#6c5ce7',
      d: 'M180,118 L180,150 L180,200 L180,265 L180,330' },
    { code: 'PC', view: 'front', color: '#2980b9',
      d: 'M168,162 C160,190 135,225 108,255 C95,295 86,330 84,355 L82,408' },
    { code: 'LR', view: 'front', color: '#2ecc71',
      d: 'M158,742 L155,700 C156,620 158,560 160,500 C162,420 164,360 172,330 C170,270 170,210 172,168' },
    /* ===== 后视图 ===== */
    { code: 'HT', view: 'back', color: '#c0392b',
      d: 'M158,150 C150,185 120,225 100,255 C90,295 88,340 86,370 L86,408' },
    { code: 'SI', view: 'back', color: '#e84393',
      d: 'M86,408 C92,370 104,300 122,255 C150,200 195,150 205,135 C200,118 196,104 200,90' },
    { code: 'BL', view: 'back', color: '#16a085',
      d: 'M190,92 C186,80 182,72 180,90 C180,130 178,170 176,210 C172,300 168,420 165,560 C163,650 168,705 172,742' },
    { code: 'KI', view: 'back', color: '#8e44ad',
      d: 'M150,742 L150,700 C152,620 154,560 156,500 C158,420 162,340 166,265 C166,220 166,185 166,160' },
    { code: 'TE', view: 'back', color: '#f39c12',
      d: 'M86,408 C93,370 106,300 126,255 C160,200 215,150 225,135 C238,120 220,108 200,95' },
    { code: 'GB', view: 'back', color: '#b9770e',
      d: 'M212,82 C220,80 228,90 230,110 C233,150 232,180 232,200 C234,260 236,335 238,420 C240,500 242,560 244,620 C246,660 248,690 248,700 L252,742' },
    { code: 'GV', view: 'back', color: '#e74c3c',
      d: 'M180,332 L180,250 L180,170 L180,110 C180,85 180,70 180,60 C180,72 180,85 180,92' }
  ];

  // 人体轮廓（前/后共用，后视图追加脊柱与肩胛提示）
  var SIL_FRONT =
    '<ellipse class="bm-skin" cx="180" cy="60" rx="32" ry="38"/>' +
    '<rect class="bm-skin" x="172" y="92" width="16" height="24" rx="6"/>' +
    '<path class="bm-skin" d="M138,118 Q180,108 222,118 L228,140 Q236,190 222,300 Q218,330 210,340 L150,340 Q142,330 138,300 Q124,190 132,140 Z"/>' +
    '<path class="bm-skin" d="M138,124 Q112,135 104,170 L82,355 Q78,380 86,402 L100,402 Q104,378 108,355 L124,200 Q132,160 150,148 Z"/>' +
    '<path class="bm-skin" d="M222,124 Q248,135 256,170 L278,355 Q282,380 274,402 L260,402 Q256,378 252,355 L236,200 Q228,160 210,148 Z"/>' +
    '<path class="bm-skin" d="M150,338 Q146,460 142,560 L138,700 L154,742 L172,742 L174,560 Q176,460 180,342 Z"/>' +
    '<path class="bm-skin" d="M210,338 Q214,460 218,560 L222,700 L206,742 L188,742 L186,560 Q184,460 180,342 Z"/>';

  var SIL_BACK = SIL_FRONT +
    '<path class="bm-spine" d="M180,118 L180,330"/>' +
    '<path class="bm-scap" d="M150,150 Q172,160 178,185"/>' +
    '<path class="bm-scap" d="M210,150 Q188,160 182,185"/>';

  var BYCODE = {};
  DEFS.forEach(function (d) { BYCODE[d.code] = d; });

  var _svg = null, _paths = {}, _inited = false;

  function init() {
    if (_inited) return;
    _inited = true;
    _svg = document.createElementNS(SVGNS, 'svg');
    _svg.setAttribute('viewBox', '0 0 360 760');
    _svg.setAttribute('width', '360');
    _svg.setAttribute('height', '760');
    _svg.style.cssText = 'position:absolute;left:-9999px;top:-9999px;width:360px;height:760px;overflow:visible;';
    DEFS.forEach(function (d) {
      var p = document.createElementNS(SVGNS, 'path');
      p.setAttribute('d', d.d);
      _svg.appendChild(p);
      _paths[d.code] = p;
    });
    document.body.appendChild(_svg);
  }

  function viewOf(code) {
    return BYCODE[code] ? BYCODE[code].view : 'front';
  }

  // 沿某经路径按比例(0~1)采样坐标
  function sample(code, frac) {
    init();
    var p = _paths[code];
    if (!p) return null;
    var len = p.getTotalLength();
    if (!len || !isFinite(len)) return null;
    var pt = p.getPointAtLength(Math.max(0, Math.min(1, frac)) * len);
    return { x: pt.x, y: pt.y };
  }

  /* 构建 SVG 字符串
   * view: 'front'|'back'
   * activeCode: 高亮并播放流动的经络（其余淡显）
   * opts.point: {x,y,name?} 附加穴位标记
   */
  function build(view, activeCode, opts) {
    opts = opts || {};
    var sil = (view === 'back') ? SIL_BACK : SIL_FRONT;
    var svg = '<svg class="bm-svg" viewBox="0 0 360 760" xmlns="' + SVGNS + '" xmlns:xlink="' + XLINK + '">';
    svg += '<g>' + sil + '</g>';
    DEFS.forEach(function (d) {
      if (d.view !== view) return;
      var active = d.code === activeCode;
      svg += '<path id="bm-' + d.code + '" class="bm-line' + (active ? ' bm-active' : '') +
        '" d="' + d.d + '" stroke="' + d.color + '"/>';
    });
    if (activeCode && BYCODE[activeCode]) {
      var c = BYCODE[activeCode].color;
      svg += '<circle class="bm-runner" r="6" fill="' + c + '">' +
        '<animateMotion dur="3.4s" repeatCount="indefinite" rotate="auto">' +
        '<mpath xlink:href="#bm-' + activeCode + '"/></animateMotion></circle>';
    }
    if (opts.point && opts.point.x != null) {
      var px = opts.point.x, py = opts.point.y;
      svg += '<circle class="bm-pt-ring" cx="' + px + '" cy="' + py + '" r="13"/>';
      svg += '<circle class="bm-pt-dot" cx="' + px + '" cy="' + py + '" r="6"/>';
      if (opts.point.name) {
        svg += '<text class="bm-pt-label" x="' + px + '" y="' + (py - 18) + '">' + opts.point.name + '</text>';
      }
    }
    svg += '</svg>';
    return svg;
  }

  window.BodyMap = {
    init: init,
    viewOf: viewOf,
    sample: sample,
    build: build,
    DEFS: DEFS
  };
})();
