#!/usr/bin/env python3
"""古谚文（옛한글）兜底字体：从十门库里收出韩语旧字母/声调点，切成按需下载的小字体；同一份文件也是闸。

═══ 缺陷 ═══
2026-12-23 用户看 `아름답다` / `걷다` / `사랑` 的词源与其余词源：中世韩语的 `아ᄅᆞᆷ〮답다〮`
在页面上显示成 `아□□□답□`。无头 Chrome 实测平台字体：`.etym-text` 的字体栈
`Georgia, …, 'SD Rare Han', serif` 落到 Georgia-Italic + AppleMyungjo，而 AppleMyungjo
缺 43 个码点（`ᆞ` U+119E、声调点 `〮` U+302E/`〯` U+302F、旧初声/中声/终声…）。
`SD Rare Han` 只切了 ≥ U+20000 的罕用汉字（`scripts/rare_han_font.py`），古谚文不在覆盖范围。

实测规模（2026-12-23）：
  · 展示路径 71,683 条词源里 3,679 条 / 2,383 词受影响；可见例句 117 条 / 103 词；词头 32 个。
  · 十门库里出现的古谚文/声调点共 171 个码点（都在 ko 库；en 的词源/例句只用到其中 11 个、
    是 ko 集合的子集）；本机没有覆盖全部 171 个码点的开源系统字体
    （Arial Unicode 166/169、Apple SD Gothic Neo 126/169、Apple Myungjo 123/169）。

═══ 做法（与 `SD Rare Han` 同一套按需切片）═══
· 源字体：Noto Sans CJK KR Regular（SIL OFL 1.1，许可证见
  `public/fonts/old-hangul/LICENSE-OFL.txt`）—— 实测覆盖全部 171 个码点。
  源文件放 `data/work/fonts/old-hangul/`，sha256 记在 `SRC` 里（换版本必须改这里，闸才认）。
· 只取**十门库里真出现的**古谚文码点，按 `SLICE` 字切 woff2 片，`@font-face` 的
  `unicode-range` 逐字列出 ⇒ 浏览器只在页面上真出现某片里的字时才下载那一片。
· 字族名 `SD Old Hangul`，插在 `styles.css` 每个字体栈的 `SD Rare Han` **前面**
  （`SD Rare Han` 仍紧贴第一个通用族名前——`gate:rare-han` 的 R3 盯这一条）。
  ⚠️ 古谚文码点都是 U+1100–11FF / U+302E–302F / U+A960–A97F / U+D7B0–D7FF / U+3130–318F，
  不在 U+20000 以上 ⇒ `SD Rare Han` 切片不会管到它们，必须单开一个族。

═══ 闸（`npm run gate:old-hangul`）═══
  H0  扫描自检：十门库里必须扫得到古谚文（探针 `ᆞ` U+119E、`〮` U+302E，且 ≥100 码点）——
      扫描线坏了、库路径找不到时，R1 会在空集上恒真。
  H1  库里每个古谚文码点都在切片里（数据侧：新收了一个旧字母就红 ⇒ 重跑 `--build`）
  H2  每片 woff2 的字表 ＝ manifest 记的那片 ＝ CSS 里那片的 `unicode-range`（三份对得上）；
      含古谚文字母的片还必须带 GSUB 的 ljmo/vjmo/tjmo（组合字母，丢了会在页面上各自散开）
  H3  `styles.css` 里每个以通用族名结尾的字体栈都带着 `SD Old Hangul`，且在通用族名之前
  H4  `main.tsx` 引入了 `old-hangul.css`
  H5  许可证全文在；目录里没有 manifest 之外的残留切片
扫库按**库文件大小＋修改时间**缓存（`data/work/fonts/old_hangul_scan_cache.json`）：
库没写过就复用，写过库只重扫那门；十门全扫用 SQLite GLOB 逐列筛（只取命中行），比逐行 Python 扫快得多。

用法（在仓库根）：
    python3 -u scripts/old_hangul_font.py --build     # 扫库（走缓存）→ 生成切片、CSS、manifest
    python3 -u scripts/old_hangul_font.py             # 闸
    python3 -u scripts/old_hangul_font.py --mutate    # 闸 ＋ 变异验证
"""
import hashlib
import io
import json
import re
import shutil
import sqlite3
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LANGS = ("en", "es", "it", "fr", "pt", "de", "ja", "ko", "vi", "ru")
FAMILY = "SD Old Hangul"
# 十门库里的古谚文/声调点码位区间。判据只此一份（扫描、切片、闸共用）。
RANGES = (
    (0x1100, 0x11FF),   # Hangul Jamo（含中声/终声与旧字母）
    (0x302E, 0x302F),   # Hangul Single/Double Dot Tone Mark（声调点）
    (0xA960, 0xA97F),   # Hangul Jamo Extended-A
    (0xD7B0, 0xD7FF),   # Hangul Jamo Extended-B
    (0x3130, 0x318F),   # Hangul Compatibility Jamo（系统字体多有；一并切，不花下载）
)
# 扫描自检用的探针（独立声明，不从扫描结果推）：`ᆞ` 与 `〮` 实测在 ko 词源正文里大量出现。
PROBES = "ᆞ〮"
MIN_CHARS = 100
GLOB = "*[" + "".join("%s-%s" % (chr(a), chr(b)) for a, b in RANGES) + "]*"
SLICE = 100
SRC_DIR = ROOT / "data/work/fonts/old-hangul"
SRC_NAME = "NotoSansCJKkr-Regular.otf"
SRC = {SRC_NAME: "6bcb2a0703aa137e874fc2dffa85f6c21ba9a67fa329e81b8c801663af7e992a"}
SRC_URL = "https://github.com/notofonts/noto-cjk/blob/main/Sans/OTF/Korean/NotoSansCJKkr-Regular.otf"
LICENSE = "LICENSE-OFL.txt"
OUT_DIR = ROOT / "apps/web/public/fonts/old-hangul"
URL_BASE = "/fonts/old-hangul/"
CSS = ROOT / "apps/web/src/old-hangul.css"
STYLES = ROOT / "apps/web/src/styles.css"
MAIN = ROOT / "apps/web/src/main.tsx"
MANIFEST = OUT_DIR / "manifest.json"
CACHE = ROOT / "data/work/fonts/old_hangul_scan_cache.json"
GENERIC = ("sans-serif", "serif", "monospace")


