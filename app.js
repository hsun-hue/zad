"use strict";
/* Zād: a daily deck drawn on the phone from the bundled library (data/). Nothing is fetched from outside the app. */

// ---------------------------------------------------------------- storage
var store = {
  get: function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
var settings = Object.assign({ lang: "en", size: 26, long: false }, store.get("zad.settings", {}));
var saved = store.get("zad.saved2", []);
var pos = store.get("zad.pos", null);
var NATIVE = window.ZadNative || null;

// ---------------------------------------------------------------- data
var cache = {};
function getJSON(path) {
  if (!cache[path]) {
    cache[path] = fetch("data/" + path).then(function (r) {
      if (!r.ok) throw new Error(path + " " + r.status);
      return r.json();
    });
    cache[path].catch(function () { delete cache[path]; });
  }
  return cache[path];
}
var META = null, CUR = null;
function surah(s) { return getJSON("quran/" + s + ".json"); }
function hadith(c, i) {
  var ch = META.hadith[c].chunk;
  return getJSON("hadith/" + c + "-" + Math.floor(i / ch) + ".json").then(function (a) { return a[i % ch]; });
}

// ---------------------------------------------------------------- small helpers
function el(tag, cls, text) {
  var n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}
function $(id) { return document.getElementById(id); }
function today() {
  var d = new Date();
  return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
}
function hash(str) {
  var h = 2166136261;
  for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed) {
  return function () {
    seed = (seed + 0x6D2B79F5) | 0;
    var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function refKey(r) { return r.k === "a" ? "a" + r.s + ":" + r.a : r.k === "h" ? "h" + r.c + r.i : "c" + r.id; }
function isSaved(r) { var k = refKey(r); return saved.some(function (x) { return refKey(x) === k; }); }
function toggleSaved(r) {
  var k = refKey(r), n = saved.filter(function (x) { return refKey(x) !== k; });
  if (n.length === saved.length) n.unshift(r);
  saved = n; store.set("zad.saved2", saved);
}

// ---------------------------------------------------------------- al-Sa'di helpers
function saadiAr(d, a) {
  var t = d.sa[a - 1];
  return typeof t === "number" ? (t > 0 ? d.sa[t - 1] : "") : t;
}
// The Urdu edition gives one passage for several ayat, with "[n]" or "[m-n]" before each part.
function saadiUr(d, a) {
  var g = d.su[d.sw[a - 1]];
  if (!g) return "";
  var text = g[1], re = /^\[(\d+)(?:\s*[-،,]\s*(\d+))?\]/gm, m, marks = [];
  while ((m = re.exec(text))) {
    var x = +m[1], y = m[2] ? +m[2] : x;
    marks.push({ at: m.index, lo: Math.min(x, y), hi: Math.max(x, y) });
  }
  for (var i = 0; i < marks.length; i++) {
    if (a >= marks[i].lo && a <= marks[i].hi) {
      return text.slice(marks[i].at, i + 1 < marks.length ? marks[i + 1].at : text.length).trim();
    }
  }
  return text;
}

// ---------------------------------------------------------------- cards
function para(cls, text, lang) { var p = el("p", cls, text); if (lang) p.lang = lang; return p; }
function fold(title, build) {
  var d = el("details"), s = el("summary", null, title), done = false;
  d.appendChild(s);
  d.addEventListener("toggle", function () { if (d.open && !done) { done = true; build(d); } });
  return d;
}
function saveButton(ref) {
  var b = el("button", "pill" + (isSaved(ref) ? " on" : ""), isSaved(ref) ? "Saved" : "Save");
  b.onclick = function () {
    toggleSaved(ref);
    b.className = "pill" + (isSaved(ref) ? " on" : ""); b.textContent = isSaved(ref) ? "Saved" : "Save";
  };
  return b;
}
function surahName(s) { return META.surahs[s - 1].name; }

function ayahCard(ref) {
  return surah(ref.s).then(function (d) {
    var a = ref.a, ur = settings.lang === "ur", card = el("div", "card t-ayah");
    card.appendChild(el("div", "label", "Āyah · " + surahName(ref.s) + " " + ref.s + ":" + a));
    card.appendChild(para("ar quran", d.ar[a - 1], "ar"));
    if (ur) { card.appendChild(para("ur", d.ur[a - 1], "ur")); card.appendChild(el("p", "by", "Urdu: Muḥammad Jūnāgaṛhī")); }
    else { card.appendChild(para("en", d.en[a - 1])); card.appendChild(el("p", "by", "Translation: Rowwad Translation Center (QuranEnc)")); }

    var mine = CUR.saadiEn[ref.s + ":" + a], note = el("div", "note");
    if (ur) {
      note.appendChild(el("div", "label", "Tafsīr al-Saʿdī · Urdu"));
      note.appendChild(para("ur", saadiUr(d, a), "ur"));
    } else if (mine) {
      note.appendChild(el("div", "label", "Tafsīr al-Saʿdī"));
      note.appendChild(para("ar", mine.ar, "ar"));
      note.appendChild(para("en", mine.en));
      note.appendChild(el("p", "by", "English of the tafsīr: Claude, not reviewed by a scholar"));
    } else {
      note.appendChild(el("div", "label", "Explanation · Al-Mukhtaṣar"));
      note.appendChild(para("en", d.mk[a - 1]));
      note.appendChild(el("p", "by", "Al-Mukhtaṣar fī Tafsīr al-Qurʾān, Tafsir Center, English edition"));
    }
    card.appendChild(note);
    card.appendChild(fold("Tafsīr al-Saʿdī · Arabic", function (x) { x.appendChild(para("ar", saadiAr(d, a), "ar")); }));
    if (ur) card.appendChild(fold("Explanation · English (Al-Mukhtaṣar)", function (x) { x.appendChild(para("en", d.mk[a - 1])); }));
    else card.appendChild(fold("Tafsīr al-Saʿdī · Urdu", function (x) { x.appendChild(para("ur", saadiUr(d, a), "ur")); }));

    var act = el("div", "actions"), ctx = el("button", "pill", "Read in context");
    ctx.onclick = function () { openSurah(ref.s, a); };
    act.appendChild(ctx); act.appendChild(saveButton(ref)); card.appendChild(act);
    return card;
  });
}
function hadithCard(ref) {
  return hadith(ref.c, ref.i).then(function (h) {
    var ur = settings.lang === "ur" && h.ur, card = el("div", "card t-hadith");
    card.appendChild(el("div", "label", "Hadith"));
    card.appendChild(el("div", "grade", "Ṣaḥīḥ · " + (h.c === "bukhari" ? "al-Bukhārī " : "Muslim ") + h.n));
    if (h.b) card.appendChild(el("div", "book", h.b));
    if (ur) card.appendChild(para("ur", h.ur, "ur")); else card.appendChild(para("en", h.en));
    card.appendChild(el("p", "by", (ur ? "Urdu" : "English") + ": as carried in the open hadith-api collection"));
    var ar = fold("Arabic, with its chain", function (x) { x.appendChild(para("ar", h.ar, "ar")); });
    card.appendChild(ar);
    if (settings.lang === "ur" && h.ur) card.appendChild(fold("English", function (x) { x.appendChild(para("en", h.en)); }));
    else if (h.ur) card.appendChild(fold("Urdu", function (x) { x.appendChild(para("ur", h.ur, "ur")); }));
    var act = el("div", "actions"); act.appendChild(saveButton(ref)); card.appendChild(act);
    return card;
  });
}
function curatedCard(ref) {
  var c = CUR.cards.concat(CUR.light).filter(function (x) { return x.id === ref.id; })[0];
  if (!c) return Promise.resolve(null);
  var card = el("div", "card t-" + c.type);
  card.appendChild(el("div", "label", c.label));
  card.appendChild(para("ar", c.ar, "ar"));
  card.appendChild(para("en", c.en));
  card.appendChild(el("p", "by", c.by));
  card.appendChild(el("p", "src", c.src));
  var act = el("div", "actions"); act.appendChild(saveButton(ref)); card.appendChild(act);
  return Promise.resolve(card);
}
function cardFor(ref) {
  var p = ref.k === "a" ? ayahCard(ref) : ref.k === "h" ? hadithCard(ref) : curatedCard(ref);
  return p.catch(function () { return null; });
}

// ---------------------------------------------------------------- the day's deck
function pickDeck(date, k) {
  var r = rng(hash(date + "#" + k)), nA = settings.long ? 6 : 4, nH = settings.long ? 6 : 4, A = [], H = [], seen = {};
  while (A.length < nA) {
    var v = META.deckAyat[Math.floor(r() * META.deckAyat.length)], key = v[0] + ":" + v[1];
    if (!seen[key]) { seen[key] = 1; A.push({ k: "a", s: v[0], a: v[1] }); }
  }
  // the first hadith of every deck is from the books of dhikr and du'a
  var dc = r() < 0.7 ? "bukhari" : "muslim", dl = META.hadith[dc].dhikr;
  var di = dl[Math.floor(r() * dl.length)];
  seen[dc + di] = 1; H.push({ k: "h", c: dc, i: di });
  while (H.length < nH) {
    var c = r() < 0.55 ? "bukhari" : "muslim", cl = META.hadith[c].core, i = cl[Math.floor(r() * cl.length)], hk = c + i;
    if (!seen[hk]) { seen[hk] = 1; H.push({ k: "h", c: c, i: i }); }
  }
  var day = Math.floor(Date.parse(date + "T00:00:00Z") / 86400000);
  var cur = CUR.cards[(day + k) % CUR.cards.length], out = [];
  for (var j = 0; j < Math.max(nA, nH); j++) {
    if (A[j]) out.push(A[j]);
    if (H[j]) out.push(H[j]);
    if (j === 1 && cur) out.push({ k: "c", id: cur.id });
  }
  return out;
}
var MAX_DECKS = 3, deckTotal = 0;
function dayState() {
  var st = store.get("zad.day", null), d = today();
  if (!st || st.date !== d) { st = { date: d, n: 0 }; store.set("zad.day", st); }
  return st;
}
function section(node) { var s = el("section"); s.appendChild(node); return s; }
function buildToday() {
  var main = $("today"), st = dayState(), refs = pickDeck(st.date, st.n);
  main.textContent = "";
  main.appendChild(section(el("p", "empty", "…")));
  return Promise.all(refs.map(cardFor)).then(function (cards) {
    main.textContent = "";
    cards = cards.filter(Boolean);
    deckTotal = cards.length;
    cards.forEach(function (c) { main.appendChild(section(c)); });
    var e = el("div", "card end");
    e.appendChild(el("h2", null, "Khalāṣ"));
    var left = MAX_DECKS - 1 - st.n;
    if (left > 0) {
      e.appendChild(el("p", null, "That is this deck. " + (left === 1 ? "One more is" : left + " more are") + " there today if you want it."));
      var act = el("div", "actions"), b = el("button", "pill solid", "Another deck");
      b.onclick = function () { var s2 = dayState(); s2.n = Math.min(MAX_DECKS - 1, s2.n + 1); store.set("zad.day", s2); buildToday(); };
      act.appendChild(b); e.appendChild(act);
    } else {
      e.appendChild(el("p", null, "That is today's reading. A new deck comes tomorrow, in shāʾ Allāh."));
      var act2 = el("div", "actions"), rb = el("button", "pill", "Keep reading the Qur'an");
      rb.onclick = function () { show("read"); };
      act2.appendChild(rb); e.appendChild(act2);
    }
    main.appendChild(section(e));
    main.scrollTop = 0;
    progress();
    widget(refs);
    console.log("zad-ready cards=" + deckTotal);
  });
}
function progress() {
  if (tab !== "today") return;
  var main = $("today"), secs = main.children, mid = main.scrollTop + main.clientHeight / 2, i = 0;
  for (var k = 0; k < secs.length; k++) { if (secs[k].offsetTop <= mid) i = k; }
  $("count").textContent = !deckTotal ? "" : i >= deckTotal ? "Done" : (i + 1) + " of " + deckTotal;
  $("bar").style.width = (deckTotal ? Math.min(i, deckTotal) / deckTotal * 100 : 0) + "%";
}
$("today").addEventListener("scroll", progress, { passive: true });

// the home-screen widget shows the deck's first hadith
function widget(refs) {
  if (!NATIVE || !NATIVE.setWidget) return;
  var h = refs.filter(function (r) { return r.k === "h"; })[0];
  if (!h) return;
  hadith(h.c, h.i).then(function (x) {
    var t = x.en.length > 360 ? x.en.slice(0, 357).replace(/\s+\S*$/, "") + "…" : x.en;
    try { NATIVE.setWidget(t, "Ṣaḥīḥ " + (x.c === "bukhari" ? "al-Bukhārī " : "Muslim ") + x.n); } catch (e) {}
  }).catch(function () {});
}

// ---------------------------------------------------------------- Read: the Qur'an with al-Sa'di, in order
var reading = null, BATCH = 12;
function buildRead() {
  var main = $("read"); main.textContent = ""; reading = null; setHead();
  if (pos) {
    var r = el("button", "row resume");
    var mid = el("div", "mid"); mid.appendChild(el("b", null, "Continue reading"));
    mid.appendChild(el("span", null, surahName(pos.s) + " " + pos.s + ":" + pos.a)); r.appendChild(mid);
    r.onclick = function () { openSurah(pos.s, pos.a); }; main.appendChild(r);
  }
  main.appendChild(el("h3", null, "Sūrahs"));
  META.surahs.forEach(function (s) {
    var r = el("button", "row"); r.appendChild(el("span", "n", String(s.s)));
    var mid = el("div", "mid"); mid.appendChild(el("b", null, s.name));
    mid.appendChild(el("span", null, s.en + " · " + s.n + " āyāt")); r.appendChild(mid);
    var an = el("span", "arn", s.ar); an.lang = "ar"; r.appendChild(an);
    r.onclick = function () { openSurah(s.s, 1); }; main.appendChild(r);
  });
  main.scrollTop = 0;
}
function ayahRow(d, s, a) {
  var ur = settings.lang === "ur", row = el("div", "ayah"); row.dataset.a = a;
  row.appendChild(el("div", "num", s + ":" + a));
  row.appendChild(para("ar quran", d.ar[a - 1], "ar"));
  row.appendChild(ur ? para("ur", d.ur[a - 1], "ur") : para("en", d.en[a - 1]));
  row.appendChild(fold(ur ? "Tafsīr al-Saʿdī · Urdu" : "Explanation · Al-Mukhtaṣar", function (x) {
    x.appendChild(ur ? para("ur", saadiUr(d, a), "ur") : para("en", d.mk[a - 1]));
  }));
  row.appendChild(fold("Tafsīr al-Saʿdī · Arabic", function (x) { x.appendChild(para("ar", saadiAr(d, a), "ar")); }));
  var act = el("div", "actions"); act.appendChild(saveButton({ k: "a", s: s, a: a })); row.appendChild(act);
  return row;
}
function openSurah(s, a) {
  show("read", true);
  var main = $("read"); main.textContent = "";
  return surah(s).then(function (d) {
    var n = d.ar.length, from = Math.max(1, Math.min(a, n)), to = from - 1;
    reading = { s: s }; setHead();
    var back = el("button", "pill", "‹ All sūrahs"); back.onclick = buildRead; main.appendChild(back);
    var earlier = el("button", "pill more", "Earlier āyāt"), list = el("div"), more = el("button", "pill more solid", "More");
    main.appendChild(earlier); main.appendChild(list); main.appendChild(more);
    function sync() {
      earlier.hidden = from <= 1;
      more.textContent = to >= n ? (s < 114 ? "Next sūrah: " + surahName(s + 1) : "End of the Qur'an") : "More";
      more.disabled = to >= n && s >= 114;
    }
    function append() { var end = Math.min(n, to + BATCH); for (var i = to + 1; i <= end; i++) list.appendChild(ayahRow(d, s, i)); to = end; sync(); }
    earlier.onclick = function () {
      var start = Math.max(1, from - BATCH), first = list.firstChild, h0 = main.scrollHeight;
      for (var i = from - 1; i >= start; i--) list.insertBefore(ayahRow(d, s, i), list.firstChild);
      from = start; sync(); main.scrollTop += main.scrollHeight - h0; void first;
    };
    more.onclick = function () { if (to >= n) { if (s < 114) openSurah(s + 1, 1); } else append(); };
    append(); main.scrollTop = 0;
    pos = { s: s, a: from }; store.set("zad.pos", pos);
  });
}
var posTimer = null;
$("read").addEventListener("scroll", function () {
  if (!reading || posTimer) return;
  posTimer = setTimeout(function () {
    posTimer = null;
    if (!reading) return;
    var main = $("read"), rows = main.querySelectorAll(".ayah"), top = main.scrollTop + 90;
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].offsetTop + rows[i].offsetHeight > top) { pos = { s: reading.s, a: +rows[i].dataset.a }; store.set("zad.pos", pos); break; }
    }
  }, 400);
}, { passive: true });

