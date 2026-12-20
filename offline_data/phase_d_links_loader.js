// Auto-generated Phase D Chazal Cross-Reference Lazy Loader
window.OfflineChazalLinks = window.OfflineChazalLinks || {};
window.PhaseDChazalMeta = {
  "categories": [
    {
      "code": 0,
      "id": "bavli",
      "titleHeb": "תלמוד בבלי"
    },
    {
      "code": 1,
      "id": "yerushalmi",
      "titleHeb": "תלמוד ירושלמי"
    },
    {
      "code": 2,
      "id": "mishnah",
      "titleHeb": "משנה"
    },
    {
      "code": 3,
      "id": "midrash_halakhah",
      "titleHeb": "מדרש הלכה"
    },
    {
      "code": 4,
      "id": "midrash_aggadah",
      "titleHeb": "מדרש אגדה"
    },
    {
      "code": 5,
      "id": "zohar",
      "titleHeb": "ספר הזוהר"
    },
    {
      "code": 6,
      "id": "musar_hasidut",
      "titleHeb": "מוסר, מחשבה וחסידות"
    },
    {
      "code": 7,
      "id": "chinuch",
      "titleHeb": "ספר החינוך"
    }
  ],
  "books": {
    "Gen": {
      "verses": 1569,
      "links": 20293
    },
    "Exod": {
      "verses": 1154,
      "links": 18107
    },
    "Lev": {
      "verses": 908,
      "links": 15503
    },
    "Num": {
      "verses": 1153,
      "links": 12619
    },
    "Deut": {
      "verses": 995,
      "links": 21416
    },
    "Josh": {
      "verses": 339,
      "links": 1617
    },
    "Judg": {
      "verses": 320,
      "links": 1282
    },
    "1Sam": {
      "verses": 497,
      "links": 2388
    },
    "2Sam": {
      "verses": 392,
      "links": 1565
    },
    "1Kgs": {
      "verses": 466,
      "links": 2069
    },
    "2Kgs": {
      "verses": 351,
      "links": 1217
    },
    "Isa": {
      "verses": 1126,
      "links": 9816
    },
    "Jer": {
      "verses": 753,
      "links": 3970
    },
    "Ezek": {
      "verses": 680,
      "links": 3241
    },
    "Hos": {
      "verses": 164,
      "links": 1183
    },
    "Joel": {
      "verses": 59,
      "links": 351
    },
    "Amos": {
      "verses": 105,
      "links": 691
    },
    "Obad": {
      "verses": 18,
      "links": 193
    },
    "Jonah": {
      "verses": 43,
      "links": 231
    },
    "Mic": {
      "verses": 85,
      "links": 633
    },
    "Nah": {
      "verses": 31,
      "links": 148
    },
    "Hab": {
      "verses": 47,
      "links": 396
    },
    "Zeph": {
      "verses": 35,
      "links": 185
    },
    "Hag": {
      "verses": 29,
      "links": 149
    },
    "Zech": {
      "verses": 166,
      "links": 1080
    },
    "Mal": {
      "verses": 56,
      "links": 820
    },
    "Ps": {
      "verses": 2276,
      "links": 16450
    },
    "Prov": {
      "verses": 827,
      "links": 6353
    },
    "Job": {
      "verses": 703,
      "links": 3605
    },
    "Song": {
      "verses": 122,
      "links": 2459
    },
    "Ruth": {
      "verses": 86,
      "links": 593
    },
    "Lam": {
      "verses": 155,
      "links": 1249
    },
    "Eccl": {
      "verses": 226,
      "links": 2413
    },
    "Esth": {
      "verses": 161,
      "links": 1227
    },
    "Dan": {
      "verses": 275,
      "links": 1733
    },
    "Ezra": {
      "verses": 125,
      "links": 338
    },
    "Neh": {
      "verses": 139,
      "links": 457
    },
    "1Chr": {
      "verses": 314,
      "links": 1093
    },
    "2Chr": {
      "verses": 349,
      "links": 1031
    }
  }
};

