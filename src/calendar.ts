/** The special-days calendar and matching (no screen parts): see days.ts. */
import type { Short } from "./types";

/**
 * id, emoji, English, Bangla, importance (1 major, 2 normal, 3 minor), days ahead to start preparing, when, words, calendars.
 * when: "w5" every Friday · "12-16" a fixed date · "+n" lasts n more days (seasons) · "n5.0.2" 2nd Sunday of May
 * (month.weekday.nth, nth 5 = last) · "bf" / "cm" / "sbs" Black Friday / Cyber Monday / Small Business Saturday ·
 * "m…" moon-based: Bangladesh dates (yymmdd), estimates.
 * words: a "*" end also matches longer words (ঈদের, ramadans); a "~" start counts only near the day (generic words like "eid").
 * calendars: "g" = the global calendar (everyone); product types (cloth, beauty…) = the brand calendar for those products.
 */
type Row = [string, string, string, string, 1 | 2 | 3, number, string, string, string];
const ALL = "cloth beauty food tech home kids health fin travel";
const SALE = "cloth beauty tech home kids";
const ROWS: Row[] = [
  ["fri", "🕌", "Friday (Jumma)", "জুম্মা", 1, 1, "w5", "jumma*,jummah,jumuah,jumah,জুম্মা*,জুমা,জুমার,জুমআ", "g"],
  [
    "ny",
    "🎆",
    "New Year",
    "ইংরেজি নববর্ষ",
    1,
    14,
    "01-01",
    "happy new year,new years eve,new year resolution*,31st night,thirty first night,নতুন বছর*,ইংরেজি নববর্ষ,~new year,~নববর্ষ*",
    "g cloth beauty food tech travel fin",
  ],
  [
    "school",
    "🎒",
    "Back to school",
    "নতুন ক্লাস",
    2,
    21,
    "01-01+14",
    "back to school,new session,school admission,স্কুলে ভর্তি*,নতুন ক্লাস*,নতুন বই*,বই উৎসব,school bag*,স্কুল ব্যাগ*",
    "kids tech cloth",
  ],
  [
    "meraj",
    "🌙",
    "Shab-e-Meraj",
    "শবে মেরাজ",
    1,
    14,
    "m240207 250127 260116 270106 271226",
    "shab e meraj,shab e miraj,shabe meraj,isra miraj,isra and miraj,lailatul miraj,শবে মেরাজ,শবে মিরাজ,মেরাজ*",
    "g",
  ],
  [
    "sarasw",
    "🪷",
    "Saraswati Puja",
    "সরস্বতী পূজা",
    2,
    14,
    "m240214 250203 260123 270211 280131",
    "saraswati puja,basant panchami,সরস্বতী পূজা*,সরস্বতী পুজো*,বসন্ত পঞ্চমী",
    "g cloth",
  ],
  [
    "barat",
    "🌙",
    "Shab-e-Barat",
    "শবে বরাত",
    1,
    14,
    "m240225 250214 260203 270124 280113",
    "shab e barat,shabe barat,shab e baraat,শবে বরাত,শব ই বরাত,বরাতের রাত",
    "g food",
  ],
  [
    "cny",
    "🧧",
    "Chinese New Year",
    "চীনা নববর্ষ",
    3,
    7,
    "m240210 250129 260217 270206 280126",
    "chinese new year,lunar new year",
    "food travel",
  ],
  [
    "valweek",
    "🌹",
    "Valentine week",
    "ভ্যালেন্টাইন সপ্তাহ",
    2,
    21,
    "02-07+7",
    "valentine week,rose day,chocolate day,teddy day,promise day,hug day,propose day,গোলাপ দিবস",
    "cloth beauty food",
  ],
  [
    "ramadan",
    "🌙",
    "Ramadan",
    "রমজান",
    1,
    28,
    "m240312+29 250302+29 260219+29 270209+29 280129+29",
    "ramadan*,ramzan*,ramazan*,রমজান*,রমযান*,রোজা*,ইফতার*,সেহরি*,iftar*,sehri*,suhoor,roza,रमज़ान,रमजान",
    "g food cloth beauty fin health",
  ],
  [
    "falgun",
    "🌼",
    "Pohela Falgun",
    "পহেলা ফাল্গুন",
    2,
    14,
    "02-14",
    "pohela falgun,pahela falgun,basanta utsab,বসন্ত উৎসব,পহেলা ফাল্গুন,~ফাল্গুন*,~বসন্ত*",
    "g cloth beauty",
  ],
  ["val", "💝", "Valentine's Day", "ভালোবাসা দিবস", 2, 21, "02-14", "valentine*,ভালোবাসা দিবস,ভালবাসা দিবস,ভ্যালেন্টাইন*", "g cloth beauty food"],
  [
    "ekushe",
    "🕯️",
    "21 February (Language Day)",
    "একুশে ফেব্রুয়ারি",
    1,
    21,
    "02-21",
    "ekushe*,একুশে*,শহীদ দিবস,ভাষা দিবস,mother language day,language day,language movement,ভাষা আন্দোলন*,২১ ফেব্রুয়ারি,21 february,21st february,shaheed dibosh",
    "g",
  ],
  ["women", "👩", "Women's Day", "নারী দিবস", 2, 14, "03-08", "womens day,women day,নারী দিবস,iwd", "g beauty cloth health fin"],
  ["holi", "🎨", "Holi", "দোলযাত্রা", 2, 14, "m240325 250314 260304 270322 280311", "holi,হোলি,দোলযাত্রা,দোল পূর্ণিমা,होली", "g"],
  [
    "chand",
    "🌙",
    "Chand Raat",
    "চাঁদ রাত",
    1,
    28,
    "m240410 250330 260320 270309 280226",
    "chand raat,chaand raat,চাঁদ রাত,চাঁদরাত*,মেহেদি*,mehndi,mehendi",
    "cloth beauty",
  ],
  ["consumer", "🛒", "Consumer Rights Day", "ভোক্তা অধিকার দিবস", 3, 7, "03-15", "consumer rights day,ভোক্তা অধিকার দিবস", "g fin"],
  [
    "qadr",
    "🌙",
    "Shab-e-Qadr",
    "শবে কদর",
    1,
    7,
    "m240406 250327 260316 270306 280224",
    "shab e qadr,shabe qadr,laylatul qadr,lailatul qadr,শবে কদর,লাইলাতুল কদর",
    "g",
  ],
  [
    "eidf",
    "🌙",
    "Eid ul-Fitr",
    "ঈদুল ফিতর",
    1,
    28,
    "m240411 250331 260321 270310 280227",
    "eid ul fitr,eid al fitr,eidulfitr,ঈদুল ফিতর*,ঈদ উল ফিতর,ঈদের চাঁদ,ঈদ সালামি,eid salami,ईद उल फितर,~eid,~eid mubarak,~eidmubarak,~ঈদ*,~ईद*",
    `g ${ALL}`,
  ],
  ["children", "🧒", "Children's Day", "শিশু দিবস", 2, 14, "03-17", "childrens day,children day,শিশু দিবস", "kids food"],
  [
    "indep",
    "🇧🇩",
    "Independence Day",
    "স্বাধীনতা দিবস",
    1,
    21,
    "03-26",
    "independence day,স্বাধীনতা দিবস,মহান স্বাধীনতা*,২৬ মার্চ,26 march,26th march",
    "g cloth food",
  ],
  ["fool", "🤡", "April Fools' Day", "এপ্রিল ফুল", 3, 7, "04-01", "april fool*,এপ্রিল ফুল", "food tech"],
  [
    "summer",
    "☀️",
    "Summer season & sale",
    "গরমের মৌসুম",
    2,
    21,
    "04-01+91",
    "summer collection,summer sale,summer offer,গরমের*,গ্রীষ্ম*,sunscreen*,সানস্ক্রিন*,~summer,~গরম*",
    "cloth beauty food home",
  ],
  ["easter", "🐣", "Easter", "ইস্টার", 2, 7, "m240331 250420 260405 270328 280416", "easter,ইস্টার", "g"],
  [
    "boishakh",
    "🎉",
    "Pohela Boishakh",
    "পহেলা বৈশাখ",
    1,
    28,
    "04-14",
    "pohela boishakh,pohela baishakh,pahela baishakh,boishakh*,baishakh*,বৈশাখ*,পহেলা বৈশাখ,বাংলা নববর্ষ,শুভ নববর্ষ,mangal shobhajatra,মঙ্গল শোভাযাত্রা,~নববর্ষ*",
    "g cloth beauty food",
  ],
  ["earth", "🌍", "Earth Day", "ধরিত্রী দিবস", 3, 7, "04-22", "earth day,ধরিত্রী দিবস", "g home"],
  [
    "hajj",
    "🕋",
    "Hajj season",
    "হজের মৌসুম",
    2,
    21,
    "m240527+21 250517+21 260507+21 270426+21 280415+21",
    "hajj*,হজ,হজে*,হজ্জ*,umrah*,উমরাহ*,ওমরাহ*",
    "travel fin",
  ],
  ["may", "✊", "Workers' Day (May Day)", "মে দিবস", 2, 7, "05-01", "may day,workers day,labour day,labor day,শ্রমিক দিবস,মে দিবস", "g"],
  [
    "buddha",
    "☸️",
    "Buddha Purnima",
    "বুদ্ধ পূর্ণিমা",
    2,
    7,
    "m240522 250511 260501 270520 280508",
    "buddha purnima,buddha jayanti,vesak,বুদ্ধ পূর্ণিমা",
    "g",
  ],
  ["mom", "💐", "Mother's Day", "মা দিবস", 2, 21, "n5.0.2", "mothers day,মা দিবস", "g beauty cloth food home"],
  ["nurse", "🩺", "Nurses Day", "নার্স দিবস", 2, 7, "05-12", "nurses day,nurse day,নার্স দিবস,নার্সেস ডে", "g health"],
  ["family", "👨‍👩‍👧", "Family Day", "পরিবার দিবস", 3, 7, "05-15", "family day,পরিবার দিবস", "food home fin travel"],
  [
    "mango",
    "🥭",
    "Mango season",
    "আমের মৌসুম",
    2,
    14,
    "05-15+76",
    "mango season,আমের মৌসুম,himsagar,হিমসাগর,ল্যাংড়া,langra,আম্রপালি,fazli,ফজলি,~mango*,~আম,~আমের",
    "food",
  ],
  [
    "eida",
    "🐄",
    "Eid ul-Adha",
    "ঈদুল আযহা",
    1,
    28,
    "m240617 250607 260528 270517 280506",
    "eid ul adha,eid al adha,eiduladha,bakrid,bakra eid,qurbani*,kurbani*,কোরবানি*,কুরবানি*,কোরবানির হাট,গরুর হাট,ঈদুল আযহা*,ঈদুল আজহা*,ईद उल अजहा,बकरीद,~eid,~eid mubarak,~eidmubarak,~ঈদ*,~ईद*",
    "g food cloth tech home travel fin",
  ],
  ["tea", "🍵", "Tea Day", "চা দিবস", 3, 7, "05-21", "tea day,চা দিবস", "food"],
  ["env", "🌱", "World Environment Day", "পরিবেশ দিবস", 3, 7, "06-05", "environment day,পরিবেশ দিবস", "g home"],
  ["budget", "💰", "Budget day (BD)", "বাজেট ঘোষণা", 2, 7, "06-05", "national budget,জাতীয় বাজেট,বাজেট ঘোষণা*,প্রস্তাবিত বাজেট*", "fin tech"],
  [
    "monsoon",
    "🌧️",
    "Monsoon season",
    "বর্ষাকাল",
    2,
    14,
    "06-15+76",
    "monsoon,rainy season,বর্ষা*,বর্ষাকাল*,raincoat*,রেইনকোট*,~বৃষ্টি*,~rain",
    "cloth food home health",
  ],
  ["dad", "👔", "Father's Day", "বাবা দিবস", 2, 14, "n6.0.3", "fathers day,বাবা দিবস", "g cloth tech"],
  [
    "hijri",
    "🌙",
    "Islamic New Year",
    "হিজরি নববর্ষ",
    2,
    7,
    "m240708 250627 260617 270607 280527",
    "islamic new year,hijri new year,হিজরি নববর্ষ",
    "g",
  ],
  ["ashura", "🌙", "Ashura", "আশুরা", 1, 14, "m240717 250706 260626 270616 280604", "ashura,আশুরা*,muharram,মহররম*,মুহাররম*,karbala,কারবালা*", "g"],
  ["social", "📱", "Social Media Day", "সোশ্যাল মিডিয়া দিবস", 3, 7, "06-30", "social media day", "tech fin"],
  ["doctor", "🩺", "Doctors' Day", "চিকিৎসক দিবস", 2, 7, "07-01", "doctors day,doctor day,চিকিৎসক দিবস,ডাক্তার দিবস", "g health"],
  ["ilish", "🐟", "Ilish season", "ইলিশের মৌসুম", 3, 14, "08-01+92", "ilish*,hilsa*,ইলিশ*", "food"],
  [
    "july",
    "✊",
    "July Uprising Day",
    "জুলাই গণঅভ্যুত্থান দিবস",
    2,
    14,
    "08-05",
    "july uprising,july revolution,জুলাই অভ্যুত্থান*,জুলাই বিপ্লব*,গণঅভ্যুত্থান*,৫ আগস্ট,5 august,5th august",
    "g",
  ],
  ["friend", "🤝", "Friendship Day", "বন্ধু দিবস", 3, 7, "n8.0.1", "friendship day,বন্ধু দিবস,বন্ধুত্ব দিবস", "food cloth"],
  ["youth", "🧑", "Youth Day", "যুব দিবস", 3, 7, "08-12", "youth day,যুব দিবস", "g"],
  ["entre", "💼", "Entrepreneurs' Day", "উদ্যোক্তা দিবস", 3, 7, "08-21", "entrepreneurs day,entrepreneur day,উদ্যোক্তা দিবস", "g fin"],
  [
    "milad",
    "🌙",
    "Eid-e-Miladunnabi",
    "ঈদে মিলাদুন্নবী",
    1,
    14,
    "m240916 250906 260826 270816 280804",
    "eid e milad,milad un nabi,miladunnabi,mawlid,ঈদে মিলাদুন্নবী,মিলাদুন্নবী*",
    "g",
  ],
  ["janma", "🪈", "Janmashtami", "জন্মাষ্টমী", 2, 7, "m240826 250816 260904 270825 280813", "janmashtami,জন্মাষ্টমী,जन्माष्टमी", "g"],
  ["99", "🛍️", "9.9 Sale", "৯.৯", 2, 21, "09-09", "9.9,9.9 sale,৯.৯", SALE],
  ["engineer", "⚙️", "Engineers' Day", "প্রকৌশলী দিবস", 3, 7, "09-15", "engineers day,engineer day,প্রকৌশলী দিবস", "g"],
  [
    "pink",
    "🎗️",
    "Pink October",
    "পিংক অক্টোবর",
    2,
    14,
    "10-01+30",
    "pink october,breast cancer awareness,breast cancer,স্তন ক্যান্সার*",
    "health beauty",
  ],
  ["coffee", "☕", "Coffee Day", "কফি দিবস", 3, 7, "10-01", "coffee day,কফি দিবস", "food"],
  ["smile", "😊", "World Smile Day", "হাসি দিবস", 3, 7, "n10.5.1", "smile day,world smile day", "health beauty food"],
  ["teacher", "📚", "Teachers' Day", "শিক্ষক দিবস", 2, 7, "10-05", "teachers day,teacher day,শিক্ষক দিবস", "g kids"],
  [
    "mental",
    "🧠",
    "Mental Health Day",
    "মানসিক স্বাস্থ্য দিবস",
    2,
    14,
    "10-10",
    "mental health day,মানসিক স্বাস্থ্য দিবস,~mental health,~মানসিক স্বাস্থ্য*",
    "g health fin",
  ],
  ["1010", "🛍️", "10.10 Sale", "১০.১০", 2, 21, "10-10", "10.10,10.10 sale,১০.১০", SALE],
  ["fooday", "🍽️", "World Food Day", "খাদ্য দিবস", 3, 7, "10-16", "world food day,food day,খাদ্য দিবস", "g food"],
  [
    "durga",
    "🪔",
    "Durga Puja",
    "দুর্গাপূজা",
    2,
    21,
    "m241009+4 250928+4 261016+4 271005+4 280924+4",
    "durga puja,durgapuja,durga pujo,দুর্গা পূজা*,দুর্গাপূজা*,দুর্গাপুজো*,bijoya,বিজয়া দশমী,navratri,নবরাত্রি*,dussehra,~puja,~pujo,~পূজা*,~পুজো*",
    "g cloth beauty food home",
  ],
  [
    "diwali",
    "🪔",
    "Kali Puja / Diwali",
    "কালীপূজা / দীপাবলি",
    2,
    14,
    "m241031 251020 261108 271029 281017",
    "diwali,deepavali,দীপাবলি*,দিওয়ালি,kali puja,কালী পূজা*,কালীপূজা*,শ্যামা পূজা*,दिवाली",
    "g home cloth beauty food tech",
  ],
  ["hallow", "🎃", "Halloween", "হ্যালোইন", 3, 7, "10-31", "halloween,হ্যালোইন", "kids food beauty"],
  [
    "men",
    "🧔",
    "Movember & Men's Day",
    "পুরুষ দিবস",
    3,
    14,
    "11-01+29",
    "movember,mens day,international mens day,পুরুষ দিবস",
    "health beauty cloth",
  ],
  ["1111", "🛍️", "11.11 Sale", "১১.১১", 1, 28, "11-11", "11.11,1111 sale,singles day,double eleven,১১.১১", SALE],
  ["diabetes", "🩸", "World Diabetes Day", "ডায়াবেটিস দিবস", 3, 7, "11-14", "diabetes day,ডায়াবেটিস দিবস", "g health food"],
  [
    "winter",
    "❄️",
    "Winter season & sale",
    "শীতের মৌসুম",
    1,
    21,
    "11-15+92",
    "winter collection,winter sale,winter offer,শীতের*,শীতকালীন*,hoodie*,sweater*,jacket*,কম্বল*,blanket*,~winter,~শীত*",
    "cloth beauty food home health",
  ],
  ["bf", "🛍️", "Black Friday", "ব্ল্যাক ফ্রাইডে", 1, 28, "bf", "black friday,ব্ল্যাক ফ্রাইডে", SALE],
  ["sbs", "🏪", "Small Business Saturday", "স্মল বিজনেস স্যাটারডে", 3, 7, "sbs", "small business saturday", "cloth beauty food home kids"],
  ["cm", "💻", "Cyber Monday", "সাইবার মানডে", 2, 14, "cm", "cyber monday", "tech cloth beauty"],
  ["tax", "🧾", "Tax return deadline", "আয়কর রিটার্ন", 2, 21, "11-30", "tax return*,income tax,আয়কর*,রিটার্ন জমা*,ট্যাক্স রিটার্ন*,tax day", "fin"],
  ["pitha", "🍰", "Pitha season", "পিঠার মৌসুম", 2, 14, "12-01+75", "pitha*,পিঠা*,pithe*,পিঠে*,পিঠা উৎসব", "food"],
  ["1212", "🛍️", "12.12 Sale", "১২.১২", 2, 21, "12-12", "12.12,1212 sale,double twelve,১২.১২", SALE],
  ["intel", "🕯️", "Martyred Intellectuals Day", "শহীদ বুদ্ধিজীবী দিবস", 3, 7, "12-14", "intellectuals day,বুদ্ধিজীবী দিবস", "g"],
  [
    "victory",
    "🇧🇩",
    "Victory Day",
    "বিজয় দিবস",
    1,
    21,
    "12-16",
    "victory day,বিজয় দিবস,বিজয়ের মাস,১৬ ডিসেম্বর,16 december,16th december,bijoy dibosh",
    "g cloth food",
  ],
  ["xmas", "🎄", "Christmas", "বড়দিন", 2, 21, "12-25", "christmas,xmas,বড়দিন,ক্রিসমাস", "g cloth food kids tech"],
  ["yearend", "🛍️", "Year-end sale", "বছর শেষের সেল", 2, 14, "12-26+5", "year end sale,yearend sale,ইয়ার এন্ড সেল,বছর শেষের*,~year end", SALE],
];

