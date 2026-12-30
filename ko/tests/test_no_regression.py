#!/usr/bin/env python3
"""ko 回归闸 —— 过去每个修复现在还在不在。2026-09-21。

`dbtool._regression_check()` **每次写库之后自动调用** `check_brief()`。
⚠️ 它只报不拦（写库已经 commit，回归闸要读最终状态才准），
   但它让回归在**产生它的那次写库**上报出来，而不是十天后偶然撞见。

═══ 🔴 为什么阶段 2 就建，而计划表写的是阶段 8 ═══
`PLAYBOOK` 7.4：**闸和修复同时做**。阶段 2 这一轮里，有四条缺陷
**全部是抽样或手查逮到的，回核一条都没响**：

    · 变形层 31,896 行冗余（`요요하다` 的每个变形存了 11 遍）—— 八条回核全绿
    · `past: 가까왔다` / `interrogative` 这类**表头文字**写进了 `dict.word`
    · `hanja_reading` 同样的冗余 3,114 行（同一个病、我只在变形层修了）
    · 无 gloss 义项上的 313 条关系被整条跳过

⇒ 把它们**逐条钉死**在这儿。一条永远通过的检查等于没检查，所以每条都写明
  「它当初是怎么坏的」，改判据时能对照着想清楚。

跑：`python3 ko/tests/test_no_regression.py`
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE.parent / "pipeline"))

import re
import sqlite3

import paths
from coverage import BLANK_SQL, blank_sample


# (编号, 名称, SQL, 期望值, 当初是怎么坏的)
CHECKS = [
    # 🔴 **已接受基线 6**。基线变过一次，**原因必须写明白**：
    #
    #    23 → 6 不是"修好了 17 个"，是**口径变了** —— 阶段 3 做完之后，
    #    `coverage.py` 的判据里加进了第 ⑦ 条「有读音」，于是那 17 个
    #    「只有 sounds 的谚文词」（되넘기 모전 위주 지게문…）不再算空白页。
    #    ⚠️ 若不写这句，下一个人会以为是哪次修复的功劳（`[[ledger-numbers-lie]]`）。
    #
    #    剩下的 6 个，逐个说得清（🔴 2026-09-24 **改正了成员名单**，见下）：
    #      5 个汉字（㐹 䎚 乜 寭 醯）—— eumhun 的音节不在 dict 里（48 条那批）
    #      1 个 `靈棋經`（`pos=name`，中文版收来的汉字书名）
    #
    #    🔴🔴 **这段注释原来写的第 6 个是 `國際收支`，那是错的**（2026-09-24 逐条回库查出）。
    #    它有一条 `hanja_form_of → 국제수지` 的边，`src_ref` 是 `ko-edition:…#ptr:0`
    #    ——**来自阶段 4a 的指针收割**，也就是说写下这段注释的时候它就已经不空白了。
    #    数字（6）一直是对的，**解释是错的** —— 而错的解释比没有解释更坏：
    #    下一个人会拿着 `國際收支` 去找原因，找不到，然后怀疑这道闸
    #    （`[[ledger-numbers-lie]]`：账本上的数字与它的解释要分别核）。
    #    ⇒ 改基线时不只核数字，**成员名单也要当场重取一遍**。
    #    ⭐ **基线锁数字不锁名字**（`[[fix-regression-and-gate]]`）：变成 7 就红，
    #      哪怕换了一批词。**阶段 7（词源）做完要再降一次**，那时这段注释也要跟着改。
    ("R1", "空白页不超过已接受基线（点进去什么都没有的词形）", BLANK_SQL, 6,
     "阶段 2a 收了 5,955 个汉字词形，而它们的内容（hangeul 对应）要到 2d 才进库 ——"
     "中间那段时间库里有 5,952 个真空白页。判据见 `pipeline/coverage.py`，"
     "🔴 第一版漏了 `inflection.base_id`（原形被判成空白页）"),

    ("R2", "变形层没有冗余行",
     "SELECT COUNT(*) FROM (SELECT 1 FROM inflection "
     "GROUP BY base, word_id, tags HAVING COUNT(*)>1)", 0,
     "wiktextract 把同一张活用表解析多遍：第一版落库 31,896 行冗余（7.3%），"
     "`요요하다` 的每个变形存了 11 遍 —— **而八条写后回核一条都没红**"),

    ("R3", "汉字音层没有 (音节,汉字) 重复",
     "SELECT COUNT(*) FROM (SELECT 1 FROM hanja_reading "
     "GROUP BY word_id, hanja HAVING COUNT(*)>1)", 0,
     "与 R2 **同一个病**（同一块内容被解析多遍），3,114 行冗余。"
     "🔴 当时我只在变形层修了，这一层静静留着 —— 同一条判据要在所有层上一致"),

    ("R4", "`dict.word` 里没有表头文字/模板残留",
     "SELECT COUNT(*) FROM dict WHERE word LIKE '%{{{%' OR word LIKE '%: %' "
     "OR word GLOB '*[a-zA-Z]*' AND id > 57110", 0,
     "旧模板 `ko-conj-adj` 的解析残留：`past: 가까왔다`（表头前缀粘在词形上）、"
     "`interrogative`（表头文字当词形）、`{{{stem1}}}다`（模板变量没展开）。"
     "与 ja 阶段 2「扁平遍历 forms 看不见表」同形"),

    # 🔴🔴 这条第一版**判据写宽了，当场误伤 107 个真词条**：
    #    原判据是「有 pos ＋ 是某个词的变形形 ＋ 自己没有出版义项」，
    #    而 `귀여운`（`귀엽다` 的冠形形）、`걸어`、`가실` 这些**本身就是词条**
    #    （有 entry、有 sense_src），只是义项全是指针所以没有出版 `sense`。
    #    ⇒ 判据按**含义**重写：`pos` 是**词条**的属性，没有词条就不该有 pos。
    #      新判据命中 0，而它要守的东西一点没少。
    ("R5", "没有词条的词形不许有词性",
     "SELECT COUNT(*) FROM dict d WHERE d.pos IS NOT NULL "
     "AND NOT EXISTS(SELECT 1 FROM entry WHERE word_id=d.id)", 0,
     "变形形的词性是**原形的**，写在变形形上就是第二份真值（`SCHEMA` §10.4）。"
     "🔴 判据不能写成「是变形形且没义项」—— 那会误伤"
     "「本身是词条、恰好也是别人的变形形」的 107 个真词"),

    ("R6", "义项级关系确实取到了（不是只取词级）",
     "SELECT CASE WHEN (SELECT COUNT(*) FROM sense_relation "
     "  WHERE sense_id IS NOT NULL AND kind NOT IN ('hanja_form_of','alt_of')) "
     "  > 30000 THEN 0 ELSE 1 END", 0,
     "kaikki 把关系同时放在词级和义项级，ko 上义项级 46,492 条比词级还多。"
     "es 只取词级漏了 20,193 条，靠外锚闸才发现"),

    ("R7", "`sense_src` 的认领没有被清空",
     "SELECT CASE WHEN (SELECT COUNT(*) FROM sense_src WHERE sense_id IS NOT NULL) "
     "  > 40000 THEN 0 ELSE 1 END", 0,
     "ja 拖到阶段 1e 才回填这一列（此前两版全 NULL）。ko 从建库起就写，"
     "它被清空时这条会红"),

    # 🔴🔴 阶段 3 的真缺陷：第一版把 `entry_id`/`notation` 放进了背书聚合键，
    #    结果 `읽다` 的同一个读音存了 3 遍、**跨版背书整个失效**（只有 ko+zh 碰得到，
    #    因为它俩的 entry_id 都是 NULL）。修完 84,551 → 54,211 行，
    #    有跨版背书的 20,494 条（37.8%）。这条钉住"背书没有再次失效"。
    ("R9", "跨版背书有效（不是每版各存一行）",
     "SELECT CASE WHEN (SELECT COUNT(*) FROM pronunciation WHERE src LIKE '%+%') "
     "  > 15000 THEN 0 ELSE 1 END", 0,
     "背书是 `PLAYBOOK` 3.1 的核心（用本语种版给库内音标背书，不改值只记谁也这么写）。"
     "聚合键一旦含 `entry_id` 或 `notation`，跨版读音永远碰不到一起"),

    ("R10", "读音裸存（库里不许有定界符）",
     "SELECT COUNT(*) FROM pronunciation WHERE ipa LIKE '[%' OR ipa LIKE '/%'", 0,
     "八语种统一约定：裸存，展示层读 `notation` 决定加 [ ] 还是 / /。"
     "库里留定界符 ⇒ 页面上套两层括号"),

    ("R11", "读音层没有混进日语假名",
     "SELECT COUNT(*) FROM pronunciation WHERE hangeul_phonetic GLOB "
     "'*[ぁ-ゖァ-ヺ]*' OR ipa GLOB '*[ぁ-ゖァ-ヺ]*'", 0,
     "判据 7：韩文版的 `sounds[].other` 52 条 100% 是日语假名"
     "（`無料`→`むりょー`）。库里出现假名就是读错了字段"),

    # 🔴🔴 2026-09-25 阶段 9 接展示层时逮到的。**不是闸逮的，是把数据渲染出来看见的**：
    #    `를` 的读音印出来是 `4mL`` —— 那是 `ɾɯɭ` 的 **X-SAMPA**（用 ASCII 表 IPA）。
    #    日文版的 `sounds.ipa` 里混着这一套，收割器照单全收，98 行。
    #    ⚠️ 五道闸当时全绿，外锚闸双向恒等 —— **因为源头确实就这么写**。
    #      恒等式问「我们收得对不对」，问不了「源头给的是不是 IPA」。
    #    🔴 **fr 那轮逮到过 150 条一模一样的**（`absOlysjO~` = `absɔlysjɔ̃`），
    #      只修了 fr，教训没跨语种传过来 ⇒ 另六门落账 `BACKLOG` B10。
    #    ⭐ 判据必须用 `GLOB`：SQL 的 `LIKE '%_%'` 里 `_` 是通配符，
    #      我第一版用 LIKE，当场"命中"整库 298,951 行。
    # 🔴 2026-10-29 判据放宽（B10 回扫）：原 GLOB 只查数字/符号、不查 ASCII 大写 ⇒
    #    `는 → nMn` 等 35 行躺了一个月而 R12 是绿的。改成 import 修复脚本的 `is_bad`，不在这儿重写。
    ("R12", "读音层没有混进 X-SAMPA（冒充 IPA 的 ASCII 转写）",
     "@xsampa", 0,
     "IPA 不用 ASCII 大写/数字/反引号/反斜杠/下划线/HTML 实体，X-SAMPA 全用。"
     "第一轮删 98 行、第二轮 35 行（`fix_xsampa_ipa.py`）"),

    # 🔴 **渲染逮到的，闸一条都没响**：四套罗马字齐全、非空、全 ASCII、
    #    与词形一一对应 —— 所有**形式**判据都满足，只有**内容**是错的
    #    （`하다` 的罗马字与读音里存的是共享资源上那条录音的文件名）。
    #    源头就这么写（ko 版 16 条 sounds，只此一词），收割器原样收了。
    # 🔴🔴 **这条判据的范围改过一次**：第一版只查 `entry.roman_*` 四列，
    #    修完报绿 —— 然后把 `하다` 渲染出来，读音那行印着 `Ko[ha̠da̠].oga`。
    #    `pronunciation.ipa` 与 `hangeul_phonetic` 里躺着同一个文件名。
    #    **判据的范围跟着"我修了哪几列"走，而不是跟着"这个缺陷会落在哪儿"走**
    #    （`[[decision-not-propagated-across-editions]]`）。⇒ 改成扫**全库文本列**。
    # ⚠️ `audio` 表除外 —— 那里放文件名是对的。
    # ⚠️ R10「读音裸存」也没逮到它：R10 查的是以定界符**开头**，而它是 `Ko[…].oga`。
    ("R13", "音频文件名没有漏进内容列（全库文本列）", "@audio_filename_leak", 0,
     "`하다`（韩语最常用的动词）的罗马字曾是 `Ko-hada.oga`、读音曾是 `Ko[ha̠da̠].oga`。"
     "罗马字的正确值由库内 8,567 个 `*하다` 参照词定出（rr/translit/mr=hada、yale=hata）；"
     "读音那一行整条删掉（没有正确值可填，且 `하다` 另有跨三版背书的 `ha̠da̠`）"),

    # 🔴 **一个音频文件挂在多个词形上，而这些词的韩语读音没有交集 ⇒ 它不是其中任何一个的录音。**
    #    源头（中文版简繁两片）把 `Y.mp3` 挂在 **45 个**常用韩语词上（가다/학교/그리고…），
    #    另有 13 行是汉语/日语读音挂在汉字条目上（读者点 `士` 听到普通话 `shì`）。
    #    `[[dict-framework-doc]]`：**错比缺更伤权威** —— 宁可没有录音。
    # ⚠️ 判据**必须**写成「读音没有交集」而不是「挂在多个词形上」：后者会误伤三族
    #    正确的共用 —— `Ko-가.ogg.mp3` 挂在 7 个**韩语都读 가** 的汉字上（假價加可歌街駕）、
    #    `Ko-안따` 挂在同音词 안다/앉다 上、`Ko-있다` 挂在 잇다/잊다 上。
    #    第一版写成「非 `Ko-` 前缀就删」，**会误伤 969 行 Lingua Libre 韩语录音**（全库 58%）。
    ("R14", "没有张冠李戴的录音（一文件多词形且韩语读音无交集）",
     "@wrong_audio", 0,
     "`Y.mp3` 曾挂在 45 个常用词上；13 行汉语/日语读音曾挂在汉字条目上。"
     "删完有 13 个汉字条目一条录音都没有 —— 有意如此"),

    # 🔴 **一条释义里没有任何字母/数字 ⇒ 它不是释义。**
    #    日文版有 18 条 gloss 是空的维基内链 `[[]]。`，模型照规矩原样保留，
    #    于是页面上印出 `[[]]` 当释义 —— **比没有释义更糟**。
    #    另有 ko 版源头自带的 `?` / `.` 3 条、en/ko 那批译文 2 条，共 23 条。
    # ⚠️ 判据**交给 Unicode 答**（类别 `L*`/`N*`），不许手抄字符范围：
    #    我手写的那版漏掉 **CJK 扩展平面**，差点删掉 5 条正确的释义
    #    （`두브늄`→`𨧀`、`시보르귬`→`𨭎` —— 化学元素的汉字名，一个字就是完整释义）。
    ("R15", "出版层没有「没内容的释义」", "@empty_gloss", 0,
     "跑批 927/927、失败 0、定题 3/3、逐 id 点名一条不差 —— 过程指标全绿，"
     "而其中 18 条的**内容**是空的。闸问「有没有」，判官问「对不对」"),

    # ══ 2026-09-26（K23 那一轮顺带逮到的三笔，判据都是**扩**出来的）══
    # 🔴 R16：同一个 Commons 文件不许存成两行。2026-09-25 修过 456 组，
    #    而判据当时要求名字**逐字符相同** ⇒ 漏掉 39 组下划线变体
    #    （MediaWiki 把 `_` 与空格当同一个字符）。判据现在住在
    #    `scripts/commons_filename.py`，八门共用，本闸 import 它、不重写。
    ("R16", "同一个 Commons 文件没有存成两行", "@audio_dup", 0,
     "第一版判据漏掉 39 组 `LL-Q9176_(kor)-…wav.mp3` / `LL-Q9176 (kor)-…wav`；"
     "这 39 组**在页面上看不出来**（一行有录音人一行没有，标签正好不重复）"),

    # 🔴 R17：文件名声明了别的语言的录音，一行都不许有。
    #    (a) 的判据原来只认 `Zh-`/`Ja-` 这类**前缀**，而 Lingua Libre 把语言
    #    编在 `LL-Q<编号>_(<语言码>)-` 里 ⇒ 漏掉 `LL-Q9186_(yue)-…-祖国.wav`
    #    挂在汉字条目 `祖國` 上（**Q9186 是粤语**）。
    ("R17", "没有别的语言的录音（含 LL 文件名里的语言码）", "@foreign_audio", 0,
     "读者点 `祖國` 会听到粤语 `zou2 gwok3`，而韩语音是 `조국`。"
     "判据窄得漏掉真的 —— 宽和窄两个方向都要量"),

    # 🔴 R18：**这一条不是判据，是一张给人读的名册。**
    #    「文件名里找不到这个词／它的发音形／它的四套罗马字」——
    #    实测 25 行，逐条读过**全是对的**：`ㄱ` 挂 `Voiced_velar_plosive`（字母的
    #    音素录音）、汉字条目挂韩语音（`郡守`→`Ko-군수`）、同音词共用
    #    （`잇다`/`잊다`→`Ko-있다`）、发音形命名（`많다`→`Ko-만타`）。
    #    ⚠️ **有意不写成「删除判据」**：这 25 行没有共同的可判形状，硬写一条
    #    覆盖它们的判据一定会把正确的一起带走。数字一变就红，**让人去读新增的那几行**
    #    （`[[judge-output-must-be-adjudicable]]`：判官产出要可裁决，不是硬读）。
    #    2026-09-26 这张名册里原有 28 行，读出 3 行真错的（现振健小说朗读挂在 `웃다`、
    #    粤语录音挂在 `祖國`、占位文件 `Example.wav` 挂在 `창포`），删掉后剩 25。
    #    🔴 2026-12-23 回填英文版未打 tag 的发音形谚文后 → **24**：`街`（`Ko-가.ogg.mp3`）
    #    拿到英文版的发音形 `가` ⇒ 文件名与发音形对上了，按判据不再算「无关」。
    #    余下 24 行是原 25 行里去掉 `街` 的同批（逐条读过，没有新增）。
    ("R18", "「文件名与词无关」的名册仍是逐条读过的那 24 行", "@audio_unrelated", 24,
     "数字变了就去读新增的那几行 —— 它是名册不是判据，多出来的可能对也可能错"),

    # 🔴 R19：关系目标不许是「逗号切分切断括号」造出来的碎片。2026-09-26（K19）。
    #    `harvest_relations_from_examples.py` 先按逗号切、再去括号注，**顺序反了**：
    #        `굿재이(강원, 경남, 전남, 충북)` → 굿재이 ✅ │ 경남 ❌ │ 전남 ❌ │ 충북) ❌
    #    ⇒ 道名成了假的方言词。**收割器里那一行还没改**，重跑 harvest 就会长回来。
    # ⚠️ 判据写成**机制**（拿同一份源文用认括号的切分器重跑，取差集），
    #    不写成「目标是不是道名」—— 后者会误伤 `서울`/`북한`/`제주` 这些真词
    #    （全库 64 条「目标是地区名」里大多是正常的关系边）。
    ("R19", "关系目标没有被切断的括号碎片", "@paren_split", 0,
     "账上原来记的是「`dialectal` 的 kind 判错」，回源头才知道 89% 的 kind 是对的、"
     "坏的是 target；`조선 → 매아미` 那批更是**完全正确**（它那条义项是「매미의 북한말」）。"
     "⚠️ 返回 -1 ＝ **判据自检没过**（两个切分器的差集不再是 9），不是「有假目标」"),

    # 🔴 R20：生成的活用形里不许有「规则平局」产出的。2026-09-26（K18）。
    #    `learn()` 原来的门槛是 `>= 0.5 * seen[k]` ⇒ 两个变体各占一半时**两边都收**，
    #    而平局意味着训练词元互相矛盾，生成物里必有一半是错的：
    #        야멸치냐/야멸친데/야멸치다（形容词 ✅）  vs  야멸치느냐/야멸치는데/야멸친다（动词 ❌）
    #    门槛已改成严格多数 `> 0.5`（改完重跑留出法，各类错率一字未变）。
    # ⚠️ 判据用**旧门槛**去查（`conj_residual_strata.OLD_KEEP`）—— 用新门槛查永远是 0，
    #    那就成了一条永远绿的假闸。这一条的意思是「旧门槛会产出的东西，库里不许有」。
    ("R20", "生成的活用形里没有「规则平局」产出的", "@conj_tie", 0,
     "K18 那 322 条按构造无法指认（有真值的词不生成、生成的词没真值）；"
     "**可指认的只有支持度低的这一小撮**，实测 11 条、全在 `야멸치다` 上"),

    # 🔴 R21：库里的列必须都在 `build_v3_schema.py` 的声明里。2026-09-27。
    #    实测起点是 **6 列漂移**（K8 的四列活用类／`example.hidden_why`／
    #    `sense_relation.target_norm`）—— 按 schema 重建库会把它们连数据一起静默丢掉。
    #    ⚠️ 期望值是 **0 而不是「现在这么多」**：漂移没有"可接受配额"，
    #      加列的那一步就该同时改声明（`[[expectation-must-be-declared]]`）。
    ("R21", "库里的列都在 schema 声明里（没有 ALTER 出来的孤儿列）", "@schema_drift", 0,
     "6 列漂移 2026-09-27 补齐；此后每加一列都要同时改 `build_v3_schema.py`，"
     "否则重建库会静默丢数据"),

    # 🔴 R22：关系边被藏起来了就必须说得出理由。2026-09-27（K30）。
    #    `example.hidden` 背到第四种意思才被迫拆出 `hidden_why`（多行 blob／构词公式／
    #    成分拆解／占位标签）—— 关系层这一列在它只有一种意思时就带上原因。
    #    ⚠️ 这一条同时让 `TRACK` 盯得住：`hidden` 是 0/1，非空计数看不出 0→1，
    #      而 `hidden_why` 从 NULL 变有值看得见 ⇒ 有了这个不变量，盯 `hidden_why`
    #      就等于盯 `hidden`。
    ("R22", "被藏起来的关系边都写明了原因",
     "SELECT COUNT(*) FROM sense_relation WHERE COALESCE(hidden,0)=1"
     " AND (hidden_why IS NULL OR TRIM(hidden_why)='')", 0,
     "K30 藏起来的那批（方言表单元格／表头／英文说明／八卦符号／wiki 残渣）各带原因"),

    # 🔴 R23：读者不该在两个标题下看见同一个词。2026-09-27（K34）。
    #    起点 1,186 条（`乾` 的 `相关词` 里重复了 `反义词 地 坤` 和 `近义词 天`）。
    #    ⚠️ 期望值 0，而且**判据只管兜底的 `related`** —— `derived`+`synonym` 那 140 组
    #      两条都是真信息（`이빨` 既是 `이` 的近义词也是派生形），有意保留。
    ("R23", "兜底的 `related` 没有撞上更具体的 kind", "@redundant_related", 0,
     "1,186 条 2026-09-27 藏起来（零信息损失：每个目标都还在更具体的类别下印着）"),

    # 🔴 R24：读者在「例句」标题下看到的必须是句子。2026-09-27（K33）。
    #    起点 1,091 条（`臣` 的「例句」是 `臣僚/신료, 臣民/신민, …`；`기적` 的是 `기적소리`）。
    #    ⚠️ 判据 **import 自 `pipeline/reclass_nonexamples.plan()`**，六类一类一条，
    #      在这儿重写必漏 —— 那份脚本里有三份逐条读出来的手判名单
    #      （`NOT_A_LIST`／`WL_KEEP` 有意不藏、`HAND_TABLE` 七种源头缺陷）。
    ("R24", "「例句」标题下印的都是句子（没有词表/关系指针/wikitext 碎片）",
     "@nonexample_rows", 0,
     "1,091 条 2026-09-27 迁进关系层并藏起来（3,134 条新边；432 个页的假例句区消失，"
     "其中 401 个当场换成可点的派生词，剩 31 个的行本来就是关系层的重复）"),

    # 🔴 R25：例句被藏起来了也必须说得出理由。2026-09-27（K33）。与 R22 同形，另一张表。
    #    `example.hidden` 背过四种意思才拆出 `hidden_why`；这一条把「拆完了就不许再糊」
    #    做成闸，同时让 `TRACK` 的 `example.hidden_why` 盯得住 `hidden` 的 0→1。
    ("R25", "被藏起来的例句都写明了原因",
     "SELECT COUNT(*) FROM example WHERE COALESCE(hidden,0)=1"
     " AND (hidden_why IS NULL OR TRIM(hidden_why)='')", 0,
     "1,883 条藏起来的例句各带原因（crammed／占位标签／构词公式／词条成分拆解／"
     "K33 那六类）"),

    # 🔴 R26／R27（2026-10-30，B29）：出版层中文里漏转的繁体。判据 import 跨门共用的
    #    `scripts/zh_t2s.t2s`（汉字表记 `현시〈顯示〉`、`개체 수 피라미드（個體 數 피라미드）` 这类原形不动）。
    #    中文版白送的 3,234 行已转；**模型写的那几批大半在讲汉字原形**（词源 `운동<運動>`、
    #    派生词表 `獨居/독거`、`借自日语 東京`）—— 逐行裁决之前不碰，锁成名册。
    ("R26", "中文版白送的中文里没有可转的繁体（B29）", "@zh_trad_edition", 0,
     "`厭倦，厭煩，發膩` 与付费的简体释义印在同一页"),
    # ⭐ 2026-10-31 逐行裁决完：词源书名 646 行（`fixes/fix_etym_book_titles.py`）＋53 行（`fixes/b29_model_zh.json`）
    #    改了；剩下 238 行是**有意保留**（汉字词表／韩文汉字注／汉文原文／讲字本身／人名李熙昇／五音「徵」…）。
    # 🔴 2026-12-29：238 → **239**（B54/G256 多行 gloss 合并后重译 475 条中文）。多出的 1 行是
    #    `乫` sense 89 的「新乫坡鎭」—— 地名汉字写法来自源头，与 `鍾山`／`惻隱之心` 同类，识为**有意保留**。
    ("R27", "模型写的中文里「可转的繁体」仍是逐行裁决后有意保留的 239 行（B29）", "@zh_trad_model", 239,
     "数字变了就去读：少了可能是有人转了（要核是不是转坏了汉字原形），多了是新写入的繁体"),
    ("R28", "B29 逐行裁决清单（`fixes/b29_model_zh.json`）全部生效、原文没漂", "@b29_decisions", 0,
     "非 0 ⇒ 有人重跑了旧脚本把裁决改掉的行盖回去，或原文变了而裁决还挂在旧句子上"),

    # 🔴 R29／R30（2026-11-03，K14＋K29）：关系边的身份。
    #    `src` 列是「哪一版 dump」，8 个脚本往这张表写而填的是同一批版名 ⇒ 每个写入方各写了多少问不出来，
    #    只能靠 `src_ref` 的形状碰巧不同去猜。`writer` 取值只许是 `relation_writers.WRITERS` 登记过的；
    #    新写入方没登记就跑会在 `relation_writers.name()` 停机，登记了而 INSERT 漏写这一列就是这里红。
    ("R29", "每条关系边都说得出是哪个脚本写的（`writer` 非空且已登记）", "@relation_writer", 0,
     "起点：260,148 行全部说不出（K14），2026-11-03 按形状＋id 段回填，补新词那一支靠第二个信号"
     "（当时的新词）认"),
    #    一个指针义项对多个目标时几条边共用 `…#ptr:0`（9 组），K33 一行「例句」拆出的边共用一个
    #    `#k33`（250 组）⇒ 追不回是源头第几个。现在第 2 个起带序号。
    ("R30", "`sense_relation.src_ref` 全表唯一（一条边一个身份）",
     "SELECT COUNT(*) FROM (SELECT 1 FROM sense_relation GROUP BY src_ref HAVING COUNT(*)>1)", 0,
     "259 组（K33 250／指针 9）2026-11-03 补了序号；生成器（`build_relation_layer` 指针／`reclass_nonexamples`）同步改了"),

    # 🔴 R31（2026-11-03，K27）：例句标签那一支的关系边，`target` 是源文原样（括号里的汉字表记／地区／语态不丢），
    #    认括号的切分器新切出的边已收，链接落点判据认全角括号与方括号。
    #    判据全部 import 自 `fixes/fix_k27_relation_paren_text`（它再 import 收割器的 `shown()`／`candidates()`）。
    ("R31", "例句标签收来的关系边存的是源文原样、新切分器的边已收、可解的落点已补", "@paren_text", 0,
     "起点：560 行括号内容整段丢了（`성두(星斗)`→`성두`、`굿재이(강원, 경남, 전남, 충북)`→`굿재이`）＋"
     "1 条边（`우기다 → 우격`）＋ 7 个落点；非 0 ⇒ 有人重跑了旧收割器或把落点判据改回半角括号"),

    # 🔴 R32／R33（2026-11-07，B31）：源头例句标签。判据 import `criteria.bad_example_tags`，不在这儿重写。
    #    R32 值域外／乱序 —— 页面按 KO_EXAMPLE_TAG_LABELS 印中文，值域外的键会被静默不印。
    #    R33 带标签的行数**＝独立声明的 235**（`[[expectation-must-be-declared]]`）：重建 `example`
    #        漏了标签列，别的闸一条都看不见（行数、文本、译文都不变）。改它必须写理由。
    ("R32", "例句标签都在受控值域里且按序（B31）", "@example_tags_bad", 0,
     "非 0 ⇒ 有人往 `example.tags` 里写了 `criteria.EXAMPLE_TAG_ORDER` 之外的键（展示层会静默不印）"),
    ("R33", "带例句标签的行数（B31）",
     "SELECT COUNT(*) FROM example WHERE tags IS NOT NULL", 235,
     "2026-11-07 首次回填：harvest() 给的（词，正文）235 个（搭配 199／谚语 11／口语 8…）全部落上；"
     "少了 ⇒ 重建漏了标签；多了 ⇒ 判据放宽了，先核再改这个数"),

    # 🔴 R34（2026-11-07，K35）：构词表（K33 迁来的 `漢字/한글` 对子）里，谚文词身上一个汉字形都没有的
    #    只许剩**人工判掉的那几条**（`backfill_hanja_k35.ADJUDICATED_REJECT`，现 1 条：`一日虐` 源头错字）。
    #    判据 import 补边脚本的 `classify()`，不在这儿重写。多了 ⇒ 补的边被删／新收了构词表而没补；
    #    少了 ⇒ 有人把判掉的那条也挂上了。
    ("R34", "构词表里还没有汉字形的谚文词＝人工判掉的那几条（K35）", "@k35_blank", 0,
     "2026-11-07 补 75 条 `hanja_spelling`（`구비`←口碑／具備、`열대어`←熱帶魚…）；碰撞 150 对有意不收（同形异义，等 K20）"),

    # 🔴 R35／R36（2026-11-11，K20）：关系边落到具体词条 `sense_relation.target_entry_id`（派生列，只由
    #    `anchor_relation_targets.py` 写）。R35 是不动点：库里的值 ≠ 判据重算 ⇒ 有脚本往关系层／`entry.hanja`／
    #    `sense.hidden` 写了东西而没重跑锚定（这张表有 8 个写入方，补收一次就会静默留下旧锚）。
    #    R36 已知答案（逐条读库与源头声明，**不从现状推**），每一种规则支都有一条：
    ("R35", "关系边的词条锚＝判据重算（K20 不动点）", "@k20_fixpoint", 0,
     "2026-11-11 落库 58,025 条（括号汉字 5,590／多字汉字 735／汉字页指针 42,585／单字派生 9,115）；"
     "非 0 ⇒ 跑 `ko/pipeline/anchor_relation_targets.py --apply`"),
    ("R36", "关系边词条锚的已知答案（K20）", "@k20_known", 0,
     "四条规则各有正例（戰車／朝廷／不明→불명／詐欺→사기／歐→歐美）与反例（单字 `單`、"
     "`애호(愛護)` 不许被单字派生错锚成 愛好、`부인(婦人)`），见 `K20_KNOWN`"),

    # 🔴 R37／R38（2026-12-23）：英文版 `sounds` 的 `hangeul` 条目**不带 `phonetic` tag**，
    #    `build_pronunciation` 第一版只认 tag ⇒ 英文版的发音形谚文整批没进库（23,827 行，
    #    `읽다` 第二行 `[iɭt͈a̠]`→`일따` 等）。生成侧改为 `hangeul_entries()` 按字段认；
    #    存量由 `ko/fixes/fill_hangeul_from_en.py` 回填（与已有发音形 18,204 对逐字一致、0 冲突）。
    #    R37 是「还空着的缺口」= 0（判据 import 修复脚本的 `gap()`，不重写）；
    #    R38 是一条独立声明的已知答案（读过源头写的是 일따），防判据与脚本一起瞎。
    ("R37", "英文版未打 tag 的发音形谚文缺口＝0（R37 判据 import fix 脚本）",
     "@en_hangeul_gap", 0,
     "非 0 ⇒ 有人重跑了旧的 build_pronunciation（只认 phonetic tag）把英文版发音形又丢了，"
     "或回填脚本被回滚；跑 `ko/fixes/fill_hangeul_from_en.py --apply` 补齐"),
    ("R38", "英文版第二条读音 일따 已回填（읽다 / iɭt͈a̠）",
     "SELECT CASE WHEN COALESCE((SELECT p.hangeul_phonetic FROM pronunciation p"
     " JOIN dict d ON d.id=p.word_id WHERE d.word='읽다' AND p.ipa='iɭt͈a̠'), '')='일따'"
     " THEN 0 ELSE 1 END", 0,
     "独立声明的已知答案：源头英文版 `sounds` 写 `{\"hangeul\": \"일따\"}` 配对 `[iɭt͈a̠]`"),

    ("R8", "`entry.hanja` 没有被搬到 `dict` 上",
     "SELECT COUNT(*) FROM pragma_table_info('dict') WHERE name='hanja'", 0,
     "1,944 个词形对应 ≥2 个不同汉字（`양` → 壤/兩/良/陽/孃/洋/量/羊），"
     "放 `dict` 上等于对这 1,944 个词说谎"),
    # B54（2026-12-29）：同一源 sense 的多行 glosses 必须合并成一条完整释义；
    #   `korean.ts` 按 sense 取 `ORDER BY seq LIMIT 1`，多一条 seq 就会把后续行丢掉
    #   （`乫` 曾只剩「Only used in native place names.」）。
    ("R39", "同一义项只有一条 en definition（多行 gloss 已合并，B54）",
     "SELECT COUNT(*) FROM (SELECT sense_id FROM sense_gloss WHERE lang='en' "
     "AND kind='definition' GROUP BY sense_id HAVING COUNT(*)>1)", 0,
     "非 0 ⇒ build_sense_layer 又按行拆 seq，或旧数据回滚 ⇒ 页面只显示首行"),
]


# 🔴 回归闸应该有多少条。**这个数是声明，不是数出来的** —— 见 `_audit_checks`。
R_ROSTER = 39


def _audit_checks():
    """🔴🔴 **闸自己的闸**：编号必须从 R1 起连续无缺口。

    2026-09-21 真事：改 R1 的基线时，一次字符串替换**把 R1 整条删掉了**，
    而闸照样报「全绿 10 条」—— **闸变绿是因为检查消失了，不是问题解决了**。
    ⚠️ 第一版判据是「编号从 1 起连续」，**逮不到删掉编号最大的那一条** ——
       少一条，上界跟着降，缺口自己消失。而末尾那条恰恰最容易被删。
       是 `test_plan_ledger` 的 P0 变异验证暴露的：同一个写法、同一个盲区。
       ⇒ 期望值必须**独立声明**（`R_ROSTER`），不能从现状推：
         拿现状推期望，现状坏了期望跟着坏。
    """
    # 🔴🔴 2026-09-21 二次修：原来写的是 `want = range(1, len(nums)+1)` ——
    #    **它逮不到删掉编号最大的那一条**（少一条，上界跟着降，缺口自己消失）。
    #    是 `test_plan_ledger` 的 P0 变异验证暴露的：同一个写法、同一个盲区。
    #    ⚠️ 而末尾那条恰恰最容易被删。⇒ 期望值必须**独立声明**，不能从现状推。
    nums = sorted(int(c[0][1:]) for c in CHECKS)
    want = list(range(1, R_ROSTER + 1))
    return [] if nums == want else [
        ("R0", "闸自己的条目有缺口",
         "现有编号 %s，应为 R1..R%d 连续 —— **有检查被删掉了**"
         % (["R%d" % n for n in nums], R_ROSTER))]


# 🔴 判据是 Python 正则，不是 SQL —— SQL 里把它翻译成 GLOB 字符类曾经**变宽**，
#    当场把 `창가림막` 的 `cʰaŋ.ga.rim.mag`（正确的按音节分隔 IPA）判成文件名。
#    ⇒ SQL 只做粗筛（`GLOB '*.*'`），**最终裁决由原判据做**。
_AUDIO_EXT = re.compile(r"\.(oga|ogg|mp3|wav|flac|m4a|opus)$", re.I)


def _audio_filename_leak(con):
    """全库文本列里有几处是音频文件名。`audio` 表除外（那里放文件名是对的）。"""
    n = 0
    for (t,) in con.execute("SELECT name FROM sqlite_master WHERE type='table'"):
        if t == "audio":
            continue
        for c in con.execute("PRAGMA table_info(%s)" % t):
            if not (c[2] or "").upper().startswith("TEXT"):
                continue
            try:
                rows = con.execute(
                    "SELECT %s FROM %s WHERE %s GLOB '*.*'" % (c[1], t, c[1]))
            except sqlite3.Error:
                continue
            n += sum(1 for r in rows if r[0] and _AUDIO_EXT.search(r[0]))
    return n


_FOREIGN_AUDIO = re.compile(r"^(Zh|Ja|En|Vi|Th|Yue|Cmn)-", re.I)
_AUDIO_NOISE = re.compile(r"[()\u02D0\u00B7\s]")


def _wrong_audio(con):
    """张冠李戴的录音有几行。判据与 `pipeline/fix_wrong_audio.py` 同一条。"""
    import collections
    rows = con.execute("SELECT id, word, file FROM audio").fetchall()
    bad = {i for i, _w, fn in rows if _FOREIGN_AUDIO.match(fn)}
    by = collections.defaultdict(list)
    for r in rows:
        by[r[2]].append(r)

    def readings(w):
        r = {x[0] for x in con.execute(
            "SELECT p.hangeul_phonetic FROM pronunciation p JOIN dict d ON d.id=p.word_id"
            " WHERE d.word_norm=? AND p.hangeul_phonetic IS NOT NULL", (w,))}
        r |= {x[0] for x in con.execute(
            "SELECT d.word FROM hanja_reading h JOIN dict d ON d.id=h.word_id"
            " WHERE h.hanja=?", (w,))}
        return {_AUDIO_NOISE.sub("", x) for x in r if x}

    for fn, rs in by.items():
        ws = {r[1] for r in rs}
        if len(ws) < 2:
            continue
        sets = [readings(w) for w in ws]
        if not (all(sets) and set.intersection(*sets)):
            bad |= {r[0] for r in rs}
    return len(bad)


def _zh_trad(con, edition):
    import sys as _s
    _s.path.insert(0, str(HERE.parent.parent / "scripts"))
    from zh_t2s import t2s
    n = 0
    for tb in ("sense_gloss", "example_gloss", "etymology_gloss", "phrase_gloss"):
        for t, src in con.execute("SELECT text, src FROM %s WHERE lang='zh'" % tb):
            if t and (src or "").startswith("zh-edition") == edition and t2s(t) != t:
                n += 1
    return n


def _b29_decisions(con):
    """裁决清单里没生效的条数。读法只有一份：`scripts/fix_model_zh_trad.status`。"""
    import sys as _s
    _s.path.insert(0, str(HERE.parent.parent / "scripts"))
    from fix_model_zh_trad import status
    return sum(1 for _d, s in status(con, "ko") if s != "done")


def _empty_gloss(con):
    """出版层里「没有任何字母/数字」的释义有几条。判据与 `fix_empty_markup_gloss` 同一条。"""
    import unicodedata
    return sum(1 for r in con.execute("SELECT text FROM sense_gloss")
               if not any(unicodedata.category(c)[0] in ("L", "N")
                          for c in (r[0] or "")))



# ── 2026-09-26 新增的三条实现 ──────────────────────────────────────────────
import sys as _s2
import pathlib as _p2
_s2.path.insert(0, str(_p2.Path(__file__).resolve().parents[2] / "scripts"))


def _audio_dup(con):
    """同一个 Commons 文件存了几行多余的。判据 import `scripts/commons_filename.py`，
    **八门共用那一份**，绝不在这里重写（判据写两处就会漂，同一天付过两次学费）。"""
    import collections
    from commons_filename import commons_key
    g = collections.defaultdict(int)
    for w, fn in con.execute("SELECT word, file FROM audio"):
        g[(w, commons_key(fn))] += 1
    return sum(v - 1 for v in g.values() if v > 1)


def _foreign_audio(con):
    """文件名声明了别的语言的录音有几行。判据 import 修复脚本本身的那一份。"""
    import importlib.util
    fp = _p2.Path(__file__).resolve().parents[1] / "pipeline" / "fix_wrong_audio.py"
    spec = importlib.util.spec_from_file_location("_fwa", fp)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    n = 0
    for fn, in con.execute("SELECT file FROM audio"):
        if m.FOREIGN.match(fn or ""):
            n += 1
            continue
        g = m.LL_LANG.match(fn or "")
        if g and g.group(1).lower() != m.LL_KOREAN:
            n += 1
    return n


def _audio_unrelated(con):
    """名册：文件名里找不到「词形／发音形／任一罗马字」的行数。见 R18 的注释。"""
    import re
    import unicodedata
    forms = {}
    for w, in con.execute("SELECT DISTINCT word FROM audio"):
        forms[w] = {w}
    for w, ph in con.execute(
            "SELECT d.word, p.hangeul_phonetic FROM pronunciation p"
            " JOIN dict d ON d.id = p.word_id WHERE p.hangeul_phonetic IS NOT NULL"):
        if w in forms:
            forms[w].add(ph)
    for w, a, b, c2, d2 in con.execute(
            "SELECT d.word, e.roman_rr, e.roman_rr_translit, e.roman_mr, e.roman_yale"
            " FROM entry e JOIN dict d ON d.id = e.word_id"):
        if w in forms:
            forms[w].update(x for x in (a, b, c2, d2) if x)
    strip = re.compile(r"[\s_\-'’.()]+")

    def norm(x):
        return strip.sub("", unicodedata.normalize("NFC", x or "").lower())

    n = 0
    for w, fn in con.execute("SELECT word, file FROM audio"):
        nf = norm(fn)
        if not any(norm(x) and norm(x) in nf for x in forms.get(w, {w})):
            n += 1
    return n




def _paren_split(con):
    """「逗号切分切断括号」造出来的假目标还剩几条。

    判据与修复脚本**同一份**（`fix_relation_paren_split`：两个切分器求差），
    连有意保留的那条清单（`KEEP`）也是它的 —— 一个字都不在这里重写。
    """
    import importlib.util
    fp = _p2.Path(__file__).resolve().parents[1] / "pipeline" / "fix_relation_paren_split.py"
    spec = importlib.util.spec_from_file_location("_frps", fp)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    H = m.H
    indict = {w: i for i, w in con.execute("SELECT id, word FROM dict")}
    id2w = {i: w for w, i in indict.items()}
    old, new = set(), set()
    for _s, word, lab, payload in H.load_rows():
        if lab in H.DROP or lab not in H.M:
            continue
        kind, _t = H.M[lab]
        wid = indict.get(word)
        if wid is None:
            continue
        for raw in H.SPLIT.split(payload):
            t = H.clean(raw)
            if t and (H.HANGUL.search(t) or H.CJK.search(t)) and t != word:
                old.add((wid, kind, t))
        for frag in m.split_outside_parens(payload):
            t = H.clean(frag)
            if t and (H.HANGUL.search(t) or H.CJK.search(t)) and t != word:
                new.add((wid, kind, t))
    ghost = {g for g in (old - new)
             if (id2w.get(g[0]), g[1], g[2]) not in m.KEEP}
    # 🔴🔴 **闸自己的闸，堵掉一个真盲区。** 变异验证时逮到：
    #    把 `split_outside_parens` 退化成旧切分器（`if depth == 0` → `if True`），
    #    两个切分器产出相同 ⇒ 差集为空 ⇒ **这条检查报 0，全绿** ——
    #    而判据已经失效。判据与修复脚本共用一份的代价就是「坏了两边一起瞎」。
    # ⇒ 锚在**常量**上：这份 dump 上，两个切分器的差集（去掉 `KEEP`）恒为 9。
    #    切分器一退化这个数就变 0，当场红。源文换了也会红 —— 那时该重新裁决，正是要的。
    EXPECT_GHOST = 9
    if len(ghost) != EXPECT_GHOST:
        return -1     # ≠ 0 ⇒ 报红；-1 表示「判据自检没过」，不是「有假目标」
    now = {(w, k, t) for w, k, t in con.execute(
        "SELECT word_id, kind, target FROM sense_relation")}
    return len(ghost & now)



def _conj_tie(con):
    """「规则平局」产出的生成活用形还剩几条。判据 import 修复脚本那一份，不重写。"""
    import importlib.util
    root = _p2.Path(__file__).resolve().parents[1]
    for name, rel in (("_cg", "pipeline/conj_generate.py"),
                      ("_crs", "probes/conj_residual_strata.py"),
                      ("_pct", "pipeline/prune_conj_tie_forms.py")):
        spec = importlib.util.spec_from_file_location(name, root / rel)
        m = importlib.util.module_from_spec(spec)
        _s2.modules[name] = m
        spec.loader.exec_module(m)
    G, S, P = _s2.modules["_cg"], _s2.modules["_crs"], _s2.modules["_pct"]
    info = G.load_info(con)
    R, support, real = S.learn_with_support(con, info)
    IDX = G.index_rules(R)
    use, tot = G.tag_share(real, info, sorted(real))
    targets = sorted({b for b, in con.execute(
        "SELECT DISTINCT base FROM inflection WHERE src='rule'")})
    want = set()
    for b in targets:
        if b not in info or info[b][0] not in G.SAFE:
            continue
        for tags, w, sup in S.generate_with_support(
                info, IDX, support, b, G.keepset(use, tot, info, b)):
            if sup <= P.TIE:
                want.add((b, w))
    if not want:
        return 0
    return sum(1 for base, word in con.execute(
        "SELECT i.base, d.word FROM inflection i JOIN dict d ON d.id=i.word_id"
        " WHERE i.src='rule'") if (base, word) in want)

def _schema_drift(con):
    """库里有几列**不在 `build_v3_schema.py` 的声明里**。2026-09-27（K30 途中撞见）。

    ═══ 起因 ═══
    实测 **6 列漂移**，3 张表，全是 fix 脚本用 `ALTER TABLE` 加出来的，
    而每一列都装着花过力气的数据：

        entry.conj_class / conj_class_src / conj_table_tag / stem_class   K8 的活用类 12,975 行
        example.hidden_why                                               K11/K15 的分类 792 行
        sense_relation.target_norm                                       177,007 条链接落点

    项目的规矩是「schema 定型，16 张表**一处**声明」。漂移的后果不是排版问题：
    **按 schema 重建库会把这些列连数据一起静默丢掉** —— 而"静默"是关键，
    重建脚本会正常跑完、闸也不会响（`[[replay-scripts-undo-fixes]]` 的同一族：
    修复被后一步静默撤销）。

    ⚠️ 判据是**单向**的：只查「库里有而声明里没有」。反方向（声明里有而库里没有）
       是正常的 —— `snapshot()` 就靠它支持「先写进清单、再由脚本建出来」的顺序。
    """
    import re as _re
    schema = (paths.ROOT / "ko" / "pipeline" / "build_v3_schema.py").read_text(encoding="utf-8")
    n = 0
    for (t,) in con.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"):
        cols = [c[1] for c in con.execute("PRAGMA table_info(%s)" % t)]
        m = _re.search(r"CREATE TABLE %s \((.*?)\n       \)" % _re.escape(t), schema, _re.S)
        if m is None:
            n += 1          # 整张表都不在声明里
            continue
        n += sum(1 for c in cols if not _re.search(r"\b%s\b" % _re.escape(c), m.group(1)))
    return n


def _nonexample_rows(con):
    """「例句」层里还可见的**非例句**有几行。2026-09-27（K33）。

    🔴 **判据 import 自 `pipeline/reclass_nonexamples.plan()`，不在这儿重写。**
       那份脚本里有三样东西，重写一次必漏：
         ① 六条判据一类一条（汉字构词表／关系指针／派生记法／wikitext／书目引文／词表），
            其中 ① 收宽过两轮才停（装饰前缀、三段异体、双读音、谚文侧为空）
         ② `NOT_A_LIST`＋`WL_KEEP` 共 17 行**有意不藏**（语言学范畴名词条的实例、
            词缀页唯一的活用形示例、以及一条被判据误伤的真句子 `그럼, 알겠어`）
         ③ `HAND_TABLE` 七条：源头七种不同的写坏方式，不许收进一条正则
    """
    sys.path.insert(0, str(paths.ROOT / "ko" / "pipeline"))
    from reclass_nonexamples import plan as _np
    return len(_np(con))


def _redundant_related(con):
    """兜底的 `related` 撞上更具体 kind 的边有几条。2026-09-27（K34）。

    🔴 **判据 import 自 `pipeline/hide_redundant_related.plan()`，不在这儿重写一遍。**
       那份脚本里有两条要紧的收窄，重写一次必漏一条：
         ① 只算**词级可见**边（`sense_id IS NULL` ＋ `hidden=0`）—— 读者口径
         ② `hangeul`/`hanja_form_of`/`hanja_spelling`/`alt_hanja` **不算「更具体」**：
            谚文拼写 vs 汉字表记是两种不同信息，分区印是对的。
            第一版判据没排除它们 ⇒ **宽了 13 倍**（19,860 组 vs 真的 1,452 组）。
    """
    sys.path.insert(0, str(paths.ROOT / "ko" / "pipeline"))
    from hide_redundant_related import plan
    return len(plan(con)[0])


def _relation_writer(con):
    """`writer` 为空或不在登记表里的关系边有几条。判据（登记表）import 自 `pipeline/relation_writers`。"""
    sys.path.insert(0, str(paths.ROOT / "ko" / "pipeline"))
    from relation_writers import WRITERS
    return sum(1 for (w,) in con.execute("SELECT writer FROM sense_relation") if w not in WRITERS)


def _paren_text(con):
    """K27：还要存回原文的行＋还没收的新边＋还没补的落点（新边自己的除外）。判据 import，不重写。"""
    sys.path.insert(0, str(paths.ROOT / "ko" / "pipeline"))
    sys.path.insert(0, str(paths.ROOT / "ko" / "fixes"))
    import fix_k27_relation_paren_text as K
    upd, _amb, gain = K.plan(con)
    # 🔴 落点判据锚在常量上：它退回只认半角圆括号时，被清掉的落点也一起「解不出」⇒ `norms()` 照样 0（变异逮到的）
    anchor = sum(K.R.resolve(t, {w})[0] != w for t, w in (("귀때기 [俗]", "귀때기"), ("아니다（不是）", "아니다")))
    return len(upd) + len(gain) + len(K.norms(con)) + anchor


def _k20_fixpoint(con):
    from anchor_relation_targets import plan
    return len(plan(con)[0])


# (所在页, target, 期望的词, 期望的汉字)；期望 None ＝ 不许锚。每条规则支至少一条，正反都有。
K20_KNOWN = (
    ("車", "전차(戰車)", "전차", "戰車"),          # ① 括号汉字：戰車 而不是 電車
    ("朝", "조정(朝廷)", "조정", "朝廷"),          # ①：不是 漕艇（划船）
    ("不", "不明", "불명", "不明"),                # ② 多字汉字：直达谚文词
    ("詐欺", "사기", "사기", "詐欺"),              # ③ 汉字页指针
    ("歐", "구미", "구미", "歐美"),                # ④ 单字派生：不是 口味／龜尾
    ("単", "單", None, None),                      # 单字汉字目标不锚（会落到 단 那一堆同音词）
    ("홑", "單", None, None),
    ("愛", "애호(愛護)", None, None),              # ④ 不许越过括号：我们没有 愛護，不能锚成 愛好
    ("人", "부인(婦人)", None, None),              # 同上：부인 下只有 夫人·否認
)


def _k20_known(con):
    bad = 0
    for sw, t, w, h in K20_KNOWN:
        got = con.execute(
            "SELECT d2.word, e.hanja FROM sense_relation r JOIN dict d ON d.id = r.word_id "
            "LEFT JOIN entry e ON e.id = r.target_entry_id LEFT JOIN dict d2 ON d2.id = e.word_id "
            "WHERE r.hidden = 0 AND d.word = ? AND r.target = ?", (sw, t)).fetchall()
        bad += 1 if not got else sum(1 for g in got if g != (w, h))
    return bad


def _xsampa(con):
    sys.path.insert(0, str(paths.ROOT / "ko" / "pipeline"))
    from fix_xsampa_ipa import is_bad
    return sum(1 for (v,) in con.execute("SELECT ipa FROM pronunciation") if is_bad(v))


def _example_tags_bad(con):
    from criteria import bad_example_tags
    return sum(1 for (v,) in con.execute("SELECT tags FROM example WHERE tags IS NOT NULL")
               if bad_example_tags(v))


def _k35_blank(con):
    from backfill_hanja_k35 import classify, ADJUDICATED_REJECT
    blank = set(classify(con)[0]["空白"])
    return len(blank ^ set(ADJUDICATED_REJECT))     # 对称差：多一条、少一条都红


def _en_hangeul_gap(con):
    """英文版未打 tag 的发音形谚文还缺多少行（判据 import 修复脚本的 `gap()`，不重写）。"""
    import importlib.util
    fp = _p2.Path(__file__).resolve().parents[1] / "fixes" / "fill_hangeul_from_en.py"
    spec = importlib.util.spec_from_file_location("_fhfe", fp)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m.gap(con)


_FUNCS = {"@schema_drift": _schema_drift,
          "@en_hangeul_gap": _en_hangeul_gap,
          "@k20_fixpoint": _k20_fixpoint,
          "@k20_known": _k20_known,
          "@k35_blank": _k35_blank,
          "@example_tags_bad": _example_tags_bad,
          "@relation_writer": _relation_writer,
          "@paren_text": _paren_text,
          "@xsampa": _xsampa,
          "@nonexample_rows": _nonexample_rows,
          "@redundant_related": _redundant_related,
          "@audio_filename_leak": _audio_filename_leak,
          "@conj_tie": _conj_tie,
          "@paren_split": _paren_split,
          "@audio_dup": _audio_dup,
          "@foreign_audio": _foreign_audio,
          "@audio_unrelated": _audio_unrelated,
          "@wrong_audio": _wrong_audio,
          "@empty_gloss": _empty_gloss,
          "@zh_trad_edition": lambda con: _zh_trad(con, True),
          "@zh_trad_model": lambda con: _zh_trad(con, False),
          "@b29_decisions": lambda con: _b29_decisions(con)}


def check_brief():
    """→ [(编号, 名称, 说明), ...]，空列表＝全绿。`dbtool` 写库后调用它。"""
    gap = _audit_checks()
    if gap:
        return [(g[0], g[1], g[2]) for g in gap]
    if not paths.DB.exists():
        return []
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    red = []
    try:
        for cid, name, sql, want, why in CHECKS:
            try:
                got = (_FUNCS[sql](con) if sql in _FUNCS
                       else con.execute(sql).fetchone()[0])
            except sqlite3.Error as e:
                red.append((cid, name, "闸自己跑不起来：%s" % e))
                continue
            if got != want:
                red.append((cid, name, "得 %s，期望 %s —— %s" % (got, want, why)))
    finally:
        con.close()
    return red


if __name__ == "__main__":
    red = check_brief()
    if not red:
        print("■ ko 回归闸全绿 ✓（%d 条）" % len(CHECKS))
        sys.exit(0)
    print("🔴 ko 回归闸：%d 条红" % len(red))
    for cid, name, why in red:
        print("   %-4s %s\n        %s" % (cid, name, why))
    if any(c[0] == "R1" for c in red):
        con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
        print("\n   空白页样本：%s" % blank_sample(con, 12))
        con.close()
    sys.exit(1)