// ---------------------------------------------------------------- Saved, Light, Settings
function buildSaved() {
  var main = $("saved"); main.textContent = "";
  if (!saved.length) { main.appendChild(el("p", "empty", "Nothing saved yet. Tap Save on a card to keep it here.")); return; }
  Promise.all(saved.map(cardFor)).then(function (cards) { cards.filter(Boolean).forEach(function (c) { main.appendChild(c); }); });
}
function buildLight() {
  var main = $("light"); main.textContent = "";
  Promise.all(CUR.light.map(function (c) { return curatedCard({ k: "c", id: c.id }); })).then(function (cards) {
    cards.forEach(function (c) { main.appendChild(c); });
    main.appendChild(el("p", "empty", "A small shelf for now: light anecdotes from the books of the scholars. More are added with each update."));
  });
}
function seg(options, value, onPick) {
  var s = el("div", "seg");
  options.forEach(function (o) {
    var b = el("button", o[0] === value ? "on" : "", o[1]);
    b.onclick = function () { onPick(o[0]); };
    s.appendChild(b);
  });
  return s;
}
function applySettings() { document.documentElement.style.setProperty("--ar", settings.size + "px"); }
function setSetting(k, v) { settings[k] = v; store.set("zad.settings", settings); applySettings(); buildSettings(); dirty = true; }
var dirty = false;
function buildSettings() {
  var main = $("settings"), top = main.scrollTop; main.textContent = "";
  var a = el("div", "set"); a.appendChild(el("b", null, "Reading language"));
  a.appendChild(el("p", null, "English shows the Rowwad translation with Al-Mukhtaṣar. Urdu shows Jūnāgaṛhī with Tafsīr al-Saʿdī in Urdu."));
  a.appendChild(seg([["en", "English"], ["ur", "اردو"]], settings.lang, function (v) { setSetting("lang", v); })); main.appendChild(a);
  var b = el("div", "set"); b.appendChild(el("b", null, "Arabic size"));
  b.appendChild(seg([[22, "Small"], [26, "Medium"], [30, "Large"], [34, "Largest"]], settings.size, function (v) { setSetting("size", v); })); main.appendChild(b);
  var c = el("div", "set"); c.appendChild(el("b", null, "Deck length"));
  c.appendChild(el("p", null, "Up to three decks a day. Then it ends until tomorrow."));
  c.appendChild(seg([[false, "9 cards"], [true, "13 cards"]], settings.long, function (v) { setSetting("long", v); })); main.appendChild(c);
  var d = el("div", "set about");
  [["What is in Zād", "Every āyah of the Qur'an with Tafsīr al-Saʿdī, and " + (META.hadith.bukhari.count + META.hadith.muslim.count).toLocaleString() + " hadith from Ṣaḥīḥ al-Bukhārī and Ṣaḥīḥ Muslim only. Everything is inside the app: no ads, no video, no feed from outside."],
   ["Qur'an", "Uthmani text of the King Fahd Complex. English: Rowwad Translation Center (QuranEnc). Urdu: Muḥammad Jūnāgaṛhī."],
   ["Tafsīr", "Taysīr al-Karīm al-Raḥmān by al-Saʿdī, Arabic and Urdu. English explanation: Al-Mukhtaṣar fī Tafsīr, Tafsir Center."],
   ["Hadith", "Arabic, English and Urdu from the open hadith-api collection. Numbers follow the common numbering for al-Bukhārī and ʿAbd al-Bāqī's for Muslim."],
   ["Where English is marked “Claude”", "It is a machine rendering of the Arabic quoted beside it, and no scholar has reviewed it."],
   ["Library built", META.built || "—"]
  ].forEach(function (x) { var p = el("p"); p.appendChild(el("b", null, x[0] + ". ")); p.appendChild(document.createTextNode(x[1])); d.appendChild(p); });
  main.appendChild(d); main.scrollTop = top;
}

