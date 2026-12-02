// client/src/pages/Campaign/Components/Editor/richTextHtml.js
//
// HTML helpers for the WYSIWYG Campaign Text Editor.
//
// The editor stores its content as a limited subset of HTML:
//   blocks : <p> <h1> <h2> <h3> <blockquote> <ul> <ol> <li> <hr> <div>
//   inline : <strong>/<b> <em>/<i> <u> <s> <code> <span style> <a href> <br>
// Only a short list of CSS properties survives on `style` attributes, and
// links are restricted to http(s)/mailto/tel. Everything else is unwrapped
// (text kept, tag dropped) or removed, so a paste from Word, Google Docs or a
// web page can never inject scripts or layout-breaking markup into an email.
//
// The same allowlist is mirrored on the server in server/utils/richTextEmail.js.

/* ── Allowlists ─────────────────────────────────────────────────────────── */

export const ALLOWED_TAGS = new Set([
  "p", "div", "br", "h1", "h2", "h3",
  "strong", "b", "em", "i", "u", "s", "code", "span", "a", "sub", "sup",
  "ul", "ol", "li", "blockquote", "hr",
]);

/** Tags removed together with their content. */
const DROP_TAGS = new Set([
  "script", "style", "meta", "link", "title", "head", "iframe", "object", "embed",
  "svg", "math", "template", "noscript", "input", "button", "select", "textarea",
  "form", "img", "video", "audio", "canvas", "xml",
]);

/** Tags renamed to an allowed equivalent. */
const RENAME = { h4: "h3", h5: "h3", h6: "h3", strike: "s", del: "s", ins: "u" };

/** Unknown tags that should still start a new paragraph when unwrapped. */
const BLOCKISH = new Set([
  "section", "article", "header", "footer", "main", "aside", "nav", "figure",
  "table", "tbody", "thead", "tfoot", "tr", "td", "th", "pre", "address", "center",
  "dl", "dt", "dd", "caption",
]);

const BLOCK_TAGS = new Set(["p", "div", "h1", "h2", "h3", "ul", "ol", "li", "blockquote", "hr"]);
const INLINE_WRAPPERS = new Set(["strong", "b", "em", "i", "u", "s", "code", "span", "a", "sub", "sup"]);

export const ALLOWED_STYLES = new Set([
  "color", "background-color", "font-family", "font-size", "font-weight", "font-style",
  "text-decoration", "text-decoration-line", "text-align", "line-height", "letter-spacing",
  "text-transform", "text-indent", "vertical-align", "list-style-type",
  "margin", "margin-top", "margin-right", "margin-bottom", "margin-left",
  "padding", "padding-top", "padding-right", "padding-bottom", "padding-left",
  "border", "border-top", "border-right", "border-bottom", "border-left", "border-radius", "height",
]);