/** Product types for the brand calendar. */
export const PRODUCTS: [string, string][] = [
  ["cloth", "👗 Clothing"],
  ["beauty", "💄 Beauty"],
  ["food", "🍔 Food"],
  ["tech", "📱 Electronics"],
  ["home", "🏠 Home"],
  ["kids", "🧸 Kids"],
  ["health", "💊 Health"],
  ["fin", "🏦 Finance & telecom"],
  ["travel", "✈️ Travel"],
];

export interface Day {
  id: string;
  e: string;
  en: string;
  bn: string;
  imp: 1 | 2 | 3;
  lead: number;
  when: string;
  weekly: boolean;
  moon: boolean;
  strong?: RegExp; // the title says it: counts any time
  near?: RegExp; // generic words ("eid"): count only when posted near the day
  g: boolean; // in the global calendar
  p: string[]; // product types it suits (the brand calendar); none = global only
}

const MS = 864e5;
/** Text the same way for titles and words: lower case, no apostrophes, "-" and "_" as spaces. */
export const norm = (t: string) =>
  t
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[-_\s]+/g, " ");
const L = "[\\p{L}\\p{M}\\p{N}]";
function rx(terms: string[]): RegExp | undefined {
  if (!terms.length) return;
  const alts = terms.flatMap((t) => {
    const n = norm(t);
    const star = n.endsWith("*");
    const w = star ? n.slice(0, -1) : n;
    // "eid ul fitr" also as the hashtag "#eidulfitr"
    const vs = w.includes(" ") && /^[a-z0-9 .]+$/.test(w) ? [w, w.replace(/ /g, "")] : [w];
    return vs.map((v) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + (star ? `${L}*` : ""));
  });
  return new RegExp(`(?<!${L})(?:${alts.join("|")})(?!${L})`, "u");
}

