// client/src/pages/Campaign/Components/Editor/CampaignTextEditor.jsx
//
// WYSIWYG campaign text editor. The editing surface is a contentEditable
// "page" that shows formatting exactly as it will be sent — no markdown
// symbols. Content is stored as sanitised HTML (see richTextHtml.js).
//
//  • Inline styles (font, size, weight, colour, highlight, letter spacing,
//    case) apply to the selected text, or to what you type next when nothing
//    is selected.
//  • Line height, paragraph spacing and alignment apply to the selected
//    paragraphs.
//  • Bold / italic / underline / strike / lists / headings / quote / rule use
//    the browser's editing commands, so Ctrl+B / I / U work as expected.
//  • Undo / redo cover every change (typing and toolbar), including Ctrl+Z,
//    Ctrl+Y and Ctrl+Shift+Z.
//  • Paste keeps formatting from Word / Google Docs / web pages but strips
//    anything unsafe or unsupported.
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Bold, Italic, Underline, Strikethrough, Code, Quote, Minus,
  AlignLeft, AlignCenter, AlignRight, AlignJustify,
  List, ListOrdered, Link, Send, Eye, LogOut, Save, Sun, Moon,
  Undo2, Redo2, RemoveFormatting, ExternalLink, Pencil, Unlink, X, Pilcrow, PlayCircle,
} from 'lucide-react';
import SaveTemplateModal from './SaveTemplate';
import { DEMO_VIDEOS, openDemoVideo } from '../../../../constants/demoVideos';
import { TEMPLATE_TYPES } from '../../pages/savedTemplateService';
import { formatToStyle, contentToEditorHtml } from '../../pages/campaignMarkdown';
import {
  sanitizeRichHtml, plainTextToHtml, toEmailBody, editorCss, safeHref, escapeHtml,
  fontStack, fontNameFromCss, FONT_STACKS,
} from './richTextHtml';

/* ── Editor themes ────────────────────────────────────────────────────────
   Tailwind class sets rather than a colour object, since this page is built
   with utility classes. Shares the `editorTheme` localStorage key with
   Template Studio, so a mode picked in one carries over to the other.
   The editing page and the email preview stay white in both modes — they
   represent the email itself, so colours are shown exactly as sent.       */
const THEME_KEY = "editorTheme";

const THEMES = {
  dark: {
    shell:   "bg-black text-white",
    bar:     "bg-black",
    toolbar: "bg-gray-900",
    panel:   "bg-gray-900",
    desk:    "bg-[#0b0f17]",
    border:  "border-gray-800",
    input:   "bg-gray-800 border-gray-700 text-white",
    btn:     "bg-gray-800 hover:bg-gray-700 text-white",
    ghost:   "border-gray-700 text-gray-300 hover:bg-gray-800",
    strong:  "text-white",
    muted:   "text-gray-400",
    faint:   "text-gray-500",
    divider: "bg-gray-700",
    modal:   "bg-[#111] border-gray-800",
    hover:   "hover:bg-gray-800 text-white",

    accent:      "bg-[#c2831f] text-black hover:bg-[#d99c2b]",
    accentText:  "text-[#c2831f]",
    accentHover: "hover:text-[#c2831f]",
    ring:        "focus-within:ring-[#c2831f]",

    barTitle:  "text-[#c2831f]",
    barMuted:  "text-gray-400",
    barBorder: "border-gray-800",
    barHover:  "hover:bg-gray-800 text-white",
  },
  light: {
    shell:   "bg-[#EDF3FB] text-[#132A47]",
    bar:     "bg-[#0D2B4E]",
    toolbar: "bg-white",
    panel:   "bg-[#EDF3FB]",
    desk:    "bg-[#E3EBF6]",
    border:  "border-[#D8E4F3]",
    input:   "bg-white border-[#D8E4F3] text-[#132A47]",
    btn:     "bg-white hover:bg-[#E4EEFB] text-[#132A47] border border-[#D8E4F3]",
    ghost:   "border-[#D8E4F3] text-[#41597A] hover:bg-[#E4EEFB]",
    strong:  "text-[#132A47]",
    muted:   "text-[#5B7392]",
    faint:   "text-[#7A93B2]",
    divider: "bg-[#D8E4F3]",
    modal:   "bg-white border-[#D8E4F3]",
    hover:   "hover:bg-[#E4EEFB] text-[#132A47]",

    accent:      "bg-[#1A73E8] text-white hover:bg-[#1669D6]",
    accentText:  "text-[#1A73E8]",
    accentHover: "hover:text-[#1A73E8]",
    ring:        "focus-within:ring-[#1A73E8]",

    barTitle:  "text-white",
    barMuted:  "text-[#A9C4E4]",
    barBorder: "border-[#2C4E77]",
    barHover:  "hover:bg-[#154070] text-white",
  },
};

/* ── Toolbar option lists ─────────────────────────────────────────────── */
const FONT_NAMES     = Object.keys(FONT_STACKS);
const FONT_SIZES     = ['10px','12px','13px','14px','15px','16px','18px','20px','24px','28px','32px','36px','48px'];
const FONT_WEIGHTS   = [['300','Light'],['400','Normal'],['500','Medium'],['600','Semibold'],['700','Bold'],['800','Extra bold']];
const LINE_HEIGHTS   = ['1','1.15','1.2','1.4','1.5','1.6','1.8','2','2.5'];
const LETTER_SPACING = ['-0.5px','0px','0.5px','1px','1.5px','2px','3px'];
const TEXT_CASES     = [['none','Normal case'],['uppercase','UPPERCASE'],['lowercase','lowercase'],['capitalize','Capitalize']];
const PARA_SPACING   = ['0px','4px','8px','12px','16px','24px','32px'];
const PADDINGS       = ['0px','12px','24px','32px','48px'];

const BLOCK_TAGS = /^(P|H[1-6]|LI|BLOCKQUOTE|DIV|PRE)$/;
const TOP_BLOCKS = /^(P|H[1-6]|UL|OL|BLOCKQUOTE|DIV|PRE|HR|TABLE)$/;
const ZWSP = '\u200B';
const SCOPE = '.cte-content';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? '⌘' : 'Ctrl+';

/* ── Small helpers ────────────────────────────────────────────────────── */
const kebab = (k) => k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

function setStyles(el, styles) {
  Object.entries(styles).forEach(([k, v]) => {
    if (v === null || v === undefined || v === '') el.style.removeProperty(kebab(k));
    else el.style.setProperty(kebab(k), v);
  });
  if (!el.getAttribute('style')) el.removeAttribute('style');
}

function rgbToHex(rgb) {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(rgb || '');
  if (!m) return null;
  if (m[4] !== undefined && Number(m[4]) === 0) return null;   // transparent
  return '#' + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('');
}

const cmdState = (cmd) => { try { return document.queryCommandState(cmd); } catch { return false; } };

