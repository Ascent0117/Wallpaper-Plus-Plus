import type { MediaItem } from '../types';
import {
  extractConceptIds,
  lookupQueryConcepts,
  type CrossLangHelpers,
} from './crossLangDict';

/**
 * Zero-dependency, 7-language high-precision + cross-language fuzzy search engine for Wallpaper++.
 *
 * Supported languages & matching capabilities:
 * - zh-CN / zh-TW: Traditional <-> Simplified folding, full Pinyin (all ~20,900 CJK chars via
 *   ICU zh-CN-u-co-pinyin + polyphone alternates), Pinyin initials, and cross-char fuzzy matching
 * - ja: Katakana <-> Hiragana folding, Shinjitai folding, prolonged mark tolerance, and Kana -> Romaji
 * - ko: Hangul Choseong (초성) initial search, Jamo-level partial-syllable match, and Hangul -> Romaji
 * - ru: ё <-> е folding, Cyrillic typo tolerance, and Cyrillic -> Latin transliteration
 * - en / es: Accent & ñ folding, compact subsequence match, and Damerau-Levenshtein typo tolerance
 * - Cross-Language Dictionary: bidirectional semantic search across all 7 languages (0ms)
 * - Offline AI Title Index: matches locally translated wallpaper titles in the active UI language
 * - Multi-field: title, offline-translated title, project.json tags, Workshop ID (>= 6 digits), filename
 */

