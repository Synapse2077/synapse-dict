#!/usr/bin/env python3
"""**ru 回归闸** —— 过去每一个修复，现在还在不在。2026-10-25（阶段 8）。

    python3 ru/tests/test_no_regression.py
    python3 ru/tests/test_no_regression.py --mutate

`dbtool._regression_check()` **每次写库之后自动调用** `check_brief()`（只报不拦：写库已经 commit）。
它让回归在**产生它的那次写库**上报出来，而不是十天后偶然撞见（用户 2026-08-11：「同一个问题你修了，
隔天修其他问题，你又发现之前的问题又出现了」）。

═══ 与层闸的分工 ═══
层闸查不变量（多半是「= 0」）、要手动跑；回归闸查**修复**、每次写库自动跑、锁**非零的已接受基线**。
⚠️ 只用 SQL 计数（每次写库都跑，必须快）；判据重算是层闸和外锚闸的活。

═══ 🔴 基线规矩：每条非零都在这里带理由，「锁数字不锁名字」（`[[fix-regression-and-gate]]`）═══
数字变了就红，哪怕变好。调任何一个基线都要在 `why` 里写清为什么 —— 否则这就成了掩盖回归的开关。
⭐ **付费数据两条（P5/P8）是这道闸最值钱的**：5b 的 331,639 条、6d 的 292,566 条模型中文，
   一次 `--rebuild` 误操作就能静默清掉（层闸只看比例，比例会跟着分母一起掉）。

═══ ⚠️ 读取路径那一半现在是空的 —— **带锁的豁免**（R0）═══
`[[it-regression-gate]]`：在写入列与读取路径各查一次。ru 的展示层（`packages/dict-core/src/russian.ts`）
**还不存在** ⇒ R0：那个文件一出现而 `READ_PATH` 还空着，当场判红。
"""
import argparse
import shutil
import sqlite3
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import paths                                                    # noqa: E402

F = lambda n: format(n, ",")                                    # noqa: E731
DISPLAY = paths.ROOT / "packages" / "dict-core" / "src" / "russian.ts"
# ══ 读取路径那一半（阶段 9a 补；R0 在 `russian.ts` 出现的那次写库上当场判红、逼出来的）══
# 每条锁**两个数的差额**：写入列总量 − 展示层 WHERE 之后的量。差额是一笔笔有名字的账，变了必须有人解释。
# ⚠️ 只锁展示层那一个数的话，「把 hidden 判据整个关掉」会让它**变大**而不是变小 —— 只有两个数一起看才逮得到。
# 🔴 读取路径 SQL 的 WHERE **抠自 russian.ts 的条件**（hidden = 0／指针的两个条件），不是这里另发明的口径。
# (编号, 名称, 写入列 SQL, 读取路径 SQL, 期望差额, 差额是什么)
READ_PATH = [
    ("RP1", "义项：写入 vs 展示", "SELECT COUNT(*) FROM sense", "SELECT COUNT(*) FROM sense WHERE hidden = 0",
     7939, "藏的义项：zh 指针 4,427／zh 元描述 3,086／只有语体标签 263／没有字母 105／zh 源头乱码 31／"
     "zh 纸质条目洗不出释义 27。2026-11-07 R3 12,779→7,939：zh-s 纸质词典洗出释义 4,881 条放出来"
     "（`criteria.zh_paper_clean`，两轮各 60 条抽读验收），在印的 79 条改藏（元描述／指针／乱码）"),
    ("RP2", "例句：写入 vs 展示", "SELECT COUNT(*) FROM example", "SELECT COUNT(*) FROM example WHERE hidden = 0",
     2057, "构词示意式 1,280／R3 切不开 187／关系元数据 169／同格重复 151／整条是词头 126／其余。"
     "2026-11-11 R3 例句那一半 −429：ru-crit-24 重切判据救回 615 → 187（括号整组定类、中性字符按方向归属，"
     "`example_layer.py --sync`；行集合 +413 #p／−437 #x）。"
     "2026-11-05 R28 +3：vi 版源头残渣 `матерскаяие`／`выходит‚в,`／`посадки`（`criteria.EXAMPLE_JUNK_ADJUDICATED`）"),
    ("RP3", "关系：写入 vs 展示", "SELECT COUNT(*) FROM sense_relation",
     "SELECT COUNT(*) FROM sense_relation WHERE hidden = 0", 244130, "B17 108,451 ＋ 同条目重复 135,679"),
    ("RP4", "录音：写入 vs 展示", "SELECT COUNT(*) FROM audio", "SELECT COUNT(*) FROM audio WHERE hidden = 0",
     167, "张冠李戴 165 ＋ 源头标错/不推荐 2"),
    ("RP5", "词源：写入 vs 展示", "SELECT COUNT(*) FROM etymology", "SELECT COUNT(*) FROM etymology WHERE hidden = 0",
     32113, "fr/vi/pl 第四语言 31,953 ＋ 指针段 157 ＋ 没有字母 3"),
    ("RP6", "读音：写入 vs 展示", "SELECT COUNT(*) FROM pronunciation",
     "SELECT COUNT(*) FROM pronunciation WHERE hidden = 0", 249,
     "源头标错/不推荐 245（P3）＋ 内容不是 IPA 4（P24，B10，2026-10-29）"),
    ("RP7", "指针：证据层 vs 展示的指针", "SELECT COUNT(*) FROM sense_src",
     "SELECT COUNT(*) FROM sense_src WHERE sense_id IS NULL AND (pointer_target IS NOT NULL OR inferred_target IS NOT NULL) "
     "AND ptr_hidden_why IS NULL", 767620,
     "2026-11-05 R32 +2：人工裁决不印的指针 `они`／`нет`（展示层加 `ptr_hidden_why IS NULL`，读取条件跟着改）。"
     "2026-11-02 R22 −400,521：展示层的指针改取 `COALESCE(pointer_target, inferred_target)`，词形页上源头没给目标的指针有 400,521 行反查到了目标（读取条件跟着展示层改）。"
     "2026-11-02 R19 −2：移出不是俄语的词头 `且聽下回分解`（2 条义项证据）。已出版的义项（sense_id 有值）＋ 不出版语言的普通释义证据 ＋ 没有结构目标的指针（R22 形动词页）"),
]