(function() {
    const pendingBookLoads = {};

    window.loadOfflineChazalLinks = function(osisBook) {
        if (!osisBook) return Promise.resolve({ t: [], v: {} });
        if (window.OfflineChazalLinks && window.OfflineChazalLinks[osisBook]) {
            return Promise.resolve(window.OfflineChazalLinks[osisBook]);
        }
        if (pendingBookLoads[osisBook]) return pendingBookLoads[osisBook];
        const src = "offline_data/chazal_links/" + encodeURIComponent(osisBook) + ".js";
        pendingBookLoads[osisBook] = new Promise(function(resolve, reject) {
            const s = document.createElement("script");
            s.src = src;
            s.onload = function() {
                resolve((window.OfflineChazalLinks && window.OfflineChazalLinks[osisBook]) || { t: [], v: {} });
            };
            s.onerror = function() {
                reject(new Error("Failed loading Chazal links for " + osisBook));
            };
            document.head.appendChild(s);
        });
        return pendingBookLoads[osisBook];
    };

    window.resolveOfflineChazalExcerpt = async function(targetSpec, chapIdx, paraIdx) {
        if (!targetSpec) return null;
        if (targetSpec.startsWith("ot:")) {
            const rest = targetSpec.slice(3);
            const slash = rest.indexOf("/");
            const corpusId = rest.slice(0, slash);
            const unitId = rest.slice(slash + 1);
            const data = await window.loadOfflineOralUnit(corpusId, unitId);
            const ch = (data.chapters || [])[chapIdx] || {};
            const paras = ch.paragraphs || [];
            const pi = (paraIdx >= 0 && paraIdx < paras.length) ? paraIdx : 0;
            return {
                titleHeb: data.titleHeb || "",
                chapTitle: ch.titleHeb || "",
                text: paras[pi] || "",
                simpleText: ""
            };
        }
        if (targetSpec.startsWith("ob:")) {
            const rest = targetSpec.slice(3);
            let bookId = rest;
            let partId = "";
            if (rest.startsWith("zohar/")) {
                bookId = "zohar";
                partId = rest.slice(6);
            }
            const [data, simpleMap] = await Promise.all([
                window.loadOfflineBookData(bookId, partId),
                window.loadOfflineBookSimple ? window.loadOfflineBookSimple(bookId, partId).catch(() => ({})) : Promise.resolve({})
            ]);
            const ch = (data.chapters || [])[chapIdx] || {};
            const paras = ch.paragraphs || [];
            const pi = (paraIdx >= 0 && paraIdx < paras.length) ? paraIdx : 0;
            const simArr = (simpleMap && ch.id && Array.isArray(simpleMap[ch.id])) ? simpleMap[ch.id] : [];
            const trans = (ch.translations && ch.translations[pi]) ? ch.translations[pi] : "";
            return {
                titleHeb: data.titleHeb || "",
                chapTitle: ch.titleHeb || "",
                text: trans ? (paras[pi] + "\n\n[תרגום]: " + trans) : (paras[pi] || ""),
                simpleText: simArr[pi] || ""
            };
        }
        if (targetSpec.startsWith("sh:")) {
            const num = Number(targetSpec.slice(3));
            const idx = Array.isArray(window.SeferHaChinuchIndex) ? window.SeferHaChinuchIndex : [];
            const item = idx.find(m => m.num === num);
            if (!item) return null;
            const [paras, simParas] = await Promise.all([
                window.loadMitzvahFullText ? window.loadMitzvahFullText(item) : Promise.resolve([]),
                window.loadMitzvahSimpleText ? window.loadMitzvahSimpleText(item).catch(() => []) : Promise.resolve([])
            ]);
            const pi = (paraIdx >= 0 && paraIdx < paras.length) ? paraIdx : 0;
            return {
                titleHeb: "ספר החינוך",
                chapTitle: "מצווה " + num + " — " + (item.title || ""),
                text: paras[pi] || item.excerpt || "",
                simpleText: simParas[pi] || ""
            };
        }
        return null;
    };
})();