// Verified Traditional Chinese & Japanese Shinjitai -> Simplified Chinese pairs
const TRAD_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['萬', '万'], ['與', '与'], ['醜', '丑'], ['專', '专'], ['業', '业'], ['叢', '丛'], ['東', '东'], ['絲', '丝'],
  ['丟', '丢'], ['兩', '两'], ['嚴', '严'], ['喪', '丧'], ['個', '个'], ['豐', '丰'], ['臨', '临'], ['為', '为'],
  ['麗', '丽'], ['舉', '举'], ['麼', '么'], ['義', '义'], ['烏', '乌'], ['樂', '乐'], ['喬', '乔'], ['習', '习'],
  ['鄉', '乡'], ['書', '书'], ['買', '买'], ['亂', '乱'], ['爭', '争'], ['於', '于'], ['虧', '亏'], ['雲', '云'],
  ['亞', '亚'], ['產', '产'], ['親', '亲'], ['億', '亿'], ['僅', '仅'], ['從', '从'], ['優', '优'], ['會', '会'],
  ['傘', '伞'], ['偉', '伟'], ['傳', '传'], ['傷', '伤'], ['倫', '伦'], ['偽', '伪'], ['體', '体'], ['餘', '余'],
  ['俠', '侠'], ['侶', '侣'], ['偵', '侦'], ['側', '侧'], ['僑', '侨'], ['倆', '俩'], ['檢', '检'], ['擔', '担'],
  ['樣', '样'], ['傾', '倾'], ['儲', '储'], ['兒', '儿'], ['黨', '党'], ['蘭', '兰'], ['關', '关'], ['興', '兴'],
  ['養', '养'], ['獸', '兽'], ['內', '内'], ['岡', '冈'], ['冊', '册'], ['寫', '写'], ['軍', '军'], ['農', '农'],
  ['衝', '冲'], ['決', '决'], ['況', '况'], ['凍', '冻'], ['淨', '净'], ['淒', '凄'], ['涼', '凉'], ['淩', '凌'],
  ['減', '减'], ['凜', '凛'], ['幾', '几'], ['鳳', '凤'], ['憑', '凭'], ['凱', '凯'], ['擊', '击'], ['劃', '划'],
  ['劉', '刘'], ['則', '则'], ['剛', '刚'], ['創', '创'], ['刪', '删'], ['別', '别'], ['劍', '剑'], ['劇', '剧'],
  ['勸', '劝'], ['辦', '办'], ['務', '务'], ['動', '动'], ['勵', '励'], ['勁', '劲'], ['勞', '劳'], ['勢', '势'],
  ['區', '区'], ['醫', '医'], ['華', '华'], ['協', '协'], ['單', '单'], ['賣', '卖'], ['盧', '卢'], ['衛', '卫'],
  ['卻', '却'], ['廠', '厂'], ['廳', '厅'], ['曆', '历'], ['歷', '历'], ['厲', '厉'], ['壓', '压'], ['厭', '厌'],
  ['廈', '厦'], ['廚', '厨'], ['縣', '县'], ['參', '参'], ['雙', '双'], ['發', '发'], ['變', '变'], ['敘', '叙'],
  ['疊', '叠'], ['葉', '叶'], ['號', '号'], ['歎', '叹'], ['嘆', '叹'], ['後', '后'], ['嚇', '吓'], ['嗎', '吗'],
  ['聽', '听'], ['啟', '启'], ['吳', '吴'], ['噴', '喷'], ['嚐', '尝'], ['嚮', '向'], ['蘇', '苏'], ['國', '国'],
  ['圍', '围'], ['園', '园'], ['圓', '圆'], ['圖', '图'], ['團', '团'], ['場', '场'], ['壞', '坏'], ['塊', '块'],
  ['堅', '坚'], ['壇', '坛'], ['墜', '坠'], ['墮', '堕'], ['壘', '垒'], ['壯', '壮'], ['壺', '壶'], ['壽', '寿'],
  ['夠', '够'], ['夢', '梦'], ['夾', '夹'], ['奪', '夺'], ['奮', '奋'], ['獎', '奖'], ['奧', '奥'], ['妝', '妆'],
  ['婦', '妇'], ['媽', '妈'], ['嬌', '娇'], ['愛', '爱'], ['嬰', '婴'], ['孫', '孙'], ['學', '学'], ['寧', '宁'],
  ['寶', '宝'], ['實', '实'], ['寵', '宠'], ['審', '审'], ['憲', '宪'], ['寬', '宽'], ['賓', '宾'], ['對', '对'],
  ['尋', '寻'], ['導', '导'], ['將', '将'], ['爾', '尔'], ['塵', '尘'], ['盡', '尽'], ['層', '层'], ['屬', '属'],
  ['嶼', '屿'], ['歲', '岁'], ['島', '岛'], ['峽', '峡'], ['崗', '岗'], ['嶄', '崭'], ['嵐', '岚'], ['嶺', '岭'],
  ['嶽', '岳'], ['巒', '峦'], ['巔', '巅'], ['幣', '币'], ['帥', '帅'], ['師', '师'], ['帳', '帐'], ['帶', '带'],
  ['幀', '帧'], ['幫', '帮'], ['幹', '干'], ['並', '并'], ['廣', '广'], ['莊', '庄'], ['慶', '庆'], ['廬', '庐'],
  ['庫', '库'], ['應', '应'], ['廟', '庙'], ['龐', '庞'], ['廢', '废'], ['開', '开'], ['異', '异'], ['棄', '弃'],
  ['張', '张'], ['彌', '弥'], ['彎', '弯'], ['彈', '弹'], ['強', '强'], ['歸', '归'], ['當', '当'], ['錄', '录'],
  ['徹', '彻'], ['徑', '径'], ['禦', '御'], ['複', '复'], ['復', '复'], ['徵', '征'], ['懸', '悬'], ['態', '态'],
  ['慘', '惨'], ['慣', '惯'], ['慮', '虑'], ['憂', '忧'], ['憐', '怜'], ['憤', '愤'], ['憶', '忆'], ['懶', '懒'],
  ['懷', '怀'], ['懼', '惧'], ['戀', '恋'], ['戲', '戏'], ['戰', '战'], ['戶', '户'], ['拋', '抛'], ['換', '换'],
  ['據', '据'], ['擠', '挤'], ['擬', '拟'], ['擴', '扩'], ['擺', '摆'], ['擾', '扰'], ['攏', '拢'], ['攔', '拦'],
  ['攜', '携'], ['攝', '摄'], ['攤', '摊'], ['敗', '败'], ['敵', '敌'], ['數', '数'], ['斬', '斩'], ['斷', '断'],
  ['無', '无'], ['舊', '旧'], ['時', '时'], ['晝', '昼'], ['曠', '旷'], ['曉', '晓'], ['曖', '暧'], ['朧', '胧'],
  ['機', '机'], ['殺', '杀'], ['雜', '杂'], ['權', '权'], ['條', '条'], ['來', '来'], ['楊', '杨'], ['傑', '杰'],
  ['極', '极'], ['構', '构'], ['槍', '枪'], ['楓', '枫'], ['櫃', '柜'], ['檸', '柠'], ['歡', '欢'], ['櫻', '樱'],
  ['殘', '残'], ['毀', '毁'], ['畢', '毕'], ['氣', '气'], ['漢', '汉'], ['湯', '汤'], ['沒', '没'], ['沖', '冲'],
  ['湧', '涌'], ['淺', '浅'], ['測', '测'], ['濟', '济'], ['渾', '浑'], ['濃', '浓'], ['濤', '涛'], ['濱', '滨'],
  ['灘', '滩'], ['灑', '洒'], ['灣', '湾'], ['淚', '泪'], ['溫', '温'], ['濕', '湿'], ['災', '灾'], ['煉', '炼'],
  ['煙', '烟'], ['煩', '烦'], ['煥', '焕'], ['熒', '荧'], ['熱', '热'], ['熾', '炽'], ['燈', '灯'], ['燒', '烧'],
  ['營', '营'], ['燦', '灿'], ['燭', '烛'], ['燻', '熏'], ['燼', '烬'], ['爍', '烁'], ['爐', '炉'], ['爛', '烂'],
  ['爺', '爷'], ['牆', '墙'], ['牽', '牵'], ['犧', '牺'], ['狀', '状'], ['猶', '犹'], ['狹', '狭'], ['豬', '猪'],
  ['獵', '猎'], ['貓', '猫'], ['獻', '献'], ['獨', '独'], ['瑪', '玛'], ['環', '环'], ['現', '现'], ['瑤', '瑶'],
  ['瑩', '莹'], ['瓊', '琼'], ['瓏', '珑'], ['畫', '画'], ['癡', '痴'], ['盤', '盘'], ['盜', '盗'], ['監', '监'],
  ['睜', '睁'], ['瞞', '瞒'], ['瞭', '了'], ['矚', '瞩'], ['礦', '矿'], ['碼', '码'], ['磚', '砖'], ['確', '确'],
  ['礎', '础'], ['礙', '碍'], ['禮', '礼'], ['禱', '祷'], ['禍', '祸'], ['禪', '禅'], ['種', '种'], ['稱', '称'],
  ['積', '积'], ['穎', '颖'], ['穩', '稳'], ['窮', '穷'], ['窺', '窥'], ['競', '竞'], ['筆', '笔'], ['箏', '筝'],
  ['節', '节'], ['範', '范'], ['築', '筑'], ['簡', '简'], ['簫', '箫'], ['簽', '签'], ['簾', '帘'], ['籃', '篮'],
  ['籌', '筹'], ['籠', '笼'], ['籬', '篱'], ['蘿', '萝'], ['類', '类'], ['糧', '粮'], ['係', '系'], ['紀', '纪'],
  ['約', '约'], ['紅', '红'], ['紋', '纹'], ['納', '纳'], ['紐', '纽'], ['純', '纯'], ['紗', '纱'], ['紙', '纸'],
  ['級', '级'], ['紛', '纷'], ['緊', '紧'], ['細', '细'], ['終', '终'], ['組', '组'], ['結', '结'], ['絕', '绝'],
  ['絡', '络'], ['絢', '绚'], ['給', '给'], ['絨', '绒'], ['統', '统'], ['絹', '绢'], ['綁', '绑'], ['經', '经'],
  ['綜', '综'], ['綠', '绿'], ['綢', '绸'], ['線', '线'], ['維', '维'], ['綱', '纲'], ['網', '网'], ['綺', '绮'],
  ['綻', '绽'], ['綾', '绫'], ['綿', '绵'], ['緋', '绯'], ['緒', '绪'], ['緣', '缘'], ['編', '编'], ['緩', '缓'],
  ['緬', '缅'], ['練', '练'], ['緻', '致'], ['織', '织'], ['繞', '绕'], ['繡', '绣'], ['繩', '绳'], ['繪', '绘'],
  ['繫', '系'], ['譯', '译'], ['繼', '继'], ['繽', '缤'], ['續', '续'], ['纏', '缠'], ['纖', '纤'], ['羅', '罗'],
  ['聖', '圣'], ['聞', '闻'], ['聯', '联'], ['聰', '聪'], ['聲', '声'], ['職', '职'], ['肅', '肃'], ['脈', '脉'],
  ['脫', '脱'], ['腦', '脑'], ['腳', '脚'], ['臉', '脸'], ['臺', '台'], ['艙', '舱'], ['艦', '舰'], ['艱', '艰'],
  ['豔', '艳'], ['蕩', '荡'], ['榮', '荣'], ['藥', '药'], ['萊', '莱'], ['蓮', '莲'], ['獲', '获'], ['鶯', '莺'],
  ['藍', '蓝'], ['藝', '艺'], ['蘋', '苹'], ['處', '处'], ['虛', '虚'], ['蟲', '虫'], ['雖', '虽'], ['補', '补'],
  ['裝', '装'], ['裡', '里'], ['裏', '里'], ['製', '制'], ['襲', '袭'], ['見', '见'], ['規', '规'], ['視', '视'],
  ['覽', '览'], ['覺', '觉'], ['觀', '观'], ['觸', '触'], ['訂', '订'], ['計', '计'], ['訊', '讯'], ['討', '讨'],
  ['訓', '训'], ['記', '记'], ['訝', '讶'], ['訪', '访'], ['設', '设'], ['許', '许'], ['訴', '诉'], ['註', '注'],
  ['証', '证'], ['評', '评'], ['詞', '词'], ['詩', '诗'], ['話', '话'], ['該', '该'], ['詳', '详'], ['誇', '夸'],
  ['誌', '志'], ['認', '认'], ['誕', '诞'], ['誘', '诱'], ['語', '语'], ['誠', '诚'], ['誤', '误'], ['說', '说'],
  ['誰', '谁'], ['課', '课'], ['誼', '谊'], ['調', '调'], ['談', '谈'], ['請', '请'], ['諒', '谅'], ['論', '论'],
  ['諸', '诸'], ['諾', '诺'], ['謀', '谋'], ['謎', '谜'], ['謙', '谦'], ['講', '讲'], ['謝', '谢'], ['謠', '谣'],
  ['謹', '谨'], ['證', '证'], ['識', '识'], ['譚', '谭'], ['譜', '谱'], ['議', '议'], ['護', '护'], ['譽', '誉'],
  ['讀', '读'], ['讓', '让'], ['讚', '赞'], ['貝', '贝'], ['負', '负'], ['財', '财'], ['貢', '贡'], ['貧', '贫'],
  ['貨', '货'], ['貪', '贪'], ['貫', '贯'], ['責', '责'], ['貴', '贵'], ['費', '费'], ['貼', '贴'], ['貿', '贸'],
  ['賀', '贺'], ['資', '资'], ['賊', '贼'], ['賓', '宾'], ['賜', '赐'], ['賞', '赏'], ['賢', '贤'], ['質', '质'],
  ['賽', '赛'], ['贊', '赞'], ['贈', '赠'], ['贏', '赢'], ['趙', '赵'], ['趕', '赶'], ['趨', '趋'], ['跡', '迹'],
  ['蹤', '踪'], ['躍', '跃'], ['軀', '躯'], ['車', '车'], ['軌', '轨'], ['軒', '轩'], ['軟', '软'], ['輕', '轻'],
  ['較', '较'], ['載', '载'], ['輔', '辅'], ['輛', '辆'], ['輝', '辉'], ['輩', '辈'], ['輪', '轮'], ['輯', '辑'],
  ['輸', '输'], ['轉', '转'], ['轟', '轰'], ['辭', '辞'], ['這', '这'], ['進', '进'], ['遠', '远'], ['違', '违'],
  ['連', '连'], ['遲', '迟'], ['適', '适'], ['選', '选'], ['遞', '递'], ['還', '还'], ['邊', '边'], ['邏', '逻'],
  ['鄭', '郑'], ['鄰', '邻'], ['鬱', '郁'], ['釋', '释'], ['針', '针'], ['釣', '钓'], ['鈴', '铃'], ['銀', '银'],
  ['銅', '铜'], ['銘', '铭'], ['銳', '锐'], ['鋒', '锋'], ['鋼', '钢'], ['錐', '锥'], ['錢', '钱'], ['錦', '锦'],
  ['錯', '错'], ['錶', '表'], ['鍵', '键'], ['鍾', '钟'], ['鎖', '锁'], ['鎮', '镇'], ['鏈', '链'], ['鏡', '镜'],
  ['鐘', '钟'], ['鐵', '铁'], ['鑒', '鉴'], ['鑑', '鉴'], ['鑰', '钥'], ['長', '长'], ['門', '门'], ['閃', '闪'],
  ['閉', '闭'], ['閑', '闲'], ['閒', '闲'], ['間', '间'], ['悶', '闷'], ['鬧', '闹'], ['閣', '阁'], ['閱', '阅'],
  ['闊', '阔'], ['闇', '暗'], ['闖', '闯'], ['陣', '阵'], ['陰', '阴'], ['陳', '陈'], ['陸', '陆'], ['陽', '阳'],
  ['隊', '队'], ['階', '阶'], ['隕', '陨'], ['際', '际'], ['隨', '随'], ['險', '险'], ['隱', '隐'], ['隻', '只'],
  ['雞', '鸡'], ['離', '离'], ['難', '难'], ['電', '电'], ['霧', '雾'], ['靈', '灵'], ['靜', '静'], ['韓', '韩'],
  ['韻', '韵'], ['響', '响'], ['頁', '页'], ['頂', '顶'], ['項', '项'], ['順', '顺'], ['須', '须'], ['顧', '顾'],
  ['頓', '顿'], ['預', '预'], ['領', '领'], ['頻', '频'], ['題', '题'], ['額', '额'], ['顏', '颜'], ['願', '愿'],
  ['顫', '颤'], ['顯', '显'], ['風', '风'], ['飄', '飘'], ['飛', '飞'], ['飯', '饭'], ['飲', '饮'], ['飾', '饰'],
  ['館', '馆'], ['馬', '马'], ['馳', '驰'], ['駐', '驻'], ['駕', '驾'], ['駛', '驶'], ['騎', '骑'], ['騰', '腾'],
  ['驅', '驱'], ['驕', '骄'], ['驗', '验'], ['驚', '惊'], ['髮', '发'], ['鬆', '松'], ['鬥', '斗'], ['魚', '鱼'],
  ['魯', '鲁'], ['鮮', '鲜'], ['鯉', '鲤'], ['鯨', '鲸'], ['鳥', '鸟'], ['鳴', '鸣'], ['鷗', '鸥'], ['鴉', '鸦'],
  ['鴻', '鸿'], ['鴿', '鸽'], ['鵝', '鹅'], ['鶴', '鹤'], ['鷹', '鹰'], ['麥', '麦'], ['麵', '面'], ['黃', '黄'],
  ['點', '点'], ['齊', '齐'], ['齋', '斋'], ['齒', '齿'], ['齡', '龄'], ['龍', '龙'], ['龜', '龟'],
  // Japanese Shinjitai / variant kanji
  ['気', '气'], ['楽', '乐'], ['覚', '觉'], ['聴', '听'], ['駅', '站'], ['実', '实'], ['読', '读'], ['売', '卖'],
  ['絵', '绘'], ['続', '续'], ['変', '变'], ['伝', '传'], ['転', '转'], ['広', '广'], ['応', '应'], ['択', '择'],
  ['訳', '译'], ['沢', '泽'], ['釈', '释'], ['黒', '黑'], ['歩', '步'], ['歳', '岁'], ['県', '县'], ['剣', '剑'],
  ['険', '险'], ['検', '检'], ['験', '验'], ['厳', '严'], ['単', '单'], ['戦', '战'], ['団', '团'], ['図', '图'],
  ['対', '对'], ['当', '当'], ['観', '观'], ['勧', '劝'], ['歓', '欢'], ['権', '权'], ['経', '经'], ['軽', '轻'],
  ['継', '继'], ['涙', '泪'], ['両', '两'], ['満', '满'], ['薬', '药'], ['頼', '赖'], ['礼', '礼'], ['恋', '恋'],
  ['労', '劳'], ['録', '录'], ['鉄', '铁'], ['鉱', '矿'], ['鋭', '锐'], ['竜', '龙'], ['亀', '龟'], ['桜', '樱'],
  ['禰', '祢'], ['竈', '灶'], ['滅', '灭'],
];