# (编号, 名称, SQL, 期望, 当初怎么坏的／为什么是这个数)
CHECKS = [
    # R22 ＋ 空白词形页（2026-11-02）：词形页指针的**反查目标**（屈折层反查唯一 ＋ 释义点名一致，`criteria` ⑯）。
    #   逐行重算在义项闸 E14（重，只在 sense_src 被写时跑）；这里只锁数 —— 掉了 ⇒ 23 万个词形页又变回空白。
    ("P26", "R22：词形页指针的反查目标（`inferred_target` 有值）",
     "SELECT COUNT(*) FROM sense_src WHERE inferred_target IS NOT NULL", 400521,
     "源头只在释义散文里写原形（`от взбулгачить`／`de Янков`），没给 `form_of`。两个信号一致 400,521 行；"
     "留空：屈折层查不到 2,530／反查不唯一 2,136／两信号不一致 36／释义没点名 15"),
    # R32（2026-11-02）：页面上**照印非三语原文**的指针说明（展示层：`ptr_tags` 有值印中文，否则印 `text`）。
    ("P28", "R32：指针区照印非三语原文的条数（fr 认不全／vi／pl）",
     "SELECT COUNT(*) FROM sense_src WHERE sense_id IS NULL AND lang NOT IN ('zh','en','ru') "
     "AND (pointer_target IS NOT NULL OR inferred_target IS NOT NULL) AND ptr_tags IS NULL AND ptr_zh IS NULL "
     "AND ptr_hidden_why IS NULL", 0,
     "2026-11-02 之前 fr 307,135 条法语说明照印（`Accusatif masculin singulier de Янков.`）。"
     "fr 版说明是闭合词汇拼的模板 ⇒ `criteria.fr_pointer_tags` 解析成标签、展示层用 `RU_INFL_TAG_LABELS` 印中文；"
     "剩下的是 fr 认不全 234（`(inusité)`／`et`／`ou` 并列／散文）＋ vi 901 ＋ pl 67。**只许往下走**。"
     "2026-11-03 1,202 → 40：这 1,202 行按说法去重译成中文（`fixes/translate_r32_pointers.py`，`sense_src.ptr_zh`），"
     "**过了术语核对才落**（术语表推出的应有术语 vs 译文、俄语词逐字照抄、外语原文不许漏进来）；"
     "40 行不过（pl 把中性译成阳性／fr 原文没译完／vi 源头自相矛盾），照印原文"
     "。2026-11-05 40 → 2：38 行人工逐条裁决成标签（`criteria.POINTER_TAGS_ADJUDICATED`，能对上屈折层的 15 行逐条对过），"
     "剩 `они`（源头目标是法语词 `elles`）／`нет`（散文释义），不是语法形式。"
     "2026-11-05 2 → 0（R32 结清，用户确认）：这 2 行不印（`ptr_hidden_why`，P33 锁）"),
    # 读者口径：词形页上**什么释义/指针都印不出来**的（义项闸 E13 只数词元，这批它看不见）
    ("P27", "空白词形页：is_lemma=0、无可出版义项、无可印指针",
     "SELECT COUNT(*) FROM dict d WHERE d.is_lemma = 0 "
     "AND NOT EXISTS (SELECT 1 FROM sense s WHERE s.word_id = d.id AND s.hidden = 0) "
     "AND NOT EXISTS (SELECT 1 FROM sense_src x WHERE x.word_id = d.id AND x.sense_id IS NULL "
     "                AND (x.pointer_target IS NOT NULL OR x.inferred_target IS NOT NULL) AND x.ptr_hidden_why IS NULL)", 3374,
     "2026-11-02 R22 之前约 23 万（13.3 万 fr 版姓氏变格形 ＋ 9.7 万 ru 版形动词/副动词），从来没被数到；"
     "反查目标落库后剩 3,374（屈折层查不到／反查不唯一／两信号不一致的那些）。**只许往下走**"),
    # P33（R32 结清，2026-11-05）：人工裁决不印的指针 —— 清掉理由 ⇒ `они` 页又出一个指向法语词 `elles` 的链接
    ("P33", "R32：人工裁决不印的指针", "SELECT COUNT(*) FROM sense_src WHERE ptr_hidden_why IS NOT NULL", 2,
     "`они`（源头目标指向法语词）／`нет`（法语散文释义）；裁决表 `criteria.POINTER_HIDDEN_ADJUDICATED`"),
    # P34（R25／B31，2026-11-05）：源头给的例句标签（搭配／谚语／口语…）—— 掉了 ⇒ 页面上搭配又与整句例句混着印
    ("P34", "R25：带源头标签的例句", "SELECT COUNT(*) FROM example WHERE tags IS NOT NULL", 1095,
     "en 版 986／zh-t 77／fr 32；`collocation` 867。判据 `criteria.example_tags`（raw_tags 只认逐字白名单）"),
    # P35（R16，2026-11-11）：变格／变位类层 —— 掉了 ⇒ `class` 那 512 种值又没有家（`criteria` ⑪c）
    ("P35", "R16：变格／变位类（en 版 class）", "SELECT COUNT(*) FROM entry_class", 87803,
     "56,985 个 entry、一值一行：名词词干 30,346／名词重音型 32,108／形容词重音码 11,964（＋形容词模板下的名词式词干 11）／"
     "动词变位类 13,374；`class_layer.py --apply` 整表重建（无付费数据）"),
    ("P1", "词元数", "SELECT COUNT(*) FROM dict WHERE is_lemma=1", 368848,
     "2026-11-02 R19 −1：移出不是俄语的词头 `且聽下回分解`（1 个词元）。三次修 is_lemma（ru-crit-9 形动词 62,576／crit-10 姓氏变格 132,938／crit-15 副动词 75,782），"
     "分母虚胖过 42%。**锁数**：判据再动一次它就变，变了必须有人解释"),
    ("P2", "带重音符的词头", "SELECT COUNT(*) FROM dict WHERE instr(word, char(769))>0 OR instr(word, char(768))>0",
     1, "R13 并掉 7 个；剩的 1 个是 `◌́`（维基词典给重音符本身建的条目，重音闸 T11 白名单）"),
    # 🔴 2026-10-29 收窄到「源头标的」：B10 起另有一种藏法（内容不是 IPA，P24），混着数 245 就变 249、两件事分不开
    ("P3", "源头标错的读音藏而不删",
     "SELECT COUNT(*) FROM pronunciation WHERE hidden=1 AND hidden_why IN ('源头标为错误读音','源头标为不推荐')", 245,
     "源头 `неправильно`/proscribed 等；删掉就找不回，清零 hidden 就印给读者"),
    ("P4", "可出版义项", "SELECT COUNT(*) FROM sense WHERE hidden=0", 630612,
     "2026-11-07 R3 ＋4,814：zh-s 纸质词典洗出释义放出 4,881 −在印改藏 79（元描述／指针／乱码／洗不出）"
     "−撤下破例 26（词元有了中文版自己的释义，破例条件不再成立）。2026-11-02 R19 −2：移出不是俄语的词头 `且聽下回分解`（它的 2 条义项）。5a 落库 ＋ 5b 破例 11,496。`--rebuild` 改判据会动它"),
    # 2026-12-21 G170：补 raw-tag 177 条 → 515663→515834；2026-12-22 G171 又补 228 条 → 516062
    ("P5", "🔴 付费：5b+5c 模型中文释义", "SELECT COUNT(*) FROM sense_gloss WHERE src='model:deepseek-v4-flash'", 516062,
     "2026-11-07 R3 −26：撤下的破例义项挂着的模型中文（`translate_glosses.py --prune-xl`；**钱没丢**，"
     "译文仍在 `xl-` 答案文件里按 `sense_src.id` 存，页面再变空白时 `--load` 原样收回）。5b 331,639（≈106 元）＋ 5c 184,050（2026-10-26，≈59 元，答案 `ru-C1`/`en-C1`）。**少一条都是付费数据丢了**"
     "（答案文件在 `data/work/ru/gloss_zh/`，可按 id 回收）"),
    ("P6", "破例义项", "SELECT COUNT(*) FROM sense s WHERE EXISTS (SELECT 1 FROM sense_src x WHERE x.sense_id=s.id "
     "AND x.lang IN ('fr','vi','pl'))", 11470, "2026-11-07 R3 −26：这些词元有了 zh-s 洗出来的释义、不再是空白页 ⇒ 按同一条规则撤下。用户 2026-10-23 拍板：fr/vi/pl 证据只在空白页词元上出版、只挂模型中文"),
    ("P7", "破例义项挂在没有字母的证据上", "SELECT COUNT(*) FROM sense_src x JOIN sense s ON s.id=x.sense_id "
     "WHERE x.lang IN ('fr','vi','pl') AND x.text NOT GLOB '*[A-Za-zА-яЁё0-9]*'", 0,
     "5b 那一跤：破例盘子漏过判据，55 条 `:` 证据被模型照词头盲推，义项闸 E4 拦下、已撤"),
    ("P8", "🔴 付费：6d 模型中文例句", "SELECT COUNT(*) FROM example_gloss WHERE src='model:deepseek-v4-flash'", 292595,
     "≈108 元。2026-11-11 R3 例句那一半 −33：zh-s 重切修好后（`` `ёо́дку``→`Ло́дку`、俄文尾巴上的分项编号 `1)` 归回中文等）与别版同句一字不差 ⇒ "
     "源头中文替换模型中文（R24 定的源头优先，用户 11-11 同意）；模型原话仍在答案文件。答案文件 `data/work/ru/example_zh/{all,redo}.jsonl`。2026-11-05 R28 +57：形状不过的 66 条人读裁决"
     "（36 条原样放行／21 条人工改译 `translate_examples.R28_FIXED`；6 条不需要译文、3 条残渣隐藏）。2026-10-25 R24：292,566 −1（3806 出处搬走后与 zh-t "
     "一句一字不差 ⇒ 源头中文替换模型中文）＋6（出处搬走后行数对上、从答案文件免费落库，R28 的 6 条）"),
    ("P9", "同句借中文", "SELECT COUNT(*) FROM example_gloss WHERE src LIKE '%:同句'", 11867,
     "6a：同词形一字不差的句子借 zh 版的中文（例句闸 X9 逐条找出处）；R24 +1（3806）；2026-11-11 R3 +33（即 P8 那 33 条）"),
    ("P10", "删节号被剥成句点", "SELECT COUNT(*) FROM example WHERE text LIKE '...%' AND text_pub LIKE '. %'", 0,
     "6a 第一版判据把 НКРЯ 的 `...` 当垃圾剥成 `.`（抽读逮到）"),
    ("P11", "zh-s 纸质词典重切成对", "SELECT COUNT(*) FROM example WHERE src_ref LIKE '%#p%'", 9467,
     "R3 的例句那一半：按文字交界重切（抽读 60/60）。数变了 ⇒ 重切判据被动过。"
     "2026-11-11 ru-crit-24 +404：切不开的 176 个义项救回 409 对，`катать` 在义项号 ⑼ 截掉 1 对，"
     "`@` 模板残渣 3 个义项整义项不收（−4）"),
    ("P12", "构词示意式不当例句印", "SELECT COUNT(*) FROM example WHERE hidden_why='构词示意式（词缀页，不是句子）'", 1280,
     "en 版词缀页 `на- + идти → найти`"),
    ("P13", "张冠李戴录音藏", "SELECT COUNT(*) FROM audio WHERE hidden_why LIKE '录音文件名里的词%'", 165,
     "判据三版（1,282→235→165）；第三版的源头第二信号放出 70 条同音/异写，`form_of` 有意不算"),
    ("P14", "B12：同一文件一个词形多行", "SELECT COUNT(*) FROM (SELECT 1 FROM audio GROUP BY word_id, commons_key "
     "HAVING COUNT(*)>1)", 0, "按 url 去重会让 40% 的重复落库（两个按钮播同一个文件）"),
    ("P15", "出版词源里有 `??`", "SELECT COUNT(*) FROM etymology WHERE hidden=0 AND COALESCE(text_pub,text) LIKE '%??%'",
     0, "ru 版 29.6 万段 `От ??` 占位 ＋ 1,777 段行内残留"),
    ("P16", "ru 版可出版词源", "SELECT COUNT(*) FROM etymology WHERE hidden=0 AND src='ru-edition'", 158114,
     "清洗后为空的不落库（源头没给）；数变了 ⇒ 占位判据被动过"),
    ("P17", "ru 版的 related 仍是 related", "SELECT COUNT(*) FROM sense_relation WHERE kind='related' "
     "AND src='ru-edition'", 0, "R1：ru 版 `related` 是构词词族，落 `word_family`"),
    ("P18", "可出版构词词族", "SELECT COUNT(*) FROM sense_relation WHERE kind='word_family' AND hidden=0", 4152020,
     "R1 结清时的数"),
    ("P19", "fr/vi/pl 词源出版了", "SELECT COUNT(*) FROM etymology WHERE hidden=0 AND src IN "
     "('fr-edition','vi-edition','pl-edition')", 0, "三语方针"),
    ("P20", "体对", "SELECT COUNT(*) FROM sense_relation WHERE kind='aspect_pair' AND hidden=0", 16483,
     "按字段分支（en/zh 的 forms）；`noun-from-verb` 不收"),
    # 2026-11-03 R18（ru-crit-21）：6,387,251 → 6,387,345（+94，0 行消失）：不换行连字符／软连字符／拉丁 ë／
    #   词头自带的希腊字母与破折号放行（`ВИЧ-диссидент`、`берёза`、`α-частица`、`конденсат Бозе — Эйнштейна`）。
    ("P21", "屈折层行数", "SELECT COUNT(*) FROM inflection", 6387345, "阶段 3；数变了 ⇒ 屈折判据或词元判据被动过"),
    # R18（2026-11-03）：被拒的合法屈折形放行之后，两个方向用**常量样本**锁 —— 该收的在（不换行连字符／希腊字母／
    #   破折号专名／拉丁 ë），戏谑拼写（`Микро$офт`／`Роᛋᛋия`）的变格**不许**跟着进来（第一版判据宽到收了它们 20 行）。
    # R15②（2026-11-03）：源头把一条谚语的带重音拼写按逗号拆成多行，`criteria.rejoin_fragments` 按行序拼回
    #   （仍过「剥重音 ＝ 词头」那个等式）⇒ 95 个原来一条重音都没有的词条有了。常量样本锁。
    ("P30", "R15②：拼回的谚语重音写法还在（样本）",
     "SELECT COUNT(*) FROM entry e JOIN dict d ON d.id=e.word_id WHERE d.word IN ('око за око, зуб за зуб',"
     "'куй железо, пока горячо','в гостях хорошо, а дома лучше') AND e.stressed LIKE '%,%' AND e.stressed LIKE '%́%'", 3,
     "变小 ⇒ 重音层重跑时没拼（`stress_layer` 的 `flush()` 被拿掉，或判据改回逐行判）"),
    # R15①（2026-11-03）：拉丁同形字冒充西里尔（fr 版 `Лéнин`）换回去、仍过等式 ⇒ 1,023 个词条有了重音写法；
    #   污染行修出来的候选排在同档正常候选之后（第一版没排，`частиковый` 的主行被顶成 `ча́стиковый`）。两个方向各一个样本。
    #   期望 6 ＝ `Ленин` 的 9 个 entry（一源一个）里印 `Ле́нин` 的 5 个 ＋ `частиковый` 那 1 个（2026-11-03 实测）。
    ("P31", "R15①：同形字修复还在（`Ле́нин`），且没顶掉正常主行（`частико́вый`）",
     "SELECT (SELECT COUNT(*) FROM entry e JOIN dict d ON d.id=e.word_id WHERE d.word='Ленин' AND e.stressed='Ле́нин')"
     " + (SELECT COUNT(*) FROM entry e JOIN dict d ON d.id=e.word_id WHERE d.word='частиковый' AND e.stressed='частико́вый')", 6,
     "变小 ⇒ 同形字修复被撤（`_repairs` 末一步），或污染行又排到了正常候选前面（`stress_layer` 的排序键）"),
    ("P29", "R18：合法屈折形样本在、戏谑拼写的变格不在",
     "SELECT CASE WHEN j = 0 THEN p ELSE -j END FROM (SELECT (SELECT COUNT(*) FROM inflection WHERE form IN "
     "('ВИЧ-диссидента','α-частицы','конденсата Бозе — Эйнштейна','берёзой')) p, (SELECT COUNT(*) FROM inflection i "
     "JOIN entry e ON e.id=i.entry_id JOIN dict d ON d.id=e.word_id WHERE d.word IN ('Микро$офт','Роᛋᛋия')) j)", 14,
     "变小 ⇒ 归一或白名单被撤；负数 ⇒ 戏谑拼写的变格进来了（白名单又宽回「词头里有的字符都放行」）"),
    ("P22", "R29：中文简体出版正文", "SELECT (SELECT COUNT(*) FROM sense_gloss WHERE text_pub IS NOT NULL)"
     "+(SELECT COUNT(*) FROM example_gloss WHERE text_pub IS NOT NULL)"
     "+(SELECT COUNT(*) FROM sense_src WHERE text_pub IS NOT NULL)", 139071,
     "2026-12-31 ru-crit-27：标签转 sense_tag 后 1 条模型中文的 text_pub 与 text 相同、不再需要（139,072→139,071）；"
     "2026-11-11 R3 −1：`обернуть` 的 `@обертка@ 名词 包` 是模板残渣、整义项不收，它的 B30 改译出版列跟着没了（P25 退役名册）。2026-11-07 R3 −4：zh-s 洗掉纸质残渣后 4 行本身就是简体、不再需要出版列（`zh_pub.py` 清空 4 条）。2026-11-03 R33 −1：sense_gloss 1081521（格陵兰岛）旧译文带繁体、出版列是「格陵兰岛[1]及…」，重译成纯简体后 `zh_pub` 不再需要出版列"
     "（对照 15:24 备份，三张表只有这一行变了）。2026-11-02 R19 −4：移出不是俄语的词头 `且聽下回分解`（2 条 sense_gloss ＋ 2 条 sense_src 的简体出版列）。2026-10-30 B30 ＋894：中文版错译的改译 2,685 行写进 `text_pub`，其中 894 行原来没有出版正文（原文已是简体）。"
     "2026-10-25 `zh_pub.py`：释义 25,920（5c 新译文里模型漏转的繁体 ＋52）＋ 例句译文 16,883（R24 借来的 3806 ＋1）＋ 指针说明 95,385；掉了 ⇒ 页面回到繁简混排"),
    ("P23", "R29：「覆上」没被改成「复上」", "SELECT (SELECT COUNT(*) FROM sense_gloss WHERE lang='zh' AND "
     "COALESCE(text_pub,text) LIKE '%覆上%')+(SELECT COUNT(*) FROM example_gloss WHERE lang='zh' AND "
     "COALESCE(text_pub,text) LIKE '%覆上%')", 92,
     "6d 回收时整段 OpenCC t2s 把 23 条「覆上（盖）」改成「复上」（OpenCC 短语表的古义），已从答案文件改回；5c 新译文里又有 23 处正确的「覆上」（69→92）；"
     "少了 ⇒ 有人又整段 t2s 了"),
    ("P24", "内容不是 IPA 的读音藏而不印（B10）",
     "SELECT COUNT(*) FROM pronunciation WHERE hidden=1 AND hidden_why='不是 IPA（B10）'", 4,
     "`criteria.NOT_IPA`（十门同一份判据）：`сердечный → 5`、`во → v0` ×2、两条读音粘成一串夹 `0`。"
     "少了 ⇒ 判据被放松或有人清零 hidden；多了 ⇒ 源头新来了，逐条看过再改数"),
]
# R0c：中文的读取路径必须读 `text_pub`（R29）—— 这几段在 russian.ts 里抠不到 ⇒ 展示层回到繁体原文
ZH_READ = ("COALESCE(g.text_pub, g.text) FROM sense s JOIN sense_gloss g",
           "COALESCE(g.text_pub, g.text) AS text, g.src FROM sense_gloss g",
           "COALESCE(text_pub, text) FROM example_gloss WHERE example_id = x.id AND lang = 'zh'",
           # R22（2026-11-02）：指针查询的目标列改成 COALESCE(pointer_target, inferred_target) 换了行 ⇒ 锚只取说明那一段
           "COALESCE(x.text_pub, x.text) AS text, x.src,\n")
