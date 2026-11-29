const NFA_MATCH = 0;
const NFA_SPLIT = 1;
const NFA_CHAR = 2;
const NFA_ANY = 3;
const NFA_ALL = 4;
const NFA_CLASS = 5;
const NFA_START = 6;
const NFA_END = 7;
const NFA_WORD = 8;
const NFA_NOT_WORD = 9;
const NFA_REPEAT_ATOM = 10;
const NFA_LOOKAHEAD = 11;
const NFA_NEG_LOOKAHEAD = 12;
const NFA_MSTART = 13;
const NFA_MEND = 14;
const NFA_LOOKBEHIND = 15;
const NFA_NEG_LOOKBEHIND = 16;
const NFA_STR = 17;
const NFA_STR_MAX = 64;
const NFA_MAX_STATES = 65536;
const NFA_MAX_DEPTH = 128;
const NFA_D = [48, 57];
const NFA_W = [48, 57, 65, 90, 95, 95, 97, 122];
// exact ES2024 25-unit \s set in UTF-16 code units
const NFA_WS = [
  0x0009, 0x000d, 0x0020, 0x0020, 0x00a0, 0x00a0, 0x1680, 0x1680, 0x2000, 0x200a, 0x2028, 0x2029, 0x202f, 0x202f,
  0x205f, 0x205f, 0x3000, 0x3000, 0xfeff, 0xfeff,
];

interface NfaRepeat {
  atomOp: number;
  atomArg: number;
  lo: number;
  hi: number;
}

interface NfaLookahead {
  id: number;
  ast: NfaNode;
  behind: boolean;
  maxLen: number;
  laIds: Map<NfaNode, number>;
  fwd: TemplateNFA | undefined;
  rev: TemplateNFA | undefined;
}

interface TemplateNFA {
  op: Int8Array;
  arg: Int32Array;
  out1: Int32Array;
  out2: Int32Array;
  classes: Uint16Array[];
  strings: string[];
  repeats: NfaRepeat[];
  lookaheads: NfaLookahead[];
  start: number;
  count: number;
  anchoredStart: boolean;
}

type NfaNode =
  | { k: 0; c: number }
  | { k: 1 }
  | { k: 2; r: Uint16Array }
  | { k: 3; o: number }
  | { k: 4; a: NfaNode[] }
  | { k: 5; b: NfaNode[] }
  | { k: 6; x: NfaNode; lo: number; hi: number }
  | { k: 7; sub: NfaNode; neg: boolean; behind: boolean };

interface NfaFrag {
  s: number;
  o: number[];
}

interface NfaFrame {
  curr: Int32Array;
  next: Int32Array;
  vis: Int32Array;
  stack: Int32Array;
  gen: number;
  matched: boolean;
  steps: number;
  curStep: number;
  pendingCount: number;
  strRing: number[][] | undefined;
  repBuf: Int32Array[] | undefined;
  repHead: Int32Array | undefined;
  repTail: Int32Array | undefined;
  currZeroGen: Int32Array | undefined;
  nextZeroGen: Int32Array | undefined;
  pushedGen: Int32Array | undefined;
}

interface LaState {
  steps: number;
  lastPos: number;
  lastRes: boolean;
  map: Map<number, boolean> | undefined;
  table: Uint8Array | undefined;
}

const nfaFrames: NfaFrame[] = [];
let nonAsciiFold: Map<number, number[]> | undefined;

function getNonAsciiFold(): Map<number, number[]> {
  if (nonAsciiFold) return nonAsciiFold;
  const groups = new Map<number, number[]>();
  for (let c = 0x80; c <= 0xffff; c++) {
    const u = String.fromCharCode(c).toUpperCase();
    if (u.length !== 1) continue;
    const cu = u.charCodeAt(0);
    // ECMA-262 non-/u Canonicalize never folds non-ASCII into ASCII
    if (cu < 0x80) continue;
    let list = groups.get(cu);
    if (!list) {
      list = [];
      groups.set(cu, list);
    }
    list.push(c);
  }
  nonAsciiFold = new Map();
  for (const list of groups.values()) {
    if (list.length > 1) {
      for (const c of list) nonAsciiFold.set(c, list);
    }
  }
  return nonAsciiFold;
}

function foldRangesIgnoreCase(raw: number[]): number[] {
  const out: number[] = [];
  for (let k = 0; k < raw.length; k += 2) {
    const lo = raw[k]!;
    const hi = raw[k + 1]!;
    out.push(lo, hi);
    if (lo === 0 && hi === 0xffff) continue;
    const uLo = lo > 65 ? lo : 65;
    const uHi = hi < 90 ? hi : 90;
    if (uLo <= uHi) out.push(uLo + 32, uHi + 32);
    const lLo = lo > 97 ? lo : 97;
    const lHi = hi < 122 ? hi : 122;
    if (lLo <= lHi) out.push(lLo - 32, lHi - 32);
    if (hi >= 0x80) {
      for (const [key, list] of getNonAsciiFold()) {
        if (key >= lo && key <= hi) for (const x of list) out.push(x, x);
      }
    }
  }
  return out;
}

function invertSortedRanges(sorted: readonly number[]): number[] {
  const out: number[] = [];
  let pos = 0;
  for (let i = 0; i < sorted.length; i += 2) {
    const lo = sorted[i]!;
    const hi = sorted[i + 1]!;
    if (pos < lo) out.push(pos, lo - 1);
    pos = hi + 1;
  }
  if (pos <= 0xffff) out.push(pos, 0xffff);
  return out;
}

function normalizeRanges(raw: number[], neg: boolean): Uint16Array {
  if (raw.length === 0) return neg ? new Uint16Array([0, 0xffff]) : new Uint16Array(0);
  const packed: number[] = [];
  for (let i = 0; i < raw.length; i += 2) packed.push(raw[i]! * 65536 + raw[i + 1]!);
  packed.sort((a, b) => a - b);
  const merged: number[] = [];
  let curLo = packed[0]! >>> 16;
  let curHi = packed[0]! & 0xffff;
  for (let i = 1; i < packed.length; i++) {
    const p = packed[i]!;
    const lo = p >>> 16;
    const hi = p & 0xffff;
    if (lo <= curHi + 1) {
      if (hi > curHi) curHi = hi;
    } else {
      merged.push(curLo, curHi);
      curLo = lo;
      curHi = hi;
    }
  }
  merged.push(curLo, curHi);
  return new Uint16Array(neg ? invertSortedRanges(merged) : merged);
}

function readHex(src: string, pos: number, count: number): number {
  if (pos + count > src.length) return -1;
  let v = 0;
  for (let i = 0; i < count; i++) {
    const c = src.charCodeAt(pos + i);
    const d = c >= 48 && c <= 57 ? c - 48 : c >= 65 && c <= 70 ? c - 55 : c >= 97 && c <= 102 ? c - 87 : -1;
    if (d < 0) return -1;
    v = (v << 4) | d;
  }
  return v;
}

function scanCaptureInfo(src: string): { captures: number; hasNamed: boolean } {
  const len = src.length;
  let captures = 0;
  let hasNamed = false;
  let inClass = false;
  for (let i = 0; i < len; i++) {
    const c = src.charCodeAt(i);
    if (c === 92) {
      i++;
      continue;
    }
    if (inClass) {
      if (c === 93) inClass = false;
      continue;
    }
    if (c === 91) {
      inClass = true;
    } else if (c === 40) {
      if (i + 1 >= len || src.charCodeAt(i + 1) !== 63) {
        captures++;
      } else if (i + 2 < len && src.charCodeAt(i + 2) === 60) {
        const after = i + 3 < len ? src.charCodeAt(i + 3) : 0;
        if (after !== 61 && after !== 33) {
          captures++;
          hasNamed = true;
        }
      }
    }
  }
  return { captures, hasNamed };
}

