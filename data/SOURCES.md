# Where the library comes from

| What | Source | Notes |
|---|---|---|
| Qur'an text (Uthmani, Ḥafṣ) | King Fahd Complex text, via `fawazahmed0/quran-api` (`ara-quranuthmanihaf`) | |
| English translation | Rowwad Translation Center (QuranEnc), via `quran-api` (`eng-rowwadtranslati`) | |
| Urdu translation | Muḥammad Jūnāgaṛhī, via `quran-api` (`urd-muhammadjunagar`) | |
| Tafsīr al-Saʿdī, Arabic and Urdu | `spa5k/tafsir_api` (`ar-tafseer-al-saddi`, `ur-tafsir-as-saadi-urdu`) | |
| Al-Mukhtaṣar fī Tafsīr, English | Tafsir Center for Qur'anic Studies, via `tafsir_api` (`en-tafsir-al-mukhtasar`) | |
| Ṣaḥīḥ al-Bukhārī, Ṣaḥīḥ Muslim (Arabic, English, Urdu) | `fawazahmed0/hadith-api` | Only these two collections are used |
| Tadabbur, Salaf and Light cards | Quoted from the Arabic books through the Dalil library; English by Claude, labelled on each card | `curated.json` |

`tools/build_data.py` only selects and joins: it never writes or rewrites religious text.
Hadith left out of decks: repeats that only give another chain, and narrations longer than a card.