# 🔴🔴 2026-10-30（B23 那一类）：原来是 `["R0"] + [c[0] for c in CHECKS] + …` —— **从检查列表推出来的**，
#    于是从 CHECKS 里删掉一条，花名册跟着少一条，`roster_check` 照样对得上：它只逮得到「列表里有而没跑」，
#    逮不到「整条被删了」（vi 栽过的正是后者：P12/P13 被整段替换切走，正常跑报全绿）。
#    ⇒ 独立写死。加一条检查 ⇒ 这里也要加，不加就红 —— 那正是它存在的理由（`[[expectation-must-be-declared]]`）。
ROSTER = ["R0",
          "P26", "P28", "P27", "P33", "P34", "P35",   # 2026-11-02 R22／R32：在 CHECKS 最前面（花名册按输出顺序比对）；P33 2026-11-05
          "P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8", "P9", "P10", "P11", "P12",
          "P13", "P14", "P15", "P16", "P17", "P18", "P19", "P20", "P21", "P30", "P31", "P29", "P22", "P23", "P24", "P25", "P32",
          "RP1", "RP2", "RP3", "RP4", "RP5", "RP6", "RP7",
          "R0b", "R0c"]


# P25 的退役名册：B30 改译挂着的译文行被判据**合法删掉**的，逐条点名 + 理由。
B30_RETIRED = {
    32580: "2026-11-11 R3 ru-crit-24：`обернуть` 的 `` `ёе́бедь ～у́@обертка@ ⇒ 名词 包 `` 是别的词典的模板残渣，"
           "俄文段有 `@` ⇒ 整义项不收（B30 当时把它「改译」成「名词 包皮」）",
}


