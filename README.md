# Zād

A deen-only reading app: a short daily deck that ends, drawn from a library that lives inside the app.

- The whole Qur'an in the King Fahd Complex script, with Tafsīr al-Saʿdī in Urdu, and search.
- Hadith from Ṣaḥīḥ al-Bukhārī and Ṣaḥīḥ Muslim only, by book, with search.
- No ads, no video, no feed from outside. The Android app does not even ask for internet access.

`index.html`, `app.js`, `app.css` are the app. `data/` is the library (`data/SOURCES.md` says where each part comes from).
`android/` wraps it as an Android app; GitHub builds it and checks it on an emulator (`.github/workflows/android.yml`).
English marked "Claude" is a machine rendering of the Arabic beside it, not reviewed by a scholar.
Fonts: KFGQPC Uthmanic Script Ḥafṣ (King Fahd Complex) for the Qur'an; Amiri (SIL Open Font License) for other Arabic.