const TRAD_TO_SIMP = new Map<string, string>();
for (const [trad, simp] of TRAD_PAIRS) {
  if (trad !== simp) TRAD_TO_SIMP.set(trad, simp);
}

// Strictly monotonic ICU zh-CN-u-co-pinyin syllable table (~397 Mandarin syllables)
// Enables O(log N) exact full-Pinyin lookup for all 20,900+ CJK ideographs with zero external dictionary!
const PINYIN_SYLLABLES: ReadonlyArray<readonly [string, string]> = [
  ['a', '吖'], ['ai', '哀'], ['an', '安'], ['ang', '肮'], ['ao', '凹'],
  ['ba', '八'], ['bai', '掰'], ['ban', '班'], ['bang', '邦'], ['bao', '包'], ['bei', '杯'], ['ben', '奔'], ['beng', '崩'], ['bi', '逼'], ['bian', '边'], ['biao', '标'], ['bie', '憋'], ['bin', '宾'], ['bing', '冰'], ['bo', '拨'], ['bu', '逋'],
  ['ca', '嚓'], ['cai', '猜'], ['can', '餐'], ['cang', '仓'], ['cao', '操'], ['ce', '册'], ['cen', '岑'], ['ceng', '层'], ['cha', '叉'], ['chai', '拆'], ['chan', '搀'], ['chang', '昌'], ['chao', '抄'], ['che', '车'], ['chen', '尘'], ['cheng', '撑'], ['chi', '吃'], ['chong', '充'], ['chou', '抽'], ['chu', '出'], ['chua', '歘'], ['chuai', '揣'], ['chuan', '川'], ['chuang', '窗'], ['chui', '吹'], ['chun', '春'], ['chuo', '戳'], ['ci', '疵'], ['cong', '匆'], ['cou', '凑'], ['cu', '粗'], ['cuan', '汆'], ['cui', '崔'], ['cun', '村'], ['cuo', '搓'],
  ['da', '哒'], ['dai', '呆'], ['dan', '丹'], ['dang', '当'], ['dao', '刀'], ['de', '德'], ['den', '扽'], ['deng', '登'], ['di', '低'], ['dia', '嗲'], ['dian', '颠'], ['diao', '刁'], ['die', '爹'], ['ding', '丁'], ['diu', '丢'], ['dong', '东'], ['dou', '兜'], ['du', '督'], ['duan', '端'], ['dui', '堆'], ['dun', '吨'], ['duo', '多'],
  ['e', '妸'], ['en', '恩'], ['eng', '鞥'], ['er', '儿'],
  ['fa', '发'], ['fan', '帆'], ['fang', '方'], ['fei', '飞'], ['fen', '分'], ['feng', '风'], ['fou', '缶'], ['fu', '夫'],
  ['ga', '旮'], ['gai', '该'], ['gan', '干'], ['gang', '刚'], ['gao', '高'], ['ge', '哥'], ['gei', '给'], ['gen', '根'], ['geng', '更'], ['gong', '工'], ['gou', '勾'], ['gu', '姑'], ['gua', '瓜'], ['guai', '乖'], ['guan', '关'], ['guang', '光'], ['gui', '归'], ['gun', '滚'], ['guo', '锅'],
  ['ha', '哈'], ['hai', '嗨'], ['han', '酣'], ['hang', '夯'], ['hao', '蒿'], ['he', '喝'], ['hei', '黑'], ['hen', '痕'], ['heng', '亨'], ['hong', '轰'], ['hou', '侯'], ['hu', '呼'], ['hua', '花'], ['huai', '怀'], ['huan', '欢'], ['huang', '荒'], ['hui', '灰'], ['hun', '昏'], ['huo', '豁'],
  ['ji', '丌'], ['jia', '家'], ['jian', '尖'], ['jiang', '江'], ['jiao', '交'], ['jie', '阶'], ['jin', '巾'], ['jing', '京'], ['jiong', '窘'], ['jiu', '纠'], ['ju', '居'], ['juan', '捐'], ['jue', '撅'], ['jun', '军'],
  ['ka', '咔'], ['kai', '开'], ['kan', '刊'], ['kang', '康'], ['kao', '尻'], ['ke', '科'], ['ken', '肯'], ['keng', '坑'], ['kong', '空'], ['kou', '抠'], ['ku', '枯'], ['kua', '夸'], ['kuai', '块'], ['kuan', '宽'], ['kuang', '筐'], ['kui', '亏'], ['kun', '昆'], ['kuo', '扩'],
  ['la', '垃'], ['lai', '来'], ['lan', '兰'], ['lang', '郎'], ['lao', '捞'], ['le', '勒'], ['lei', '雷'], ['leng', '棱'], ['li', '哩'], ['lia', '俩'], ['lian', '连'], ['liang', '良'], ['liao', '撩'], ['lie', '列'], ['lin', '林'], ['ling', '凌'], ['liu', '溜'], ['long', '龙'], ['lou', '楼'], ['lu', '噜'], ['lv', '驴'], ['luan', '乱'], ['lue', '略'], ['lun', '抡'], ['luo', '罗'],
  ['ma', '妈'], ['mai', '埋'], ['man', '蛮'], ['mang', '忙'], ['mao', '猫'], ['me', '么'], ['mei', '枚'], ['men', '闷'], ['meng', '蒙'], ['mi', '咪'], ['mian', '棉'], ['miao', '喵'], ['mie', '咩'], ['min', '民'], ['ming', '名'], ['miu', '谬'], ['mo', '摸'], ['mou', '谋'], ['mu', '母'],
  ['na', '拿'], ['nai', '乃'], ['nan', '男'], ['nang', '囊'], ['nao', '挠'], ['ne', '呢'], ['nei', '内'], ['nen', '嫩'], ['neng', '能'], ['ni', '妮'], ['nian', '年'], ['niang', '娘'], ['niao', '鸟'], ['nie', '捏'], ['nin', '您'], ['ning', '宁'], ['niu', '妞'], ['nong', '农'], ['nou', '耨'], ['nu', '奴'], ['nv', '女'], ['nuan', '暖'], ['nue', '虐'], ['nuo', '挪'],
  ['o', '噢'], ['ou', '欧'],
  ['pa', '趴'], ['pai', '拍'], ['pan', '潘'], ['pang', '乓'], ['pao', '抛'], ['pei', '呸'], ['pen', '喷'], ['peng', '烹'], ['pi', '批'], ['pian', '偏'], ['piao', '飘'], ['pie', '撇'], ['pin', '拼'], ['ping', '乒'], ['po', '坡'], ['pou', '剖'], ['pu', '扑'],
  ['qi', '七'], ['qia', '掐'], ['qian', '千'], ['qiang', '枪'], ['qiao', '敲'], ['qie', '切'], ['qin', '亲'], ['qing', '青'], ['qiong', '穹'], ['qiu', '秋'], ['qu', '区'], ['quan', '圈'], ['que', '缺'], ['qun', '群'],
  ['ran', '然'], ['rang', '嚷'], ['rao', '饶'], ['re', '惹'], ['ren', '人'], ['reng', '扔'], ['ri', '日'], ['rong', '容'], ['rou', '柔'], ['ru', '如'], ['ruan', '软'], ['rui', '蕊'], ['run', '润'], ['ruo', '若'],
  ['sa', '仨'], ['sai', '腮'], ['san', '三'], ['sang', '桑'], ['sao', '骚'], ['se', '色'], ['sen', '森'], ['seng', '僧'], ['sha', '沙'], ['shai', '筛'], ['shan', '山'], ['shang', '商'], ['shao', '烧'], ['she', '奢'], ['shei', '谁'], ['shen', '申'], ['sheng', '升'], ['shi', '尸'], ['shou', '收'], ['shu', '书'], ['shua', '刷'], ['shuai', '衰'], ['shuan', '栓'], ['shuang', '双'], ['shui', '水'], ['shun', '顺'], ['shuo', '说'], ['si', '丝'], ['song', '松'], ['sou', '搜'], ['su', '苏'], ['suan', '酸'], ['sui', '虽'], ['sun', '孙'], ['suo', '缩'],
  ['ta', '他'], ['tai', '胎'], ['tan', '坍'], ['tang', '汤'], ['tao', '涛'], ['te', '特'], ['teng', '疼'], ['ti', '梯'], ['tian', '天'], ['tiao', '挑'], ['tie', '贴'], ['ting', '厅'], ['tong', '通'], ['tou', '偷'], ['tu', '突'], ['tuan', '湍'], ['tui', '推'], ['tun', '吞'], ['tuo', '托'],
  ['wa', '屲'], ['wai', '歪'], ['wan', '弯'], ['wang', '汪'], ['wei', '危'], ['wen', '温'], ['weng', '翁'], ['wo', '窝'], ['wu', '乌'],
  ['xi', '夕'], ['xia', '虾'], ['xian', '仙'], ['xiang', '乡'], ['xiao', '消'], ['xie', '些'], ['xin', '心'], ['xing', '星'], ['xiong', '凶'], ['xiu', '休'], ['xu', '虚'], ['xuan', '宣'], ['xue', '靴'], ['xun', '勋'],
  ['ya', '丫'], ['yan', '烟'], ['yang', '央'], ['yao', '妖'], ['ye', '耶'], ['yi', '一'], ['yin', '音'], ['ying', '英'], ['yo', '哟'], ['yong', '拥'], ['you', '优'], ['yu', '淤'], ['yuan', '冤'], ['yue', '约'], ['yun', '晕'],
  ['za', '匝'], ['zai', '灾'], ['zan', '簪'], ['zang', '脏'], ['zao', '遭'], ['ze', '则'], ['zei', '贼'], ['zen', '怎'], ['zeng', '增'], ['zha', '渣'], ['zhai', '斋'], ['zhan', '占'], ['zhang', '张'], ['zhao', '招'], ['zhe', '遮'], ['zhen', '真'], ['zheng', '争'], ['zhi', '之'], ['zhong', '中'], ['zhou', '舟'], ['zhu', '朱'], ['zhua', '抓'], ['zhuai', '拽'], ['zhuan', '专'], ['zhuang', '装'], ['zhui', '追'], ['zhun', '准'], ['zhuo', '桌'], ['zi', '资'], ['zong', '宗'], ['zou', '邹'], ['zu', '租'], ['zuan', '钻'], ['zui', '嘴'], ['zun', '尊'], ['zuo', '作'],
];