def run_all(con):
    """→ [(编号, 名称, 实测, 期望, 理由)]"""
    out = []
    # R0：读取路径那一半的带锁豁免
    out.append(("R0", "展示层出现而读取路径没补", 1 if (DISPLAY.exists() and not READ_PATH) else 0, 0,
                "`%s` 一出现就必须补 READ_PATH（写入列 vs 展示层 WHERE 的差额）" % DISPLAY.name))
    for cid, name, sql, want, why in CHECKS:
        out.append((cid, name, con.execute(sql).fetchone()[0], want, why))
    # P25（B30，2026-10-30）：两层判官都判错的改译必须是读者看到的那一句 —— `zh_pub` 重跑、有人清空 `text_pub` 都会让错译回来
    from pipeline.judge_zh_edition_examples import fixes as _b30
    from pipeline import criteria as _crit
    fx = _b30(con)
    pub = {i: (t, sr) for i, t, sr in con.execute(
        "SELECT id, COALESCE(text_pub, text), src FROM example_gloss WHERE lang='zh' AND id IN (%s)"
        % (",".join(map(str, fx)) or "NULL"))}
    # 退役名册：改译挂着的那行**被判据合法删掉**的，逐条点名（不许写成「行不在就不算」—— 那样误删就看不见了）。
    #   名册里的 id 必须**真的不在库里**，否则同样算红。
    retired = B30_RETIRED
    out.append(("P25", "B30：中文版错译的改译没印出来", sum(1 for i, t in fx.items() if i not in retired and (
                i not in pub or pub[i][0] != _crit.zh_simp(t, pub[i][1]))) + sum(1 for i in retired if i in pub), 0,
                "2,685 行（两层判官都判错 1,465 ＋ 同句借用跟着改 1,220）；红 ⇒ 读者看回「建造房屋」那种错译。"
                "退役 %d 条见 `B30_RETIRED`" % len(retired)))
    # P32（R33，2026-11-03）：读者看到的模型中文里还带义项编号 `[1]`／`［1］`／`[I.1]`／`[1, 2]`
    #   判据 import `criteria.SENSE_REF`（与修复脚本同一个）；库里留着化学命名 `[4,5-d]`／出处 `[ГОСТ …]` 等 ⇒ 基线 0 本身是反向控制
    out.append(("P32", "R33：模型中文释义里印着义项编号", sum(1 for (t,) in con.execute(
        "SELECT COALESCE(z.text_pub, z.text) FROM sense s JOIN sense_gloss z ON z.sense_id = s.id AND z.lang = 'zh' "
        "AND z.src LIKE 'model:%' WHERE s.hidden = 0") if _crit.SENSE_REF.search(t)), 0,
        "ru 版 `червя [1.]`＝前一个词的第 n 义，机翻照抄（`〈植〉[1]的果实`／`工厂［1］的建筑物`）。"
        "745 条重译（`fixes/retranslate_r33_footnotes.py`）＋ 第一版判据漏的 42 条直接剥（全角／`[I.1]`／`[1, 2]`）"))
    for cid, name, wsql, rsql, want, why in READ_PATH:
        out.append((cid, name, con.execute(wsql).fetchone()[0] - con.execute(rsql).fetchone()[0], want, why))
    # R0b：READ_PATH 的读取路径条件必须**真的出现在 russian.ts 里**（抠不到 ⇒ 展示层换了口径而这里没跟）
    if DISPLAY.exists():
        ts = DISPLAY.read_text(encoding="utf-8")
        miss = [c for c, _n, _w, r, _e, _y in READ_PATH
                if r.split("WHERE", 1)[1].strip().split(" AND ")[0] not in ts]
        out.append(("R0b", "读取路径条件在 russian.ts 里找不到", len(miss), 0, "找不到的：%s" % miss))
        zmiss = [z for z in ZH_READ if z not in ts]
        out.append(("R0c", "中文读取路径不读简体 text_pub", len(zmiss), 0, "找不到的：%s" % zmiss))
    return out