/** A <select> that still shows a value that isn't in its option list. */
function StyleSelect({ value, options, onChange, title, className, render = (v) => v, placeholder }) {
  const list = options.map((o) => (Array.isArray(o) ? o : [o, render(o)]));
  const known = list.some(([v]) => v === value);
  return (
    <select title={title} className={className} value={value ?? ''}
            onMouseDown={(e) => e.stopPropagation()}
            onChange={(e) => onChange(e.target.value)}>
      {!value && <option value="" disabled>{placeholder || title}</option>}
      {value && !known && <option value={value}>{render(value)}</option>}
      {list.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

const selCls = (t) => `${t.input} border rounded px-2 py-1.5 text-sm`;
const Sep = ({ t }) => <span className={`w-px h-6 ${t.divider} mx-1.5`} />;

// onMouseDown preventDefault keeps the editor's selection while clicking
const TBtn = ({ onClick, title, active, disabled, t, children }) => (
  <button
    type="button"
    onMouseDown={(e) => e.preventDefault()}
    onClick={onClick}
    title={title}
    disabled={disabled}
    aria-pressed={!!active}
    className={`p-2 rounded transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${active ? t.accent : t.hover}`}
  >{children}</button>
);

const EMPTY_STATE = {
  bold: false, italic: false, underline: false, strike: false, code: false,
  block: 'p', ul: false, ol: false, roman: false, align: 'left', link: false,
  fontFamily: '', fontSize: '', fontWeight: '', lineHeight: '', letterSpacing: '',
  textTransform: '', color: '#000000', backColor: null, paraSpacing: '',
};

export default function CampaignTextEditor() {
  const navigate = useNavigate();
  const { state } = useLocation();

  // Arrives from the Text Templates gallery; null/absent means blank page
  const tpl = state?.textTemplate || null;

  const [subject] = useState(tpl?.subject || 'Your Campaign Subject');
  const [html, setHtml] = useState('');
  const [hasText, setHasText] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [showExitModal, setShowExitModal] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [cur, setCur] = useState(EMPTY_STATE);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [linkBubble, setLinkBubble] = useState(null);      // { href, top, left }
  const [linkDialog, setLinkDialog] = useState(null);      // { text, url, error }

  const editorRef = useRef(null);
  const pageRef = useRef(null);
  const savedRange = useRef(null);
  const history = useRef({ stack: [], index: -1 });
  const typingTimer = useRef(null);
  const linkTarget = useRef(null);
  const linkRange = useRef(null);       // selection pinned while the link dialog is open

  const [mode, setMode] = useState(() => {
    try { return localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark"; }
    catch { return "dark"; }
  });
  const t = THEMES[mode];

  const toggleTheme = () => {
    setMode((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      try { localStorage.setItem(THEME_KEY, next); } catch { /* private browsing */ }
      return next;
    });
  };

  // Document defaults: the base style of the whole email. Toolbar controls
  // change the selection; these are what un-styled text falls back to.
  const [format, setFormat] = useState({
    fontFamily:      tpl?.format?.fontFamily      || 'Arial',
    fontSize:        tpl?.format?.fontSize        || '16px',
    fontWeight:      tpl?.format?.fontWeight      || '400',
    align:           tpl?.format?.align           || 'left',
    lineHeight:      tpl?.format?.lineHeight      || '1.6',
    letterSpacing:   tpl?.format?.letterSpacing   || '0px',
    color:           tpl?.format?.color           || '#000000',
    backgroundColor: tpl?.format?.backgroundColor || 'transparent',
    textTransform:   tpl?.format?.textTransform   || 'none',
    padding:         tpl?.format?.padding         || '24px',
  });

  // Template background: the colour of the whole email ("transparent" = white)
  const pageBg = !format.backgroundColor || format.backgroundColor === 'transparent' ? '#ffffff' : format.backgroundColor;

  const pageStyle = {
    ...formatToStyle(format),
    fontFamily: fontStack(format.fontFamily),
    backgroundColor: pageBg,
    padding: format.padding,
  };

  /* ════════════════════════ DOM / selection helpers ═══════════════════ */

  const inEditor = useCallback((node) => !!(editorRef.current && node && editorRef.current.contains(node)), []);

  const closestBlock = useCallback((node) => {
    const ed = editorRef.current;
    let el = node && node.nodeType === 3 ? node.parentNode : node;
    while (el && el !== ed) {
      if (el.nodeType === 1 && BLOCK_TAGS.test(el.tagName)) return el;
      el = el.parentNode;
    }
    return null;
  }, []);

  /** Wrap loose text/inline nodes at the top level into <p>s. */
  const ensureBlocks = useCallback(() => {
    const ed = editorRef.current;
    if (!ed) return;
    let run = [];
    const flush = () => {
      if (!run.length) return;
      if (run.every((n) => n.nodeType === 3 && !n.data.trim())) { run.forEach((n) => n.remove()); run = []; return; }
      const p = document.createElement('p');
      ed.insertBefore(p, run[0]);
      run.forEach((n) => p.appendChild(n));
      run = [];
    };
    Array.from(ed.childNodes).forEach((n) => {
      if (n.nodeType === 1 && TOP_BLOCKS.test(n.tagName)) flush();
      else run.push(n);
    });
    flush();
    if (!ed.firstChild) ed.innerHTML = '<p><br></p>';
  }, []);

  const saveSelection = useCallback(() => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount && inEditor(sel.anchorNode)) savedRange.current = sel.getRangeAt(0).cloneRange();
  }, [inEditor]);

  /** Put focus and the last known selection back into the editor. */
  const restoreSelection = useCallback(() => {
    const ed = editorRef.current;
    // Leave focus on an open colour picker so dragging through colours
    // keeps updating the selection instead of closing the picker.
    if (document.activeElement?.type !== 'color') ed.focus({ preventScroll: true });
    const sel = window.getSelection();
    // A live selection in the editor always wins: selectionchange fires
    // asynchronously, so the saved copy can lag behind fast typing.
    if (sel.rangeCount && inEditor(sel.anchorNode)) return sel;
    let r = savedRange.current;
    if (!r || !inEditor(r.startContainer)) {
      r = document.createRange();
      r.selectNodeContents(ed);
      r.collapse(false);
    }
    sel.removeAllRanges();
    sel.addRange(r);
    return sel;
  }, [inEditor]);

  /** Selection ⇄ character offsets, so undo can put the caret back. */
  const getSelOffsets = useCallback(() => {
    const ed = editorRef.current;
    const sel = window.getSelection();
    if (!sel.rangeCount || !inEditor(sel.anchorNode)) return null;
    const r = sel.getRangeAt(0);
    const pre = document.createRange();
    pre.selectNodeContents(ed);
    pre.setEnd(r.startContainer, r.startOffset);
    const start = pre.toString().length;
    return { start, end: start + r.toString().length };
  }, [inEditor]);

  const setSelOffsets = useCallback((offs) => {
    const ed = editorRef.current;
    const sel = window.getSelection();
    const r = document.createRange();
    if (!offs) { r.selectNodeContents(ed); r.collapse(false); }
    else {
      const walker = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
      let pos = 0, startSet = false, n, last = null;
      while ((n = walker.nextNode())) {
        last = n;
        const len = n.data.length;
        if (!startSet && offs.start <= pos + len) { r.setStart(n, offs.start - pos); startSet = true; }
        if (startSet && offs.end <= pos + len) { r.setEnd(n, offs.end - pos); break; }
        pos += len;
      }
      if (!startSet) { r.selectNodeContents(ed); r.collapse(false); }
      else if (!n && last) r.setEnd(last, last.data.length);
    }
    ed.focus({ preventScroll: true });
    sel.removeAllRanges();
    sel.addRange(r);
  }, []);

  /** Leaf blocks touched by the range. */
  const getBlocks = useCallback((range) => {
    const ed = editorRef.current;
    if (range.collapsed) {
      const b = closestBlock(range.startContainer);
      return b ? [b] : [];
    }
    const startBlock = closestBlock(range.startContainer);
    const endBlock = closestBlock(range.endContainer);
    const all = Array.from(ed.querySelectorAll('p,h1,h2,h3,h4,h5,h6,li,blockquote,div,pre'))
      .filter((b) => range.intersectsNode(b));
    let leaves = all.filter((b) => !all.some((o) => o !== b && b.contains(o)));
    // A triple-click selection ends at offset 0 of the next block — skip it
    if (endBlock && endBlock !== startBlock) {
      const pre = document.createRange();
      pre.selectNodeContents(endBlock);
      pre.setEnd(range.endContainer, range.endOffset);
      if (!pre.toString()) leaves = leaves.filter((b) => b !== endBlock);
    }
    return leaves;
  }, [closestBlock]);

  /* ════════════════════════ State sync & history ══════════════════════ */

  const cleanHtml = useCallback(() => sanitizeRichHtml(editorRef.current?.innerHTML || ''), []);

  const sync = useCallback(() => {
    const ed = editorRef.current;
    if (!ed) return;
    setHtml(cleanHtml());
    setHasText(!!ed.textContent.replace(/\u200B/g, '').trim() || !!ed.querySelector('hr'));
  }, [cleanHtml]);

  const updateUndoFlags = () => {
    const h = history.current;
    setCanUndo(h.index > 0);
    setCanRedo(h.index < h.stack.length - 1);
  };

  const pushHistory = useCallback(() => {
    const ed = editorRef.current;
    if (!ed) return;
    clearTimeout(typingTimer.current);
    typingTimer.current = null;
    const h = history.current;
    const snap = { html: ed.innerHTML, sel: getSelOffsets() };
    if (h.stack[h.index]?.html === snap.html) { h.stack[h.index].sel = snap.sel; return; }
    h.stack = h.stack.slice(0, h.index + 1);
    h.stack.push(snap);
    if (h.stack.length > 300) h.stack.shift();
    h.index = h.stack.length - 1;
    updateUndoFlags();
  }, [getSelOffsets]);

  /** Read formatting at the caret into the toolbar. */
  const refreshToolbar = useCallback(() => {
    const ed = editorRef.current;
    const sel = window.getSelection();
    if (!ed || !sel.rangeCount || !inEditor(sel.anchorNode)) return;

    let el = sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode;
    if (el === ed) el = ed.children[Math.min(sel.anchorOffset, ed.children.length - 1)] || ed;
    const cs = window.getComputedStyle(el);
    const block = closestBlock(el);
    const bcs = block ? window.getComputedStyle(block) : cs;
    const list = el.closest('ul,ol');

    const fontPx = parseFloat(cs.fontSize) || 16;
    const lhPx = parseFloat(bcs.lineHeight);
    const lineHeight = Number.isFinite(lhPx) ? String(Math.round((lhPx / (parseFloat(bcs.fontSize) || fontPx)) * 100) / 100) : '';

    let backColor = null;
    for (let n = el; n && n !== ed; n = n.parentElement) {
      const bg = rgbToHex(window.getComputedStyle(n).backgroundColor);
      if (bg && n.style.backgroundColor) { backColor = bg; break; }
    }

    const ls = cs.letterSpacing === 'normal' ? '0px' : `${Math.round(parseFloat(cs.letterSpacing) * 10) / 10}px`;
    let align = bcs.textAlign;
    if (align === 'start' || align === '-webkit-left') align = 'left';
    if (align === 'end' || align === '-webkit-right') align = 'right';
    if (align === '-webkit-center') align = 'center';

    setCur({
      bold:          cmdState('bold'),
      italic:        cmdState('italic'),
      underline:     cmdState('underline'),
      strike:        cmdState('strikeThrough'),
      code:          !!el.closest('code'),
      block:         block ? (block.closest('blockquote') && block.tagName !== 'H1' && block.tagName !== 'H2' && block.tagName !== 'H3' ? 'blockquote' : block.tagName.toLowerCase()) : 'p',
      ul:            list?.tagName === 'UL',
      ol:            list?.tagName === 'OL' && (list.getAttribute('type') || '').toUpperCase() !== 'I',
      roman:         list?.tagName === 'OL' && (list.getAttribute('type') || '').toUpperCase() === 'I',
      align,
      link:          !!el.closest('a'),
      fontFamily:    fontNameFromCss(cs.fontFamily),
      fontSize:      `${Math.round(fontPx)}px`,
      fontWeight:    String(cs.fontWeight === 'bold' ? 700 : cs.fontWeight === 'normal' ? 400 : cs.fontWeight),
      lineHeight,
      letterSpacing: ls === '-0px' ? '0px' : ls,
      textTransform: cs.textTransform || 'none',
      color:         rgbToHex(cs.color) || '#000000',
      backColor,
      paraSpacing:   block ? `${Math.round(parseFloat(bcs.marginBottom) || 0)}px` : '',
    });

    // Floating link bubble
    const a = el.closest('a');
    if (a && pageRef.current) {
      const r = a.getBoundingClientRect();
      const pr = pageRef.current.getBoundingClientRect();
      setLinkBubble({ href: a.getAttribute('href') || '', top: r.bottom - pr.top + 6, left: Math.max(0, r.left - pr.left) });
    } else setLinkBubble(null);
  }, [inEditor, closestBlock]);

  /** Call after every toolbar change. */
  const commit = useCallback(() => {
    pushHistory();
    sync();
    saveSelection();
    refreshToolbar();
  }, [pushHistory, sync, saveSelection, refreshToolbar]);

  const undo = useCallback(() => {
    if (typingTimer.current) pushHistory();
    const h = history.current;
    if (h.index <= 0) return;
    h.index -= 1;
    editorRef.current.innerHTML = h.stack[h.index].html;
    setSelOffsets(h.stack[h.index].sel);
    updateUndoFlags(); sync(); saveSelection(); refreshToolbar();
  }, [pushHistory, setSelOffsets, sync, saveSelection, refreshToolbar]);

  const redo = useCallback(() => {
    const h = history.current;
    if (h.index >= h.stack.length - 1) return;
    h.index += 1;
    editorRef.current.innerHTML = h.stack[h.index].html;
    setSelOffsets(h.stack[h.index].sel);
    updateUndoFlags(); sync(); saveSelection(); refreshToolbar();
  }, [setSelOffsets, sync, saveSelection, refreshToolbar]);

  /* ════════════════════════ Initial content ═══════════════════════════ */

  useLayoutEffect(() => {
    const ed = editorRef.current;
    ed.innerHTML = contentToEditorHtml(tpl?.content) || '<p><br></p>';
    ensureBlocks();
    try {
      document.execCommand('defaultParagraphSeparator', false, 'p');
      document.execCommand('styleWithCSS', false, false);
    } catch { /* older browsers */ }
    history.current = { stack: [{ html: ed.innerHTML, sel: null }], index: 0 };
    sync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Track the caret anywhere in the document; keep the toolbar in step
  useEffect(() => {
    const onSel = () => {
      const sel = window.getSelection();
      if (sel && sel.rangeCount && inEditor(sel.anchorNode)) { saveSelection(); refreshToolbar(); }
    };
    document.addEventListener('selectionchange', onSel);
    return () => document.removeEventListener('selectionchange', onSel);
  }, [inEditor, saveSelection, refreshToolbar]);

  // Browser-level undo (Edit menu / context menu) → our history
  useEffect(() => {
    const ed = editorRef.current;
    const onBefore = (e) => {
      if (e.inputType === 'historyUndo') { e.preventDefault(); undo(); }
      else if (e.inputType === 'historyRedo') { e.preventDefault(); redo(); }
    };
    ed.addEventListener('beforeinput', onBefore);
    return () => ed.removeEventListener('beforeinput', onBefore);
  }, [undo, redo]);

  useEffect(() => () => clearTimeout(typingTimer.current), []);

  /* ════════════════════════ Formatting actions ════════════════════════ */

  /**
   * Chrome's list / block commands copy computed styles onto the nodes they
   * rebuild ("letter-spacing: 0px" everywhere). Drop any declaration that
   * doesn't change what's rendered.
   */
  const pruneRedundantStyles = () => {
    const ed = editorRef.current;
    const PROPS = ['letter-spacing', 'font-size', 'font-family', 'font-weight', 'font-style', 'color',
                   'line-height', 'text-transform', 'background-color', 'text-decoration'];
    ed.querySelectorAll('[style]').forEach((el) => {
      if (el.tagName === 'OL' || el.tagName === 'HR') return;
      PROPS.forEach((prop) => {
        const v = el.style.getPropertyValue(prop);
        if (!v) return;
        const before = window.getComputedStyle(el).getPropertyValue(prop);
        el.style.removeProperty(prop);
        const after = window.getComputedStyle(el).getPropertyValue(prop);
        if (after !== before) el.style.setProperty(prop, v);
      });
      if (!el.getAttribute('style')) el.removeAttribute('style');
    });
    ed.querySelectorAll('span:not([style])').forEach((s) => {
      if (s.textContent === ZWSP) return;
      const p = s.parentNode;
      while (s.firstChild) p.insertBefore(s.firstChild, s);
      s.remove();
    });
  };

  /** Run a native editing command. */
  const exec = (cmd, value = null) => {
    restoreSelection();
    try { document.execCommand('styleWithCSS', false, false); } catch { /* noop */ }
    document.execCommand(cmd, false, value);
    pruneRedundantStyles();
    commit();
  };

  /** Merge adjacent spans with identical styles so repeated edits stay tidy. */
  const tidySpans = (root) => {
    root.querySelectorAll('span').forEach((s) => {
      if (!s.getAttribute('style') && s.textContent !== ZWSP) {
        const p = s.parentNode;
        while (s.firstChild) p.insertBefore(s.firstChild, s);
        s.remove();
      }
    });
    root.querySelectorAll('span + span').forEach((s) => {
      const prev = s.previousSibling;
      if (prev && prev.nodeType === 1 && prev.tagName === 'SPAN' && prev.getAttribute('style') === s.getAttribute('style')) {
        while (s.firstChild) prev.appendChild(s.firstChild);
        s.remove();
      }
    });
  };

  /**
   * Apply inline CSS to the selection. Each selected text node gets (or
   * re-uses) its own <span>, so existing formatting is never stripped.
   * With a bare caret, a styled span is opened for the text typed next.
   */
  const applyInline = (styles) => {
    const ed = editorRef.current;
    const sel = restoreSelection();
    const range = sel.getRangeAt(0);

    if (range.collapsed) {
      const node = range.startContainer;
      const parent = node.nodeType === 3 ? node.parentElement : node;
      if (parent.tagName === 'SPAN' && parent.textContent === ZWSP) {
        setStyles(parent, styles);
      } else {
        const span = document.createElement('span');
        setStyles(span, styles);
        span.appendChild(document.createTextNode(ZWSP));
        range.insertNode(span);
        const r = document.createRange();
        r.setStart(span.firstChild, 1);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
      }
      commit();
      return;
    }

    let { startContainer: sc, startOffset: so, endContainer: ec, endOffset: eo } = range;
    if (ec.nodeType === 3 && eo < ec.data.length) ec.splitText(eo);
    if (sc.nodeType === 3 && so > 0) {
      const rest = sc.splitText(so);
      if (sc === ec) ec = rest;
      sc = rest; so = 0;
    }
    const r = document.createRange();
    r.setStart(sc, sc.nodeType === 3 ? 0 : so);
    r.setEnd(ec, ec.nodeType === 3 ? ec.data.length : eo);

    const walker = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let n;
    while ((n = walker.nextNode())) {
      if (!n.data.length || !r.intersectsNode(n)) continue;
      if (!n.data.trim() && /^(UL|OL|DIV)$/.test(n.parentNode.tagName || '') ) continue;
      if (n.parentNode === ed) continue;
      nodes.push(n);
    }
    nodes.forEach((textNode) => {
      const p = textNode.parentElement;
      if (p.tagName === 'SPAN' && p.childNodes.length === 1) { setStyles(p, styles); return; }
      const span = document.createElement('span');
      setStyles(span, styles);
      p.insertBefore(span, textNode);
      span.appendChild(textNode);
    });
    tidySpans(ed);

    if (nodes.length) {
      const nr = document.createRange();
      nr.setStart(nodes[0], 0);
      const last = nodes[nodes.length - 1];
      nr.setEnd(last, last.data.length);
      sel.removeAllRanges();
      sel.addRange(nr);
    }
    commit();
  };

  /** Apply CSS to every paragraph the selection touches. */
  const applyBlock = (styles) => {
    const sel = restoreSelection();
    ensureBlocks();
    const blocks = getBlocks(sel.getRangeAt(0));
    blocks.forEach((b) => setStyles(b, styles));
    commit();
  };

  const toggleHeading = (tag) => {
    const sel = restoreSelection();
    ensureBlocks();
    const b = closestBlock(sel.anchorNode);
    const curTag = b?.tagName.toLowerCase();
    const inQuote = !!b?.closest('blockquote');
    if (tag === 'blockquote') {
      exec('formatBlock', inQuote ? '<p>' : '<blockquote>');
      return;
    }
    exec('formatBlock', curTag === tag ? '<p>' : `<${tag}>`);
  };

  const toggleList = (kind) => {
    const sel = restoreSelection();
    const list = (sel.anchorNode?.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode)?.closest?.('ul,ol');
    const curKind = !list || !inEditor(list) ? null
      : list.tagName === 'UL' ? 'bullet'
      : (list.getAttribute('type') || '').toUpperCase() === 'I' ? 'roman' : 'number';

    try { document.execCommand('styleWithCSS', false, false); } catch { /* noop */ }

    // Already in a list of another type: convert the whole list, like Docs/Word
    const range = sel.getRangeAt(0);
    const endList = (range.endContainer.nodeType === 3 ? range.endContainer.parentElement : range.endContainer)?.closest?.('ul,ol');
    if (curKind && curKind !== kind && endList === list) {
      const next = document.createElement(kind === 'bullet' ? 'ul' : 'ol');
      const style = list.getAttribute('style');
      if (style) next.setAttribute('style', style);
      next.style.removeProperty('list-style-type');
      if (kind === 'roman') { next.setAttribute('type', 'I'); next.style.listStyleType = 'upper-roman'; }
      if (!next.getAttribute('style')) next.removeAttribute('style');
      const offs = getSelOffsets();
      while (list.firstChild) next.appendChild(list.firstChild);
      list.replaceWith(next);
      setSelOffsets(offs);
      commit();
      return;
    }

    if (kind === 'bullet') {
      document.execCommand('insertUnorderedList');
    } else if (curKind === kind) {
      document.execCommand('insertOrderedList');                      // toggle off
    } else {
      if (curKind !== 'number' && curKind !== 'roman') document.execCommand('insertOrderedList');
      const s = window.getSelection();
      const node = s.anchorNode?.nodeType === 3 ? s.anchorNode.parentElement : s.anchorNode;
      const ol = node?.closest?.('ol');
      if (ol && inEditor(ol)) {
        if (kind === 'roman') { ol.setAttribute('type', 'I'); ol.style.listStyleType = 'upper-roman'; }
        else { ol.removeAttribute('type'); ol.style.removeProperty('list-style-type'); if (!ol.getAttribute('style')) ol.removeAttribute('style'); }
      }
    }
    pruneRedundantStyles();
    commit();
  };

  const toggleCode = () => {
    const sel = restoreSelection();
    const node = sel.anchorNode?.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode;
    const code = node?.closest?.('code');
    if (code && inEditor(code)) {
      const p = code.parentNode;
      while (code.firstChild) p.insertBefore(code.firstChild, code);
      code.remove();
      commit();
      return;
    }
    const range = sel.getRangeAt(0);
    if (range.collapsed) return;
    const text = range.toString();
    document.execCommand('insertHTML', false, `<code>${escapeHtml(text)}</code>`);
    commit();
  };

  const clearFormatting = () => {
    const sel = restoreSelection();
    const range = sel.getRangeAt(0);
    document.execCommand('removeFormat');
    document.execCommand('unlink');
    getBlocks(range).forEach((b) => b.removeAttribute('style'));
    // removeFormat leaves styled spans in some browsers
    const r = sel.rangeCount ? sel.getRangeAt(0) : range;
    editorRef.current.querySelectorAll('span[style],code').forEach((s) => {
      if (r.intersectsNode(s)) {
        const p = s.parentNode;
        while (s.firstChild) p.insertBefore(s.firstChild, s);
        s.remove();
      }
    });
    commit();
  };

  /* ── Links ── */
  const openLinkDialog = () => {
    const sel = restoreSelection();
    saveSelection();
    linkRange.current = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    const node = sel.anchorNode?.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode;
    const a = node?.closest?.('a');
    if (a && inEditor(a)) {
      linkTarget.current = a;
      setLinkDialog({ text: a.textContent, url: a.getAttribute('href') || '', error: '', editing: true });
    } else {
      linkTarget.current = null;
      setLinkDialog({ text: sel.toString(), url: '', error: '', editing: false });
    }
  };

  const submitLink = () => {
    const href = safeHref(linkDialog.url);
    if (!href) { setLinkDialog((d) => ({ ...d, error: 'Enter a valid web address, e.g. https://example.com' })); return; }
    const text = linkDialog.text.trim();
    const a = linkTarget.current;

    if (a && inEditor(a)) {
      a.setAttribute('href', href);
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
      if (text && text !== a.textContent) a.textContent = text;
      restoreSelection();
      commit();
    } else {
      const sel = restoreSelection();
      if (linkRange.current && inEditor(linkRange.current.startContainer)) {
        sel.removeAllRanges();
        sel.addRange(linkRange.current);
      }
      const range = sel.getRangeAt(0);
      if (!range.collapsed && (!text || text === range.toString())) {
        document.execCommand('createLink', false, href);
        editorRef.current.querySelectorAll('a:not([target])').forEach((el) => {
          el.setAttribute('target', '_blank');
          el.setAttribute('rel', 'noopener noreferrer');
        });
      } else {
        document.execCommand('insertHTML', false,
          `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(text || href)}</a>&nbsp;`);
      }
      pruneRedundantStyles();
      commit();
    }
    linkTarget.current = null;
    linkRange.current = null;
    setLinkDialog(null);
  };

  const removeLink = () => {
    const sel = restoreSelection();
    const node = sel.anchorNode?.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode;
    const a = node?.closest?.('a');
    if (!a || !inEditor(a)) return;
    const p = a.parentNode;
    while (a.firstChild) p.insertBefore(a.firstChild, a);
    a.remove();
    setLinkBubble(null);
    commit();
  };

  /* ════════════════════════ Editor events ═════════════════════════════ */

  const onInput = () => {
    ensureBlocksIfEmpty();
    sync();
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(pushHistory, 400);
  };

  // Deleting everything can leave a bare text node or nothing at all
  const ensureBlocksIfEmpty = () => {
    const ed = editorRef.current;
    if (!ed.firstChild || (ed.childNodes.length === 1 && ed.firstChild.nodeType === 1 && ed.firstChild.tagName === 'BR')) {
      ed.innerHTML = '<p><br></p>';
      const r = document.createRange();
      r.setStart(ed.firstChild, 0);
      r.collapse(true);
      const sel = window.getSelection();
      sel.removeAllRanges(); sel.addRange(r);
    } else if (ed.firstChild.nodeType === 3) {
      // first keystroke into an emptied editor: wrap it, keep the caret
      const offs = getSelOffsets();
      ensureBlocks();
      setSelOffsets(offs);
    }
  };

  const onKeyDown = (e) => {
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();

    if (mod && key === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
    if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) { e.preventDefault(); redo(); return; }
    if (mod && key === 'k') { e.preventDefault(); openLinkDialog(); return; }
    if (mod && key === 'b') { e.preventDefault(); exec('bold'); return; }
    if (mod && key === 'i') { e.preventDefault(); exec('italic'); return; }
    if (mod && key === 'u') { e.preventDefault(); exec('underline'); return; }
    if (mod && e.shiftKey && key === 'x') { e.preventDefault(); exec('strikeThrough'); return; }
    if (mod && e.shiftKey && (key === '7' || key === '&')) { e.preventDefault(); toggleList('number'); return; }
    if (mod && e.shiftKey && (key === '8' || key === '*')) { e.preventDefault(); toggleList('bullet'); return; }

    if (e.key === 'Tab') {
      const sel = window.getSelection();
      const node = sel.anchorNode?.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode;
      e.preventDefault();
      if (node?.closest?.('li')) exec(e.shiftKey ? 'outdent' : 'indent');
      else if (!e.shiftKey) { document.execCommand('insertText', false, '    '); }
    }
  };

  const insertSanitized = (dt) => {
    const htmlData = dt.getData('text/html');
    const textData = dt.getData('text/plain');
    const frag = htmlData ? sanitizeRichHtml(htmlData) : plainTextToHtml(textData);
    if (!frag) return;
    if (typingTimer.current) pushHistory();
    document.execCommand('insertHTML', false, frag);
    ensureBlocks();
    pruneRedundantStyles();
    commit();
  };

  const onPaste = (e) => {
    e.preventDefault();
    insertSanitized(e.clipboardData);
  };

  const onDrop = (e) => {
    e.preventDefault();
    if (e.dataTransfer.files?.length) return;          // no file / image drops
    let range = null;
    if (document.caretRangeFromPoint) range = document.caretRangeFromPoint(e.clientX, e.clientY);
    else if (document.caretPositionFromPoint) {
      const pos = document.caretPositionFromPoint(e.clientX, e.clientY);
      if (pos) { range = document.createRange(); range.setStart(pos.offsetNode, pos.offset); range.collapse(true); }
    }
    if (range && inEditor(range.startContainer)) {
      const sel = window.getSelection();
      sel.removeAllRanges(); sel.addRange(range);
    }
    insertSanitized(e.dataTransfer);
  };

  // Links aren't navigable inside contentEditable; Ctrl/⌘+click opens them
  const onClick = (e) => {
    const a = e.target.closest?.('a');
    if (a && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      window.open(a.href, '_blank', 'noopener,noreferrer');
    }
  };

  /* ════════════════════════ Output ════════════════════════════════════ */

  const emailBody = () => toEmailBody(html, { padding: format.padding });

  /** Rendered height of the email body at the 800px canvas width. */
  const measureHeight = (body) => {
    const probe = document.createElement('div');
    Object.assign(probe.style, {
      position: 'absolute', visibility: 'hidden', left: '-10000px', top: '0', width: '800px',
      fontFamily: fontStack(format.fontFamily), fontSize: format.fontSize, lineHeight: format.lineHeight,
      letterSpacing: format.letterSpacing, textTransform: format.textTransform, wordBreak: 'break-word',
    });
    probe.innerHTML = body;
    document.body.appendChild(probe);
    const h = probe.offsetHeight;
    probe.remove();
    return Math.max(200, Math.ceil(h) + 24);
  };

  const handleSendCampaign = () => {
    if (!hasText) {
      alert('Please add some content before sending the campaign');
      return;
    }
    const body = emailBody();

    // Canvas-compatible element. `richText` tells the preview and the email
    // generator to keep block tags and inline styles instead of flattening.
    const canvasElement = {
      id: `text-${Date.now()}`,
      type: "paragraph",
      richText: true,
      content: body,
      fontFamily:      fontStack(format.fontFamily),
      fontSize:        parseInt(format.fontSize, 10),
      fontWeight:      format.fontWeight,
      textAlign:       format.align,
      lineHeight:      parseFloat(format.lineHeight),
      letterSpacing:   format.letterSpacing,
      textTransform:   format.textTransform,
      color:           format.color,
      backgroundColor: pageBg,
      x: 0,
      y: 0,
      width: 800,
      height: measureHeight(body),
    };

    navigate("/send-campaign", {
      // canvasBackgroundColor colours the whole email table, not just the text box
      state: { canvasData: [canvasElement], canvasBackgroundColor: pageBg, subject, fromTextEditor: true },
    });
  };

  /* ════════════════════════ Render ════════════════════════════════════ */

  const headingBtn = (tag, label) => (
    <TBtn t={t} onClick={() => toggleHeading(tag)} active={cur.block === tag} title={`Heading ${label.slice(1)}`}>
      <span className="font-bold text-sm">{label}</span>
    </TBtn>
  );

  return (
    <div className={`flex h-screen ${t.shell}`}>
      <style>{editorCss(SCOPE)}{`
        ${SCOPE}{outline:none;min-height:100%;word-break:break-word;}
        ${SCOPE} ::selection{background:#b3d4fc;}
      `}</style>

      {/* Editor Section */}
      <div className={`${showPreview ? 'w-1/2' : 'w-full'} flex flex-col border-r ${t.border} transition-all min-w-0`}>
        <div className={`${t.bar} border-b ${t.barBorder} px-6 py-4 flex items-center justify-between`}>
          <div>
            <h1 className={`text-2xl font-bold ${t.barTitle}`}>Campaign Text Editor</h1>
            <div className={`text-sm ${t.barMuted} mt-1`}>Create and format your email content</div>
          </div>

          <div className="flex items-center gap-2">
            {/* Demo video — URL lives in src/constants/demoVideos.js */}
            {DEMO_VIDEOS.textCampaign && (
              <button
                onClick={() => openDemoVideo(DEMO_VIDEOS.textCampaign)}
                title="Watch the text campaign demo (opens in a new tab)"
                className={`flex items-center gap-2 px-3 py-2 rounded-lg border ${t.barBorder} ${t.barHover} transition-colors`}
              >
                <PlayCircle size={18} className="text-red-500" />
                <span className="text-sm font-medium">Watch Demo</span>
              </button>
            )}

            <button
              onClick={toggleTheme}
              title={mode === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              className={`p-2 rounded-lg border ${t.barBorder} ${t.barHover} transition-colors`}
            >
              {mode === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>

            <div className={`border p-2 ${t.barBorder} rounded-lg`}>
              <button
                onClick={() => setShowExitModal(true)}
                className={`flex items-center gap-2 ${t.barMuted} hover:text-white transition-colors duration-300`}
              >
                <LogOut size={18} />
                <span className="text-sm font-medium">Exit Campaign</span>
              </button>
            </div>
          </div>
        </div>

        {/* Toolbar */}
        <div className={`${t.toolbar} border-b ${t.border} px-4 py-3 space-y-2`}>

          {/* Row 1 — text & paragraph styles (apply to the selection) */}
          <div className="flex items-center gap-2 flex-wrap text-sm">
            <StyleSelect title="Font family" className={selCls(t)} value={cur.fontFamily || format.fontFamily}
              options={FONT_NAMES} onChange={(v) => applyInline({ fontFamily: fontStack(v) })} />

            <StyleSelect title="Font size" className={selCls(t)} value={cur.fontSize || format.fontSize}
              options={FONT_SIZES} onChange={(v) => applyInline({ fontSize: v })} />

            <StyleSelect title="Font weight" className={selCls(t)} value={cur.fontWeight || format.fontWeight}
              options={FONT_WEIGHTS} render={(v) => `Weight ${v}`} onChange={(v) => applyInline({ fontWeight: v })} />

            <StyleSelect title="Line spacing (selected paragraphs)" className={selCls(t)} value={cur.lineHeight || String(parseFloat(format.lineHeight))}
              options={LINE_HEIGHTS} render={(v) => `Line ${v}`} onChange={(v) => applyBlock({ lineHeight: v })} />

            <StyleSelect title="Paragraph spacing (space after)" className={selCls(t)} value={cur.paraSpacing || '12px'}
              options={PARA_SPACING} render={(v) => `After ${v}`} onChange={(v) => applyBlock({ marginBottom: v })} />

            <StyleSelect title="Letter spacing" className={selCls(t)} value={cur.letterSpacing || format.letterSpacing}
              options={LETTER_SPACING} render={(v) => `Spacing ${v}`} onChange={(v) => applyInline({ letterSpacing: v === '0px' ? 'normal' : v })} />

            <StyleSelect title="Text case" className={selCls(t)} value={cur.textTransform || format.textTransform}
              options={TEXT_CASES} onChange={(v) => applyInline({ textTransform: v === 'none' ? 'none' : v })} />

            <label className={`flex items-center gap-1.5 ${t.muted}`} title="Text colour (selection)"
                   onMouseDown={(e) => e.stopPropagation()}>
              Text
              <input type="color" value={cur.color || '#000000'}
                     onChange={(e) => applyInline({ color: e.target.value })}
                     className={`w-8 h-7 bg-transparent border ${t.border} rounded cursor-pointer`} />
            </label>

            <label className={`flex items-center gap-1.5 ${t.muted}`} title="Highlight colour (selection)">
              Highlight
              <input type="color" value={cur.backColor || '#ffffff'}
                     onChange={(e) => applyInline({ backgroundColor: e.target.value })}
                     className={`w-8 h-7 bg-transparent border ${t.border} rounded cursor-pointer`} />
              <button type="button" onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyInline({ backgroundColor: null })}
                      className={`text-xs ${t.faint} ${t.accentHover}`} title="Remove highlight">clear</button>
            </label>

            <label className={`flex items-center gap-1.5 ${t.muted}`} title="Template background colour (whole email)">
              Background
              <input type="color" value={pageBg}
                     onChange={(e) => setFormat((f) => ({ ...f, backgroundColor: e.target.value }))}
                     className={`w-8 h-7 bg-transparent border ${t.border} rounded cursor-pointer`} />
              <button type="button" onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setFormat((f) => ({ ...f, backgroundColor: 'transparent' }))}
                      className={`text-xs ${t.faint} ${t.accentHover}`} title="Reset to white">reset</button>
            </label>

            <select title="Email padding (whole message)" className={selCls(t)} value={format.padding}
                    onChange={(e) => setFormat((f) => ({ ...f, padding: e.target.value }))}>
              {PADDINGS.map((v) => <option key={v} value={v}>Pad {v}</option>)}
            </select>
          </div>

          {/* Row 2 — marks, blocks, lists, alignment */}
          <div className="flex items-center gap-1 flex-wrap">
            <TBtn t={t} onClick={undo} disabled={!canUndo} title={`Undo (${MOD}Z)`}><Undo2 size={16}/></TBtn>
            <TBtn t={t} onClick={redo} disabled={!canRedo} title={`Redo (${MOD}Y)`}><Redo2 size={16}/></TBtn>

            <Sep t={t} />

            <TBtn t={t} onClick={() => exec('bold')}          active={cur.bold}      title={`Bold (${MOD}B)`}><Bold size={16}/></TBtn>
            <TBtn t={t} onClick={() => exec('italic')}        active={cur.italic}    title={`Italic (${MOD}I)`}><Italic size={16}/></TBtn>
            <TBtn t={t} onClick={() => exec('underline')}     active={cur.underline} title={`Underline (${MOD}U)`}><Underline size={16}/></TBtn>
            <TBtn t={t} onClick={() => exec('strikeThrough')} active={cur.strike}    title="Strikethrough"><Strikethrough size={16}/></TBtn>
            <TBtn t={t} onClick={toggleCode}                  active={cur.code}      title="Inline code"><Code size={16}/></TBtn>
            <TBtn t={t} onClick={openLinkDialog}              active={cur.link}      title={`Insert / edit link (${MOD}K)`}><Link size={16}/></TBtn>
            <TBtn t={t} onClick={clearFormatting} title="Clear formatting"><RemoveFormatting size={16}/></TBtn>

            <Sep t={t} />

            <TBtn t={t} onClick={() => exec('formatBlock', '<p>')} active={cur.block === 'p'} title="Normal text"><Pilcrow size={16}/></TBtn>
            {headingBtn('h1', 'H1')}
            {headingBtn('h2', 'H2')}
            {headingBtn('h3', 'H3')}
            <TBtn t={t} onClick={() => toggleHeading('blockquote')} active={cur.block === 'blockquote'} title="Block quote"><Quote size={16}/></TBtn>
            <TBtn t={t} onClick={() => exec('insertHorizontalRule')} title="Horizontal line"><Minus size={16}/></TBtn>

            <Sep t={t} />

            <TBtn t={t} onClick={() => toggleList('bullet')} active={cur.ul}    title="Bullet list"><List size={16}/></TBtn>
            <TBtn t={t} onClick={() => toggleList('number')} active={cur.ol}    title="Numbered list"><ListOrdered size={16}/></TBtn>
            <TBtn t={t} onClick={() => toggleList('roman')}  active={cur.roman} title="Roman numeral list"><span className="font-semibold text-xs tracking-tight">I.</span></TBtn>

            <Sep t={t} />

            <TBtn t={t} onClick={() => applyBlock({ textAlign: 'left' })}    active={cur.align === 'left'}    title="Align left"><AlignLeft size={16}/></TBtn>
            <TBtn t={t} onClick={() => applyBlock({ textAlign: 'center' })}  active={cur.align === 'center'}  title="Align centre"><AlignCenter size={16}/></TBtn>
            <TBtn t={t} onClick={() => applyBlock({ textAlign: 'right' })}   active={cur.align === 'right'}   title="Align right"><AlignRight size={16}/></TBtn>
            <TBtn t={t} onClick={() => applyBlock({ textAlign: 'justify' })} active={cur.align === 'justify'} title="Justify"><AlignJustify size={16}/></TBtn>

            <div className="flex-1"></div>
            <button
              onClick={() => setShowSaveModal(true)}
              disabled={!hasText}
              title="Save this as a reusable text template"
              className={`flex items-center gap-2 px-4 py-2 ${t.btn} rounded text-sm disabled:opacity-40 disabled:cursor-not-allowed`}
            >
              <Save size={18}/> Save Template
            </button>
            <button onClick={() => setShowPreview(!showPreview)} className={`flex items-center gap-2 px-4 py-2 ${t.btn} rounded text-sm`}>
              <Eye size={18}/> {showPreview ? 'Hide Preview' : 'Show Preview'}
            </button>
          </div>
        </div>

        {/* Editing page */}
        <div className={`flex-1 overflow-auto p-6 ${t.desk}`}>
          <div
            ref={pageRef}
            className={`relative max-w-3xl mx-auto rounded-lg shadow-xl ring-2 ring-transparent ${t.ring} transition-shadow`}
            style={pageStyle}
          >
            {!hasText && (
              <div className="absolute pointer-events-none select-none text-gray-400"
                   style={{ top: format.padding, left: format.padding, right: format.padding }}>
                Start typing your campaign content here…
              </div>
            )}

            <div
              ref={editorRef}
              className="cte-content"
              contentEditable
              suppressContentEditableWarning
              spellCheck
              role="textbox"
              aria-multiline="true"
              aria-label="Campaign content"
              onInput={onInput}
              onKeyDown={onKeyDown}
              onKeyUp={refreshToolbar}
              onMouseUp={refreshToolbar}
              onPaste={onPaste}
              onDrop={onDrop}
              onClick={onClick}
              onBlur={saveSelection}
              style={{ minHeight: 320 }}
            />

            {linkBubble && (
              <div
                className="absolute z-20 flex items-center gap-1 bg-white border border-gray-200 shadow-lg rounded-md px-2 py-1 text-sm text-gray-700"
                style={{ top: linkBubble.top, left: linkBubble.left, fontFamily: 'Arial, sans-serif', fontSize: 13, lineHeight: 1.4, letterSpacing: 'normal', textTransform: 'none', fontWeight: 400 }}
                onMouseDown={(e) => e.preventDefault()}
              >
                <a href={linkBubble.href} target="_blank" rel="noopener noreferrer"
                   className="max-w-[260px] truncate text-blue-600 hover:underline flex items-center gap-1">
                  <ExternalLink size={13}/> {linkBubble.href}
                </a>
                <span className="w-px h-4 bg-gray-200 mx-1" />
                <button type="button" onClick={openLinkDialog} title="Edit link" className="p-1 rounded hover:bg-gray-100"><Pencil size={14}/></button>
                <button type="button" onClick={removeLink} title="Remove link" className="p-1 rounded hover:bg-gray-100"><Unlink size={14}/></button>
              </div>
            )}
          </div>
          <p className={`max-w-3xl mx-auto mt-3 text-xs ${t.faint}`}>
            Tip: {isMac ? '⌘' : 'Ctrl'}+click a link to open it · Tab / Shift+Tab indents list items · Paste keeps formatting from Word and Google Docs.
          </p>
        </div>

        {/* Send Button */}
        <div className={`${t.bar} border-t ${t.barBorder} px-6 py-4`}>
          <button
            onClick={() => setShowPreview(true)}
            disabled={!hasText}
            className={`w-full flex items-center justify-center gap-2 py-3 rounded-lg font-medium ${
              hasText ? t.accent : `${t.btn} opacity-50 cursor-not-allowed`
            }`}
          >
            <Send size={18}/> Preview & Send Campaign
          </button>
        </div>
      </div>

      {/* Exit Confirmation Modal */}
      {showExitModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
          <div className={`${t.modal} border rounded-xl p-8 w-[90%] max-w-md text-center shadow-xl`}>
            <h2 className={`text-lg font-semibold ${t.strong} mb-3`}>Exit Campaign Text Editor?</h2>
            <p className={`${t.muted} text-sm mb-6`}>Choose where you want to exit. Unsaved progress will be lost.</p>
            <div className="flex flex-col gap-3">
              <button onClick={() => navigate('/dashboard')}
                      className="w-full px-4 py-2 rounded-md bg-blue-600 text-white font-semibold hover:bg-blue-700 transition-all">
                Exit to Dashboard
              </button>
              <button onClick={() => navigate('/send-campaign')}
                      className={`w-full px-4 py-2 rounded-md ${t.accent} font-semibold transition-all`}>
                Exit to Campaign Page
              </button>
              <button onClick={() => setShowExitModal(false)}
                      className={`w-full px-4 py-2 rounded-md border ${t.ghost} transition-all`}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Link dialog */}
      {linkDialog && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[60]"
             onMouseDown={(e) => { if (e.target === e.currentTarget) setLinkDialog(null); }}>
          <form
            className={`${t.modal} border rounded-xl p-6 w-[90%] max-w-md shadow-xl`}
            onSubmit={(e) => { e.preventDefault(); submitLink(); }}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className={`text-lg font-semibold ${t.strong}`}>{linkDialog.editing ? 'Edit link' : 'Insert link'}</h2>
              <button type="button" onClick={() => setLinkDialog(null)} className={`p-1 rounded ${t.hover}`}><X size={18}/></button>
            </div>
            <label className={`block text-sm ${t.muted} mb-1`}>Text to display</label>
            <input
              className={`w-full ${t.input} border rounded px-3 py-2 mb-3 text-sm`}
              value={linkDialog.text}
              placeholder="e.g. Reserve your badge"
              onChange={(e) => setLinkDialog((d) => ({ ...d, text: e.target.value }))}
            />
            <label className={`block text-sm ${t.muted} mb-1`}>Web address (URL)</label>
            <input
              autoFocus
              className={`w-full ${t.input} border rounded px-3 py-2 text-sm`}
              value={linkDialog.url}
              placeholder="https://example.com"
              onChange={(e) => setLinkDialog((d) => ({ ...d, url: e.target.value, error: '' }))}
            />
            {linkDialog.error && <p className="text-red-500 text-xs mt-1.5">{linkDialog.error}</p>}
            <div className="flex justify-end gap-2 mt-5">
              <button type="button" onClick={() => setLinkDialog(null)} className={`px-4 py-2 rounded-md border ${t.ghost} text-sm`}>Cancel</button>
              <button type="submit" className={`px-4 py-2 rounded-md ${t.accent} font-semibold text-sm`}>{linkDialog.editing ? 'Update' : 'Insert'}</button>
            </div>
          </form>
        </div>
      )}

      {showSaveModal && (
        <SaveTemplateModal
          type={TEMPLATE_TYPES.TEXT}
          content={html}
          format={format}
          subject={subject}
          defaultName={tpl?.name || subject}
          onClose={() => setShowSaveModal(false)}
          onSaved={(row) => {
            setSavedNotice(`Saved "${row.name}"`);
            setTimeout(() => setSavedNotice(''), 3000);
          }}
        />
      )}

      {savedNotice && (
        <div className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-[110] px-5 py-2.5 rounded-lg ${t.accent} font-semibold text-sm shadow-xl`}>
          {savedNotice}
        </div>
      )}

      {/* Email Preview — exactly what is sent */}
      {showPreview && (
        <div className={`w-1/2 flex flex-col ${t.panel} min-w-0`}>
          <div className={`${t.panel} border-b ${t.border} px-6 py-4`}>
            <h2 className={`text-xl font-bold ${t.strong}`}>Email Preview</h2>
          </div>
          <div className="flex-1 overflow-auto p-6">
            <div className="max-w-2xl mx-auto rounded-lg shadow-xl overflow-hidden" style={{ backgroundColor: pageBg }}>
              <div className="bg-gray-100 px-6 py-4 border-b border-gray-200">
                <div className="text-sm text-gray-600 mb-1">From: your-email@example.com</div>
                <div className="text-sm text-gray-600">Subject: {subject}</div>
              </div>
              <div
                style={{ ...formatToStyle(format), fontFamily: fontStack(format.fontFamily), backgroundColor: pageBg, wordBreak: 'break-word' }}
                dangerouslySetInnerHTML={{ __html: emailBody() || '<p style="color:#999;padding:24px;margin:0;">Your email content will appear here...</p>' }}
              />
              <div className="bg-gray-50 px-8 py-6 border-t border-gray-200 text-center text-sm text-gray-500">
                <p>This is a preview of your email campaign</p>
              </div>
            </div>
          </div>
          <div className={`${t.panel} border-t ${t.border} px-6 py-4`}>
            <button
              onClick={handleSendCampaign}
              disabled={!hasText}
              className={`w-full flex items-center justify-center gap-2 py-3 rounded-lg font-medium ${
                hasText ? 'bg-green-600 hover:bg-green-700 text-white' : `${t.btn} opacity-50 cursor-not-allowed`
              }`}
            >
              <Send size={18}/> Send Campaign Now
            </button>
          </div>
        </div>
      )}
    </div>
  );
}