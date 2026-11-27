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
const NFA_MAX_STATES = 4096;
const NFA_MAX_DEPTH = 128;
const NFA_D = [48, 57];
const NFA_W = [48, 57, 65, 90, 95, 95, 97, 122];
// exact ES2024 25-unit \s set in UTF-16 code units
const NFA_WS = [
  0x0009, 0x000d, 0x0020, 0x0020, 0x00a0, 0x00a0, 0x1680, 0x1680, 0x2000, 0x200a, 0x2028, 0x2029, 0x202f, 0x202f,
  0x205f, 0x205f, 0x3000, 0x3000, 0xfeff, 0xfeff,
];

interface TemplateNFA {
  op: Int8Array;
  arg: Int32Array;
  out1: Int32Array;
  out2: Int32Array;
  classes: Uint16Array[];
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
  | { k: 6; x: NfaNode; lo: number; hi: number };

interface NfaFrag {
  s: number;
  o: number[];
}

let nfaCurr: Int32Array | undefined;
let nfaNext: Int32Array | undefined;
let nfaVis: Int32Array | undefined;
let nfaStack: Int32Array | undefined;
let nfaGen = 0;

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

function parseNfaEscape(
  src: string,
  pos: number,
  inClass: boolean
): { next: number; ch?: number; ranges?: number[]; assert?: number } | null {
  if (pos >= src.length) return null;
  let i = pos;
  const c = src.charCodeAt(i++);
  if (c === 116) return { next: i, ch: 9 };
  if (c === 110) return { next: i, ch: 10 };
  if (c === 118) return { next: i, ch: 11 };
  if (c === 102) return { next: i, ch: 12 };
  if (c === 114) return { next: i, ch: 13 };
  if (c === 48) {
    if (i < src.length && src.charCodeAt(i) >= 48 && src.charCodeAt(i) <= 57) return null;
    return { next: i, ch: 0 };
  }
  if (c >= 49 && c <= 57) return null;
  if (c === 120) {
    const v = readHex(src, i, 2);
    return v < 0 ? null : { next: i + 2, ch: v };
  }
  if (c === 117) {
    const v = readHex(src, i, 4);
    return v < 0 ? null : { next: i + 4, ch: v };
  }
  if (c === 99 || c === 107 || c === 112 || c === 80) return null;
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

function tryParseBraceQuant(src: string, start: number): { lo: number; hi: number; next: number } | null {
  const len = src.length;
  let j = start + 1;
  let lo = 0;
  let hasLo = false;
  while (j < len) {
    const c = src.charCodeAt(j);
    if (c < 48 || c > 57) break;
    lo = lo * 10 + (c - 48);
    if (lo > NFA_MAX_STATES) lo = NFA_MAX_STATES + 1;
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
    if (hi > NFA_MAX_STATES) hi = NFA_MAX_STATES + 1;
    hasHi = true;
    j++;
  }
  if (!hasHi || j >= len || src.charCodeAt(j) !== 125) return null;
  return { lo, hi, next: j + 1 };
}

// route only ReDoS-risky patterns (nested quantifiers, repeated alternations, 2+ variable quantifiers, or unanchored quantifiers) to NFA
function needsLinearMatcher(src: string): boolean {
  const len = src.length;
  const grpQuant: boolean[] = [];
  const grpAlt: boolean[] = [];
  let varQuants = 0;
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
          else if (next === 60 && i + 1 < len && (src.charCodeAt(i + 1) === 61 || src.charCodeAt(i + 1) === 33)) i += 2;
        }
      }
      lastWasGroup = false;
      continue;
    }
    if (c === 124) {
      if (grpAlt.length === 0) topAlt = true;
      else if (!grpAlt[grpAlt.length - 1]) {
        grpAlt[grpAlt.length - 1] = true;
        if (++branches >= 8) return true;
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

function compileTemplateNFA(src: string): TemplateNFA | null {
  const len = src.length;
  let i = 0;
  let depth = 0;

  function parseClassAtom(): { ch?: number; ranges?: number[] } | null {
    const c = src.charCodeAt(i++);
    if (c === 92) {
      const esc = parseNfaEscape(src, i, true);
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
        if (!b || a.ch === undefined || b.ch === undefined || a.ch > b.ch) return null;
        raw.push(a.ch, b.ch);
      } else if (a.ch !== undefined) {
        raw.push(a.ch, a.ch);
      } else {
        const rs = a.ranges!;
        for (let k = 0; k < rs.length; k++) raw.push(rs[k]!);
      }
    }
    if (i >= len || src.charCodeAt(i) !== 93) return null;
    i++;
    return { k: 2, r: normalizeRanges(raw, neg) };
  }

  function parseAtom(): NfaNode | null {
    const c = src.charCodeAt(i);
    if (c === 94) {
      i++;
      return { k: 3, o: NFA_START };
    }
    if (c === 36) {
      i++;
      return { k: 3, o: NFA_END };
    }
    if (c === 46) {
      i++;
      return { k: 1 };
    }
    if (c === 91) {
      i++;
      return parseClass();
    }
    if (c === 40) {
      if (++depth > NFA_MAX_DEPTH) return null;
      i++;
      if (i < len && src.charCodeAt(i) === 63) {
        if (i + 1 >= len || src.charCodeAt(i + 1) !== 58) return null;
        i += 2;
      }
      const inner = parseAlt();
      if (!inner || i >= len || src.charCodeAt(i) !== 41) return null;
      i++;
      depth--;
      return inner;
    }
    if (c === 92) {
      const esc = parseNfaEscape(src, i + 1, false);
      if (!esc) return null;
      i = esc.next;
      if (esc.assert !== undefined) return { k: 3, o: esc.assert };
      if (esc.ch !== undefined) return { k: 0, c: esc.ch };
      return { k: 2, r: new Uint16Array(esc.ranges!) };
    }
    if (c === 42 || c === 43 || c === 63) return null;
    if (c === 123 && tryParseBraceQuant(src, i) !== null) return null;
    i++;
    return { k: 0, c };
  }

  function parseSeq(): NfaNode | null {
    const items: NfaNode[] = [];
    while (i < len) {
      const c = src.charCodeAt(i);
      if (c === 124 || c === 41) break;
      let atom = parseAtom();
      if (!atom) return null;
      if (i < len) {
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
        if (lo >= 0) {
          if (atom.k === 3 || (hi >= 0 && lo > hi)) return null;
          if (i < len && src.charCodeAt(i) === 63) i++;
          atom = { k: 6, x: atom, lo, hi };
        }
      }
      items.push(atom);
    }
    return items.length === 1 ? items[0]! : { k: 4, a: items };
  }

  function parseAlt(): NfaNode | null {
    const first = parseSeq();
    if (!first) return null;
    if (i >= len || src.charCodeAt(i) !== 124) return first;
    const branches: NfaNode[] = [first];
    while (i < len && src.charCodeAt(i) === 124) {
      i++;
      const next = parseSeq();
      if (!next) return null;
      branches.push(next);
    }
    return { k: 5, b: branches };
  }

  const root = parseAlt();
  if (!root || i !== len) return null;

  const op: number[] = [];
  const arg: number[] = [];
  const out1: number[] = [];
  const out2: number[] = [];
  const classes: Uint16Array[] = [];

  function add(o: number, a = 0, o1 = -1, o2 = -1): number {
    if (op.length >= NFA_MAX_STATES) return -1;
    const id = op.length;
    op.push(o);
    arg.push(a);
    out1.push(o1);
    out2.push(o2);
    return id;
  }

  function patch(outs: number[], target: number): void {
    for (let k = 0; k < outs.length; k++) {
      const p = outs[k]!;
      if (p & 1) out2[p >> 1] = target;
      else out1[p >> 1] = target;
    }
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
      else {
        let ci = classes.indexOf(r);
        if (ci < 0) {
          ci = classes.length;
          classes.push(r);
        }
        s = add(NFA_CLASS, ci);
      }
      return s < 0 ? null : { s, o: [s << 1] };
    }
    if (node.k === 3) {
      const s = add(node.o);
      return s < 0 ? null : { s, o: [s << 1] };
    }
    if (node.k === 4) {
      if (node.a.length === 0) {
        const s = add(NFA_SPLIT);
        return s < 0 ? null : { s, o: [s << 1] };
      }
      let acc = emit(node.a[0]!);
      if (!acc) return null;
      for (let k = 1; k < node.a.length; k++) {
        const f = emit(node.a[k]!);
        if (!f) return null;
        patch(acc.o, f.s);
        acc = { s: acc.s, o: f.o };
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
    const { x, lo, hi } = node;
    if (lo > NFA_MAX_STATES || (hi >= 0 && hi > NFA_MAX_STATES)) return null;
    if (lo === 0 && hi === 0) {
      const s = add(NFA_SPLIT);
      return s < 0 ? null : { s, o: [s << 1] };
    }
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
    start: body.s,
    count: op.length,
    anchoredStart: isNfaAnchoredStart(root),
  };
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

function addNfaState(
  dst: Int32Array,
  dstLen: number,
  initial: number,
  pos: number,
  len: number,
  input: string,
  op: Int8Array,
  out1: Int32Array,
  out2: Int32Array,
  vis: Int32Array,
  stack: Int32Array,
  gen: number
): number {
  if (initial < 0 || vis[initial] === gen) return dstLen;
  vis[initial] = gen;
  let sp = 0;
  stack[sp++] = initial;
  let n = dstLen;
  while (sp > 0) {
    const s = stack[--sp]!;
    const o = op[s]!;
    if (o === NFA_MATCH) return -1;
    if (o === NFA_SPLIT) {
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
    } else if (o === NFA_START) {
      if (pos === 0) {
        const a = out1[s]!;
        if (a >= 0 && vis[a] !== gen) {
          vis[a] = gen;
          stack[sp++] = a;
        }
      }
    } else if (o === NFA_END) {
      if (pos === len) {
        const a = out1[s]!;
        if (a >= 0 && vis[a] !== gen) {
          vis[a] = gen;
          stack[sp++] = a;
        }
      }
    } else if (o === NFA_WORD || o === NFA_NOT_WORD) {
      if (isWordBoundary(input, pos, len) === (o === NFA_WORD)) {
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

function nextNfaGen(vis: Int32Array): number {
  if (++nfaGen >= 0x7fffffff) {
    vis.fill(0);
    nfaGen = 1;
  }
  return nfaGen;
}

function runTemplateNFA(nfa: TemplateNFA, input: string): boolean {
  const count = nfa.count;
  if (!nfaCurr || nfaCurr.length < count) {
    const cap = Math.max(count, 64);
    nfaCurr = new Int32Array(cap);
    nfaNext = new Int32Array(cap);
    nfaVis = new Int32Array(cap);
    nfaStack = new Int32Array(cap);
    nfaGen = 0;
  }
  let curr = nfaCurr;
  let next = nfaNext!;
  const vis = nfaVis!;
  const stack = nfaStack!;
  const { op, arg, out1, out2, classes, start, anchoredStart } = nfa;
  const len = input.length;

  let gen = nextNfaGen(vis);
  let currLen = addNfaState(curr, 0, start, 0, len, input, op, out1, out2, vis, stack, gen);
  if (currLen < 0) return true;

  for (let pos = 0; pos < len; pos++) {
    if (currLen === 0 && anchoredStart) return false;
    const c = input.charCodeAt(pos);
    gen = nextNfaGen(vis);
    let nextLen = 0;
    for (let j = 0; j < currLen; j++) {
      const s = curr[j]!;
      const o = op[s]!;
      let ok: boolean;
      if (o === NFA_CHAR) ok = c === arg[s]!;
      else if (o === NFA_ALL) ok = true;
      else if (o === NFA_ANY) ok = c !== 10 && c !== 13 && c !== 0x2028 && c !== 0x2029;
      else ok = matchNfaClass(classes[arg[s]!]!, c);
      if (ok) {
        nextLen = addNfaState(next, nextLen, out1[s]!, pos + 1, len, input, op, out1, out2, vis, stack, gen);
        if (nextLen < 0) return true;
      }
    }
    if (!anchoredStart) {
      nextLen = addNfaState(next, nextLen, start, pos + 1, len, input, op, out1, out2, vis, stack, gen);
      if (nextLen < 0) return true;
    }
    const tmp = curr;
    curr = next;
    next = tmp;
    currLen = nextLen;
  }
  return false;
}

export function makeTemplateMatcher(pattern: RegExp, source: string, fast: string): { test(input: string): boolean } {
  const src = pattern.source;
  if (fast === source && !needsLinearMatcher(src)) return pattern;
  let compiled: TemplateNFA | RegExp | undefined;
  return {
    test(input: string): boolean {
      if (compiled === undefined) {
        compiled = compileTemplateNFA(src) ?? (fast === source ? pattern : new RegExp(`^${fast}$`));
      }
      return compiled instanceof RegExp ? compiled.test(input) : runTemplateNFA(compiled, input);
    },
  };
}
