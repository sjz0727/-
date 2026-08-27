/* meridians.js — 经络数据集（十二正经 + 任督二脉，共 14 经）
 * 字段：
 *   code    经络代码（与 acupoints.js 的 MERIDIAN_NAMES 对应）
 *   name    经络全称
 *   group   阴阳分类（手三阴/手三阳/足三阴/足三阳/奇经）
 *   couple  表里相合之经
 *   time    纳子法流注时辰（任督为统摄阴阳，无独立时辰）
 *   total   本经穴数
 *   luShu   脏腑络属（属 X / 络 Y）
 *   summary 主治概要
 *   pinyin  拼音（用于检索）
 * 数据依据：普通高等教育中医药类规划教材《经络腧穴学》《针灸学》。
 * 流注时辰与「子午流注」模块一致，可相互印证。挂载：window.MERIDIAN_DATA
 */
(function () {
  'use strict';

  var M = [
    { code: 'LU', name: '手太阴肺经', group: '手三阴', couple: '手阳明大肠经', time: '寅时 3:00–5:00', total: 11,
      luShu: '属肺，络大肠', pinyin: 'shoutaiyinfeijing',
      summary: '主治咳、喘、咯血、咽喉肿痛、胸部病证，以及本经循行部位（上肢内侧前缘）的病症。' },
    { code: 'LI', name: '手阳明大肠经', group: '手三阳', couple: '手太阴肺经', time: '卯时 5:00–7:00', total: 20,
      luShu: '属大肠，络肺', pinyin: 'shouyangmingdachangjing',
      summary: '主治头面五官病、热病、皮肤病、肠胃病，以及本经循行部位（上肢外侧前缘、肩、面颊）的病症。' },
    { code: 'ST', name: '足阳明胃经', group: '足三阳', couple: '足太阴脾经', time: '辰时 7:00–9:00', total: 45,
      luShu: '属胃，络脾', pinyin: 'zuyangmingweijing',
      summary: '多气多血。主治胃肠病、头面五官病、神志病、热病、虚劳，以及本经循行部位（面、胸腹、下肢外侧前缘）病症。' },
    { code: 'SP', name: '足太阴脾经', group: '足三阴', couple: '足阳明胃经', time: '巳时 9:00–11:00', total: 21,
      luShu: '属脾，络胃', pinyin: 'zutaiyinpijing',
      summary: '主治脾胃病、妇科病、前阴病、遗尿、水肿，以及本经循行部位（胸腹、下肢内侧前缘）病症。' },
    { code: 'HT', name: '手少阴心经', group: '手三阴', couple: '手太阳小肠经', time: '午时 11:00–13:00', total: 9,
      luShu: '属心，络小肠', pinyin: 'shoushaoyinxinjing',
      summary: '主治心、胸、神志病，以及本经循行部位（上肢内侧后缘、腋窝、心系）病症。' },
    { code: 'SI', name: '手太阳小肠经', group: '手三阳', couple: '手少阴心经', time: '未时 13:00–15:00', total: 19,
      luShu: '属小肠，络心', pinyin: 'shoutaiyangxiaochangjing',
      summary: '主治头面五官病、热病、神志病、乳汁病，以及本经循行部位（肩、肩胛、上肢外侧后缘、耳）病症。' },
    { code: 'BL', name: '足太阳膀胱经', group: '足三阳', couple: '足少阴肾经', time: '申时 15:00–17:00', total: 67,
      luShu: '属膀胱，络肾', pinyin: 'zutaiyangpangguangjing',
      summary: '多血少气。主治头面五官、项背腰骶、神志病，背俞穴主治相应脏腑病，以及本经循行部位（头、背、下肢外侧后缘）病症。' },
    { code: 'KI', name: '足少阴肾经', group: '足三阴', couple: '足太阳膀胱经', time: '酉时 17:00–19:00', total: 27,
      luShu: '属肾，络膀胱', pinyin: 'zushaoyinshenjing',
      summary: '主治肾、肺、咽喉、前阴、生殖、胸胁病，以及本经循行部位（足底、下肢内侧后缘、腹）病症。' },
    { code: 'PC', name: '手厥阴心包经', group: '手三阴', couple: '手少阳三焦经', time: '戌时 19:00–21:00', total: 9,
      luShu: '属心包，络三焦', pinyin: 'shoujueyinxinbaojing',
      summary: '主治心、胸、胃、神志病，以及本经循行部位（上肢内侧中线、胸胁）病症。' },
    { code: 'TE', name: '手少阳三焦经', group: '手三阳', couple: '手厥阴心包经', time: '亥时 21:00–23:00', total: 23,
      luShu: '属三焦，络心包', pinyin: 'shoushaoyangsanjiaojiang',
      summary: '主治头侧、耳、目、咽喉、胸胁、热病，以及本经循行部位（上肢外侧中线、肩、耳）病症。' },
    { code: 'GB', name: '足少阳胆经', group: '足三阳', couple: '足厥阴肝经', time: '子时 23:00–1:00', total: 44,
      luShu: '属胆，络肝', pinyin: 'zushaoyangdanjing',
      summary: '多气少血。主治肝胆病、头侧、耳、目、胸胁、热病，以及本经循行部位（头侧、胁肋、下肢外侧中线）病症。' },
    { code: 'LR', name: '足厥阴肝经', group: '足三阴', couple: '足少阳胆经', time: '丑时 1:00–3:00', total: 14,
      luShu: '属肝，络胆', pinyin: 'zujueyinjingjing',
      summary: '主治肝、胆、脾胃、前阴、生殖、少腹、情志病，以及本经循行部位（胁肋、下肢内侧中线、阴器）病症。' },
    { code: 'CV', name: '任脉', group: '奇经', couple: '督脉', time: '统任一身之阴（无独立流注时辰）', total: 24,
      luShu: '总任诸阴，为「阴脉之海」', pinyin: 'renmai',
      summary: '行于胸腹正中，主治少腹、脐下、胃脘、胸、颈、咽喉、舌病证；调理一身阴经，善治疝气、带下、月经不调、不孕等。' },
    { code: 'GV', name: '督脉', group: '奇经', couple: '任脉', time: '总督一身之阳（无独立流注时辰）', total: 28,
      luShu: '总督诸阳，为「阳脉之海」', pinyin: 'dumai',
      summary: '行于腰背正中，上至头面，主治腰背、头面、耳、目、口鼻、咽喉、神志病；主脑髓、热病、惊风。' }
  ];

  window.MERIDIAN_DATA = M;
})();