// High-frequency polyphone alternates (e.g. 音乐 yinyue/yinle, 长发 changfa/zhangfa, 佛教 fojiao)
const POLYPHONE_PRIMARY_OR_ALT: Record<string, string> = {
  '佛': 'fo',
  '乐': 'yue',
  '长': 'chang',
  '重': 'zhong',
  '行': 'xing',
  '都': 'du',
  '模': 'mo',
  '弹': 'dan',
  '朝': 'chao',
  '血': 'xue',
  '角': 'jue',
  '调': 'diao',
  '秘': 'mi',
  '落': 'luo',
  '恶': 'e',
  '参': 'can',
  '觉': 'jue',
  '露': 'lu',
  '奇': 'qi',
  '曾': 'ceng',
  '单': 'dan',
  '藏': 'cang',
  '校': 'xiao',
  '卡': 'ka',
  '解': 'jie',
};

const PINYIN_COLLATOR =
  typeof Intl !== 'undefined' ? new Intl.Collator('zh-CN-u-co-pinyin') : null;
const PINYIN_SYLLABLE_CACHE = new Map<string, string>();

// Japanese Hiragana (already folded from Katakana) -> Hepburn Romaji
const KANA_DIGRAPHS: Record<string, string> = {
  'きゃ': 'kya', 'きゅ': 'kyu', 'きょ': 'kyo',
  'しゃ': 'sha', 'しゅ': 'shu', 'しょ': 'sho',
  'ちゃ': 'cha', 'ちゅ': 'chu', 'ちょ': 'cho',
  'にゃ': 'nya', 'にゅ': 'nyu', 'にょ': 'nyo',
  'ひゃ': 'hya', 'ひゅ': 'hyu', 'ひょ': 'hyo',
  'みゃ': 'mya', 'みゅ': 'myu', 'みょ': 'myo',
  'りゃ': 'rya', 'りゅ': 'ryu', 'りょ': 'ryo',
  'ぎゃ': 'gya', 'ぎゅ': 'gyu', 'ぎょ': 'gyo',
  'じゃ': 'ja', 'じゅ': 'ju', 'じょ': 'jo',
  'びゃ': 'bya', 'びゅ': 'byu', 'びょ': 'byo',
  'ぴゃ': 'pya', 'ぴゅ': 'pyu', 'ぴょ': 'pyo',
  'ふぁ': 'fa', 'ふぃ': 'fi', 'ふぇ': 'fe', 'ふぉ': 'fo',
  'てぃ': 'ti', 'でぃ': 'di', 'うぃ': 'wi', 'うぇ': 'we', 'うぉ': 'wo',
  'ゔぁ': 'va', 'ゔぃ': 'vi', 'ゔぇ': 've', 'ゔぉ': 'vo',
};