def check_brief():
    """给 `dbtool` 用：→ **[(编号, 名称, 说明)]**，空列表＝全绿。🔴 元数必须是 3（vi 的第一版写成 2，报警时自己炸了）。"""
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    try:
        return [(cid, name[:36], "实测 %s，期望 %s" % (F(got), F(want)))
                for cid, name, got, want, _why in run_all(con) if got != want]
    finally:
        con.close()


def roster_check(rows):
    got = [r[0] for r in rows]
    if got != ROSTER:
        return ["花名册对不上：多 %s ／ 少 %s" % (sorted(set(got) - set(ROSTER)), sorted(set(ROSTER) - set(got)))]
    return []


def report():
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    try:
        rows = run_all(con)
    finally:
        con.close()
    print("■ 回归闸（ru 阶段 8）—— 花名册 %d 条" % len(ROSTER))
    red = 0
    for cid, name, got, want, why in rows:
        ok = got == want
        red += not ok
        print("   %s %-4s %-30s 实测 %12s ／ 期望 %12s%s" % ("✅" if ok else "🔴", cid, name, F(got), F(want),
                                                       "" if ok else "  —— " + why))
    rb = roster_check(rows)
    for b in rb:
        print("   🔴🔴 花名册自检：" + b)
    print("■ %s" % ("全绿 ✓（过去的修复都还在）" if not red and not rb else "%d 条红" % (red + len(rb))))
    return red + len(rb)


