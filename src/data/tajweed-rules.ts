/**
 * The 7 tajweed color families painted on the QVP Mushaf (matching TAJWEED_FAMILIES in
 * services/qvp-mushaf.ts and @quran.ws/tajwid-annotations) and shown in TajweedGuide.
 */
export interface TajweedRule {
  id: string;
  cpal: number[];
  colors: { light: string; sepia: string; dark: string };
  title: string;
  subtitle: string;
  body: string;
  /** Each case of the rule, with Arabic examples shown in the Quran font. */
  cases?: { text: string; examples?: string[] }[];
  examples?: string[];
}

export const TAJWEED_RULES: TajweedRule[] = [
  {
    id: "madd-lazim",
    cpal: [3, 9],
    colors: { light: "#7c1d6f", sepia: "#7c1d6f", dark: "#e06cd4" },
    title: "Mad Lazim & Wajib",
    subtitle: "4–6 harakat",
    body: "Ungu: dipanjangkan 4–6 harakat. Mencakup Mad Lazim (6 harakat, bertemu sukun asli/tasydid) dan Mad Wajib Muttasil (4–5 harakat, bertemu hamzah dalam satu kata).",
    examples: ["ٱلضَّآلِّينَ", "ٱلسَّمَآءِ"],
  },
  {
    id: "madd-jaiz",
    cpal: [4, 5],
    colors: { light: "#b45309", sepia: "#b45309", dark: "#f59e0b" },
    title: "Mad Jaiz & Tambahan",
    subtitle: "2, 4, atau 6 harakat",
    body: "Kuning amber: mencakup Mad Jaiz Munfasil, Mad 'Aridh lis-Sukun saat waqaf, Mad Lin, Mad Shilah Kubra, dan Mad Badal.",
    examples: ["ٱلْعَٰلَمِينَ", "إِنَّآ أَعْطَيْنَٰكَ"],
  },
  {
    id: "ghunnah",
    cpal: [6],
    colors: { light: "#d96a00", sepia: "#d96a00", dark: "#ff9b3d" },
    title: "Ghunnah",
    subtitle: "Dengung 2 harakat",
    body: "Oranye: dibaca berdengung dari hidung selama 2 harakat, terutama pada huruf nun bertasydid (نّ) dan mim bertasydid (مّ).",
    examples: ["إِنَّ", "ثُمَّ"],
  },
  {
    id: "ikhfa",
    cpal: [],
    colors: { light: "#047857", sepia: "#047857", dark: "#34d399" },
    title: "Ikhfa' & Iqlab",
    subtitle: "Samar & bunyi mim",
    body: "Hijau zamrud: bunyi nun sukun/tanwin atau mim sukun disamarkan dengan dengung 2 harakat:",
    cases: [
      { text: "Ikhfa' haqiqi: nun sukun/tanwin bertemu 15 huruf ikhfa'.", examples: ["أَنتُمْ", "مِن قَبْلِ"] },
      { text: "Ikhfa' syafawi: mim sukun bertemu ba.", examples: ["تَرْمِيهِم بِحِجَارَةٍ"] },
      { text: "Iqlab: nun sukun/tanwin bertemu ba, dibaca seperti mim.", examples: ["مِنۢ بَعْدِ"] },
    ],
  },
  {
    id: "idgham",
    cpal: [],
    colors: { light: "#0369a1", sepia: "#0369a1", dark: "#38bdf8" },
    title: "Idgham",
    subtitle: "Peleburan huruf",
    body: "Biru: huruf sukun/tanwin dileburkan ke huruf berikutnya (Idgham Bighunnah dengan dengung 2 harakat, atau Bilaghunnah tanpa dengung).",
    examples: ["مَن يَقُولُ", "مِن رَّبِّهِمْ"],
  },
  {
    id: "qalqalah",
    cpal: [8],
    colors: { light: "#c81e1e", sepia: "#c81e1e", dark: "#ff5c5c" },
    title: "Qalqalah",
    subtitle: "Pantulan huruf",
    body: "Merah: huruf ق ط ب ج د yang bersukun dibaca memantul, lebih kuat ketika waqaf di akhir ayat.",
    examples: ["أَحَدٌ", "وَتَبَّ"],
  },
  {
    id: "silent",
    cpal: [1, 2, 15],
    colors: { light: "#94a3b8", sepia: "#94a3b8", dark: "#64748b" },
    title: "Tidak dibaca",
    subtitle: "Hamzah washal & Lam syamsiyah",
    body: "Abu-abu: huruf yang tidak dilafalkan saat disambung, seperti hamzah washal di tengah bacaan dan lam syamsiyah.",
    examples: ["ٱلشَّمْسِ", "قَالُوا۟"],
  },
];