const KANA_MONOGRAPHS: Record<string, string> = {
  'あ': 'a', 'い': 'i', 'う': 'u', 'え': 'e', 'お': 'o',
  'か': 'ka', 'き': 'ki', 'く': 'ku', 'け': 'ke', 'こ': 'ko',
  'さ': 'sa', 'し': 'shi', 'す': 'su', 'せ': 'se', 'そ': 'so',
  'た': 'ta', 'ち': 'chi', 'つ': 'tsu', 'て': 'te', 'と': 'to',
  'な': 'na', 'に': 'ni', 'ぬ': 'nu', 'ね': 'ne', 'の': 'no',
  'は': 'ha', 'ひ': 'hi', 'ふ': 'fu', 'へ': 'he', 'ほ': 'ho',
  'ま': 'ma', 'み': 'mi', 'む': 'mu', 'め': 'me', 'も': 'mo',
  'や': 'ya', 'ゆ': 'yu', 'よ': 'yo',
  'ら': 'ra', 'り': 'ri', 'る': 'ru', 'れ': 're', 'ろ': 'ro',
  'わ': 'wa', 'を': 'wo', 'ん': 'n',
  'が': 'ga', 'ぎ': 'gi', 'ぐ': 'gu', 'げ': 'ge', 'ご': 'go',
  'ざ': 'za', 'じ': 'ji', 'ず': 'zu', 'ぜ': 'ze', 'ぞ': 'zo',
  'だ': 'da', 'ぢ': 'ji', 'づ': 'zu', 'で': 'de', 'ど': 'do',
  'ば': 'ba', 'び': 'bi', 'ぶ': 'bu', 'べ': 'be', 'ぼ': 'bo',
  'ぱ': 'pa', 'ぴ': 'pi', 'ぷ': 'pu', 'ぺ': 'pe', 'ぽ': 'po',
  'ぁ': 'a', 'ぃ': 'i', 'ぅ': 'u', 'ぇ': 'e', 'ぉ': 'o',
  'ゃ': 'ya', 'ゅ': 'yu', 'ょ': 'yo', 'ゔ': 'v',
};

// Korean Hangul Jamo tables (mathematical decomposition of U+AC00..U+D7A3)
const KO_CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const KO_JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const KO_JONG = [
  '', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ',
  'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
];
const KO_CHO_ROM = [
  'g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h',
];
const KO_JUNG_ROM = [
  'a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo',
  'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i',
];
const KO_JONG_ROM = [
  '', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l',
  'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't',
];

// Russian Cyrillic -> Latin transliteration (supports both standard & intuitive typing)
const CYRILLIC_TO_LATIN: Record<string, string> = {
  'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'e',
  'ж': 'zh', 'з': 'z', 'и': 'i', 'й': 'y', 'к': 'k', 'л': 'l', 'м': 'm',
  'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u',
  'ф': 'f', 'х': 'kh', 'ц': 'ts', 'ч': 'ch', 'ш': 'sh', 'щ': 'shch',
  'ъ': '', 'ы': 'y', 'ь': '', 'э': 'e', 'ю': 'yu', 'я': 'ya',
};

// Generic default Workshop / media filenames excluded from filename fallback matching
const GENERIC_FILENAMES = new Set([
  'preview', 'thumbnail', 'thumb', 'icon', 'video', 'scene',
  'wallpaper', 'project', 'cover', 'bg', 'background', 'index', 'main',
]);

function isCjkIdeograph(code: number): boolean {
  return (code >= 0x4e00 && code <= 0x9fff) || (code >= 0x3400 && code <= 0x4dbf);
}

function isHangulSyllable(code: number): boolean {
  return code >= 0xac00 && code <= 0xd7a3;
}

function isHangulCompatJamo(code: number): boolean {
  return code >= 0x3131 && code <= 0x3163;
}

function isHiragana(code: number): boolean {
  return code >= 0x3041 && code <= 0x309f;
}

function isCyrillic(code: number): boolean {
  return code >= 0x0400 && code <= 0x04ff;
}

export function getChinesePinyin(ch: string): string {
  if (!PINYIN_COLLATOR || ch.length === 0) return '';
  const code = ch.charCodeAt(0);
  if (!isCjkIdeograph(code)) return '';
  const cached = PINYIN_SYLLABLE_CACHE.get(ch);
  if (cached !== undefined) return cached;

  let lo = 0;
  let hi = PINYIN_SYLLABLES.length - 1;
  let found = '';
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (PINYIN_COLLATOR.compare(ch, PINYIN_SYLLABLES[mid][1]) >= 0) {
      found = PINYIN_SYLLABLES[mid][0];
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  PINYIN_SYLLABLE_CACHE.set(ch, found);
  return found;
}

/**
 * Normalizes text across all 7 languages:
 * - NFKC full-width -> half-width, lowercase
 * - Latin diacritics & ñ folded (á/é/í/ó/ú/ü/ñ -> a/e/i/o/u/u/n)
 * - Russian ё -> е
 * - Japanese Katakana -> Hiragana (and strips prolonged sound mark ー in compact form)
 * - Traditional Chinese & Japanese Shinjitai -> Simplified Chinese
 */
export function normalizeSearchText(raw: string): string {
  if (!raw) return '';
  let s = raw.normalize('NFKC').toLowerCase();
  // Fold Russian ё -> е before NFD (NFD splits й into и + breve, which we must preserve for й!)
  s = s.replace(/ё/g, 'е');
  // Strip Latin combining accents ONLY (avoid stripping Cyrillic/Japanese dakuten marks!)
  s = s.replace(/([a-z\u00c0-\u024f])/g, (ch) =>
    ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  );

  let out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const code = ch.charCodeAt(0);
    // NFKC folds Hangul Compatibility Jamo (ㄱ..ㅎ) to Leading Jamo (U+1100..U+1112); restore to KO_CHO
    if (code >= 0x1100 && code <= 0x1112) {
      out += KO_CHO[code - 0x1100];
      continue;
    }
    // Katakana (ァ..ヶ) -> Hiragana (ぁ..ゖ)
    if (code >= 0x30a1 && code <= 0x30f6) {
      out += String.fromCharCode(code - 0x60);
      continue;
    }
    const simp = TRAD_TO_SIMP.get(ch);
    out += simp ?? ch;
  }
  return out;
}

/**
 * Decomposes Hangul syllables into Jamo & Choseong initials:
 * - "사랑" -> jamo: "ㅅㅏㄹㅏㅇ", cho: "ㅅㄹ", rom: "sarang"
 */
function analyzeHangul(normalized: string): { jamo: string; cho: string; rom: string } {
  let jamo = '';
  let cho = '';
  let rom = '';
  let hasKo = false;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    const code = ch.charCodeAt(0);
    if (isHangulSyllable(code)) {
      hasKo = true;
      const idx = code - 0xac00;
      const cIdx = Math.floor(idx / 588);
      const jIdx = Math.floor((idx % 588) / 28);
      const tIdx = idx % 28;
      jamo += KO_CHO[cIdx] + KO_JUNG[jIdx] + KO_JONG[tIdx];
      cho += KO_CHO[cIdx];
      rom += KO_CHO_ROM[cIdx] + KO_JUNG_ROM[jIdx] + KO_JONG_ROM[tIdx];
    } else if (isHangulCompatJamo(code)) {
      hasKo = true;
      jamo += ch;
      if (KO_CHO.includes(ch)) cho += ch;
    } else if (code >= 97 && code <= 122) {
      rom += ch;
    } else if (ch === ' ') {
      jamo += ' ';
      rom += ' ';
    }
  }

  return hasKo ? { jamo, cho, rom: rom.trim() } : { jamo: '', cho: '', rom: '' };
}

/**
 * Converts Japanese Hiragana (already folded from Katakana) into Hepburn Romaji.
 */
function kanaToRomaji(normalized: string): string {
  let out = '';
  let hasKana = false;
  let geminate = false;
  const len = normalized.length;

  for (let i = 0; i < len; i++) {
    const ch = normalized[i];
    const code = ch.charCodeAt(0);
    if (ch === 'ー') {
      continue;
    }
    if (ch === 'っ') {
      hasKana = true;
      geminate = true;
      continue;
    }
    if (isHiragana(code)) {
      hasKana = true;
      let rom = '';
      if (i + 1 < len) {
        const pair = ch + normalized[i + 1];
        if (KANA_DIGRAPHS[pair]) {
          rom = KANA_DIGRAPHS[pair];
          i++;
        }
      }
      if (!rom) {
        rom = KANA_MONOGRAPHS[ch] || '';
      }
      if (geminate && rom.length > 0) {
        out += rom[0];
        geminate = false;
      }
      out += rom;
    } else {
      geminate = false;
      if ((code >= 97 && code <= 122) || (code >= 48 && code <= 57)) {
        out += ch;
      } else if (out.length > 0 && out[out.length - 1] !== ' ') {
        out += ' ';
      }
    }
  }

  return hasKana ? out.trim() : '';
}