const BAD_VALUE = /url\s*\(|expression\s*\(|javascript:|vbscript:|@import|behavior\s*:|[<>]/i;

/** Keep only allowlisted CSS declarations. */
export function cleanStyle(style) {
  if (!style) return "";
  return String(style)
    .split(";")
    .map((decl) => {
      const i = decl.indexOf(":");
      if (i < 0) return null;
      const prop = decl.slice(0, i).trim().toLowerCase();
      const value = decl.slice(i + 1).trim();
      if (!prop || !value || !ALLOWED_STYLES.has(prop) || BAD_VALUE.test(value)) return null;
      return `${prop}: ${value}`;
    })
    .filter(Boolean)
    .join("; ");
}

/** Only http(s) and mailto/tel links survive — blocks javascript: and data: URLs. */
export function safeHref(raw) {
  const href = String(raw || "").trim();
  if (!href) return null;
  if (/^(https?:|mailto:|tel:)/i.test(href)) return href;
  if (/^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(href)) return `https://${href}`;
  return null;
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/* ── Fonts ─────────────────────────────────────────────────────────────── */

export const FONT_STACKS = {
  "Arial":           "Arial, Helvetica, sans-serif",
  "Helvetica":       "Helvetica, Arial, sans-serif",
  "Georgia":         "Georgia, serif",
  "Times New Roman": "'Times New Roman', Times, serif",
  "Verdana":         "Verdana, Geneva, sans-serif",
  "Tahoma":          "Tahoma, Geneva, sans-serif",
  "Trebuchet MS":    "'Trebuchet MS', Helvetica, sans-serif",
  "Courier New":     "'Courier New', Courier, monospace",
  "Garamond":        "Garamond, Georgia, serif",
  "Palatino":        "'Palatino Linotype', Palatino, serif",
};

export const fontStack = (name) => FONT_STACKS[name] || name;

/** Computed font-family string → the toolbar's font name. */
export function fontNameFromCss(css) {
  const first = String(css || "").split(",")[0].trim().replace(/^["']|["']$/g, "");
  const hit = Object.entries(FONT_STACKS).find(([name, stack]) =>
    name.toLowerCase() === first.toLowerCase() ||
    stack.split(",")[0].trim().replace(/^["']|["']$/g, "").toLowerCase() === first.toLowerCase());
  return hit ? hit[0] : first;
}

/* ── Default block styles ──────────────────────────────────────────────────
   Used twice: as the editor's stylesheet (so what you see while typing is
   what gets sent) and as inline styles on the outgoing email, because email
   clients ignore <style> blocks and zero out heading/list defaults.        */

export const DEFAULT_TAG_STYLES = {
  p:          { "margin-top": "0", "margin-bottom": "12px" },
  div:        { "margin-top": "0", "margin-bottom": "0" },
  h1:         { "margin-top": "0", "margin-bottom": "12px", "font-size": "2em",    "font-weight": "700", "line-height": "1.25" },
  h2:         { "margin-top": "0", "margin-bottom": "10px", "font-size": "1.5em",  "font-weight": "700", "line-height": "1.3" },
  h3:         { "margin-top": "0", "margin-bottom": "8px",  "font-size": "1.25em", "font-weight": "700", "line-height": "1.35" },
  blockquote: { "margin-top": "0", "margin-bottom": "12px", "margin-left": "0", "margin-right": "0",
                "padding-left": "14px", "border-left": "3px solid #cccccc", "color": "#555555", "font-style": "italic" },
  ul:         { "margin-top": "0", "margin-bottom": "12px", "padding-left": "28px", "list-style-type": "disc" },
  ol:         { "margin-top": "0", "margin-bottom": "12px", "padding-left": "28px", "list-style-type": "decimal" },
  li:         { "margin-top": "2px", "margin-bottom": "2px" },
  hr:         { "border-top": "1px solid #dddddd", "border-right": "none", "border-bottom": "none", "border-left": "none",
                "height": "0", "margin-top": "16px", "margin-bottom": "16px" },
  a:          { "color": "#1155cc", "text-decoration": "underline" },
  code:       { "background-color": "#f1f1f1", "padding": "1px 5px", "border-radius": "3px",
                "font-family": "'Courier New', Courier, monospace", "font-size": "0.9em" },
  strong:     { "font-weight": "700" },
  b:          { "font-weight": "700" },
};

/** Scoped stylesheet for the editing surface. */
export function editorCss(scope) {
  const rules = Object.entries(DEFAULT_TAG_STYLES).map(([tag, s]) =>
    `${scope} ${tag}{${Object.entries(s).map(([k, v]) => `${k}:${v}`).join(";")}}`);
  return [
    ...rules,
    `${scope} ol[type="I"]{list-style-type:upper-roman}`,
    `${scope} ul ul{list-style-type:circle;margin-bottom:0}`,
    `${scope} ol ol,${scope} ul ol,${scope} ol ul{margin-bottom:0}`,
    `${scope} a{cursor:text}`,
    `${scope} em,${scope} i{font-style:italic}`,
    `${scope} u{text-decoration:underline}`,
    `${scope} s{text-decoration:line-through}`,
    `${scope} sub{vertical-align:sub;font-size:.8em}`,
    `${scope} sup{vertical-align:super;font-size:.8em}`,
    `${scope} > :last-child{margin-bottom:0}`,
  ].join("\n");
}

/* ── Sanitizer ─────────────────────────────────────────────────────────── */

function renameElement(el, tag) {
  const doc = el.ownerDocument;
  const next = doc.createElement(tag);
  const style = el.getAttribute("style");
  if (style) next.setAttribute("style", style);
  while (el.firstChild) next.appendChild(el.firstChild);
  el.replaceWith(next);
  return next;
}

function unwrap(el) {
  const parent = el.parentNode;
  while (el.firstChild) parent.insertBefore(el.firstChild, el);
  el.remove();
}

const FONT_SIZES = { 1: "10px", 2: "13px", 3: "16px", 4: "18px", 5: "24px", 6: "32px", 7: "48px" };

/**
 * Strip everything outside the allowlist. Runs in the browser (DOMParser).
 * Zero-width caret markers are removed. Returns a string.
 */
export function sanitizeRichHtml(html) {
  if (typeof html !== "string" || !html.trim()) return "";
  if (typeof window === "undefined" || !window.DOMParser) return escapeHtml(html);

  const doc = new DOMParser().parseFromString(html, "text/html");
  const root = doc.body;
  if (!root) return "";

  const walk = (node) => {
    Array.from(node.childNodes).forEach((child) => {
      if (child.nodeType === 3) {
        const text = child.data.replace(/\u200B/g, "");
        if (!text) child.remove(); else if (text !== child.data) child.data = text;
        return;
      }
      if (child.nodeType !== 1) { child.remove(); return; }

      let el = child;
      let tag = el.tagName.toLowerCase();

      if (DROP_TAGS.has(tag) || tag.includes(":")) {
        // Word's <o:p> etc. carry no useful content
        if (tag.includes(":")) { walk(el); unwrap(el); } else el.remove();
        return;
      }

      if (tag === "font") {
        const span = renameElement(el, "span");
        const color = el.getAttribute("color");
        const face = el.getAttribute("face");
        const size = el.getAttribute("size");
        if (color) span.style.color = color;
        if (face) span.style.fontFamily = face;
        if (size && FONT_SIZES[size]) span.style.fontSize = FONT_SIZES[size];
        el = span; tag = "span";
      } else if (RENAME[tag]) {
        el = renameElement(el, RENAME[tag]); tag = RENAME[tag];
      }

      if (!ALLOWED_TAGS.has(tag)) {
        walk(el);
        if (BLOCKISH.has(tag) && el.textContent.trim()) {
          // keep the paragraph break the block implied
          const hasBlock = Array.from(el.children).some(c => BLOCK_TAGS.has(c.tagName.toLowerCase()));
          if (!hasBlock) { renameElement(el, "p").removeAttribute("style"); return; }
        }
        unwrap(el);
        return;
      }

      if (tag === "li" && !["UL", "OL"].includes(node.tagName)) {
        el = renameElement(el, "p"); tag = "p";
      }

      // Scrub attributes
      const style = cleanStyle(el.getAttribute("style"));
      const href = tag === "a" ? safeHref(el.getAttribute("href")) : null;
      const olType = tag === "ol" ? (el.getAttribute("type") || "") : "";
      Array.from(el.attributes).forEach((a) => el.removeAttribute(a.name));
      if (style) el.setAttribute("style", style);

      if (tag === "ol" && /^[1aAiI]$/.test(olType)) el.setAttribute("type", olType);
      if (tag === "ol" && /upper-roman/i.test(style)) el.setAttribute("type", "I");

      if (tag === "a") {
        if (!href) { walk(el); unwrap(el); return; }
        el.setAttribute("href", href);
        el.setAttribute("target", "_blank");
        el.setAttribute("rel", "noopener noreferrer");
      }

      walk(el);
    });
  };

  walk(root);

  // Inline wrappers that contain blocks (Google Docs' outer <b>) → unwrap
  Array.from(root.querySelectorAll("*")).reverse().forEach((el) => {
    const tag = el.tagName.toLowerCase();
    if (INLINE_WRAPPERS.has(tag) && el.querySelector("p,div,h1,h2,h3,ul,ol,li,blockquote,hr")) unwrap(el);
  });

  // Spans that carry nothing, and spans that hold nothing
  Array.from(root.querySelectorAll("span")).reverse().forEach((s) => {
    if (!s.textContent && !s.querySelector("br")) s.remove();
    else if (!s.getAttribute("style")) unwrap(s);
  });

  return root.innerHTML
    .replace(/>\s*\n\s*</g, "><")
    .replace(/\r?\n/g, " ")
    .trim();
}

/** True if the stored content is editor HTML rather than legacy markdown. */
export function isRichHtml(content) {
  return typeof content === "string" && /^\s*<(p|div|h[1-6]|ul|ol|blockquote|hr|span|strong|b|em|i|u|s|a)\b/i.test(content);
}

/** Plain text (clipboard) → paragraphs of escaped HTML. */
export function plainTextToHtml(text) {
  const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
  if (lines.length === 1) return escapeHtml(lines[0]);
  return lines.map((l) => `<p>${l.trim() ? escapeHtml(l) : "<br>"}</p>`).join("");
}

/* ── Email output ──────────────────────────────────────────────────────── */

/**
 * Editor HTML → email-safe body: sanitised, with the editor's default
 * styles written inline on every element, wrapped in a padding container.
 */
export function toEmailBody(html, { padding } = {}) {
  const clean = sanitizeRichHtml(html);
  if (!clean) return "";
  const doc = new DOMParser().parseFromString(`<div id="__root">${clean}</div>`, "text/html");
  const root = doc.getElementById("__root");

  root.querySelectorAll("*").forEach((el) => {
    const tag = el.tagName.toLowerCase();
    const defaults = DEFAULT_TAG_STYLES[tag];
    if (tag === "ol" && (el.getAttribute("type") || "").toUpperCase() === "I" && !el.style.listStyleType) {
      el.style.setProperty("list-style-type", "upper-roman");
    }
    if (!defaults) return;
    Object.entries(defaults).forEach(([prop, value]) => {
      const shorthand = prop.split("-")[0];
      if (el.style.getPropertyValue(prop)) return;
      if (shorthand !== prop && ["margin", "padding", "border"].includes(shorthand) && el.getAttribute("style")?.match(new RegExp(`(^|;)\\s*${shorthand}\\s*:`))) return;
      el.style.setProperty(prop, value);
    });
  });

  const body = root.innerHTML;
  const pad = padding && padding !== "0px" ? padding : "";
  return pad ? `<div style="padding:${pad};">${body}</div>` : body;
}

/** Editor HTML → readable plain text. */
export function richHtmlToPlain(html) {
  return String(html || "")
    .replace(/<a\b[^>]*href\s*=\s*["']?([^"'\s>]+)[^>]*>([\s\S]*?)<\/a>/gi, "$2 ($1)")
    .replace(/<li\b[^>]*>/gi, "\n  - ")
    .replace(/<hr\b[^>]*>/gi, "\n----------------------------------------\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|blockquote|ul|ol)\s*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ").replace(/&quot;/gi, '"').replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&amp;/gi, "&")
    .replace(/\u200B/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}