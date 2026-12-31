/**
 * app.js - Torah Insights SPA Controller
 * Manages state, routing, UI rendering, local storage, gematria computations, and file uploads.
 */

// --- Global Application State ---
const State = {
    insights: [],        // All loaded insights (default + user created + uploaded)
    bookmarks: [],       // Saved insight IDs
    comments: {},        // Comments keyed by insight ID
    upvotes: {},         // Upvotes keyed by insight ID
    userInsights: [],    // Insights written by user
    uploadedInsights: [],// Insights uploaded via text files
    userStreak: 3,       // Persistent study streak
    activeView: 'verse-analysis-unified-view',
    selectedInsightId: null,
    activePardesTab: 'peshat',
    activeLibraryTab: 'bookmarks',
    fontSize: 18,        // Default reader font size in pixels
    theme: 'light',
    bgTheme: 'parchment', // Separate bg selection
    textTheme: 'espresso', // Separate text selection
    sharedVerse: '',      // Shared text input across calculator pages
    searchHistory: {      // Local history list
        gematria: [],
        wordRep: [],
        rashei: [],
        unified: [],
        anagram: []
    },
    tanakhVerses: [],    // Indexed offline verses of the entire Tanakh
    userRole: 'user',    // 'user' or 'admin'
    pendingRequests: [], // Admin approval queue
    deletedDefaultIds: [], // IDs of deleted default insights
    editedDefaultInsights: {}, // Merged edits of default insights keyed by ID
    editedVerses: {}     // Admin-edited Tanakh verses keyed by "bookHeb|chapter|verse"
};

// --- Gematria Engine ---
const GematriaValues = {
    'א': 1, 'ב': 2, 'ג': 3, 'ד': 4, 'ה': 5, 'ו': 6, 'ז': 7, 'ח': 8, 'ט': 9,
    'י': 10, 'כ': 20, 'ל': 30, 'מ': 40, 'נ': 50, 'ס': 60, 'ע': 70, 'פ': 80, 'צ': 90,
    'ק': 100, 'ר': 200, 'ש': 300, 'ת': 400,
    'ך': 20, 'ם': 40, 'ן': 50, 'ף': 80, 'ץ': 90
};

function calculateGematria(text) {
    let sum = 0;
    const cleanText = text.replace(/[^א-ת]/g, ''); // Keep only Hebrew letters
    for (let char of cleanText) {
        if (GematriaValues[char]) {
            sum += GematriaValues[char];
        }
    }
    return sum;
}

// Convert numbers to Hebrew letter numerals (simplified)
function numberToHebrew(num) {
    if (num <= 0) return "";
    let result = "";
    const units = ["", "א", "ב", "ג", "ד", "ה", "ו", "ז", "ח", "ט"];
    const tens = ["", "י", "כ", "ל", "מ", "נ", "ס", "ע", "פ", "צ"];
    const hundreds = ["", "ק", "ר", "ש", "ת"];
    
    let temp = num;
    
    // Hundreds
    if (temp >= 100) {
        let hIdx = Math.floor(temp / 100);
        if (hIdx > 4) {
            result += "ת".repeat(Math.floor(hIdx / 4));
            let rem = hIdx % 4;
            if (rem > 0) result += hundreds[rem];
        } else {
            result += hundreds[hIdx];
        }
        temp = temp % 100;
    }
    
    // Special case for 15 (טו) and 16 (טז) to avoid names of God
    if (temp === 15) {
        result += "טו";
    } else if (temp === 16) {
        result += "טז";
    } else {
        // Tens
        if (temp >= 10) {
            result += tens[Math.floor(temp / 10)];
            temp = temp % 10;
        }
        // Units
        if (temp >= 1) {
            result += units[temp];
        }
    }
    
    // Add double quote before the last letter for traditional look
    if (result.length > 1) {
        result = result.substring(0, result.length - 1) + '"' + result.charAt(result.length - 1);
    } else if (result.length === 1) {
        result = result + "'";
    }
    
    return result;
}

// --- Helper: Find Insight by Coordinate ---
function findInsightByCoordinate(bookHeb, chapterNum, verseNum) {
    return State.insights.find(insight => {
        // 1. Try parsing parasha (for user written or uploaded insights)
        if (insight.parasha) {
            const parsed = parseHebrewReference(insight.parasha);
            if (parsed && parsed.bookHeb === bookHeb && parsed.chapter === chapterNum && parsed.verse === verseNum) {
                return true;
            }
        }
        
        // 2. Try parsing verseText if it has book info
        if (insight.verseText) {
            const parsed = parseHebrewReference(insight.verseText);
            if (parsed && parsed.bookHeb === bookHeb && parsed.chapter === chapterNum && parsed.verse === verseNum) {
                return true;
            }
        }
        
        // 3. Fallback to default insights or unresolved books
        const resolvedBook = resolveBookName(insight.parasha) || "דברים";
        if (resolvedBook === bookHeb && insight.chapter === chapterNum && insight.verseNum) {
            const numericVerse = calculateGematria(insight.verseNum);
            if (numericVerse === verseNum) {
                return true;
            }
        }
        
        return false;
    });
}

// --- Helper: Copy Plain Text Without Formatting ---
window.copyPlainText = function(text, btnElement) {
    if (!text) return;
    
    function onSuccess() {
        if (!btnElement) return;
        const origContent = btnElement.innerHTML;
        btnElement.innerHTML = '<i class="fa-solid fa-check" style="color: #22c55e;"></i> הועתק!';
        btnElement.style.borderColor = '#22c55e';
        setTimeout(() => {
            btnElement.innerHTML = origContent;
            btnElement.style.borderColor = '';
        }, 1800);
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(onSuccess).catch(() => fallbackCopy(text));
    } else {
        fallbackCopy(text);
    }

    function fallbackCopy(str) {
        const ta = document.createElement('textarea');
        ta.value = str;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        ta.style.top = '0';
        document.body.appendChild(ta);
        ta.select();
        try {
            document.execCommand('copy');
            onSuccess();
        } catch (e) {
            console.error('Copy plain text failed', e);
        }
        document.body.removeChild(ta);
    }
};

// --- Helper: Parse Search Query for Coordinate Matching ---
function parseSearchQueryReference(query) {
    if (!query) return null;
    const clean = query.trim();
    
    // Find if it starts with any known book name
    for (let key in SefariaBookMap) {
        if (clean.includes(key)) {
            const rawNumbers = clean.substring(clean.indexOf(key) + key.length).match(/([א-ת]+|\d+)/g);
            const bookHeb = key;
            const book = SefariaBookMap[key];
            if (rawNumbers) {
                const numbers = rawNumbers.filter(n => !["פרק", "פרקים", "פסוק", "פסוקים", "פרשה", "פרשת"].includes(n));
                if (numbers && numbers.length > 0) {
                    const chapter = isNaN(numbers[0]) ? calculateGematria(numbers[0]) : parseInt(numbers[0]);
                    const verse = numbers.length > 1 ? (isNaN(numbers[1]) ? calculateGematria(numbers[1]) : parseInt(numbers[1])) : null;
                    return { book, chapter, verse, bookHeb };
                }
            }
            return { book, chapter: null, verse: null, bookHeb };
        }
    }
    return null;
}

// --- Offline Tanakh Indexing Engine ---
function initOfflineTanakh() {
    if (typeof TanakhData === 'undefined') {
        console.warn("Offline TanakhData is not loaded. Offline features disabled.");
        return;
    }
    
    console.time("Indexing Tanakh");
    const bookOrder = [
        "Gen", "Exod", "Lev", "Num", "Deut",
        "Josh", "Judg", "1Sam", "2Sam", "1Kgs", "2Kgs",
        "Isa", "Jer", "Ezek",
        "Hos", "Joel", "Amos", "Obad", "Jonah", "Mic", "Nah", "Hab", "Zeph", "Hag", "Zech", "Mal",
        "Ps", "Prov", "Job", "Song", "Ruth", "Lam", "Eccl", "Esth", "Dan", "Ezra", "Neh", "1Chr", "2Chr"
    ];
    const bookNames = Object.keys(TanakhData).sort((a, b) => bookOrder.indexOf(a) - bookOrder.indexOf(b));
    
    const RikarttToHebrewMap = {
        "Gen": { eng: "Genesis", heb: "בראשית" },
        "Exod": { eng: "Exodus", heb: "שמות" },
        "Lev": { eng: "Leviticus", heb: "ויקרא" },
        "Num": { eng: "Numbers", heb: "במדבר" },
        "Deut": { eng: "Deuteronomy", heb: "דברים" },
        "Josh": { eng: "Joshua", heb: "יהושע" },
        "Judg": { eng: "Judges", heb: "שופטים" },
        "1Sam": { eng: "I Samuel", heb: "שמואל א" },
        "2Sam": { eng: "II Samuel", heb: "שמואל ב" },
        "1Kgs": { eng: "I Kings", heb: "מלכים א" },
        "2Kgs": { eng: "II Kings", heb: "מלכים ב" },
        "Isa": { eng: "Isaiah", heb: "ישעיהו" },
        "Jer": { eng: "Jeremiah", heb: "ירמיהו" },
        "Ezek": { eng: "Ezekiel", heb: "יחזקאל" },
        "Hos": { eng: "Hosea", heb: "הושע" },
        "Joel": { eng: "Joel", heb: "יואל" },
        "Amos": { eng: "Amos", heb: "עמוס" },
        "Obad": { eng: "Obadiah", heb: "עובדיה" },
        "Jonah": { eng: "Jonah", heb: "יונה" },
        "Mic": { eng: "Micah", heb: "מיכה" },
        "Nah": { eng: "Nahum", heb: "נחום" },
        "Hab": { eng: "Habakkuk", heb: "חבקוק" },
        "Zeph": { eng: "Zephaniah", heb: "צפניה" },
        "Hag": { eng: "Haggai", heb: "חגי" },
        "Zech": { eng: "Zechariah", heb: "זכריה" },
        "Mal": { eng: "Malachi", heb: "מלאכי" },
        "Ps": { eng: "Psalms", heb: "תהילים" },
        "Prov": { eng: "Proverbs", heb: "משלי" },
        "Job": { eng: "Job", heb: "איוב" },
        "Song": { eng: "Song of Songs", heb: "שיר השירים" },
        "Ruth": { eng: "Ruth", heb: "רות" },
        "Lam": { eng: "Lamentations", heb: "איכה" },
        "Eccl": { eng: "Ecclesiastes", heb: "קהלת" },
        "Esth": { eng: "Esther", heb: "אסתר" },
        "Dan": { eng: "Daniel", heb: "דניאל" },
        "Ezra": { eng: "Ezra", heb: "עזרא" },
        "Neh": { eng: "Nehemiah", heb: "נחמיה" },
        "1Chr": { eng: "I Chronicles", heb: "דברי הימים א" },
        "2Chr": { eng: "II Chronicles", heb: "דברי הימים ב" }
    };

    const verses = [];
    for (let rBook of bookNames) {
        const bookInfo = RikarttToHebrewMap[rBook];
        if (!bookInfo) continue;
        
        const bookData = TanakhData[rBook];
        for (let c = 0; c < bookData.length; c++) {
            const chapterData = bookData[c];
            for (let v = 0; v < chapterData.length; v++) {
                const words = chapterData[v];
                const cleanWords = words.filter(w => w !== 'ס' && w !== 'פ');
                const rawText = cleanWords.join(" ");
                const cleanText = stripNikud(rawText);
                const pInfo = (typeof getVerseParashaAndAliyah === 'function' && ["בראשית", "שמות", "ויקרא", "במדבר", "דברים"].includes(bookInfo.heb))
                    ? getVerseParashaAndAliyah(bookInfo.heb, c + 1, v + 1) 
                    : null;
                
                verses.push({
                    bookOsis: rBook,
                    bookEng: bookInfo.eng,
                    bookHeb: bookInfo.heb,
                    chapter: c + 1,
                    verse: v + 1,
                    originalText: rawText,
                    cleanText: cleanText,
                    gematria: calculateGematria(cleanText),
                    parasha: pInfo ? pInfo.parasha : null,
                    parashaNum: pInfo ? pInfo.parashaNum : null,
                    parashaEng: pInfo ? pInfo.parashaEng : null,
                    aliyah: pInfo ? pInfo.aliyah : null,
                    aliyahName: pInfo ? pInfo.aliyahName : null,
                    isMaftir: pInfo ? pInfo.isMaftir : false,
                    weekdayAliyah: pInfo ? pInfo.weekdayAliyah : null
                });
            }
        }
    }
    State.tanakhVerses = verses;

    // Merge any admin-edited verses over the originals
    if (Object.keys(State.editedVerses).length > 0) {
        State.tanakhVerses.forEach(v => {
            const key = `${v.bookHeb}|${v.chapter}|${v.verse}`;
            if (State.editedVerses[key]) {
                const edited = State.editedVerses[key];
                v.originalText = edited.originalText;
                v.cleanText = stripNikud(edited.originalText);
                v.gematria = calculateGematria(v.cleanText);
            }
        });
    }

    console.timeEnd("Indexing Tanakh");
    console.log(`Indexed ${State.tanakhVerses.length} verses from local Tanakh.`);
}

// Universal Helper to format verse citation with Parasha and Aliyah
function formatVerseSource(v, withParens = true) {
    if (!v) return '';
    const book = v.bookHeb || '';
    const chap = numberToHebrew(v.chapter);
    const ver = numberToHebrew(v.verse);
    let str = `${book} פרק ${chap} פסוק ${ver}`;
    if (v.parasha) {
        str += ` • פרשת ${v.parasha}`;
        if (v.aliyahName) str += `, ${v.aliyahName}`;
        if (v.isMaftir) str += ' [מפטיר]';
    }
    return withParens ? `(${str})` : str;
}
window.formatVerseSource = formatVerseSource;

// --- Sefaria API Tanakh Integration ---
const SefariaBookMap = {
    "בראשית": "Genesis", "שמות": "Exodus", "ויקרא": "Leviticus", "במדבר": "Numbers", "דברים": "Deuteronomy",
    "יהושע": "Joshua", "שופטים": "Judges", "שמואל א": "I Samuel", "שמואל ב": "II Samuel", "מלכים א": "I Kings", "מלכים ב": "II Kings",
    "ישעיהו": "Isaiah", "ירמיהו": "Jeremiah", "יחזקאל": "Ezekiel", "הושע": "Hosea", "יואל": "Joel", "עמוס": "Amos",
    "עובדיה": "Obadiah", "יונה": "Jonah", "מיכה": "Micah", "נחום": "Nahum", "חבקוק": "Habakkuk", "צפניה": "Zephaniah",
    "חגי": "Haggai", "זכריה": "Zechariah", "מלאכי": "Malachi", "תהלים": "Psalms", "תהילים": "Psalms", "משלי": "Proverbs", "איוב": "Job",
    "שיר השירים": "Song of Songs", "רות": "Ruth", "איכה": "Lamentations", "קהלת": "Ecclesiastes", "אסתר": "Esther",
    "דניאל": "Daniel", "עזרא": "Ezra", "נחמיה": "Nehemiah", "דברי הימים א": "I Chronicles", "דברי הימים ב": "II Chronicles"
};

const TorahBooks = ["בראשית", "שמות", "ויקרא", "במדבר", "דברים"];
const NachBooks = ["יהושע", "שופטים", "שמואל א", "שמואל ב", "מלכים א", "מלכים ב", "ישעיהו", "ירמיהו", "יחזקאל", "הושע", "יואל", "עמוס", "עובדיה", "יונה", "מיכה", "נחום", "חבקוק", "צפניה", "חגי", "זכריה", "מלאכי", "תהלים", "משלי", "איוב", "שיר השירים", "רות", "איכה", "קהלת", "אסתר", "דניאל", "עזרא", "נחמיה", "דברי הימים א", "דברי הימים ב"];

function updateStudyToolbar(category) {
    const bookSelect = document.getElementById('study-book-select');
    const chapSelect = document.getElementById('study-chapter-select');
    if (!bookSelect || !chapSelect) return;

    bookSelect.innerHTML = '<option value="all">כל הספרים</option>';
    chapSelect.innerHTML = '<option value="all">כל הפרקים</option>';
    
    let booksToLoad = [];
    if (category === 'תורה') booksToLoad = TorahBooks;
    else if (category === 'נך' || category === 'נ"ך') booksToLoad = NachBooks;
    else if (category === 'all') booksToLoad = [...TorahBooks, ...NachBooks];
    
    if (booksToLoad.length > 0) {
        booksToLoad.forEach(b => {
            const opt = document.createElement('option');
            opt.value = b;
            opt.innerText = b;
            bookSelect.appendChild(opt);
        });
        document.getElementById('book-chapter-toolbar').style.display = 'flex';
    } else {
        document.getElementById('book-chapter-toolbar').style.display = 'none';
    }
}

function updateChapterDropdown(bookHeb) {
    const chapSelect = document.getElementById('study-chapter-select');
    if (!chapSelect) return;
    chapSelect.innerHTML = '<option value="all">כל הפרקים</option>';
    if (bookHeb === 'all' || !State.tanakhVerses) return;
    
    const versesInBook = State.tanakhVerses.filter(v => v.bookHeb === bookHeb);
    if (versesInBook.length === 0) return;
    
    const maxChap = Math.max(...versesInBook.map(v => v.chapter));
    for (let i = 1; i <= maxChap; i++) {
        const opt = document.createElement('option');
        opt.value = i;
        opt.innerText = "פרק " + numberToHebrew(i);
        chapSelect.appendChild(opt);
    }
}

// --- Helpers for dynamic Torah/Tanakh book name resolution ---
function getTorahBookOfParasha(parashaName) {
    if (!parashaName) return null;
    const p = parashaName.trim().replace("פרשת ", "");
    
    // Map of Torah books to their parashot
    const TorahParashot = {
        "בראשית": ["בראשית", "נח", "לך לך", "לך-לך", "וירא", "חיי שרה", "תולדות", "ויצא", "וישלח", "וישב", "מקץ", "ויגש", "ויחי"],
        "שמות": ["שמות", "וארא", "בא", "בשלח", "יתרו", "משפטים", "תרומה", "תצוה", "כי תשא", "כי-תשא", "ויקהל", "פקודי"],
        "ויקרא": ["ויקרא", "צו", "שמיני", "תזריע", "מצורע", "אחרי מות", "קדושים", "אמור", "בהר", "בחוקותי", "בחקתי"],
        "במדבר": ["במדבר", "נשא", "בהעלותך", "שלח", "שלח לך", "קרח", "חקת", "בלק", "פנחס", "מטות", "מסעי"],
        "דברים": ["דברים", "ואתחנן", "עקב", "ראה", "שופטים", "כי תצא", "כי-תצא", "כי תבוא", "כי-תבוא", "נצבים", "וילך", "האזינו", "וזאת הברכה"]
    };
    
    for (let book in TorahParashot) {
        if (TorahParashot[book].some(item => p.includes(item) || item.includes(p))) {
            return book;
        }
    }
    return null;
}

function resolveBookName(text) {
    if (!text) return null;
    const clean = text.trim();
    // 1. Try finding if it matches a Torah parasha
    const torahBook = getTorahBookOfParasha(clean);
    if (torahBook) return torahBook;
    
    // 2. Try finding if it contains a book name directly
    for (let key in SefariaBookMap) {
        if (clean.includes(key)) {
            return key;
        }
    }
    return null;
}

function parseHebrewReference(refText) {
    if (!refText) return null;
    const clean = refText.trim();
    
    // Format 1: "דברים ג, כג" or "דברים ג כג" or "דברים ג:כג"
    const regex1 = /^([א-ת\s\d]+)\s+([א-ת]+|\d+)[,:\s]+\s*([א-ת]+|\d+)$/;
    const match1 = clean.match(regex1);
    if (match1) {
        const bookHeb = match1[1].trim();
        const chapHeb = match1[2].trim();
        const verseHeb = match1[3].trim();
        
        const book = SefariaBookMap[bookHeb];
        if (book) {
            const chapter = isNaN(chapHeb) ? calculateGematria(chapHeb) : parseInt(chapHeb);
            const verse = isNaN(verseHeb) ? calculateGematria(verseHeb) : parseInt(verseHeb);
            return { book, chapter, verse, bookHeb };
        }
    }
    
    // Format 2: "דברים פרק ג פסוק כג"
    const regex2 = /^([א-ת\s\d]+)\s+פרק\s+([א-ת]+|\d+)\s+פסוק\s+([א-ת]+|\d+)$/;
    const match2 = clean.match(regex2);
    if (match2) {
        const bookHeb = match2[1].trim();
        const chapHeb = match2[2].trim();
        const verseHeb = match2[3].trim();
        
        const book = SefariaBookMap[bookHeb];
        if (book) {
            const chapter = isNaN(chapHeb) ? calculateGematria(chapHeb) : parseInt(chapHeb);
            const verse = isNaN(verseHeb) ? calculateGematria(verseHeb) : parseInt(verseHeb);
            return { book, chapter, verse, bookHeb };
        }
    }
    
    // Loose check
    for (let key in SefariaBookMap) {
        if (clean.startsWith(key)) {
            const rawNumbers = clean.substring(key.length).match(/([א-ת]+|\d+)/g);
            if (rawNumbers) {
                const numbers = rawNumbers.filter(n => !["פרק", "פרקים", "פסוק", "פסוקים", "פרשה", "פרשת"].includes(n));
                if (numbers && numbers.length >= 2) {
                    const book = SefariaBookMap[key];
                    const chapter = isNaN(numbers[0]) ? calculateGematria(numbers[0]) : parseInt(numbers[0]);
                    const verse = isNaN(numbers[1]) ? calculateGematria(numbers[1]) : parseInt(numbers[1]);
                    return { book, chapter, verse, bookHeb: key };
                }
            }
        }
    }
    return null;
}

async function fetchTanakhVerse(refText) {
    const parsed = parseHebrewReference(refText);
    if (!parsed) return null;
    
    // First try retrieving from the local offline TanakhData dataset
    if (typeof TanakhData !== 'undefined') {
        const RikarttBookMap = {
            "Genesis": "Gen", "Exodus": "Exod", "Leviticus": "Lev", "Numbers": "Num", "Deuteronomy": "Deut",
            "Joshua": "Josh", "Judges": "Judg", "I Samuel": "1Sam", "II Samuel": "2Sam", "I Kings": "1Kgs", "II Kings": "2Kgs",
            "Isaiah": "Isa", "Jeremiah": "Jer", "Ezekiel": "Ezek", "Hosea": "Hos", "Joel": "Joel", "Amos": "Amos",
            "Obadiah": "Obad", "Jonah": "Jonah", "Micah": "Mic", "Nahum": "Nah", "Habakkuk": "Hab", "Zephaniah": "Zeph",
            "Haggai": "Hag", "Zechariah": "Zech", "Malachi": "Mal", "Psalms": "Ps", "Proverbs": "Prov", "Job": "Job",
            "Song of Songs": "Song", "Ruth": "Ruth", "Lamentations": "Lam", "Ecclesiastes": "Eccl", "Esther": "Esth",
            "Daniel": "Dan", "Ezra": "Ezra", "Nehemiah": "Neh", "I Chronicles": "1Chr", "II Chronicles": "2Chr"
        };
        const rBook = RikarttBookMap[parsed.book];
        if (rBook && TanakhData[rBook]) {
            const bookData = TanakhData[rBook];
            const chapIdx = parsed.chapter - 1;
            const verseIdx = parsed.verse - 1;
            if (bookData[chapIdx] && bookData[chapIdx][verseIdx]) {
                const words = bookData[chapIdx][verseIdx];
                // Filter out section markers like "ס" or "פ"
                const cleanWords = words.filter(w => w !== 'ס' && w !== 'פ');
                const offlineVerse = cleanWords.join(" ");
                if (offlineVerse) {
                    console.log(`Loaded verse ${parsed.book} ${parsed.chapter}:${parsed.verse} offline`);
                    return offlineVerse;
                }
            }
        }
    }
    
    // Fall back to Sefaria API if the local dataset is missing or doesn't have the verse
    console.log(`Verse not found offline or dataset missing, fetching from Sefaria API for ${parsed.book} ${parsed.chapter}:${parsed.verse}`);
    const url = `https://api.sefaria.org/api/texts/${parsed.book}.${parsed.chapter}.${parsed.verse}?context=0`;
    try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const json = await res.json();
        if (json && json.he) {
            const rawHe = Array.isArray(json.he) ? json.he.join(' ') : json.he;
            return rawHe.replace(/<\/?[^>]+(>|$)/g, "").trim();
        }
    } catch (err) {
        console.error("Error fetching verse from Sefaria: ", err);
    }
    return null;
}

// --- Local Storage Sync ---
function loadLocalStorage() {
    const bookmarks = localStorage.getItem('torah_bookmarks');
    if (bookmarks) State.bookmarks = JSON.parse(bookmarks);

    const comments = localStorage.getItem('torah_comments');
    if (comments) State.comments = JSON.parse(comments);

    const upvotes = localStorage.getItem('torah_upvotes');
    if (upvotes) State.upvotes = JSON.parse(upvotes);

    const userInsights = localStorage.getItem('torah_user_insights');
    if (userInsights) State.userInsights = JSON.parse(userInsights);

    const uploadedInsights = localStorage.getItem('torah_uploaded_insights');
    if (uploadedInsights) State.uploadedInsights = JSON.parse(uploadedInsights);

    const streak = localStorage.getItem('torah_streak');
    if (streak) {
        State.userStreak = parseInt(streak);
    } else {
        localStorage.setItem('torah_streak', State.userStreak);
    }

    const bgTheme = localStorage.getItem('torah_bg') || 'parchment';
    State.bgTheme = bgTheme;
    document.body.setAttribute('data-bg', bgTheme);

    const textTheme = localStorage.getItem('torah_text') || 'espresso';
    State.textTheme = textTheme;
    document.body.setAttribute('data-text', textTheme);

    const sharedVerse = localStorage.getItem('torah_shared_verse');
    if (sharedVerse) {
        State.sharedVerse = sharedVerse;
    }

    const searchHistory = localStorage.getItem('torah_search_history');
    if (searchHistory) {
        try {
            State.searchHistory = JSON.parse(searchHistory);
        } catch (e) {
            console.error("Failed to parse search history", e);
        }
    }

    const role = localStorage.getItem('torah_user_role');
    if (role) {
        State.userRole = role;
    } else {
        State.userRole = 'user';
    }

    const pending = localStorage.getItem('torah_pending_requests');
    if (pending) State.pendingRequests = JSON.parse(pending);

    const deletedDefaults = localStorage.getItem('torah_deleted_default_ids');
    if (deletedDefaults) State.deletedDefaultIds = JSON.parse(deletedDefaults);

    const editedDefaults = localStorage.getItem('torah_edited_default_insights');
    if (editedDefaults) State.editedDefaultInsights = JSON.parse(editedDefaults);

    const editedVerses = localStorage.getItem('torah_edited_verses');
    if (editedVerses) State.editedVerses = JSON.parse(editedVerses);
}

function saveLocalStorage(key, data) {
    localStorage.setItem(key, JSON.stringify(data));
    updateStats();
    saveToServer(key, data);
}

async function loadFromServer() {
    try {
        const response = await fetch('/api/get_data');
        if (!response.ok) return;
        const data = await response.json();
        
        let hasChanges = false;
        let needsUpload = false;
        const uploadPayload = {};

        // 1. Bookmarks
        const serverBookmarks = data.torah_bookmarks || [];
        const mergedBookmarks = Array.from(new Set([...State.bookmarks, ...serverBookmarks]));
        if (JSON.stringify(State.bookmarks) !== JSON.stringify(mergedBookmarks) || JSON.stringify(serverBookmarks) !== JSON.stringify(mergedBookmarks)) {
            State.bookmarks = mergedBookmarks;
            localStorage.setItem('torah_bookmarks', JSON.stringify(State.bookmarks));
            hasChanges = true;
            if (JSON.stringify(serverBookmarks) !== JSON.stringify(mergedBookmarks)) {
                uploadPayload['torah_bookmarks'] = mergedBookmarks;
                needsUpload = true;
            }
        }

        // 2. Comments
        const serverComments = data.torah_comments || {};
        const mergedComments = { ...serverComments };
        for (let id in State.comments) {
            if (!mergedComments[id]) {
                mergedComments[id] = State.comments[id];
            } else {
                const serverCommentStrings = new Set(mergedComments[id].map(c => `${c.name}:${c.text}`));
                State.comments[id].forEach(c => {
                    if (!serverCommentStrings.has(`${c.name}:${c.text}`)) {
                        mergedComments[id].push(c);
                    }
                });
            }
        }
        if (JSON.stringify(State.comments) !== JSON.stringify(mergedComments) || JSON.stringify(serverComments) !== JSON.stringify(mergedComments)) {
            State.comments = mergedComments;
            localStorage.setItem('torah_comments', JSON.stringify(State.comments));
            hasChanges = true;
            if (JSON.stringify(serverComments) !== JSON.stringify(mergedComments)) {
                uploadPayload['torah_comments'] = mergedComments;
                needsUpload = true;
            }
        }

        // 3. Upvotes
        const serverUpvotes = data.torah_upvotes || {};
        const mergedUpvotes = { ...serverUpvotes };
        for (let id in State.upvotes) {
            mergedUpvotes[id] = Math.max(State.upvotes[id] || 0, mergedUpvotes[id] || 0);
        }
        if (JSON.stringify(State.upvotes) !== JSON.stringify(mergedUpvotes) || JSON.stringify(serverUpvotes) !== JSON.stringify(mergedUpvotes)) {
            State.upvotes = mergedUpvotes;
            localStorage.setItem('torah_upvotes', JSON.stringify(State.upvotes));
            hasChanges = true;
            if (JSON.stringify(serverUpvotes) !== JSON.stringify(mergedUpvotes)) {
                uploadPayload['torah_upvotes'] = mergedUpvotes;
                needsUpload = true;
            }
        }

        // 4. User Insights
        const serverUserInsights = data.torah_user_insights || [];
        const mergedUserInsights = [...serverUserInsights];
        const serverUserIds = new Set(serverUserInsights.map(item => item.id));
        State.userInsights.forEach(item => {
            if (!serverUserIds.has(item.id)) {
                mergedUserInsights.push(item);
            }
        });
        if (JSON.stringify(State.userInsights) !== JSON.stringify(mergedUserInsights) || JSON.stringify(serverUserInsights) !== JSON.stringify(mergedUserInsights)) {
            State.userInsights = mergedUserInsights;
            localStorage.setItem('torah_user_insights', JSON.stringify(State.userInsights));
            hasChanges = true;
            if (JSON.stringify(serverUserInsights) !== JSON.stringify(mergedUserInsights)) {
                uploadPayload['torah_user_insights'] = mergedUserInsights;
                needsUpload = true;
            }
        }

        // 5. Uploaded Insights
        const serverUploadedInsights = data.torah_uploaded_insights || [];
        const mergedUploadedInsights = [...serverUploadedInsights];
        const serverUploadedIds = new Set(serverUploadedInsights.map(item => item.id));
        State.uploadedInsights.forEach(item => {
            if (!serverUploadedIds.has(item.id)) {
                mergedUploadedInsights.push(item);
            }
        });
        if (JSON.stringify(State.uploadedInsights) !== JSON.stringify(mergedUploadedInsights) || JSON.stringify(serverUploadedInsights) !== JSON.stringify(mergedUploadedInsights)) {
            State.uploadedInsights = mergedUploadedInsights;
            localStorage.setItem('torah_uploaded_insights', JSON.stringify(State.uploadedInsights));
            hasChanges = true;
            if (JSON.stringify(serverUploadedInsights) !== JSON.stringify(mergedUploadedInsights)) {
                uploadPayload['torah_uploaded_insights'] = mergedUploadedInsights;
                needsUpload = true;
            }
        }

        // 6. Streak
        const serverStreak = data.torah_streak ? parseInt(data.torah_streak) : 3;
        const mergedStreak = Math.max(State.userStreak, serverStreak);
        if (State.userStreak !== mergedStreak || serverStreak !== mergedStreak) {
            State.userStreak = mergedStreak;
            localStorage.setItem('torah_streak', State.userStreak.toString());
            hasChanges = true;
            if (serverStreak !== mergedStreak) {
                uploadPayload['torah_streak'] = mergedStreak;
                needsUpload = true;
            }
        }

        // 7. Pending Requests
        const serverPending = data.torah_pending_requests || [];
        const mergedPending = [...serverPending];
        const serverPendingIds = new Set(serverPending.map(item => item.id));
        State.pendingRequests.forEach(item => {
            if (!serverPendingIds.has(item.id)) {
                mergedPending.push(item);
            }
        });
        if (JSON.stringify(State.pendingRequests) !== JSON.stringify(mergedPending) || JSON.stringify(serverPending) !== JSON.stringify(mergedPending)) {
            State.pendingRequests = mergedPending;
            localStorage.setItem('torah_pending_requests', JSON.stringify(State.pendingRequests));
            hasChanges = true;
            if (JSON.stringify(serverPending) !== JSON.stringify(mergedPending)) {
                uploadPayload['torah_pending_requests'] = mergedPending;
                needsUpload = true;
            }
        }

        // 8. Deleted Default IDs
        const serverDeleted = data.torah_deleted_default_ids || [];
        const mergedDeleted = Array.from(new Set([...State.deletedDefaultIds, ...serverDeleted]));
        if (JSON.stringify(State.deletedDefaultIds) !== JSON.stringify(mergedDeleted) || JSON.stringify(serverDeleted) !== JSON.stringify(mergedDeleted)) {
            State.deletedDefaultIds = mergedDeleted;
            localStorage.setItem('torah_deleted_default_ids', JSON.stringify(State.deletedDefaultIds));
            hasChanges = true;
            if (JSON.stringify(serverDeleted) !== JSON.stringify(mergedDeleted)) {
                uploadPayload['torah_deleted_default_ids'] = mergedDeleted;
                needsUpload = true;
            }
        }

        // 9. Edited Default Insights
        const serverEdited = data.torah_edited_default_insights || {};
        const mergedEdited = { ...serverEdited, ...State.editedDefaultInsights };
        if (JSON.stringify(State.editedDefaultInsights) !== JSON.stringify(mergedEdited) || JSON.stringify(serverEdited) !== JSON.stringify(mergedEdited)) {
            State.editedDefaultInsights = mergedEdited;
            localStorage.setItem('torah_edited_default_insights', JSON.stringify(State.editedDefaultInsights));
            hasChanges = true;
            if (JSON.stringify(serverEdited) !== JSON.stringify(mergedEdited)) {
                uploadPayload['torah_edited_default_insights'] = mergedEdited;
                needsUpload = true;
            }
        }
        
        if (hasChanges) {
            updateStats();
        }

        if (needsUpload) {
            console.log("Uploading merged local state to server...", uploadPayload);
            await fetch('/api/save_data', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(uploadPayload)
            });
        }
    } catch (err) {
        console.warn("Failed to load data from server. Working in offline mode:", err);
    }
}

async function saveToServer(key, data) {
    try {
        const payload = {};
        payload[key] = data;
        await fetch('/api/save_data', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        });
    } catch (err) {
        console.error("Failed to save data to server:", err);
    }
}

// --- Navigation Controller ---
function initNavigation() {
    const navLinks = document.querySelectorAll('.nav-link');
    const pageViews = document.querySelectorAll('.page-view');
    const toolsMenuBtn = document.getElementById('nav-tools-menu-btn');
    const toolsMenu = document.getElementById('nav-tools-menu');
    const kabMenuBtn = document.getElementById('nav-kabbalah-menu-btn');
    const kabMenu = document.getElementById('nav-kabbalah-menu');
    const oralMenuBtn = document.getElementById('nav-oral-torah-menu-btn');
    const oralMenu = document.getElementById('nav-oral-torah-menu');
    const TOOLS_VIEW_IDS = ['gematria-view', 'word-repetition-view', 'rashei-teivot-view', 'anagram-finder-view'];

    function setDropdownOpen(btn, menu, open) {
        if (!menu || !btn) return;
        menu.style.display = open ? 'flex' : 'none';
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) {
            menu.classList.remove('align-left');
            const rect = menu.getBoundingClientRect();
            if (rect.left < 8) menu.classList.add('align-left');
        }
    }

    function setToolsMenuOpen(open) {
        if (open) {
            setDropdownOpen(kabMenuBtn, kabMenu, false);
            setDropdownOpen(oralMenuBtn, oralMenu, false);
        }
        setDropdownOpen(toolsMenuBtn, toolsMenu, open);
    }

    function setKabMenuOpen(open) {
        if (open) {
            setDropdownOpen(toolsMenuBtn, toolsMenu, false);
            setDropdownOpen(oralMenuBtn, oralMenu, false);
        }
        setDropdownOpen(kabMenuBtn, kabMenu, open);
    }

    function setOralMenuOpen(open) {
        if (open) {
            setDropdownOpen(toolsMenuBtn, toolsMenu, false);
            setDropdownOpen(kabMenuBtn, kabMenu, false);
        }
        setDropdownOpen(oralMenuBtn, oralMenu, open);
    }

    if (toolsMenuBtn && toolsMenu) {
        toolsMenuBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            setToolsMenuOpen(toolsMenu.style.display !== 'flex');
        });
        document.addEventListener('click', (e) => {
            if (toolsMenu.style.display === 'flex' && !toolsMenu.contains(e.target) && !toolsMenuBtn.contains(e.target)) {
                setToolsMenuOpen(false);
            }
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && toolsMenu.style.display === 'flex') {
                setToolsMenuOpen(false);
            }
        });
    }

    if (kabMenuBtn && kabMenu) {
        kabMenuBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            setKabMenuOpen(kabMenu.style.display !== 'flex');
        });
        document.addEventListener('click', (e) => {
            if (kabMenu.style.display === 'flex' && !kabMenu.contains(e.target) && !kabMenuBtn.contains(e.target)) {
                setKabMenuOpen(false);
            }
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && kabMenu.style.display === 'flex') {
                setKabMenuOpen(false);
            }
        });
    }

    if (oralMenuBtn && oralMenu) {
        oralMenuBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            setOralMenuOpen(oralMenu.style.display !== 'flex');
        });
        document.addEventListener('click', (e) => {
            if (oralMenu.style.display === 'flex' && !oralMenu.contains(e.target) && !oralMenuBtn.contains(e.target)) {
                setOralMenuOpen(false);
            }
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && oralMenu.style.display === 'flex') {
                setOralMenuOpen(false);
            }
        });
    }

    navLinks.forEach(link => {
        link.addEventListener('click', () => {
            const targetId = link.getAttribute('data-target');
            if (!targetId) return;
            
            navLinks.forEach(l => l.classList.remove('active'));
            link.classList.add('active');
            if (toolsMenuBtn) {
                toolsMenuBtn.classList.toggle('active', TOOLS_VIEW_IDS.includes(targetId));
            }
            if (kabMenuBtn) {
                kabMenuBtn.classList.toggle('active', targetId.startsWith('book-') || targetId === 'sefer-hachinuch-view');
            }
            if (oralMenuBtn) {
                oralMenuBtn.classList.toggle('active', targetId.startsWith('oral-'));
            }
            setToolsMenuOpen(false);
            setKabMenuOpen(false);
            setOralMenuOpen(false);

            pageViews.forEach(view => {
                if (view.id === targetId) {
                    view.classList.add('active');
                } else {
                    view.classList.remove('active');
                }
            });
            
            State.activeView = targetId;
            if (targetId && !targetId.startsWith('admin-')) {
                try {
                    localStorage.setItem('tanakh_active_view', targetId);
                } catch (e) {}
            }

            const mainContent = document.querySelector('.main-content');
            if (mainContent) {
                if (targetId === 'tanakh-peshat-view' || targetId === 'parashot-view' || targetId === 'sefer-hachinuch-view' || targetId.startsWith('book-') || targetId.startsWith('oral-')) {
                    mainContent.classList.add('full-width-view');
                } else {
                    mainContent.classList.remove('full-width-view');
                }
            }
            
            if (targetId === 'study-hall-view') {
                renderInsightsGrid();
            } else if (targetId === 'library-view') {
                renderLibrary();
            } else if (targetId === 'word-repetition-view') {
                const inp = document.getElementById('word-search-input');
                if (inp) inp.focus();
            } else if (targetId === 'index-view') {
                renderCommentaryIndex();
            } else if (targetId === 'admin-requests-view') {
                renderAdminRequests();
            } else if (targetId === 'admin-verse-view') {
                initAdminVerseManagement();
            } else if (targetId === 'parashot-view') {
                if (window.renderParashotView) window.renderParashotView();
            } else if (targetId === 'tanakh-peshat-view') {
                if (window.renderTanakhPeshatView) window.renderTanakhPeshatView();
            } else if (targetId === 'sefer-hachinuch-view') {
                if (window.renderSeferHaChinuchView) window.renderSeferHaChinuchView();
            } else if (targetId.startsWith('book-')) {
                if (window.renderOfflineBookView) window.renderOfflineBookView(targetId);
            } else if (targetId.startsWith('oral-')) {
                if (window.renderOralTorahView) window.renderOralTorahView(targetId);
            }
            
            // Sync shared verse inputs and render panel histories
            syncSharedVerseAndRenderHistories(targetId);
        });
    });

    // Role Switcher Setup
    const roleSelector = document.getElementById('role-selector');
    if (roleSelector) {
        roleSelector.value = State.userRole;
        roleSelector.addEventListener('change', (e) => {
            State.userRole = e.target.value;
            localStorage.setItem('torah_user_role', State.userRole);
            applyRoleSettings();
            
            // Re-render current grids/views to update buttons and sections
            if (State.activeView === 'study-hall-view') {
                renderInsightsGrid();
            } else if (State.activeView === 'insight-reader-view') {
                if (State.selectedInsightId) {
                    openInsightReader(State.selectedInsightId);
                }
            } else if (State.activeView === 'library-view') {
                renderLibrary();
            } else if (State.activeView === 'admin-requests-view' && State.userRole !== 'admin') {
                // If on admin view but switched to user, redirect
                switchView('study-hall-view');
                document.querySelectorAll('.nav-link').forEach(link => {
                    if (link.getAttribute('data-target') === 'study-hall-view') {
                        link.classList.add('active');
                    } else {
                        link.classList.remove('active');
                    }
                });
            } else if ((State.activeView === 'admin-verse-view') && State.userRole !== 'admin') {
                // If on admin verse view but switched to user, redirect
                switchView('study-hall-view');
                document.querySelectorAll('.nav-link').forEach(link => {
                    if (link.getAttribute('data-target') === 'study-hall-view') {
                        link.classList.add('active');
                    } else {
                        link.classList.remove('active');
                    }
                });
            } else if (State.activeView === 'admin-requests-view') {
                renderAdminRequests();
            } else if (State.activeView === 'admin-verse-view') {
                initAdminVerseManagement();
            }
        });
    }

    // Theme Selectors (Split BG / Text)
    const bgSelector = document.getElementById('bg-selector');
    if (bgSelector) {
        bgSelector.value = State.bgTheme;
        bgSelector.addEventListener('change', (e) => {
            State.bgTheme = e.target.value;
            document.body.setAttribute('data-bg', State.bgTheme);
            localStorage.setItem('torah_bg', State.bgTheme);
        });
    }

    const textSelector = document.getElementById('text-selector');
    if (textSelector) {
        textSelector.value = State.textTheme;
        textSelector.addEventListener('change', (e) => {
            State.textTheme = e.target.value;
            document.body.setAttribute('data-text', State.textTheme);
            localStorage.setItem('torah_text', State.textTheme);
        });
    }

    // Back to Study Hall
    document.getElementById('back-to-hall').addEventListener('click', () => {
        switchView('study-hall-view');
        // Activate correct nav tab
        document.querySelectorAll('.nav-link').forEach(link => {
            if (link.getAttribute('data-target') === 'study-hall-view') {
                link.classList.add('active');
            } else {
                link.classList.remove('active');
            }
        });
    });
}

function switchView(viewId) {
    const pageViews = document.querySelectorAll('.page-view');
    pageViews.forEach(view => {
        if (view.id === viewId) {
            view.classList.add('active');
        } else {
            view.classList.remove('active');
        }
    });
    State.activeView = viewId;

    const mainContent = document.querySelector('.main-content');
    if (mainContent) {
        if (viewId === 'tanakh-peshat-view' || viewId === 'parashot-view') {
            mainContent.classList.add('full-width-view');
        } else {
            mainContent.classList.remove('full-width-view');
        }
    }
}

function applyRoleSettings() {
    const adminElements = document.querySelectorAll('.admin-only');
    const userElements = document.querySelectorAll('.user-only');
    
    if (State.userRole === 'admin') {
        adminElements.forEach(el => {
            if (el.tagName === 'BUTTON' || el.tagName === 'NAV' || el.tagName === 'SPAN') {
                el.style.display = 'inline-block';
            } else if (el.tagName === 'DIV' || el.tagName === 'SECTION') {
                el.style.display = 'block';
            } else {
                el.style.display = 'flex';
            }
        });
        userElements.forEach(el => {
            el.style.display = 'none';
        });
        
        // Scribe Desk updates
        const publishBtn = document.getElementById('publish-btn');
        if (publishBtn) {
            publishBtn.innerHTML = '<i class="fa-solid fa-feather"></i> פרסם מיד בהיכל';
        }
        
        renderAdminRequestsBadge();
    } else {
        adminElements.forEach(el => {
            el.style.display = 'none';
        });
        userElements.forEach(el => {
            if (el.tagName === 'BUTTON' || el.tagName === 'SPAN') {
                el.style.display = 'inline-block';
            } else {
                el.style.display = 'block';
            }
        });
        
        // Scribe Desk updates
        const publishBtn = document.getElementById('publish-btn');
        if (publishBtn) {
            publishBtn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> שלח בקשת פרסום';
        }
    }
}

function renderAdminRequestsBadge() {
    const badge = document.getElementById('pending-requests-badge');
    if (!badge) return;
    const pendingCount = State.pendingRequests.filter(r => r.status === 'pending').length;
    if (pendingCount > 0 && State.userRole === 'admin') {
        badge.innerText = pendingCount;
        badge.style.display = 'inline-block';
    } else {
        badge.style.display = 'none';
    }
}

function updateThemeSelectorValue() {
    const bgSel = document.getElementById('bg-selector');
    if (bgSel) bgSel.value = State.bgTheme;
    const textSel = document.getElementById('text-selector');
    if (textSel) textSel.value = State.textTheme;
}

// --- Data Loading & Initialization ---
async function loadDefaultData() {
    try {
        let combinedInsights = [];
        
        // Use pre-parsed dataset from data.js if available (bypasses CORS restrictions on local file:// protocol)
        if (typeof defaultInsights !== 'undefined' && Array.isArray(defaultInsights)) {
            combinedInsights = defaultInsights;
            console.log("Loaded commentaries from pre-compiled data.js");
        } else {
            const files = ['פרשת ואתחנן חלק א.txt', 'פרשת ואתחנן חלק ג.txt'];
            for (let file of files) {
                const response = await fetch(encodeURIComponent(file));
                if (!response.ok) {
                    console.warn(`Failed to fetch local file ${file}, status: ${response.status}`);
                    continue;
                }
                const rawText = await response.text();
                const parsed = parseTorahText(rawText);
                
                // Assign unique ID to each parsed insight
                const filePrefix = file.includes('חלק א') ? 'vaetchanan_a' : 'vaetchanan_c';
                
                let fileChapter = null;
                const rangeMatch = (parsed.versesRange || "").match(/פרק\s+([א-ת]+|\d+)/) || (parsed.subTitle || "").match(/פרק\s+([א-ת]+|\d+)/) || (parsed.title || "").match(/פרק\s+([א-ת]+|\d+)/);
                if (rangeMatch) {
                    const chapStr = rangeMatch[1];
                    fileChapter = isNaN(chapStr) ? calculateGematria(chapStr) : parseInt(chapStr);
                }

                parsed.insights.forEach((insight, idx) => {
                    insight.id = `${filePrefix}_v_${insight.verseNum || idx}`;
                    insight.author = "מערכת בית המדרש";
                    insight.parasha = "ואתחנן";
                    if (fileChapter) insight.chapter = fileChapter;
                    combinedInsights.push(insight);
                });

                parsed.essays.forEach((essay, idx) => {
                    essay.id = `${filePrefix}_e_${idx}`;
                    essay.author = "מערכת בית המדרש";
                    essay.parasha = "ואתחנן";
                    // Convert general essays to insights for uniform displaying in grid if they have long content
                    if (essay.content.length > 50) {
                        combinedInsights.push({
                            id: essay.id,
                            verseNum: "",
                            verseText: essay.title,
                            category: "חסידות ומחשבה",
                            author: essay.author,
                            parasha: essay.parasha,
                            interpretations: {
                                peshat: essay.content,
                                remez: "",
                                derash: "",
                                sod: ""
                            },
                            gematria: null,
                            generalInsights: ""
                        });
                    }
                });
            }
        }
        
        // Apply admin edits and deletions to default insights
        combinedInsights = combinedInsights.map(insight => {
            if (State.editedDefaultInsights && State.editedDefaultInsights[insight.id]) {
                return State.editedDefaultInsights[insight.id];
            }
            return insight;
        }).filter(insight => !State.deletedDefaultIds.includes(insight.id));

        // Combine default insights with user insights and uploaded insights
        State.insights = [...combinedInsights, ...State.userInsights, ...State.uploadedInsights];
        
        // Remove duplicates based on ID
        const seen = new Set();
        State.insights = State.insights.filter(item => {
            const k = item.id;
            return seen.has(k) ? false : seen.add(k);
        });

        console.log(`Loaded ${State.insights.length} total insights.`);
        renderInsightsGrid();
        updateStats();
    } catch (e) {
        console.error("Error loading mock data: ", e);
        // Fallback with static sample if loading fails
        loadStaticFallback();
    }
}

function loadStaticFallback() {
    const fallback = [
        {
            id: "fallback_1",
            verseNum: "ד",
            verseText: "שְׁמַע יִשְׂרָאֵל יְהֹוָה אֱלֹהֵינוּ יְהֹוָה אֶחָד.",
            category: "תורה",
            author: "מערכת בית המדרש",
            parasha: "ואתחנן",
            interpretations: {
                peshat: "קבלת עול מלכות שמיים והצהרת הייחוד הגמור של הבורא.",
                remez: "האות ע' במילה שמע והד' במילה אחד מוגדלות ליצור יחד את המילה 'עד'.",
                derash: "יעקב אבינו אמר לבניו לפני מותו ושאל אותם אם לבם שלם, וענו לו כולם יחד: שמע ישראל אלוהינו אחד.",
                sod: "רמז ל-25 אותיות הפסוק לעומת 24 אותיות ברוך שם כבוד מלכותו."
            },
            gematria: {
                value: 1118,
                connections: [
                    {
                        verseText: "יְהֹוָ֥ה הוֹשִׁ֑יעָה הַ֝מֶּ֗לֶךְ יַעֲנֵ֥נוּ בְיוֹם־קָרְאֵֽנוּ",
                        source: "תהילים כ, י",
                        explanation: "מענה אלוהי מלמעלה מתעורר בעקבות קריאת האדם מלמטה ביחוד ה'."
                    }
                ],
                explanation: "הגימטריה 1118 מחברת בין קריאת שמע לקריאת הישועה."
            },
            generalInsights: "קריאת שמע היא שבועת הנצח של עם ישראל השומרת עלינו בכל הדורות."
        }
    ];
    let combinedFallback = fallback.map(insight => {
        if (State.editedDefaultInsights && State.editedDefaultInsights[insight.id]) {
            return State.editedDefaultInsights[insight.id];
        }
        return insight;
    }).filter(insight => !State.deletedDefaultIds.includes(insight.id));
    State.insights = [...combinedFallback, ...State.userInsights, ...State.uploadedInsights];
    renderInsightsGrid();
    updateStats();
}

// --- Helper to create a card element ---
function createInsightCard(insight, fallbackBook, fallbackChapter, fallbackVerse) {
    const card = document.createElement('div');
    card.className = 'insight-card';
    card.addEventListener('click', () => openInsightReader(insight.id));
    
    const votes = State.upvotes[insight.id] || 0;
    const commentCount = State.comments[insight.id] ? State.comments[insight.id].length : 0;
    
    let snippetText = insight.interpretations.peshat || insight.generalInsights || "";
    if (snippetText.length > 150) snippetText = snippetText.substring(0, 150) + "...";
    
    const resolvedBook = resolveBookName(insight.parasha) || fallbackBook || "דברים";
    const vNum = insight.verseNum || fallbackVerse;
    const cNum = insight.chapter || fallbackChapter;
    const headingTitle = vNum ? `${resolvedBook} פרק ${numberToHebrew(cNum || 1)}, פסוק ${numberToHebrew(vNum)}` : insight.verseText;
    const sourceLabel = insight.category || "חידוש";
    
    let adminControlsHtml = "";
    if (State.userRole === 'admin') {
        adminControlsHtml = `
            <div class="card-admin-controls">
                <button class="card-admin-btn admin-edit-btn" data-id="${insight.id}"><i class="fa-solid fa-pen-to-square"></i> ערוך</button>
                <button class="card-admin-btn admin-split-btn" data-id="${insight.id}"><i class="fa-solid fa-arrows-split-up-and-left"></i> פצל</button>
                <button class="card-admin-btn admin-delete-btn" style="color: #e53e3e;" data-id="${insight.id}"><i class="fa-solid fa-trash"></i> מחק</button>
            </div>
        `;
    }

    card.innerHTML = `
        <div class="card-header">
            <span class="card-category">${insight.category}</span>
            <span class="card-date">${sourceLabel}</span>
        </div>
        <h3 class="card-title">${headingTitle}</h3>
        <div class="card-verse">${insight.verseText}</div>
        <p class="card-snippet">${snippetText}</p>
        <div class="card-footer">
            <span class="card-author"><i class="fa-regular fa-user"></i> ${insight.author}</span>
            <div class="card-stats">
                <span class="stat-item"><i class="fa-solid fa-hands-clapping"></i> ${votes}</span>
                <span class="stat-item"><i class="fa-regular fa-comment"></i> ${commentCount}</span>
            </div>
        </div>
        ${adminControlsHtml}
    `;

    if (State.userRole === 'admin') {
        card.querySelector('.admin-edit-btn').addEventListener('click', e => { e.stopPropagation(); openAdvancedEditModal(insight.id); });
        card.querySelector('.admin-split-btn').addEventListener('click', e => { e.stopPropagation(); openSplitCommentaryModal(insight.id); });
        card.querySelector('.admin-delete-btn').addEventListener('click', e => { e.stopPropagation(); deleteCommentary(insight.id); });
    }
    return card;
}

// --- View 1: Render Insights Grid (Study Hall Feed) ---
function renderInsightsGrid() {
    const grid = document.getElementById('insights-grid');
    grid.innerHTML = "";

    const searchQuery = document.getElementById('search-input').value.trim().toLowerCase();
    const activeCategory = document.querySelector('.category-tab.active').getAttribute('data-category');
    const sortVal = document.getElementById('sort-select').value;
    
    const bookSelect = document.getElementById('study-book-select');
    const chapSelect = document.getElementById('study-chapter-select');
    const selectedBook = bookSelect && bookSelect.style.display !== 'none' ? bookSelect.value : 'all';
    const selectedChapter = chapSelect && chapSelect.style.display !== 'none' ? chapSelect.value : 'all';

    // If filtering by specific book and chapter, show verses in order
    if (selectedBook !== 'all' && selectedChapter !== 'all') {
        const cNum = parseInt(selectedChapter);
        const verses = State.tanakhVerses.filter(v => v.bookHeb === selectedBook && v.chapter === cNum);
        
        if (verses.length === 0) {
            grid.innerHTML = `<div class="empty-state" style="grid-column: 1 / -1;"><p>לא נמצאו פסוקים.</p></div>`;
            return;
        }

        // Get insights for this chapter
        const chapterInsights = State.insights.filter(insight => {
            let parsed = parseHebrewReference(insight.verseText);
            if (!parsed) {
                const rb = resolveBookName(insight.parasha);
                if (rb) parsed = { bookHeb: rb, chapter: insight.chapter || 1, verse: insight.verseNum || 1 };
            }
            if (parsed) return parsed.bookHeb === selectedBook && parsed.chapter === cNum;
            return false;
        });
        
        // Group by verse number
        const insightsByVerse = {};
        chapterInsights.forEach(insight => {
            let vNum = 1;
            let parsed = parseHebrewReference(insight.verseText);
            if (parsed) vNum = parsed.verse;
            else if (insight.verseNum) vNum = isNaN(insight.verseNum) ? calculateGematria(insight.verseNum) : parseInt(insight.verseNum);
            
            if (!insightsByVerse[vNum]) insightsByVerse[vNum] = [];
            insightsByVerse[vNum].push(insight);
        });

        const versesWithInsights = [];
        const versesWithoutInsights = [];
        verses.sort((a, b) => a.verse - b.verse);

        verses.forEach(v => {
            if (insightsByVerse[v.verse] && insightsByVerse[v.verse].length > 0) {
                versesWithInsights.push({ verse: v, insights: insightsByVerse[v.verse] });
            } else {
                versesWithoutInsights.push(v);
            }
        });

        // 1. Render verses WITH insights
        versesWithInsights.forEach(item => {
            item.insights.forEach(insight => {
                grid.appendChild(createInsightCard(insight, item.verse.bookHeb, item.verse.chapter, item.verse.verse));
            });
        });

        // 2. Render verses WITHOUT insights (faded)
        versesWithoutInsights.forEach(v => {
            const card = document.createElement('div');
            card.className = 'insight-card';
            card.style.opacity = '0.55';
            card.style.background = 'rgba(0,0,0,0.02)';
            card.style.cursor = 'pointer';
            
            card.addEventListener('click', () => {
                document.getElementById('edit-verse').value = `${v.bookHeb} ${numberToHebrew(v.chapter)}, ${numberToHebrew(v.verse)}`;
                document.getElementById('edit-verse').dispatchEvent(new Event('blur'));
                switchView('scribe-desk-view');
                document.querySelectorAll('.nav-link').forEach(link => {
                    if (link.getAttribute('data-target') === 'scribe-desk-view') link.classList.add('active');
                    else link.classList.remove('active');
                });
            });

            card.innerHTML = `
                <div class="card-header">
                    <span class="card-category">פסוק ללא חידוש</span>
                    <span class="card-date">${v.bookHeb}</span>
                </div>
                <h3 class="card-title">${v.bookHeb} פרק ${numberToHebrew(v.chapter)}, פסוק ${numberToHebrew(v.verse)}</h3>
                <div class="card-verse" style="font-size: 1.25rem;">${v.originalText}</div>
                <p class="card-snippet" style="font-style: italic; color: var(--text-muted); text-align: center; margin-top: 1rem;"><i class="fa-solid fa-pen-fancy"></i> לחץ כאן כדי להיות הראשון שמוסיף חידוש על פסוק זה!</p>
            `;
            grid.appendChild(card);
        });

        return;
    }

    // Default Insights Feed (no specific chapter selected)
    const searchRef = parseSearchQueryReference(searchQuery);

    let filtered = State.insights.filter(insight => {
        if (selectedBook !== 'all') {
            let parsed = parseHebrewReference(insight.verseText);
            if (!parsed) {
                const rb = resolveBookName(insight.parasha);
                if (rb) parsed = { bookHeb: rb };
            }
            if (parsed && parsed.bookHeb !== selectedBook) return false;
        }

        if (searchRef) {
            let parsed = parseHebrewReference(insight.verseText);
            if (!parsed) {
                const resolvedBook = resolveBookName(insight.parasha);
                if (resolvedBook) {
                    parsed = { bookHeb: resolvedBook, chapter: insight.chapter || 1, verse: insight.verseNum || 1 };
                } else if (insight.verseNum) {
                    parsed = { bookHeb: "דברים", chapter: insight.chapter || 3, verse: insight.verseNum };
                }
            }
            if (parsed) {
                const bookMatch = parsed.bookHeb === searchRef.bookHeb;
                const chapMatch = searchRef.chapter === null || parsed.chapter === searchRef.chapter;
                const verseMatch = searchRef.verse === null || parsed.verse === searchRef.verse;
                if (bookMatch && chapMatch && verseMatch) return true;
            }
        }

        const matchSearch = 
            (insight.verseText && insight.verseText.toLowerCase().includes(searchQuery)) ||
            (insight.generalInsights && insight.generalInsights.toLowerCase().includes(searchQuery)) ||
            (insight.interpretations.peshat && insight.interpretations.peshat.toLowerCase().includes(searchQuery)) ||
            (insight.author && insight.author.toLowerCase().includes(searchQuery)) ||
            (insight.id && insight.id.toLowerCase().includes(searchQuery));
            
        return matchSearch;
    });

    filtered = filtered.filter(insight => {
        if (activeCategory === 'all') return true;
        if (activeCategory === 'נך') return insight.category === 'נ"ך' || insight.category === 'נך' || insight.category === 'נביאים' || insight.category === 'כתובים';
        return insight.category === activeCategory;
    });

    if (sortVal === 'newest') {
        filtered.sort((a, b) => {
            if (a.id.startsWith('user_') && !b.id.startsWith('user_')) return -1;
            if (!a.id.startsWith('user_') && b.id.startsWith('user_')) return 1;
            return 0;
        });
    } else if (sortVal === 'popular') {
        filtered.sort((a, b) => (State.upvotes[b.id] || 0) - (State.upvotes[a.id] || 0));
    } else if (sortVal === 'length') {
        filtered.sort((a, b) => {
            const lenA = (a.interpretations.peshat || "").length + (a.generalInsights || "").length;
            const lenB = (b.interpretations.peshat || "").length + (b.generalInsights || "").length;
            return lenB - lenA;
        });
    }

    if (filtered.length === 0) {
        grid.innerHTML = `
            <div class="empty-state" style="grid-column: 1 / -1;">
                <div class="empty-state-icon"><i class="fa-solid fa-seedling"></i></div>
                <p>לא נמצאו חידושים העונים על תנאי הסינון.</p>
                <p style="font-size: 0.85rem; margin-top: 0.5rem;">נסה לחפש מונח אחר או לכתוב חידוש בעצמך!</p>
            </div>
        `;
        return;
    }

    filtered.forEach(insight => {
        grid.appendChild(createInsightCard(insight));
    });
}

// Wire filters and search inputs
function initFilterControls() {
    const searchInput = document.getElementById('search-input');
    searchInput.addEventListener('input', renderInsightsGrid);

    const sortSelect = document.getElementById('sort-select');
    sortSelect.addEventListener('change', renderInsightsGrid);

    const tabs = document.querySelectorAll('.category-tab');
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            tabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            updateStudyToolbar(tab.getAttribute('data-category'));
            renderInsightsGrid();
        });
    });
    
    // Initial setup of toolbar
    updateStudyToolbar('all');
    
    const bookSelect = document.getElementById('study-book-select');
    const chapSelect = document.getElementById('study-chapter-select');
    if (bookSelect) {
        bookSelect.addEventListener('change', (e) => {
            updateChapterDropdown(e.target.value);
            renderInsightsGrid();
        });
    }
    if (chapSelect) {
        chapSelect.addEventListener('change', () => {
            renderInsightsGrid();
        });
    }
}

// --- View 2: Render Reader View (Insight Detail) ---
function openInsightReader(id) {
    const insight = State.insights.find(item => item.id === id);
    if (!insight) return;

    State.selectedInsightId = id;
    switchView('insight-reader-view');

    // Populate metadata
    document.getElementById('reader-category').innerText = insight.category;
    
    let parsedVerse = parseHebrewReference(insight.verseText);
    let vNumDisplay = insight.verseNum;
    if (vNumDisplay && !isNaN(vNumDisplay)) vNumDisplay = numberToHebrew(parseInt(vNumDisplay));
    else if (parsedVerse) vNumDisplay = numberToHebrew(parsedVerse.verse);

    document.getElementById('reader-title').innerText = vNumDisplay ? `ביאור לפסוק ${vNumDisplay}` : insight.verseText;
    document.getElementById('reader-author').innerText = insight.author;
    document.getElementById('reader-parasha').innerText = insight.parasha || "כללי";

    // Populate scripture block
    document.getElementById('reader-verse-text').innerText = insight.verseText;
    if (insight.verseNum || parsedVerse) {
        const bookNameHeb = resolveBookName(insight.parasha) || (parsedVerse ? parsedVerse.bookHeb : "דברים");
        const isTorah = ["בראשית", "שמות", "ויקרא", "במדבר", "דברים"].includes(bookNameHeb);
        const prefixWord = isTorah ? "חומש" : "ספר";
        const parashaPart = (insight.parasha && insight.parasha !== bookNameHeb && !insight.parasha.startsWith("פרשה חיצונית")) ? `, פרשת ${insight.parasha}` : "";
        const cNum = insight.chapter || (parsedVerse ? parsedVerse.chapter : 1);
        const chapterNumHeb = numberToHebrew(cNum);
        document.getElementById('reader-verse-source').innerText = `${prefixWord} ${bookNameHeb}${parashaPart}, פרק ${chapterNumHeb} פסוק ${vNumDisplay}`;
        document.getElementById('reader-verse-block').style.display = 'block';
        
        // Dynamically fetch vocalized Tanakh text from Sefaria API
        const refStr = `${bookNameHeb} ${cNum}, ${insight.verseNum || parsedVerse.verse}`;
        const verseTextElement = document.getElementById('reader-verse-text');
        
        fetchTanakhVerse(refStr).then(vocalizedText => {
            if (vocalizedText) {
                verseTextElement.innerHTML = vocalizedText;
            }
        }).catch(err => console.error("Error fetching vocalized verse: ", err));
    } else {
        document.getElementById('reader-verse-block').style.display = 'block';
        document.getElementById('reader-verse-source').innerText = insight.category;
        
        // Check if we can parse the title as a verse reference
        const parsedRef = parseHebrewReference(insight.verseText);
        if (parsedRef) {
            const verseTextElement = document.getElementById('reader-verse-text');
            fetchTanakhVerse(insight.verseText).then(vocalizedText => {
                if (vocalizedText) {
                    verseTextElement.innerHTML = vocalizedText;
                    document.getElementById('reader-verse-source').innerText = `${parsedRef.bookHeb} פרק ${numberToHebrew(parsedRef.chapter)} פסוק ${numberToHebrew(parsedRef.verse)}`;
                }
            }).catch(err => console.error("Error fetching vocalized verse: ", err));
        }
    }

    // Set font sizes
    applyReaderFontSize();

    // Populate inline commentaries sequentially
    populateInlineCommentaries(insight);

    // Auto Analysis
    runAutoAnalysis(insight.verseText, 'reader-auto-analysis-box');

    // Gematria
    const gemBox = document.getElementById('reader-gematria-box');
    if (insight.gematria) {
        gemBox.style.display = 'block';
        document.getElementById('reader-gematria-val').innerText = insight.gematria.value;
        document.getElementById('reader-gematria-explain').innerText = insight.gematria.explanation || "";
        
        const list = document.getElementById('reader-gematria-list');
        list.innerHTML = "";
        
        if (insight.gematria.connections && insight.gematria.connections.length > 0) {
            insight.gematria.connections.forEach(conn => {
                const li = document.createElement('li');
                li.className = 'gematria-conn-item';
                li.innerHTML = `
                    <div class="gematria-conn-verse">${conn.verseText}</div>
                    <div class="gematria-conn-source">(${conn.source})</div>
                    <div class="gematria-conn-explain">${conn.explanation}</div>
                `;
                list.appendChild(li);
            });
        } else {
            list.innerHTML = `<li>אין חיבורים נוספים להצגה.</li>`;
        }
    } else {
        // Try calculating on the fly for the verse text
        const rawGematria = calculateGematria(insight.verseText);
        if (rawGematria > 0) {
            gemBox.style.display = 'block';
            document.getElementById('reader-gematria-val').innerText = rawGematria + ` (${numberToHebrew(rawGematria)})`;
            document.getElementById('reader-gematria-explain').innerText = `ערך גימטרי מחושב ישירות לפסוק זה. תוכל לחפש מקבילות במחשבון הגימטריה!`;
            document.getElementById('reader-gematria-list').innerHTML = "";
        } else {
            gemBox.style.display = 'none';
        }
    }

    // Bookmark & Upvote stats update
    updateReaderButtons();
    renderComments();

    // Admin Actions Bar inside Reader View
    const adminBar = document.querySelector('.admin-actions-bar');
    if (adminBar) {
        if (State.userRole === 'admin') {
            adminBar.style.display = 'flex';
            
            // Wire buttons
            const editBtn = document.getElementById('reader-admin-edit');
            const splitBtn = document.getElementById('reader-admin-split');
            const deleteBtn = document.getElementById('reader-admin-delete');
            
            // Remove previous event listeners by cloning
            const newEditBtn = editBtn.cloneNode(true);
            const newSplitBtn = splitBtn.cloneNode(true);
            const newDeleteBtn = deleteBtn.cloneNode(true);
            
            editBtn.parentNode.replaceChild(newEditBtn, editBtn);
            splitBtn.parentNode.replaceChild(newSplitBtn, splitBtn);
            deleteBtn.parentNode.replaceChild(newDeleteBtn, deleteBtn);
            
            newEditBtn.addEventListener('click', () => openAdvancedEditModal(insight.id));
            newSplitBtn.addEventListener('click', () => openSplitCommentaryModal(insight.id));
            newDeleteBtn.addEventListener('click', () => {
                if (deleteCommentary(insight.id)) {
                    switchView('study-hall-view');
                    document.querySelectorAll('.nav-link').forEach(link => {
                        if (link.getAttribute('data-target') === 'study-hall-view') {
                            link.classList.add('active');
                        } else {
                            link.classList.remove('active');
                        }
                    });
                }
            });
        } else {
            adminBar.style.display = 'none';
        }
    }
}

function populateInlineCommentaries(insight) {
    const genSection = document.getElementById('reader-general-section');
    const txtBox = document.getElementById('reader-general-text');
    if (!genSection || !txtBox) return;

    let html = "";
    
    // Add Pardes commentaries sequentially if they exist
    if (insight.interpretations) {
        if (insight.interpretations.peshat) {
            html += `
                <div class="pardes-section-block">
                    <div class="pardes-section-title"><span class="pardes-letter">פ</span>שט</div>
                    <div class="pardes-section-content">
                        ${insight.interpretations.peshat.split('\n').map(p => `<p>${p}</p>`).join('')}
                    </div>
                </div>
            `;
        }
        if (insight.interpretations.remez) {
            html += `
                <div class="pardes-section-block">
                    <div class="pardes-section-title"><span class="pardes-letter">ר</span>מז</div>
                    <div class="pardes-section-content">
                        ${insight.interpretations.remez.split('\n').map(p => `<p>${p}</p>`).join('')}
                    </div>
                </div>
            `;
        }
        if (insight.interpretations.derash) {
            html += `
                <div class="pardes-section-block">
                    <div class="pardes-section-title"><span class="pardes-letter">ד</span>רש</div>
                    <div class="pardes-section-content">
                        ${insight.interpretations.derash.split('\n').map(p => `<p>${p}</p>`).join('')}
                    </div>
                </div>
            `;
        }
        if (insight.interpretations.sod) {
            html += `
                <div class="pardes-section-block">
                    <div class="pardes-section-title"><span class="pardes-letter">ס</span>וד</div>
                    <div class="pardes-section-content">
                        ${insight.interpretations.sod.split('\n').map(p => `<p>${p}</p>`).join('')}
                    </div>
                </div>
            `;
        }
    }

    // Add general insights if they exist
    if (insight.generalInsights) {
        html += `
            <div class="pardes-section-block general-insight-block">
                <div class="pardes-section-title">פשט דרש ורמז</div>
                <div class="pardes-section-content">
                    ${insight.generalInsights.split('\n').map(p => `<p>${p}</p>`).join('')}
                </div>
            </div>
        `;
    }

    if (html) {
        genSection.style.display = 'block';
        txtBox.innerHTML = html;
    } else {
        genSection.style.display = 'none';
        txtBox.innerHTML = '';
    }

    // Add Toda Hashem section if it exists
    const todaSection = document.getElementById('reader-toda-section');
    const todaTxtBox = document.getElementById('reader-toda-text');
    if (todaSection && todaTxtBox) {
        if (insight.todaHashem && Array.isArray(insight.todaHashem) && insight.todaHashem.length > 0) {
            todaSection.style.display = 'block';
            todaTxtBox.innerHTML = insight.todaHashem.map(subItem => `
                <div class="pardes-section-block toda-hashem-block" style="border-right-color: var(--accent-gold); margin-bottom: 1rem;">
                    <div class="pardes-section-title">${subItem.title}</div>
                    <div class="pardes-section-content">
                        ${subItem.content.split('\n').map(p => `<p>${p}</p>`).join('')}
                    </div>
                </div>
            `).join('');
        } else if (insight.todaHashem && typeof insight.todaHashem === 'string' && insight.todaHashem.length > 0) {
            todaSection.style.display = 'block';
            todaTxtBox.innerHTML = `
                <div class="pardes-section-block toda-hashem-block" style="border-right-color: var(--accent-gold);">
                    <div class="pardes-section-title">תודה ה'</div>
                    <div class="pardes-section-content">
                        ${insight.todaHashem.split('\n').map(p => `<p>${p}</p>`).join('')}
                    </div>
                </div>
            `;
        } else {
            todaSection.style.display = 'none';
            todaTxtBox.innerHTML = '';
        }
    }
}

function applyReaderFontSize() {
    const elements = [
        document.getElementById('reader-verse-text'),
        document.getElementById('reader-general-text'),
        document.getElementById('reader-toda-text')
    ];
    elements.forEach(el => {
        if (el) {
            el.style.fontSize = `${State.fontSize}px`;
            // Verses should be slightly larger
            if (el.id === 'reader-verse-text') {
                el.style.fontSize = `${State.fontSize + 4}px`;
            }
        }
    });
}

function initFontSizeControls() {
    document.getElementById('font-increase').addEventListener('click', () => {
        if (State.fontSize < 32) {
            State.fontSize += 2;
            applyReaderFontSize();
        }
    });

    document.getElementById('font-decrease').addEventListener('click', () => {
        if (State.fontSize > 12) {
            State.fontSize -= 2;
            applyReaderFontSize();
        }
    });
}

function updateReaderButtons() {
    const id = State.selectedInsightId;
    const upvotesCount = State.upvotes[id] || 0;
    document.getElementById('reader-upvotes-count').innerText = upvotesCount;

    const bookmarkBtn = document.getElementById('reader-bookmark-btn');
    if (State.bookmarks.includes(id)) {
        bookmarkBtn.innerHTML = '<i class="fa-solid fa-bookmark"></i> שמור בספרייה';
        bookmarkBtn.style.color = 'var(--accent-gold)';
        bookmarkBtn.style.borderColor = 'var(--accent-gold)';
    } else {
        bookmarkBtn.innerHTML = '<i class="fa-regular fa-bookmark"></i> שמור בספרייה שלי';
        bookmarkBtn.style.color = 'var(--text-primary)';
        bookmarkBtn.style.borderColor = 'var(--border-color)';
    }
}

// Wire Bookmark & Upvote Events
function initReaderActions() {
    const upvoteBtn = document.getElementById('reader-upvote-btn');
    upvoteBtn.addEventListener('click', () => {
        const id = State.selectedInsightId;
        if (!State.upvotes[id]) State.upvotes[id] = 0;
        
        State.upvotes[id]++;
        saveLocalStorage('torah_upvotes', State.upvotes);
        updateReaderButtons();
        
        // Success animation effect (sparkles)
        upvoteBtn.style.transform = 'scale(1.1)';
        setTimeout(() => upvoteBtn.style.transform = 'scale(1)', 200);
    });

    const bookmarkBtn = document.getElementById('reader-bookmark-btn');
    bookmarkBtn.addEventListener('click', () => {
        const id = State.selectedInsightId;
        const idx = State.bookmarks.indexOf(id);
        
        if (idx === -1) {
            State.bookmarks.push(id);
        } else {
            State.bookmarks.splice(idx, 1);
        }
        
        saveLocalStorage('torah_bookmarks', State.bookmarks);
        updateReaderButtons();
    });

    // Add Comment
    document.getElementById('submit-comment').addEventListener('click', () => {
        const id = State.selectedInsightId;
        const nameInput = document.getElementById('comment-name');
        const textInput = document.getElementById('comment-text');

        const name = nameInput.value.trim() || "לומד תורה";
        const text = textInput.value.trim();

        if (!text) return;

        if (!State.comments[id]) State.comments[id] = [];
        
        const timestamp = new Date().toLocaleDateString('he-IL');
        State.comments[id].push({ name, text, date: timestamp });
        
        saveLocalStorage('torah_comments', State.comments);
        
        textInput.value = "";
        renderComments();
    });
}

function renderComments() {
    const id = State.selectedInsightId;
    const feed = document.getElementById('comments-feed');
    feed.innerHTML = "";

    const list = State.comments[id] || [];
    if (list.length === 0) {
        feed.innerHTML = `<div style="font-style: italic; font-size: 0.85rem; color: var(--text-muted); text-align: center; margin-top: 1rem;">אין עדיין הערות לחידוש זה. היה הראשון להאיר!</div>`;
        return;
    }

    list.forEach(c => {
        const bubble = document.createElement('div');
        bubble.className = 'comment-bubble';
        bubble.innerHTML = `
            <div class="comment-bubble-header">
                <span>${c.name}</span>
                <span>${c.date}</span>
            </div>
            <div class="comment-bubble-text">${c.text}</div>
        `;
        feed.appendChild(bubble);
    });
    
    // Auto scroll comment feed to bottom
    feed.scrollTop = feed.scrollHeight;
}

// --- View 3: Scribe Desk (Editor) ---
function initScribeDesk() {
    const previewBtn = document.getElementById('preview-btn');
    const publishBtn = document.getElementById('publish-btn');
    const previewPanel = document.getElementById('preview-panel');
    const verseInput = document.getElementById('edit-verse');
    const vocalizedSpan = document.getElementById('editor-verse-vocalized');

    // Auto-fetch Tanakh verse with Nikud on blur
    verseInput.addEventListener('blur', () => {
        const val = verseInput.value.trim();
        if (!val) {
            vocalizedSpan.innerText = "";
            return;
        }
        
        vocalizedSpan.innerText = "טוען פסוק מנוקד מהאינטרנט...";
        const autoBox = document.getElementById('scribe-auto-analysis-box');
        if (autoBox) autoBox.style.display = 'none';
        
        fetchTanakhVerse(val).then(vocalized => {
            if (vocalized) {
                vocalizedSpan.innerHTML = vocalized;
                // Save it in the dataset for later use
                verseInput.dataset.vocalized = vocalized;
                
                // Run auto analysis on the fetched text
                runAutoAnalysis(vocalized, 'scribe-auto-analysis-box');
            } else {
                vocalizedSpan.innerText = "לא נמצא פסוק תואם. הקלד למשל: דברים ג, כג";
                delete verseInput.dataset.vocalized;
            }
        }).catch(err => {
            vocalizedSpan.innerText = "שגיאה בחיבור לשרת Sefaria API.";
            delete verseInput.dataset.vocalized;
        });
    });

    previewBtn.addEventListener('click', () => {
        const title = document.getElementById('edit-title').value.trim() || "חידוש תורה חדש";
        const category = document.getElementById('edit-category').value;
        const verse = document.getElementById('edit-verse').value.trim() || "דברים";
        const vocalized = verseInput.dataset.vocalized || "";
        const author = document.getElementById('edit-author').value.trim() || "פלוני אלמוני";
        const content = document.getElementById('edit-content').value.trim() || "הסופר טרם הזין תוכן לחידוש זה...";

        document.getElementById('preview-book-title').innerText = title;
        document.getElementById('preview-book-category').innerText = category;
        document.getElementById('preview-book-author').innerText = author;
        
        const previewVerseText = vocalized ? `${vocalized} (${verse})` : verse;
        document.getElementById('preview-book-content').innerHTML = `
            <div style="font-weight: bold; border-bottom: 1px dashed var(--border-gold); padding-bottom: 0.5rem; margin-bottom: 1rem; text-align: center; font-size: 1.35rem;">
                ${previewVerseText}
            </div>
            <div style="white-space: pre-wrap;">${content}</div>
        `;

        previewPanel.classList.add('active');
    });

    publishBtn.addEventListener('click', () => {
        const title = document.getElementById('edit-title').value.trim();
        const category = document.getElementById('edit-category').value;
        const verse = document.getElementById('edit-verse').value.trim();
        const vocalized = verseInput.dataset.vocalized || verse;
        const author = document.getElementById('edit-author').value.trim() || "מחבר אורח";
        const content = document.getElementById('edit-content').value.trim();

        if (!title || !content || !verse) {
            alert("אנא מלא את שדות הכותרת, הפסוק ותוכן החידוש לפני הפרסום!");
            return;
        }

        if (State.userRole === 'admin') {
            const newId = `user_${Date.now()}`;
            const newInsight = {
                id: newId,
                verseNum: "",
                verseText: vocalized,
                category: category,
                author: author,
                parasha: verse, // Save reference in parasha
                interpretations: {
                    peshat: content,
                    remez: "",
                    derash: "",
                    sod: ""
                },
                gematria: null,
                generalInsights: ""
            };

            // Add to state and save
            State.userInsights.unshift(newInsight);
            State.insights.unshift(newInsight);
            saveLocalStorage('torah_user_insights', State.userInsights);

            alert("החידוש פורסם בהצלחה בהיכל החידושים!");
        } else {
            // Regular user submits pending request
            const newRequest = {
                id: `req_${Date.now()}`,
                title: title,
                category: category,
                verse: verse,
                verseText: vocalized,
                author: author,
                content: content,
                date: new Date().toLocaleDateString('he-IL'),
                status: 'pending' // pending, approved, rejected
            };
            
            State.pendingRequests.unshift(newRequest);
            saveLocalStorage('torah_pending_requests', State.pendingRequests);
            
            alert("הצעת החידוש נשלחה בהצלחה לאישור מנהל המערכת!");
        }
        
        // Reset fields
        document.getElementById('edit-title').value = "";
        document.getElementById('edit-verse').value = "";
        document.getElementById('edit-content').value = "";
        vocalizedSpan.innerText = "";
        delete verseInput.dataset.vocalized;
        previewPanel.classList.remove('active');

        // Go to feed
        renderInsightsGrid();
        switchView('study-hall-view');
        
        // Highlight active navbar tab
        document.querySelectorAll('.nav-link').forEach(link => {
            if (link.getAttribute('data-target') === 'study-hall-view') {
                link.classList.add('active');
            } else {
                link.classList.remove('active');
            }
        });
    });
}

// --- View 4: Gematria Calculator ---
let gematriaSyncTimeout = null;
function saveGematriaQueryToServer(val) {
    clearTimeout(gematriaSyncTimeout);
    gematriaSyncTimeout = setTimeout(() => {
        saveLocalStorage('torah_gematria_query', val);
    }, 500);
}

function initGematriaCalculator() {
    const calcInput = document.getElementById('calc-input');
    const resultBox = document.getElementById('calc-result-box');
    const resultNum = document.getElementById('calc-result-num');
    const resultHeb = document.getElementById('calc-result-heb');
    const matchesSection = document.getElementById('calc-matches-section');
    const matchesGrid = document.getElementById('calc-matches-grid');
    const wordsAnalysis = document.getElementById('gematria-words-analysis');
    const wordsList = document.getElementById('gematria-words-list');

    // Close button for word detail
    const detailClose = document.getElementById('calc-word-detail-close');
    if (detailClose) {
        detailClose.addEventListener('click', () => {
            const detailSection = document.getElementById('calc-word-detail-section');
            if (detailSection) detailSection.style.display = 'none';
        });
    }

    calcInput.addEventListener('input', () => {
        const val = calcInput.value.trim();
        saveGematriaQueryToServer(val);

        // Sync shared verse
        State.sharedVerse = val;
        localStorage.setItem('torah_shared_verse', val);

        if (!val) {
            resultBox.style.display = 'none';
            matchesSection.style.display = 'none';
            wordsAnalysis.style.display = 'none';
            const detailSection = document.getElementById('calc-word-detail-section');
            if (detailSection) detailSection.style.display = 'none';
            return;
        }

        // Add to history after typing stops
        clearTimeout(calcInput._historyTimeout);
        calcInput._historyTimeout = setTimeout(() => {
            addToHistory('gematria', val);
        }, 1000);

        const score = calculateGematria(val);
        if (score === 0) {
            resultBox.style.display = 'none';
            matchesSection.style.display = 'none';
            wordsAnalysis.style.display = 'none';
            return;
        }

        // Show result
        resultBox.style.display = 'flex';
        resultNum.innerText = score;
        resultHeb.innerText = `בגימטריה: ${numberToHebrew(score)}`;

        // Word-by-word Gematria analysis
        const cleanText = stripNikud(val).replace(/[^א-ת\s]/g, "").replace(/\s+/g, " ").trim();
        if (cleanText) {
            wordsAnalysis.style.display = 'block';
            wordsList.innerHTML = "";
            const words = cleanText.split(' ');
            words.forEach(word => {
                if (!word) return;
                const scoreWord = calculateGematria(word);
                // Count how many verses in Tanakh have this exact Gematria score
                const matchCount = State.tanakhVerses.filter(v => v.gematria === scoreWord).length;

                // Check if word's gematria digits are a subset of the total score's digits
                const totalDigits = new Set(String(score).split(''));
                const wordDigits = String(scoreWord).split('');
                const isDigitSubset = scoreWord > 0 && wordDigits.every(d => totalDigits.has(d));

                const span = document.createElement('span');
                span.style.cursor = 'pointer';
                span.style.padding = '0.3rem 0.6rem';
                span.style.border = '1px solid var(--border-gold)';
                span.style.borderRadius = 'var(--border-radius-sm)';
                span.style.transition = 'all 0.2s';
                span.style.fontSize = '1.05rem';
                span.style.position = 'relative';

                if (isDigitSubset) {
                    span.style.background = 'rgba(var(--accent-gold-rgb), 0.18)';
                    span.style.borderColor = 'var(--accent-gold)';
                    span.style.boxShadow = '0 0 6px rgba(var(--accent-gold-rgb), 0.35)';
                    span.title = `ספרות ${scoreWord} כלולות בספרות ${score}`;
                } else {
                    span.style.background = 'var(--bg-secondary)';
                }

                const highlightBadge = isDigitSubset
                    ? ` <span style="font-size:0.75rem; background: var(--accent-gold); color: var(--on-accent); border-radius: 4px; padding: 0.05rem 0.3rem; font-weight: bold; vertical-align: middle;">✦</span>`
                    : '';
                span.innerHTML = `${word} = ${scoreWord}${highlightBadge} <span style="color: var(--accent-gold); font-weight: bold;">(${matchCount})</span>`;

                span.addEventListener('mouseenter', () => {
                    span.style.background = 'rgba(var(--accent-gold-rgb), 0.2)';
                    span.style.borderColor = 'var(--accent-gold)';
                });
                span.addEventListener('mouseleave', () => {
                    span.style.background = isDigitSubset ? 'rgba(var(--accent-gold-rgb), 0.18)' : 'var(--bg-secondary)';
                    span.style.borderColor = isDigitSubset ? 'var(--accent-gold)' : 'var(--border-gold)';
                });

                span.addEventListener('click', () => {
                    const detailSection = document.getElementById('calc-word-detail-section');
                    const detailWord = document.getElementById('calc-word-detail-word');
                    const detailScore = document.getElementById('calc-word-detail-score');
                    const detailHeb = document.getElementById('calc-word-detail-heb');
                    const detailGrid = document.getElementById('calc-word-detail-grid');
                    
                    if (detailSection && detailWord && detailScore && detailHeb && detailGrid) {
                        detailWord.innerText = word;
                        detailScore.innerText = scoreWord;
                        detailHeb.innerText = `בגימטריה: ${numberToHebrew(scoreWord)}`;
                        
                        // Find matches in Tanakh
                        const matches = State.tanakhVerses.filter(v => v.gematria === scoreWord);
                        detailGrid.innerHTML = "";
                        
                        if (matches.length > 0) {
                            const topBar = document.createElement('div');
                            topBar.style.cssText = 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem; padding-bottom: 0.4rem; border-bottom: 1px solid var(--border-color); flex-wrap: wrap; gap: 0.5rem;';

                            const limit = 50;
                            const note = document.createElement('div');
                            note.style.color = 'var(--accent-gold)';
                            note.style.fontWeight = 'bold';
                            note.style.fontSize = '1.05rem';
                            note.innerText = matches.length > limit ? `נמצאו ${matches.length} פסוקים בגימטריה זו (מציג ${limit}):` : `נמצאו ${matches.length} פסוקים:`;
                            topBar.appendChild(note);

                            const copyBtn = document.createElement('button');
                            copyBtn.type = 'button';
                            copyBtn.className = 'category-tab';
                            copyBtn.style.cssText = 'padding: 0.25rem 0.65rem; font-size: 0.82rem; display: inline-flex; align-items: center; gap: 0.35rem; color: var(--accent-gold); border-color: var(--border-gold); cursor: pointer;';
                            copyBtn.innerHTML = '<i class="fa-solid fa-copy"></i> העתק פסוקים';
                            copyBtn.addEventListener('click', (e) => {
                                e.stopPropagation();
                                const plainLines = matches.map(m => `${m.originalText} ${formatVerseSource(m)}`);
                                window.copyPlainText(plainLines.join('\n'), copyBtn);
                            });
                            topBar.appendChild(copyBtn);
                            detailGrid.appendChild(topBar);

                            const displayMatches = matches.slice(0, limit);
                            
                            displayMatches.forEach(match => {
                                const insightMatch = findInsightByCoordinate(match.bookHeb, match.chapter, match.verse);
                                const item = document.createElement('div');
                                item.className = 'gematria-repetition-item';
                                item.style.cursor = 'pointer';
                                item.style.padding = '0.5rem 0';
                                item.style.borderBottom = '1px solid var(--border-color)';
                                item.style.transition = 'color 0.2s';
                                
                                item.addEventListener('mouseenter', () => { item.style.color = 'var(--accent-gold)'; });
                                item.addEventListener('mouseleave', () => { item.style.color = ''; });
                                
                                if (insightMatch) {
                                    item.addEventListener('click', () => {
                                        openInsightReader(insightMatch.id);
                                        switchView('insight-reader-view');
                                    });
                                } else {
                                    item.addEventListener('click', () => {
                                        document.getElementById('edit-verse').value = `${match.bookHeb} ${match.chapter}, ${match.verse}`;
                                        document.getElementById('edit-verse').dispatchEvent(new Event('blur'));
                                        switchView('scribe-desk-view');
                                        document.querySelectorAll('.nav-link').forEach(link => {
                                            if (link.getAttribute('data-target') === 'scribe-desk-view') {
                                                link.classList.add('active');
                                            } else {
                                                link.classList.remove('active');
                                            }
                                        });
                                    });
                                }
                                const sourceLabel = formatVerseSource(match);
                                item.innerHTML = `${match.originalText}<span style="color: var(--accent-gold); font-size: 1.0rem; font-family: var(--font-sans); margin-right: 0.25rem;">${sourceLabel}</span>`;
                                detailGrid.appendChild(item);
                            });
                        } else {
                            detailGrid.innerHTML = `
                                <div class="empty-state" style="padding: 2rem 0;">
                                    <p>לא נמצאו פסוקים במאגר בעלי גימטריה זהה ל-${scoreWord}.</p>
                                </div>
                            `;
                        }
                        
                        detailSection.style.display = 'block';
                        detailSection.scrollIntoView({ behavior: 'smooth' });
                    }
                });

                wordsList.appendChild(span);
            });
        } else {
            wordsAnalysis.style.display = 'none';
        }

        // Scan the entire Tanakh for matches
        const matches = State.tanakhVerses.filter(v => v.gematria === score);

        // Render matches
        matchesGrid.innerHTML = "";
        if (matches.length > 0) {
            matchesSection.style.display = 'block';
            
            const topBar = document.createElement('div');
            topBar.style.cssText = 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem; padding-bottom: 0.4rem; border-bottom: 1px solid var(--border-color); flex-wrap: wrap; gap: 0.5rem;';

            const limit = 50;
            const note = document.createElement('div');
            note.style.color = 'var(--accent-gold)';
            note.style.fontWeight = 'bold';
            note.style.fontSize = '1.05rem';
            note.innerText = matches.length > limit ? `נמצאו ${matches.length} פסוקים בגימטריה זו (מציג ${limit}):` : `נמצאו ${matches.length} פסוקים:`;
            topBar.appendChild(note);

            const copyBtn = document.createElement('button');
            copyBtn.type = 'button';
            copyBtn.className = 'category-tab';
            copyBtn.style.cssText = 'padding: 0.25rem 0.65rem; font-size: 0.82rem; display: inline-flex; align-items: center; gap: 0.35rem; color: var(--accent-gold); border-color: var(--border-gold); cursor: pointer;';
            copyBtn.innerHTML = '<i class="fa-solid fa-copy"></i> העתק פסוקים';
            copyBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const plainLines = matches.map(m => `${m.originalText} ${formatVerseSource(m)}`);
                window.copyPlainText(plainLines.join('\n'), copyBtn);
            });
            topBar.appendChild(copyBtn);
            matchesGrid.appendChild(topBar);

            const displayMatches = matches.slice(0, limit);

            displayMatches.forEach(match => {
                const insightMatch = findInsightByCoordinate(match.bookHeb, match.chapter, match.verse);
                
                const item = document.createElement('div');
                item.className = 'gematria-repetition-item';
                item.style.cursor = 'pointer';
                item.style.padding = '0.5rem 0';
                item.style.borderBottom = '1px solid var(--border-color)';
                item.style.transition = 'color 0.2s';
                
                item.addEventListener('mouseenter', () => { item.style.color = 'var(--accent-gold)'; });
                item.addEventListener('mouseleave', () => { item.style.color = ''; });
                
                if (insightMatch) {
                    item.addEventListener('click', () => {
                        openInsightReader(insightMatch.id);
                        switchView('insight-reader-view');
                    });
                } else {
                    item.addEventListener('click', () => {
                        document.getElementById('edit-verse').value = `${match.bookHeb} ${match.chapter}, ${match.verse}`;
                        document.getElementById('edit-verse').dispatchEvent(new Event('blur'));
                        switchView('scribe-desk-view');
                        
                        document.querySelectorAll('.nav-link').forEach(link => {
                            if (link.getAttribute('data-target') === 'scribe-desk-view') {
                                link.classList.add('active');
                            } else {
                                link.classList.remove('active');
                            }
                        });
                    });
                }
                
                const sourceLabel = formatVerseSource(match);
                item.innerHTML = `${match.originalText}<span style="color: var(--accent-gold); font-size: 1rem; font-family: var(--font-sans); margin-right: 0.25rem;">${sourceLabel}</span>`;
                matchesGrid.appendChild(item);
            });
        } else {
            matchesGrid.innerHTML = `
                <div class="empty-state" style="padding: 2rem 0;">
                    <p>לא נמצאו פסוקים במאגר בעלי גימטריה זהה ל-${score}.</p>
                </div>
            `;
            matchesSection.style.display = 'block';
        }
    });
}

// --- Helper: Strip Nikud (Vocalisation) and Cantillation Marks ---
function stripNikud(text) {
    if (!text) return "";
    return text.replace(/[\u0591-\u05C7]/g, "");
}

// --- View 5: Word Repetition (Concordance) ---
function initWordRepetitionCalculator() {
    const searchInput = document.getElementById('word-search-input');
    const matchesSection = document.getElementById('word-matches-section');
    const matchesGrid = document.getElementById('word-matches-grid');
    const matchesCount = document.getElementById('word-matches-count');

    const verseInput = document.getElementById('verse-analysis-input');
    const analysisResults = document.getElementById('verse-analysis-results');
    const wordsList = document.getElementById('words-analysis-list');
    const pairsList = document.getElementById('pairs-analysis-list');

    if (!searchInput) return;

    searchInput.addEventListener('input', () => {
        const query = stripNikud(searchInput.value.trim());
        if (!query) {
            matchesSection.style.display = 'none';
            return;
        }

        const cleanQuery = query.replace(/[^א-ת\s]/g, "");
        if (!cleanQuery) {
            matchesSection.style.display = 'none';
            return;
        }

        // Search the entire Tanakh for exact word matches (preventing sub-word matches like matching חמישה for משה)
        const exactWordRegex = new RegExp('(^|[^א-ת])' + cleanQuery + '($|[^א-ת])');
        const matches = State.tanakhVerses.filter(v => exactWordRegex.test(v.cleanText));

        // Update count & query text display
        matchesCount.innerText = matches.length;
        const qDisp = document.getElementById('word-search-query-display');
        if (qDisp) qDisp.textContent = searchInput.value.trim();
        matchesSection.style.display = 'block';

        matchesGrid.innerHTML = "";

        // Store matches for frequency filter
        searchInput._lastMatches = matches;

        // Render matches
        matchesGrid.innerHTML = "";

        const limit = 50;
        const displayMatches = matches.slice(0, limit);

        if (matches.length > 0) {
            const topBar = document.createElement('div');
            topBar.style.cssText = 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem; padding-bottom: 0.4rem; border-bottom: 1px solid var(--border-color); flex-wrap: wrap; gap: 0.5rem;';

            const note = document.createElement('div');
            note.style.color = 'var(--accent-gold)';
            note.style.fontWeight = 'bold';
            note.style.fontSize = '1.05rem';
            note.innerText = matches.length > limit ? `נמצאו ${matches.length} תוצאות (מציג ${limit}):` : `נמצאו ${matches.length} תוצאות:`;
            topBar.appendChild(note);

            const copyBtn = document.createElement('button');
            copyBtn.type = 'button';
            copyBtn.className = 'category-tab';
            copyBtn.style.cssText = 'padding: 0.25rem 0.65rem; font-size: 0.82rem; display: inline-flex; align-items: center; gap: 0.35rem; color: var(--accent-gold); border-color: var(--border-gold); cursor: pointer;';
            copyBtn.innerHTML = '<i class="fa-solid fa-copy"></i> העתק פסוקים';
            copyBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const plainLines = matches.map(m => `${m.originalText} ${formatVerseSource(m)}`);
                window.copyPlainText(plainLines.join('\n'), copyBtn);
            });
            topBar.appendChild(copyBtn);
            matchesGrid.appendChild(topBar);
        }

        if (displayMatches.length > 0) {
            displayMatches.forEach(match => {
                const insightMatch = findInsightByCoordinate(match.bookHeb, match.chapter, match.verse);
                
                const item = document.createElement('div');
                item.className = 'word-repetition-item';
                item.style.cursor = 'pointer';
                item.style.padding = '0.5rem 0';
                item.style.borderBottom = '1px solid var(--border-color)';
                item.style.transition = 'color 0.2s';
                
                item.addEventListener('mouseenter', () => { item.style.color = 'var(--accent-gold)'; });
                item.addEventListener('mouseleave', () => { item.style.color = ''; });
                
                if (insightMatch) {
                    item.addEventListener('click', () => {
                        openInsightReader(insightMatch.id);
                        switchView('insight-reader-view');
                    });
                } else {
                    item.addEventListener('click', () => {
                        document.getElementById('edit-verse').value = `${match.bookHeb} ${match.chapter}, ${match.verse}`;
                        document.getElementById('edit-verse').dispatchEvent(new Event('blur'));
                        switchView('scribe-desk-view');
                        
                        document.querySelectorAll('.nav-link').forEach(link => {
                            if (link.getAttribute('data-target') === 'scribe-desk-view') {
                                link.classList.add('active');
                            } else {
                                link.classList.remove('active');
                            }
                        });
                    });
                }
                
                const sourceLabel = formatVerseSource(match);
                item.innerHTML = `${match.originalText}<span style="color: var(--accent-gold); font-size: 1rem; font-family: var(--font-sans); margin-right: 0.25rem;">${sourceLabel}</span>`;
                matchesGrid.appendChild(item);
            });
        } else {
            matchesGrid.innerHTML = `
                <div class="empty-state" style="padding: 2rem 0;">
                    <p>לא נמצאו פסוקים.</p>
                </div>
            `;
        }
    });

    if (verseInput) {
        verseInput.addEventListener('input', () => {
            const val = verseInput.value.trim();
            
            // Sync shared verse
            State.sharedVerse = val;
            localStorage.setItem('torah_shared_verse', val);

            if (!val) {
                analysisResults.style.display = 'none';
                return;
            }

            // Add to history after typing stops
            clearTimeout(verseInput._historyTimeout);
            verseInput._historyTimeout = setTimeout(() => {
                addToHistory('wordRep', val);
            }, 1000);

            // Clean text: strip nikud and punctuation, keep letters and spaces
            const cleanText = stripNikud(val).replace(/[^א-ת\s]/g, "").replace(/\s+/g, " ").trim();
            if (!cleanText) {
                analysisResults.style.display = 'none';
                return;
            }

            const words = cleanText.split(' ');
            
            // Get elements for triplets and quads
            const tripletsList = document.getElementById('triplets-analysis-list');
            const quadsList = document.getElementById('quads-analysis-list');

            // 1. Word analysis
            wordsList.innerHTML = "";
            words.forEach(word => {
                if (!word) return;
                // Exact word match check
                const regex = new RegExp('(^|[^א-ת])' + word + '($|[^א-ת])');
                const count = State.tanakhVerses.filter(v => regex.test(v.cleanText)).length;

                const span = document.createElement('span');
                span.style.cursor = 'pointer';
                span.style.padding = '0.3rem 0.6rem';
                span.style.borderRadius = 'var(--border-radius-sm)';
                span.style.transition = 'all 0.2s';
                span.style.fontSize = '1.05rem';
                
                // Highlight bold if count is between 2 and 6 inclusive
                if (count >= 2 && count <= 6) {
                    span.style.background = '#ffe3e3';
                    span.style.border = '2px solid #ff8787';
                    span.style.fontWeight = '900';
                    span.style.color = '#c92a2a';
                } else {
                    span.style.background = 'var(--bg-secondary)';
                    span.style.border = '1px solid var(--border-gold)';
                }
                
                span.innerHTML = `${word} <span style="font-weight: bold;">(${count})</span>`;
                
                span.addEventListener('mouseenter', () => {
                    if (count >= 2 && count <= 6) {
                        span.style.background = '#ffc9c9';
                    } else {
                        span.style.background = 'rgba(var(--accent-gold-rgb), 0.1)';
                        span.style.borderColor = 'var(--accent-gold)';
                    }
                });
                span.addEventListener('mouseleave', () => {
                    if (count >= 2 && count <= 6) {
                        span.style.background = '#ffe3e3';
                    } else {
                        span.style.background = 'var(--bg-secondary)';
                        span.style.borderColor = 'var(--border-gold)';
                    }
                });
                
                span.addEventListener('click', () => {
                    searchInput.value = word;
                    searchInput.dispatchEvent(new Event('input'));
                    searchInput.scrollIntoView({ behavior: 'smooth' });
                    searchInput.focus();
                });

                wordsList.appendChild(span);
            });

            // 2. Pairs analysis
            pairsList.innerHTML = "";
            const pairs = [];
            for (let i = 0; i < words.length - 1; i++) {
                if (words[i] && words[i+1]) {
                    pairs.push(words[i] + " " + words[i+1]);
                }
            }

            if (pairs.length === 0) {
                pairsList.innerHTML = `<span style="color: var(--text-muted); font-size: 0.95rem;">אין מספיק מילים ליצירת צמדים.</span>`;
            } else {
                pairs.forEach(pair => {
                    const regex = new RegExp('(^|[^א-ת])' + pair + '($|[^א-ת])');
                    const count = State.tanakhVerses.filter(v => regex.test(v.cleanText)).length;

                    const span = document.createElement('span');
                    span.style.cursor = 'pointer';
                    span.style.padding = '0.3rem 0.6rem';
                    span.style.borderRadius = 'var(--border-radius-sm)';
                    span.style.transition = 'all 0.2s';
                    span.style.fontSize = '1.05rem';
                    
                    // Highlight bold if count is between 2 and 6 inclusive
                    if (count >= 2 && count <= 6) {
                        span.style.background = '#ffe3e3';
                        span.style.border = '2px solid #ff8787';
                        span.style.fontWeight = '900';
                        span.style.color = '#c92a2a';
                    } else {
                        span.style.background = 'var(--bg-secondary)';
                        span.style.border = '1px solid var(--border-gold)';
                    }
                    
                    span.innerHTML = `${pair} <span style="font-weight: bold;">(${count})</span>`;
                    
                    span.addEventListener('mouseenter', () => {
                        if (count >= 2 && count <= 6) {
                            span.style.background = '#ffc9c9';
                        } else {
                            span.style.background = 'rgba(var(--accent-gold-rgb), 0.1)';
                            span.style.borderColor = 'var(--accent-gold)';
                        }
                    });
                    span.addEventListener('mouseleave', () => {
                        if (count >= 2 && count <= 6) {
                            span.style.background = '#ffe3e3';
                        } else {
                            span.style.background = 'var(--bg-secondary)';
                            span.style.borderColor = 'var(--border-gold)';
                        }
                    });
                    
                    span.addEventListener('click', () => {
                        searchInput.value = pair;
                        searchInput.dispatchEvent(new Event('input'));
                        searchInput.scrollIntoView({ behavior: 'smooth' });
                        searchInput.focus();
                    });

                    pairsList.appendChild(span);
                });
            }

            // 3. Triplets analysis
            if (tripletsList) {
                tripletsList.innerHTML = "";
                const triplets = [];
                for (let i = 0; i < words.length - 2; i++) {
                    if (words[i] && words[i+1] && words[i+2]) {
                        triplets.push(words[i] + " " + words[i+1] + " " + words[i+2]);
                    }
                }

                if (triplets.length === 0) {
                    tripletsList.innerHTML = `<span style="color: var(--text-muted); font-size: 0.95rem;">אין מספיק מילים ליצירת שלשות.</span>`;
                } else {
                    triplets.forEach(triplet => {
                        const regex = new RegExp('(^|[^א-ת])' + triplet + '($|[^א-ת])');
                        const count = State.tanakhVerses.filter(v => regex.test(v.cleanText)).length;

                        const span = document.createElement('span');
                        span.style.cursor = 'pointer';
                        span.style.padding = '0.3rem 0.6rem';
                        span.style.borderRadius = 'var(--border-radius-sm)';
                        span.style.transition = 'all 0.2s';
                        span.style.fontSize = '1.05rem';
                        
                        // Highlight bold if count is between 2 and 6 inclusive
                        if (count >= 2 && count <= 6) {
                            span.style.background = '#ffe3e3';
                            span.style.border = '2px solid #ff8787';
                            span.style.fontWeight = '900';
                            span.style.color = '#c92a2a';
                        } else {
                            span.style.background = 'var(--bg-secondary)';
                            span.style.border = '1px solid var(--border-gold)';
                        }
                        
                        span.innerHTML = `${triplet} <span style="font-weight: bold;">(${count})</span>`;
                        
                        span.addEventListener('mouseenter', () => {
                            if (count >= 2 && count <= 6) {
                                span.style.background = '#ffc9c9';
                            } else {
                                span.style.background = 'rgba(var(--accent-gold-rgb), 0.1)';
                                span.style.borderColor = 'var(--accent-gold)';
                            }
                        });
                        span.addEventListener('mouseleave', () => {
                            if (count >= 2 && count <= 6) {
                                span.style.background = '#ffe3e3';
                            } else {
                                span.style.background = 'var(--bg-secondary)';
                                span.style.borderColor = 'var(--border-gold)';
                            }
                        });
                        
                        span.addEventListener('click', () => {
                            searchInput.value = triplet;
                            searchInput.dispatchEvent(new Event('input'));
                            searchInput.scrollIntoView({ behavior: 'smooth' });
                            searchInput.focus();
                        });

                        tripletsList.appendChild(span);
                    });
                }
            }

            // 4. Quads analysis
            if (quadsList) {
                quadsList.innerHTML = "";
                const quads = [];
                for (let i = 0; i < words.length - 3; i++) {
                    if (words[i] && words[i+1] && words[i+2] && words[i+3]) {
                        quads.push(words[i] + " " + words[i+1] + " " + words[i+2] + " " + words[i+3]);
                    }
                }

                if (quads.length === 0) {
                    quadsList.innerHTML = `<span style="color: var(--text-muted); font-size: 0.95rem;">אין מספיק מילים ליצירת רביעיות.</span>`;
                } else {
                    quads.forEach(quad => {
                        const regex = new RegExp('(^|[^א-ת])' + quad + '($|[^א-ת])');
                        const count = State.tanakhVerses.filter(v => regex.test(v.cleanText)).length;

                        const span = document.createElement('span');
                        span.style.cursor = 'pointer';
                        span.style.padding = '0.3rem 0.6rem';
                        span.style.borderRadius = 'var(--border-radius-sm)';
                        span.style.transition = 'all 0.2s';
                        span.style.fontSize = '1.05rem';
                        
                        // Highlight bold if count is between 2 and 6 inclusive
                        if (count >= 2 && count <= 6) {
                            span.style.background = '#ffe3e3';
                            span.style.border = '2px solid #ff8787';
                            span.style.fontWeight = '900';
                            span.style.color = '#c92a2a';
                        } else {
                            span.style.background = 'var(--bg-secondary)';
                            span.style.border = '1px solid var(--border-gold)';
                        }
                        
                        span.innerHTML = `${quad} <span style="font-weight: bold;">(${count})</span>`;
                        
                        span.addEventListener('mouseenter', () => {
                            if (count >= 2 && count <= 6) {
                                span.style.background = '#ffc9c9';
                            } else {
                                span.style.background = 'rgba(var(--accent-gold-rgb), 0.1)';
                                span.style.borderColor = 'var(--accent-gold)';
                            }
                        });
                        span.addEventListener('mouseleave', () => {
                            if (count >= 2 && count <= 6) {
                                span.style.background = '#ffe3e3';
                            } else {
                                span.style.background = 'var(--bg-secondary)';
                                span.style.borderColor = 'var(--border-gold)';
                            }
                        });
                        
                        span.addEventListener('click', () => {
                            searchInput.value = quad;
                            searchInput.dispatchEvent(new Event('input'));
                            searchInput.scrollIntoView({ behavior: 'smooth' });
                            searchInput.focus();
                        });

                        quadsList.appendChild(span);
                    });
                }
            }

            analysisResults.style.display = 'block';
        });
    }
}


function getCommentaryCounts() {
    const countsMap = {};
    for (let key in SefariaBookMap) {
        countsMap[key] = {};
    }
    State.insights.forEach(insight => {
        let parsedRef = parseHebrewReference(insight.verseText);
        if (!parsedRef) {
            const resolvedBook = resolveBookName(insight.parasha);
            if (resolvedBook) {
                parsedRef = {
                    bookHeb: resolvedBook,
                    chapter: insight.chapter || 1
                };
            } else if (insight.verseNum) {
                parsedRef = {
                    bookHeb: "דברים",
                    chapter: insight.chapter || 3
                };
            }
        }
        
        if (parsedRef && parsedRef.bookHeb && parsedRef.chapter) {
            const bookHeb = parsedRef.bookHeb;
            const chap = parsedRef.chapter;
            if (!countsMap[bookHeb]) countsMap[bookHeb] = {};
            if (!countsMap[bookHeb][chap]) countsMap[bookHeb][chap] = 0;
            countsMap[bookHeb][chap]++;
        }
    });
    return countsMap;
}

function filterStudyHallByChapter(bookHeb, chapterNum) {
    // Reset active category tab to 'all' so that search filtering works correctly for any book type
    const categoryTabs = document.querySelectorAll('.category-tab');
    categoryTabs.forEach(t => {
        if (t.getAttribute('data-category') === 'all') {
            t.classList.add('active');
        } else {
            t.classList.remove('active');
        }
    });

    const searchInput = document.getElementById('search-input');
    if (searchInput) {
        searchInput.value = `${bookHeb} פרק ${numberToHebrew(chapterNum)}`;
        renderInsightsGrid();
    }
    switchView('study-hall-view');
    document.querySelectorAll('.nav-link').forEach(link => {
        if (link.getAttribute('data-target') === 'study-hall-view') {
            link.classList.add('active');
        } else {
            link.classList.remove('active');
        }
    });
}

function renderCommentaryIndex() {
    const torahContainer = document.getElementById('index-category-torah');
    const neviimContainer = document.getElementById('index-category-neviim');
    const ketuvimContainer = document.getElementById('index-category-ketuvim');
    
    if (!torahContainer || !neviimContainer || !ketuvimContainer) return;
    
    // Clear previous elements
    torahContainer.innerHTML = "";
    neviimContainer.innerHTML = "";
    ketuvimContainer.innerHTML = "";

    if (typeof TanakhData === 'undefined') {
        const errMsg = `
            <div class="empty-state">
                <div class="empty-state-icon"><i class="fa-solid fa-triangle-exclamation"></i></div>
                <p>לא נטען מסד הנתונים הלא מקוון של התנ"ך.</p>
            </div>
        `;
        torahContainer.innerHTML = errMsg;
        return;
    }

    const countsMap = getCommentaryCounts();

    const TanakhStructure = {
        "torah": ["Gen", "Exod", "Lev", "Num", "Deut"],
        "neviim": ["Josh", "Judg", "1Sam", "2Sam", "1Kgs", "2Kgs", "Isa", "Jer", "Ezek", "Hos", "Joel", "Amos", "Obad", "Jonah", "Mic", "Nah", "Hab", "Zeph", "Hag", "Zech", "Mal"],
        "ketuvim": ["Ps", "Prov", "Job", "Song", "Ruth", "Lam", "Eccl", "Esth", "Dan", "Ezra", "Neh", "1Chr", "2Chr"]
    };

    const RikarttToHebrewMap = {
        "Gen": { eng: "Genesis", heb: "בראשית" },
        "Exod": { eng: "Exodus", heb: "שמות" },
        "Lev": { eng: "Leviticus", heb: "ויקרא" },
        "Num": { eng: "Numbers", heb: "במדבר" },
        "Deut": { eng: "Deuteronomy", heb: "דברים" },
        "Josh": { eng: "Joshua", heb: "יהושע" },
        "Judg": { eng: "Judges", heb: "שופטים" },
        "1Sam": { eng: "I Samuel", heb: "שמואל א" },
        "2Sam": { eng: "II Samuel", heb: "שמואל ב" },
        "1Kgs": { eng: "I Kings", heb: "מלכים א" },
        "2Kgs": { eng: "II Kings", heb: "מלכים ב" },
        "Isa": { eng: "Isaiah", heb: "ישעיהו" },
        "Jer": { eng: "Jeremiah", heb: "ירמיהו" },
        "Ezek": { eng: "Ezekiel", heb: "יחזקאל" },
        "Hos": { eng: "Hosea", heb: "הושע" },
        "Joel": { eng: "Joel", heb: "יואל" },
        "Amos": { eng: "Amos", heb: "עמוס" },
        "Obad": { eng: "Obadiah", heb: "עובדיה" },
        "Jonah": { eng: "Jonah", heb: "יונה" },
        "Mic": { eng: "Micah", heb: "מיכה" },
        "Nah": { eng: "Nahum", heb: "נחום" },
        "Hab": { eng: "Habakkuk", heb: "חבקוק" },
        "Zeph": { eng: "Zephaniah", heb: "צפניה" },
        "Hag": { eng: "Haggai", heb: "חגי" },
        "Zech": { eng: "Zechariah", heb: "זכריה" },
        "Mal": { eng: "Malachi", heb: "מלאכי" },
        "Ps": { eng: "Psalms", heb: "תהילים" },
        "Prov": { eng: "Proverbs", heb: "משלי" },
        "Job": { eng: "Job", heb: "איוב" },
        "Song": { eng: "Song of Songs", heb: "שיר השירים" },
        "Ruth": { eng: "Ruth", heb: "רות" },
        "Lam": { eng: "Lamentations", heb: "איכה" },
        "Eccl": { eng: "Ecclesiastes", heb: "קהלת" },
        "Esth": { eng: "Esther", heb: "אסתר" },
        "Dan": { eng: "Daniel", heb: "דניאל" },
        "Ezra": { eng: "Ezra", heb: "עזרא" },
        "Neh": { eng: "Nehemiah", heb: "נחמיה" },
        "1Chr": { eng: "I Chronicles", heb: "דברי הימים א" },
        "2Chr": { eng: "II Chronicles", heb: "דברי הימים ב" }
    };

    // Helper to render book cards into a specific container
    function renderCategoryBooks(categoryKey, container) {
        const bookKeys = TanakhStructure[categoryKey];
        if (!bookKeys) return;
        
        bookKeys.forEach(rBook => {
            const bookInfo = RikarttToHebrewMap[rBook];
            if (!bookInfo) return;

            const bookHeb = bookInfo.heb;
            const bookData = TanakhData[rBook];
            if (!bookData) return;
            
            const numChapters = bookData.length;

            // Calculate total commentaries for this book
            let bookTotal = 0;
            const bookChaptersCounts = countsMap[bookHeb] || {};
            Object.values(bookChaptersCounts).forEach(c => bookTotal += c);

            const card = document.createElement('div');
            card.className = `index-book-card ${bookTotal === 0 ? 'zero-commentaries' : ''}`;
            
            card.innerHTML = `
                <div class="index-book-header">
                    <span class="index-book-title">${bookHeb}</span>
                    <div style="display: flex; align-items: center; gap: 0.5rem;">
                        <span class="index-book-count-badge ${bookTotal === 0 ? 'zero' : ''}">${bookTotal}</span>
                        <i class="fa-solid fa-chevron-down index-book-toggle-icon"></i>
                    </div>
                </div>
                <div class="index-book-content">
                    <div class="index-chapters-grid">
                        <!-- Chapters will be rendered here -->
                    </div>
                </div>
            `;

            // Toggle expansion
            const header = card.querySelector('.index-book-header');
            header.addEventListener('click', () => {
                card.classList.toggle('expanded');
            });

            // Render chapters
            const chapGrid = card.querySelector('.index-chapters-grid');
            for (let c = 1; c <= numChapters; c++) {
                const count = bookChaptersCounts[c] || 0;
                const btn = document.createElement('button');
                btn.className = `index-chapter-btn ${count > 0 ? 'has-commentaries' : ''}`;
                btn.title = `פרק ${numberToHebrew(c)} ${count > 0 ? `(${count} פירושים)` : '(אין פירושים)'}`;
                
                btn.innerHTML = `
                    <span class="chap-num-label">${numberToHebrew(c)}</span>
                    ${count > 0 ? `<span class="index-chapter-count">${count}</span>` : ''}
                `;

                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (count > 0) {
                        filterStudyHallByChapter(bookHeb, c);
                    } else {
                        // Pre-fill Scribe Desk for writing a new commentary on this chapter
                        document.getElementById('edit-verse').value = `${bookHeb} ${c}, 1`;
                        document.getElementById('edit-verse').dispatchEvent(new Event('blur'));
                        switchView('scribe-desk-view');
                        
                        document.querySelectorAll('.nav-link').forEach(link => {
                            if (link.getAttribute('data-target') === 'scribe-desk-view') {
                                link.classList.add('active');
                            } else {
                                link.classList.remove('active');
                            }
                        });
                    }
                });

                chapGrid.appendChild(btn);
            }

            container.appendChild(card);
        });
    }

    renderCategoryBooks("torah", torahContainer);
    renderCategoryBooks("neviim", neviimContainer);
    renderCategoryBooks("ketuvim", ketuvimContainer);
}

// --- View 6: My Library (Bookmarks, Uploads, Stats) ---
function initLibraryView() {
    // Tab switching in Library
    const tabBtns = document.querySelectorAll('.library-tab-btn');
    tabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            tabBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            State.activeLibraryTab = btn.getAttribute('data-lib');
            renderLibrary();
        });
    });

    // File Drag and Drop uploader setup
    const dropZone = document.getElementById('file-upload-zone');
    const fileInput = document.getElementById('file-input');

    dropZone.addEventListener('click', () => fileInput.click());

    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.style.borderColor = 'var(--accent-royal)';
        dropZone.style.backgroundColor = 'var(--bg-card)';
    });

    ['dragleave', 'drop'].forEach(eventName => {
        dropZone.addEventListener(eventName, () => {
            dropZone.style.borderColor = 'var(--border-gold)';
            dropZone.style.backgroundColor = 'var(--bg-secondary)';
        });
    });

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        const files = e.dataTransfer.files;
        if (files.length > 0) {
            handleFileUpload(files[0]);
        }
    });

    fileInput.addEventListener('change', () => {
        if (fileInput.files.length > 0) {
            handleFileUpload(fileInput.files[0]);
        }
    });
}

function handleFileUpload(file) {
    if (!file.name.endsWith('.txt')) {
        alert("אנא העלה קובצי טקסט (.txt) בלבד!");
        return;
    }

    const reader = new FileReader();
    reader.onload = function(e) {
        const text = e.target.result;
        try {
            const parsed = parseTorahText(text);
            const prefix = `upload_${Date.now()}`;
            
            let count = 0;
            let loaded = [];
            
            let fileChapter = null;
            const rangeMatch = (parsed.versesRange || "").match(/פרק\s+([א-ת]+|\d+)/) || (parsed.subTitle || "").match(/פרק\s+([א-ת]+|\d+)/) || (parsed.title || "").match(/פרק\s+([א-ת]+|\d+)/);
            if (rangeMatch) {
                const chapStr = rangeMatch[1];
                fileChapter = isNaN(chapStr) ? calculateGematria(chapStr) : parseInt(chapStr);
            }

            parsed.insights.forEach((insight, idx) => {
                insight.id = `${prefix}_v_${insight.verseNum || idx}`;
                insight.author = "קובץ שהועלה";
                insight.parasha = parsed.title.replace("פרשת ", "") || "פרשה חיצונית";
                if (fileChapter) insight.chapter = fileChapter;
                loaded.push(insight);
                count++;
            });

            parsed.essays.forEach((essay, idx) => {
                if (essay.content.length > 50) {
                    loaded.push({
                        id: `${prefix}_e_${idx}`,
                        verseNum: "",
                        verseText: essay.title,
                        category: "חסידות ומחשבה",
                        author: "קובץ שהועלה",
                        parasha: parsed.title.replace("פרשת ", "") || "פרשה חיצונית",
                        interpretations: {
                            peshat: essay.content,
                            remez: "",
                            derash: "",
                            sod: ""
                        },
                        gematria: null,
                        generalInsights: ""
                    });
                    count++;
                }
            });

            if (count > 0) {
                State.uploadedInsights = [...loaded, ...State.uploadedInsights];
                State.insights = [...loaded, ...State.insights];
                saveLocalStorage('torah_uploaded_insights', State.uploadedInsights);
                alert(`פענוח הושלם בהצלחה! ${count} חידושים נטענו לבית המדרש.`);
                
                // Go to Study Hall to view them
                renderInsightsGrid();
                switchView('study-hall-view');
                
                // Highlight correct navigation link
                document.querySelectorAll('.nav-link').forEach(link => {
                    if (link.getAttribute('data-target') === 'study-hall-view') {
                        link.classList.add('active');
                    } else {
                        link.classList.remove('active');
                    }
                });
            } else {
                alert("לא נמצאו חידושים בפורמט מוכר בקובץ הנתון.");
            }
        } catch (err) {
            console.error(err);
            alert("שגיאה בפענוח קובץ הטקסט.");
        }
    };
    reader.readAsText(file, 'UTF-8');
}

function renderLibrary() {
    const listContainer = document.getElementById('library-list');
    listContainer.innerHTML = "";

    let items = [];
    if (State.activeLibraryTab === 'bookmarks') {
        items = State.insights.filter(insight => State.bookmarks.includes(insight.id));
    } else if (State.activeLibraryTab === 'my-insights') {
        items = State.userInsights;
    } else if (State.activeLibraryTab === 'pending-requests') {
        items = State.pendingRequests;
    }

    // Update counts
    document.getElementById('lib-bookmarks-count').innerText = State.bookmarks.length;
    document.getElementById('lib-my-count').innerText = State.userInsights.length;
    const libPendingCount = document.getElementById('lib-pending-count');
    if (libPendingCount) {
        libPendingCount.innerText = State.pendingRequests.length;
    }

    if (items.length === 0) {
        const icon = State.activeLibraryTab === 'bookmarks' ? 'fa-book-bookmark' : (State.activeLibraryTab === 'pending-requests' ? 'fa-clipboard-question' : 'fa-feather');
        const msg = State.activeLibraryTab === 'bookmarks' ? 'אין פריטים שמורים בספרייה זו.' : (State.activeLibraryTab === 'pending-requests' ? 'אין הצעות פרסום ממתינות או מאושרות בספרייה זו.' : 'טרם כתבת חידושים משלך. עבור ל"השולחן שלי" כדי לכתוב!');
        listContainer.innerHTML = `
            <div class="empty-state">
                <div class="empty-state-icon"><i class="fa-solid ${icon}"></i></div>
                <p>${msg}</p>
            </div>
        `;
        return;
    }

    items.forEach(item => {
        const div = document.createElement('div');
        div.className = 'library-item';
        
        let titleText = "";
        let subText = "";
        let statusBadge = "";

        if (State.activeLibraryTab === 'pending-requests') {
            titleText = item.title || item.verseText || `הצעה לשיעור/מקור ${item.verse}`;
            subText = `פרק/פסוק: ${item.verse} | תאריך: ${item.date}`;
            
            let statusClass = "status-pending";
            let statusText = "ממתין לאישור";
            if (item.status === 'approved') {
                statusClass = "status-approved";
                statusText = "אושר ופורסם";
            } else if (item.status === 'rejected') {
                statusClass = "status-rejected";
                statusText = "נדחה";
            }
            statusBadge = `<span class="library-item-status ${statusClass}">${statusText}</span>`;
        } else {
            let vNumDisplay = item.verseNum;
            if (vNumDisplay && !isNaN(vNumDisplay)) vNumDisplay = numberToHebrew(parseInt(vNumDisplay));
            titleText = item.verseNum ? `ביאור לפסוק ${vNumDisplay} (${item.parasha})` : item.verseText;
            subText = item.verseNum ? item.verseText : `קטגוריה: ${item.category}`;
        }

        div.innerHTML = `
            <div class="library-item-info" ${State.activeLibraryTab !== 'pending-requests' ? `onclick="openInsightReader('${item.id}'); switchView('insight-reader-view');"` : ''}>
                <div class="library-item-title">${titleText}</div>
                <div class="library-item-meta">${subText}</div>
            </div>
            ${statusBadge}
            <button class="library-item-action-btn" title="${State.activeLibraryTab === 'bookmarks' ? 'הסר סימנייה' : (State.activeLibraryTab === 'pending-requests' ? 'מחק הצעה' : 'מחק חידוש')}">
                <i class="fa-solid ${State.activeLibraryTab === 'bookmarks' ? 'fa-bookmark-slash' : 'fa-trash-can'}"></i>
            </button>
        `;

        // Wire item actions (Remove bookmark / delete written insight / cancel request)
        const actionBtn = div.querySelector('.library-item-action-btn');
        actionBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (State.activeLibraryTab === 'bookmarks') {
                const bIdx = State.bookmarks.indexOf(item.id);
                if (bIdx > -1) {
                    State.bookmarks.splice(bIdx, 1);
                    saveLocalStorage('torah_bookmarks', State.bookmarks);
                }
            } else if (State.activeLibraryTab === 'pending-requests') {
                if (confirm("האם אתה בטוח שברצונך למחוק הצעה זו?")) {
                    const rIdx = State.pendingRequests.findIndex(req => req.id === item.id);
                    if (rIdx > -1) {
                        State.pendingRequests.splice(rIdx, 1);
                        saveLocalStorage('torah_pending_requests', State.pendingRequests);
                    }
                }
            } else {
                if (confirm("האם אתה בטוח שברצונך למחוק חידוש זה?")) {
                    const uIdx = State.userInsights.findIndex(insight => insight.id === item.id);
                    if (uIdx > -1) {
                        State.userInsights.splice(uIdx, 1);
                        saveLocalStorage('torah_user_insights', State.userInsights);
                        
                        // Remove from active insights list
                        const iIdx = State.insights.findIndex(insight => insight.id === item.id);
                        if (iIdx > -1) State.insights.splice(iIdx, 1);
                    }
                }
            }
            renderLibrary();
            updateStats();
        });

        listContainer.appendChild(div);
    });
}

function openAdvancedEditModal(id) {
    let insight;
    if (id.startsWith('req_')) {
        insight = State.pendingRequests.find(item => item.id === id);
    } else {
        insight = State.insights.find(item => item.id === id);
    }
    if (!insight) return;
    
    document.getElementById('adv-edit-id').value = id;
    document.getElementById('adv-edit-title').value = insight.title || insight.verseText || "";
    document.getElementById('adv-edit-category').value = insight.category || "תורה";
    document.getElementById('adv-edit-parasha').value = insight.verse || insight.parasha || "";
    document.getElementById('adv-edit-chapter').value = insight.chapter || "";
    document.getElementById('adv-edit-verseNum').value = insight.verseNum || "";
    document.getElementById('adv-edit-author').value = insight.author || "";
    
    document.getElementById('adv-edit-peshat').value = insight.interpretations?.peshat || insight.content || "";
    document.getElementById('adv-edit-remez').value = insight.interpretations?.remez || "";
    document.getElementById('adv-edit-derash').value = insight.interpretations?.derash || "";
    document.getElementById('adv-edit-sod').value = insight.interpretations?.sod || "";
    
    document.getElementById('adv-edit-gem-val').value = insight.gematria?.value || "";
    document.getElementById('adv-edit-gem-explain').value = insight.gematria?.explanation || "";
    document.getElementById('adv-edit-gem-conns').value = JSON.stringify(insight.gematria?.connections || [], null, 2);
    document.getElementById('adv-edit-general').value = insight.generalInsights || "";
    
    document.getElementById('advanced-edit-modal').classList.add('active');
}

function openSplitCommentaryModal(id) {
    const insight = State.insights.find(item => item.id === id);
    if (!insight) return;
    
    document.getElementById('split-orig-id').value = id;
    document.getElementById('split-orig-text').value = insight.verseText || "";
    document.getElementById('split-orig-peshat').value = insight.interpretations?.peshat || "";
    document.getElementById('split-orig-remez').value = insight.interpretations?.remez || "";
    document.getElementById('split-orig-derash').value = insight.interpretations?.derash || "";
    document.getElementById('split-orig-sod').value = insight.interpretations?.sod || "";
    document.getElementById('split-orig-general').value = insight.generalInsights || "";
    
    const resolvedBook = resolveBookName(insight.parasha || insight.verseText) || "דברים";
    document.getElementById('split-orig-coord-label').innerText = `${insight.parasha || resolvedBook} פרק ${numberToHebrew(insight.chapter || 1)} פסוק ${insight.verseNum || "א"}`;
    
    // Clear split new form
    document.getElementById('split-new-book').value = resolvedBook;
    document.getElementById('split-new-chapter').value = insight.chapter || 1;
    document.getElementById('split-new-verseNum').value = insight.verseNum || "";
    document.getElementById('split-new-text').value = insight.verseText || "";
    document.getElementById('split-new-peshat').value = "";
    document.getElementById('split-new-remez').value = "";
    document.getElementById('split-new-derash').value = "";
    document.getElementById('split-new-sod').value = "";
    document.getElementById('split-new-general').value = "";
    
    document.getElementById('split-commentary-modal').classList.add('active');
}

function deleteCommentary(id) {
    if (!confirm("האם אתה בטוח שברצונך למחוק פירוש זה?")) {
        return false;
    }
    
    const userIdx = State.userInsights.findIndex(ins => ins.id === id);
    const uploadIdx = State.uploadedInsights.findIndex(ins => ins.id === id);
    
    if (userIdx > -1) {
        State.userInsights.splice(userIdx, 1);
        saveLocalStorage('torah_user_insights', State.userInsights);
    } else if (uploadIdx > -1) {
        State.uploadedInsights.splice(uploadIdx, 1);
        saveLocalStorage('torah_uploaded_insights', State.uploadedInsights);
    } else {
        // Default insight
        if (!State.deletedDefaultIds.includes(id)) {
            State.deletedDefaultIds.push(id);
            saveLocalStorage('torah_deleted_default_ids', State.deletedDefaultIds);
        }
    }
    
    loadDefaultData().then(() => {
        if (State.activeView === 'study-hall-view') {
            renderInsightsGrid();
        } else if (State.activeView === 'library-view') {
            renderLibrary();
        }
    });
    
    alert("הפירוש נמחק בהצלחה.");
    return true;
}

function renderAdminRequests() {
    const list = document.getElementById('admin-requests-list');
    if (!list) return;
    list.innerHTML = "";
    
    const pending = State.pendingRequests.filter(r => r.status === 'pending');
    if (pending.length === 0) {
        list.innerHTML = `
            <div class="empty-state">
                <div class="empty-state-icon"><i class="fa-solid fa-clipboard-check"></i></div>
                <p>אין בקשות פרסום ממתינות לאישור.</p>
            </div>
        `;
        return;
    }
    
    pending.forEach(req => {
        const card = document.createElement('div');
        card.className = 'request-card';
        card.innerHTML = `
            <div class="request-card-header">
                <span class="card-category">${req.category}</span>
                <span class="card-date">${req.date} | מאת: ${req.author}</span>
            </div>
            <h3 class="request-card-title">${req.title}</h3>
            <div class="request-card-verse">${req.verseText || req.verse}</div>
            <div class="request-card-content">
                ${req.content || req.interpretations?.peshat || ""}
                ${req.interpretations?.remez ? `<br><b>רמז:</b> ${req.interpretations.remez}` : ""}
                ${req.interpretations?.derash ? `<br><b>דרש:</b> ${req.interpretations.derash}` : ""}
                ${req.interpretations?.sod ? `<br><b>סוד:</b> ${req.interpretations.sod}` : ""}
                ${req.generalInsights ? `<br><b>ביאור כללי:</b> ${req.generalInsights}` : ""}
            </div>
            <div class="request-card-meta">
                <div class="request-card-actions">
                    <button class="primary-btn approve-req-btn" data-id="${req.id}"><i class="fa-solid fa-check"></i> אשר פרסום</button>
                    <button class="secondary-btn edit-req-btn" data-id="${req.id}"><i class="fa-solid fa-pen-to-square"></i> ערוך הצעה</button>
                    <button class="secondary-btn reject-req-btn" style="color: #e53e3e; border-color: #e53e3e;" data-id="${req.id}"><i class="fa-solid fa-xmark"></i> דחה</button>
                </div>
            </div>
        `;
        
        // Wire buttons
        card.querySelector('.approve-req-btn').addEventListener('click', () => {
            approveRequest(req.id);
        });
        card.querySelector('.reject-req-btn').addEventListener('click', () => {
            rejectRequest(req.id);
        });
        card.querySelector('.edit-req-btn').addEventListener('click', () => {
            openAdvancedEditModal(req.id);
        });
        
        list.appendChild(card);
    });
}

function approveRequest(reqId) {
    const reqIdx = State.pendingRequests.findIndex(r => r.id === reqId);
    if (reqIdx === -1) return;
    const req = State.pendingRequests[reqIdx];
    
    const newId = `user_${Date.now()}`;
    const newInsight = {
        id: newId,
        verseNum: req.verseNum || "",
        verseText: req.verseText || req.title,
        category: req.category,
        author: req.author,
        parasha: req.verse || req.parasha || "כללי",
        chapter: req.chapter || null,
        interpretations: req.interpretations || {
            peshat: req.content,
            remez: "",
            derash: "",
            sod: ""
        },
        gematria: req.gematria || null,
        generalInsights: req.generalInsights || ""
    };
    
    State.userInsights.unshift(newInsight);
    saveLocalStorage('torah_user_insights', State.userInsights);
    
    req.status = 'approved';
    saveLocalStorage('torah_pending_requests', State.pendingRequests);
    
    loadDefaultData().then(() => {
        renderAdminRequests();
        renderAdminRequestsBadge();
    });
    
    alert("הבקשה אושרה ופורסמה בהצלחה!");
}

function rejectRequest(reqId) {
    const reqIdx = State.pendingRequests.findIndex(r => r.id === reqId);
    if (reqIdx === -1) return;
    State.pendingRequests[reqIdx].status = 'rejected';
    saveLocalStorage('torah_pending_requests', State.pendingRequests);
    
    renderAdminRequests();
    renderAdminRequestsBadge();
    alert("הבקשה נדחתה.");
}

function initAdminModals() {
    const editModal = document.getElementById('advanced-edit-modal');
    const editClose = document.getElementById('edit-modal-close');
    const editCancel = document.getElementById('edit-modal-cancel');
    const editForm = document.getElementById('advanced-edit-form');
    
    const closeEdit = () => editModal.classList.remove('active');
    
    if (editClose) editClose.addEventListener('click', closeEdit);
    if (editCancel) editCancel.addEventListener('click', closeEdit);
    
    if (editForm) {
        editForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const id = document.getElementById('adv-edit-id').value;
            
            const category = document.getElementById('adv-edit-category').value;
            const title = document.getElementById('adv-edit-title').value.trim();
            const parasha = document.getElementById('adv-edit-parasha').value.trim();
            const chapter = parseInt(document.getElementById('adv-edit-chapter').value) || null;
            const verseNum = document.getElementById('adv-edit-verseNum').value.trim();
            const author = document.getElementById('adv-edit-author').value.trim();
            
            const peshat = document.getElementById('adv-edit-peshat').value.trim();
            const remez = document.getElementById('adv-edit-remez').value.trim();
            const derash = document.getElementById('adv-edit-derash').value.trim();
            const sod = document.getElementById('adv-edit-sod').value.trim();
            
            const gemVal = parseInt(document.getElementById('adv-edit-gem-val').value);
            const gemExplain = document.getElementById('adv-edit-gem-explain').value.trim();
            const gemConnsRaw = document.getElementById('adv-edit-gem-conns').value.trim();
            const general = document.getElementById('adv-edit-general').value.trim();
            
            let gemConns = [];
            if (gemConnsRaw) {
                try {
                    gemConns = JSON.parse(gemConnsRaw);
                    if (!Array.isArray(gemConns)) {
                        alert("שגיאה: שדה קשרים גימטריים חייב להיות מערך של אובייקטים.");
                        return;
                    }
                } catch (err) {
                    alert("שגיאה במבנה ה-JSON של קשרים גימטריים. ודא שהוא תקין.");
                    return;
                }
            }
            
            const updatedInsight = {
                id: id,
                verseNum: verseNum,
                verseText: title,
                category: category,
                author: author,
                parasha: parasha,
                chapter: chapter,
                interpretations: {
                    peshat: peshat,
                    remez: remez,
                    derash: derash,
                    sod: sod
                },
                gematria: null,
                generalInsights: general
            };
            
            if (!isNaN(gemVal) || gemExplain || gemConns.length > 0) {
                updatedInsight.gematria = {
                    value: isNaN(gemVal) ? calculateGematria(title) : gemVal,
                    explanation: gemExplain,
                    connections: gemConns
                };
            }
            
            const userIdx = State.userInsights.findIndex(ins => ins.id === id);
            const uploadIdx = State.uploadedInsights.findIndex(ins => ins.id === id);
            const reqIdx = State.pendingRequests.findIndex(ins => ins.id === id);
            
            if (userIdx > -1) {
                State.userInsights[userIdx] = updatedInsight;
                saveLocalStorage('torah_user_insights', State.userInsights);
            } else if (uploadIdx > -1) {
                State.uploadedInsights[uploadIdx] = updatedInsight;
                saveLocalStorage('torah_uploaded_insights', State.uploadedInsights);
            } else if (reqIdx > -1) {
                const origReq = State.pendingRequests[reqIdx];
                const updatedReq = {
                    ...origReq,
                    title: title,
                    category: category,
                    verse: parasha,
                    verseText: title,
                    author: author,
                    chapter: chapter,
                    verseNum: verseNum,
                    interpretations: updatedInsight.interpretations,
                    gematria: updatedInsight.gematria,
                    generalInsights: general,
                    content: peshat || general
                };
                State.pendingRequests[reqIdx] = updatedReq;
                saveLocalStorage('torah_pending_requests', State.pendingRequests);
                renderAdminRequests();
            } else {
                State.editedDefaultInsights[id] = updatedInsight;
                saveLocalStorage('torah_edited_default_insights', State.editedDefaultInsights);
            }
            
            loadDefaultData().then(() => {
                if (State.selectedInsightId === id && State.activeView === 'insight-reader-view') {
                    openInsightReader(id);
                }
            });
            
            closeEdit();
            alert("השינויים נשמרו בהצלחה.");
        });
    }
    
    const splitModal = document.getElementById('split-commentary-modal');
    const splitClose = document.getElementById('split-modal-close');
    const splitCancel = document.getElementById('split-modal-cancel');
    const splitSaveBtn = document.getElementById('split-save-btn');
    
    const closeSplit = () => splitModal.classList.remove('active');
    
    if (splitClose) splitClose.addEventListener('click', closeSplit);
    if (splitCancel) splitCancel.addEventListener('click', closeSplit);
    
    const btnAllRight = document.getElementById('split-move-all-right');
    const btnGenRight = document.getElementById('split-move-general-right');
    
    if (btnAllRight) {
        btnAllRight.addEventListener('click', () => {
            document.getElementById('split-new-peshat').value = document.getElementById('split-orig-peshat').value;
            document.getElementById('split-new-remez').value = document.getElementById('split-orig-remez').value;
            document.getElementById('split-new-derash').value = document.getElementById('split-orig-derash').value;
            document.getElementById('split-new-sod').value = document.getElementById('split-orig-sod').value;
            document.getElementById('split-new-general').value = document.getElementById('split-orig-general').value;
            
            document.getElementById('split-orig-peshat').value = "";
            document.getElementById('split-orig-remez').value = "";
            document.getElementById('split-orig-derash').value = "";
            document.getElementById('split-orig-sod').value = "";
            document.getElementById('split-orig-general').value = "";
        });
    }
    
    if (btnGenRight) {
        btnGenRight.addEventListener('click', () => {
            document.getElementById('split-new-general').value = document.getElementById('split-orig-general').value;
            document.getElementById('split-orig-general').value = "";
        });
    }
    
    if (splitSaveBtn) {
        splitSaveBtn.addEventListener('click', () => {
            const id = document.getElementById('split-orig-id').value;
            
            const newBook = document.getElementById('split-new-book').value.trim();
            const newChapter = parseInt(document.getElementById('split-new-chapter').value) || null;
            const newVerseNum = document.getElementById('split-new-verseNum').value.trim();
            const newText = document.getElementById('split-new-text').value.trim();
            
            if (!newBook || !newChapter || !newVerseNum || !newText) {
                alert("אנא מלא את פרטי המקור (ספר, פרק, פסוק) והפסוק/מקור החדש עבור הפירוש המפוצל!");
                return;
            }
            
            const origInsight = State.insights.find(ins => ins.id === id);
            if (!origInsight) return;
            
            const updatedOrigInsight = {
                ...origInsight,
                verseText: document.getElementById('split-orig-text').value.trim(),
                interpretations: {
                    peshat: document.getElementById('split-orig-peshat').value.trim(),
                    remez: document.getElementById('split-orig-remez').value.trim(),
                    derash: document.getElementById('split-orig-derash').value.trim(),
                    sod: document.getElementById('split-orig-sod').value.trim()
                },
                generalInsights: document.getElementById('split-orig-general').value.trim()
            };
            
            const newId = `user_${Date.now()}`;
            const newInsight = {
                id: newId,
                verseNum: newVerseNum,
                verseText: newText,
                category: origInsight.category,
                author: origInsight.author + " (פוצל)",
                parasha: newBook,
                chapter: newChapter,
                interpretations: {
                    peshat: document.getElementById('split-new-peshat').value.trim(),
                    remez: document.getElementById('split-new-remez').value.trim(),
                    derash: document.getElementById('split-new-derash').value.trim(),
                    sod: document.getElementById('split-new-sod').value.trim()
                },
                gematria: null,
                generalInsights: document.getElementById('split-new-general').value.trim()
            };
            
            const userIdx = State.userInsights.findIndex(ins => ins.id === id);
            const uploadIdx = State.uploadedInsights.findIndex(ins => ins.id === id);
            
            if (userIdx > -1) {
                State.userInsights[userIdx] = updatedOrigInsight;
            } else if (uploadIdx > -1) {
                State.uploadedInsights[uploadIdx] = updatedOrigInsight;
            } else {
                State.editedDefaultInsights[id] = updatedOrigInsight;
                saveLocalStorage('torah_edited_default_insights', State.editedDefaultInsights);
            }
            
            State.userInsights.unshift(newInsight);
            
            saveLocalStorage('torah_user_insights', State.userInsights);
            if (uploadIdx > -1) {
                saveLocalStorage('torah_uploaded_insights', State.uploadedInsights);
            }
            
            loadDefaultData().then(() => {
                if (State.selectedInsightId === id && State.activeView === 'insight-reader-view') {
                    openInsightReader(id);
                }
            });
            
            closeSplit();
            alert("הפירוש פוצל לשניים בהצלחה!");
        });
    }
}

// --- Diligence Stats & Streak Controller ---
function updateStats() {
    // Streak check (Mocked day update logic)
    document.getElementById('streak-num').innerText = State.userStreak;

    // Counts
    document.getElementById('stats-published').innerText = State.userInsights.length;
    document.getElementById('stats-bookmarked').innerText = State.bookmarks.length;
    
    // Sum comments written by user
    let userCommentsCount = 0;
    Object.values(State.comments).forEach(list => {
        // Count comments with name != "מערכת"
        list.forEach(c => {
            if (c.name !== "מערכת בית המדרש" && c.name !== "מערכת") {
                userCommentsCount++;
            }
        });
    });
    document.getElementById('stats-comments').innerText = userCommentsCount;

    // Sum upvotes received on user's own insights
    let userUpvotesCount = 0;
    State.userInsights.forEach(insight => {
        userUpvotesCount += (State.upvotes[insight.id] || 0);
    });
    document.getElementById('stats-upvotes').innerText = userUpvotesCount;

    // Library tab counts updates
    const bCount = document.getElementById('lib-bookmarks-count');
    if (bCount) bCount.innerText = State.bookmarks.length;
    const uCount = document.getElementById('lib-my-count');
    if (uCount) uCount.innerText = State.userInsights.length;
}

// --- App Initialization ---
window.addEventListener('DOMContentLoaded', () => {
    loadLocalStorage();
    applyRoleSettings(); // Apply initial role-based access styling
    initOfflineTanakh(); // Index offline TanakhData on load
    initNavigation();
    initFilterControls();
    initFontSizeControls();
    initReaderActions();
    initScribeDesk();
    initGematriaCalculator();
    initMultiVerseGematria();
    initWordRepetitionCalculator();
    initRasheiTeivot();
    initUnifiedAnalysis();
    initAnagramFinder();
    initParashotView();
    initTanakhPeshatView();
    initSeferHaChinuchView();
    initPhaseBBookViews();
    initPhaseCOralTorahViews();
    initPhaseDChazalXrefEngine();
    initLibraryView();
    initAdminModals(); // Initialize modal handlers for Admin
    initAdminVerseManagement(); // Initialize admin verse management selectors

    // Restore last visited navigation tab
    try {
        const savedView = localStorage.getItem('tanakh_active_view');
        if (savedView && savedView !== State.activeView && !savedView.startsWith('admin-')) {
            const targetLink = document.querySelector(`.nav-link[data-target="${savedView}"]`);
            if (targetLink && getComputedStyle(targetLink).display !== 'none') {
                targetLink.click();
            }
        }
    } catch (e) {}
    
    // Sync shared inputs and render initial histories
    syncSharedVerseAndRenderHistories(State.activeView);
    
    loadFromServer().then(() => {
        loadDefaultData();
    });
});

// --- Admin Verse Management ---
function initAdminVerseManagement() {
    const bookSelect = document.getElementById('av-book-select');
    const chapterSelect = document.getElementById('av-chapter-select');
    const loadBtn = document.getElementById('av-load-btn');
    const container = document.getElementById('admin-verse-container');

    if (!bookSelect || !chapterSelect || !loadBtn || !container) return;

    // Only populate once
    if (bookSelect.options.length <= 1 && typeof TanakhData !== 'undefined') {
        const bookOrder = [
            ["בראשית","Gen"],["שמות","Exod"],["ויקרא","Lev"],["במדבר","Num"],["דברים","Deut"],
            ["יהושע","Josh"],["שופטים","Judg"],["שמואל א","1Sam"],["שמואל ב","2Sam"],
            ["מלכים א","1Kgs"],["מלכים ב","2Kgs"],["ישעיהו","Isa"],["ירמיהו","Jer"],
            ["יחזקאל","Ezek"],["הושע","Hos"],["יואל","Joel"],["עמוס","Amos"],
            ["עובדיה","Obad"],["יונה","Jonah"],["מיכה","Mic"],["נחום","Nah"],
            ["חבקוק","Hab"],["צפניה","Zeph"],["חגי","Hag"],["זכריה","Zech"],["מלאכי","Mal"],
            ["תהילים","Ps"],["משלי","Prov"],["איוב","Job"],["שיר השירים","Song"],
            ["רות","Ruth"],["איכה","Lam"],["קהלת","Eccl"],["אסתר","Esth"],
            ["דניאל","Dan"],["עזרא","Ezra"],["נחמיה","Neh"],["דברי הימים א","1Chr"],["דברי הימים ב","2Chr"]
        ];
        bookOrder.forEach(([heb, rk]) => {
            if (TanakhData[rk]) {
                const opt = document.createElement('option');
                opt.value = rk;
                opt.textContent = heb;
                bookSelect.appendChild(opt);
            }
        });
    }

    // Remove old listeners by cloning
    const newBookSelect = bookSelect.cloneNode(true);
    bookSelect.parentNode.replaceChild(newBookSelect, bookSelect);
    const newChapterSelect = chapterSelect.cloneNode(true);
    chapterSelect.parentNode.replaceChild(newChapterSelect, chapterSelect);
    const newLoadBtn = loadBtn.cloneNode(true);
    loadBtn.parentNode.replaceChild(newLoadBtn, loadBtn);

    const bSel = document.getElementById('av-book-select');
    const cSel = document.getElementById('av-chapter-select');
    const lBtn = document.getElementById('av-load-btn');

    bSel.addEventListener('change', () => {
        const rk = bSel.value;
        cSel.innerHTML = '<option value="">-- \u05d1\u05d7\u05e8 \u05e4\u05e8\u05e7 --</option>';
        cSel.disabled = true;
        lBtn.disabled = true;
        if (rk && TanakhData[rk]) {
            const numChapters = TanakhData[rk].length;
            for (let c = 1; c <= numChapters; c++) {
                const opt = document.createElement('option');
                opt.value = c;
                opt.textContent = `\u05e4\u05e8\u05e7 ${numberToHebrew(c)}`;
                cSel.appendChild(opt);
            }
            cSel.disabled = false;
        }
    });

    cSel.addEventListener('change', () => {
        lBtn.disabled = !cSel.value;
    });

    lBtn.addEventListener('click', () => {
        renderAdminVerseList();
    });
}

function renderAdminVerseList() {
    const bSel = document.getElementById('av-book-select');
    const cSel = document.getElementById('av-chapter-select');
    const container = document.getElementById('admin-verse-container');
    if (!bSel || !cSel || !container) return;

    const rk = bSel.value;
    const chapterNum = parseInt(cSel.value);
    const bookHeb = bSel.options[bSel.selectedIndex].textContent;

    if (!rk || !chapterNum || !TanakhData[rk]) {
        container.innerHTML = '<p style="color: var(--text-muted); text-align: center;">\u05d1\u05d7\u05e8 \u05e1\u05e4\u05e8 \u05d5\u05e4\u05e8\u05e7 \u05ea\u05d7\u05d9\u05dc\u05d4</p>';
        return;
    }

    const chapterData = TanakhData[rk][chapterNum - 1];
    if (!chapterData) {
        container.innerHTML = '<p style="color: var(--text-muted); text-align: center;">\u05dc\u05d0 \u05e0\u05de\u05e6\u05d0\u05d5 \u05e4\u05e1\u05d5\u05e7\u05d9\u05dd</p>';
        return;
    }

    container.innerHTML = '';

    chapterData.forEach((words, vIdx) => {
        const verseNum = vIdx + 1;
        const key = `${bookHeb}|${chapterNum}|${verseNum}`;
        const cleanWords = words.filter(w => w !== 'ס' && w !== 'פ');
        const currentText = State.editedVerses[key]
            ? State.editedVerses[key].originalText
            : cleanWords.join(' ');

        const row = document.createElement('div');
        row.style.cssText = 'background: var(--bg-secondary); border: 1px solid var(--border-color); border-radius: var(--border-radius-md); padding: 1rem; display: flex; flex-direction: column; gap: 0.5rem;';

        const label = document.createElement('div');
        label.style.cssText = 'font-size: 0.9rem; color: var(--accent-gold); font-weight: bold; font-family: var(--font-sans);';
        label.textContent = `${bookHeb} ${numberToHebrew(chapterNum)}:${numberToHebrew(verseNum)}`;
        if (State.editedVerses[key]) {
            label.textContent += ' (\u05e2\u05e8\u05d5\u05da)';
        }

        const textarea = document.createElement('textarea');
        textarea.value = currentText;
        textarea.style.cssText = 'width: 100%; min-height: 60px; padding: 0.5rem; font-family: var(--font-serif); font-size: 1.1rem; direction: rtl; background: var(--bg-primary); border: 1px solid var(--border-color); border-radius: var(--border-radius-sm); color: var(--text-primary); resize: vertical; line-height: 1.7;';

        const btnRow = document.createElement('div');
        btnRow.style.cssText = 'display: flex; gap: 0.5rem; justify-content: flex-end;';

        const saveBtn = document.createElement('button');
        saveBtn.className = 'primary-btn';
        saveBtn.style.padding = '0.3rem 0.9rem';
        saveBtn.style.fontSize = '0.9rem';
        saveBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> \u05e9\u05de\u05d5\u05e8';

        const resetBtn = document.createElement('button');
        resetBtn.className = 'secondary-btn';
        resetBtn.style.padding = '0.3rem 0.9rem';
        resetBtn.style.fontSize = '0.9rem';
        resetBtn.innerHTML = '<i class="fa-solid fa-rotate-left"></i> \u05d0\u05e4\u05e1';
        resetBtn.style.display = State.editedVerses[key] ? 'inline-block' : 'none';

        saveBtn.addEventListener('click', () => {
            const newText = textarea.value.trim();
            if (!newText) return;
            State.editedVerses[key] = { originalText: newText };
            // Also update the live tanakhVerses for concordance
            const liveVerse = State.tanakhVerses.find(v => v.bookHeb === bookHeb && v.chapter === chapterNum && v.verse === verseNum);
            if (liveVerse) {
                liveVerse.originalText = newText;
                liveVerse.cleanText = stripNikud(newText);
                liveVerse.gematria = calculateGematria(liveVerse.cleanText);
            }
            saveLocalStorage('torah_edited_verses', State.editedVerses);
            label.textContent = `${bookHeb} ${numberToHebrew(chapterNum)}:${numberToHebrew(verseNum)} (\u05e2\u05e8\u05d5\u05da)`;
            resetBtn.style.display = 'inline-block';
            // Flash save button
            saveBtn.innerHTML = '<i class="fa-solid fa-check"></i> \u05e0\u05e9\u05de\u05e8!';
            setTimeout(() => { saveBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> \u05e9\u05de\u05d5\u05e8'; }, 1500);
        });

        resetBtn.addEventListener('click', () => {
            if (!confirm('\u05d4\u05d0\u05dd \u05dc\u05d0\u05e4\u05e1 \u05d0\u05ea \u05d4\u05e2\u05e8\u05d9\u05db\u05d4?')) return;
            delete State.editedVerses[key];
            const originalText = cleanWords.join(' ');
            textarea.value = originalText;
            // Also update live tanakhVerses
            const liveVerse = State.tanakhVerses.find(v => v.bookHeb === bookHeb && v.chapter === chapterNum && v.verse === verseNum);
            if (liveVerse) {
                liveVerse.originalText = originalText;
                liveVerse.cleanText = stripNikud(originalText);
                liveVerse.gematria = calculateGematria(liveVerse.cleanText);
            }
            saveLocalStorage('torah_edited_verses', State.editedVerses);
            label.textContent = `${bookHeb} ${numberToHebrew(chapterNum)}:${numberToHebrew(verseNum)}`;
            resetBtn.style.display = 'none';
        });

        btnRow.appendChild(resetBtn);
        btnRow.appendChild(saveBtn);
        row.appendChild(label);
        row.appendChild(textarea);
        row.appendChild(btnRow);
        container.appendChild(row);
    });
}


// --- View 10: Rashei Teivot & Sofei Teivot Analysis ---

// Switch target to qere-ketiv-view inside custom navigation
window.addEventListener('DOMContentLoaded', () => {
    // Extend navigation to support qere-ketiv-view target
    const navLinks = document.querySelectorAll('.nav-link');
    navLinks.forEach(link => {
        link.addEventListener('click', () => {
            const target = link.getAttribute('data-target');
            if (target === 'qere-ketiv-view') {
                renderQereKetivView();
            }
        });
    });

    // Add role switcher update hook
    const roleSelector = document.getElementById('role-selector');
    if (roleSelector) {
        roleSelector.addEventListener('change', () => {
            if (State.activeView === 'qere-ketiv-view' && State.userRole !== 'admin') {
                switchView('study-hall-view');
                document.querySelectorAll('.nav-link').forEach(link => {
                    if (link.getAttribute('data-target') === 'study-hall-view') {
                        link.classList.add('active');
                    } else {
                        link.classList.remove('active');
                    }
                });
            }
        });
    }
});

async function renderQereKetivView() {
    const listEl = document.getElementById('qk-verses-list');
    if (!listEl) return;

    try {
        const response = await fetch('corrupted_verses.json');
        if (!response.ok) throw new Error("קובץ לא קיים");
        qkCandidates = await response.json();
        
        // Initialize default selection on first load
        qkCandidates.forEach((c, idx) => {
            qkSelectedIndices.add(idx);
            if (!qkSelectedOptions[idx]) qkSelectedOptions[idx] = 'ketiv';
        });

        renderQKList();
    } catch (err) {
        console.error("שגיאה בטעינת corrupted_verses.json:", err);
        listEl.innerHTML = `
            <div class="empty-state" style="border-color: var(--error);">
                <div class="empty-state-icon" style="color: var(--error);"><i class="fa-solid fa-circle-exclamation"></i></div>
                <p>שגיאה בטעינת קובץ המקור <code>corrupted_verses.json</code>.</p>
                <p style="font-size: 0.9rem; color: var(--text-muted);">ודא שהרצת את התוכנית למציאת השגיאות או שהקובץ קיים בתיקיית העבודה.</p>
            </div>
        `;
    }
}

function renderQKList() {
    const listEl = document.getElementById('qk-verses-list');
    const totalCountEl = document.getElementById('qk-total-count');
    const selectedCountEl = document.getElementById('qk-selected-count');

    totalCountEl.textContent = qkCandidates.length;
    selectedCountEl.textContent = qkSelectedIndices.size;

    if (qkCandidates.length === 0) {
        listEl.innerHTML = `
            <div class="empty-state" style="border-color: var(--success);">
                <div class="empty-state-icon" style="color: var(--success);"><i class="fa-solid fa-circle-check"></i></div>
                <p style="font-size: 1.2rem; font-weight: bold; color: var(--success);">לא נמצאו שגיאות כפל קרי וכתיב במאגר!</p>
                <p>כל הפסוקים מעודכנים ותקינים.</p>
            </div>
        `;
        return;
    }

    let html = '';
    qkCandidates.forEach((c, idx) => {
        const isSelected = qkSelectedIndices.has(idx);
        const activeOpt = qkSelectedOptions[idx];

        // Format raw verse from sdarim
        let verseText = c.corruptedWord;
        if (c.sdarimVerse) {
            verseText = c.sdarimVerse.split(/\s+/).map(w => {
                const wClean = w.replace(/[\u0591-\u05c7]/g, '');
                if (wClean === c.ketiv) {
                    return `<span style="background: rgba(229, 62, 62, 0.1); border-bottom: 2px solid var(--error); padding: 0 0.2rem; color: var(--error); font-weight: bold;">${w}</span>`;
                }
                return w;
            }).join(' ');
        }

        html += `
            <div class="editor-container" style="margin-bottom: 1rem; border-color: ${isSelected ? 'var(--success)' : 'var(--border-gold)'}; padding: 1.5rem; background: ${isSelected ? 'rgba(46, 125, 50, 0.01)' : 'var(--bg-primary)'};">
                <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px dashed var(--border-gold); padding-bottom: 0.5rem; margin-bottom: 1rem;">
                    <label style="display: flex; align-items: center; gap: 0.5rem; font-weight: bold; color: var(--accent-gold); cursor: pointer;">
                        <input type="checkbox" ${isSelected ? 'checked' : ''} onchange="toggleQKSelection(${idx})" style="width: 1.15rem; height: 1.15rem; cursor: pointer;">
                        <span>${c.bookHeb} פרק ${numberToHebrew(c.chapter)} פסוק ${numberToHebrew(c.verse)}</span>
                    </label>
                    <span style="font-size: 0.9rem; color: var(--text-muted);">מילה משובשת: <code style="font-size: 1.05rem; color: var(--error);">${c.corruptedWord}</code></span>
                </div>

                <div style="font-family: var(--font-serif); font-size: 1.35rem; line-height: 1.8; padding: 0.5rem; border-right: 3px solid var(--border-gold); background: rgba(var(--accent-gold-rgb), 0.02); margin-bottom: 1rem;">
                    ... ${verseText} ...
                </div>

                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-top: 0.75rem;">
                    <div style="border: 1px solid ${activeOpt === 'ketiv' ? 'var(--success)' : 'var(--border-gold)'}; padding: 0.75rem; border-radius: var(--border-radius-sm); cursor: pointer; background: ${activeOpt === 'ketiv' ? 'rgba(46, 125, 50, 0.05)' : 'white'};" onclick="setQKOption(${idx}, 'ketiv')">
                        <strong style="color: var(--accent-gold); font-size: 0.9rem; display: block; margin-bottom: 0.25rem;">תיקון לפי ה-כתיב (ללא ניקוד):</strong>
                        <span style="font-family: var(--font-serif); font-size: 1.2rem; font-weight: bold;">${c.ketiv}</span>
                    </div>
                    <div style="border: 1px solid ${activeOpt === 'qere' ? 'var(--success)' : 'var(--border-gold)'}; padding: 0.75rem; border-radius: var(--border-radius-sm); cursor: pointer; background: ${activeOpt === 'qere' ? 'rgba(46, 125, 50, 0.05)' : 'white'};" onclick="setQKOption(${idx}, 'qere')">
                        <strong style="color: var(--accent-gold); font-size: 0.9rem; display: block; margin-bottom: 0.25rem;">תיקון לפי ה-קרי (עם ניקוד):</strong>
                        <span style="font-family: var(--font-serif); font-size: 1.2rem; font-weight: bold;">${c.rest}</span>
                    </div>
                </div>
            </div>
        `;
    });

    listEl.innerHTML = html;

    // Attach button listeners if not already bound
    const selectAllBtn = document.getElementById('qk-select-all-btn');
    const applyBtn = document.getElementById('qk-apply-btn');

    if (selectAllBtn) {
        selectAllBtn.onclick = () => {
            if (qkSelectedIndices.size === qkCandidates.length) {
                qkSelectedIndices.clear();
            } else {
                qkCandidates.forEach((_, idx) => qkSelectedIndices.add(idx));
            }
            renderQKList();
        };
    }

    if (applyBtn) {
        applyBtn.onclick = async () => {
            if (qkSelectedIndices.size === 0) {
                alert("אנא בחר לפחות פסוק אחד לתיקון.");
                return;
            }

            const fixes = Array.from(qkSelectedIndices).map(idx => ({
                candidate: qkCandidates[idx],
                choice: qkSelectedOptions[idx]
            }));

            try {
                const response = await fetch('/apply_fixes', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(fixes)
                });
                
                if (response.ok) {
                    alert("התיקונים בוצעו ונשמרו בהצלחה במאגר!");
                    // Reload list
                    renderQereKetivView();
                } else {
                    alert("שגיאה בביצוע התיקונים בשרת.");
                }
            } catch (err) {
                console.error(err);
                alert("הבקשה נכשלה. ודא שהשרת המקומי פועל.");
            }
        };
    }
}

// Global functions for inline DOM event handler attributes
window.toggleQKSelection = function(idx) {
    if (qkSelectedIndices.has(idx)) {
        qkSelectedIndices.delete(idx);
    } else {
        qkSelectedIndices.add(idx);
    }
    renderQKList();
};

window.setQKOption = function(idx, opt) {
    qkSelectedOptions[idx] = opt;
    renderQKList();
};

// --- View 10: Rashei Teivot & Sofei Teivot Analysis ---
function initRasheiTeivot() {
    const input = document.getElementById('rt-input');
    const resultsContainer = document.getElementById('rt-results');
    if (!input || !resultsContainer) return;

    // Sofit -> regular letter map
    const sofitMap = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };

    function toRegularLetter(ch) {
        return sofitMap[ch] || ch;
    }

    // Get rashei teivot (first letter of each word)
    function getRashei(text) {
        // Strip nikud/cantillation (U+0591-U+05C7), then replace maqaf/hyphen with space,
        // then keep only Hebrew letters and spaces
        const clean = text
            .replace(/[\u0591-\u05C7]/g, '')   // nikud & cantillation
            .replace(/[\u05BE\u05F3\u05F4\u200D\u200C\uFB1D-\uFB4E]/g, ' ')  // maqaf & special chars -> space
            .replace(/[^\u05D0-\u05EA\s]/g, '') // keep only Hebrew letters & whitespace
            .replace(/\s+/g, ' ')
            .trim();
        if (!clean) return '';
        return clean.split(' ').filter(w => w.length > 0).map(w => w[0]).join('');
    }

    // Get sofei teivot (last letter of each word, converted to regular form)
    function getSofei(text) {
        // Strip nikud/cantillation (U+0591-U+05C7), then replace maqaf/hyphen with space,
        // then keep only Hebrew letters and spaces
        const clean = text
            .replace(/[\u0591-\u05C7]/g, '')   // nikud & cantillation
            .replace(/[\u05BE\u05F3\u05F4\u200D\u200C\uFB1D-\uFB4E]/g, ' ')  // maqaf & special chars -> space
            .replace(/[^\u05D0-\u05EA\s]/g, '') // keep only Hebrew letters & whitespace
            .replace(/\s+/g, ' ')
            .trim();
        if (!clean) return '';
        return clean.split(' ').filter(w => w.length > 0).map(w => {
            const lastChar = w[w.length - 1];
            return toRegularLetter(lastChar);
        }).join('');
    }
    window.getRashei = getRashei;
    window.getSofei = getSofei;

    // Sort letters alphabetically for anagram comparison
    function sortLetters(str) {
        return str.split('').sort().join('');
    }

    // Pre-compute rashei/sofei for all tanakh verses (lazy, cached)
    function ensureCache() {
        const RT_CACHE_VERSION = 2; // bump to invalidate cached data
        if (State.rtCache && State.rtCache.length === State.tanakhVerses.length && State.rtCacheVersion === RT_CACHE_VERSION) return;
        State.rtCacheVersion = RT_CACHE_VERSION;
        console.time("RT Cache Build");
        State.rtCache = State.tanakhVerses.map(v => {
            const r = getRashei(v.originalText);
            const s = getSofei(v.originalText);
            return {
                verse: v,
                rashei: r,
                sofei: s,
                rasheiSorted: sortLetters(r),
                sofeiSorted: sortLetters(s),
                rasheiGematria: calculateGematria(r),
                sofeiGematria: calculateGematria(s)
            };
        });
        console.timeEnd("RT Cache Build");
    }

    // Show inline detail panel for a verse (in RT page)
    function showRtDetailVerse(v) {
        const panel = document.getElementById('rt-detail-panel');
        const titleEl = document.getElementById('rt-detail-title');
        const contentEl = document.getElementById('rt-detail-content');
        if (!panel || !titleEl || !contentEl) return;

        const r = getRashei(v.originalText);
        const s = getSofei(v.originalText);
        const gem = v.gematria || calculateGematria(v.originalText);
        const sourceLabel = formatVerseSource(v, false);

        titleEl.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center; width: 100%;">
                <span><i class="fa-solid fa-book-open"></i> פסוק: ${sourceLabel}</span>
                <button type="button" class="category-tab rt-detail-copy-btn" style="padding: 0.2rem 0.6rem; font-size: 0.8rem; cursor: pointer; color: var(--accent-gold); border-color: var(--border-gold);">
                    <i class="fa-solid fa-copy"></i> העתק
                </button>
            </div>
        `;
        const rtCopyBtn = titleEl.querySelector('.rt-detail-copy-btn');
        if (rtCopyBtn) {
            rtCopyBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                window.copyPlainText(`${v.originalText} (${sourceLabel})`, rtCopyBtn);
            });
        }
        contentEl.innerHTML = `
            <div style="font-family: var(--font-serif); font-size: 1.45rem; line-height: 1.8; text-align: center; margin-bottom: 1.25rem; padding: 1rem; border-right: 3px solid var(--border-gold); background: rgba(var(--accent-gold-rgb), 0.03);">
                ${v.originalText}
            </div>
            <div style="display: flex; flex-wrap: wrap; gap: 1rem; font-size: 0.95rem; color: var(--text-muted); align-items: center;">
                <span>גימטריה: <strong style="color: var(--accent-gold);">${gem}</strong></span>
                <span>ראשי תיבות: <strong style="color: var(--accent-gold);">${r}</strong> (גימטריה: ${calculateGematria(r)})</span>
                <span>סופי תיבות: <strong style="color: var(--accent-gold);">${s}</strong> (גימטריה: ${calculateGematria(s)})</span>
                ${v.parasha ? `<span style="background: rgba(var(--accent-gold-rgb), 0.12); padding: 0.2rem 0.6rem; border-radius: 6px; border: 1px solid var(--border-gold);"><i class="fa-solid fa-scroll"></i> פרשת <strong>${v.parasha}</strong> • עליית <strong>${v.aliyahName || 'ראשון'}</strong>${v.isMaftir ? ' [מפטיר]' : ''}</span>` : ''}
            </div>
        `;
        panel.style.display = 'block';
        panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    // Render a verse list into a container
    function renderVerseList(container, items, limit) {
        container.innerHTML = '';
        limit = limit || 50;
        if (items.length === 0) {
            container.innerHTML = '<div class="empty-state" style="padding: 1.5rem 0;"><p>לא נמצאו פסוקים תואמים.</p></div>';
            return;
        }

        const topBar = document.createElement('div');
        topBar.style.cssText = 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem; padding-bottom: 0.4rem; border-bottom: 1px solid var(--border-color); flex-wrap: wrap; gap: 0.5rem;';
        
        const note = document.createElement('div');
        note.style.cssText = 'color: var(--accent-gold); font-weight: bold; font-size: 0.95rem;';
        note.innerText = items.length > limit ? `נמצאו ${items.length} פסוקים (מציג ${limit}):` : `נמצאו ${items.length} פסוקים:`;
        topBar.appendChild(note);

        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'category-tab';
        copyBtn.style.cssText = 'padding: 0.25rem 0.65rem; font-size: 0.82rem; display: inline-flex; align-items: center; gap: 0.35rem; color: var(--accent-gold); border-color: var(--border-gold); cursor: pointer;';
        copyBtn.innerHTML = '<i class="fa-solid fa-copy"></i> העתק פסוקים';
        copyBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const plainLines = items.map(item => {
                const v = item.verse || item;
                const src = formatVerseSource(v);
                return `${v.originalText} ${src}`;
            });
            window.copyPlainText(plainLines.join('\n'), copyBtn);
        });
        topBar.appendChild(copyBtn);
        container.appendChild(topBar);

        const display = items.slice(0, limit);
        display.forEach(item => {
            const v = item.verse || item;
            const div = document.createElement('div');
            div.style.cssText = 'cursor: pointer; padding: 0.5rem 0; border-bottom: 1px solid var(--border-color); transition: color 0.2s;';
            div.addEventListener('mouseenter', () => { div.style.color = 'var(--accent-gold)'; });
            div.addEventListener('mouseleave', () => { div.style.color = ''; });
            div.addEventListener('click', () => {
                showRtDetailVerse(v);
            });
            const sourceLabel = formatVerseSource(v);
            // Show rashei/sofei of this verse inline
            let extraInfo = '';
            if (item.rashei !== undefined) {
                extraInfo = `<span style="color: var(--text-muted); font-size: 0.9rem; margin-right: 0.5rem;">[ר"ת: ${item.rashei} | ס"ת: ${item.sofei}]</span>`;
            }
            div.innerHTML = `${v.originalText}<span style="color: var(--accent-gold); font-size: 1rem; font-family: var(--font-sans); margin-right: 0.25rem;">${sourceLabel}</span>${extraInfo}`;
            container.appendChild(div);
        });
    }

    // Tab switching
    const tabs = document.querySelectorAll('.rt-tab');
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            tabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            const target = tab.getAttribute('data-rt-tab');
            document.querySelectorAll('.rt-panel').forEach(panel => {
                panel.style.display = 'none';
            });
            const targetPanel = document.getElementById('rt-panel-' + target);
            if (targetPanel) targetPanel.style.display = 'block';
        });
    });

    // Copy buttons for Rashei & Sofei letters
    const copyRasheiBtn = document.getElementById('rt-copy-rashei-btn');
    if (copyRasheiBtn) {
        copyRasheiBtn.addEventListener('click', () => {
            const txt = document.getElementById('rt-rashei-letters').textContent.trim();
            window.copyPlainText(txt, copyRasheiBtn);
        });
    }

    const copySofeiBtn = document.getElementById('rt-copy-sofei-btn');
    if (copySofeiBtn) {
        copySofeiBtn.addEventListener('click', () => {
            const txt = document.getElementById('rt-sofei-letters').textContent.trim();
            window.copyPlainText(txt, copySofeiBtn);
        });
    }

    // Debounce timer
    let debounceTimer = null;

    input.addEventListener('input', () => {
        const val = input.value.trim();
        
        // Sync shared verse
        State.sharedVerse = val;
        localStorage.setItem('torah_shared_verse', val);

        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
            if (!val) {
                resultsContainer.style.display = 'none';
                return;
            }

            addToHistory('rashei', val);

            const rashei = getRashei(val);
            const sofei = getSofei(val);
            if (!rashei && !sofei) {
                resultsContainer.style.display = 'none';
                return;
            }

            resultsContainer.style.display = 'block';

            // 1. Show rashei teivot + gematria
            const rasheiGem = calculateGematria(rashei);
            document.getElementById('rt-rashei-letters').textContent = rashei;
            document.getElementById('rt-rashei-gematria').textContent = rasheiGem;

            // 2. Show sofei teivot + gematria
            const sofeiGem = calculateGematria(sofei);
            document.getElementById('rt-sofei-letters').textContent = sofei;
            document.getElementById('rt-sofei-gematria').textContent = sofeiGem;

            // Build cache
            ensureCache();

            // 3. Exact rashei matches
            const exactRasheiMatches = State.rtCache.filter(c => c.rashei === rashei);
            renderVerseList(document.getElementById('rt-list-exact-rashei'), exactRasheiMatches);
            updateTabCount('exact-rashei', exactRasheiMatches.length);

            // 4. Exact sofei matches
            const exactSofeiMatches = State.rtCache.filter(c => c.sofei === sofei);
            renderVerseList(document.getElementById('rt-list-exact-sofei'), exactSofeiMatches);
            updateTabCount('exact-sofei', exactSofeiMatches.length);

            // 5. Gematria rashei matches (same gematria value)
            const gematriaRasheiMatches = State.rtCache.filter(c => c.rasheiGematria === rasheiGem);
            renderVerseList(document.getElementById('rt-list-gematria-rashei'), gematriaRasheiMatches);
            updateTabCount('gematria-rashei', gematriaRasheiMatches.length);

            // 6. Gematria sofei matches (same gematria value)
            const gemartriaSofeiMatches = State.rtCache.filter(c => c.sofeiGematria === sofeiGem);
            renderVerseList(document.getElementById('rt-list-gematria-sofei'), gemartriaSofeiMatches);
            updateTabCount('gematria-sofei', gemartriaSofeiMatches.length);

            // 7. Words anagram from rashei
            const wordsRasheiCount = renderWordsAnagramList(document.getElementById('rt-list-words-anagram-rashei'), rashei);
            updateTabCount('words-anagram-rashei', wordsRasheiCount);

            // 8. Words anagram from sofei
            const wordsSofeiCount = renderWordsAnagramList(document.getElementById('rt-list-words-anagram-sofei'), sofei);
            updateTabCount('words-anagram-sofei', wordsSofeiCount);

        }, 400); // 400ms debounce to avoid lag while typing
    });

    function updateTabCount(tabName, count) {
        const tab = document.querySelector(`.rt-tab[data-rt-tab="${tabName}"]`);
        if (tab) {
            const labels = {
                'exact-rashei': '3. ראשי תיבות זהים',
                'exact-sofei': '4. סופי תיבות זהים',
                'gematria-rashei': '5. גימטריה ראשי תיבות',
                'gematria-sofei': '6. גימטריה סופי תיבות',
                'words-anagram-rashei': '7. הרכבת מילים מראשי תיבות',
                'words-anagram-sofei': '8. הרכבת מילים מסופי תיבות'
            };
            tab.textContent = `${labels[tabName]} (${count})`;
        }
    }
}

// --- Anagram Color Categorization Helpers (Global Scope) ---
function normalizeForAnagram(str) {
    if (!str) return '';
    const sofitMap = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
    return str
        .replace(/[\u0591-\u05C7]/g, '')
        .replace(/[\u05BE\u05F3\u05F4\u200D\u200C]/g, '')
        .replace(/[^\u05D0-\u05EA]/g, '')
        .split('')
        .map(ch => sofitMap[ch] || ch)
        .join('');
}

function isSubsequence(sub, str) {
    let subIdx = 0;
    for (let i = 0; i < str.length && subIdx < sub.length; i++) {
        if (str[i] === sub[subIdx]) {
            subIdx++;
        }
    }
    return subIdx === sub.length;
}

function isNearSubsequence(word, source) {
    if (word.length < 3) return false;
    for (let i = 0; i < word.length; i++) {
        const sub = word.slice(0, i) + word.slice(i + 1);
        if (isSubsequence(sub, source)) return true;
    }
    return false;
}

function isNearContiguousForward(word, source) {
    if (word.length < 3) return false;
    // Check 1: removing 1 char from word leaves a contiguous substring in source
    for (let i = 0; i < word.length; i++) {
        const sub = word.slice(0, i) + word.slice(i + 1);
        if (source.includes(sub)) return true;
    }
    // Check 2: contiguous substring of source of length (word.length + 1) matches word with 1 char removed
    const wLen = word.length;
    for (let i = 0; i <= source.length - (wLen + 1); i++) {
        const sSub = source.slice(i, i + wLen + 1);
        for (let j = 0; j < sSub.length; j++) {
            const cand = sSub.slice(0, j) + sSub.slice(j + 1);
            if (cand === word) return true;
        }
    }
    return false;
}

function getAnagramCategory(word, sourceText) {
    const S = normalizeForAnagram(sourceText);
    const W = normalizeForAnagram(word);
    if (!S || !W) return 'default';

    const W_rev = W.split('').reverse().join('');

    // 1. Gold (זהב): Exact contiguous substring forward
    if (S.includes(W)) {
        return 'gold';
    }

    // 2. Silver (כסף): Exact contiguous substring backward
    if (S.includes(W_rev)) {
        return 'silver';
    }

    // 3. Red (אדום): Subsequence forward (with gaps)
    if (isSubsequence(W, S)) {
        return 'red';
    }

    // 4. Pink (ורוד): Subsequence backward (with gaps)
    if (isSubsequence(W_rev, S)) {
        return 'pink';
    }

    // 5. Blue (כחול): Forward with 1 letter out of sequence (contiguous block minus 1 letter)
    if (isNearContiguousForward(W, S)) {
        return 'blue';
    }

    // 6. Green (ירוק): Backward with 1 letter out of sequence (contiguous block minus 1 letter)
    if (isNearContiguousForward(W_rev, S)) {
        return 'green';
    }

    // 7. Orange (כתום): Subsequence forward with 1 letter out of sequence (with gaps)
    if (isNearSubsequence(W, S)) {
        return 'orange';
    }

    // 8. Purple (סגול): Subsequence backward with 1 letter out of sequence (with gaps)
    if (isNearSubsequence(W_rev, S)) {
        return 'purple';
    }

    return 'default';
}

function getAnagramCategoryStyle(category) {
    switch (category) {
        case 'gold':
            return {
                bg: '#fef08a',         // Soft Gold Yellow
                border: '1px solid #eab308',
                color: '#000000',      // Black text
                countColor: '#b45309'  // Gold count
            };
        case 'silver':
            return {
                bg: '#e2e8f0',         // Silver Gray
                border: '1px solid #94a3b8',
                color: '#000000',
                countColor: '#b45309'
            };
        case 'red':
            return {
                bg: '#fca5a5',         // Light Red
                border: '1px solid #ef4444',
                color: '#000000',
                countColor: '#b45309'
            };
        case 'pink':
            return {
                bg: '#fbcfe8',         // Soft Pink
                border: '1px solid #ec4899',
                color: '#000000',
                countColor: '#b45309'
            };
        case 'blue':
            return {
                bg: '#bfdbfe',         // Soft Blue
                border: '1px solid #3b82f6',
                color: '#000000',
                countColor: '#b45309'
            };
        case 'green':
            return {
                bg: '#bbf7d0',         // Soft Green
                border: '1px solid #22c55e',
                color: '#000000',
                countColor: '#b45309'
            };
        case 'orange':
            return {
                bg: '#fed7aa',         // Soft Orange
                border: '1px solid #f97316',
                color: '#000000',
                countColor: '#b45309'
            };
        case 'purple':
            return {
                bg: '#e9d5ff',         // Soft Purple
                border: '1px solid #a855f7',
                color: '#000000',
                countColor: '#b45309'
            };
        default:
            return {
                bg: '#f3f4f6',
                border: '1px solid #cbd5e1',
                color: '#000000',
                countColor: '#b45309'
            };
    }
}

const ANAGRAM_CAT_STORAGE_KEY = 'rt_anagram_enabled_cats_v1';
const ALL_ANAGRAM_CAT_KEYS = ['gold', 'silver', 'red', 'pink', 'blue', 'green', 'orange', 'purple', 'default'];
let _sharedEnabledAnagramCats = null;

function loadEnabledAnagramCats(forceReload) {
    if (_sharedEnabledAnagramCats && !forceReload) return _sharedEnabledAnagramCats;
    let res = null;
    try {
        const raw = localStorage.getItem(ANAGRAM_CAT_STORAGE_KEY);
        if (raw) {
            const arr = JSON.parse(raw);
            if (Array.isArray(arr)) {
                res = new Set(arr.filter(k => ALL_ANAGRAM_CAT_KEYS.includes(k)));
            }
        }
    } catch (e) {}
    _sharedEnabledAnagramCats = res || new Set(ALL_ANAGRAM_CAT_KEYS);
    return _sharedEnabledAnagramCats;
}

function saveEnabledAnagramCats(set) {
    try {
        localStorage.setItem(ANAGRAM_CAT_STORAGE_KEY, JSON.stringify(Array.from(set)));
    } catch (e) {}
}

function getAnagramLegendHtml(enabledSet, countsByCat) {
    const enabled = enabledSet || new Set(ALL_ANAGRAM_CAT_KEYS);
    const items = [
        { key: 'gold', title: 'זהב:', desc: 'אותיות ברצף מלא', bg: '#fef08a', border: '#eab308', textCol: '#b45309' },
        { key: 'silver', title: 'כסף:', desc: 'אותיות ברצף (הפוך)', bg: '#e2e8f0', border: '#94a3b8', textCol: '#475569' },
        { key: 'red', title: 'אדום:', desc: 'אותיות כסדרן (עם דילוגים)', bg: '#fca5a5', border: '#ef4444', textCol: '#dc2626' },
        { key: 'pink', title: 'ורוד:', desc: 'אותיות כסדרן הפוך (דילוגים)', bg: '#fbcfe8', border: '#ec4899', textCol: '#db2777' },
        { key: 'blue', title: 'כחול:', desc: 'ברצף מלבד אות אחת', bg: '#bfdbfe', border: '#3b82f6', textCol: '#2563eb' },
        { key: 'green', title: 'ירוק:', desc: 'ברצף הפוך מלבד אות אחת', bg: '#bbf7d0', border: '#22c55e', textCol: '#16a34a' },
        { key: 'orange', title: 'כתום:', desc: 'אותיות כסדרן (דילוגים) מלבד אות אחת', bg: '#fed7aa', border: '#f97316', textCol: '#ea580c' },
        { key: 'purple', title: 'סגול:', desc: 'אותיות הפוך (דילוגים) מלבד אות אחת', bg: '#e9d5ff', border: '#a855f7', textCol: '#9333ea' }
    ];
    if (countsByCat && countsByCat.default > 0) {
        items.push({ key: 'default', title: 'אחר:', desc: 'ללא סיווג מיוחד', bg: '#f3f4f6', border: '#cbd5e1', textCol: '#64748b' });
    }
    const btnsHtml = items.map(it => {
        const isOn = enabled.has(it.key);
        const cnt = countsByCat ? (countsByCat[it.key] || 0) : null;
        const cntHtml = cnt !== null ? `<span class="anagram-cat-count">${cnt}</span>` : '';
        return `
            <button type="button" class="anagram-cat-toggle${isOn ? '' : ' is-off'}" data-cat-key="${it.key}" aria-pressed="${isOn ? 'true' : 'false'}" style="--cat-border: ${it.border};" title="לחץ להדלקה או כיבוי של קטגוריית ${it.title}">
                <span style="width: 14px; height: 14px; border-radius: 3px; background: ${it.bg}; border: 1px solid ${it.border}; display: inline-block; flex-shrink: 0;"></span>
                <strong style="color: ${it.textCol};">${it.title}</strong>
                <span>${it.desc}</span>
                ${cntHtml}
            </button>
        `;
    }).join('');

    return `
        <div class="anagram-color-legend" style="background: var(--bg-secondary); border: 1px solid var(--border-gold); border-radius: var(--border-radius-md); padding: 0.75rem 1rem; margin-bottom: 1rem; font-family: var(--font-sans); font-size: 0.85rem;">
            <div class="anagram-legend-header">
                <div style="font-weight: bold; color: var(--accent-gold); display: flex; align-items: center; gap: 0.4rem;">
                    <i class="fa-solid fa-palette"></i> מקרא סיווג צבעי המילים (ממוין לפי סדר חשיבות — לחץ לסינון):
                </div>
                <div class="anagram-legend-actions">
                    <button type="button" class="anagram-legend-action-btn" data-cat-action="all">הדלק הכל</button>
                    <button type="button" class="anagram-legend-action-btn" data-cat-action="none">כבה הכל</button>
                </div>
            </div>
            <div style="display: flex; flex-wrap: wrap; gap: 0.45rem 0.55rem; align-items: center;">
                ${btnsHtml}
            </div>
        </div>
    `;
}

function bindAnagramLegendToggles(legendEl, enabledSet, onChange) {
    if (!legendEl || !enabledSet) return;
    legendEl._onAnagramCatChange = onChange;
    const syncAllLegends = () => {
        document.querySelectorAll('.anagram-color-legend').forEach(el => {
            el.querySelectorAll('[data-cat-key]').forEach(btn => {
                const k = btn.getAttribute('data-cat-key');
                const isOn = enabledSet.has(k);
                btn.classList.toggle('is-off', !isOn);
                btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
            });
            if (typeof el._onAnagramCatChange === 'function') {
                el._onAnagramCatChange();
            }
        });
    };
    legendEl.querySelectorAll('[data-cat-key]').forEach(btn => {
        btn.addEventListener('click', () => {
            const k = btn.getAttribute('data-cat-key');
            if (enabledSet.has(k)) enabledSet.delete(k);
            else enabledSet.add(k);
            saveEnabledAnagramCats(enabledSet);
            syncAllLegends();
        });
    });
    const allBtn = legendEl.querySelector('[data-cat-action="all"]');
    if (allBtn) {
        allBtn.addEventListener('click', () => {
            ALL_ANAGRAM_CAT_KEYS.forEach(k => enabledSet.add(k));
            saveEnabledAnagramCats(enabledSet);
            syncAllLegends();
        });
    }
    const noneBtn = legendEl.querySelector('[data-cat-action="none"]');
    if (noneBtn) {
        noneBtn.addEventListener('click', () => {
            enabledSet.clear();
            saveEnabledAnagramCats(enabledSet);
            syncAllLegends();
        });
    }
}

const ANAGRAM_CATEGORIES_CONFIG = [
    { key: 'gold', name: 'זהב: אותיות ברצף מלא', dotBorder: '#eab308', dotBg: '#fef08a' },
    { key: 'silver', name: 'כסף: אותיות ברצף (הפוך)', dotBorder: '#94a3b8', dotBg: '#e2e8f0' },
    { key: 'red', name: 'אדום: אותיות כסדרן (עם דילוגים)', dotBorder: '#ef4444', dotBg: '#fca5a5' },
    { key: 'pink', name: 'ורוד: אותיות כסדרן הפוך (דילוגים)', dotBorder: '#ec4899', dotBg: '#fbcfe8' },
    { key: 'blue', name: 'כחול: ברצף מלבד אות אחת', dotBorder: '#3b82f6', dotBg: '#bfdbfe' },
    { key: 'green', name: 'ירוק: ברצף הפוך מלבד אות אחת', dotBorder: '#22c55e', dotBg: '#bbf7d0' },
    { key: 'orange', name: 'כתום: אותיות כסדרן (דילוגים) מלבד אות אחת', dotBorder: '#f97316', dotBg: '#fed7aa' },
    { key: 'purple', name: 'סגול: אותיות הפוך (דילוגים) מלבד אות אחת', dotBorder: '#a855f7', dotBg: '#e9d5ff' },
    { key: 'default', name: 'אחר: ללא סיווג מיוחד', dotBorder: '#cbd5e1', dotBg: '#f3f4f6' }
];

const categoryRank = {
    'gold': 1,
    'silver': 2,
    'red': 3,
    'pink': 4,
    'blue': 5,
    'green': 6,
    'orange': 7,
    'purple': 8,
    'default': 9
};

// Helper function to render anagram cards either by length or by category
function renderAnagramCards(cardsContainer, matches, sourceText, sortMode, onPillClick) {
    cardsContainer.innerHTML = '';
    
    if (sortMode === 'category') {
        // Group by category
        const groupsByCat = {};
        ANAGRAM_CATEGORIES_CONFIG.forEach(c => { groupsByCat[c.key] = []; });
        
        matches.forEach(item => {
            const cat = getAnagramCategory(item.word, sourceText);
            if (!groupsByCat[cat]) groupsByCat[cat] = [];
            groupsByCat[cat].push(item);
        });

        ANAGRAM_CATEGORIES_CONFIG.forEach(catConfig => {
            const wordsInGroup = groupsByCat[catConfig.key];
            if (!wordsInGroup || wordsInGroup.length === 0) return;

            // Sort words within category: length descending, then occurrence count descending, then alphabetical
            wordsInGroup.sort((a, b) => {
                if (b.length !== a.length) {
                    return b.length - a.length;
                }
                if (b.count !== a.count) {
                    return b.count - a.count;
                }
                return a.word.localeCompare(b.word, 'he');
            });

            const groupCard = document.createElement('div');
            groupCard.className = 'anagram-length-group';
            groupCard.style.cssText = "background: var(--bg-secondary); border: 1px solid var(--border-gold); border-radius: var(--border-radius-md); padding: 1rem 1.25rem; margin-bottom: 1rem;";

            const header = document.createElement('h4');
            header.style.cssText = "color: var(--accent-gold); margin: 0 0 0.75rem 0; font-size: 1.1rem; border-bottom: 1px solid var(--border-color); padding-bottom: 0.4rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem;";
            header.innerHTML = `
                <span style="display: inline-flex; align-items: center; gap: 0.5rem;">
                    <span style="width: 14px; height: 14px; border-radius: 3px; background: ${catConfig.dotBg}; border: 1px solid ${catConfig.dotBorder}; display: inline-block;"></span>
                    <span>${catConfig.name}</span>
                </span>
                <span style="font-size: 0.85rem; background: rgba(var(--accent-gold-rgb), 0.18); color: var(--accent-gold); padding: 0.1rem 0.6rem; border-radius: 12px; font-weight: bold;">
                    ${wordsInGroup.length} מילים
                </span>
            `;
            groupCard.appendChild(header);

            const wordsList = document.createElement('div');
            wordsList.style.cssText = "display: flex; flex-wrap: wrap; gap: 0.4rem 0.6rem; font-family: var(--font-sans);";

            wordsInGroup.forEach(item => {
                const category = catConfig.key;
                const st = getAnagramCategoryStyle(category);

                const pill = document.createElement('span');
                pill.className = 'anagram-word-pill';
                pill.title = `לחץ לחיפוש '${item.word}' במאגר הפסוקים`;
                pill.style.cssText = `cursor: pointer; padding: 0.35rem 0.7rem; border: ${st.border}; background: ${st.bg}; color: ${st.color}; border-radius: var(--border-radius-sm); font-size: 1.05rem; transition: all 0.2s; display: inline-flex; align-items: center; gap: 0.4rem; font-weight: 600;`;
                pill.innerHTML = `<span>${item.word}</span> <strong style="color: ${st.countColor}; font-size: 0.9rem; font-weight: 800;">(${item.count.toLocaleString('he-IL')})</strong>`;

                pill.addEventListener('mouseenter', () => {
                    pill.style.transform = 'translateY(-1px)';
                    pill.style.boxShadow = '0 3px 10px rgba(0,0,0,0.3)';
                });
                pill.addEventListener('mouseleave', () => {
                    pill.style.transform = 'none';
                    pill.style.boxShadow = 'none';
                });

                if (onPillClick) {
                    pill.addEventListener('click', () => onPillClick(item));
                }

                wordsList.appendChild(pill);
            });

            groupCard.appendChild(wordsList);
            cardsContainer.appendChild(groupCard);
        });
    } else {
        // Group by length (default)
        const groupsByLength = {};
        matches.forEach(item => {
            if (!groupsByLength[item.length]) {
                groupsByLength[item.length] = [];
            }
            groupsByLength[item.length].push(item);
        });

        const sortedLengths = Object.keys(groupsByLength).map(Number).sort((a, b) => b - a);

        sortedLengths.forEach(len => {
            const wordsInGroup = groupsByLength[len];
            
            // Sort words within group: category rank first, then occurrence count descending, then alphabetical
            wordsInGroup.sort((a, b) => {
                const catA = getAnagramCategory(a.word, sourceText);
                const catB = getAnagramCategory(b.word, sourceText);
                const rankA = categoryRank[catA] || 9;
                const rankB = categoryRank[catB] || 9;

                if (rankA !== rankB) {
                    return rankA - rankB;
                }
                if (b.count !== a.count) {
                    return b.count - a.count;
                }
                return a.word.localeCompare(b.word, 'he');
            });

            const groupCard = document.createElement('div');
            groupCard.className = 'anagram-length-group';
            groupCard.style.cssText = "background: var(--bg-secondary); border: 1px solid var(--border-gold); border-radius: var(--border-radius-md); padding: 1rem 1.25rem; margin-bottom: 1rem;";

            const header = document.createElement('h4');
            header.style.cssText = "color: var(--accent-gold); margin: 0 0 0.75rem 0; font-size: 1.1rem; border-bottom: 1px solid var(--border-color); padding-bottom: 0.4rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem;";
            header.innerHTML = `
                <span><i class="fa-solid fa-font"></i> מילים בנות ${len} אותיות</span>
                <span style="font-size: 0.85rem; background: rgba(var(--accent-gold-rgb), 0.18); color: var(--accent-gold); padding: 0.1rem 0.6rem; border-radius: 12px; font-weight: bold;">
                    ${wordsInGroup.length} מילים
                </span>
            `;
            groupCard.appendChild(header);

            const wordsList = document.createElement('div');
            wordsList.style.cssText = "display: flex; flex-wrap: wrap; gap: 0.4rem 0.6rem; font-family: var(--font-sans);";

            wordsInGroup.forEach(item => {
                const category = getAnagramCategory(item.word, sourceText);
                const st = getAnagramCategoryStyle(category);

                const pill = document.createElement('span');
                pill.className = 'anagram-word-pill';
                pill.title = `לחץ לחיפוש '${item.word}' במאגר הפסוקים`;
                pill.style.cssText = `cursor: pointer; padding: 0.35rem 0.7rem; border: ${st.border}; background: ${st.bg}; color: ${st.color}; border-radius: var(--border-radius-sm); font-size: 1.05rem; transition: all 0.2s; display: inline-flex; align-items: center; gap: 0.4rem; font-weight: 600;`;
                pill.innerHTML = `<span>${item.word}</span> <strong style="color: ${st.countColor}; font-size: 0.9rem; font-weight: 800;">(${item.count.toLocaleString('he-IL')})</strong>`;

                pill.addEventListener('mouseenter', () => {
                    pill.style.transform = 'translateY(-1px)';
                    pill.style.boxShadow = '0 3px 10px rgba(0,0,0,0.3)';
                });
                pill.addEventListener('mouseleave', () => {
                    pill.style.transform = 'none';
                    pill.style.boxShadow = 'none';
                });

                if (onPillClick) {
                    pill.addEventListener('click', () => onPillClick(item));
                }

                wordsList.appendChild(pill);
            });

            groupCard.appendChild(wordsList);
            cardsContainer.appendChild(groupCard);
        });
    }
}

// Render word anagram pills grouped by length or category
function renderWordsAnagramList(container, letterString) {
    container.innerHTML = '';
    container._anagramWords = [];
    if (!letterString) {
        container.innerHTML = '<div class="empty-state" style="padding: 1.5rem 0;"><p>אין אותיות לחישוב.</p></div>';
        return 0;
    }

    const counts = getHebrewLetterCounts(letterString);
    const totalLetters = Object.values(counts).reduce((a, b) => a + b, 0);
    if (totalLetters < 3) {
        container.innerHTML = '<div class="empty-state" style="padding: 1.5rem 0;"><p>נדרשות לפחות 3 אותיות להרכבת מילים.</p></div>';
        return 0;
    }

    const corpus = ensureTanakhWordCorpus();
    const matches = [];

    for (let item of corpus) {
        if (item.length >= 3 && item.length <= totalLetters) {
            if (canFormWordFromCounts(item.normCounts, counts)) {
                matches.push(item);
            }
        }
    }

    container._anagramWords = matches.map(m => m.word);

    if (matches.length === 0) {
        container.innerHTML = '<div class="empty-state" style="padding: 1.5rem 0;"><p>לא נמצאו מילים במאגר התנ"ך בנות 3 אותיות ומעלה שניתן להרכיב מאותיות אלו.</p></div>';
        return 0;
    }

    const countsByCat = {};
    ALL_ANAGRAM_CAT_KEYS.forEach(k => { countsByCat[k] = 0; });
    matches.forEach(m => {
        const cat = getAnagramCategory(m.word, letterString);
        m._anagramCat = cat;
        countsByCat[cat] = (countsByCat[cat] || 0) + 1;
    });
    const enabledCats = loadEnabledAnagramCats();
    const getFilteredMatches = () => matches.filter(m => enabledCats.has(m._anagramCat || getAnagramCategory(m.word, letterString)));

    // Add interactive legend at top of container
    const legendWrap = document.createElement('div');
    legendWrap.innerHTML = getAnagramLegendHtml(enabledCats, countsByCat);
    const legendEl = legendWrap.firstElementChild;
    container.appendChild(legendEl);

    // Sort Mode controls
    let sortMode = container._anagramSortMode || 'length';

    const controlsDiv = document.createElement('div');
    controlsDiv.className = 'anagram-sort-controls';
    controlsDiv.style.cssText = "display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.75rem; margin-bottom: 1rem; background: var(--bg-primary); border: 1px solid var(--border-gold); padding: 0.45rem 0.85rem; border-radius: var(--border-radius-sm);";
    
    controlsDiv.innerHTML = `
        <div style="font-weight: bold; color: var(--accent-gold); font-size: 0.85rem; display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap;">
            <span><i class="fa-solid fa-arrow-down-a-z"></i> תצוגת סידור:</span>
            <span class="anagram-visible-count" style="font-size: 0.8rem; color: var(--text-muted); font-weight: 600;"></span>
        </div>
        <div style="display: flex; gap: 0.4rem; flex-wrap: wrap; align-items: center;">
            <button type="button" class="category-tab anagram-sort-btn-len ${sortMode === 'length' ? 'active' : ''}" style="padding: 0.25rem 0.65rem; font-size: 0.82rem;">
                <i class="fa-solid fa-text-width"></i> לפי כמות אותיות
            </button>
            <button type="button" class="category-tab anagram-sort-btn-cat ${sortMode === 'category' ? 'active' : ''}" style="padding: 0.25rem 0.65rem; font-size: 0.82rem;">
                <i class="fa-solid fa-palette"></i> לפי קטגוריות
            </button>
            <button type="button" class="category-tab anagram-copy-btn" style="padding: 0.25rem 0.65rem; font-size: 0.82rem; color: var(--accent-gold); border-color: var(--border-gold); margin-right: 0.35rem; cursor: pointer;">
                <i class="fa-solid fa-copy"></i> העתק תוצאות
            </button>
        </div>
    `;
    container.appendChild(controlsDiv);

    const cardsContainer = document.createElement('div');
    cardsContainer.className = 'anagram-cards-container';
    container.appendChild(cardsContainer);

    function onPillClick(item) {
        if (typeof showUvaDetailQuery === 'function') {
            showUvaDetailQuery(item.word);
        } else {
            const wordSearchInput = document.getElementById('word-search-input');
            if (wordSearchInput) {
                wordSearchInput.value = item.word;
                switchView('word-repetition-view');
                document.querySelectorAll('.nav-link').forEach(link => {
                    if (link.getAttribute('data-target') === 'word-repetition-view') {
                        link.classList.add('active');
                    } else {
                        link.classList.remove('active');
                    }
                });
                wordSearchInput.dispatchEvent(new Event('input'));
            }
        }
    }

    function updateView() {
        const filtered = getFilteredMatches();
        container._anagramWords = filtered.map(m => m.word);
        controlsDiv.querySelector('.anagram-sort-btn-len').classList.toggle('active', sortMode === 'length');
        controlsDiv.querySelector('.anagram-sort-btn-cat').classList.toggle('active', sortMode === 'category');
        const visEl = controlsDiv.querySelector('.anagram-visible-count');
        if (visEl) visEl.textContent = `(מוצגות ${filtered.length} מתוך ${matches.length} מילים)`;
        const copyEl = controlsDiv.querySelector('.anagram-copy-btn');
        if (copyEl) copyEl.innerHTML = `<i class="fa-solid fa-copy"></i> העתק תוצאות (${filtered.length})`;
        if (filtered.length === 0) {
            cardsContainer.innerHTML = '<div class="empty-state" style="padding: 1.25rem 0;"><p>כל הקטגוריות מכובות — בחר קטגוריה אחת או יותר במקרא למעלה להצגה והעתקה.</p></div>';
            return;
        }
        renderAnagramCards(cardsContainer, filtered, letterString, sortMode, onPillClick);
    }

    bindAnagramLegendToggles(legendEl, enabledCats, updateView);

    controlsDiv.querySelector('.anagram-sort-btn-len').addEventListener('click', () => {
        sortMode = 'length';
        container._anagramSortMode = 'length';
        updateView();
    });

    controlsDiv.querySelector('.anagram-sort-btn-cat').addEventListener('click', () => {
        sortMode = 'category';
        container._anagramSortMode = 'category';
        updateView();
    });

    controlsDiv.querySelector('.anagram-copy-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        const filtered = getFilteredMatches();
        if (filtered.length === 0) return;
        let plainText = '';
        if (sortMode === 'category') {
            const groupsByCat = {};
            ANAGRAM_CATEGORIES_CONFIG.forEach(c => { groupsByCat[c.key] = []; });
            filtered.forEach(it => {
                const cat = it._anagramCat || getAnagramCategory(it.word, letterString);
                if (!groupsByCat[cat]) groupsByCat[cat] = [];
                groupsByCat[cat].push(it);
            });
            const sections = [];
            ANAGRAM_CATEGORIES_CONFIG.forEach(catConfig => {
                const list = groupsByCat[catConfig.key];
                if (!list || list.length === 0) return;
                sections.push(list.map(w => w.word).join(', '));
            });
            plainText = sections.join('\n');
        } else {
            const groupsByLength = {};
            filtered.forEach(it => {
                if (!groupsByLength[it.length]) groupsByLength[it.length] = [];
                groupsByLength[it.length].push(it);
            });
            const sortedLens = Object.keys(groupsByLength).map(Number).sort((a, b) => b - a);
            const sections = [];
            sortedLens.forEach(l => {
                const list = groupsByLength[l];
                sections.push(list.map(w => w.word).join(', '));
            });
            plainText = sections.join('\n');
        }
        window.copyPlainText(plainText, controlsDiv.querySelector('.anagram-copy-btn'));
    });

    updateView();

    return matches.length;
}

// --- Auto Verse Analysis ---
function runAutoAnalysis(text, containerId) {
    const box = document.getElementById(containerId);
    if (!box) return;
    
    if (!text || !State.tanakhVerses || State.tanakhVerses.length === 0) {
        box.style.display = 'none';
        return;
    }
    
    // 1. Gematria
    const cleanTextForGematria = stripNikud(text).replace(/[^א-ת\s]/g, "").replace(/\s+/g, " ").trim();
    if (!cleanTextForGematria) {
        box.style.display = 'none';
        return;
    }
    const gVal = calculateGematria(text);
    const gMatches = State.tanakhVerses.filter(v => v.gematria === gVal);
    let gHtml = '';
    if (gMatches.length > 1) {
        const dMatches = gMatches.slice(0, 50);
        gHtml = dMatches.map(v => 
            `<div style="margin-bottom: 0.5rem; padding-bottom: 0.5rem; border-bottom: 1px solid var(--border-color);">
                <strong>${v.bookHeb} ${numberToHebrew(v.chapter)}, ${numberToHebrew(v.verse)}:</strong> ${v.originalText}
            </div>`
        ).join('') + (gMatches.length > 50 ? `<div style="text-align:center; color:var(--text-muted); font-size:0.9rem;">...ועוד ${gMatches.length - 50} תוצאות</div>` : '');
    } else {
        gHtml = 'לא נמצאו פסוקים נוספים עם גימטריה זהה בכל התנ"ך.';
    }
    
    // 2. Word Repetition (Singles, Pairs, Triplets, Quadruplets)
    const cleanWords = cleanTextForGematria.split(' ').filter(w => w.length > 0);
    let repHtml = '';
    
    const nGrams = [];
    for (let n = 1; n <= 4; n++) {
        for (let i = 0; i <= cleanWords.length - n; i++) {
            nGrams.push(cleanWords.slice(i, i + n).join(' '));
        }
    }
    
    const uniqueGrams = [...new Set(nGrams)];
    uniqueGrams.forEach(gram => {
        if (gram.length < 2) return;
        const regex = new RegExp('(^|[^א-ת])' + gram + '($|[^א-ת])');
        const count = State.tanakhVerses.filter(v => regex.test(v.cleanText)).length;
        if (count >= 2 && count <= 6) {
            repHtml += `<span style="padding: 0.3rem 0.6rem; border-radius: 4px; background: #ffe3e3; border: 2px solid #ff8787; font-weight: 900; color: #c92a2a; margin: 0.2rem; display: inline-block; cursor: pointer;" title="מופיע ${count} פעמים בתנ״ך" onclick="if(window.showUvaDetailQuery){showUvaDetailQuery('${gram}');}else{document.querySelector('[data-target=\\'word-repetition-view\\']').click();setTimeout(()=>{document.getElementById('word-search-input').value='${gram}';document.getElementById('word-search-input').dispatchEvent(new Event('input'));},100);}">${gram} (${count})</span>`;
        }
    });
    
    // 3. RT/ST
    function convertSofit(c) {
        const m = {'ם':'מ', 'ן':'נ', 'ץ':'צ', 'ף':'פ', 'ך':'כ'};
        return m[c] || c;
    }
    const cleanWordList = cleanWords.filter(w => w.length > 0);
    const rt = cleanWordList.map(w => w[0]).join('');
    const st = cleanWordList.map(w => convertSofit(w[w.length - 1])).join('');
    
    const rtScore = calculateGematria(rt);
    const stScore = calculateGematria(st);
    
    const rtExact = State.tanakhVerses.filter(v => v.rashei === rt).length;
    const stExact = State.tanakhVerses.filter(v => v.sofei === st).length;
    
    box.innerHTML = `
        <h3 style="margin-bottom: 1rem; color: var(--accent-gold); text-align: center; font-size: 1.3rem;"><i class="fa-solid fa-wand-magic-sparkles"></i> ניתוח אוטומטי לפסוק</h3>
        
        <!-- Gematria Auto -->
        <div style="margin-bottom: 1.5rem;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem; flex-wrap: wrap; gap: 0.5rem;">
                <h4 style="margin: 0;"><i class="fa-solid fa-calculator"></i> גימטריה: <span style="color: var(--accent-gold);">${gVal} (${numberToHebrew(gVal)})</span></h4>
                ${gMatches.length > 0 ? `<button type="button" class="category-tab" onclick="const lines = State.tanakhVerses.filter(v => v.gematria === ${gVal}).map(v => v.originalText + ' (' + v.bookHeb + ' ' + numberToHebrew(v.chapter) + ',' + numberToHebrew(v.verse) + ')').join('\\n'); window.copyPlainText(lines, this);" style="padding: 0.2rem 0.55rem; font-size: 0.78rem; cursor: pointer; color: var(--accent-gold); border-color: var(--border-gold);"><i class="fa-solid fa-copy"></i> העתק פסוקים</button>` : ''}
            </div>
            <div style="max-height: 200px; overflow-y: auto; background: var(--bg-secondary); padding: 1rem; border-radius: var(--border-radius-md); font-size: 0.9rem;">
                ${gHtml}
            </div>
        </div>
        
        <!-- Repetition Auto -->
        ${repHtml ? `
        <div style="margin-bottom: 1.5rem;">
            <h4 style="margin-bottom: 0.5rem;"><i class="fa-solid fa-arrows-rotate"></i> חזרת מילים (2-6 מופעים בכל התנ"ך)</h4>
            <div style="display: flex; gap: 0.5rem; flex-wrap: wrap; background: var(--bg-secondary); padding: 1rem; border-radius: var(--border-radius-md);">
                ${repHtml}
            </div>
        </div>
        ` : ''}
        
        <!-- RT/ST Auto -->
        <div>
            <h4 style="margin-bottom: 0.5rem;"><i class="fa-solid fa-spell-check"></i> ראשי וסופי תיבות</h4>
            <div style="background: var(--bg-secondary); padding: 1rem; border-radius: var(--border-radius-md); font-size: 0.9rem;">
                <div style="margin-bottom: 0.75rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem;">
                    <div>
                        <strong>ראשי תיבות:</strong> <span style="color:var(--accent-gold); font-size:1.1rem; font-weight:bold;">${rt}</span> 
                        <span style="font-size:0.85rem; color:var(--text-muted);">(גימטריה: ${rtScore} | פסוקים זהים: ${rtExact})</span>
                    </div>
                    ${rt ? `<button type="button" class="category-tab" onclick="window.copyPlainText('${rt}', this);" style="padding: 0.15rem 0.5rem; font-size: 0.75rem; cursor: pointer; color: var(--accent-gold); border-color: var(--border-gold);"><i class="fa-solid fa-copy"></i> העתק</button>` : ''}
                </div>
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem;">
                    <div>
                        <strong>סופי תיבות:</strong> <span style="color:var(--accent-gold); font-size:1.1rem; font-weight:bold;">${st}</span> 
                        <span style="font-size:0.85rem; color:var(--text-muted);">(גימטריה: ${stScore} | פסוקים זהים: ${stExact})</span>
                    </div>
                    ${st ? `<button type="button" class="category-tab" onclick="window.copyPlainText('${st}', this);" style="padding: 0.15rem 0.5rem; font-size: 0.75rem; cursor: pointer; color: var(--accent-gold); border-color: var(--border-gold);"><i class="fa-solid fa-copy"></i> העתק</button>` : ''}
                </div>
            </div>
        </div>
    `;
    box.style.display = 'block';
}

// --- View 11: Unified Verse Analysis ---
function initUnifiedAnalysis() {
    const input = document.getElementById('uva-input');
    const resultsContainer = document.getElementById('uva-results');
    if (!input || !resultsContainer) return;

    let currentRedRepItems = [];

    // Local RT/ST helpers
    const sofitMap = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
    function toRegularLetter(ch) { return sofitMap[ch] || ch; }
    function getRasheiLocal(txt) {
        const clean = txt
            .replace(/[\u0591-\u05C7]/g, '')
            .replace(/[\u05BE\u05F3\u05F4\u200D\u200C]/g, ' ')
            .replace(/[^\u05D0-\u05EA\s]/g, '')
            .replace(/\s+/g, ' ').trim();
        return clean ? clean.split(' ').filter(w => w.length > 0).map(w => w[0]).join('') : '';
    }
    function getSofeiLocal(txt) {
        const clean = txt
            .replace(/[\u0591-\u05C7]/g, '')
            .replace(/[\u05BE\u05F3\u05F4\u200D\u200C]/g, ' ')
            .replace(/[^\u05D0-\u05EA\s]/g, '')
            .replace(/\s+/g, ' ').trim();
        return clean ? clean.split(' ').filter(w => w.length > 0).map(w => toRegularLetter(w[w.length - 1])).join('') : '';
    }
    function sortLettersLocal(str) { return str.split('').sort().join(''); }
    function ensureCacheLocal() {
        const CACHE_VER = 2;
        if (State.rtCache && State.rtCache.length === State.tanakhVerses.length && State.rtCacheVersion === CACHE_VER) return;
        State.rtCacheVersion = CACHE_VER;
        State.rtCache = State.tanakhVerses.map(v => {
            const r = getRasheiLocal(v.originalText);
            const s = getSofeiLocal(v.originalText);
            return {
                verse: v,
                rashei: r,
                sofei: s,
                rasheiSorted: sortLettersLocal(r),
                sofeiSorted: sortLettersLocal(s),
                rasheiGematria: calculateGematria(r),
                sofeiGematria: calculateGematria(s)
            };
        });
    }

    // Detail Panel Helpers
    window.showUvaDetailVerseByCoord = function(bookHeb, chapter, verse) {
        const v = State.tanakhVerses.find(x => x.bookHeb === bookHeb && x.chapter === chapter && x.verse === verse);
        if (v) {
            showUvaDetailVerse(v);
        }
    };

    function showUvaDetailVerse(v) {
        const panel = document.getElementById('uva-detail-panel');
        const titleEl = document.getElementById('uva-detail-title');
        const contentEl = document.getElementById('uva-detail-content');
        if (!panel || !titleEl || !contentEl) return;

        const sourceText = formatVerseSource(v, false);
        const versePlain = v.originalText || v.verseText;
        titleEl.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center; width: 100%;">
                <span><i class="fa-solid fa-book-open"></i> פירוט לפסוק: ${sourceText}</span>
                <button type="button" class="category-tab uva-detail-copy-btn" style="padding: 0.2rem 0.6rem; font-size: 0.8rem; cursor: pointer; color: var(--accent-gold); border-color: var(--border-gold);">
                    <i class="fa-solid fa-copy"></i> העתק
                </button>
            </div>
        `;
        const uvaCopyBtn = titleEl.querySelector('.uva-detail-copy-btn');
        if (uvaCopyBtn) {
            uvaCopyBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                window.copyPlainText(`${versePlain} (${sourceText})`, uvaCopyBtn);
            });
        }

        const insight = findInsightByCoordinate(v.bookHeb, v.chapter, v.verse);
        let innerHtml = `
            <div style="font-family: var(--font-serif); font-size: 1.45rem; line-height: 1.8; text-align: center; margin-bottom: 1.5rem; padding: 1rem; border-right: 3px solid var(--border-gold); background: rgba(var(--accent-gold-rgb), 0.03); color: var(--text-primary);">
                ${v.originalText || v.verseText}
            </div>
            <div style="font-size: 0.95rem; color: var(--text-muted); text-align: center; margin-bottom: 2rem; display: flex; justify-content: center; gap: 1.5rem; flex-wrap: wrap; align-items: center;">
                <span>גימטריה של הפסוק: <strong style="color: var(--accent-gold); font-size: 1.1rem;">${v.gematria || calculateGematria(v.originalText)}</strong></span>
                ${v.parasha ? `<span style="background: rgba(var(--accent-gold-rgb), 0.12); padding: 0.25rem 0.75rem; border-radius: 6px; border: 1px solid var(--border-gold);"><i class="fa-solid fa-scroll"></i> פרשת <strong>${v.parasha}</strong> • עליית <strong>${v.aliyahName || 'ראשון'}</strong>${v.isMaftir ? ' [מפטיר]' : ''}</span>` : ''}
            </div>
        `;

        if (insight) {
            innerHtml += `
                <div style="border-top: 1px solid var(--border-color); padding-top: 1.5rem;">
                    <div style="display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 1rem; flex-wrap: wrap;">
                        <h4 style="font-size: 1.5rem; color: var(--text-primary); margin: 0;">${insight.title || 'ביאור לפסוק'}</h4>
                        <span style="font-size: 0.9rem; color: var(--text-muted);">נכתב ע"י: <strong>${insight.author || 'מחבר'}</strong> | קטגוריה: <strong>${insight.category || 'תורה'}</strong></span>
                    </div>
                    
                    <div style="display: flex; flex-direction: column; gap: 1.5rem; margin-top: 1.5rem; color: var(--text-primary);">
                        ${insight.peshat ? `<div><strong style="color:var(--accent-gold); display:block; margin-bottom:0.25rem;">[פ] פשט:</strong><div style="font-family:var(--font-serif); font-size:1.15rem; line-height:1.7;">${insight.peshat}</div></div>` : ''}
                        ${insight.derash ? `<div><strong style="color:var(--accent-gold); display:block; margin-bottom:0.25rem;">[ד] דרש:</strong><div style="font-family:var(--font-serif); font-size:1.15rem; line-height:1.7;">${insight.derash}</div></div>` : ''}
                        ${insight.remez ? `<div><strong style="color:var(--accent-gold); display:block; margin-bottom:0.25rem;">[ר] רמז:</strong><div style="font-family:var(--font-serif); font-size:1.15rem; line-height:1.7;">${insight.remez}</div></div>` : ''}
                        ${insight.sod ? `<div><strong style="color:var(--accent-gold); display:block; margin-bottom:0.25rem;">[ס] סוד:</strong><div style="font-family:var(--font-serif); font-size:1.15rem; line-height:1.7;">${insight.sod}</div></div>` : ''}
                        ${insight.general ? `<div><strong style="color:var(--accent-gold); display:block; margin-bottom:0.25rem;">ביאור כללי:</strong><div style="font-family:var(--font-serif); font-size:1.15rem; line-height:1.7;">${insight.general}</div></div>` : ''}
                        ${insight.toda ? `<div style="background: rgba(var(--accent-gold-rgb), 0.05); padding: 1rem; border-radius: var(--border-radius-sm); border: 1px dashed var(--border-gold);"><strong style="color:var(--accent-gold); display:block; margin-bottom:0.25rem;"><i class="fa-solid fa-scroll"></i> תודה ה':</strong><div style="font-family:var(--font-serif); font-size:1.1rem; line-height:1.6; font-style:italic;">${insight.toda}</div></div>` : ''}
                    </div>
                </div>
            `;
        } else {
            innerHtml += `
                <div style="text-align: center; padding: 2rem 0; color: var(--text-muted);">
                    <i class="fa-solid fa-pen-fancy" style="font-size: 2rem; color: var(--border-gold); margin-bottom: 1rem; display: block;"></i>
                    <p style="font-size: 1.1rem; margin-bottom: 0.75rem;">לא נכתב עדיין פירוש לפסוק זה במערכת.</p>
                    <button onclick="document.getElementById('edit-verse').value='${v.bookHeb} ${v.chapter}, ${v.verse}'; document.getElementById('edit-verse').dispatchEvent(new Event('blur')); switchView('scribe-desk-view'); document.querySelectorAll('.nav-link').forEach(link => { if (link.getAttribute('data-target')==='scribe-desk-view') link.classList.add('active'); else link.classList.remove('active'); });" class="primary-btn" style="padding: 0.5rem 1.25rem; font-size: 0.95rem;"><i class="fa-solid fa-feather"></i> כתוב חידוש לפסוק זה</button>
                </div>
            `;
        }

        innerHtml += `<div id="uva-detail-chazal-box" class="chazal-xref-section-wrap" style="margin-top: 1.5rem; border-top: 1px solid var(--border-color); padding-top: 1.25rem;">
            <h4 style="color: var(--accent-gold); margin: 0 0 0.75rem 0; font-size: 1.15rem;"><i class="fa-solid fa-diagram-project"></i> הצלבות חז״ל ומקורות לפסוק</h4>
            <div id="uva-detail-chazal-inner"></div>
        </div>`;

        contentEl.innerHTML = innerHtml;
        const chazalDetailInner = document.getElementById('uva-detail-chazal-inner');
        if (chazalDetailInner && window.renderChazalLinksPanel && v.bookOsis && (!window.ChazalXrefPrefs || window.ChazalXrefPrefs.isEnabled())) {
            window.renderChazalLinksPanel(chazalDetailInner, v.bookOsis, v.chapter, v.verse, sourceText);
        }
        panel.style.display = 'block';
        panel.scrollIntoView({ behavior: 'smooth' });
    }

    window.showUvaDetailQuery = function showUvaDetailQuery(query) {
        const panel = document.getElementById('uva-detail-panel');
        const titleEl = document.getElementById('uva-detail-title');
        const contentEl = document.getElementById('uva-detail-content');
        if (!panel || !titleEl || !contentEl) return;

        titleEl.innerHTML = `<i class="fa-solid fa-magnifying-glass"></i> פסוקים המכילים את הביטוי: "${query}"`;

        const cleanQuery = stripNikud(query).replace(/[^א-ת\s]/g, "");
        const regex = new RegExp('(^|[^א-ת])' + cleanQuery + '($|[^א-ת])');
        const matches = State.tanakhVerses.filter(v => regex.test(v.cleanText));

        if (matches.length === 0) {
            contentEl.innerHTML = `<div style="text-align:center; color:var(--text-muted); padding:2rem 0;">לא נמצאו פסוקים המכילים ביטוי זה.</div>`;
        } else {
            let innerHtml = `
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem; flex-wrap:wrap; gap:0.5rem; border-bottom:1px solid var(--border-color); padding-bottom:0.4rem;">
                    <span style="font-size:0.95rem; color:var(--text-muted);">
                        נמצאו <strong>${matches.length}</strong> פסוקים (מציג עד 50):
                    </span>
                    <button type="button" class="category-tab uva-query-copy-btn" style="padding:0.25rem 0.65rem; font-size:0.82rem; color:var(--accent-gold); border-color:var(--border-gold); cursor:pointer;">
                        <i class="fa-solid fa-copy"></i> העתק פסוקים
                    </button>
                </div>
                <div style="max-height:400px; overflow-y:auto; display:flex; flex-direction:column; gap:0.6rem;">
            `;

            const limit = 50;
            const display = matches.slice(0, limit);
            display.forEach(match => {
                const sourceLabel = formatVerseSource(match);
                innerHtml += `
                    <div class="uva-sub-verse-item" style="padding:0.5rem; border-bottom:1px solid var(--border-color); cursor:pointer; transition:all 0.2s; font-family:var(--font-serif); font-size:1.15rem; color:var(--text-primary);" onclick="showUvaDetailVerseByCoord('${match.bookHeb}', ${match.chapter}, ${match.verse})">
                        ${match.originalText} <span style="color:var(--accent-gold); font-size:0.9rem; font-family:var(--font-sans); margin-right:0.25rem;">${sourceLabel}</span>
                    </div>
                `;
            });

            innerHtml += `</div>`;
            contentEl.innerHTML = innerHtml;

            const copyQueryBtn = contentEl.querySelector('.uva-query-copy-btn');
            if (copyQueryBtn) {
                copyQueryBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const plainLines = matches.map(m => `${m.originalText} ${formatVerseSource(m)}`);
                    window.copyPlainText(plainLines.join('\n'), copyQueryBtn);
                });
            }

            // Apply hover styles dynamically for the items
            contentEl.querySelectorAll('.uva-sub-verse-item').forEach(item => {
                item.addEventListener('mouseenter', () => {
                    item.style.background = 'rgba(var(--accent-gold-rgb), 0.05)';
                    item.style.color = 'var(--accent-gold)';
                });
                item.addEventListener('mouseleave', () => {
                    item.style.background = '';
                    item.style.color = '';
                });
            });
        }

        panel.style.display = 'block';
        panel.scrollIntoView({ behavior: 'smooth' });
    }

    function showUvaDetailAllRedPhrases() {
        const panel = document.getElementById('uva-detail-panel');
        const titleEl = document.getElementById('uva-detail-title');
        const contentEl = document.getElementById('uva-detail-content');
        if (!panel || !titleEl || !contentEl) return;

        titleEl.innerHTML = `<i class="fa-solid fa-arrows-rotate"></i> חזרת מילים – ביטויים מסומנים באדום (${currentRedRepItems.length})`;

        if (currentRedRepItems.length === 0) {
            contentEl.innerHTML = `<div style="text-align:center; color:var(--text-muted); padding:2rem 0;">לא נמצאו ביטויים המסומנים באדום (2–6 מופעים בתנ״ך) בפסוק זה.</div>`;
        } else {
            contentEl.innerHTML = '';

            // Count in how many different phrase groups each verse appears
            const verseKey = m => `${m.bookHeb}|${m.chapter}|${m.verse}`;
            const verseRepCount = new Map();
            const verseFirstSeen = new Map();
            let seenOrder = 0;
            currentRedRepItems.forEach(({ matches }) => {
                const inGroup = new Set();
                matches.forEach(m => {
                    const k = verseKey(m);
                    if (inGroup.has(k)) return;
                    inGroup.add(k);
                    verseRepCount.set(k, (verseRepCount.get(k) || 0) + 1);
                    if (!verseFirstSeen.has(k)) verseFirstSeen.set(k, seenOrder++);
                });
            });
            const REP_PALETTE = [
                '#2563EB', '#B45309', '#7C3AED', '#047857', '#DB2777', '#0E7490',
                '#A16207', '#4F46E5', '#C2410C', '#15803D', '#9333EA', '#0F766E'
            ];
            const repeatedKeys = [...verseRepCount.entries()]
                .filter(([, c]) => c >= 2)
                .sort((a, b) => (b[1] - a[1]) || (verseFirstSeen.get(a[0]) - verseFirstSeen.get(b[0])))
                .map(([k]) => k);
            const verseColor = new Map();
            repeatedKeys.forEach((k, i) => verseColor.set(k, REP_PALETTE[i % REP_PALETTE.length]));
            const hexToRgba = (hex, a) => {
                const n = parseInt(hex.slice(1), 16);
                return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
            };

            const topBar = document.createElement('div');
            topBar.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:1.15rem; flex-wrap:wrap; gap:0.5rem; border-bottom:1px solid var(--border-color); padding-bottom:0.5rem;';
            topBar.innerHTML = `
                <span style="font-size:0.95rem; color:var(--text-muted);">
                    נמצאו <strong>${currentRedRepItems.length}</strong> ביטויים מסומנים באדום${repeatedKeys.length > 0 ? ` • <strong class="uva-rep-verse-summary">${repeatedKeys.length}</strong> פסוקים חוזרים בכמה ביטויים (מסומנים בצבע)` : ''}
                </span>
                <button type="button" class="category-tab uva-red-all-copy-btn" style="padding:0.25rem 0.65rem; font-size:0.82rem; color:var(--accent-gold); border-color:var(--border-gold); cursor:pointer;">
                    <i class="fa-solid fa-copy"></i> העתק הכל
                </button>
            `;
            contentEl.appendChild(topBar);

            const copyAllBtn = topBar.querySelector('.uva-red-all-copy-btn');
            if (copyAllBtn) {
                copyAllBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const sections = currentRedRepItems.map(({ gram, matches }) => {
                        const verseLines = matches.map(m => {
                            const c = verseRepCount.get(verseKey(m)) || 0;
                            return `${m.originalText} ${formatVerseSource(m)}${c >= 2 ? ` (${c} חזרות)` : ''}`;
                        });
                        return `${gram}\n${verseLines.join('\n')}`;
                    });
                    window.copyPlainText(sections.join('\n\n'), copyAllBtn);
                });
            }

            const groupsContainer = document.createElement('div');
            groupsContainer.className = 'uva-red-groups';
            groupsContainer.style.cssText = 'display: flex; flex-direction: column; gap: 1.35rem;';

            currentRedRepItems.forEach(({ gram, matches }) => {
                const groupEl = document.createElement('div');
                groupEl.className = 'uva-red-group';
                groupEl.setAttribute('data-phrase', gram);

                const groupHeader = document.createElement('div');
                groupHeader.className = 'uva-red-group-header';
                groupHeader.style.cssText = 'background: #ffe3e3; border-right: 4px solid #c92a2a; border-radius: var(--border-radius-sm); padding: 0.5rem 0.9rem; margin-bottom: 0.45rem; display: flex; justify-content: space-between; align-items: center; gap: 0.5rem;';
                groupHeader.innerHTML = `
                    <span class="uva-red-group-phrase" style="font-weight: 900; font-size: 1.15rem; color: #c92a2a;">${gram}</span>
                    <span style="font-size: 0.85rem; font-weight: 700; color: #c92a2a;">(${matches.length} פסוקים)</span>
                `;
                groupEl.appendChild(groupHeader);

                matches.forEach(match => {
                    const sourceLabel = formatVerseSource(match);
                    const itemEl = document.createElement('div');
                    itemEl.className = 'uva-sub-verse-item';
                    itemEl.style.cssText = 'padding:0.5rem; border-bottom:1px solid var(--border-color); cursor:pointer; transition:all 0.2s; font-family:var(--font-serif); font-size:1.15rem; color:var(--text-primary);';
                    const vk = verseKey(match);
                    const repCount = verseRepCount.get(vk) || 0;
                    const repColor = verseColor.get(vk);
                    let baseBg = '';
                    let repBadge = '';
                    if (repColor) {
                        baseBg = hexToRgba(repColor, 0.14);
                        itemEl.classList.add('uva-rep-verse-repeated');
                        itemEl.setAttribute('data-verse-key', vk);
                        itemEl.setAttribute('data-rep-count', String(repCount));
                        itemEl.setAttribute('data-rep-color', repColor);
                        itemEl.style.background = baseBg;
                        itemEl.style.borderRight = `4px solid ${repColor}`;
                        itemEl.style.borderRadius = 'var(--border-radius-sm)';
                        itemEl.style.marginBottom = '0.2rem';
                        repBadge = ` <span class="uva-rep-count-badge" style="display:inline-block; font-family:var(--font-sans); font-size:0.78rem; font-weight:800; color:#fff; background:${repColor}; border-radius:999px; padding:0.08rem 0.55rem; margin-right:0.35rem; vertical-align:middle; white-space:nowrap;">${repCount} חזרות</span>`;
                    }
                    itemEl.innerHTML = `${match.originalText} <span style="color:var(--accent-gold); font-size:0.9rem; font-family:var(--font-sans); margin-right:0.25rem;">${sourceLabel}</span>${repBadge}`;
                    itemEl.addEventListener('mouseenter', () => {
                        itemEl.style.background = repColor ? hexToRgba(repColor, 0.24) : 'rgba(var(--accent-gold-rgb), 0.05)';
                        if (!repColor) itemEl.style.color = 'var(--accent-gold)';
                    });
                    itemEl.addEventListener('mouseleave', () => {
                        itemEl.style.background = baseBg;
                        itemEl.style.color = '';
                    });
                    itemEl.addEventListener('click', () => {
                        showUvaDetailVerse(match);
                    });
                    groupEl.appendChild(itemEl);
                });

                groupsContainer.appendChild(groupEl);
            });

            contentEl.appendChild(groupsContainer);
        }

        panel.style.display = 'block';
        panel.scrollIntoView({ behavior: 'smooth' });
    }

    const uvaRepHeader = document.getElementById('uva-rep-header');
    if (uvaRepHeader) {
        uvaRepHeader.addEventListener('click', () => {
            showUvaDetailAllRedPhrases();
        });
    }

    // Helper to render matched verses lists in RT panel
    function renderRTMatches(containerId, list) {
        const container = document.getElementById(containerId);
        container.innerHTML = "";
        if (list.length === 0) {
            container.innerHTML = `<div style="color:var(--text-muted); font-size:0.95rem; text-align:center; padding:0.5rem 0;">לא נמצאו.</div>`;
            return;
        }

        const topBar = document.createElement('div');
        topBar.style.cssText = 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem; padding-bottom: 0.3rem; border-bottom: 1px solid var(--border-color); flex-wrap: wrap; gap: 0.4rem;';

        const limit = 50;
        const note = document.createElement('div');
        note.style.cssText = 'color: var(--accent-gold); font-weight: bold; font-size: 0.85rem;';
        note.innerText = list.length > limit ? `מציג 50 מתוך ${list.length}:` : `נמצאו ${list.length}:`;
        topBar.appendChild(note);

        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'category-tab';
        copyBtn.style.cssText = 'padding: 0.2rem 0.55rem; font-size: 0.78rem; display: inline-flex; align-items: center; gap: 0.3rem; color: var(--accent-gold); border-color: var(--border-gold); cursor: pointer;';
        copyBtn.innerHTML = '<i class="fa-solid fa-copy"></i> העתק';
        copyBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const plainLines = list.map(item => {
                const v = item.verse || item;
                const src = formatVerseSource(v);
                return `${v.originalText} ${src}`;
            });
            window.copyPlainText(plainLines.join('\n'), copyBtn);
        });
        topBar.appendChild(copyBtn);
        container.appendChild(topBar);

        const display = list.slice(0, limit);
        display.forEach(item => {
            const v = item.verse || item;
            const div = document.createElement('div');
            div.style.cssText = 'cursor: pointer; padding: 0.35rem 0; border-bottom: 1px solid var(--border-color); transition: color 0.2s;';
            div.addEventListener('mouseenter', () => { div.style.color = 'var(--accent-gold)'; });
            div.addEventListener('mouseleave', () => { div.style.color = ''; });
            div.addEventListener('click', () => {
                showUvaDetailVerseByCoord(v.bookHeb, v.chapter, v.verse);
            });
            const sourceLabel = formatVerseSource(v);
            div.innerHTML = `${v.originalText} <span style="color: var(--accent-gold); font-size: 0.85rem; font-family: var(--font-sans);">${sourceLabel}</span>`;
            container.appendChild(div);
        });
    }

    // Helper to generate and check word repetitions
    function populateNgrams(containerId, list) {
        const container = document.getElementById(containerId);
        container.innerHTML = "";
        const redItems = [];
        if (list.length === 0) {
            container.innerHTML = `<span style="color: var(--text-muted); font-size: 0.9rem;">אין מספיק מילים.</span>`;
            return redItems;
        }
        list.forEach((gram, startIdx) => {
            const regex = new RegExp('(^|[^א-ת])' + gram + '($|[^א-ת])');
            const matches = State.tanakhVerses.filter(v => regex.test(v.cleanText));
            const count = matches.length;
            
            const span = document.createElement('span');
            span.style.cssText = "cursor:pointer; padding:0.25rem 0.5rem; border-radius:var(--border-radius-sm); transition:all 0.2s; font-size:0.95rem; display:inline-block; margin:0.15rem;";
            
            if (count >= 2 && count <= 6) {
                span.style.background = '#ffe3e3';
                span.style.border = '2px solid #ff8787';
                span.style.fontWeight = '900';
                span.style.color = '#c92a2a';
                redItems.push({ gram, matches, startIdx, wordCount: gram.split(' ').length });
            } else {
                span.style.background = 'var(--bg-secondary)';
                span.style.border = '1px solid var(--border-gold)';
            }
            
            span.innerHTML = `${gram} <span style="font-weight:bold;">(${count})</span>`;
            span.addEventListener('click', () => {
                showUvaDetailQuery(gram);
            });
            container.appendChild(span);
        });
        return redItems;
    }

    // Tab switching inside RT column
    const tabs = document.querySelectorAll('.uva-rt-tab');
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            tabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            const target = tab.getAttribute('data-uva-rt-tab');
            document.querySelectorAll('.uva-rt-panel').forEach(panel => {
                panel.style.display = 'none';
            });
            const targetPanel = document.getElementById('uva-rt-panel-' + target);
            if (targetPanel) targetPanel.style.display = 'block';
        });
    });

    // Copy buttons for Unified Analysis Rashei & Sofei boxes
    const uvaCopyRasheiBtn = document.getElementById('uva-rt-copy-rashei-btn');
    if (uvaCopyRasheiBtn) {
        uvaCopyRasheiBtn.addEventListener('click', () => {
            const txt = document.getElementById('uva-rt-rashei').textContent.trim();
            window.copyPlainText(txt, uvaCopyRasheiBtn);
        });
    }

    const uvaCopySofeiBtn = document.getElementById('uva-rt-copy-sofei-btn');
    if (uvaCopySofeiBtn) {
        uvaCopySofeiBtn.addEventListener('click', () => {
            const txt = document.getElementById('uva-rt-sofei').textContent.trim();
            window.copyPlainText(txt, uvaCopySofeiBtn);
        });
    }

    let currentGemMarkedData = { verseText: '', score: 0, markedWords: [] };
    let currentUvaAnalysis = null;
    let lastAiChidush = null;

    let uvaDebounce = null;
    function runUnifiedAnalysis(val) {
        if (!val) {
            currentGemMarkedData = { verseText: '', score: 0, markedWords: [] };
            currentRedRepItems = [];
            currentUvaAnalysis = null;
            lastAiChidush = null;
            const redBadge = document.getElementById('uva-rep-red-badge');
            if (redBadge) redBadge.style.display = 'none';
            const aiOutPanel = document.getElementById('uva-ai-output-panel');
            if (aiOutPanel) aiOutPanel.style.display = 'none';
            const cxCard = document.getElementById('uva-chazal-links-card');
            if (cxCard) cxCard.style.display = 'none';
            resultsContainer.style.display = 'none';
            document.getElementById('uva-detail-panel').style.display = 'none';
            return;
        }

        addToHistory('unified', val);

        resultsContainer.style.display = 'block';

        // --- 1. GEMATRIA ---
            const score = calculateGematria(val);
            document.getElementById('uva-gem-total').textContent = score;
            document.getElementById('uva-gem-heb').textContent = `בגימטריה: ${numberToHebrew(score)}`;

            // Word-by-word pills
            const cleanText = stripNikud(val).replace(/[^א-ת\s]/g, "").replace(/\s+/g, " ").trim();
            const uvaGemWords = document.getElementById('uva-gem-words');
            uvaGemWords.innerHTML = "";
            const markedWords = [];
            if (cleanText) {
                const words = cleanText.split(' ');
                words.forEach(word => {
                    if (!word) return;
                    const scoreWord = calculateGematria(word);
                    const matchCount = State.tanakhVerses.filter(v => v.gematria === scoreWord).length;
                    
                    const totalDigits = new Set(String(score).split(''));
                    const wordDigits = String(scoreWord).split('');
                    const isDigitSubset = scoreWord > 0 && wordDigits.every(d => totalDigits.has(d));
                    
                    const span = document.createElement('span');
                    span.style.cssText = "cursor:pointer; padding:0.3rem 0.6rem; border:1px solid var(--border-gold); border-radius:var(--border-radius-sm); font-size:1.05rem; transition:all 0.2s; display:inline-block; margin:0.15rem;";
                    if (isDigitSubset) {
                        markedWords.push({ word, scoreWord });
                        span.style.background = 'rgba(var(--accent-gold-rgb), 0.18)';
                        span.style.borderColor = 'var(--accent-gold)';
                        span.style.boxShadow = '0 0 6px rgba(var(--accent-gold-rgb), 0.35)';
                        span.title = `ספרות ${scoreWord} כלולות בספרות ${score}`;
                    } else {
                        span.style.background = 'var(--bg-secondary)';
                    }
                    const badge = isDigitSubset ? ' <span style="font-size:0.75rem; background: var(--accent-gold); color: var(--on-accent); border-radius: 4px; padding: 0.05rem 0.3rem; font-weight: bold; vertical-align: middle;">✦</span>' : '';
                    span.innerHTML = `${word} = ${scoreWord}${badge} <span style="color:var(--accent-gold); font-weight:bold;">(${matchCount})</span>`;
                    
                    span.addEventListener('click', () => {
                        showUvaDetailQuery(word);
                    });
                    uvaGemWords.appendChild(span);
                });
            }
            currentGemMarkedData = { verseText: val, score, markedWords };

            // Matching verses
            const uvaGemMatches = document.getElementById('uva-gem-matches');
            uvaGemMatches.innerHTML = "";
            const gemMatches = State.tanakhVerses.filter(v => v.gematria === score);
            document.getElementById('uva-gem-count').textContent = gemMatches.length;
            if (gemMatches.length > 0) {
                const topBar = document.createElement('div');
                topBar.style.cssText = 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem; padding-bottom: 0.3rem; border-bottom: 1px solid var(--border-color); flex-wrap: wrap; gap: 0.4rem;';

                const limit = 50;
                const note = document.createElement('div');
                note.style.cssText = 'color: var(--accent-gold); font-weight: bold; font-size: 0.85rem;';
                note.innerText = gemMatches.length > limit ? `מציג 50 מתוך ${gemMatches.length}:` : `נמצאו ${gemMatches.length}:`;
                topBar.appendChild(note);

                const copyBtn = document.createElement('button');
                copyBtn.type = 'button';
                copyBtn.className = 'category-tab';
                copyBtn.style.cssText = 'padding: 0.2rem 0.55rem; font-size: 0.78rem; display: inline-flex; align-items: center; gap: 0.3rem; color: var(--accent-gold); border-color: var(--border-gold); cursor: pointer;';
                copyBtn.innerHTML = '<i class="fa-solid fa-copy"></i> העתק';
                copyBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const plainLines = gemMatches.map(m => `${m.originalText} ${formatVerseSource(m)}`);
                    window.copyPlainText(plainLines.join('\n'), copyBtn);
                });
                topBar.appendChild(copyBtn);
                uvaGemMatches.appendChild(topBar);

                const displayMatches = gemMatches.slice(0, limit);
                displayMatches.forEach(match => {
                    const div = document.createElement('div');
                    div.style.cssText = 'padding: 0.4rem 0; border-bottom: 1px solid var(--border-color); cursor: pointer; transition: color 0.2s;';
                    div.addEventListener('mouseenter', () => { div.style.color = 'var(--accent-gold)'; });
                    div.addEventListener('mouseleave', () => { div.style.color = ''; });
                    
                    const sourceLabel = formatVerseSource(match);
                    div.innerHTML = `${match.originalText} <span style="color: var(--accent-gold); font-size: 0.85rem; font-family: var(--font-sans);">${sourceLabel}</span>`;
                    
                    div.addEventListener('click', () => {
                        showUvaDetailVerseByCoord(match.bookHeb, match.chapter, match.verse);
                    });
                    uvaGemMatches.appendChild(div);
                });
            } else {
                uvaGemMatches.innerHTML = '<div style="color: var(--text-muted); font-size: 0.9rem; text-align: center; padding: 0.5rem 0;">אין פסוקים זהים.</div>';
            }

            // --- 2. WORD REPETITION ---
            const allRedCollected = [];
            if (cleanText) {
                const words = cleanText.split(' ').filter(w => w.length > 0);
                
                // Singles
                allRedCollected.push(...populateNgrams('uva-rep-words', words));

                // Pairs
                const pairs = [];
                for (let i = 0; i < words.length - 1; i++) {
                    pairs.push(words[i] + " " + words[i+1]);
                }
                allRedCollected.push(...populateNgrams('uva-rep-pairs', pairs));

                // Triplets
                const triplets = [];
                for (let i = 0; i < words.length - 2; i++) {
                    triplets.push(words[i] + " " + words[i+1] + " " + words[i+2]);
                }
                allRedCollected.push(...populateNgrams('uva-rep-triplets', triplets));

                // Quads
                const quads = [];
                for (let i = 0; i < words.length - 3; i++) {
                    quads.push(words[i] + " " + words[i+1] + " " + words[i+2] + " " + words[i+3]);
                }
                allRedCollected.push(...populateNgrams('uva-rep-quads', quads));
            } else {
                ['uva-rep-words', 'uva-rep-pairs', 'uva-rep-triplets', 'uva-rep-quads'].forEach(cid => {
                    const c = document.getElementById(cid);
                    if (c) c.innerHTML = `<span style="color: var(--text-muted); font-size: 0.9rem;">אין מספיק מילים.</span>`;
                });
            }

            const seenRedGrams = new Set();
            currentRedRepItems = allRedCollected.filter(item => {
                if (seenRedGrams.has(item.gram)) return false;
                seenRedGrams.add(item.gram);
                return true;
            });
            currentRedRepItems.sort((a, b) => (a.startIdx - b.startIdx) || (a.wordCount - b.wordCount));

            const redBadge = document.getElementById('uva-rep-red-badge');
            if (redBadge) {
                if (currentRedRepItems.length > 0) {
                    redBadge.textContent = `הצג הכל (${currentRedRepItems.length})`;
                    redBadge.style.display = 'inline-block';
                } else {
                    redBadge.style.display = 'none';
                }
            }

            // --- 3. RASHEI & SOFEI TEIVOT ---
            const rashei = getRasheiLocal(val);
            const sofei = getSofeiLocal(val);

            document.getElementById('uva-rt-rashei').textContent = rashei || '-';
            const rasheiGem = rashei ? calculateGematria(rashei) : 0;
            document.getElementById('uva-rt-rashei-gem').textContent = rasheiGem;

            document.getElementById('uva-rt-sofei').textContent = sofei || '-';
            const sofeiGem = sofei ? calculateGematria(sofei) : 0;
            document.getElementById('uva-rt-sofei-gem').textContent = sofeiGem;

            let exactRashei = [];
            let exactSofei = [];
            let gemRashei = [];
            let gemSofei = [];
            let wordsFromRashei = [];
            let wordsFromSofei = [];

            if (rashei || sofei) {
                ensureCacheLocal();

                // Exact Rashei
                exactRashei = State.rtCache.filter(c => c.rashei === rashei);
                document.getElementById('uva-rt-cnt-er').textContent = `(${exactRashei.length})`;
                renderRTMatches('uva-rt-panel-exact-rashei', exactRashei);

                // Exact Sofei
                exactSofei = State.rtCache.filter(c => c.sofei === sofei);
                document.getElementById('uva-rt-cnt-es').textContent = `(${exactSofei.length})`;
                renderRTMatches('uva-rt-panel-exact-sofei', exactSofei);

                // Gematria Rashei
                gemRashei = State.rtCache.filter(c => c.rasheiGematria === rasheiGem);
                document.getElementById('uva-rt-cnt-gr').textContent = `(${gemRashei.length})`;
                renderRTMatches('uva-rt-panel-gem-rashei', gemRashei);

                // Gematria Sofei
                gemSofei = State.rtCache.filter(c => c.sofeiGematria === sofeiGem);
                document.getElementById('uva-rt-cnt-gs').textContent = `(${gemSofei.length})`;
                renderRTMatches('uva-rt-panel-gem-sofei', gemSofei);

                // Words Rashei
                const wordsRasheiPanel = document.getElementById('uva-rt-panel-words-rashei');
                if (wordsRasheiPanel) {
                    const cntWr = renderWordsAnagramList(wordsRasheiPanel, rashei);
                    const cntWrEl = document.getElementById('uva-rt-cnt-wr');
                    if (cntWrEl) cntWrEl.textContent = `(${cntWr})`;
                    wordsFromRashei = wordsRasheiPanel._anagramWords || [];
                }

                // Words Sofei
                const wordsSofeiPanel = document.getElementById('uva-rt-panel-words-sofei');
                if (wordsSofeiPanel) {
                    const cntWs = renderWordsAnagramList(wordsSofeiPanel, sofei);
                    const cntWsEl = document.getElementById('uva-rt-cnt-ws');
                    if (cntWsEl) cntWsEl.textContent = `(${cntWs})`;
                    wordsFromSofei = wordsSofeiPanel._anagramWords || [];
                }
            }

            const matchedVerse = cleanText ? State.tanakhVerses.find(v => v.cleanText === cleanText) : null;
            currentUvaAnalysis = {
                verseText: val,
                cleanText,
                matchedVerse,
                gematria: {
                    score,
                    hebrew: numberToHebrew(score),
                    markedWords: currentGemMarkedData.markedWords.slice(),
                    matchingVerses: gemMatches.slice(0, 8)
                },
                redRepetitions: currentRedRepItems.map(item => ({
                    gram: item.gram,
                    matches: item.matches.slice(0, 6)
                })),
                rasheiSofei: {
                    rashei,
                    rasheiGem,
                    sofei,
                    sofeiGem,
                    exactRashei: exactRashei.slice(0, 5),
                    exactSofei: exactSofei.slice(0, 5),
                    gemRashei: gemRashei.slice(0, 5),
                    gemSofei: gemSofei.slice(0, 5),
                    wordsFromRashei: wordsFromRashei.slice(0, 25),
                    wordsFromSofei: wordsFromSofei.slice(0, 25)
                }
            };

            const cxCard = document.getElementById('uva-chazal-links-card');
            const cxBody = document.getElementById('uva-chazal-links-body');
            const cxLbl = document.getElementById('uva-chazal-verse-lbl');
            const chazalOn = !window.ChazalXrefPrefs || window.ChazalXrefPrefs.isEnabled();
            if (cxCard && cxBody && window.renderChazalLinksPanel) {
                if (matchedVerse && matchedVerse.bookOsis && chazalOn) {
                    const vLbl = `${matchedVerse.bookHeb} ${numberToHebrew(matchedVerse.chapter)}:${numberToHebrew(matchedVerse.verse)}`;
                    if (cxLbl) cxLbl.textContent = vLbl;
                    cxCard.style.display = 'block';
                    window.renderChazalLinksPanel(cxBody, matchedVerse.bookOsis, matchedVerse.chapter, matchedVerse.verse, vLbl);
                } else {
                    cxCard.style.display = 'none';
                    cxBody.innerHTML = '';
                }
            }
    }

    input.addEventListener('input', () => {
        const val = input.value.trim();

        // Sync shared verse
        State.sharedVerse = val;
        localStorage.setItem('torah_shared_verse', val);

        clearTimeout(uvaDebounce);
        uvaDebounce = setTimeout(() => {
            runUnifiedAnalysis(val);
        }, 400);
    });

    const uvaGemCopyMarkedBtn = document.getElementById('uva-gem-copy-marked-btn');
    if (uvaGemCopyMarkedBtn) {
        uvaGemCopyMarkedBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const { verseText, score, markedWords } = currentGemMarkedData;
            if (!verseText) return;
            const markedStr = markedWords.length > 0
                ? markedWords.map(w => `${w.word} (${w.scoreWord})`).join(', ')
                : 'אין מילים מסומנות';
            const copyText = `הפסוק ${verseText} ערכו בגימטריה ${score}, המילים האלו: ${markedStr}. הדבר מלמד אותנו שהם מהווים את מרכז הפסוק`;
            window.copyPlainText(copyText, uvaGemCopyMarkedBtn);
        });
    }

    // --- Direct Gemini AI Chidush Generator ---
    const GEMINI_KEY_STORAGE = 'torah_gemini_api_key';
    const GEMINI_MODEL_STORAGE = 'torah_gemini_model';
    const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';
    const RETIRED_GEMINI_MODELS = new Set(['gemini-2.5-flash', 'gemini-2.0-flash']);

    const aiGenerateBtn = document.getElementById('uva-ai-generate-btn');
    const aiSettingsBtn = document.getElementById('uva-ai-settings-btn');
    const aiSettingsPanel = document.getElementById('uva-ai-settings-panel');
    const aiSettingsNotice = document.getElementById('uva-ai-settings-notice');
    const aiCloseSettingsBtn = document.getElementById('uva-ai-close-settings-btn');
    const aiKeyInput = document.getElementById('uva-ai-api-key-input');
    const aiModelSelect = document.getElementById('uva-ai-model-select');
    const aiRefreshModelsBtn = document.getElementById('uva-ai-refresh-models-btn');
    const aiExtraPromptInput = document.getElementById('uva-ai-extra-prompt');
    const aiSaveKeyBtn = document.getElementById('uva-ai-save-key-btn');
    const aiClearKeyBtn = document.getElementById('uva-ai-clear-key-btn');
    const aiKeyStatus = document.getElementById('uva-ai-key-status');

    const aiOutputPanel = document.getElementById('uva-ai-output-panel');
    const aiModelBadge = document.getElementById('uva-ai-model-badge');
    const aiLoadingEl = document.getElementById('uva-ai-loading');
    const aiErrorEl = document.getElementById('uva-ai-error');
    const aiContentEl = document.getElementById('uva-ai-content');
    const aiRegenBtn = document.getElementById('uva-ai-regen-btn');
    const aiCopyBtn = document.getElementById('uva-ai-copy-btn');
    const aiToScribeBtn = document.getElementById('uva-ai-to-scribe-btn');
    const aiCloseBtn = document.getElementById('uva-ai-close-btn');

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatMultiline(str) {
        return escapeHtml(str).replace(/\r?\n/g, '<br>');
    }

    function ensureSelectOption(selectEl, value, label) {
        if (!selectEl || !value) return;
        if (!Array.from(selectEl.options).some(o => o.value === value)) {
            const opt = document.createElement('option');
            opt.value = value;
            opt.textContent = label || value;
            selectEl.appendChild(opt);
        }
    }

    function updateAiKeyStatusUi() {
        const savedKey = (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
        if (aiKeyStatus) {
            if (savedKey) {
                aiKeyStatus.textContent = 'מחובר ✓';
                aiKeyStatus.style.background = 'rgba(39, 174, 96, 0.14)';
                aiKeyStatus.style.color = '#1e8449';
            } else {
                aiKeyStatus.textContent = 'לא הוגדר';
                aiKeyStatus.style.background = 'rgba(128, 128, 128, 0.15)';
                aiKeyStatus.style.color = 'var(--text-muted)';
            }
        }
        if (aiModelSelect) {
            let savedModel = localStorage.getItem(GEMINI_MODEL_STORAGE);
            if (!savedModel || RETIRED_GEMINI_MODELS.has(savedModel)) {
                savedModel = DEFAULT_GEMINI_MODEL;
                localStorage.setItem(GEMINI_MODEL_STORAGE, savedModel);
            }
            ensureSelectOption(aiModelSelect, savedModel, savedModel);
            aiModelSelect.value = savedModel;
        }
    }

    async function fetchAvailableGeminiModels(apiKey, { excludeModel = '' } = {}) {
        const key = (apiKey || '').trim();
        if (!key) return null;
        try {
            const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`);
            if (!res.ok) return null;
            const data = await res.json();
            const excludedWords = ['embedding', 'tts', 'audio', 'image', 'veo', 'robotics'];
            const eligible = (data?.models || [])
                .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
                .map(m => ({
                    id: String(m.name || '').replace(/^models\//, ''),
                    label: m.displayName ? `${m.displayName} (${String(m.name || '').replace(/^models\//, '')})` : String(m.name || '').replace(/^models\//, '')
                }))
                .filter(m => {
                    const low = m.id.toLowerCase();
                    return low.startsWith('gemini-') && !excludedWords.some(w => low.includes(w));
                });

            if (eligible.length === 0) return null;

            const currentVal = aiModelSelect ? aiModelSelect.value : '';
            let chosenObj = eligible.find(m => m.id === currentVal && m.id !== excludeModel && !RETIRED_GEMINI_MODELS.has(m.id));
            if (!chosenObj) {
                chosenObj = eligible.find(m => m.id === DEFAULT_GEMINI_MODEL && m.id !== excludeModel);
            }
            if (!chosenObj) {
                const flashCandidates = eligible
                    .filter(m => m.id !== excludeModel && m.id.toLowerCase().includes('flash') && !m.id.toLowerCase().includes('lite'))
                    .sort((a, b) => b.id.localeCompare(a.id, undefined, { numeric: true }));
                chosenObj = flashCandidates[0] || eligible.find(m => m.id !== excludeModel) || eligible[0];
            }

            if (aiModelSelect) {
                aiModelSelect.innerHTML = '';
                eligible.forEach(m => {
                    const opt = document.createElement('option');
                    opt.value = m.id;
                    opt.textContent = m.label;
                    aiModelSelect.appendChild(opt);
                });
                aiModelSelect.value = chosenObj.id;
            }
            localStorage.setItem(GEMINI_MODEL_STORAGE, chosenObj.id);
            return chosenObj.id;
        } catch (_) {
            return null;
        }
    }

    updateAiKeyStatusUi();

    if (aiSettingsBtn && aiSettingsPanel) {
        aiSettingsBtn.addEventListener('click', () => {
            const isHidden = aiSettingsPanel.style.display === 'none';
            aiSettingsPanel.style.display = isHidden ? 'block' : 'none';
            if (aiSettingsNotice) aiSettingsNotice.style.display = 'none';
            if (isHidden && aiKeyInput) {
                aiKeyInput.value = localStorage.getItem(GEMINI_KEY_STORAGE) || '';
            }
        });
    }

    if (aiCloseSettingsBtn && aiSettingsPanel) {
        aiCloseSettingsBtn.addEventListener('click', () => {
            aiSettingsPanel.style.display = 'none';
        });
    }

    if (aiModelSelect) {
        aiModelSelect.addEventListener('change', () => {
            localStorage.setItem(GEMINI_MODEL_STORAGE, aiModelSelect.value);
        });
    }

    if (aiRefreshModelsBtn) {
        aiRefreshModelsBtn.addEventListener('click', async () => {
            const key = (aiKeyInput && aiKeyInput.value.trim()) || (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
            if (!key) {
                if (aiSettingsNotice) {
                    aiSettingsNotice.textContent = 'הזן מפתח Gemini API תחילה כדי לטעון את המודלים הזמינים לחשבונך.';
                    aiSettingsNotice.style.display = 'block';
                }
                return;
            }
            aiRefreshModelsBtn.disabled = true;
            const chosen = await fetchAvailableGeminiModels(key);
            aiRefreshModelsBtn.disabled = false;
            if (aiSettingsNotice) {
                aiSettingsNotice.textContent = chosen
                    ? `רשימת המודלים עודכנה בהצלחה! נבחר: ${chosen}`
                    : 'לא ניתן היה לשלוף את רשימת המודלים כרגע. בדוק את תקינות המפתח.';
                aiSettingsNotice.style.display = 'block';
            }
        });
    }

    if (aiSaveKeyBtn) {
        aiSaveKeyBtn.addEventListener('click', () => {
            const keyVal = aiKeyInput ? aiKeyInput.value.trim() : '';
            if (!keyVal) {
                if (aiSettingsNotice) {
                    aiSettingsNotice.textContent = 'אנא הדבק מפתח Gemini API תקין לפני השמירה.';
                    aiSettingsNotice.style.display = 'block';
                }
                return;
            }
            localStorage.setItem(GEMINI_KEY_STORAGE, keyVal);
            if (aiModelSelect) {
                localStorage.setItem(GEMINI_MODEL_STORAGE, aiModelSelect.value);
            }
            if (aiSettingsNotice) aiSettingsNotice.style.display = 'none';
            updateAiKeyStatusUi();
            if (aiSettingsPanel) aiSettingsPanel.style.display = 'none';
            fetchAvailableGeminiModels(keyVal);
        });
    }

    if (aiClearKeyBtn) {
        aiClearKeyBtn.addEventListener('click', () => {
            localStorage.removeItem(GEMINI_KEY_STORAGE);
            if (aiKeyInput) aiKeyInput.value = '';
            updateAiKeyStatusUi();
        });
    }

    function buildUvaAiPrompt(analysis, extraPrompt) {
        const lines = [];
        lines.push('אתה תלמיד חכם, פרשן ומעמיק בחידושי תורה בסגנון קלאסי וברור על פי ארבעת רבדי הפרד״ס (פשט, רמז, דרש, סוד).');
        lines.push('כתוב חידוש תורה מקורי, עשיר ומעמיק בעברית על הפסוק הבא, השוזר בצורה טבעית ומשמעותית את הממצאים המדויקים שנאספו מהמערכת:');
        lines.push('');
        lines.push(`הפסוק: "${analysis.verseText}"`);
        if (analysis.matchedVerse) {
            const mv = analysis.matchedVerse;
            lines.push(`מקור מזוהה: ${mv.bookHeb} פרק ${numberToHebrew(mv.chapter)} פסוק ${numberToHebrew(mv.verse)}${mv.parasha ? ` (פרשת ${mv.parasha}, עליית ${mv.aliyahName || 'ראשון'})` : ''}`);
        }
        lines.push('');
        lines.push('--- ממצאי גימטריה ---');
        lines.push(`גימטריה כוללת של הפסוק: ${analysis.gematria.score} (${analysis.gematria.hebrew})`);
        if (analysis.gematria.markedWords.length > 0) {
            lines.push(`מילים שספרותיהן כלולות בגימטריה הכוללת (✦ מרכז הפסוק): ${analysis.gematria.markedWords.map(w => `${w.word} (${w.scoreWord})`).join(', ')}`);
        } else {
            lines.push('מילים מסומנות ✦: אין בפסוק זה.');
        }
        if (analysis.gematria.matchingVerses.length > 0) {
            lines.push('פסוקים באותה גימטריה:');
            analysis.gematria.matchingVerses.forEach(m => {
                lines.push(`- ${m.originalText} ${formatVerseSource(m)}`);
            });
        }
        lines.push('');
        lines.push('--- חזרת מילים וביטויים נדירים (2–6 מופעים בתנ״ך) ---');
        if (analysis.redRepetitions.length > 0) {
            analysis.redRepetitions.forEach(rep => {
                lines.push(`ביטוי: "${rep.gram}" (${rep.matches.length} פסוקים):`);
                rep.matches.forEach(m => {
                    lines.push(`  • ${m.originalText} ${formatVerseSource(m)}`);
                });
            });
        } else {
            lines.push('לא נמצאו ביטויים נדירים (2–6 מופעים).');
        }
        lines.push('');
        lines.push('--- ראשי תיבות וסופי תיבות ---');
        lines.push(`ראשי תיבות: ${analysis.rasheiSofei.rashei || '-'} (גימטריה: ${analysis.rasheiSofei.rasheiGem})`);
        if (analysis.rasheiSofei.exactRashei.length > 0) {
            lines.push(`פסוקים בעלי ראשי תיבות זהים: ${analysis.rasheiSofei.exactRashei.map(x => `${x.verse.originalText} ${formatVerseSource(x.verse)}`).join(' | ')}`);
        }
        if (analysis.rasheiSofei.gemRashei.length > 0) {
            lines.push(`פסוקים בגימטריית ראשי תיבות זהה: ${analysis.rasheiSofei.gemRashei.map(x => `${x.verse.originalText} ${formatVerseSource(x.verse)}`).join(' | ')}`);
        }
        if (analysis.rasheiSofei.wordsFromRashei.length > 0) {
            lines.push(`מילים תנ״כיות שניתן להרכיב מאותיות ראשי התיבות: ${analysis.rasheiSofei.wordsFromRashei.join(', ')}`);
        }
        lines.push(`סופי תיבות: ${analysis.rasheiSofei.sofei || '-'} (גימטריה: ${analysis.rasheiSofei.sofeiGem})`);
        if (analysis.rasheiSofei.exactSofei.length > 0) {
            lines.push(`פסוקים בעלי סופי תיבות זהים: ${analysis.rasheiSofei.exactSofei.map(x => `${x.verse.originalText} ${formatVerseSource(x.verse)}`).join(' | ')}`);
        }
        if (analysis.rasheiSofei.gemSofei.length > 0) {
            lines.push(`פסוקים בגימטריית סופי תיבות זהה: ${analysis.rasheiSofei.gemSofei.map(x => `${x.verse.originalText} ${formatVerseSource(x.verse)}`).join(' | ')}`);
        }
        if (analysis.rasheiSofei.wordsFromSofei.length > 0) {
            lines.push(`מילים תנ״כיות שניתן להרכיב מאותיות סופי התיבות: ${analysis.rasheiSofei.wordsFromSofei.join(', ')}`);
        }
        if (extraPrompt) {
            lines.push('');
            lines.push(`הנחיה מיוחדת מהכותב: ${extraPrompt}`);
        }
        lines.push('');
        lines.push('הנחיות קריטיות:');
        lines.push('1. הסתמך אך ורק על הנתונים, הערכים הגימטריים והפסוקים האמיתיים שסופקו לעיל — אל תמציא גימטריות שגויות או פסוקים לא קיימים.');
        lines.push('2. שזור את הפסוקים המקבילים, המילים המסומנות ✦ (כמרכז הפסוק), הביטויים האדומים וראשי/סופי התיבות לרעיון מאוחד ומשמעותי בכל אחד מארבעת הרבדים.');
        lines.push('3. החזר תשובה בפורמט JSON תקין בלבד עם המפתחות המדויקים האלה (ללא מפתחות נוספים):');
        lines.push('{"title": "כותרת מעוררת השראה לחידוש", "peshat": "ביאור הכתוב בפשטות ובהירות...", "remez": "הקשר הגימטריה, המילים המסומנות ✦, וראשי/סופי התיבות...", "derash": "קישור לפסוקים המקבילים וחזרת המילים כדרשה מוסרית/רעיונית...", "sod": "מבט פנימי ועומק רוחני המחבר את הכול למסר עליון..."}');
        return lines.join('\n');
    }

    async function generateUvaAiChidush() {
        const val = input.value.trim();
        if (!val) {
            if (aiSettingsPanel && aiSettingsNotice) {
                aiSettingsPanel.style.display = 'block';
                aiSettingsNotice.textContent = 'אנא הקלד או הדבק פסוק בתיבת הקלט לפני יצירת חידוש ב־AI.';
                aiSettingsNotice.style.display = 'block';
            }
            input.focus();
            return;
        }

        if (!currentUvaAnalysis || currentUvaAnalysis.verseText !== val) {
            clearTimeout(uvaDebounce);
            runUnifiedAnalysis(val);
        }

        const apiKey = (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
        if (!apiKey) {
            if (aiSettingsPanel) aiSettingsPanel.style.display = 'block';
            if (aiSettingsNotice) {
                aiSettingsNotice.textContent = 'אנא הזן ושמור מפתח Gemini API כדי ליצור חידוש.';
                aiSettingsNotice.style.display = 'block';
            }
            if (aiKeyInput) aiKeyInput.focus();
            return;
        }

        let model = (aiModelSelect && aiModelSelect.value) || localStorage.getItem(GEMINI_MODEL_STORAGE) || DEFAULT_GEMINI_MODEL;
        if (RETIRED_GEMINI_MODELS.has(model)) {
            model = DEFAULT_GEMINI_MODEL;
            localStorage.setItem(GEMINI_MODEL_STORAGE, model);
            if (aiModelSelect) aiModelSelect.value = model;
        }
        const extraPrompt = aiExtraPromptInput ? aiExtraPromptInput.value.trim() : '';

        resultsContainer.style.display = 'block';
        if (aiOutputPanel) aiOutputPanel.style.display = 'block';
        if (aiModelBadge) aiModelBadge.textContent = model;
        if (aiLoadingEl) aiLoadingEl.style.display = 'block';
        if (aiErrorEl) aiErrorEl.style.display = 'none';
        if (aiContentEl) aiContentEl.style.display = 'none';
        if (aiGenerateBtn) aiGenerateBtn.disabled = true;
        if (aiRegenBtn) aiRegenBtn.disabled = true;
        if (aiOutputPanel) aiOutputPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

        async function callGeminiGenerate(modelName, keyVal, promptText) {
            const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(keyVal)}`;
            return fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: [{ role: 'user', parts: [{ text: promptText }] }],
                    generationConfig: {
                        responseMimeType: 'application/json',
                        temperature: 0.8
                    }
                })
            });
        }

        try {
            const prompt = buildUvaAiPrompt(currentUvaAnalysis, extraPrompt);
            let response = await callGeminiGenerate(model, apiKey, prompt);

            if (response.status === 404) {
                const fallbackModel = await fetchAvailableGeminiModels(apiKey, { excludeModel: model });
                if (fallbackModel && fallbackModel !== model) {
                    model = fallbackModel;
                    if (aiModelBadge) aiModelBadge.textContent = model;
                    response = await callGeminiGenerate(model, apiKey, prompt);
                }
            }

            if (!response.ok) {
                let errDetail = '';
                try {
                    const errJson = await response.json();
                    errDetail = errJson?.error?.message || '';
                } catch (_) {}
                if (response.status === 400 || response.status === 401 || response.status === 403) {
                    throw new Error(`מפתח ה־API אינו תקין או שנדחה (${response.status}). בדוק את המפתח בהגדרות Gemini API.`);
                }
                if (response.status === 429) {
                    throw new Error('חריגה ממכסת הבקשות של Gemini API (429). המתן מעט ונסה שוב.');
                }
                throw new Error(`שגיאה מקריאת Gemini API (${response.status})${errDetail ? ': ' + errDetail : ''}`);
            }

            const data = await response.json();
            const rawText = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
            if (!rawText.trim()) {
                throw new Error('לא התקבל טקסט מתגובת Gemini. נסה להריץ שוב.');
            }

            let parsed = null;
            try {
                const cleaned = rawText.trim().replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '').trim();
                parsed = JSON.parse(cleaned);
            } catch (_) {
                parsed = {
                    title: `חידוש על הפסוק: ${currentUvaAnalysis.verseText}`,
                    peshat: rawText.trim(),
                    remez: '',
                    derash: '',
                    sod: ''
                };
            }

            const title = (parsed.title || `חידוש על הפסוק: ${currentUvaAnalysis.verseText}`).trim();
            const peshat = (parsed.peshat || '').trim();
            const remez = (parsed.remez || '').trim();
            const derash = (parsed.derash || '').trim();
            const sod = (parsed.sod || '').trim();

            const mv = currentUvaAnalysis.matchedVerse;
            const sourceText = mv ? ` (${formatVerseSource(mv, false)})` : '';
            const verseCoord = mv ? `${mv.bookHeb} ${mv.chapter}, ${mv.verse}` : currentUvaAnalysis.verseText;

            const sectionBlocks = [
                { tag: '[פ] פשט:', text: peshat },
                { tag: '[ר] רמז:', text: remez },
                { tag: '[ד] דרש:', text: derash },
                { tag: '[ס] סוד:', text: sod }
            ].filter(s => s.text);

            const pardesBodyText = sectionBlocks.map(s => `${s.tag}\n${s.text}`).join('\n\n');
            const plainText = `כותרת: ${title}\nפסוק: ${currentUvaAnalysis.verseText}${sourceText}\n\n${pardesBodyText}`;

            lastAiChidush = { title, peshat, remez, derash, sod, pardesBodyText, plainText, verseCoord };

            if (aiContentEl) {
                const htmlSections = sectionBlocks.map(s => `
                    <div style="margin-top: 1rem; padding: 0.9rem 1.1rem; background: var(--bg-primary); border-right: 3px solid var(--accent-gold); border-radius: var(--border-radius-sm);">
                        <strong style="color: var(--accent-gold); display: block; margin-bottom: 0.35rem; font-family: var(--font-sans);">${escapeHtml(s.tag)}</strong>
                        <div style="font-size: 1.12rem;">${formatMultiline(s.text)}</div>
                    </div>
                `).join('');

                aiContentEl.innerHTML = `
                    <h4 style="margin: 0 0 0.75rem 0; font-size: 1.35rem; color: var(--text-primary);">${escapeHtml(title)}</h4>
                    ${htmlSections}
                `;
                aiContentEl.style.display = 'block';
            }
        } catch (err) {
            if (aiErrorEl) {
                aiErrorEl.innerHTML = `
                    <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem;">
                        <span><i class="fa-solid fa-triangle-exclamation"></i> ${escapeHtml(err.message || 'שגיאה לא צפויה')}</span>
                        <button type="button" class="uva-ai-open-settings-inline" style="background: var(--bg-primary); color: #c92a2a; border: 1px solid #ff8787; border-radius: var(--border-radius-sm); padding: 0.25rem 0.65rem; font-size: 0.82rem; cursor: pointer;">פתח הגדרות API</button>
                    </div>
                `;
                const inlineOpenBtn = aiErrorEl.querySelector('.uva-ai-open-settings-inline');
                if (inlineOpenBtn && aiSettingsPanel) {
                    inlineOpenBtn.addEventListener('click', () => {
                        aiSettingsPanel.style.display = 'block';
                        if (aiKeyInput) aiKeyInput.focus();
                    });
                }
                aiErrorEl.style.display = 'block';
            }
        } finally {
            if (aiLoadingEl) aiLoadingEl.style.display = 'none';
            if (aiGenerateBtn) aiGenerateBtn.disabled = false;
            if (aiRegenBtn) aiRegenBtn.disabled = false;
        }
    }

    if (aiGenerateBtn) {
        aiGenerateBtn.addEventListener('click', () => generateUvaAiChidush());
    }
    if (aiRegenBtn) {
        aiRegenBtn.addEventListener('click', () => generateUvaAiChidush());
    }
    if (aiCopyBtn) {
        aiCopyBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (lastAiChidush && lastAiChidush.plainText) {
                window.copyPlainText(lastAiChidush.plainText, aiCopyBtn);
            }
        });
    }
    if (aiToScribeBtn) {
        aiToScribeBtn.addEventListener('click', () => {
            if (!lastAiChidush) return;
            const titleInput = document.getElementById('edit-title');
            const verseEditInput = document.getElementById('edit-verse');
            const contentInput = document.getElementById('edit-content');
            if (titleInput) titleInput.value = lastAiChidush.title;
            if (verseEditInput) {
                verseEditInput.value = lastAiChidush.verseCoord;
                verseEditInput.dispatchEvent(new Event('blur'));
            }
            if (contentInput) contentInput.value = lastAiChidush.pardesBodyText;

            switchView('scribe-desk-view');
            document.querySelectorAll('.nav-link').forEach(link => {
                if (link.getAttribute('data-target') === 'scribe-desk-view') {
                    link.classList.add('active');
                } else {
                    link.classList.remove('active');
                }
            });
        });
    }
    if (aiCloseBtn && aiOutputPanel) {
        aiCloseBtn.addEventListener('click', () => {
            aiOutputPanel.style.display = 'none';
        });
    }
}

// --- History & Shared Verse Helpers ---
function addToHistory(type, query) {
    if (!query) return;
    const cleanQuery = query.trim();
    if (!cleanQuery) return;
    
    if (!State.searchHistory) {
        State.searchHistory = { gematria: [], wordRep: [], rashei: [], unified: [], anagram: [] };
    }
    if (!State.searchHistory[type]) {
        State.searchHistory[type] = [];
    }
    
    // Remove if already exists to put it at top
    State.searchHistory[type] = State.searchHistory[type].filter(item => item !== cleanQuery);
    
    // Insert at front
    State.searchHistory[type].unshift(cleanQuery);
    
    // Limit to 10
    if (State.searchHistory[type].length > 10) {
        State.searchHistory[type] = State.searchHistory[type].slice(0, 10);
    }
    
    localStorage.setItem('torah_search_history', JSON.stringify(State.searchHistory));
    
    // Re-render
    let listId = '';
    if (type === 'gematria') listId = 'gematria-history-list';
    else if (type === 'wordRep') listId = 'word-rep-history-list';
    else if (type === 'rashei') listId = 'rashei-history-list';
    else if (type === 'unified') listId = 'unified-history-list';
    else if (type === 'anagram') listId = 'anagram-history-list';
    
    renderHistoryPanel(type, listId);
}

function renderHistoryPanel(type, listId) {
    const listEl = document.getElementById(listId);
    if (!listEl) return;
    
    listEl.innerHTML = '';
    const history = (State.searchHistory && State.searchHistory[type]) ? State.searchHistory[type] : [];
    
    if (history.length === 0) {
        listEl.innerHTML = '<div style="color: var(--text-muted); font-size: 0.85rem; padding: 0.5rem; text-align: center;">אין היסטוריה.</div>';
        return;
    }
    
    history.forEach(item => {
        const div = document.createElement('div');
        div.className = 'history-item';
        div.textContent = item;
        div.title = item;
        div.addEventListener('click', () => {
            // Update shared verse and trigger input
            State.sharedVerse = item;
            localStorage.setItem('torah_shared_verse', item);
            
            let inputId = '';
            if (type === 'gematria') inputId = 'calc-input';
            else if (type === 'wordRep') inputId = 'verse-analysis-input';
            else if (type === 'rashei') inputId = 'rt-input';
            else if (type === 'unified') inputId = 'uva-input';
            else if (type === 'anagram') inputId = 'anagram-input';
            
            const inp = document.getElementById(inputId);
            if (inp) {
                inp.value = item;
                inp.dispatchEvent(new Event('input'));
            }
        });
        listEl.appendChild(div);
    });
}

function syncSharedVerseAndRenderHistories(targetId) {
    if (targetId === 'gematria-view') {
        const inp = document.getElementById('calc-input');
        if (inp) {
            if (State.sharedVerse && inp.value !== State.sharedVerse) {
                inp.value = State.sharedVerse;
                inp.dispatchEvent(new Event('input'));
            }
        }
        renderHistoryPanel('gematria', 'gematria-history-list');
    } else if (targetId === 'word-repetition-view') {
        const inp = document.getElementById('verse-analysis-input');
        if (inp) {
            if (State.sharedVerse && inp.value !== State.sharedVerse) {
                inp.value = State.sharedVerse;
                inp.dispatchEvent(new Event('input'));
            }
        }
        renderHistoryPanel('wordRep', 'word-rep-history-list');
    } else if (targetId === 'rashei-teivot-view') {
        const inp = document.getElementById('rt-input');
        if (inp) {
            if (State.sharedVerse && inp.value !== State.sharedVerse) {
                inp.value = State.sharedVerse;
                inp.dispatchEvent(new Event('input'));
            }
        }
        renderHistoryPanel('rashei', 'rashei-history-list');
    } else if (targetId === 'verse-analysis-unified-view') {
        const inp = document.getElementById('uva-input');
        if (inp) {
            if (State.sharedVerse && inp.value !== State.sharedVerse) {
                inp.value = State.sharedVerse;
                inp.dispatchEvent(new Event('input'));
            }
        }
        renderHistoryPanel('unified', 'unified-history-list');
        renderHistoryPanel('anagram', 'anagram-history-list');
    }
}

// --- Anagram / Letter Combination Finder Feature ---
function normalizeHebrewLetters(str) {
    if (!str) return "";
    return str.replace(/ך/g, 'כ')
              .replace(/ם/g, 'מ')
              .replace(/ן/g, 'נ')
              .replace(/ף/g, 'פ')
              .replace(/ץ/g, 'צ');
}

function getHebrewLetterCounts(str) {
    const counts = {};
    const normalized = normalizeHebrewLetters(stripNikud(str)).replace(/[^א-ת]/g, "");
    for (let i = 0; i < normalized.length; i++) {
        const char = normalized[i];
        counts[char] = (counts[char] || 0) + 1;
    }
    return counts;
}

function canFormWordFromCounts(wordCounts, availableCounts) {
    for (let letter in wordCounts) {
        if (!availableCounts[letter] || wordCounts[letter] > availableCounts[letter]) {
            return false;
        }
    }
    return true;
}

function ensureTanakhWordCorpus() {
    if (State.tanakhWordCorpus && State.tanakhWordCorpus.length > 0) {
        return State.tanakhWordCorpus;
    }
    if (!State.tanakhVerses || State.tanakhVerses.length === 0) {
        return [];
    }

    console.time("Building Tanakh Word Corpus");
    const wordFreqMap = {};
    
    State.tanakhVerses.forEach(v => {
        const cleanText = stripNikud(v.originalText).replace(/[^א-ת\s]/g, "").replace(/\s+/g, " ").trim();
        if (!cleanText) return;
        const words = cleanText.split(' ');
        words.forEach(w => {
            if (w.length >= 3) {
                wordFreqMap[w] = (wordFreqMap[w] || 0) + 1;
            }
        });
    });

    const corpus = [];
    for (let word in wordFreqMap) {
        const normCounts = getHebrewLetterCounts(word);
        corpus.push({
            word: word,
            count: wordFreqMap[word],
            length: word.length,
            normCounts: normCounts
        });
    }

    State.tanakhWordCorpus = corpus;
    console.timeEnd("Building Tanakh Word Corpus");
    console.log(`Indexed ${corpus.length} unique 3+ letter words from Tanakh.`);
    return corpus;
}

function initAnagramFinder() {
    const input = document.getElementById('anagram-input');
    const searchBtn = document.getElementById('anagram-search-btn');
    const summaryBar = document.getElementById('anagram-summary-bar');
    const resultsContainer = document.getElementById('anagram-results-container');
    const lengthGroupsContainer = document.getElementById('anagram-length-groups');
    const totalWordsEl = document.getElementById('anagram-total-words');
    const maxLengthEl = document.getElementById('anagram-max-length');
    const breakdownEl = document.getElementById('anagram-letters-breakdown');

    if (!input) return;

    function runAnagramSearch() {
        const rawInput = input.value.trim();

        if (!rawInput) {
            summaryBar.style.display = 'none';
            resultsContainer.style.display = 'none';
            return;
        }


        // Clean input letters: keep Hebrew letters only
        const cleanLetters = stripNikud(rawInput).replace(/[^א-ת]/g, "");
        if (cleanLetters.length < 3) {
            summaryBar.style.display = 'block';
            totalWordsEl.textContent = "0";
            maxLengthEl.textContent = "0";
            breakdownEl.innerHTML = `<span style="color: var(--text-muted);">נא להזין לפחות 3 אותיות בעברית.</span>`;
            resultsContainer.style.display = 'none';
            return;
        }

        // Add to history
        addToHistory('anagram', rawInput);

        // 1. Get input letter counts
        const inputCounts = getHebrewLetterCounts(cleanLetters);
        const totalInputLetters = Object.values(inputCounts).reduce((a, b) => a + b, 0);

        // Render letter breakdown
        breakdownEl.innerHTML = "";
        for (let letter in inputCounts) {
            const badge = document.createElement('span');
            badge.style.cssText = "background: var(--bg-primary); border: 1px solid var(--border-gold); padding: 0.2rem 0.6rem; border-radius: var(--border-radius-sm); color: var(--text-primary);";
            badge.innerHTML = `<strong>${letter}</strong>: ${inputCounts[letter]}`;
            breakdownEl.appendChild(badge);
        }

        // 2. Ensure corpus and filter matches
        const corpus = ensureTanakhWordCorpus();
        const matchingWords = [];

        for (let item of corpus) {
            if (item.length <= totalInputLetters && item.length >= 3) {
                if (canFormWordFromCounts(item.normCounts, inputCounts)) {
                    matchingWords.push(item);
                }
            }
        }

        if (matchingWords.length === 0) {
            summaryBar.style.display = 'block';
            totalWordsEl.textContent = "0";
            maxLengthEl.textContent = "0";
            resultsContainer.style.display = 'block';
            lengthGroupsContainer.innerHTML = `
                <div class="empty-state" style="padding: 2.5rem; text-align: center; background: var(--bg-secondary); border-radius: var(--border-radius-md); border: 1px solid var(--border-color);">
                    <p style="font-size: 1.1rem; color: var(--text-muted); margin: 0;">
                        לא נמצאו מילים במאגר התנ"ך בנות 3 אותיות ומעלה שניתן להרכיב מאותיות אלו.
                    </p>
                </div>
            `;
            return;
        }

        // 3. Group matching words by length
        const groupsByLength = {};
        let maxWordLen = 0;

        matchingWords.forEach(item => {
            if (!groupsByLength[item.length]) {
                groupsByLength[item.length] = [];
            }
            groupsByLength[item.length].push(item);
            if (item.length > maxWordLen) {
                maxWordLen = item.length;
            }
        });

        // Update summary
        summaryBar.style.display = 'block';
        totalWordsEl.textContent = matchingWords.length.toLocaleString('he-IL');
        maxLengthEl.textContent = maxWordLen;

        // 4. Render groups
        lengthGroupsContainer.innerHTML = "";

        const countsByCat = {};
        ALL_ANAGRAM_CAT_KEYS.forEach(k => { countsByCat[k] = 0; });
        matchingWords.forEach(m => {
            const cat = getAnagramCategory(m.word, rawInput);
            m._anagramCat = cat;
            countsByCat[cat] = (countsByCat[cat] || 0) + 1;
        });
        const enabledCats = loadEnabledAnagramCats();
        const getFilteredMatches = () => matchingWords.filter(m => enabledCats.has(m._anagramCat || getAnagramCategory(m.word, rawInput)));

        // Add interactive legend at top of length groups
        const legendDiv = document.createElement('div');
        legendDiv.innerHTML = getAnagramLegendHtml(enabledCats, countsByCat);
        const legendEl = legendDiv.firstElementChild;
        lengthGroupsContainer.appendChild(legendEl);

        let sortMode = State.anagramSortMode || 'length';

        const controlsDiv = document.createElement('div');
        controlsDiv.className = 'anagram-sort-controls';
        controlsDiv.style.cssText = "display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.75rem; margin-bottom: 1rem; background: var(--bg-primary); border: 1px solid var(--border-gold); padding: 0.5rem 0.9rem; border-radius: var(--border-radius-sm);";
        
        controlsDiv.innerHTML = `
            <div style="font-weight: bold; color: var(--accent-gold); font-size: 0.9rem; display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap;">
                <span><i class="fa-solid fa-arrow-down-a-z"></i> תצוגת סידור:</span>
                <span class="anagram-visible-count" style="font-size: 0.82rem; color: var(--text-muted); font-weight: 600;"></span>
            </div>
            <div style="display: flex; gap: 0.4rem; flex-wrap: wrap; align-items: center;">
                <button type="button" class="category-tab anagram-sort-btn-len ${sortMode === 'length' ? 'active' : ''}" style="padding: 0.25rem 0.75rem; font-size: 0.85rem;">
                    <i class="fa-solid fa-text-width"></i> לפי כמות אותיות
                </button>
                <button type="button" class="category-tab anagram-sort-btn-cat ${sortMode === 'category' ? 'active' : ''}" style="padding: 0.25rem 0.75rem; font-size: 0.85rem;">
                    <i class="fa-solid fa-palette"></i> לפי קטגוריות
                </button>
                <button type="button" class="category-tab anagram-copy-btn" style="padding: 0.25rem 0.75rem; font-size: 0.85rem; color: var(--accent-gold); border-color: var(--border-gold); margin-right: 0.35rem; cursor: pointer;">
                    <i class="fa-solid fa-copy"></i> העתק תוצאות
                </button>
            </div>
        `;
        lengthGroupsContainer.appendChild(controlsDiv);

        const cardsContainer = document.createElement('div');
        cardsContainer.className = 'anagram-cards-container';
        lengthGroupsContainer.appendChild(cardsContainer);

        function onAnagramFinderPillClick(item) {
            const panel = document.getElementById('anagram-detail-panel');
            const titleEl = document.getElementById('anagram-detail-title');
            const contentEl = document.getElementById('anagram-detail-content');
            if (!panel || !titleEl || !contentEl) return;

            titleEl.innerHTML = `<i class="fa-solid fa-magnifying-glass"></i> פסוקים המכילים את המילה: <strong>${item.word}</strong> (${item.count} מופעים)`;

            const regex = new RegExp('(^|[^א-ת])' + item.word + '($|[^א-ת])');
            const matches = State.tanakhVerses.filter(v => regex.test(v.cleanText));

            if (matches.length === 0) {
                contentEl.innerHTML = `<div style="color:var(--text-muted); text-align:center; padding:1rem;">לא נמצאו פסוקים.</div>`;
            } else {
                const limit = 50;
                let html = `<div style="font-size:0.9rem; color:var(--text-muted); margin-bottom:0.75rem;">מציג ${Math.min(matches.length, limit)} מתוך ${matches.length} פסוקים:</div>`;
                matches.slice(0, limit).forEach(v => {
                    const srcLabel = `(${v.bookHeb} פרק ${numberToHebrew(v.chapter)} פסוק ${numberToHebrew(v.verse)})`;
                    html += `<div style="padding:0.4rem 0; border-bottom:1px solid var(--border-color);">${v.originalText} <span style="color:var(--accent-gold); font-size:0.85rem; font-family:var(--font-sans);">${srcLabel}</span></div>`;
                });
                contentEl.innerHTML = html;
            }

            panel.style.display = 'block';
            panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }

        function updateFinderView() {
            const filtered = getFilteredMatches();
            controlsDiv.querySelector('.anagram-sort-btn-len').classList.toggle('active', sortMode === 'length');
            controlsDiv.querySelector('.anagram-sort-btn-cat').classList.toggle('active', sortMode === 'category');
            const visEl = controlsDiv.querySelector('.anagram-visible-count');
            if (visEl) visEl.textContent = `(מוצגות ${filtered.length} מתוך ${matchingWords.length} מילים)`;
            const copyEl = controlsDiv.querySelector('.anagram-copy-btn');
            if (copyEl) copyEl.innerHTML = `<i class="fa-solid fa-copy"></i> העתק תוצאות (${filtered.length})`;
            if (filtered.length === 0) {
                cardsContainer.innerHTML = '<div class="empty-state" style="padding: 1.25rem 0;"><p>כל הקטגוריות מכובות — בחר קטגוריה אחת או יותר במקרא למעלה להצגה והעתקה.</p></div>';
                return;
            }
            renderAnagramCards(cardsContainer, filtered, rawInput, sortMode, onAnagramFinderPillClick);
        }

        bindAnagramLegendToggles(legendEl, enabledCats, updateFinderView);

        controlsDiv.querySelector('.anagram-sort-btn-len').addEventListener('click', () => {
            sortMode = 'length';
            State.anagramSortMode = 'length';
            updateFinderView();
        });

        controlsDiv.querySelector('.anagram-sort-btn-cat').addEventListener('click', () => {
            sortMode = 'category';
            State.anagramSortMode = 'category';
            updateFinderView();
        });

        controlsDiv.querySelector('.anagram-copy-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            const filtered = getFilteredMatches();
            if (filtered.length === 0) return;
            let plainText = '';
            if (sortMode === 'category') {
                const groupsByCat = {};
                ANAGRAM_CATEGORIES_CONFIG.forEach(c => { groupsByCat[c.key] = []; });
                filtered.forEach(it => {
                    const cat = it._anagramCat || getAnagramCategory(it.word, rawInput);
                    if (!groupsByCat[cat]) groupsByCat[cat] = [];
                    groupsByCat[cat].push(it);
                });
                const sections = [];
                ANAGRAM_CATEGORIES_CONFIG.forEach(catConfig => {
                    const list = groupsByCat[catConfig.key];
                    if (!list || list.length === 0) return;
                    const wordsStr = list.map(w => `${w.word} (${w.count})`).join(', ');
                    sections.push(`${catConfig.name} (${list.length} מילים):\n${wordsStr}`);
                });
                plainText = sections.join('\n\n');
            } else {
                const groupsByLength = {};
                filtered.forEach(it => {
                    if (!groupsByLength[it.length]) groupsByLength[it.length] = [];
                    groupsByLength[it.length].push(it);
                });
                const sortedLens = Object.keys(groupsByLength).map(Number).sort((a, b) => b - a);
                const sections = [];
                sortedLens.forEach(l => {
                    const list = groupsByLength[l];
                    const wordsStr = list.map(w => `${w.word} (${w.count})`).join(', ');
                    sections.push(`מילים בנות ${l} אותיות (${list.length} מילים):\n${wordsStr}`);
                });
                plainText = sections.join('\n\n');
            }
            window.copyPlainText(plainText, controlsDiv.querySelector('.anagram-copy-btn'));
        });

        updateFinderView();

        resultsContainer.style.display = 'block';
    }

    let anagramDebounce = null;
    input.addEventListener('input', () => {
        clearTimeout(anagramDebounce);
        anagramDebounce = setTimeout(() => {
            runAnagramSearch();
        }, 400);
    });

    if (searchBtn) {
        searchBtn.addEventListener('click', () => {
            clearTimeout(anagramDebounce);
            runAnagramSearch();
        });
    }

    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            clearTimeout(anagramDebounce);
            runAnagramSearch();
        }
    });
}

// --- Multi-Verse / Chapter Gematria Analysis (Book Distribution) ---
function initMultiVerseGematria() {
    const input = document.getElementById('multi-gematria-input');
    const analyzeBtn = document.getElementById('multi-gematria-btn');
    const resultsContainer = document.getElementById('multi-gematria-results');
    const summaryEl = document.getElementById('multi-gematria-summary');
    const booksListEl = document.getElementById('multi-gematria-books-list');
    const sortControls = document.getElementById('multi-gematria-sort-controls');
    const sortCanonicalBtn = document.getElementById('sort-books-canonical');
    const sortCountBtn = document.getElementById('sort-books-count');

    if (!input || !analyzeBtn) return;

    // Chapter Auto-Loader Dropdowns
    const mgBookSelect = document.getElementById('mg-book-select');
    const mgChapterSelect = document.getElementById('mg-chapter-select');
    const mgLoadBtn = document.getElementById('mg-load-chapter-btn');

    if (mgBookSelect && mgChapterSelect && mgLoadBtn) {
        // Populate book dropdown once
        if (mgBookSelect.options.length <= 1 && typeof TanakhData !== 'undefined') {
            const bookOrderMap = [
                ["בראשית","Gen"],["שמות","Exod"],["ויקרא","Lev"],["במדבר","Num"],["דברים","Deut"],
                ["יהושע","Josh"],["שופטים","Judg"],["שמואל א","1Sam"],["שמואל ב","2Sam"],
                ["מלכים א","1Kgs"],["מלכים ב","2Kgs"],["ישעיהו","Isa"],["ירמיהו","Jer"],
                ["יחזקאל","Ezek"],["הושע","Hos"],["יואל","Joel"],["עמוס","Amos"],
                ["עובדיה","Obad"],["יונה","Jonah"],["מיכה","Mic"],["נחום","Nah"],
                ["חבקוק","Hab"],["צפניה","Zeph"],["חגי","Hag"],["זכריה","Zech"],["מלאכי","Mal"],
                ["תהילים","Ps"],["משלי","Prov"],["איוב","Job"],["שיר השירים","Song"],
                ["רות","Ruth"],["איכה","Lam"],["קהלת","Eccl"],["אסתר","Esth"],
                ["דניאל","Dan"],["עזרא","Ezra"],["נחמיה","Neh"],["דברי הימים א","1Chr"],["דברי הימים ב","2Chr"]
            ];
            bookOrderMap.forEach(([heb, rk]) => {
                if (TanakhData[rk]) {
                    const opt = document.createElement('option');
                    opt.value = rk;
                    opt.dataset.heb = heb;
                    opt.textContent = heb;
                    mgBookSelect.appendChild(opt);
                }
            });
        }

        mgBookSelect.addEventListener('change', () => {
            const rk = mgBookSelect.value;
            mgChapterSelect.innerHTML = '<option value="">-- בחר פרק --</option>';
            mgChapterSelect.disabled = true;
            mgLoadBtn.disabled = true;

            if (rk && TanakhData[rk]) {
                const numChapters = TanakhData[rk].length;
                for (let c = 1; c <= numChapters; c++) {
                    const opt = document.createElement('option');
                    opt.value = c;
                    opt.textContent = `פרק ${numberToHebrew(c)}`;
                    mgChapterSelect.appendChild(opt);
                }
                mgChapterSelect.disabled = false;
            }
        });

        mgChapterSelect.addEventListener('change', () => {
            mgLoadBtn.disabled = !mgChapterSelect.value;
        });

        mgLoadBtn.addEventListener('click', () => {
            const rk = mgBookSelect.value;
            const cNum = parseInt(mgChapterSelect.value, 10);
            const selectedOpt = mgBookSelect.options[mgBookSelect.selectedIndex];
            const bookHeb = selectedOpt ? selectedOpt.dataset.heb : '';

            if (!bookHeb || !cNum || !State.tanakhVerses) return;

            // Filter verses for this book and chapter
            const chapterVerses = State.tanakhVerses.filter(v => v.bookHeb === bookHeb && v.chapter === cNum);
            if (chapterVerses.length === 0) return;

            // Extract each verse onto its own line
            const formattedText = chapterVerses.map(v => v.originalText).join('\n');
            input.value = formattedText;

            // Run analysis immediately
            clearTimeout(multiDebounce);
            runAnalysis();
        });
    }

    let currentSortMode = 'canonical'; // 'canonical' or 'count'
    let lastBookStats = null;
    let lastLinesData = null;

    const canonicalBookOrder = [
        "בראשית", "שמות", "ויקרא", "במדבר", "דברים",
        "יהושע", "שופטים", "שמואל א", "שמואל ב", "מלכים א", "מלכים ב",
        "ישעיהו", "ירמיהו", "יחזקאל",
        "הושע", "יואל", "עמוס", "עובדיה", "יונה", "מיכה", "נחום", "חבקוק", "צפניה", "חגי", "זכריה", "מלאכי",
        "תהילים", "משלי", "איוב", "שיר השירים", "רות", "איכה", "קהלת", "אסתר", "דניאל", "עזרא", "נחמיה", "דברי הימים א", "דברי הימים ב"
    ];

    function renderResults() {
        if (!lastBookStats || !lastLinesData || lastLinesData.length === 0) {
            resultsContainer.style.display = 'none';
            sortControls.style.display = 'none';
            return;
        }

        // Calculate totals
        let totalMatchesAll = 0;
        const activeBooks = [];

        for (let bookHeb in lastBookStats) {
            const stats = lastBookStats[bookHeb];
            if (stats.totalMatchesCount > 0) {
                activeBooks.push(stats);
                totalMatchesAll += stats.totalMatchesCount;
            }
        }

        if (activeBooks.length === 0) {
            summaryEl.innerHTML = `
                <div style="text-align: center; color: var(--text-muted);">
                    <p style="margin: 0; font-size: 1.1rem;">נבדקו ${lastLinesData.length} שורות/פסוקים. לא נמצאו פסוקים במאגר בעלי גימטריה זהה.</p>
                </div>
            `;
            booksListEl.innerHTML = "";
            resultsContainer.style.display = 'block';
            sortControls.style.display = 'none';
            return;
        }

        // Sort active books based on sort mode
        if (currentSortMode === 'count') {
            activeBooks.sort((a, b) => b.totalMatchesCount - a.totalMatchesCount);
        } else {
            activeBooks.sort((a, b) => {
                const idxA = canonicalBookOrder.indexOf(a.bookHeb);
                const idxB = canonicalBookOrder.indexOf(b.bookHeb);
                return (idxA !== -1 ? idxA : 999) - (idxB !== -1 ? idxB : 999);
            });
        }

        // Render Summary Box in exact format requested by user
        let summaryRowsHtml = activeBooks.map(b => `
            <div style="display: flex; justify-content: space-between; align-items: center; padding: 0.25rem 0.5rem; border-bottom: 1px dashed var(--border-color);">
                <span style="font-weight: bold; color: var(--text-primary);">${b.bookHeb}</span>
                <span style="font-weight: 900; color: var(--accent-gold); font-size: 1.15rem;">${b.totalMatchesCount}</span>
            </div>
        `).join('');

        summaryEl.innerHTML = `
            <div style="margin-bottom: 1rem; border-bottom: 1px solid var(--border-gold); padding-bottom: 0.5rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem;">
                <div>
                    <strong style="color: var(--accent-gold); font-size: 1.25rem;"><i class="fa-solid fa-chart-line"></i> סיכום התפלגות לפי ספרים</strong>
                    <div style="color: var(--text-muted); font-size: 0.95rem; margin-top: 0.2rem;">
                        נבדקו <strong>${lastLinesData.length}</strong> שורות/פסוקים | <strong>${activeBooks.length}</strong> ספרים | סה"כ <strong>${totalMatchesAll}</strong> הקבלות
                    </div>
                </div>
                <button type="button" class="category-tab mg-copy-all-btn" style="padding: 0.3rem 0.8rem; font-size: 0.88rem; color: var(--accent-gold); border-color: var(--border-gold); cursor: pointer;">
                    <i class="fa-solid fa-copy"></i> העתק את כל ההקבלות
                </button>
            </div>
            <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 0.5rem 1.5rem; font-family: var(--font-sans);">
                ${summaryRowsHtml}
            </div>
        `;

        const copyAllBtn = summaryEl.querySelector('.mg-copy-all-btn');
        if (copyAllBtn) {
            copyAllBtn.addEventListener('click', () => {
                const bookSections = activeBooks.map(b => {
                    const lines = b.verseMatches.map(m => {
                        const src = formatVerseSource(m.matchedVerse);
                        return `[שורה #${m.lineNum}] ${m.matchedVerse.originalText} ${src}`;
                    });
                    return `ספר ${b.bookHeb} (${b.totalMatchesCount} הקבלות):\n` + lines.join('\n');
                });
                window.copyPlainText(`סיכום הקבלות גימטריה לפי ספרים:\n\n` + bookSections.join('\n\n'), copyAllBtn);
            });
        }

        // Render Detailed Expandable Cards per Book
        booksListEl.innerHTML = "";
        activeBooks.forEach(b => {
            const bookCard = document.createElement('div');
            bookCard.className = 'multi-gematria-book-card';
            bookCard.style.cssText = "background: var(--bg-secondary); border: 1px solid var(--border-gold); border-radius: var(--border-radius-md); padding: 1.25rem 1.5rem;";

            const header = document.createElement('div');
            header.style.cssText = "display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem;";
            header.innerHTML = `
                <div style="display: flex; align-items: center; gap: 0.75rem;">
                    <h4 style="margin: 0; color: var(--accent-gold); font-size: 1.2rem;">
                        <i class="fa-solid fa-book"></i> ספר ${b.bookHeb}
                    </h4>
                    <span style="font-size: 0.85rem; background: rgba(var(--accent-gold-rgb), 0.18); color: var(--accent-gold); padding: 0.15rem 0.65rem; border-radius: 12px; font-weight: bold;">
                        ${b.totalMatchesCount} הקבלות
                    </span>
                </div>
                <button type="button" class="category-tab mg-book-copy-btn" style="padding: 0.2rem 0.6rem; font-size: 0.8rem; color: var(--accent-gold); border-color: var(--border-gold); cursor: pointer;">
                    <i class="fa-solid fa-copy"></i> העתק
                </button>
            `;

            const copyBookBtn = header.querySelector('.mg-book-copy-btn');
            if (copyBookBtn) {
                copyBookBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const lines = b.verseMatches.map(m => {
                        const src = formatVerseSource(m.matchedVerse);
                        return `[שורה #${m.lineNum}] ${m.matchedVerse.originalText} ${src}`;
                    });
                    window.copyPlainText(`ספר ${b.bookHeb} (${b.totalMatchesCount} הקבלות):\n` + lines.join('\n'), copyBookBtn);
                });
            }

            const detailsList = document.createElement('div');
            detailsList.style.cssText = "margin-top: 1rem; border-top: 1px solid var(--border-color); padding-top: 0.75rem; display: flex; flex-direction: column; gap: 0.75rem; font-family: var(--font-serif); font-size: 1.15rem; line-height: 1.6;";

            b.verseMatches.forEach(matchInfo => {
                const item = document.createElement('div');
                item.style.cssText = "cursor: pointer; padding: 0.4rem 0; border-bottom: 1px solid var(--border-color); transition: color 0.2s;";
                item.addEventListener('mouseenter', () => { item.style.color = 'var(--accent-gold)'; });
                item.addEventListener('mouseleave', () => { item.style.color = ''; });

                const insightMatch = findInsightByCoordinate(matchInfo.matchedVerse.bookHeb, matchInfo.matchedVerse.chapter, matchInfo.matchedVerse.verse);

                if (insightMatch) {
                    item.addEventListener('click', () => {
                        openInsightReader(insightMatch.id);
                        switchView('insight-reader-view');
                    });
                } else {
                    item.addEventListener('click', () => {
                        document.getElementById('edit-verse').value = `${matchInfo.matchedVerse.bookHeb} ${matchInfo.matchedVerse.chapter}, ${matchInfo.matchedVerse.verse}`;
                        document.getElementById('edit-verse').dispatchEvent(new Event('blur'));
                        switchView('scribe-desk-view');
                        document.querySelectorAll('.nav-link').forEach(link => {
                            if (link.getAttribute('data-target') === 'scribe-desk-view') {
                                link.classList.add('active');
                            } else {
                                link.classList.remove('active');
                            }
                        });
                    });
                }

                const sourceLabel = formatVerseSource(matchInfo.matchedVerse);
                item.innerHTML = `
                    <div style="font-size: 0.85rem; color: var(--text-muted); font-family: var(--font-sans); margin-bottom: 0.15rem;">
                        הקבלה לשורה #${matchInfo.lineNum} (גימטריה: ${matchInfo.gematria})
                    </div>
                    <div>${matchInfo.matchedVerse.originalText} <span style="color: var(--accent-gold); font-size: 0.95rem; font-family: var(--font-sans);">${sourceLabel}</span></div>
                `;
                detailsList.appendChild(item);
            });

            bookCard.appendChild(header);
            bookCard.appendChild(detailsList);
            booksListEl.appendChild(bookCard);
        });

        resultsContainer.style.display = 'block';
        sortControls.style.display = 'flex';
    }

    function runAnalysis() {
        const rawText = input.value.trim();
        if (!rawText) {
            resultsContainer.style.display = 'none';
            sortControls.style.display = 'none';
            return;
        }

        // Note: Excluded from State.sharedVerse per user request
        addToHistory('gematria', rawText);

        const lines = rawText.split('\n').map(l => l.trim()).filter(l => l.length > 0);
        if (lines.length === 0) {
            resultsContainer.style.display = 'none';
            sortControls.style.display = 'none';
            return;
        }

        const linesData = [];
        const bookStats = {};

        lines.forEach((lineText, idx) => {
            const score = calculateGematria(lineText);
            if (score > 0) {
                const matches = State.tanakhVerses.filter(v => v.gematria === score);
                linesData.push({
                    lineNum: idx + 1,
                    lineText: lineText,
                    gematria: score,
                    matchesCount: matches.length
                });

                matches.forEach(m => {
                    if (!bookStats[m.bookHeb]) {
                        bookStats[m.bookHeb] = {
                            bookHeb: m.bookHeb,
                            totalMatchesCount: 0,
                            verseMatches: []
                        };
                    }
                    bookStats[m.bookHeb].totalMatchesCount += 1;
                    bookStats[m.bookHeb].verseMatches.push({
                        lineNum: idx + 1,
                        lineText: lineText,
                        gematria: score,
                        matchedVerse: m
                    });
                });
            }
        });

        lastLinesData = linesData;
        lastBookStats = bookStats;
        renderResults();
    }

    let multiDebounce = null;
    input.addEventListener('input', () => {
        clearTimeout(multiDebounce);
        multiDebounce = setTimeout(() => {
            runAnalysis();
        }, 500);
    });

    analyzeBtn.addEventListener('click', () => {
        clearTimeout(multiDebounce);
        runAnalysis();
    });

    if (sortCanonicalBtn && sortCountBtn) {
        sortCanonicalBtn.addEventListener('click', () => {
            currentSortMode = 'canonical';
            sortCanonicalBtn.classList.add('active');
            sortCountBtn.classList.remove('active');
            renderResults();
        });
        sortCountBtn.addEventListener('click', () => {
            currentSortMode = 'count';
            sortCountBtn.classList.add('active');
            sortCanonicalBtn.classList.remove('active');
            renderResults();
        });
    }
}

// ==========================================
// --- SHARED VERSE MARKING ENGINE ---
// ==========================================
window.VerseMarksEngine = (function() {
    const STORAGE_KEY = 'tanakh_verse_marks_v1';
    const TOOL_KEY = 'tanakh_mark_tool_v1';
    const VALID_TOOLS = ['read', 'yellow', 'blue', 'rose', 'purple', 'excl', 'quest', 'star', 'bold', 'underline', 'erase', 'inspect'];
    const BG_TOOLS = ['read', 'yellow', 'blue', 'rose', 'purple'];
    const BADGE_TOOLS = ['excl', 'quest', 'star'];
    const BADGE_META = {
        excl: { text: '!', cls: 'vm-badge-excl', title: 'סימן קריאה' },
        quest: { text: '?', cls: 'vm-badge-quest', title: 'לעיון / שאלה' },
        star: { text: '★', cls: 'vm-badge-star', title: 'מועדף' }
    };

    let marksCache = null;

    function loadMarks() {
        if (marksCache) return marksCache;
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            marksCache = raw ? (JSON.parse(raw) || {}) : {};
        } catch (e) {
            marksCache = {};
        }
        return marksCache;
    }

    function saveMarks() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(marksCache || {}));
        } catch (e) {}
    }

    function getActiveTool() {
        try {
            const t = localStorage.getItem(TOOL_KEY);
            if (VALID_TOOLS.includes(t)) return t;
        } catch (e) {}
        return 'read';
    }

    function syncAllToolbars() {
        const active = getActiveTool();
        document.querySelectorAll('.tp-marks-toolbar-row [data-vm-tool]').forEach(btn => {
            const isAct = btn.getAttribute('data-vm-tool') === active;
            btn.classList.toggle('active', isAct);
            btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
        });
    }

    function setActiveTool(tool) {
        if (!VALID_TOOLS.includes(tool)) return;
        try {
            localStorage.setItem(TOOL_KEY, tool);
        } catch (e) {}
        syncAllToolbars();
    }

    function canonKey(v) {
        if (typeof v === 'string') return v;
        if (v && typeof v.markKey === 'string') return v.markKey;
        return `${v.bookHeb}:${v.chapter}:${v.verse}`;
    }

    function getMark(v) {
        const map = loadMarks();
        return map[canonKey(v)] || null;
    }

    function applyToolToVerse(v, toolOverride) {
        const map = loadMarks();
        const key = canonKey(v);
        const tool = toolOverride || getActiveTool();
        if (tool === 'inspect') return map[key] || null;
        if (tool === 'erase') {
            delete map[key];
            saveMarks();
            return null;
        }

        const prev = map[key] || {};
        const next = {
            bg: prev.bg || null,
            badges: Array.isArray(prev.badges) ? prev.badges.slice() : [],
            bold: Boolean(prev.bold),
            underline: Boolean(prev.underline)
        };

        if (BG_TOOLS.includes(tool)) {
            next.bg = (next.bg === tool) ? null : tool;
        } else if (BADGE_TOOLS.includes(tool)) {
            const idx = next.badges.indexOf(tool);
            if (idx >= 0) next.badges.splice(idx, 1);
            else next.badges.push(tool);
        } else if (tool === 'bold') {
            next.bold = !next.bold;
        } else if (tool === 'underline') {
            next.underline = !next.underline;
        }

        if (!next.bg && next.badges.length === 0 && !next.bold && !next.underline) {
            delete map[key];
            saveMarks();
            return null;
        }
        map[key] = next;
        saveMarks();
        return next;
    }

    function clearVerses(verses) {
        if (!Array.isArray(verses) || verses.length === 0) return;
        const map = loadMarks();
        verses.forEach(v => { delete map[canonKey(v)]; });
        saveMarks();
    }

    function countMarked(verses) {
        if (!Array.isArray(verses)) return { read: 0, total: 0, any: 0 };
        const map = loadMarks();
        let read = 0, any = 0;
        verses.forEach(v => {
            const m = map[canonKey(v)];
            if (m) {
                any++;
                if (m.bg === 'read') read++;
            }
        });
        return { read, any, total: verses.length };
    }

    function getBadgeHost(nodes) {
        const arr = Array.from(nodes || []);
        const mikraNode = arr.find(n =>
            n.classList.contains('tp-cont-verse-mikra') ||
            n.classList.contains('tp-split-verse-item') ||
            n.classList.contains('tp-aligned-row') ||
            n.classList.contains('tp-row-card')
        ) || arr[0];
        if (!mikraNode) return null;
        if (mikraNode.classList.contains('tp-aligned-row')) {
            return mikraNode.querySelector('.tp-aligned-cell-mikra > div:last-child') || mikraNode;
        }
        if (mikraNode.classList.contains('tp-split-verse-item')) {
            return mikraNode.querySelector('div:last-child') || mikraNode;
        }
        if (mikraNode.classList.contains('tp-row-card')) {
            return mikraNode.querySelector('.tp-row-mikra') || mikraNode;
        }
        return mikraNode;
    }

    function applyMarkToNodes(nodes, mark) {
        const arr = Array.from(nodes || []);
        arr.forEach(el => {
            BG_TOOLS.forEach(bg => el.classList.remove(`vm-bg-${bg}`));
            el.classList.remove('vm-bold', 'vm-underline');
            if (mark) {
                if (mark.bg) el.classList.add(`vm-bg-${mark.bg}`);
                if (mark.bold) el.classList.add('vm-bold');
                if (mark.underline) el.classList.add('vm-underline');
            }
        });

        const host = getBadgeHost(arr);
        if (!host) return;
        const oldWrap = host.querySelector(':scope > .vm-badges-wrap');
        if (oldWrap) oldWrap.remove();

        if (mark && Array.isArray(mark.badges) && mark.badges.length > 0) {
            const wrap = document.createElement('span');
            wrap.className = 'vm-badges-wrap';
            mark.badges.forEach(b => {
                const meta = BADGE_META[b];
                if (!meta) return;
                const sp = document.createElement('span');
                sp.className = `vm-badge ${meta.cls}`;
                sp.textContent = meta.text;
                sp.title = meta.title;
                wrap.appendChild(sp);
            });
            const verseNumEl = host.querySelector(':scope > .tp-verse-num, :scope > .tp-verse-num-inline');
            if (verseNumEl && verseNumEl.nextSibling) {
                host.insertBefore(wrap, verseNumEl.nextSibling);
            } else if (verseNumEl) {
                host.appendChild(wrap);
            } else {
                host.insertBefore(wrap, host.firstChild);
            }
        }
    }

    function updateCounter(counterEl, verses) {
        if (!counterEl) return;
        const stats = countMarked(verses);
        counterEl.textContent = `נקראו: ${stats.read}/${stats.total}`;
    }

    function decorateContainer(container, verses, localKeyFn, counterEl) {
        if (!container || !Array.isArray(verses)) return;
        const map = loadMarks();
        verses.forEach(v => {
            const m = map[canonKey(v)];
            if (!m) return;
            const lKey = localKeyFn(v);
            const nodes = container.querySelectorAll(`[data-vkey="${lKey}"]`);
            if (nodes.length > 0) applyMarkToNodes(nodes, m);
        });
        updateCounter(counterEl, verses);
    }

    function handleVerseClick(e, v, container, localKey, fallbackDetailFn, anchorEl, onAfterMark) {
        if (e && e.target && e.target.closest('button, a, .tp-chazal-badge')) return;
        const activeTool = getActiveTool();
        if (activeTool === 'inspect' && typeof fallbackDetailFn === 'function') {
            fallbackDetailFn(v, anchorEl);
            return;
        }
        const effectiveTool = activeTool === 'inspect' ? 'read' : activeTool;
        const updated = applyToolToVerse(v, effectiveTool);
        if (container) {
            const nodes = container.querySelectorAll(`[data-vkey="${localKey}"]`);
            applyMarkToNodes(nodes, updated);
        }
        if (typeof onAfterMark === 'function') onAfterMark();
    }

    function renderToolbarHtml(prefix, opts = {}) {
        const includeInspect = Boolean(opts.includeInspect);
        const tool = getActiveTool();
        const cls = (t) => `tp-chip-btn vm-tool-btn${t === tool ? ' active' : ''}`;
        const prs = (t) => t === tool ? 'true' : 'false';
        const inspectBtnHtml = includeInspect
            ? `<button type="button" class="${cls('inspect')}" data-vm-tool="inspect" aria-pressed="${prs('inspect')}" title="מצב פירוט — לחיצה תציג פירוט"><i class="fa-solid fa-magnifying-glass"></i> פירוט פסוק</button>`
            : '';
        return `
            <div class="tp-toolbar-row tp-marks-toolbar-row" id="${prefix}-marks-toolbar" role="toolbar" aria-label="כלי סימון וקריאה">
                <div class="vm-tools-group">
                    <span class="vm-group-label"><i class="fa-solid fa-highlighter"></i> מצב סימון (לחיצה על קטע):</span>
                    <button type="button" class="${cls('read')}" data-vm-tool="read" aria-pressed="${prs('read')}" title="סימון קריאה (ברירת מחדל) — לחיצה צובעת קטע כנקרא"><span class="vm-dot vm-dot-read"></span> ✓ נקרא</button>
                    <button type="button" class="${cls('yellow')} vm-swatch-btn" data-vm-tool="yellow" aria-pressed="${prs('yellow')}" title="מרקר צהוב"><span class="vm-dot vm-dot-yellow"></span> צהוב</button>
                    <button type="button" class="${cls('blue')} vm-swatch-btn" data-vm-tool="blue" aria-pressed="${prs('blue')}" title="מרקר כחול"><span class="vm-dot vm-dot-blue"></span> כחול</button>
                    <button type="button" class="${cls('rose')} vm-swatch-btn" data-vm-tool="rose" aria-pressed="${prs('rose')}" title="מרקר אדום"><span class="vm-dot vm-dot-rose"></span> אדום</button>
                    <button type="button" class="${cls('purple')} vm-swatch-btn" data-vm-tool="purple" aria-pressed="${prs('purple')}" title="מרקר סגול"><span class="vm-dot vm-dot-purple"></span> סגול</button>
                    <span class="vm-divider" aria-hidden="true"></span>
                    <button type="button" class="${cls('excl')}" data-vm-tool="excl" aria-pressed="${prs('excl')}" title="הוסף/הסר סימן קריאה (!) לקטע"><strong style="color: #dc2626;">!</strong> סימן קריאה</button>
                    <button type="button" class="${cls('quest')}" data-vm-tool="quest" aria-pressed="${prs('quest')}" title="הוסף/הסר סימן שאלה (?) לקטע"><strong style="color: #2563eb;">?</strong> שאלה</button>
                    <button type="button" class="${cls('star')}" data-vm-tool="star" aria-pressed="${prs('star')}" title="הוסף/הסר כוכב מועדף (★) לקטע"><span style="color: #d97706;">★</span> כוכב</button>
                    <button type="button" class="${cls('bold')}" data-vm-tool="bold" aria-pressed="${prs('bold')}" title="הדגשת קטע (Bold)"><strong>B</strong> הדגשה</button>
                    <button type="button" class="${cls('underline')}" data-vm-tool="underline" aria-pressed="${prs('underline')}" title="קו תחתון לקטע"><u style="font-weight: 700;">U</u> קו תחתון</button>
                    <span class="vm-divider" aria-hidden="true"></span>
                    <button type="button" class="${cls('erase')}" data-vm-tool="erase" aria-pressed="${prs('erase')}" title="מחק סימונים מהקטע בלחיצה"><i class="fa-solid fa-eraser"></i> מחק</button>
                    ${inspectBtnHtml}
                </div>
                <div class="vm-status-group">
                    <span id="${prefix}-vm-counter" class="vm-read-counter">נקראו: 0/0</span>
                    <button type="button" id="${prefix}-vm-clear" class="tp-chip-btn vm-clear-btn" title="נקה סימונים לתצוגה הנוכחית"><i class="fa-solid fa-trash-can"></i> נקה סימונים</button>
                </div>
            </div>
        `;
    }

    function bindToolbar(toolbarEl, clearBtnEl, getDisplayedVersesFn, onClearedFn) {
        if (toolbarEl) {
            toolbarEl.querySelectorAll('[data-vm-tool]').forEach(btn => {
                btn.addEventListener('click', () => {
                    setActiveTool(btn.getAttribute('data-vm-tool'));
                });
            });
        }
        if (clearBtnEl) {
            clearBtnEl.addEventListener('click', () => {
                const list = typeof getDisplayedVersesFn === 'function' ? getDisplayedVersesFn() : [];
                if (!list || list.length === 0) return;
                const stats = countMarked(list);
                if (stats.any === 0) return;
                if (confirm(`לנקות את כל ${stats.any} הסימונים בתצוגה הנוכחית?`)) {
                    clearVerses(list);
                    if (typeof onClearedFn === 'function') onClearedFn();
                }
            });
        }
        syncAllToolbars();
    }

    return {
        getActiveTool,
        setActiveTool,
        syncAllToolbars,
        getMark,
        clearVerses,
        countMarked,
        updateCounter,
        decorateContainer,
        handleVerseClick,
        renderToolbarHtml,
        bindToolbar
    };
})();

window.renderReaderLayoutsHtml = function(prefix, activeLayout) {
    const cur = activeLayout || 'aligned';
    const cls = (m) => `tp-seg-btn${cur === m ? ' active' : ''}`;
    return `
        <div class="tp-seg-group" role="group" aria-label="פריסת קריאה">
            <button type="button" id="${prefix}-layout-aligned" class="${cls('aligned')}" title="טורים מיושרים זה לצד זה">
                <i class="fa-solid fa-table-cells"></i> טורים מיושרים
            </button>
            <button type="button" id="${prefix}-layout-continuous" class="${cls('continuous')}" title="טקסט רציף כמו ספר">
                <i class="fa-solid fa-align-justify"></i> טקסט רצוף
            </button>
            <button type="button" id="${prefix}-layout-continuous3" class="${cls('continuous3')}" title="טקסט רציף כשלשות — 3 קטעים בכל פרדה">
                <i class="fa-solid fa-layer-group"></i> רציף שלשות
            </button>
            <button type="button" id="${prefix}-layout-split" class="${cls('split')}" title="טורים חופשיים נפרדים">
                <i class="fa-solid fa-table-columns"></i> טורים חופשיים
            </button>
            <button type="button" id="${prefix}-layout-rows" class="${cls('rows')}" title="כרטיס נפרד לכל קטע">
                <i class="fa-solid fa-bars"></i> כרטיסים
            </button>
        </div>
    `;
};

window.formatAiryParagraphs = function(htmlStr) {
    if (!htmlStr || htmlStr === '—') return htmlStr || '—';
    const raw = String(htmlStr);
    // Split on dialogue cues first (e.g. Kuzari: אמר הכוזרי: / אמר החבר:)
    const dialogueCueRe = /(?<=[^\n])\s+(?=(?:אָמַר הַכּוּזָרִי|אמר הכוזרי|אָמַר הֶחָבֵר|אמר החבר|אָמַר לוֹ|אמר לו):)/g;
    // Split sentences safely on punctuation followed by whitespace (avoiding splitting inside HTML tags)
    const splitSentences = (block) => {
        const sents = [];
        let cur = '';
        let inTag = false;
        for (let i = 0; i < block.length; i++) {
            const ch = block[i];
            if (ch === '<') inTag = true;
            else if (ch === '>') inTag = false;
            cur += ch;
            if (!inTag && (ch === '.' || ch === '?' || ch === '!' || ch === ':')) {
                const next = block[i + 1];
                if (next === ' ' || next === '\n') {
                    // For colon, only break sentence if followed by space and long enough
                    if (ch === ':' && cur.length < 40) continue;
                    const trimmed = cur.trim();
                    if (trimmed) sents.push(trimmed);
                    cur = '';
                }
            }
        }
        const tail = cur.trim();
        if (tail) sents.push(tail);
        return sents.length ? sents : [block];
    };

    const rawBlocks = raw.split(/\n+/).flatMap(b => b.split(dialogueCueRe)).map(b => b.trim()).filter(Boolean);
    const outBlocks = [];
    let sentCounter = 0;
    rawBlocks.forEach(blk => {
        const sents = splitSentences(blk);
        // Group short sentences into airy sub-paragraphs (~320 chars max each)
        let buf = [];
        let bufLen = 0;
        sents.forEach(s => {
            const sLen = s.replace(/<[^>]+>/g, '').length;
            const wrapped = `<span class="airy-sent" data-sent-idx="${sentCounter++}">${s}</span>`;
            if (buf.length > 0 && (bufLen + sLen > 320 || s.startsWith('אמר הכוזרי') || s.startsWith('אָמַר הַכּוּזָרִי') || s.startsWith('אמר החבר') || s.startsWith('אָמַר הֶחָבֵר'))) {
                outBlocks.push(buf.join(' '));
                buf = [wrapped];
                bufLen = sLen;
            } else {
                buf.push(wrapped);
                bufLen += sLen;
            }
        });
        if (buf.length) outBlocks.push(buf.join(' '));
    });

    if (outBlocks.length <= 1) {
        return outBlocks[0] || raw;
    }
    return outBlocks.map(b => `<span class="airy-subpara">${b}</span>`).join('');
};

window.renderUnifiedParagraphLayout = function(containerEl, opts) {
    if (!containerEl || !opts) return;
    const items = Array.isArray(opts.items) ? opts.items : [];
    const layout = ['aligned', 'continuous', 'continuous3', 'split', 'rows'].includes(opts.layout) ? opts.layout : 'aligned';
    const cols = opts.columns || {};
    let showO = cols.showOrig !== false;
    let showT = Boolean(cols.showTrans);
    let showS = Boolean(cols.showSimple);
    if (!showO && !showT && !showS) showO = true;

    const origLabel = cols.origLabel || 'הטקסט המקורי';
    const transLabel = cols.transLabel || 'תרגום עברי';
    const simpleLabel = cols.simpleLabel || 'ביאור פשוט';
    const activeCols = (showO ? 1 : 0) + (showT ? 1 : 0) + (showS ? 1 : 0);
    const colsClass = activeCols >= 3 ? 'cols-3' : (activeCols === 2 ? 'cols-2' : 'cols-1');
    const counterEl = opts.counterEl || null;
    const bannerTitle = opts.bannerTitle || '';

    const updateCtr = () => {
        if (window.VerseMarksEngine && counterEl) {
            window.VerseMarksEngine.updateCounter(counterEl, items);
        }
    };

    const SENT_READ_KEY = 'tanakh_sent_read_upto_v1';
    const loadSentReadMap = () => {
        try { return JSON.parse(localStorage.getItem(SENT_READ_KEY) || '{}') || {}; }
        catch (e) { return {}; }
    };
    const saveSentReadMap = (m) => {
        try { localStorage.setItem(SENT_READ_KEY, JSON.stringify(m)); } catch (e) {}
    };
    const applySentReadState = (rootEl, key) => {
        const map = loadSentReadMap();
        const upto = typeof map[key] === 'number' ? map[key] : -1;
        rootEl.querySelectorAll('.airy-sent[data-sent-idx]').forEach(sp => {
            const si = parseInt(sp.getAttribute('data-sent-idx'), 10);
            sp.classList.toggle('sent-read', si <= upto);
        });
    };

    const bindNodes = (nodes, item, anchorEl) => {
        const list = nodes.filter(Boolean);
        list.forEach((el, nIdx) => {
            const sKey = `${item.markKey || item.vKey}:n${nIdx}`;
            applySentReadState(el, sKey);
            el.addEventListener('click', (e) => {
                const sentEl = e.target && e.target.closest ? e.target.closest('.airy-sent[data-sent-idx]') : null;
                const activeTool = (window.VerseMarksEngine && typeof window.VerseMarksEngine.getTool === 'function')
                    ? window.VerseMarksEngine.getTool()
                    : 'read';
                if (sentEl && activeTool === 'read') {
                    e.stopPropagation();
                    const clickedIdx = parseInt(sentEl.getAttribute('data-sent-idx'), 10);
                    const map = loadSentReadMap();
                    const prev = typeof map[sKey] === 'number' ? map[sKey] : -1;
                    if (clickedIdx === prev) {
                        delete map[sKey];
                    } else {
                        map[sKey] = clickedIdx;
                    }
                    saveSentReadMap(map);
                    applySentReadState(el, sKey);
                    return;
                }
                e.stopPropagation();
                if (window.VerseMarksEngine) {
                    window.VerseMarksEngine.handleVerseClick(e, item, containerEl, item.vKey, null, anchorEl || list[0], updateCtr);
                }
            });
        });
    };
    const fmt = (h) => (h && typeof window.formatAiryParagraphs === 'function') ? window.formatAiryParagraphs(h) : (h || '—');

    containerEl.innerHTML = '';
    if (opts.prefixHtml) {
        const prefixWrap = document.createElement('div');
        prefixWrap.innerHTML = opts.prefixHtml;
        while (prefixWrap.firstChild) containerEl.appendChild(prefixWrap.firstChild);
    }

    if (items.length === 0) {
        if (window.VerseMarksEngine) window.VerseMarksEngine.updateCounter(counterEl, []);
        return;
    }

    if (layout === 'aligned') {
        const table = document.createElement('div');
        table.className = `tp-aligned-table is-${colsClass}`;

        const header = document.createElement('div');
        header.className = `tp-aligned-header ${colsClass}`;
        header.innerHTML = `
            ${showO ? `<div class="tp-aligned-th"><span><i class="fa-solid fa-book-open"></i> ${origLabel}</span></div>` : ''}
            ${showT ? `<div class="tp-aligned-th"><span><i class="fa-solid fa-language"></i> ${transLabel}</span></div>` : ''}
            ${showS ? `<div class="tp-aligned-th tp-aligned-th-simple"><span><i class="fa-solid fa-lightbulb"></i> ${simpleLabel}</span></div>` : ''}
        `;
        table.appendChild(header);

        items.forEach((item, idx) => {
            const row = document.createElement('div');
            row.className = `tp-aligned-row ${colsClass}`;
            row.setAttribute('data-vkey', item.vKey);
            row.setAttribute('data-para-idx', String(idx));
            const numHtml = item.shortNum ? `<span class="tp-verse-num">(${item.shortNum})</span>` : '';
            let rowHtml = '';
            if (showO) rowHtml += `<div class="tp-aligned-cell tp-aligned-cell-mikra">${numHtml}<div style="flex: 1;">${fmt(item.origHtml)}</div></div>`;
            if (showT) rowHtml += `<div class="tp-aligned-cell tp-aligned-cell-peshat">${numHtml}<div style="flex: 1;">${fmt(item.transHtml)}</div></div>`;
            if (showS) rowHtml += `<div class="tp-aligned-cell tp-aligned-cell-simple">${numHtml}<div style="flex: 1;">${fmt(item.simpleHtml)}</div></div>`;
            row.innerHTML = rowHtml;
            bindNodes([row], item, row);
            table.appendChild(row);
        });
        containerEl.appendChild(table);
    } else if (layout === 'continuous' || layout === 'continuous3') {
        const isTriplets = layout === 'continuous3';
        const modeBadge = isTriplets ? '(רציף שלשות)' : '(רציף)';
        const grid = document.createElement('div');
        grid.className = `tp-continuous-grid ${colsClass}${isTriplets ? ' tp-continuous-triplets' : ''}`;

        const createContCol = (colClass, headerHtml) => {
            const col = document.createElement('div');
            col.className = `tp-continuous-col ${colClass}`;
            col.innerHTML = `<div class="tp-continuous-col-header">${headerHtml}</div>`;
            const flow = document.createElement('div');
            flow.className = 'tp-continuous-flow';
            col.appendChild(flow);
            return { col, flow };
        };

        const origCol = showO ? createContCol('tp-continuous-col-mikra', `<span><i class="fa-solid fa-book-open"></i> ${origLabel}</span><span style="font-size: 0.82rem; font-weight: normal; opacity: 0.8;">${modeBadge}</span>`) : null;
        const transCol = showT ? createContCol('tp-continuous-col-peshat', `<span><i class="fa-solid fa-language"></i> ${transLabel}</span><span style="font-size: 0.82rem; font-weight: normal; opacity: 0.8;">${modeBadge}</span>`) : null;
        const simpleCol = showS ? createContCol('tp-continuous-col-simple', `<span><i class="fa-solid fa-lightbulb"></i> ${simpleLabel}</span><span style="font-size: 0.82rem; font-weight: normal; opacity: 0.85; color: var(--text-primary);">${modeBadge}</span>`) : null;

        let tripletCount = 0;
        let tripletO = null, tripletT = null, tripletS = null;

        items.forEach((item, idx) => {
            if (isTriplets && (tripletCount === 0 || tripletCount >= 3)) {
                tripletCount = 0;
                if (origCol) {
                    tripletO = document.createElement('div');
                    tripletO.className = 'tp-cont-triplet-group';
                    origCol.flow.appendChild(tripletO);
                }
                if (transCol) {
                    tripletT = document.createElement('div');
                    tripletT.className = 'tp-cont-triplet-group';
                    transCol.flow.appendChild(tripletT);
                }
                if (simpleCol) {
                    tripletS = document.createElement('div');
                    tripletS.className = 'tp-cont-triplet-group';
                    simpleCol.flow.appendChild(tripletS);
                }
            }

            const needSpace = isTriplets ? tripletCount > 0 : (idx > 0);
            const numInline = item.shortNum ? `<span class="tp-verse-num-inline">(${item.shortNum})</span>` : '';
            let spanO = null, spanT = null, spanS = null;

            if (origCol) {
                spanO = document.createElement('span');
                spanO.className = 'tp-cont-verse tp-cont-verse-mikra';
                spanO.setAttribute('data-vkey', item.vKey);
                spanO.setAttribute('data-para-idx', String(idx));
                spanO.innerHTML = `${numInline}${fmt(item.origHtml)}`;
                const targetO = isTriplets ? tripletO : origCol.flow;
                if (needSpace) targetO.appendChild(document.createTextNode(' '));
                targetO.appendChild(spanO);
            }
            if (transCol) {
                spanT = document.createElement('span');
                spanT.className = 'tp-cont-verse tp-cont-verse-peshat';
                spanT.setAttribute('data-vkey', item.vKey);
                if (!origCol) spanT.setAttribute('data-para-idx', String(idx));
                spanT.innerHTML = `${numInline}${fmt(item.transHtml)}`;
                const targetT = isTriplets ? tripletT : transCol.flow;
                if (needSpace) targetT.appendChild(document.createTextNode(' '));
                targetT.appendChild(spanT);
            }
            if (simpleCol) {
                spanS = document.createElement('span');
                spanS.className = 'tp-cont-verse tp-cont-verse-simple';
                spanS.setAttribute('data-vkey', item.vKey);
                if (!origCol && !transCol) spanS.setAttribute('data-para-idx', String(idx));
                spanS.innerHTML = `${numInline}${fmt(item.simpleHtml)}`;
                const targetS = isTriplets ? tripletS : simpleCol.flow;
                if (needSpace) targetS.appendChild(document.createTextNode(' '));
                targetS.appendChild(spanS);
            }

            if (isTriplets) tripletCount++;
            bindNodes([spanO, spanT, spanS], item, spanO || spanT || spanS);
        });

        if (origCol) grid.appendChild(origCol.col);
        if (transCol) grid.appendChild(transCol.col);
        if (simpleCol) grid.appendChild(simpleCol.col);
        containerEl.appendChild(grid);
    } else if (layout === 'split') {
        const splitContainer = document.createElement('div');
        splitContainer.className = `tp-split-container ${colsClass}`;

        const mkSplitCol = (headerHtml, extraCls = '') => {
            const col = document.createElement('div');
            col.className = `tp-split-column${extraCls ? ' ' + extraCls : ''}`;
            col.innerHTML = `<div class="tp-split-col-header">${headerHtml}</div>`;
            const body = document.createElement('div');
            body.className = 'tp-split-col-body';
            col.appendChild(body);
            return { col, body };
        };

        const colO = showO ? mkSplitCol(`<span><i class="fa-solid fa-book-open"></i> ${origLabel}</span>`) : null;
        const colT = showT ? mkSplitCol(`<span><i class="fa-solid fa-language"></i> ${transLabel}</span>`) : null;
        const colS = showS ? mkSplitCol(`<span><i class="fa-solid fa-lightbulb"></i> ${simpleLabel}</span>`, 'tp-split-column-simple') : null;
        if (colS) {
            const hdr = colS.col.querySelector('.tp-split-col-header');
            if (hdr) hdr.classList.add('tp-col-simple-header');
        }

        items.forEach((item, idx) => {
            const numPrefix = item.shortNum ? `<span class="tp-verse-num">(${item.shortNum})</span>` : '';
            let divO = null, divT = null, divS = null;
            if (colO) {
                divO = document.createElement('div');
                divO.className = 'tp-split-verse-item';
                divO.setAttribute('data-vkey', item.vKey);
                divO.setAttribute('data-para-idx', String(idx));
                divO.innerHTML = `${numPrefix}<div style="flex: 1;">${fmt(item.origHtml)}</div>`;
                colO.body.appendChild(divO);
            }
            if (colT) {
                divT = document.createElement('div');
                divT.className = 'tp-split-peshat-item';
                divT.setAttribute('data-vkey', item.vKey);
                if (!colO) divT.setAttribute('data-para-idx', String(idx));
                divT.innerHTML = `${numPrefix}<div style="flex: 1;">${fmt(item.transHtml)}</div>`;
                colT.body.appendChild(divT);
            }
            if (colS) {
                divS = document.createElement('div');
                divS.className = 'tp-split-simple-item';
                divS.setAttribute('data-vkey', item.vKey);
                if (!colO && !colT) divS.setAttribute('data-para-idx', String(idx));
                divS.innerHTML = `${numPrefix}<div style="flex: 1;">${fmt(item.simpleHtml)}</div>`;
                colS.body.appendChild(divS);
            }
            bindNodes([divO, divT, divS], item, divO || divT || divS);
        });

        if (colO) splitContainer.appendChild(colO.col);
        if (colT) splitContainer.appendChild(colT.col);
        if (colS) splitContainer.appendChild(colS.col);
        containerEl.appendChild(splitContainer);
    } else {
        // 'rows' (Cards layout)
        const rowsContainer = document.createElement('div');
        rowsContainer.className = 'tp-rows-container';

        items.forEach((item, idx) => {
            const card = document.createElement('div');
            card.className = 'tp-row-card';
            card.setAttribute('data-vkey', item.vKey);
            card.setAttribute('data-para-idx', String(idx));
            const numPrefix = item.shortNum ? `<span class="tp-verse-num">(${item.shortNum})</span> ` : '';
            const metaText = item.numLabel || (item.shortNum ? `קטע ${item.shortNum}` : `קטע ${idx + 1}`);
            const transBlock = showT ? `
                <div class="tp-row-peshat">
                    <span class="tp-row-peshat-badge"><i class="fa-solid fa-language"></i> ${transLabel}</span>
                    <div style="flex: 1;">${fmt(item.transHtml)}</div>
                </div>` : '';
            const simpleBlock = showS ? `
                <div class="tp-row-simple">
                    <span class="tp-row-simple-badge"><i class="fa-solid fa-lightbulb"></i> ${simpleLabel}</span>
                    <div style="flex: 1;">${fmt(item.simpleHtml)}</div>
                </div>` : '';

            card.innerHTML = `
                <div class="tp-row-header">
                    <div class="tp-row-meta">
                        <i class="fa-solid fa-scroll"></i> ${bannerTitle ? `${bannerTitle} • ` : ''}${metaText}
                    </div>
                </div>
                ${showO ? `<div class="tp-row-mikra">${numPrefix}${fmt(item.origHtml)}</div>` : ''}
                ${transBlock}
                ${simpleBlock}
            `;
            bindNodes([card], item, card);
            rowsContainer.appendChild(card);
        });
        containerEl.appendChild(rowsContainer);
    }

    if (window.VerseMarksEngine) {
        window.VerseMarksEngine.decorateContainer(containerEl, items, (it) => it.vKey, counterEl);
    }
};

// ==========================================
// --- SHARED READER WIDTH CONTROLLER ---
// ==========================================
window.ReaderWidthEngine = (function() {
    const STORAGE_KEY = 'reader_width_prefs_v1';
    let cache = null;

    function loadAll() {
        if (cache) return cache;
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            cache = raw ? (JSON.parse(raw) || {}) : {};
        } catch (e) {
            cache = {};
        }
        return cache;
    }

    function saveAll() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(cache || {}));
        } catch (e) {}
    }

    function defaultPrefs(numCols) {
        return {
            pageWidth: 100,
            col1: numCols === 1 ? 100 : 50,
            col2: 50,
            col3: 50
        };
    }

    function getPrefs(scopeKey, numCols) {
        const all = loadAll();
        const def = defaultPrefs(numCols);
        const saved = all[scopeKey];
        if (!saved || typeof saved !== 'object') return def;
        const clamp = (v, min, max, fallback) => {
            const n = Number(v);
            return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
        };
        return {
            pageWidth: clamp(saved.pageWidth, 45, 100, def.pageWidth),
            col1: clamp(saved.col1, numCols === 1 ? 45 : 15, 100, def.col1),
            col2: clamp(saved.col2, 15, 100, def.col2),
            col3: clamp(saved.col3, 15, 100, def.col3)
        };
    }

    function applyToSection(sectionEl, scopeKey, numCols) {
        if (!sectionEl) return;
        const p = getPrefs(scopeKey, numCols);
        sectionEl.classList.add('has-rw-controls');
        sectionEl.style.setProperty('--rw-page-width', `${p.pageWidth}%`);
        if (numCols === 1) {
            sectionEl.style.setProperty('--rw-col1-max', `${p.col1}%`);
        } else {
            sectionEl.style.setProperty('--rw-col1-max', '100%');
            sectionEl.style.setProperty('--rw-col1', `${p.col1}fr`);
            sectionEl.style.setProperty('--rw-col2', `${p.col2}fr`);
            sectionEl.style.setProperty('--rw-col3', `${p.col3}fr`);
        }
    }

    function syncToolbarUI(toolbarEl, prefs, numCols) {
        if (!toolbarEl) return;
        const pageInp = toolbarEl.querySelector('[data-rw-field="pageWidth"]');
        const pageVal = toolbarEl.querySelector('[data-rw-val="pageWidth"]');
        if (pageInp) pageInp.value = String(prefs.pageWidth);
        if (pageVal) pageVal.textContent = `${prefs.pageWidth}%`;

        let totalWeight = 0;
        if (numCols > 1) {
            for (let i = 1; i <= numCols; i++) {
                totalWeight += Number(prefs[`col${i}`]) || 50;
            }
        }

        for (let i = 1; i <= 3; i++) {
            const key = `col${i}`;
            const inp = toolbarEl.querySelector(`[data-rw-field="${key}"]`);
            const valEl = toolbarEl.querySelector(`[data-rw-val="${key}"]`);
            if (inp) {
                const wrap = inp.closest('.rw-slider-item');
                if (wrap) wrap.style.display = i <= numCols ? '' : 'none';
                if (i <= numCols) inp.value = String(prefs[key]);
            }
            if (valEl && i <= numCols) {
                if (numCols === 1) {
                    valEl.textContent = `${prefs[key]}%`;
                } else {
                    const share = totalWeight > 0 ? Math.round((prefs[key] / totalWeight) * 100) : Math.round(100 / numCols);
                    valEl.textContent = `${share}%`;
                }
            }
        }
    }

    function renderToolbarHtml(prefix, opts = {}) {
        const colLabels = Array.isArray(opts.colLabels) && opts.colLabels.length > 0
            ? opts.colLabels.slice(0, 3)
            : ['רוחב טור'];
        const numCols = colLabels.length;
        const colSlidersHtml = colLabels.map((lbl, idx) => {
            const field = `col${idx + 1}`;
            const minVal = numCols === 1 ? 45 : 15;
            const stepVal = 1;
            const defVal = numCols === 1 ? 100 : 50;
            const defPct = numCols === 1 ? '100%' : `${Math.round(100 / numCols)}%`;
            return `
                <label class="rw-slider-item" title="רוחב ${lbl}">
                    <span class="rw-slider-label">${lbl}:</span>
                    <input type="range" class="rw-range-input" data-rw-field="${field}" min="${minVal}" max="100" step="${stepVal}" value="${defVal}">
                    <span class="rw-val-pill" data-rw-val="${field}">${defPct}</span>
                </label>
            `;
        }).join('');

        return `
            <div class="tp-toolbar-row tp-width-toolbar-row" id="${prefix}-width-toolbar" aria-label="שליטה ברוחב פריסה וטבלאות">
                <div class="rw-controls-group">
                    <span class="vm-group-label"><i class="fa-solid fa-arrows-left-right-to-line"></i> רוחב פריסה וטבלאות:</span>
                    <div class="rw-slider-item" title="רוחב הפריסה הכוללת על המסך">
                        <span class="rw-slider-label">רוחב מסך:</span>
                        <button type="button" class="rw-step-btn" data-rw-nudge="-2" title="הקטן רוחב ב-2%">-</button>
                        <input type="range" class="rw-range-input" data-rw-field="pageWidth" min="45" max="100" step="1" value="100">
                        <button type="button" class="rw-step-btn" data-rw-nudge="2" title="הגדל רוחב ב-2%">+</button>
                        <span class="rw-val-pill" data-rw-val="pageWidth">100%</span>
                    </div>
                    <span class="vm-divider" aria-hidden="true"></span>
                    ${colSlidersHtml}
                </div>
                <div class="vm-status-group">
                    <button type="button" class="tp-chip-btn rw-reset-btn" data-rw-reset="1" title="אפס רוחב פריסה וטבלאות לברירת מחדל">
                        <i class="fa-solid fa-rotate-left"></i> איפוס רוחב
                    </button>
                </div>
            </div>
        `;
    }

    function bindToolbar(sectionEl, toolbarEl, scopeKey, numCols) {
        if (!sectionEl) return;
        const prefs = getPrefs(scopeKey, numCols);
        applyToSection(sectionEl, scopeKey, numCols);
        syncToolbarUI(toolbarEl, prefs, numCols);
        if (!toolbarEl) return;
        toolbarEl._rwNumCols = numCols;
        const getCols = () => toolbarEl._rwNumCols || numCols;

        let rafId = null;
        const commitField = (field, val, persist) => {
            const nc = getCols();
            const cur = getPrefs(scopeKey, nc);
            cur[field] = Number(val);
            const all = loadAll();
            all[scopeKey] = cur;
            if (persist) saveAll();
            if (rafId) cancelAnimationFrame(rafId);
            rafId = requestAnimationFrame(() => {
                rafId = null;
                applyToSection(sectionEl, scopeKey, nc);
                syncToolbarUI(toolbarEl, cur, nc);
            });
        };

        toolbarEl.querySelectorAll('[data-rw-field]').forEach(inp => {
            inp.addEventListener('input', () => {
                commitField(inp.getAttribute('data-rw-field'), inp.value, false);
            });
            inp.addEventListener('change', () => {
                commitField(inp.getAttribute('data-rw-field'), inp.value, true);
            });
        });

        toolbarEl.querySelectorAll('[data-rw-nudge]').forEach(btn => {
            btn.addEventListener('click', () => {
                const nc = getCols();
                const delta = Number(btn.getAttribute('data-rw-nudge')) || 0;
                const cur = getPrefs(scopeKey, nc);
                const next = Math.max(45, Math.min(100, (Number(cur.pageWidth) || 100) + delta));
                cur.pageWidth = next;
                const all = loadAll();
                all[scopeKey] = cur;
                saveAll();
                applyToSection(sectionEl, scopeKey, nc);
                syncToolbarUI(toolbarEl, cur, nc);
            });
        });

        const resetBtn = toolbarEl.querySelector('[data-rw-reset]');
        if (resetBtn) {
            resetBtn.addEventListener('click', () => {
                const nc = getCols();
                const def = defaultPrefs(nc);
                const all = loadAll();
                all[scopeKey] = def;
                saveAll();
                applyToSection(sectionEl, scopeKey, nc);
                syncToolbarUI(toolbarEl, def, nc);
            });
        }
    }

    function setActiveCols(sectionEl, toolbarEl, scopeKey, numCols) {
        if (toolbarEl) toolbarEl._rwNumCols = numCols;
        const p = getPrefs(scopeKey, numCols);
        applyToSection(sectionEl, scopeKey, numCols);
        syncToolbarUI(toolbarEl, p, numCols);
    }

    function setPageWidth(sectionEl, toolbarEl, scopeKey, numCols, pct) {
        const cur = getPrefs(scopeKey, numCols);
        cur.pageWidth = Math.max(45, Math.min(100, Number(pct) || 100));
        const all = loadAll();
        all[scopeKey] = cur;
        saveAll();
        applyToSection(sectionEl, scopeKey, numCols);
        syncToolbarUI(toolbarEl, cur, numCols);
    }

    return {
        getPrefs,
        applyToSection,
        renderToolbarHtml,
        bindToolbar,
        setActiveCols,
        setPageWidth
    };
})();

// ==========================================
// --- SHARED CHAZAL XREF TOGGLE PREFS ---
// ==========================================
window.ChazalXrefPrefs = (() => {
    const KEY = 'chazal_xref_enabled_v1';
    let enabled = true;
    const listeners = [];

    try {
        const raw = localStorage.getItem(KEY);
        if (raw === '0' || raw === 'false') enabled = false;
    } catch (e) {}

    function applyBodyClass() {
        if (document.body) {
            document.body.classList.toggle('chazal-xref-hidden', !enabled);
        }
    }

    function syncButtonEl(btn) {
        if (!btn) return;
        btn.classList.toggle('active', enabled);
        btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
        const st = btn.querySelector('.tp-layer-state');
        if (st) st.textContent = enabled ? 'מוצג' : 'מוסתר';
    }

    function notify() {
        applyBodyClass();
        ['pv-toggle-chazal', 'tp-toggle-chazal', 'uva-toggle-chazal'].forEach(id => {
            syncButtonEl(document.getElementById(id));
        });
        listeners.forEach(fn => {
            try { fn(enabled); } catch (e) {}
        });
    }

    function setEnabled(val) {
        enabled = Boolean(val);
        try { localStorage.setItem(KEY, enabled ? '1' : '0'); } catch (e) {}
        notify();
    }

    function toggle() {
        setEnabled(!enabled);
        return enabled;
    }

    function isEnabled() {
        return enabled;
    }

    function bindButton(btn, onToggle) {
        if (!btn) return;
        syncButtonEl(btn);
        btn.addEventListener('click', () => {
            const next = toggle();
            if (typeof onToggle === 'function') onToggle(next);
        });
    }

    function subscribe(fn) {
        if (typeof fn === 'function') listeners.push(fn);
    }

    function init() {
        applyBodyClass();
        ['pv-toggle-chazal', 'tp-toggle-chazal', 'uva-toggle-chazal'].forEach(id => {
            syncButtonEl(document.getElementById(id));
        });
    }

    return { isEnabled, setEnabled, toggle, bindButton, subscribe, init };
})();

// ==========================================
// --- SHARED STARTED BOOKS HUB (KABBALAH & ORAL TORAH) ---
// ==========================================
window.StartedBooksHub = (() => {
    const KAB_HIST_KEY = 'kabbalah_book_history_v1';
    const ORAL_HIST_KEY = 'oral_torah_book_history_v1';
    const mounts = { kabbalah: [], oral: [] };
    let openPopoverWrap = null;

    const esc = s => String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    function readJson(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            const p = raw ? JSON.parse(raw) : fallback;
            return p && typeof p === 'object' ? p : fallback;
        } catch (e) {
            return fallback;
        }
    }

    function writeJson(key, obj) {
        try { localStorage.setItem(key, JSON.stringify(obj || {})); } catch (e) {}
    }

    function countTruthy(mapObj) {
        if (!mapObj || typeof mapObj !== 'object') return 0;
        let n = 0;
        for (const k in mapObj) {
            if (Object.prototype.hasOwnProperty.call(mapObj, k) && mapObj[k]) n++;
        }
        return n;
    }

    function closeAllPopovers() {
        if (openPopoverWrap) {
            const btn = openPopoverWrap.querySelector('.tp-started-books-btn');
            const pop = openPopoverWrap.querySelector('.tp-started-books-popover');
            if (btn) {
                btn.classList.remove('active');
                btn.setAttribute('aria-expanded', 'false');
            }
            if (pop) pop.style.display = 'none';
            openPopoverWrap = null;
        }
    }

    document.addEventListener('click', (e) => {
        if (openPopoverWrap && !openPopoverWrap.contains(e.target)) {
            closeAllPopovers();
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && openPopoverWrap) {
            closeAllPopovers();
        }
    });

    function recordKabbalahVisit(bookId, info = {}) {
        if (!bookId) return;
        const hist = readJson(KAB_HIST_KEY, {});
        const prev = hist[bookId] || {};
        hist[bookId] = {
            ...prev,
            ...info,
            visitedAt: Date.now()
        };
        writeJson(KAB_HIST_KEY, hist);
        refreshScope('kabbalah');
    }

    function removeKabbalahHistory(bookId) {
        const hist = readJson(KAB_HIST_KEY, {});
        if (hist[bookId]) {
            delete hist[bookId];
            writeJson(KAB_HIST_KEY, hist);
        }
        refreshScope('kabbalah');
    }

    function getKabbalahItems() {
        const hist = readJson(KAB_HIST_KEY, {});
        const items = [];

        // 1) Sefer HaChinuch
        const shReadMap = readJson('sefer_hachinuch_read_mitzvot', {});
        const shReadCount = countTruthy(shReadMap);
        const shTotal = 613;
        const shHist = hist['sefer_hachinuch'];
        if (shReadCount > 0 || shHist) {
            const lastNum = (shHist && shHist.mitzvahNum)
                || parseInt(localStorage.getItem('sefer_hachinuch_last_mitzvah'), 10)
                || 1;
            const resumeNum = (lastNum >= 1 && lastNum <= shTotal) ? lastNum : 1;
            items.push({
                scope: 'kabbalah',
                key: 'sefer_hachinuch',
                title: 'ספר החינוך',
                resumeLabel: `מצווה ${typeof numberToHebrew === 'function' ? numberToHebrew(resumeNum) : resumeNum} (${resumeNum})`,
                readCount: shReadCount,
                totalCount: shTotal,
                unitWord: 'מצוות',
                percent: Math.round((shReadCount / shTotal) * 100),
                isCompleted: shReadCount >= shTotal,
                visitedAt: (shHist && shHist.visitedAt) || 0,
                navTarget: 'sefer-hachinuch-view',
                mitzvahNum: resumeNum
            });
        }

        // 2) Phase B books
        const catalog = Array.isArray(window.PhaseBBooksCatalog) ? window.PhaseBBooksCatalog : [];
        catalog.forEach(meta => {
            const rMap = readJson(`offline_book_read_${meta.id}`, {});
            const readCount = countTruthy(rMap);
            const total = meta.chapterCount || 0;
            const h = hist[meta.id];
            if (readCount === 0 && !h) return;
            const pos = readJson(`offline_book_pos_${meta.id}`, {});
            const partId = (h && h.partId) || pos.partId || '';
            const chapIdx = typeof (h && h.chapIdx) === 'number' ? h.chapIdx : (typeof pos.chapIdx === 'number' ? pos.chapIdx : 0);
            const isCompleted = total > 0 && readCount >= total;
            items.push({
                scope: 'kabbalah',
                key: meta.id,
                title: meta.titleHeb || meta.id,
                resumeLabel: `פרק/יחידה ${(chapIdx || 0) + 1}`,
                readCount,
                totalCount: total,
                unitWord: 'פרקים',
                percent: total > 0 ? Math.min(100, Math.round((readCount / total) * 100)) : 0,
                isCompleted,
                visitedAt: (h && h.visitedAt) || 0,
                navTarget: `book-${meta.id}-view`,
                bookId: meta.id,
                partId,
                chapIdx
            });
        });

        items.sort((a, b) => b.visitedAt - a.visitedAt);
        return items;
    }

    function recordOralVisit(corpusId, unitId, info = {}) {
        if (!corpusId || !unitId) return;
        const key = `${corpusId}::${unitId}`;
        const hist = readJson(ORAL_HIST_KEY, {});
        const prev = hist[key] || {};
        hist[key] = {
            ...prev,
            corpusId,
            unitId,
            ...info,
            visitedAt: Date.now()
        };
        writeJson(ORAL_HIST_KEY, hist);
        refreshScope('oral');
    }

    function removeOralHistory(key) {
        const hist = readJson(ORAL_HIST_KEY, {});
        if (hist[key]) {
            delete hist[key];
            writeJson(ORAL_HIST_KEY, hist);
        }
        refreshScope('oral');
    }

    function getOralItems() {
        const hist = readJson(ORAL_HIST_KEY, {});
        const catalog = Array.isArray(window.PhaseCCorporaCatalog) ? window.PhaseCCorporaCatalog : [];
        const unitMetaMap = {};
        catalog.forEach(c => {
            (c.units || []).forEach(u => {
                unitMetaMap[`${c.id}::${u.unitId}`] = { corpus: c, unit: u };
            });
        });

        const items = [];
        Object.keys(hist).forEach(key => {
            const h = hist[key];
            if (!h || !h.corpusId || !h.unitId) return;
            const info = unitMetaMap[key];
            if (!info) return;
            const total = h.totalChapters || info.unit.chapterCount || 0;
            const readCount = typeof h.readCount === 'number' ? h.readCount : 0;
            const chapIdx = typeof h.chapIdx === 'number' ? h.chapIdx : 0;
            const isCompleted = total > 0 && readCount >= total;
            items.push({
                scope: 'oral',
                key,
                corpusId: h.corpusId,
                unitId: h.unitId,
                chapIdx,
                title: info.corpus.units.length > 1 ? `${info.corpus.titleHeb} — ${info.unit.titleHeb}` : info.corpus.titleHeb,
                resumeLabel: `${info.corpus.chapLabel || 'פרק'} ${chapIdx + 1}`,
                readCount,
                totalCount: total,
                unitWord: 'יחידות',
                percent: total > 0 ? Math.min(100, Math.round((readCount / total) * 100)) : 0,
                isCompleted,
                visitedAt: h.visitedAt || 0,
                navTarget: `oral-${h.corpusId}-view`
            });
        });

        items.sort((a, b) => b.visitedAt - a.visitedAt);
        return items;
    }

    function applyNavStatusClasses(scope) {
        if (scope === 'kabbalah') {
            const items = getKabbalahItems();
            const byTarget = {};
            items.forEach(it => { byTarget[it.navTarget] = it; });
            document.querySelectorAll('#nav-kabbalah-menu .nav-dropdown-item[data-target]').forEach(el => {
                const t = el.getAttribute('data-target');
                const it = byTarget[t];
                el.classList.remove('book-status-completed', 'book-status-started');
                if (it) {
                    el.classList.add(it.isCompleted ? 'book-status-completed' : 'book-status-started');
                }
            });
        } else if (scope === 'oral') {
            const items = getOralItems();
            const catalog = Array.isArray(window.PhaseCCorporaCatalog) ? window.PhaseCCorporaCatalog : [];
            const corpusStats = {};
            items.forEach(it => {
                if (!corpusStats[it.corpusId]) corpusStats[it.corpusId] = { startedUnits: 0, completedUnits: 0 };
                corpusStats[it.corpusId].startedUnits++;
                if (it.isCompleted) corpusStats[it.corpusId].completedUnits++;
            });
            document.querySelectorAll('#nav-oral-torah-menu .nav-dropdown-item[data-target]').forEach(el => {
                const t = el.getAttribute('data-target');
                const m = /^oral-(.+)-view$/.exec(t || '');
                el.classList.remove('book-status-completed', 'book-status-started');
                if (!m) return;
                const cid = m[1];
                const st = corpusStats[cid];
                const cMeta = catalog.find(c => c.id === cid);
                if (!st || !cMeta) return;
                const allUnitsDone = (cMeta.units || []).length > 0 && st.completedUnits >= cMeta.units.length;
                el.classList.add(allUnitsDone ? 'book-status-completed' : 'book-status-started');
            });

            // Also update unit dropdown options for started/completed units
            const byUnit = {};
            items.forEach(it => { byUnit[`${it.corpusId}::${it.unitId}`] = it; });
            catalog.forEach(c => {
                const unitSel = document.getElementById(`ot-unit-${c.id}`);
                if (!unitSel) return;
                Array.from(unitSel.options).forEach(opt => {
                    const it = byUnit[`${c.id}::${opt.value}`];
                    const base = opt.getAttribute('data-base-label') || opt.textContent.replace(/^[✓◐]\s+/, '');
                    if (!opt.getAttribute('data-base-label')) opt.setAttribute('data-base-label', base);
                    if (it && it.isCompleted) {
                        opt.textContent = `✓ ${base}`;
                        opt.style.color = '#15803d';
                        opt.style.fontWeight = '700';
                    } else if (it) {
                        opt.textContent = `◐ ${base}`;
                        opt.style.color = '#b45309';
                        opt.style.fontWeight = '600';
                    } else {
                        opt.textContent = base;
                        opt.style.color = '';
                        opt.style.fontWeight = '';
                    }
                });
            });
        }
    }

    function renderPopoverContent(scope, popEl, currentKey) {
        const items = scope === 'kabbalah' ? getKabbalahItems() : getOralItems();
        if (items.length === 0) {
            popEl.innerHTML = `
                <div class="tp-started-popover-header">
                    <span><i class="fa-solid fa-clock-rotate-left" style="color: var(--accent-gold); margin-left: 0.3rem;"></i> ספרים שהתחלתי</span>
                </div>
                <div class="tp-started-empty">עדיין לא נפתחו ספרים או סומנו פרקים בקטגוריה זו.</div>
            `;
            return;
        }
        const listHtml = items.map(it => {
            const isCurr = currentKey && it.key === currentKey;
            const statusCls = it.isCompleted ? ' is-completed' : ' is-started';
            const statusBadge = it.isCompleted
                ? '<span class="tp-started-status-badge is-completed">הושלם ✓</span>'
                : '<span class="tp-started-status-badge is-started">בתהליך</span>';
            const removeHtml = it.readCount === 0
                ? `<button type="button" class="tp-started-remove-btn" data-hub-remove="${esc(it.key)}" title="הסר מרשימת הספרים הפתוחים" aria-label="הסר">×</button>`
                : '';
            return `
                <div class="tp-started-book-row">
                    <button type="button" class="tp-started-book-item${statusCls}${isCurr ? ' is-current' : ''}" data-hub-open="${esc(it.key)}">
                        <div class="tp-started-book-top">
                            <span class="tp-started-book-name">${esc(it.title)}</span>
                            <span style="display: inline-flex; gap: 0.25rem; align-items: center;">
                                ${isCurr ? '<span class="tp-started-current-badge">נוכחי</span>' : ''}
                                ${statusBadge}
                            </span>
                        </div>
                        <div class="tp-started-book-sub">
                            <span>המשך מ${esc(it.resumeLabel)}</span>
                            <span>${it.readCount}/${it.totalCount} ${esc(it.unitWord)} (${it.percent}%)</span>
                        </div>
                        <div class="tp-started-mini-bar">
                            <div class="tp-started-mini-fill" style="width: ${it.percent}%;"></div>
                        </div>
                    </button>
                    ${removeHtml}
                </div>
            `;
        }).join('');

        popEl.innerHTML = `
            <div class="tp-started-popover-header">
                <span><i class="fa-solid fa-clock-rotate-left" style="color: var(--accent-gold); margin-left: 0.3rem;"></i> פתיחה מהירה (${items.length})</span>
            </div>
            <div class="tp-started-books-list">${listHtml}</div>
        `;

        popEl.querySelectorAll('[data-hub-open]').forEach(btn => {
            btn.addEventListener('click', () => {
                const k = btn.getAttribute('data-hub-open');
                const target = items.find(x => x.key === k);
                if (!target) return;
                closeAllPopovers();
                if (scope === 'kabbalah') {
                    if (target.key === 'sefer_hachinuch' && typeof window.openMitzvahInSeferHaChinuch === 'function') {
                        window.openMitzvahInSeferHaChinuch(target.mitzvahNum || 1);
                    } else if (typeof window.openOfflineBookLocation === 'function') {
                        window.openOfflineBookLocation(target.bookId, target.partId, target.chapIdx);
                    }
                } else if (scope === 'oral') {
                    if (typeof window.openOralTorahLocation === 'function') {
                        window.openOralTorahLocation(target.corpusId, target.unitId, target.chapIdx);
                    }
                }
            });
        });

        popEl.querySelectorAll('[data-hub-remove]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const k = btn.getAttribute('data-hub-remove');
                if (scope === 'kabbalah') removeKabbalahHistory(k);
                else removeOralHistory(k);
                renderPopoverContent(scope, popEl, currentKey);
            });
        });
    }

    function refreshScope(scope) {
        const items = scope === 'kabbalah' ? getKabbalahItems() : getOralItems();
        (mounts[scope] || []).forEach(m => {
            if (!m.wrap) return;
            const cnt = m.wrap.querySelector('.tp-tags-count-badge');
            if (cnt) {
                if (items.length > 0) {
                    cnt.textContent = String(items.length);
                    cnt.style.display = 'inline-flex';
                } else {
                    cnt.style.display = 'none';
                }
            }
            const pop = m.wrap.querySelector('.tp-started-books-popover');
            if (pop && pop.style.display === 'block') {
                renderPopoverContent(scope, pop, typeof m.getCurrentKey === 'function' ? m.getCurrentKey() : '');
            }
        });
        applyNavStatusClasses(scope);
    }

    function mountButton(containerEl, scope, getCurrentKey) {
        if (!containerEl || (scope !== 'kabbalah' && scope !== 'oral')) return;
        const wrap = document.createElement('div');
        wrap.className = 'tp-started-books-wrap tp-hide-in-focus';
        wrap.setAttribute('data-started-scope', scope);
        wrap.innerHTML = `
            <button type="button" class="tp-chip-btn tp-started-books-btn" aria-expanded="false" aria-haspopup="true" title="פתיחה מהירה של ספרים שהתחלת לקרוא">
                <i class="fa-solid fa-clock-rotate-left"></i>
                <span>ספרים שהתחלתי</span>
                <span class="tp-tags-count-badge" style="display: none;">0</span>
            </button>
            <div class="tp-started-books-popover" style="display: none;" role="dialog" aria-label="ספרים שהתחלתי"></div>
        `;
        containerEl.appendChild(wrap);

        const btn = wrap.querySelector('.tp-started-books-btn');
        const pop = wrap.querySelector('.tp-started-books-popover');
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const isOpen = openPopoverWrap === wrap;
            closeAllPopovers();
            if (!isOpen) {
                renderPopoverContent(scope, pop, typeof getCurrentKey === 'function' ? getCurrentKey() : '');
                pop.style.display = 'block';
                pop.classList.remove('align-left');
                const rect = pop.getBoundingClientRect();
                if (rect.left < 8) pop.classList.add('align-left');
                btn.classList.add('active');
                btn.setAttribute('aria-expanded', 'true');
                openPopoverWrap = wrap;
            }
        });

        mounts[scope].push({ wrap, getCurrentKey });
        refreshScope(scope);
    }

    return {
        recordKabbalahVisit,
        recordOralVisit,
        getKabbalahItems,
        getOralItems,
        mountButton,
        refreshScope,
        applyNavStatusClasses
    };
})();

// ==========================================
// --- VIEW: PARASHOT & ALIYOT CONTINUOUS READING ---
// ==========================================
function initParashotView() {
    const viewSection = document.getElementById('parashot-view');
    const scopeSingleBtn = document.getElementById('pv-scope-single');
    const scopeAllBtn = document.getElementById('pv-scope-all');
    const bookSelect = document.getElementById('pv-book-select');
    const parashaSelect = document.getElementById('pv-parasha-select');
    const parashaSelectWrap = document.getElementById('pv-parasha-select-wrap');
    const parashaNavBtns = document.getElementById('pv-parasha-nav-btns');
    const prevParashaBtn = document.getElementById('pv-prev-parasha-btn');
    const nextParashaBtn = document.getElementById('pv-next-parasha-btn');
    const aliyotLabel = document.getElementById('pv-aliyot-label');
    const aliyotTabsContainer = document.getElementById('pv-aliyot-tabs');
    const layoutAlignedBtn = document.getElementById('pv-layout-aligned');
    const layoutContinuousBtn = document.getElementById('pv-layout-continuous');
    const layoutContinuous3Btn = document.getElementById('pv-layout-continuous3');
    const layoutSplitBtn = document.getElementById('pv-layout-split');
    const layoutRowsBtn = document.getElementById('pv-layout-rows');
    const toggleMikraBtn = document.getElementById('pv-toggle-mikra');
    const togglePeshatBtn = document.getElementById('pv-toggle-peshat');
    const toggleSimpleBtn = document.getElementById('pv-toggle-simple');
    const toggleChazalBtn = document.getElementById('pv-toggle-chazal');
    const nikudWithBtn = document.getElementById('pv-nikud-with');
    const nikudWithoutBtn = document.getElementById('pv-nikud-without');
    const boldBtn = document.getElementById('pv-bold-btn');
    const fontStyleBtn = document.getElementById('pv-font-style-btn');
    const fontStyleText = document.getElementById('pv-font-style-text');
    const justifyBtn = document.getElementById('pv-justify-btn');
    const densityCompactBtn = document.getElementById('pv-density-compact');
    const densityNormalBtn = document.getElementById('pv-density-normal');
    const densityRelaxedBtn = document.getElementById('pv-density-relaxed');
    const focusBtn = document.getElementById('pv-focus-btn');
    const focusText = document.getElementById('pv-focus-text');
    const widthToggleBtn = document.getElementById('pv-width-toggle-btn');
    const widthToggleText = document.getElementById('pv-width-toggle-text');
    const showVerseNumbersCb = document.getElementById('pv-show-verse-numbers');
    const fontDecBtn = document.getElementById('pv-font-dec');
    const fontIncBtn = document.getElementById('pv-font-inc');
    const fontSizeVal = document.getElementById('pv-font-size-val');
    const copyBtn = document.getElementById('pv-copy-btn');
    const textContent = document.getElementById('pv-text-content');
    const statsRibbon = document.getElementById('pv-stats-ribbon');
    const pvMitzvotCard = document.getElementById('pv-mitzvot-card');
    const detailPanel = document.getElementById('pv-verse-detail-panel');
    const detailTitle = document.getElementById('pv-verse-detail-title');
    const detailContent = document.getElementById('pv-verse-detail-content');
    const detailMeta = document.getElementById('pv-verse-detail-meta');
    const detailCopyBtn = document.getElementById('pv-verse-detail-copy');
    const detailAnalyzeBtn = document.getElementById('pv-verse-detail-analyze');
    const pvMarksToolbar = document.getElementById('pv-marks-toolbar');
    const pvVmCounter = document.getElementById('pv-vm-counter');
    const pvVmClearBtn = document.getElementById('pv-vm-clear');
    let pvLastRenderedVerses = [];

    if (!bookSelect || !parashaSelect || !textContent) return;

    const AliyahPluralHebrewNames = {
        '1': 'הראשונות',
        '2': 'השניות',
        '3': 'השלישיות',
        '4': 'הרביעיות',
        '5': 'החמישיות',
        '6': 'הששיות',
        '7': 'השביעיות',
        'maftir': 'המפטיר',
        'all': 'של כל הפרשות'
    };

    const PV_PREFS_KEY = 'parashot_display_prefs';
    const PvState = {
        scope: 'single', // 'single' (פרשה בודדת) or 'all' (כל הפרשות ברצף לפי עלייה)
        currentBook: 'בראשית',
        currentParashaNum: 1, // 1 to 54
        currentAliyah: 'all', // 'all', '1'..'7', 'maftir'
        layout: 'aligned', // 'aligned' | 'continuous' | 'continuous3' | 'split' | 'rows'
        showMikra: true,
        showPeshat: true,
        showSimple: true,
        withNikud: true,
        showVerseNumbers: true,
        fontSize: 22, // px (14..38)
        isBold: false,
        fontStyle: 'serif', // 'serif' | 'clean'
        justified: false,
        density: 'normal', // 'compact' | 'normal' | 'relaxed'
        focusMode: false,
        selectedVerse: null
    };

    function loadPvPrefs() {
        try {
            const raw = localStorage.getItem(PV_PREFS_KEY);
            if (!raw) return;
            const saved = JSON.parse(raw);
            if (saved && typeof saved === 'object') {
                if (saved.layout === 'verses') saved.layout = 'aligned';
                if (['aligned', 'continuous', 'continuous3', 'split', 'rows'].includes(saved.layout)) PvState.layout = saved.layout;
                if (typeof saved.showMikra === 'boolean') PvState.showMikra = saved.showMikra;
                if (typeof saved.showPeshat === 'boolean') PvState.showPeshat = saved.showPeshat;
                if (typeof saved.showSimple === 'boolean') PvState.showSimple = saved.showSimple;
                if (typeof saved.withNikud === 'boolean') PvState.withNikud = saved.withNikud;
                if (typeof saved.showVerseNumbers === 'boolean') PvState.showVerseNumbers = saved.showVerseNumbers;
                if (typeof saved.fontSize === 'number' && saved.fontSize >= 14 && saved.fontSize <= 38) PvState.fontSize = saved.fontSize;
                if (typeof saved.isBold === 'boolean') PvState.isBold = saved.isBold;
                if (['serif', 'clean'].includes(saved.fontStyle)) PvState.fontStyle = saved.fontStyle;
                if (typeof saved.justified === 'boolean') PvState.justified = saved.justified;
                if (['compact', 'normal', 'relaxed'].includes(saved.density)) PvState.density = saved.density;
            }
        } catch (e) {}
    }

    function savePvPrefs() {
        try {
            localStorage.setItem(PV_PREFS_KEY, JSON.stringify({
                layout: PvState.layout,
                showMikra: PvState.showMikra,
                showPeshat: PvState.showPeshat,
                showSimple: PvState.showSimple,
                withNikud: PvState.withNikud,
                showVerseNumbers: PvState.showVerseNumbers,
                fontSize: PvState.fontSize,
                isBold: PvState.isBold,
                fontStyle: PvState.fontStyle,
                justified: PvState.justified,
                density: PvState.density
            }));
        } catch (e) {}
    }

    loadPvPrefs();

    function applyPvTypographyClasses() {
        textContent.classList.toggle('tp-bold-mode', PvState.isBold);
        textContent.classList.toggle('tp-font-clean', PvState.fontStyle === 'clean');
        textContent.classList.toggle('tp-justified', PvState.justified);
        textContent.classList.remove('tp-density-compact', 'tp-density-normal', 'tp-density-relaxed');
        textContent.classList.add(`tp-density-${PvState.density}`);
        textContent.style.fontSize = `${PvState.fontSize}px`;
        if (viewSection) {
            viewSection.classList.toggle('tp-focus-mode', PvState.focusMode);
        }
    }

    function syncPvControlsUI() {
        if (scopeSingleBtn && scopeAllBtn) {
            const isSingle = PvState.scope === 'single';
            scopeSingleBtn.classList.toggle('active', isSingle);
            scopeSingleBtn.style.background = isSingle ? 'var(--accent-gold)' : 'transparent';
            scopeSingleBtn.style.color = isSingle ? 'var(--on-accent)' : 'var(--text-muted)';
            scopeSingleBtn.style.fontWeight = isSingle ? 'bold' : 'normal';
            scopeAllBtn.classList.toggle('active', !isSingle);
            scopeAllBtn.style.background = !isSingle ? 'var(--accent-gold)' : 'transparent';
            scopeAllBtn.style.color = !isSingle ? 'var(--on-accent)' : 'var(--text-muted)';
            scopeAllBtn.style.fontWeight = !isSingle ? 'bold' : 'normal';
        }

        [
            [layoutAlignedBtn, 'aligned'],
            [layoutContinuousBtn, 'continuous'],
            [layoutContinuous3Btn, 'continuous3'],
            [layoutSplitBtn, 'split'],
            [layoutRowsBtn, 'rows']
        ].forEach(([btn, mode]) => {
            if (!btn) return;
            const isAct = PvState.layout === mode;
            btn.classList.toggle('active', isAct);
            btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
        });

        if (toggleMikraBtn) {
            toggleMikraBtn.classList.toggle('active', PvState.showMikra);
            toggleMikraBtn.setAttribute('aria-pressed', PvState.showMikra ? 'true' : 'false');
            const st = toggleMikraBtn.querySelector('.tp-layer-state');
            if (st) st.textContent = PvState.showMikra ? 'מוצג' : 'מוסתר';
        }
        if (togglePeshatBtn) {
            togglePeshatBtn.classList.toggle('active', PvState.showPeshat);
            togglePeshatBtn.setAttribute('aria-pressed', PvState.showPeshat ? 'true' : 'false');
            const st = togglePeshatBtn.querySelector('.tp-layer-state');
            if (st) st.textContent = PvState.showPeshat ? 'מוצג' : 'מוסתר';
        }
        if (toggleSimpleBtn) {
            toggleSimpleBtn.classList.toggle('active', PvState.showSimple);
            toggleSimpleBtn.setAttribute('aria-pressed', PvState.showSimple ? 'true' : 'false');
            const st = toggleSimpleBtn.querySelector('.tp-layer-state');
            if (st) st.textContent = PvState.showSimple ? 'מוצג' : 'מוסתר';
        }

        if (nikudWithBtn && nikudWithoutBtn) {
            nikudWithBtn.classList.toggle('active', PvState.withNikud);
            nikudWithoutBtn.classList.toggle('active', !PvState.withNikud);
        }

        if (boldBtn) {
            boldBtn.classList.toggle('active', PvState.isBold);
            boldBtn.setAttribute('aria-pressed', PvState.isBold ? 'true' : 'false');
        }

        if (fontStyleBtn) {
            const isClean = PvState.fontStyle === 'clean';
            fontStyleBtn.classList.toggle('active', isClean);
            fontStyleBtn.setAttribute('aria-pressed', isClean ? 'true' : 'false');
            if (fontStyleText) fontStyleText.textContent = isClean ? 'גופן נקי' : 'גופן ספר';
        }

        if (justifyBtn) {
            justifyBtn.classList.toggle('active', PvState.justified);
            justifyBtn.setAttribute('aria-pressed', PvState.justified ? 'true' : 'false');
        }

        [
            [densityCompactBtn, 'compact'],
            [densityNormalBtn, 'normal'],
            [densityRelaxedBtn, 'relaxed']
        ].forEach(([btn, d]) => {
            if (!btn) return;
            btn.classList.toggle('active', PvState.density === d);
        });

        if (focusBtn) {
            focusBtn.classList.toggle('active', PvState.focusMode);
            focusBtn.setAttribute('aria-pressed', PvState.focusMode ? 'true' : 'false');
            if (focusText) focusText.textContent = PvState.focusMode ? 'יציאה מקריאה נקייה' : 'קריאה נקייה';
        }

        if (showVerseNumbersCb) showVerseNumbersCb.checked = PvState.showVerseNumbers;
        if (fontSizeVal) fontSizeVal.textContent = PvState.fontSize;
        applyPvTypographyClasses();
    }

    // Populate Parasha dropdown
    function updateParashaDropdown() {
        if (typeof ParashotData === 'undefined' || !Array.isArray(ParashotData)) return;
        const selectedBook = bookSelect.value;
        const filtered = selectedBook === 'all' 
            ? ParashotData 
            : ParashotData.filter(p => p.bookHeb === selectedBook);

        parashaSelect.innerHTML = '';
        filtered.forEach(p => {
            const opt = document.createElement('option');
            opt.value = p.num;
            opt.textContent = `${p.num}. פרשת ${p.nameHeb} (${p.bookHeb})`;
            if (p.num === PvState.currentParashaNum) {
                opt.selected = true;
            }
            parashaSelect.appendChild(opt);
        });

        // If currentParashaNum is not in the filtered list, pick the first one
        if (!filtered.some(p => p.num === PvState.currentParashaNum) && filtered.length > 0) {
            PvState.currentParashaNum = filtered[0].num;
            parashaSelect.value = filtered[0].num;
        }
    }

    // Populate initially
    updateParashaDropdown();

    // Event: Scope toggle (Single Parasha vs All Parashot cross-section)
    if (scopeSingleBtn && scopeAllBtn) {
        scopeSingleBtn.addEventListener('click', () => {
            PvState.scope = 'single';
            syncPvControlsUI();

            if (parashaSelectWrap) parashaSelectWrap.style.display = 'flex';
            if (parashaNavBtns) parashaNavBtns.style.display = 'flex';
            if (aliyotLabel) aliyotLabel.innerHTML = '<i class="fa-solid fa-layer-group"></i> בחירת עלייה בפרשה:';

            const tabAll = aliyotTabsContainer ? aliyotTabsContainer.querySelector('button[data-aliyah="all"]') : null;
            if (tabAll) tabAll.innerHTML = '<i class="fa-solid fa-book-bookmark"></i> כל הפרשה ברצף';

            renderText();
        });

        scopeAllBtn.addEventListener('click', () => {
            PvState.scope = 'all';
            syncPvControlsUI();

            if (parashaSelectWrap) parashaSelectWrap.style.display = 'none';
            if (parashaNavBtns) parashaNavBtns.style.display = 'none';
            if (aliyotLabel) aliyotLabel.innerHTML = '<i class="fa-solid fa-arrows-split-up-and-left"></i> בחר סוג עלייה להצגה רוחבית בכל הפרשות (למשל: כל העליות הראשונות):';

            const tabAll = aliyotTabsContainer ? aliyotTabsContainer.querySelector('button[data-aliyah="all"]') : null;
            if (tabAll) tabAll.innerHTML = '<i class="fa-solid fa-book-bookmark"></i> כל העליות של כל הפרשות';

            // If it was 'all', default to '1' for immediate clear cross-aliyah display
            if (PvState.currentAliyah === 'all') {
                PvState.currentAliyah = '1';
                if (aliyotTabsContainer) {
                    aliyotTabsContainer.querySelectorAll('button').forEach(b => {
                        if (b.getAttribute('data-aliyah') === '1') b.classList.add('active');
                        else b.classList.remove('active');
                    });
                }
            }

            renderText();
        });
    }

    // Event: Chumash change
    bookSelect.addEventListener('change', () => {
        PvState.currentBook = bookSelect.value;
        updateParashaDropdown();
        renderText();
    });

    // Event: Parasha change
    parashaSelect.addEventListener('change', () => {
        PvState.currentParashaNum = parseInt(parashaSelect.value);
        const pObj = ParashotData.find(p => p.num === PvState.currentParashaNum);
        if (pObj && bookSelect.value !== 'all' && bookSelect.value !== pObj.bookHeb) {
            bookSelect.value = pObj.bookHeb;
            updateParashaDropdown();
        }
        renderText();
    });

    // Event: Previous Parasha
    if (prevParashaBtn) {
        prevParashaBtn.addEventListener('click', () => {
            if (typeof ParashotData === 'undefined') return;
            let nextNum = PvState.currentParashaNum - 1;
            if (nextNum < 1) nextNum = ParashotData.length;
            PvState.currentParashaNum = nextNum;
            const pObj = ParashotData.find(p => p.num === nextNum);
            if (pObj && bookSelect.value !== 'all') {
                bookSelect.value = pObj.bookHeb;
                updateParashaDropdown();
            } else {
                parashaSelect.value = nextNum;
            }
            renderText();
        });
    }

    // Event: Next Parasha
    if (nextParashaBtn) {
        nextParashaBtn.addEventListener('click', () => {
            if (typeof ParashotData === 'undefined') return;
            let nextNum = PvState.currentParashaNum + 1;
            if (nextNum > ParashotData.length) nextNum = 1;
            PvState.currentParashaNum = nextNum;
            const pObj = ParashotData.find(p => p.num === nextNum);
            if (pObj && bookSelect.value !== 'all') {
                bookSelect.value = pObj.bookHeb;
                updateParashaDropdown();
            } else {
                parashaSelect.value = nextNum;
            }
            renderText();
        });
    }

    // Event: Aliyot Tabs
    if (aliyotTabsContainer) {
        aliyotTabsContainer.querySelectorAll('button').forEach(btn => {
            btn.addEventListener('click', () => {
                aliyotTabsContainer.querySelectorAll('button').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                PvState.currentAliyah = btn.getAttribute('data-aliyah');
                renderText();
            });
        });
    }

    // Display Toggles: Layouts
    [
        [layoutAlignedBtn, 'aligned'],
        [layoutContinuousBtn, 'continuous'],
        [layoutContinuous3Btn, 'continuous3'],
        [layoutSplitBtn, 'split'],
        [layoutRowsBtn, 'rows']
    ].forEach(([btn, mode]) => {
        if (!btn) return;
        btn.addEventListener('click', () => {
            PvState.layout = mode;
            savePvPrefs();
            syncPvControlsUI();
            renderText();
        });
    });

    // Display Toggles: Independent Mikra, Peshat, Simple & Chazal layers
    function ensurePvLayerOn(toggledKey) {
        if (!PvState.showMikra && !PvState.showPeshat && !PvState.showSimple) {
            if (toggledKey === 'mikra') PvState.showPeshat = true;
            else PvState.showMikra = true;
        }
    }

    if (toggleMikraBtn) {
        toggleMikraBtn.addEventListener('click', () => {
            PvState.showMikra = !PvState.showMikra;
            ensurePvLayerOn('mikra');
            savePvPrefs();
            syncPvControlsUI();
            renderText();
        });
    }

    if (togglePeshatBtn) {
        togglePeshatBtn.addEventListener('click', () => {
            PvState.showPeshat = !PvState.showPeshat;
            ensurePvLayerOn('peshat');
            savePvPrefs();
            syncPvControlsUI();
            renderText();
        });
    }

    if (toggleSimpleBtn) {
        toggleSimpleBtn.addEventListener('click', () => {
            PvState.showSimple = !PvState.showSimple;
            ensurePvLayerOn('simple');
            savePvPrefs();
            syncPvControlsUI();
            renderText();
        });
    }

    if (toggleChazalBtn && window.ChazalXrefPrefs) {
        window.ChazalXrefPrefs.bindButton(toggleChazalBtn);
    }

    // Display Toggles: Nikud
    if (nikudWithBtn && nikudWithoutBtn) {
        nikudWithBtn.addEventListener('click', () => {
            PvState.withNikud = true;
            savePvPrefs();
            syncPvControlsUI();
            renderText();
        });
        nikudWithoutBtn.addEventListener('click', () => {
            PvState.withNikud = false;
            savePvPrefs();
            syncPvControlsUI();
            renderText();
        });
    }

    // Display Toggles: Bold, Font Style, Justify, Density, Focus, Width
    if (boldBtn) {
        boldBtn.addEventListener('click', () => {
            PvState.isBold = !PvState.isBold;
            savePvPrefs();
            syncPvControlsUI();
        });
    }

    if (fontStyleBtn) {
        fontStyleBtn.addEventListener('click', () => {
            PvState.fontStyle = PvState.fontStyle === 'serif' ? 'clean' : 'serif';
            savePvPrefs();
            syncPvControlsUI();
        });
    }

    if (justifyBtn) {
        justifyBtn.addEventListener('click', () => {
            PvState.justified = !PvState.justified;
            savePvPrefs();
            syncPvControlsUI();
        });
    }

    [
        [densityCompactBtn, 'compact'],
        [densityNormalBtn, 'normal'],
        [densityRelaxedBtn, 'relaxed']
    ].forEach(([btn, d]) => {
        if (!btn) return;
        btn.addEventListener('click', () => {
            PvState.density = d;
            savePvPrefs();
            syncPvControlsUI();
        });
    });

    if (focusBtn) {
        focusBtn.addEventListener('click', () => {
            PvState.focusMode = !PvState.focusMode;
            syncPvControlsUI();
        });
    }

    if (widthToggleBtn) {
        widthToggleBtn.addEventListener('click', () => {
            const mainContent = document.querySelector('.main-content');
            if (!mainContent) return;
            const isBoxed = mainContent.classList.toggle('boxed-view');
            if (isBoxed) {
                widthToggleBtn.classList.remove('active');
                if (widthToggleText) widthToggleText.textContent = 'רוחב מרוכז';
                widthToggleBtn.title = 'לחץ להרחבה על כל רוחב המסך';
            } else {
                widthToggleBtn.classList.add('active');
                if (widthToggleText) widthToggleText.textContent = 'מסך רחב מלא';
                widthToggleBtn.title = 'לחץ לצמצום לרוחב מרוכז';
            }
            if (window.ReaderWidthEngine) {
                const pvMount = document.getElementById('pv-width-toolbar-mount');
                window.ReaderWidthEngine.setPageWidth(viewSection, pvMount, 'parashot', 3, isBoxed ? 75 : 100);
            }
        });
    }

    // Display Toggles: Verse Numbers
    if (showVerseNumbersCb) {
        showVerseNumbersCb.addEventListener('change', (e) => {
            PvState.showVerseNumbers = e.target.checked;
            savePvPrefs();
            renderText();
        });
    }

    // Font size controls (14..38 px)
    if (fontDecBtn) {
        fontDecBtn.addEventListener('click', () => {
            if (PvState.fontSize > 14) {
                PvState.fontSize -= 2;
                savePvPrefs();
                syncPvControlsUI();
            }
        });
    }
    if (fontIncBtn) {
        fontIncBtn.addEventListener('click', () => {
            if (PvState.fontSize < 38) {
                PvState.fontSize += 2;
                savePvPrefs();
                syncPvControlsUI();
            }
        });
    }

    // Helper: get grouped parashot data according to current scope and filters
    function getGroupedParashotData() {
        if (typeof ParashotData === 'undefined' || !State.tanakhVerses) return [];

        let parashotList = [];
        if (PvState.scope === 'single') {
            const pObj = ParashotData.find(p => p.num === PvState.currentParashaNum);
            if (pObj) parashotList = [pObj];
        } else {
            // Scope is 'all': filter by selected Chumash (or all 54 if 'all')
            const selBook = bookSelect.value;
            parashotList = (selBook === 'all') 
                ? ParashotData 
                : ParashotData.filter(p => p.bookHeb === selBook);
        }

        return parashotList.map(p => {
            const pVerses = State.tanakhVerses.filter(v => v.parasha === p.nameHeb);
            let verses = [];
            let aliyahLabel = '';

            if (PvState.currentAliyah === 'all') {
                verses = pVerses;
                aliyahLabel = 'כל הפרשה ברצף';
            } else if (PvState.currentAliyah === 'maftir') {
                const maftirVerses = pVerses.filter(v => v.isMaftir);
                verses = maftirVerses.length > 0 ? maftirVerses : pVerses.slice(-4);
                aliyahLabel = 'עליית מפטיר';
            } else {
                const aNum = parseInt(PvState.currentAliyah);
                verses = pVerses.filter(v => v.aliyah === aNum);
                aliyahLabel = `עליית ${AliyahHebrewNames[aNum] || aNum}`;
            }

            return {
                parasha: p,
                aliyahLabel: aliyahLabel,
                verses: verses
            };
        }).filter(g => g.verses.length > 0);
    }

    // Helper functions for Peshat support across Tanakh books
    function getVersePeshat(v) {
        if (!v) return '';
        const pKey = `${v.chapter}_${v.verse}`;
        if (v.bookHeb === 'בראשית' && typeof window.PeshatBereshit !== 'undefined') {
            return window.PeshatBereshit[pKey] || '';
        }
        if (v.bookHeb === 'שמות' && typeof window.PeshatShemot !== 'undefined') {
            return window.PeshatShemot[pKey] || '';
        }
        if (v.bookHeb === 'ויקרא' && typeof window.PeshatVayikra !== 'undefined') {
            return window.PeshatVayikra[pKey] || '';
        }
        if (v.bookHeb === 'במדבר' && typeof window.PeshatBemidbar !== 'undefined') {
            return window.PeshatBemidbar[pKey] || '';
        }
        if (v.bookHeb === 'דברים' && typeof window.PeshatDevarim !== 'undefined') {
            return window.PeshatDevarim[pKey] || '';
        }
        if (v.bookHeb === 'תהילים' && typeof window.PeshatTehillim !== 'undefined') {
            return window.PeshatTehillim[pKey] || '';
        }
        if (v.bookHeb === 'משלי' && typeof window.PeshatMishlei !== 'undefined') {
            return window.PeshatMishlei[pKey] || '';
        }
        if (v.bookHeb === 'איוב' && typeof window.PeshatIyov !== 'undefined') {
            return window.PeshatIyov[pKey] || '';
        }
        if (v.bookHeb === 'שיר השירים' && typeof window.PeshatShirHashirim !== 'undefined') {
            return window.PeshatShirHashirim[pKey] || '';
        }
        if (v.bookHeb === 'רות' && typeof window.PeshatRuth !== 'undefined') {
            return window.PeshatRuth[pKey] || '';
        }
        if (v.bookHeb === 'איכה' && typeof window.PeshatEikhah !== 'undefined') {
            return window.PeshatEikhah[pKey] || '';
        }
        if (v.bookHeb === 'קהלת' && typeof window.PeshatKohelet !== 'undefined') {
            return window.PeshatKohelet[pKey] || '';
        }
        if (v.bookHeb === 'אסתר' && typeof window.PeshatEsther !== 'undefined') {
            return window.PeshatEsther[pKey] || '';
        }
        if (v.bookHeb === 'דניאל' && typeof window.PeshatDaniel !== 'undefined') {
            return window.PeshatDaniel[pKey] || '';
        }
        if (v.bookHeb === 'עזרא' && typeof window.PeshatEzra !== 'undefined') {
            return window.PeshatEzra[pKey] || '';
        }
        if (v.bookHeb === 'נחמיה' && typeof window.PeshatNehemiah !== 'undefined') {
            return window.PeshatNehemiah[pKey] || '';
        }
        if (v.bookHeb === 'דברי הימים א' && typeof window.Peshat1Chronicles !== 'undefined') {
            return window.Peshat1Chronicles[pKey] || '';
        }
        if (v.bookHeb === 'דברי הימים ב' && typeof window.Peshat2Chronicles !== 'undefined') {
            return window.Peshat2Chronicles[pKey] || '';
        }
        if (v.bookHeb === 'יהושע' && typeof window.PeshatJoshua !== 'undefined') {
            return window.PeshatJoshua[pKey] || '';
        }
        if (v.bookHeb === 'שופטים' && typeof window.PeshatJudges !== 'undefined') {
            return window.PeshatJudges[pKey] || '';
        }
        if (v.bookHeb === 'שמואל א' && typeof window.Peshat1Samuel !== 'undefined') {
            return window.Peshat1Samuel[pKey] || '';
        }
        if (v.bookHeb === 'שמואל ב' && typeof window.Peshat2Samuel !== 'undefined') {
            return window.Peshat2Samuel[pKey] || '';
        }
        if (v.bookHeb === 'מלכים א' && typeof window.Peshat1Kings !== 'undefined') {
            return window.Peshat1Kings[pKey] || '';
        }
        if (v.bookHeb === 'מלכים ב' && typeof window.Peshat2Kings !== 'undefined') {
            return window.Peshat2Kings[pKey] || '';
        }
        if (v.bookHeb === 'ישעיהו' && typeof window.PeshatIsaiah !== 'undefined') {
            return window.PeshatIsaiah[pKey] || '';
        }
        if (v.bookHeb === 'ירמיהו' && typeof window.PeshatJeremiah !== 'undefined') {
            return window.PeshatJeremiah[pKey] || '';
        }
        if (v.bookHeb === 'יחזקאל' && typeof window.PeshatEzekiel !== 'undefined') {
            return window.PeshatEzekiel[pKey] || '';
        }
        if (typeof window.PeshatTreiAsar !== 'undefined' && window.PeshatTreiAsar[v.bookHeb]) {
            return window.PeshatTreiAsar[v.bookHeb][pKey] || '';
        }
        return '';
    }

    function isPeshatSupported(bookHeb) {
        return (bookHeb === 'בראשית' && typeof window.PeshatBereshit !== 'undefined') ||
               (bookHeb === 'שמות' && typeof window.PeshatShemot !== 'undefined') ||
               (bookHeb === 'ויקרא' && typeof window.PeshatVayikra !== 'undefined') ||
               (bookHeb === 'במדבר' && typeof window.PeshatBemidbar !== 'undefined') ||
               (bookHeb === 'דברים' && typeof window.PeshatDevarim !== 'undefined') ||
               (bookHeb === 'תהילים' && typeof window.PeshatTehillim !== 'undefined') ||
               (bookHeb === 'משלי' && typeof window.PeshatMishlei !== 'undefined') ||
               (bookHeb === 'איוב' && typeof window.PeshatIyov !== 'undefined') ||
               (bookHeb === 'שיר השירים' && typeof window.PeshatShirHashirim !== 'undefined') ||
               (bookHeb === 'רות' && typeof window.PeshatRuth !== 'undefined') ||
               (bookHeb === 'איכה' && typeof window.PeshatEikhah !== 'undefined') ||
               (bookHeb === 'קהלת' && typeof window.PeshatKohelet !== 'undefined') ||
               (bookHeb === 'אסתר' && typeof window.PeshatEsther !== 'undefined') ||
               (bookHeb === 'דניאל' && typeof window.PeshatDaniel !== 'undefined') ||
               (bookHeb === 'עזרא' && typeof window.PeshatEzra !== 'undefined') ||
               (bookHeb === 'נחמיה' && typeof window.PeshatNehemiah !== 'undefined') ||
               (bookHeb === 'דברי הימים א' && typeof window.Peshat1Chronicles !== 'undefined') ||
               (bookHeb === 'דברי הימים ב' && typeof window.Peshat2Chronicles !== 'undefined') ||
               (bookHeb === 'יהושע' && typeof window.PeshatJoshua !== 'undefined') ||
               (bookHeb === 'שופטים' && typeof window.PeshatJudges !== 'undefined') ||
               (bookHeb === 'שמואל א' && typeof window.Peshat1Samuel !== 'undefined') ||
               (bookHeb === 'שמואל ב' && typeof window.Peshat2Samuel !== 'undefined') ||
               (bookHeb === 'מלכים א' && typeof window.Peshat1Kings !== 'undefined') ||
               (bookHeb === 'מלכים ב' && typeof window.Peshat2Kings !== 'undefined') ||
               (bookHeb === 'ישעיהו' && typeof window.PeshatIsaiah !== 'undefined') ||
               (bookHeb === 'ירמיהו' && typeof window.PeshatJeremiah !== 'undefined') ||
               (bookHeb === 'יחזקאל' && typeof window.PeshatEzekiel !== 'undefined') ||
               (typeof window.PeshatTreiAsar !== 'undefined' && Boolean(window.PeshatTreiAsar[bookHeb]));
    }

    function parsePeshatLayers(rawPeshat) {
        if (!rawPeshat) return { literal: '', simple: '', hasSimple: false, raw: '' };
        if (!rawPeshat.includes('tp-simple-expl')) {
            return { literal: rawPeshat, simple: '', hasSimple: false, raw: rawPeshat };
        }
        const temp = document.createElement('div');
        temp.innerHTML = rawPeshat;
        const litEl = temp.querySelector('.tp-peshat-literal');
        const simpEl = temp.querySelector('.tp-simple-expl');

        let literal = litEl ? litEl.innerHTML.trim() : rawPeshat;
        let simple = '';
        if (simpEl) {
            const tag = simpEl.querySelector('.tp-simple-tag');
            if (tag) tag.remove();
            simple = simpEl.innerHTML.trim();
        }
        return {
            literal: literal,
            simple: simple,
            hasSimple: Boolean(simple),
            raw: rawPeshat
        };
    }

    function htmlToPlainText(html) {
        if (!html) return '';
        if (!html.includes('<')) return html;
        const tmp = document.createElement('div');
        tmp.innerHTML = html;
        return (tmp.innerText || tmp.textContent || '').trim();
    }

    function formatPvLayerCopyText(rawPeshat, inlineIndent = true) {
        if (!rawPeshat) return '';
        const layers = parsePeshatLayers(rawPeshat);
        const pad = inlineIndent ? '\n    ' : '\n';
        let out = '';
        if (PvState.showPeshat && layers.literal) {
            const plainLit = htmlToPlainText(layers.literal);
            if (plainLit) out += `${pad}[פשט]: ${plainLit}`;
        }
        if (PvState.showSimple && layers.simple) {
            const plainSimp = htmlToPlainText(layers.simple);
            if (plainSimp) out += `${pad}[במילים פשוטות]: ${plainSimp}`;
        }
        return out;
    }

    function getPvVerseKey(v) {
        return `${v.bookHeb}_${v.chapter}_${v.verse}`;
    }

    function updatePvMarkCounter() {
        if (window.VerseMarksEngine) {
            window.VerseMarksEngine.updateCounter(pvVmCounter, pvLastRenderedVerses);
        }
    }

    function bindSyncedVerseGroup(elements, v, anchorEl) {
        const list = elements.filter(Boolean);
        list.forEach(el => {
            el.addEventListener('mouseenter', () => {
                list.forEach(it => it.classList.add('tp-hover-sync'));
            });
            el.addEventListener('mouseleave', () => {
                list.forEach(it => it.classList.remove('tp-hover-sync'));
            });
            el.addEventListener('click', (e) => {
                e.stopPropagation();
                if (window.VerseMarksEngine) {
                    window.VerseMarksEngine.handleVerseClick(e, v, textContent, getPvVerseKey(v), showVerseDetail, anchorEl || list[0], updatePvMarkCounter);
                } else {
                    showVerseDetail(v, anchorEl || list[0]);
                }
            });
        });
    }

    // Copy text button
    if (copyBtn) {
        copyBtn.addEventListener('click', () => {
            const groups = getGroupedParashotData();
            if (groups.length === 0) return;

            let fullText = '';
            const aliyahTypeStr = AliyahPluralHebrewNames[PvState.currentAliyah] || PvState.currentAliyah;
            const bookScopeStr = bookSelect.value === 'all' ? 'כל התורה' : `חומש ${bookSelect.value}`;
            const noLayers = !PvState.showPeshat && !PvState.showSimple;

            const isContMode = PvState.layout === 'continuous' || PvState.layout === 'continuous3';
            const formatVerse = (v) => {
                const text = PvState.withNikud ? v.originalText : v.cleanText;
                const vNum = numberToHebrew(v.verse);
                const peshatText = getVersePeshat(v);
                if (noLayers && PvState.showMikra) {
                    return PvState.showVerseNumbers ? `(${vNum}) ${text}` : text;
                }
                const layersStr = formatPvLayerCopyText(peshatText, true);
                if (!PvState.showMikra && layersStr) {
                    return `(${vNum})${layersStr}\n`;
                }
                return `(${vNum}) [מקרא]: ${text}${layersStr}\n`;
            };

            const formatPlainCopyBlock = (lines) => {
                if (!(isContMode && noLayers)) return lines.join('\n');
                if (PvState.layout !== 'continuous3') return lines.join(' ');
                const triplets = [];
                for (let i = 0; i < lines.length; i += 3) {
                    triplets.push(lines.slice(i, i + 3).join(' '));
                }
                return triplets.join('\n\n');
            };

            if (PvState.scope === 'all') {
                fullText += `כל העליות ${aliyahTypeStr} (${bookScopeStr} • ${groups.length} פרשות):\n===============================\n\n`;
                groups.forEach(g => {
                    const firstV = g.verses[0];
                    const lastV = g.verses[g.verses.length - 1];
                    const rangeStr = `${g.parasha.bookHeb} ${numberToHebrew(firstV.chapter)}, ${numberToHebrew(firstV.verse)} - ${numberToHebrew(lastV.chapter)}, ${numberToHebrew(lastV.verse)}`;

                    const plainLines = g.verses.map(formatVerse);

                    fullText += `פרשת ${g.parasha.nameHeb} • ${g.aliyahLabel} (${rangeStr}):\n`;
                    fullText += formatPlainCopyBlock(plainLines) + '\n\n';
                });
            } else {
                const g = groups[0];
                const firstV = g.verses[0];
                const lastV = g.verses[g.verses.length - 1];
                const rangeStr = `${g.parasha.bookHeb} ${numberToHebrew(firstV.chapter)}, ${numberToHebrew(firstV.verse)} - ${numberToHebrew(lastV.chapter)}, ${numberToHebrew(lastV.verse)}`;

                const plainLines = g.verses.map(formatVerse);

                fullText = `ספר ${g.parasha.bookHeb} • פרשת ${g.parasha.nameHeb} • ${g.aliyahLabel} (${rangeStr}):\n\n` + 
                    formatPlainCopyBlock(plainLines);
            }

            window.copyPlainText(fullText.trim(), copyBtn);
        });
    }

    // Detail Panel Actions
    if (detailCopyBtn) {
        detailCopyBtn.addEventListener('click', () => {
            if (!PvState.selectedVerse) return;
            const v = PvState.selectedVerse;
            const src = formatVerseSource(v);
            const peshat = getVersePeshat(v);
            const layersStr = formatPvLayerCopyText(peshat, false);
            window.copyPlainText(`${v.originalText} ${src}${layersStr}`, detailCopyBtn);
        });
    }

    if (detailAnalyzeBtn) {
        detailAnalyzeBtn.addEventListener('click', () => {
            if (!PvState.selectedVerse) return;
            const v = PvState.selectedVerse;
            // Switch to Unified Analysis view
            switchView('verse-analysis-unified-view');
            document.querySelectorAll('.nav-link').forEach(link => {
                if (link.getAttribute('data-target') === 'verse-analysis-unified-view') {
                    link.classList.add('active');
                } else {
                    link.classList.remove('active');
                }
            });
            const unifiedInput = document.getElementById('uva-verse-input');
            if (unifiedInput) {
                unifiedInput.value = v.originalText;
                unifiedInput.dispatchEvent(new Event('input'));
            }
            const autoBtn = document.getElementById('uva-analyze-btn');
            if (autoBtn) autoBtn.click();
        });
    }

    // Show verse in detail panel
    function showVerseDetail(v, el) {
        PvState.selectedVerse = v;
        // Highlight in text
        textContent.querySelectorAll('.pv-selected, .pv-selected-sync, .tp-selected-sync').forEach(x => {
            x.classList.remove('pv-selected', 'pv-selected-sync', 'tp-selected-sync');
        });
        const vKey = getPvVerseKey(v);
        textContent.querySelectorAll(`[data-vkey="${vKey}"]`).forEach(x => x.classList.add('tp-selected-sync'));
        if (el) el.classList.add('tp-selected-sync');

        if (!detailPanel) return;
        const srcLabel = formatVerseSource(v, false);
        detailTitle.innerHTML = `<i class="fa-solid fa-book-open"></i> פסוק: ${srcLabel}`;
        detailContent.innerText = v.originalText;

        const gem = v.gematria || calculateGematria(v.cleanText);
        const rFn = typeof getRashei === 'function' ? getRashei : window.getRashei;
        const sFn = typeof getSofei === 'function' ? getSofei : window.getSofei;
        const r = rFn ? rFn(v.originalText) : '';
        const s = sFn ? sFn(v.originalText) : '';
        const pText = getVersePeshat(v);
        const layers = parsePeshatLayers(pText);

        let peshatHtml = '';
        if (pText && (PvState.showPeshat || PvState.showSimple)) {
            let innerLayers = '';
            if (PvState.showPeshat && layers.literal) {
                innerLayers += `
                    <div style="padding: 0.7rem 1rem; background: rgba(var(--accent-gold-rgb), 0.08); border-right: 4px solid var(--accent-gold); border-radius: 4px; font-family: var(--font-sans); font-size: 0.98rem; line-height: 1.7; color: var(--text-primary); width: 100%; text-align: right;">
                        <div style="font-weight: bold; color: var(--accent-gold); font-size: 0.88rem; margin-bottom: 0.25rem;"><i class="fa-solid fa-feather-pointed"></i> ביאור הפשט:</div>
                        ${layers.literal}
                    </div>
                `;
            }
            if (PvState.showSimple && layers.hasSimple) {
                innerLayers += `
                    <div class="tp-simple-expl" style="margin-top: 0.45rem; padding: 0.65rem 0.95rem; background: rgba(39, 174, 96, 0.08); border-right: 3.5px solid #27ae60; border-radius: 6px; line-height: 1.65; width: 100%; text-align: right;">
                        <span class="tp-simple-tag" style="font-weight: 700; color: #27ae60; margin-left: 0.4rem;">💡 במילים פשוטות:</span>
                        ${layers.simple}
                    </div>
                `;
            }
            if (innerLayers) {
                peshatHtml = `<div style="width: 100%; margin-top: 0.75rem; display: flex; flex-direction: column; gap: 0.35rem;">${innerLayers}</div>`;
            }
        }

        detailMeta.innerHTML = `
            <span>גימטריה: <strong style="color: var(--accent-gold);">${gem}</strong></span>
            <span>ראשי תיבות: <strong style="color: var(--accent-gold);">${r}</strong> (גימטריה: ${calculateGematria(r)})</span>
            <span>סופי תיבות: <strong style="color: var(--accent-gold);">${s}</strong> (גימטריה: ${calculateGematria(s)})</span>
            <span>חומש <strong>${v.bookHeb}</strong></span>
            <span>פרשת <strong>${v.parasha || ''}</strong></span>
            <span>עליית <strong>${v.aliyahName || 'ראשון'}</strong></span>
            ${peshatHtml}
        `;
        detailPanel.style.display = 'block';
        detailPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    // Render text and statistics
    function renderText() {
        if (typeof ParashotData === 'undefined' || !State.tanakhVerses || State.tanakhVerses.length === 0) {
            textContent.innerHTML = '<div style="text-align:center; padding: 2rem; color: var(--text-muted);">טוען נתוני תנ"ך ופרשות...</div>';
            return;
        }

        applyPvTypographyClasses();

        const groups = getGroupedParashotData();
        if (groups.length === 0) {
            textContent.innerHTML = '<div style="text-align:center; padding: 2rem; color: var(--text-muted);">לא נמצאו פסוקים עבור בחירה זו.</div>';
            statsRibbon.innerHTML = '';
            if (pvMitzvotCard) pvMitzvotCard.style.display = 'none';
            return;
        }

        // Aggregate statistics
        let totalVerses = 0;
        let totalWords = 0;
        let totalLetters = 0;
        let totalGematria = 0;

        groups.forEach(g => {
            totalVerses += g.verses.length;
            g.verses.forEach(v => {
                const wList = (v.cleanText || '').split(/\s+/).filter(w => w.length > 0);
                totalWords += wList.length;
                totalLetters += (v.cleanText || '').replace(/[^א-ת]/g, '').length;
                totalGematria += v.gematria || calculateGematria(v.cleanText);
            });
        });

        // Update stats ribbon
        if (PvState.scope === 'all') {
            const aliyahTypeStr = AliyahPluralHebrewNames[PvState.currentAliyah] || PvState.currentAliyah;
            const bookScopeStr = bookSelect.value === 'all' ? 'כל התורה' : `חומש ${bookSelect.value}`;

            statsRibbon.innerHTML = `
                <div style="display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap;">
                    <span style="font-size: 1.15rem; font-weight: bold; color: var(--accent-gold);">
                        <i class="fa-solid fa-arrows-split-up-and-left"></i> כל העליות ${aliyahTypeStr} (${bookScopeStr})
                    </span>
                    <span style="background: rgba(var(--accent-gold-rgb), 0.15); color: var(--accent-gold); padding: 0.15rem 0.65rem; border-radius: 12px; font-weight: bold; font-size: 0.85rem;">
                        ${groups.length} פרשות
                    </span>
                </div>
                <div style="display: flex; gap: 1rem; flex-wrap: wrap; font-size: 0.92rem; color: var(--text-muted); align-items: center;">
                    <span><strong>${totalVerses.toLocaleString()}</strong> פסוקים</span>
                    <span>•</span>
                    <span><strong>${totalWords.toLocaleString()}</strong> מילים</span>
                    <span>•</span>
                    <span><strong>${totalLetters.toLocaleString()}</strong> אותיות</span>
                    <span>•</span>
                    <span>גימטריה כוללת: <strong style="color: var(--accent-gold);">${totalGematria.toLocaleString()}</strong></span>
                </div>
            `;
        } else {
            const g = groups[0];
            const pObj = g.parasha;
            const firstV = g.verses[0];
            const lastV = g.verses[g.verses.length - 1];
            const rangeText = `${firstV.bookHeb} פרק ${numberToHebrew(firstV.chapter)} פסוק ${numberToHebrew(firstV.verse)} עד פרק ${numberToHebrew(lastV.chapter)} פסוק ${numberToHebrew(lastV.verse)}`;

            statsRibbon.innerHTML = `
                <div style="display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap;">
                    <span style="font-size: 1.15rem; font-weight: bold; color: var(--accent-gold);">
                        <i class="fa-solid fa-scroll"></i> ספר ${pObj.bookHeb} • פרשת ${pObj.nameHeb} • ${g.aliyahLabel}
                    </span>
                    <span style="font-size: 0.9rem; color: var(--text-muted);">(${rangeText})</span>
                </div>
                <div style="display: flex; gap: 1rem; flex-wrap: wrap; font-size: 0.92rem; color: var(--text-muted); align-items: center;">
                    <span><strong>${totalVerses}</strong> פסוקים</span>
                    <span>•</span>
                    <span><strong>${totalWords.toLocaleString()}</strong> מילים</span>
                    <span>•</span>
                    <span><strong>${totalLetters.toLocaleString()}</strong> אותיות</span>
                    <span>•</span>
                    <span>גימטריה כוללת: <strong style="color: var(--accent-gold);">${totalGematria.toLocaleString()}</strong></span>
                </div>
            `;
        }

        renderParashaMitzvotCard(PvState.scope === 'all' ? null : (groups[0] && groups[0].parasha && groups[0].parasha.nameHeb));

        // Render main content
        textContent.innerHTML = '';

        const prepareVerse = (v, hasPeshat, showP, showS) => {
            const vKey = getPvVerseKey(v);
            const mikraText = PvState.withNikud ? v.originalText : v.cleanText;
            const vNum = numberToHebrew(v.verse);
            const cNum = numberToHebrew(v.chapter);
            const rawPeshat = hasPeshat ? getVersePeshat(v) : '';
            const layers = parsePeshatLayers(rawPeshat);
            const peshatText = showP ? (layers.literal || '') : '';
            const simpleText = showS ? (layers.simple || '') : '';
            return { vKey, mikraText, vNum, cNum, rawPeshat, peshatText, simpleText };
        };

        groups.forEach((g) => {
            const firstV = g.verses[0];
            const lastV = g.verses[g.verses.length - 1];
            const rangeText = `${g.parasha.bookHeb} פרק ${numberToHebrew(firstV.chapter)} פסוק ${numberToHebrew(firstV.verse)} עד פרק ${numberToHebrew(lastV.chapter)} פסוק ${numberToHebrew(lastV.verse)}`;

            if (PvState.scope === 'all') {
                const parashaHeader = document.createElement('div');
                parashaHeader.className = 'pv-parasha-divider';
                parashaHeader.innerHTML = `
                    <div style="display: flex; align-items: center; gap: 0.65rem; flex-wrap: wrap;">
                        <span style="font-size: 1.25rem; font-weight: bold; color: var(--accent-gold);">
                            <i class="fa-solid fa-scroll"></i> פרשת ${g.parasha.nameHeb} (${g.parasha.bookHeb})
                        </span>
                        <span style="background: rgba(var(--accent-gold-rgb), 0.2); color: var(--accent-gold); padding: 0.15rem 0.65rem; border-radius: 4px; font-weight: bold; font-size: 0.9rem;">
                            ${g.aliyahLabel}
                        </span>
                    </div>
                    <span style="font-size: 0.88rem; color: var(--text-muted); font-family: var(--font-sans);">
                        (${rangeText} • ${g.verses.length} פסוקים)
                    </span>
                `;
                textContent.appendChild(parashaHeader);
            }

            const hasPeshat = isPeshatSupported(g.parasha.bookHeb);
            const showP = PvState.showPeshat && hasPeshat;
            const showS = PvState.showSimple && hasPeshat;
            const showM = PvState.showMikra || (!showP && !showS);
            const activeCols = (showM ? 1 : 0) + (showP ? 1 : 0) + (showS ? 1 : 0);
            const colsClass = `cols-${activeCols}`;
            if (window.ReaderWidthEngine && g === groups[0]) {
                const pvMount = document.getElementById('pv-width-toolbar-mount');
                window.ReaderWidthEngine.setActiveCols(viewSection, pvMount, 'parashot', activeCols);
            }
            const showAliyahHeaders = PvState.scope === 'single' && PvState.currentAliyah === 'all';

            if (PvState.layout === 'aligned') {
                const table = document.createElement('div');
                table.className = `tp-aligned-table is-${colsClass}`;

                const header = document.createElement('div');
                header.className = `tp-aligned-header ${colsClass}`;
                header.innerHTML = `
                    ${showM ? `
                    <div class="tp-aligned-th">
                        <span><i class="fa-solid fa-book-bible"></i> הטקסט המקראי</span>
                        <span style="font-size: 0.8rem; font-weight: normal; opacity: 0.8;">(פסוקי התורה)</span>
                    </div>` : ''}
                    ${showP ? `
                    <div class="tp-aligned-th">
                        <span><i class="fa-solid fa-feather-pointed"></i> ביאור הפשט</span>
                        <span style="font-size: 0.8rem; font-weight: normal; opacity: 0.8;">(עברית בהירה)</span>
                    </div>` : ''}
                    ${showS ? `
                    <div class="tp-aligned-th tp-aligned-th-simple">
                        <span><i class="fa-solid fa-lightbulb"></i> במילים פשוטות</span>
                        <span style="font-size: 0.8rem; font-weight: normal; opacity: 0.85; color: var(--text-primary);">(הסבר פשוט)</span>
                    </div>` : ''}
                `;
                table.appendChild(header);

                let currentAliyahGroup = null;
                g.verses.forEach(v => {
                    const { vKey, mikraText, vNum, cNum, peshatText, simpleText } = prepareVerse(v, hasPeshat, showP, showS);
                    if (showAliyahHeaders && v.aliyah && v.aliyah !== currentAliyahGroup) {
                        currentAliyahGroup = v.aliyah;
                        const aName = AliyahHebrewNames[currentAliyahGroup] || `עלייה ${currentAliyahGroup}`;
                        const banner = document.createElement('div');
                        banner.className = 'tp-aligned-chapter-banner';
                        banner.innerHTML = `<span><i class="fa-solid fa-layer-group"></i> עליית ${aName}</span> <span style="font-size: 0.85rem; opacity: 0.85; font-weight: normal; font-family: var(--font-sans);">(פרק ${cNum} פסוק ${vNum})</span>`;
                        table.appendChild(banner);
                    }

                    const vNumPrefix = PvState.showVerseNumbers ? `<span class="tp-verse-num">(${vNum})</span>` : '';
                    const row = document.createElement('div');
                    row.className = `tp-aligned-row ${colsClass}`;
                    row.setAttribute('data-vkey', vKey);
                    row.title = `${v.bookHeb} פרק ${cNum} פסוק ${vNum} (פרשת ${v.parasha} • לחץ לפירוט)`;

                    let rowHtml = '';
                    if (showM) {
                        rowHtml += `<div class="tp-aligned-cell tp-aligned-cell-mikra">${vNumPrefix}<div style="flex: 1;">${mikraText}</div></div>`;
                    }
                    if (showP) {
                        rowHtml += `<div class="tp-aligned-cell tp-aligned-cell-peshat">${vNumPrefix}<div style="flex: 1;">${peshatText || '<span style="color: var(--text-muted); font-style: italic;">—</span>'}</div></div>`;
                    }
                    if (showS) {
                        rowHtml += `<div class="tp-aligned-cell tp-aligned-cell-simple">${vNumPrefix}<div style="flex: 1;">${simpleText || '<span style="color: var(--text-muted); font-style: italic;">—</span>'}</div></div>`;
                    }
                    row.innerHTML = rowHtml;
                    row.addEventListener('click', (e) => {
                        e.stopPropagation();
                        if (window.VerseMarksEngine) {
                            window.VerseMarksEngine.handleVerseClick(e, v, textContent, vKey, showVerseDetail, row, updatePvMarkCounter);
                        } else {
                            showVerseDetail(v, row);
                        }
                    });
                    table.appendChild(row);
                });

                textContent.appendChild(table);
            } else if (PvState.layout === 'continuous' || PvState.layout === 'continuous3') {
                const isTriplets = PvState.layout === 'continuous3';
                const modeBadge = isTriplets ? '(רציף שלשות)' : '(רציף)';
                const grid = document.createElement('div');
                grid.className = `tp-continuous-grid ${colsClass}${isTriplets ? ' tp-continuous-triplets' : ''}`;

                const createContCol = (colClass, headerHtml) => {
                    const col = document.createElement('div');
                    col.className = `tp-continuous-col ${colClass}`;
                    col.innerHTML = `<div class="tp-continuous-col-header">${headerHtml}</div>`;
                    const flow = document.createElement('div');
                    flow.className = 'tp-continuous-flow';
                    col.appendChild(flow);
                    return { col, flow };
                };

                const mikraCol = showM ? createContCol('tp-continuous-col-mikra', `<span><i class="fa-solid fa-book-bible"></i> הטקסט המקראי</span><span style="font-size: 0.82rem; font-weight: normal; opacity: 0.8;">${modeBadge}</span>`) : null;
                const peshatCol = showP ? createContCol('tp-continuous-col-peshat', `<span><i class="fa-solid fa-feather-pointed"></i> ביאור הפשט</span><span style="font-size: 0.82rem; font-weight: normal; opacity: 0.8;">${modeBadge}</span>`) : null;
                const simpleCol = showS ? createContCol('tp-continuous-col-simple', `<span><i class="fa-solid fa-lightbulb"></i> במילים פשוטות</span><span style="font-size: 0.82rem; font-weight: normal; opacity: 0.85; color: var(--text-primary);">${modeBadge}</span>`) : null;

                let currentAliyahGroup = null;
                let tripletCount = 0;
                let tripletM = null, tripletP = null, tripletS = null;
                g.verses.forEach((v, idx) => {
                    const { vKey, mikraText, vNum, cNum, peshatText, simpleText } = prepareVerse(v, hasPeshat, showP, showS);
                    let insertedAliyah = false;
                    if (showAliyahHeaders && v.aliyah && v.aliyah !== currentAliyahGroup) {
                        currentAliyahGroup = v.aliyah;
                        insertedAliyah = true;
                        tripletCount = 0;
                        tripletM = null;
                        tripletP = null;
                        tripletS = null;
                        const aName = AliyahHebrewNames[currentAliyahGroup] || `עלייה ${currentAliyahGroup}`;
                        const addAliyahHead = (flow, suffix = '') => {
                            const h = document.createElement('span');
                            h.className = 'tp-cont-chapter-heading';
                            h.innerHTML = `<i class="fa-solid fa-layer-group"></i> עליית ${aName}${suffix} <span style="font-size: 0.82em; opacity: 0.85; font-weight: normal; font-family: var(--font-sans);">(פרק ${cNum} פסוק ${vNum})</span>`;
                            flow.appendChild(h);
                        };
                        if (mikraCol) addAliyahHead(mikraCol.flow);
                        if (peshatCol) addAliyahHead(peshatCol.flow, ' - פשט');
                        if (simpleCol) addAliyahHead(simpleCol.flow, ' - הסבר פשוט');
                    }

                    if (isTriplets && (tripletCount === 0 || tripletCount >= 3)) {
                        tripletCount = 0;
                        if (mikraCol) {
                            tripletM = document.createElement('div');
                            tripletM.className = 'tp-cont-triplet-group';
                            mikraCol.flow.appendChild(tripletM);
                        }
                        if (peshatCol) {
                            tripletP = document.createElement('div');
                            tripletP.className = 'tp-cont-triplet-group';
                            peshatCol.flow.appendChild(tripletP);
                        }
                        if (simpleCol) {
                            tripletS = document.createElement('div');
                            tripletS.className = 'tp-cont-triplet-group';
                            simpleCol.flow.appendChild(tripletS);
                        }
                    }

                    const targetM = isTriplets ? tripletM : (mikraCol ? mikraCol.flow : null);
                    const targetP = isTriplets ? tripletP : (peshatCol ? peshatCol.flow : null);
                    const targetS = isTriplets ? tripletS : (simpleCol ? simpleCol.flow : null);
                    const needSpace = isTriplets ? tripletCount > 0 : (idx > 0 && !insertedAliyah);

                    const vNumInline = PvState.showVerseNumbers ? `<span class="tp-verse-num-inline">(${vNum})</span>` : '';

                    let spanM = null;
                    if (mikraCol) {
                        spanM = document.createElement('span');
                        spanM.className = 'tp-cont-verse tp-cont-verse-mikra';
                        spanM.setAttribute('data-vkey', vKey);
                        spanM.title = `${v.bookHeb} פרק ${cNum} פסוק ${vNum} (פרשת ${v.parasha} • לחץ לפירוט)`;
                        spanM.innerHTML = `${vNumInline}${mikraText}`;
                        if (needSpace) targetM.appendChild(document.createTextNode(' '));
                        targetM.appendChild(spanM);
                    }

                    let spanP = null;
                    if (peshatCol) {
                        spanP = document.createElement('span');
                        spanP.className = 'tp-cont-verse tp-cont-verse-peshat';
                        spanP.setAttribute('data-vkey', vKey);
                        spanP.title = `פשט ${v.bookHeb} פרק ${cNum} פסוק ${vNum}`;
                        spanP.innerHTML = `${vNumInline}${peshatText || '—'}`;
                        if (needSpace) targetP.appendChild(document.createTextNode(' '));
                        targetP.appendChild(spanP);
                    }

                    let spanS = null;
                    if (simpleCol) {
                        spanS = document.createElement('span');
                        spanS.className = 'tp-cont-verse tp-cont-verse-simple';
                        spanS.setAttribute('data-vkey', vKey);
                        spanS.title = `במילים פשוטות ${v.bookHeb} פרק ${cNum} פסוק ${vNum}`;
                        spanS.innerHTML = `${vNumInline}${simpleText || '—'}`;
                        if (needSpace) targetS.appendChild(document.createTextNode(' '));
                        targetS.appendChild(spanS);
                    }

                    if (isTriplets) tripletCount++;
                    bindSyncedVerseGroup([spanM, spanP, spanS], v, spanM || spanP || spanS);
                });

                if (mikraCol) grid.appendChild(mikraCol.col);
                if (peshatCol) grid.appendChild(peshatCol.col);
                if (simpleCol) grid.appendChild(simpleCol.col);
                textContent.appendChild(grid);
            } else if (PvState.layout === 'split') {
                const splitContainer = document.createElement('div');
                splitContainer.className = `tp-split-container ${colsClass}`;

                let colMikra = null;
                let colMikraBody = null;
                if (showM) {
                    colMikra = document.createElement('div');
                    colMikra.className = 'tp-split-column';
                    colMikra.innerHTML = `
                        <div class="tp-split-col-header">
                            <span><i class="fa-solid fa-book-bible"></i> הטקסט המקראי</span>
                            <span style="font-size: 0.85rem; font-weight: normal; opacity: 0.85;">(פסוקי התורה)</span>
                        </div>
                    `;
                    colMikraBody = document.createElement('div');
                    colMikraBody.className = 'tp-split-col-body';
                    colMikra.appendChild(colMikraBody);
                }

                let colPeshat = null;
                let colPeshatBody = null;
                if (showP) {
                    colPeshat = document.createElement('div');
                    colPeshat.className = 'tp-split-column';
                    colPeshat.innerHTML = `
                        <div class="tp-split-col-header">
                            <span><i class="fa-solid fa-feather-pointed"></i> ביאור הפשט</span>
                            <span style="font-size: 0.85rem; font-weight: normal; opacity: 0.85;">(עברית בהירה)</span>
                        </div>
                    `;
                    colPeshatBody = document.createElement('div');
                    colPeshatBody.className = 'tp-split-col-body';
                    colPeshat.appendChild(colPeshatBody);
                }

                let colSimple = null;
                let colSimpleBody = null;
                if (showS) {
                    colSimple = document.createElement('div');
                    colSimple.className = 'tp-split-column tp-split-column-simple';
                    colSimple.innerHTML = `
                        <div class="tp-split-col-header tp-col-simple-header">
                            <span><i class="fa-solid fa-lightbulb"></i> במילים פשוטות</span>
                            <span style="font-size: 0.85rem; font-weight: normal; opacity: 0.85; color: var(--text-primary);">(הסבר פשוט)</span>
                        </div>
                    `;
                    colSimpleBody = document.createElement('div');
                    colSimpleBody.className = 'tp-split-col-body';
                    colSimple.appendChild(colSimpleBody);
                }

                let currentAliyahGroup = null;
                g.verses.forEach(v => {
                    const { vKey, mikraText, vNum, cNum, peshatText, simpleText } = prepareVerse(v, hasPeshat, showP, showS);
                    const vNumPrefix = PvState.showVerseNumbers ? `<span class="tp-verse-num">(${vNum})</span>` : '';

                    if (showAliyahHeaders && v.aliyah && v.aliyah !== currentAliyahGroup) {
                        currentAliyahGroup = v.aliyah;
                        const aName = AliyahHebrewNames[currentAliyahGroup] || `עלייה ${currentAliyahGroup}`;
                        const addDiv = (body, suffix = '') => {
                            const d = document.createElement('div');
                            d.className = 'pv-aliyah-divider';
                            d.style.margin = '0.8rem 0 0.35rem 0';
                            d.innerHTML = `<span><i class="fa-solid fa-layer-group"></i> עליית ${aName}${suffix}</span> <span style="font-size: 0.85rem; opacity: 0.85; font-weight: normal;">(פרק ${cNum} פסוק ${vNum})</span>`;
                            body.appendChild(d);
                        };
                        if (colMikraBody) addDiv(colMikraBody);
                        if (colPeshatBody) addDiv(colPeshatBody, ' - פשט');
                        if (colSimpleBody) addDiv(colSimpleBody, ' - הסבר פשוט');
                    }

                    let divM = null;
                    if (colMikraBody) {
                        divM = document.createElement('div');
                        divM.className = 'tp-split-verse-item';
                        divM.setAttribute('data-vkey', vKey);
                        divM.title = `${v.bookHeb} פרק ${cNum} פסוק ${vNum} (פרשת ${v.parasha} • לחץ לפירוט)`;
                        divM.innerHTML = `${vNumPrefix}<div style="flex: 1;">${mikraText}</div>`;
                        colMikraBody.appendChild(divM);
                    }

                    let divP = null;
                    if (colPeshatBody) {
                        divP = document.createElement('div');
                        divP.className = 'tp-split-peshat-item';
                        divP.setAttribute('data-vkey', vKey);
                        divP.title = `פשט ${v.bookHeb} פרק ${cNum} פסוק ${vNum}`;
                        divP.innerHTML = `${vNumPrefix}<div style="flex: 1;">${peshatText || '<span style="color: var(--text-muted); font-style: italic;">—</span>'}</div>`;
                        colPeshatBody.appendChild(divP);
                    }

                    let divS = null;
                    if (colSimpleBody) {
                        divS = document.createElement('div');
                        divS.className = 'tp-split-simple-item';
                        divS.setAttribute('data-vkey', vKey);
                        divS.title = `במילים פשוטות ${v.bookHeb} פרק ${cNum} פסוק ${vNum}`;
                        divS.innerHTML = `${vNumPrefix}<div style="flex: 1;">${simpleText || '<span style="color: var(--text-muted); font-style: italic; font-size: 0.88em;">—</span>'}</div>`;
                        colSimpleBody.appendChild(divS);
                    }

                    bindSyncedVerseGroup([divM, divP, divS], v, divM || divP || divS);
                });

                if (colMikra) splitContainer.appendChild(colMikra);
                if (colPeshat) splitContainer.appendChild(colPeshat);
                if (colSimple) splitContainer.appendChild(colSimple);
                textContent.appendChild(splitContainer);
            } else {
                // Cards / Rows layout
                const rowsContainer = document.createElement('div');
                rowsContainer.className = 'tp-rows-container';

                let currentAliyahGroup = null;
                g.verses.forEach(v => {
                    const { vKey, mikraText, vNum, cNum, rawPeshat, peshatText, simpleText } = prepareVerse(v, hasPeshat, showP, showS);
                    if (showAliyahHeaders && v.aliyah && v.aliyah !== currentAliyahGroup) {
                        currentAliyahGroup = v.aliyah;
                        const aName = AliyahHebrewNames[currentAliyahGroup] || `עלייה ${currentAliyahGroup}`;
                        const div = document.createElement('div');
                        div.className = 'pv-aliyah-divider';
                        div.innerHTML = `
                            <span><i class="fa-solid fa-layer-group"></i> עליית ${aName}</span>
                            <span style="font-size: 0.85rem; opacity: 0.85; font-weight: normal;">(פרק ${cNum} פסוק ${vNum})</span>
                        `;
                        rowsContainer.appendChild(div);
                    }

                    const card = document.createElement('div');
                    card.className = 'tp-row-card';
                    card.setAttribute('data-vkey', vKey);

                    let parashaInfo = v.parasha ? ` • פרשת ${v.parasha}` : '';
                    if (v.aliyahName) parashaInfo += `, ${v.aliyahName}`;

                    const mikraBlock = showM ? `
                        <div class="tp-row-mikra">
                            ${PvState.showVerseNumbers ? `<span class="tp-verse-num">(${vNum})</span> ` : ''}${mikraText}
                        </div>
                    ` : '';

                    const peshatBlock = showP ? `
                        <div class="tp-row-peshat">
                            <span class="tp-row-peshat-badge"><i class="fa-solid fa-feather-pointed"></i> פשט</span>
                            <div style="flex: 1;">${peshatText || '—'}</div>
                        </div>
                    ` : '';

                    const simpleBlock = showS ? `
                        <div class="tp-row-simple">
                            <span class="tp-row-simple-badge"><i class="fa-solid fa-lightbulb"></i> במילים פשוטות</span>
                            <div style="flex: 1;">${simpleText || '—'}</div>
                        </div>
                    ` : '';

                    card.innerHTML = `
                        <div class="tp-row-header">
                            <div class="tp-row-meta">
                                <i class="fa-solid fa-scroll"></i> ${v.bookHeb} פרק ${cNum} פסוק ${vNum}${parashaInfo}
                            </div>
                            <div class="tp-row-actions">
                                <button type="button" class="tp-chip-btn tp-card-copy-btn" title="העתק פסוק" style="padding: 0.15rem 0.5rem; font-size: 0.78rem; color: var(--accent-gold); border-color: var(--border-gold);">
                                    <i class="fa-solid fa-copy"></i>
                                </button>
                            </div>
                        </div>
                        ${mikraBlock}
                        ${peshatBlock}
                        ${simpleBlock}
                    `;

                    const copyBtnCard = card.querySelector('.tp-card-copy-btn');
                    if (copyBtnCard) {
                        copyBtnCard.addEventListener('click', (e) => {
                            e.stopPropagation();
                            const src = formatVerseSource(v);
                            const layersStr = formatPvLayerCopyText(rawPeshat, false);
                            window.copyPlainText(`${v.originalText} ${src}${layersStr}`, copyBtnCard);
                        });
                    }

                    card.addEventListener('click', (e) => {
                        if (window.VerseMarksEngine) {
                            window.VerseMarksEngine.handleVerseClick(e, v, textContent, vKey, showVerseDetail, card, updatePvMarkCounter);
                        } else {
                            showVerseDetail(v, card);
                        }
                    });

                    rowsContainer.appendChild(card);
                });

                textContent.appendChild(rowsContainer);
            }
        });

        pvLastRenderedVerses = [];
        groups.forEach(g => {
            if (Array.isArray(g.verses)) pvLastRenderedVerses.push(...g.verses);
        });
        if (window.VerseMarksEngine) {
            window.VerseMarksEngine.decorateContainer(textContent, pvLastRenderedVerses, getPvVerseKey, pvVmCounter);
        }
    }

    let pvMitzvotCollapsed = false;
    function renderParashaMitzvotCard(parashaHeb) {
        if (!pvMitzvotCard || typeof window.getMitzvotByParasha !== 'function' || typeof window.renderSeferHaChinuchList !== 'function') {
            if (pvMitzvotCard) pvMitzvotCard.style.display = 'none';
            return;
        }
        if (PvState.scope === 'all' || !parashaHeb) {
            pvMitzvotCard.style.display = 'none';
            return;
        }
        const mitzvot = window.getMitzvotByParasha(parashaHeb);
        if (!mitzvot || mitzvot.length === 0) {
            pvMitzvotCard.style.display = 'none';
            return;
        }
        const asehCount = mitzvot.filter(m => m.type === 'aseh').length;
        const loCount = mitzvot.length - asehCount;
        pvMitzvotCard.style.display = '';
        pvMitzvotCard.classList.toggle('is-collapsed', pvMitzvotCollapsed);
        pvMitzvotCard.innerHTML = `
            <div class="tp-mitzvot-header">
                <div class="tp-mitzvot-title">
                    <i class="fa-solid fa-scale-balanced"></i>
                    <span>ספר החינוך • מצוות בפרשת ${parashaHeb} (${mitzvot.length})</span>
                    <div class="tp-mitzvot-summary-badges">
                        ${asehCount > 0 ? `<span class="tp-mitzvah-badge is-aseh">${asehCount} עשה</span>` : ''}
                        ${loCount > 0 ? `<span class="tp-mitzvah-badge is-lo-taaseh">${loCount} לא תעשה</span>` : ''}
                    </div>
                </div>
                <button type="button" id="pv-mitzvot-toggle-btn" class="tp-chip-btn tp-chapter-summary-toggle" aria-expanded="${!pvMitzvotCollapsed}">
                    <i class="fa-solid fa-chevron-${pvMitzvotCollapsed ? 'down' : 'up'}"></i>
                    <span>${pvMitzvotCollapsed ? 'הצג מצוות' : 'הסתר מצוות'}</span>
                </button>
            </div>
            <div id="pv-mitzvot-items-list" class="tp-mitzvot-items-list"></div>
        `;
        const listEl = pvMitzvotCard.querySelector('#pv-mitzvot-items-list');
        window.renderSeferHaChinuchList(listEl, mitzvot, { withNikud: PvState.withNikud });
        const toggleBtn = pvMitzvotCard.querySelector('#pv-mitzvot-toggle-btn');
        if (toggleBtn) {
            toggleBtn.addEventListener('click', () => {
                pvMitzvotCollapsed = !pvMitzvotCollapsed;
                renderParashaMitzvotCard(parashaHeb);
            });
        }
    }

    // Expose render function
    window.renderParashotView = renderText;

    if (window.VerseMarksEngine) {
        window.VerseMarksEngine.bindToolbar(
            pvMarksToolbar,
            pvVmClearBtn,
            () => pvLastRenderedVerses,
            () => renderText()
        );
    }

    const pvWidthMount = document.getElementById('pv-width-toolbar-mount');
    if (pvWidthMount && window.ReaderWidthEngine) {
        pvWidthMount.innerHTML = window.ReaderWidthEngine.renderToolbarHtml('pv', {
            colLabels: ['טור 1 (מקרא)', 'טור 2 (פשט)', 'טור 3 (פשוט)']
        });
        window.ReaderWidthEngine.bindToolbar(viewSection, pvWidthMount, 'parashot', 3);
    }

    // Initial render
    syncPvControlsUI();
    renderText();
}

// Shared offline Sefer HaChinuch mitzvah list renderer (used in #tanakh-peshat-view and #parashot-view)
window.renderSeferHaChinuchList = function(containerEl, mitzvotList, opts = {}) {
    if (!containerEl) return;
    const withNikud = opts.withNikud !== false;
    const onJumpToChapter = typeof opts.onJumpToChapter === 'function' ? opts.onJumpToChapter : null;
    const esc = s => String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const stripN = s => String(s || '').replace(/[\u0591-\u05C7]/g, '');

    if (!mitzvotList || mitzvotList.length === 0) {
        containerEl.innerHTML = '<div style="padding: 0.75rem 0; font-size: 0.85rem; color: var(--text-muted);">לא נמצאו מצוות תואמות לחיפוש זה.</div>';
        return;
    }

    containerEl.innerHTML = mitzvotList.map(m => {
        const typeCls = m.type === 'aseh' ? 'is-aseh' : 'is-lo-taaseh';
        const typeLabel = m.type === 'aseh' ? 'מצוות עשה' : 'לא תעשה';
        const numHeb = typeof numberToHebrew === 'function' ? numberToHebrew(m.num) : String(m.num);
        const titleTxt = withNikud ? m.title : stripN(m.title);
        const jumpBtn = onJumpToChapter
            ? `<button type="button" class="tp-chip-btn tp-mitzvah-jump-btn" data-m-book="${esc(m.bookHeb)}" data-m-chap="${m.chapter}" style="padding: 0.2rem 0.55rem; font-size: 0.76rem;" title="עבור אל ${esc(m.bookHeb)} פרק ${esc(typeof numberToHebrew === 'function' ? numberToHebrew(m.chapter) : m.chapter)}">
                    <i class="fa-solid fa-arrow-up-right-from-square"></i> לפרק
               </button>`
            : '';

        return `
            <div class="tp-mitzvah-row" data-mitzvah-num="${m.num}">
                <div class="tp-mitzvah-row-header">
                    <div class="tp-mitzvah-row-main">
                        <span class="tp-mitzvah-num">מצווה ${esc(numHeb)} (${m.num})</span>
                        <span class="tp-mitzvah-title-text">${esc(titleTxt)}</span>
                        <span class="tp-mitzvah-badge ${typeCls}">${typeLabel}</span>
                        <span class="tp-mitzvah-ref-pill">${esc(m.sourceRefHeb)} • פרשת ${esc(m.parasha)}</span>
                    </div>
                    <div class="tp-mitzvah-row-actions">
                        ${jumpBtn}
                        <button type="button" class="tp-chip-btn tp-mitzvah-open-page-btn" data-m-page-num="${m.num}" style="padding: 0.2rem 0.55rem; font-size: 0.76rem;" title="פתח מצווה זו בדף ספר החינוך המלא">
                            <i class="fa-solid fa-scale-balanced"></i> בדף המלא
                        </button>
                        <button type="button" class="tp-chip-btn tp-mitzvah-expand-btn" data-expand-num="${m.num}" aria-expanded="false" style="padding: 0.2rem 0.6rem; font-size: 0.76rem;">
                            <i class="fa-solid fa-book-open"></i> <span>קרא בספר החינוך</span>
                        </button>
                    </div>
                </div>
                <div class="tp-mitzvah-row-excerpt">${esc(m.excerpt)}</div>
                <div class="tp-mitzvah-full-content" style="display: none;"></div>
            </div>
        `;
    }).join('');

    containerEl.querySelectorAll('.tp-mitzvah-expand-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const num = parseInt(btn.getAttribute('data-expand-num'), 10);
            const row = btn.closest('.tp-mitzvah-row');
            const bodyEl = row ? row.querySelector('.tp-mitzvah-full-content') : null;
            const mObj = mitzvotList.find(x => x.num === num);
            if (!row || !bodyEl || !mObj) return;

            const isOpen = bodyEl.style.display !== 'none';
            if (isOpen) {
                bodyEl.style.display = 'none';
                btn.setAttribute('aria-expanded', 'false');
                btn.classList.remove('active');
                btn.innerHTML = '<i class="fa-solid fa-book-open"></i> <span>קרא בספר החינוך</span>';
                return;
            }

            btn.setAttribute('aria-expanded', 'true');
            btn.classList.add('active');
            btn.innerHTML = '<i class="fa-solid fa-chevron-up"></i> <span>סגור טקסט</span>';
            bodyEl.style.display = 'block';

            if (!bodyEl.getAttribute('data-loaded')) {
                bodyEl.innerHTML = '<div style="color: var(--text-muted); font-size: 0.85rem;">טוען את לשון ספר החינוך והביאור הפשוט...</div>';
                const pOrig = window.loadMitzvahFullText(mObj);
                const pSimple = typeof window.loadMitzvahSimpleText === 'function'
                    ? window.loadMitzvahSimpleText(mObj).catch(() => [])
                    : Promise.resolve([]);

                Promise.all([pOrig, pSimple]).then(([origParas, simpleParas]) => {
                    if (!origParas || origParas.length === 0) {
                        bodyEl.innerHTML = '<div style="color: var(--text-muted);">לא נמצא טקסט זמין למצווה זו.</div>';
                        return;
                    }
                    bodyEl.setAttribute('data-loaded', 'true');
                    bodyEl.innerHTML = origParas.map((p, idx) => {
                        const simpleTxt = Array.isArray(simpleParas) && simpleParas[idx] ? simpleParas[idx] : '';
                        const simpleBox = simpleTxt
                            ? `<div class="tp-mitzvah-inline-simple"><span class="tp-mitzvah-inline-simple-tag"><i class="fa-solid fa-lightbulb"></i> ביאור פשוט:</span>${esc(simpleTxt)}</div>`
                            : '';
                        return `<div class="tp-mitzvah-para-pair"><p class="tp-mitzvah-inline-orig">${esc(withNikud ? p : stripN(p))}</p>${simpleBox}</div>`;
                    }).join('');
                }).catch(() => {
                    bodyEl.innerHTML = '<div style="color: #c0392b;">שגיאה בטעינת קובץ ספר החינוך המקומי.</div>';
                });
            }
        });
    });

    containerEl.querySelectorAll('.tp-mitzvah-open-page-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const num = parseInt(btn.getAttribute('data-m-page-num'), 10);
            if (typeof window.openMitzvahInSeferHaChinuch === 'function') {
                window.openMitzvahInSeferHaChinuch(num);
            }
        });
    });

    if (onJumpToChapter) {
        containerEl.querySelectorAll('.tp-mitzvah-jump-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const targetBook = btn.getAttribute('data-m-book');
                const targetChap = parseInt(btn.getAttribute('data-m-chap'), 10);
                onJumpToChapter(targetBook, targetChap);
            });
        });
    }
};

// --- VIEW: TANAKH PESHAT (פשט תנ"ך) ---
function initTanakhPeshatView() {
    const viewSection = document.getElementById('tanakh-peshat-view');
    const bookSelect = document.getElementById('tp-book-select');
    const chapterSelect = document.getElementById('tp-chapter-select');
    const prevChapterBtn = document.getElementById('tp-prev-chapter-btn');
    const nextChapterBtn = document.getElementById('tp-next-chapter-btn');
    const markReadBtn = document.getElementById('tp-mark-read-btn');
    const chapterPillsBox = document.getElementById('tp-chapter-pills-box');
    const searchInput = document.getElementById('tp-search-input');
    const searchClearBtn = document.getElementById('tp-search-clear-btn');
    const layoutAlignedBtn = document.getElementById('tp-layout-aligned');
    const layoutContinuousBtn = document.getElementById('tp-layout-continuous');
    const layoutContinuous3Btn = document.getElementById('tp-layout-continuous3');
    const layoutSplitBtn = document.getElementById('tp-layout-split');
    const layoutRowsBtn = document.getElementById('tp-layout-rows');
    const toggleMikraBtn = document.getElementById('tp-toggle-mikra');
    const togglePeshatBtn = document.getElementById('tp-toggle-peshat');
    const toggleSimpleBtn = document.getElementById('tp-toggle-simple');
    const toggleChazalBtn = document.getElementById('tp-toggle-chazal');
    const nikudWithBtn = document.getElementById('tp-nikud-with');
    const nikudWithoutBtn = document.getElementById('tp-nikud-without');
    const boldBtn = document.getElementById('tp-bold-btn');
    const fontStyleBtn = document.getElementById('tp-font-style-btn');
    const fontStyleText = document.getElementById('tp-font-style-text');
    const justifyBtn = document.getElementById('tp-justify-btn');
    const densityCompactBtn = document.getElementById('tp-density-compact');
    const densityNormalBtn = document.getElementById('tp-density-normal');
    const densityRelaxedBtn = document.getElementById('tp-density-relaxed');
    const focusBtn = document.getElementById('tp-focus-btn');
    const focusText = document.getElementById('tp-focus-text');
    const tagsBrowserBtn = document.getElementById('tp-tags-browser-btn');
    const tagsActiveCountBadge = document.getElementById('tp-tags-active-count');
    const chapterTagsBar = document.getElementById('tp-chapter-tags-bar');
    const tagsBrowserPanel = document.getElementById('tp-tags-browser-panel');
    const chapterSummaryCard = document.getElementById('tp-chapter-summary-card');
    const mitzvotCard = document.getElementById('tp-mitzvot-card');
    const mitzvotBrowserBtn = document.getElementById('tp-mitzvot-browser-btn');
    const mitzvotBrowserPanel = document.getElementById('tp-mitzvot-browser-panel');
    const startedBooksBtn = document.getElementById('tp-started-books-btn');
    const startedBooksCount = document.getElementById('tp-started-books-count');
    const startedBooksPopover = document.getElementById('tp-started-books-popover');
    const showVerseNumbersCheck = document.getElementById('tp-show-verse-numbers');
    const fontIncBtn = document.getElementById('tp-font-inc');
    const fontDecBtn = document.getElementById('tp-font-dec');
    const fontSizeVal = document.getElementById('tp-font-size-val');
    const widthToggleBtn = document.getElementById('tp-width-toggle-btn');
    const widthToggleText = document.getElementById('tp-width-toggle-text');
    const copyBtn = document.getElementById('tp-copy-btn');
    const statsRibbon = document.getElementById('tp-stats-ribbon');
    const timelinePanel = document.getElementById('tp-timeline-panel');
    const textContent = document.getElementById('tp-text-content');
    const detailPanel = document.getElementById('tp-verse-detail-panel');
    const detailTitle = document.getElementById('tp-verse-detail-title');
    const detailMikra = document.getElementById('tp-verse-detail-mikra');
    const detailPeshat = document.getElementById('tp-verse-detail-peshat');
    const detailMeta = document.getElementById('tp-verse-detail-meta');
    const detailCopyBtn = document.getElementById('tp-verse-detail-copy');
    const detailAnalyzeBtn = document.getElementById('tp-verse-detail-analyze');
    const tpMarksToolbar = document.getElementById('tp-marks-toolbar');
    const tpVmCounter = document.getElementById('tp-vm-counter');
    const tpVmClearBtn = document.getElementById('tp-vm-clear');
    let tpLastRenderedVerses = [];

    if (!bookSelect || !chapterSelect || !textContent) return;

    const DISPLAY_PREFS_KEY = 'tanakh_peshat_display_prefs';
    const TpState = {
        book: 'בראשית',
        chapter: 1, // number (1, 2, ...) or 'all'
        layout: 'aligned', // 'aligned' | 'continuous' | 'continuous3' | 'split' | 'rows'
        showMikra: true,
        showPeshat: true,
        showSimple: true,
        withNikud: true,
        showVerseNumbers: true,
        fontSize: 22,
        isBold: false,
        fontStyle: 'serif', // 'serif' | 'clean'
        justified: false,
        density: 'normal', // 'compact' | 'normal' | 'relaxed'
        focusMode: false,
        timelineCollapsed: false,
        summaryCollapsed: false,
        mitzvotCollapsed: false,
        mitzvotBrowserOpen: false,
        mitzvotSearch: '',
        mitzvotTypeFilter: 'all',
        mitzvotBookFilter: 'all',
        searchQuery: '',
        selectedVerse: null,
        selectedTags: [],
        tagsScope: 'all', // 'book' | 'all'
        tagsBrowserOpen: false,
        addingCustomTag: false
    };

    function loadDisplayPrefs() {
        try {
            const raw = localStorage.getItem(DISPLAY_PREFS_KEY);
            if (!raw) return;
            const saved = JSON.parse(raw);
            if (saved && typeof saved === 'object') {
                if (saved.layout === 'split3') saved.layout = 'aligned';
                if (['aligned', 'continuous', 'continuous3', 'split', 'rows'].includes(saved.layout)) TpState.layout = saved.layout;
                if (typeof saved.showMikra === 'boolean') TpState.showMikra = saved.showMikra;
                if (typeof saved.showPeshat === 'boolean') TpState.showPeshat = saved.showPeshat;
                if (typeof saved.showSimple === 'boolean') TpState.showSimple = saved.showSimple;
                if (typeof saved.withNikud === 'boolean') TpState.withNikud = saved.withNikud;
                if (typeof saved.showVerseNumbers === 'boolean') TpState.showVerseNumbers = saved.showVerseNumbers;
                if (typeof saved.fontSize === 'number' && saved.fontSize >= 14 && saved.fontSize <= 38) TpState.fontSize = saved.fontSize;
                if (typeof saved.isBold === 'boolean') TpState.isBold = saved.isBold;
                if (['serif', 'clean'].includes(saved.fontStyle)) TpState.fontStyle = saved.fontStyle;
                if (typeof saved.justified === 'boolean') TpState.justified = saved.justified;
                if (['compact', 'normal', 'relaxed'].includes(saved.density)) TpState.density = saved.density;
                if (typeof saved.timelineCollapsed === 'boolean') TpState.timelineCollapsed = saved.timelineCollapsed;
                if (typeof saved.summaryCollapsed === 'boolean') TpState.summaryCollapsed = saved.summaryCollapsed;
                if (typeof saved.mitzvotCollapsed === 'boolean') TpState.mitzvotCollapsed = saved.mitzvotCollapsed;
            }
        } catch (e) {}
    }

    function saveDisplayPrefs() {
        try {
            localStorage.setItem(DISPLAY_PREFS_KEY, JSON.stringify({
                layout: TpState.layout,
                showMikra: TpState.showMikra,
                showPeshat: TpState.showPeshat,
                showSimple: TpState.showSimple,
                withNikud: TpState.withNikud,
                showVerseNumbers: TpState.showVerseNumbers,
                fontSize: TpState.fontSize,
                isBold: TpState.isBold,
                fontStyle: TpState.fontStyle,
                justified: TpState.justified,
                density: TpState.density,
                timelineCollapsed: TpState.timelineCollapsed,
                summaryCollapsed: TpState.summaryCollapsed,
                mitzvotCollapsed: TpState.mitzvotCollapsed
            }));
        } catch (e) {}
    }

    loadDisplayPrefs();

    // --- Chapter Read Tracking & Book History (localStorage) ---
    const STORAGE_KEY = 'tanakh_peshat_read_chapters';
    const LAST_POS_KEY = 'tanakh_peshat_last_position';
    const BOOK_HISTORY_KEY = 'tanakh_peshat_book_history';
    let startedBooksPopoverOpen = false;

    function loadBookHistory() {
        try {
            const raw = localStorage.getItem(BOOK_HISTORY_KEY);
            const parsed = raw ? JSON.parse(raw) : {};
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch (e) {
            return {};
        }
    }

    function saveBookHistory(mapObj) {
        try {
            localStorage.setItem(BOOK_HISTORY_KEY, JSON.stringify(mapObj || {}));
        } catch (e) {}
    }

    function recordBookVisit(book, chapter, skipUiRefresh) {
        if (!book) return;
        const chVal = chapter === 'all' ? 'all' : (parseInt(chapter, 10) || 1);
        const now = Date.now();
        try {
            localStorage.setItem(LAST_POS_KEY, JSON.stringify({
                book,
                chapter: chVal,
                updatedAt: now
            }));
        } catch (e) {}

        const hist = loadBookHistory();
        hist[book] = {
            lastChapter: chVal,
            visitedAt: now
        };
        saveBookHistory(hist);

        if (!skipUiRefresh && typeof renderStartedBooksUI === 'function') {
            renderStartedBooksUI();
        }
        if (!skipUiRefresh && typeof refreshTanakhBookSelectStatus === 'function') {
            refreshTanakhBookSelectStatus();
        }
    }

    function removeBookFromHistory(book) {
        const hist = loadBookHistory();
        if (hist[book]) {
            delete hist[book];
            saveBookHistory(hist);
        }
    }

    function getReadChaptersMap() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            return raw ? JSON.parse(raw) : {};
        } catch (e) {
            return {};
        }
    }

    function isChapterRead(book, chapter) {
        if (chapter === 'all' || !chapter) return false;
        const map = getReadChaptersMap();
        return !!map[`${book}_${chapter}`];
    }

    function setChapterReadStatus(book, chapter, isRead) {
        if (chapter === 'all' || !chapter) return;
        const map = getReadChaptersMap();
        const key = `${book}_${chapter}`;
        if (isRead) {
            map[key] = true;
        } else {
            delete map[key];
        }
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
        } catch (e) {}
        if (isRead) {
            recordBookVisit(book, chapter, true);
        }
    }

    function toggleChapterReadStatus(book, chapter) {
        if (chapter === 'all' || !chapter) return false;
        const nextState = !isChapterRead(book, chapter);
        setChapterReadStatus(book, chapter, nextState);
        if (typeof refreshTanakhBookSelectStatus === 'function') refreshTanakhBookSelectStatus();
        return nextState;
    }

    function getBookReadStats(book) {
        const maxChap = getMaxChapter(book);
        const map = getReadChaptersMap();
        let readCount = 0;
        for (let c = 1; c <= maxChap; c++) {
            if (map[`${book}_${c}`]) readCount++;
        }
        return {
            readCount,
            totalChapters: maxChap,
            percent: maxChap > 0 ? Math.round((readCount / maxChap) * 100) : 0
        };
    }

    function updateMarkReadBtn() {
        if (!markReadBtn) return;
        if (TpState.chapter === 'all') {
            markReadBtn.style.opacity = '0.5';
            markReadBtn.style.pointerEvents = 'none';
            markReadBtn.className = 'tp-read-toggle-btn unread';
            markReadBtn.innerHTML = '<i class="fa-regular fa-circle-check"></i> <span>קראתי את הפרק</span>';
            markReadBtn.title = 'בחר פרק ספציפי לסימון קריאה';
            return;
        }
        markReadBtn.style.opacity = '1';
        markReadBtn.style.pointerEvents = 'auto';
        const read = isChapterRead(TpState.book, TpState.chapter);
        if (read) {
            markReadBtn.className = 'tp-read-toggle-btn read';
            markReadBtn.innerHTML = '<i class="fa-solid fa-circle-check"></i> <span>קראתי! פרק זה הושלם</span>';
            markReadBtn.title = 'לחץ כדי לבטל את סימון הקריאה לפרק זה';
        } else {
            markReadBtn.className = 'tp-read-toggle-btn unread';
            markReadBtn.innerHTML = '<i class="fa-regular fa-circle-check"></i> <span>קראתי את הפרק</span>';
            markReadBtn.title = 'לחץ לסימון שלמדת/קראת פרק זה';
        }
    }

    function tpEscapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    let _tpChapterSnippetCache = null;
    function getChapterOpeningSnippet(bookHeb, chap) {
        if (!_tpChapterSnippetCache && Array.isArray(State.tanakhVerses) && State.tanakhVerses.length > 0) {
            _tpChapterSnippetCache = {};
            for (let i = 0; i < State.tanakhVerses.length; i++) {
                const v = State.tanakhVerses[i];
                const key = `${v.bookHeb}|${v.chapter}`;
                if (!_tpChapterSnippetCache[key] && v.verse === 1) {
                    const raw = String(v.noNikud || v.nikud || '').trim();
                    const words = raw.split(/\s+/).slice(0, 8);
                    _tpChapterSnippetCache[key] = words.join(' ') + (raw.split(/\s+/).length > 8 ? '…' : '');
                }
            }
        }
        return (_tpChapterSnippetCache && _tpChapterSnippetCache[`${bookHeb}|${chap}`]) || '';
    }

    function chapterMatchesSelectedTags(bookHeb, chap, selectedTags) {
        if (!Array.isArray(selectedTags) || selectedTags.length === 0) return true;
        if (typeof window.getChapterAllTags !== 'function') return true;
        const info = window.getChapterAllTags(bookHeb, chap);
        return selectedTags.every(tag => info.all.includes(tag));
    }

    function updateTagsBrowserBtn() {
        if (!tagsBrowserBtn) return;
        const activeCount = Array.isArray(TpState.selectedTags) ? TpState.selectedTags.length : 0;
        const isActive = Boolean(TpState.tagsBrowserOpen || activeCount > 0);
        tagsBrowserBtn.classList.toggle('active', isActive);
        tagsBrowserBtn.setAttribute('aria-pressed', TpState.tagsBrowserOpen ? 'true' : 'false');
        if (tagsActiveCountBadge) {
            if (activeCount > 0) {
                tagsActiveCountBadge.textContent = String(activeCount);
                tagsActiveCountBadge.style.display = 'inline-flex';
            } else {
                tagsActiveCountBadge.style.display = 'none';
            }
        }
    }

    function activateTagFilterFromPill(tagText) {
        const clean = String(tagText || '').trim();
        if (!clean) return;
        const idx = TpState.selectedTags.indexOf(clean);
        if (idx === -1) {
            TpState.selectedTags.push(clean);
            TpState.tagsBrowserOpen = true;
        } else if (!TpState.tagsBrowserOpen) {
            TpState.tagsBrowserOpen = true;
        } else {
            TpState.selectedTags.splice(idx, 1);
        }
        updateTagsBrowserBtn();
        if (tagsBrowserPanel) {
            tagsBrowserPanel.style.display = TpState.tagsBrowserOpen ? 'block' : 'none';
        }
        renderChapterPills();
        renderChapterTagsBar();
        if (TpState.tagsBrowserOpen) renderTagsBrowserPanel();
    }

    function renderChapterTagsBar() {
        if (!chapterTagsBar) return;
        if (typeof window.getChapterAllTags !== 'function') {
            chapterTagsBar.style.display = 'none';
            return;
        }
        chapterTagsBar.style.display = 'flex';

        if (TpState.chapter === 'all') {
            const maxChap = getMaxChapter(TpState.book);
            const gCounts = {};
            const tCounts = {};
            for (let c = 1; c <= maxChap; c++) {
                const info = window.getChapterAllTags(TpState.book, c);
                info.genres.forEach(g => { gCounts[g] = (gCounts[g] || 0) + 1; });
                info.topics.forEach(t => { tCounts[t] = (tCounts[t] || 0) + 1; });
            }
            const topGenres = Object.entries(gCounts).sort((a, b) => b[1] - a[1]).slice(0, 4).map(x => x[0]);
            const topTopics = Object.entries(tCounts).sort((a, b) => b[1] - a[1]).slice(0, 5).map(x => x[0]);

            let html = `<span class="tp-chapter-tags-label"><i class="fa-solid fa-tags" style="color: var(--accent-gold);"></i> תגיות מרכזיות בספר ${tpEscapeHtml(TpState.book)}:</span><div class="tp-chapter-tags-list">`;
            topGenres.forEach(tag => {
                const sel = TpState.selectedTags.includes(tag) ? ' is-selected' : '';
                html += `<button type="button" class="tp-tag-pill is-genre${sel}" data-tp-tag="${tpEscapeHtml(tag)}" title="סוגה — לחץ לסינון ודפדוף לפי תגית זו">${tpEscapeHtml(tag)}</button>`;
            });
            topTopics.forEach(tag => {
                const sel = TpState.selectedTags.includes(tag) ? ' is-selected' : '';
                html += `<button type="button" class="tp-tag-pill is-topic${sel}" data-tp-tag="${tpEscapeHtml(tag)}" title="נושא — לחץ לסינון ודפדוף לפי תגית זו">${tpEscapeHtml(tag)}</button>`;
            });
            html += `<span style="font-size: 0.78rem; color: var(--text-muted); margin-right: 0.25rem;">(בחר פרק ספציפי להוספת תגית אישית)</span></div>`;
            chapterTagsBar.innerHTML = html;
        } else {
            const chapNum = Number(TpState.chapter);
            const info = window.getChapterAllTags(TpState.book, chapNum);
            const cHeb = numberToHebrew(chapNum);

            let html = `<span class="tp-chapter-tags-label"><i class="fa-solid fa-tags" style="color: var(--accent-gold);"></i> תגיות פרק ${cHeb}:</span><div class="tp-chapter-tags-list">`;

            info.genres.forEach(tag => {
                const sel = TpState.selectedTags.includes(tag) ? ' is-selected' : '';
                html += `<button type="button" class="tp-tag-pill is-genre${sel}" data-tp-tag="${tpEscapeHtml(tag)}" title="סוגה — לחץ למציאת פרקים נוספים בתגית זו">${tpEscapeHtml(tag)}</button>`;
            });

            info.topics.forEach(tag => {
                const sel = TpState.selectedTags.includes(tag) ? ' is-selected' : '';
                html += `<button type="button" class="tp-tag-pill is-topic${sel}" data-tp-tag="${tpEscapeHtml(tag)}" title="נושא — לחץ למציאת פרקים נוספים בתגית זו">${tpEscapeHtml(tag)}</button>`;
            });

            info.custom.forEach(tag => {
                const sel = TpState.selectedTags.includes(tag) ? ' is-selected' : '';
                html += `<span class="tp-tag-pill is-custom${sel}" data-tp-tag="${tpEscapeHtml(tag)}" role="button" tabindex="0" title="תגית אישית — לחץ לסינון">
                    <span>${tpEscapeHtml(tag)}</span>
                    <button type="button" class="tp-tag-remove-btn" data-tp-remove-tag="${tpEscapeHtml(tag)}" title="הסר תגית אישית" aria-label="הסר תגית">×</button>
                </span>`;
            });

            if (TpState.addingCustomTag) {
                html += `
                    <form id="tp-tag-inline-form" class="tp-tag-inline-form">
                        <input type="text" id="tp-tag-inline-input" class="tp-tag-inline-input" placeholder="שם תגית אישית..." maxlength="36" autocomplete="off">
                        <button type="submit" class="tp-chip-btn active" style="padding: 0.25rem 0.65rem; font-size: 0.78rem;">הוסף</button>
                        <button type="button" id="tp-tag-inline-cancel" class="tp-chip-btn" style="padding: 0.25rem 0.55rem; font-size: 0.78rem;">ביטול</button>
                    </form>
                `;
            } else {
                html += `<button type="button" id="tp-tag-add-btn" class="tp-tag-add-btn" title="הוסף תגית אישית לפרק זה (נשמרת בדפדפן)"><i class="fa-solid fa-plus"></i> תגית אישית</button>`;
            }

            html += `</div>`;
            chapterTagsBar.innerHTML = html;

            const addBtn = chapterTagsBar.querySelector('#tp-tag-add-btn');
            if (addBtn) {
                addBtn.addEventListener('click', () => {
                    TpState.addingCustomTag = true;
                    renderChapterTagsBar();
                    const inp = document.getElementById('tp-tag-inline-input');
                    if (inp) inp.focus();
                });
            }

            const inlineForm = chapterTagsBar.querySelector('#tp-tag-inline-form');
            if (inlineForm) {
                inlineForm.addEventListener('submit', (e) => {
                    e.preventDefault();
                    const inp = document.getElementById('tp-tag-inline-input');
                    const val = inp ? inp.value.trim() : '';
                    if (val && typeof window.addChapterCustomTag === 'function') {
                        window.addChapterCustomTag(TpState.book, chapNum, val);
                    }
                    TpState.addingCustomTag = false;
                    renderChapterTagsBar();
                    renderChapterPills();
                    if (TpState.tagsBrowserOpen) renderTagsBrowserPanel();
                });
            }

            const cancelBtn = chapterTagsBar.querySelector('#tp-tag-inline-cancel');
            if (cancelBtn) {
                cancelBtn.addEventListener('click', () => {
                    TpState.addingCustomTag = false;
                    renderChapterTagsBar();
                });
            }

            chapterTagsBar.querySelectorAll('.tp-tag-remove-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const tagToRemove = btn.getAttribute('data-tp-remove-tag');
                    if (tagToRemove && typeof window.removeChapterCustomTag === 'function') {
                        window.removeChapterCustomTag(TpState.book, chapNum, tagToRemove);
                        const selIdx = TpState.selectedTags.indexOf(tagToRemove);
                        if (selIdx !== -1 && typeof window.getAllUsedCustomTags === 'function' && !window.getAllUsedCustomTags().includes(tagToRemove)) {
                            TpState.selectedTags.splice(selIdx, 1);
                            updateTagsBrowserBtn();
                        }
                        renderChapterTagsBar();
                        renderChapterPills();
                        if (TpState.tagsBrowserOpen) renderTagsBrowserPanel();
                    }
                });
            });
        }

        chapterTagsBar.querySelectorAll('[data-tp-tag]').forEach(el => {
            el.addEventListener('click', (e) => {
                if (e.target.closest('.tp-tag-remove-btn')) return;
                activateTagFilterFromPill(el.getAttribute('data-tp-tag'));
            });
        });
    }

    function getScopedBookChaptersList() {
        const list = [];
        if (TpState.tagsScope === 'book') {
            const maxChap = getMaxChapter(TpState.book);
            for (let c = 1; c <= maxChap; c++) {
                list.push({ bookHeb: TpState.book, chapter: c });
            }
            return list;
        }
        bookGroups.forEach(grp => {
            grp.books.forEach(b => {
                const maxC = b.chapters || getMaxChapter(b.heb);
                for (let c = 1; c <= maxC; c++) {
                    list.push({ bookHeb: b.heb, chapter: c });
                }
            });
        });
        return list;
    }

    function renderTagsBrowserPanel() {
        if (!tagsBrowserPanel) return;
        tagsBrowserPanel.style.display = TpState.tagsBrowserOpen ? 'block' : 'none';
        if (!TpState.tagsBrowserOpen || typeof window.TanakhTagDefinitions === 'undefined') return;

        const scopedChapters = getScopedBookChaptersList();
        const tagCounts = {};
        scopedChapters.forEach(item => {
            const info = window.getChapterAllTags(item.bookHeb, item.chapter);
            info.all.forEach(t => {
                tagCounts[t] = (tagCounts[t] || 0) + 1;
            });
        });

        const genres = window.TanakhTagDefinitions.genres || [];
        const topics = window.TanakhTagDefinitions.topics || [];
        const customTags = typeof window.getAllUsedCustomTags === 'function' ? window.getAllUsedCustomTags() : [];

        const renderTagGroup = (title, tagsList, kindClass) => {
            if (!tagsList || tagsList.length === 0) return '';
            const pills = tagsList.map(tag => {
                const sel = TpState.selectedTags.includes(tag);
                const cnt = tagCounts[tag] || 0;
                return `<button type="button" class="tp-tag-pill ${kindClass}${sel ? ' is-selected' : ''}" data-browser-tag="${tpEscapeHtml(tag)}">
                    <span>${tpEscapeHtml(tag)}</span>
                    <span class="tp-tag-count-mini">(${cnt})</span>
                </button>`;
            }).join('');
            return `<div class="tp-tags-group"><div class="tp-tags-group-title">${title}</div><div class="tp-tags-cloud">${pills}</div></div>`;
        };

        const matchingChapters = TpState.selectedTags.length > 0
            ? scopedChapters.filter(item => chapterMatchesSelectedTags(item.bookHeb, item.chapter, TpState.selectedTags))
            : [];

        let resultsHtml = '';
        if (TpState.selectedTags.length === 0) {
            resultsHtml = `
                <div class="tp-tag-results-header">
                    <span><i class="fa-regular fa-hand-pointer" style="color: var(--accent-gold); margin-left: 0.3rem;"></i> בחר תגית אחת או יותר כדי לסנן פרקים (שילוב תגיות מסנן לפי חיתוך מדויק של כל התגיות שנבחרו)</span>
                </div>
            `;
        } else {
            const maxDisplay = 120;
            const shown = matchingChapters.slice(0, maxDisplay);
            const scopeName = TpState.tagsScope === 'book' ? `בספר ${TpState.book}` : 'בכל התנ״ך';
            resultsHtml = `
                <div class="tp-tag-results-header">
                    <span>נמצאו ${matchingChapters.length} פרקים ${tpEscapeHtml(scopeName)} התואמים ל-${TpState.selectedTags.length} תגיות${matchingChapters.length > maxDisplay ? ` (מוצגים ${maxDisplay} הראשונים)` : ''}:</span>
                </div>
            `;
            if (matchingChapters.length === 0) {
                resultsHtml += `<div style="padding: 0.75rem 0; font-size: 0.85rem; color: var(--text-muted);">לא נמצאו פרקים המשלבים את כל התגיות שנבחרו יחד בטווח זה. נסה להסיר תגית או לעבור ל"כל התנ״ך".</div>`;
            } else {
                resultsHtml += `<div class="tp-tag-results-list">`;
                shown.forEach(item => {
                    const info = window.getChapterAllTags(item.bookHeb, item.chapter);
                    const cHeb = numberToHebrew(item.chapter);
                    const isCurr = (item.bookHeb === TpState.book && Number(TpState.chapter) === item.chapter);
                    const sumText = (typeof window.getChapterSummary === 'function' ? window.getChapterSummary(item.bookHeb, item.chapter) : '');
                    const snippet = sumText || getChapterOpeningSnippet(item.bookHeb, item.chapter);
                    const previewTags = info.all.slice(0, 4).map(t => `<span class="tp-tag-result-mini">${tpEscapeHtml(t)}</span>`).join('');
                    resultsHtml += `
                        <button type="button" class="tp-tag-result-card${isCurr ? ' is-current' : ''}" data-jump-book="${tpEscapeHtml(item.bookHeb)}" data-jump-chap="${item.chapter}">
                            <div class="tp-tag-result-head">
                                <span>${tpEscapeHtml(item.bookHeb)} פרק ${cHeb}</span>
                                <i class="fa-solid fa-arrow-left" style="font-size: 0.75rem; color: var(--accent-gold);"></i>
                            </div>
                            ${snippet ? `<div class="tp-tag-result-snippet">${tpEscapeHtml(snippet)}</div>` : ''}
                            <div class="tp-tag-result-tags">${previewTags}</div>
                        </button>
                    `;
                });
                resultsHtml += `</div>`;
            }
        }

        tagsBrowserPanel.innerHTML = `
            <div class="tp-tags-browser-header">
                <div class="tp-tags-browser-title">
                    <i class="fa-solid fa-tags" style="color: var(--accent-gold);"></i>
                    <span>דפדוף וסינון פרקים לפי תגיות</span>
                </div>
                <div class="tp-tags-browser-controls">
                    <div class="tp-tags-scope-toggle" role="group" aria-label="טווח סינון תגיות">
                        <button type="button" class="tp-tags-scope-btn${TpState.tagsScope === 'all' ? ' active' : ''}" data-tags-scope="all">כל התנ״ך</button>
                        <button type="button" class="tp-tags-scope-btn${TpState.tagsScope === 'book' ? ' active' : ''}" data-tags-scope="book">הספר הנוכחי (${tpEscapeHtml(TpState.book)})</button>
                    </div>
                    ${TpState.selectedTags.length > 0 ? `<button type="button" id="tp-tags-clear-all-btn" class="tp-chip-btn" style="padding: 0.25rem 0.65rem; font-size: 0.8rem;"><i class="fa-solid fa-eraser"></i> נקה סינון (${TpState.selectedTags.length})</button>` : ''}
                    <button type="button" id="tp-tags-close-btn" class="tp-chip-btn" style="padding: 0.25rem 0.65rem; font-size: 0.8rem;"><i class="fa-solid fa-xmark"></i> סגור</button>
                </div>
            </div>
            ${renderTagGroup('סוגה ואופי הפרק', genres, 'is-genre')}
            ${renderTagGroup('נושא מרכזי', topics, 'is-topic')}
            ${renderTagGroup('תגיות אישיות', customTags, 'is-custom')}
            ${resultsHtml}
        `;

        tagsBrowserPanel.querySelectorAll('[data-tags-scope]').forEach(btn => {
            btn.addEventListener('click', () => {
                const nextScope = btn.getAttribute('data-tags-scope');
                if (nextScope === 'all' || nextScope === 'book') {
                    TpState.tagsScope = nextScope;
                    renderTagsBrowserPanel();
                }
            });
        });

        const clearAllBtn = tagsBrowserPanel.querySelector('#tp-tags-clear-all-btn');
        if (clearAllBtn) {
            clearAllBtn.addEventListener('click', () => {
                TpState.selectedTags = [];
                updateTagsBrowserBtn();
                renderChapterPills();
                renderChapterTagsBar();
                renderTagsBrowserPanel();
            });
        }

        const closeBtn = tagsBrowserPanel.querySelector('#tp-tags-close-btn');
        if (closeBtn) {
            closeBtn.addEventListener('click', () => {
                TpState.tagsBrowserOpen = false;
                updateTagsBrowserBtn();
                tagsBrowserPanel.style.display = 'none';
            });
        }

        tagsBrowserPanel.querySelectorAll('[data-browser-tag]').forEach(btn => {
            btn.addEventListener('click', () => {
                const tag = btn.getAttribute('data-browser-tag');
                const idx = TpState.selectedTags.indexOf(tag);
                if (idx === -1) TpState.selectedTags.push(tag);
                else TpState.selectedTags.splice(idx, 1);
                updateTagsBrowserBtn();
                renderChapterPills();
                renderChapterTagsBar();
                renderTagsBrowserPanel();
            });
        });

        tagsBrowserPanel.querySelectorAll('[data-jump-book]').forEach(card => {
            card.addEventListener('click', () => {
                const targetBook = card.getAttribute('data-jump-book');
                const targetChap = parseInt(card.getAttribute('data-jump-chap'), 10);
                if (!targetBook || isNaN(targetChap)) return;
                TpState.book = targetBook;
                if (bookSelect) bookSelect.value = targetBook;
                updateChapterSelect();
                TpState.chapter = targetChap;
                if (chapterSelect) chapterSelect.value = String(targetChap);
                TpState.addingCustomTag = false;
                recordBookVisit(targetBook, targetChap, true);
                renderView();
                if (chapterTagsBar) {
                    chapterTagsBar.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
            });
        });
    }

    function renderChapterPills() {
        if (!chapterPillsBox) return;
        const maxChap = getMaxChapter(TpState.book);
        const stats = getBookReadStats(TpState.book);

        let pillsHtml = `
            <div class="tp-chapter-pills-header">
                <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                    <i class="fa-solid fa-bookmark" style="color: #27ae60;"></i>
                    <strong style="color: var(--text-primary);">התקדמות קריאה לספר ${TpState.book}:</strong>
                    <span style="background: rgba(39, 174, 96, 0.15); color: #27ae60; border: 1px solid #27ae60; padding: 0.15rem 0.6rem; border-radius: 12px; font-weight: bold; font-size: 0.8rem;">
                        הושלמו ${stats.readCount} מתוך ${stats.totalChapters} פרקים (${stats.percent}%)
                    </span>
                </div>
                <div style="display: flex; align-items: center; gap: 0.65rem;">
                    <div class="tp-progress-bar-wrap" title="${stats.percent}% הושלמו">
                        <div class="tp-progress-bar-fill" style="width: ${stats.percent}%;"></div>
                    </div>
                    <button type="button" class="tp-pill-mark-all-btn" title="סמן את כל פרקי הספר כנקראו / אפס" style="background: transparent; border: 1px dashed rgba(39, 174, 96, 0.5); color: #2ecc71; border-radius: 6px; padding: 0.2rem 0.55rem; font-size: 0.75rem; cursor: pointer; transition: all 0.2s ease;">
                        <i class="fa-solid fa-check-double"></i> ${stats.readCount === stats.totalChapters ? 'אפס הכל' : 'סמן הכל כהושלם'}
                    </button>
                </div>
            </div>
        `;

        let filteredMatchedCount = 0;
        const hasTagFilter = Array.isArray(TpState.selectedTags) && TpState.selectedTags.length > 0;
        let pillsItemsHtml = '';

        for (let c = 1; c <= maxChap; c++) {
            const read = isChapterRead(TpState.book, c);
            const active = (TpState.chapter === c);
            const cHeb = numberToHebrew(c);
            const classes = ['tp-ch-pill'];
            if (read) classes.push('completed');
            if (active) classes.push('active');
            if (hasTagFilter) {
                const matched = chapterMatchesSelectedTags(TpState.book, c, TpState.selectedTags);
                if (matched) {
                    classes.push('tag-matched');
                    filteredMatchedCount++;
                } else {
                    classes.push('tag-dimmed');
                }
            }

            pillsItemsHtml += `
                <button type="button" class="${classes.join(' ')}" data-chapter="${c}" title="פרק ${cHeb}${read ? ' - הושלם ✓' : ' - טרם הושלם'}">
                    <span>${cHeb}</span>
                    ${read ? '<i class="fa-solid fa-check" style="font-size: 0.72rem; margin-right: 0.2rem;"></i>' : ''}
                </button>
            `;
        }

        if (hasTagFilter) {
            const tagsSummary = TpState.selectedTags.map(t => `<span class="tp-tag-result-mini">${tpEscapeHtml(t)}</span>`).join(' ');
            pillsHtml += `
                <div class="tp-pill-filter-banner">
                    <div>
                        <i class="fa-solid fa-filter" style="color: var(--accent-gold); margin-left: 0.3rem;"></i>
                        <span>מסונן לפי תגיות (${filteredMatchedCount} מתוך ${maxChap} פרקים בספר):</span>
                        ${tagsSummary}
                    </div>
                    <button type="button" id="tp-clear-tags-banner-btn" class="tp-chip-btn" style="padding: 0.2rem 0.55rem; font-size: 0.78rem;">
                        <i class="fa-solid fa-xmark"></i> נקה סינון
                    </button>
                </div>
            `;
        }

        pillsHtml += `<div class="tp-chapter-pills-list">${pillsItemsHtml}</div>`;
        chapterPillsBox.innerHTML = pillsHtml;

        const clearBannerBtn = chapterPillsBox.querySelector('#tp-clear-tags-banner-btn');
        if (clearBannerBtn) {
            clearBannerBtn.addEventListener('click', () => {
                TpState.selectedTags = [];
                updateTagsBrowserBtn();
                renderChapterPills();
                renderChapterTagsBar();
                if (TpState.tagsBrowserOpen) renderTagsBrowserPanel();
            });
        }

        // Pill clicks
        chapterPillsBox.querySelectorAll('.tp-ch-pill').forEach(btn => {
            btn.addEventListener('click', () => {
                const chap = parseInt(btn.getAttribute('data-chapter'), 10);
                TpState.chapter = chap;
                chapterSelect.value = chap.toString();
                TpState.addingCustomTag = false;
                recordBookVisit(TpState.book, chap, true);
                renderView();
            });
        });

        // Mark all click
        const markAllBtn = chapterPillsBox.querySelector('.tp-pill-mark-all-btn');
        if (markAllBtn) {
            markAllBtn.addEventListener('click', () => {
                const allDone = stats.readCount === stats.totalChapters;
                for (let c = 1; c <= maxChap; c++) {
                    setChapterReadStatus(TpState.book, c, !allDone);
                }
                updateChapterSelect();
                renderView();
            });
        }
    }

    // Helper: get peshat text for a verse
    function getVersePeshat(v) {
        if (!v) return '';
        const pKey = `${v.chapter}_${v.verse}`;
        if (v.bookHeb === 'בראשית' && typeof window.PeshatBereshit !== 'undefined') {
            return window.PeshatBereshit[pKey] || '';
        }
        if (v.bookHeb === 'שמות' && typeof window.PeshatShemot !== 'undefined') {
            return window.PeshatShemot[pKey] || '';
        }
        if (v.bookHeb === 'ויקרא' && typeof window.PeshatVayikra !== 'undefined') {
            return window.PeshatVayikra[pKey] || '';
        }
        if (v.bookHeb === 'במדבר' && typeof window.PeshatBemidbar !== 'undefined') {
            return window.PeshatBemidbar[pKey] || '';
        }
        if (v.bookHeb === 'דברים' && typeof window.PeshatDevarim !== 'undefined') {
            return window.PeshatDevarim[pKey] || '';
        }
        if (v.bookHeb === 'תהילים' && typeof window.PeshatTehillim !== 'undefined') {
            return window.PeshatTehillim[pKey] || '';
        }
        if (v.bookHeb === 'משלי' && typeof window.PeshatMishlei !== 'undefined') {
            return window.PeshatMishlei[pKey] || '';
        }
        if (v.bookHeb === 'איוב' && typeof window.PeshatIyov !== 'undefined') {
            return window.PeshatIyov[pKey] || '';
        }
        if (v.bookHeb === 'שיר השירים' && typeof window.PeshatShirHashirim !== 'undefined') {
            return window.PeshatShirHashirim[pKey] || '';
        }
        if (v.bookHeb === 'רות' && typeof window.PeshatRuth !== 'undefined') {
            return window.PeshatRuth[pKey] || '';
        }
        if (v.bookHeb === 'איכה' && typeof window.PeshatEikhah !== 'undefined') {
            return window.PeshatEikhah[pKey] || '';
        }
        if (v.bookHeb === 'קהלת' && typeof window.PeshatKohelet !== 'undefined') {
            return window.PeshatKohelet[pKey] || '';
        }
        if (v.bookHeb === 'אסתר' && typeof window.PeshatEsther !== 'undefined') {
            return window.PeshatEsther[pKey] || '';
        }
        if (v.bookHeb === 'דניאל' && typeof window.PeshatDaniel !== 'undefined') {
            return window.PeshatDaniel[pKey] || '';
        }
        if (v.bookHeb === 'עזרא' && typeof window.PeshatEzra !== 'undefined') {
            return window.PeshatEzra[pKey] || '';
        }
        if (v.bookHeb === 'נחמיה' && typeof window.PeshatNehemiah !== 'undefined') {
            return window.PeshatNehemiah[pKey] || '';
        }
        if (v.bookHeb === 'דברי הימים א' && typeof window.Peshat1Chronicles !== 'undefined') {
            return window.Peshat1Chronicles[pKey] || '';
        }
        if (v.bookHeb === 'דברי הימים ב' && typeof window.Peshat2Chronicles !== 'undefined') {
            return window.Peshat2Chronicles[pKey] || '';
        }
        if (v.bookHeb === 'יהושע' && typeof window.PeshatJoshua !== 'undefined') {
            return window.PeshatJoshua[pKey] || '';
        }
        if (v.bookHeb === 'שופטים' && typeof window.PeshatJudges !== 'undefined') {
            return window.PeshatJudges[pKey] || '';
        }
        if (v.bookHeb === 'שמואל א' && typeof window.Peshat1Samuel !== 'undefined') {
            return window.Peshat1Samuel[pKey] || '';
        }
        if (v.bookHeb === 'שמואל ב' && typeof window.Peshat2Samuel !== 'undefined') {
            return window.Peshat2Samuel[pKey] || '';
        }
        if (v.bookHeb === 'מלכים א' && typeof window.Peshat1Kings !== 'undefined') {
            return window.Peshat1Kings[pKey] || '';
        }
        if (v.bookHeb === 'מלכים ב' && typeof window.Peshat2Kings !== 'undefined') {
            return window.Peshat2Kings[pKey] || '';
        }
        if (v.bookHeb === 'ישעיהו' && typeof window.PeshatIsaiah !== 'undefined') {
            return window.PeshatIsaiah[pKey] || '';
        }
        if (v.bookHeb === 'ירמיהו' && typeof window.PeshatJeremiah !== 'undefined') {
            return window.PeshatJeremiah[pKey] || '';
        }
        if (v.bookHeb === 'יחזקאל' && typeof window.PeshatEzekiel !== 'undefined') {
            return window.PeshatEzekiel[pKey] || '';
        }
        if (typeof window.PeshatTreiAsar !== 'undefined' && window.PeshatTreiAsar[v.bookHeb]) {
            return window.PeshatTreiAsar[v.bookHeb][pKey] || '';
        }
        return '';
    }

    function isPeshatAvailable(bookHeb) {
        return (bookHeb === 'בראשית' && typeof window.PeshatBereshit !== 'undefined') ||
               (bookHeb === 'שמות' && typeof window.PeshatShemot !== 'undefined') ||
               (bookHeb === 'ויקרא' && typeof window.PeshatVayikra !== 'undefined') ||
               (bookHeb === 'במדבר' && typeof window.PeshatBemidbar !== 'undefined') ||
               (bookHeb === 'דברים' && typeof window.PeshatDevarim !== 'undefined') ||
               (bookHeb === 'תהילים' && typeof window.PeshatTehillim !== 'undefined') ||
               (bookHeb === 'משלי' && typeof window.PeshatMishlei !== 'undefined') ||
               (bookHeb === 'איוב' && typeof window.PeshatIyov !== 'undefined') ||
               (bookHeb === 'שיר השירים' && typeof window.PeshatShirHashirim !== 'undefined') ||
               (bookHeb === 'רות' && typeof window.PeshatRuth !== 'undefined') ||
               (bookHeb === 'איכה' && typeof window.PeshatEikhah !== 'undefined') ||
               (bookHeb === 'קהלת' && typeof window.PeshatKohelet !== 'undefined') ||
               (bookHeb === 'אסתר' && typeof window.PeshatEsther !== 'undefined') ||
               (bookHeb === 'דניאל' && typeof window.PeshatDaniel !== 'undefined') ||
               (bookHeb === 'עזרא' && typeof window.PeshatEzra !== 'undefined') ||
               (bookHeb === 'נחמיה' && typeof window.PeshatNehemiah !== 'undefined') ||
               (bookHeb === 'דברי הימים א' && typeof window.Peshat1Chronicles !== 'undefined') ||
               (bookHeb === 'דברי הימים ב' && typeof window.Peshat2Chronicles !== 'undefined') ||
               (bookHeb === 'יהושע' && typeof window.PeshatJoshua !== 'undefined') ||
               (bookHeb === 'שופטים' && typeof window.PeshatJudges !== 'undefined') ||
               (bookHeb === 'שמואל א' && typeof window.Peshat1Samuel !== 'undefined') ||
               (bookHeb === 'שמואל ב' && typeof window.Peshat2Samuel !== 'undefined') ||
               (bookHeb === 'מלכים א' && typeof window.Peshat1Kings !== 'undefined') ||
               (bookHeb === 'מלכים ב' && typeof window.Peshat2Kings !== 'undefined') ||
               (bookHeb === 'ישעיהו' && typeof window.PeshatIsaiah !== 'undefined') ||
               (bookHeb === 'ירמיהו' && typeof window.PeshatJeremiah !== 'undefined') ||
               (bookHeb === 'יחזקאל' && typeof window.PeshatEzekiel !== 'undefined') ||
               (typeof window.PeshatTreiAsar !== 'undefined' && Boolean(window.PeshatTreiAsar[bookHeb]));
    }

    // Populate Book Select
    const bookGroups = [
        {
            label: "חומשי תורה",
            books: [
                { heb: "בראשית", chapters: 50, verses: 1533 },
                { heb: "שמות", chapters: 40, verses: 1209 },
                { heb: "ויקרא", chapters: 27, verses: 859 },
                { heb: "במדבר", chapters: 36, verses: 1289 },
                { heb: "דברים", chapters: 34, verses: 955 }
            ]
        },
        {
            label: "נביאים",
            books: [
                { heb: "יהושע", chapters: 24, verses: 658 },
                { heb: "שופטים", chapters: 21, verses: 618 },
                { heb: "שמואל א", chapters: 31, verses: 811 },
                { heb: "שמואל ב", chapters: 24, verses: 695 },
                { heb: "מלכים א", chapters: 22, verses: 817 },
                { heb: "מלכים ב", chapters: 25, verses: 719 },
                { heb: "ישעיהו", chapters: 66, verses: 1291 },
                { heb: "ירמיהו", chapters: 52, verses: 1364 },
                { heb: "יחזקאל", chapters: 48, verses: 1273 },
                { heb: "הושע", chapters: 14, verses: 197 },
                { heb: "יואל", chapters: 4, verses: 73 },
                { heb: "עמוס", chapters: 9, verses: 146 },
                { heb: "עובדיה", chapters: 1, verses: 21 },
                { heb: "יונה", chapters: 4, verses: 48 },
                { heb: "מיכה", chapters: 7, verses: 105 },
                { heb: "נחום", chapters: 3, verses: 47 },
                { heb: "חבקוק", chapters: 3, verses: 56 },
                { heb: "צפניה", chapters: 3, verses: 53 },
                { heb: "חגי", chapters: 2, verses: 38 },
                { heb: "זכריה", chapters: 14, verses: 211 },
                { heb: "מלאכי", chapters: 3, verses: 55 }
            ]
        },
        {
            label: "כתובים",
            books: [
                { heb: "תהילים", chapters: 150, verses: 2527 },
                { heb: "משלי", chapters: 31, verses: 915 },
                { heb: "איוב", chapters: 42, verses: 1070 },
                { heb: "שיר השירים", chapters: 8, verses: 117 },
                { heb: "רות", chapters: 4, verses: 85 },
                { heb: "איכה", chapters: 5, verses: 154 },
                { heb: "קהלת", chapters: 12, verses: 222 },
                { heb: "אסתר", chapters: 10, verses: 167 },
                { heb: "דניאל", chapters: 12, verses: 357 },
                { heb: "עזרא", chapters: 10, verses: 280 },
                { heb: "נחמיה", chapters: 13, verses: 405 },
                { heb: "דברי הימים א", chapters: 29, verses: 943 },
                { heb: "דברי הימים ב", chapters: 36, verses: 822 }
            ]
        }
    ];

    const canonicalBooksMap = new Map();
    let canonicalOrderIdx = 0;
    bookGroups.forEach(grp => {
        grp.books.forEach(b => {
            canonicalBooksMap.set(b.heb, { ...b, order: canonicalOrderIdx++ });
        });
    });

    // Restore last visited book & chapter from localStorage before populating selects
    function loadLastPosition() {
        try {
            const raw = localStorage.getItem(LAST_POS_KEY);
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return;
            const bMeta = canonicalBooksMap.get(parsed.book);
            if (!bMeta) return;
            TpState.book = parsed.book;
            const maxC = (State.tanakhVerses && State.tanakhVerses.length > 0)
                ? getMaxChapter(parsed.book)
                : bMeta.chapters;
            if (parsed.chapter === 'all') {
                TpState.chapter = 'all';
            } else {
                const cNum = parseInt(parsed.chapter, 10);
                if (!isNaN(cNum) && cNum >= 1 && cNum <= maxC) {
                    TpState.chapter = cNum;
                } else {
                    TpState.chapter = 1;
                }
            }
        } catch (e) {}
    }

    loadLastPosition();

    function getStartedBooksList() {
        const hist = loadBookHistory();
        const readMap = getReadChaptersMap();
        const items = [];

        canonicalBooksMap.forEach((bMeta, bookHeb) => {
            const maxChap = (State.tanakhVerses && State.tanakhVerses.length > 0)
                ? getMaxChapter(bookHeb)
                : bMeta.chapters;
            let readCount = 0;
            let firstUnread = null;
            for (let c = 1; c <= maxChap; c++) {
                if (readMap[`${bookHeb}_${c}`]) {
                    readCount++;
                } else if (firstUnread === null) {
                    firstUnread = c;
                }
            }
            const hEntry = hist[bookHeb];
            if (readCount === 0 && !hEntry) return;

            let resumeChap = 1;
            if (hEntry && hEntry.lastChapter === 'all') {
                resumeChap = 'all';
            } else if (hEntry && parseInt(hEntry.lastChapter, 10) >= 1 && parseInt(hEntry.lastChapter, 10) <= maxChap) {
                resumeChap = parseInt(hEntry.lastChapter, 10);
            } else if (firstUnread !== null) {
                resumeChap = firstUnread;
            }

            items.push({
                book: bookHeb,
                resumeChapter: resumeChap,
                readCount,
                totalChapters: maxChap,
                percent: maxChap > 0 ? Math.round((readCount / maxChap) * 100) : 0,
                visitedAt: (hEntry && typeof hEntry.visitedAt === 'number') ? hEntry.visitedAt : 0,
                order: bMeta.order
            });
        });

        items.sort((a, b) => {
            if (b.visitedAt !== a.visitedAt) return b.visitedAt - a.visitedAt;
            return a.order - b.order;
        });
        return items;
    }

    function setStartedPopoverOpen(open) {
        startedBooksPopoverOpen = Boolean(open);
        if (startedBooksBtn) {
            startedBooksBtn.classList.toggle('active', startedBooksPopoverOpen);
            startedBooksBtn.setAttribute('aria-expanded', startedBooksPopoverOpen ? 'true' : 'false');
        }
        if (startedBooksPopover) {
            startedBooksPopover.style.display = startedBooksPopoverOpen ? 'block' : 'none';
            if (startedBooksPopoverOpen) {
                startedBooksPopover.classList.remove('align-left');
                const rect = startedBooksPopover.getBoundingClientRect();
                if (rect.left < 8) {
                    startedBooksPopover.classList.add('align-left');
                }
            }
        }
    }

    function renderStartedBooksUI() {
        const items = getStartedBooksList();
        if (startedBooksCount) {
            if (items.length > 0) {
                startedBooksCount.textContent = String(items.length);
                startedBooksCount.style.display = 'inline-flex';
            } else {
                startedBooksCount.style.display = 'none';
            }
        }
        if (!startedBooksPopover) return;

        if (items.length === 0) {
            startedBooksPopover.innerHTML = `
                <div class="tp-started-popover-header">
                    <span><i class="fa-solid fa-clock-rotate-left" style="color: var(--accent-gold); margin-left: 0.3rem;"></i> ספרים שהתחלתי</span>
                </div>
                <div class="tp-started-empty">עדיין לא נפתחו ספרים או סומנו פרקים. ברגע שתיפתח ספר או תסמן פרק כנקרא, הוא יופיע כאן לגישה מהירה.</div>
            `;
            return;
        }

        let listHtml = '';
        items.forEach(item => {
            const isCurr = (item.book === TpState.book);
            const isCompleted = item.totalChapters > 0 && item.readCount >= item.totalChapters;
            const statusCls = isCompleted ? ' is-completed' : ' is-started';
            const statusBadge = isCompleted
                ? '<span class="tp-started-status-badge is-completed">הושלם ✓</span>'
                : '<span class="tp-started-status-badge is-started">בתהליך</span>';
            const resumeLabel = item.resumeChapter === 'all'
                ? 'כל פרקי הספר'
                : `פרק ${numberToHebrew(item.resumeChapter)}`;
            const removeHtml = item.readCount === 0
                ? `<button type="button" class="tp-started-remove-btn" data-started-remove="${tpEscapeHtml(item.book)}" title="הסר מרשימת הספרים הפתוחים" aria-label="הסר">×</button>`
                : '';

            listHtml += `
                <div class="tp-started-book-row">
                    <button type="button" class="tp-started-book-item${statusCls}${isCurr ? ' is-current' : ''}" data-started-book="${tpEscapeHtml(item.book)}" data-started-chap="${item.resumeChapter}">
                        <div class="tp-started-book-top">
                            <span class="tp-started-book-name">${tpEscapeHtml(item.book)}</span>
                            <span style="display: inline-flex; gap: 0.25rem; align-items: center;">
                                ${isCurr ? '<span class="tp-started-current-badge">נוכחי</span>' : ''}
                                ${statusBadge}
                            </span>
                        </div>
                        <div class="tp-started-book-sub">
                            <span>המשך מ${resumeLabel}</span>
                            <span>${item.readCount}/${item.totalChapters} פרקים (${item.percent}%)</span>
                        </div>
                        <div class="tp-started-mini-bar">
                            <div class="tp-started-mini-fill" style="width: ${item.percent}%;"></div>
                        </div>
                    </button>
                    ${removeHtml}
                </div>
            `;
        });

        startedBooksPopover.innerHTML = `
            <div class="tp-started-popover-header">
                <span><i class="fa-solid fa-clock-rotate-left" style="color: var(--accent-gold); margin-left: 0.3rem;"></i> פתיחה מהירה (${items.length})</span>
            </div>
            <div class="tp-started-books-list">${listHtml}</div>
        `;

        startedBooksPopover.querySelectorAll('[data-started-book]').forEach(btn => {
            btn.addEventListener('click', () => {
                const targetBook = btn.getAttribute('data-started-book');
                const chapAttr = btn.getAttribute('data-started-chap');
                const targetChap = chapAttr === 'all' ? 'all' : (parseInt(chapAttr, 10) || 1);
                if (!targetBook) return;
                TpState.book = targetBook;
                TpState.chapter = targetChap;
                TpState.searchQuery = '';
                TpState.addingCustomTag = false;
                if (searchInput) searchInput.value = '';
                if (searchClearBtn) searchClearBtn.style.display = 'none';
                if (bookSelect) bookSelect.value = targetBook;
                updateChapterSelect();
                if (chapterSelect) chapterSelect.value = String(targetChap);
                recordBookVisit(targetBook, targetChap, true);
                setStartedPopoverOpen(false);
                renderView();
            });
        });

        startedBooksPopover.querySelectorAll('[data-started-remove]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const bookToRemove = btn.getAttribute('data-started-remove');
                removeBookFromHistory(bookToRemove);
                renderStartedBooksUI();
                refreshTanakhBookSelectStatus();
            });
        });
    }

    function refreshTanakhBookSelectStatus() {
        if (!bookSelect) return;
        const startedList = getStartedBooksList();
        const byBook = {};
        startedList.forEach(it => { byBook[it.book] = it; });
        Array.from(bookSelect.options).forEach(opt => {
            const base = opt.getAttribute('data-base-label') || opt.textContent;
            if (!opt.getAttribute('data-base-label')) opt.setAttribute('data-base-label', base);
            const it = byBook[opt.value];
            if (it && it.totalChapters > 0 && it.readCount >= it.totalChapters) {
                opt.textContent = `✓ ${base}`;
                opt.style.color = '#15803d';
                opt.style.fontWeight = '700';
            } else if (it) {
                opt.textContent = `◐ ${base}`;
                opt.style.color = '#b45309';
                opt.style.fontWeight = '600';
            } else {
                opt.textContent = base;
                opt.style.color = '';
                opt.style.fontWeight = '';
            }
        });
    }

    if (startedBooksBtn) {
        startedBooksBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!startedBooksPopoverOpen) renderStartedBooksUI();
            setStartedPopoverOpen(!startedBooksPopoverOpen);
        });
    }

    document.addEventListener('click', (e) => {
        if (startedBooksPopoverOpen && startedBooksPopover && startedBooksBtn) {
            if (!startedBooksPopover.contains(e.target) && !startedBooksBtn.contains(e.target)) {
                setStartedPopoverOpen(false);
            }
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && startedBooksPopoverOpen) {
            setStartedPopoverOpen(false);
        }
    });

    bookSelect.innerHTML = '';
    bookGroups.forEach(grp => {
        const optgroup = document.createElement('optgroup');
        optgroup.label = grp.label;
        grp.books.forEach(b => {
            const opt = document.createElement('option');
            opt.value = b.heb;
            const liveVerses = (State.tanakhVerses && State.tanakhVerses.length > 0)
                ? State.tanakhVerses.filter(v => v.bookHeb === b.heb)
                : [];
            const chCount = liveVerses.length > 0
                ? liveVerses.reduce((m, v) => Math.max(m, v.chapter), 1)
                : b.chapters;
            const vCount = liveVerses.length > 0 ? liveVerses.length : b.verses;
            const chLabel = chCount === 1 ? 'פרק 1' : `${chCount} פרקים`;
            opt.textContent = `${b.heb} — ${chLabel}, ${vCount.toLocaleString()} פסוקים`;
            if (b.heb === TpState.book) opt.selected = true;
            optgroup.appendChild(opt);
        });
        bookSelect.appendChild(optgroup);
    });

    // Helper: get maximum chapter for current book
    function getMaxChapter(bookHeb) {
        if (!State.tanakhVerses || State.tanakhVerses.length === 0) return 1;
        let max = 1;
        for (let i = 0; i < State.tanakhVerses.length; i++) {
            if (State.tanakhVerses[i].bookHeb === bookHeb) {
                if (State.tanakhVerses[i].chapter > max) max = State.tanakhVerses[i].chapter;
            }
        }
        return max;
    }

    // Populate Chapter Select
    function updateChapterSelect() {
        const maxChap = getMaxChapter(TpState.book);
        chapterSelect.innerHTML = '';

        const allOpt = document.createElement('option');
        allOpt.value = 'all';
        allOpt.textContent = `כל פרקי הספר (${numberToHebrew(maxChap)} פרקים)`;
        chapterSelect.appendChild(allOpt);

        for (let c = 1; c <= maxChap; c++) {
            const opt = document.createElement('option');
            opt.value = c;
            const read = isChapterRead(TpState.book, c);
            opt.textContent = `פרק ${numberToHebrew(c)}${read ? ' ✓ [הושלם]' : ''}`;
            if (read) {
                opt.style.color = '#27ae60';
                opt.style.fontWeight = 'bold';
            }
            if (TpState.chapter === c) opt.selected = true;
            chapterSelect.appendChild(opt);
        }

        if (TpState.chapter === 'all') {
            allOpt.selected = true;
        } else if (TpState.chapter > maxChap) {
            TpState.chapter = 1;
            chapterSelect.value = '1';
        }
    }

    // Event: Book change
    bookSelect.addEventListener('change', () => {
        TpState.book = bookSelect.value;
        TpState.chapter = 1; // Default to chapter 1
        TpState.addingCustomTag = false;
        TpState.searchQuery = '';
        if (searchInput) searchInput.value = '';
        if (searchClearBtn) searchClearBtn.style.display = 'none';
        updateChapterSelect();
        recordBookVisit(TpState.book, TpState.chapter, true);
        renderView();
    });

    // Event: Chapter change
    chapterSelect.addEventListener('change', () => {
        const val = chapterSelect.value;
        TpState.chapter = val === 'all' ? 'all' : parseInt(val, 10);
        TpState.addingCustomTag = false;
        recordBookVisit(TpState.book, TpState.chapter, true);
        renderView();
    });

    // Event: Prev / Next Chapter Buttons
    if (prevChapterBtn) {
        prevChapterBtn.addEventListener('click', () => {
            const maxChap = getMaxChapter(TpState.book);
            if (TpState.chapter === 'all') {
                TpState.chapter = maxChap;
            } else if (TpState.chapter > 1) {
                TpState.chapter--;
            } else {
                TpState.chapter = maxChap;
            }
            TpState.addingCustomTag = false;
            chapterSelect.value = TpState.chapter.toString();
            recordBookVisit(TpState.book, TpState.chapter, true);
            renderView();
        });
    }

    if (nextChapterBtn) {
        nextChapterBtn.addEventListener('click', () => {
            const maxChap = getMaxChapter(TpState.book);
            if (TpState.chapter === 'all') {
                TpState.chapter = 1;
            } else if (TpState.chapter < maxChap) {
                TpState.chapter++;
            } else {
                TpState.chapter = 1;
            }
            TpState.addingCustomTag = false;
            chapterSelect.value = TpState.chapter.toString();
            recordBookVisit(TpState.book, TpState.chapter, true);
            renderView();
        });
    }

    // Event: Mark Read Button (top bar)
    if (markReadBtn) {
        markReadBtn.addEventListener('click', () => {
            if (TpState.chapter === 'all') return;
            toggleChapterReadStatus(TpState.book, TpState.chapter);
            updateChapterSelect();
            renderView();
        });
    }

    // Event: Search Input
    if (searchInput) {
        searchInput.addEventListener('input', () => {
            TpState.searchQuery = searchInput.value.trim();
            if (searchClearBtn) {
                searchClearBtn.style.display = TpState.searchQuery ? 'inline-block' : 'none';
            }
            renderView();
        });
    }

    if (searchClearBtn) {
        searchClearBtn.addEventListener('click', () => {
            searchInput.value = '';
            TpState.searchQuery = '';
            searchClearBtn.style.display = 'none';
            renderView();
        });
    }

    // Helper: sync all toolbar controls UI & typography classes
    function applyTypographyClasses() {
        textContent.classList.toggle('tp-bold-mode', TpState.isBold);
        textContent.classList.toggle('tp-font-clean', TpState.fontStyle === 'clean');
        textContent.classList.toggle('tp-justified', TpState.justified);
        textContent.classList.remove('tp-density-compact', 'tp-density-normal', 'tp-density-relaxed');
        textContent.classList.add(`tp-density-${TpState.density}`);
        textContent.style.fontSize = `${TpState.fontSize}px`;
        if (viewSection) {
            viewSection.classList.toggle('tp-focus-mode', TpState.focusMode);
        }
    }

    function syncControlsUI() {
        const layoutMap = [
            [layoutAlignedBtn, 'aligned'],
            [layoutContinuousBtn, 'continuous'],
            [layoutContinuous3Btn, 'continuous3'],
            [layoutSplitBtn, 'split'],
            [layoutRowsBtn, 'rows']
        ];
        layoutMap.forEach(([btn, mode]) => {
            if (!btn) return;
            const isAct = TpState.layout === mode;
            btn.classList.toggle('active', isAct);
            btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
        });

        if (toggleMikraBtn) {
            toggleMikraBtn.classList.toggle('active', TpState.showMikra);
            toggleMikraBtn.setAttribute('aria-pressed', TpState.showMikra ? 'true' : 'false');
            const st = toggleMikraBtn.querySelector('.tp-layer-state');
            if (st) st.textContent = TpState.showMikra ? 'מוצג' : 'מוסתר';
        }
        if (togglePeshatBtn) {
            togglePeshatBtn.classList.toggle('active', TpState.showPeshat);
            togglePeshatBtn.setAttribute('aria-pressed', TpState.showPeshat ? 'true' : 'false');
            const st = togglePeshatBtn.querySelector('.tp-layer-state');
            if (st) st.textContent = TpState.showPeshat ? 'מוצג' : 'מוסתר';
        }
        if (toggleSimpleBtn) {
            toggleSimpleBtn.classList.toggle('active', TpState.showSimple);
            toggleSimpleBtn.setAttribute('aria-pressed', TpState.showSimple ? 'true' : 'false');
            const st = toggleSimpleBtn.querySelector('.tp-layer-state');
            if (st) st.textContent = TpState.showSimple ? 'מוצג' : 'מוסתר';
        }

        if (nikudWithBtn && nikudWithoutBtn) {
            nikudWithBtn.classList.toggle('active', TpState.withNikud);
            nikudWithoutBtn.classList.toggle('active', !TpState.withNikud);
        }

        if (boldBtn) {
            boldBtn.classList.toggle('active', TpState.isBold);
            boldBtn.setAttribute('aria-pressed', TpState.isBold ? 'true' : 'false');
        }

        if (fontStyleBtn) {
            const isClean = TpState.fontStyle === 'clean';
            fontStyleBtn.classList.toggle('active', isClean);
            fontStyleBtn.setAttribute('aria-pressed', isClean ? 'true' : 'false');
            if (fontStyleText) fontStyleText.textContent = isClean ? 'גופן נקי' : 'גופן ספר';
        }

        if (justifyBtn) {
            justifyBtn.classList.toggle('active', TpState.justified);
            justifyBtn.setAttribute('aria-pressed', TpState.justified ? 'true' : 'false');
        }

        const densityMap = [
            [densityCompactBtn, 'compact'],
            [densityNormalBtn, 'normal'],
            [densityRelaxedBtn, 'relaxed']
        ];
        densityMap.forEach(([btn, d]) => {
            if (!btn) return;
            btn.classList.toggle('active', TpState.density === d);
        });

        if (focusBtn) {
            focusBtn.classList.toggle('active', TpState.focusMode);
            focusBtn.setAttribute('aria-pressed', TpState.focusMode ? 'true' : 'false');
            if (focusText) focusText.textContent = TpState.focusMode ? 'יציאה מקריאה נקייה' : 'קריאה נקייה';
        }

        if (showVerseNumbersCheck) showVerseNumbersCheck.checked = TpState.showVerseNumbers;
        if (fontSizeVal) fontSizeVal.textContent = TpState.fontSize;
        applyTypographyClasses();
    }

    // Event: Layout Toggle
    [
        [layoutAlignedBtn, 'aligned'],
        [layoutContinuousBtn, 'continuous'],
        [layoutContinuous3Btn, 'continuous3'],
        [layoutSplitBtn, 'split'],
        [layoutRowsBtn, 'rows']
    ].forEach(([btn, mode]) => {
        if (!btn) return;
        btn.addEventListener('click', () => {
            TpState.layout = mode;
            saveDisplayPrefs();
            syncControlsUI();
            renderView();
        });
    });

    // Event: Independent Layer ON/OFF Toggles
    function ensureTpLayerOn(toggledKey) {
        if (!TpState.showMikra && !TpState.showPeshat && !TpState.showSimple) {
            if (toggledKey === 'mikra') TpState.showPeshat = true;
            else TpState.showMikra = true;
        }
    }

    if (toggleMikraBtn) {
        toggleMikraBtn.addEventListener('click', () => {
            TpState.showMikra = !TpState.showMikra;
            ensureTpLayerOn('mikra');
            saveDisplayPrefs();
            syncControlsUI();
            renderView();
        });
    }

    if (togglePeshatBtn) {
        togglePeshatBtn.addEventListener('click', () => {
            TpState.showPeshat = !TpState.showPeshat;
            ensureTpLayerOn('peshat');
            saveDisplayPrefs();
            syncControlsUI();
            renderView();
        });
    }

    if (toggleSimpleBtn) {
        toggleSimpleBtn.addEventListener('click', () => {
            TpState.showSimple = !TpState.showSimple;
            ensureTpLayerOn('simple');
            saveDisplayPrefs();
            syncControlsUI();
            renderView();
        });
    }

    if (toggleChazalBtn && window.ChazalXrefPrefs) {
        window.ChazalXrefPrefs.bindButton(toggleChazalBtn, (isOn) => {
            if (isOn) renderView();
        });
    }

    // Event: Nikud Toggle
    if (nikudWithBtn && nikudWithoutBtn) {
        nikudWithBtn.addEventListener('click', () => {
            TpState.withNikud = true;
            saveDisplayPrefs();
            syncControlsUI();
            renderView();
        });

        nikudWithoutBtn.addEventListener('click', () => {
            TpState.withNikud = false;
            saveDisplayPrefs();
            syncControlsUI();
            renderView();
        });
    }

    // Event: Bold, Font Style, Justify, Density, Focus Toggles
    if (boldBtn) {
        boldBtn.addEventListener('click', () => {
            TpState.isBold = !TpState.isBold;
            saveDisplayPrefs();
            syncControlsUI();
        });
    }

    if (fontStyleBtn) {
        fontStyleBtn.addEventListener('click', () => {
            TpState.fontStyle = TpState.fontStyle === 'serif' ? 'clean' : 'serif';
            saveDisplayPrefs();
            syncControlsUI();
        });
    }

    if (justifyBtn) {
        justifyBtn.addEventListener('click', () => {
            TpState.justified = !TpState.justified;
            saveDisplayPrefs();
            syncControlsUI();
        });
    }

    [
        [densityCompactBtn, 'compact'],
        [densityNormalBtn, 'normal'],
        [densityRelaxedBtn, 'relaxed']
    ].forEach(([btn, d]) => {
        if (!btn) return;
        btn.addEventListener('click', () => {
            TpState.density = d;
            saveDisplayPrefs();
            syncControlsUI();
        });
    });

    if (focusBtn) {
        focusBtn.addEventListener('click', () => {
            TpState.focusMode = !TpState.focusMode;
            syncControlsUI();
        });
    }

    if (tagsBrowserBtn) {
        tagsBrowserBtn.addEventListener('click', () => {
            TpState.tagsBrowserOpen = !TpState.tagsBrowserOpen;
            updateTagsBrowserBtn();
            if (tagsBrowserPanel) {
                tagsBrowserPanel.style.display = TpState.tagsBrowserOpen ? 'block' : 'none';
            }
            if (TpState.tagsBrowserOpen) {
                renderTagsBrowserPanel();
            }
        });
    }

    if (mitzvotBrowserBtn) {
        mitzvotBrowserBtn.addEventListener('click', () => {
            TpState.mitzvotBrowserOpen = !TpState.mitzvotBrowserOpen;
            mitzvotBrowserBtn.classList.toggle('active', TpState.mitzvotBrowserOpen);
            mitzvotBrowserBtn.setAttribute('aria-pressed', TpState.mitzvotBrowserOpen ? 'true' : 'false');
            if (mitzvotBrowserPanel) {
                mitzvotBrowserPanel.style.display = TpState.mitzvotBrowserOpen ? 'block' : 'none';
            }
            if (TpState.mitzvotBrowserOpen) {
                renderMitzvotBrowserPanel();
            }
        });
    }

    // Event: Verse Numbers Checkbox
    if (showVerseNumbersCheck) {
        showVerseNumbersCheck.addEventListener('change', (e) => {
            TpState.showVerseNumbers = e.target.checked;
            saveDisplayPrefs();
            renderView();
        });
    }

    // Event: Font Size Controls
    if (fontIncBtn && fontDecBtn && fontSizeVal) {
        fontIncBtn.addEventListener('click', () => {
            if (TpState.fontSize < 38) {
                TpState.fontSize += 2;
                saveDisplayPrefs();
                syncControlsUI();
            }
        });
        fontDecBtn.addEventListener('click', () => {
            if (TpState.fontSize > 14) {
                TpState.fontSize -= 2;
                saveDisplayPrefs();
                syncControlsUI();
            }
        });
    }

    // Helper: Highlight query inside text
    function highlightQuery(text, query) {
        if (!query || !text) return text;
        const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`(${escaped})`, 'gi');
        return text.replace(regex, '<mark class="tp-highlight">$1</mark>');
    }

    // Helper: Toggle visual highlight on clicked verse (no popup panel / no scroll jump)
    function showDetail(v, el) {
        const isSame = TpState.selectedVerse &&
            TpState.selectedVerse.bookHeb === v.bookHeb &&
            TpState.selectedVerse.chapter === v.chapter &&
            TpState.selectedVerse.verse === v.verse;

        textContent.querySelectorAll('.tp-selected-sync').forEach(x => x.classList.remove('tp-selected-sync'));
        if (detailPanel) detailPanel.style.display = 'none';

        if (isSame) {
            TpState.selectedVerse = null;
            return;
        }

        TpState.selectedVerse = v;
        if (el) el.classList.add('tp-selected-sync');

        const vKey = `${v.chapter}_${v.verse}`;
        textContent.querySelectorAll(`[data-vkey="${vKey}"]`).forEach(node => {
            node.classList.add('tp-selected-sync');
        });
    }

    function parsePeshatLayers(rawPeshat) {
        if (!rawPeshat) return { literal: '', simple: '', hasSimple: false, raw: '' };
        if (!rawPeshat.includes('tp-simple-expl')) {
            return { literal: rawPeshat, simple: '', hasSimple: false, raw: rawPeshat };
        }
        const temp = document.createElement('div');
        temp.innerHTML = rawPeshat;
        const litEl = temp.querySelector('.tp-peshat-literal');
        const simpEl = temp.querySelector('.tp-simple-expl');
        
        let literal = litEl ? litEl.innerHTML.trim() : rawPeshat;
        let simple = '';
        if (simpEl) {
            const tag = simpEl.querySelector('.tp-simple-tag');
            if (tag) tag.remove();
            simple = simpEl.innerHTML.trim();
        }
        return {
            literal: literal,
            simple: simple,
            hasSimple: Boolean(simple),
            raw: rawPeshat
        };
    }

    function htmlToPlainText(html) {
        if (!html) return '';
        if (!html.includes('<')) return html;
        const tmp = document.createElement('div');
        tmp.innerHTML = html;
        return (tmp.innerText || tmp.textContent || '').trim();
    }

    function formatVerseLayerCopyText(v, rawPeshat) {
        if (!rawPeshat) return '';
        const layers = parsePeshatLayers(rawPeshat);
        let out = '';
        if (TpState.showPeshat && layers.literal) {
            const plainLit = htmlToPlainText(layers.literal);
            if (plainLit) out += `\n    [פשט]: ${plainLit}`;
        }
        if (TpState.showSimple && layers.simple) {
            const plainSimp = htmlToPlainText(layers.simple);
            if (plainSimp) out += `\n    [במילים פשוטות]: ${plainSimp}`;
        }
        return out;
    }

    // Detail Panel Actions
    if (detailCopyBtn) {
        detailCopyBtn.addEventListener('click', () => {
            if (!TpState.selectedVerse) return;
            const v = TpState.selectedVerse;
            const src = formatVerseSource(v);
            const peshat = getVersePeshat(v);
            const layersStr = formatVerseLayerCopyText(v, peshat).replace(/\n    /g, '\n');
            window.copyPlainText(`${v.originalText} (${src})${layersStr}`, detailCopyBtn);
        });
    }

    if (detailAnalyzeBtn) {
        detailAnalyzeBtn.addEventListener('click', () => {
            if (!TpState.selectedVerse) return;
            const v = TpState.selectedVerse;
            switchView('verse-analysis-unified-view');
            document.querySelectorAll('.nav-link').forEach(link => {
                if (link.getAttribute('data-target') === 'verse-analysis-unified-view') {
                    link.classList.add('active');
                } else {
                    link.classList.remove('active');
                }
            });
            const unifiedInput = document.getElementById('uva-verse-input');
            if (unifiedInput) {
                unifiedInput.value = v.originalText;
                unifiedInput.dispatchEvent(new Event('input'));
                const analyzeBtn = document.getElementById('uva-analyze-btn');
                if (analyzeBtn) analyzeBtn.click();
            }
        });
    }

    // Event: Full width toggle
    if (widthToggleBtn) {
        widthToggleBtn.addEventListener('click', () => {
            const mainContent = document.querySelector('.main-content');
            if (!mainContent) return;
            const isBoxed = mainContent.classList.toggle('boxed-view');
            if (isBoxed) {
                widthToggleBtn.classList.remove('active');
                if (widthToggleText) widthToggleText.textContent = 'רוחב מרוכז';
                widthToggleBtn.title = 'לחץ להרחבה על כל רוחב המסך';
            } else {
                widthToggleBtn.classList.add('active');
                if (widthToggleText) widthToggleText.textContent = 'מסך רחב מלא';
                widthToggleBtn.title = 'לחץ לצמצום לרוחב מרוכז';
            }
            if (window.ReaderWidthEngine) {
                const tpMount = document.getElementById('tp-width-toolbar-mount');
                window.ReaderWidthEngine.setPageWidth(viewSection, tpMount, 'tanakh_peshat', 3, isBoxed ? 75 : 100);
            }
        });
    }

    // Copy Current View
    if (copyBtn) {
        copyBtn.addEventListener('click', () => {
            const verses = getVisibleVerses();
            if (verses.length === 0) return;

            const cStr = TpState.chapter === 'all' ? 'כל הפרקים' : `פרק ${numberToHebrew(TpState.chapter)}`;
            let fullText = `ספר ${TpState.book} - ${cStr}\n`;
            fullText += `==============================================\n\n`;

            if ((TpState.layout === 'continuous' || TpState.layout === 'continuous3') && !TpState.showPeshat && !TpState.showSimple && TpState.showMikra) {
                if (TpState.layout === 'continuous3') {
                    let tripletCount = 0;
                    let currentChunk = [];
                    let lastChap = null;
                    const blocks = [];
                    verses.forEach(v => {
                        if (TpState.chapter === 'all' && lastChap !== null && v.chapter !== lastChap && currentChunk.length > 0) {
                            blocks.push(currentChunk.join(' '));
                            currentChunk = [];
                            tripletCount = 0;
                        }
                        lastChap = v.chapter;
                        const text = TpState.withNikud ? v.originalText : v.cleanText;
                        const vNum = numberToHebrew(v.verse);
                        currentChunk.push(TpState.showVerseNumbers ? `(${vNum}) ${text}` : text);
                        tripletCount++;
                        if (tripletCount >= 3) {
                            blocks.push(currentChunk.join(' '));
                            currentChunk = [];
                            tripletCount = 0;
                        }
                    });
                    if (currentChunk.length > 0) blocks.push(currentChunk.join(' '));
                    fullText += blocks.join('\n\n');
                } else {
                    verses.forEach(v => {
                        const text = TpState.withNikud ? v.originalText : v.cleanText;
                        const vNum = numberToHebrew(v.verse);
                        fullText += TpState.showVerseNumbers ? `(${vNum}) ${text} ` : `${text} `;
                    });
                }
            } else {
                verses.forEach(v => {
                    const text = TpState.withNikud ? v.originalText : v.cleanText;
                    const vNum = numberToHebrew(v.verse);
                    const peshat = getVersePeshat(v);
                    const layersCopy = formatVerseLayerCopyText(v, peshat);
                    if (!TpState.showMikra && layersCopy) {
                        fullText += `(${vNum})${layersCopy}\n\n`;
                    } else {
                        fullText += `(${vNum}) [מקרא]: ${text}${layersCopy}\n\n`;
                    }
                });
            }

            window.copyPlainText(fullText.trim(), copyBtn);
        });
    }

    // Helper: get visible verses according to book, chapter, search query
    function getVisibleVerses() {
        if (!State.tanakhVerses || State.tanakhVerses.length === 0) return [];
        let list = State.tanakhVerses.filter(v => v.bookHeb === TpState.book);
        if (TpState.chapter !== 'all') {
            list = list.filter(v => v.chapter === TpState.chapter);
        }
        if (TpState.searchQuery) {
            const q = TpState.searchQuery;
            const qClean = stripNikud(q);
            list = list.filter(v => {
                const p = getVersePeshat(v);
                return v.cleanText.includes(qClean) ||
                       v.originalText.includes(q) ||
                       (p && (p.includes(q) || stripNikud(p).includes(qClean)));
            });
        }
        return list;
    }

    // Render Stats Ribbon
    function renderStatsRibbon(visibleCount, totalCount) {
        if (!statsRibbon) return;
        const hasPeshat = isPeshatAvailable(TpState.book);
        const cStr = TpState.chapter === 'all' ? 'כל הפרקים' : `פרק ${numberToHebrew(TpState.chapter)}`;
        
        let statusBadge = '';
        if (hasPeshat) {
            statusBadge = `
                <span style="background: rgba(39, 174, 96, 0.15); color: #27ae60; border: 1px solid #27ae60; padding: 0.25rem 0.75rem; border-radius: 20px; font-weight: bold; font-size: 0.85rem; display: inline-flex; align-items: center; gap: 0.35rem;">
                    <i class="fa-solid fa-circle-check"></i> ביאור פשט מלא זמין (100%)
                </span>
            `;
        } else {
            statusBadge = `
                <span style="background: rgba(var(--accent-gold-rgb), 0.15); color: var(--accent-gold); border: 1px solid var(--border-gold); padding: 0.25rem 0.75rem; border-radius: 20px; font-weight: bold; font-size: 0.85rem; display: inline-flex; align-items: center; gap: 0.35rem;">
                    <i class="fa-solid fa-clock"></i> טקסט מקראי מלא • ביאור פשט בהכנה
                </span>
            `;
        }

        let chapterReadBadge = '';
        if (TpState.chapter !== 'all' && isChapterRead(TpState.book, TpState.chapter)) {
            chapterReadBadge = `
                <span class="tp-chapter-completed-badge">
                    <i class="fa-solid fa-circle-check"></i> פרק זה הושלם ✓
                </span>
            `;
        }

        let filterText = '';
        if (TpState.searchQuery) {
            filterText = `<span style="color: var(--accent-gold); font-size: 0.9rem;">(נמצאו ${visibleCount} פסוקים מתוך ${totalCount} לפי החיפוש)</span>`;
        } else {
            filterText = `<span style="color: var(--text-muted); font-size: 0.9rem;">סה"כ ${visibleCount} פסוקים בתצוגה</span>`;
        }

        statsRibbon.innerHTML = `
            <div style="display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap;">
                <div style="font-weight: bold; font-size: 1.15rem; color: var(--text-primary); font-family: var(--font-serif);">
                    ספר ${TpState.book} • ${cStr}
                </div>
                ${filterText}
            </div>
            <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                ${chapterReadBadge}
                ${statusBadge}
            </div>
        `;
    }

    function updateTpMarkCounter() {
        if (window.VerseMarksEngine) {
            window.VerseMarksEngine.updateCounter(tpVmCounter, tpLastRenderedVerses);
        }
    }

    // Helper: bind synchronized hover & click highlighting across verse elements
    function bindSyncedVerseGroup(elements, v, anchorEl) {
        const list = elements.filter(Boolean);
        list.forEach(el => {
            el.addEventListener('mouseenter', () => {
                list.forEach(it => it.classList.add('tp-hover-sync'));
            });
            el.addEventListener('mouseleave', () => {
                list.forEach(it => it.classList.remove('tp-hover-sync'));
            });
            el.addEventListener('click', (e) => {
                e.stopPropagation();
                if (window.VerseMarksEngine) {
                    window.VerseMarksEngine.handleVerseClick(e, v, textContent, `${v.chapter}_${v.verse}`, showDetail, anchorEl || list[0], updateTpMarkCounter);
                } else {
                    showDetail(v, anchorEl || list[0]);
                }
            });
        });
    }

    function renderTimelinePanel() {
        if (!timelinePanel || typeof window.getTanakhChapterTimeline !== 'function') return;
        const maxChap = getMaxChapter(TpState.book);
        const info = window.getTanakhChapterTimeline(TpState.book, TpState.chapter, maxChap);
        if (!info) {
            timelinePanel.style.display = 'none';
            return;
        }
        timelinePanel.style.display = 'block';

        const fmtHeb = window.formatHebrewTimelineYear;
        const fmtBce = window.formatBceYear;
        const startHeb = fmtHeb(info.start);
        const endHeb = fmtHeb(info.end);
        const startBce = fmtBce(info.start);
        const endBce = fmtBce(info.end);
        const bookRangeLabel = info.start === info.end
            ? `כ־שנת ${startHeb} (${info.start}) • ${startBce} • ${info.durationLabel}`
            : `כ־${startHeb} (${info.start}) עד ${endHeb} (${info.end}) • ${startBce} – ${endBce} • ${info.durationLabel}`;

        const chLabel = TpState.chapter === 'all'
            ? `טווח הספר: ${bookRangeLabel}`
            : `פרק ${numberToHebrew(TpState.chapter)}: כ־${fmtHeb(info.chapterYear)} (${info.chapterYear}) • כ־${fmtBce(info.chapterYear)} • ${info.chapterEvent}`;

        const spanWidthPct = Math.max(1.5, info.tanakhEndPercent - info.tanakhStartPercent);
        const milestones = (window.TanakhTimelineConfig && window.TanakhTimelineConfig.milestones) || [];
        const tanakhTicksHtml = milestones.map(m =>
            `<div class="tp-timeline-tick" data-ms-year="${m.year}" style="right: ${m.visualPct}%;" title="${m.label} (${m.hebShort} • ${fmtBce(m.year)})"></div>`
        ).join('');
        const tanakhAxisHtml = milestones.map(m => {
            const bce = window.formatBceYear(m.year);
            const cls = m.visualPct <= 0 ? 'is-start' : (m.visualPct >= 100 ? 'is-end' : '');
            const posStyle = cls === 'is-end' ? '' : (cls === 'is-start' ? '' : `right: ${m.visualPct}%;`);
            return `<div class="tp-timeline-axis-item ${cls}" style="${posStyle}" title="${m.label}: ${fmtHeb(m.year)} / ${bce}"><strong>${m.label}</strong><span>${m.hebShort} • ${bce}</span></div>`;
        }).join('');

        const bookAnchorsHtml = (info.anchors || []).map(a => {
            const [aChap, aYear, aLabel] = a;
            const isNear = TpState.chapter !== 'all' && Math.abs(TpState.chapter - aChap) === 0;
            return `<button type="button" class="tp-timeline-milestone-chip ${isNear ? 'active' : ''}" data-tl-chap="${aChap}" title="עבור לפרק ${numberToHebrew(aChap)}">פרק ${numberToHebrew(aChap)}: ${aLabel} (${fmtHeb(aYear)} • ${fmtBce(aYear)})</button>`;
        }).join('');

        const overlapList = typeof window.getTanakhOverlappingBooks === 'function'
            ? window.getTanakhOverlappingBooks(TpState.book)
            : [];
        const overlapSet = new Set(overlapList);
        const booksLayout = typeof window.getTanakhBooksTimelineLayout === 'function'
            ? window.getTanakhBooksTimelineLayout()
            : { items: [], laneCount: 0 };

        const guideLinesHtml = milestones.map(m =>
            `<div class="tp-tl-guide-line" style="right: ${m.visualPct}%;"></div>`
        ).join('');

        const bookPillsHtml = booksLayout.items.map(item => {
            const cls = item.book === TpState.book
                ? 'is-current'
                : (overlapSet.has(item.book) ? 'is-overlap' : '');
            const rangeTip = item.start === item.end
                ? `${fmtHeb(item.start)} (${fmtBce(item.start)})`
                : `${fmtHeb(item.start)}–${fmtHeb(item.end)} (${fmtBce(item.start)} – ${fmtBce(item.end)})`;
            return `<button type="button" class="tp-tl-book-pill ${cls}" data-tl-book="${item.book}" style="right: ${item.posRightPct.toFixed(2)}%; top: ${item.lane * 26}px; width: ${item.pillWidthPct.toFixed(2)}%;" title="${item.book} • ${rangeTip} • ${item.durationLabel} • ${item.era}">${item.book}</button>`;
        }).join('');

        const overlapSummaryHtml = overlapList.length > 0
            ? `<div class="tp-timeline-overlap-summary"><i class="fa-solid fa-layer-group"></i> ספרים חופפים לתקופת ספר ${TpState.book} (${overlapList.length}): ${overlapList.join(' • ')}</div>`
            : `<div class="tp-timeline-overlap-summary" style="color: var(--text-muted); font-weight: normal;">אין ספרים אחרים החופפים לתקופת ספר ${TpState.book}.</div>`;

        const booksMapHtml = booksLayout.items.length > 0 ? `
            <div class="tp-timeline-books-map">
                <div class="tp-timeline-books-head">
                    <span class="tp-timeline-books-title"><i class="fa-solid fa-books"></i> מפת 39 ספרי התנ״ך לפי מיקומם בציר הזמן (לחץ למעבר לספר)</span>
                    <div class="tp-timeline-books-legend">
                        <span><span class="tp-tl-leg-dot is-current"></span>הספר הנוכחי</span>
                        <span><span class="tp-tl-leg-dot is-overlap"></span>חופפים לתקופה זו</span>
                    </div>
                </div>
                ${overlapSummaryHtml}
                <div class="tp-timeline-books-lanes" style="height: ${booksLayout.laneCount * 26}px;">
                    ${guideLinesHtml}
                    ${bookPillsHtml}
                </div>
            </div>
        ` : '';

        const bookNoteHtml = info.note ? `<div style="margin-top: 0.25rem; color: var(--text-secondary);"><strong>הערה לספר ${TpState.book}:</strong> ${info.note}</div>` : '';

        timelinePanel.innerHTML = `
            <div class="tp-timeline-header">
                <div class="tp-timeline-title-wrap">
                    <span class="tp-timeline-title"><i class="fa-solid fa-timeline" style="color: var(--accent-gold);"></i> ציר זמן משוער • ספר ${TpState.book}</span>
                    <span class="tp-timeline-duration-badge"><i class="fa-regular fa-clock"></i> תקופת הספר: ${info.durationLabel}</span>
                    <span class="tp-timeline-era-tag">(${info.era})</span>
                    <span class="tp-timeline-current-badge">${chLabel}</span>
                </div>
                <button type="button" class="tp-timeline-toggle-btn" id="tp-timeline-collapse-btn">
                    <i class="fa-solid fa-chevron-${TpState.timelineCollapsed ? 'down' : 'up'}"></i>
                    <span>${TpState.timelineCollapsed ? 'הרחב ציר זמן' : 'כווץ ציר זמן'}</span>
                </button>
            </div>
            <div class="tp-timeline-body" style="display: ${TpState.timelineCollapsed ? 'none' : 'flex'};">
                <div class="tp-timeline-track-block">
                    <div class="tp-timeline-track-head">
                        <span class="tp-timeline-track-label"><i class="fa-solid fa-location-dot"></i> מיקום הפרק בציר הזמן של ספר ${TpState.book}</span>
                        <span class="tp-timeline-track-range">${bookRangeLabel}</span>
                    </div>
                    <div class="tp-timeline-track-wrap">
                        <div class="tp-timeline-track" title="${chLabel}">
                            <div class="tp-timeline-span-fill" style="right: 0%; width: ${info.isAllChapters ? 100 : Math.max(3, info.bookPercent)}%;"></div>
                            ${info.isAllChapters ? '' : `<div class="tp-timeline-pin" style="right: ${info.bookPercent.toFixed(2)}%;" title="${chLabel}"></div>`}
                        </div>
                    </div>
                    <div class="tp-timeline-milestones">${bookAnchorsHtml}</div>
                </div>

                <div class="tp-timeline-track-block">
                    <div class="tp-timeline-track-head">
                        <span class="tp-timeline-track-label"><i class="fa-solid fa-hourglass-half"></i> מיקום בציר הזמן הכולל של התנ״ך (מבראשית עד סוף התנ״ך)</span>
                        <span class="tp-timeline-track-range">א׳ (3760 לפנה״ס) ← ג׳תמ״ח (313 לפנה״ס) • כ־3448 שנים</span>
                    </div>
                    <div class="tp-timeline-track-wrap">
                        <div class="tp-timeline-track" id="tp-timeline-tanakh-track">
                            ${tanakhTicksHtml}
                            <div class="tp-timeline-span-fill" style="right: ${info.tanakhStartPercent.toFixed(2)}%; width: ${spanWidthPct.toFixed(2)}%;" title="טווח ספר ${TpState.book}"></div>
                            <div class="tp-timeline-pin" id="tp-timeline-tanakh-pin" style="right: ${info.tanakhChapterPercent.toFixed(2)}%;" title="${chLabel}"></div>
                        </div>
                        <div class="tp-timeline-axis-labels">${tanakhAxisHtml}</div>
                    </div>
                    ${booksMapHtml}
                </div>

                <div class="tp-timeline-disclaimer">
                    <i class="fa-solid fa-circle-info" style="color: var(--accent-gold); margin-left: 0.3rem;"></i>
                    <strong>הבהרה:</strong> התאריכים הם <strong>בקירוב בלבד לפי תקופת האירועים המסופרים בספר (ולא לפי מועד חתימת הספר)</strong>, ע״פ מסורת סדר עולם. הספירה מתחילה בבריאת העולם בבראשית בשנת <strong>1 (א׳)</strong> לפי הספירה העברית, המקבילה לשנת <strong>3760 לפנה״ס</strong> לפי הלוח הלועזי.
                    ${bookNoteHtml}
                </div>
            </div>
        `;

        const collapseBtn = timelinePanel.querySelector('#tp-timeline-collapse-btn');
        if (collapseBtn) {
            collapseBtn.addEventListener('click', () => {
                TpState.timelineCollapsed = !TpState.timelineCollapsed;
                saveDisplayPrefs();
                renderTimelinePanel();
            });
        }

        timelinePanel.querySelectorAll('.tp-timeline-milestone-chip').forEach(btn => {
            btn.addEventListener('click', () => {
                const targetChap = parseInt(btn.getAttribute('data-tl-chap'), 10);
                if (!Number.isNaN(targetChap) && targetChap >= 1 && targetChap <= maxChap) {
                    TpState.chapter = targetChap;
                    chapterSelect.value = targetChap.toString();
                    renderView();
                }
            });
        });

        timelinePanel.querySelectorAll('.tp-tl-book-pill').forEach(btn => {
            btn.addEventListener('click', () => {
                const targetBook = btn.getAttribute('data-tl-book');
                if (targetBook && targetBook !== TpState.book) {
                    TpState.book = targetBook;
                    TpState.chapter = 1;
                    TpState.searchQuery = '';
                    if (searchInput) searchInput.value = '';
                    if (searchClearBtn) searchClearBtn.style.display = 'none';
                    bookSelect.value = targetBook;
                    updateChapterSelect();
                    recordBookVisit(targetBook, 1, true);
                    renderView();
                }
            });
        });
    }

    function renderChapterSummaryCard() {
        if (!chapterSummaryCard) return;
        if (typeof window.getChapterSummary !== 'function') {
            chapterSummaryCard.style.display = 'none';
            return;
        }

        const isCollapsed = Boolean(TpState.summaryCollapsed);
        chapterSummaryCard.classList.toggle('is-collapsed', isCollapsed);

        if (TpState.chapter === 'all') {
            const maxChap = getMaxChapter(TpState.book);
            let itemsHtml = '';
            for (let c = 1; c <= maxChap; c++) {
                const s = window.getChapterSummary(TpState.book, c);
                if (!s) continue;
                const cHeb = numberToHebrew(c);
                itemsHtml += `
                    <button type="button" class="tp-book-summary-item" data-sum-jump-chap="${c}">
                        <span class="tp-book-summary-item-head">פרק ${cHeb}</span>
                        <span class="tp-book-summary-item-text">${tpEscapeHtml(s)}</span>
                    </button>
                `;
            }
            if (!itemsHtml) {
                chapterSummaryCard.style.display = 'none';
                return;
            }
            chapterSummaryCard.style.display = '';
            chapterSummaryCard.innerHTML = `
                <div class="tp-chapter-summary-header">
                    <div class="tp-chapter-summary-title">
                        <i class="fa-solid fa-align-right"></i>
                        <span>תקצירי פרקי הספר — ${tpEscapeHtml(TpState.book)} (${maxChap} פרקים)</span>
                    </div>
                    <button type="button" id="tp-chapter-summary-toggle-btn" class="tp-chip-btn tp-chapter-summary-toggle" aria-expanded="${!isCollapsed}">
                        <i class="fa-solid fa-chevron-${isCollapsed ? 'down' : 'up'}"></i>
                        <span>${isCollapsed ? 'הצג תקצירים' : 'הסתר תקצירים'}</span>
                    </button>
                </div>
                <div class="tp-book-summaries-list">${itemsHtml}</div>
            `;

            chapterSummaryCard.querySelectorAll('[data-sum-jump-chap]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const chap = parseInt(btn.getAttribute('data-sum-jump-chap'), 10);
                    if (isNaN(chap)) return;
                    TpState.chapter = chap;
                    if (chapterSelect) chapterSelect.value = String(chap);
                    TpState.addingCustomTag = false;
                    recordBookVisit(TpState.book, chap, true);
                    renderView();
                });
            });
        } else {
            const chapNum = Number(TpState.chapter);
            const summary = window.getChapterSummary(TpState.book, chapNum);
            if (!summary) {
                chapterSummaryCard.style.display = 'none';
                return;
            }
            const cHeb = numberToHebrew(chapNum);
            chapterSummaryCard.style.display = '';
            chapterSummaryCard.innerHTML = `
                <div class="tp-chapter-summary-header">
                    <div class="tp-chapter-summary-title">
                        <i class="fa-solid fa-align-right"></i>
                        <span>תקציר פרק ${cHeb} — ${tpEscapeHtml(TpState.book)}</span>
                    </div>
                    <button type="button" id="tp-chapter-summary-toggle-btn" class="tp-chip-btn tp-chapter-summary-toggle" aria-expanded="${!isCollapsed}">
                        <i class="fa-solid fa-chevron-${isCollapsed ? 'down' : 'up'}"></i>
                        <span>${isCollapsed ? 'הצג תקציר' : 'הסתר תקציר'}</span>
                    </button>
                </div>
                <p class="tp-chapter-summary-body">${tpEscapeHtml(summary)}</p>
            `;
        }

        const toggleBtn = chapterSummaryCard.querySelector('#tp-chapter-summary-toggle-btn');
        if (toggleBtn) {
            toggleBtn.addEventListener('click', () => {
                TpState.summaryCollapsed = !TpState.summaryCollapsed;
                saveDisplayPrefs();
                renderChapterSummaryCard();
            });
        }
    }

    function renderChapterMitzvotCard() {
        if (!mitzvotCard || typeof window.getMitzvotByChapter !== 'function' || typeof window.renderSeferHaChinuchList !== 'function') {
            if (mitzvotCard) mitzvotCard.style.display = 'none';
            return;
        }
        const mitzvot = window.getMitzvotByChapter(TpState.book, TpState.chapter);
        if (!mitzvot || mitzvot.length === 0) {
            mitzvotCard.style.display = 'none';
            return;
        }

        const asehCount = mitzvot.filter(m => m.type === 'aseh').length;
        const loCount = mitzvot.length - asehCount;
        const isCollapsed = Boolean(TpState.mitzvotCollapsed);
        const scopeLabel = TpState.chapter === 'all'
            ? `ספר ${TpState.book}`
            : `${TpState.book} פרק ${numberToHebrew(Number(TpState.chapter))}`;

        mitzvotCard.style.display = '';
        mitzvotCard.classList.toggle('is-collapsed', isCollapsed);
        mitzvotCard.innerHTML = `
            <div class="tp-mitzvot-header">
                <div class="tp-mitzvot-title">
                    <i class="fa-solid fa-scale-balanced"></i>
                    <span>ספר החינוך • מצוות ב${tpEscapeHtml(scopeLabel)} (${mitzvot.length})</span>
                    <div class="tp-mitzvot-summary-badges">
                        ${asehCount > 0 ? `<span class="tp-mitzvah-badge is-aseh">${asehCount} עשה</span>` : ''}
                        ${loCount > 0 ? `<span class="tp-mitzvah-badge is-lo-taaseh">${loCount} לא תעשה</span>` : ''}
                    </div>
                </div>
                <button type="button" id="tp-mitzvot-toggle-btn" class="tp-chip-btn tp-chapter-summary-toggle" aria-expanded="${!isCollapsed}">
                    <i class="fa-solid fa-chevron-${isCollapsed ? 'down' : 'up'}"></i>
                    <span>${isCollapsed ? 'הצג מצוות' : 'הסתר מצוות'}</span>
                </button>
            </div>
            <div id="tp-mitzvot-items-list" class="tp-mitzvot-items-list"></div>
        `;

        const listEl = mitzvotCard.querySelector('#tp-mitzvot-items-list');
        window.renderSeferHaChinuchList(listEl, mitzvot, { withNikud: TpState.withNikud });

        const toggleBtn = mitzvotCard.querySelector('#tp-mitzvot-toggle-btn');
        if (toggleBtn) {
            toggleBtn.addEventListener('click', () => {
                TpState.mitzvotCollapsed = !TpState.mitzvotCollapsed;
                saveDisplayPrefs();
                renderChapterMitzvotCard();
            });
        }
    }

    function renderMitzvotBrowserPanel() {
        if (!mitzvotBrowserPanel) return;
        mitzvotBrowserPanel.style.display = TpState.mitzvotBrowserOpen ? 'block' : 'none';
        if (!TpState.mitzvotBrowserOpen || !Array.isArray(window.SeferHaChinuchIndex)) return;

        const stripN = s => String(s || '').replace(/[\u0591-\u05C7]/g, '');
        const q = stripN(TpState.mitzvotSearch || '').trim();
        const filtered = window.SeferHaChinuchIndex.filter(m => {
            if (TpState.mitzvotTypeFilter !== 'all' && m.type !== TpState.mitzvotTypeFilter) return false;
            if (TpState.mitzvotBookFilter !== 'all' && m.bookHeb !== TpState.mitzvotBookFilter) return false;
            if (q) {
                const hay = `${m.num} ${numberToHebrew(m.num)} ${stripN(m.title)} ${m.parasha} ${m.sourceRefHeb} ${m.excerpt}`;
                if (!hay.includes(q)) return false;
            }
            return true;
        });

        const totalFiltered = filtered.length;
        const maxShow = 60;
        const shown = filtered.slice(0, maxShow);

        mitzvotBrowserPanel.innerHTML = `
            <div class="tp-tags-browser-header">
                <div class="tp-tags-browser-title">
                    <i class="fa-solid fa-scale-balanced" style="color: var(--accent-simple);"></i>
                    <span>ספר החינוך — דפדוף וחיפוש בתרי״ג מצוות (${totalFiltered} תוצאות)</span>
                </div>
                <button type="button" id="tp-mitzvot-close-btn" class="tp-chip-btn" style="padding: 0.25rem 0.65rem; font-size: 0.8rem;">
                    <i class="fa-solid fa-xmark"></i> סגור
                </button>
            </div>
            <div class="tp-mitzvot-browser-controls">
                <input type="text" id="tp-mitzvot-search-input" class="tp-mitzvot-search-input" placeholder="חיפוש לפי שם מצווה, פרשה, מספר או תוכן..." value="${tpEscapeHtml(TpState.mitzvotSearch)}">
                <div class="tp-tags-scope-toggle" role="group" aria-label="סוג מצווה">
                    <button type="button" class="tp-tags-scope-btn${TpState.mitzvotTypeFilter === 'all' ? ' active' : ''}" data-mtype="all">הכל (613)</button>
                    <button type="button" class="tp-tags-scope-btn${TpState.mitzvotTypeFilter === 'aseh' ? ' active' : ''}" data-mtype="aseh">מצוות עשה</button>
                    <button type="button" class="tp-tags-scope-btn${TpState.mitzvotTypeFilter === 'lo_taaseh' ? ' active' : ''}" data-mtype="lo_taaseh">לא תעשה</button>
                </div>
                <select id="tp-mitzvot-book-select" class="tp-mitzvot-book-select" aria-label="סינון לפי חומש">
                    <option value="all"${TpState.mitzvotBookFilter === 'all' ? ' selected' : ''}>כל החומשים</option>
                    <option value="בראשית"${TpState.mitzvotBookFilter === 'בראשית' ? ' selected' : ''}>בראשית</option>
                    <option value="שמות"${TpState.mitzvotBookFilter === 'שמות' ? ' selected' : ''}>שמות</option>
                    <option value="ויקרא"${TpState.mitzvotBookFilter === 'ויקרא' ? ' selected' : ''}>ויקרא</option>
                    <option value="במדבר"${TpState.mitzvotBookFilter === 'במדבר' ? ' selected' : ''}>במדבר</option>
                    <option value="דברים"${TpState.mitzvotBookFilter === 'דברים' ? ' selected' : ''}>דברים</option>
                </select>
            </div>
            ${totalFiltered > maxShow ? `<div style="font-size: 0.8rem; color: var(--text-muted); margin-bottom: 0.5rem;">מוצגות ${maxShow} המצוות הראשונות מתוך ${totalFiltered} — ניתן למקד בחיפוש או בסינון חומש.</div>` : ''}
            <div id="tp-mitzvot-browser-results" class="tp-mitzvot-browser-results"></div>
        `;

        const resultsEl = mitzvotBrowserPanel.querySelector('#tp-mitzvot-browser-results');
        window.renderSeferHaChinuchList(resultsEl, shown, {
            withNikud: TpState.withNikud,
            onJumpToChapter: (targetBook, targetChap) => {
                TpState.book = targetBook;
                if (bookSelect) bookSelect.value = targetBook;
                updateChapterSelect();
                TpState.chapter = targetChap;
                if (chapterSelect) chapterSelect.value = String(targetChap);
                TpState.addingCustomTag = false;
                recordBookVisit(targetBook, targetChap, true);
                renderView();
                if (mitzvotCard) mitzvotCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
        });

        const searchEl = mitzvotBrowserPanel.querySelector('#tp-mitzvot-search-input');
        if (searchEl) {
            searchEl.addEventListener('input', (e) => {
                const pos = e.target.selectionStart;
                TpState.mitzvotSearch = e.target.value;
                renderMitzvotBrowserPanel();
                const nextInp = document.getElementById('tp-mitzvot-search-input');
                if (nextInp) {
                    nextInp.focus();
                    if (typeof pos === 'number') nextInp.setSelectionRange(pos, pos);
                }
            });
        }

        mitzvotBrowserPanel.querySelectorAll('[data-mtype]').forEach(btn => {
            btn.addEventListener('click', () => {
                TpState.mitzvotTypeFilter = btn.getAttribute('data-mtype');
                renderMitzvotBrowserPanel();
            });
        });

        const bookFilterEl = mitzvotBrowserPanel.querySelector('#tp-mitzvot-book-select');
        if (bookFilterEl) {
            bookFilterEl.addEventListener('change', () => {
                TpState.mitzvotBookFilter = bookFilterEl.value;
                renderMitzvotBrowserPanel();
            });
        }

        const closeBtn = mitzvotBrowserPanel.querySelector('#tp-mitzvot-close-btn');
        if (closeBtn) {
            closeBtn.addEventListener('click', () => {
                TpState.mitzvotBrowserOpen = false;
                if (mitzvotBrowserBtn) {
                    mitzvotBrowserBtn.classList.remove('active');
                    mitzvotBrowserBtn.setAttribute('aria-pressed', 'false');
                }
                mitzvotBrowserPanel.style.display = 'none';
            });
        }
    }

    // Main Render Function
    function renderView() {
        if (!State.tanakhVerses || State.tanakhVerses.length === 0) {
            textContent.innerHTML = '<div style="text-align: center; padding: 2rem;">טוען את מאגר התנ"ך...</div>';
            return;
        }

        updateMarkReadBtn();
        updateTagsBrowserBtn();
        renderStartedBooksUI();
        renderChapterPills();
        applyTypographyClasses();

        const verses = getVisibleVerses();
        const allBookVerses = State.tanakhVerses.filter(v => v.bookHeb === TpState.book && (TpState.chapter === 'all' || v.chapter === TpState.chapter));
        renderStatsRibbon(verses.length, allBookVerses.length);
        renderChapterTagsBar();
        renderChapterSummaryCard();
        renderChapterMitzvotCard();
        if (TpState.tagsBrowserOpen) {
            renderTagsBrowserPanel();
        }
        if (TpState.mitzvotBrowserOpen) {
            renderMitzvotBrowserPanel();
        }
        renderTimelinePanel();

        if (verses.length === 0) {
            textContent.innerHTML = `
                <div class="tp-notice-box">
                    <div style="font-size: 1.8rem; margin-bottom: 0.5rem; color: var(--accent-gold);"><i class="fa-solid fa-magnifying-glass"></i></div>
                    <div style="font-weight: bold; font-size: 1.15rem; margin-bottom: 0.5rem;">לא נמצאו פסוקים תואמים</div>
                    לא נמצאו פסוקים בספר ${TpState.book} ${TpState.chapter !== 'all' ? `פרק ${numberToHebrew(TpState.chapter)}` : ''} התואמים את החיפוש "${TpState.searchQuery}".
                </div>
            `;
            return;
        }

        const hasPeshat = isPeshatAvailable(TpState.book);
        const showP = TpState.showPeshat && hasPeshat;
        const showS = TpState.showSimple && hasPeshat;
        const showM = TpState.showMikra || (!showP && !showS);
        const activeCols = (showM ? 1 : 0) + (showP ? 1 : 0) + (showS ? 1 : 0);
        const colsClass = `cols-${activeCols}`;
        if (window.ReaderWidthEngine) {
            const tpMount = document.getElementById('tp-width-toolbar-mount');
            window.ReaderWidthEngine.setActiveCols(viewSection, tpMount, 'tanakh_peshat', activeCols);
        }

        const prepareVerseData = (v) => {
            const vKey = `${v.chapter}_${v.verse}`;
            const rawMikra = TpState.withNikud ? v.originalText : v.cleanText;
            const mikraText = TpState.searchQuery ? highlightQuery(rawMikra, TpState.searchQuery) : rawMikra;
            const vNum = numberToHebrew(v.verse);
            const cNum = numberToHebrew(v.chapter);
            const rawPeshat = hasPeshat ? getVersePeshat(v) : '';
            const layers = parsePeshatLayers(rawPeshat);
            const peshatText = showP ? (TpState.searchQuery ? highlightQuery(layers.literal || '', TpState.searchQuery) : (layers.literal || '')) : '';
            const simpleText = showS ? (TpState.searchQuery ? highlightQuery(layers.simple || '', TpState.searchQuery) : (layers.simple || '')) : '';
            return { vKey, mikraText, vNum, cNum, rawPeshat, peshatText, simpleText };
        };

        textContent.innerHTML = '';

        if (TpState.layout === 'aligned') {
            const table = document.createElement('div');
            table.className = `tp-aligned-table is-${colsClass}`;

            const header = document.createElement('div');
            header.className = `tp-aligned-header ${colsClass}`;
            header.innerHTML = `
                ${showM ? `
                <div class="tp-aligned-th">
                    <span><i class="fa-solid fa-book-bible"></i> הטקסט המקראי</span>
                    <span style="font-size: 0.8rem; font-weight: normal; opacity: 0.8;">(לשון המקרא)</span>
                </div>` : ''}
                ${showP ? `
                <div class="tp-aligned-th">
                    <span><i class="fa-solid fa-feather-pointed"></i> ביאור הפשט</span>
                    <span style="font-size: 0.8rem; font-weight: normal; opacity: 0.8;">(עברית בהירה)</span>
                </div>` : ''}
                ${showS ? `
                <div class="tp-aligned-th tp-aligned-th-simple">
                    <span><i class="fa-solid fa-lightbulb"></i> במילים פשוטות</span>
                    <span style="font-size: 0.8rem; font-weight: normal; opacity: 0.85; color: var(--text-primary);">(הסבר פשוט)</span>
                </div>` : ''}
            `;
            table.appendChild(header);

            verses.forEach(v => {
                const { vKey, mikraText, vNum, cNum, peshatText, simpleText } = prepareVerseData(v);
                if (TpState.chapter === 'all' && v.verse === 1) {
                    const banner = document.createElement('div');
                    banner.className = 'tp-aligned-chapter-banner';
                    banner.textContent = `פרק ${cNum}`;
                    table.appendChild(banner);
                }

                const vNumPrefix = TpState.showVerseNumbers ? `<span class="tp-verse-num">(${vNum})</span>` : '';
                const row = document.createElement('div');
                row.className = `tp-aligned-row ${colsClass}`;
                row.setAttribute('data-vkey', vKey);

                let rowHtml = '';
                if (showM) {
                    rowHtml += `<div class="tp-aligned-cell tp-aligned-cell-mikra">${vNumPrefix}<div style="flex: 1;">${mikraText}</div></div>`;
                }
                if (showP) {
                    rowHtml += `<div class="tp-aligned-cell tp-aligned-cell-peshat">${vNumPrefix}<div style="flex: 1;">${peshatText || '<span style="color: var(--text-muted); font-style: italic;">—</span>'}</div></div>`;
                }
                if (showS) {
                    rowHtml += `<div class="tp-aligned-cell tp-aligned-cell-simple">${vNumPrefix}<div style="flex: 1;">${simpleText || '<span style="color: var(--text-muted); font-style: italic;">—</span>'}</div></div>`;
                }
                row.innerHTML = rowHtml;
                row.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (window.VerseMarksEngine) {
                        window.VerseMarksEngine.handleVerseClick(e, v, textContent, vKey, showDetail, row, updateTpMarkCounter);
                    } else {
                        showDetail(v, row);
                    }
                });
                table.appendChild(row);
            });

            textContent.appendChild(table);
        } else if (TpState.layout === 'continuous' || TpState.layout === 'continuous3') {
            const isTriplets = TpState.layout === 'continuous3';
            const modeBadge = isTriplets ? '(רציף שלשות)' : '(רציף)';
            const grid = document.createElement('div');
            grid.className = `tp-continuous-grid ${colsClass}${isTriplets ? ' tp-continuous-triplets' : ''}`;

            const createContCol = (colClass, headerHtml) => {
                const col = document.createElement('div');
                col.className = `tp-continuous-col ${colClass}`;
                col.innerHTML = `<div class="tp-continuous-col-header">${headerHtml}</div>`;
                const flow = document.createElement('div');
                flow.className = 'tp-continuous-flow';
                col.appendChild(flow);
                return { col, flow };
            };

            const mikraCol = showM ? createContCol('tp-continuous-col-mikra', `<span><i class="fa-solid fa-book-bible"></i> הטקסט המקראי</span><span style="font-size: 0.82rem; font-weight: normal; opacity: 0.8;">${modeBadge}</span>`) : null;
            const peshatCol = showP ? createContCol('tp-continuous-col-peshat', `<span><i class="fa-solid fa-feather-pointed"></i> ביאור הפשט</span><span style="font-size: 0.82rem; font-weight: normal; opacity: 0.8;">${modeBadge}</span>`) : null;
            const simpleCol = showS ? createContCol('tp-continuous-col-simple', `<span><i class="fa-solid fa-lightbulb"></i> במילים פשוטות</span><span style="font-size: 0.82rem; font-weight: normal; opacity: 0.85; color: var(--text-primary);">${modeBadge}</span>`) : null;

            let tripletCount = 0;
            let tripletM = null, tripletP = null, tripletS = null;
            verses.forEach((v, idx) => {
                const { vKey, mikraText, vNum, cNum, peshatText, simpleText } = prepareVerseData(v);

                if (TpState.chapter === 'all' && v.verse === 1) {
                    tripletCount = 0;
                    tripletM = null;
                    tripletP = null;
                    tripletS = null;
                    const addChapHead = (flow) => {
                        const h = document.createElement('span');
                        h.className = 'tp-cont-chapter-heading';
                        h.textContent = `פרק ${cNum}`;
                        flow.appendChild(h);
                    };
                    if (mikraCol) addChapHead(mikraCol.flow);
                    if (peshatCol) addChapHead(peshatCol.flow);
                    if (simpleCol) addChapHead(simpleCol.flow);
                }

                if (isTriplets && (tripletCount === 0 || tripletCount >= 3)) {
                    tripletCount = 0;
                    if (mikraCol) {
                        tripletM = document.createElement('div');
                        tripletM.className = 'tp-cont-triplet-group';
                        mikraCol.flow.appendChild(tripletM);
                    }
                    if (peshatCol) {
                        tripletP = document.createElement('div');
                        tripletP.className = 'tp-cont-triplet-group';
                        peshatCol.flow.appendChild(tripletP);
                    }
                    if (simpleCol) {
                        tripletS = document.createElement('div');
                        tripletS.className = 'tp-cont-triplet-group';
                        simpleCol.flow.appendChild(tripletS);
                    }
                }

                const targetM = isTriplets ? tripletM : (mikraCol ? mikraCol.flow : null);
                const targetP = isTriplets ? tripletP : (peshatCol ? peshatCol.flow : null);
                const targetS = isTriplets ? tripletS : (simpleCol ? simpleCol.flow : null);
                const needSpace = isTriplets ? tripletCount > 0 : (idx > 0);

                const vNumInline = TpState.showVerseNumbers ? `<span class="tp-verse-num-inline">(${vNum})</span>` : '';

                let spanM = null;
                if (mikraCol) {
                    spanM = document.createElement('span');
                    spanM.className = 'tp-cont-verse tp-cont-verse-mikra';
                    spanM.setAttribute('data-vkey', vKey);
                    spanM.innerHTML = `${vNumInline}${mikraText}`;
                    if (needSpace) targetM.appendChild(document.createTextNode(' '));
                    targetM.appendChild(spanM);
                }

                let spanP = null;
                if (peshatCol) {
                    spanP = document.createElement('span');
                    spanP.className = 'tp-cont-verse tp-cont-verse-peshat';
                    spanP.setAttribute('data-vkey', vKey);
                    spanP.innerHTML = `${vNumInline}${peshatText || '—'}`;
                    if (needSpace) targetP.appendChild(document.createTextNode(' '));
                    targetP.appendChild(spanP);
                }

                let spanS = null;
                if (simpleCol) {
                    spanS = document.createElement('span');
                    spanS.className = 'tp-cont-verse tp-cont-verse-simple';
                    spanS.setAttribute('data-vkey', vKey);
                    spanS.innerHTML = `${vNumInline}${simpleText || '—'}`;
                    if (needSpace) targetS.appendChild(document.createTextNode(' '));
                    targetS.appendChild(spanS);
                }

                if (isTriplets) tripletCount++;
                bindSyncedVerseGroup([spanM, spanP, spanS], v, spanM || spanP || spanS);
            });

            if (mikraCol) grid.appendChild(mikraCol.col);
            if (peshatCol) grid.appendChild(peshatCol.col);
            if (simpleCol) grid.appendChild(simpleCol.col);
            textContent.appendChild(grid);
        } else if (TpState.layout === 'split') {
            const splitContainer = document.createElement('div');
            splitContainer.className = `tp-split-container ${colsClass}`;

            let colMikra = null;
            let colMikraBody = null;
            if (showM) {
                colMikra = document.createElement('div');
                colMikra.className = 'tp-split-column';
                colMikra.innerHTML = `
                    <div class="tp-split-col-header">
                        <span><i class="fa-solid fa-book-bible"></i> הטקסט המקראי</span>
                        <span style="font-size: 0.85rem; font-weight: normal; opacity: 0.85;">(לשון המקרא)</span>
                    </div>
                `;
                colMikraBody = document.createElement('div');
                colMikraBody.className = 'tp-split-col-body';
                colMikra.appendChild(colMikraBody);
            }

            let colPeshat = null;
            let colPeshatBody = null;
            if (showP) {
                colPeshat = document.createElement('div');
                colPeshat.className = 'tp-split-column';
                colPeshat.innerHTML = `
                    <div class="tp-split-col-header">
                        <span><i class="fa-solid fa-feather-pointed"></i> ביאור הפשט</span>
                        <span style="font-size: 0.85rem; font-weight: normal; opacity: 0.85;">(עברית מודרנית ובהירה)</span>
                    </div>
                `;
                colPeshatBody = document.createElement('div');
                colPeshatBody.className = 'tp-split-col-body';
                colPeshat.appendChild(colPeshatBody);
            }

            let colSimple = null;
            let colSimpleBody = null;
            if (showS) {
                colSimple = document.createElement('div');
                colSimple.className = 'tp-split-column tp-split-column-simple';
                colSimple.innerHTML = `
                    <div class="tp-split-col-header tp-col-simple-header">
                        <span><i class="fa-solid fa-lightbulb"></i> במילים פשוטות</span>
                        <span style="font-size: 0.85rem; font-weight: normal; opacity: 0.85; color: var(--text-primary);">(הסבר פשוט לכל אדם)</span>
                    </div>
                `;
                colSimpleBody = document.createElement('div');
                colSimpleBody.className = 'tp-split-col-body';
                colSimple.appendChild(colSimpleBody);
            }

            verses.forEach(v => {
                const { vKey, mikraText, vNum, cNum, peshatText, simpleText } = prepareVerseData(v);
                const vNumPrefix = TpState.showVerseNumbers ? `<span class="tp-verse-num">(${vNum})</span>` : '';
                const chapterPrefix = TpState.chapter === 'all' && v.verse === 1 ? `<div style="font-weight: bold; color: var(--accent-gold); font-size: 1rem; margin: 0.8rem 0 0.3rem 0; padding-bottom: 0.2rem; border-bottom: 1px solid var(--border-gold);">פרק ${cNum}</div>` : '';

                let divM = null;
                if (colMikraBody) {
                    divM = document.createElement('div');
                    divM.className = 'tp-split-verse-item';
                    divM.setAttribute('data-vkey', vKey);
                    divM.innerHTML = `${vNumPrefix}<div style="flex: 1;">${mikraText}</div>`;
                    if (chapterPrefix) {
                        const cDiv = document.createElement('div');
                        cDiv.innerHTML = chapterPrefix;
                        colMikraBody.appendChild(cDiv);
                    }
                    colMikraBody.appendChild(divM);
                }

                let divP = null;
                if (colPeshatBody) {
                    divP = document.createElement('div');
                    divP.className = 'tp-split-peshat-item';
                    divP.setAttribute('data-vkey', vKey);
                    divP.innerHTML = `${vNumPrefix}<div style="flex: 1;">${peshatText || '<span style="color: var(--text-muted); font-style: italic;">אין ביאור זמין לפסוק זה</span>'}</div>`;
                    if (chapterPrefix) {
                        const cDivP = document.createElement('div');
                        cDivP.innerHTML = chapterPrefix;
                        colPeshatBody.appendChild(cDivP);
                    }
                    colPeshatBody.appendChild(divP);
                }

                let divS = null;
                if (colSimpleBody) {
                    divS = document.createElement('div');
                    divS.className = 'tp-split-simple-item';
                    divS.setAttribute('data-vkey', vKey);
                    divS.innerHTML = `${vNumPrefix}<div style="flex: 1;">${simpleText || '<span style="color: var(--text-muted); font-style: italic; font-size: 0.88em;">—</span>'}</div>`;
                    if (chapterPrefix) {
                        const cDivS = document.createElement('div');
                        cDivS.innerHTML = chapterPrefix;
                        colSimpleBody.appendChild(cDivS);
                    }
                    colSimpleBody.appendChild(divS);
                }

                bindSyncedVerseGroup([divM, divP, divS], v, divM || divP || divS);
            });

            if (colMikra) splitContainer.appendChild(colMikra);
            if (colPeshat) splitContainer.appendChild(colPeshat);
            if (colSimple) splitContainer.appendChild(colSimple);
            textContent.appendChild(splitContainer);
        } else {
            // Cards / Rows layout: each verse is a card
            const rowsContainer = document.createElement('div');
            rowsContainer.className = 'tp-rows-container';

            verses.forEach(v => {
                const { vKey, mikraText, vNum, cNum, rawPeshat, peshatText, simpleText } = prepareVerseData(v);
                const card = document.createElement('div');
                card.className = 'tp-row-card';
                card.setAttribute('data-vkey', vKey);

                let parashaInfo = v.parasha ? ` • פרשת ${v.parasha}` : '';
                if (v.aliyahName) parashaInfo += `, ${v.aliyahName}`;

                const mikraBlock = showM ? `
                    <div class="tp-row-mikra">
                        ${TpState.showVerseNumbers ? `<span class="tp-verse-num">(${vNum})</span> ` : ''}${mikraText}
                    </div>
                ` : '';

                const peshatBlock = showP ? `
                    <div class="tp-row-peshat">
                        <span class="tp-row-peshat-badge"><i class="fa-solid fa-feather-pointed"></i> פשט</span>
                        <div style="flex: 1;">${peshatText || '—'}</div>
                    </div>
                ` : '';

                const simpleBlock = showS ? `
                    <div class="tp-row-simple">
                        <span class="tp-row-simple-badge"><i class="fa-solid fa-lightbulb"></i> במילים פשוטות</span>
                        <div style="flex: 1;">${simpleText || '—'}</div>
                    </div>
                ` : '';

                card.innerHTML = `
                    <div class="tp-row-header">
                        <div class="tp-row-meta">
                            <i class="fa-solid fa-scroll"></i> ${v.bookHeb} פרק ${cNum} פסוק ${vNum}${parashaInfo}
                        </div>
                        <div class="tp-row-actions">
                            <button type="button" class="tp-chip-btn tp-card-copy-btn" title="העתק פסוק" style="padding: 0.15rem 0.5rem; font-size: 0.78rem; color: var(--accent-gold); border-color: var(--border-gold);">
                                <i class="fa-solid fa-copy"></i>
                            </button>
                        </div>
                    </div>
                    ${mikraBlock}
                    ${peshatBlock}
                    ${simpleBlock}
                `;

                const copyBtnCard = card.querySelector('.tp-card-copy-btn');
                if (copyBtnCard) {
                    copyBtnCard.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const src = formatVerseSource(v);
                        const layersStr = formatVerseLayerCopyText(v, rawPeshat).replace(/\n    /g, '\n');
                        window.copyPlainText(`${v.originalText} (${src})${layersStr}`, copyBtnCard);
                    });
                }

                card.addEventListener('click', (e) => {
                    if (window.VerseMarksEngine) {
                        window.VerseMarksEngine.handleVerseClick(e, v, textContent, vKey, showDetail, card, updateTpMarkCounter);
                    } else {
                        showDetail(v, card);
                    }
                });

                rowsContainer.appendChild(card);
            });

            textContent.appendChild(rowsContainer);
        }

        // End of chapter completion card
        if (TpState.chapter !== 'all' && !TpState.searchQuery) {
            const isRead = isChapterRead(TpState.book, TpState.chapter);
            const maxChap = getMaxChapter(TpState.book);
            const hasNext = TpState.chapter < maxChap;
            const cHeb = numberToHebrew(TpState.chapter);

            const endBox = document.createElement('div');
            endBox.className = 'tp-end-chapter-box';
            endBox.innerHTML = `
                <div style="display: flex; align-items: center; justify-content: center; gap: 0.6rem; font-size: 1.25rem; font-weight: bold; color: ${isRead ? '#27ae60' : 'var(--text-primary)'}; margin-bottom: 0.4rem; font-family: var(--font-serif);">
                    <i class="${isRead ? 'fa-solid fa-circle-check' : 'fa-regular fa-circle-check'}" style="color: ${isRead ? '#27ae60' : 'var(--accent-gold)'}; font-size: 1.4rem;"></i>
                    <span>סיום קריאת פרק ${cHeb} בספר ${TpState.book}</span>
                </div>
                <div style="color: var(--text-muted); font-size: 0.92rem; margin-bottom: 1.2rem;">
                    ${isRead ? 'כל הכבוד! פרק זה מסומן כעת כהושלם במעקב הקריאה האישי שלך.' : 'סיימת לקרוא את הפרק והביאור? סמן אותו כעת כדי לעקוב אחר ההתקדמות שלך בספר.'}
                </div>
                <div style="display: flex; gap: 0.75rem; justify-content: center; flex-wrap: wrap; align-items: center;">
                    <button type="button" class="tp-read-toggle-btn ${isRead ? 'read' : 'unread'}" id="tp-end-mark-btn">
                        <i class="${isRead ? 'fa-solid' : 'fa-regular'} fa-circle-check"></i>
                        <span>${isRead ? 'סומן כהושלם ✓ (לחץ לביטול)' : 'סמן כעת: קראתי את הפרק ✓'}</span>
                    </button>
                    ${hasNext ? `
                        <button type="button" class="category-tab" id="tp-end-next-btn" style="background: var(--accent-gold); color: var(--on-accent); font-weight: bold; border-color: var(--accent-gold); padding: 0.45rem 1.15rem; display: inline-flex; align-items: center; gap: 0.45rem; border-radius: 20px;">
                            <span>המשך לפרק ${numberToHebrew(TpState.chapter + 1)}</span>
                            <i class="fa-solid fa-arrow-left"></i>
                        </button>
                    ` : `
                        <span style="background: rgba(39, 174, 96, 0.15); color: #27ae60; border: 1px solid #27ae60; font-weight: bold; padding: 0.45rem 1rem; border-radius: 20px; display: inline-flex; align-items: center; gap: 0.45rem;">
                            <i class="fa-solid fa-trophy"></i> אשרייך! הגעת לסוף ספר ${TpState.book}!
                        </span>
                    `}
                </div>
            `;

            const endMarkBtn = endBox.querySelector('#tp-end-mark-btn');
            if (endMarkBtn) {
                endMarkBtn.addEventListener('click', () => {
                    toggleChapterReadStatus(TpState.book, TpState.chapter);
                    updateChapterSelect();
                    renderView();
                });
            }

            const endNextBtn = endBox.querySelector('#tp-end-next-btn');
            if (endNextBtn) {
                endNextBtn.addEventListener('click', () => {
                    if (TpState.chapter < maxChap) {
                        TpState.chapter++;
                        chapterSelect.value = TpState.chapter.toString();
                        recordBookVisit(TpState.book, TpState.chapter, true);
                        renderView();
                        const topBar = document.getElementById('tanakh-peshat-view');
                        if (topBar) topBar.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }
                });
            }

            textContent.appendChild(endBox);
        }

        tpLastRenderedVerses = verses.slice();
        if (window.VerseMarksEngine) {
            window.VerseMarksEngine.decorateContainer(textContent, tpLastRenderedVerses, (v) => `${v.chapter}_${v.verse}`, tpVmCounter);
        }

        if (window.attachTanakhPeshatChazalBadges) {
            window.attachTanakhPeshatChazalBadges(textContent, verses);
        }
    }

    // Expose render function for external calls (like nav clicks)
    window.renderTanakhPeshatView = renderView;

    if (window.VerseMarksEngine) {
        window.VerseMarksEngine.bindToolbar(
            tpMarksToolbar,
            tpVmClearBtn,
            () => tpLastRenderedVerses,
            () => renderView()
        );
    }

    const tpWidthMount = document.getElementById('tp-width-toolbar-mount');
    if (tpWidthMount && window.ReaderWidthEngine) {
        tpWidthMount.innerHTML = window.ReaderWidthEngine.renderToolbarHtml('tp', {
            colLabels: ['טור 1 (מקרא)', 'טור 2 (פשט)', 'טור 3 (פשוט)']
        });
        window.ReaderWidthEngine.bindToolbar(viewSection, tpWidthMount, 'tanakh_peshat', 3);
    }

    window.openTanakhPeshatAt = function(targetBook, targetChap) {
        if (targetBook && canonicalBooksMap.has(targetBook)) {
            TpState.book = targetBook;
            if (bookSelect) bookSelect.value = targetBook;
            updateChapterSelect();
            const chapVal = targetChap === 'all' ? 'all' : (parseInt(targetChap, 10) || 1);
            TpState.chapter = chapVal;
            if (chapterSelect) chapterSelect.value = String(chapVal);
            TpState.addingCustomTag = false;
            recordBookVisit(TpState.book, TpState.chapter, true);
        }
        const navBtn = document.querySelector('.nav-link[data-target="tanakh-peshat-view"]');
        if (navBtn) navBtn.click();
        else renderView();
    };

    // Initial setup
    syncControlsUI();
    updateChapterSelect();
    refreshTanakhBookSelectStatus();
    renderView();
}

// --- VIEW: DEDICATED SEFER HACHINUCH PAGE (613 MITZVOT + SIMPLE EXPLANATION) ---
function initSeferHaChinuchView() {
    const viewSection = document.getElementById('sefer-hachinuch-view');
    const bookSelect = document.getElementById('sh-book-select');
    const parashaSelect = document.getElementById('sh-parasha-select');
    const mitzvahSelect = document.getElementById('sh-mitzvah-select');
    const prevBtn = document.getElementById('sh-prev-btn');
    const nextBtn = document.getElementById('sh-next-btn');
    const markReadBtn = document.getElementById('sh-mark-read-btn');
    const searchInput = document.getElementById('sh-search-input');
    const searchClearBtn = document.getElementById('sh-search-clear-btn');
    const pillsBox = document.getElementById('sh-pills-box');
    const layoutAlignedBtn = document.getElementById('sh-layout-aligned');
    const layoutContinuousBtn = document.getElementById('sh-layout-continuous');
    const layoutContinuous3Btn = document.getElementById('sh-layout-continuous3');
    const layoutSplitBtn = document.getElementById('sh-layout-split');
    const layoutRowsBtn = document.getElementById('sh-layout-rows');
    const toggleOrigBtn = document.getElementById('sh-toggle-orig');
    const toggleSimpleBtn = document.getElementById('sh-toggle-simple');
    const typeAllBtn = document.getElementById('sh-type-all');
    const typeAsehBtn = document.getElementById('sh-type-aseh');
    const typeLoBtn = document.getElementById('sh-type-lo');
    const nikudWithBtn = document.getElementById('sh-nikud-with');
    const nikudWithoutBtn = document.getElementById('sh-nikud-without');
    const boldBtn = document.getElementById('sh-bold-btn');
    const fontDecBtn = document.getElementById('sh-font-dec');
    const fontIncBtn = document.getElementById('sh-font-inc');
    const fontSizeVal = document.getElementById('sh-font-size-val');
    const focusBtn = document.getElementById('sh-focus-btn');
    const focusText = document.getElementById('sh-focus-text');
    const copyBtn = document.getElementById('sh-copy-btn');
    const mitzvahBanner = document.getElementById('sh-mitzvah-banner');
    const readerContent = document.getElementById('sh-reader-content');
    const shMarksToolbar = document.getElementById('sh-marks-toolbar');
    const shVmCounter = document.getElementById('sh-vm-counter');
    const shVmClearBtn = document.getElementById('sh-vm-clear');
    let shLastRenderedItems = [];

    if (!viewSection || !mitzvahSelect || !readerContent) return;

    const SH_PREFS_KEY = 'sefer_hachinuch_display_prefs';
    const SH_READ_KEY = 'sefer_hachinuch_read_mitzvot';
    const SH_LAST_KEY = 'sefer_hachinuch_last_mitzvah';

    const ShState = {
        bookFilter: 'all',
        parashaFilter: 'all',
        typeFilter: 'all', // 'all' | 'aseh' | 'lo_taaseh'
        searchQuery: '',
        currentNum: 1,
        layout: 'aligned', // 'aligned' | 'stacked'
        showOrig: true,
        showSimple: true,
        withNikud: true,
        fontSize: 19,
        isBold: false,
        focusMode: false
    };

    const esc = s => String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const stripN = s => String(s || '').replace(/[\u0591-\u05C7]/g, '');

    function loadShPrefs() {
        try {
            const raw = localStorage.getItem(SH_PREFS_KEY);
            if (raw) {
                const s = JSON.parse(raw);
                if (s.layout === 'stacked') s.layout = 'rows';
                if (['aligned', 'continuous', 'continuous3', 'split', 'rows'].includes(s.layout)) ShState.layout = s.layout;
                if (typeof s.showOrig === 'boolean') ShState.showOrig = s.showOrig;
                if (typeof s.showSimple === 'boolean') ShState.showSimple = s.showSimple;
                if (typeof s.withNikud === 'boolean') ShState.withNikud = s.withNikud;
                if (typeof s.fontSize === 'number' && s.fontSize >= 14 && s.fontSize <= 34) ShState.fontSize = s.fontSize;
                if (typeof s.isBold === 'boolean') ShState.isBold = s.isBold;
            }
        } catch (e) {}
        try {
            const last = parseInt(localStorage.getItem(SH_LAST_KEY), 10);
            if (!isNaN(last) && last >= 1 && last <= 613) {
                ShState.currentNum = last;
            }
        } catch (e) {}
    }

    function saveShPrefs() {
        try {
            localStorage.setItem(SH_PREFS_KEY, JSON.stringify({
                layout: ShState.layout,
                showOrig: ShState.showOrig,
                showSimple: ShState.showSimple,
                withNikud: ShState.withNikud,
                fontSize: ShState.fontSize,
                isBold: ShState.isBold
            }));
        } catch (e) {}
    }

    function saveShLast() {
        try {
            localStorage.setItem(SH_LAST_KEY, String(ShState.currentNum));
        } catch (e) {}
        if (window.StartedBooksHub) {
            window.StartedBooksHub.recordKabbalahVisit('sefer_hachinuch', { mitzvahNum: ShState.currentNum });
        }
    }

    function getReadMap() {
        try {
            const raw = localStorage.getItem(SH_READ_KEY);
            const p = raw ? JSON.parse(raw) : {};
            return p && typeof p === 'object' ? p : {};
        } catch (e) {
            return {};
        }
    }

    function isMitzvahRead(num) {
        return !!getReadMap()[String(num)];
    }

    function toggleMitzvahRead(num) {
        const m = getReadMap();
        const k = String(num);
        if (m[k]) delete m[k];
        else m[k] = true;
        try {
            localStorage.setItem(SH_READ_KEY, JSON.stringify(m));
        } catch (e) {}
        return !!m[k];
    }

    function getSectionLabel(paraIdx, totalParas, plainText) {
        if (paraIdx === 0) return 'הגדרת המצווה ומקורה';
        const head = stripN(plainText || '').slice(0, 65);
        if (head.includes('משרש') || head.includes('שרש') || head.includes('שורש')) return 'משורשי המצווה';
        if (head.includes('מדינ') || head.includes('דינ')) return 'מדיני המצווה';
        if (head.includes('נוהגת')) return 'זמן, מקום והחיוב';
        if (paraIdx === totalParas - 1) return 'תחולה והלכה למעשה';
        return `סעיף ${numberToHebrew(paraIdx + 1)}`;
    }

    function getFilteredMitzvot() {
        const all = Array.isArray(window.SeferHaChinuchIndex) ? window.SeferHaChinuchIndex : [];
        const q = stripN(ShState.searchQuery || '').trim();
        return all.filter(m => {
            if (ShState.bookFilter !== 'all' && m.bookHeb !== ShState.bookFilter) return false;
            if (ShState.parashaFilter !== 'all' && m.parasha !== ShState.parashaFilter) return false;
            if (ShState.typeFilter !== 'all' && m.type !== ShState.typeFilter) return false;
            if (q) {
                const hay = `${m.num} ${numberToHebrew(m.num)} ${stripN(m.title)} ${m.parasha} ${m.sourceRefHeb} ${m.excerpt}`;
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }

    function populateParashaSelect() {
        if (!parashaSelect) return;
        const all = Array.isArray(window.SeferHaChinuchIndex) ? window.SeferHaChinuchIndex : [];
        const seen = [];
        all.forEach(m => {
            if (ShState.bookFilter !== 'all' && m.bookHeb !== ShState.bookFilter) return;
            if (!seen.includes(m.parasha)) seen.push(m.parasha);
        });
        parashaSelect.innerHTML = `<option value="all">כל הפרשות (${seen.length})</option>` +
            seen.map(p => `<option value="${esc(p)}"${ShState.parashaFilter === p ? ' selected' : ''}>פרשת ${esc(p)}</option>`).join('');
        if (ShState.parashaFilter !== 'all' && !seen.includes(ShState.parashaFilter)) {
            ShState.parashaFilter = 'all';
            parashaSelect.value = 'all';
        }
    }

    function populateMitzvahSelect(filtered) {
        if (!mitzvahSelect) return;
        if (!filtered || filtered.length === 0) {
            mitzvahSelect.innerHTML = '<option value="">לא נמצאו מצוות</option>';
            return;
        }
        if (!filtered.some(m => m.num === ShState.currentNum)) {
            ShState.currentNum = filtered[0].num;
            saveShLast();
        }
        mitzvahSelect.innerHTML = filtered.map(m => {
            const numH = numberToHebrew(m.num);
            const t = ShState.withNikud ? m.title : stripN(m.title);
            const readTick = isMitzvahRead(m.num) ? ' ✓' : '';
            return `<option value="${m.num}"${m.num === ShState.currentNum ? ' selected' : ''}>${esc(numH)} (${m.num}) — ${esc(t)}${readTick}</option>`;
        }).join('');
    }

    function renderShPills(filtered) {
        if (!pillsBox) return;
        const all = Array.isArray(window.SeferHaChinuchIndex) ? window.SeferHaChinuchIndex : [];
        const readMap = getReadMap();
        const totalRead = all.filter(m => readMap[String(m.num)]).length;
        const pct = all.length > 0 ? Math.round((totalRead / all.length) * 100) : 0;

        const pillPool = filtered;
        const poolLabel = `${filtered.length} מצוות בתצוגה`;
        const poolRead = pillPool.filter(m => readMap[String(m.num)]).length;

        const pillsHtml = pillPool.map(m => {
            const read = !!readMap[String(m.num)];
            const active = m.num === ShState.currentNum;
            const classes = ['tp-ch-pill'];
            if (read) classes.push('completed');
            if (active) classes.push('active');
            return `<button type="button" class="${classes.join(' ')}" data-sh-num="${m.num}" title="מצווה ${esc(numberToHebrew(m.num))} (${m.num}): ${esc(stripN(m.title))} — פרשת ${esc(m.parasha)}">
                <span>${esc(numberToHebrew(m.num))}</span>
                ${read ? '<i class="fa-solid fa-check" style="font-size: 0.7rem; margin-right: 0.2rem;"></i>' : ''}
            </button>`;
        }).join('');

        pillsBox.innerHTML = `
            <div class="tp-chapter-pills-header">
                <div style="display: flex; align-items: center; gap: 0.55rem; flex-wrap: wrap;">
                    <i class="fa-solid fa-scale-balanced" style="color: #27ae60;"></i>
                    <strong style="color: var(--text-primary);">התקדמות בתרי״ג מצוות</strong>
                    <span style="color: var(--text-muted); font-size: 0.85rem;">(${esc(poolLabel)} • נלמדו ${poolRead}/${pillPool.length})</span>
                    <span style="background: rgba(39, 174, 96, 0.15); color: #27ae60; border: 1px solid #27ae60; padding: 0.15rem 0.65rem; border-radius: 12px; font-weight: bold; font-size: 0.8rem;">
                        סה״כ: ${totalRead}/${all.length} (${pct}%)
                    </span>
                </div>
                <div style="display: flex; align-items: center; gap: 0.5rem;">
                    <div class="tp-progress-bar-wrap" style="width: 180px;" title="${pct}% נלמדו">
                        <div class="tp-progress-bar-fill" style="width: ${pct}%;"></div>
                    </div>
                    <span style="font-size: 0.8rem; font-weight: 700; color: var(--text-muted); min-width: 2.4rem; text-align: left;">${pct}%</span>
                </div>
            </div>
            <div class="tp-chapter-pills-list sh-all-pills-scroll">${pillsHtml}</div>
        `;

        pillsBox.querySelectorAll('[data-sh-num]').forEach(btn => {
            btn.addEventListener('click', () => {
                const n = parseInt(btn.getAttribute('data-sh-num'), 10);
                if (!isNaN(n)) {
                    ShState.currentNum = n;
                    saveShLast();
                    renderShView();
                }
            });
        });
    }

    function syncShControls() {
        [
            [layoutAlignedBtn, 'aligned'],
            [layoutContinuousBtn, 'continuous'],
            [layoutContinuous3Btn, 'continuous3'],
            [layoutSplitBtn, 'split'],
            [layoutRowsBtn, 'rows']
        ].forEach(([btn, mode]) => {
            if (btn) btn.classList.toggle('active', ShState.layout === mode);
        });

        const setLayerUI = (btn, on) => {
            if (!btn) return;
            btn.classList.toggle('active', on);
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
            const st = btn.querySelector('.tp-layer-state');
            if (st) st.textContent = on ? 'מוצג' : 'מוסתר';
        };
        setLayerUI(toggleOrigBtn, ShState.showOrig);
        setLayerUI(toggleSimpleBtn, ShState.showSimple);

        if (typeAllBtn) typeAllBtn.classList.toggle('active', ShState.typeFilter === 'all');
        if (typeAsehBtn) typeAsehBtn.classList.toggle('active', ShState.typeFilter === 'aseh');
        if (typeLoBtn) typeLoBtn.classList.toggle('active', ShState.typeFilter === 'lo_taaseh');

        if (nikudWithBtn) nikudWithBtn.classList.toggle('active', ShState.withNikud);
        if (nikudWithoutBtn) nikudWithoutBtn.classList.toggle('active', !ShState.withNikud);

        if (boldBtn) {
            boldBtn.classList.toggle('active', ShState.isBold);
            boldBtn.setAttribute('aria-pressed', ShState.isBold ? 'true' : 'false');
        }
        if (fontSizeVal) fontSizeVal.textContent = String(ShState.fontSize);
        if (readerContent) {
            readerContent.style.fontSize = `${ShState.fontSize}px`;
            readerContent.classList.toggle('sh-bold', ShState.isBold);
            readerContent.classList.toggle('tp-bold-mode', ShState.isBold);
        }
        if (focusBtn) {
            focusBtn.classList.toggle('active', ShState.focusMode);
            focusBtn.setAttribute('aria-pressed', ShState.focusMode ? 'true' : 'false');
        }
        if (focusText) focusText.textContent = ShState.focusMode ? 'צא מקריאה נקייה' : 'קריאה נקייה';
        viewSection.classList.toggle('tp-focus-mode', ShState.focusMode);

        if (markReadBtn) {
            const read = isMitzvahRead(ShState.currentNum);
            markReadBtn.classList.toggle('read', read);
            markReadBtn.classList.toggle('unread', !read);
            markReadBtn.innerHTML = read
                ? '<i class="fa-solid fa-circle-check"></i> <span>נלמדה ✓ (בטל)</span>'
                : '<i class="fa-regular fa-circle-check"></i> <span>למדתי מצווה זו</span>';
        }
    }

    function renderShView() {
        const filtered = getFilteredMitzvot();
        populateMitzvahSelect(filtered);
        syncShControls();
        renderShPills(filtered);

        if (!filtered || filtered.length === 0) {
            if (mitzvahBanner) mitzvahBanner.style.display = 'none';
            readerContent.innerHTML = '<div class="tp-notice-box">לא נמצאו מצוות תואמות לסינון או לחיפוש הנוכחי.</div>';
            return;
        }

        const m = filtered.find(x => x.num === ShState.currentNum) || filtered[0];
        const numHeb = numberToHebrew(m.num);
        const typeCls = m.type === 'aseh' ? 'is-aseh' : 'is-lo-taaseh';
        const typeLabel = m.type === 'aseh' ? 'מצוות עשה' : 'מצוות לא תעשה';
        const titleDisplay = ShState.withNikud ? m.title : stripN(m.title);

        if (mitzvahBanner) {
            mitzvahBanner.style.display = '';
            mitzvahBanner.innerHTML = `
                <div class="sh-banner-main">
                    <div class="sh-banner-title-row">
                        <span class="sh-banner-num">מצווה ${esc(numHeb)} (${m.num})</span>
                        <h3 class="sh-banner-title">${esc(titleDisplay)}</h3>
                        <span class="tp-mitzvah-badge ${typeCls}">${typeLabel}</span>
                    </div>
                    <div class="sh-banner-meta">
                        <span><i class="fa-solid fa-book"></i> חומש ${esc(m.bookHeb)}</span>
                        <span>•</span>
                        <span><i class="fa-solid fa-scroll"></i> פרשת ${esc(m.parasha)}</span>
                        <span>•</span>
                        <span><i class="fa-solid fa-bookmark"></i> מקור: ${esc(m.sourceRefHeb)}</span>
                    </div>
                </div>
                <button type="button" id="sh-open-in-tanakh-btn" class="tp-chip-btn" title="פתח פרק זה במסך פשט תנ״ך">
                    <i class="fa-solid fa-book-open-reader"></i> <span>פתח בפשט תנ״ך (${esc(m.bookHeb)} פרק ${esc(numberToHebrew(m.chapter))})</span>
                </button>
            `;
            const openBtn = mitzvahBanner.querySelector('#sh-open-in-tanakh-btn');
            if (openBtn) {
                openBtn.addEventListener('click', () => {
                    if (typeof window.openTanakhPeshatAt === 'function') {
                        window.openTanakhPeshatAt(m.bookHeb, m.chapter);
                    }
                });
            }
        }

        const renderTargetNum = m.num;
        readerContent.innerHTML = '<div style="text-align: center; padding: 2rem; color: var(--text-muted);">טוען את לשון ספר החינוך והביאור הפשוט...</div>';

        const pOrig = window.loadMitzvahFullText(m);
        const pSimple = typeof window.loadMitzvahSimpleText === 'function'
            ? window.loadMitzvahSimpleText(m).catch(() => [])
            : Promise.resolve([]);

        Promise.all([pOrig, pSimple]).then(([origParas, simpleParas]) => {
            if (ShState.currentNum !== renderTargetNum) return;
            if (!origParas || origParas.length === 0) {
                readerContent.innerHTML = '<div class="tp-notice-box">לא נמצא טקסט למצווה זו.</div>';
                return;
            }

            const showO = ShState.showOrig;
            const showS = ShState.showSimple;
            const totalP = origParas.length;

            shLastRenderedItems = origParas.map((p, i) => {
                const secLabel = getSectionLabel(i, totalP, p);
                const oTxt = ShState.withNikud ? p : stripN(p);
                const sTxt = (Array.isArray(simpleParas) && simpleParas[i]) ? (ShState.withNikud ? simpleParas[i] : stripN(simpleParas[i])) : '';
                return {
                    markKey: `sh:${m.num}:${i}`,
                    vKey: `sh_${m.num}_${i}`,
                    shortNum: numberToHebrew(i + 1),
                    numLabel: secLabel,
                    origHtml: esc(oTxt),
                    simpleHtml: sTxt ? esc(sTxt) : ''
                };
            });

            if (typeof window.renderUnifiedParagraphLayout === 'function') {
                window.renderUnifiedParagraphLayout(readerContent, {
                    items: shLastRenderedItems,
                    layout: ShState.layout,
                    bannerTitle: `מצווה ${esc(numHeb)}`,
                    counterEl: shVmCounter,
                    columns: {
                        showOrig: showO,
                        showTrans: false,
                        showSimple: showS,
                        origLabel: 'לשון ספר החינוך (מקור)',
                        simpleLabel: 'ביאור פשוט (עברית בהירה)'
                    }
                });
            }
        }).catch(() => {
            if (ShState.currentNum === renderTargetNum) {
                readerContent.innerHTML = '<div class="tp-notice-box">שגיאה בטעינת קובצי ספר החינוך המקומיים.</div>';
            }
        });
    }

    // Bind events
    if (bookSelect) {
        bookSelect.addEventListener('change', () => {
            ShState.bookFilter = bookSelect.value;
            ShState.parashaFilter = 'all';
            populateParashaSelect();
            renderShView();
        });
    }
    if (parashaSelect) {
        parashaSelect.addEventListener('change', () => {
            ShState.parashaFilter = parashaSelect.value;
            renderShView();
        });
    }
    if (mitzvahSelect) {
        mitzvahSelect.addEventListener('change', () => {
            const val = parseInt(mitzvahSelect.value, 10);
            if (!isNaN(val)) {
                ShState.currentNum = val;
                saveShLast();
                renderShView();
            }
        });
    }
    if (prevBtn) {
        prevBtn.addEventListener('click', () => {
            const filtered = getFilteredMitzvot();
            if (filtered.length === 0) return;
            const idx = filtered.findIndex(m => m.num === ShState.currentNum);
            const nextIdx = idx > 0 ? idx - 1 : filtered.length - 1;
            ShState.currentNum = filtered[nextIdx].num;
            saveShLast();
            renderShView();
        });
    }
    if (nextBtn) {
        nextBtn.addEventListener('click', () => {
            const filtered = getFilteredMitzvot();
            if (filtered.length === 0) return;
            const idx = filtered.findIndex(m => m.num === ShState.currentNum);
            const nextIdx = (idx >= 0 && idx < filtered.length - 1) ? idx + 1 : 0;
            ShState.currentNum = filtered[nextIdx].num;
            saveShLast();
            renderShView();
        });
    }
    if (markReadBtn) {
        markReadBtn.addEventListener('click', () => {
            toggleMitzvahRead(ShState.currentNum);
            if (window.StartedBooksHub) window.StartedBooksHub.refreshScope('kabbalah');
            renderShView();
        });
    }
    if (searchInput) {
        searchInput.addEventListener('input', () => {
            ShState.searchQuery = searchInput.value;
            if (searchClearBtn) searchClearBtn.style.display = ShState.searchQuery ? 'inline-block' : 'none';
            renderShView();
        });
    }
    if (searchClearBtn) {
        searchClearBtn.addEventListener('click', () => {
            ShState.searchQuery = '';
            if (searchInput) searchInput.value = '';
            searchClearBtn.style.display = 'none';
            renderShView();
        });
    }
    [
        [layoutAlignedBtn, 'aligned'],
        [layoutContinuousBtn, 'continuous'],
        [layoutContinuous3Btn, 'continuous3'],
        [layoutSplitBtn, 'split'],
        [layoutRowsBtn, 'rows']
    ].forEach(([btn, mode]) => {
        if (btn) btn.addEventListener('click', () => { ShState.layout = mode; saveShPrefs(); renderShView(); });
    });

    if (window.VerseMarksEngine) {
        window.VerseMarksEngine.bindToolbar(
            shMarksToolbar,
            shVmClearBtn,
            () => shLastRenderedItems,
            () => renderShView()
        );
    }

    const shWidthMount = document.getElementById('sh-width-toolbar-mount');
    if (shWidthMount && window.ReaderWidthEngine) {
        shWidthMount.innerHTML = window.ReaderWidthEngine.renderToolbarHtml('sh', {
            colLabels: ['טור 1 (מקור)', 'טור 2 (ביאור פשוט)']
        });
        window.ReaderWidthEngine.bindToolbar(viewSection, shWidthMount, 'sefer_hachinuch', 2);
    }

    if (toggleOrigBtn) {
        toggleOrigBtn.addEventListener('click', () => {
            if (ShState.showOrig && !ShState.showSimple) ShState.showSimple = true;
            ShState.showOrig = !ShState.showOrig;
            saveShPrefs();
            renderShView();
        });
    }
    if (toggleSimpleBtn) {
        toggleSimpleBtn.addEventListener('click', () => {
            if (ShState.showSimple && !ShState.showOrig) ShState.showOrig = true;
            ShState.showSimple = !ShState.showSimple;
            saveShPrefs();
            renderShView();
        });
    }

    if (typeAllBtn) typeAllBtn.addEventListener('click', () => { ShState.typeFilter = 'all'; renderShView(); });
    if (typeAsehBtn) typeAsehBtn.addEventListener('click', () => { ShState.typeFilter = 'aseh'; renderShView(); });
    if (typeLoBtn) typeLoBtn.addEventListener('click', () => { ShState.typeFilter = 'lo_taaseh'; renderShView(); });

    if (nikudWithBtn) nikudWithBtn.addEventListener('click', () => { ShState.withNikud = true; saveShPrefs(); renderShView(); });
    if (nikudWithoutBtn) nikudWithoutBtn.addEventListener('click', () => { ShState.withNikud = false; saveShPrefs(); renderShView(); });

    if (boldBtn) boldBtn.addEventListener('click', () => { ShState.isBold = !ShState.isBold; saveShPrefs(); syncShControls(); });
    if (fontDecBtn) fontDecBtn.addEventListener('click', () => { if (ShState.fontSize > 14) { ShState.fontSize -= 2; saveShPrefs(); syncShControls(); } });
    if (fontIncBtn) fontIncBtn.addEventListener('click', () => { if (ShState.fontSize < 34) { ShState.fontSize += 2; saveShPrefs(); syncShControls(); } });
    if (focusBtn) focusBtn.addEventListener('click', () => { ShState.focusMode = !ShState.focusMode; syncShControls(); });

    if (copyBtn) {
        copyBtn.addEventListener('click', () => {
            const all = Array.isArray(window.SeferHaChinuchIndex) ? window.SeferHaChinuchIndex : [];
            const m = all.find(x => x.num === ShState.currentNum);
            if (!m) return;
            Promise.all([
                window.loadMitzvahFullText(m),
                typeof window.loadMitzvahSimpleText === 'function' ? window.loadMitzvahSimpleText(m).catch(() => []) : Promise.resolve([])
            ]).then(([orig, simp]) => {
                const lines = [`מצווה ${numberToHebrew(m.num)} (${m.num}) — ${m.title} (${m.sourceRefHeb}, פרשת ${m.parasha})`];
                orig.forEach((p, i) => {
                    lines.push('');
                    lines.push(ShState.withNikud ? p : stripN(p));
                    if (simp[i]) lines.push(`[ביאור פשוט]: ${simp[i]}`);
                });
                window.copyPlainText(lines.join('\n'), copyBtn);
            });
        });
    }

    window.renderSeferHaChinuchView = renderShView;
    window.openMitzvahInSeferHaChinuch = function(num) {
        const parsed = parseInt(num, 10);
        if (!isNaN(parsed) && parsed >= 1 && parsed <= 613) {
            ShState.bookFilter = 'all';
            ShState.parashaFilter = 'all';
            ShState.typeFilter = 'all';
            ShState.searchQuery = '';
            if (bookSelect) bookSelect.value = 'all';
            populateParashaSelect();
            if (searchInput) searchInput.value = '';
            if (searchClearBtn) searchClearBtn.style.display = 'none';
            ShState.currentNum = parsed;
            saveShLast();
        }
        const navBtn = document.querySelector('.nav-link[data-target="sefer-hachinuch-view"]');
        if (navBtn) navBtn.click();
        else renderShView();
    };

    const shStartedMount = document.getElementById('sh-started-books-mount');
    if (shStartedMount && window.StartedBooksHub) {
        window.StartedBooksHub.mountButton(shStartedMount, 'kabbalah', () => 'sefer_hachinuch');
    }

    loadShPrefs();
    populateParashaSelect();
    renderShView();
}

// --- VIEWS: PHASE B DEDICATED OFFLINE BOOKS (ZOHAR, MUSAR, HASIDUT) ---
function initPhaseBBookViews() {
    const catalog = Array.isArray(window.PhaseBBooksCatalog) ? window.PhaseBBooksCatalog : [];
    const viewRenderers = {};
    const viewJumpers = {};

    const esc = s => String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const stripN = s => String(s || '').replace(/[\u0591-\u05C7]/g, '');

    catalog.forEach(meta => {
        const viewId = `book-${meta.id}-view`;
        const section = document.getElementById(viewId);
        if (!section) return;

        const PREF_KEY = `offline_book_prefs_${meta.id}`;
        const READ_KEY = `offline_book_read_${meta.id}`;
        const POS_KEY = `offline_book_pos_${meta.id}`;

        const BState = {
            partId: meta.id === 'zohar' ? ((meta.parts && meta.parts[0] && meta.parts[0].partId) || 'intro') : '',
            groupFilter: 'all',
            chapIdx: 0,
            layout: 'aligned',
            showOrig: true,
            showTrans: Boolean(meta.hasTranslation),
            showSimple: true,
            withNikud: true,
            fontSize: 20,
            isBold: false,
            focusMode: false,
            searchQuery: ''
        };

        try {
            const sp = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
            if (sp && typeof sp === 'object') {
                if (sp.layout === 'stacked') sp.layout = 'rows';
                if (['aligned', 'continuous', 'continuous3', 'split', 'rows'].includes(sp.layout)) BState.layout = sp.layout;
                if (typeof sp.showOrig === 'boolean') BState.showOrig = sp.showOrig;
                if (typeof sp.showTrans === 'boolean') BState.showTrans = sp.showTrans;
                if (typeof sp.showSimple === 'boolean') BState.showSimple = sp.showSimple;
                if (typeof sp.withNikud === 'boolean') BState.withNikud = sp.withNikud;
                if (typeof sp.fontSize === 'number' && sp.fontSize >= 14 && sp.fontSize <= 34) BState.fontSize = sp.fontSize;
                if (typeof sp.isBold === 'boolean') BState.isBold = sp.isBold;
            }
            const pos = JSON.parse(localStorage.getItem(POS_KEY) || '{}');
            if (pos && typeof pos === 'object') {
                if (meta.id === 'zohar' && pos.partId) BState.partId = pos.partId;
                if (typeof pos.chapIdx === 'number' && pos.chapIdx >= 0) BState.chapIdx = pos.chapIdx;
                if (typeof pos.groupFilter === 'string') BState.groupFilter = pos.groupFilter;
            }
        } catch (e) {}

        const savePrefs = () => {
            try {
                localStorage.setItem(PREF_KEY, JSON.stringify({
                    layout: BState.layout,
                    showOrig: BState.showOrig,
                    showTrans: BState.showTrans,
                    showSimple: BState.showSimple,
                    withNikud: BState.withNikud,
                    fontSize: BState.fontSize,
                    isBold: BState.isBold
                }));
            } catch (e) {}
        };

        const savePos = () => {
            try {
                localStorage.setItem(POS_KEY, JSON.stringify({
                    partId: BState.partId,
                    groupFilter: BState.groupFilter,
                    chapIdx: BState.chapIdx
                }));
            } catch (e) {}
            if (window.StartedBooksHub) {
                window.StartedBooksHub.recordKabbalahVisit(meta.id, {
                    partId: BState.partId,
                    chapIdx: BState.chapIdx
                });
            }
        };

        const getReadMap = () => {
            try {
                return JSON.parse(localStorage.getItem(READ_KEY) || '{}') || {};
            } catch (e) {
                return {};
            }
        };

        const isChapRead = (chapId) => !!getReadMap()[chapId];
        const toggleChapRead = (chapId) => {
            const m = getReadMap();
            if (m[chapId]) delete m[chapId];
            else m[chapId] = true;
            try { localStorage.setItem(READ_KEY, JSON.stringify(m)); } catch (e) {}
        };

        const zoharPartSelectHtml = meta.id === 'zohar'
            ? `<div style="display: flex; align-items: center; gap: 0.45rem;">
                    <label for="ob-part-${meta.id}" style="font-weight: bold; color: var(--accent-gold); font-size: 0.95rem;"><i class="fa-solid fa-book"></i> כרך:</label>
                    <select id="ob-part-${meta.id}" style="background: var(--bg-card); border: 1px solid var(--border-gold); color: var(--text-primary); padding: 0.42rem 0.75rem; border-radius: var(--border-radius-sm); font-family: var(--font-sans); font-size: 0.96rem; cursor: pointer;">
                        ${(meta.parts || []).map(p => `<option value="${esc(p.partId)}"${p.partId === BState.partId ? ' selected' : ''}>${esc(p.titleHeb)} (${p.chapterCount})</option>`).join('')}
                    </select>
               </div>`
            : `<div style="display: flex; align-items: center; gap: 0.45rem;">
                    <label for="ob-group-${meta.id}" style="font-weight: bold; color: var(--accent-gold); font-size: 0.95rem;"><i class="fa-solid fa-layer-group"></i> חלק:</label>
                    <select id="ob-group-${meta.id}" style="background: var(--bg-card); border: 1px solid var(--border-gold); color: var(--text-primary); padding: 0.42rem 0.75rem; border-radius: var(--border-radius-sm); font-family: var(--font-sans); font-size: 0.96rem; cursor: pointer; max-width: 220px;">
                        <option value="all">כל החלקים</option>
                    </select>
               </div>`;

        const layoutSwitcherHtml = typeof window.renderReaderLayoutsHtml === 'function'
            ? window.renderReaderLayoutsHtml(`ob-${meta.id}`, BState.layout)
            : '';
        const bookControlsHtml = meta.hasTranslation
            ? `${layoutSwitcherHtml}
               <div class="tp-layer-group" role="group" aria-label="שכבות">
                    <button type="button" id="ob-tog-orig-${meta.id}" class="tp-layer-btn tp-layer-peshat active" aria-pressed="true"><span>לשון הזוהר</span> <span class="tp-layer-state">מוצג</span></button>
                    <button type="button" id="ob-tog-trans-${meta.id}" class="tp-layer-btn tp-layer-trans active" aria-pressed="true"><span>תרגום לעברית</span> <span class="tp-layer-state">מוצג</span></button>
                    <button type="button" id="ob-tog-simple-${meta.id}" class="tp-layer-btn tp-layer-simple active" aria-pressed="true"><span>ביאור פשוט</span> <span class="tp-layer-state">מוצג</span></button>
               </div>`
            : `${layoutSwitcherHtml}
               <div class="tp-layer-group" role="group" aria-label="שכבות">
                    <button type="button" id="ob-tog-orig-${meta.id}" class="tp-layer-btn tp-layer-peshat active" aria-pressed="true"><span>לשון הספר</span> <span class="tp-layer-state">מוצג</span></button>
                    <button type="button" id="ob-tog-simple-${meta.id}" class="tp-layer-btn tp-layer-simple active" aria-pressed="true"><span>ביאור פשוט</span> <span class="tp-layer-state">מוצג</span></button>
               </div>`;

        section.innerHTML = `
            <div class="tp-main-container" style="max-width: 100%; margin: 0 auto; width: 100%;">
                <div class="tp-header tp-hide-in-focus" style="text-align: center; margin-bottom: 1.5rem;">
                    <div style="font-size: 0.85rem; color: var(--accent-gold); font-weight: 700; margin-bottom: 0.25rem;">${esc(meta.category)} • ${esc(meta.authorHeb)}</div>
                    <h2 class="logo-title" style="font-size: 2.2rem; margin-bottom: 0.4rem;">${esc(meta.titleHeb)}</h2>
                    <p style="color: var(--text-muted); font-size: 1.02rem; margin: 0;">${esc(meta.subtitle)} (${meta.chapterCount} יחידות, ${meta.paragraphCount.toLocaleString()} פסקאות)</p>
                </div>

                <div class="tp-top-nav-bar" style="background: var(--bg-secondary); border: 1px solid var(--border-gold); border-radius: var(--border-radius-md); padding: 1.1rem 1.4rem; margin-bottom: 1.1rem; display: flex; flex-wrap: wrap; gap: 0.9rem; align-items: center; justify-content: space-between;">
                    <div style="display: flex; gap: 0.85rem; flex-wrap: wrap; align-items: center;">
                        ${zoharPartSelectHtml}
                        <div style="display: flex; align-items: center; gap: 0.45rem;">
                            <label for="ob-chap-${meta.id}" style="font-weight: bold; color: var(--accent-gold); font-size: 0.95rem;"><i class="fa-solid fa-bookmark"></i> פרק:</label>
                            <select id="ob-chap-${meta.id}" style="background: var(--bg-card); border: 1px solid var(--border-gold); color: var(--text-primary); padding: 0.42rem 0.75rem; border-radius: var(--border-radius-sm); font-family: var(--font-sans); font-size: 0.96rem; cursor: pointer; min-width: 210px; max-width: 320px;"></select>
                        </div>
                        <div style="display: flex; gap: 0.4rem; align-items: center; flex-wrap: wrap;">
                            <button type="button" id="ob-prev-${meta.id}" class="secondary-btn" style="padding: 0.4rem 0.8rem; font-size: 0.86rem; cursor: pointer;"><i class="fa-solid fa-chevron-right"></i> קודם</button>
                            <button type="button" id="ob-next-${meta.id}" class="secondary-btn" style="padding: 0.4rem 0.8rem; font-size: 0.86rem; cursor: pointer;">הבא <i class="fa-solid fa-chevron-left"></i></button>
                            <button type="button" id="ob-read-${meta.id}" class="tp-read-toggle-btn unread"><i class="fa-regular fa-circle-check"></i> <span>למדתי פרק זה</span></button>
                            <div id="ob-started-mount-${meta.id}" class="tp-hide-in-focus"></div>
                        </div>
                    </div>
                    <div style="display: flex; align-items: center; gap: 0.45rem; flex: 1; min-width: 210px; max-width: 340px;">
                        <div class="search-input-wrapper" style="width: 100%; margin: 0;">
                            <i class="fa-solid fa-magnifying-glass search-icon"></i>
                            <input type="text" id="ob-search-${meta.id}" class="search-input" placeholder="חיפוש בספר ${esc(meta.titleHeb)}..." style="padding: 0.42rem 2.2rem 0.42rem 0.8rem; font-size: 0.9rem;">
                        </div>
                        <button type="button" id="ob-search-clear-${meta.id}" style="display: none; background: none; border: none; color: var(--text-muted); cursor: pointer; font-size: 1rem;">✕</button>
                    </div>
                </div>

                <div id="ob-pills-${meta.id}" class="tp-chapter-pills-container tp-hide-in-focus"></div>

                <div class="tp-toolbar">
                    <div class="tp-toolbar-row">
                        <div style="display: flex; gap: 0.7rem; align-items: center; flex-wrap: wrap;">
                            ${bookControlsHtml}
                            <div class="tp-seg-group" role="group" aria-label="ניקוד">
                                <button type="button" id="ob-nikud-on-${meta.id}" class="tp-seg-btn active">עם ניקוד</button>
                                <button type="button" id="ob-nikud-off-${meta.id}" class="tp-seg-btn">ללא ניקוד</button>
                            </div>
                            <button type="button" id="ob-bold-${meta.id}" class="tp-chip-btn" aria-pressed="false"><strong>B</strong> <span>מודגש</span></button>
                        </div>
                        <div style="display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap;">
                            <div class="tp-seg-group" style="padding: 0.15rem 0.35rem; gap: 0.25rem; align-items: center;">
                                <button type="button" id="ob-fdec-${meta.id}" style="background: none; border: none; color: var(--text-primary); cursor: pointer; font-size: 0.85rem; font-weight: bold; padding: 0.1rem 0.35rem;">א-</button>
                                <span id="ob-fval-${meta.id}" style="font-size: 0.78rem; color: var(--text-muted); border-left: 1px solid var(--border-color); border-right: 1px solid var(--border-color); padding: 0 0.35rem;">20</span>
                                <button type="button" id="ob-finc-${meta.id}" style="background: none; border: none; color: var(--text-primary); cursor: pointer; font-size: 1rem; font-weight: bold; padding: 0.1rem 0.35rem;">א+</button>
                            </div>
                            <button type="button" id="ob-focus-${meta.id}" class="tp-chip-btn" aria-pressed="false"><i class="fa-solid fa-expand"></i> <span id="ob-focus-txt-${meta.id}">קריאה נקייה</span></button>
                            <button type="button" id="ob-copy-${meta.id}" class="tp-chip-btn"><i class="fa-solid fa-copy"></i> <span>העתק פרק</span></button>
                        </div>
                    </div>
                    ${window.VerseMarksEngine ? window.VerseMarksEngine.renderToolbarHtml(`ob-${meta.id}`, { includeInspect: false }) : ''}
                    ${window.ReaderWidthEngine ? window.ReaderWidthEngine.renderToolbarHtml(`ob-${meta.id}`, { colLabels: meta.hasTranslation ? ['לשון הזוהר', 'תרגום עברי', 'ביאור פשוט'] : ['לשון הספר', 'ביאור פשוט'] }) : ''}
                </div>

                <div id="ob-search-box-${meta.id}" class="ob-search-results-box tp-hide-in-focus" style="display: none;"></div>
                <div id="ob-banner-${meta.id}" class="tp-stats-ribbon tp-hide-in-focus" style="background: rgba(var(--accent-gold-rgb), 0.06); border: 1px solid var(--border-gold); border-radius: var(--border-radius-md); padding: 0.85rem 1.25rem; margin-bottom: 1rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.75rem;"></div>
                <div id="ob-summary-${meta.id}" class="tp-chapter-summary-card tp-hide-in-focus" style="display: none; margin-bottom: 1rem;"></div>

                <div class="ob-reader-card" style="background: var(--bg-card); border: 1px solid var(--border-gold); border-radius: var(--border-radius-lg); padding: 1.65rem 2rem; box-shadow: var(--shadow-card); min-height: 360px;">
                    <div id="ob-content-${meta.id}" class="ob-reader-content" style="font-size: 20px; direction: rtl; color: var(--text-primary); transition: font-size 0.2s;">
                        <div style="text-align: center; padding: 2rem; color: var(--text-muted);">בחר את הספר מהתפריט לטעינת הטקסט...</div>
                    </div>
                </div>
            </div>
        `;

        const partSel = document.getElementById(`ob-part-${meta.id}`);
        const groupSel = document.getElementById(`ob-group-${meta.id}`);
        const chapSel = document.getElementById(`ob-chap-${meta.id}`);
        const prevBtn = document.getElementById(`ob-prev-${meta.id}`);
        const nextBtn = document.getElementById(`ob-next-${meta.id}`);
        const readBtn = document.getElementById(`ob-read-${meta.id}`);
        const searchInp = document.getElementById(`ob-search-${meta.id}`);
        const searchClr = document.getElementById(`ob-search-clear-${meta.id}`);
        const searchBox = document.getElementById(`ob-search-box-${meta.id}`);
        const pillsEl = document.getElementById(`ob-pills-${meta.id}`);
        const bannerEl = document.getElementById(`ob-banner-${meta.id}`);
        const summaryEl = document.getElementById(`ob-summary-${meta.id}`);
        let currentSummaryMap = {};
        let summaryCollapsed = false;
        try {
            summaryCollapsed = localStorage.getItem(`ob_sum_collapsed_${meta.id}`) === '1';
        } catch (e) {}
        const contentEl = document.getElementById(`ob-content-${meta.id}`);
        const nikudOnBtn = document.getElementById(`ob-nikud-on-${meta.id}`);
        const nikudOffBtn = document.getElementById(`ob-nikud-off-${meta.id}`);
        const boldBtn = document.getElementById(`ob-bold-${meta.id}`);
        const fdecBtn = document.getElementById(`ob-fdec-${meta.id}`);
        const fincBtn = document.getElementById(`ob-finc-${meta.id}`);
        const fvalEl = document.getElementById(`ob-fval-${meta.id}`);
        const focusBtn = document.getElementById(`ob-focus-${meta.id}`);
        const focusTxt = document.getElementById(`ob-focus-txt-${meta.id}`);
        const copyBtn = document.getElementById(`ob-copy-${meta.id}`);
        const layAligned = document.getElementById(`ob-ob-${meta.id}-layout-aligned`) || document.getElementById(`ob-${meta.id}-layout-aligned`);
        const layContinuous = document.getElementById(`ob-${meta.id}-layout-continuous`);
        const layContinuous3 = document.getElementById(`ob-${meta.id}-layout-continuous3`);
        const laySplit = document.getElementById(`ob-${meta.id}-layout-split`);
        const layRows = document.getElementById(`ob-${meta.id}-layout-rows`);
        const obMarksToolbar = document.getElementById(`ob-${meta.id}-marks-toolbar`);
        const obVmCounter = document.getElementById(`ob-${meta.id}-vm-counter`);
        const obVmClearBtn = document.getElementById(`ob-${meta.id}-vm-clear`);
        const togOrig = document.getElementById(`ob-tog-orig-${meta.id}`);
        const togTrans = document.getElementById(`ob-tog-trans-${meta.id}`);
        const togSimple = document.getElementById(`ob-tog-simple-${meta.id}`);

        let currentLoadedData = null;
        let currentSimpleMap = {};
        let lastRenderedItems = [];

        function syncControls() {
            if (nikudOnBtn) nikudOnBtn.classList.toggle('active', BState.withNikud);
            if (nikudOffBtn) nikudOffBtn.classList.toggle('active', !BState.withNikud);
            if (boldBtn) {
                boldBtn.classList.toggle('active', BState.isBold);
                boldBtn.setAttribute('aria-pressed', BState.isBold ? 'true' : 'false');
            }
            if (fvalEl) fvalEl.textContent = String(BState.fontSize);
            if (contentEl) {
                contentEl.style.fontSize = `${BState.fontSize}px`;
                contentEl.classList.toggle('ob-bold', BState.isBold);
                contentEl.classList.toggle('tp-bold-mode', BState.isBold);
            }
            if (focusBtn) {
                focusBtn.classList.toggle('active', BState.focusMode);
                focusBtn.setAttribute('aria-pressed', BState.focusMode ? 'true' : 'false');
            }
            if (focusTxt) focusTxt.textContent = BState.focusMode ? 'צא מקריאה נקייה' : 'קריאה נקייה';
            section.classList.toggle('tp-focus-mode', BState.focusMode);

            [
                [layAligned, 'aligned'],
                [layContinuous, 'continuous'],
                [layContinuous3, 'continuous3'],
                [laySplit, 'split'],
                [layRows, 'rows']
            ].forEach(([btn, mode]) => {
                if (btn) btn.classList.toggle('active', BState.layout === mode);
            });
            if (togOrig) {
                togOrig.classList.toggle('active', BState.showOrig);
                togOrig.setAttribute('aria-pressed', BState.showOrig ? 'true' : 'false');
                const st = togOrig.querySelector('.tp-layer-state');
                if (st) st.textContent = BState.showOrig ? 'מוצג' : 'מוסתר';
            }
            if (togTrans) {
                togTrans.classList.toggle('active', BState.showTrans);
                togTrans.setAttribute('aria-pressed', BState.showTrans ? 'true' : 'false');
                const st = togTrans.querySelector('.tp-layer-state');
                if (st) st.textContent = BState.showTrans ? 'מוצג' : 'מוסתר';
            }
            if (togSimple) {
                togSimple.classList.toggle('active', BState.showSimple);
                togSimple.setAttribute('aria-pressed', BState.showSimple ? 'true' : 'false');
                const st = togSimple.querySelector('.tp-layer-state');
                if (st) st.textContent = BState.showSimple ? 'מוצג' : 'מוסתר';
            }
        }

        function getFilteredIndices(chapters) {
            if (BState.groupFilter === 'all' || meta.id === 'zohar') {
                return chapters.map((_, i) => i);
            }
            const idxs = [];
            chapters.forEach((c, i) => {
                if (c.groupHeb === BState.groupFilter) idxs.push(i);
            });
            return idxs.length > 0 ? idxs : chapters.map((_, i) => i);
        }

        function renderChapterUI(data, simpleMapArg, summaryMapArg) {
            currentLoadedData = data;
            if (simpleMapArg !== undefined) currentSimpleMap = simpleMapArg || {};
            if (summaryMapArg !== undefined) currentSummaryMap = summaryMapArg || {};
            const sMap = currentSimpleMap || {};
            const sumMap = currentSummaryMap || {};
            const chapters = (data && Array.isArray(data.chapters)) ? data.chapters : [];
            if (chapters.length === 0) {
                contentEl.innerHTML = '<div class="tp-notice-box">לא נמצאו פרקים זמינים.</div>';
                return;
            }

            if (groupSel) {
                const groups = [];
                chapters.forEach(c => { if (!groups.includes(c.groupHeb)) groups.push(c.groupHeb); });
                groupSel.innerHTML = `<option value="all">כל החלקים (${chapters.length})</option>` +
                    groups.map(g => `<option value="${esc(g)}"${BState.groupFilter === g ? ' selected' : ''}>${esc(g)}</option>`).join('');
            }

            const indices = getFilteredIndices(chapters);
            if (!indices.includes(BState.chapIdx)) {
                BState.chapIdx = indices[0];
                savePos();
            }

            const rMap = getReadMap();
            if (chapSel) {
                chapSel.innerHTML = indices.map(idx => {
                    const c = chapters[idx];
                    const t = BState.withNikud ? c.titleHeb : stripN(c.titleHeb);
                    const hasSim = Array.isArray(sMap[c.id]) && sMap[c.id].length > 0;
                    return `<option value="${idx}"${idx === BState.chapIdx ? ' selected' : ''}>${esc(t)}${hasSim ? ' ✦' : ''}${rMap[c.id] ? ' ✓' : ''}</option>`;
                }).join('');
            }

            const activeChap = chapters[BState.chapIdx];
            const simpleArr = (Array.isArray(sMap[activeChap.id]) && sMap[activeChap.id].length > 0) ? sMap[activeChap.id] : null;
            const readDoneCount = chapters.filter(c => rMap[c.id]).length;
            const pct = Math.round((readDoneCount / chapters.length) * 100);

            if (readBtn) {
                const done = isChapRead(activeChap.id);
                readBtn.classList.toggle('read', done);
                readBtn.classList.toggle('unread', !done);
                readBtn.innerHTML = done
                    ? '<i class="fa-solid fa-circle-check"></i> <span>נלמד ✓ (בטל)</span>'
                    : '<i class="fa-regular fa-circle-check"></i> <span>למדתי פרק זה</span>';
            }

            if (pillsEl) {
                const maxPills = 70;
                const posInIndices = indices.indexOf(BState.chapIdx);
                const sliceStart = indices.length > maxPills ? Math.max(0, Math.min(indices.length - maxPills, posInIndices - 30)) : 0;
                const shownIndices = indices.slice(sliceStart, sliceStart + maxPills);
                pillsEl.innerHTML = `
                    <div class="tp-chapter-pills-header">
                        <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                            <i class="fa-solid fa-bookmark" style="color: #27ae60;"></i>
                            <strong style="color: var(--text-primary);">${esc(meta.titleHeb)}:</strong>
                            <span style="background: rgba(39, 174, 96, 0.15); color: #27ae60; border: 1px solid #27ae60; padding: 0.15rem 0.6rem; border-radius: 12px; font-weight: bold; font-size: 0.8rem;">
                                הושלמו ${readDoneCount} מתוך ${chapters.length} (${pct}%)
                            </span>
                        </div>
                        <div class="tp-progress-bar-wrap"><div class="tp-progress-bar-fill" style="width: ${pct}%;"></div></div>
                    </div>
                    <div class="tp-chapter-pills-list">
                        ${shownIndices.map(idx => {
                            const c = chapters[idx];
                            const cls = ['tp-ch-pill'];
                            if (rMap[c.id]) cls.push('completed');
                            if (idx === BState.chapIdx) cls.push('active');
                            return `<button type="button" class="${cls.join(' ')}" data-ob-idx="${idx}" title="${esc(stripN(c.titleHeb))}">${esc(numberToHebrew(idx + 1))}</button>`;
                        }).join('')}
                    </div>
                `;
                pillsEl.querySelectorAll('[data-ob-idx]').forEach(b => {
                    b.addEventListener('click', () => {
                        BState.chapIdx = parseInt(b.getAttribute('data-ob-idx'), 10);
                        savePos();
                        renderChapterUI(data);
                    });
                });
            }

            if (bannerEl) {
                const tDisp = BState.withNikud ? activeChap.titleHeb : stripN(activeChap.titleHeb);
                bannerEl.innerHTML = `
                    <div style="display: flex; align-items: center; gap: 0.65rem; flex-wrap: wrap;">
                        <span style="font-size: 1.12rem; font-weight: 700; color: var(--accent-gold);">${esc(meta.titleHeb)} • ${esc(activeChap.groupHeb)}</span>
                        <span style="color: var(--text-primary); font-weight: 600;">${esc(tDisp)}</span>
                        ${simpleArr ? '<span class="ob-simple-badge"><i class="fa-solid fa-sparkles"></i> כולל ביאור פשוט</span>' : ''}
                    </div>
                    <div style="font-size: 0.88rem; color: var(--text-muted);">
                        סה״כ <strong>${activeChap.paragraphs.length}</strong> פסקאות
                    </div>
                `;
            }

            if (summaryEl) {
                const bullets = Array.isArray(sumMap[activeChap.id]) ? sumMap[activeChap.id] : [];
                if (!bullets.length) {
                    summaryEl.style.display = 'none';
                    summaryEl.innerHTML = '';
                } else {
                    summaryEl.style.display = '';
                    summaryEl.classList.toggle('is-collapsed', summaryCollapsed);
                    summaryEl.innerHTML = `
                        <div class="tp-chapter-summary-header">
                            <div class="tp-chapter-summary-title">
                                <i class="fa-solid fa-list-ul"></i>
                                <span>סיכום הפרק בנקודות (${bullets.length})</span>
                            </div>
                            <button type="button" id="ob-summary-toggle-${meta.id}" class="tp-chip-btn tp-chapter-summary-toggle" aria-expanded="${!summaryCollapsed}">
                                <i class="fa-solid fa-chevron-${summaryCollapsed ? 'down' : 'up'}"></i>
                                <span>${summaryCollapsed ? 'הצג סיכום' : 'הסתר סיכום'}</span>
                            </button>
                        </div>
                        <ul class="ob-chapter-summary-bullets">
                            ${bullets.map(b => `<li>${esc(BState.withNikud ? b : stripN(b))}</li>`).join('')}
                        </ul>
                    `;
                    const sumTogBtn = summaryEl.querySelector(`#ob-summary-toggle-${meta.id}`);
                    if (sumTogBtn) {
                        sumTogBtn.addEventListener('click', () => {
                            summaryCollapsed = !summaryCollapsed;
                            try { localStorage.setItem(`ob_sum_collapsed_${meta.id}`, summaryCollapsed ? '1' : '0'); } catch (e) {}
                            summaryEl.classList.toggle('is-collapsed', summaryCollapsed);
                            sumTogBtn.setAttribute('aria-expanded', summaryCollapsed ? 'false' : 'true');
                            sumTogBtn.innerHTML = `<i class="fa-solid fa-chevron-${summaryCollapsed ? 'down' : 'up'}"></i> <span>${summaryCollapsed ? 'הצג סיכום' : 'הסתר סיכום'}</span>`;
                        });
                    }
                }
            }

            // Live search results across currently loaded book/part (original + translation + simple)
            if (searchBox) {
                const q = stripN(BState.searchQuery || '').trim();
                if (!q) {
                    searchBox.style.display = 'none';
                } else {
                    const hits = [];
                    chapters.forEach((c, ci) => {
                        const cSim = Array.isArray(sMap[c.id]) ? sMap[c.id] : [];
                        c.paragraphs.forEach((p, pi) => {
                            const plain = stripN(p);
                            const tPlain = meta.hasTranslation && c.translations && c.translations[pi] ? stripN(c.translations[pi]) : '';
                            const sPlain = cSim[pi] ? stripN(cSim[pi]) : '';
                            if (plain.includes(q) || tPlain.includes(q) || sPlain.includes(q)) {
                                const snip = plain.includes(q) ? plain : (sPlain.includes(q) ? sPlain : tPlain);
                                hits.push({ ci, title: c.titleHeb, snippet: snip.slice(0, 140) });
                            }
                        });
                    });
                    searchBox.style.display = 'block';
                    if (hits.length === 0) {
                        searchBox.innerHTML = `<div style="font-size: 0.88rem; color: var(--text-muted);">לא נמצאו תוצאות עבור "${esc(q)}" ביחידה זו.</div>`;
                    } else {
                        const topHits = hits.slice(0, 30);
                        searchBox.innerHTML = `
                            <div style="font-weight: 700; font-size: 0.9rem; margin-bottom: 0.55rem; color: var(--accent-gold);">נמצאו ${hits.length} תוצאות עבור "${esc(q)}"${hits.length > 30 ? ' (30 הראשונות)' : ''}:</div>
                            <div style="max-height: 220px; overflow-y: auto;">
                                ${topHits.map(h => `<button type="button" class="ob-search-hit-card" data-ob-hit-idx="${h.ci}"><strong>${esc(stripN(h.title))}</strong><span style="font-size: 0.8rem; color: var(--text-muted);">${esc(h.snippet)}...</span></button>`).join('')}
                            </div>
                        `;
                        searchBox.querySelectorAll('[data-ob-hit-idx]').forEach(btn => {
                            btn.addEventListener('click', () => {
                                BState.chapIdx = parseInt(btn.getAttribute('data-ob-hit-idx'), 10);
                                savePos();
                                renderChapterUI(data);
                            });
                        });
                    }
                }
            }

            syncControls();

            const paras = activeChap.paragraphs || [];
            const trans = activeChap.translations || [];
            const hasTrans = meta.hasTranslation && Array.isArray(trans) && trans.length > 0;
            const hasSim = Boolean(simpleArr);
            const showO = BState.showOrig;
            const showT = hasTrans ? BState.showTrans : false;
            const showS = hasSim ? BState.showSimple : false;

            const pendingNote = (!hasSim && (hasTrans || BState.showSimple))
                ? (hasTrans
                    ? '<div class="ob-simple-pending-note"><i class="fa-regular fa-clock"></i> ביאור פשט פשוט ליחידה זו יתווסף בהמשך.</div>'
                    : '<div class="ob-simple-pending-note"><i class="fa-regular fa-clock"></i> ביאור פשט פשוט לפרק זה יתווסף בהמשך.</div>')
                : '';

            lastRenderedItems = paras.map((p, i) => {
                const oTxt = BState.withNikud ? p : stripN(p);
                const tTxt = (hasTrans && trans[i]) ? (BState.withNikud ? trans[i] : stripN(trans[i])) : '';
                const sTxt = (hasSim && simpleArr[i]) ? (BState.withNikud ? simpleArr[i] : stripN(simpleArr[i])) : '';
                const hNum = numberToHebrew(i + 1);
                return {
                    markKey: `ob:${meta.id}:${BState.partId}:${activeChap.id}:${i}`,
                    vKey: `ob_${meta.id}_${i}`,
                    shortNum: hNum,
                    numLabel: `סעיף ${hNum}`,
                    origHtml: esc(oTxt),
                    transHtml: tTxt ? esc(tTxt) : '',
                    simpleHtml: sTxt ? esc(sTxt) : ''
                };
            });

            if (typeof window.renderUnifiedParagraphLayout === 'function') {
                window.renderUnifiedParagraphLayout(contentEl, {
                    items: lastRenderedItems,
                    layout: BState.layout,
                    prefixHtml: pendingNote,
                    bannerTitle: `${esc(meta.titleHeb)} • ${esc(stripN(activeChap.titleHeb))}`,
                    counterEl: obVmCounter,
                    columns: {
                        showOrig: showO,
                        showTrans: showT,
                        showSimple: showS,
                        origLabel: hasTrans ? 'לשון ספר הזוהר (מקור)' : 'לשון הספר (מקור)',
                        transLabel: 'תרגום עברי',
                        simpleLabel: 'ביאור פשוט'
                    }
                });
            }
        }

        function loadAndRender(pendingHighlightParaIdx) {
            contentEl.innerHTML = `<div style="text-align: center; padding: 2rem; color: var(--text-muted);">טוען את ${esc(meta.titleHeb)} מהמאגר המקומי...</div>`;
            Promise.all([
                window.loadOfflineBookData(meta.id, BState.partId),
                (window.loadOfflineBookSimple ? window.loadOfflineBookSimple(meta.id, BState.partId) : Promise.resolve({})).catch(() => ({})),
                (window.loadOfflineBookSummaries ? window.loadOfflineBookSummaries(meta.id, BState.partId) : Promise.resolve({})).catch(() => ({}))
            ])
                .then(([data, simpleMap, summaryMap]) => {
                    renderChapterUI(data, simpleMap, summaryMap);
                    if (typeof pendingHighlightParaIdx === 'number' && pendingHighlightParaIdx >= 0) {
                        const targetEl = contentEl.querySelector(`[data-para-idx="${pendingHighlightParaIdx}"]`);
                        if (targetEl) {
                            targetEl.classList.add('cx-jump-highlight');
                            setTimeout(() => targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
                        }
                    }
                })
                .catch(err => {
                    contentEl.innerHTML = `<div class="tp-notice-box">שגיאה בטעינת הספר המקומי: ${esc(err && err.message)}</div>`;
                });
        }

        if (partSel) {
            partSel.addEventListener('change', () => {
                BState.partId = partSel.value;
                BState.chapIdx = 0;
                savePos();
                loadAndRender();
            });
        }
        if (groupSel) {
            groupSel.addEventListener('change', () => {
                BState.groupFilter = groupSel.value;
                BState.chapIdx = 0;
                savePos();
                if (currentLoadedData) renderChapterUI(currentLoadedData);
            });
        }
        if (chapSel) {
            chapSel.addEventListener('change', () => {
                BState.chapIdx = parseInt(chapSel.value, 10) || 0;
                savePos();
                if (currentLoadedData) renderChapterUI(currentLoadedData);
            });
        }
        if (prevBtn) {
            prevBtn.addEventListener('click', () => {
                if (!currentLoadedData) return;
                const idxs = getFilteredIndices(currentLoadedData.chapters);
                const pos = idxs.indexOf(BState.chapIdx);
                BState.chapIdx = pos > 0 ? idxs[pos - 1] : idxs[idxs.length - 1];
                savePos();
                renderChapterUI(currentLoadedData);
            });
        }
        if (nextBtn) {
            nextBtn.addEventListener('click', () => {
                if (!currentLoadedData) return;
                const idxs = getFilteredIndices(currentLoadedData.chapters);
                const pos = idxs.indexOf(BState.chapIdx);
                BState.chapIdx = (pos >= 0 && pos < idxs.length - 1) ? idxs[pos + 1] : idxs[0];
                savePos();
                renderChapterUI(currentLoadedData);
            });
        }
        if (readBtn) {
            readBtn.addEventListener('click', () => {
                if (!currentLoadedData) return;
                const c = currentLoadedData.chapters[BState.chapIdx];
                if (c) toggleChapRead(c.id);
                if (window.StartedBooksHub) window.StartedBooksHub.refreshScope('kabbalah');
                renderChapterUI(currentLoadedData);
            });
        }
        if (searchInp) {
            searchInp.addEventListener('input', () => {
                BState.searchQuery = searchInp.value;
                if (searchClr) searchClr.style.display = BState.searchQuery ? 'inline-block' : 'none';
                if (currentLoadedData) renderChapterUI(currentLoadedData);
            });
        }
        if (searchClr) {
            searchClr.addEventListener('click', () => {
                BState.searchQuery = '';
                if (searchInp) searchInp.value = '';
                searchClr.style.display = 'none';
                if (currentLoadedData) renderChapterUI(currentLoadedData);
            });
        }
        if (nikudOnBtn) nikudOnBtn.addEventListener('click', () => { BState.withNikud = true; savePrefs(); if (currentLoadedData) renderChapterUI(currentLoadedData); });
        if (nikudOffBtn) nikudOffBtn.addEventListener('click', () => { BState.withNikud = false; savePrefs(); if (currentLoadedData) renderChapterUI(currentLoadedData); });
        if (boldBtn) boldBtn.addEventListener('click', () => { BState.isBold = !BState.isBold; savePrefs(); syncControls(); });
        if (fdecBtn) fdecBtn.addEventListener('click', () => { if (BState.fontSize > 14) { BState.fontSize -= 2; savePrefs(); syncControls(); } });
        if (fincBtn) fincBtn.addEventListener('click', () => { if (BState.fontSize < 34) { BState.fontSize += 2; savePrefs(); syncControls(); } });
        if (focusBtn) focusBtn.addEventListener('click', () => { BState.focusMode = !BState.focusMode; syncControls(); });
        [
            [layAligned, 'aligned'],
            [layContinuous, 'continuous'],
            [layContinuous3, 'continuous3'],
            [laySplit, 'split'],
            [layRows, 'rows']
        ].forEach(([btn, mode]) => {
            if (btn) btn.addEventListener('click', () => { BState.layout = mode; savePrefs(); if (currentLoadedData) renderChapterUI(currentLoadedData); else syncControls(); });
        });

        if (window.VerseMarksEngine) {
            window.VerseMarksEngine.bindToolbar(
                obMarksToolbar,
                obVmClearBtn,
                () => lastRenderedItems,
                () => { if (currentLoadedData) renderChapterUI(currentLoadedData); }
            );
        }
        if (window.ReaderWidthEngine) {
            const obWidthToolbar = document.getElementById(`ob-${meta.id}-width-toolbar`);
            window.ReaderWidthEngine.bindToolbar(section, obWidthToolbar, `ob_${meta.id}`, meta.hasTranslation ? 3 : 2);
        }

        function ensureAtLeastOneLayer(toggledKey) {
            if (meta.hasTranslation) {
                const activeCount = (BState.showOrig ? 1 : 0) + (BState.showTrans ? 1 : 0) + (BState.showSimple ? 1 : 0);
                if (activeCount === 0) {
                    if (toggledKey === 'orig') BState.showTrans = true;
                    else BState.showOrig = true;
                }
            } else {
                if (!BState.showOrig && !BState.showSimple) {
                    if (toggledKey === 'orig') BState.showSimple = true;
                    else BState.showOrig = true;
                }
            }
        }

        if (togOrig) {
            togOrig.addEventListener('click', () => {
                BState.showOrig = !BState.showOrig;
                ensureAtLeastOneLayer('orig');
                savePrefs();
                if (currentLoadedData) renderChapterUI(currentLoadedData);
            });
        }
        if (togTrans) {
            togTrans.addEventListener('click', () => {
                BState.showTrans = !BState.showTrans;
                ensureAtLeastOneLayer('trans');
                savePrefs();
                if (currentLoadedData) renderChapterUI(currentLoadedData);
            });
        }
        if (togSimple) {
            togSimple.addEventListener('click', () => {
                BState.showSimple = !BState.showSimple;
                ensureAtLeastOneLayer('simple');
                savePrefs();
                if (currentLoadedData) renderChapterUI(currentLoadedData);
            });
        }
        if (copyBtn) {
            copyBtn.addEventListener('click', () => {
                if (!currentLoadedData) return;
                const c = currentLoadedData.chapters[BState.chapIdx];
                if (!c) return;
                const cSim = Array.isArray((currentSimpleMap || {})[c.id]) ? currentSimpleMap[c.id] : [];
                const lines = [`${meta.titleHeb} — ${c.titleHeb}`];
                c.paragraphs.forEach((p, i) => {
                    lines.push(BState.withNikud ? p : stripN(p));
                    if (c.translations && c.translations[i]) {
                        lines.push(`[עברית]: ${BState.withNikud ? c.translations[i] : stripN(c.translations[i])}`);
                    }
                    if (cSim[i]) {
                        lines.push(`[ביאור פשוט]: ${BState.withNikud ? cSim[i] : stripN(cSim[i])}`);
                    }
                });
                window.copyPlainText(lines.join('\n\n'), copyBtn);
            });
        }

        const obStartedMount = document.getElementById(`ob-started-mount-${meta.id}`);
        if (obStartedMount && window.StartedBooksHub) {
            window.StartedBooksHub.mountButton(obStartedMount, 'kabbalah', () => meta.id);
        }

        viewRenderers[viewId] = loadAndRender;
        viewJumpers[meta.id] = function(partId, chapIdx, paraIdx) {
            if (meta.id === 'zohar' && partId) {
                BState.partId = partId;
                if (partSel) partSel.value = partId;
            }
            BState.groupFilter = 'all';
            if (groupSel) groupSel.value = 'all';
            BState.chapIdx = typeof chapIdx === 'number' && chapIdx >= 0 ? chapIdx : 0;
            savePos();
            loadAndRender(paraIdx);
        };
    });

    window.renderOfflineBookView = function(viewId) {
        if (viewRenderers[viewId]) viewRenderers[viewId]();
    };
    window.openOfflineBookLocation = function(bookId, partId, chapIdx, paraIdx) {
        const navBtn = document.querySelector(`#nav-kabbalah-menu [data-target="book-${bookId}-view"]`);
        if (navBtn) navBtn.click();
        else if (typeof switchView === 'function') switchView(`book-${bookId}-view`);
        if (viewJumpers[bookId]) viewJumpers[bookId](partId, chapIdx, paraIdx);
    };
}

// --- Phase C: Dedicated Oral Torah Views (Source texts only) ---
function initPhaseCOralTorahViews() {
    const catalog = Array.isArray(window.PhaseCCorporaCatalog) ? window.PhaseCCorporaCatalog : [];
    const viewRenderers = {};
    const viewJumpers = {};

    const esc = s => String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const stripN = s => String(s || '').replace(/[\u0591-\u05C7]/g, '');

    function toHebNum(n) {
        if (n <= 0) return String(n);
        const letters = [
            [400, 'ת'], [300, 'ש'], [200, 'ר'], [100, 'ק'],
            [90, 'צ'], [80, 'פ'], [70, 'ע'], [60, 'ס'], [50, 'נ'],
            [40, 'מ'], [30, 'ל'], [20, 'כ'], [10, 'י'],
            [9, 'ט'], [8, 'ח'], [7, 'ז'], [6, 'ו'], [5, 'ה'],
            [4, 'ד'], [3, 'ג'], [2, 'ב'], [1, 'א']
        ];
        let out = '';
        let rem = n;
        while (rem > 0) {
            if (rem === 15) { out += 'ט״ו'; break; }
            if (rem === 16) { out += 'ט״ז'; break; }
            for (const [val, ch] of letters) {
                if (rem >= val) { out += ch; rem -= val; break; }
            }
        }
        return out;
    }

    catalog.forEach(meta => {
        const viewId = `oral-${meta.id}-view`;
        const section = document.getElementById(viewId);
        if (!section) return;

        const PREF_KEY = `offline_oral_prefs_${meta.id}`;
        const READ_KEY = `offline_oral_read_${meta.id}`;
        const POS_KEY = `offline_oral_pos_${meta.id}`;

        const groups = Array.from(new Set(meta.units.map(u => u.groupHeb)));
        const firstUnit = meta.units[0];
        const OState = {
            groupFilter: 'all',
            unitId: firstUnit ? firstUnit.unitId : '',
            chapIdx: 0,
            layout: 'rows',
            showOrig: true,
            showSimple: true,
            withNikud: true,
            fontSize: 20,
            isBold: false,
            focusMode: false,
            searchQuery: ''
        };

        try {
            const sp = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
            if (sp && typeof sp === 'object') {
                if (['aligned', 'continuous', 'continuous3', 'split', 'rows'].includes(sp.layout)) OState.layout = sp.layout;
                if (typeof sp.showOrig === 'boolean') OState.showOrig = sp.showOrig;
                if (typeof sp.showSimple === 'boolean') OState.showSimple = sp.showSimple;
                if (typeof sp.withNikud === 'boolean') OState.withNikud = sp.withNikud;
                if (typeof sp.fontSize === 'number' && sp.fontSize >= 14 && sp.fontSize <= 34) OState.fontSize = sp.fontSize;
                if (typeof sp.isBold === 'boolean') OState.isBold = sp.isBold;
            }
            const pos = JSON.parse(localStorage.getItem(POS_KEY) || '{}');
            if (pos && typeof pos === 'object') {
                if (pos.groupFilter && (pos.groupFilter === 'all' || groups.includes(pos.groupFilter))) {
                    OState.groupFilter = pos.groupFilter;
                }
                if (pos.unitId && meta.units.some(u => u.unitId === pos.unitId)) {
                    OState.unitId = pos.unitId;
                }
                if (typeof pos.chapIdx === 'number' && pos.chapIdx >= 0) OState.chapIdx = pos.chapIdx;
            }
        } catch (e) {}

        const savePrefs = () => {
            try {
                localStorage.setItem(PREF_KEY, JSON.stringify({
                    layout: OState.layout,
                    showOrig: OState.showOrig,
                    showSimple: OState.showSimple,
                    withNikud: OState.withNikud,
                    fontSize: OState.fontSize,
                    isBold: OState.isBold
                }));
            } catch (e) {}
        };

        const savePos = () => {
            try {
                localStorage.setItem(POS_KEY, JSON.stringify({
                    groupFilter: OState.groupFilter,
                    unitId: OState.unitId,
                    chapIdx: OState.chapIdx
                }));
            } catch (e) {}
        };

        const getReadMap = () => {
            try { return JSON.parse(localStorage.getItem(READ_KEY) || '{}') || {}; }
            catch (e) { return {}; }
        };
        const isChapRead = (chapId) => !!getReadMap()[chapId];
        const toggleChapRead = (chapId) => {
            const m = getReadMap();
            if (m[chapId]) delete m[chapId];
            else m[chapId] = true;
            try { localStorage.setItem(READ_KEY, JSON.stringify(m)); } catch (e) {}
        };

        const totalChaps = meta.units.reduce((s, u) => s + (u.chapterCount || 0), 0);
        const totalParas = meta.units.reduce((s, u) => s + (u.paraCount || 0), 0);

        const groupSelectHtml = groups.length > 1
            ? `<div style="display: flex; align-items: center; gap: 0.45rem;">
                    <label for="ot-group-${meta.id}" style="font-weight: bold; color: var(--accent-gold); font-size: 0.95rem;"><i class="fa-solid fa-layer-group"></i> חטיבה:</label>
                    <select id="ot-group-${meta.id}" style="background: var(--bg-card); border: 1px solid var(--border-gold); color: var(--text-primary); padding: 0.42rem 0.75rem; border-radius: var(--border-radius-sm); font-family: var(--font-sans); font-size: 0.95rem; cursor: pointer; max-width: 210px;">
                        <option value="all">הכול (${meta.units.length})</option>
                        ${groups.map(g => `<option value="${esc(g)}"${g === OState.groupFilter ? ' selected' : ''}>${esc(g)}</option>`).join('')}
                    </select>
               </div>`
            : '';

        const unitSelectHtml = meta.units.length > 1
            ? `<div style="display: flex; align-items: center; gap: 0.45rem;">
                    <label for="ot-unit-${meta.id}" style="font-weight: bold; color: var(--accent-gold); font-size: 0.95rem;"><i class="fa-solid fa-book"></i> ${esc(meta.unitLabel)}:</label>
                    <select id="ot-unit-${meta.id}" style="background: var(--bg-card); border: 1px solid var(--border-gold); color: var(--text-primary); padding: 0.42rem 0.75rem; border-radius: var(--border-radius-sm); font-family: var(--font-sans); font-size: 0.95rem; cursor: pointer; min-width: 170px; max-width: 260px;"></select>
               </div>`
            : '';

        section.innerHTML = `
            <div class="tp-main-container" style="max-width: 100%; margin: 0 auto; width: 100%;">
                <div class="tp-header tp-hide-in-focus" style="text-align: center; margin-bottom: 1.5rem;">
                    <div style="font-size: 0.85rem; color: var(--accent-gold); font-weight: 700; margin-bottom: 0.25rem;">תורה שבעל פה • ${esc(meta.navCategory)}</div>
                    <h2 class="logo-title" style="font-size: 2.2rem; margin-bottom: 0.4rem;">${esc(meta.titleHeb)}</h2>
                    <p style="color: var(--text-muted); font-size: 1.02rem; margin: 0;">${esc(meta.subtitleHeb)} (${totalChaps.toLocaleString()} יחידות, ${totalParas.toLocaleString()} קטעים)</p>
                </div>

                <div class="tp-top-nav-bar" style="background: var(--bg-secondary); border: 1px solid var(--border-gold); border-radius: var(--border-radius-md); padding: 1.05rem 1.35rem; margin-bottom: 1.05rem; display: flex; flex-wrap: wrap; gap: 0.85rem; align-items: center; justify-content: space-between;">
                    <div style="display: flex; gap: 0.8rem; flex-wrap: wrap; align-items: center;">
                        ${groupSelectHtml}
                        ${unitSelectHtml}
                        <div style="display: flex; align-items: center; gap: 0.45rem;">
                            <label for="ot-chap-${meta.id}" style="font-weight: bold; color: var(--accent-gold); font-size: 0.95rem;"><i class="fa-solid fa-bookmark"></i> ${esc(meta.chapLabel)}:</label>
                            <select id="ot-chap-${meta.id}" style="background: var(--bg-card); border: 1px solid var(--border-gold); color: var(--text-primary); padding: 0.42rem 0.75rem; border-radius: var(--border-radius-sm); font-family: var(--font-sans); font-size: 0.95rem; cursor: pointer; min-width: 185px; max-width: 300px;"></select>
                        </div>
                        <div style="display: flex; gap: 0.4rem; align-items: center; flex-wrap: wrap;">
                            <button type="button" id="ot-prev-${meta.id}" class="secondary-btn" style="padding: 0.4rem 0.8rem; font-size: 0.86rem; cursor: pointer;"><i class="fa-solid fa-chevron-right"></i> קודם</button>
                            <button type="button" id="ot-next-${meta.id}" class="secondary-btn" style="padding: 0.4rem 0.8rem; font-size: 0.86rem; cursor: pointer;">הבא <i class="fa-solid fa-chevron-left"></i></button>
                            <button type="button" id="ot-read-${meta.id}" class="tp-read-toggle-btn unread"><i class="fa-regular fa-circle-check"></i> <span>למדתי</span></button>
                            <div id="ot-started-mount-${meta.id}" class="tp-hide-in-focus"></div>
                        </div>
                    </div>
                    <div style="display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap;">
                        <input type="search" id="ot-search-${meta.id}" placeholder="חיפוש ב${esc(meta.unitLabel)}..." style="background: var(--bg-card); border: 1px solid var(--border-color); color: var(--text-primary); padding: 0.4rem 0.75rem; border-radius: var(--border-radius-sm); font-family: var(--font-sans); font-size: 0.88rem; width: 175px;">
                        <button type="button" id="ot-focus-${meta.id}" class="secondary-btn" style="padding: 0.4rem 0.7rem; font-size: 0.85rem; cursor: pointer;"><i class="fa-solid fa-expand"></i> מיקוד</button>
                    </div>
                </div>

                <div class="tp-toolbar tp-hide-in-focus">
                    <div class="tp-toolbar-row">
                        <div style="display: flex; gap: 0.6rem; align-items: center; flex-wrap: wrap;">
                            ${typeof window.renderReaderLayoutsHtml === 'function' ? window.renderReaderLayoutsHtml(`ot-${meta.id}`, OState.layout) : ''}
                            <div class="tp-layer-group" id="ot-layers-${meta.id}" role="group" aria-label="שכבות" style="display: none;">
                                <button type="button" id="ot-tog-orig-${meta.id}" class="tp-layer-btn tp-layer-peshat active" aria-pressed="true"><span>לשון המקור</span> <span class="tp-layer-state">מוצג</span></button>
                                <button type="button" id="ot-tog-simple-${meta.id}" class="tp-layer-btn tp-layer-simple active" aria-pressed="true"><span>ביאור פשוט</span> <span class="tp-layer-state">מוצג</span></button>
                            </div>
                            <button type="button" id="ot-nikud-${meta.id}" class="secondary-btn" style="padding: 0.35rem 0.75rem; font-size: 0.84rem; cursor: pointer;"></button>
                            <button type="button" id="ot-bold-${meta.id}" class="secondary-btn" style="padding: 0.35rem 0.75rem; font-size: 0.84rem; cursor: pointer;"><i class="fa-solid fa-bold"></i> מודגש</button>
                            <button type="button" id="ot-font-dec-${meta.id}" class="secondary-btn" style="padding: 0.35rem 0.65rem; font-size: 0.84rem; cursor: pointer;">א-</button>
                            <span id="ot-font-lbl-${meta.id}" style="font-size: 0.82rem; color: var(--text-muted); min-width: 2.2rem; text-align: center;">${OState.fontSize}</span>
                            <button type="button" id="ot-font-inc-${meta.id}" class="secondary-btn" style="padding: 0.35rem 0.65rem; font-size: 0.84rem; cursor: pointer;">א+</button>
                        </div>
                        <div style="display: flex; gap: 0.55rem; align-items: center; flex-wrap: wrap;">
                            <span id="ot-prog-${meta.id}" style="font-size: 0.82rem; color: var(--text-muted);"></span>
                            <button type="button" id="ot-copy-${meta.id}" class="secondary-btn" style="padding: 0.35rem 0.75rem; font-size: 0.84rem; cursor: pointer;"><i class="fa-regular fa-copy"></i> העתק</button>
                        </div>
                    </div>
                    ${window.VerseMarksEngine ? window.VerseMarksEngine.renderToolbarHtml(`ot-${meta.id}`, { includeInspect: false }) : ''}
                    ${window.ReaderWidthEngine ? window.ReaderWidthEngine.renderToolbarHtml(`ot-${meta.id}`, { colLabels: ['טור 1 (מקור)', 'טור 2 (ביאור פשוט)'] }) : ''}
                </div>

                <div id="ot-search-results-${meta.id}" class="ob-search-results-box" style="display: none;"></div>
                <div id="ot-content-${meta.id}" class="ot-content-area">
                    <div style="text-align: center; padding: 3rem; color: var(--text-muted);">בחר מן התפריט לטעינת ${esc(meta.titleHeb)}...</div>
                </div>
            </div>
        `;

        const groupSel = document.getElementById(`ot-group-${meta.id}`);
        const unitSel = document.getElementById(`ot-unit-${meta.id}`);
        const chapSel = document.getElementById(`ot-chap-${meta.id}`);
        const prevBtn = document.getElementById(`ot-prev-${meta.id}`);
        const nextBtn = document.getElementById(`ot-next-${meta.id}`);
        const readBtn = document.getElementById(`ot-read-${meta.id}`);
        const searchInput = document.getElementById(`ot-search-${meta.id}`);
        const searchBox = document.getElementById(`ot-search-results-${meta.id}`);
        const focusBtn = document.getElementById(`ot-focus-${meta.id}`);
        const nikudBtn = document.getElementById(`ot-nikud-${meta.id}`);
        const boldBtn = document.getElementById(`ot-bold-${meta.id}`);
        const fontDec = document.getElementById(`ot-font-dec-${meta.id}`);
        const fontInc = document.getElementById(`ot-font-inc-${meta.id}`);
        const fontLbl = document.getElementById(`ot-font-lbl-${meta.id}`);
        const progLbl = document.getElementById(`ot-prog-${meta.id}`);
        const copyBtn = document.getElementById(`ot-copy-${meta.id}`);
        const contentEl = document.getElementById(`ot-content-${meta.id}`);
        const layersGroup = document.getElementById(`ot-layers-${meta.id}`);
        const togOrig = document.getElementById(`ot-tog-orig-${meta.id}`);
        const togSimple = document.getElementById(`ot-tog-simple-${meta.id}`);
        const layAligned = document.getElementById(`ot-${meta.id}-layout-aligned`);
        const layContinuous = document.getElementById(`ot-${meta.id}-layout-continuous`);
        const layContinuous3 = document.getElementById(`ot-${meta.id}-layout-continuous3`);
        const laySplit = document.getElementById(`ot-${meta.id}-layout-split`);
        const layRows = document.getElementById(`ot-${meta.id}-layout-rows`);
        const otMarksToolbar = document.getElementById(`ot-${meta.id}-marks-toolbar`);
        const otVmCounter = document.getElementById(`ot-${meta.id}-vm-counter`);
        const otVmClearBtn = document.getElementById(`ot-${meta.id}-vm-clear`);

        let currentLoadedData = null;
        let currentSimpleMap = {};
        let lastRenderedItems = [];

        function populateUnits() {
            if (!unitSel) return;
            const visible = OState.groupFilter === 'all'
                ? meta.units
                : meta.units.filter(u => u.groupHeb === OState.groupFilter);
            unitSel.innerHTML = visible.map(u => `<option value="${esc(u.unitId)}">${esc(u.titleHeb)} (${u.chapterCount})</option>`).join('');
            if (!visible.some(u => u.unitId === OState.unitId) && visible.length) {
                OState.unitId = visible[0].unitId;
                OState.chapIdx = 0;
            }
            unitSel.value = OState.unitId;
        }

        function syncControlUI() {
            if (nikudBtn) {
                nikudBtn.textContent = OState.withNikud ? 'ניקוד: מוצג' : 'ניקוד: מוסתר';
                nikudBtn.classList.toggle('active', OState.withNikud);
            }
            if (boldBtn) boldBtn.classList.toggle('active', OState.isBold);
            if (fontLbl) fontLbl.textContent = String(OState.fontSize);
            if (contentEl) {
                contentEl.style.fontSize = `${OState.fontSize}px`;
                contentEl.classList.toggle('tp-bold-mode', OState.isBold);
            }
            [
                [layAligned, 'aligned'],
                [layContinuous, 'continuous'],
                [layContinuous3, 'continuous3'],
                [laySplit, 'split'],
                [layRows, 'rows']
            ].forEach(([btn, mode]) => {
                if (btn) btn.classList.toggle('active', OState.layout === mode);
            });
            section.classList.toggle('tp-focus-mode', OState.focusMode);
            if (focusBtn) focusBtn.classList.toggle('active', OState.focusMode);
            if (togOrig) {
                togOrig.classList.toggle('active', OState.showOrig);
                togOrig.setAttribute('aria-pressed', OState.showOrig ? 'true' : 'false');
                const st = togOrig.querySelector('.tp-layer-state');
                if (st) st.textContent = OState.showOrig ? 'מוצג' : 'מוסתר';
            }
            if (togSimple) {
                togSimple.classList.toggle('active', OState.showSimple);
                togSimple.setAttribute('aria-pressed', OState.showSimple ? 'true' : 'false');
                const st = togSimple.querySelector('.tp-layer-state');
                if (st) st.textContent = OState.showSimple ? 'מוצג' : 'מוסתר';
            }
        }

        function highlightQuery(htmlSafeText, rawQuery) {
            const q = stripN(rawQuery || '').trim();
            if (q.length < 2) return htmlSafeText;
            const pat = Array.from(q)
                .map(ch => ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
                .join('[\\u0591-\\u05C7]*');
            return htmlSafeText.replace(new RegExp(pat + '[\\u0591-\\u05C7]*', 'g'), m => `<mark class="ot-highlight">${m}</mark>`);
        }

        function renderChapterUI(data, simpleMapArg) {
            if (simpleMapArg !== undefined) currentSimpleMap = simpleMapArg || {};
            const sMap = currentSimpleMap || {};
            const chaps = data.chapters || [];
            if (!chaps.length) {
                contentEl.innerHTML = '<div style="text-align:center;padding:2rem;">אין תוכן זמין</div>';
                return;
            }
            if (OState.chapIdx < 0 || OState.chapIdx >= chaps.length) OState.chapIdx = 0;

            chapSel.innerHTML = chaps.map((c, idx) => {
                const readMark = isChapRead(c.id) ? ' ✓' : '';
                const hasS = Array.isArray(sMap[c.id]) && sMap[c.id].length > 0;
                return `<option value="${idx}">${esc(c.titleHeb)}${hasS ? ' ✦' : ''}${readMark}</option>`;
            }).join('');
            chapSel.value = String(OState.chapIdx);

            const cur = chaps[OState.chapIdx];
            const simpleArr = (Array.isArray(sMap[cur.id]) && sMap[cur.id].length > 0) ? sMap[cur.id] : null;
            const hasSim = Boolean(simpleArr);
            if (layersGroup) layersGroup.style.display = hasSim ? '' : 'none';
            if (prevBtn) prevBtn.disabled = OState.chapIdx <= 0;
            if (nextBtn) nextBtn.disabled = OState.chapIdx >= chaps.length - 1;

            const rm = getReadMap();
            const readCount = chaps.filter(c => rm[c.id]).length;
            if (progLbl) progLbl.textContent = `נלמדו ${readCount} מתוך ${chaps.length}`;
            if (readBtn) {
                const done = isChapRead(cur.id);
                readBtn.className = `tp-read-toggle-btn ${done ? 'read' : 'unread'}`;
                readBtn.innerHTML = done
                    ? '<i class="fa-solid fa-circle-check"></i> <span>נלמד</span>'
                    : '<i class="fa-regular fa-circle-check"></i> <span>למדתי</span>';
            }

            syncControlUI();

            let showO = OState.showOrig;
            let showS = hasSim ? OState.showSimple : false;
            if (!showO && !showS) showO = true;
            if (window.ReaderWidthEngine) {
                const otWidthToolbar = document.getElementById(`ot-${meta.id}-width-toolbar`);
                window.ReaderWidthEngine.setActiveCols(section, otWidthToolbar, `ot_${meta.id}`, (showO && showS) ? 2 : 1);
            }

            lastRenderedItems = (cur.paragraphs || []).map((p, idx) => {
                const txtRaw = OState.withNikud ? p : stripN(p);
                const safeTxt = OState.searchQuery.trim().length >= 2
                    ? highlightQuery(esc(txtRaw), OState.searchQuery)
                    : esc(txtRaw);
                const sRaw = (hasSim && simpleArr[idx]) ? (OState.withNikud ? simpleArr[idx] : stripN(simpleArr[idx])) : '';
                const safeSim = (sRaw && OState.searchQuery.trim().length >= 2)
                    ? highlightQuery(esc(sRaw), OState.searchQuery)
                    : esc(sRaw);
                const hNum = toHebNum(idx + 1);
                return {
                    markKey: `ot:${meta.id}:${OState.unitId}:${cur.id}:${idx}`,
                    vKey: `ot_${meta.id}_${idx}`,
                    shortNum: hNum,
                    numLabel: `${esc(meta.itemPrefix)} ${hNum}`,
                    origHtml: safeTxt,
                    simpleHtml: safeSim
                };
            });

            const bannerHtml = `
                <div class="sh-chapter-banner">
                    <div class="sh-banner-title">
                        ${esc(data.titleHeb)} — ${esc(cur.titleHeb)}
                        ${hasSim ? '<span class="ob-simple-badge" style="margin-inline-start: 0.5rem;"><i class="fa-solid fa-sparkles"></i> כולל ביאור פשוט</span>' : ''}
                    </div>
                    <div class="sh-banner-meta">${cur.paragraphs.length} קטעים (${OState.chapIdx + 1} מתוך ${chaps.length})</div>
                </div>
            `;

            if (typeof window.renderUnifiedParagraphLayout === 'function') {
                window.renderUnifiedParagraphLayout(contentEl, {
                    items: lastRenderedItems,
                    layout: OState.layout,
                    prefixHtml: bannerHtml,
                    bannerTitle: `${esc(data.titleHeb)} • ${esc(cur.titleHeb)}`,
                    counterEl: otVmCounter,
                    columns: {
                        showOrig: showO,
                        showTrans: false,
                        showSimple: showS,
                        origLabel: esc(data.titleHeb || meta.titleHeb),
                        simpleLabel: 'ביאור פשוט'
                    }
                });
            }
            savePos();
            if (window.StartedBooksHub && OState.unitId) {
                window.StartedBooksHub.recordOralVisit(meta.id, OState.unitId, {
                    chapIdx: OState.chapIdx,
                    readCount,
                    totalChapters: chaps.length
                });
            }
        }

        function runSearch(q) {
            OState.searchQuery = q || '';
            const cleanQ = stripN(OState.searchQuery).trim();
            if (!currentLoadedData || cleanQ.length < 2) {
                searchBox.style.display = 'none';
                searchBox.innerHTML = '';
                if (currentLoadedData) renderChapterUI(currentLoadedData);
                return;
            }
            const hits = [];
            (currentLoadedData.chapters || []).forEach((ch, cIdx) => {
                const cSim = Array.isArray((currentSimpleMap || {})[ch.id]) ? currentSimpleMap[ch.id] : [];
                (ch.paragraphs || []).forEach((p, pIdx) => {
                    const plain = stripN(p);
                    const sPlain = cSim[pIdx] ? stripN(cSim[pIdx]) : '';
                    if (plain.includes(cleanQ) || sPlain.includes(cleanQ)) {
                        const snip = plain.includes(cleanQ) ? plain : sPlain;
                        hits.push({ cIdx, title: ch.titleHeb, pIdx, snippet: snip.slice(0, 150) });
                    }
                });
            });
            searchBox.style.display = 'block';
            if (!hits.length) {
                searchBox.innerHTML = `<div style="color:var(--text-muted);font-size:0.9rem;">לא נמצאו תוצאות עבור "${esc(cleanQ)}" ב${esc(currentLoadedData.titleHeb)}.</div>`;
            } else {
                const shown = hits.slice(0, 30);
                searchBox.innerHTML = `
                    <div style="font-weight:700;color:var(--accent-gold);margin-bottom:0.5rem;">נמצאו ${hits.length} התאמות ב${esc(currentLoadedData.titleHeb)}${hits.length > 30 ? ' (מציג 30 ראשונות)' : ''}:</div>
                    ${shown.map(h => `
                        <button type="button" class="ob-search-hit-card ot-search-jump" data-cidx="${h.cIdx}">
                            <span style="font-weight:700;color:var(--accent-gold);font-size:0.86rem;">${esc(h.title)} • ${esc(meta.itemPrefix)} ${toHebNum(h.pIdx + 1)}</span>
                            <span style="font-size:0.86rem;">${highlightQuery(esc(h.snippet), cleanQ)}...</span>
                        </button>
                    `).join('')}
                `;
                searchBox.querySelectorAll('.ot-search-jump').forEach(btn => {
                    btn.addEventListener('click', () => {
                        OState.chapIdx = Number(btn.getAttribute('data-cidx')) || 0;
                        renderChapterUI(currentLoadedData);
                        contentEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    });
                });
            }
            renderChapterUI(currentLoadedData);
        }

        function loadAndRender(pendingHighlightParaIdx) {
            populateUnits();
            syncControlUI();
            if (!OState.unitId) return;
            contentEl.innerHTML = `<div style="text-align:center;padding:3rem;color:var(--text-muted);">טוען את ${esc(meta.titleHeb)}...</div>`;
            Promise.all([
                window.loadOfflineOralUnit(meta.id, OState.unitId),
                (window.loadOfflineOralSimple ? window.loadOfflineOralSimple(meta.id, OState.unitId) : Promise.resolve({})).catch(() => ({}))
            ])
                .then(([data, simpleMap]) => {
                    currentLoadedData = data;
                    if (searchBox) { searchBox.style.display = 'none'; searchBox.innerHTML = ''; }
                    if (searchInput) searchInput.value = '';
                    OState.searchQuery = '';
                    renderChapterUI(data, simpleMap);
                    if (typeof pendingHighlightParaIdx === 'number' && pendingHighlightParaIdx >= 0) {
                        const targetCard = contentEl.querySelector(`[data-para-idx="${pendingHighlightParaIdx}"]`);
                        if (targetCard) {
                            targetCard.classList.add('cx-jump-highlight');
                            setTimeout(() => targetCard.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
                        }
                    }
                })
                .catch(err => {
                    contentEl.innerHTML = `<div style="text-align:center;padding:2rem;color:#e53e3e;">שגיאה בטעינה: ${esc(err && err.message)}</div>`;
                });
        }

        if (groupSel) {
            groupSel.addEventListener('change', () => {
                OState.groupFilter = groupSel.value;
                OState.chapIdx = 0;
                populateUnits();
                loadAndRender();
            });
        }
        if (unitSel) {
            unitSel.addEventListener('change', () => {
                OState.unitId = unitSel.value;
                OState.chapIdx = 0;
                loadAndRender();
            });
        }
        chapSel.addEventListener('change', () => {
            OState.chapIdx = Number(chapSel.value) || 0;
            if (currentLoadedData) {
                renderChapterUI(currentLoadedData);
                window.scrollTo({ top: 0, behavior: 'smooth' });
            }
        });
        prevBtn.addEventListener('click', () => {
            if (!currentLoadedData || OState.chapIdx <= 0) return;
            OState.chapIdx -= 1;
            renderChapterUI(currentLoadedData);
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
        nextBtn.addEventListener('click', () => {
            if (!currentLoadedData || OState.chapIdx >= currentLoadedData.chapters.length - 1) return;
            OState.chapIdx += 1;
            renderChapterUI(currentLoadedData);
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
        readBtn.addEventListener('click', () => {
            if (!currentLoadedData) return;
            const c = currentLoadedData.chapters[OState.chapIdx];
            if (!c) return;
            toggleChapRead(c.id);
            renderChapterUI(currentLoadedData);
        });
        searchInput.addEventListener('input', () => runSearch(searchInput.value));
        focusBtn.addEventListener('click', () => {
            OState.focusMode = !OState.focusMode;
            syncControlUI();
        });
        nikudBtn.addEventListener('click', () => {
            OState.withNikud = !OState.withNikud;
            savePrefs();
            if (currentLoadedData) renderChapterUI(currentLoadedData);
            else syncControlUI();
        });
        boldBtn.addEventListener('click', () => {
            OState.isBold = !OState.isBold;
            savePrefs();
            syncControlUI();
        });
        [
            [layAligned, 'aligned'],
            [layContinuous, 'continuous'],
            [layContinuous3, 'continuous3'],
            [laySplit, 'split'],
            [layRows, 'rows']
        ].forEach(([btn, mode]) => {
            if (btn) btn.addEventListener('click', () => {
                OState.layout = mode;
                savePrefs();
                if (currentLoadedData) renderChapterUI(currentLoadedData);
                else syncControlUI();
            });
        });
        if (window.VerseMarksEngine) {
            window.VerseMarksEngine.bindToolbar(
                otMarksToolbar,
                otVmClearBtn,
                () => lastRenderedItems,
                () => { if (currentLoadedData) renderChapterUI(currentLoadedData); }
            );
        }
        if (togOrig) {
            togOrig.addEventListener('click', () => {
                OState.showOrig = !OState.showOrig;
                if (!OState.showOrig && !OState.showSimple) OState.showSimple = true;
                savePrefs();
                if (currentLoadedData) renderChapterUI(currentLoadedData);
                else syncControlUI();
            });
        }
        if (togSimple) {
            togSimple.addEventListener('click', () => {
                OState.showSimple = !OState.showSimple;
                if (!OState.showSimple && !OState.showOrig) OState.showOrig = true;
                savePrefs();
                if (currentLoadedData) renderChapterUI(currentLoadedData);
                else syncControlUI();
            });
        }
        if (window.ReaderWidthEngine) {
            const otWidthToolbar = document.getElementById(`ot-${meta.id}-width-toolbar`);
            window.ReaderWidthEngine.bindToolbar(section, otWidthToolbar, `ot_${meta.id}`, 1);
        }
        fontDec.addEventListener('click', () => {
            if (OState.fontSize > 14) {
                OState.fontSize -= 2;
                savePrefs();
                if (currentLoadedData) renderChapterUI(currentLoadedData);
                else syncControlUI();
            }
        });
        fontInc.addEventListener('click', () => {
            if (OState.fontSize < 34) {
                OState.fontSize += 2;
                savePrefs();
                if (currentLoadedData) renderChapterUI(currentLoadedData);
                else syncControlUI();
            }
        });
        copyBtn.addEventListener('click', () => {
            if (!currentLoadedData) return;
            const c = currentLoadedData.chapters[OState.chapIdx];
            if (!c) return;
            const cSim = Array.isArray((currentSimpleMap || {})[c.id]) ? currentSimpleMap[c.id] : [];
            const lines = [`${currentLoadedData.titleHeb} — ${c.titleHeb}`];
            (c.paragraphs || []).forEach((p, i) => {
                lines.push(OState.withNikud ? p : stripN(p));
                if (cSim[i]) {
                    lines.push(`[ביאור פשוט]: ${OState.withNikud ? cSim[i] : stripN(cSim[i])}`);
                }
            });
            if (window.copyPlainText) window.copyPlainText(lines.join('\n\n'), copyBtn);
        });

        const otStartedMount = document.getElementById(`ot-started-mount-${meta.id}`);
        if (otStartedMount && window.StartedBooksHub) {
            window.StartedBooksHub.mountButton(otStartedMount, 'oral', () => `${meta.id}::${OState.unitId}`);
        }

        populateUnits();
        syncControlUI();
        viewRenderers[viewId] = loadAndRender;
        viewJumpers[meta.id] = function(unitId, chapIdx, paraIdx) {
            OState.groupFilter = 'all';
            if (groupSel) groupSel.value = 'all';
            if (unitId) OState.unitId = unitId;
            OState.chapIdx = typeof chapIdx === 'number' && chapIdx >= 0 ? chapIdx : 0;
            populateUnits();
            loadAndRender(paraIdx);
        };
    });

    window.renderOralTorahView = function(viewId) {
        if (viewRenderers[viewId]) viewRenderers[viewId]();
    };
    window.openOralTorahLocation = function(corpusId, unitId, chapIdx, paraIdx) {
        const navBtn = document.querySelector(`#nav-oral-torah-menu [data-target="oral-${corpusId}-view"]`);
        if (navBtn) navBtn.click();
        else if (typeof switchView === 'function') switchView(`oral-${corpusId}-view`);
        if (viewJumpers[corpusId]) viewJumpers[corpusId](unitId, chapIdx, paraIdx);
    };
}

// --- Phase D: Offline Chazal Cross-Reference Engine ---
function initPhaseDChazalXrefEngine() {
    const modal = document.getElementById('chazal-xref-modal');
    const modalClose = document.getElementById('chazal-xref-modal-close');
    const modalTitle = document.getElementById('chazal-xref-modal-title');
    const modalVerse = document.getElementById('chazal-xref-modal-verse');
    const modalBody = document.getElementById('chazal-xref-modal-body');

    if (window.ChazalXrefPrefs) {
        window.ChazalXrefPrefs.init();
        const uvaToggle = document.getElementById('uva-toggle-chazal');
        if (uvaToggle) {
            window.ChazalXrefPrefs.bindButton(uvaToggle, (isOn) => {
                if (isOn) {
                    const inp = document.getElementById('uva-verse-input');
                    if (inp && inp.value.trim()) {
                        inp.dispatchEvent(new Event('input'));
                    }
                }
            });
        }
    }

    const esc = s => String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    function closeModal() {
        if (modal) modal.classList.remove('active');
    }

    if (modal && modalClose) {
        modalClose.addEventListener('click', closeModal);
        modal.addEventListener('click', (e) => {
            if (e.target === modal) closeModal();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && modal.classList.contains('active')) closeModal();
        });
    }

    function openTargetInApp(targetSpec, chapIdx, paraIdx) {
        closeModal();
        if (!targetSpec) return;
        if (targetSpec.startsWith('ot:')) {
            const rest = targetSpec.slice(3);
            const slash = rest.indexOf('/');
            const corpusId = rest.slice(0, slash);
            const unitId = rest.slice(slash + 1);
            if (window.openOralTorahLocation) window.openOralTorahLocation(corpusId, unitId, chapIdx, paraIdx);
            return;
        }
        if (targetSpec.startsWith('ob:')) {
            const rest = targetSpec.slice(3);
            let bookId = rest;
            let partId = '';
            if (rest.startsWith('zohar/')) {
                bookId = 'zohar';
                partId = rest.slice(6);
            }
            if (window.openOfflineBookLocation) window.openOfflineBookLocation(bookId, partId, chapIdx, paraIdx);
            return;
        }
        if (targetSpec.startsWith('sh:')) {
            const num = parseInt(targetSpec.slice(3), 10);
            const navBtn = document.querySelector('#nav-kabbalah-menu [data-target="sefer-hachinuch-view"]');
            if (navBtn) navBtn.click();
            if (window.openMitzvahInSeferHaChinuch) window.openMitzvahInSeferHaChinuch(num);
        }
    }

    window.renderChazalLinksPanel = function(containerEl, osisBook, chapter, verse, verseLabelHeb) {
        if (!containerEl) return;
        if (!window.loadOfflineChazalLinks) {
            containerEl.innerHTML = '<div style="color:var(--text-muted);padding:0.75rem;">מנוע הצלבות חז״ל אינו טעון.</div>';
            return;
        }
        containerEl.innerHTML = '<div style="color:var(--text-muted);padding:0.75rem;">טוען הצלבות חז״ל מהמאגר המקומי...</div>';

        window.loadOfflineChazalLinks(osisBook).then(bookData => {
            const cats = (window.PhaseDChazalMeta && window.PhaseDChazalMeta.categories) || [];
            const catMap = {};
            cats.forEach(c => { catMap[c.code] = c.titleHeb; });

            const targets = (bookData && bookData.t) || [];
            const rawItems = (bookData && bookData.v && bookData.v[`${chapter}:${verse}`]) || [];
            if (!rawItems.length) {
                containerEl.innerHTML = `<div style="color:var(--text-muted);padding:0.75rem 0;">לא נמצאו הצלבות במאגרי חז״ל האופלייניים עבור ${esc(verseLabelHeb || `${chapter}:${verse}`)}.</div>`;
                return;
            }

            const countByCat = {};
            rawItems.forEach(it => { countByCat[it[0]] = (countByCat[it[0]] || 0) + 1; });

            let activeCat = -1; // -1 = all
            let limit = 25;

            function draw() {
                const filtered = activeCat === -1 ? rawItems : rawItems.filter(it => it[0] === activeCat);
                const visible = filtered.slice(0, limit);

                const tabsHtml = `
                    <div class="cx-tabs">
                        <button type="button" class="cx-tab${activeCat === -1 ? ' active' : ''}" data-cx-cat="-1">הכול (${rawItems.length})</button>
                        ${cats.filter(c => countByCat[c.code]).map(c => `
                            <button type="button" class="cx-tab${activeCat === c.code ? ' active' : ''}" data-cx-cat="${c.code}">${esc(c.titleHeb)} (${countByCat[c.code]})</button>
                        `).join('')}
                    </div>
                `;

                const listHtml = `
                    <div class="cx-list">
                        ${visible.map((it, idx) => {
                            const [cc, ti, chapIdx, paraIdx, lbl] = it;
                            const ts = targets[ti] || '';
                            const catHeb = catMap[cc] || '';
                            return `
                                <div class="cx-card" data-cx-idx="${idx}">
                                    <div class="cx-card-top">
                                        <div class="cx-card-title-wrap">
                                            <span class="cx-cat-pill">${esc(catHeb)}</span>
                                            <span class="cx-ref-label">${esc(lbl)}</span>
                                        </div>
                                        <div class="cx-card-actions">
                                            <button type="button" class="secondary-btn cx-preview-btn" data-ts="${esc(ts)}" data-c="${chapIdx}" data-p="${paraIdx}" style="padding:0.25rem 0.65rem;font-size:0.8rem;cursor:pointer;">
                                                <i class="fa-solid fa-eye"></i> הצג מקור
                                            </button>
                                            <button type="button" class="primary-btn cx-jump-btn" data-ts="${esc(ts)}" data-c="${chapIdx}" data-p="${paraIdx}" style="padding:0.25rem 0.65rem;font-size:0.8rem;cursor:pointer;">
                                                <i class="fa-solid fa-arrow-up-right-from-square"></i> פתח בספר
                                            </button>
                                        </div>
                                    </div>
                                    <div class="cx-excerpt" style="display:none;"></div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                    ${filtered.length > limit ? `<div style="text-align:center;margin-top:0.85rem;"><button type="button" class="secondary-btn cx-more-btn" style="padding:0.4rem 1.1rem;cursor:pointer;">הצג עוד (${filtered.length - limit} נוספים)</button></div>` : ''}
                `;

                containerEl.innerHTML = tabsHtml + listHtml;

                containerEl.querySelectorAll('.cx-tab').forEach(btn => {
                    btn.addEventListener('click', () => {
                        activeCat = Number(btn.getAttribute('data-cx-cat'));
                        limit = 25;
                        draw();
                    });
                });

                const moreBtn = containerEl.querySelector('.cx-more-btn');
                if (moreBtn) {
                    moreBtn.addEventListener('click', () => {
                        limit += 35;
                        draw();
                    });
                }

                containerEl.querySelectorAll('.cx-preview-btn').forEach(btn => {
                    btn.addEventListener('click', async () => {
                        const card = btn.closest('.cx-card');
                        const exBox = card && card.querySelector('.cx-excerpt');
                        if (!exBox) return;
                        if (exBox.style.display === 'block' && exBox.dataset.loaded === '1') {
                            exBox.style.display = 'none';
                            return;
                        }
                        exBox.style.display = 'block';
                        if (exBox.dataset.loaded === '1') return;
                        exBox.innerHTML = '<span style="color:var(--text-muted);">טוען מקור...</span>';
                        try {
                            const res = await window.resolveOfflineChazalExcerpt(
                                btn.getAttribute('data-ts'),
                                Number(btn.getAttribute('data-c')),
                                Number(btn.getAttribute('data-p'))
                            );
                            if (res && res.text) {
                                exBox.innerHTML = `
                                    <div style="font-size:0.8rem;color:var(--accent-gold);font-weight:700;margin-bottom:0.35rem;">${esc(res.titleHeb)}${res.chapTitle ? ' — ' + esc(res.chapTitle) : ''}</div>
                                    <div>${esc(res.text).replace(/\n/g, '<br>')}</div>
                                    ${res.simpleText ? `<div class="cx-excerpt-simple"><strong>ביאור פשוט:</strong> ${esc(res.simpleText)}</div>` : ''}
                                `;
                            } else {
                                exBox.textContent = 'לא נמצא טקסט לקטע זה.';
                            }
                            exBox.dataset.loaded = '1';
                        } catch (err) {
                            exBox.textContent = 'שגיאה בטעינת המקור: ' + (err && err.message);
                        }
                    });
                });

                containerEl.querySelectorAll('.cx-jump-btn').forEach(btn => {
                    btn.addEventListener('click', () => {
                        openTargetInApp(
                            btn.getAttribute('data-ts'),
                            Number(btn.getAttribute('data-c')),
                            Number(btn.getAttribute('data-p'))
                        );
                    });
                });
            }

            draw();
        }).catch(err => {
            containerEl.innerHTML = `<div style="color:#e53e3e;padding:0.75rem;">שגיאה בטעינת הצלבות חז״ל: ${esc(err && err.message)}</div>`;
        });
    };

    window.openChazalLinksModal = function(osisBook, chapter, verse, verseLabelHeb, verseText) {
        if (!modal || !modalBody) return;
        if (modalTitle) {
            modalTitle.innerHTML = `<i class="fa-solid fa-diagram-project"></i> הצלבות חז״ל ומקורות — ${esc(verseLabelHeb || `${osisBook} ${chapter}:${verse}`)}`;
        }
        if (modalVerse) {
            if (verseText) {
                modalVerse.textContent = verseText;
                modalVerse.style.display = 'block';
            } else {
                modalVerse.style.display = 'none';
            }
        }
        modal.classList.add('active');
        window.renderChazalLinksPanel(modalBody, osisBook, chapter, verse, verseLabelHeb);
    };

    window.attachTanakhPeshatChazalBadges = function(containerEl, verses) {
        if (!containerEl || !Array.isArray(verses) || !verses.length || !window.loadOfflineChazalLinks) return;
        if (window.ChazalXrefPrefs && !window.ChazalXrefPrefs.isEnabled()) return;
        const firstOsis = verses[0] && verses[0].bookOsis;
        if (!firstOsis) return;
        window.loadOfflineChazalLinks(firstOsis).then(bookData => {
            if (window.ChazalXrefPrefs && !window.ChazalXrefPrefs.isEnabled()) return;
            const vMap = (bookData && bookData.v) || {};
            verses.forEach(v => {
                const items = vMap[`${v.chapter}:${v.verse}`];
                if (!items || !items.length) return;
                const vKey = `${v.chapter}_${v.verse}`;
                const badgeBtn = document.createElement('button');
                badgeBtn.type = 'button';
                badgeBtn.className = 'tp-chazal-badge';
                badgeBtn.innerHTML = `<i class="fa-solid fa-diagram-project"></i> ${items.length} חז״ל`;
                badgeBtn.title = `הצג ${items.length} הצלבות חז״ל ומקורות אופליין לפסוק זה`;
                badgeBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const lbl = `${v.bookHeb} פרק ${numberToHebrew(v.chapter)} פסוק ${numberToHebrew(v.verse)}`;
                    window.openChazalLinksModal(v.bookOsis, v.chapter, v.verse, lbl, v.originalText || '');
                });

                const card = containerEl.querySelector(`.tp-row-card[data-vkey="${vKey}"] .tp-row-actions`);
                if (card) {
                    card.insertBefore(badgeBtn, card.firstChild);
                    return;
                }
                const alignedTarget = containerEl.querySelector(`.tp-aligned-row[data-vkey="${vKey}"] .tp-aligned-cell-mikra > div:last-child`)
                    || containerEl.querySelector(`.tp-aligned-row[data-vkey="${vKey}"] .tp-aligned-cell-peshat > div:last-child`)
                    || containerEl.querySelector(`.tp-aligned-row[data-vkey="${vKey}"] .tp-aligned-cell-simple > div:last-child`);
                if (alignedTarget) {
                    alignedTarget.appendChild(badgeBtn);
                    return;
                }
                const splitTarget = containerEl.querySelector(`.tp-split-verse-item[data-vkey="${vKey}"]`)
                    || containerEl.querySelector(`.tp-split-peshat-item[data-vkey="${vKey}"]`)
                    || containerEl.querySelector(`.tp-split-simple-item[data-vkey="${vKey}"]`);
                if (splitTarget) {
                    splitTarget.appendChild(badgeBtn);
                    return;
                }
                const contTarget = containerEl.querySelector(`.tp-cont-verse-mikra[data-vkey="${vKey}"]`)
                    || containerEl.querySelector(`.tp-cont-verse-peshat[data-vkey="${vKey}"]`)
                    || containerEl.querySelector(`.tp-cont-verse-simple[data-vkey="${vKey}"]`);
                if (contTarget) {
                    contTarget.appendChild(badgeBtn);
                }
            });
        }).catch(() => {});
    };
}








