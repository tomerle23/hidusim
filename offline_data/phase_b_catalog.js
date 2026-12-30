// Phase B Books Catalog (8 Kabbalah, Musar, and Hasidut works) + lazy offline loader
window.PhaseBBooksCatalog = [
  {
    "id": "zohar",
    "titleHeb": "ספר הזוהר",
    "authorHeb": "רבי שמעון בר יוחאי (הרשב״י)",
    "category": "קבלה",
    "subtitle": "מקור הארמית המנוקד לצד תרגום עברי מיושר לפי פרשות השבוע",
    "hasTranslation": true,
    "chapterCount": 1873,
    "paragraphCount": 16852,
    "sizeBytes": 27893513,
    "parts": [
      {
        "partId": "intro",
        "titleHeb": "הקדמת ספר הזוהר",
        "chapterCount": 34,
        "dataPath": "offline_data/books/zohar/intro.js"
      },
      {
        "partId": "Gen",
        "titleHeb": "ספר בראשית",
        "chapterCount": 477,
        "dataPath": "offline_data/books/zohar/Gen.js"
      },
      {
        "partId": "Exod",
        "titleHeb": "ספר שמות",
        "chapterCount": 437,
        "dataPath": "offline_data/books/zohar/Exod.js"
      },
      {
        "partId": "Lev",
        "titleHeb": "ספר ויקרא",
        "chapterCount": 341,
        "dataPath": "offline_data/books/zohar/Lev.js"
      },
      {
        "partId": "Num",
        "titleHeb": "ספר במדבר",
        "chapterCount": 360,
        "dataPath": "offline_data/books/zohar/Num.js"
      },
      {
        "partId": "Deut",
        "titleHeb": "ספר דברים",
        "chapterCount": 224,
        "dataPath": "offline_data/books/zohar/Deut.js"
      }
    ]
  },
  {
    "id": "mesillat_yesharim",
    "titleHeb": "מסילת ישרים",
    "authorHeb": "רבי משה חיים לוצאטו (הרמח״ל)",
    "category": "מוסר ומחשבה",
    "subtitle": "ספר המוסר והמידות לפי סדר מעלות הקדושה",
    "hasTranslation": false,
    "chapterCount": 27,
    "paragraphCount": 926,
    "sizeBytes": 503921,
    "groups": [
      "הקדמה",
      "פרקי המסילה"
    ],
    "dataPath": "offline_data/books/mesillat_yesharim.js"
  },
  {
    "id": "chovot_halevavot",
    "titleHeb": "חובות הלבבות",
    "authorHeb": "רבנו בחיי אבן פקודה",
    "category": "מוסר ומחשבה",
    "subtitle": "עשרת השערים לעבודת הלב, הביטחון והייחוד",
    "hasTranslation": false,
    "chapterCount": 93,
    "paragraphCount": 2367,
    "sizeBytes": 1446146,
    "groups": [
      "הקדמת המחבר",
      "שער ראשון - שער ייחוד",
      "שער שני - שער הבחינה",
      "שער שלישי - שער עבודת האלוהים",
      "שער רביעי - שער הביטחון",
      "שער חמישי - שער ייחוד המעשה",
      "שער שישי - שער הכניעה",
      "שער שביעי - שער התשובה",
      "שער שמיני - שער חשבון הנפש",
      "שער תשיעי - שער הפרישות",
      "שער עשירי - שער אהבת ה'",
      "הוספות"
    ],
    "dataPath": "offline_data/books/chovot_halevavot.js"
  },
  {
    "id": "orchot_tzadikim",
    "titleHeb": "אורחות צדיקים",
    "authorHeb": "מחבר קדמון (מאות ה׳–ו׳ לאלף השישי)",
    "category": "מוסר ומחשבה",
    "subtitle": "עשרים ושמונה שערי מידות הנפש ותיקון המידות",
    "hasTranslation": false,
    "chapterCount": 30,
    "paragraphCount": 909,
    "sizeBytes": 1020169,
    "groups": [
      "שערי אורחות צדיקים",
      "סימני ספר המידות"
    ],
    "dataPath": "offline_data/books/orchot_tzadikim.js"
  },
  {
    "id": "kuzari",
    "titleHeb": "ספר הכוזרי",
    "authorHeb": "רבי יהודה הלוי (ריה״ל)",
    "category": "מוסר ומחשבה",
    "subtitle": "חמשת מאמרי ההגנה והבירור על אמונת ישראל והתורה",
    "hasTranslation": false,
    "chapterCount": 16,
    "paragraphCount": 350,
    "sizeBytes": 798019,
    "groups": [
      "מאמר ראשון",
      "מאמר שני",
      "מאמר שלישי",
      "מאמר רביעי",
      "מאמר חמישי"
    ],
    "dataPath": "offline_data/books/kuzari.js"
  },
  {
    "id": "moreh_nevukhim",
    "titleHeb": "מורה נבוכים",
    "authorHeb": "הרמב״ם (תרגום ר״ש אבן תיבון)",
    "category": "מוסר ומחשבה",
    "subtitle": "חיבור הפילוסופיה והאמונה הגדול של הרמב״ם (ג׳ חלקים)",
    "hasTranslation": false,
    "chapterCount": 184,
    "paragraphCount": 1472,
    "sizeBytes": 1743813,
    "groups": [
      "פתיחות והקדמות",
      "חלק א׳",
      "חלק ב׳",
      "חלק ג׳"
    ],
    "dataPath": "offline_data/books/moreh_nevukhim.js"
  },
  {
    "id": "tanya",
    "titleHeb": "ספר התניא",
    "authorHeb": "אדמו״ר הזקן (רבי שניאור זלמן מליאדי)",
    "category": "חסידות",
    "subtitle": "ליקוטי אמרים, שער היחוד והאמונה, אגרת התשובה, אגרת הקודש וקונטרס אחרון",
    "hasTranslation": false,
    "chapterCount": 124,
    "paragraphCount": 1623,
    "sizeBytes": 1310397,
    "groups": [
      "ליקוטי אמרים (חלק א׳)",
      "שער היחוד והאמונה",
      "אגרת התשובה",
      "אגרת הקודש",
      "קונטרס אחרון"
    ],
    "dataPath": "offline_data/books/tanya.js"
  },
  {
    "id": "likutei_moharan",
    "titleHeb": "ליקוטי מוהר״ן",
    "authorHeb": "רבי נחמן מברסלב",
    "category": "חסידות",
    "subtitle": "תורות ועצות עמוקות על חלק א׳, חלק ב׳ (תנינא) והקדמות",
    "hasTranslation": false,
    "chapterCount": 415,
    "paragraphCount": 7174,
    "sizeBytes": 4508656,
    "groups": [
      "הקדמות",
      "חלק א׳ (ליקוטי מוהר״ן)",
      "חלק ב׳ (תנינא)",
      "כתבי יד ומכתבים"
    ],
    "dataPath": "offline_data/books/likutei_moharan.js"
  }
];

