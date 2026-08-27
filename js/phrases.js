/* phrases.js — 快捷短语插入栏（字段定向版）
 * 每条短语绑定一个目标字段：点「脉弦细」直接填入脉象栏、「舌淡红」填入舌象栏，
 * 无需移动光标、无需先聚焦。同类短语以「、」自然拼接，重复点击不重复添加。
 * 挂载到 window.Phrases。
 */
(function () {
  'use strict';

  // 用户自定义短语（本地保存，不随版本丢失）：{ field: [短语...] }
  var CUSTOM_KEY = 'tcm_phrase_custom';
  function loadCustom() {
    try { return JSON.parse(localStorage.getItem(CUSTOM_KEY)) || {}; } catch (e) { return {}; }
  }
  function saveCustom(obj) {
    try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(obj)); } catch (e) {}
  }
  function addCustom(field, text) {
    var c = loadCustom();
    var arr = c[field] || [];
    if (arr.indexOf(text) < 0) arr.push(text);
    c[field] = arr;
    saveCustom(c);
  }
  function removeCustom(field, text) {
    var c = loadCustom();
    if (!c[field]) return;
    c[field] = c[field].filter(function (x) { return x !== text; });
    saveCustom(c);
  }

  // 短语按目标字段分组；点击即填充对应输入框（field 为表单字段 name）
  var GROUPS = [
    {
      label: '舌象',
      field: 'tongue',
      items: [
        '舌淡红', '舌淡暗', '舌淡白', '舌淡胖', '边有齿痕',
        '舌红', '舌红绛', '舌质紫暗', '有瘀点',
        '苔薄白', '苔薄黄', '苔白腻', '苔黄腻', '苔厚腻', '苔黄燥',
        '苔少而干', '苔花剥', '苔润'
      ]
    },
    {
      label: '脉象',
      field: 'pulse',
      items: [
        '脉弦细', '脉弦紧', '脉弦滑', '脉弦数',
        '脉沉细', '脉沉紧', '脉沉迟', '脉沉滑',
        '脉细弱', '脉细数', '脉滑数', '脉浮紧', '脉浮数',
        '脉濡', '脉洪大', '脉虚', '脉弱', '脉涩', '脉结代'
      ]
    },
    {
      label: '现病史',
      field: 'presentIllness',
      items: [
        // 饮食二便
        '纳可', '纳差', '食后腹胀', '口干口渴', '口苦', '口黏', '口干不欲饮',
        '二便可', '二便调', '大便溏薄', '大便干结', '大便黏滞', '小便黄', '小便清长', '夜尿频多',
        // 睡眠精神
        '寐安', '寐差', '失眠多梦', '易醒', '早醒', '嗜睡',
        '神疲乏力', '气短乏力', '平素体健',
        // 头面五官
        '无头晕头痛', '头晕目眩', '头痛', '耳鸣', '记忆力减退',
        '无咳嗽咳痰', '咳嗽', '咳痰', '咽痒', '鼻塞流涕',
        '无发热恶寒', '恶寒发热', '自汗', '盗汗', '手足心热',
        // 胸腹
        '胸闷', '心悸', '胃脘隐痛', '脘腹胀满', '嗳气反酸', '恶心欲呕', '泛吐清水', '无黑便', '无消瘦',
        // 肢体经络
        '畏寒肢冷', '手足麻木', '肢体困重', '腰膝酸软', '心烦易怒', '情志不畅', '喜太息',
        '颈部酸痛', '肩部酸痛', '肩臂麻木', '手指麻木', '活动受限', '压痛明显', '无放射痛',
        '腰腿痛', '腰痛', '下肢放射痛', '关节红肿热痛', '关节屈伸不利',
        '遇寒加重', '遇劳加重', '得温痛减', '得热则舒', '夜痛甚', '行走不利', '足跟痛',
        // 妇科
        '每于经前小腹冷痛', '经色暗有血块', '痛经', '带下量多', '带下色黄'
      ]
    },
    {
      label: '体格检查',
      field: 'physicalExam',
      items: [
        '神清', '精神可', '面色如常', '面色萎黄', '面色㿠白', '表情自如', '言语清晰',
        '发育正常', '营养中等', '自动体位', '查体合作',
        '心肺听诊未见异常', '双肺呼吸音清', '未闻及干湿啰音', '心率齐', '各瓣膜听诊区未闻及病理性杂音',
        '腹软无压痛', '腹平软', '无反跳痛', '肝脾肋下未触及', '麦氏点无压痛', '肠鸣音正常',
        '脊柱生理曲度存在', '脊柱未见明显侧弯', '颈软无抵抗',
        '双上肢肌力V级', '双下肢肌力V级', '四肢肌张力正常', '生理反射存在', '病理反射未引出',
        '直腿抬高试验阴性', '局部肌肉紧张', '条索状硬结', '四肢关节无畸形'
      ]
    }
  ];

  function init() {
    var bar = document.getElementById('phrase-bar');
    if (!bar) return;
    bar.innerHTML = '';

    var custom = loadCustom();

    GROUPS.forEach(function (g) {
      var group = document.createElement('div');
      group.className = 'phrase-group';

      var tag = document.createElement('span');
      tag.className = 'phrase-tag';
      tag.textContent = g.label;
      group.appendChild(tag);

      var wrap = document.createElement('div');
      wrap.className = 'phrase-chips';

      // 默认短语
      g.items.forEach(function (text) {
        wrap.appendChild(makeChip(g.field, text, false));
      });
      // 自定义短语（可删除）
      (custom[g.field] || []).forEach(function (text) {
        wrap.appendChild(makeChip(g.field, text, true));
      });
      // ＋ 添加本组自定义短语
      var add = document.createElement('button');
      add.type = 'button';
      add.className = 'phrase-chip phrase-add';
      add.textContent = '＋ 添加';
      add.title = '添加「' + g.label + '」自定义短语';
      add.addEventListener('mousedown', function (e) { e.preventDefault(); });
      add.addEventListener('click', function () {
        var t = window.prompt('添加「' + g.label + '」短语：');
        if (t && t.trim()) {
          addCustom(g.field, t.trim());
          init();
        }
      });
      wrap.appendChild(add);

      group.appendChild(wrap);
      bar.appendChild(group);
    });
  }

  function makeChip(field, text, isCustom) {
    var chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'phrase-chip' + (isCustom ? ' custom' : '');
    chip.textContent = text;
    chip.addEventListener('mousedown', function (e) { e.preventDefault(); });
    if (isCustom) {
      chip.addEventListener('click', function () {
        removeCustom(field, text);
        init();
      });
    } else {
      chip.addEventListener('click', function () { fillField(field, text); });
    }
    return chip;
  }

  /* 把短语填入指定字段（按 name 定位），同类用「、」拼接，重复不添加。 */
  function fillField(fieldName, text) {
    var field = document.querySelector('#patient-form [name="' + fieldName + '"]');
    if (!field || (field.tagName !== 'TEXTAREA' && field.tagName !== 'INPUT')) return;

    var val = (field.value || '').trim();
    // 去重：已含该短语则不再添加（避免重复点选堆叠）
    if (val.indexOf(text) !== -1) { flash(field); return; }

    var sep = '';
    var last = val.slice(-1);
    if (val.length > 0 && !/[\s　，,、；;。.：:！!？?\n\r]$/.test(last)) sep = '、';
    field.value = val + sep + text;

    // 触发 input 事件，便于 OCR 联动 / 字数统计等感知变化
    field.dispatchEvent(new Event('input', { bubbles: true }));
    flash(field);
  }

  /* 轻微高亮目标字段，提示已填入（不抢焦点，避免移动端弹键盘） */
  function flash(field) {
    field.classList.remove('phrase-filled');
    void field.offsetWidth; // 强制重排以便重复触发动画
    field.classList.add('phrase-filled');
    setTimeout(function () { field.classList.remove('phrase-filled'); }, 900);
  }

  window.Phrases = { init: init };
})();