function readOctal(src: string, pos: number, first: number): { next: number; ch: number } {
  let val = first - 48;
  let i = pos;
  const maxExtra = first <= 51 ? 2 : 1;
  for (let k = 0; k < maxExtra && i < src.length; k++) {
    const d = src.charCodeAt(i);
    if (d < 48 || d > 55) break;
    val = (val << 3) | (d - 48);
    i++;
  }
  return { next: i, ch: val };
}

function parseNfaEscape(
  src: string,
  pos: number,
  inClass: boolean,
  captures: number,
  hasNamed: boolean
): { next: number; ch?: number; ranges?: number[]; assert?: number } | null {
  if (pos >= src.length) return null;
  let i = pos;
  const c = src.charCodeAt(i++);
  if (c === 116) return { next: i, ch: 9 };
  if (c === 110) return { next: i, ch: 10 };
  if (c === 118) return { next: i, ch: 11 };
  if (c === 102) return { next: i, ch: 12 };
  if (c === 114) return { next: i, ch: 13 };
  if (c === 48) return readOctal(src, i, 48);
  if (c >= 49 && c <= 57) {
    if (!inClass) {
      let dec = c - 48;
      let j = i;
      while (j < src.length) {
        const d = src.charCodeAt(j);
        if (d < 48 || d > 57) break;
        if (dec <= captures) dec = dec * 10 + (d - 48);
        j++;
      }
      if (dec <= captures) return null;
    }
    if (c >= 56) return { next: i, ch: c };
    return readOctal(src, i, c);
  }
  if (c === 120) {
    const v = readHex(src, i, 2);
    return v < 0 ? { next: i, ch: 120 } : { next: i + 2, ch: v };
  }
  if (c === 117) {
    const v = readHex(src, i, 4);
    return v < 0 ? { next: i, ch: 117 } : { next: i + 4, ch: v };
  }
  if (c === 99) {
    if (i < src.length) {
      const n = src.charCodeAt(i);
      if ((n >= 65 && n <= 90) || (n >= 97 && n <= 122) || (inClass && ((n >= 48 && n <= 57) || n === 95))) {
        return { next: i + 1, ch: n & 31 };
      }
    }
    return { next: i - 1, ch: 92 };
  }
  if (c === 107) return inClass || !hasNamed ? { next: i, ch: 107 } : null;
  if (c === 100) return { next: i, ranges: NFA_D };
  if (c === 68) return { next: i, ranges: invertSortedRanges(NFA_D) };
  if (c === 119) return { next: i, ranges: NFA_W };
  if (c === 87) return { next: i, ranges: invertSortedRanges(NFA_W) };
  if (c === 115) return { next: i, ranges: NFA_WS };
  if (c === 83) return { next: i, ranges: invertSortedRanges(NFA_WS) };
  if (c === 98) return inClass ? { next: i, ch: 8 } : { next: i, assert: NFA_WORD };
  if (c === 66) return inClass ? { next: i, ch: 66 } : { next: i, assert: NFA_NOT_WORD };
  return { next: i, ch: c };
}

function skipNamedCapture(src: string, pos: number): number {
  const len = src.length;
  if (pos + 1 >= len) return -1;
  const first = src.charCodeAt(pos + 1);
  // lookbehind (?<= / (?<! or empty (?<>
  if (first === 61 || first === 33 || first === 62) return -1;
  let j = pos + 1;
  while (j < len) {
    const c = src.charCodeAt(j);
    if (c === 62) return j + 1;
    if (c === 40 || c === 41 || c === 60 || c === 91 || c === 124) return -1;
    j++;
  }
  return -1;
}

function parseModifierGroup(src: string, pos: number): { add: number; rem: number; next: number } | null {
  const len = src.length;
  let j = pos;
  let add = 0;
  let rem = 0;
  let seen = 0;
  let neg = false;
  while (j < len) {
    const c = src.charCodeAt(j);
    if (c === 58) return (add | rem) !== 0 ? { add, rem, next: j + 1 } : null;
    if (c === 45) {
      if (neg) return null;
      neg = true;
      j++;
      continue;
    }
    const bit = c === 105 ? 1 : c === 109 ? 2 : c === 115 ? 4 : 0;
    if (bit === 0 || (seen & bit) !== 0) return null;
    seen |= bit;
    if (neg) rem |= bit;
    else add |= bit;
    j++;
  }
  return null;
}

function tryParseBraceQuant(src: string, start: number): { lo: number; hi: number; next: number } | null {
  const len = src.length;
  let j = start + 1;
  let lo = 0;
  let hasLo = false;
  while (j < len) {
    const c = src.charCodeAt(j);
    if (c < 48 || c > 57) break;
    lo = lo * 10 + (c - 48);
    hasLo = true;
    j++;
  }
  if (!hasLo || j >= len) return null;
  const sep = src.charCodeAt(j);
  if (sep === 125) return { lo, hi: lo, next: j + 1 };
  if (sep !== 44) return null;
  j++;
  if (j < len && src.charCodeAt(j) === 125) return { lo, hi: -1, next: j + 1 };
  let hi = 0;
  let hasHi = false;
  while (j < len) {
    const c = src.charCodeAt(j);
    if (c < 48 || c > 57) break;
    hi = hi * 10 + (c - 48);
    hasHi = true;
    j++;
  }
  if (!hasHi || j >= len || src.charCodeAt(j) !== 125) return null;
  return { lo, hi, next: j + 1 };
}