/**
 * Transliterates Russian Cyrillic text into Latin characters for cross-script fuzzy search.
 */
function cyrillicToLatin(normalized: string): string {
  let out = '';
  let hasRu = false;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    const code = ch.charCodeAt(0);
    if (isCyrillic(code)) {
      hasRu = true;
      out += CYRILLIC_TO_LATIN[ch] ?? '';
    } else if ((code >= 97 && code <= 122) || (code >= 48 && code <= 57)) {
      out += ch;
    } else if (out.length > 0 && out[out.length - 1] !== ' ') {
      out += ' ';
    }
  }
  return hasRu ? out.trim() : '';
}

/**
 * Builds full Pinyin + polyphone-alt Pinyin + mixed CJK/English initials for a normalized string.
 */
function buildPinyinAndInitials(normalized: string): {
  fullPinyin: string;
  altPinyin: string;
  initials: string;
  altInitials: string;
} {
  let full = '';
  let alt = '';
  let init = '';
  let altInit = '';
  let hasAlt = false;
  let inLatinWord = false;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    const code = ch.charCodeAt(0);
    if (isCjkIdeograph(code)) {
      inLatinWord = false;
      const py = getChinesePinyin(ch);
      const poly = POLYPHONE_PRIMARY_OR_ALT[ch];
      if (py) {
        full += py;
        init += py[0];
        if (poly && poly !== py) {
          hasAlt = true;
          alt += poly;
          altInit += poly[0];
        } else {
          alt += py;
          altInit += py[0];
        }
      }
    } else if (code >= 97 && code <= 122) {
      full += ch;
      alt += ch;
      if (!inLatinWord) {
        init += ch;
        altInit += ch;
        inLatinWord = true;
      }
    } else if (code >= 48 && code <= 57) {
      full += ch;
      alt += ch;
      inLatinWord = true;
    } else {
      inLatinWord = false;
      if (full.length > 0 && full[full.length - 1] !== ' ') {
        full += ' ';
        alt += ' ';
      }
    }
  }

  return {
    fullPinyin: full.trim(),
    altPinyin: hasAlt ? alt.trim() : '',
    initials: init,
    altInitials: hasAlt ? altInit : '',
  };
}

function splitWords(normalized: string): string[] {
  return normalized.match(/[a-z0-9]+|[\u3040-\u309f]+|[\uac00-\ud7af]+|[\u0400-\u04ff]+/g) || [];
}

function isWordBoundary(text: string, idx: number): boolean {
  if (idx <= 0) return true;
  const prev = text[idx - 1];
  return !/[a-z0-9\u0400-\u04ff]/.test(prev);
}

/**
 * Compact ordered subsequence scorer (e.g. "绘衣" in "上杉绘梨衣", "wgr" in "waguri").
 * Finds the tightest cluster and rejects scattered false positives on long titles.
 */
function scoreSubsequence(query: string, target: string): number {
  const qLen = query.length;
  const tLen = target.length;
  if (qLen < 2 || qLen > tLen) return 0;

  const isAlphaNumQuery = /^[a-z0-9\u0400-\u04ff]+$/.test(query);
  const maxSpan = isAlphaNumQuery
    ? Math.max(qLen * 3 + 2, qLen + 6)
    : Math.max(qLen * 3 + 1, qLen + 5);

  let bestScore = 0;
  let searchFrom = 0;

  while (searchFrom <= tLen - qLen) {
    const firstIdx = target.indexOf(query[0], searchFrom);
    if (firstIdx === -1) break;
    searchFrom = firstIdx + 1;

    if (isAlphaNumQuery && qLen <= 3 && !isWordBoundary(target, firstIdx)) {
      continue;
    }

    let qi = 1;
    let prevIdx = firstIdx;
    let consecutive = 0;
    let boundaryHits = isWordBoundary(target, firstIdx) ? 1 : 0;
    let lastIdx = firstIdx;

    for (let ti = firstIdx + 1; ti < tLen && qi < qLen; ti++) {
      if (ti - firstIdx >= maxSpan) break;
      if (target[ti] === query[qi]) {
        if (ti === prevIdx + 1) consecutive++;
        if (isWordBoundary(target, ti)) boundaryHits++;
        prevIdx = ti;
        lastIdx = ti;
        qi++;
      }
    }

    if (qi === qLen) {
      const span = lastIdx - firstIdx + 1;
      const density = qLen / span;
      if (isAlphaNumQuery && density < 0.34 && boundaryHits < qLen) continue;
      const candidate =
        36 +
        density * 22 +
        Math.min(8, consecutive * 2.5) +
        Math.min(6, boundaryHits * 2) -
        Math.min(6, firstIdx * 0.15);
      if (candidate > bestScore) bestScore = candidate;
    }
  }

  return bestScore;
}

/**
 * Bounded Damerau-Levenshtein distance (adjacent transpositions like "sakrua" <-> "sakura" cost 1).
 */
function damerauLevenshtein(a: string, b: string, maxDist: number): number {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (la === 0) return lb;
  if (lb === 0) return la;

  const dp: number[][] = Array.from({ length: la + 1 }, () => new Array<number>(lb + 1).fill(0));
  for (let i = 0; i <= la; i++) dp[i][0] = i;
  for (let j = 0; j <= lb; j++) dp[0][j] = j;

  for (let i = 1; i <= la; i++) {
    let rowMin = maxDist + 1;
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
  }

  return dp[la][lb];
}

function scoreTypoAgainstWords(token: string, words: string[]): number {
  const len = token.length;
  // Support typo tolerance for Latin, Cyrillic, and Japanese Hiragana words >= 4 chars
  if (!/^[a-z0-9\u0400-\u04ff\u3040-\u309f]+$/.test(token) || len < 4) return 0;

  const maxDist = len >= 7 ? 2 : 1;
  let best = 0;

  for (const w of words) {
    if (w.length < 3) continue;
    const dFull = damerauLevenshtein(token, w, maxDist);
    if (dFull <= maxDist) {
      const score = 60 - dFull * 12;
      if (score > best) best = score;
      continue;
    }
    if (w.length > len + 1) {
      const prefix = w.slice(0, len);
      const dPre = damerauLevenshtein(token, prefix, 1);
      if (dPre <= 1) {
        const score = 50 - dPre * 10;
        if (score > best) best = score;
      }
    }
  }

  return best;
}

function scoreTokenAgainstField(
  token: string,
  field: string,
  words: string[],
  compactField: string
): number {
  if (!field) return 0;

  if (field === token) return 100;
  if (field.startsWith(token)) return 92;

  const idx = field.indexOf(token);
  if (idx !== -1) {
    const boundaryBonus = isWordBoundary(field, idx) ? 8 : 0;
    const posPenalty = Math.min(8, idx * 0.12);
    return 76 + boundaryBonus - posPenalty;
  }

  if (token.length >= 2 && compactField && compactField.includes(token)) {
    return 72;
  }

  const subScore = scoreSubsequence(token, field);
  const typoScore = scoreTypoAgainstWords(token, words);
  return Math.max(subScore, typoScore);
}

function scoreTransliteratedText(token: string, romanized: string, weight: number): number {
  if (!romanized) return 0;
  const compact = romanized.replace(/\s+/g, '');
  if (compact === token || romanized === token) return 76 * weight;
  if (romanized.startsWith(token) || compact.startsWith(token)) return 72 * weight;

  const idx = romanized.indexOf(token);
  if (idx !== -1) {
    const boundary = isWordBoundary(romanized, idx) ? 4 : 0;
    return (66 + boundary) * weight;
  }
  if (compact.includes(token)) {
    return 64 * weight;
  }

  // Typo-tolerant match on romanized words (e.g. "sakrua" -> さくら -> "sakura", "yinghau" -> 樱花 -> "yinghua")
  if (token.length >= 4) {
    const words = romanized.split(/\s+/).filter(Boolean);
    if (compact !== romanized) words.push(compact);
    const typo = scoreTypoAgainstWords(token, words);
    if (typo > 0) return typo * weight;
  }

  return 0;
}

