// server/utils/richTextEmail.js
//
// Server-side sanitiser for content produced by the WYSIWYG Campaign Text
// Editor (canvas elements with `richText: true`). Mirrors the allowlist in
// client/src/pages/Campaign/Components/Editor/richTextHtml.js:
//
//   tags   : p div br h1-h3 strong b em i u s code span a sub sup ul ol li blockquote hr
//   attrs  : style (allowlisted CSS only), href on <a> (http/https/mailto/tel), type on <ol>
//
// Anything else is dropped (script/style with their content) or unwrapped
// (text kept), so a tampered request can never inject markup into an email.

const ALLOWED = new Set([
  'p', 'div', 'br', 'h1', 'h2', 'h3',
  'strong', 'b', 'em', 'i', 'u', 's', 'code', 'span', 'a', 'sub', 'sup',
  'ul', 'ol', 'li', 'blockquote', 'hr',
]);
const RENAME = { h4: 'h3', h5: 'h3', h6: 'h3', strike: 's', del: 's', ins: 'u' };
const VOID = new Set(['br', 'hr']);

const ALLOWED_STYLES = new Set([
  'color', 'background-color', 'font-family', 'font-size', 'font-weight', 'font-style',
  'text-decoration', 'text-decoration-line', 'text-align', 'line-height', 'letter-spacing',
  'text-transform', 'text-indent', 'vertical-align', 'list-style-type',
  'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border', 'border-top', 'border-right', 'border-bottom', 'border-left', 'border-radius', 'height',
]);
const BAD_VALUE = /url\s*\(|expression\s*\(|javascript:|vbscript:|@import|behavior\s*:|[<>]/i;

const decodeAttr = (v) => String(v || '')
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

const escapeAttr = (v) => String(v || '')
  .replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Escape text but keep entities the browser already produced (&amp; &nbsp; …). */
const escapeText = (s) => String(s || '')
  .replace(/\u200B/g, '')
  .replace(/&(?!#?\w+;)/g, '&amp;')
  .replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function cleanStyle(style) {
  return decodeAttr(style)
    .split(';')
    .map((decl) => {
      const i = decl.indexOf(':');
      if (i < 0) return null;
      const prop = decl.slice(0, i).trim().toLowerCase();
      const value = decl.slice(i + 1).trim().replace(/"/g, "'");
      if (!prop || !value || !ALLOWED_STYLES.has(prop) || BAD_VALUE.test(value)) return null;
      return `${prop}:${value}`;
    })
    .filter(Boolean)
    .join(';');
}

export function safeHref(raw) {
  const href = decodeAttr(raw).trim();
  if (/^(https?:|mailto:|tel:)/i.test(href)) return href;
  if (/^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(href)) return `https://${href}`;
  return null;
}

function parseAttrs(src) {
  const out = {};
  const re = /([\w:-]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let m;
  while ((m = re.exec(src || '')) !== null) {
    out[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  }
  return out;
}

/**
 * Sanitise editor HTML for an email body. Tags are balanced (stray closes
 * dropped, unclosed tags closed at the end).
 */
export function sanitizeRichHtml(html, { linkColor } = {}) {
  if (!html) return '';
  const cleaned = String(html)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|head|title|iframe|object|embed|svg|math|template|noscript|textarea|select|xml)\b[\s\S]*?<\/\1\s*>/gi, '');

  let out = '';
  let last = 0;
  const stack = [];          // open allowed tags; '#a' marks a dropped (unsafe) link
  const re = /<\/?([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  let m;

  while ((m = re.exec(cleaned)) !== null) {
    out += escapeText(cleaned.slice(last, m.index));
    last = re.lastIndex;

    const [full, rawTag, attrSrc] = m;
    const closing = full.startsWith('</');
    let tag = rawTag.toLowerCase();
    tag = RENAME[tag] || tag;
    if (!ALLOWED.has(tag)) continue;                    // unwrap: tag gone, text kept

    if (closing) {
      if (VOID.has(tag)) continue;
      const idx = tag === 'a' ? Math.max(stack.lastIndexOf('a'), stack.lastIndexOf('#a')) : stack.lastIndexOf(tag);
      if (idx === -1) continue;
      while (stack.length > idx) {
        const t = stack.pop();
        if (t[0] !== '#') out += `</${t}>`;
      }
      continue;
    }

    const attrs = parseAttrs(attrSrc);
    let attrOut = '';
    const style = cleanStyle(attrs.style);

    if (tag === 'a') {
      const href = safeHref(attrs.href);
      if (!href) { stack.push('#a'); continue; }          // unsafe link: keep text only
      const linkStyle = style || `color:${linkColor || '#1155cc'};text-decoration:underline`;
      out += `<a href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer" style="${escapeAttr(linkStyle)}">`;
      stack.push('a');
      continue;
    }

    if (tag === 'ol' && /^[1aAiI]$/.test(attrs.type || '')) attrOut += ` type="${attrs.type}"`;
    if (style) attrOut += ` style="${escapeAttr(style)}"`;

    if (VOID.has(tag)) { out += `<${tag}${attrOut}>`; continue; }
    out += `<${tag}${attrOut}>`;
    stack.push(tag);
  }
  out += escapeText(cleaned.slice(last));
  while (stack.length) { const t = stack.pop(); if (t[0] !== '#') out += `</${t}>`; }
  return out.replace(/\r?\n/g, ' ');
}

/** Editor HTML → plain text for the text/plain MIME part. */
export function richTextToPlain(html) {
  return String(html || '')
    .replace(/<a\b[^>]*href\s*=\s*["']?([^"'\s>]+)[^>]*>([\s\S]*?)<\/a>/gi, '$2 ($1)')
    .replace(/<li\b[^>]*>/gi, '\n  - ')
    .replace(/<hr\b[^>]*>/gi, '\n----------------------------------------\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|blockquote|ul|ol)\s*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ').replace(/&quot;/gi, '"').replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&amp;/gi, '&')
    .replace(/\u200B/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Wrapper <div> for a richText paragraph element, styled from its base settings. */
export function renderRichTextElement(el, { textAlign } = {}) {
  const css = [
    'margin:0',
    `font-size:${Number(el.fontSize) || 16}px`,
    `color:${el.color || '#000000'}`,
    `font-family:${String(el.fontFamily || 'Arial, Helvetica, sans-serif').replace(/"/g, "'")}`,
    `font-weight:${el.fontWeight || '400'}`,
    `line-height:${el.lineHeight || 1.6}`,
    `text-align:${textAlign || el.textAlign || 'left'}`,
    'word-break:break-word',
    `background:${el.backgroundColor || 'transparent'}`,
  ];
  if (el.letterSpacing && el.letterSpacing !== '0px') css.push(`letter-spacing:${el.letterSpacing}`);
  if (el.textTransform && el.textTransform !== 'none') css.push(`text-transform:${el.textTransform}`);
  // Our own properties, but the values come from the request — drop unsafe ones
  const style = css.filter((d) => !BAD_VALUE.test(d)).join(';').replace(/"/g, "'");
  return `<div style="${escapeAttr(style)}">${sanitizeRichHtml(el.content)}</div>`;
}