// route only ReDoS-risky patterns (nested quantifiers, 2+ alternation groups, repeated alternations, 2+ variable quantifiers, or unanchored quantifiers) to NFA
function needsLinearMatcher(src: string): boolean {
  const len = src.length;
  const grpQuant: boolean[] = [];
  const grpAlt: boolean[] = [];
  let varQuants = 0;
  let altGroups = 0;
  let branches = 0;
  let topAlt = false;
  let lastWasGroup = false;
  let lastGrpQuant = false;
  let lastGrpAlt = false;
  let i = 0;

  while (i < len) {
    const c = src.charCodeAt(i);
    if (c === 92) {
      i += 2;
      lastWasGroup = false;
      continue;
    }
    if (c === 91) {
      i++;
      while (i < len && src.charCodeAt(i) !== 93) {
        if (src.charCodeAt(i) === 92) i += 2;
        else i++;
      }
      i++;
      lastWasGroup = false;
      continue;
    }
    if (c === 40) {
      grpQuant.push(false);
      grpAlt.push(false);
      i++;
      if (i < len && src.charCodeAt(i) === 63) {
        i++;
        if (i < len) {
          const next = src.charCodeAt(i);
          if (next === 58 || next === 61 || next === 33) i++;
          else if (next === 60) {
            if (i + 1 < len && (src.charCodeAt(i + 1) === 61 || src.charCodeAt(i + 1) === 33)) i += 2;
            else {
              const after = skipNamedCapture(src, i);
              if (after >= 0) i = after;
            }
          } else {
            const mod = parseModifierGroup(src, i);
            if (mod) i = mod.next;
          }
        }
      }
      lastWasGroup = false;
      continue;
    }
    if (c === 124) {
      if (grpAlt.length === 0) topAlt = true;
      else if (!grpAlt[grpAlt.length - 1]) {
        grpAlt[grpAlt.length - 1] = true;
        if (++altGroups >= 2 || ++branches >= 8) return true;
      }
      i++;
      lastWasGroup = false;
      continue;
    }
    if (c === 41) {
      lastGrpQuant = grpQuant.pop() ?? false;
      lastGrpAlt = grpAlt.pop() ?? false;
      if (lastGrpQuant && grpQuant.length > 0) grpQuant[grpQuant.length - 1] = true;
      if (lastGrpAlt && grpAlt.length > 0) grpAlt[grpAlt.length - 1] = true;
      lastWasGroup = true;
      i++;
      continue;
    }
    let lo = -1;
    let hi = -1;
    if (c === 42) {
      lo = 0;
      hi = -1;
      i++;
    } else if (c === 43) {
      lo = 1;
      hi = -1;
      i++;
    } else if (c === 63) {
      lo = 0;
      hi = 1;
      i++;
    } else if (c === 123) {
      const bq = tryParseBraceQuant(src, i);
      if (bq) {
        lo = bq.lo;
        hi = bq.hi;
        i = bq.next;
      }
    }
    if (lo >= 0) {
      if (i < len && src.charCodeAt(i) === 63) i++;
      const isVar = hi === -1 || hi > lo;
      const isOpt = lo === 0 && hi === 1;
      const repeats = hi === -1 || hi > 1;
      if (lastWasGroup && ((lastGrpQuant && (repeats || isOpt)) || (lastGrpAlt && repeats))) return true;
      if (isVar) {
        if (grpQuant.length > 0) grpQuant[grpQuant.length - 1] = true;
        if (isOpt) {
          if (++branches >= 8) return true;
        } else if (++varQuants >= 2) {
          return true;
        }
      }
      lastWasGroup = false;
      continue;
    }
    i++;
    lastWasGroup = false;
  }
  return topAlt && varQuants >= 1;
}

function isNfaAnchoredStart(node: NfaNode): boolean {
  if (node.k === 3) return node.o === NFA_START;
  if (node.k === 4) return node.a.length > 0 && isNfaAnchoredStart(node.a[0]!);
  if (node.k === 5) return node.b.length > 0 && node.b.every(isNfaAnchoredStart);
  return false;
}

// inner lookaheads stay forward-facing because they are zero-width assertions at the same position
function reverseNfaNode(node: NfaNode): NfaNode {
  if (node.k === 4) {
    const out: NfaNode[] = new Array(node.a.length);
    for (let i = 0; i < node.a.length; i++) out[i] = reverseNfaNode(node.a[node.a.length - 1 - i]!);
    return { k: 4, a: out };
  }
  if (node.k === 5) return { k: 5, b: node.b.map(reverseNfaNode) };
  if (node.k === 6) return { k: 6, x: reverseNfaNode(node.x), lo: node.lo, hi: node.hi };
  return node;
}

function minNodeLen(node: NfaNode): number {
  if (node.k === 0 || node.k === 1) return 1;
  if (node.k === 2) return node.r.length === 0 ? Number.POSITIVE_INFINITY : 1;
  if (node.k === 3 || node.k === 7) return 0;
  if (node.k === 4) {
    let sum = 0;
    for (let k = 0; k < node.a.length; k++) {
      sum += minNodeLen(node.a[k]!);
      if (sum === Number.POSITIVE_INFINITY) return Number.POSITIVE_INFINITY;
    }
    return sum;
  }
  if (node.k === 5) {
    let best = Number.POSITIVE_INFINITY;
    for (let k = 0; k < node.b.length; k++) {
      const m = minNodeLen(node.b[k]!);
      if (m < best) best = m;
      if (best === 0) return 0;
    }
    return best;
  }
  return node.lo === 0 ? 0 : node.lo * minNodeLen(node.x);
}