def _mutations():
    """每条一个注入，只许它自己红（回归闸的检查彼此独立：都是单表计数）。"""
    return [
        ("R0", "展示层文件出现而 READ_PATH 为空", None),
        ("P1", "一个屈折形被标回词元", "UPDATE dict SET is_lemma=1 WHERE id=(SELECT MIN(id) FROM dict WHERE is_lemma=0)"),
        ("P2", "一个词头带上重音符", "UPDATE dict SET word=word||char(769) WHERE id=(SELECT MIN(id) FROM dict "
         "WHERE is_lemma=0)"),
        ("P3", "藏的读音被放出来", "UPDATE pronunciation SET hidden=0 WHERE id=(SELECT MIN(id) FROM pronunciation "
         "WHERE hidden=1 AND hidden_why IN ('源头标为错误读音','源头标为不推荐'))"),
        ("P24", "一条「不是 IPA」的读音被放出来", "UPDATE pronunciation SET hidden=0 WHERE id=(SELECT MIN(id) "
         "FROM pronunciation WHERE hidden_why='不是 IPA（B10）')"),
        ("P4", "一条可出版义项被藏", "UPDATE sense SET hidden=1 WHERE id=(SELECT MIN(id) FROM sense WHERE hidden=0)"),
        ("P5", "删一条付费中文释义", "DELETE FROM sense_gloss WHERE id=(SELECT MIN(id) FROM sense_gloss WHERE "
         "src='model:deepseek-v4-flash')"),
        ("P6", "一条破例义项的证据脱钩", "UPDATE sense_src SET sense_id=NULL WHERE id=(SELECT MIN(id) FROM sense_src "
         "WHERE lang='fr' AND sense_id IS NOT NULL)"),
        ("P7", "一条破例证据的文本变成标点", "UPDATE sense_src SET text=':' WHERE id=(SELECT MIN(id) FROM sense_src "
         "WHERE lang='fr' AND sense_id IS NOT NULL)"),
        ("P8", "删一条付费中文例句", "DELETE FROM example_gloss WHERE id=(SELECT MIN(id) FROM example_gloss WHERE "
         "src='model:deepseek-v4-flash')"),
        ("P9", "删一条借来的中文", "DELETE FROM example_gloss WHERE id=(SELECT MIN(id) FROM example_gloss WHERE "
         "src LIKE '%:同句')"),
        ("P10", "删节号被剥成句点", "UPDATE example SET text_pub='. '||substr(text,5) WHERE id=(SELECT MIN(id) FROM "
         "example WHERE text LIKE '...%')"),
        ("P11", "一对 zh-s 重切行被删", "DELETE FROM example WHERE id=(SELECT MIN(id) FROM example WHERE src_ref LIKE '%#p%') "
         "AND id NOT IN (SELECT example_id FROM example_gloss WHERE src LIKE '%:同句' OR src LIKE 'model:%')"),
        ("P12", "构词示意式被放出来", "UPDATE example SET hidden=0, hidden_why=NULL WHERE id=(SELECT MIN(id) FROM "
         "example WHERE hidden_why='构词示意式（词缀页，不是句子）')"),
        ("P13", "一条张冠李戴录音被放出来", "UPDATE audio SET hidden=0, hidden_why=NULL WHERE id=(SELECT MIN(id) FROM "
         "audio WHERE hidden_why LIKE '录音文件名里的词%')"),
        ("P14", "B12 复发", "INSERT INTO audio(word_id,entry_id,url,commons_key,hidden,hidden_why,src) SELECT word_id,"
         "entry_id,url||'«变异»',commons_key,1,'«变异»',src FROM audio LIMIT 1"),
        ("P15", "占位回到出版词源", "UPDATE etymology SET text_pub=COALESCE(text_pub,text)||' ??' WHERE id=(SELECT MIN(id) "
         "FROM etymology WHERE hidden=0 AND src='en-edition')"),
        ("P16", "一段 ru 版词源被藏", "UPDATE etymology SET hidden=1, hidden_why='«变异»' WHERE id=(SELECT MIN(id) FROM "
         "etymology WHERE hidden=0 AND src='ru-edition')"),
        ("P17", "一条词族退回 related", "UPDATE sense_relation SET kind='related' WHERE id=(SELECT MIN(id) FROM "
         "sense_relation WHERE kind='word_family' AND hidden=1)"),
        ("P18", "一条可出版词族被藏", "UPDATE sense_relation SET hidden=1, hidden_why='«变异»' WHERE id=(SELECT MIN(id) "
         "FROM sense_relation WHERE kind='word_family' AND hidden=0)"),
        ("P19", "fr 版词源被放出来", "UPDATE etymology SET hidden=0, hidden_why=NULL WHERE id=(SELECT MIN(id) FROM "
         "etymology WHERE src='fr-edition')"),
        ("P20", "一条体对被删", "DELETE FROM sense_relation WHERE id=(SELECT MIN(id) FROM sense_relation WHERE "
         "kind='aspect_pair' AND hidden=0)"),
        ("P21", "删一行屈折", "DELETE FROM inflection WHERE id=(SELECT MIN(id) FROM inflection)"),
        # 读取路径：插一行**藏着的**合成行 ⇒ 写入总量 +1、展示量不变 ⇒ 只有差额那条红
        ("RP1", "插一条藏着的义项", "INSERT INTO sense(id,word_id,entry_id,rank,hidden,hidden_why) "
         "SELECT -1,word_id,entry_id,0,1,'«变异»' FROM sense LIMIT 1"),
        ("RP2", "插一条藏着的例句", "INSERT INTO example(id,word_id,entry_id,sense_id,text,text_pub,ref,hidden,hidden_why,"
         "src,src_ref) SELECT -1,word_id,entry_id,NULL,'«变异»',NULL,NULL,1,'«变异»',src,'«变异»' FROM example LIMIT 1"),
        ("RP3", "插一条藏着的关系", "INSERT INTO sense_relation(id,word_id,entry_id,sense_id,kind,target,hidden,hidden_why,"
         "src,src_ref) SELECT -1,word_id,entry_id,NULL,'«变异»','«变异»',1,'«变异»',src,'«变异»' FROM sense_relation LIMIT 1"),
        ("RP4", "插一条藏着的录音", "INSERT INTO audio(id,word_id,entry_id,url,commons_key,hidden,hidden_why,src) "
         "SELECT -1,word_id,entry_id,url||'«变异»','«变异»',1,'«变异»',src FROM audio LIMIT 1"),
        ("RP5", "插一段藏着的词源", "INSERT INTO etymology(id,word_id,entry_id,etym_no,etym_sub,text,src_field,hidden,"
         "hidden_why,src,src_ref) SELECT -1,word_id,entry_id,etym_no,etym_sub,'«变异»',src_field,1,'«变异»',src,'«变异»' "
         "FROM etymology WHERE src='fr-edition' LIMIT 1"),
        ("RP6", "插一条藏着的读音", "INSERT INTO pronunciation(id,word_id,entry_id,ipa,dialect,notation,tags,hidden,"
         "hidden_why,src,src_ref) SELECT -1,word_id,entry_id,'«变异»',dialect,notation,NULL,1,'«变异»',src,'«变异»' "
         "FROM pronunciation WHERE hidden=1 LIMIT 1"),
        ("RP7", "插一条已出版义项的证据", "INSERT INTO sense_src(id,word_id,entry_id,sense_id,lang,text,pointer_target,src,"
         "src_ref) SELECT -1,word_id,entry_id,sense_id,lang,'«变异»',NULL,src,'«变异»' FROM sense_src "
         "WHERE sense_id IS NOT NULL LIMIT 1"),
        ("P22", "一条指针说明的简体出版正文被清空", "UPDATE sense_src SET text_pub=NULL WHERE id=(SELECT MIN(id) "
         "FROM sense_src WHERE text_pub IS NOT NULL)"),
        ("P23", "一条「覆上」又被改成「复上」", "UPDATE example_gloss SET text=replace(text,'覆上','复上') WHERE id=("
         "SELECT MIN(id) FROM example_gloss WHERE text_pub IS NULL AND text LIKE '%覆上%')"),
        ("P26", "清掉一个词形页的反查目标（`взбулгаченный` 又印不出「взбулгачить 的形动词」）",
         "UPDATE sense_src SET inferred_target=NULL WHERE id=(SELECT x.id FROM sense_src x JOIN dict d ON d.id=x.word_id "
         "WHERE d.word='взбулгаченный' AND x.inferred_target IS NOT NULL LIMIT 1)"),
        ("P28", "清掉一条 fr 指针的标签（页面回到印法语原文）",
         "UPDATE sense_src SET ptr_tags=NULL WHERE id=(SELECT MIN(id) FROM sense_src WHERE ptr_tags IS NOT NULL)"),
        ("P30", "一条拼回的谚语重音写法被清空（`око за око, зуб за зуб` 又没有重音）",
         "UPDATE entry SET stressed=NULL WHERE word_id=(SELECT id FROM dict WHERE word='око за око, зуб за зуб')"),
        ("P31", "污染行修出来的候选顶掉正常主行（`частиковый` 印成 `ча́стиковый`）",
         "UPDATE entry SET stressed='ча́стиковый' WHERE word_id=(SELECT id FROM dict WHERE word='частиковый')"),
        ("P29", "删掉一行放行的屈折形（`ВИЧ-диссидента` 又被当残渣拒掉）",
         "DELETE FROM inflection WHERE id=(SELECT MIN(id) FROM inflection WHERE form='ВИЧ-диссидента')"),
        ("P27", "插一个什么都没挂的词形页",
         "INSERT INTO dict(word,word_norm,entry_type,is_lemma) VALUES('«变异»','«变异»','word',0)"),
        ("P25", "一条 B30 改译的出版正文被清空（`давать напрокат` 回到「租用」）",
         "UPDATE example_gloss SET text_pub=NULL WHERE id=43531"),
        ("P32", "一条模型中文释义又带上全角义项编号（`завод`「工厂［1］的建筑物」那一类）",
         "UPDATE sense_gloss SET text=text||'［1］' WHERE id=(SELECT MIN(z.id) FROM sense_gloss z JOIN sense s "
         "ON s.id=z.sense_id WHERE s.hidden=0 AND z.lang='zh' AND z.src LIKE 'model:%' AND z.text_pub IS NULL)"),
        ("P33", "清掉一条不印指针的理由（`они` 页又出指向法语词 `elles` 的链接）",
         "UPDATE sense_src SET ptr_hidden_why=NULL WHERE id=(SELECT MIN(id) FROM sense_src WHERE ptr_hidden_why IS NOT NULL)"),
        ("P34", "清掉一条例句的源头标签（`без обиняков` 不再标「搭配」那一类）",
         "UPDATE example SET tags=NULL WHERE id=(SELECT MIN(id) FROM example WHERE tags IS NOT NULL)"),
        ("P35", "删一行变格/变位类（`дед` 的 accent-c 那一类多值被压掉）",
         "DELETE FROM entry_class WHERE id=(SELECT MIN(id) FROM entry_class)"),
        ("R0b", "展示层换了口径（russian.ts 里没有 hidden = 0 了）", "DISPLAY"),
        ("R0c", "展示层的中文回到读 text（不读 text_pub）", "DISPLAY_ZH"),
    ]


