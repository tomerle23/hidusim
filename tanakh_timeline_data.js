/**
 * tanakh_timeline_data.js
 * Approximate Tanakh chronology (Seder Olam Rabbah traditional anchoring):
 * Year 1 (א׳) = 3760 BCE (Creation / בראשית), formula: BCE = 3761 - HebrewYear.
 * Covers all 39 Tanakh books with chapter-level anchor interpolation.
 */
(function () {
    const CONFIG = {
        START_YEAR: 1,
        END_YEAR: 3448,
        BCE_OFFSET: 3761,
        milestones: [
            { year: 1, visualPct: 0, label: 'בריאת העולם', hebShort: 'א׳' },
            { year: 1656, visualPct: 18, label: 'המבול', hebShort: 'א׳תרנ״ו' },
            { year: 2448, visualPct: 34, label: 'יציאת מצרים', hebShort: 'ב׳תמ״ח' },
            { year: 2928, visualPct: 56, label: 'בניין בית א׳', hebShort: 'ב׳תתקכ״ח' },
            { year: 3338, visualPct: 80, label: 'חורבן בית א׳', hebShort: 'ג׳של״ח' },
            { year: 3448, visualPct: 100, label: 'סוף התנ״ך', hebShort: 'ג׳תמ״ח' }
        ]
    };

    const BOOKS = {
        'בראשית': {
            start: 1,
            end: 2309,
            era: 'בריאת העולם, המבול ותקופת האבות',
            anchors: [
                [1, 1, 'בריאת העולם'],
                [5, 930, 'דורות אדם הראשון'],
                [6, 1536, 'דור המבול'],
                [7, 1656, 'המבול'],
                [11, 1996, 'דור הפלגה'],
                [12, 2023, 'ברית בין הבתרים ולך-לך'],
                [17, 2047, 'ברית המילה'],
                [21, 2048, 'לידת יצחק אבינו'],
                [22, 2085, 'עקדת יצחק'],
                [25, 2108, 'לידת יעקב ועשו'],
                [28, 2185, 'חלום יעקב ויציאתו לחרן'],
                [37, 2216, 'מכירת יוסף (בן 17)'],
                [41, 2229, 'יוסף משנה למלך מצרים (בן 30)'],
                [46, 2238, 'ירידת יעקב למצרים'],
                [50, 2309, 'פטירת יעקב ויוסף']
            ]
        },
        'שמות': {
            start: 2309,
            end: 2449,
            era: 'שעבוד מצרים, יציאת מצרים ומתן תורה',
            anchors: [
                [1, 2332, 'תחילת השעבוד במצרים'],
                [2, 2368, 'לידת משה רבנו'],
                [3, 2447, 'מעמד הסנה'],
                [12, 2448, 'יציאת מצרים'],
                [19, 2448, 'מעמד הר סיני'],
                [32, 2448, 'חטא העגל והלוחות השניים'],
                [40, 2449, 'הקמת המשכן']
            ]
        },
        'ויקרא': {
            start: 2449,
            end: 2449,
            durationText: 'כחודש ימים',
            era: 'שנת המדבר הראשונה • משכן וקדושת המחנה',
            anchors: [
                [1, 2449, 'קריאה מן המשכן'],
                [9, 2449, 'יום השמיני למילואים'],
                [16, 2449, 'סדר עבודת יום הכיפורים'],
                [27, 2449, 'פרשת בחוקותי וערכין']
            ]
        },
        'במדבר': {
            start: 2449,
            end: 2488,
            era: 'ארבעים שנות הנדודים במדבר',
            anchors: [
                [1, 2449, 'מניין בני ישראל במדבר סיני'],
                [13, 2449, 'שליחת המרגלים'],
                [16, 2450, 'מחלוקת קורח'],
                [20, 2487, 'מי מריבה ופטירת מרים ואהרן'],
                [22, 2488, 'פרשת בלק ובלעם'],
                [36, 2488, 'ערבות מואב לפני הכניסה לארץ']
            ]
        },
        'דברים': {
            start: 2488,
            end: 2488,
            durationText: 'כחודש וחצי',
            era: 'נאום הפרידה של משה רבנו בערבות מואב (שבט–אדר ב׳תפ״ח)',
            anchors: [
                [1, 2488, 'תחילת משנה תורה בא׳ בשבט'],
                [34, 2488, 'פטירת משה רבנו בהר נבו']
            ]
        },
        'יהושע': {
            start: 2488,
            end: 2516,
            era: 'כיבוש הארץ והנחלתה בימי יהושע בן נון',
            anchors: [
                [1, 2488, 'מעבר הירדן וכיבוש יריחו'],
                [13, 2495, 'סיום שבע שנות הכיבוש וחלוקת הארץ'],
                [24, 2516, 'ברית שכם ופטירת יהושע']
            ]
        },
        'שופטים': {
            start: 2516,
            end: 2830,
            era: 'תקופת השופטים',
            anchors: [
                [1, 2516, 'ראשית ימי הזקנים והשופטים'],
                [4, 2654, 'ימי דבורה וברק'],
                [6, 2694, 'ימי גדעון'],
                [11, 2765, 'ימי יפתח הגלעדי'],
                [13, 2790, 'ימי שמשון'],
                [21, 2830, 'שלהי תקופת השופטים']
            ]
        },
        'שמואל א': {
            start: 2830,
            end: 2884,
            era: 'שמואל הנביא ומלכות שאול',
            anchors: [
                [1, 2830, 'לידת שמואל בשילה'],
                [8, 2880, 'בקשת המלך והמלכת שאול'],
                [16, 2882, 'משיחת דוד המלך'],
                [31, 2884, 'נפילת שאול בגלבוע']
            ]
        },
        'שמואל ב': {
            start: 2884,
            end: 2924,
            era: 'מלכות דוד בחברון ובירושלים',
            anchors: [
                [1, 2884, 'ראשית מלוכת דוד בחברון'],
                [5, 2892, 'כיבוש ירושלים'],
                [15, 2910, 'מרד אבשלום'],
                [24, 2924, 'קניית גורן ארוונה והכנת מקום המקדש']
            ]
        },
        'מלכים א': {
            start: 2924,
            end: 3047,
            era: 'מלכות שלמה, בניין המקדש ופילוג הממלכה',
            anchors: [
                [1, 2924, 'המלכת שלמה המלך'],
                [6, 2928, 'התחלת בניין בית המקדש הראשון'],
                [8, 2935, 'חנוכת בית המקדש הראשון'],
                [12, 2964, 'פילוג הממלכה (רחבעם וירבעם)'],
                [17, 3020, 'ימי אליהו הנביא'],
                [22, 3047, 'מות אחאב וימי יהושפט']
            ]
        },
        'מלכים ב': {
            start: 3047,
            end: 3338,
            era: 'שלהי ממלכות ישראל ויהודה עד חורבן בית ראשון',
            anchors: [
                [1, 3047, 'עליית אליהו ושליחות אלישע'],
                [17, 3205, 'גלות עשרת השבטים (שומרון)'],
                [18, 3213, 'מלכות חזקיהו ומסע סנחריב'],
                [22, 3304, 'ימי יאשיהו ומציאת ספר התורה'],
                [25, 3338, 'חורבן בית המקדש הראשון וגלות בבל']
            ]
        },
        'ישעיהו': {
            start: 3140,
            end: 3228,
            era: 'נבואות ישעיהו בימי עוזיהו, יותם, אחז וחזקיהו',
            anchors: [
                [1, 3140, 'חזון ישעיהו וראשית נבואתו'],
                [6, 3158, 'שנת מות המלך עוזיהו'],
                [36, 3213, 'מצור סנחריב בימי חזקיהו'],
                [66, 3228, 'חזון הנחמה וגאולת ציון']
            ]
        },
        'ירמיהו': {
            start: 3298,
            end: 3340,
            era: 'נבואות ירמיהו לפני החורבן ועם גלות בבל',
            anchors: [
                [1, 3298, 'הקדשת ירמיהו בימי יאשיהו'],
                [26, 3319, 'ראשית מלכות יהויקים'],
                [39, 3338, 'לכידת ירושלים וחורבן הבית'],
                [52, 3340, 'שלהי נבואת החורבן וגלות יהויכין']
            ]
        },
        'יחזקאל': {
            start: 3332,
            end: 3352,
            era: 'נבואות יחזקאל בגלות בבל על נהר כבר',
            anchors: [
                [1, 3332, 'מעשה מרכבה בשנה החמישית לגלות יהויכין'],
                [24, 3336, 'תחילת המצור על ירושלים'],
                [37, 3340, 'חזון העצמות היבשות'],
                [48, 3352, 'חזון המקדש העתידי (שנה כ״ה לגלות)']
            ]
        },
        'הושע': {
            start: 3115,
            end: 3187,
            era: 'נבואה לממלכת ישראל (ירבעם בן יואש – הושע בן אלה)',
            anchors: [[1, 3115, 'תחילת נבואת הושע'], [14, 3187, 'קריאה לתשובה ערב גלות ישראל']]
        },
        'יואל': {
            start: 3130,
            end: 3130,
            durationText: 'כמה חודשים',
            era: 'נבואת הארבה ושפיכת רוח ה׳ בממלכת יהודה',
            anchors: [[1, 3130, 'נבואת יואל בן פתואל'], [4, 3130, 'חזון גאולת יהודה']]
        },
        'עמוס': {
            start: 3115,
            end: 3140,
            era: 'ימי עוזיהו מלך יהודה וירבעם בן יואש מלך ישראל',
            anchors: [[1, 3115, 'תחילת נבואת עמוס שנתיים לפני הרעש'], [9, 3140, 'סוכת דוד הנופלת']]
        },
        'עובדיה': {
            start: 3060,
            end: 3060,
            durationText: 'פחות מחודש (נבואה אחת)',
            era: 'נבואת עובדיה על אדום ויום ה׳',
            anchors: [[1, 3060, 'חזון עובדיה']]
        },
        'יונה': {
            start: 3110,
            end: 3110,
            durationText: 'כחודש עד חודשיים',
            era: 'שליחות יונה בן אמיתי לנינוה',
            anchors: [[1, 3110, 'בריחת יונה אל הים'], [4, 3110, 'תשובת אנשי נינוה']]
        },
        'מיכה': {
            start: 3160,
            end: 3215,
            era: 'ימי יותם, אחז וחזקיהו מלכי יהודה',
            anchors: [[1, 3160, 'נבואת מיכה המורשתי'], [7, 3215, 'ימי חזקיהו והבטחת הגאולה']]
        },
        'נחום': {
            start: 3270,
            end: 3270,
            durationText: 'כחודש ימים',
            era: 'ימי מנשה ויאשיהו • משא מפלת נינוה',
            anchors: [[1, 3270, 'חזון נחום האלקשי'], [3, 3270, 'נבואה על נפילת נינוה']]
        },
        'חבקוק': {
            start: 3315,
            end: 3315,
            durationText: 'כמה חודשים',
            era: 'שלהי ימי בית ראשון ועליית הכשדים',
            anchors: [[1, 3315, 'משא חבקוק הנביא'], [3, 3315, 'תפילת חבקוק']]
        },
        'צפניה': {
            start: 3305,
            end: 3305,
            durationText: 'כמה חודשים',
            era: 'ימי יאשיהו מלך יהודה',
            anchors: [[1, 3305, 'דבר ה׳ בימי יאשיהו'], [3, 3305, 'חזון שפה ברורה']]
        },
        'חגי': {
            start: 3408,
            end: 3408,
            durationText: 'כ־4 חודשים',
            era: 'שנת שתיים לדריוש • חידוש בניין בית שני',
            anchors: [[1, 3408, 'נבואת חגי באלול ג׳ת״ח'], [2, 3408, 'כבוד הבית האחרון (כסלו ג׳ת״ח)']]
        },
        'זכריה': {
            start: 3408,
            end: 3412,
            era: 'ימי חידוש בניין בית המקדש השני',
            anchors: [[1, 3408, 'מראות זכריה בשנה השנייה לדריוש'], [14, 3412, 'חזון אחרית הימים']]
        },
        'מלאכי': {
            start: 3440,
            end: 3448,
            era: 'ימי הנביא מלאכי בראשית תקופת בית שני',
            anchors: [[1, 3440, 'נבואת מלאכי'], [3, 3448, 'סוף ימי הנבואה בראשית בית שני']]
        },
        'תהילים': {
            start: 2854,
            end: 2924,
            era: 'ימי דוד המלך (לפני בניין בית המקדש הראשון)',
            note: 'הספר ממוקם לפי ימי דוד המלך (כ־2854–2924, לפני בניין בית המקדש הראשון ב־2928). מזמורים מסוימים מיוחסים לתקופות אחרות (כגון פרק צ׳ למשה רבנו ופרק קל״ז לגלות בבל).',
            anchors: [
                [1, 2854, 'ראשית מזמורי דוד'],
                [51, 2895, 'מזמורי דוד במלכותו בירושלים'],
                [120, 2916, 'שירי המעלות והכנה למקדש'],
                [150, 2924, 'שלהי ימי דוד המלך (לפני בניין בית א׳)']
            ],
            chapterOverrides: {
                90: [2488, 'תפילה למשה איש האלוהים (תקופת המדבר)'],
                137: [3350, 'על נהרות בבל (גלות בבל)']
            }
        },
        'משלי': {
            start: 2924,
            end: 2964,
            era: 'ימי שלמה המלך (תקופת בניין בית המקדש הראשון)',
            anchors: [
                [1, 2924, 'ראשית מלכות שלמה'],
                [10, 2928, 'תקופת בניין בית המקדש הראשון'],
                [25, 2945, 'משלי שלמה'],
                [31, 2964, 'שלהי ימי שלמה המלך']
            ]
        },
        'איוב': {
            start: 2250,
            end: 2448,
            era: 'על פי דעות חז״ל: מימי האבות ועד שעבוד מצרים',
            note: 'בבבא בתרא ט״ו ע״א נאמרו כמה דעות על זמנו של איוב (מימי האבות עד ימי יציאת מצרים ואנשי כנסת הגדולה); כאן מוצג בקירוב מתקופת השעבוד.',
            anchors: [[1, 2250, 'פתיחת סיפור איוב'], [42, 2448, 'ברכת אחריתו של איוב']]
        },
        'שיר השירים': {
            start: 2924,
            end: 2950,
            era: 'ימי שלמה המלך (תקופת בניין בית המקדש הראשון)',
            anchors: [[1, 2928, 'שיר השירים בימי שלמה ובניין בית א׳'], [8, 2945, 'ימי שלמה המלך']]
        },
        'רות': {
            start: 2790,
            end: 2802,
            era: 'ימי שפוט השופטים (סוף תקופת השופטים, לפני דוד)',
            anchors: [[1, 2790, 'רעב בבית לחם וישיבה במואב'], [4, 2802, 'נישואי בועז ורות והולדת עובד']]
        },
        'איכה': {
            start: 3338,
            end: 3338,
            durationText: 'כחודש ימים',
            era: 'שנת החורבן • קינות ירמיהו על חורבן בית ראשון',
            anchors: [[1, 3338, 'קינות על חורבן ירושלים ג׳של״ח'], [5, 3338, 'השיבנו ה׳ אליך ונשובה']]
        },
        'קהלת': {
            start: 2950,
            end: 2964,
            era: 'שלהי ימי שלמה המלך (אחר בניין בית א׳)',
            anchors: [[1, 2950, 'דברי קהלת בן דוד בזקנותו'], [12, 2964, 'סוף ימי שלמה המלך']]
        },
        'אסתר': {
            start: 3395,
            end: 3405,
            era: 'גלות פרס • ימי אחשוורוש ונס פורים',
            anchors: [[1, 3395, 'משתה אחשוורוש בשנה השלישית למלכו'], [9, 3405, 'נס פורים וקביעת המגילה לדורות']]
        },
        'דניאל': {
            start: 3319,
            end: 3393,
            era: 'גלות בבל ופרס (נבוכדנצר עד כורש)',
            anchors: [[1, 3319, 'הגליית דניאל וחבריו לבבל'], [6, 3390, 'דניאל בגוב האריות'], [12, 3393, 'מראות הקץ בשנה השלישית לכורש']]
        },
        'עזרא': {
            start: 3390,
            end: 3426,
            era: 'הכרזת כורש, בניין בית שני ועליית עזרא הסופר',
            anchors: [[1, 3390, 'הכרזת כורש ושיבת ציון'], [6, 3412, 'חנוכת בית המקדש השני'], [10, 3426, 'תיקון העדה בימי עזרא']]
        },
        'נחמיה': {
            start: 3426,
            end: 3440,
            era: 'בניין חומות ירושלים ותקנות עזרא ונחמיה',
            anchors: [[1, 3426, 'בניין חומת ירושלים'], [8, 3427, 'מעמד הקהל וקריאת התורה'], [13, 3440, 'תיקונים בסוף כהונת נחמיה']]
        },
        'דברי הימים א': {
            start: 1,
            end: 2924,
            era: 'ייחוס האנושות מאדם הראשון, ועד מלכות דוד המלך',
            note: 'פרקים א׳–ט׳ סוקרים מגילות יוחסין מאדם הראשון ועד שיבת ציון, ומפרק י׳–כ״ט מסופרת מלכות דוד (כ־2884–2924, לפני בניין בית המקדש הראשון).',
            anchors: [
                [1, 1, 'אדם הראשון ותולדות האבות'],
                [2, 2238, 'שבטי ישראל ותולדותיהם'],
                [10, 2884, 'נפילת שאול והמלכת דוד'],
                [29, 2924, 'תפילת דוד והמלכת שלמה (לפני בית א׳)']
            ]
        },
        'דברי הימים ב': {
            start: 2924,
            end: 3390,
            era: 'ממלכת שלמה ומלכי יהודה עד הכרזת כורש',
            anchors: [
                [1, 2924, 'ראשית מלכות שלמה ובניין המקדש'],
                [10, 2964, 'פילוג הממלכה בימי רחבעם'],
                [29, 3213, 'ימי חזקיהו'],
                [36, 3390, 'חורבן הבית ועד הכרזת כורש']
            ]
        }
    };

    function numToHebPart(n) {
        if (!n || n <= 0) return '';
        const hundreds = ['', 'ק', 'ר', 'ש', 'ת', 'תק', 'תר', 'תש', 'תת', 'תתק'];
        const tens = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'];
        const ones = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
        let h = Math.floor(n / 100);
        let rem = n % 100;
        if (rem === 15) return (hundreds[h] || '') + 'טו';
        if (rem === 16) return (hundreds[h] || '') + 'טז';
        const t = Math.floor(rem / 10);
        const o = rem % 10;
        return (hundreds[h] || '') + (tens[t] || '') + (ones[o] || '');
    }

    window.formatHebrewTimelineYear = function (year) {
        const y = Math.max(1, Math.round(Number(year) || 1));
        const thousands = Math.floor(y / 1000);
        const rem = y % 1000;
        const thousandsMap = ['', 'א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳'];
        const prefix = thousands > 0 ? (thousandsMap[thousands] || `${thousands}׳`) : '';
        if (rem === 0) return prefix;
        const body = numToHebPart(rem);
        if (body.length === 1) {
            return `${prefix}${body}׳`;
        }
        return `${prefix}${body.slice(0, -1)}״${body.slice(-1)}`;
    };

    window.formatBceYear = function (hebYear) {
        const y = Math.max(1, Math.round(Number(hebYear) || 1));
        const bce = CONFIG.BCE_OFFSET - y;
        if (bce > 0) return `${bce} לפנה״ס`;
        if (bce === 0) return '1 לפנה״ס / 1 לספירה';
        return `${Math.abs(bce)} לספירה`;
    };

    window.yearToTanakhVisualPct = function (year) {
        const y = Math.max(CONFIG.START_YEAR, Math.min(CONFIG.END_YEAR, Number(year) || CONFIG.START_YEAR));
        const ms = CONFIG.milestones;
        if (!ms || ms.length === 0) return 0;
        if (y <= ms[0].year) return ms[0].visualPct;
        for (let i = 1; i < ms.length; i++) {
            const prev = ms[i - 1];
            const curr = ms[i];
            if (y <= curr.year) {
                if (curr.year === prev.year) return curr.visualPct;
                const ratio = (y - prev.year) / (curr.year - prev.year);
                return prev.visualPct + ratio * (curr.visualPct - prev.visualPct);
            }
        }
        return ms[ms.length - 1].visualPct;
    };

    window.getTanakhChapterTimeline = function (bookHeb, chapter, maxChapter) {
        const data = BOOKS[bookHeb];
        if (!data) return null;
        const maxC = Math.max(1, Number(maxChapter) || 1);
        const isAll = (chapter === 'all' || !chapter);
        const ch = isAll ? 1 : Math.min(maxC, Math.max(1, Number(chapter) || 1));

        let chYear = data.start;
        let chEvent = data.era;
        const anchors = data.anchors || [[1, data.start, data.era]];

        if (!isAll && data.chapterOverrides && data.chapterOverrides[ch]) {
            chYear = data.chapterOverrides[ch][0];
            chEvent = data.chapterOverrides[ch][1];
        } else if (!isAll && anchors.length > 0) {
            // Find closest event note and interpolate chapter year
            let lower = anchors[0];
            let upper = anchors[anchors.length - 1];
            let bestEventDist = Infinity;

            for (let i = 0; i < anchors.length; i++) {
                const a = anchors[i];
                const d = Math.abs(a[0] - ch);
                if (d < bestEventDist) {
                    bestEventDist = d;
                    chEvent = a[2];
                }
                if (a[0] <= ch) lower = a;
                if (a[0] >= ch && upper === anchors[anchors.length - 1]) {
                    upper = a;
                    if (i > 0 && anchors[i - 1][0] <= ch) {
                        lower = anchors[i - 1];
                    }
                    break;
                }
            }

            if (upper[0] === lower[0]) {
                chYear = lower[1];
            } else {
                const ratio = (ch - lower[0]) / (upper[0] - lower[0]);
                chYear = Math.round(lower[1] + ratio * (upper[1] - lower[1]));
            }
        }

        const bookSpan = data.end - data.start;
        let bookPercent;
        if (isAll) {
            bookPercent = 50;
        } else if (bookSpan <= 0) {
            bookPercent = maxC > 1 ? ((ch - 1) / (maxC - 1)) * 100 : 50;
        } else {
            bookPercent = ((chYear - data.start) / bookSpan) * 100;
        }
        bookPercent = Math.max(0, Math.min(100, bookPercent));

        const tanakhStartPercent = window.yearToTanakhVisualPct(data.start);
        const tanakhEndPercent = window.yearToTanakhVisualPct(data.end);
        const tanakhChapterPercent = window.yearToTanakhVisualPct(chYear);

        const formatDuration = (yrs) => {
            if (yrs <= 1) return 'כשנה אחת';
            if (yrs === 2) return 'כשנתיים';
            return `כ־${yrs} שנים`;
        };

        const spanYears = data.end === data.start
            ? 0
            : (data.start === 1 ? data.end : (data.end - data.start));

        return {
            book: bookHeb,
            start: data.start,
            end: data.end,
            durationYears: spanYears,
            durationLabel: data.durationText || formatDuration(spanYears),
            era: data.era,
            note: data.note || '',
            anchors: anchors,
            chapterYear: chYear,
            chapterBce: CONFIG.BCE_OFFSET - chYear,
            chapterEvent: chEvent,
            bookPercent: bookPercent,
            tanakhStartPercent: tanakhStartPercent,
            tanakhEndPercent: tanakhEndPercent,
            tanakhChapterPercent: tanakhChapterPercent,
            isAllChapters: isAll
        };
    };

    window.booksOverlapInTime = function (a, b) {
        if (!a || !b) return false;
        if (a.end === a.start || b.end === b.start) {
            return a.start <= b.end && a.end >= b.start;
        }
        return a.start < b.end && a.end > b.start;
    };

    window.getTanakhOverlappingBooks = function (bookHeb) {
        const cur = BOOKS[bookHeb];
        if (!cur) return [];
        return Object.keys(BOOKS).filter(other => {
            if (other === bookHeb) return false;
            return window.booksOverlapInTime(cur, BOOKS[other]);
        });
    };

    window.getTanakhBooksTimelineLayout = function () {
        const fmtDur = (d) => {
            if (d.durationText) return d.durationText;
            const yrs = d.end === d.start ? 0 : (d.start === 1 ? d.end : (d.end - d.start));
            if (yrs <= 1) return 'כשנה אחת';
            if (yrs === 2) return 'כשנתיים';
            return `כ־${yrs} שנים`;
        };

        const entries = Object.keys(BOOKS).map(book => {
            const d = BOOKS[book];
            const startPct = window.yearToTanakhVisualPct(d.start);
            const endPct = window.yearToTanakhVisualPct(d.end);
            const spanPct = Math.max(1.2, endPct - startPct);
            const estLabelPct = Math.min(11.5, 2.4 + book.length * 0.68);
            const pillWidthPct = Math.max(spanPct, estLabelPct);
            const posRightPct = Math.max(0, Math.min(startPct, 100 - pillWidthPct));
            return {
                book,
                start: d.start,
                end: d.end,
                startPct,
                endPct,
                spanPct,
                pillWidthPct,
                posRightPct,
                durationLabel: fmtDur(d),
                era: d.era
            };
        }).sort((a, b) => (a.start - b.start) || (a.end - b.end));

        const lanes = [];
        entries.forEach(item => {
            let assigned = -1;
            for (let i = 0; i < lanes.length; i++) {
                if (lanes[i] <= item.posRightPct - 0.6) {
                    assigned = i;
                    lanes[i] = item.posRightPct + item.pillWidthPct;
                    break;
                }
            }
            if (assigned === -1) {
                assigned = lanes.length;
                lanes.push(item.posRightPct + item.pillWidthPct);
            }
            item.lane = assigned;
        });

        return { items: entries, laneCount: lanes.length };
    };

    window.TanakhTimelineConfig = CONFIG;
    window.TanakhTimelineData = BOOKS;
})();
