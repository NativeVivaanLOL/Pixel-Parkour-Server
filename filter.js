// Pixel Parkour - Production $0 Server-Side Chat & Name Filter
// Combines instant street/road/avenue/room regexes + live OpenStreetMap lookup.

const LEET = {
  "0": "o", "1": "i", "3": "e", "4": "a", "5": "s",
  "7": "t", "@": "a", "$": "s", "!": "i", "+": "t", "8": "b", "9": "g"
};

// STRICT FONT BAN: Blocks fancy Unicode fonts, Zalgo text, upside-down letters,
// circled characters, non-Latin scripts, or invisible characters outside standard ASCII (0x20-0x7E).
function hasBannedFont(str) {
  return /[^\x20-\x7E]/.test(String(str == null ? "" : str));
}

// Matched anywhere inside text (even without spaces)
const LONG = [
  "fuck", "shit", "bitch", "cunt", "whore", "slut", "nigg", "faggot", "retard", "asshole",
  "bastard", "pussy", "dickhead", "cocksucker", "bullshit", "wanker", "twat", "porn", "nazi", "hitler",
  "kike", "chink", "tranny", "blowjob", "handjob", "cumshot", "dildo", "molest", "crap", "fck", "wtf", "wth", "pedo"
];

// Matched only as standalone whole words
const SHORT = [
  "ass", "dih", "sex", "dick", "cock", "fag", "rape", "kys", "hoe", "tit", "tits",
  "cum", "spic", "anal", "nude", "nudes", "hell"
];

const collapse = s => s.replace(/(.)\1+/g, "$1");
const reverseStr = s => [...s].reverse().join("");
const LONG_N = LONG.map(collapse);

