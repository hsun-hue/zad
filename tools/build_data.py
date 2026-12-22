#!/usr/bin/env python3
"""Builds the app's library (data/) from the open datasets in a sources folder.

    build_data.py SOURCES_DIR OUT_DIR

Sources (see data/SOURCES.md): fawazahmed0/quran-api, fawazahmed0/hadith-api, spa5k/tafsir_api.
Nothing here writes or rewrites religious text: it only selects, joins and files what the sources hold.
"""
import json
import os
import re
import sys

SRC, OUT = sys.argv[1], sys.argv[2]


def load(p):
    with open(os.path.join(SRC, p), encoding="utf-8") as f:
        return json.load(f)


def dump(p, obj):
    p = os.path.join(OUT, p)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))


def clean(t):
    return re.sub(r"[ \t]+", " ", (t or "").replace("\r", "")).strip()


# ---------------------------------------------------------------- Qur'an, with Tafsir al-Sa'di in Urdu
def by_verse(name):
    return {(v["chapter"], v["verse"]): clean(v["text"]) for v in load(f"q/{name}.json")["quran"]}


# The Arabic is the King Fahd Complex's own Hafs text (v18), which is written for its Hafs font (v18): every character
# of it is in the font, and each ayah ends with its number, drawn by the font as the mushaf's ayah mark.
with open(os.path.join(SRC, "q/hafsData_v18.json"), encoding="utf-8-sig") as f:
    ar = {(v["sora"], v["aya_no"]): v["aya_text"].strip() for v in json.load(f)}
en, ur = by_verse("eng-rowwadtranslati"), by_verse("urd-muhammadjunagar")
simple = by_verse("ara-quransimple")
info = load("q/info.json")["chapters"]
MARK = re.compile(r"(?m)^\[(\d+)(?:\s*[-،,]\s*(\d+))?\]")
HARAKAT = re.compile(r"[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]")


def plain(t):
    """Arabic without its marks and with one spelling of alif, ya and ta marbuta: what a search is matched against."""
    t = HARAKAT.sub("", t)
    return re.sub("[\u0622\u0623\u0625\u0671]", "\u0627", t).replace("\u0649", "\u064A").replace("\u0629", "\u0647")


def segment(text, a):
    """The part of an Urdu passage that explains ayah a: from its "[a]" or "[m-n]" mark to the next mark."""
    marks = [(m.start(), min(int(m.group(1)), int(m.group(2) or m.group(1))), max(int(m.group(1)), int(m.group(2) or m.group(1))))
             for m in MARK.finditer(text)]
    for i, (at, lo, hi) in enumerate(marks):
        if lo <= a <= hi:
            return text[at:marks[i + 1][0] if i + 1 < len(marks) else len(text)].strip()
    return ""


BISM = plain(simple[(1, 1)])
surahs, deck_ayat, S_ar, S_en, S_ur = [], [], [], [], []
for ch in info:
    s = ch["chapter"]
    n = len(ch["verses"])
    urdu = load(f"taf/ur-tafsir-as-saadi-urdu/{s}.json")
    # The source repeats one passage on each of its ayat; keep each passage once, with the ayah it starts at.
    groups, where, last = [], [], None
    for x in sorted(urdu, key=lambda x: x["ayah"]):
        t = x["text"].replace("\r", "").strip()
        if t != last:
            groups.append([x["ayah"], t])
            last = t
        where.append(len(groups) - 1)
    while len(where) < n:
        where.append(len(groups) - 1)
    dump(f"quran/{s}.json", {
        "s": s, "ar": [ar[(s, a)] for a in range(1, n + 1)], "en": [en[(s, a)] for a in range(1, n + 1)],
        "ur": [ur[(s, a)] for a in range(1, n + 1)], "su": groups, "sw": where[:n],
    })
    surahs.append({"s": s, "name": ch["name"], "en": ch["englishname"], "ar": ch["arabicname"],
                   "n": n, "rev": ch["revelation"]})
    for a in range(1, n + 1):
        sp = plain(simple[(s, a)])
        if a == 1 and s not in (1, 9) and sp.startswith(BISM):      # this edition writes the basmalah before ayah 1
            sp = sp[len(BISM):].strip()
        S_ar.append(sp); S_en.append(en[(s, a)]); S_ur.append(ur[(s, a)])
        seg = segment(groups[where[a - 1]][1], a)
        if 250 <= len(seg) <= 2600 and 70 <= len(ar[(s, a)]) <= 420:
            deck_ayat.append([s, a])