interface PhoneticTextFields {
  text: string;
  compact: string;
  words: string[];
  fullPinyin: string;
  altPinyin: string;
  initials: string;
  altInitials: string;
  kanaRomaji: string;
  koJamo: string;
  koCho: string;
  koRomaji: string;
  ruLatin: string;
}

interface SearchIndex {
  translationRev: number;
  title: string;
  titleCompact: string;
  titleWords: string[];
  fullPinyin: string;
  altPinyin: string;
  titleInitials: string;
  altInitials: string;
  kanaRomaji: string;
  koJamo: string;
  koCho: string;
  koRomaji: string;
  ruLatin: string;
  translated: PhoneticTextFields | null;
  titleConceptIds: Set<number>;
  allConceptIds: Set<number>;
  tagsText: string;
  tagsCompact: string;
  tagsWords: string[];
  fileName: string;
  fileNameCompact: string;
  fileNameWords: string[];
  workshopId: string;
}

const INDEX_CACHE = new WeakMap<MediaItem, SearchIndex>();
const OFFLINE_TITLE_TRANSLATIONS = new Map<string, string>();
let offlineTranslationRev = 0;

function normalizeTitleLookupKey(raw: string): string {
  return raw.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function setOfflineTitleTranslations(entries: Record<string, string>): void {
  OFFLINE_TITLE_TRANSLATIONS.clear();
  for (const [k, v] of Object.entries(entries || {})) {
    if (k && typeof v === 'string' && v.trim()) {
      OFFLINE_TITLE_TRANSLATIONS.set(k, v.trim());
    }
  }
  offlineTranslationRev++;
}

export function mergeOfflineTitleTranslations(entries: Record<string, string>): void {
  let changed = false;
  for (const [k, v] of Object.entries(entries || {})) {
    if (k && typeof v === 'string' && v.trim()) {
      const trimmed = v.trim();
      if (OFFLINE_TITLE_TRANSLATIONS.get(k) !== trimmed) {
        OFFLINE_TITLE_TRANSLATIONS.set(k, trimmed);
        changed = true;
      }
    }
  }
  if (changed) {
    offlineTranslationRev++;
  }
}

const CROSS_LANG_HELPERS: CrossLangHelpers = {
  normalize: normalizeSearchText,
  toPinyin: (normalized: string) => {
    const py = buildPinyinAndInitials(normalized);
    return { fullPinyin: py.fullPinyin, altPinyin: py.altPinyin };
  },
  toKanaRomaji: kanaToRomaji,
  toKoRomaji: (normalized: string) => analyzeHangul(normalized).rom,
  toRuLatin: cyrillicToLatin,
};

function buildPhoneticTextFields(normalized: string): PhoneticTextFields {
  const py = buildPinyinAndInitials(normalized);
  const ko = analyzeHangul(normalized);
  return {
    text: normalized,
    compact: stripSeparators(normalized),
    words: splitWords(normalized),
    fullPinyin: py.fullPinyin,
    altPinyin: py.altPinyin,
    initials: py.initials,
    altInitials: py.altInitials,
    kanaRomaji: kanaToRomaji(normalized),
    koJamo: ko.jamo,
    koCho: ko.cho,
    koRomaji: ko.rom,
    ruLatin: cyrillicToLatin(normalized),
  };
}

function scoreTokenAgainstPhoneticFields(token: string, fields: PhoneticTextFields): number {
  let best = scoreTokenAgainstField(token, fields.text, fields.words, fields.compact);

  // Korean Choseong & Jamo partial-syllable match
  if (fields.koCho && /^[ㄱ-ㅎ]{2,}$/.test(token)) {
    const cIdx = fields.koCho.indexOf(token);
    if (cIdx !== -1) {
      best = Math.max(best, cIdx === 0 ? 78 : Math.max(62, 72 - cIdx * 1.5));
    }
  }
  if (fields.koJamo && /[\uac00-\ud7af\u3131-\u3163]/.test(token)) {
    const qJamo = analyzeHangul(token).jamo;
    if (qJamo.length >= 2) {
      const compactJamo = fields.koJamo.replace(/\s+/g, '');
      if (fields.koJamo.includes(qJamo) || compactJamo.includes(qJamo)) {
        best = Math.max(best, 74);
      } else if (qJamo.length >= 4) {
        const sub = scoreSubsequence(qJamo, compactJamo);
        if (sub > 0) best = Math.max(best, sub * 0.85);
      }
    }
  }

  // Latin-alphabet phonetic & transliteration matching across zh / ja / ko / ru
  if (/^[a-z]{2,}$/.test(token)) {
    for (const initials of [fields.initials, fields.altInitials]) {
      if (!initials) continue;
      const pIdx = initials.indexOf(token);
      if (pIdx !== -1) {
        best = Math.max(best, pIdx === 0 ? 74 : Math.max(60, 68 - pIdx * 1.2));
      } else if (token.length >= 3) {
        const pSub = scoreSubsequence(token, initials);
        if (pSub > 0) best = Math.max(best, pSub * 0.86);
      }
    }

    if (token.length >= 3) {
      best = Math.max(best, scoreTransliteratedText(token, fields.fullPinyin, 0.96));
      if (fields.altPinyin) {
        best = Math.max(best, scoreTransliteratedText(token, fields.altPinyin, 0.94));
      }
    }

    if (fields.kanaRomaji && token.length >= 2) {
      best = Math.max(best, scoreTransliteratedText(token, fields.kanaRomaji, 0.95));
    }

    if (fields.koRomaji && token.length >= 3) {
      best = Math.max(best, scoreTransliteratedText(token, fields.koRomaji, 0.92));
    }

    if (fields.ruLatin && token.length >= 3) {
      best = Math.max(best, scoreTransliteratedText(token, fields.ruLatin, 0.92));
    }
  }

  return best;
}

function extractBaseFileName(filePath: string): string {
  if (!filePath) return '';
  const slash = Math.max(filePath.lastIndexOf('\\'), filePath.lastIndexOf('/'));
  const base = slash >= 0 ? filePath.slice(slash + 1) : filePath;
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(0, dot) : base;
}

function stripSeparators(s: string): string {
  return s.replace(/[\s\-_—ー·.,:;!?()[\]{}【】《》「」『』~`'"+/\\|]+/g, '');
}

function getSearchIndex(item: MediaItem): SearchIndex {
  const cached = INDEX_CACHE.get(item);
  if (cached && cached.translationRev === offlineTranslationRev) return cached;

  const title = normalizeSearchText(item.title || '');
  const titleWords = splitWords(title);
  const py = buildPinyinAndInitials(title);
  const ko = analyzeHangul(title);
  const kanaRomaji = kanaToRomaji(title);
  const ruLatin = cyrillicToLatin(title);

  const tagsText =
    Array.isArray(item.tags) && item.tags.length > 0
      ? normalizeSearchText(item.tags.join(' '))
      : '';
  const tagsWords = splitWords(tagsText);

  const lookupKey = normalizeTitleLookupKey(item.title || '');
  const rawTranslated = OFFLINE_TITLE_TRANSLATIONS.get(lookupKey) || '';
  const normTranslated = rawTranslated ? normalizeSearchText(rawTranslated) : '';
  const translated =
    normTranslated && normTranslated !== title ? buildPhoneticTextFields(normTranslated) : null;

  // Precompute cross-language concept IDs from title, tags, and offline-translated title
  const titleConceptIds = extractConceptIds(title, titleWords, CROSS_LANG_HELPERS);
  const allConceptIds = new Set<number>(titleConceptIds);
  if (tagsText) {
    for (const id of extractConceptIds(tagsText, tagsWords, CROSS_LANG_HELPERS)) {
      allConceptIds.add(id);
    }
  }
  if (translated) {
    for (const id of extractConceptIds(translated.text, translated.words, CROSS_LANG_HELPERS)) {
      allConceptIds.add(id);
    }
  }

  const rawFile = extractBaseFileName(item.filePath);
  const normFile = normalizeSearchText(rawFile);
  // Exclude generic Workshop default filenames (preview.gif, thumbnail.jpg, video.mp4, etc.)
  const usableFileName =
    normFile && normFile !== title && !GENERIC_FILENAMES.has(normFile) ? normFile : '';

  const index: SearchIndex = {
    translationRev: offlineTranslationRev,
    title,
    titleCompact: stripSeparators(title),
    titleWords,
    fullPinyin: py.fullPinyin,
    altPinyin: py.altPinyin,
    titleInitials: py.initials,
    altInitials: py.altInitials,
    kanaRomaji,
    koJamo: ko.jamo,
    koCho: ko.cho,
    koRomaji: ko.rom,
    ruLatin,
    translated,
    titleConceptIds,
    allConceptIds,
    tagsText,
    tagsCompact: stripSeparators(tagsText),
    tagsWords,
    fileName: usableFileName,
    fileNameCompact: usableFileName ? stripSeparators(usableFileName) : '',
    fileNameWords: usableFileName ? splitWords(usableFileName) : [],
    workshopId: (item.workshopId || '').trim(),
  };

  INDEX_CACHE.set(item, index);
  return index;
}

function scoreSingleToken(token: string, idx: SearchIndex): number {
  let best = 0;

  // 1. Direct / fuzzy match on normalized title (weight 1.0)
  const titleScore = scoreTokenAgainstField(token, idx.title, idx.titleWords, idx.titleCompact);
  if (titleScore > best) best = titleScore;

  // 2. Korean Choseong (초성, e.g. "ㅎㄱ" -> "한국") & Jamo partial-syllable match (e.g. "사라" -> "사랑")
  if (idx.koCho && /^[ㄱ-ㅎ]{2,}$/.test(token)) {
    const cIdx = idx.koCho.indexOf(token);
    if (cIdx !== -1) {
      best = Math.max(best, cIdx === 0 ? 78 : Math.max(62, 72 - cIdx * 1.5));
    }
  }
  if (idx.koJamo && /[\uac00-\ud7af\u3131-\u3163]/.test(token)) {
    const qJamo = analyzeHangul(token).jamo;
    if (qJamo.length >= 2) {
      const compactJamo = idx.koJamo.replace(/\s+/g, '');
      if (idx.koJamo.includes(qJamo) || compactJamo.includes(qJamo)) {
        best = Math.max(best, 74);
      } else if (qJamo.length >= 4) {
        const sub = scoreSubsequence(qJamo, compactJamo);
        if (sub > 0) best = Math.max(best, sub * 0.85);
      }
    }
  }

  // 3. Latin-alphabet phonetic & transliteration matching across zh / ja / ko / ru
  if (/^[a-z]{2,}$/.test(token)) {
    // 3a. Chinese Pinyin initials & mixed word initials (e.g. "zmzz", "sshly", "lz", "mlmp")
    for (const initials of [idx.titleInitials, idx.altInitials]) {
      if (!initials) continue;
      const pIdx = initials.indexOf(token);
      if (pIdx !== -1) {
        best = Math.max(best, pIdx === 0 ? 74 : Math.max(60, 68 - pIdx * 1.2));
      } else if (token.length >= 3) {
        const pSub = scoreSubsequence(token, initials);
        if (pSub > 0) best = Math.max(best, pSub * 0.86);
      }
    }

    // 3b. Chinese Full Pinyin (e.g. "yinghua" -> "樱花", "longzu" -> "龙族", "zhuiming" -> "椎名真昼")
    if (token.length >= 3) {
      best = Math.max(best, scoreTransliteratedText(token, idx.fullPinyin, 0.96));
      if (idx.altPinyin) {
        best = Math.max(best, scoreTransliteratedText(token, idx.altPinyin, 0.94));
      }
    }

    // 3c. Japanese Kana -> Romaji (e.g. "sakura" / "sakrua" -> "さくら" / "サクラ")
    if (idx.kanaRomaji && token.length >= 2) {
      best = Math.max(best, scoreTransliteratedText(token, idx.kanaRomaji, 0.95));
    }

    // 3d. Korean Hangul -> Romanization (e.g. "sarang" -> "사랑", "seoul" -> "서울")
    if (idx.koRomaji && token.length >= 3) {
      best = Math.max(best, scoreTransliteratedText(token, idx.koRomaji, 0.92));
    }

    // 3e. Russian Cyrillic -> Latin (e.g. "priroda" -> "Природа", "kosmos" -> "Космос")
    if (idx.ruLatin && token.length >= 3) {
      best = Math.max(best, scoreTransliteratedText(token, idx.ruLatin, 0.92));
    }
  }

  // 4. Offline AI-translated title in the active UI language (weight 0.86; supports full fuzzy/Pinyin/Choseong!)
  if (idx.translated) {
    const trScore = scoreTokenAgainstPhoneticFields(token, idx.translated) * 0.86;
    if (trScore > best) best = trScore;
  }

  // 5. Bidirectional 7-Language Cross-Language Concept Dictionary (0ms, ANY language <-> ANY language)
  if (idx.allConceptIds.size > 0) {
    const qConcepts = lookupQueryConcepts(token, CROSS_LANG_HELPERS);
    if (qConcepts.exactIds.length > 0) {
      let titleHit = false;
      let anyHit = false;
      for (const cid of qConcepts.exactIds) {
        if (idx.titleConceptIds.has(cid)) {
          titleHit = true;
          anyHit = true;
          break;
        }
        if (idx.allConceptIds.has(cid)) {
          anyHit = true;
        }
      }
      if (anyHit) {
        best = Math.max(best, titleHit ? 71 : 64);
      }
    }

    if (qConcepts.compoundRequired.length > 0) {
      const allPartsMatched = qConcepts.compoundRequired.every((partConcepts) =>
        partConcepts.some((cid) => idx.allConceptIds.has(cid))
      );
      if (allPartsMatched) {
        best = Math.max(best, 70);
      }
    }

    if (qConcepts.phoneticIds.length > 0) {
      let titleHit = false;
      let anyHit = false;
      for (const cid of qConcepts.phoneticIds) {
        if (idx.titleConceptIds.has(cid)) {
          titleHit = true;
          anyHit = true;
          break;
        }
        if (idx.allConceptIds.has(cid)) {
          anyHit = true;
        }
      }
      if (anyHit) {
        best = Math.max(best, titleHit ? 63 : 58);
      }
    }
  }

  // 6. Steam Workshop ID match: ONLY for >= 6 consecutive digits (prevents "12" / "60" matching random IDs!)
  if (idx.workshopId && /^\d{6,}$/.test(token)) {
    if (idx.workshopId === token) {
      best = Math.max(best, 95);
    } else if (idx.workshopId.startsWith(token)) {
      best = Math.max(best, 86);
    } else if (token.length >= 7 && idx.workshopId.includes(token)) {
      best = Math.max(best, 78);
    }
  }

  // 7. Project tags match (weight 0.72)
  if (idx.tagsText) {
    const tagScore =
      scoreTokenAgainstField(token, idx.tagsText, idx.tagsWords, idx.tagsCompact) * 0.72;
    if (tagScore > best) best = tagScore;
  }

  // 8. Non-generic filename fallback match (weight 0.65)
  if (idx.fileName) {
    const fileScore =
      scoreTokenAgainstField(token, idx.fileName, idx.fileNameWords, idx.fileNameCompact) * 0.65;
    if (fileScore > best) best = fileScore;
  }

  return best;
}

/**
 * Scores a MediaItem against a user search query.
 * Returns 0 if the item does not match; higher positive scores indicate better relevance.
 */
export function scoreMediaSearch(item: MediaItem, rawQuery: string): number {
  const normalizedQuery = normalizeSearchText(rawQuery).trim();
  if (!normalizedQuery) return 1;

  const idx = getSearchIndex(item);
  const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return 1;

  let totalScore = 0;
  let allMatched = true;
  for (const token of tokens) {
    const s = scoreSingleToken(token, idx);
    if (s <= 0) {
      allMatched = false;
      break;
    }
    totalScore += s;
  }

  // Multi-word dictionary phrase support (e.g. "cherry blossom", "black hole", "pixel art", "flor de cerezo")
  if (!allMatched && tokens.length > 1 && idx.allConceptIds.size > 0) {
    const phraseConcepts = lookupQueryConcepts(normalizedQuery, CROSS_LANG_HELPERS);
    for (const cid of phraseConcepts.exactIds) {
      if (idx.titleConceptIds.has(cid)) return 73;
      if (idx.allConceptIds.has(cid)) return 66;
    }
    return 0;
  }
  if (!allMatched) return 0;

  let avg = totalScore / tokens.length;

  // Bonus when full multi-word query appears contiguously in the title
  if (tokens.length > 1) {
    if (idx.title.includes(normalizedQuery)) {
      avg += 18;
    } else {
      const compactQ = stripSeparators(normalizedQuery);
      if (compactQ.length >= 2 && idx.titleCompact.includes(compactQ)) {
        avg += 12;
      }
    }
  }

  return avg;
}