# 变异的**已声明连带红**（先跑看实际、逐条核过再写）。🔴 补了读取路径 RP1–RP7 之后，「每条只许它自己红」不再成立 ——
#    RP 锁的就是「写入 − 展示」的差额，任何「藏/放出一行」的变异都**必然**同时动它，这正是两个数一起锁的意义。
ALSO = {
    "P3": {"RP6"}, "RP6": {"P3"},          # 藏着的读音：P3 数 hidden=1、RP6 数差额 —— 同一批行
    "P24": {"RP6"},
    "P25": {"P22"},                        # 清空一条出版正文 ⇒ 简体出版正文总数 −1                        # B10 那 4 条也在 RP6 的差额里
    "P4": {"RP1"},                         # 藏一条义项 ⇒ 差额 +1
    "P33": {"P28", "RP7"},                 # 放出一条不印的指针 ⇒ 照印法语原文 +1、读取差额 −1
    "P12": {"RP2"},                        # 放出构词示意式 ⇒ 差额 −1
    "P13": {"RP4"}, "P14": {"RP4"},        # 录音放出/多插一行藏着的
    "P16": {"RP5"}, "P19": {"RP5"},        # 词源藏/放
    "P18": {"RP3"},                        # 藏一条词族
    # 假的 russian.ts 一行源码都没有 ⇒ 中文读取路径（R0c）必然一起找不到
    "R0": {"R0c"}, "R0b": {"R0c"},
    "P26": {"RP7", "P27"},
    "P29": {"P21"},                        # 删一行屈折形 ⇒ 总行数 −1                 # 清掉 взбулгаченный 的反查目标 ⇒ 展示差额 +1、它又成了空白词形页
}