def is_old(ch):
    """判据只此一份：码位落在古谚文/声调点区间里。"""
    o = ord(ch)
    return any(a <= o <= b for a, b in RANGES)


# ══════ 数据侧 ══════

def db_of(lang):
    r = subprocess.run([sys.executable, "-B", "-c", "import paths; print(paths.DB)"],
                       cwd=ROOT / lang, capture_output=True, text=True, check=True)
    return Path(r.stdout.strip().splitlines()[-1])


def scan_db(db):
    """一个库里出现的全部古谚文码点。所有表的所有文本列都扫（超集：多切几个字不花读者一个字节）。

    SQLite 的 GLOB 字符类 `[ᄀ-ᇿ]` 按码位比，先在 C 层把不含目标码位的行筛掉，
    只对命中行做 Python 字符收集 —— 与逐行 `max(v) >= ...` 比快一个数量级。
    """
    out = set()
    c = sqlite3.connect("file:%s?mode=ro" % db, uri=True)
    try:
        tabs = [r[0] for r in c.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")]
        for t in tabs:
            tt = t.replace('"', '""')
            for r in c.execute('PRAGMA table_info("%s")' % tt).fetchall():
                if r[2] and "TEXT" not in r[2].upper():
                    continue
                col = r[1].replace('"', '""')
                for (v,) in c.execute(
                        'SELECT "%s" FROM "%s" WHERE "%s" GLOB ?' % (col, tt, col), (GLOB,)):
                    if isinstance(v, str) and v:
                        out.update(ch for ch in v if is_old(ch))
    finally:
        c.close()
    return out


def _scan_lang(lang):
    db = db_of(lang)
    if not db.exists():
        return lang, None, set()
    st = db.stat()
    return lang, "%d:%d" % (st.st_size, st.st_mtime_ns), scan_db(db)


def data_chars(verbose=True):
    """→ {字: [语种…]}。按库文件大小＋mtime 缓存。"""
    try:
        cache = json.loads(CACHE.read_text())
    except (OSError, ValueError):
        cache = {}
    res = {}
    todo = []
    key_of = {}
    for lang in LANGS:
        db = db_of(lang)
        if not db.exists():
            continue
        st = db.stat()
        key = "%d:%d" % (st.st_size, st.st_mtime_ns)
        hit = cache.get(lang)
        if hit and hit["key"] == key:
            key_of[lang] = hit["chars"]
        else:
            todo.append(lang)
    if todo:
        # 只重扫库变过的那几门；并行读库（只读连接）省时间。
        from concurrent.futures import ProcessPoolExecutor
        if verbose:
            print("   扫库（变过/没缓存）：%s" % "、".join(todo), flush=True)
        with ProcessPoolExecutor(max_workers=min(4, len(todo))) as ex:
            for lang, key, chars in ex.map(_scan_lang, todo):
                if key is None:
                    continue
                s = "".join(sorted(chars))
                cache[lang] = {"key": key, "chars": s}
                key_of[lang] = s
        CACHE.parent.mkdir(parents=True, exist_ok=True)
        CACHE.write_text(json.dumps(cache, ensure_ascii=False))
    for lang in LANGS:
        if lang not in key_of:
            continue
        for ch in key_of[lang]:
            res.setdefault(ch, []).append(lang)
    return res


# ══════ 生成 ══════

def _src_font():
    from fontTools.ttLib import TTFont
    p = SRC_DIR / SRC_NAME
    if not p.exists():
        raise SystemExit("🔴 源字体不在：%s（从 %s 下载）" % (p, SRC_URL))
    got = hashlib.sha256(p.read_bytes()).hexdigest()
    if got != SRC[SRC_NAME]:
        raise SystemExit("🔴 源字体 sha256 对不上：%s（换版本要改 SRC）" % SRC_NAME)
    return TTFont(p)


def _ranges(cps):
    """码位列表 → `U+XXXX` / `U+XXXX-YYYY` 串。"""
    cps = sorted(cps)
    out, i = [], 0
    while i < len(cps):
        j = i
        while j + 1 < len(cps) and cps[j + 1] == cps[j] + 1:
            j += 1
        out.append("U+%X" % cps[i] if i == j else "U+%X-%X" % (cps[i], cps[j]))
        i = j + 1
    return ",".join(out)


def build():
    from fontTools import subset
    from fontTools.ttLib import TTFont
    want = data_chars()
    if len(want) < MIN_CHARS or any(ch not in want for ch in PROBES):
        raise SystemExit("🔴 扫描自检失败：只扫到 %d 个古谚文码点（探针 %r）—— 库路径/扫描线坏了？"
                         % (len(want), PROBES))
    ft = _src_font()
    cmap = ft.getBestCmap()
    lost = sorted(ord(ch) for ch in want if ord(ch) not in cmap)
    if lost:
        raise SystemExit("🔴 源字体没有这些字（%d）：%s" % (len(lost), " ".join("U+%X" % o for o in lost[:50])))
    if OUT_DIR.exists():
        shutil.rmtree(OUT_DIR)
    OUT_DIR.mkdir(parents=True)
    cps = sorted(ord(ch) for ch in want)
    slices, css = [], []
    for k in range(0, len(cps), SLICE):
        part = cps[k:k + SLICE]
        fname = "oh-%02d.woff2" % (k // SLICE)
        ft = TTFont(SRC_DIR / SRC_NAME)
        o = subset.Options()
        o.flavor = "woff2"
        # 🔴 **不许像 rare_han_font.py 那样清空 layout_features**：古谚文是**组合字母**
        #    （`ᄅᆞᆷ` = U+1105 U+119E U+11B7），浏览器靠 GSUB/GPOS 的 ljmo/vjmo/tjmo 把它拼成一个音节块。
        #    第一次构建照抄了 `layout_features = []` ⇒ 页面上字母各自散开、小得不像字
        #    （无头 Chrome 截图核对时逮到）。这里只留组合/定位要用的特性与通用替换；
        #    （实测限制到这几个后尺寸与 `['*']` 一样：~112 KB 就是 Hangul 组合查找表本身。）
        o.layout_features = ["ljmo", "vjmo", "tjmo", "ccmp", "rlig", "locl"]
        o.notdef_outline = True
        o.drop_tables += ["FFTM"]
        o.name_IDs = [0, 13, 14]          # 版权＋许可证说明（OFL 要求随附）；字族名下面改
        sub = subset.Subsetter(o)
        sub.populate(unicodes=part)
        sub.subset(ft)
        ft["name"].setName(FAMILY, 1, 3, 1, 0x409)
        ft["name"].setName("Regular", 2, 3, 1, 0x409)
        ft["name"].setName(FAMILY.replace(" ", "") + "-" + fname[:-6], 6, 3, 1, 0x409)
        ft.flavor = "woff2"
        ft.save(OUT_DIR / fname)
        slices.append({"file": fname, "src": SRC_NAME, "chars": "".join(map(chr, part))})
        css.append("@font-face {\n  font-family: '%s';\n  src: url('%s%s') format('woff2');\n"
                   "  font-display: swap;\n  unicode-range: %s;\n}" % (FAMILY, URL_BASE, fname, _ranges(part)))
    shutil.copy(SRC_DIR / LICENSE, OUT_DIR / LICENSE)
    MANIFEST.write_text(json.dumps({
        "family": FAMILY, "source": SRC_URL, "license": "SIL OFL 1.1",
        "src_sha256": SRC, "ranges": ["U+%X-U+%X" % (a, b) for a, b in RANGES], "slices": slices},
        ensure_ascii=False, indent=1))
    CSS.write_text(
        "/* 由 scripts/old_hangul_font.py --build 生成，勿手改。古谚文（옛한글）兜底字体：\n"
        "   Noto Sans CJK KR（SIL OFL 1.1，许可证见 public/fonts/old-hangul/LICENSE-OFL.txt）的按需切片。\n"
        "   每片只在页面上真出现它的字时才下载。 */\n" + "\n".join(css) + "\n")
    tot = sum((OUT_DIR / s["file"]).stat().st_size for s in slices)
    print("■ 生成 %d 片、%d 字、合计 %.0f KB（单片最大 %.0f KB）" % (
        len(slices), sum(len(s["chars"]) for s in slices), tot / 1024,
        max((OUT_DIR / s["file"]).stat().st_size for s in slices) / 1024))


# ══════ 闸 ══════

def _css_slices(text):
    """CSS → {文件名: set(码位)}。"""
    out = {}
    for m in re.finditer(r"url\('%s([^']+)'\)[^}]*?unicode-range:\s*([^;]+);" % re.escape(URL_BASE), text, re.S):
        cps = set()
        for part in m.group(2).split(","):
            a, _, b = part.strip()[2:].partition("-")
            cps.update(range(int(a, 16), int(b or a, 16) + 1))
        out[m.group(1)] = cps
    return out


def _font_cps(path):
    from fontTools.ttLib import TTFont
    return {cp for cp in TTFont(path).getBestCmap() if any(a <= cp <= b for a, b in RANGES)}


# 需要组合排版的区间（初声/中声/终声与旧字母）；声调点/兼容字母不参与组合。
JAMO_RANGES = ((0x1100, 0x11FF), (0xA960, 0xA97F), (0xD7B0, 0xD7FF))


def _has_shaping(path):
    """古谚文是组合字母：字体必须带 GSUB 的 ljmo/vjmo/tjmo（否则字母各自散开）。"""
    from fontTools.ttLib import TTFont
    f = TTFont(path)
    if "GSUB" not in f:
        return False
    tags = {fr.FeatureTag for fr in f["GSUB"].table.FeatureList.FeatureRecord}
    return {"ljmo", "vjmo", "tjmo"} <= tags


def stacks(text):
    """styles.css 里每个字体栈 → [(行号, 栈文本)]。"""
    return [(text[:m.start()].count("\n") + 1, " ".join(m.group(2).split()))
            for m in re.finditer(r"(font-family|--[\w-]*font)\s*:\s*([^;]+);", text)]


def stack_bad(stack):
    """含通用族名的栈：必须带 FAMILY，且排在**第一个**通用族名之前。→ 问题描述或 None。
    （通用族名之后的兜底字体永远轮不到：浏览器走到通用族名就交给系统兜底。）"""
    parts = [p.strip().strip("'\"") for p in stack.split(",")]
    gen = [i for i, p in enumerate(parts) if p in GENERIC]
    if not gen:
        return None                  # `var(--x)` 引用：判它指向的变量定义
    if FAMILY not in parts:
        return "没带 %s" % FAMILY
    if parts.index(FAMILY) > gen[0]:
        return "%s 排在通用族名后面" % FAMILY
    return None


def check(state):
    """state：{data, manifest, css, fonts{文件: 码位}, files, styles, main, license}。→ {判据: [问题]}"""
    bad = {k: [] for k in ("H0", "H1", "H2", "H3", "H4", "H5")}
    data = state["data"]
    if len(data) < MIN_CHARS or any(ch not in data for ch in PROBES):
        bad["H0"].append("扫描自检失败：只扫到 %d 个码点（探针 %r 必须在）—— 扫描线/库路径坏了"
                         % (len(data), PROBES))
    man = {s["file"]: {ord(c) for c in s["chars"]} for s in state["manifest"]["slices"]}
    have = set().union(*man.values()) if man else set()
    miss = sorted(c for c in data if ord(c) not in have)
    if miss:
        bad["H1"].append("库里有 %d 个古谚文码点不在切片里：%s ⇒ 重跑 --build"
                         % (len(miss), " ".join("U+%X" % ord(c) for c in miss[:30])))
    css = state["css"]
    for f, cps in man.items():
        if state["fonts"].get(f) != cps:
            bad["H2"].append("%s：字体文件的字表与 manifest 不一致" % f)
        if css.get(f) != cps:
            bad["H2"].append("%s：CSS 的 unicode-range 与 manifest 不一致" % f)
        if any(any(a <= cp <= b for a, b in JAMO_RANGES) for cp in cps) \
                and not state["shaping"].get(f):
            bad["H2"].append("%s：字体文件缺 Hangul 组合特性（ljmo/vjmo/tjmo）—— 古谚文会各自散开" % f)
    for f in set(css) - set(man):
        bad["H2"].append("CSS 引用了 manifest 里没有的片 %s" % f)
    for line, st in stacks(state["styles"]):
        why = stack_bad(st)
        if why:
            bad["H3"].append("styles.css:%d %s：%s" % (line, why, st))
    if not re.search(r"""^import\s+['"]\./old-hangul\.css['"];?\s*$""", state["main"], re.M):
        bad["H4"].append("main.tsx 没有 import './old-hangul.css'")
    if not state["license"]:
        bad["H5"].append("切片目录里没有 %s（OFL 要求随附）" % LICENSE)
    extra = set(state["files"]) - set(man) - {LICENSE, MANIFEST.name}
    if extra:
        bad["H5"].append("切片目录里有 manifest 之外的残留：%s" % sorted(extra))
    return bad


def load_state(verbose=True):
    if not MANIFEST.exists():
        raise SystemExit("🔴 还没生成：先跑 --build")
    manifest = json.loads(MANIFEST.read_text())
    return {
        "data": data_chars(verbose),
        "manifest": manifest,
        "css": _css_slices(CSS.read_text()) if CSS.exists() else {},
        "fonts": {s["file"]: _font_cps(OUT_DIR / s["file"]) for s in manifest["slices"]
                  if (OUT_DIR / s["file"]).exists()},
        "shaping": {s["file"]: _has_shaping(OUT_DIR / s["file"]) for s in manifest["slices"]
                    if (OUT_DIR / s["file"]).exists()},
        "files": [p.name for p in OUT_DIR.iterdir()],
        "styles": STYLES.read_text(),
        "main": MAIN.read_text(),
        "license": (OUT_DIR / LICENSE).exists(),
    }


def report(bad):
    n = 0
    for k, v in bad.items():
        for x in v:
            print("   🔴 %s %s" % (k, x))
            n += 1
    return n


def mutate(state):
    import copy
    cases = []
    first = state["manifest"]["slices"][0]
    victim = first["chars"][0]

    def m0(s):   # 扫描线坏了（空集）→ H0（否则 H1 在空集上恒真）
        s["data"] = {}
    cases.append(("M0 扫描结果为空 → H0 扫描自检", "H0", m0))

    have_now = set().union(*({ord(c) for c in sl["chars"]} for sl in state["manifest"]["slices"]))

    def m1(s):   # 库里出现一个切片里没有的古谚文（从区间里挑一个当前不在切片里的码点）
        probe = next(chr(o) for a, b in RANGES for o in range(a, b + 1) if o not in have_now)
        s["data"][probe] = ["xx"]
    cases.append(("M1 库里新出现一个切片里没有的古谚文 → H1", "H1", m1))

    def m2(s):   # 字体文件丢了一个字
        s["fonts"][first["file"]] = s["fonts"][first["file"]] - {ord(victim)}
    cases.append(("M2 字体文件少了一个字 → H2", "H2", m2))

    def m3(s):   # CSS 的 unicode-range 漏了一个字
        s["css"][first["file"]] = s["css"][first["file"]] - {ord(victim)}
    cases.append(("M3 CSS 的 unicode-range 漏了一个字 → H2", "H2", m3))

    def m4(s):   # 某个字体栈把兜底字体删了
        s["styles"] = s["styles"].replace("'%s', " % FAMILY, "", 1)
        assert s["styles"] != state["styles"], "M4 空操作：styles.css 里找不到 '%s', " % FAMILY
    cases.append(("M4 一个字体栈丢了兜底字体 → H3", "H3", m4))

    def m5(s):   # 兜底字体放到了通用族名后面
        s["styles"] += "\n.x { font-family: 'A', serif, '%s'; }\n" % FAMILY
    cases.append(("M5 兜底字体排在通用族名后面 → H3", "H3", m5))

    def m6(s):
        s["main"] = re.sub(r"""^import\s+['"]\./old-hangul\.css['"];?\s*$""", "", s["main"], flags=re.M)
    cases.append(("M6 main.tsx 不再引入 old-hangul.css → H4", "H4", m6))

    def m7(s):
        s["license"] = False
    cases.append(("M7 许可证文件不在 → H5", "H5", m7))

    def m8(s):
        s["files"] = s["files"] + ["oh-99.woff2"]
    cases.append(("M8 目录里多一个残留切片 → H5", "H5", m8))

    def m9(s):   # 组合特性丢了（`layout_features = []` 那个真实事故）
        p = next(sl["file"] for sl in state["manifest"]["slices"]
                 if any(any(a <= ord(c) <= b for a, b in JAMO_RANGES) for c in sl["chars"]))
        s["shaping"][p] = False
    cases.append(("M9 切片字体丢了 Hangul 组合特性 → H2", "H2", m9))

    fails = 0
    for label, rule, fn in cases:
        s = copy.deepcopy(state)
        fn(s)
        hit = bool(check(s)[rule])
        fails += not hit
        print("   %s %s" % ("✅" if hit else "🔴 没逮到：", label))
    print("\n变异 %d/%d 逮到" % (len(cases) - fails, len(cases)))
    return fails


def main():
    if "--build" in sys.argv:
        build()
        return
    state = load_state()
    n = report(check(state))
    man = state["manifest"]["slices"]
    print("%s 古谚文兜底字体：库里 %d 码点、切片 %d 片 %d 字%s" % (
        "🔴" if n else "✅", len(state["data"]), len(man), sum(len(s["chars"]) for s in man),
        "，%d 处不对" % n if n else ""))
    if n:
        raise SystemExit(1)
    if "--mutate" in sys.argv:
        print("\n■ 变异验证")
        if mutate(state):
            raise SystemExit(1)


if __name__ == "__main__":
    main()