// ---------------------------------------------------------------- tabs
var tab = "today", before = "today";
function setHead() {
  var names = { today: "Zād", read: reading ? surahName(reading.s) : "Read", saved: "Saved", light: "Light", settings: "Settings" };
  $("brand").textContent = names[tab];
  $("barwrap").style.visibility = tab === "today" ? "visible" : "hidden";
  $("gear").textContent = tab === "settings" ? "Done" : "Settings";
  if (tab !== "today") $("count").textContent = ""; else progress();
}
function show(t, keep) {
  if (t !== "settings") before = t;
  tab = t;
  ["today", "read", "saved", "light", "settings"].forEach(function (x) { $(x).hidden = x !== t; });
  [].forEach.call(document.querySelectorAll("nav button"), function (b) { b.className = b.dataset.tab === t ? "on" : ""; });
  if (t === "read" && !keep) { if ($("read").children.length === 0 || !reading) buildRead(); }
  if (t === "saved") buildSaved();
  if (t === "settings") buildSettings();
  if (t === "today" && dirty) { dirty = false; buildToday(); }
  setHead();
}
[].forEach.call(document.querySelectorAll("nav button"), function (b) {
  b.onclick = function () { if (b.dataset.tab === "read" && tab === "read" && reading) buildRead(); else show(b.dataset.tab); };
});
$("gear").onclick = function () {
  if (tab === "settings") { if (dirty && before !== "today") { buildLight(); if (reading) openSurah(pos.s, pos.a); } show(before, true); }
  else show("settings");
};
// the phone's Back button: true means "handled here"
window.__zadBack = function () {
  if (tab === "settings") { $("gear").onclick(); return true; }
  if (tab === "read" && reading) { buildRead(); return true; }
  if (tab !== "today") { show("today"); return true; }
  return false;
};
// a new day while the app stayed open
document.addEventListener("visibilitychange", function () {
  if (!document.hidden && META) { var st = store.get("zad.day", null); if (!st || st.date !== today()) buildToday(); }
});

// ---------------------------------------------------------------- start
applySettings();
Promise.all([getJSON("meta.json"), getJSON("curated.json")]).then(function (r) {
  META = r[0]; CUR = r[1];
  buildLight();
  return buildToday();
}).catch(function (e) {
  $("today").textContent = "";
  $("today").appendChild(section(el("p", "empty", "Zād could not open its library. Close the app and open it again.")));
  if (window.console) console.error(e);
});
if (!NATIVE && "serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(function () {});