// Collapse single letters separated by spaces OR punctuation ("d.u.b.a.i" / "d u b a i" -> "dubai")
function collapseSeparatedLetters(str) {
  return str.replace(/\b(?:[a-z][\s._\-/*|+~]+){2,}[a-z]\b/gi, match =>
    match.replace(/[\s._\-/*|+~]+/g, "")
  );
}

// Convert Roman numerals (including "room I" / "floor I") to digits
const ROMAN_MAP = {
  ii: "2", iii: "3", iv: "4", v: "5", vi: "6", vii: "7", viii: "8", ix: "9", x: "10",
  xi: "11", xii: "12", xiii: "13", xiv: "14", xv: "15", xvi: "16", xvii: "17", xviii: "18", xix: "19", xx: "20"
};

function replaceRomans(str) {
  return str
    .replace(/\b(room|rm|floor|flr|flat|villa|tower|block|blk|gate|unit|suite|apt)\s+i\b/gi, "$1 1")
    .replace(/\b(ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii|xiii|xiv|xv|xvi|xvii|xviii|xix|xx)\b/gi, m =>
      ROMAN_MAP[m.toLowerCase()] || m
    );
}

function normalize(text) {
  const clean = collapseSeparatedLetters(String(text == null ? "" : text).toLowerCase());
  const mapped = [...clean].map(c => LEET[c] || c).join("");
  const letters = mapped.replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
  const tight = collapse(letters.replace(/\s/g, ""));
  return {
    spaced: letters.replace(/(.)\1{2,}/g, "$1$1"), // "asss" -> "ass"
    tight,                                           // "f u c k" -> "fuk"
    tightReversed: reverseStr(tight)                 // "kcuf" -> "fuk"
  };
}

// Number words + ordinals
const NUMW = /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|oh|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth)\b/gi;
const GLUED_NUMW = /(zero|one|two|three|four|five|six|seven|eight|nine|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth){2,}/gi;
const SINGLE_NUM_PART = /(zero|one|two|three|four|five|six|seven|eight|nine|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)/gi;

const WORD_TO_DIGIT = {
  zero: "0", oh: "0", one: "1", first: "1", two: "2", second: "2", three: "3", third: "3",
  four: "4", fourth: "4", five: "5", fifth: "5", six: "6", sixth: "6", seven: "7", seventh: "7",
  eight: "8", eighth: "8", nine: "9", ninth: "9", ten: "10", tenth: "10", eleven: "11", eleventh: "11",
  twelve: "12", twelfth: "12", thirteen: "13", thirteenth: "13", fourteen: "14", fourteenth: "14",
  fifteen: "15", fifteenth: "15", sixteen: "16", sixteenth: "16", seventeen: "17", seventeenth: "17",
  eighteen: "18", eighteenth: "18", nineteen: "19", nineteenth: "19", twenty: "20", twentieth: "20",
  thirty: "30", forty: "40", fifty: "50", sixty: "60", seventy: "70", eighty: "80",
  ninety: "90", hundred: "100", thousand: "1000"
};

// Building/room/flat/villa/lobby/cluster keywords (also catches game room prefix "pk")
const LOCATION_UNIT_REGEX = /\b(room|rm|suite|ste|apt|apartment|flat|villa|bldg|building|tower|block|blk|cluster|phase|sector|zone|unit|floor|flr|lobby|code|gate|hotel|pk)\b/i;

// Instant block for UAE/global neighborhoods, cities, 3-letter airport codes, & vowel-dropped forms
const LOCAL_PLACES = /\b(dubai|dbi|dxb|dbx|abu\s*dhabi|abdhb|auh|sharjah|shrjh|shj|ajman|ajmn|ajm|ras\s*al\s*khaimah|rak|fujairah|fjr|umm\s*al\s*quwain|uaq|jbr|jlt|difc|dso|deira|karama|krma|bur\s*dubai|mankhool|mnkhl|satwa|al\s*barsha|brsha|business\s*bay|dubai\s*marina|marina|mrna|palm\s*jumeirah|jumeirah|jmrh|mirdif|mrdf|al\s*nahda|nhda|quoz|al\s*quoz|silicon\s*oasis|international\s*city|discovery\s*gardens|motor\s*city|sports\s*city|arabian\s*ranches|burj\s*khalifa|dubai\s*mall|mall\s*of\s*the\s*emirates|golden\s*sands|gldn\s*snds)\b/i;

// Personal info, social media handles, links, numbered streets, AND unnumbered street/road/avenue names
const SENSITIVE = [
  /[a-z0-9._%+-]+\s*(@|\(at\)|\[at\]|\bat\b)\s*[a-z0-9-]+\s*(\.|\(dot\)|\bdot\b)\s*[a-z]{2,}/i,           // email
  /(https?:\/\/|www\.)/i,                                                                                  // links
  /\b[a-z0-9-]+\s*(\.|\bdot\b)\s*(com|net|org|io|gg|me|tv|xyz|ru|co|app|dev|ly|link|ae|uk|ca|us|in)\b/i,   // domains
  /\b(snap(chat)?|insta(gram)?|discord|tiktok|whats\s?app|telegram|kik|facebook|twitter|skype|roblox|youtube|yt|signal)\b/i, // social apps
  /\b(my|our|his|her|ur|your)\s+(real\s+|full\s+|last\s+|first\s+)?(name|surname|address|phone|number|email|school|password|pass|age|city|town|room|flat|villa|building|hotel)\s*(is|are|\?)?\b/i,
  /\bi\s*(am|'m|m)\s+\d{1,2}\s*(y\/?o|yo|years?|yrs?)\b/i,                                                 // "i am 12 years"
  /\bi\s+live\s+(in|at|on|near|by)\b/i,                                                                    // "i live in..."
  /\bwhere\s+(do\s+u|do\s+you|u|you)\s+(live|stay)\b/i,                                                    // "where do you live"
  // Numbered street addresses ("123 Main St", "45 Oak Avenue")
  /\b\d{1,5}\s+[a-z0-9\s]{2,25}\b(street|st|road|rd|avenue|ave|lane|ln|drive|dr|boulevard|blvd|court|ct|way|place|pl|terrace|ter|parkway|pkwy|highway|hwy|circle|cir|crescent|cres)\b/i,
  // Unnumbered named streets, roads, avenues, & residential communities ("Sheikh Zayed Road", "Al Wasl St", "Marina Walk")
  /\b[a-z]{3,}\s+(street|st|road|rd|avenue|ave|lane|ln|drive|dr|boulevard|blvd|court|ct|way|crescent|cres|corniche|promenade|walk|residences|heights|vistas|greens|meadows|springs|lakes|views|islands|creek|harbour|harbor)\b/i,
  /\bpass(word|code)\b/i,
  /\b(credit|debit)\s*card\b/i,
  /\b(room|rm|suite|ste|apt|apartment|flat|villa|bldg|building|unit|floor|flr|lobby|code|hotel)\s*(number|num|no|#|:|-)?\s*([a-z0-9]{1,6}|[ivx]{1,5})\b/i
];
// Tracks recent messages, name changes, & digits sent per player (15s) AND room-wide location prompts (10s)
const recentChatHistory = new Map();
const roomLocationPrompt = new Map();

function getRecentHistory(playerKey) {
  if (!playerKey) return [];
  const now = Date.now();
  const valid = (recentChatHistory.get(playerKey) || []).filter(entry => now - entry.time < 15000);
  recentChatHistory.set(playerKey, valid);
  return valid;
}

function recordHistory(playerKey, digits, text) {
  if (!playerKey) return;
  const history = getRecentHistory(playerKey);
  history.push({ time: Date.now(), digits, text });
  if (recentChatHistory.size > 2000) recentChatHistory.clear();
  recentChatHistory.set(playerKey, history);
}

function clearHistory(playerKey) {
  if (playerKey) recentChatHistory.delete(playerKey);
}

// Free OpenStreetMap (Nominatim) real-place lookup with cache & smart filtering
const placeCache = new Map();
let nextAllowedMapTime = 0;
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const SAFE_WORDS = /^(gg|wp|gl|hf|ez|nice|cool|lol|lmao|bro|bruh|yes|no|ok|okay|hi|hey|hello|bye|help|wait|go|ready|start|win|lose|rip|oof|why|what|how|who|same|lag|lagging|jump|run|fast|slow|hard|easy|spawn|level|stage|tower|park|gold|coin|coins|team|race|coop|monster|play|game|good|bad|next|stop|here|there|come|back|sorry|thanks|thx|pls|please|noob|pro|class|glass|shell)$/i;
const FILLER_WORDS = /\b(yo|hey|hi|bro|bruh|come|meet|me|at|in|on|near|to|from|live|living|stay|staying|my|address|location|place|is|its|it's|rn|right|now|plz|please|pls|today|tonight|dm|add)\b/gi;

const REAL_PLACE_CLASSES = new Set(["place", "building", "highway", "boundary", "landuse", "residential", "amenity"]);

async function queryNominatim(text) {
  const cleaned = collapseSeparatedLetters(text.trim().toLowerCase());
  if (cleaned.length < 4 || SAFE_WORDS.test(cleaned)) return false;

  // Never block single normal English words (e.g. "glass", "shell", "class") on OpenStreetMap
  const wordCount = cleaned.split(/\s+/).length;
  if (wordCount < 2) return false;

  if (placeCache.has(cleaned)) return placeCache.get(cleaned);

  const now = Date.now();
  const waitMs = Math.max(0, nextAllowedMapTime - now);
  nextAllowedMapTime = now + waitMs + 1100;
  if (waitMs > 0) await sleep(waitMs);

  try {
    const endpoint = "https://openstreetmap.org";
    const params = new URLSearchParams({
      format: "json",
      limit: "1",
      q: cleaned
    });

    const res = await fetch(`${endpoint}?${params.toString()}`, {
      headers: {
        // Put your real email here so OpenStreetMap never blocks your server
        "User-Agent": "PixelParkourGameServer/1.0 (your-email@example.com)"
      }
    });

    if (!res.ok) return false;
    const data = await res.json();
    const firstHit = Array.isArray(data) && data.length > 0 ? data.at(0) : null;
    const isReal = Boolean(firstHit && REAL_PLACE_CLASSES.has(firstHit.class));

    if (placeCache.size > 3000) placeCache.clear();
    placeCache.set(cleaned, isReal);
    return isReal;
  } catch (err) {
    console.error("OpenStreetMap lookup error:", err);
    return false;
  }
}

async function checkText(text, playerKey = null, roomCode = null, username = "", maxDigits = 2) {
  const raw = String(text == null ? "" : text);
  if (!raw.trim()) return { ok: false, reason: "EMPTY MESSAGE" };

  // 1. STRICT FONT & UNICODE BAN
  if (hasBannedFont(raw)) {
    return { ok: false, reason: "NO FANCY FONTS OR SPECIAL SYMBOLS" };
  }

  const { spaced, tight, tightReversed } = normalize(raw);
  const collapsedRaw = collapseSeparatedLetters(raw);
  const reversedRaw = reverseStr(collapsedRaw);

  // 2. Profanity check (normal + reversed)
  if (LONG_N.some(w => tight.includes(w) || tightReversed.includes(w))) {
    return { ok: false, reason: "BAD LANGUAGE" };
  }
  const words = spaced.split(" ");
  if (SHORT.some(w => words.includes(w))) {
    return { ok: false, reason: "BAD LANGUAGE" };
  }

  // 3. Block math expressions used to hide room numbers ("700 + 2", "351 * 2")
  if (/\d+\s*[+\-*/x=]\s*\d+/i.test(collapsedRaw)) {
    return { ok: false, reason: "NO MATH CODES OR NUMBERS" };
  }

  // 4. Normalize written numbers, ordinals ("third"), Roman numerals ("room I", "VII"), glued words, & lookalike letters
  const numNormalized = replaceRomans(collapsedRaw)
    .toLowerCase()
    .replace(NUMW, m => WORD_TO_DIGIT[m])
    .replace(GLUED_NUMW, m => m.replace(SINGLE_NUM_PART, d => WORD_TO_DIGIT[d]))
    .replace(/(?<=\d)[oqlisbz]|[oqlisbz](?=\d)/g, c => ({
      o: "0", q: "0", l: "1", i: "1", s: "5", b: "8", z: "2"
    }[c]));

  const digitsOnly = numNormalized.replace(/\D/g, "");

  // 5. Block any single message with more digits than the caller allows
  //    (chat allows 5, names keep the stricter default of 2).
  if (digitsOnly.length > maxDigits) {
    return { ok: false, reason: "NO NUMBERS OVER " + maxDigits + " DIGITS" };
  }

  // 6. Block 1- or 2-digit numbers when paired with room/flat/villa/building/pk keywords (forward or reversed)
  if ((LOCATION_UNIT_REGEX.test(collapsedRaw) || LOCATION_UNIT_REGEX.test(reversedRaw)) && digitsOnly.length > 0) {
    return { ok: false, reason: "NO ROOM OR BUILDING NUMBERS" };
  }

  // 7. Block 2-player collaborative room/address leaks
  const now = Date.now();
  if (roomCode && digitsOnly.length > 0) {
    const lastPrompt = roomLocationPrompt.get(roomCode) || 0;
    if (now - lastPrompt < 10000) {
      return { ok: false, reason: "NO SHARING ROOM NUMBERS" };
    }
  }
  if (roomCode && (LOCATION_UNIT_REGEX.test(collapsedRaw) || LOCATION_UNIT_REGEX.test(reversedRaw))) {
    if (roomLocationPrompt.size > 1000) roomLocationPrompt.clear();
    roomLocationPrompt.set(roomCode, now);
  }

  // 8. Block splitting digits, vertical letters ("d"->"u"->"b"->"a"->"i"), or username+chat combos
  const history = getRecentHistory(playerKey);
  const pastDigits = history.map(h => h.digits).join("");
  const totalDigits = pastDigits + digitsOnly;

  if (digitsOnly.length > 0 && totalDigits.length > maxDigits) {
    return { ok: false, reason: "NO SPLITTING NUMBERS ACROSS MESSAGES" };
  }

  const combinedText = collapseSeparatedLetters([username, ...history.map(h => h.text), collapsedRaw].join(" "));
  const acrosticText = [...history.map(h => h.text), collapsedRaw].join("").replace(/[^a-z0-9]/gi, "").toLowerCase();

  if (LOCATION_UNIT_REGEX.test(combinedText) && totalDigits.length > 0) {
    return { ok: false, reason: "NO SPLITTING ROOM NUMBERS" };
  }

  // 9. Instant 0ms block for local neighborhoods, cities, 3-letter codes, leet-decoded, reversed, & acrostic text
  if (
    LOCAL_PLACES.test(collapsedRaw) ||
    LOCAL_PLACES.test(reversedRaw) ||
    LOCAL_PLACES.test(spaced) ||
    LOCAL_PLACES.test(combinedText) ||
    LOCAL_PLACES.test(acrosticText)
  ) {
    return { ok: false, reason: "NO REAL LOCATIONS OR CITIES" };
  }

  // 10. Block emails, links, social apps, streets/roads/avenues, and personal info patterns
  if (SENSITIVE.some(r => r.test(collapsedRaw) || r.test(combinedText) || r.test(acrosticText))) {
    return { ok: false, reason: "NO PERSONAL INFO OR LINKS" };
  }

  // 11. Query OpenStreetMap on raw text, filler-stripped text, AND combined recent messages
  const strippedCore = collapsedRaw.replace(FILLER_WORDS, " ").replace(/\s+/g, " ").trim();
  if (await queryNominatim(collapsedRaw)) {
    return { ok: false, reason: "NO REAL ADDRESSES OR LOCATIONS" };
  }
  if (strippedCore && strippedCore !== collapsedRaw.trim() && await queryNominatim(strippedCore)) {
    return { ok: false, reason: "NO REAL ADDRESSES OR LOCATIONS" };
  }
  if (history.length > 0 && await queryNominatim(combinedText)) {
    return { ok: false, reason: "NO SPLITTING ADDRESSES ACROSS MESSAGES" };
  }

  // Save clean message to player's 15-second history
  recordHistory(playerKey, digitsOnly, collapsedRaw);

  return { ok: true };
}

async function cleanName(name, playerKey = null) {
  const raw = String(name == null ? "" : name).trim();
  if (!raw || hasBannedFont(raw)) return "Player";

  const n = raw
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 15);

  if (!n || !(await checkText(n, playerKey)).ok) return "Player";
  return n;
}

module.exports = { checkText, cleanName, clearHistory };