function compileNfaNode(
  root: NfaNode,
  lookaheads: NfaLookahead[],
  budget: { used: number },
  checkAnchor: boolean,
  forward: boolean,
  maxLen: number,
  laIds: Map<NfaNode, number>
): TemplateNFA | null {
  const op: number[] = [];
  const arg: number[] = [];
  const out1: number[] = [];
  const out2: number[] = [];
  const classes: Uint16Array[] = [];
  const strings: string[] = [];
  const repeats: NfaRepeat[] = [];

  function add(o: number, a = 0, o1 = -1, o2 = -1): number {
    if (budget.used >= NFA_MAX_STATES) return -1;
    budget.used++;
    const id = op.length;
    op.push(o);
    arg.push(a);
    out1.push(o1);
    out2.push(o2);
    return id;
  }

  function internClass(r: Uint16Array): number {
    let ci = classes.indexOf(r);
    if (ci < 0) {
      ci = classes.length;
      classes.push(r);
    }
    return ci;
  }

  function patch(outs: number[], target: number): void {
    for (let k = 0; k < outs.length; k++) {
      const p = outs[k]!;
      if (p & 1) out2[p >> 1] = target;
      else out1[p >> 1] = target;
    }
  }

  function emitStrChunk(seq: NfaNode[], startIdx: number, endIdx: number): NfaFrag | null {
    const count = endIdx - startIdx;
    const codes: number[] = new Array(count);
    if (forward) {
      for (let k = 0; k < count; k++) codes[k] = (seq[startIdx + k] as { k: 0; c: number }).c;
    } else {
      // store reversed chars in forward input order so backward startsWith(str, pos - len) matches directly
      for (let k = 0; k < count; k++) codes[k] = (seq[endIdx - 1 - k] as { k: 0; c: number }).c;
    }
    const si = strings.length;
    strings.push(String.fromCharCode(...codes));
    const s = add(NFA_STR, si);
    return s < 0 ? null : { s, o: [s << 1] };
  }

  function emit(node: NfaNode): NfaFrag | null {
    if (node.k === 0) {
      const s = add(NFA_CHAR, node.c);
      return s < 0 ? null : { s, o: [s << 1] };
    }
    if (node.k === 1) {
      const s = add(NFA_ANY);
      return s < 0 ? null : { s, o: [s << 1] };
    }
    if (node.k === 2) {
      const r = node.r;
      let s: number;
      if (r.length === 2 && r[0] === 0 && r[1] === 0xffff) s = add(NFA_ALL);
      else if (r.length === 2 && r[0] === r[1]) s = add(NFA_CHAR, r[0]!);
      else s = add(NFA_CLASS, internClass(r));
      return s < 0 ? null : { s, o: [s << 1] };
    }
    if (node.k === 3) {
      const s = add(node.o);
      return s < 0 ? null : { s, o: [s << 1] };
    }
    if (node.k === 7) {
      let id = laIds.get(node);
      if (id === undefined) {
        if (node.behind) {
          const rev = compileNfaNode(reverseNfaNode(node.sub), lookaheads, budget, false, false, maxLen, laIds);
          if (!rev) return null;
          id = lookaheads.length;
          laIds.set(node, id);
          lookaheads.push({ id, ast: node.sub, behind: true, maxLen, laIds, fwd: undefined, rev });
        } else {
          const fwd = compileNfaNode(node.sub, lookaheads, budget, false, true, maxLen, laIds);
          if (!fwd) return null;
          id = lookaheads.length;
          laIds.set(node, id);
          lookaheads.push({ id, ast: node.sub, behind: false, maxLen, laIds, fwd, rev: undefined });
        }
      }
      const o = node.behind
        ? node.neg
          ? NFA_NEG_LOOKBEHIND
          : NFA_LOOKBEHIND
        : node.neg
          ? NFA_NEG_LOOKAHEAD
          : NFA_LOOKAHEAD;
      const s = add(o, id);
      return s < 0 ? null : { s, o: [s << 1] };
    }
    if (node.k === 4) {
      const arr = node.a;
      const alen = arr.length;
      if (alen === 0) {
        const s = add(NFA_SPLIT);
        return s < 0 ? null : { s, o: [s << 1] };
      }
      let acc: NfaFrag | null = null;
      let k = 0;
      while (k < alen) {
        let f: NfaFrag | null;
        if (arr[k]!.k === 0 && k + 1 < alen && arr[k + 1]!.k === 0) {
          let end = k + 2;
          const limit = Math.min(alen, k + NFA_STR_MAX);
          while (end < limit && arr[end]!.k === 0) end++;
          f = emitStrChunk(arr, k, end);
          k = end;
        } else {
          f = emit(arr[k]!);
          k++;
        }
        if (!f) return null;
        if (acc) {
          patch(acc.o, f.s);
          acc = { s: acc.s, o: f.o };
        } else {
          acc = f;
        }
      }
      return acc;
    }
    if (node.k === 5) {
      let acc = emit(node.b[0]!);
      if (!acc) return null;
      for (let k = 1; k < node.b.length; k++) {
        const f = emit(node.b[k]!);
        if (!f) return null;
        const sp = add(NFA_SPLIT, 0, acc.s, f.s);
        if (sp < 0) return null;
        for (let j = 0; j < f.o.length; j++) acc.o.push(f.o[j]!);
        acc = { s: sp, o: acc.o };
      }
      return acc;
    }
    const x = node.x;
    let lo = node.lo;
    let hi = node.hi;
    if (lo === 0 && hi === 0) {
      const s = add(NFA_SPLIT);
      return s < 0 ? null : { s, o: [s << 1] };
    }
    if (lo === 1 && hi === 1) return emit(x);
    if (lo === 0 && hi === 1) {
      const f = emit(x);
      if (!f) return null;
      const sp = add(NFA_SPLIT, 0, f.s, -1);
      if (sp < 0) return null;
      f.o.push((sp << 1) | 1);
      return { s: sp, o: f.o };
    }
    if (lo === 0 && hi === -1) {
      const f = emit(x);
      if (!f) return null;
      const sp = add(NFA_SPLIT, 0, f.s, -1);
      if (sp < 0) return null;
      patch(f.o, sp);
      return { s: sp, o: [(sp << 1) | 1] };
    }
    if (lo === 1 && hi === -1) {
      const f = emit(x);
      if (!f) return null;
      const sp = add(NFA_SPLIT, 0, f.s, -1);
      if (sp < 0) return null;
      patch(f.o, sp);
      return { s: f.s, o: [(sp << 1) | 1] };
    }
    // represent single-unit {lo,hi}/{lo,} in one state with interval tracking
    if (x.k === 0 || x.k === 1 || x.k === 2) {
      if (lo > Number.MAX_SAFE_INTEGER || hi > Number.MAX_SAFE_INTEGER) return null;
      let atomOp: number;
      let atomArg = 0;
      if (x.k === 0) {
        atomOp = NFA_CHAR;
        atomArg = x.c;
      } else if (x.k === 1) {
        atomOp = NFA_ANY;
      } else {
        const r = x.r;
        if (r.length === 2 && r[0] === 0 && r[1] === 0xffff) atomOp = NFA_ALL;
        else if (r.length === 2 && r[0] === r[1]) {
          atomOp = NFA_CHAR;
          atomArg = r[0]!;
        } else {
          atomOp = NFA_CLASS;
          atomArg = internClass(r);
        }
      }
      const rIdx = repeats.length;
      repeats.push({ atomOp, atomArg, lo, hi });
      const s = add(NFA_REPEAT_ATOM, rIdx);
      return s < 0 ? null : { s, o: [s << 1] };
    }
    // clamp non-empty group repeats to maxLen when compiling an input-bounded NFA
    if (maxLen >= 0) {
      const ml = minNodeLen(x);
      if (ml === Number.POSITIVE_INFINITY) {
        if (lo > 0) {
          const s = add(NFA_CLASS, internClass(new Uint16Array(0)));
          return s < 0 ? null : { s, o: [s << 1] };
        }
        const s = add(NFA_SPLIT);
        return s < 0 ? null : { s, o: [s << 1] };
      }
      if (ml >= 1) {
        const maxK = Math.floor(maxLen / ml);
        if (lo > maxK) {
          const s = add(NFA_CLASS, internClass(new Uint16Array(0)));
          return s < 0 ? null : { s, o: [s << 1] };
        }
        if (hi > maxK) hi = maxK;
      } else {
        // any match with > maxLen iterations on a length-<=maxLen input includes a repeatable empty iteration
        const cap = maxLen + 1;
        if (lo > cap) lo = cap;
        if (hi > cap) hi = cap;
      }
    }
    if (lo === 0 && hi === 0) {
      const s = add(NFA_SPLIT);
      return s < 0 ? null : { s, o: [s << 1] };
    }
    if (lo === 1 && hi === 1) return emit(x);
    if (lo > NFA_MAX_STATES || (hi >= 0 && hi > NFA_MAX_STATES)) return null;
    let start = -1;
    let prev: number[] | null = null;
    const req = hi === -1 ? lo - 1 : lo;
    for (let k = 0; k < req; k++) {
      const f = emit(x);
      if (!f) return null;
      if (prev) patch(prev, f.s);
      else start = f.s;
      prev = f.o;
    }
    if (hi === -1) {
      const f = emit(x);
      if (!f) return null;
      const sp = add(NFA_SPLIT, 0, f.s, -1);
      if (sp < 0) return null;
      patch(f.o, sp);
      if (prev) patch(prev, f.s);
      else start = f.s;
      return { s: start, o: [(sp << 1) | 1] };
    }
    const exits: number[] = [];
    // shared-exit chain keeps active states O(1) for bounded {m,n} repeats
    for (let k = lo; k < hi; k++) {
      const f = emit(x);
      if (!f) return null;
      const sp = add(NFA_SPLIT, 0, f.s, -1);
      if (sp < 0) return null;
      if (prev) patch(prev, sp);
      else start = sp;
      exits.push((sp << 1) | 1);
      prev = f.o;
    }
    if (prev) for (let k = 0; k < prev.length; k++) exits.push(prev[k]!);
    return { s: start, o: exits };
  }

  const body = emit(root);
  if (!body) return null;
  const m = add(NFA_MATCH);
  if (m < 0) return null;
  patch(body.o, m);
  return {
    op: new Int8Array(op),
    arg: new Int32Array(arg),
    out1: new Int32Array(out1),
    out2: new Int32Array(out2),
    classes,
    strings,
    repeats,
    lookaheads,
    start: body.s,
    count: op.length,
    anchoredStart: checkAnchor && isNfaAnchoredStart(root),
  };
}

function sliceNode(seq: NfaNode[], off: number): NfaNode {
  const rem = seq.length - off;
  return rem <= 0 ? { k: 4, a: [] } : rem === 1 ? seq[off]! : { k: 4, a: off === 0 ? seq : seq.slice(off) };
}