export const DAYS: Day[] = ROWS.map(([id, e, en, bn, imp, lead, when, words, cal]) => {
  const ws = words.split(",");
  return {
    id,
    e,
    en,
    bn,
    imp,
    lead,
    when,
    weekly: when[0] === "w",
    moon: when[0] === "m",
    strong: rx(ws.filter((w) => w[0] !== "~")),
    near: rx(ws.filter((w) => w[0] === "~").map((w) => w.slice(1))),
    g: cal.split(" ").includes("g"),
    p: cal.split(" ").filter((x) => x !== "g"),
  };
});
export const byId = (id: string) => DAYS.find((d) => d.id === id);

const at = (y: number, m: number, d: number) => new Date(y, m - 1, d).getTime();
const add = (t: number, n: number) => {
  const x = new Date(t);
  return at(x.getFullYear(), x.getMonth() + 1, x.getDate() + n);
};
export const today0 = (now = Date.now()) => {
  const n = new Date(now);
  return at(n.getFullYear(), n.getMonth() + 1, n.getDate());
};
/** nth weekday (0 = Sunday) of a month; nth 5 = the last one. */
function nth(y: number, m: number, wd: number, k: number) {
  let d = 1 + ((wd - new Date(y, m - 1, 1).getDay() + 7) % 7) + (k - 1) * 7;
  while (d > new Date(y, m, 0).getDate()) d -= 7;
  return at(y, m, d);
}
/** The day's dates in year y: [first day, last day] at local midnight (none for every-Friday). */
export function spans(d: Day, y: number): [number, number][] {
  if (d.weekly) return [];
  const one = (w: string): [number, number] | undefined => {
    const [base, plus] = w.split("+");
    let s: number;
    if (d.moon) {
      if (2000 + Number(base.slice(0, 2)) !== y) return;
      s = at(y, Number(base.slice(2, 4)), Number(base.slice(4, 6)));
    } else if (base[0] === "n") {
      const [m, wd, k] = base.slice(1).split(".").map(Number);
      s = nth(y, m, wd, k);
    } else if (base === "bf" || base === "cm" || base === "sbs") s = add(nth(y, 11, 4, 4), base === "bf" ? 1 : base === "sbs" ? 2 : 4);
    else {
      const [m, dd] = base.split("-").map(Number);
      s = at(y, m, dd);
    }
    return [s, add(s, Number(plus ?? 0))];
  };
  return (d.moon ? d.when.slice(1).split(" ") : [d.when]).map(one).filter((x): x is [number, number] => !!x);
}
/** Next time the day comes, or now if it's on: [first day, last day]. Undefined past the moon table. */
export function nextOf(d: Day, t0: number): [number, number] | undefined {
  if (d.weekly) {
    const s = add(t0, (5 - new Date(t0).getDay() + 7) % 7);
    return [s, s];
  }
  const y = new Date(t0).getFullYear();
  for (const yy of [y - 1, y, y + 1]) for (const sp of spans(d, yy)) if (sp[1] >= t0) return sp;
}
export const daysTo = (t: number, t0: number) => Math.round((t - t0) / MS);
/** The major days whose preparing time has started, soonest first. */
/** In this calendar: the global one (prod undefined) or the brand calendar for a product type ("" = all products). */
export const inCal = (d: Day, prod?: string) => (prod === undefined ? d.g : prod ? d.p.includes(prod) : d.p.length > 0);
/** Highlighted: its preparing time has started. Global: major days; the brand calendar: major and normal ones. */
export const isHot = (d: Day, sp: [number, number], t0: number, prod?: string) =>
  inCal(d, prod) && d.imp <= (prod === undefined ? 1 : 2) && daysTo(sp[0], t0) <= d.lead;