def mutate():
    global DISPLAY
    if report():
        print("\n🔴 基线就不绿，先修基线")
        return 1
    real = paths.DB
    fails = []
    muts = _mutations()
    print("\n■ 变异验证（%d 条，跑在库的副本上；连带红必须逐条声明）" % len(muts))
    with tempfile.TemporaryDirectory() as td:
        cp = Path(td) / real.name
        for cid, why, sql in muts:
            shutil.copy2(real, cp)
            paths.DB = cp
            saved = DISPLAY
            try:
                if sql == "DISPLAY_ZH":         # R0c：真文件，只把中文读取路径换回读 text
                    fake = Path(td) / "russian.ts"
                    fake.write_text(saved.read_text(encoding="utf-8").replace("text_pub, g.text", "text, g.text")
                                    .replace("COALESCE(text_pub, text) FROM example_gloss", "text FROM example_gloss")
                                    .replace("x.text_pub, x.text) AS text, x.src, x.pointer", "x.text, x.text) AS text"
                                             ", x.src, x.pointer"), encoding="utf-8")
                    DISPLAY = fake
                elif sql is None or sql == "DISPLAY":
                    fake = Path(td) / "russian.ts"
                    fake.write_text("// «变异»", encoding="utf-8")
                    DISPLAY = fake
                    if sql == "DISPLAY":       # R0b：文件在、READ_PATH 不空，但条件在源码里找不到
                        pass
                    else:                      # R0：文件在而 READ_PATH 为空
                        globals()["READ_PATH"], saved_rp = [], READ_PATH
                else:
                    con = sqlite3.connect(cp)
                    con.execute(sql)
                    changed = con.total_changes
                    con.commit()
                    con.close()
                    # 🔴 2026-11-05（例句闸 X7 栽过）：注入 0 行 ＝ 空操作 —— 单独判死，不报成「没逮到」
                    if not changed:
                        print("   🔴🔴 %-4s **注入是空操作**（0 行被改，前提已不成立）—— %s" % (cid, why))
                        fails.append(cid)
                        continue
                got = {c for c, _n, _w in check_brief()}
                if cid in got and not (got - {cid} - ALSO.get(cid, set())):
                    print("   ✅ %-4s %s" % (cid, why))
                elif cid in got:
                    print("   🔴 %-4s 逮到了，**但还有别的红 %s** —— %s" % (cid, sorted(got - {cid}), why))
                    fails.append(cid)
                else:
                    print("   🔴🔴 %-4s **没逮到**（红的是 %s）—— %s" % (cid, sorted(got), why))
                    fails.append(cid)
            finally:
                DISPLAY = saved
                if sql is None:
                    globals()["READ_PATH"] = saved_rp
                paths.DB = real
    # 花名册自检自己的变异（B23 那一类，2026-10-30）：一条检查**整条被删**，花名册必须报「少了它」。
    #    原来 ROSTER 从 CHECKS 推出来，这条变异会空过 —— 这里每次都证明一遍它没有退回去。
    con = sqlite3.connect("file:%s?mode=ro" % real, uri=True)
    try:
        rows = run_all(con)
    finally:
        con.close()
    gone = rows[len(rows) // 2][0]
    caught = bool(roster_check([r for r in rows if r[0] != gone]))
    print("   %s 花名册  删掉一整条检查（%s）%s" % ("✅" if caught else "🔴🔴", gone, " → 判红" if caught else " —— **没逮到**"))
    if not caught:
        fails.append("ROSTER")
    if report():
        print("\n🔴🔴 反控制失败：真库基线不绿了")
        return 1
    print("\n%s" % ("■ 变异验证全过 ✓，反控制：真库基线仍全绿" if not fails else "🔴 %d 条没过：%s" % (len(fails), fails)))
    return 1 if fails else 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mutate", action="store_true")
    a = ap.parse_args()
    return mutate() if a.mutate else (1 if report() else 0)


if __name__ == "__main__":
    raise SystemExit(main())