function factorAltSlices(items: NfaNode[][], off: number, depth: number): NfaNode {
  if (items.length === 1) return sliceNode(items[0]!, off);
  // collapse shared literal prefix iteratively to avoid deep recursion on long strings
  const prefix: NfaNode[] = [];
  for (;;) {
    const h0 = items[0]![off];
    if (!h0 || h0.k !== 0) break;
    let same = true;
    for (let k = 1; k < items.length; k++) {
      const hk = items[k]![off];
      if (!hk || hk.k !== 0 || hk.c !== h0.c) {
        same = false;
        break;
      }
    }
    if (!same) break;
    prefix.push(h0);
    off++;
  }
  const groups = new Map<number, NfaNode[][]>();
  const out: NfaNode[] = [];
  let hasEmpty = false;
  for (const seq of items) {
    const h = seq[off];
    if (!h) {
      if (!hasEmpty) {
        hasEmpty = true;
        out.push({ k: 4, a: [] });
      }
    } else if (h.k === 0 && depth < NFA_MAX_DEPTH) {
      const g = groups.get(h.c);
      if (g) g.push(seq);
      else groups.set(h.c, [seq]);
    } else {
      out.push(sliceNode(seq, off));
    }
  }
  for (const [c, g] of groups) {
    if (g.length === 1) {
      out.push(sliceNode(g[0]!, off));
    } else {
      const sub = factorAltSlices(g, off + 1, depth + 1);
      out.push({ k: 4, a: sub.k === 4 ? [{ k: 0, c }, ...sub.a] : [{ k: 0, c }, sub] });
    }
  }
  const tail: NfaNode = out.length === 1 ? out[0]! : { k: 5, b: out };
  if (prefix.length === 0) return tail;
  if (tail.k === 4) {
    for (const n of tail.a) prefix.push(n);
    return prefix.length === 1 ? prefix[0]! : { k: 4, a: prefix };
  }
  prefix.push(tail);
  return { k: 4, a: prefix };
}

function factorAlt(branches: NfaNode[]): NfaNode {
  const flat: NfaNode[][] = [];
  for (const b of branches) {
    if (b.k === 5) for (const sb of b.b) flat.push(sb.k === 4 ? sb.a : [sb]);
    else flat.push(b.k === 4 ? b.a : [b]);
  }
  return factorAltSlices(flat, 0, 0);
}

function parseTemplateNFA(src: string): NfaNode | null {
  const len = src.length;
  const { captures, hasNamed } = scanCaptureInfo(src);
  let i = 0;
  let flags = 0;

  function charNode(c: number): NfaNode {
    if (flags & 1 && c >= 65) {
      const r = normalizeRanges(foldRangesIgnoreCase([c, c]), false);
      if (r.length !== 2 || r[0] !== r[1]) return { k: 2, r };
    }
    return { k: 0, c };
  }

  function parseClassAtom(): { ch?: number; ranges?: number[] } | null {
    const c = src.charCodeAt(i++);
    if (c === 92) {
      const esc = parseNfaEscape(src, i, true, captures, hasNamed);
      if (!esc) return null;
      i = esc.next;
      return esc.ch !== undefined ? { ch: esc.ch } : { ranges: esc.ranges! };
    }
    return { ch: c };
  }

  function parseClass(): NfaNode | null {
    let neg = false;
    if (i < len && src.charCodeAt(i) === 94) {
      neg = true;
      i++;
    }
    const raw: number[] = [];
    while (i < len && src.charCodeAt(i) !== 93) {
      const a = parseClassAtom();
      if (!a) return null;
      if (i + 1 < len && src.charCodeAt(i) === 45 && src.charCodeAt(i + 1) !== 93) {
        i++;
        const b = parseClassAtom();
        if (!b) return null;
        if (a.ch !== undefined && b.ch !== undefined) {
          if (a.ch > b.ch) return null;
          raw.push(a.ch, b.ch);
        } else {
          // Annex B non-/u: a range involving a class escape (\d, \w, \s) treats '-' as literal
          if (a.ch !== undefined) raw.push(a.ch, a.ch);
          else for (let k = 0; k < a.ranges!.length; k++) raw.push(a.ranges![k]!);
          raw.push(45, 45);
          if (b.ch !== undefined) raw.push(b.ch, b.ch);
          else for (let k = 0; k < b.ranges!.length; k++) raw.push(b.ranges![k]!);
        }
      } else if (a.ch !== undefined) {
        raw.push(a.ch, a.ch);
      } else {
        const rs = a.ranges!;
        for (let k = 0; k < rs.length; k++) raw.push(rs[k]!);
      }
    }
    if (i >= len || src.charCodeAt(i) !== 93) return null;
    i++;
    return { k: 2, r: normalizeRanges(flags & 1 ? foldRangesIgnoreCase(raw) : raw, neg) };
  }

  function applyQuantifier(atom: NfaNode): NfaNode | null {
    if (i >= len) return atom;
    const q = src.charCodeAt(i);
    let lo = -1;
    let hi = -1;
    if (q === 42) {
      lo = 0;
      hi = -1;
      i++;
    } else if (q === 43) {
      lo = 1;
      hi = -1;
      i++;
    } else if (q === 63) {
      lo = 0;
      hi = 1;
      i++;
    } else if (q === 123) {
      const bq = tryParseBraceQuant(src, i);
      if (bq) {
        lo = bq.lo;
        hi = bq.hi;
        i = bq.next;
      }
    }
    if (lo < 0) return atom;
    if (atom.k === 3 || (hi >= 0 && lo > hi)) return null;
    if (i < len && src.charCodeAt(i) === 63) i++;
    if (atom.k === 7) {
      if (atom.behind) return null;
      // side-effect-free lookahead: 0 min always matches empty; >= 1 is idempotent
      return lo === 0 ? { k: 4, a: [] } : atom;
    }
    return { k: 6, x: atom, lo, hi };
  }

  // iterative group stack handles arbitrarily deep nested parens without falling back
  const stack: { branches: NfaNode[]; items: NfaNode[]; savedFlags: number; laMode: number }[] = [
    { branches: [], items: [], savedFlags: 0, laMode: 0 },
  ];

  while (i < len) {
    const cur = stack[stack.length - 1]!;
    const c = src.charCodeAt(i);
    if (c === 124) {
      cur.branches.push(cur.items.length === 1 ? cur.items[0]! : { k: 4, a: cur.items });
      cur.items = [];
      i++;
      continue;
    }
    if (c === 41) {
      if (stack.length === 1) return null;
      i++;
      stack.pop();
      flags = cur.savedFlags;
      const lastSeq: NfaNode = cur.items.length === 1 ? cur.items[0]! : { k: 4, a: cur.items };
      let inner: NfaNode;
      if (cur.branches.length === 0) {
        inner = lastSeq;
      } else {
        cur.branches.push(lastSeq);
        inner = factorAlt(cur.branches);
      }
      const grouped: NfaNode =
        cur.laMode === 0
          ? inner
          : { k: 7, sub: inner, neg: cur.laMode < 0, behind: cur.laMode === 2 || cur.laMode === -2 };
      const node = applyQuantifier(grouped);
      if (!node) return null;
      stack[stack.length - 1]!.items.push(node);
      continue;
    }
    if (c === 40) {
      i++;
      let laMode = 0;
      const savedFlags = flags;
      if (i < len && src.charCodeAt(i) === 63) {
        i++;
        if (i >= len) return null;
        const next = src.charCodeAt(i);
        if (next === 58) {
          i++;
        } else if (next === 61) {
          laMode = 1;
          i++;
        } else if (next === 33) {
          laMode = -1;
          i++;
        } else if (next === 60) {
          if (i + 1 < len && src.charCodeAt(i + 1) === 61) {
            laMode = 2;
            i += 2;
          } else if (i + 1 < len && src.charCodeAt(i + 1) === 33) {
            laMode = -2;
            i += 2;
          } else {
            const after = skipNamedCapture(src, i);
            if (after < 0) return null;
            i = after;
          }
        } else {
          const mod = parseModifierGroup(src, i);
          if (!mod) return null;
          flags = (flags | mod.add) & ~mod.rem;
          i = mod.next;
        }
      }
      stack.push({ branches: [], items: [], savedFlags, laMode });
      continue;
    }

    let atom: NfaNode | null;
    if (c === 94) {
      i++;
      atom = { k: 3, o: flags & 2 ? NFA_MSTART : NFA_START };
    } else if (c === 36) {
      i++;
      atom = { k: 3, o: flags & 2 ? NFA_MEND : NFA_END };
    } else if (c === 46) {
      i++;
      atom = flags & 4 ? { k: 2, r: new Uint16Array([0, 0xffff]) } : { k: 1 };
    } else if (c === 91) {
      i++;
      atom = parseClass();
    } else if (c === 92) {
      const esc = parseNfaEscape(src, i + 1, false, captures, hasNamed);
      if (!esc) return null;
      i = esc.next;
      if (esc.assert !== undefined) atom = { k: 3, o: esc.assert };
      else if (esc.ch !== undefined) atom = charNode(esc.ch);
      else atom = { k: 2, r: new Uint16Array(esc.ranges!) };
    } else if (c === 42 || c === 43 || c === 63) {
      return null;
    } else if (c === 123 && tryParseBraceQuant(src, i) !== null) {
      return null;
    } else {
      i++;
      atom = charNode(c);
    }
    if (!atom) return null;
    const node = applyQuantifier(atom);
    if (!node) return null;
    cur.items.push(node);
  }

  if (stack.length !== 1) return null;
  const top = stack[0]!;
  const lastSeq: NfaNode = top.items.length === 1 ? top.items[0]! : { k: 4, a: top.items };
  if (top.branches.length === 0) return lastSeq;
  top.branches.push(lastSeq);
  return factorAlt(top.branches);
}

