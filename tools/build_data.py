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


# ---------------------------------------------------------------- Qur'an
def by_verse(name):
    return {(v["chapter"], v["verse"]): clean(v["text"]) for v in load(f"q/{name}.json")["quran"]}


ar, en, ur = by_verse("ara-quranuthmanihaf"), by_verse("eng-rowwadtranslati"), by_verse("urd-muhammadjunagar")
info = load("q/info.json")["chapters"]
MARK = re.compile(r"(?m)^\[(\d+)(?:\s*[-،,]\s*(\d+))?\]")

surahs, deck_ayat = [], []
for ch in info:
    s = ch["chapter"]
    n = len(ch["verses"])
    saadi = {x["ayah"]: clean(x["text"]) for x in load(f"taf/ar-tafseer-al-saddi/{s}.json")}
    mukh = {x["ayah"]: clean(x["text"]) for x in load(f"taf/en-tafsir-al-mukhtasar/{s}.json")}
    urdu = load(f"taf/ur-tafsir-as-saadi-urdu/{s}.json")

    # al-Sa'di (Arabic): one entry per ayah in the source; a repeat of the previous ayah's text means "same passage".
    sa, prev = [], None
    for a in range(1, n + 1):
        t = saadi.get(a, "")
        if t and t == prev:
            sa.append(len(sa) and (sa[-1] if isinstance(sa[-1], int) else a - 1) or 0)  # points at the ayah that holds it
        else:
            sa.append(t)
            prev = t or prev
    # al-Sa'di (Urdu): the source repeats one passage on each of its ayat; keep each passage once.
    groups, where, last = [], [], None
    for x in sorted(urdu, key=lambda x: x["ayah"]):
        t = x["text"].replace("\r", "").strip()
        if t != last:
            groups.append([x["ayah"], t])
            last = t
        where.append(len(groups) - 1)
    dump(f"quran/{s}.json", {
        "s": s, "ar": [ar[(s, a)] for a in range(1, n + 1)], "en": [en[(s, a)] for a in range(1, n + 1)],
        "ur": [ur[(s, a)] for a in range(1, n + 1)], "mk": [mukh.get(a, "") for a in range(1, n + 1)],
        "sa": sa, "su": groups, "sw": where,
    })
    surahs.append({"s": s, "name": ch["name"], "en": ch["englishname"], "ar": ch["arabicname"],
                   "n": n, "rev": ch["revelation"]})
    for a in range(1, n + 1):
        t = sa[a - 1]
        if isinstance(t, str) and 150 <= len(t) <= 1300 and 70 <= len(ar[(s, a)]) <= 420 and mukh.get(a):
            deck_ayat.append([s, a])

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
    items, dhikr, core = [], [], []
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
        items.append({"c": coll, "n": num, "b": books.get(b, ""), "en": t, "ar": a,
                      "ur": clean(ui.get(h["hadithnumber"], {}).get("text", ""))})
    for i in range(0, len(items), CHUNK):
        dump(f"hadith/{coll}-{i // CHUNK}.json", items[i:i + CHUNK])
    hmeta[coll] = {"title": title, "count": len(items), "chunk": CHUNK, "dhikr": dhikr, "core": core}

dump("meta.json", {"surahs": surahs, "deckAyat": deck_ayat, "hadith": hmeta, "built": os.environ.get("ZAD_BUILT", "")})
print("ayat for decks:", len(deck_ayat), "| hadith:", {k: (v["count"], len(v["dhikr"]), len(v["core"])) for k, v in hmeta.items()})
