"use strict";
/* Zād: a daily deck, the Qur'an with Tafsīr al-Saʿdī (Urdu), and the two Ṣaḥīḥs, all from the library inside the app. */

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
function hchunk(c, n) { return getJSON("hadith/" + c + "-" + n + ".json"); }
function hadith(c, i) {
  var ch = META.hadith[c].chunk;
  return hchunk(c, Math.floor(i / ch)).then(function (a) { return a[i % ch]; });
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
function surahName(s) { return META.surahs[s - 1].name; }
function para(cls, text, lang) { var p = el("p", cls, text); if (lang) p.lang = lang; return p; }
function fold(title, build) {
  var d = el("details"), done = false;
  d.appendChild(el("summary", null, title));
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
// Arabic as a search sees it: no marks, one spelling of alif, ya and ta marbuta
function plainAr(t) {
  return t.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    .replace(/[\u0622\u0623\u0625\u0671]/g, "\u0627").replace(/\u0649/g, "\u064A").replace(/\u0629/g, "\u0647");
}
function isArabicScript(t) { return /[\u0600-\u06FF]/.test(t); }
function snippet(node, text, q, lower) {
  var hay = lower ? text.toLowerCase() : text, at = hay.indexOf(q), from = Math.max(0, at - 60), to = Math.min(text.length, at + q.length + 90);
  if (at < 0) { node.textContent = text.slice(0, 150) + (text.length > 150 ? "…" : ""); return; }
  node.appendChild(document.createTextNode((from > 0 ? "…" : "") + text.slice(from, at)));
  node.appendChild(el("mark", null, text.slice(at, at + q.length)));
  node.appendChild(document.createTextNode(text.slice(at + q.length, to) + (to < text.length ? "…" : "")));
}
function searchBox(placeholder, onSearch, value) {
  var f = el("form", "search"), i = el("input"), b = el("button", "pill solid", "Search");
  i.type = "search"; i.placeholder = placeholder; i.value = value || ""; i.setAttribute("enterkeyhint", "search");
  b.type = "submit";
  f.appendChild(i); f.appendChild(b);
  f.onsubmit = function (e) { e.preventDefault(); i.blur(); var q = i.value.trim(); if (q) onSearch(q); };
  return f;
}

// ---------------------------------------------------------------- Tafsīr al-Saʿdī (Urdu)
// One passage covers several ayat, with "[n]" or "[m-n]" before the part on each.
function saadiPart(d, a) {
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
function translation(d, a) {
  return settings.lang === "ur" ? para("ur", d.ur[a - 1], "ur") : para("en", d.en[a - 1]);
}
function ayahCard(ref) {
  return surah(ref.s).then(function (d) {
    var a = ref.a, card = el("div", "card t-ayah");
    card.appendChild(el("div", "label", "Āyah · " + surahName(ref.s) + " " + ref.s + ":" + a));
    card.appendChild(para("ar quran", d.ar[a - 1], "ar"));
    card.appendChild(translation(d, a));
    card.appendChild(el("p", "by", settings.lang === "ur" ? "Urdu: Muḥammad Jūnāgaṛhī" : "Translation: Rowwad Translation Center (QuranEnc)"));
    var note = el("div", "note");
    note.appendChild(el("div", "label", "Tafsīr al-Saʿdī"));
    note.appendChild(para("ur", saadiPart(d, a), "ur"));
    card.appendChild(note);
    var act = el("div", "actions"), ctx = el("button", "pill", "Read in context");
    ctx.onclick = function () { openSurah(ref.s, a); };
    act.appendChild(ctx); act.appendChild(saveButton(ref)); card.appendChild(act);
    return card;
  });
}
function hadithNode(h, ref) {
  var ur = settings.lang === "ur" && h.ur, card = el("div", "card t-hadith");
  card.appendChild(el("div", "label", "Hadith"));
  card.appendChild(el("div", "grade", "Ṣaḥīḥ · " + (h.c === "bukhari" ? "al-Bukhārī " : "Muslim ") + h.n));
  if (h.b) card.appendChild(el("div", "book", h.b));
  if (ur) card.appendChild(para("ur", h.ur, "ur")); else card.appendChild(para("en", h.en));
  card.appendChild(fold("Arabic, with its chain", function (x) { x.appendChild(para("ar", h.ar, "ar")); }));
  if (ur) card.appendChild(fold("English", function (x) { x.appendChild(para("en", h.en)); }));
  else if (h.ur) card.appendChild(fold("Urdu", function (x) { x.appendChild(para("ur", h.ur, "ur")); }));
  var act = el("div", "actions"); act.appendChild(saveButton(ref)); card.appendChild(act);
  return card;
}
function hadithCard(ref) { return hadith(ref.c, ref.i).then(function (h) { return hadithNode(h, ref); }); }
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
  var dc = r() < 0.7 ? "bukhari" : "muslim", dl = META.hadith[dc].dhikr, di = dl[Math.floor(r() * dl.length)];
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
  return Promise.all(refs.map(cardFor)).then(function (cards) {
    main.textContent = "";
    cards = cards.filter(Boolean);
    deckTotal = cards.length;
    cards.forEach(function (c) { main.appendChild(section(c)); });
    var e = el("div", "card end"), act = el("div", "actions"), left = MAX_DECKS - 1 - st.n;
    e.appendChild(el("h2", null, "Khalāṣ"));
    if (left > 0) {
      e.appendChild(el("p", null, "That is this deck. " + (left === 1 ? "One more is" : left + " more are") + " there today if you want it."));
      var b = el("button", "pill solid", "Another deck");
      b.onclick = function () { var s2 = dayState(); s2.n = Math.min(MAX_DECKS - 1, s2.n + 1); store.set("zad.day", s2); buildToday(); };
      act.appendChild(b);
    } else {
      e.appendChild(el("p", null, "That is today's reading. A new deck comes tomorrow, in shāʾ Allāh."));
    }
    var rb = el("button", "pill", "Read the Qur'an with tafsīr");
    rb.onclick = function () { show("read"); };
    act.appendChild(rb); e.appendChild(act);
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

// ---------------------------------------------------------------- Qur'an: passage by passage, with al-Saʿdī under each
var reading = null, GROUPS = 3;
function buildRead() {
  var main = $("read"); main.textContent = ""; reading = null; setHead();
  main.appendChild(searchBox("A word, a sūrah, or 2:255", quranSearch));
  if (pos) {
    var r = el("button", "row resume"), mid = el("div", "mid");
    mid.appendChild(el("b", null, "Continue reading"));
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
function passageNode(d, s, g) {
  var n = d.ar.length, from = d.su[g][0], to = g + 1 < d.su.length ? d.su[g + 1][0] - 1 : n, box = el("div", "passage");
  for (var a = from; a <= to; a++) {
    var row = el("div", "ayah"); row.dataset.a = a;
    row.appendChild(el("div", "num", s + ":" + a));
    row.appendChild(para("ar quran", d.ar[a - 1], "ar"));
    row.appendChild(translation(d, a));
    var act = el("div", "actions"); act.appendChild(saveButton({ k: "a", s: s, a: a })); row.appendChild(act);
    box.appendChild(row);
  }
  var t = el("div", "tafsir");
  t.appendChild(el("div", "label", "Tafsīr al-Saʿdī · " + s + ":" + from + (to > from ? "–" + to : "")));
  t.appendChild(para("ur", d.su[g][1], "ur"));
  box.appendChild(t);
  return box;
}
function openSurah(s, a) {
  show("read", true);
  var main = $("read"); main.textContent = "";
  return surah(s).then(function (d) {
    var n = d.ar.length, total = d.su.length;
    a = Math.max(1, Math.min(a || 1, n));
    var first = d.sw[a - 1], last = first - 1;
    reading = { s: s }; setHead();
    var back = el("button", "pill", "‹ All sūrahs"); back.onclick = buildRead; main.appendChild(back);
    var earlier = el("button", "pill more", "Earlier"), list = el("div"), more = el("button", "pill more solid", "More");
    main.appendChild(earlier); main.appendChild(list); main.appendChild(more);
    function sync() {
      earlier.hidden = first <= 0;
      more.textContent = last >= total - 1 ? (s < 114 ? "Next sūrah: " + surahName(s + 1) : "End of the Qur'an") : "More";
      more.disabled = last >= total - 1 && s >= 114;
    }
    function append() { var end = Math.min(total - 1, last + GROUPS); for (var g = last + 1; g <= end; g++) list.appendChild(passageNode(d, s, g)); last = end; sync(); }
    earlier.onclick = function () {
      var start = Math.max(0, first - GROUPS), h0 = main.scrollHeight;
      for (var g = first - 1; g >= start; g--) list.insertBefore(passageNode(d, s, g), list.firstChild);
      first = start; sync(); main.scrollTop += main.scrollHeight - h0;
    };
    more.onclick = function () { if (last >= total - 1) { if (s < 114) openSurah(s + 1, 1); } else append(); };
    append();
    var target = list.querySelector('.ayah[data-a="' + a + '"]');
    main.scrollTop = target && a > d.su[first][0] ? target.offsetTop - 70 : 0;
    pos = { s: s, a: a }; store.set("zad.pos", pos);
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
      var y = rows[i].offsetTop + rows[i].offsetHeight;
      if (y > top) { pos = { s: reading.s, a: +rows[i].dataset.a }; store.set("zad.pos", pos); break; }
    }
  }, 400);
}, { passive: true });

// ---------------------------------------------------------------- Qur'an search
var VERSE = null;
function verseAt(i) {
  if (!VERSE) { VERSE = []; META.surahs.forEach(function (s) { for (var a = 1; a <= s.n; a++) VERSE.push([s.s, a]); }); }
  return VERSE[i];
}
function resultsPage(q) {
  var main = $("read"); main.textContent = ""; reading = null; setHead();
  var back = el("button", "pill", "‹ All sūrahs"); back.onclick = buildRead; main.appendChild(back);
  var box = searchBox("Search the Qur'an", quranSearch, q); box.style.marginTop = "12px"; main.appendChild(box);
  main.scrollTop = 0;
  return main;
}
function quranSearch(q) {
  var m = q.match(/^(\d{1,3})\s*[:\s.\-]\s*(\d{1,3})$/), only = q.match(/^\d{1,3}$/);
  if (m && +m[1] >= 1 && +m[1] <= 114 && +m[2] >= 1 && +m[2] <= META.surahs[+m[1] - 1].n) return openSurah(+m[1], +m[2]);
  if (only && +q >= 1 && +q <= 114) return openSurah(+q, 1);
  var main = resultsPage(q), norm = function (t) { return t.toLowerCase().replace(/[^a-z]/g, ""); }, nq = norm(q);
  if (nq.length >= 3) {
    META.surahs.filter(function (s) { return norm(s.name).indexOf(nq) >= 0 || norm(s.en).indexOf(nq) >= 0; }).slice(0, 5).forEach(function (s) {
      var r = el("button", "row"); r.appendChild(el("span", "n", String(s.s)));
      var mid = el("div", "mid"); mid.appendChild(el("b", null, "Sūrah " + s.name)); mid.appendChild(el("span", null, s.en + " · " + s.n + " āyāt"));
      r.appendChild(mid); r.onclick = function () { openSurah(s.s, 1); }; main.appendChild(r);
    });
  }
  var status = el("p", "hint", "Searching…"); main.appendChild(status);
  getJSON("search.json").then(function (S) {
    var arabic = isArabicScript(q), found = [], field, needle;
    // Arabic letters: the Qur'an's own text first, then the Urdu translation
    if (arabic) {
      needle = plainAr(q).replace(/\s+/g, " "); field = "ar";
      S.ar.forEach(function (t, i) { if (t.replace(/\s+/g, " ").indexOf(needle) >= 0) found.push(i); });
      if (!found.length) { needle = q; field = "ur"; S.ur.forEach(function (t, i) { if (t.indexOf(needle) >= 0) found.push(i); }); }
    } else {
      needle = q.toLowerCase(); field = "en";
      S.en.forEach(function (t, i) { if (t.toLowerCase().indexOf(needle) >= 0) found.push(i); });
    }
    status.textContent = found.length ? found.length + (found.length === 1 ? " āyah" : " āyāt") + (found.length > 80 ? ", showing the first 80" : "")
      : "No āyah has those words. Try one shorter word.";
    found.slice(0, 80).forEach(function (i) {
      var v = verseAt(i), b = el("button", "hit");
      b.appendChild(el("div", "where", surahName(v[0]) + " " + v[0] + ":" + v[1]));
      var sn = el("div", "snip" + (field === "en" ? "" : field === "ur" ? " ur" : " ar"));
      if (field !== "en") { sn.dir = "rtl"; sn.lang = field; }
      snippet(sn, field === "ar" ? S.ar[i].replace(/\s+/g, " ") : S[field][i], needle, field === "en");
      b.appendChild(sn);
      if (field === "ar") b.appendChild(el("div", "snip", S.en[i].slice(0, 140) + (S.en[i].length > 140 ? "…" : "")));
      b.onclick = function () { openSurah(v[0], v[1]); };
      main.appendChild(b);
    });
    if (arabic) {
      var t = el("button", "pill more", "Search inside Tafsīr al-Saʿdī too");
      t.onclick = function () { t.remove(); tafsirSearch(main, q); };
      main.appendChild(t);
    }
  }).catch(function () { status.textContent = "The search could not open its index."; });
}
// The tafsīr is in Urdu, so this looks for Urdu or Arabic words in it, sūrah by sūrah.
function tafsirSearch(main, q) {
  var status = el("p", "hint", "Searching the tafsīr…"), count = 0, s = 1, needle = plainAr(q); main.appendChild(status);
  (function next() {
    if (s > 114 || count >= 60 || tab !== "read" || reading || !status.isConnected) {
      status.textContent = count ? count + (count >= 60 ? " or more places in the tafsīr, showing 60" : " places in the tafsīr") : "Nothing in the tafsīr with those words.";
      return;
    }
    var cur = s++;
    surah(cur).then(function (d) {
      d.su.forEach(function (g) {
        if (count >= 60) return;
        var hay = plainAr(g[1]);
        if (hay.indexOf(needle) < 0) return;
        count++;
        var b = el("button", "hit");
        b.appendChild(el("div", "where", "Tafsīr · " + surahName(cur) + " " + cur + ":" + g[0]));
        var sn = el("div", "snip ur"); sn.dir = "rtl"; sn.lang = "ur"; snippet(sn, hay, needle, false); b.appendChild(sn);
        b.onclick = function () { openSurah(cur, g[0]); };
        main.insertBefore(b, status);
      });
      status.textContent = "Searching the tafsīr… sūrah " + cur + " of 114";
      setTimeout(next, 0);
    }).catch(function () { setTimeout(next, 0); });
  })();
}

// ---------------------------------------------------------------- Hadith: the two Ṣaḥīḥs, by book, with search
var hview = null, HPAGE = 12;
function buildHadith() {
  var main = $("hadith"); main.textContent = ""; hview = null; setHead();
  var online = el("div"); main.appendChild(online); onlineHome(online);
  main.appendChild(el("h3", null, "Search the two Ṣaḥīḥs"));
  main.appendChild(searchBox("A word, or a hadith number", hadithSearch));
  ["bukhari", "muslim"].forEach(function (c) {
    var H = META.hadith[c];
    main.appendChild(el("h3", null, H.title + " · " + H.count.toLocaleString() + " hadith"));
    H.books.forEach(function (b, bi) {
      var r = el("button", "row"), mid = el("div", "mid");
      mid.appendChild(el("b", null, b[0])); mid.appendChild(el("span", null, b[1].length + " hadith"));
      r.appendChild(mid); r.onclick = function () { openBook(c, bi); }; main.appendChild(r);
    });
  });
  main.scrollTop = 0;
}
function openBook(c, bi) {
  var main = $("hadith"), b = META.hadith[c].books[bi], refs = b[1].map(function (i) { return { k: "h", c: c, i: i }; });
  main.textContent = ""; hview = { title: b[0] }; setHead();
  var back = el("button", "pill", "‹ All books"); back.onclick = buildHadith; back.style.marginBottom = "12px"; main.appendChild(back);
  var list = el("div"), more = el("button", "pill more solid", "More"), shown = 0;
  main.appendChild(list); main.appendChild(more);
  function append() {
    var part = refs.slice(shown, shown + HPAGE); shown += part.length;
    more.hidden = shown >= refs.length;
    return Promise.all(part.map(cardFor)).then(function (cards) { cards.filter(Boolean).forEach(function (x) { list.appendChild(x); }); });
  }
  more.onclick = append; main.scrollTop = 0;
  return append();
}
function hadithSearch(q) {
  var main = $("hadith"), token = {}; main.textContent = ""; hview = { title: "Search", token: token }; setHead();
  var back = el("button", "pill", "‹ All books"); back.onclick = buildHadith; main.appendChild(back);
  var box = searchBox("Search the hadith", hadithSearch, q); box.style.marginTop = "12px"; main.appendChild(box);
  var status = el("p", "hint", "Searching…"), list = el("div"); main.appendChild(status); main.appendChild(list);
  var arabic = isArabicScript(q), needle = arabic ? plainAr(q) : q.toLowerCase(), number = /^\d{1,4}$/.test(q), count = 0, jobs = [], at = 0;
  ["bukhari", "muslim"].forEach(function (c) {
    var n = Math.ceil(META.hadith[c].count / META.hadith[c].chunk);
    for (var k = 0; k < n; k++) jobs.push([c, k]);
  });
  (function next() {
    if (!hview || hview.token !== token) return;
    if (at >= jobs.length || count >= 60) {
      status.textContent = count ? count + (count >= 60 ? " or more hadith, showing 60" : " hadith") : "No hadith in the two Ṣaḥīḥs here has those words.";
      return;
    }
    var job = jobs[at++];
    hchunk(job[0], job[1]).then(function (items) {
      if (!hview || hview.token !== token) return;
      items.forEach(function (h, j) {
        if (count >= 60) return;
        var hit = number ? h.n === q : arabic ? (plainAr(h.ar).indexOf(needle) >= 0 || (h.ur && h.ur.indexOf(q) >= 0)) : h.en.toLowerCase().indexOf(needle) >= 0;
        if (!hit) return;
        count++;
        list.appendChild(hadithNode(h, { k: "h", c: job[0], i: job[1] * META.hadith[job[0]].chunk + j }));
      });
      status.textContent = "Searching… " + Math.round(at / jobs.length * 100) + "%";
      setTimeout(next, 0);
    }).catch(function () { setTimeout(next, 0); });
  })();
}

// ---------------------------------------------------------------- Online: hadith with explanation (HadeethEnc.com)
// The one thing fetched from outside the app. On the phone the request is made by the app itself, which allows
// this address alone; the page cannot reach anything else.
var API = "https://hadeethenc.com/api/v1/", netWait = {}, netSeq = 0, netCache = {};
window.__zadNet = function (id, ok, body) {
  var w = netWait[id]; if (!w) return; delete netWait[id];
  if (!ok) return w.no(new Error(body));
  try { w.yes(JSON.parse(body)); } catch (e) { w.no(e); }
};
function net(path) {
  if (netCache[path]) return Promise.resolve(netCache[path]);
  var p = NATIVE && NATIVE.fetch ? new Promise(function (yes, no) {
    var id = "n" + (++netSeq); netWait[id] = { yes: yes, no: no };
    setTimeout(function () { if (netWait[id]) { delete netWait[id]; no(new Error("timeout")); } }, 40000);
    NATIVE.fetch(id, API + path);
  }) : fetch(API + path).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
  return p.then(function (d) { netCache[path] = d; return d; });
}
function encLang() { return settings.lang === "ur" ? "ur" : "en"; }
function offlineNote(main, retry) {
  var box = el("div", "set");
  box.appendChild(el("b", null, "Could not reach HadeethEnc"));
  box.appendChild(el("p", null, "This part needs the internet. The Qur'an, the tafsīr and the two Ṣaḥīḥs below work without it."));
  var b = el("button", "pill", "Try again"); b.onclick = retry; box.appendChild(b);
  main.appendChild(box);
}
function onlineHome(holder) {
  holder.textContent = "";
  holder.appendChild(el("h3", null, "With explanation · online"));
  var status = el("p", "hint", "Loading the topics…"); holder.appendChild(status);
  return net("categories/roots/?language=" + encLang()).then(function (roots) {
    status.textContent = "Ṣaḥīḥ and ḥasan hadith with a scholar-written explanation, from HadeethEnc.com.";
    roots.forEach(function (c) {
      var r = el("button", "row"), mid = el("div", "mid");
      mid.appendChild(el("b", null, c.title)); mid.appendChild(el("span", null, (c.hadeeths_count || "") + " hadith"));
      r.appendChild(mid); r.onclick = function () { openTopic(c.id, c.title, null); }; holder.appendChild(r);
    });
    return roots;
  }).catch(function () {
    status.remove();
    offlineNote(holder, function () { onlineHome(holder); });
    return null;
  });
}
function topicPage(title) {
  var main = $("hadith"); main.textContent = ""; hview = { title: title, token: {} }; setHead();
  var back = el("button", "pill", "‹ All books"); back.onclick = buildHadith; back.style.marginBottom = "12px"; main.appendChild(back);
  main.scrollTop = 0;
  return main;
}
// A topic: its sub-topics if it has any, then its hadith (titles), a page at a time.
function openTopic(id, title) {
  var main = topicPage(title), token = hview.token, status = el("p", "hint", "Loading…"); main.appendChild(status);
  return net("categories/list/?language=" + encLang()).then(function (all) {
    if (!hview || hview.token !== token) return;
    var kids = all.filter(function (c) { return String(c.parent_id) === String(id); });
    if (kids.length) {
      main.appendChild(el("h3", null, "Topics"));
      kids.forEach(function (c) {
        var r = el("button", "row"), mid = el("div", "mid");
        mid.appendChild(el("b", null, c.title)); mid.appendChild(el("span", null, (c.hadeeths_count || "") + " hadith"));
        r.appendChild(mid); r.onclick = function () { openTopic(c.id, c.title); }; main.appendChild(r);
      });
    }
    main.appendChild(el("h3", null, "Hadith"));
    var list = el("div"), more = el("button", "pill more solid", "More"), page = 0, last = 1;
    main.appendChild(list); main.appendChild(more);
    function load() {
      more.disabled = true;
      return net("hadeeths/list/?language=" + encLang() + "&category_id=" + id + "&page=" + (page + 1) + "&per_page=20").then(function (r) {
        if (!hview || hview.token !== token) return;
        page++; last = +(r.meta && r.meta.last_page) || 1;
        (r.data || []).forEach(function (h) {
          var b = el("button", "hit"); b.appendChild(el("div", "snip" + (encLang() === "ur" ? " ur" : ""), h.title));
          if (encLang() === "ur") { b.dir = "rtl"; b.lang = "ur"; }
          b.onclick = function () { openOnline(h.id, id, title); }; list.appendChild(b);
        });
        status.textContent = (r.meta && r.meta.total_items ? r.meta.total_items + " hadith in this topic" : "");
        more.disabled = false; more.hidden = page >= last;
        return r;
      });
    }
    more.onclick = load;
    return load();
  }).catch(function () {
    if (!hview || hview.token !== token) return;
    status.remove(); offlineNote(main, function () { openTopic(id, title); });
  });
}
function openOnline(hid, topicId, topicTitle) {
  var main = topicPage(topicTitle), token = hview.token, status = el("p", "hint", "Loading…");
  main.firstChild.textContent = "‹ " + topicTitle; main.firstChild.onclick = function () { openTopic(topicId, topicTitle); };
  hview.up = main.firstChild.onclick;
  main.appendChild(status);
  return net("hadeeths/one/?language=" + encLang() + "&id=" + hid).then(function (h) {
    if (!hview || hview.token !== token) return;
    status.remove();
    var ur = encLang() === "ur", cls = ur ? "ur" : "en", lang = ur ? "ur" : null, card = el("div", "card t-hadith");
    card.appendChild(el("div", "label", "Hadith"));
    var g = [h.grade, h.attribution].filter(Boolean).join(" · ");
    if (g) { var gb = el("div", "grade", g); if (ur) { gb.dir = "rtl"; gb.lang = "ur"; } card.appendChild(gb); }
    card.appendChild(para(cls, h.hadeeth || h.title || "", lang));
    if (h.hadeeth_ar) card.appendChild(fold("Arabic", function (x) {
      x.appendChild(para("ar", h.hadeeth_ar, "ar"));
      var ga = [h.grade_ar, h.attribution_ar].filter(Boolean).join(" · "); if (ga) x.appendChild(para("ar", ga, "ar"));
    }));
    if (h.explanation) {
      var n = el("div", "note"); n.appendChild(el("div", "label", "Explanation"));
      n.appendChild(para(cls, h.explanation, lang)); card.appendChild(n);
    }
    if (h.hints && h.hints.length) {
      var b = el("div", "note"); b.appendChild(el("div", "label", "Benefits"));
      h.hints.forEach(function (t, i) { b.appendChild(para(cls, (i + 1) + ". " + t, lang)); });
      card.appendChild(b);
    }
    card.appendChild(el("p", "src", "From HadeethEnc.com (Encyclopedia of Translated Prophetic Hadiths), hadith no. " + hid + (h.reference ? " · " + h.reference : "")));
    main.appendChild(card);
    return h;
  }).catch(function () {
    if (!hview || hview.token !== token) return;
    status.remove(); offlineNote(main, function () { openOnline(hid, topicId, topicTitle); });
  });
}

// ---------------------------------------------------------------- Saved, Light, Settings
function buildSaved() {
  var main = $("saved"); main.textContent = "";
  if (!saved.length) { main.appendChild(el("p", "empty", "Nothing saved yet. Tap Save on an āyah or a hadith to keep it here.")); return; }
  Promise.all(saved.map(cardFor)).then(function (cards) { cards.filter(Boolean).forEach(function (c) { main.appendChild(c); }); });
}
function buildLight() {
  var main = $("light"); main.textContent = "";
  main.appendChild(el("p", "hint", "Light anecdotes from Ibn al-Jawzī's Akhbār al-Ḥamqā wa al-Mughaffalīn, quoted from the book."));
  Promise.all(CUR.light.map(function (c) { return curatedCard({ k: "c", id: c.id }); })).then(function (cards) {
    cards.forEach(function (c) { main.appendChild(c); });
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
var dirty = false;
function setSetting(k, v) { settings[k] = v; store.set("zad.settings", settings); applySettings(); buildSettings(); dirty = true; }
function buildSettings() {
  var main = $("settings"), top = main.scrollTop; main.textContent = "";
  var a = el("div", "set"); a.appendChild(el("b", null, "Translation language"));
  a.appendChild(el("p", null, "For the āyāt and the hadith. The tafsīr is always al-Saʿdī in Urdu."));
  a.appendChild(seg([["en", "English"], ["ur", "اردو"]], settings.lang, function (v) { setSetting("lang", v); })); main.appendChild(a);
  var b = el("div", "set"); b.appendChild(el("b", null, "Qur'an text size"));
  b.appendChild(seg([[22, "Small"], [26, "Medium"], [30, "Large"], [34, "Largest"]], settings.size, function (v) { setSetting("size", v); })); main.appendChild(b);
  var c = el("div", "set"); c.appendChild(el("b", null, "Deck length"));
  c.appendChild(el("p", null, "Up to three decks a day. Then it ends until tomorrow."));
  c.appendChild(seg([[false, "9 cards"], [true, "13 cards"]], settings.long, function (v) { setSetting("long", v); })); main.appendChild(c);
  var d = el("div", "set about");
  [["What is in Zād", "The whole Qur'an with Tafsīr al-Saʿdī, and " + (META.hadith.bukhari.count + META.hadith.muslim.count).toLocaleString() + " hadith from Ṣaḥīḥ al-Bukhārī and Ṣaḥīḥ Muslim only. All of that is inside the app and works offline. No ads, no video."],
   ["The internet", "Used for one thing only: the hadith with explanations, fetched from HadeethEnc.com. The app cannot contact any other address."],
   ["Qur'an", "Text and font of the King Fahd Complex (Uthmanic script, Ḥafṣ). English: Rowwad Translation Center (QuranEnc). Urdu: Muḥammad Jūnāgaṛhī."],
   ["Tafsīr", "Taysīr al-Karīm al-Raḥmān by Shaykh ʿAbd al-Raḥmān al-Saʿdī, in its Urdu translation."],
   ["Hadith", "Arabic, English and Urdu from the open hadith-api collection. Numbers follow the common numbering for al-Bukhārī and ʿAbd al-Bāqī's for Muslim. Narrations too long for a card, and repeats that only give another chain, are left out."],
   ["Where English is marked “Claude”", "It is a machine rendering of the Arabic quoted beside it, and no scholar has reviewed it."],
   ["Library built", META.built || "—"]
  ].forEach(function (x) { var p = el("p"); p.appendChild(el("b", null, x[0] + ". ")); p.appendChild(document.createTextNode(x[1])); d.appendChild(p); });
  main.appendChild(d); main.scrollTop = top;
}

// ---------------------------------------------------------------- tabs
var TABS = ["today", "read", "hadith", "saved", "light", "settings"], tab = "today", before = "today";
function setHead() {
  var names = { today: "Zād", read: reading ? surahName(reading.s) : "Qur'an", hadith: hview ? hview.title : "Hadith", saved: "Saved", light: "Light", settings: "Settings" };
  $("brand").textContent = names[tab];
  $("barwrap").style.visibility = tab === "today" ? "visible" : "hidden";
  $("gear").textContent = tab === "settings" ? "Done" : "Settings";
  if (tab !== "today") $("count").textContent = ""; else progress();
}
function show(t, keep) {
  if (t !== "settings") before = t;
  tab = t;
  TABS.forEach(function (x) { $(x).hidden = x !== t; });
  [].forEach.call(document.querySelectorAll("nav button"), function (b) { b.className = b.dataset.tab === t ? "on" : ""; });
  if (t === "read" && !keep && !$("read").children.length) buildRead();
  if (t === "hadith" && !keep && !$("hadith").children.length) buildHadith();
  if (t === "saved") buildSaved();
  if (t === "settings") buildSettings();
  if (t === "today" && dirty) { dirty = false; buildToday(); }
  setHead();
}
[].forEach.call(document.querySelectorAll("nav button"), function (b) {
  b.onclick = function () {
    var t = b.dataset.tab;
    if (t === tab && t === "read") buildRead();
    else if (t === tab && t === "hadith") buildHadith();
    else show(t);
  };
});
$("gear").onclick = function () {
  if (tab !== "settings") return show("settings");
  var back = before;
  if (dirty) {                       // the language or size changed: what is open is drawn again
    $("hadith").textContent = ""; hview = null;
    if (reading && pos) { openSurah(pos.s, pos.a); } else { $("read").textContent = ""; reading = null; }
  }
  show(back);
};
// the phone's Back button: true means "handled here"
window.__zadBack = function () {
  if (tab === "settings") { $("gear").onclick(); return true; }
  if (tab === "read" && $("read").querySelector(".passage, .hit, .hint")) { buildRead(); return true; }
  if (tab === "hadith" && hview) { if (hview.up) hview.up(); else buildHadith(); return true; }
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
}).then(function () {
  if (location.hash !== "#e2e-online") return;
  // the emulator's check of the online part: topics, one topic's list, one hadith
  show("hadith");
  var t0 = Date.now();
  return net("categories/roots/?language=en").then(function (roots) {
    console.log("zad-online roots=" + roots.length + " first=" + JSON.stringify(roots[0]));
    return openTopic(roots[4].id, roots[4].title);
  }).then(function (r) {
    console.log("zad-online list=" + (r && r.data ? r.data.length : -1) + " meta=" + JSON.stringify(r && r.meta));
    return openOnline(r.data[0].id, 5, "Topic");
  }).then(function (h) {
    console.log("zad-online one keys=" + Object.keys(h || {}).join(",") + " grade=" + (h && h.grade) + " hints=" + (h && h.hints && h.hints.length) + " ms=" + (Date.now() - t0));
    console.log("zad-online done");
  }).catch(function (e) { console.log("zad-online failed " + e); });
}).catch(function (e) {
  $("today").textContent = "";
  $("today").appendChild(section(el("p", "empty", "Zād could not open its library. Close the app and open it again.")));
  if (window.console) console.error(e);
});
if (!NATIVE && "serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(function () {});
