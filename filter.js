// Pixel Parkour - chat and name filter. Runs on the SERVER so players can't skip it.
// Add words to LONG (safe to match anywhere) or SHORT (only matched as whole words).
const LEET = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s", "!": "i", "+": "t" };

const LONG = ["fuck", "shit", "bitch", "cunt", "whore", "slut", "nigg", "faggot", "retard", "asshole",
  "bastard", "pussy", "dickhead", "cocksucker", "bullshit", "wanker", "twat", "porn", "nazi", "hitler",
  "kike", "chink", "tranny", "blowjob", "handjob", "cumshot", "dildo", "molest", "pedo"];
const SHORT = ["ass", "sex", "dick", "cock", "fag", "rape", "kys", "hoe", "tit", "tits", "cum", "spic", "anal", "nude", "nudes"];

const collapse = s => s.replace(/(.)\1+/g, "$1");
const LONG_N = LONG.map(collapse);

function normalize(text) {
  const mapped = [...String(text).normalize("NFKC").toLowerCase()].map(c => LEET[c] || c).join("");
  const letters = mapped.replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
  return {
    spaced: letters.replace(/(.)\1{2,}/g, "$1$1"),   // "asss" -> "ass"
    tight: collapse(letters.replace(/\s/g, ""))       // "f u c k" -> "fuk"... compared with collapsed words
  };
}

const NUMW = /\b(zero|one|two|three|four|five|six|seven|eight|nine|oh)\b/g;
const SENSITIVE = [
  /[a-z0-9._%+-]+\s*(@|\(at\)|\[at\]|\bat\b)\s*[a-z0-9-]+\s*(\.|\(dot\)|\bdot\b)\s*[a-z]{2,}/i,           // email
  /(https?:\/\/|www\.)/i,                                                                                  // links
  /\b[a-z0-9-]+\s*(\.|\bdot\b)\s*(com|net|org|io|gg|me|tv|xyz|ru|co|app|dev|ly|link)\b/i,                  // domains
  /\b(snap(chat)?|insta(gram)?|discord|tiktok|whats\s?app|telegram|kik|facebook|twitter|skype)\b/i,        // other apps
  /\b(my|our|his|her)\s+(real\s+|full\s+|last\s+|first\s+)?(name|surname|address|phone|number|email|school|password|pass|age|city|town)\s+(is|are)\b/i,
  /\bi\s*(am|'m|m)\s+\d{1,2}\s*(y\/?o|yo|years?|yrs?)\b/i,                                                 // "i am 12 years"
  /\bi\s+live\s+(in|at|on|near)\b/i,
  /\b\d+\s+\w+\s+(street|st|road|rd|avenue|ave|lane|ln|drive|dr|blvd|court|ct|way)\b/i,                    // street address
  /\bpass(word|code)\b/i,
  /\b(credit|debit)\s*card\b/i
];

// Returns { ok: true } or { ok: false, reason }
function checkText(text) {
  const raw = String(text);
  const { spaced, tight } = normalize(raw);

  if (LONG_N.some(w => tight.includes(w))) return { ok: false, reason: "BAD LANGUAGE" };
  const words = spaced.split(" ");
  if (SHORT.some(w => words.includes(w))) return { ok: false, reason: "BAD LANGUAGE" };

  if (raw.replace(/\D/g, "").length >= 7) return { ok: false, reason: "NO PHONE NUMBERS OR LONG NUMBERS" };
  if ((spaced.match(NUMW) || []).length >= 6) return { ok: false, reason: "NO PHONE NUMBERS" };
  if (SENSITIVE.some(r => r.test(raw))) return { ok: false, reason: "NO PERSONAL INFO OR LINKS" };
  return { ok: true };
}

// Names: max 15 characters, no control characters, must pass the filter.
function cleanName(name) {
  const n = String(name == null ? "" : name).normalize("NFKC")
    .replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 15);
  if (!n || !checkText(n).ok) return "Player" + Math.floor(100 + Math.random() * 900);
  return n;
}

module.exports = { checkText, cleanName };