function isLineTerm(c: number): boolean {
  return c === 10 || c === 13 || c === 0x2028 || c === 0x2029;
}

function isAsciiWord(c: number): boolean {
  return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
}

function isWordBoundary(input: string, pos: number, len: number): boolean {
  const prev = pos > 0 && isAsciiWord(input.charCodeAt(pos - 1));
  const curr = pos < len && isAsciiWord(input.charCodeAt(pos));
  return prev !== curr;
}

function matchNfaClass(ranges: Uint16Array, c: number): boolean {
  let lo = 0;
  let hi = (ranges.length >> 1) - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const idx = mid << 1;
    if (c < ranges[idx]!) hi = mid - 1;
    else if (c > ranges[idx + 1]!) lo = mid + 1;
    else return true;
  }
  return false;
}

function matchNfaAtom(o: number, a: number, classes: Uint16Array[], c: number): boolean {
  if (o === NFA_CHAR) return c === a;
  if (o === NFA_ALL) return true;
  if (o === NFA_ANY) return !isLineTerm(c);
  return matchNfaClass(classes[a]!, c);
}

function getNfaFrame(depth: number, stateCount: number, repCount: number, hasStrings: boolean, len: number): NfaFrame {
  let frame = nfaFrames[depth];
  if (!frame) {
    const cap = Math.max(stateCount, 64);
    frame = {
      curr: new Int32Array(cap),
      next: new Int32Array(cap),
      vis: new Int32Array(cap),
      stack: new Int32Array(cap),
      gen: 0,
      matched: false,
      steps: 0,
      curStep: 0,
      pendingCount: 0,
      strRing: undefined,
      repBuf: undefined,
      repHead: undefined,
      repTail: undefined,
      currZeroGen: undefined,
      nextZeroGen: undefined,
      pushedGen: undefined,
    };
    nfaFrames[depth] = frame;
  } else if (frame.curr.length < stateCount) {
    const cap = Math.max(stateCount, frame.curr.length * 2);
    frame.curr = new Int32Array(cap);
    frame.next = new Int32Array(cap);
    frame.vis = new Int32Array(cap);
    frame.stack = new Int32Array(cap);
  }
  if (hasStrings) {
    if (!frame.strRing) {
      const ring: number[][] = new Array(128);
      for (let k = 0; k < 128; k++) ring[k] = [];
      frame.strRing = ring;
    } else if (frame.pendingCount > 0) {
      for (let k = 0; k < 128; k++) frame.strRing[k]!.length = 0;
      frame.pendingCount = 0;
    }
  } else {
    frame.pendingCount = 0;
  }
  if (repCount > 0) {
    if (!frame.repHead || frame.repHead.length < repCount) {
      const cap = Math.max(repCount, 8);
      const repBuf: Int32Array[] = new Array(cap);
      for (let r = 0; r < cap; r++) repBuf[r] = new Int32Array(16);
      frame.repBuf = repBuf;
      frame.repHead = new Int32Array(cap);
      frame.repTail = new Int32Array(cap);
      frame.currZeroGen = new Int32Array(cap);
      frame.nextZeroGen = new Int32Array(cap);
      frame.pushedGen = new Int32Array(cap);
    } else {
      for (let r = 0; r < repCount; r++) {
        frame.repHead[r] = 0;
        frame.repTail![r] = 0;
      }
    }
  }
  // prevent gen overflow mid-run so zeroGen/vis never reset while currGen is live
  if (frame.gen + len + 4 >= 0x7fffffff) {
    frame.vis.fill(0);
    if (frame.currZeroGen) {
      frame.currZeroGen.fill(0);
      frame.nextZeroGen!.fill(0);
      frame.pushedGen!.fill(0);
    }
    frame.gen = 0;
  }
  return frame;
}

function evalLookahead(
  laId: number,
  pos: number,
  len: number,
  input: string,
  lookaheads: NfaLookahead[],
  laCtx: (LaState | undefined)[],
  depth: number
): boolean {
  let st = laCtx[laId];
  if (st === undefined) {
    const la = lookaheads[laId]!;
    const matched = runNfaProbe(la.behind ? la.rev! : la.fwd!, input, pos, len, true, !la.behind, depth + 1, laCtx);
    st = {
      steps: nfaFrames[depth + 1]!.steps,
      lastPos: pos,
      lastRes: matched,
      map: undefined,
      table: undefined,
    };
    laCtx[laId] = st;
    return matched;
  }
  if (st.table !== undefined) return st.table[pos] === 1;
  if (pos === st.lastPos) return st.lastRes;
  if (st.map !== undefined) {
    const cached = st.map.get(pos);
    if (cached !== undefined) return cached;
  }
  const la = lookaheads[laId]!;
  // switch to one O(N) opposite-direction pass once probe work reaches input length
  if (st.steps >= len && st.steps >= 64) {
    if (la.behind) {
      if (la.fwd === undefined) {
        la.fwd = compileNfaNode(la.ast, lookaheads, { used: 0 }, false, true, la.maxLen, la.laIds)!;
      }
      st.table = runNfaTable(la.fwd, input, len, true, depth + 1, laCtx);
    } else {
      if (la.rev === undefined) {
        la.rev = compileNfaNode(reverseNfaNode(la.ast), lookaheads, { used: 0 }, false, false, la.maxLen, la.laIds)!;
      }
      st.table = runNfaTable(la.rev, input, len, false, depth + 1, laCtx);
    }
    st.map = undefined;
    return st.table[pos] === 1;
  }
  if (st.map === undefined) {
    st.map = new Map();
    st.map.set(st.lastPos, st.lastRes);
  }
  const matched = runNfaProbe(la.behind ? la.rev! : la.fwd!, input, pos, len, true, !la.behind, depth + 1, laCtx);
  st.steps += nfaFrames[depth + 1]!.steps;
  st.lastPos = pos;
  st.lastRes = matched;
  st.map.set(pos, matched);
  return matched;
}