export const TAJWEED_RULES_EN: TajweedRule[] = [
  {
    id: "madd-lazim",
    cpal: [3, 9],
    colors: { light: "#7c1d6f", sepia: "#7c1d6f", dark: "#e06cd4" },
    title: "Madd Lazim & Wajib",
    subtitle: "4–6 counts",
    body: "Purple: stretched 4–6 counts. Covers Madd Lazim (6 counts before sukun/shaddah) and Madd Wajib Muttasil (4–5 counts before hamzah in the same word).",
    examples: ["ٱلضَّآلِّينَ", "ٱلسَّمَآءِ"],
  },
  {
    id: "madd-jaiz",
    cpal: [4, 5],
    colors: { light: "#b45309", sepia: "#b45309", dark: "#f59e0b" },
    title: "Madd Jaiz & Extended",
    subtitle: "2, 4, or 6 counts",
    body: "Amber: covers Madd Jaiz Munfasil, Madd 'Arid lis-Sukun on stopping, Madd Lin, Madd Silah Kubra, and Madd Badal.",
    examples: ["ٱلْعَٰلَمِينَ", "إِنَّآ أَعْطَيْنَٰكَ"],
  },
  {
    id: "ghunnah",
    cpal: [6],
    colors: { light: "#d96a00", sepia: "#d96a00", dark: "#ff9b3d" },
    title: "Ghunnah",
    subtitle: "2-count nasalization",
    body: "Orange: held with a 2-count nasal sound, especially on nun or mim with shaddah.",
    examples: ["إِنَّ", "ثُمَّ"],
  },
  {
    id: "ikhfa",
    cpal: [],
    colors: { light: "#047857", sepia: "#047857", dark: "#34d399" },
    title: "Ikhfa' & Iqlab",
    subtitle: "Concealment & conversion",
    body: "Emerald green: nun sakinah/tanwin or mim sakinah is softly concealed with 2-count nasalization:",
    cases: [
      { text: "Ikhfa': nun sakinah/tanwin before the 15 ikhfa' letters.", examples: ["أَنتُمْ", "مِن قَبْلِ"] },
      { text: "Labial ikhfa': mim sakinah before ba.", examples: ["تَرْمِيهِم بِحِجَارَةٍ"] },
      { text: "Iqlab: nun sakinah/tanwin before ba, pronounced like mim.", examples: ["مِنۢ بَعْدِ"] },
    ],
  },
  {
    id: "idgham",
    cpal: [],
    colors: { light: "#0369a1", sepia: "#0369a1", dark: "#38bdf8" },
    title: "Idgham",
    subtitle: "Merging",
    body: "Sky blue: merges nun sakinah/tanwin into the following letter (with 2-count ghunnah or without ghunnah).",
    examples: ["مَن يَقُولُ", "مِن رَّبِّهِمْ"],
  },
  {
    id: "qalqalah",
    cpal: [8],
    colors: { light: "#c81e1e", sepia: "#c81e1e", dark: "#ff5c5c" },
    title: "Qalqalah",
    subtitle: "Echo / bounce",
    body: "Red: the letters ق ط ب ج د with sukun are pronounced with a bounce, stronger when stopping at the end of an ayah.",
    examples: ["أَحَدٌ", "وَتَبَّ"],
  },
  {
    id: "silent",
    cpal: [1, 2, 15],
    colors: { light: "#94a3b8", sepia: "#94a3b8", dark: "#64748b" },
    title: "Silent",
    subtitle: "Hamzat al-wasl & sun lam",
    body: "Gray: letters not pronounced aloud when connecting, such as hamzat al-wasl mid-recitation and sun-letter lam.",
    examples: ["ٱلشَّمْسِ", "قَالُوا۟"],
  },
];
