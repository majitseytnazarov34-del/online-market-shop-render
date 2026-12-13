/**
 * Minimal bold / regular markup for product descriptions: text between `**` is bold, the rest regular.
 * Stored as plain text so old descriptions render unchanged; never produces raw HTML.
 */
import React from 'react';

const BOLD_RE = /\*\*([\s\S]+?)\*\*/g;

/** Renders `**bold**` parts as <strong>; line breaks are kept by the caller's `whitespace-pre-line`. */
export function renderRichText(text: string, boldClassName = 'font-bold'): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let last = 0;
  let key = 0;
  for (const m of text.matchAll(BOLD_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push(text.slice(last, idx));
    out.push(
      <strong key={key++} className={boldClassName}>
        {m[1]}
      </strong>
    );
    last = idx + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Plain text without the `**` markers (SEO, lists, share texts). */
export function stripRichText(text: string): string {
  return (text || '').replace(BOLD_RE, '$1');
}

/**
 * Applies bold / regular to the selected range of a textarea value.
 * Returns the new value and a selection covering the same visible text.
 */
export function applyRichTextStyle(
  value: string,
  start: number,
  end: number,
  style: 'bold' | 'regular'
): { value: string; start: number; end: number } {
  if (start > end) [start, end] = [end, start];
  // 1) Parse into visible characters with a bold flag; remember raw -> visible index.
  const chars: string[] = [];
  const bold: boolean[] = [];
  const rawToPlain: number[] = new Array(value.length + 1).fill(0);
  let raw = 0;
  const pushPlain = (from: number, to: number, isBold: boolean) => {
    for (let k = from; k < to; k++) {
      rawToPlain[k] = chars.length;
      chars.push(value[k]);
      bold.push(isBold);
    }
  };
  for (const m of value.matchAll(BOLD_RE)) {
    const idx = m.index ?? 0;
    pushPlain(raw, idx, false);
    rawToPlain[idx] = rawToPlain[idx + 1] = chars.length;
    pushPlain(idx + 2, idx + 2 + m[1].length, true);
    const close = idx + 2 + m[1].length;
    rawToPlain[close] = rawToPlain[close + 1] = chars.length;
    raw = idx + m[0].length;
  }
  pushPlain(raw, value.length, false);
  rawToPlain[value.length] = chars.length;
  const ps = rawToPlain[Math.max(0, Math.min(start, value.length))];
  const pe = rawToPlain[Math.max(0, Math.min(end, value.length))];
  if (pe <= ps) return { value, start, end };
  // 2) Apply the style to the visible range (whitespace never needs to be bold).
  for (let k = ps; k < pe; k++) bold[k] = style === 'bold';
  for (let k = 0; k < chars.length; k++) if (!chars[k].trim()) bold[k] = false;
  // 3) Serialize runs back to `**bold**` markup, tracking the new selection.
  let out = '';
  let newStart = -1;
  let newEnd = -1;
  let k = 0;
  while (k <= chars.length) {
    if (k === ps && newStart < 0) newStart = out.length;
    if (k === pe && newEnd < 0) newEnd = out.length;
    if (k === chars.length) break;
    if (!bold[k]) {
      out += chars[k];
      k++;
      continue;
    }
    // bold run; inner whitespace stays inside, edges are always non-space
    let j = k;
    // Spaces (not line breaks) between two bold words stay inside one `**…**` run.
    const bridgesToBold = (from: number) => {
      let q = from;
      while (q < chars.length && !chars[q].trim() && chars[q] !== '\n') q++;
      return q > from && q < chars.length && bold[q];
    };
    while (j < chars.length && (bold[j] || bridgesToBold(j))) j++;
    while (j > k && !chars[j - 1].trim()) j--;
    const runText = chars.slice(k, j).join('');
    const runStartOut = out.length + 2;
    out += `**${runText}**`;
    for (let q = k; q < j; q++) {
      if (q === ps && newStart < 0) newStart = runStartOut + (q - k);
      if (q === pe && newEnd < 0) newEnd = runStartOut + (q - k);
    }
    if (pe === j && newEnd < 0) newEnd = runStartOut + (j - k);
    k = j;
  }
  if (newStart < 0) newStart = out.length;
  if (newEnd < 0) newEnd = out.length;
  return { value: out, start: newStart, end: Math.max(newStart, newEnd) };
}
