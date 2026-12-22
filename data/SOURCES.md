# Where the library comes from

| What | Source | Notes |
|---|---|---|
| Qur'an text (Uthmani, Ḥafṣ) | King Fahd Complex Hafs data v18, via `thetruetruth/quran-data-kfgqpc` | Written for the Complex's Hafs font v18 |
| English translation | Rowwad Translation Center (QuranEnc), via `quran-api` (`eng-rowwadtranslati`) | |
| Urdu translation | Muḥammad Jūnāgaṛhī, via `quran-api` (`urd-muhammadjunagar`) | |
| Tafsīr al-Saʿdī, Urdu | `spa5k/tafsir_api` (`ur-tafsir-as-saadi-urdu`) | The only tafsīr in the app |
| Qur'an font | KFGQPC Uthmanic Script Ḥafṣ v18 (King Fahd Complex) | |
| Search text | Simple-script Arabic via `quran-api` (`ara-quransimple`), marks removed | |
| Ṣaḥīḥ al-Bukhārī, Ṣaḥīḥ Muslim (Arabic, English, Urdu) | `fawazahmed0/hadith-api` | Only these two collections are used |
| Tadabbur, Salaf and Light cards | Quoted from the Arabic books through the Dalil library; English by Claude, labelled on each card | `curated.json` |

`tools/build_data.py` only selects and joins: it never writes or rewrites religious text.
Hadith left out of decks: repeats that only give another chain, and narrations longer than a card.