window.OfflineBooksData = window.OfflineBooksData || {};
window.OfflineZoharParts = window.OfflineZoharParts || {};

window.loadOfflineBookData = function(bookId, partId) {
    const meta = (window.PhaseBBooksCatalog || []).find(b => b.id === bookId);
    if (!meta) return Promise.reject(new Error('Unknown book: ' + bookId));
    if (bookId === 'zohar') {
        const pid = partId || (meta.parts && meta.parts[0] && meta.parts[0].partId) || 'intro';
        const part = (meta.parts || []).find(p => p.partId === pid) || meta.parts[0];
        return window.loadOfflineScript(
            part.dataPath,
            () => Boolean(window.OfflineZoharParts && window.OfflineZoharParts[pid])
        ).then(() => window.OfflineZoharParts[pid]);
    }
    return window.loadOfflineScript(
        meta.dataPath,
        () => Boolean(window.OfflineBooksData && window.OfflineBooksData[bookId])
    ).then(() => window.OfflineBooksData[bookId]);
};

window.OfflineBooksSimple = window.OfflineBooksSimple || {};
window.OfflineZoharSimple = window.OfflineZoharSimple || {};
window.PhaseBSimpleManifest = {"zohar": ["Deut", "Exod", "Gen", "Lev", "Num", "intro"], "chovot_halevavot": true, "kuzari": true, "likutei_moharan": true, "mesillat_yesharim": true, "moreh_nevukhim": true, "orchot_tzadikim": true, "tanya": true};

window.loadOfflineBookSimple = function(bookId, partId) {
    const mf = window.PhaseBSimpleManifest || {};
    if (bookId === 'zohar') {
        const pid = partId || 'intro';
        const partsList = Array.isArray(mf.zohar) ? mf.zohar : [];
        if (!partsList.includes(pid)) return Promise.resolve({});
        return window.loadOfflineScript(
            `offline_data/books_simple/zohar/${pid}.js`,
            () => Boolean(window.OfflineZoharSimple && window.OfflineZoharSimple[pid])
        ).then(() => window.OfflineZoharSimple[pid] || {});
    }
    if (!mf[bookId]) return Promise.resolve({});
    return window.loadOfflineScript(
        `offline_data/books_simple/${bookId}.js`,
        () => Boolean(window.OfflineBooksSimple && window.OfflineBooksSimple[bookId])
    ).then(() => window.OfflineBooksSimple[bookId] || {});
};

window.OfflineBooksSummaries = window.OfflineBooksSummaries || {};
window.OfflineZoharSummaries = window.OfflineZoharSummaries || {};
window.PhaseBSummariesManifest = {"zohar": ["Deut", "Exod", "Gen", "Lev", "Num", "intro"], "chovot_halevavot": true, "kuzari": true, "likutei_moharan": true, "mesillat_yesharim": true, "moreh_nevukhim": true, "orchot_tzadikim": true, "tanya": true};

window.loadOfflineBookSummaries = function(bookId, partId) {
    const mf = window.PhaseBSummariesManifest || {};
    if (bookId === 'zohar') {
        const pid = partId || 'intro';
        const partsList = Array.isArray(mf.zohar) ? mf.zohar : [];
        if (!partsList.includes(pid)) return Promise.resolve({});
        return window.loadOfflineScript(
            `offline_data/books_summaries/zohar/${pid}.js`,
            () => Boolean(window.OfflineZoharSummaries && window.OfflineZoharSummaries[pid])
        ).then(() => window.OfflineZoharSummaries[pid] || {});
    }
    if (!mf[bookId]) return Promise.resolve({});
    return window.loadOfflineScript(
        `offline_data/books_summaries/${bookId}.js`,
        () => Boolean(window.OfflineBooksSummaries && window.OfflineBooksSummaries[bookId])
    ).then(() => window.OfflineBooksSummaries[bookId] || {});
};