/** The days whose preparing time has started (and the ones on now), soonest first. */
export function hotDays(t0: number, prod?: string) {
  return DAYS.flatMap((d) => {
    const sp = nextOf(d, t0);
    return sp && isHot(d, sp, t0, prod) ? [{ d, sp }] : [];
  }).sort((a, b) => a.sp[0] - b.sp[0]);
}
export const whenLabel = (sp: [number, number], t0: number) => {
  const n = daysTo(sp[0], t0);
  return n < 0 ? "now" : n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`;
};
const MON = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
export const dateLabel = (t: number) => `${new Date(t).getDate()} ${MON[new Date(t).getMonth()]}`;
/** "Have it ready by": halfway through the preparing time. */
export const readyBy = (d: Day, sp: [number, number]) => add(sp[0], -Math.round(d.lead / 2));

// ---------- matching ----------
const texts = new WeakMap<Short, string>();
const textOf = (s: Short) => {
  let t = texts.get(s);
  if (t === undefined) {
    t = norm(s.fb ? `${s.t} ${s.fb.note}` : s.t);
    texts.set(s, t);
  }
  return t;
};
/** Posted in [day − before, last day + after] of one of its dates (only dates before `until`, if given). */
function near(d: Day, p: number, before: number, after: number, until?: number) {
  const y = new Date(p).getFullYear();
  for (const yy of [y - 1, y, y + 1])
    for (const [s, e] of spans(d, yy)) {
      if (until !== undefined && s >= until) continue;
      if (p >= s - before * MS && p <= e + after * MS) return true;
    }
  return false;
}
/** Judged at the data refresh where it ran (s.dy). Otherwise: the title / caption is about the day (generic words like "eid" only when posted up to 45 days before it).
 * A Facebook video only has the date you added it, not when it was posted: no date check for it. */
export function isAbout(d: Day, s: Short) {
  if (s.dy) return s.dy.includes(d.id); // judged at the data refresh from the title, description, tags and date
  const t = textOf(s);
  if (d.strong?.test(t)) return true;
  return !!d.near?.test(t) && (!!s.fb || near(d, s.p * 1000, 45, 7));
}
/** "Last year's": about the day and posted in the 5 weeks before one of its past dates (Facebook: no posted date, so any). */
export const isLast = (d: Day, s: Short, t0: number) => isAbout(d, s) && (d.weekly || !!s.fb || near(d, s.p * 1000, 35, 1, t0));

/** The filter for the picked days: about them, or (past) about them and posted before a past one. */
export function dayTest(ids: string[], past: boolean, t0 = today0()) {
  const list = ids.map(byId).filter((d): d is Day => !!d);
  return (s: Short) => list.some((d) => (past ? isLast(d, s, t0) : isAbout(d, s)));
}
