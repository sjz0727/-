/* templates.js — 常见病病历模板（常用语）
 * 套用后填充临床文本字段 + 预选治疗项目 + 基础方（中药处方骨架）；OCR 或手填后仅需微调。
 * 不覆盖患者基本信息（姓名 / 性别 / 年龄等）。挂载到 window.Templates。
 */
(function () {
  'use strict';

  // 用户自定义模板（本地保存，不随版本丢失）：{ name, category, fields, baseFormula, _custom }
  var CUSTOM_TPL_KEY = 'tcm_templates_custom';
  function loadCustomTpl() {
    try {
      return (JSON.parse(localStorage.getItem(CUSTOM_TPL_KEY)) || []).map(function (t) {
        t._custom = true; return t;
      });
    } catch (e) { return []; }
  }
  function saveCustomTpl(arr) {
    try { localStorage.setItem(CUSTOM_TPL_KEY, JSON.stringify(arr)); } catch (e) {}
  }
  function allTemplates() {
    return TEMPLATES.concat(loadCustomTpl());
  }
  function findTemplate(name) {
    var all = allTemplates();
    for (var i = 0; i < all.length; i++) { if (all[i].name === name) return all[i]; }
    return null;
  }

  // 各模板对应的「基础方」骨架（单位统一为 g）。仅作起始参考，请按辨证与药典剂量调整。
  // 若用户已手填 / 识别到中药处方，则套用时不再覆盖（见 apply）。
  var BASE_FORMULAS = {
    '颈椎病（神经根型）': '葛根15g　桂枝10g　白芍15g　甘草6g　生姜9g　大枣10g　羌活10g　威灵仙12g　川芎10g',
    '腰椎间盘突出症': '独活10g　桑寄生15g　杜仲12g　牛膝12g　当归12g　川芎10g　白芍15g　桃仁10g　红花10g　甘草6g',
    '膝骨关节炎': '独活10g　桑寄生15g　牛膝12g　杜仲12g　熟地黄15g　当归12g　白芍15g　桂枝10g　甘草6g',
    '周围性面瘫': '白附子6g　僵蚕10g　全蝎3g　桂枝10g　白芍15g　甘草6g　生姜9g　大枣10g　防风10g',
    '失眠（不寐）': '酸枣仁15g　茯苓15g　知母10g　川芎10g　甘草6g　柴胡10g　当归12g　白芍15g　白术12g　远志10g',
    '月经不调（痛经）': '吴茱萸6g　当归12g　川芎10g　白芍15g　桂枝10g　阿胶10g(烊化)　牡丹皮10g　生姜9g　甘草6g　艾叶10g',
    '肩周炎（五十肩）': '羌活10g　独活10g　防风10g　川芎10g　黄芪15g　桂枝10g　白芍15g　生姜9g　大枣10g　甘草6g',
    '胃脘痛（慢性胃炎）': '半夏10g　黄芩10g　干姜6g　党参15g　炙甘草6g　黄连3g　大枣10g　木香10g　砂仁6g(后下)　白术12g　茯苓15g',
    // —— 以下为 v59 新增模板基础方 ——
    '落枕': '葛根15g　桂枝10g　白芍15g　甘草6g　羌活10g　威灵仙12g　生姜9g　大枣10g',
    '急性腰扭伤': '桃仁10g　红花10g　当归12g　川芎10g　赤芍15g　牛膝12g　延胡索10g　甘草6g',
    '带状疱疹后遗神经痛': '柴胡10g　当归12g　白芍15g　郁金10g　延胡索10g　川楝子10g　全蝎3g　甘草6g',
    '耳鸣（神经性）': '熟地黄15g　山茱萸12g　山药15g　茯苓15g　泽泻10g　牡丹皮10g　磁石30g(先煎)　五味子10g',
    '过敏性鼻炎': '黄芪15g　白术12g　防风10g　辛夷10g(包煎)　苍耳子10g　白芷10g　桂枝10g　甘草6g',
    '咳嗽（外感咳嗽）': '麻黄6g　杏仁10g　甘草6g　紫苏叶10g　桔梗10g　前胡10g　陈皮10g　百部10g',
    '便秘（功能性）': '火麻仁15g　杏仁10g　白芍15g　当归12g　枳实10g　厚朴10g　生地黄15g　甘草6g',
    '中风后遗症（偏瘫）': '黄芪30g　当归12g　川芎10g　赤芍15g　地龙10g　桃仁10g　红花10g　牛膝12g',
    '眩晕（颈性/美尼尔）': '天麻10g　钩藤15g(后下)　石决明30g(先煎)　半夏10g　白术12g　茯苓15g　陈皮10g　甘草6g',
    '面肌痉挛': '熟地黄15g　白芍20g　当归12g　川芎10g　天麻10g　钩藤15g(后下)　全蝎3g　甘草6g',
    '痛风（急性关节炎）': '萆薢15g　薏苡仁30g　黄柏10g　苍术10g　牛膝12g　泽泻10g　土茯苓30g　甘草6g',
    '郁证（焦虑状态）': '柴胡10g　当归12g　白芍15g　白术12g　茯苓15g　甘草6g　郁金10g　酸枣仁15g　远志10g',
    '心悸（早搏）': '炙甘草12g　党参15g　桂枝10g　麦冬15g　五味子10g　酸枣仁15g　茯神15g　远志10g',
    '肥胖（单纯性）': '白术12g　茯苓15g　泽泻12g　黄芪15g　陈皮10g　法半夏10g　山楂15g　荷叶10g',
    // —— 以下为 v60 新增模板基础方 ——
    '头痛（偏头痛）': '川芎10g　白芷10g　天麻10g　钩藤15g(后下)　石决明30g(先煎)　白芍15g　甘草6g　蔓荆子10g',
    '三叉神经痛': '白附子6g　僵蚕10g　全蝎3g　川芎10g　白芷10g　细辛3g　甘草6g　白芍15g',
    '围绝经期综合征（更年期）': '熟地黄15g　山药15g　山茱萸12g　茯苓15g　牡丹皮10g　泽泻10g　知母10g　黄柏10g　浮小麦30g',
    '慢性咽炎（梅核气）': '半夏10g　厚朴10g　茯苓15g　紫苏叶10g　生姜9g　桔梗10g　牛蒡子10g　甘草6g',
    '荨麻疹（瘾疹）': '荆芥10g　防风10g　蝉蜕6g　苦参10g　生地黄15g　当归12g　白芍15g　甘草6g　白鲜皮15g',
    '乳腺增生（乳癖）': '柴胡10g　郁金10g　当归12g　白芍15g　茯苓15g　白术12g　浙贝母10g　橘核10g　甘草6g',
    '网球肘（肱骨外上髁炎）': '当归12g　川芎10g　赤芍15g　桃仁10g　红花10g　桂枝10g　威灵仙12g　甘草6g',
    '坐骨神经痛': '独活10g　桑寄生15g　牛膝12g　杜仲12g　当归12g　川芎10g　白芍15g　甘草6g　地龙10g',
    '踝关节扭伤': '桃仁10g　红花10g　当归12g　赤芍15g　川芎10g　牛膝12g　泽兰10g　甘草6g',
    '湿疹（湿疮）': '苦参10g　黄柏10g　生地黄15g　当归12g　白芍15g　白鲜皮15g　地肤子15g　薏苡仁30g　甘草6g'
  };

  // 模板按科室 / 病种分组（用于下拉框 optgroup）。新增模板请在此登记分类。
  var CATEGORY_BY_NAME = {
    '颈椎病（神经根型）': '骨伤筋伤·颈肩腰腿',
    '腰椎间盘突出症': '骨伤筋伤·颈肩腰腿',
    '膝骨关节炎': '骨伤筋伤·颈肩腰腿',
    '肩周炎（五十肩）': '骨伤筋伤·颈肩腰腿',
    '落枕': '骨伤筋伤·颈肩腰腿',
    '急性腰扭伤': '骨伤筋伤·颈肩腰腿',
    '网球肘（肱骨外上髁炎）': '骨伤筋伤·颈肩腰腿',
    '踝关节扭伤': '骨伤筋伤·颈肩腰腿',
    '坐骨神经痛': '骨伤筋伤·颈肩腰腿',
    '周围性面瘫': '神经病证',
    '带状疱疹后遗神经痛': '神经病证',
    '耳鸣（神经性）': '神经病证',
    '中风后遗症（偏瘫）': '神经病证',
    '眩晕（颈性/美尼尔）': '神经病证',
    '面肌痉挛': '神经病证',
    '头痛（偏头痛）': '神经病证',
    '三叉神经痛': '神经病证',
    '失眠（不寐）': '内科杂病',
    '胃脘痛（慢性胃炎）': '内科杂病',
    '便秘（功能性）': '内科杂病',
    '咳嗽（外感咳嗽）': '内科杂病',
    '郁证（焦虑状态）': '内科杂病',
    '心悸（早搏）': '内科杂病',
    '肥胖（单纯性）': '内科杂病',
    '月经不调（痛经）': '妇科',
    '围绝经期综合征（更年期）': '妇科',
    '乳腺增生（乳癖）': '妇科',
    '过敏性鼻炎': '五官皮科',
    '慢性咽炎（梅核气）': '五官皮科',
    '荨麻疹（瘾疹）': '五官皮科',
    '湿疹（湿疮）': '五官皮科',
    '复诊病历（通用）': '病历通用'
  };

  // 每个模板：name 展示名；fields 直接写入表单文本字段；
  // tx 为治疗预选项（结构同 treatment.js 的 treatment 对象）。
  var TEMPLATES = [
    {
      name: '颈椎病（神经根型）',
      fields: {
        chiefComplaint: '颈肩痛伴右上肢放射痛3周，加重1周',
        presentIllness: '3周前受凉后颈肩部酸痛，渐出现右上肢放射痛，劳累及低头加重，休息后稍缓解，无头晕黑朦，无踩棉花感，纳可，寐差，二便调。',
        syndrome: '风寒湿阻，气滞血瘀',
        therapy: '祛风散寒，活血通络',
        diagnosis: '颈椎病（神经根型）',
        auxExam: '颈椎MRI：C5/6、C6/7椎间盘突出',
        course: '每周3次，10次一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '颈夹脊(C5-C7)、风池、天柱、肩井、曲池、外关、合谷', manipulation: '平补平泻', retain: '30分钟' },
        tuina: { on: true, site: '颈肩部' },
        moxa: { on: true, site: '大椎、颈夹脊' }
      }
    },
    {
      name: '腰椎间盘突出症',
      fields: {
        chiefComplaint: '腰痛伴左下肢放射痛2月，加重1周',
        presentIllness: '2月前搬重物后腰痛，伴左下肢后侧放射痛，咳嗽及久站加重，卧硬板床稍缓解，直腿抬高试验阳性，无大小便障碍，纳可，寐欠安。',
        syndrome: '气滞血瘀，经络痹阻',
        therapy: '活血化瘀，通络止痛',
        diagnosis: '腰椎间盘突出症；腰痛（气滞血瘀）',
        auxExam: '腰椎MRI：L4/5、L5/S1椎间盘膨出/突出',
        course: '每周3次，10次一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '肾俞、大肠俞、腰夹脊、环跳、委中、阳陵泉、承山、昆仑', manipulation: '平补平泻，加电针', retain: '30分钟' },
        tuina: { on: true, site: '腰骶部及下肢' },
        cupping: { on: true, site: '腰背部' }
      }
    },
    {
      name: '膝骨关节炎',
      fields: {
        chiefComplaint: '双膝关节疼痛、活动不利1年，加重2周',
        presentIllness: '1年来双膝关节隐痛，上下楼及久行加重，晨起稍僵，活动后减轻，阴雨天尤甚，无红肿发热，纳可，二便调。',
        syndrome: '肝肾亏虚，寒湿痹阻',
        therapy: '补益肝肾，散寒祛湿',
        diagnosis: '膝关节骨性关节炎；膝痹（肝肾亏虚）',
        auxExam: '左膝X线：关节间隙变窄，胫骨平台骨赘形成',
        course: '每周3次，2周一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '血海、梁丘、犊鼻、内膝眼、阳陵泉、阴陵泉、足三里', manipulation: '平补平泻', retain: '30分钟' },
        moxa: { on: true, site: '鹤顶、膝眼' },
        tuina: { on: true, site: '膝关节周围' }
      }
    },
    {
      name: '周围性面瘫',
      fields: {
        chiefComplaint: '右侧口眼歪斜3天',
        presentIllness: '3天前晨起觉右侧面部板滞，漱口漏水，右眼闭合不全，额纹变浅，鼻唇沟变浅，鼓腮漏气，无耳后剧痛，无肢体活动障碍。',
        syndrome: '风寒袭络',
        therapy: '祛风散寒，通络牵正',
        diagnosis: '周围性面神经麻痹（面瘫）',
        auxExam: '—',
        course: '每周3-5次，2周一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '阳白、太阳、四白、地仓、颊车、翳风、合谷（对侧）', manipulation: '初期浅刺，后期平补平泻', retain: '20-30分钟' },
        auricular: { on: true, site: '面颊、神门、肝、肾' }
      }
    },
    {
      name: '失眠（不寐）',
      fields: {
        chiefComplaint: '入睡困难、眠浅易醒2月',
        presentIllness: '2月来入睡困难，眠浅易醒，醒后难再睡，神疲乏力，心烦易怒，纳差，二便调，舌淡红苔薄白，脉弦细。',
        syndrome: '肝郁化火 / 心脾两虚',
        therapy: '疏肝安神，养心健脾',
        diagnosis: '失眠（不寐）',
        auxExam: '—',
        course: '每周3次，2周一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '百会、四神聪、神门、内关、三阴交、安眠、太冲', manipulation: '平补平泻', retain: '30分钟' },
        auricular: { on: true, site: '神门、心、脾、皮质下' }
      }
    },
    {
      name: '月经不调（痛经）',
      fields: {
        chiefComplaint: '经期小腹冷痛2年，加重半年',
        presentIllness: '2年来每于经前1-2天小腹冷痛，得热则舒，经量少、色黯有块，畏寒肢冷，纳可，寐安，二便调。',
        syndrome: '寒凝血瘀',
        therapy: '温经散寒，活血调经',
        diagnosis: '痛经（寒凝血瘀）',
        auxExam: '—',
        course: '经前1周起每周3次，3个月经周期'
      },
      tx: {
        acupuncture: { on: true, points: '关元、气海、三阴交、地机、次髎、合谷', manipulation: '平补平泻，关元加艾灸', retain: '30分钟' },
        moxa: { on: true, site: '神阙、关元' }
      }
    },
    {
      name: '肩周炎（五十肩）',
      fields: {
        chiefComplaint: '右肩疼痛、活动受限3月',
        presentIllness: '3月来右肩部酸痛，逐渐加重，抬举及后伸受限，夜间痛甚，畏风寒，无上肢麻木，纳可，二便调。',
        syndrome: '风寒湿痹，气血凝滞',
        therapy: '祛风散寒，活血通络',
        diagnosis: '肩关节周围炎（五十肩）',
        auxExam: '右肩X线：未见骨质异常',
        course: '每周3次，2周一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '肩髃、肩髎、肩贞、臂臑、曲池、合谷、阳陵泉', manipulation: '平补平泻，加电针', retain: '30分钟' },
        tuina: { on: true, site: '肩关节周围' }
      }
    },
    {
      name: '胃脘痛（慢性胃炎）',
      fields: {
        chiefComplaint: '上腹部隐痛反复半年',
        presentIllness: '半年来上腹隐痛，餐后胀闷，嗳气反酸，纳差，乏力，大便溏，无黑便，无消瘦，舌淡苔白，脉弦细。',
        syndrome: '脾胃虚弱，肝胃不和',
        therapy: '健脾和胃，疏肝理气',
        diagnosis: '慢性胃炎；胃脘痛（脾胃虚弱）',
        auxExam: '胃镜：慢性非萎缩性胃炎',
        course: '每周3次，2周一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '中脘、天枢、足三里、内关、公孙、脾俞、胃俞', manipulation: '平补平泻', retain: '30分钟' },
        moxa: { on: true, site: '中脘、神阙' }
      }
    },
    // ============ 以下为 v59 新增模板 ============
    {
      name: '落枕',
      fields: {
        chiefComplaint: '晨起颈项强痛、转侧不利1天',
        presentIllness: '1天前睡眠姿势不当，晨起感颈项部强痛，向肩背放射，转侧受限，无上肢麻木，无头晕，纳可，二便调。',
        syndrome: '风寒袭络，筋脉拘急',
        therapy: '祛风散寒，舒筋活络',
        diagnosis: '落枕（颈项部筋伤）',
        auxExam: '—',
        course: '每日1次，3次一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '落枕穴、后溪、悬钟、风池、天柱、肩井、阿是穴', manipulation: '泻法', retain: '20分钟' },
        tuina: { on: true, site: '颈项部' }
      }
    },
    {
      name: '急性腰扭伤',
      fields: {
        chiefComplaint: '腰部扭伤后剧痛、活动受限1天',
        presentIllness: '1天前弯腰搬物时突感腰部剧痛，活动受限，不敢转侧及咳嗽，无下肢放射痛，无大小便障碍，纳可。',
        syndrome: '气滞血瘀，筋伤络阻',
        therapy: '活血化瘀，行气止痛',
        diagnosis: '急性腰扭伤（腰部筋伤）',
        auxExam: '腰椎X线：未见骨质异常',
        course: '每日1次，3-5次一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '肾俞、大肠俞、腰阳关、委中、后溪、阿是穴', manipulation: '泻法，加电针', retain: '30分钟' },
        tuina: { on: true, site: '腰骶部' },
        cupping: { on: true, site: '腰部' }
      }
    },
    {
      name: '带状疱疹后遗神经痛',
      fields: {
        chiefComplaint: '疱疹愈后遗留刺痛2月',
        presentIllness: '2月前右胁部带状疱疹愈后遗留刺痛，阵发性，入夜尤甚，衣被摩擦即痛，神疲，寐差，纳可，二便调。',
        syndrome: '余邪未尽，气滞血瘀',
        therapy: '活血化瘀，行气止痛，通络',
        diagnosis: '带状疱疹后遗神经痛',
        auxExam: '—',
        course: '每周3次，2周一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '相应夹脊穴、阿是穴、支沟、阳陵泉、足三里、合谷', manipulation: '平补平泻', retain: '30分钟' },
        auricular: { on: true, site: '神门、皮质下、相应区' },
        cupping: { on: true, site: '局部' }
      }
    },
    {
      name: '耳鸣（神经性）',
      fields: {
        chiefComplaint: '耳鸣如蝉鸣3月',
        presentIllness: '3月来双耳蝉鸣，昼轻夜重，伴听力下降，心烦失眠，腰膝酸软，纳可，二便调。',
        syndrome: '肝肾亏虚，虚火上炎',
        therapy: '滋补肝肾，开窍聪耳',
        diagnosis: '神经性耳鸣',
        auxExam: '纯音测听：感音神经性听力下降',
        course: '每周3次，2周一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '听宫、听会、翳风、中渚、太溪、肾俞、足三里', manipulation: '平补平泻', retain: '30分钟' },
        auricular: { on: true, site: '内耳、肾、神门' }
      }
    },
    {
      name: '过敏性鼻炎',
      fields: {
        chiefComplaint: '鼻痒、喷嚏、清涕反复1年',
        presentIllness: '1年来反复发作鼻痒、连续喷嚏、清涕如水，晨起及遇风冷加重，伴鼻塞，平素畏风，纳可，二便调。',
        syndrome: '肺卫不固，风寒束鼻',
        therapy: '益气固表，散风通窍',
        diagnosis: '过敏性鼻炎（鼻鼽）',
        auxExam: '过敏原检测：尘螨阳性',
        course: '每周3次，2周一疗程，缓解期巩固'
      },
      tx: {
        acupuncture: { on: true, points: '迎香、印堂、鼻通、风池、肺俞、足三里、合谷', manipulation: '平补平泻', retain: '30分钟' },
        moxa: { on: true, site: '大椎、肺俞' }
      }
    },
    {
      name: '咳嗽（外感咳嗽）',
      fields: {
        chiefComplaint: '咳嗽咳痰1周',
        presentIllness: '1周前受凉后咳嗽，咳白稀痰，量多，伴咽痒，恶寒无汗，鼻塞流涕，无发热，纳可，二便调。',
        syndrome: '风寒犯肺',
        therapy: '疏风散寒，宣肺止咳',
        diagnosis: '急性支气管炎；咳嗽（风寒犯肺）',
        auxExam: '胸片：未见实质性病变',
        course: '每周3次，5次一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '列缺、尺泽、肺俞、风门、合谷、天突', manipulation: '平补平泻', retain: '30分钟' },
        cupping: { on: true, site: '背部膀胱经' }
      }
    },
    {
      name: '便秘（功能性）',
      fields: {
        chiefComplaint: '大便干结、排出困难2月',
        presentIllness: '2月来大便干结，3-4日一行，排出困难，伴腹胀，口干，纳可，寐安，小便黄。',
        syndrome: '肠燥津亏，气机郁滞',
        therapy: '润肠通便，调畅气机',
        diagnosis: '功能性便秘',
        auxExam: '—',
        course: '每周3次，2周一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '天枢、支沟、足三里、上巨虚、大肠俞、照海', manipulation: '平补平泻', retain: '30分钟' },
        moxa: { on: true, site: '神阙' }
      }
    },
    {
      name: '中风后遗症（偏瘫）',
      fields: {
        chiefComplaint: '右侧肢体痿软乏力3月（脑梗死后）',
        presentIllness: '3月前脑梗死，经治后遗留右侧肢体乏力，行走需扶持，言语欠清，口流涎，纳可，寐安，二便调。',
        syndrome: '气虚血瘀，脉络不通',
        therapy: '益气活血，化瘀通络',
        diagnosis: '脑梗死后遗症；中风（气虚血瘀）',
        auxExam: '头颅MRI：左侧基底节区软化灶',
        course: '每周3-5次，长期康复'
      },
      tx: {
        acupuncture: { on: true, points: '肩髃、曲池、手三里、合谷、环跳、风市、阳陵泉、足三里、解溪', manipulation: '平补平泻，加电针', retain: '30分钟' },
        tuina: { on: true, site: '患肢' }
      }
    },
    {
      name: '眩晕（颈性/美尼尔）',
      fields: {
        chiefComplaint: '头晕目眩反复发作2月',
        presentIllness: '2月来阵发性头晕，视物旋转，伴恶心呕吐，与转颈相关或劳累诱发，无意识障碍，耳鸣，纳差，寐安。',
        syndrome: '肝阳上亢，痰浊中阻',
        therapy: '平肝潜阳，化痰息风',
        diagnosis: '眩晕（椎动脉型颈椎病 / 梅尼埃病）',
        auxExam: 'TCD：椎动脉供血不足',
        course: '每周3次，2周一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '百会、风池、天柱、完骨、内关、中脘、丰隆、足三里', manipulation: '平补平泻', retain: '30分钟' },
        auricular: { on: true, site: '眩晕点、神门、枕' }
      }
    },
    {
      name: '面肌痉挛',
      fields: {
        chiefComplaint: '右侧眼睑及面颊抽动半年',
        presentIllness: '半年来右侧下眼睑及面颊不自主抽动，紧张劳累加重，睡眠时消失，无口眼歪斜，纳可，二便调。',
        syndrome: '肝肾阴虚，风阳内动',
        therapy: '滋阴柔肝，息风止痉',
        diagnosis: '面肌痉挛',
        auxExam: '—',
        course: '每周3次，2周一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '翳风、风池、颧髎、四白、太阳、合谷、太冲、三阴交', manipulation: '平补平泻', retain: '30分钟' },
        auricular: { on: true, site: '面颊、肝、神门' }
      }
    },
    {
      name: '痛风（急性关节炎）',
      fields: {
        chiefComplaint: '右足第一跖趾关节红肿热痛2天',
        presentIllness: '2天前饮酒后出现右足𧿹趾关节红肿灼痛，夜甚，活动受限，伴口苦，纳差，小便黄。',
        syndrome: '湿热痹阻',
        therapy: '清热利湿，通络止痛',
        diagnosis: '痛风性关节炎（急性）',
        auxExam: '血尿酸：582μmol/L；关节超声：双轨征',
        course: '每日1次，5次一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '受累关节局部围刺、曲池、合谷、阴陵泉、丘墟、太冲', manipulation: '泻法', retain: '20分钟' },
        cupping: { on: true, site: '局部' }
      }
    },
    {
      name: '郁证（焦虑状态）',
      fields: {
        chiefComplaint: '情志不舒、胸胁胀闷、善太息2月',
        presentIllness: '2月来情绪低沉，胸胁胀闷，喜太息，心烦易怒，失眠多梦，纳差，乏力，二便调，舌淡红苔薄白，脉弦。',
        syndrome: '肝郁气滞，心脾两虚',
        therapy: '疏肝解郁，养心安神',
        diagnosis: '郁证（焦虑状态）',
        auxExam: '量表筛查：中度焦虑',
        course: '每周3次，2周一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '百会、四神聪、神门、内关、太冲、三阴交、膻中', manipulation: '平补平泻', retain: '30分钟' },
        auricular: { on: true, site: '神门、心、肝、皮质下' }
      }
    },
    {
      name: '心悸（早搏）',
      fields: {
        chiefComplaint: '心慌、心悸反复1月',
        presentIllness: '1月来阵发性心慌，活动后明显，伴气短乏力，失眠多梦，纳可，二便调。',
        syndrome: '心脾两虚，心血不足',
        therapy: '补益心脾，养血安神',
        diagnosis: '心悸（早搏 / 心脏神经症）',
        auxExam: '心电图：偶发室早；甲功、心肌酶正常',
        course: '每周3次，2周一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '内关、神门、心俞、厥阴俞、足三里、三阴交、膻中', manipulation: '平补平泻', retain: '30分钟' },
        auricular: { on: true, site: '心、神门、皮质下' }
      }
    },
    {
      name: '肥胖（单纯性）',
      fields: {
        chiefComplaint: '体重渐增、伴神疲乏力1年',
        presentIllness: '1年来体重渐增，动则气短，神疲乏力，嗜睡，纳多，大便溏，小便清长。',
        syndrome: '脾虚湿盛',
        therapy: '健脾益气，化痰祛湿',
        diagnosis: '单纯性肥胖',
        auxExam: 'BMI 29.6；血脂：甘油三酯偏高',
        course: '每周3次，4周一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '中脘、天枢、大横、足三里、阴陵泉、丰隆、曲池、脾俞', manipulation: '平补平泻', retain: '30分钟' },
        auricular: { on: true, site: '饥点、内分泌、脾' }
      }
    },
    {
      name: '复诊病历（通用）',
      fields: {
        presentIllness: '患者诉症状较前减轻，精神可，纳寐可，二便调，舌质淡红，苔薄白，脉和缓。',
        course: '继续当前治疗方案，每周3次；瞩避风寒、调情志、适劳逸，定期复诊。'
      }
    },
    // ============ 以下为 v60 新增模板 ============
    {
      name: '头痛（偏头痛）',
      fields: {
        chiefComplaint: '反复发作头痛2年，加重3天',
        presentIllness: '2年来反复发作右侧颞部搏动性头痛，伴恶心畏光，劳累及情绪波动诱发，眠差，纳可，二便调。',
        syndrome: '肝阳上亢，气血失调',
        therapy: '平肝潜阳，通络止痛',
        diagnosis: '偏头痛',
        auxExam: '头颅MRI：未见异常',
        course: '每周3次，2周一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '百会、风池、太阳、头维、率谷、外关、太冲、足临泣', manipulation: '平补平泻', retain: '30分钟' },
        auricular: { on: true, site: '神门、颞、肝、皮质下' }
      }
    },
    {
      name: '三叉神经痛',
      fields: {
        chiefComplaint: '右侧面颊阵发性剧痛1月',
        presentIllness: '1月来右侧面颊部电击样剧痛，触及鼻唇沟诱发，每次数秒至数十秒，刷牙进食加重，纳差，寐欠安。',
        syndrome: '风寒袭络，经络瘀阻',
        therapy: '祛风散寒，活血通络止痛',
        diagnosis: '三叉神经痛（第Ⅱ支）',
        auxExam: '—',
        course: '每周3次，2周一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '四白、下关、颧髎、迎香、合谷（对侧）、太冲', manipulation: '泻法', retain: '20分钟' },
        auricular: { on: true, site: '面颊、神门、肝' }
      }
    },
    {
      name: '围绝经期综合征（更年期）',
      fields: {
        chiefComplaint: '潮热汗出、心烦失眠半年',
        presentIllness: '半年来阵发潮热，面红汗出，心烦易怒，失眠健忘，腰膝酸软，月经紊乱，纳可，二便调。',
        syndrome: '肝肾阴虚，冲任失调',
        therapy: '滋补肝肾，调和冲任',
        diagnosis: '围绝经期综合征',
        auxExam: '性激素：FSH升高，E2降低',
        course: '每周3次，4周一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '百会、四神聪、三阴交、太溪、肾俞、足三里、神门', manipulation: '平补平泻', retain: '30分钟' },
        auricular: { on: true, site: '内分泌、神门、肾、心' }
      }
    },
    {
      name: '慢性咽炎（梅核气）',
      fields: {
        chiefComplaint: '咽部异物感、干咳3月',
        presentIllness: '3月来咽中如有物梗，咳之不出咽之不下，干咳少痰，情志不畅加重，无吞咽困难，纳可，二便调。',
        syndrome: '肝郁痰凝，气郁化火',
        therapy: '疏肝理气，化痰利咽',
        diagnosis: '慢性咽炎；梅核气（肝郁痰凝）',
        auxExam: '喉镜：咽部慢性充血，淋巴滤泡增生',
        course: '每周3次，2周一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '天突、廉泉、鱼际、太溪、太冲、合谷、丰隆', manipulation: '平补平泻', retain: '30分钟' },
        auricular: { on: true, site: '咽喉、神门、肺' }
      }
    },
    {
      name: '荨麻疹（瘾疹）',
      fields: {
        chiefComplaint: '周身风团瘙痒反复1月',
        presentIllness: '1月来皮肤反复出现鲜红色风团，瘙痒，遇风冷或进食海鲜诱发，数小时可自行消退，无呼吸困难，纳可，二便调。',
        syndrome: '风热犯表，营卫不和',
        therapy: '疏风清热，调和营卫',
        diagnosis: '慢性荨麻疹（瘾疹）',
        auxExam: '过敏原：多种食物阳性',
        course: '每周3次，2周一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '曲池、合谷、血海、三阴交、膈俞、风市、足三里', manipulation: '平补平泻', retain: '30分钟' },
        auricular: { on: true, site: '肺、神门、肾上腺、荨麻疹点' }
      }
    },
    {
      name: '乳腺增生（乳癖）',
      fields: {
        chiefComplaint: '双乳胀痛、触及结节半年',
        presentIllness: '半年来双乳胀痛，经前加重，可触及颗粒状结节，伴情志抑郁，胸闷胁胀，纳可，二便调。',
        syndrome: '肝郁气滞，痰瘀互结',
        therapy: '疏肝理气，化痰散结',
        diagnosis: '乳腺小叶增生（乳癖）',
        auxExam: '乳腺超声：双乳增生，BI-RADS 2',
        course: '每周3次，2周一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '膻中、期门、屋翳、足三里、太冲、肩井、天宗', manipulation: '平补平泻', retain: '30分钟' },
        auricular: { on: true, site: '乳腺、肝、内分泌、神门' }
      }
    },
    {
      name: '网球肘（肱骨外上髁炎）',
      fields: {
        chiefComplaint: '右肘外侧疼痛、用力受限2月',
        presentIllness: '2月来右肘外侧酸痛，拧毛巾、提物时痛甚，肱骨外上髁压痛，无麻木，纳可，二便调。',
        syndrome: '气血凝滞，筋脉痹阻',
        therapy: '行气活血，舒筋通络',
        diagnosis: '肱骨外上髁炎（网球肘）',
        auxExam: '—',
        course: '每周3次，2周一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '曲池、手三里、合谷、阿是穴、肘髎', manipulation: '平补平泻，加电针', retain: '30分钟' },
        tuina: { on: true, site: '肘关节周围' }
      }
    },
    {
      name: '坐骨神经痛',
      fields: {
        chiefComplaint: '右臀至下肢窜痛1月',
        presentIllness: '1月来右侧臀部沿大腿后侧至小腿放射痛，久行久坐加重，弯腰受限，无大小便障碍，纳可。',
        syndrome: '风寒湿痹，经络不通',
        therapy: '祛风散寒，通络止痛',
        diagnosis: '坐骨神经痛',
        auxExam: '腰椎MRI：L5/S1椎间盘轻度突出',
        course: '每周3次，2周一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '环跳、委中、阳陵泉、承山、昆仑、肾俞、大肠俞', manipulation: '平补平泻，加电针', retain: '30分钟' },
        tuina: { on: true, site: '腰骶及下肢' },
        cupping: { on: true, site: '腰背部' }
      }
    },
    {
      name: '踝关节扭伤',
      fields: {
        chiefComplaint: '右踝扭伤后肿痛、行走受限2天',
        presentIllness: '2天前行走不慎扭伤右踝，局部肿胀疼痛，皮下瘀青，负重痛甚，无畸形，无麻木，纳可。',
        syndrome: '筋伤络阻，气滞血瘀',
        therapy: '活血化瘀，消肿止痛',
        diagnosis: '右踝关节扭伤（筋伤）',
        auxExam: 'X线：未见骨折',
        course: '每日1次，5次一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '解溪、丘墟、申脉、照海、阿是穴', manipulation: '泻法', retain: '20分钟' },
        tuina: { on: true, site: '踝关节周围' }
      }
    },
    {
      name: '湿疹（湿疮）',
      fields: {
        chiefComplaint: '双小腿红斑丘疹瘙痒反复3月',
        presentIllness: '3月来双小腿伸侧反复红斑、丘疹、渗液，瘙痒剧烈，遇热加重，抓后渗液，纳可，二便调，舌淡红苔薄腻，脉滑。',
        syndrome: '湿热蕴肤，脾失健运',
        therapy: '清热利湿，健脾止痒',
        diagnosis: '湿疹（湿疮）',
        auxExam: '—',
        course: '每周3次，2周一疗程'
      },
      tx: {
        acupuncture: { on: true, points: '曲池、合谷、血海、阴陵泉、足三里、三阴交、阿是穴', manipulation: '平补平泻', retain: '30分钟' },
        auricular: { on: true, site: '肺、神门、肾上腺、皮损相应区' }
      }
    }
  ];

  function apply(name) {
    var t = findTemplate(name);
    if (!t) return false;
    var form = document.getElementById('patient-form');
    if (!form) return false;
    // 关键：模板只填“空白字段”。已填写（OCR 识别或手填）的内容一律保留，不被覆盖。
    // 即“识别后的文本为第一优先级”，套用模板仅作骨架补充——这正是用户要求：
    // 例如已识别出「颈部酸痛伴右上肢麻木1月余」，套用颈椎病模板不会再被模板主诉覆盖回去。
    var kept = [];
    if (t.fields) {
      Object.keys(t.fields).forEach(function (k) {
        var field = form.elements[k];
        if (!field) return;
        if (field.value && field.value.trim() !== '') {
          kept.push(k);   // 已有内容，保留，不覆盖
          return;
        }
        field.value = t.fields[k];
      });
    }
    if (window.Treatment && t.tx) {
      // 基础方（中药处方）：若用户已手填 / 识别到中药处方，则套用时不再覆盖，
      // 避免抹掉 OCR 或手动录入的真实处方；否则填入对应证型的基础方骨架。
      var herbField = document.querySelector('#patient-form [name="tx_herbs_formula"]');
      var herbFilled = !!(herbField && herbField.value && herbField.value.trim() !== '');
      var txCopy = {};
      for (var tk in t.tx) { if (t.tx.hasOwnProperty(tk)) txCopy[tk] = t.tx[tk]; }
      if (!herbFilled && (t.baseFormula || BASE_FORMULAS[t.name])) {
        txCopy.herbs = { on: true, formula: t.baseFormula || BASE_FORMULAS[t.name], usage: '水煎服', doses: 7 };
      }
      // 构造携带 treatment 的伪病历，复用 load 回填勾选与明细
      Treatment.load({ treatment: txCopy });
    }
    return kept;   // 返回被保留（未覆盖）的字段名，供提示
  }

  function init() {
    var sel = document.getElementById('tpl-select');
    var btn = document.getElementById('tpl-apply');
    if (!sel) return;
    buildSelect();
    // 注入「＋ 新建 / 编辑 / 删除」按钮（仅一次）
    var row = sel.parentNode;
    if (row && !document.getElementById('tpl-new')) {
      var nb = document.createElement('button');
      nb.type = 'button'; nb.id = 'tpl-new'; nb.className = 'btn-ghost';
      nb.textContent = '＋ 新建模板';
      nb.addEventListener('click', function () { openTplEditor(null); });
      row.appendChild(nb);
    }
    if (row && !document.getElementById('tpl-edit')) {
      var eb = document.createElement('button');
      eb.type = 'button'; eb.id = 'tpl-edit'; eb.className = 'btn-ghost'; eb.hidden = true;
      eb.textContent = '✎ 编辑';
      eb.addEventListener('click', function () {
        var t = findTemplate(getSel().value);
        if (t && t._custom) openTplEditor(t);
      });
      row.appendChild(eb);
    }
    if (row && !document.getElementById('tpl-del')) {
      var db = document.createElement('button');
      db.type = 'button'; db.id = 'tpl-del'; db.className = 'btn-ghost danger'; db.hidden = true;
      db.textContent = '🗑 删除';
      db.addEventListener('click', function () {
        var v = getSel().value;
        if (!v) return;
        if (!window.confirm('删除自定义模板「' + v + '」？')) return;
        saveCustomTpl(loadCustomTpl().filter(function (t) { return t.name !== v; }));
        buildSelect();
      });
      row.appendChild(db);
    }
    sel.addEventListener('change', function () { syncEditBtns(); if (sel.value) doApply(); });
    if (btn) btn.addEventListener('click', doApply);
    syncEditBtns();
  }

  function getSel() { return document.getElementById('tpl-select'); }

  // 重建下拉（内置按科室分组 + 自定义归入「我的模板」），保留当前选中项
  function buildSelect() {
    var sel = getSel();
    if (!sel) return;
    var cur = sel.value;
    sel.innerHTML = '<option value="">— 选择模板 —</option>';
    var groups = {};
    TEMPLATES.forEach(function (t) {
      var cat = CATEGORY_BY_NAME[t.name] || '其他';
      (groups[cat] = groups[cat] || []).push(t);
    });
    var ORDER = ['骨伤筋伤·颈肩腰腿', '神经病证', '内科杂病', '妇科', '五官皮科', '病历通用', '其他'];
    ORDER.forEach(function (cat) {
      if (!groups[cat]) return;
      var og = document.createElement('optgroup'); og.label = cat;
      groups[cat].forEach(function (t) {
        var o = document.createElement('option'); o.value = t.name; o.textContent = t.name;
        og.appendChild(o);
      });
      sel.appendChild(og);
    });
    var custom = loadCustomTpl();
    if (custom.length) {
      var og2 = document.createElement('optgroup'); og2.label = '我的模板';
      custom.forEach(function (t) {
        var o = document.createElement('option'); o.value = t.name; o.textContent = t.name;
        og2.appendChild(o);
      });
      sel.appendChild(og2);
    }
    if (cur && Array.prototype.some.call(sel.options, function (o) { return o.value === cur; })) {
      sel.value = cur;
    }
    syncEditBtns();
  }

  function syncEditBtns() {
    var sel = getSel(); if (!sel) return;
    var t = findTemplate(sel.value);
    var isCustom = !!(t && t._custom);
    var eb = document.getElementById('tpl-edit');
    var db = document.getElementById('tpl-del');
    if (eb) eb.hidden = !isCustom;
    if (db) db.hidden = !isCustom;
  }

  function doApply() {
    var sel = getSel(); if (!sel) return;
    var v = sel.value;
    if (!v) { if (window.App) App.toast('请先选择一个模板'); return; }
    var kept = apply(v);
    if (kept && window.App) {
      App.toast('已套用模板「' + v + '」：空白字段已填入骨架，已填写内容（含识别文本）保持不变，请核对并补充。');
    }
  }

  /* 自定义模板编辑器：动态创建模态，保存/编辑/删除本地模板 */
  function openTplEditor(tpl) {
    var isEdit = !!(tpl && tpl._custom);
    var modal = document.getElementById('tpl-editor');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'tpl-editor';
      modal.className = 'modal hidden';
      modal.innerHTML =
        '<div class="modal-content" style="max-width:540px">' +
          '<div class="modal-head"><h3 id="tpl-editor-title">新建模板</h3>' +
            '<button type="button" class="modal-close" aria-label="关闭">×</button></div>' +
          '<div class="tpl-form">' +
            '<label>模板名称 *<input type="text" id="tplf-name" /></label>' +
            '<label>分类（选填）<input type="text" id="tplf-cat" placeholder="如：我的常用方案" /></label>' +
            '<label>主诉<textarea id="tplf-cc" rows="2"></textarea></label>' +
            '<label>现病史<textarea id="tplf-pi" rows="2"></textarea></label>' +
            '<label>辨证分型<input type="text" id="tplf-syn" /></label>' +
            '<label>治法<input type="text" id="tplf-thr" /></label>' +
            '<label>诊断<input type="text" id="tplf-dx" /></label>' +
            '<label>辅助检查<textarea id="tplf-aux" rows="2"></textarea></label>' +
            '<label>疗程安排<input type="text" id="tplf-course" /></label>' +
            '<label>基础方（中药处方骨架，单位 g）<textarea id="tplf-formula" rows="2" placeholder="如：葛根15g 桂枝10g …"></textarea></label>' +
          '</div>' +
          '<div class="tpl-editor-actions">' +
            '<button type="button" id="tplf-save" class="btn-primary">保存</button>' +
            '<button type="button" id="tplf-cancel" class="btn-ghost">取消</button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(modal);
      modal.addEventListener('click', function (e) { if (e.target === modal) closeTplEditor(); });
      modal.querySelector('.modal-close').addEventListener('click', closeTplEditor);
      modal.querySelector('#tplf-cancel').addEventListener('click', closeTplEditor);
      modal.querySelector('#tplf-save').addEventListener('click', saveTplEditor);
    }
    modal.querySelector('#tpl-editor-title').textContent = isEdit ? '编辑模板：' + (tpl.name || '') : '新建模板';
    modal.querySelector('#tplf-name').value = tpl ? (tpl.name || '') : '';
    modal.querySelector('#tplf-cat').value = tpl ? (tpl.category || '') : '';
    var f = tpl && tpl.fields ? tpl.fields : {};
    modal.querySelector('#tplf-cc').value = f.chiefComplaint || '';
    modal.querySelector('#tplf-pi').value = f.presentIllness || '';
    modal.querySelector('#tplf-syn').value = f.syndrome || '';
    modal.querySelector('#tplf-thr').value = f.therapy || '';
    modal.querySelector('#tplf-dx').value = f.diagnosis || '';
    modal.querySelector('#tplf-aux').value = f.auxExam || '';
    modal.querySelector('#tplf-course').value = f.course || '';
    modal.querySelector('#tplf-formula').value = tpl ? (tpl.baseFormula || '') : '';
    modal.classList.remove('hidden');
  }

  function closeTplEditor() {
    var modal = document.getElementById('tpl-editor');
    if (modal) modal.classList.add('hidden');
  }

  function saveTplEditor() {
    var name = (document.getElementById('tplf-name').value || '').trim();
    if (!name) { if (window.App) App.toast('请填写模板名称'); return; }
    var cat = (document.getElementById('tplf-cat').value || '').trim() || '我的模板';
    var fields = {
      chiefComplaint: document.getElementById('tplf-cc').value.trim(),
      presentIllness: document.getElementById('tplf-pi').value.trim(),
      syndrome: document.getElementById('tplf-syn').value.trim(),
      therapy: document.getElementById('tplf-thr').value.trim(),
      diagnosis: document.getElementById('tplf-dx').value.trim(),
      auxExam: document.getElementById('tplf-aux').value.trim(),
      course: document.getElementById('tplf-course').value.trim()
    };
    var formula = document.getElementById('tplf-formula').value.trim();
    // 同名覆盖（含内置名时不覆盖内置，仅更新自定义列表中同名的项）
    var arr = loadCustomTpl().filter(function (t) { return t.name !== name; });
    arr.push({ name: name, category: cat, fields: fields, baseFormula: formula, _custom: true });
    saveCustomTpl(arr);
    closeTplEditor();
    buildSelect();
    if (window.App) App.toast('已保存模板「' + name + '」');
  }

  window.Templates = {
    list: TEMPLATES.map(function (t) { return t.name; }),
    apply: apply,
    init: init
  };
})();