function addNfaState(
  dst: Int32Array,
  dstLen: number,
  initial: number,
  pos: number,
  len: number,
  input: string,
  nfa: TemplateNFA,
  frame: NfaFrame,
  gen: number,
  stopOnMatch: boolean,
  forward: boolean,
  depth: number,
  laCtx: (LaState | undefined)[] | null
): number {
  const vis = frame.vis;
  if (initial < 0 || vis[initial] === gen) return dstLen;
  vis[initial] = gen;
  const stack = frame.stack;
  const { op, arg, out1, out2 } = nfa;
  let sp = 0;
  stack[sp++] = initial;
  let n = dstLen;
  while (sp > 0) {
    const s = stack[--sp]!;
    const o = op[s]!;
    if (o === NFA_MATCH) {
      if (stopOnMatch) return -1;
      frame.matched = true;
    } else if (o === NFA_SPLIT) {
      const a = out1[s]!;
      if (a >= 0 && vis[a] !== gen) {
        vis[a] = gen;
        stack[sp++] = a;
      }
      const b = out2[s]!;
      if (b >= 0 && vis[b] !== gen) {
        vis[b] = gen;
        stack[sp++] = b;
      }
    } else if (o === NFA_REPEAT_ATOM) {
      const r = arg[s]!;
      frame.nextZeroGen![r] = gen;
      if (frame.pushedGen![r] !== gen) {
        frame.pushedGen![r] = gen;
        dst[n++] = s;
      }
      if (nfa.repeats[r]!.lo === 0) {
        const a = out1[s]!;
        if (a >= 0 && vis[a] !== gen) {
          vis[a] = gen;
          stack[sp++] = a;
        }
      }
    } else if (o === NFA_STR) {
      const str = nfa.strings[arg[s]!]!;
      const slen = str.length;
      const matchPos = forward ? pos : pos - slen;
      if (matchPos >= 0 && matchPos + slen <= len && input.startsWith(str, matchPos)) {
        frame.strRing![(frame.curStep + slen) & 127]!.push(out1[s]!);
        frame.pendingCount++;
      }
    } else if (o >= NFA_START) {
      const ok =
        o === NFA_START
          ? pos === 0
          : o === NFA_END
            ? pos === len
            : o === NFA_MSTART
              ? pos === 0 || isLineTerm(input.charCodeAt(pos - 1))
              : o === NFA_MEND
                ? pos === len || isLineTerm(input.charCodeAt(pos))
                : o === NFA_WORD || o === NFA_NOT_WORD
                  ? isWordBoundary(input, pos, len) === (o === NFA_WORD)
                  : evalLookahead(arg[s]!, pos, len, input, nfa.lookaheads, laCtx!, depth) ===
                    (o === NFA_LOOKAHEAD || o === NFA_LOOKBEHIND);
      if (ok) {
        const a = out1[s]!;
        if (a >= 0 && vis[a] !== gen) {
          vis[a] = gen;
          stack[sp++] = a;
        }
      }
    } else {
      dst[n++] = s;
    }
  }
  return n;
}

function drainStrRing(
  dst: Int32Array,
  dstLen: number,
  nextStep: number,
  nextPos: number,
  len: number,
  input: string,
  nfa: TemplateNFA,
  frame: NfaFrame,
  gen: number,
  stopOnMatch: boolean,
  forward: boolean,
  depth: number,
  laCtx: (LaState | undefined)[] | null
): number {
  const bucket = frame.strRing![nextStep & 127]!;
  const bLen = bucket.length;
  if (bLen === 0) return dstLen;
  frame.pendingCount -= bLen;
  let n = dstLen;
  for (let k = 0; k < bLen; k++) {
    n = addNfaState(dst, n, bucket[k]!, nextPos, len, input, nfa, frame, gen, stopOnMatch, forward, depth, laCtx);
    if (n < 0) {
      bucket.length = 0;
      return -1;
    }
  }
  bucket.length = 0;
  return n;
}

function stepNfa(
  nfa: TemplateNFA,
  frame: NfaFrame,
  currLen: number,
  c: number,
  step: number,
  nextPos: number,
  len: number,
  input: string,
  currGen: number,
  nextGen: number,
  stopOnMatch: boolean,
  forward: boolean,
  depth: number,
  laCtx: (LaState | undefined)[] | null
): number {
  const { op, arg, out1, classes, repeats } = nfa;
  const curr = frame.curr;
  const next = frame.next;
  let nextLen = 0;
  for (let j = 0; j < currLen; j++) {
    const s = curr[j]!;
    const o = op[s]!;
    if (o === NFA_REPEAT_ATOM) {
      const r = arg[s]!;
      const spec = repeats[r]!;
      const repHead = frame.repHead!;
      const repTail = frame.repTail!;
      if (!matchNfaAtom(spec.atomOp, spec.atomArg, classes, c)) {
        repHead[r] = 0;
        repTail[r] = 0;
        continue;
      }
      let head = repHead[r]!;
      let tail = repTail[r]!;
      let buf = frame.repBuf![r]!;
      const rLo = spec.lo;
      const rHi = spec.hi;
      // monotonic entry-step queue keeps bounded/unbounded single-unit repeats O(1) amortized per char
      if (frame.currZeroGen![r] === currGen && (rHi >= 0 || head === tail)) {
        if (tail - head === buf.length) {
          const cap = buf.length;
          const mask = cap - 1;
          const grown = new Int32Array(cap * 2);
          for (let k = 0; k < cap; k++) grown[k] = buf[(head + k) & mask]!;
          buf = grown;
          frame.repBuf![r] = grown;
          head = 0;
          tail = cap;
        }
        buf[tail & (buf.length - 1)] = step;
        tail++;
      }
      const nextStep = step + 1;
      const mask = buf.length - 1;
      const canExit = head < tail && nextStep - buf[head & mask]! >= rLo;
      if (rHi >= 0) {
        while (head < tail && nextStep - buf[head & mask]! >= rHi) head++;
      }
      if (head === tail) {
        head = 0;
        tail = 0;
      }
      repHead[r] = head;
      repTail[r] = tail;
      if (head < tail && frame.pushedGen![r] !== nextGen) {
        frame.pushedGen![r] = nextGen;
        next[nextLen++] = s;
      }
      if (canExit) {
        nextLen = addNfaState(
          next,
          nextLen,
          out1[s]!,
          nextPos,
          len,
          input,
          nfa,
          frame,
          nextGen,
          stopOnMatch,
          forward,
          depth,
          laCtx
        );
        if (nextLen < 0) return -1;
      }
      continue;
    }
    if (matchNfaAtom(o, arg[s]!, classes, c)) {
      nextLen = addNfaState(
        next,
        nextLen,
        out1[s]!,
        nextPos,
        len,
        input,
        nfa,
        frame,
        nextGen,
        stopOnMatch,
        forward,
        depth,
        laCtx
      );
      if (nextLen < 0) return -1;
    }
  }
  return nextLen;
}

