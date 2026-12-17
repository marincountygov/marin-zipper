// Marin App Shell word lists: look up a key, fill its named slots and pick its plural form. No DOM access, so
// tests/text-core.test.js runs it in Node; scripts/build.py inlines it into marinos.js, where it reads the shell's word
// list (src/text.json, built in) and the app's (the page's <script type="application/json" id="marin-text">, written by
// build-text.py). See "Text" in docs/components.md and Marin UI's schemas/text.schema.json.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MarinTextCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PLURAL_FORMS = ['zero', 'one', 'two', 'few', 'many', 'other'];

  // A slot's value: a number is written the way the language writes numbers; anything else as text.
  function slotText(value, lang) {
    if (typeof value === 'number' && Number.isFinite(value)) return new Intl.NumberFormat(lang).format(value);
    return value == null ? '' : String(value);
  }

  /** Split a string at its {slots}: ["Step ", { slot: "n" }, " of ", { slot: "total" }]. */
  function parts(text) {
    const out = [];
    const pattern = /\{([a-zA-Z][a-zA-Z0-9]*)\}/g;
    let last = 0;
    let match;
    while ((match = pattern.exec(text))) {
      if (match.index > last) out.push(text.slice(last, match.index));
      out.push({ slot: match[1] });
      last = pattern.lastIndex;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
  }

  /**
   * makeText({ shell, app, lang, strict }) returns text(key, values) and text.parts(key, values).
   *   shell, app: word lists ({ lang, text: { key: entry } }); an app's key wins only where the shell's entry is overridable.
   *   strict: an unknown key throws (tests); otherwise it warns once and gives the key back, so a gap is easy to see.
   * An entry is a string, or { text } or plural forms ({ one, other, ... }) with an optional note for writers.
   */
  function makeText(options) {
    const shell = (options && options.shell && options.shell.text) || {};
    const app = (options && options.app && options.app.text) || {};
    const lang = (options && options.lang) || (options && options.app && options.app.lang) || (options && options.shell && options.shell.lang) || 'en';
    const strict = Boolean(options && options.strict);
    const warned = new Set();
    let plurals = null;

    function entryOf(key) {
      const own = Object.prototype.hasOwnProperty.call(app, key) ? app[key] : undefined;
      const base = Object.prototype.hasOwnProperty.call(shell, key) ? shell[key] : undefined;
      if (own !== undefined && (base === undefined || (base && typeof base === 'object' && base.overridable))) return own;
      return base;
    }

    function pick(entry, values) {
      if (typeof entry === 'string') return entry;
      if (!entry || typeof entry !== 'object') return null;
      if (typeof entry.text === 'string') return entry.text;
      const count = values && typeof values.count === 'number' ? values.count : NaN;
      if (Number.isFinite(count)) {
        if (count === 0 && typeof entry.zero === 'string') return entry.zero;
        if (!plurals) plurals = new Intl.PluralRules(lang);
        const form = plurals.select(count);
        if (typeof entry[form] === 'string') return entry[form];
      }
      return typeof entry.other === 'string' ? entry.other : null;
    }

    function raw(key, values) {
      const found = pick(entryOf(key), values);
      if (found !== null) return found;
      if (strict) throw new Error('marinText: no word list has the key "' + key + '"');
      if (!warned.has(key) && typeof console !== 'undefined') {
        warned.add(key);
        console.warn('[Marin App Shell] marinText: no word list has the key "' + key + '"');
      }
      return key;
    }

    /** The words for a key, with each {slot} filled from values. */
    function text(key, values) {
      return parts(raw(key, values)).map((part) => (typeof part === 'string' ? part : slotText(values ? values[part.slot] : '', lang))).join('');
    }
    /** The same words as a list, with a slot whose value is not text or a number (a link, an element) left as that value. */
    text.parts = function (key, values) {
      return parts(raw(key, values)).map((part) => {
        if (typeof part === 'string') return part;
        const value = values ? values[part.slot] : '';
        return value !== null && typeof value === 'object' ? value : slotText(value, lang);
      });
    };
    text.has = (key) => pick(entryOf(key), { count: 2 }) !== null;
    text.lang = lang;
    return text;
  }

  return { makeText, parts, PLURAL_FORMS };
});
