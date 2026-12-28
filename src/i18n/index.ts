import cs, { plurals as csPlurals } from "./cs";
import en, { plurals as enPlurals } from "./en";

// Interface texts live in cs.ts and en.ts. To add a language, add a file with the same keys,
// list it in LANGUAGES and in the two tables below.

export const LANGUAGES = ["cs", "en"] as const;
export type Lang = (typeof LANGUAGES)[number];
export type TextKey = keyof typeof cs;
export type PluralKey = keyof typeof csPlurals;

const texts: Record<Lang, Record<TextKey, string>> = { cs, en };
const pluralForms: Record<Lang, Record<PluralKey, { one: string; few?: string; other: string }>> = { cs: csPlurals, en: enPlurals };

const STORAGE_KEY = "lang";

function readLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (LANGUAGES.includes(saved as Lang)) return saved as Lang;
  } catch {
    /* storage unavailable: fall through to the default */
  }
  return "cs";
}

/** The language of this browser. Czech until the person switches. */
export const lang: Lang = readLang();

/** Remembers the choice in this browser and reloads, so every text on the page is rebuilt in the new language. */
export function setLang(next: Lang) {
  if (next === lang) return;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    return;
  }
  window.location.reload();
}

const fill = (text: string, params?: Record<string, string | number>) =>
  params ? text.replace(/\{(\w+)\}/g, (whole, name) => (name in params ? String(params[name]) : whole)) : text;

/** The text for a key in the current language, with {placeholders} filled in. */
export function t(key: TextKey, params?: Record<string, string | number>): string {
  return fill(texts[lang][key] ?? cs[key] ?? key, params);
}

const rules = new Intl.PluralRules(lang);

/** A counted thing in the right grammatical form: tn("files", 3) → "3 soubory" / "3 files". */
export function tn(key: PluralKey, n: number): string {
  const forms = pluralForms[lang][key] as Record<string, string>;
  return fill(forms[rules.select(n)] ?? forms.other, { n });
}