dump("search.json", {"ar": S_ar, "en": S_en, "ur": S_ur})

# ---------------------------------------------------------------- Hadith (the two Sahihs only)
DHIKR = {"bukhari": {80}, "muslim": {48}}              # Invocations — Dhikr, Du'a, Tawbah and Istighfar
# The books the daily deck draws from: belief, knowledge, prayer, fasting, the Qur'an, manners, the heart, virtues.
CORE = {"bukhari": {2, 3, 8, 9, 10, 11, 19, 30, 61, 62, 66, 75, 78, 79, 80, 81, 82, 96, 97},
        "muslim": {1, 4, 5, 12, 13, 38, 39, 43, 44, 45, 46, 47, 48, 49, 50, 53, 55}}
SKIP = re.compile(r"same chain|this hadith has been (narrated|transmitted|reported)|a hadith like this|"
                  r"like this has been|another chain|other chain|slight variation|with a (slight|minor) (variation|change)|"
                  r"through (another|a different|some other) chain|the rest of the hadith is the same", re.I)
CHUNK = 200
hmeta = {}
for coll, title in (("bukhari", "Ṣaḥīḥ al-Bukhārī"), ("muslim", "Ṣaḥīḥ Muslim")):
    E, A, U = (load(f"had/{l}-{coll}.json") for l in ("eng", "ara", "urd"))
    books = {int(k): clean(v) for k, v in E["metadata"]["sections"].items() if v.strip()}
    ai = {h["hadithnumber"]: h for h in A["hadiths"]}
    ui = {h["hadithnumber"]: h for h in U["hadiths"]}
    items, dhikr, core, ranges, order = [], [], [], [], {}
    for h in E["hadiths"]:
        t = clean(h["text"])
        a = clean(ai.get(h["hadithnumber"], {}).get("text", ""))
        if not t or not a or len(t) > 750 or len(t) < 60 or SKIP.search(t):
            continue
        if coll == "muslim":
            num = str(h.get("arabicnumber") or "").split(".")[0]
            if not num:
                continue
        else:
            num = str(h["hadithnumber"])
        b = h["reference"]["book"]
        if b in DHIKR[coll] and len(t) <= 520:
            dhikr.append(len(items))
        if b in CORE[coll] and len(t) <= 620:
            core.append(len(items))
        name = books.get(b, "") or "Other"
        if name not in order:
            order[name] = len(ranges)
            ranges.append([name, []])
        ranges[order[name]][1].append(len(items))
        items.append({"c": coll, "n": num, "b": books.get(b, ""), "en": t, "ar": a,
                      "ur": clean(ui.get(h["hadithnumber"], {}).get("text", ""))})
    for i in range(0, len(items), CHUNK):
        dump(f"hadith/{coll}-{i // CHUNK}.json", items[i:i + CHUNK])
    hmeta[coll] = {"title": title, "count": len(items), "chunk": CHUNK, "dhikr": dhikr, "core": core, "books": ranges}

dump("meta.json", {"surahs": surahs, "deckAyat": deck_ayat, "hadith": hmeta, "built": os.environ.get("ZAD_BUILT", "")})
print("ayat for decks:", len(deck_ayat), "| hadith:", {k: (v["count"], len(v["dhikr"]), len(v["core"])) for k, v in hmeta.items()})