function swapNfaFrame(frame: NfaFrame, hasRepeats: boolean): void {
  const tmp = frame.curr;
  frame.curr = frame.next;
  frame.next = tmp;
  if (hasRepeats) {
    const tmpZero = frame.currZeroGen!;
    frame.currZeroGen = frame.nextZeroGen;
    frame.nextZeroGen = tmpZero;
  }
}

function runNfaProbe(
  nfa: TemplateNFA,
  input: string,
  startPos: number,
  len: number,
  anchored: boolean,
  forward: boolean,
  depth: number,
  laCtx: (LaState | undefined)[] | null
): boolean {
  const repCount = nfa.repeats.length;
  const hasRepeats = repCount > 0;
  const hasStrings = nfa.strings.length > 0;
  const limit = forward ? len - startPos : startPos;
  const dir = forward ? 1 : -1;
  const frame = getNfaFrame(depth, nfa.count, repCount, hasStrings, limit);
  const start = nfa.start;

  frame.curStep = 0;
  let currGen = ++frame.gen;
  let currLen = addNfaState(
    frame.next,
    0,
    start,
    startPos,
    len,
    input,
    nfa,
    frame,
    currGen,
    true,
    forward,
    depth,
    laCtx
  );
  if (currLen < 0) {
    frame.steps = 0;
    return true;
  }
  swapNfaFrame(frame, hasRepeats);

  for (let step = 0; step < limit; step++) {
    if (currLen === 0 && anchored && frame.pendingCount === 0) {
      frame.steps = step;
      return false;
    }
    const pos = forward ? startPos + step : startPos - step;
    const c = input.charCodeAt(forward ? pos : pos - 1);
    const nextPos = pos + dir;
    const nextStep = step + 1;
    const nextGen = ++frame.gen;
    frame.curStep = nextStep;
    let nextLen = stepNfa(
      nfa,
      frame,
      currLen,
      c,
      step,
      nextPos,
      len,
      input,
      currGen,
      nextGen,
      true,
      forward,
      depth,
      laCtx
    );
    if (nextLen < 0) {
      frame.steps = nextStep;
      return true;
    }
    if (frame.pendingCount > 0) {
      nextLen = drainStrRing(
        frame.next,
        nextLen,
        nextStep,
        nextPos,
        len,
        input,
        nfa,
        frame,
        nextGen,
        true,
        forward,
        depth,
        laCtx
      );
      if (nextLen < 0) {
        frame.steps = nextStep;
        return true;
      }
    }
    if (!anchored) {
      nextLen = addNfaState(
        frame.next,
        nextLen,
        start,
        nextPos,
        len,
        input,
        nfa,
        frame,
        nextGen,
        true,
        forward,
        depth,
        laCtx
      );
      if (nextLen < 0) {
        frame.steps = nextStep;
        return true;
      }
    }
    swapNfaFrame(frame, hasRepeats);
    currLen = nextLen;
    currGen = nextGen;
  }
  frame.steps = limit;
  return false;
}

function runNfaTable(
  nfa: TemplateNFA,
  input: string,
  len: number,
  forward: boolean,
  depth: number,
  laCtx: (LaState | undefined)[] | null
): Uint8Array {
  const repCount = nfa.repeats.length;
  const hasRepeats = repCount > 0;
  const hasStrings = nfa.strings.length > 0;
  const frame = getNfaFrame(depth, nfa.count, repCount, hasStrings, len);
  const start = nfa.start;
  const table = new Uint8Array(len + 1);
  const initPos = forward ? 0 : len;
  const dir = forward ? 1 : -1;

  frame.matched = false;
  frame.curStep = 0;
  let currGen = ++frame.gen;
  let currLen = addNfaState(
    frame.next,
    0,
    start,
    initPos,
    len,
    input,
    nfa,
    frame,
    currGen,
    false,
    forward,
    depth,
    laCtx
  );
  if (frame.matched) table[initPos] = 1;
  swapNfaFrame(frame, hasRepeats);

  for (let step = 0; step < len; step++) {
    const pos = forward ? step : len - step;
    const c = input.charCodeAt(forward ? pos : pos - 1);
    const nextPos = pos + dir;
    const nextStep = step + 1;
    const nextGen = ++frame.gen;
    frame.matched = false;
    frame.curStep = nextStep;
    let nextLen = stepNfa(
      nfa,
      frame,
      currLen,
      c,
      step,
      nextPos,
      len,
      input,
      currGen,
      nextGen,
      false,
      forward,
      depth,
      laCtx
    );
    if (frame.pendingCount > 0) {
      nextLen = drainStrRing(
        frame.next,
        nextLen,
        nextStep,
        nextPos,
        len,
        input,
        nfa,
        frame,
        nextGen,
        false,
        forward,
        depth,
        laCtx
      );
    }
    nextLen = addNfaState(
      frame.next,
      nextLen,
      start,
      nextPos,
      len,
      input,
      nfa,
      frame,
      nextGen,
      false,
      forward,
      depth,
      laCtx
    );
    if (frame.matched) table[nextPos] = 1;
    swapNfaFrame(frame, hasRepeats);
    currLen = nextLen;
    currGen = nextGen;
  }
  return table;
}

function runTemplateNFA(nfa: TemplateNFA, input: string): boolean {
  const laCtx = nfa.lookaheads.length > 0 ? new Array<LaState | undefined>(nfa.lookaheads.length) : null;
  return runNfaProbe(nfa, input, 0, input.length, nfa.anchoredStart, true, 0, laCtx);
}

export function makeTemplateMatcher(pattern: RegExp, source: string, fast: string): { test(input: string): boolean } {
  if (pattern.flags) return pattern;
  const src = pattern.source;
  if (fast === source && !needsLinearMatcher(src)) return pattern;
  let ast: NfaNode | null | undefined;
  let compiled: TemplateNFA | RegExp | undefined;
  let fallback: RegExp | undefined;
  let boundedBound = -1;
  let boundedNfa: TemplateNFA | undefined;
  const getFallback = (): RegExp => {
    if (!fallback) fallback = fast === source ? pattern : new RegExp(`^${fast}$`);
    return fallback;
  };
  return {
    test(input: string): boolean {
      if (compiled !== undefined) {
        return compiled instanceof RegExp ? compiled.test(input) : runTemplateNFA(compiled, input);
      }
      if (ast === undefined) {
        ast = parseTemplateNFA(src);
        if (!ast) {
          compiled = getFallback();
          return compiled.test(input);
        }
        const nfa = compileNfaNode(ast, [], { used: 0 }, true, true, -1, new Map());
        if (nfa) {
          compiled = nfa;
          ast = undefined;
          return runTemplateNFA(nfa, input);
        }
      }
      // unbounded unroll hit state cap; clamp group repeats to a power-of-2 input bound
      const len = input.length;
      if (boundedNfa && len <= boundedBound) return runTemplateNFA(boundedNfa, input);
      let bound = 64;
      while (bound < len) bound *= 2;
      const nfa = compileNfaNode(ast!, [], { used: 0 }, true, true, bound, new Map());
      if (nfa) {
        boundedBound = bound;
        boundedNfa = nfa;
        return runTemplateNFA(nfa, input);
      }
      return getFallback().test(input);
    },
  };
}
