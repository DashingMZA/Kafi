# Quran Lab tajweed table

Made from the dataset [Quran-Lab/quran-tajweed-phonetics](https://huggingface.co/datasets/Quran-Lab/quran-tajweed-phonetics)
by `scripts/build-quranlab-tajweed.mjs`. It is a derivative of that dataset, so it is under the
Quran-Lab No-Profit License 1.2 in `LICENSE` beside it, not under Kafi's GPL. Nothing it powers may
be charged for.

- `s<surah>.json`: per ayah, `l` (lengthening: unit, class index of lazim/muttasil/free/fixed2,
  counts, rule id, carries R189_AARED), `g` (geminate letters: unit, rule id or null) and `q`
  (qalqalah letters: unit, rule id). Units count the ayah's units without the word bars.
- `rules.json`: each rule's names and the one citation row it shows.
