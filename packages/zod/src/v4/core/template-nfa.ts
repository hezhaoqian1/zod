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
const NFA_REPEAT_GROUP = 18;
const NFA_STR_MAX = 64;
const NFA_MAX_STATES = 65536;
const NFA_MAX_DEPTH = 512;
const NFA_MAX_LA_DEPTH = 64;
const NFA_GROUP_UNROLL_MAX = 16;
const NFA_GROUP_WORDS_CAP = 4_000_000;
const NFA_GRP_OVERFLOW = {};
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

interface NfaGroupRepeat {
  sub: TemplateNFA;
  lo: number;
  hi: number;
  minLen: number;
  lit?: Uint16Array | undefined;
}

interface NfaLookahead {
  id: number;
  ast: NfaNode;
  behind: boolean;
  maxLen: number;
  laDepth: number;
  laIds: Map<NfaNode, number>;
  fwd: TemplateNFA | null | undefined;
  rev: TemplateNFA | null | undefined;
}

interface TemplateNFA {
  op: Int8Array;
  arg: Int32Array;
  out1: Int32Array;
  out2: Int32Array;
  classes: Uint16Array[];
  strings: string[];
  repeats: NfaRepeat[];
  groupRepeats: NfaGroupRepeat[];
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

interface GrpState {
  sub: TemplateNFA;
  effLo: number;
  effHi: number;
  unbounded: boolean;
  dead: boolean;
  words: number;
  lit: Uint16Array | undefined;
  litHeads: Int32Array | undefined;
  litTails: Int32Array | undefined;
  litBufs: (Int32Array | undefined)[] | undefined;
  litQueued: number;
  litEnterStep: number;
  currBits: (Uint32Array | undefined)[] | undefined;
  nextBits: (Uint32Array | undefined)[] | undefined;
  currActive: Int32Array | undefined;
  nextActive: Int32Array | undefined;
  currMinW: Int32Array | undefined;
  nextMinW: Int32Array | undefined;
  currMaxW: Int32Array | undefined;
  nextMaxW: Int32Array | undefined;
  currActiveLen: number;
  nextActiveLen: number;
  inNext: Int32Array | undefined;
  inNextGen: number;
  vis: Int32Array | undefined;
  visGen: number;
  stack: Int32Array | undefined;
  epsList: Int32Array | undefined;
  tmpBits: Uint32Array | undefined;
  matchBits: Uint32Array | undefined;
  pushedGen: number;
}

interface GrpBag {
  list: GrpState[];
  dirtyLit: GrpState[];
  bitGrps: GrpState[];
}

interface LaState {
  steps: number;
  lastPos: number;
  lastRes: boolean;
  map: Map<number, boolean> | undefined;
  table: Uint8Array | undefined;
}

const nfaFrames: NfaFrame[] = [];
let grpWords = 0;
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
  hasNamed: boolean,
  relaxBackrefs = false
): { next: number; ch?: number; ranges?: number[]; assert?: number; backref?: true } | null {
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
      if (dec <= captures) return relaxBackrefs ? { next: j, backref: true } : null;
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
  if (c === 107) {
    if (inClass || !hasNamed) return { next: i, ch: 107 };
    if (!relaxBackrefs || i >= src.length || src.charCodeAt(i) !== 60) return null;
    const end = skipNamedCapture(src, i);
    return end < 0 ? null : { next: end, backref: true };
  }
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

// route only ReDoS-risky patterns (nested quantifiers, lookarounds, 2+ alternation groups, repeated alternations, 2+ variable quantifiers, or unanchored multi-branch alternations) to NFA
function needsLinearMatcher(src: string): boolean {
  const len = src.length;
  const grpQuant: boolean[] = [];
  const grpAlt: boolean[] = [];
  const grpLen: number[] = [0];
  const grpMax: number[] = [0];
  let varQuants = 0;
  let altGroups = 0;
  let branches = 0;
  let altBranches = 0;
  let topAlt = false;
  let hasLargeFixed = false;
  let lastWasGroup = false;
  let lastGrpQuant = false;
  let lastGrpAlt = false;
  let lastAtomLen = 0;
  let i = 0;

  while (i < len) {
    const c = src.charCodeAt(i);
    if (c === 92) {
      const n = i + 1 < len ? src.charCodeAt(i + 1) : 0;
      if ((n >= 49 && n <= 57) || (n === 107 && i + 2 < len && src.charCodeAt(i + 2) === 60)) return true;
      i += 2;
      const d = grpLen.length - 1;
      if (++grpLen[d]! > 64) hasLargeFixed = true;
      lastAtomLen = 1;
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
      const d = grpLen.length - 1;
      if (++grpLen[d]! > 64) hasLargeFixed = true;
      lastAtomLen = 1;
      lastWasGroup = false;
      continue;
    }
    if (c === 40) {
      grpQuant.push(false);
      grpAlt.push(false);
      grpLen.push(0);
      grpMax.push(0);
      i++;
      if (i < len && src.charCodeAt(i) === 63) {
        i++;
        if (i < len) {
          const next = src.charCodeAt(i);
          if (next === 61 || next === 33) return true;
          if (next === 58) i++;
          else if (next === 60) {
            if (i + 1 < len && (src.charCodeAt(i + 1) === 61 || src.charCodeAt(i + 1) === 33)) return true;
            const after = skipNamedCapture(src, i);
            if (after >= 0) i = after;
          } else {
            const mod = parseModifierGroup(src, i);
            if (mod) i = mod.next;
          }
        }
      }
      lastAtomLen = 0;
      lastWasGroup = false;
      continue;
    }
    if (c === 124) {
      altBranches++;
      if (grpAlt.length === 0) topAlt = true;
      else if (!grpAlt[grpAlt.length - 1]) {
        grpAlt[grpAlt.length - 1] = true;
        if (++altGroups >= 2 || ++branches >= 8) return true;
      }
      const d = grpLen.length - 1;
      if (grpLen[d]! > grpMax[d]!) grpMax[d] = grpLen[d]!;
      grpLen[d] = 0;
      lastAtomLen = 0;
      i++;
      lastWasGroup = false;
      continue;
    }
    if (c === 41) {
      lastGrpQuant = grpQuant.pop() ?? false;
      lastGrpAlt = grpAlt.pop() ?? false;
      if (lastGrpQuant && grpQuant.length > 0) grpQuant[grpQuant.length - 1] = true;
      if (lastGrpAlt && grpAlt.length > 0) grpAlt[grpAlt.length - 1] = true;
      const cur = grpLen.length > 1 ? grpLen.pop()! : 0;
      const mx = grpMax.length > 1 ? grpMax.pop()! : 0;
      const mLen = cur > mx ? cur : mx;
      const d = grpLen.length - 1;
      grpLen[d] = Math.min(65, grpLen[d]! + mLen);
      if (grpLen[d]! > 64) hasLargeFixed = true;
      lastAtomLen = mLen;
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
      } else if (lo > 16) {
        hasLargeFixed = true;
      } else if (lastAtomLen > 0) {
        const d = grpLen.length - 1;
        if (lo === 0) grpLen[d] = Math.max(0, grpLen[d]! - lastAtomLen);
        else if (lo > 1) {
          grpLen[d] = Math.min(65, grpLen[d]! + lastAtomLen * (lo - 1));
          if (grpLen[d]! > 64) hasLargeFixed = true;
        }
      }
      lastAtomLen = 0;
      lastWasGroup = false;
      continue;
    }
    if (c !== 94 && c !== 36) {
      const d = grpLen.length - 1;
      if (++grpLen[d]! > 64) hasLargeFixed = true;
      lastAtomLen = 1;
    } else {
      lastAtomLen = 0;
    }
    i++;
    lastWasGroup = false;
  }
  return (topAlt || altBranches >= 8 || hasLargeFixed) && varQuants >= 1;
}

const DOT_RANGES = /*@__PURE__*/ new Uint16Array([0, 9, 11, 12, 14, 0x2027, 0x202a, 0xffff]);
const EMPTY_RANGES = /*@__PURE__*/ new Uint16Array(0);

function rangesDisjoint(a: Uint16Array, b: Uint16Array): boolean {
  let i = 0;
  let j = 0;
  const al = a.length;
  const bl = b.length;
  while (i < al && j < bl) {
    if (a[i + 1]! < b[j]!) i += 2;
    else if (b[j + 1]! < a[i]!) j += 2;
    else return false;
  }
  return true;
}

function rangesUnion(a: Uint16Array, b: Uint16Array): Uint16Array {
  if (a.length === 0) return b;
  if (b.length === 0) return a;
  const raw: number[] = [];
  let i = 0;
  let j = 0;
  const al = a.length;
  const bl = b.length;
  while (i < al || j < bl) {
    let lo: number;
    let hi: number;
    if (j >= bl || (i < al && a[i]! <= b[j]!)) {
      lo = a[i]!;
      hi = a[i + 1]!;
      i += 2;
    } else {
      lo = b[j]!;
      hi = b[j + 1]!;
      j += 2;
    }
    const n = raw.length;
    if (n > 0 && lo <= raw[n - 1]! + 1) {
      if (hi > raw[n - 1]!) raw[n - 1] = hi;
    } else {
      raw.push(lo, hi);
    }
  }
  return new Uint16Array(raw);
}

// verify right-to-left LL(1) disjointness so every choice and variable atom quantifier has at most one character transition (provable linear steps in V8 RegExp)
function checkLl1(
  node: NfaNode,
  follow: Uint16Array,
  depth: number,
  budget: { n: number }
): { first: Uint16Array; nullable: boolean } | null {
  if (depth > 32 || ++budget.n > 256) return null;
  if (node.k === 0) return { first: new Uint16Array([node.c, node.c]), nullable: false };
  if (node.k === 1) return { first: DOT_RANGES, nullable: false };
  if (node.k === 2) return node.r.length > 0 ? { first: node.r, nullable: false } : null;
  if (node.k === 3 || node.k === 7) return null;
  if (node.k === 4) {
    const arr = node.a;
    let tailFirst = EMPTY_RANGES;
    let tailNullable = true;
    for (let i = arr.length - 1; i >= 0; i--) {
      const effFollow = tailNullable ? rangesUnion(tailFirst, follow) : tailFirst;
      const res = checkLl1(arr[i]!, effFollow, depth + 1, budget);
      if (!res) return null;
      tailFirst = res.nullable ? rangesUnion(res.first, tailFirst) : res.first;
      tailNullable = res.nullable && tailNullable;
    }
    return { first: tailFirst, nullable: tailNullable };
  }
  if (node.k === 5) {
    const branches = node.b;
    if (branches.length === 0) return null;
    let altFirst = EMPTY_RANGES;
    let altNullable = false;
    for (let i = 0; i < branches.length; i++) {
      const res = checkLl1(branches[i]!, follow, depth + 1, budget);
      if (!res) return null;
      if (res.nullable) {
        if (altNullable) return null;
        altNullable = true;
      }
      if (!rangesDisjoint(altFirst, res.first)) return null;
      altFirst = rangesUnion(altFirst, res.first);
    }
    if (altNullable && !rangesDisjoint(altFirst, follow)) return null;
    return { first: altFirst, nullable: altNullable };
  }
  const { x, lo, hi } = node;
  if (hi !== -1 && lo > hi) return null;
  if (lo === 0 && hi === 0) return { first: EMPTY_RANGES, nullable: true };
  if (lo === 0 && hi === 1) {
    const res = checkLl1(x, follow, depth + 1, budget);
    if (!res || res.nullable || !rangesDisjoint(res.first, follow)) return null;
    return { first: res.first, nullable: true };
  }
  if (lo === hi) {
    if (lo === 1) return checkLl1(x, follow, depth + 1, budget);
    return x.k <= 2 ? checkLl1(x, follow, depth + 1, budget) : null;
  }
  // variable quantifier: allow only single character/class/dot atoms whose alphabet is strictly disjoint from follow
  if (x.k > 2) return null;
  const atom = checkLl1(x, EMPTY_RANGES, depth + 1, budget);
  if (!atom || !rangesDisjoint(atom.first, follow)) return null;
  return { first: atom.first, nullable: lo === 0 };
}

function isLl1Safe(ast: NfaNode): boolean {
  if (ast.k !== 4) return false;
  const arr = ast.a;
  if (arr.length < 2) return false;
  const first = arr[0]!;
  const last = arr[arr.length - 1]!;
  if (first.k !== 3 || first.o !== NFA_START || last.k !== 3 || last.o !== NFA_END) return false;
  let tailFirst = EMPTY_RANGES;
  const budget = { n: 0 };
  for (let i = arr.length - 2; i >= 1; i--) {
    const res = checkLl1(arr[i]!, tailFirst, 0, budget);
    if (!res) return false;
    tailFirst = res.nullable ? rangesUnion(res.first, tailFirst) : res.first;
  }
  return true;
}

function isNfaAnchoredStart(node: NfaNode, depth = 0): boolean {
  if (depth > NFA_MAX_DEPTH) return false;
  if (node.k === 3) return node.o === NFA_START;
  if (node.k === 4) return node.a.length > 0 && isNfaAnchoredStart(node.a[0]!, depth + 1);
  if (node.k === 5) return node.b.length > 0 && node.b.every((b) => isNfaAnchoredStart(b, depth + 1));
  return false;
}

// inner lookaheads stay forward-facing because they are zero-width assertions at the same position
function reverseNfaNode(node: NfaNode, depth = 0): NfaNode | null {
  if (node.k <= 3 || node.k === 7) return node;
  if (depth > NFA_MAX_DEPTH) return null;
  if (node.k === 4) {
    const out: NfaNode[] = new Array(node.a.length);
    for (let i = 0; i < node.a.length; i++) {
      const r = reverseNfaNode(node.a[node.a.length - 1 - i]!, depth + 1);
      if (!r) return null;
      out[i] = r;
    }
    return { k: 4, a: out };
  }
  if (node.k === 5) {
    const out: NfaNode[] = new Array(node.b.length);
    for (let i = 0; i < node.b.length; i++) {
      const r = reverseNfaNode(node.b[i]!, depth + 1);
      if (!r) return null;
      out[i] = r;
    }
    return { k: 5, b: out };
  }
  if (node.k === 6) {
    const r = reverseNfaNode(node.x, depth + 1);
    return r ? { k: 6, x: r, lo: node.lo, hi: node.hi } : null;
  }
  return node;
}

// returns the fixed forward-order UTF-16 code units of a char or pure char-seq AST node, or null
function extractNodeLiteral(node: NfaNode, forward = true): Uint16Array | null {
  if (node.k === 0) return new Uint16Array([node.c]);
  if (node.k !== 4) return null;
  const a = node.a;
  const alen = a.length;
  if (alen === 0 || alen > 256) return null;
  const codes = new Uint16Array(alen);
  for (let k = 0; k < alen; k++) {
    const e = a[forward ? k : alen - 1 - k]!;
    if (e.k !== 0) return null;
    codes[k] = e.c;
  }
  return codes;
}

function minNodeLen(node: NfaNode, depth = 0): number {
  if (depth > NFA_MAX_DEPTH) return 0;
  if (node.k === 0 || node.k === 1) return 1;
  if (node.k === 2) return node.r.length === 0 ? Number.POSITIVE_INFINITY : 1;
  if (node.k === 3 || node.k === 7) return 0;
  if (node.k === 4) {
    let sum = 0;
    for (let k = 0; k < node.a.length; k++) {
      sum += minNodeLen(node.a[k]!, depth + 1);
      if (sum === Number.POSITIVE_INFINITY) return Number.POSITIVE_INFINITY;
    }
    return sum;
  }
  if (node.k === 5) {
    let best = Number.POSITIVE_INFINITY;
    for (let k = 0; k < node.b.length; k++) {
      const m = minNodeLen(node.b[k]!, depth + 1);
      if (m < best) best = m;
      if (best === 0) return 0;
    }
    return best;
  }
  return node.lo === 0 ? 0 : node.lo * minNodeLen(node.x, depth + 1);
}

function compileNfaNode(
  root: NfaNode,
  lookaheads: NfaLookahead[],
  budget: { used: number },
  checkAnchor: boolean,
  forward: boolean,
  maxLen: number,
  laIds: Map<NfaNode, number>,
  laDepth = 0,
  inGroup = false
): TemplateNFA | null {
  const op: number[] = [];
  const arg: number[] = [];
  const out1: number[] = [];
  const out2: number[] = [];
  const classes: Uint16Array[] = [];
  const strings: string[] = [];
  const repeats: NfaRepeat[] = [];
  const groupRepeats: NfaGroupRepeat[] = [];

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

  function emit(node: NfaNode, depth = 0): NfaFrag | null {
    if (depth > NFA_MAX_DEPTH) return null;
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
        if (laDepth >= NFA_MAX_LA_DEPTH) return null;
        if (node.behind) {
          const revAst = reverseNfaNode(node.sub);
          if (!revAst) return null;
          const rev = compileNfaNode(revAst, lookaheads, budget, false, false, maxLen, laIds, laDepth + 1, false);
          if (!rev) return null;
          id = lookaheads.length;
          laIds.set(node, id);
          lookaheads.push({
            id,
            ast: node.sub,
            behind: true,
            maxLen,
            laDepth: laDepth + 1,
            laIds,
            fwd: undefined,
            rev,
          });
        } else {
          const fwd = compileNfaNode(node.sub, lookaheads, budget, false, true, maxLen, laIds, laDepth + 1, false);
          if (!fwd) return null;
          id = lookaheads.length;
          laIds.set(node, id);
          lookaheads.push({
            id,
            ast: node.sub,
            behind: false,
            maxLen,
            laDepth: laDepth + 1,
            laIds,
            fwd,
            rev: undefined,
          });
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
        if (!inGroup && arr[k]!.k === 0 && k + 1 < alen && arr[k + 1]!.k === 0) {
          let end = k + 2;
          const limit = Math.min(alen, k + NFA_STR_MAX);
          while (end < limit && arr[end]!.k === 0) end++;
          f = emitStrChunk(arr, k, end);
          k = end;
        } else {
          f = emit(arr[k]!, depth + 1);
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
      let acc = emit(node.b[0]!, depth + 1);
      if (!acc) return null;
      for (let k = 1; k < node.b.length; k++) {
        const f = emit(node.b[k]!, depth + 1);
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
    if (lo === 1 && hi === 1) return emit(x, depth + 1);
    // clamp repeats to maxLen before fast paths and single-atom bounds when compiling an input-bounded NFA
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
        if (hi >= maxK) hi = -1;
      } else {
        // any match with > maxLen iterations on a length-<=maxLen input includes a repeatable empty iteration
        const cap = maxLen + 1;
        if (lo > cap) lo = cap;
        if (hi >= cap) hi = -1;
      }
    }
    if (lo === 0 && hi === 1) {
      const f = emit(x, depth + 1);
      if (!f) return null;
      const sp = add(NFA_SPLIT, 0, f.s, -1);
      if (sp < 0) return null;
      f.o.push((sp << 1) | 1);
      return { s: sp, o: f.o };
    }
    if (lo === 0 && hi === -1) {
      const f = emit(x, depth + 1);
      if (!f) return null;
      const sp = add(NFA_SPLIT, 0, f.s, -1);
      if (sp < 0) return null;
      patch(f.o, sp);
      return { s: sp, o: [(sp << 1) | 1] };
    }
    if (lo === 1 && hi === -1) {
      const f = emit(x, depth + 1);
      if (!f) return null;
      const sp = add(NFA_SPLIT, 0, f.s, -1);
      if (sp < 0) return null;
      patch(f.o, sp);
      return { s: f.s, o: [(sp << 1) | 1] };
    }
    // represent single-unit {lo,hi}/{lo,} in one state with interval tracking
    if (!inGroup && (x.k === 0 || x.k === 1 || x.k === 2)) {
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
    // represent large bounded group repeats in one bitset-counted state instead of unrolling; reject oversized sub-NFAs so evalAstMatrix handles deep nesting without O(|sub|^2) epsSub blowup
    if (!inGroup && (lo > NFA_GROUP_UNROLL_MAX || (hi >= 0 && hi > NFA_GROUP_UNROLL_MAX))) {
      if (lo > Number.MAX_SAFE_INTEGER || hi > Number.MAX_SAFE_INTEGER) return null;
      const subBudget = { used: budget.used };
      const sub = compileNfaNode(x, lookaheads, subBudget, false, forward, maxLen, laIds, laDepth, true);
      if (sub && sub.count <= 256) {
        budget.used = subBudget.used;
        const gIdx = groupRepeats.length;
        const lit = extractNodeLiteral(x, forward);
        groupRepeats.push(
          lit !== null ? { sub, lo, hi, minLen: lit.length, lit } : { sub, lo, hi, minLen: minNodeLen(x) }
        );
        const s = add(NFA_REPEAT_GROUP, gIdx);
        return s < 0 ? null : { s, o: [s << 1] };
      }
      return null;
    }
    const minCopy = x.k === 4 && inGroup && x.a.length > 0 ? x.a.length : 1;
    const minNeed = hi >= 0 ? lo * minCopy + (hi - lo) * (minCopy + 1) : lo * minCopy;
    if (lo > NFA_MAX_STATES || (hi >= 0 && hi > NFA_MAX_STATES) || budget.used + minNeed > NFA_MAX_STATES) return null;
    let start = -1;
    let prev: number[] | null = null;
    const req = hi === -1 ? lo - 1 : lo;
    for (let k = 0; k < req; k++) {
      const f = emit(x, depth + 1);
      if (!f) return null;
      if (prev) patch(prev, f.s);
      else start = f.s;
      prev = f.o;
    }
    if (hi === -1) {
      const f = emit(x, depth + 1);
      if (!f) return null;
      const sp = add(NFA_SPLIT, 0, f.s, -1);
      if (sp < 0) return null;
      patch(f.o, sp);
      if (lo === 0) return { s: sp, o: [(sp << 1) | 1] };
      if (prev) patch(prev, f.s);
      else start = f.s;
      return { s: start, o: [(sp << 1) | 1] };
    }
    const exits: number[] = [];
    // shared-exit chain keeps active states O(1) for bounded {m,n} repeats
    for (let k = lo; k < hi; k++) {
      const f = emit(x, depth + 1);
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

  const body = emit(root, 0);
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
    groupRepeats,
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

function factorAltSlices(items: NfaNode[][], off: number, depth: number, meta?: { rewritten: boolean }): NfaNode {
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
  if (meta && prefix.length > 0) meta.rewritten = true;
  const groups = new Map<number, NfaNode[][]>();
  const out: NfaNode[] = [];
  let hasEmpty = false;
  for (const seq of items) {
    const h = seq[off];
    if (!h) {
      if (!hasEmpty) {
        hasEmpty = true;
        out.push({ k: 4, a: [] });
      } else if (meta) {
        meta.rewritten = true;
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
      if (meta) meta.rewritten = true;
      const sub = factorAltSlices(g, off + 1, depth + 1, meta);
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

function factorAlt(branches: NfaNode[], meta?: { rewritten: boolean }): NfaNode {
  const flat: NfaNode[][] = [];
  for (const b of branches) {
    if (b.k === 5) {
      if (meta) meta.rewritten = true;
      for (const sb of b.b) flat.push(sb.k === 4 ? sb.a : [sb]);
    } else flat.push(b.k === 4 ? b.a : [b]);
  }
  return factorAltSlices(flat, 0, 0, meta);
}

function parseTemplateNFA(src: string, relaxBackrefs = false, meta?: { rewritten: boolean }): NfaNode | null {
  const len = src.length;
  const { captures, hasNamed } = scanCaptureInfo(src);
  let i = 0;
  let flags = 0;
  let negDepth = 0;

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

  function applyQuantifier(atom: NfaNode, fromGroup = false): NfaNode | null {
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
    if (hi >= 0 && lo > hi) return null;
    if (i < len && src.charCodeAt(i) === 63) i++;
    if (lo === 0 && hi === 0 && meta) meta.rewritten = true;
    if (atom.k === 3) {
      if (!fromGroup) return null;
      if (meta) meta.rewritten = true;
      // grouped zero-width assertion: 0 min always matches empty; >= 1 is idempotent
      return lo === 0 ? { k: 4, a: [] } : atom;
    }
    if (atom.k === 7) {
      if (atom.behind && !fromGroup) return null;
      if (meta) meta.rewritten = true;
      // side-effect-free lookaround: 0 min always matches empty; >= 1 is idempotent
      return lo === 0 ? { k: 4, a: [] } : atom;
    }
    if (atom.k === 6) {
      if (meta) meta.rewritten = true;
      const a = atom.lo;
      const b = atom.hi;
      if ((a === 0 && b === 0) || (lo === 0 && hi === 0)) return { k: 4, a: [] };
      // collapse nested repeats whenever the sumset of iteration counts forms one gap-free interval
      if (a === 0 || a === 1 || (a === b && lo === hi) || (lo >= 1 && (b === -1 || lo * (b - a) + 1 >= a))) {
        const newLo = a * lo;
        const newHi = b === -1 || hi === -1 ? -1 : b * hi;
        if (newLo <= Number.MAX_SAFE_INTEGER && newHi <= Number.MAX_SAFE_INTEGER) {
          return { k: 6, x: atom.x, lo: newLo, hi: newHi };
        }
      }
    }
    return { k: 6, x: atom, lo, hi };
  }

  function hasQuantAt(pos: number): boolean {
    if (pos >= len) return false;
    const q = src.charCodeAt(pos);
    return q === 42 || q === 43 || q === 63 || (q === 123 && tryParseBraceQuant(src, pos) !== null);
  }

  function sameSingleAtom(a: NfaNode, b: NfaNode): boolean {
    if (a.k !== b.k) return false;
    if (a.k === 0) return a.c === (b as { k: 0; c: number }).c;
    if (a.k === 1) return true;
    if (a.k === 2) {
      const ar = a.r;
      const br = (b as { k: 2; r: Uint16Array }).r;
      if (ar.length !== br.length) return false;
      for (let j = 0; j < ar.length; j++) if (ar[j] !== br[j]) return false;
      return true;
    }
    return false;
  }

  function popSeq(items: NfaNode[], start: number): NfaNode {
    const count = items.length - start;
    if (count === 0) return { k: 4, a: [] };
    if (count === 1) return items.pop()!;
    const out: NfaNode[] = [];
    for (let j = start; j < items.length; j++) {
      const node = items[j]!;
      if (node.k === 6 && out.length > 0) {
        const prev = out[out.length - 1]!;
        if (prev.k === 6 && sameSingleAtom(prev.x, node.x)) {
          const newLo = prev.lo + node.lo;
          const newHi = prev.hi === -1 || node.hi === -1 ? -1 : prev.hi + node.hi;
          if (newLo <= Number.MAX_SAFE_INTEGER && newHi <= Number.MAX_SAFE_INTEGER) {
            if (meta) meta.rewritten = true;
            out[out.length - 1] = { k: 6, x: prev.x, lo: newLo, hi: newHi };
            continue;
          }
        }
      }
      out.push(node);
    }
    items.length = start;
    return out.length === 1 ? out[0]! : { k: 4, a: out };
  }

  // single flat items array + itemStart avoids O(D^2) copying on deeply nested unquantified groups
  const items: NfaNode[] = [];
  const stack: { branches: NfaNode[] | null; itemStart: number; savedFlags: number; laMode: number }[] = [
    { branches: null, itemStart: 0, savedFlags: 0, laMode: 0 },
  ];

  while (i < len) {
    const cur = stack[stack.length - 1]!;
    const c = src.charCodeAt(i);
    if (c === 124) {
      if (!cur.branches) cur.branches = [];
      cur.branches.push(popSeq(items, cur.itemStart));
      i++;
      continue;
    }
    if (c === 41) {
      if (stack.length === 1) return null;
      i++;
      stack.pop();
      flags = cur.savedFlags;
      if (cur.laMode < 0) negDepth--;
      if (cur.laMode === 0 && !cur.branches && !hasQuantAt(i)) continue;
      const lastSeq = popSeq(items, cur.itemStart);
      let inner: NfaNode;
      if (!cur.branches) {
        inner = lastSeq;
      } else {
        cur.branches.push(lastSeq);
        inner = factorAlt(cur.branches, meta);
      }
      const grouped: NfaNode =
        cur.laMode === 0
          ? inner
          : { k: 7, sub: inner, neg: cur.laMode < 0, behind: cur.laMode === 2 || cur.laMode === -2 };
      const quant = applyQuantifier(grouped, cur.laMode === 0);
      if (!quant) return null;
      // collapse direct lookaround-of-lookaround at the same zero-width position
      const node: NfaNode =
        quant.k === 7 && quant.sub.k === 7
          ? { k: 7, sub: quant.sub.sub, neg: quant.neg !== quant.sub.neg, behind: quant.sub.behind }
          : quant;
      if (node.k !== 4 || node.a.length > 0) items.push(node);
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
          if (meta) meta.rewritten = true;
          flags = (flags | mod.add) & ~mod.rem;
          i = mod.next;
        }
      }
      if (laMode < 0) negDepth++;
      stack.push({ branches: null, itemStart: items.length, savedFlags, laMode });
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
      const esc = parseNfaEscape(src, i + 1, false, captures, hasNamed, relaxBackrefs);
      if (!esc) return null;
      i = esc.next;
      if (esc.backref) {
        // over-approximating inside a negative lookaround would under-approximate the negation
        if (negDepth > 0) return null;
        atom = { k: 6, x: { k: 2, r: new Uint16Array([0, 0xffff]) }, lo: 0, hi: -1 };
      } else if (esc.assert !== undefined) atom = { k: 3, o: esc.assert };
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
    if (node.k !== 4 || node.a.length > 0) items.push(node);
  }

  if (stack.length !== 1) return null;
  const top = stack[0]!;
  const lastSeq = popSeq(items, 0);
  if (!top.branches) return lastSeq;
  top.branches.push(lastSeq);
  return factorAlt(top.branches, meta);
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
  // drainStrRing keeps pendingCount exact, so strRing only needs clearing after an early match or throw
  if (frame.pendingCount > 0) {
    const ring = frame.strRing!;
    let rem = frame.pendingCount;
    for (let k = 0; rem > 0 && k < 128; k++) {
      const b = ring[k]!;
      if (b.length > 0) {
        rem -= b.length;
        b.length = 0;
      }
    }
    frame.pendingCount = 0;
  }
  if (hasStrings && !frame.strRing) {
    const ring: number[][] = new Array(128);
    for (let k = 0; k < 128; k++) ring[k] = [];
    frame.strRing = ring;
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

function evalAssert(
  o: number,
  a: number,
  pos: number,
  len: number,
  input: string,
  lookaheads: NfaLookahead[],
  laCtx: (LaState | undefined)[] | null,
  depth: number
): boolean {
  if (o === NFA_START) return pos === 0;
  if (o === NFA_END) return pos === len;
  if (o === NFA_MSTART) return pos === 0 || isLineTerm(input.charCodeAt(pos - 1));
  if (o === NFA_MEND) return pos === len || isLineTerm(input.charCodeAt(pos));
  if (o === NFA_WORD || o === NFA_NOT_WORD) return isWordBoundary(input, pos, len) === (o === NFA_WORD);
  return evalLookahead(a, pos, len, input, lookaheads, laCtx!, depth) === (o === NFA_LOOKAHEAD || o === NFA_LOOKBEHIND);
}

function initGrpStates(specs: NfaGroupRepeat[], len: number): GrpBag {
  const list: GrpState[] = new Array(specs.length);
  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i]!;
    const unbounded = spec.hi === -1;
    let dead = false;
    let effLo = 0;
    let effHi = 0;
    if (spec.minLen === Number.POSITIVE_INFINITY) {
      if (spec.lo > 0) dead = true;
    } else if (spec.minLen >= 1) {
      const maxK = Math.floor(len / spec.minLen);
      if (spec.lo > maxK) dead = true;
      else {
        effLo = spec.lo;
        effHi = unbounded ? spec.lo : Math.min(spec.hi, maxK);
      }
    } else {
      const cap = len + 1;
      effLo = Math.min(spec.lo, cap);
      effHi = unbounded ? effLo : Math.min(spec.hi, cap);
    }
    list[i] = {
      sub: spec.sub,
      effLo,
      effHi,
      unbounded,
      dead,
      words: dead || spec.lit !== undefined ? 0 : (effHi >>> 5) + 1,
      lit: spec.lit,
      litHeads: undefined,
      litTails: undefined,
      litBufs: undefined,
      litQueued: 0,
      litEnterStep: -1,
      currBits: undefined,
      nextBits: undefined,
      currActive: undefined,
      nextActive: undefined,
      currMinW: undefined,
      nextMinW: undefined,
      currMaxW: undefined,
      nextMaxW: undefined,
      currActiveLen: 0,
      nextActiveLen: 0,
      inNext: undefined,
      inNextGen: 1,
      vis: undefined,
      visGen: 0,
      stack: undefined,
      epsList: undefined,
      tmpBits: undefined,
      matchBits: undefined,
      pushedGen: 0,
    };
  }
  return { list, dirtyLit: [], bitGrps: [] };
}

function ensureGrpBuffers(gs: GrpState): void {
  const cnt = gs.sub.count;
  const words = gs.words;
  const cost = words * 2 + cnt * 9;
  if (grpWords + cost > NFA_GROUP_WORDS_CAP) throw NFA_GRP_OVERFLOW;
  grpWords += cost;
  gs.currBits = new Array(cnt);
  gs.nextBits = new Array(cnt);
  gs.currActive = new Int32Array(cnt);
  gs.nextActive = new Int32Array(cnt);
  gs.currMinW = new Int32Array(cnt);
  gs.nextMinW = new Int32Array(cnt);
  gs.currMaxW = new Int32Array(cnt);
  gs.nextMaxW = new Int32Array(cnt);
  gs.inNext = new Int32Array(cnt);
  gs.vis = new Int32Array(cnt);
  gs.stack = new Int32Array(cnt);
  gs.epsList = new Int32Array(cnt);
  gs.tmpBits = new Uint32Array(words);
  gs.matchBits = new Uint32Array(words);
}

function hasBitInRange(bits: Uint32Array, minW: number, maxW: number, lo: number, hi: number): boolean {
  const loW = lo >>> 5;
  const hiW = hi >>> 5;
  if (maxW < loW || minW > hiW) return false;
  const loB = lo & 31;
  const hiB = hi & 31;
  if (loW === hiW) return (bits[loW]! & (~0 << loB) & (~0 >>> (31 - hiB))) !== 0;
  if (minW <= loW && (bits[loW]! & (~0 << loB)) !== 0) return true;
  const midStart = minW > loW + 1 ? minW : loW + 1;
  const midEnd = maxW < hiW ? maxW : hiW - 1;
  for (let w = midStart; w <= midEnd; w++) {
    if (bits[w] !== 0) return true;
  }
  return maxW >= hiW && (bits[hiW]! & (~0 >>> (31 - hiB))) !== 0;
}

function epsSub(
  gs: GrpState,
  initial: number,
  pos: number,
  len: number,
  input: string,
  lookaheads: NfaLookahead[],
  laCtx: (LaState | undefined)[] | null,
  depth: number
): number {
  if (initial < 0) return 0;
  const sub = gs.sub;
  const { op, arg, out1, out2 } = sub;
  const vis = gs.vis!;
  const stack = gs.stack!;
  const epsList = gs.epsList!;
  if (gs.visGen >= 0x7ffffff0) {
    vis.fill(0);
    gs.visGen = 0;
  }
  const gen = ++gs.visGen;
  vis[initial] = gen;
  let sp = 0;
  stack[sp++] = initial;
  let epsLen = 0;
  let matched = 0;
  while (sp > 0) {
    const s = stack[--sp]!;
    const o = op[s]!;
    if (o === NFA_MATCH) {
      matched = 1;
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
    } else if (o >= NFA_START) {
      if (evalAssert(o, arg[s]!, pos, len, input, lookaheads, laCtx, depth)) {
        const a = out1[s]!;
        if (a >= 0 && vis[a] !== gen) {
          vis[a] = gen;
          stack[sp++] = a;
        }
      }
    } else {
      epsList[epsLen++] = s;
    }
  }
  return (epsLen << 1) | matched;
}

function orSubBits(gs: GrpState, q: number, src: Uint32Array, srcMinW: number, srcMaxW: number): void {
  const nextBits = gs.nextBits!;
  let dst = nextBits[q];
  if (!dst) {
    if (grpWords + gs.words > NFA_GROUP_WORDS_CAP) throw NFA_GRP_OVERFLOW;
    grpWords += gs.words;
    dst = nextBits[q] = new Uint32Array(gs.words);
  }
  const inNext = gs.inNext!;
  const nextMinW = gs.nextMinW!;
  const nextMaxW = gs.nextMaxW!;
  if (inNext[q] !== gs.inNextGen) {
    inNext[q] = gs.inNextGen;
    gs.nextActive![gs.nextActiveLen++] = q;
    nextMinW[q] = srcMinW;
    nextMaxW[q] = srcMaxW;
    for (let w = srcMinW; w <= srcMaxW; w++) dst[w] = src[w]!;
  } else {
    if (srcMinW < nextMinW[q]!) nextMinW[q] = srcMinW;
    if (srcMaxW > nextMaxW[q]!) nextMaxW[q] = srcMaxW;
    for (let w = srcMinW; w <= srcMaxW; w++) dst[w]! |= src[w];
  }
}

function injectGroupBits(
  gs: GrpState,
  srcBits: Uint32Array,
  srcMinW: number,
  srcMaxW: number,
  pos: number,
  len: number,
  input: string,
  lookaheads: NfaLookahead[],
  laCtx: (LaState | undefined)[] | null,
  depth: number
): boolean {
  const packed = epsSub(gs, gs.sub.start, pos, len, input, lookaheads, laCtx, depth);
  const epsMatched = (packed & 1) !== 0;
  const epsLen = packed >>> 1;
  let minW = srcMinW;
  let maxW = srcMaxW;
  if (epsMatched) {
    let minK = -1;
    for (let w = minW; w <= maxW; w++) {
      const v = srcBits[w]!;
      if (v !== 0) {
        minK = (w << 5) + (31 - Math.clz32(v & -v));
        break;
      }
    }
    if (minK >= 0) {
      // zero-width sub-match can repeat arbitrarily at pos, saturating all counts >= minK up to effHi
      const hiW = gs.effHi >>> 5;
      const hiB = gs.effHi & 31;
      for (let w = maxW + 1; w <= hiW; w++) srcBits[w] = 0;
      const w0 = minK >>> 5;
      const b0 = minK & 31;
      if (w0 === hiW) {
        srcBits[w0]! |= (~0 << b0) & (~0 >>> (31 - hiB));
      } else {
        srcBits[w0]! |= ~0 << b0;
        for (let w = w0 + 1; w < hiW; w++) srcBits[w] = 0xffffffff;
        srcBits[hiW]! |= ~0 >>> (31 - hiB);
      }
      minW = w0;
      maxW = hiW;
    }
  }
  const canExit = hasBitInRange(srcBits, minW, maxW, gs.effLo, gs.effHi);
  if (!gs.unbounded) {
    const hiW = gs.effHi >>> 5;
    if (maxW >= hiW && minW <= hiW) srcBits[hiW]! &= ~(1 << (gs.effHi & 31));
    while (maxW >= minW && srcBits[maxW] === 0) maxW--;
    while (minW <= maxW && srcBits[minW] === 0) minW++;
  }
  if (minW <= maxW && epsLen > 0) {
    const epsList = gs.epsList!;
    for (let k = 0; k < epsLen; k++) orSubBits(gs, epsList[k]!, srcBits, minW, maxW);
  }
  return canExit;
}

function stepLitGroupRepeat(
  gs: GrpState,
  nextStep: number,
  nextPos: number,
  len: number,
  input: string,
  forward: boolean
): boolean {
  if (gs.litQueued === 0) return false;
  const lit = gs.lit!;
  const m = lit.length;
  const r = nextStep % m;
  const heads = gs.litHeads!;
  const tails = gs.litTails!;
  let head = heads[r]!;
  let tail = tails[r]!;
  if (head >= tail) return false;
  const matchPos = forward ? nextPos - m : nextPos;
  if (matchPos < 0 || matchPos + m > len) {
    gs.litQueued -= tail - head;
    heads[r] = 0;
    tails[r] = 0;
    return false;
  }
  for (let k = 0; k < m; k++) {
    if (input.charCodeAt(matchPos + k) !== lit[k]) {
      gs.litQueued -= tail - head;
      heads[r] = 0;
      tails[r] = 0;
      return false;
    }
  }
  const t = (nextStep - r) / m;
  const buf = gs.litBufs![r]!;
  const mask = buf.length - 1;
  const canExit = t - buf[head & mask]! >= gs.effLo;
  if (!gs.unbounded) {
    while (head < tail && t - buf[head & mask]! >= gs.effHi) {
      head++;
      gs.litQueued--;
    }
    if (head === tail) {
      head = 0;
      tail = 0;
    }
    heads[r] = head;
    tails[r] = tail;
  }
  return canExit;
}

function stepGroupRepeat(
  gs: GrpState,
  c: number,
  nextPos: number,
  len: number,
  input: string,
  lookaheads: NfaLookahead[],
  laCtx: (LaState | undefined)[] | null,
  depth: number
): boolean {
  const sub = gs.sub;
  const { op, arg, out1, classes } = sub;
  const currBits = gs.currBits!;
  const currActive = gs.currActive!;
  const currMinW = gs.currMinW!;
  const currMaxW = gs.currMaxW!;
  const epsList = gs.epsList!;
  const matchBits = gs.matchBits!;
  const words = gs.words;
  let matchMinW = words;
  let matchMaxW = -1;
  const currLen = gs.currActiveLen;
  for (let idx = 0; idx < currLen; idx++) {
    const q = currActive[idx]!;
    const qMinW = currMinW[q]!;
    const qMaxW = currMaxW[q]!;
    const row = currBits[q]!;
    if (matchNfaAtom(op[q]!, arg[q]!, classes, c)) {
      const packed = epsSub(gs, out1[q]!, nextPos, len, input, lookaheads, laCtx, depth);
      const matched = (packed & 1) !== 0;
      const epsLen = packed >>> 1;
      for (let k = 0; k < epsLen; k++) orSubBits(gs, epsList[k]!, row, qMinW, qMaxW);
      if (matched) {
        if (matchMaxW < 0) {
          matchMinW = qMinW;
          matchMaxW = qMaxW;
          for (let w = qMinW; w <= qMaxW; w++) matchBits[w] = row[w]!;
        } else {
          if (qMinW < matchMinW) {
            for (let w = qMinW; w < matchMinW; w++) matchBits[w] = 0;
            matchMinW = qMinW;
          }
          if (qMaxW > matchMaxW) {
            for (let w = matchMaxW + 1; w <= qMaxW; w++) matchBits[w] = 0;
            matchMaxW = qMaxW;
          }
          for (let w = qMinW; w <= qMaxW; w++) matchBits[w]! |= row[w];
        }
      }
    }
    for (let w = qMinW; w <= qMaxW; w++) row[w] = 0;
  }
  gs.currActiveLen = 0;
  if (matchMaxW < 0) return false;
  const hiW = gs.effHi >>> 5;
  const hiB = gs.effHi & 31;
  const wasSat = gs.unbounded && matchMaxW >= hiW && matchMinW <= hiW && (matchBits[hiW]! & (1 << hiB)) !== 0;
  let carry = 0;
  for (let w = matchMinW; w <= matchMaxW; w++) {
    const v = matchBits[w]!;
    matchBits[w] = (v << 1) | carry;
    carry = v >>> 31;
  }
  if (carry !== 0 && matchMaxW + 1 < words) {
    matchMaxW++;
    matchBits[matchMaxW] = carry;
  }
  if (matchMaxW > hiW) matchMaxW = hiW;
  if (matchMaxW === hiW && matchMinW <= hiW) matchBits[hiW]! &= ~0 >>> (31 - hiB);
  if (wasSat) {
    if (matchMaxW < hiW) {
      for (let w = matchMaxW + 1; w <= hiW; w++) matchBits[w] = 0;
      matchMaxW = hiW;
    }
    matchBits[hiW]! |= 1 << hiB;
  }
  while (matchMaxW >= matchMinW && matchBits[matchMaxW] === 0) matchMaxW--;
  while (matchMinW <= matchMaxW && matchBits[matchMinW] === 0) matchMinW++;
  if (matchMinW > matchMaxW) return false;
  return injectGroupBits(gs, matchBits, matchMinW, matchMaxW, nextPos, len, input, lookaheads, laCtx, depth);
}

function swapGrpStates(grpStates: GrpBag): void {
  const dirtyLit = grpStates.dirtyLit;
  for (let i = 0; i < dirtyLit.length; i++) {
    const gs = dirtyLit[i]!;
    const ent = gs.litEnterStep;
    gs.litEnterStep = -1;
    const m = gs.lit!.length;
    const r = ent % m;
    const q = (ent - r) / m;
    if (!gs.litHeads) {
      gs.litHeads = new Int32Array(m);
      gs.litTails = new Int32Array(m);
      gs.litBufs = new Array(m);
    }
    let head = gs.litHeads[r]!;
    let tail = gs.litTails![r]!;
    let buf = gs.litBufs![r];
    if (!buf) buf = gs.litBufs![r] = new Int32Array(8);
    if ((!gs.unbounded || head === tail) && (tail === head || buf[(tail - 1) & (buf.length - 1)] !== q)) {
      if (tail - head === buf.length) {
        const cap = buf.length;
        const mask = cap - 1;
        const grown = new Int32Array(cap * 2);
        for (let k = 0; k < cap; k++) grown[k] = buf[(head + k) & mask]!;
        buf = grown;
        gs.litBufs![r] = grown;
        head = 0;
        tail = cap;
        gs.litHeads[r] = 0;
      }
      buf[tail & (buf.length - 1)] = q;
      gs.litTails![r] = tail + 1;
      gs.litQueued++;
    }
  }
  dirtyLit.length = 0;
  const bitGrps = grpStates.bitGrps;
  for (let i = 0; i < bitGrps.length; i++) {
    const gs = bitGrps[i]!;
    const tmpBits = gs.currBits;
    gs.currBits = gs.nextBits;
    gs.nextBits = tmpBits;
    const tmpAct = gs.currActive;
    gs.currActive = gs.nextActive;
    gs.nextActive = tmpAct;
    const tmpMin = gs.currMinW;
    gs.currMinW = gs.nextMinW;
    gs.nextMinW = tmpMin;
    const tmpMax = gs.currMaxW;
    gs.currMaxW = gs.nextMaxW;
    gs.nextMaxW = tmpMax;
    gs.currActiveLen = gs.nextActiveLen;
    gs.nextActiveLen = 0;
    if (gs.inNextGen >= 0x7ffffff0) {
      gs.inNext!.fill(0);
      gs.inNextGen = 1;
    } else {
      gs.inNextGen++;
    }
  }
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
        la.fwd = compileNfaNode(la.ast, lookaheads, { used: 0 }, false, true, la.maxLen, la.laIds, la.laDepth, false);
      }
      if (la.fwd) {
        st.table = runNfaTable(la.fwd, input, len, true, depth + 1, laCtx);
        st.map = undefined;
        return st.table[pos] === 1;
      }
    } else {
      if (la.rev === undefined) {
        const revAst = reverseNfaNode(la.ast);
        la.rev = revAst
          ? compileNfaNode(revAst, lookaheads, { used: 0 }, false, false, la.maxLen, la.laIds, la.laDepth, false)
          : null;
      }
      if (la.rev) {
        st.table = runNfaTable(la.rev, input, len, false, depth + 1, laCtx);
        st.map = undefined;
        return st.table[pos] === 1;
      }
    }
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
  laCtx: (LaState | undefined)[] | null,
  grpStates: GrpBag | null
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
    } else if (o === NFA_REPEAT_GROUP) {
      const gs = grpStates!.list[arg[s]!]!;
      if (!gs.dead) {
        let canExit: boolean;
        let active: boolean;
        if (gs.lit !== undefined) {
          canExit = gs.effLo === 0;
          active = gs.unbounded || gs.effHi > 0;
          if (active) {
            if (gs.litEnterStep < 0) grpStates!.dirtyLit.push(gs);
            gs.litEnterStep = frame.curStep;
          }
        } else {
          if (!gs.currBits) {
            ensureGrpBuffers(gs);
            grpStates!.bitGrps.push(gs);
          }
          gs.tmpBits![0] = 1;
          canExit = injectGroupBits(gs, gs.tmpBits!, 0, 0, pos, len, input, nfa.lookaheads, laCtx, depth);
          active = gs.nextActiveLen > 0;
        }
        if (active && gs.pushedGen !== gen) {
          gs.pushedGen = gen;
          dst[n++] = s;
        }
        if (canExit) {
          const a = out1[s]!;
          if (a >= 0 && vis[a] !== gen) {
            vis[a] = gen;
            stack[sp++] = a;
          }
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
      if (evalAssert(o, arg[s]!, pos, len, input, nfa.lookaheads, laCtx, depth)) {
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
  laCtx: (LaState | undefined)[] | null,
  grpStates: GrpBag | null
): number {
  const bucket = frame.strRing![nextStep & 127]!;
  const bLen = bucket.length;
  if (bLen === 0) return dstLen;
  let n = dstLen;
  try {
    for (let k = 0; k < bLen; k++) {
      n = addNfaState(
        dst,
        n,
        bucket[k]!,
        nextPos,
        len,
        input,
        nfa,
        frame,
        gen,
        stopOnMatch,
        forward,
        depth,
        laCtx,
        grpStates
      );
      if (n < 0) return -1;
    }
    return n;
  } finally {
    frame.pendingCount -= bLen;
    bucket.length = 0;
  }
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
  laCtx: (LaState | undefined)[] | null,
  grpStates: GrpBag | null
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
          laCtx,
          grpStates
        );
        if (nextLen < 0) return -1;
      }
      continue;
    }
    if (o === NFA_REPEAT_GROUP) {
      const gs = grpStates!.list[arg[s]!]!;
      const canExit =
        gs.lit !== undefined
          ? stepLitGroupRepeat(gs, step + 1, nextPos, len, input, forward)
          : stepGroupRepeat(gs, c, nextPos, len, input, nfa.lookaheads, laCtx, depth);
      if ((gs.lit !== undefined ? gs.litQueued > 0 : gs.nextActiveLen > 0) && gs.pushedGen !== nextGen) {
        gs.pushedGen = nextGen;
        next[nextLen++] = s;
      }
      if (canExit) {
        const a = out1[s]!;
        const oa = a >= 0 ? op[a]! : -1;
        if (oa >= NFA_CHAR && oa <= NFA_CLASS) {
          if (frame.vis[a] !== nextGen) {
            frame.vis[a] = nextGen;
            next[nextLen++] = a;
          }
        } else {
          nextLen = addNfaState(
            next,
            nextLen,
            a,
            nextPos,
            len,
            input,
            nfa,
            frame,
            nextGen,
            stopOnMatch,
            forward,
            depth,
            laCtx,
            grpStates
          );
          if (nextLen < 0) return -1;
        }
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
        laCtx,
        grpStates
      );
      if (nextLen < 0) return -1;
    }
  }
  return nextLen;
}

function swapNfaFrame(frame: NfaFrame, hasRepeats: boolean, grpStates: GrpBag | null): void {
  const tmp = frame.curr;
  frame.curr = frame.next;
  frame.next = tmp;
  if (hasRepeats) {
    const tmpZero = frame.currZeroGen!;
    frame.currZeroGen = frame.nextZeroGen;
    frame.nextZeroGen = tmpZero;
  }
  if (grpStates) swapGrpStates(grpStates);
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
  const grpStates = nfa.groupRepeats.length > 0 ? initGrpStates(nfa.groupRepeats, len) : null;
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
    laCtx,
    grpStates
  );
  if (currLen < 0) {
    frame.steps = 0;
    return true;
  }
  swapNfaFrame(frame, hasRepeats, grpStates);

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
      laCtx,
      grpStates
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
        laCtx,
        grpStates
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
        laCtx,
        grpStates
      );
      if (nextLen < 0) {
        frame.steps = nextStep;
        return true;
      }
    }
    swapNfaFrame(frame, hasRepeats, grpStates);
    currLen = nextLen;
    currGen = nextGen;
  }
  frame.steps = limit;
  return false;
}

let lastTableSteps = 0;

function filterSeenStates(
  buf: Int32Array,
  count: number,
  pos: number,
  ops: Int8Array,
  seen: Uint32Array,
  words: number
): number {
  const base = pos * words;
  let write = 0;
  for (let i = 0; i < count; i++) {
    const s = buf[i]!;
    // keep counter/queue-bearing states intact; pure states at pos are strictly dominated by earlier BFS waves
    const op = ops[s]!;
    if (op === NFA_REPEAT_ATOM || op === NFA_REPEAT_GROUP) {
      buf[write++] = s;
      continue;
    }
    const wi = base + (s >>> 5);
    const bit = 1 << (s & 31);
    if ((seen[wi]! & bit) === 0) {
      seen[wi] = seen[wi]! | bit;
      buf[write++] = s;
    }
  }
  return write;
}

function runNfaTable(
  nfa: TemplateNFA,
  input: string,
  len: number,
  forward: boolean,
  depth: number,
  laCtx: (LaState | undefined)[] | null,
  anchored = false,
  startMask?: Uint8Array,
  outBuf?: Uint8Array,
  span?: [number, number],
  seenStates?: Uint32Array,
  seenWords = 0
): Uint8Array {
  const repCount = nfa.repeats.length;
  const hasRepeats = repCount > 0;
  const hasStrings = nfa.strings.length > 0;
  const grpStates = nfa.groupRepeats.length > 0 ? initGrpStates(nfa.groupRepeats, len) : null;
  const frame = getNfaFrame(depth, nfa.count, repCount, hasStrings, len);
  const start = nfa.start;
  const table = outBuf ?? new Uint8Array(len + 1);
  let firstStart = 0;
  let lastStart = -1;
  if (startMask) {
    if (span) {
      firstStart = span[0];
      lastStart = span[1];
    } else {
      for (let i = 0; i <= len; i++) {
        if (startMask[i] === 1) {
          firstStart = i;
          break;
        }
      }
      for (let i = len; i >= firstStart; i--) {
        if (startMask[i] === 1) {
          lastStart = i;
          break;
        }
      }
    }
    if (lastStart < firstStart || lastStart < 0) {
      if (span) {
        span[0] = len + 1;
        span[1] = -1;
      }
      lastTableSteps = 0;
      return table;
    }
  }
  const initStep = forward && startMask ? firstStart : 0;
  const initPos = forward ? initStep : len;
  const dir = forward ? 1 : -1;
  let outFirst = len + 1;
  let outLast = -1;

  frame.matched = false;
  frame.curStep = initStep;
  let currGen = ++frame.gen;
  let currLen =
    !startMask || startMask[initPos] === 1
      ? addNfaState(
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
          laCtx,
          grpStates
        )
      : 0;
  if (frame.matched) {
    table[initPos] = 1;
    outFirst = initPos;
    outLast = initPos;
  }
  if (seenStates && currLen > 0) {
    currLen = filterSeenStates(frame.next, currLen, initPos, nfa.op, seenStates, seenWords);
  }
  swapNfaFrame(frame, hasRepeats, grpStates);

  let step = initStep;
  for (; step < len; step++) {
    if ((startMask ? forward && step >= lastStart : anchored) && currLen === 0 && frame.pendingCount === 0) break;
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
      laCtx,
      grpStates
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
        laCtx,
        grpStates
      );
    }
    if (startMask ? startMask[nextPos] === 1 : !anchored) {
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
        laCtx,
        grpStates
      );
    }
    if (frame.matched) {
      table[nextPos] = 1;
      if (nextPos < outFirst) outFirst = nextPos;
      if (nextPos > outLast) outLast = nextPos;
    }
    if (seenStates && nextLen > 0) {
      nextLen = filterSeenStates(frame.next, nextLen, nextPos, nfa.op, seenStates, seenWords);
    }
    swapNfaFrame(frame, hasRepeats, grpStates);
    currLen = nextLen;
    currGen = nextGen;
  }
  lastTableSteps = step - initStep;
  if (span) {
    span[0] = outFirst;
    span[1] = outLast;
  }
  return table;
}

function estSmallStates(node: NfaNode, cap: number, depth = 0): number {
  if (depth > NFA_MAX_DEPTH) return cap;
  if (node.k === 0 || node.k === 1 || node.k === 2 || node.k === 3 || node.k === 7) return 1;
  if (node.k === 4) {
    let s = 0;
    for (let i = 0; i < node.a.length; i++) {
      s += estSmallStates(node.a[i]!, cap, depth + 1);
      if (s >= cap) return cap;
    }
    return s;
  }
  if (node.k === 5) {
    let s = node.b.length;
    for (let i = 0; i < node.b.length; i++) {
      s += estSmallStates(node.b[i]!, cap, depth + 1);
      if (s >= cap) return cap;
    }
    return s;
  }
  const reps = node.hi >= 0 ? node.hi : Math.max(1, node.lo);
  return Math.min(cap, reps * estSmallStates(node.x, cap, depth + 1));
}

// over-approximate bounded group repeats and relaxed negative lookarounds so L(node) <= L(relaxed)
function relaxNfaNode(node: NfaNode, depth = 0, forceAll = false): NfaNode | null {
  if (node.k === 0 || node.k === 1 || node.k === 2 || node.k === 3) return node;
  if (depth > NFA_MAX_DEPTH) return null;
  if (node.k === 7) {
    const sub = relaxNfaNode(node.sub, depth + 1, forceAll);
    if (node.neg) return sub === node.sub ? node : { k: 4, a: [] };
    if (!sub) return { k: 4, a: [] };
    return sub === node.sub ? node : { k: 7, sub, neg: false, behind: node.behind };
  }
  if (node.k === 4) {
    let changed = false;
    const a: NfaNode[] = new Array(node.a.length);
    for (let i = 0; i < node.a.length; i++) {
      const orig = node.a[i]!;
      const c = relaxNfaNode(orig, depth + 1, forceAll);
      if (!c) return null;
      if (c !== orig) changed = true;
      a[i] = c;
    }
    return changed ? { k: 4, a } : node;
  }
  if (node.k === 5) {
    let changed = false;
    const b: NfaNode[] = new Array(node.b.length);
    for (let i = 0; i < node.b.length; i++) {
      const orig = node.b[i]!;
      const c = relaxNfaNode(orig, depth + 1, forceAll);
      if (!c) return null;
      if (c !== orig) changed = true;
      b[i] = c;
    }
    return changed ? { k: 5, b } : node;
  }
  const x = relaxNfaNode(node.x, depth + 1, forceAll);
  if (!x) return null;
  // single-unit bounded repeats compile to one NFA_REPEAT_ATOM state so keep safe bounds exact
  if (x.k <= 2 && node.lo <= Number.MAX_SAFE_INTEGER && node.hi <= Number.MAX_SAFE_INTEGER) {
    return x === node.x ? node : { k: 6, x, lo: node.lo, hi: node.hi };
  }
  if (
    !forceAll &&
    (node.lo > 1 || node.hi > 1) &&
    node.lo <= NFA_GROUP_UNROLL_MAX &&
    node.hi <= NFA_GROUP_UNROLL_MAX &&
    (node.hi >= 0 ? node.hi : node.lo) * estSmallStates(x, 65) <= 64
  ) {
    return x === node.x ? node : { k: 6, x, lo: node.lo, hi: node.hi };
  }
  if (node.lo > 1 || node.hi > 1) return { k: 6, x, lo: node.lo > 0 ? 1 : 0, hi: -1 };
  return x === node.x ? node : { k: 6, x, lo: node.lo, hi: node.hi };
}

function escCode(c: number): string {
  return `\\u${c.toString(16).padStart(4, "0")}`;
}

function nodeToRegex(node: NfaNode, depth = 0): string | null {
  if (depth > NFA_MAX_DEPTH) return null;
  if (node.k === 0) return escCode(node.c);
  if (node.k === 1) return ".";
  if (node.k === 2) {
    const r = node.r;
    if (r.length === 0) return "(?!)";
    if (r.length === 2 && r[0] === 0 && r[1] === 0xffff) return "[\\s\\S]";
    let s = "[";
    for (let i = 0; i < r.length; i += 2) {
      const a = r[i]!;
      const b = r[i + 1]!;
      s += a === b ? escCode(a) : `${escCode(a)}-${escCode(b)}`;
    }
    return `${s}]`;
  }
  if (node.k === 3) {
    if (node.o === NFA_START) return "^";
    if (node.o === NFA_END) return "$";
    if (node.o === NFA_WORD) return "\\b";
    if (node.o === NFA_NOT_WORD) return "\\B";
    if (node.o === NFA_MSTART) return "(?:^|(?<=[\\r\\n\\u2028\\u2029]))";
    return "(?:$|(?=[\\r\\n\\u2028\\u2029]))";
  }
  if (node.k === 4) {
    let s = "";
    for (let i = 0; i < node.a.length; i++) {
      const p = nodeToRegex(node.a[i]!, depth + 1);
      if (p === null) return null;
      s += p;
    }
    return s;
  }
  if (node.k === 5) {
    const parts: string[] = new Array(node.b.length);
    for (let i = 0; i < node.b.length; i++) {
      const p = nodeToRegex(node.b[i]!, depth + 1);
      if (p === null) return null;
      parts[i] = p;
    }
    return `(?:${parts.join("|")})`;
  }
  if (node.k === 7) {
    const sub = nodeToRegex(node.sub, depth + 1);
    return sub === null ? null : `(?${node.behind ? "<" : ""}${node.neg ? "!" : "="}${sub})`;
  }
  const inner = nodeToRegex(node.x, depth + 1);
  if (inner === null) return null;
  const q =
    node.hi === -1
      ? node.lo === 0
        ? "*"
        : node.lo === 1
          ? "+"
          : `{${node.lo},}`
      : node.lo === 0 && node.hi === 1
        ? "?"
        : node.lo === node.hi
          ? `{${node.lo}}`
          : `{${node.lo},${node.hi}}`;
  return `(?:${inner})${q}`;
}

function flattenSeq(node: NfaNode, out: NfaNode[], depth = 0): boolean {
  if (depth > NFA_MAX_DEPTH) return false;
  if (node.k === 4) {
    for (let i = 0; i < node.a.length; i++) {
      if (!flattenSeq(node.a[i]!, out, depth + 1)) return false;
    }
    return true;
  }
  out.push(node);
  return true;
}

// split uncompilable top-level seq into linear NFA prefix + sticky RegExp tail so a failing tail never backtracks into prefix
function buildPrefixSplit(ast: NfaNode): { prefixNfa: TemplateNFA; tailRe: RegExp } | null {
  const parts: NfaNode[] = [];
  if (!flattenSeq(ast, parts) || parts.length < 2) return null;
  let split = 0;
  while (split < parts.length && compileNfaNode(parts[split]!, [], { used: 0 }, false, true, -1, new Map())) {
    split++;
  }
  if (split === parts.length) split = parts.length - 1;
  while (split >= 2) {
    const prefixNfa = compileNfaNode({ k: 4, a: parts.slice(0, split) }, [], { used: 0 }, true, true, -1, new Map());
    if (prefixNfa?.anchoredStart) {
      const tailSrc = nodeToRegex({ k: 4, a: parts.slice(split) });
      if (tailSrc === null) return null;
      try {
        return { prefixNfa, tailRe: new RegExp(tailSrc, "y") };
      } catch {
        return null;
      }
    }
    split--;
  }
  return null;
}

function runTemplateNFA(nfa: TemplateNFA, input: string): boolean | null {
  const len = input.length;
  const laCtx = nfa.lookaheads.length > 0 ? new Array<LaState | undefined>(nfa.lookaheads.length) : null;
  grpWords = 0;
  try {
    return runNfaProbe(nfa, input, 0, len, nfa.anchoredStart, true, 0, laCtx);
  } catch (e) {
    if (e === NFA_GRP_OVERFLOW) return null;
    throw e;
  }
}

interface DoubleMatch {
  matcher: { test(input: string): boolean };
  sep: string | null;
  sepMatcher: { test(input: string): boolean } | null;
  sepLen: number;
  reqClasses: Uint16Array[];
}

interface BackrefSplit {
  prefixNfa: TemplateNFA | null;
  revSuffixNfa: TemplateNFA | null;
  tailRe: RegExp | null;
  midRe: RegExp | null;
  midDouble: DoubleMatch | null;
  midFirstClass: Uint16Array | null;
  midLastClass: Uint16Array | null;
  midMin: number;
  midMax: number;
}

// exact polynomial boolean-matrix AST evaluator for state-capped backreference-free patterns
function evalAstMatrix(ast: NfaNode, input: string): boolean | null {
  const len = input.length;
  if (len > 1024) return null;
  const n = len + 1;
  const W = (n + 31) >>> 5;
  const size = n * W;

  const matId = (): Uint32Array => {
    const m = new Uint32Array(size);
    for (let i = 0; i < n; i++) m[i * W + (i >>> 5)] = 1 << (i & 31);
    return m;
  };
  const matEq = (a: Uint32Array, b: Uint32Array): boolean => {
    for (let i = 0; i < size; i++) if (a[i] !== b[i]) return false;
    return true;
  };
  const matMul = (a: Uint32Array, b: Uint32Array): Uint32Array => {
    const c = new Uint32Array(size);
    for (let i = 0; i < n; i++) {
      const aBase = i * W;
      const cBase = i * W;
      for (let w = i >>> 5; w < W; w++) {
        let bits = a[aBase + w]!;
        while (bits !== 0) {
          const lsb = bits & -bits;
          const k = (w << 5) + (31 - Math.clz32(lsb));
          bits ^= lsb;
          const bBase = k * W;
          for (let u = k >>> 5; u < W; u++) c[cBase + u]! |= b[bBase + u];
        }
      }
    }
    return c;
  };
  const matPow = (base: Uint32Array, exp: number): Uint32Array => {
    let res = matId();
    let p = base;
    let e = exp;
    while (e > 0) {
      if (e % 2 === 1) res = matMul(res, p);
      e = Math.floor(e / 2);
      if (e > 0) {
        const p2 = matMul(p, p);
        if (matEq(p2, p)) return matMul(res, p);
        p = p2;
      }
    }
    return res;
  };
  const matStar = (a: Uint32Array): Uint32Array => {
    let cur = matId();
    for (let i = 0; i < size; i++) cur[i]! |= a[i];
    while (true) {
      const sq = matMul(cur, cur);
      if (matEq(sq, cur)) return cur;
      cur = sq;
    }
  };

  function evalNode(node: NfaNode, depth: number): Uint32Array | null {
    if (depth > NFA_MAX_DEPTH) return null;
    if (node.k === 0 || node.k === 1 || node.k === 2) {
      const m = new Uint32Array(size);
      for (let i = 0; i < len; i++) {
        const ch = input.charCodeAt(i);
        const ok = node.k === 0 ? ch === node.c : node.k === 1 ? !isLineTerm(ch) : matchNfaClass(node.r, ch);
        if (ok) m[i * W + ((i + 1) >>> 5)]! |= 1 << ((i + 1) & 31);
      }
      return m;
    }
    if (node.k === 3) {
      const m = new Uint32Array(size);
      const o = node.o;
      for (let i = 0; i < n; i++) {
        const ok =
          o === NFA_START
            ? i === 0
            : o === NFA_END
              ? i === len
              : o === NFA_WORD
                ? isWordBoundary(input, i, len)
                : o === NFA_NOT_WORD
                  ? !isWordBoundary(input, i, len)
                  : o === NFA_MSTART
                    ? i === 0 || isLineTerm(input.charCodeAt(i - 1))
                    : i === len || isLineTerm(input.charCodeAt(i));
        if (ok) m[i * W + (i >>> 5)]! |= 1 << (i & 31);
      }
      return m;
    }
    if (node.k === 4) {
      if (node.a.length === 0) return matId();
      let cur = evalNode(node.a[0]!, depth + 1);
      if (!cur) return null;
      for (let i = 1; i < node.a.length; i++) {
        const nxt = evalNode(node.a[i]!, depth + 1);
        if (!nxt) return null;
        cur = matMul(cur, nxt);
      }
      return cur;
    }
    if (node.k === 5) {
      const m = new Uint32Array(size);
      for (let i = 0; i < node.b.length; i++) {
        const bm = evalNode(node.b[i]!, depth + 1);
        if (!bm) return null;
        for (let j = 0; j < size; j++) m[j]! |= bm[j];
      }
      return m;
    }
    if (node.k === 7) {
      const sub = evalNode(node.sub, depth + 1);
      if (!sub) return null;
      const m = new Uint32Array(size);
      if (!node.behind) {
        for (let i = 0; i < n; i++) {
          let has = false;
          const base = i * W;
          for (let w = i >>> 5; w < W; w++) {
            if (sub[base + w] !== 0) {
              has = true;
              break;
            }
          }
          if (has !== node.neg) m[base + (i >>> 5)]! |= 1 << (i & 31);
        }
      } else {
        for (let j = 0; j < n; j++) {
          let has = false;
          const jw = j >>> 5;
          const jb = 1 << (j & 31);
          for (let i = 0; i <= j; i++) {
            if ((sub[i * W + jw]! & jb) !== 0) {
              has = true;
              break;
            }
          }
          if (has !== node.neg) m[j * W + jw]! |= jb;
        }
      }
      return m;
    }
    if (node.lo > Number.MAX_SAFE_INTEGER || node.hi > Number.MAX_SAFE_INTEGER) return null;
    if (node.lo === 0 && node.hi === 0) return matId();
    const a = evalNode(node.x, depth + 1);
    if (!a) return null;
    const base = node.lo === 0 ? matId() : node.lo === 1 ? a : matPow(a, node.lo);
    if (node.hi === node.lo) return base;
    if (node.hi === -1) return matMul(base, matStar(a));
    const aOpt = new Uint32Array(a);
    for (let i = 0; i < n; i++) aOpt[i * W + (i >>> 5)]! |= 1 << (i & 31);
    return matMul(base, matPow(aOpt, node.hi - node.lo));
  }

  const root = evalNode(ast, 0);
  if (!root) return null;
  for (let i = 0; i < size; i++) if (root[i] !== 0) return true;
  return false;
}

// 1D reachability evaluator for state-capped ASTs past evalAstMatrix's 1024-char cutoff
function evalAstVec(
  ast: NfaNode,
  input: string,
  subNfas: WeakMap<NfaNode, TemplateNFA | null>,
  revNfas: WeakMap<NfaNode, TemplateNFA | null>
): boolean | null {
  const len = input.length;
  const n = len + 1;
  const empty = new Uint8Array(n);
  let allOnes: Uint8Array | undefined;
  let ops = 0;
  let fastOps = 0;
  let fastSteps = 0;
  const MAX_OPS = 4096;
  const MAX_FAST_OPS = 65_536;
  const MAX_FAST_STEPS = 4_000_000;

  const getSubNfa = (node: NfaNode): TemplateNFA | null => {
    let cached = subNfas.get(node);
    if (cached === undefined) {
      cached = compileNfaNode(node, [], { used: 0 }, false, true, -1, new Map());
      subNfas.set(node, cached);
    }
    return cached;
  };
  const getRevNfa = (node: NfaNode): TemplateNFA | null => {
    let cached = revNfas.get(node);
    if (cached === undefined) {
      const rev = reverseNfaNode(node);
      cached = rev ? compileNfaNode(rev, [], { used: 0 }, false, false, -1, new Map()) : null;
      revNfas.set(node, cached);
    }
    return cached;
  };
  const vecEq = (a: Uint8Array, b: Uint8Array): boolean => {
    for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false;
    return true;
  };

  function evalVec(node: NfaNode, inMask: Uint8Array, depth: number): Uint8Array | null {
    if (depth > NFA_MAX_DEPTH || ++ops > MAX_OPS) return null;
    if (inMask === empty) return empty;
    let first = -1;
    let last = -1;
    for (let i = 0; i < n; i++) {
      if (inMask[i] === 1) {
        if (first < 0) first = i;
        last = i;
      }
    }
    if (first < 0) return empty;

    // O(n) prefix-sum DP for fixed literal repeats independent of lo/hi, ahead of sub-NFA dispatch
    if (node.k === 6) {
      const lit = extractNodeLiteral(node.x, true);
      if (lit !== null) {
        if (node.lo > Number.MAX_SAFE_INTEGER || node.hi > Number.MAX_SAFE_INTEGER) return null;
        if (node.lo === 0 && node.hi === 0) return inMask;
        const m = lit.length;
        const hiEff = node.hi === -1 ? n : Math.min(node.hi, n);
        if (node.lo > hiEff) return empty;
        const out = new Uint8Array(n);
        const pref = new Int32Array(Math.floor(n / m) + 2);
        let any = false;
        for (let r = 0; r < m; r++) {
          let t = 0;
          let sum = 0;
          let hasIn = false;
          for (let p = r; p <= len; p += m) {
            if (inMask[p] === 1) {
              sum++;
              hasIn = true;
            }
            if (!hasIn) continue;
            pref[t] = sum;
            if (t >= node.lo) {
              const left = t - hiEff - 1;
              if (pref[t - node.lo]! - (left >= 0 ? pref[left]! : 0) > 0) {
                out[p] = 1;
                any = true;
              }
            }
            let litOk = p + m <= len;
            if (litOk) {
              for (let k = 0; k < m; k++) {
                if (input.charCodeAt(p + k) !== lit[k]) {
                  litOk = false;
                  break;
                }
              }
            }
            if (litOk) {
              t++;
            } else {
              t = 0;
              sum = 0;
              hasIn = false;
            }
          }
        }
        return any ? out : empty;
      }
    }

    if (node !== ast && node.k >= 4) {
      const sub = getSubNfa(node);
      if (sub) {
        const laCtx = sub.lookaheads.length > 0 ? new Array<LaState | undefined>(sub.lookaheads.length) : null;
        grpWords = 0;
        try {
          return runNfaTable(sub, input, len, true, 0, laCtx, true, inMask);
        } catch (e) {
          if (e !== NFA_GRP_OVERFLOW) throw e;
        }
      }
    }

    if (node.k === 0 || node.k === 1 || node.k === 2) {
      const out = new Uint8Array(n);
      const end = last < len ? last : len - 1;
      let any = false;
      for (let i = first; i <= end; i++) {
        if (inMask[i] !== 1) continue;
        const ch = input.charCodeAt(i);
        const ok = node.k === 0 ? ch === node.c : node.k === 1 ? !isLineTerm(ch) : matchNfaClass(node.r, ch);
        if (ok) {
          out[i + 1] = 1;
          any = true;
        }
      }
      return any ? out : empty;
    }

    if (node.k === 3) {
      const o = node.o;
      if (o === NFA_START) {
        if (inMask[0] !== 1) return empty;
        const out = new Uint8Array(n);
        out[0] = 1;
        return out;
      }
      if (o === NFA_END) {
        if (inMask[len] !== 1) return empty;
        const out = new Uint8Array(n);
        out[len] = 1;
        return out;
      }
      const out = new Uint8Array(n);
      let any = false;
      for (let i = first; i <= last; i++) {
        if (inMask[i] !== 1) continue;
        const ok =
          o === NFA_WORD
            ? isWordBoundary(input, i, len)
            : o === NFA_NOT_WORD
              ? !isWordBoundary(input, i, len)
              : o === NFA_MSTART
                ? i === 0 || isLineTerm(input.charCodeAt(i - 1))
                : i === len || isLineTerm(input.charCodeAt(i));
        if (ok) {
          out[i] = 1;
          any = true;
        }
      }
      return any ? out : empty;
    }

    if (node.k === 4) {
      let cur = inMask;
      for (let i = 0; i < node.a.length; i++) {
        const nxt = evalVec(node.a[i]!, cur, depth + 1);
        if (!nxt) return null;
        if (nxt === empty) return empty;
        cur = nxt;
      }
      return cur;
    }

    if (node.k === 5) {
      const out = new Uint8Array(n);
      let any = false;
      for (let i = 0; i < node.b.length; i++) {
        const bm = evalVec(node.b[i]!, inMask, depth + 1);
        if (!bm) return null;
        if (bm === empty) continue;
        for (let j = 0; j < n; j++) {
          if (bm[j] === 1) {
            out[j] = 1;
            any = true;
          }
        }
      }
      return any ? out : empty;
    }

    if (node.k === 7) {
      const out = new Uint8Array(n);
      let any = false;
      if (node.behind) {
        let hit: Uint8Array | null = null;
        const sub = getSubNfa(node.sub);
        if (sub) {
          const laCtx = sub.lookaheads.length > 0 ? new Array<LaState | undefined>(sub.lookaheads.length) : null;
          grpWords = 0;
          try {
            hit = runNfaTable(sub, input, len, true, 0, laCtx, false);
          } catch (e) {
            if (e !== NFA_GRP_OVERFLOW) throw e;
          }
        }
        if (!hit) {
          if (!allOnes) {
            allOnes = new Uint8Array(n);
            allOnes.fill(1);
          }
          hit = evalVec(node.sub, allOnes, depth + 1);
          if (!hit) return null;
        }
        for (let i = first; i <= last; i++) {
          if (inMask[i] === 1 && (hit[i] === 1) !== node.neg) {
            out[i] = 1;
            any = true;
          }
        }
        return any ? out : empty;
      }
      let hit: Uint8Array | null = null;
      const rev = getRevNfa(node.sub);
      if (rev) {
        const laCtx = rev.lookaheads.length > 0 ? new Array<LaState | undefined>(rev.lookaheads.length) : null;
        grpWords = 0;
        try {
          hit = runNfaTable(rev, input, len, false, 0, laCtx, false);
        } catch (e) {
          if (e !== NFA_GRP_OVERFLOW) throw e;
        }
      }
      if (hit) {
        for (let i = first; i <= last; i++) {
          if (inMask[i] === 1 && (hit[i] === 1) !== node.neg) {
            out[i] = 1;
            any = true;
          }
        }
        return any ? out : empty;
      }
      const unit = new Uint8Array(n);
      for (let i = first; i <= last; i++) {
        if (inMask[i] !== 1) continue;
        unit[i] = 1;
        const subRes = evalVec(node.sub, unit, depth + 1);
        if (!subRes) return null;
        let has = false;
        if (subRes !== empty) {
          for (let j = i; j < n; j++) {
            if (subRes[j] === 1) {
              has = true;
              break;
            }
          }
        }
        unit[i] = 0;
        if (has !== node.neg) {
          out[i] = 1;
          any = true;
        }
      }
      return any ? out : empty;
    }

    if (node.lo > Number.MAX_SAFE_INTEGER || node.hi > Number.MAX_SAFE_INTEGER) return null;
    if (node.lo === 0 && node.hi === 0) return inMask;
    const minX = minNodeLen(node.x);
    if (minX > 0 && node.lo * minX > len - first) return empty;
    // any upper-triangular boolean transition graph on n vertices stabilizes by power n
    const effLo = Math.min(node.lo, n);
    const subX = node.x.k >= 4 ? getSubNfa(node.x) : null;
    const subXHasBitset = Boolean(subX?.groupRepeats.some((g) => g.lit === undefined));
    const subLaCtx = subX && subX.lookaheads.length > 0 ? new Array<LaState | undefined>(subX.lookaheads.length) : null;
    const span: [number, number] = [0, -1];
    let useSubX = subX !== null;
    let cur = inMask;
    let curFirst = first;
    let curLast = last;
    let outBuf: Uint8Array | null = null;
    let prevOutFirst = 0;
    let prevOutLast = -1;
    if (effLo > 0 && useSubX) {
      let curBuf = new Uint8Array(inMask);
      outBuf = new Uint8Array(n);
      for (let k = 0; k < effLo; k++) {
        if (!useSubX) {
          const nxt = evalVec(node.x, curBuf, depth + 1);
          if (!nxt) return null;
          if (nxt === empty) return empty;
          if (vecEq(nxt, curBuf)) break;
          curBuf = nxt;
          curFirst = -1;
          curLast = -1;
          for (let i = 0; i < n; i++) {
            if (curBuf[i] === 1) {
              if (curFirst < 0) curFirst = i;
              curLast = i;
            }
          }
          if (curFirst < 0 || (minX > 0 && (effLo - k - 1) * minX > len - curFirst)) return empty;
          continue;
        }
        if (subXHasBitset) {
          ops += Math.max(64, len >>> 4);
          if (ops > MAX_OPS) return null;
        } else if (++fastOps > MAX_FAST_OPS || fastSteps > MAX_FAST_STEPS) {
          return null;
        }
        if (prevOutLast >= prevOutFirst) outBuf.fill(0, prevOutFirst, prevOutLast + 1);
        span[0] = curFirst;
        span[1] = curLast;
        grpWords = 0;
        try {
          runNfaTable(subX!, input, len, true, 0, subLaCtx, true, curBuf, outBuf, span);
          fastSteps += lastTableSteps;
        } catch (e) {
          if (e !== NFA_GRP_OVERFLOW) throw e;
          useSubX = false;
          k--;
          continue;
        }
        const oFirst = span[0];
        const oLast = span[1];
        if (oLast < oFirst) return empty;
        let same = oFirst === curFirst && oLast === curLast;
        if (same) {
          for (let i = curFirst; i <= curLast; i++) {
            if (curBuf[i] !== outBuf[i]) {
              same = false;
              break;
            }
          }
        }
        if (same) {
          prevOutFirst = oFirst;
          prevOutLast = oLast;
          break;
        }
        const tmp = curBuf;
        curBuf = outBuf;
        outBuf = tmp;
        prevOutFirst = curFirst;
        prevOutLast = curLast;
        curFirst = oFirst;
        curLast = oLast;
        if (minX > 0 && (effLo - k - 1) * minX > len - curFirst) return empty;
      }
      cur = curBuf;
    } else {
      for (let k = 0; k < effLo; k++) {
        const nxt = evalVec(node.x, cur, depth + 1);
        if (!nxt) return null;
        if (nxt === empty) return empty;
        if (vecEq(nxt, cur)) {
          cur = nxt;
          break;
        }
        cur = nxt;
        if (minX > 0) {
          let cf = -1;
          for (let i = 0; i < n; i++) {
            if (cur[i] === 1) {
              cf = i;
              break;
            }
          }
          if (cf < 0 || (effLo - k - 1) * minX > len - cf) return empty;
          curFirst = cf;
        }
      }
    }
    if (node.hi === node.lo) return cur;
    const maxOpt = node.hi === -1 ? n : Math.min(node.hi - node.lo, n);
    const acc = new Uint8Array(cur);
    let frontier = new Uint8Array(cur);
    let delta = new Uint8Array(n);
    let fFirst = -1;
    let fLast = -1;
    for (let i = curFirst; i < n; i++) {
      if (cur[i] === 1) {
        if (fFirst < 0) fFirst = i;
        fLast = i;
      }
    }
    if (fFirst < 0) return acc;
    let dFirst = 0;
    let dLast = -1;
    let seenStates: Uint32Array | undefined;
    let seenWords = 0;
    let seenTried = false;
    if (useSubX && !outBuf) outBuf = new Uint8Array(n);
    for (let k = 0; k < maxOpt; k++) {
      let nxt: Uint8Array | null = null;
      let scanStart = fFirst;
      let scanEnd = n - 1;
      if (useSubX) {
        if (subXHasBitset) {
          ops += Math.max(64, len >>> 4);
          if (ops > MAX_OPS) return null;
        } else if (++fastOps > MAX_FAST_OPS || fastSteps > MAX_FAST_STEPS) {
          return null;
        }
        if (!seenStates && !seenTried && !subXHasBitset && fastSteps > 4096) {
          seenTried = true;
          const words = (subX!.count + 31) >>> 5;
          if (n * words <= 4_194_304) {
            seenWords = words;
            seenStates = new Uint32Array(n * words);
          }
        }
        if (prevOutLast >= prevOutFirst) outBuf!.fill(0, prevOutFirst, prevOutLast + 1);
        span[0] = fFirst;
        span[1] = fLast;
        grpWords = 0;
        try {
          nxt = runNfaTable(subX!, input, len, true, 0, subLaCtx, true, frontier, outBuf!, span, seenStates, seenWords);
          fastSteps += lastTableSteps;
          prevOutFirst = span[0];
          prevOutLast = span[1];
          if (prevOutLast < prevOutFirst) break;
          scanStart = prevOutFirst;
          scanEnd = prevOutLast;
        } catch (e) {
          if (e !== NFA_GRP_OVERFLOW) throw e;
          useSubX = false;
        }
      }
      if (!nxt) {
        nxt = evalVec(node.x, frontier, depth + 1);
        if (!nxt) return null;
        if (nxt === empty) break;
      }
      if (dLast >= dFirst) delta.fill(0, dFirst, dLast + 1);
      let newFirst = -1;
      let newLast = -1;
      for (let j = scanStart; j <= scanEnd; j++) {
        if (nxt[j] === 1 && acc[j] === 0) {
          acc[j] = 1;
          delta[j] = 1;
          if (newFirst < 0) newFirst = j;
          newLast = j;
        }
      }
      if (newFirst < 0) break;
      const tmp = frontier;
      frontier = delta;
      delta = tmp;
      dFirst = fFirst;
      dLast = fLast;
      fFirst = newFirst;
      fLast = newLast;
    }
    return acc;
  }

  allOnes = new Uint8Array(n);
  allOnes.fill(1);
  const root = evalVec(ast, allOnes, 0);
  if (!root) return null;
  if (root === empty) return false;
  for (let i = 0; i < n; i++) if (root[i] === 1) return true;
  return false;
}

// decode \uXXXX and \u{XXXXX} escapes in ECMA-262 RegExpIdentifierName capture group names
function normalizeGroupName(raw: string): string {
  if (raw.indexOf("\\") < 0) return raw;
  const len = raw.length;
  let out = "";
  for (let i = 0; i < len; ) {
    if (raw.charCodeAt(i) === 92 && i + 1 < len && raw.charCodeAt(i + 1) === 117) {
      if (i + 2 < len && raw.charCodeAt(i + 2) === 123) {
        const close = raw.indexOf("}", i + 3);
        if (close > i + 3) {
          const cp = Number.parseInt(raw.slice(i + 3, close), 16);
          if (!Number.isNaN(cp) && cp >= 0 && cp <= 0x10ffff) {
            out += String.fromCodePoint(cp);
            i = close + 1;
            continue;
          }
        }
      } else if (i + 5 < len) {
        const hex = readHex(raw, i + 2, 4);
        if (hex >= 0) {
          out += String.fromCharCode(hex);
          i += 6;
          continue;
        }
      }
    }
    out += raw[i]!;
    i++;
  }
  return out;
}

function collectCaptureNames(seg: string): Set<string> {
  const names = new Set<string>();
  const len = seg.length;
  for (let i = 0; i < len; ) {
    const c = seg.charCodeAt(i);
    if (c === 92) {
      i += 2;
      continue;
    }
    if (c === 91) {
      i++;
      while (i < len && seg.charCodeAt(i) !== 93) i += seg.charCodeAt(i) === 92 ? 2 : 1;
      i++;
      continue;
    }
    if (c === 40 && i + 2 < len && seg.charCodeAt(i + 1) === 63 && seg.charCodeAt(i + 2) === 60) {
      const end = skipNamedCapture(seg, i + 2);
      if (end > 0) {
        names.add(normalizeGroupName(seg.slice(i + 3, end - 1)));
        i = end;
        continue;
      }
    }
    i++;
  }
  return names;
}

function rewriteBranchBackrefs(
  br: string,
  outerCaps: number,
  brCaps: number,
  totalCaps: number,
  brNames: Set<string>,
  hasNamed: boolean
): string {
  const len = br.length;
  let out = "";
  let i = 0;
  while (i < len) {
    const c = br.charCodeAt(i);
    if (c === 91) {
      const s = i++;
      while (i < len && br.charCodeAt(i) !== 93) i += br.charCodeAt(i) === 92 ? 2 : 1;
      if (i < len) i++;
      out += br.slice(s, i);
      continue;
    }
    if (c === 92 && i + 1 < len) {
      const n = br.charCodeAt(i + 1);
      if (n >= 49 && n <= 57 && totalCaps > 0) {
        let dec = n - 48;
        let j = i + 2;
        while (j < len) {
          const d = br.charCodeAt(j);
          if (d < 48 || d > 57) break;
          if (dec <= totalCaps) dec = dec * 10 + (d - 48);
          j++;
        }
        if (dec <= totalCaps) {
          out += dec > outerCaps && dec <= outerCaps + brCaps ? `(?:\\${dec - outerCaps})` : "(?:)";
          i = j;
          continue;
        }
      }
      if (n === 107 && hasNamed && i + 2 < len && br.charCodeAt(i + 2) === 60) {
        const end = skipNamedCapture(br, i + 2);
        if (end > 0) {
          const name = normalizeGroupName(br.slice(i + 3, end - 1));
          out += brNames.has(name) ? br.slice(i, end) : "(?:)";
          i = end;
          continue;
        }
      }
      out += br.slice(i, i + 2);
      i += 2;
      continue;
    }
    out += br[i]!;
    i++;
  }
  return out;
}

function hasUnescapedEndAnchor(src: string): boolean {
  const len = src.length;
  if (len < 2 || src.charCodeAt(0) !== 94 || src.charCodeAt(len - 1) !== 36) return false;
  let bs = 0;
  for (let i = len - 2; i >= 0 && src.charCodeAt(i) === 92; i--) bs++;
  return (bs & 1) === 0;
}

// peel redundant outer groups and split top-level alternations so backreference-bearing branches still isolate ReDoS prefixes
function splitBackrefBranches(src: string): { test(input: string): boolean }[] | null {
  const len = src.length;
  if (len < 3 || !hasUnescapedEndAnchor(src)) return null;
  let body = src.slice(1, len - 1);
  let outerCaps = 0;
  let peeled = false;
  while (body.length >= 2 && body.charCodeAt(0) === 40 && body.charCodeAt(body.length - 1) === 41) {
    let depth = 0;
    let spansAll = true;
    for (let i = 0; i < body.length; ) {
      const ch = body.charCodeAt(i);
      if (ch === 92) {
        i += 2;
        continue;
      }
      if (ch === 91) {
        i++;
        while (i < body.length && body.charCodeAt(i) !== 93) i += body.charCodeAt(i) === 92 ? 2 : 1;
        i++;
        continue;
      }
      if (ch === 40) depth++;
      else if (ch === 41) {
        depth--;
        if (depth === 0 && i < body.length - 1) {
          spansAll = false;
          break;
        }
      }
      i++;
    }
    if (!spansAll || depth !== 0) break;
    if (body.charCodeAt(1) === 63) {
      if (body.charCodeAt(2) === 58) {
        body = body.slice(3, -1);
        peeled = true;
        continue;
      }
      if (body.charCodeAt(2) === 60) {
        const end = skipNamedCapture(body, 2);
        if (end > 0) {
          body = body.slice(end, -1);
          outerCaps++;
          peeled = true;
          continue;
        }
      }
      break;
    }
    body = body.slice(1, -1);
    outerCaps++;
    peeled = true;
  }

  const branches: string[] = [];
  let start = 0;
  let depth = 0;
  for (let i = 0; i < body.length; ) {
    const ch = body.charCodeAt(i);
    if (ch === 92) {
      i += 2;
      continue;
    }
    if (ch === 91) {
      i++;
      while (i < body.length && body.charCodeAt(i) !== 93) i += body.charCodeAt(i) === 92 ? 2 : 1;
      i++;
      continue;
    }
    if (ch === 40) depth++;
    else if (ch === 41) depth--;
    else if (ch === 124 && depth === 0) {
      branches.push(body.slice(start, i));
      start = i + 1;
    }
    i++;
  }
  branches.push(body.slice(start));
  if (branches.length < 2 && !peeled) return null;

  const { captures: totalCaps, hasNamed } = scanCaptureInfo(src);
  const matchers: { test(input: string): boolean }[] = [];
  for (let idx = 0; idx < branches.length; idx++) {
    const br = branches[idx]!;
    const brCaps = scanCaptureInfo(br).captures;
    const brNames = hasNamed ? collectCaptureNames(br) : new Set<string>();
    const rewritten = rewriteBranchBackrefs(br, outerCaps, brCaps, totalCaps, brNames, hasNamed);
    outerCaps += brCaps;
    const pre = peeled || idx === 0 ? "^" : "^[\\s\\S]*";
    const suf = peeled || idx === branches.length - 1 ? "$" : "[\\s\\S]*$";
    const brSrc = `${pre}${rewritten}${suf}`;
    if (brSrc === src) return null;
    try {
      matchers.push(makeTemplateMatcher(new RegExp(brSrc), brSrc, brSrc));
    } catch {
      return null;
    }
  }
  return matchers;
}

// sound [min, max] char-length bounds for a midSrc fragment, using [0, capMax] for backreferences
function measureRegexBounds(seg: string, captures: number, hasNamed: boolean): [number, number] {
  const len = seg.length;
  const capMax: number[] = [];
  const namedMax = new Map<string, number>();
  let nextCap = 0;
  let i = 0;
  let overflow = false;

  function parseAlt(depth: number): [number, number] {
    if (depth > NFA_MAX_DEPTH) {
      overflow = true;
      i = len;
      return [0, Number.POSITIVE_INFINITY];
    }
    let min = Number.POSITIVE_INFINITY;
    let max = 0;
    while (true) {
      const [sMin, sMax] = parseSeq(depth + 1);
      if (sMin < min) min = sMin;
      if (sMax > max) max = sMax;
      if (i < len && seg.charCodeAt(i) === 124) {
        i++;
        continue;
      }
      break;
    }
    return [min === Number.POSITIVE_INFINITY ? 0 : min, max];
  }

  function parseSeq(depth: number): [number, number] {
    let min = 0;
    let max = 0;
    while (i < len) {
      const c = seg.charCodeAt(i);
      if (c === 124 || c === 41) break;
      let aMin = 1;
      let aMax = 1;
      if (c === 94 || c === 36) {
        i++;
        aMin = 0;
        aMax = 0;
      } else if (c === 91) {
        i++;
        while (i < len && seg.charCodeAt(i) !== 93) i += seg.charCodeAt(i) === 92 ? 2 : 1;
        if (i < len) i++;
      } else if (c === 92) {
        const n = i + 1 < len ? seg.charCodeAt(i + 1) : 0;
        if (n >= 49 && n <= 57 && captures > 0) {
          let dec = n - 48;
          let j = i + 2;
          while (j < len) {
            const d = seg.charCodeAt(j);
            if (d < 48 || d > 57) break;
            if (dec <= captures) dec = dec * 10 + (d - 48);
            j++;
          }
          if (dec <= captures) {
            i = j;
            aMin = 0;
            aMax = capMax[dec] !== undefined ? capMax[dec]! : Number.POSITIVE_INFINITY;
          } else {
            const esc = parseNfaEscape(seg, i + 1, false, captures, hasNamed, true);
            i = esc ? esc.next : i + 2;
          }
        } else if (n === 107 && hasNamed && i + 2 < len && seg.charCodeAt(i + 2) === 60) {
          const end = skipNamedCapture(seg, i + 2);
          if (end > 0) {
            const name = normalizeGroupName(seg.slice(i + 3, end - 1));
            i = end;
            aMin = 0;
            aMax = namedMax.has(name) ? namedMax.get(name)! : Number.POSITIVE_INFINITY;
          } else {
            i += 2;
          }
        } else if (n === 98 || n === 66) {
          i += 2;
          aMin = 0;
          aMax = 0;
        } else {
          const esc = parseNfaEscape(seg, i + 1, false, captures, hasNamed, true);
          i = esc ? esc.next : i + 2;
        }
      } else if (c === 40) {
        i++;
        let capId = 0;
        let capName: string | undefined;
        let zeroWidth = false;
        if (i < len && seg.charCodeAt(i) === 63) {
          i++;
          const n = i < len ? seg.charCodeAt(i) : 0;
          if (n === 58) {
            i++;
          } else if (n === 61 || n === 33) {
            i++;
            zeroWidth = true;
          } else if (n === 60) {
            const after = i + 1 < len ? seg.charCodeAt(i + 1) : 0;
            if (after === 61 || after === 33) {
              i += 2;
              zeroWidth = true;
            } else {
              const end = skipNamedCapture(seg, i);
              if (end > 0) {
                capId = ++nextCap;
                capName = normalizeGroupName(seg.slice(i + 1, end - 1));
                i = end;
              }
            }
          } else {
            const mod = parseModifierGroup(seg, i);
            if (mod) i = mod.next;
          }
        } else {
          capId = ++nextCap;
        }
        const [gMin, gMax] = parseAlt(depth + 1);
        if (i < len && seg.charCodeAt(i) === 41) i++;
        if (capId > 0) {
          capMax[capId] = gMax;
          if (capName !== undefined) {
            const prev = namedMax.get(capName);
            namedMax.set(capName, prev !== undefined && prev > gMax ? prev : gMax);
          }
        }
        if (zeroWidth) {
          aMin = 0;
          aMax = 0;
        } else {
          aMin = gMin;
          aMax = gMax;
        }
      } else {
        i++;
      }
      if (i < len) {
        const q = seg.charCodeAt(i);
        let lo = 1;
        let hi = 1;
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
          const bq = tryParseBraceQuant(seg, i);
          if (bq) {
            lo = bq.lo;
            hi = bq.hi;
            i = bq.next;
          }
        }
        if (lo !== 1 || hi !== 1) {
          if (i < len && seg.charCodeAt(i) === 63) i++;
          aMin = lo === 0 ? 0 : lo * aMin;
          aMax = hi === -1 ? (aMax === 0 ? 0 : Number.POSITIVE_INFINITY) : hi === 0 ? 0 : hi * aMax;
        }
      }
      min += aMin;
      max += aMax;
    }
    return [min, max];
  }

  const res = parseAlt(0);
  return overflow ? [0, Number.POSITIVE_INFINITY] : res;
}

// split top-level ^...$ sequence into atomic regex units when there is no top-level alternation
function splitTopLevelUnits(src: string, captures: number, hasNamed: boolean): string[] | null {
  const len = src.length;
  if (!hasUnescapedEndAnchor(src)) return null;
  const units: string[] = [];
  let i = 1;
  const end = len - 1;
  while (i < end) {
    const start = i;
    const c = src.charCodeAt(i);
    if (c === 124 || c === 41) return null;
    if (c === 92) {
      const esc = parseNfaEscape(src, i + 1, false, captures, hasNamed, true);
      // invalid Annex B \c returns next = i + 1 (lone '\'); consume 'c' too so midSrc never ends with a bare backslash
      const next = esc ? (esc.next === i + 1 ? i + 2 : esc.next) : -1;
      if (next < 0 || next > end) return null;
      i = next;
    } else if (c === 91) {
      i++;
      while (i < end && src.charCodeAt(i) !== 93) i += src.charCodeAt(i) === 92 ? 2 : 1;
      if (i >= end) return null;
      i++;
    } else if (c === 40) {
      let depth = 1;
      i++;
      while (i < end && depth > 0) {
        const ch = src.charCodeAt(i);
        if (ch === 92) i += 2;
        else if (ch === 91) {
          i++;
          while (i < end && src.charCodeAt(i) !== 93) i += src.charCodeAt(i) === 92 ? 2 : 1;
          i++;
        } else {
          if (ch === 40) depth++;
          else if (ch === 41) depth--;
          i++;
        }
      }
      if (depth !== 0) return null;
    } else {
      i++;
    }
    if (i < end) {
      const q = src.charCodeAt(i);
      if (q === 42 || q === 43 || q === 63) {
        i++;
        if (i < end && src.charCodeAt(i) === 63) i++;
      } else if (q === 123) {
        const bq = tryParseBraceQuant(src, i);
        if (bq && bq.next <= end) {
          i = bq.next;
          if (i < end && src.charCodeAt(i) === 63) i++;
        }
      }
    }
    units.push(src.slice(start, i));
  }
  return units.length >= 2 ? units : null;
}

// returns -1 if a named backreference is present, >0 for the highest numeric backreference, or 0 if none
function scanUnitBackref(seg: string, captures: number, hasNamed: boolean): number {
  const len = seg.length;
  let max = 0;
  for (let i = 0; i < len; ) {
    const c = seg.charCodeAt(i);
    if (c === 91) {
      i++;
      while (i < len && seg.charCodeAt(i) !== 93) i += seg.charCodeAt(i) === 92 ? 2 : 1;
      i++;
      continue;
    }
    if (c === 92 && i + 1 < len) {
      const n = seg.charCodeAt(i + 1);
      if (n >= 49 && n <= 57 && captures > 0) {
        let dec = n - 48;
        let j = i + 2;
        while (j < len) {
          const d = seg.charCodeAt(j);
          if (d < 48 || d > 57) break;
          if (dec <= captures) dec = dec * 10 + (d - 48);
          j++;
        }
        if (dec <= captures && dec > max) max = dec;
        i = j;
        continue;
      }
      if (n === 107 && hasNamed && i + 2 < len && seg.charCodeAt(i + 2) === 60) return -1;
      i += 2;
      continue;
    }
    i++;
  }
  return max;
}

function hasBoundaryAssert(seg: string): boolean {
  const len = seg.length;
  for (let i = 0; i < len; ) {
    const c = seg.charCodeAt(i);
    if (c === 91) {
      i++;
      while (i < len && seg.charCodeAt(i) !== 93) i += seg.charCodeAt(i) === 92 ? 2 : 1;
      i++;
      continue;
    }
    if (c === 94 || c === 36) return true;
    if (c === 92 && i + 1 < len) {
      const n = seg.charCodeAt(i + 1);
      if (n === 98 || n === 66) return true;
      i += 2;
      continue;
    }
    if (c === 40 && i + 2 < len && seg.charCodeAt(i + 1) === 63) {
      const n = seg.charCodeAt(i + 2);
      if (n === 61 || n === 33) return true;
      if (n === 60 && i + 3 < len && (seg.charCodeAt(i + 3) === 61 || seg.charCodeAt(i + 3) === 33)) return true;
    }
    i++;
  }
  return false;
}

// sound non-empty leading (rev=false) or trailing (rev=true) character class for an AST, or null if unconstrained
function nodeEdgeClass(root: NfaNode, rev: boolean): Uint16Array | null {
  function walk(node: NfaNode, depth: number): { ranges: number[]; nullable: boolean } | null {
    if (depth > NFA_MAX_DEPTH) return null;
    if (node.k === 0) return { ranges: [node.c, node.c], nullable: false };
    if (node.k === 1) return null;
    if (node.k === 2) {
      const r = node.r;
      if (r.length === 2 && r[0] === 0 && r[1] === 0xffff) return null;
      return { ranges: Array.from(r), nullable: false };
    }
    if (node.k === 3 || node.k === 7) return { ranges: [], nullable: true };
    if (node.k === 4) {
      const ranges: number[] = [];
      const a = node.a;
      for (let idx = rev ? a.length - 1 : 0; rev ? idx >= 0 : idx < a.length; idx += rev ? -1 : 1) {
        const c = walk(a[idx]!, depth + 1);
        if (!c) return null;
        for (let j = 0; j < c.ranges.length; j++) ranges.push(c.ranges[j]!);
        if (!c.nullable) return { ranges, nullable: false };
      }
      return { ranges, nullable: true };
    }
    if (node.k === 5) {
      const ranges: number[] = [];
      let nullable = false;
      for (let i = 0; i < node.b.length; i++) {
        const c = walk(node.b[i]!, depth + 1);
        if (!c) return null;
        for (let j = 0; j < c.ranges.length; j++) ranges.push(c.ranges[j]!);
        if (c.nullable) nullable = true;
      }
      return { ranges, nullable };
    }
    if (node.hi === 0) return { ranges: [], nullable: true };
    const inner = walk(node.x, depth + 1);
    if (!inner) return null;
    return { ranges: inner.ranges, nullable: node.lo === 0 || inner.nullable };
  }
  const res = walk(root, 0);
  if (!res) return null;
  const norm = normalizeRanges(res.ranges, false);
  return norm.length === 2 && norm[0] === 0 && norm[1] === 0xffff ? null : norm;
}

function extractLiteralChars(node: NfaNode, out: number[], depth = 0): boolean {
  if (depth > NFA_MAX_DEPTH) return false;
  if (node.k === 0) {
    out.push(node.c);
    return true;
  }
  if (node.k === 4) {
    for (let i = 0; i < node.a.length; i++) {
      if (!extractLiteralChars(node.a[i]!, out, depth + 1)) return false;
    }
    return true;
  }
  return false;
}

function fixedNodeLen(node: NfaNode, depth = 0): number {
  if (depth > NFA_MAX_DEPTH) return -1;
  if (node.k === 0 || node.k === 1) return 1;
  if (node.k === 2) return node.r.length === 0 ? -1 : 1;
  if (node.k === 3 || node.k === 7) return 0;
  if (node.k === 4) {
    let sum = 0;
    for (let i = 0; i < node.a.length; i++) {
      const l = fixedNodeLen(node.a[i]!, depth + 1);
      if (l < 0) return -1;
      sum += l;
    }
    return sum;
  }
  if (node.k === 5) {
    if (node.b.length === 0) return -1;
    const first = fixedNodeLen(node.b[0]!, depth + 1);
    if (first < 0) return -1;
    for (let i = 1; i < node.b.length; i++) {
      if (fixedNodeLen(node.b[i]!, depth + 1) !== first) return -1;
    }
    return first;
  }
  if (node.lo !== node.hi || node.lo > NFA_MAX_STATES) return -1;
  if (node.lo === 0) return 0;
  const inner = fixedNodeLen(node.x, depth + 1);
  return inner < 0 ? -1 : node.lo * inner;
}

function classSpan(r: Uint16Array): number {
  let n = 0;
  for (let i = 0; i < r.length; i += 2) n += r[i + 1]! - r[i]! + 1;
  return n;
}

// sound character classes that must appear at least once in every match of root (up to 2 narrowest)
function nodeRequiredClasses(root: NfaNode): Uint16Array[] {
  function walk(node: NfaNode, depth: number): Uint16Array[] {
    if (depth > NFA_MAX_DEPTH) return [];
    if (node.k === 0) return [new Uint16Array([node.c, node.c])];
    if (node.k === 1 || node.k === 3 || node.k === 7) return [];
    if (node.k === 2) return node.r.length === 2 && node.r[0] === 0 && node.r[1] === 0xffff ? [] : [node.r];
    if (node.k === 4) {
      const out: Uint16Array[] = [];
      for (let i = 0; i < node.a.length; i++) {
        const sub = walk(node.a[i]!, depth + 1);
        for (let j = 0; j < sub.length; j++) out.push(sub[j]!);
      }
      return out;
    }
    if (node.k === 5) {
      if (node.b.length === 0) return [];
      const unionRaw: number[] = [];
      for (let i = 0; i < node.b.length; i++) {
        const sub = walk(node.b[i]!, depth + 1);
        if (sub.length === 0) return [];
        let best = sub[0]!;
        let bestSpan = classSpan(best);
        for (let j = 1; j < sub.length; j++) {
          const sp = classSpan(sub[j]!);
          if (sp < bestSpan) {
            best = sub[j]!;
            bestSpan = sp;
          }
        }
        for (let k = 0; k < best.length; k++) unionRaw.push(best[k]!);
      }
      const norm = normalizeRanges(unionRaw, false);
      return norm.length === 2 && norm[0] === 0 && norm[1] === 0xffff ? [] : [norm];
    }
    return node.lo >= 1 ? walk(node.x, depth + 1) : [];
  }
  const all = walk(root, 0);
  if (all.length <= 1) return all;
  all.sort((a, b) => classSpan(a) - classSpan(b));
  const picked: Uint16Array[] = [all[0]!];
  for (let i = 1; i < all.length && picked.length < 2; i++) {
    const cur = all[i]!;
    const prev = picked[0]!;
    if (cur.length === prev.length && cur.every((v, idx) => v === prev[idx])) continue;
    picked.push(cur);
  }
  return picked;
}

// recognize unquantified (G)<fixed-sep>\1 or (?<name>G)<fixed-sep>\k<name> so nested quantifiers inside G stay linear
function tryBuildDoubleMatch(
  midSrc: string,
  captures: number,
  hasNamed: boolean
): { dbl: DoubleMatch; gAst: NfaNode; sepAst: NfaNode | null } | null {
  const units = splitTopLevelUnits(`^${midSrc}$`, captures, hasNamed);
  if (!units || units.length < 2) return null;
  const u0 = units[0]!;
  const uLast = units[units.length - 1]!;
  if (u0.length < 2 || u0.charCodeAt(0) !== 40 || u0.charCodeAt(u0.length - 1) !== 41) return null;
  let depth = 0;
  for (let i = 0; i < u0.length; ) {
    const ch = u0.charCodeAt(i);
    if (ch === 92) {
      i += 2;
      continue;
    }
    if (ch === 91) {
      i++;
      while (i < u0.length && u0.charCodeAt(i) !== 93) i += u0.charCodeAt(i) === 92 ? 2 : 1;
      i++;
      continue;
    }
    if (ch === 40) depth++;
    else if (ch === 41) {
      depth--;
      if (depth === 0 && i < u0.length - 1) return null;
    }
    i++;
  }
  if (depth !== 0) return null;
  let capName: string | null = null;
  let gBody: string;
  if (u0.charCodeAt(1) === 63) {
    if (u0.charCodeAt(2) !== 60) return null;
    const end = skipNamedCapture(u0, 2);
    if (end < 0) return null;
    capName = normalizeGroupName(u0.slice(3, end - 1));
    gBody = u0.slice(end, -1);
  } else {
    gBody = u0.slice(1, -1);
  }
  const refMatches =
    uLast === "\\1" ||
    (capName !== null &&
      uLast.startsWith("\\k<") &&
      skipNamedCapture(uLast, 2) === uLast.length &&
      normalizeGroupName(uLast.slice(3, -1)) === capName);
  if (!refMatches) return null;
  if (scanUnitBackref(gBody, captures, hasNamed) !== 0 || hasBoundaryAssert(gBody)) return null;
  let sepSrc = "";
  for (let idx = 1; idx < units.length - 1; idx++) {
    const u = units[idx]!;
    if (scanCaptureInfo(u).captures > 0 || scanUnitBackref(u, captures, hasNamed) !== 0 || hasBoundaryAssert(u)) {
      return null;
    }
    sepSrc += u;
  }
  let sepAst: NfaNode | null = null;
  let sepLen = 0;
  let sep: string | null = "";
  let sepMatcher: { test(input: string): boolean } | null = null;
  if (sepSrc.length > 0) {
    sepAst = parseTemplateNFA(sepSrc);
    if (!sepAst) return null;
    sepLen = fixedNodeLen(sepAst);
    if (sepLen < 0) return null;
    const sepCodes: number[] = [];
    if (extractLiteralChars(sepAst, sepCodes)) {
      let lit = "";
      for (let k = 0; k < sepCodes.length; k++) lit += String.fromCharCode(sepCodes[k]!);
      sep = lit;
    } else {
      sep = null;
      const sWrapped = `^(?:${sepSrc})$`;
      try {
        sepMatcher = makeTemplateMatcher(new RegExp(sWrapped), sWrapped, sWrapped);
      } catch {
        return null;
      }
    }
  }
  const gSrc = `^(?:${gBody})$`;
  const gAst = parseTemplateNFA(gSrc);
  if (!gAst) return null;
  try {
    const matcher = makeTemplateMatcher(new RegExp(gSrc), gSrc, gSrc);
    const reqClasses = nodeRequiredClasses(gAst);
    return { dbl: { matcher, sep, sepMatcher, sepLen, reqClasses }, gAst, sepAst };
  } catch {
    return null;
  }
}

function eqSubstr(input: string, a: number, b: number, n: number): boolean {
  for (let k = 0; k < n; k++) if (input.charCodeAt(a + k) !== input.charCodeAt(b + k)) return false;
  return true;
}

// isolate backreference-bearing top-level units so safe prefix and suffix parts still execute in linear NFA time
function buildBackrefSplit(src: string): BackrefSplit | null {
  const { captures, hasNamed } = scanCaptureInfo(src);
  const units = splitTopLevelUnits(src, captures, hasNamed);
  if (!units) return null;
  let firstUnsafe = -1;
  let lastUnsafe = -1;
  let firstCap = units.length;
  for (let idx = 0; idx < units.length; idx++) {
    const u = units[idx]!;
    if (firstCap === units.length && scanCaptureInfo(u).captures > 0) firstCap = idx;
    if (scanUnitBackref(u, captures, hasNamed) !== 0 || parseTemplateNFA(u) === null) {
      if (firstUnsafe < 0) firstUnsafe = idx;
      lastUnsafe = idx;
    }
  }
  if (firstUnsafe < 0) return null;
  // keep any preceding capture group inside midSrc so backreference indices stay unchanged
  if (firstCap < firstUnsafe) firstUnsafe = firstCap;

  let prefixNfa: TemplateNFA | null = null;
  if (firstUnsafe > 0) {
    const prefixSrc = `^${units.slice(0, firstUnsafe).join("")}`;
    const prefixAst = parseTemplateNFA(prefixSrc);
    const compiled = prefixAst ? compileNfaNode(prefixAst, [], { used: 0 }, true, true, -1, new Map()) : null;
    if (compiled?.anchoredStart) prefixNfa = compiled;
    else firstUnsafe = 0;
  }

  let revSuffixNfa: TemplateNFA | null = null;
  const midSrc = units.slice(firstUnsafe, lastUnsafe + 1).join("");
  if (lastUnsafe < units.length - 1 && !hasBoundaryAssert(midSrc)) {
    const suffixSrc = `${units.slice(lastUnsafe + 1).join("")}$`;
    const midInfo = scanCaptureInfo(midSrc);
    const sufInfo = scanCaptureInfo(suffixSrc);
    const midRef = scanUnitBackref(midSrc, captures, hasNamed);
    // keep any forward-referenced numeric or named capture group inside midSrc
    if (sufInfo.captures === 0 || (!sufInfo.hasNamed && midRef >= 0 && midRef <= midInfo.captures)) {
      const suffixAst = parseTemplateNFA(suffixSrc);
      const revAst = suffixAst ? reverseNfaNode(suffixAst) : null;
      if (revAst) {
        revSuffixNfa = compileNfaNode(revAst, [], { used: 0 }, false, false, -1, new Map());
      }
    }
  }

  const dblInfo =
    !revSuffixNfa && lastUnsafe < units.length - 1 ? null : tryBuildDoubleMatch(midSrc, captures, hasNamed);
  if (!prefixNfa && !revSuffixNfa && !dblInfo) return null;

  let [midMin, midMax] = measureRegexBounds(midSrc, captures, hasNamed);
  let midFirstClass: Uint16Array | null = null;
  let midLastClass: Uint16Array | null = null;
  if (dblInfo) {
    const dblMin = 2 * minNodeLen(dblInfo.gAst) + dblInfo.dbl.sepLen;
    if (dblMin > midMin) midMin = dblMin;
    const edgeAst: NfaNode = dblInfo.sepAst ? { k: 4, a: [dblInfo.gAst, dblInfo.sepAst, dblInfo.gAst] } : dblInfo.gAst;
    midFirstClass = nodeEdgeClass(edgeAst, false);
    midLastClass = nodeEdgeClass(edgeAst, true);
  } else {
    const edgeSrc = prefixNfa && !revSuffixNfa ? units.slice(firstUnsafe).join("") : midSrc;
    const midRelaxAst = parseTemplateNFA(edgeSrc, true);
    if (midRelaxAst) {
      midFirstClass = nodeEdgeClass(midRelaxAst, false);
      if (revSuffixNfa) midLastClass = nodeEdgeClass(midRelaxAst, true);
    }
  }

  try {
    if (!prefixNfa && !revSuffixNfa && dblInfo) {
      return {
        prefixNfa: null,
        revSuffixNfa: null,
        tailRe: null,
        midRe: null,
        midDouble: dblInfo.dbl,
        midFirstClass,
        midLastClass,
        midMin,
        midMax,
      };
    }
    if (prefixNfa && !revSuffixNfa) {
      return {
        prefixNfa,
        revSuffixNfa: null,
        tailRe: dblInfo ? null : new RegExp(`${units.slice(firstUnsafe).join("")}$`, "y"),
        midRe: null,
        midDouble: dblInfo ? dblInfo.dbl : null,
        midFirstClass,
        midLastClass,
        midMin,
        midMax,
      };
    }
    return {
      prefixNfa,
      revSuffixNfa,
      tailRe: null,
      midRe: dblInfo ? null : new RegExp(`^${midSrc}$`),
      midDouble: dblInfo ? dblInfo.dbl : null,
      midFirstClass,
      midLastClass,
      midMin,
      midMax,
    };
  } catch {
    return null;
  }
}

function runBackrefSplit(split: BackrefSplit, input: string): boolean | null {
  const len = input.length;
  const dbl = split.midDouble;
  const midRe = split.midRe;
  const firstCls = split.midFirstClass;
  const lastCls = split.midLastClass;
  let reqSums: Int32Array[] | null = null;
  let bestPos: number[] | null = null;
  let pReqMax = len - 1;
  let qReqMin = 1;
  if (dbl && dbl.reqClasses.length > 0) {
    reqSums = new Array<Int32Array>(dbl.reqClasses.length);
    for (let ci = 0; ci < dbl.reqClasses.length; ci++) {
      const cls = dbl.reqClasses[ci]!;
      const sum = new Int32Array(len + 1);
      let pos: number[] | null = [];
      let count = 0;
      let secondIdx = -1;
      let prevIdx = -1;
      let lastIdx = -1;
      for (let i = 0; i < len; i++) {
        if (matchNfaClass(cls, input.charCodeAt(i))) {
          count++;
          if (pos !== null) {
            if (count <= 256) pos.push(i);
            else pos = null;
          }
          if (count === 2) secondIdx = i;
          prevIdx = lastIdx;
          lastIdx = i;
        }
        sum[i + 1] = count;
      }
      if (count < 2) return false;
      if (pos !== null && (!bestPos || pos.length < bestPos.length)) bestPos = pos;
      if (prevIdx < pReqMax) pReqMax = prevIdx;
      if (secondIdx + 1 > qReqMin) qReqMin = secondIdx + 1;
      reqSums[ci] = sum;
    }
  }
  let eqCalls = 0;
  let h1: Uint32Array | null = null;
  let h2: Uint32Array | null = null;
  let p1: Uint32Array | null = null;
  let p2: Uint32Array | null = null;
  const ensureHash = (): void => {
    h1 = new Uint32Array(len + 1);
    h2 = new Uint32Array(len + 1);
    p1 = new Uint32Array(len + 1);
    p2 = new Uint32Array(len + 1);
    p1[0] = 1;
    p2[0] = 1;
    for (let i = 0; i < len; i++) {
      const c = input.charCodeAt(i) + 1;
      h1[i + 1] = (Math.imul(h1[i]!, 1315423911) + c) >>> 0;
      h2[i + 1] = (Math.imul(h2[i]!, 2654435761) + c) >>> 0;
      p1[i + 1] = Math.imul(p1[i]!, 1315423911) >>> 0;
      p2[i + 1] = Math.imul(p2[i]!, 2654435761) >>> 0;
    }
  };
  const testMid = (p: number, q: number): boolean => {
    if (dbl) {
      const sepLen = dbl.sepLen;
      const d = q - p - sepLen;
      if (d < 0 || (d & 1) !== 0) return false;
      const half = d >>> 1;
      const r = p + half + sepLen;
      if (reqSums) {
        for (let ci = 0; ci < reqSums.length; ci++) {
          const sum = reqSums[ci]!;
          const lc = sum[p + half]! - sum[p]!;
          if (lc === 0 || lc !== sum[q]! - sum[r]!) return false;
        }
      }
      if (dbl.sep !== null && sepLen > 0 && !input.startsWith(dbl.sep, p + half)) return false;
      if (dbl.sepMatcher !== null && !dbl.sepMatcher.test(input.slice(p + half, r))) return false;
      if (half > 0) {
        if (input.charCodeAt(p) !== input.charCodeAt(r)) return false;
        if (half > 1 && input.charCodeAt(p + half - 1) !== input.charCodeAt(r + half - 1)) return false;
        if (half >= 8 && ++eqCalls >= 64) {
          if (!h1) ensureHash();
          const a1 = (h1![p + half]! - Math.imul(h1![p]!, p1![half]!)) >>> 0;
          const b1 = (h1![q]! - Math.imul(h1![r]!, p1![half]!)) >>> 0;
          if (a1 !== b1) return false;
          const a2 = (h2![p + half]! - Math.imul(h2![p]!, p2![half]!)) >>> 0;
          const b2 = (h2![q]! - Math.imul(h2![r]!, p2![half]!)) >>> 0;
          if (a2 !== b2) return false;
        }
        if (!eqSubstr(input, p, r, half)) return false;
      }
      return dbl.matcher.test(input.slice(p, p + half));
    }
    return midRe!.test(input.slice(p, q));
  };
  grpWords = 0;
  try {
    if (!split.prefixNfa && !split.revSuffixNfa) return testMid(0, len);
    if (split.prefixNfa && !split.revSuffixNfa) {
      const pNfa = split.prefixNfa;
      const pCtx = pNfa.lookaheads.length > 0 ? new Array<LaState | undefined>(pNfa.lookaheads.length) : null;
      const pTable = runNfaTable(pNfa, input, len, true, 0, pCtx, true);
      if (dbl) {
        if (split.midMin === 0 && pTable[len] === 1 && testMid(len, len)) return true;
        const pLo = split.midMax === Number.POSITIVE_INFINITY ? 0 : Math.max(0, len - split.midMax);
        const pHi = len - Math.max(1, split.midMin);
        for (let p = pLo; p <= pHi; p++) {
          if (pTable[p] === 1 && (!firstCls || matchNfaClass(firstCls, input.charCodeAt(p))) && testMid(p, len)) {
            return true;
          }
        }
        return false;
      }
      const tailRe = split.tailRe!;
      for (let p = 0; p <= len; p++) {
        if (pTable[p] !== 1) continue;
        if (p < len && firstCls && !matchNfaClass(firstCls, input.charCodeAt(p))) continue;
        tailRe.lastIndex = p;
        if (tailRe.test(input)) return true;
      }
      return false;
    }
    const sNfa = split.revSuffixNfa!;
    const sCtx = sNfa.lookaheads.length > 0 ? new Array<LaState | undefined>(sNfa.lookaheads.length) : null;
    const sTable = runNfaTable(sNfa, input, len, false, 0, sCtx, true);
    if (!split.prefixNfa) {
      if (split.midMin === 0 && sTable[0] === 1 && testMid(0, 0)) return true;
      const qLo = Math.max(1, split.midMin);
      const qHi = split.midMax === Number.POSITIVE_INFINITY ? len : Math.min(len, split.midMax);
      for (let q = qLo; q <= qHi; q++) {
        if (sTable[q] === 1 && (!lastCls || matchNfaClass(lastCls, input.charCodeAt(q - 1))) && testMid(0, q)) {
          return true;
        }
      }
      return false;
    }
    const pNfa = split.prefixNfa;
    const pCtx = pNfa.lookaheads.length > 0 ? new Array<LaState | undefined>(pNfa.lookaheads.length) : null;
    const pTable = runNfaTable(pNfa, input, len, true, 0, pCtx, true);
    const minLen = split.midMin;
    const maxLen = split.midMax;
    if (minLen === 0 && testMid(0, 0)) {
      for (let p = 0; p <= len; p++) if (pTable[p] === 1 && sTable[p] === 1) return true;
    }
    const ps: number[] = [];
    for (let p = 0; p <= pReqMax; p++) {
      if (pTable[p] === 1 && (!firstCls || matchNfaClass(firstCls, input.charCodeAt(p)))) ps.push(p);
    }
    if (ps.length === 0) return false;
    const qs: number[] = [];
    for (let q = qReqMin; q <= len; q++) {
      if (sTable[q] === 1 && (!lastCls || matchNfaClass(lastCls, input.charCodeAt(q - 1)))) qs.push(q);
    }
    if (qs.length === 0) return false;
    const effMin = Math.max(1, minLen);
    if (dbl && bestPos) {
      // first required-class match inside left half fixes period = bestPos[b] - bestPos[a] = half + sepLen
      const sepLen = dbl.sepLen;
      let a = 0;
      for (let pi = 0; pi < ps.length; pi++) {
        const p = ps[pi]!;
        const qLo = p + effMin;
        if (qLo > len) break;
        while (a < bestPos.length && bestPos[a]! < p) a++;
        if (a + 1 >= bestPos.length) break;
        const firstReq = bestPos[a]!;
        const qHi = maxLen === Number.POSITIVE_INFINITY ? len : Math.min(len, p + maxLen);
        for (let b = a + 1; b < bestPos.length; b++) {
          const period = bestPos[b]! - firstReq;
          const half = period - sepLen;
          if (half < 1 || p + half <= firstReq) continue;
          const q = p + 2 * period - sepLen;
          if (q > qHi) break;
          if (
            q >= qLo &&
            sTable[q] === 1 &&
            (!lastCls || matchNfaClass(lastCls, input.charCodeAt(q - 1))) &&
            testMid(p, q)
          ) {
            return true;
          }
        }
      }
      return false;
    }
    let qStart = 0;
    for (let pi = 0; pi < ps.length; pi++) {
      const p = ps[pi]!;
      const qLo = p + effMin;
      if (qLo > len) break;
      while (qStart < qs.length && qs[qStart]! < qLo) qStart++;
      const qHi = maxLen === Number.POSITIVE_INFINITY ? len : Math.min(len, p + maxLen);
      for (let qi = qStart; qi < qs.length; qi++) {
        const q = qs[qi]!;
        if (q > qHi) break;
        if (testMid(p, q)) return true;
      }
    }
    return false;
  } catch (e) {
    if (e === NFA_GRP_OVERFLOW) return null;
    throw e;
  }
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
  let failedBound = Number.POSITIVE_INFINITY;
  let relaxedNfa: TemplateNFA | null | undefined;
  let prefixSplit: { prefixNfa: TemplateNFA; tailRe: RegExp } | null | undefined;
  let backrefBranches: { test(input: string): boolean }[] | null | undefined;
  let backrefSplit: BackrefSplit | null | undefined;
  let minAstLen: number | undefined;
  let vecSubNfas: WeakMap<NfaNode, TemplateNFA | null> | undefined;
  let vecRevNfas: WeakMap<NfaNode, TemplateNFA | null> | undefined;
  const getFallback = (): RegExp => {
    if (!fallback) fallback = fast === source ? pattern : new RegExp(`^${fast}$`);
    return fallback;
  };
  const runFallback = (input: string): boolean => {
    if (ast) {
      if (minAstLen === undefined) minAstLen = minNodeLen(ast);
      if (input.length < minAstLen) return false;
      if (relaxedNfa === undefined) {
        const relaxed = relaxNfaNode(ast);
        relaxedNfa = relaxed ? compileNfaNode(relaxed, [], { used: 0 }, true, true, -1, new Map()) : null;
        if (!relaxedNfa) {
          const full = relaxNfaNode(ast, 0, true);
          relaxedNfa = full ? compileNfaNode(full, [], { used: 0 }, true, true, -1, new Map()) : null;
        }
      }
      if (relaxedNfa && runTemplateNFA(relaxedNfa, input) === false) return false;
      const matRes = evalAstMatrix(ast, input);
      if (matRes !== null) return matRes;
      if (!vecSubNfas) vecSubNfas = new WeakMap();
      if (!vecRevNfas) vecRevNfas = new WeakMap();
      const vecRes = evalAstVec(ast, input, vecSubNfas, vecRevNfas);
      if (vecRes !== null) return vecRes;
      if (prefixSplit === undefined) prefixSplit = buildPrefixSplit(ast);
      if (prefixSplit) {
        const { prefixNfa, tailRe } = prefixSplit;
        const len = input.length;
        const laCtx =
          prefixNfa.lookaheads.length > 0 ? new Array<LaState | undefined>(prefixNfa.lookaheads.length) : null;
        grpWords = 0;
        try {
          const table = runNfaTable(prefixNfa, input, len, true, 0, laCtx, true);
          for (let p = 0; p <= len; p++) {
            if (table[p] === 1) {
              tailRe.lastIndex = p;
              if (tailRe.test(input)) return true;
            }
          }
          return false;
        } catch (e) {
          if (e !== NFA_GRP_OVERFLOW) throw e;
        }
      }
    } else {
      if (relaxedNfa === undefined) {
        const rAst = parseTemplateNFA(src, true);
        const relaxed = rAst ? relaxNfaNode(rAst) : null;
        relaxedNfa = relaxed ? compileNfaNode(relaxed, [], { used: 0 }, true, true, -1, new Map()) : null;
      }
      if (relaxedNfa && runTemplateNFA(relaxedNfa, input) === false) return false;
      if (backrefBranches === undefined) backrefBranches = splitBackrefBranches(src);
      if (backrefBranches) {
        for (let i = 0; i < backrefBranches.length; i++) {
          if (backrefBranches[i]!.test(input)) return true;
        }
        return false;
      }
      if (backrefSplit === undefined) backrefSplit = buildBackrefSplit(src);
      if (backrefSplit) {
        const res = runBackrefSplit(backrefSplit, input);
        if (res !== null) return res;
      }
    }
    return getFallback().test(input);
  };
  const runOrFallback = (nfa: TemplateNFA, input: string): boolean => {
    const res = runTemplateNFA(nfa, input);
    return res !== null ? res : runFallback(input);
  };
  const matcher = {
    test(input: string): boolean {
      if (compiled !== undefined) {
        return compiled instanceof RegExp ? compiled.test(input) : runOrFallback(compiled, input);
      }
      if (ast === undefined) {
        const meta = { rewritten: false };
        ast = parseTemplateNFA(src, false, meta);
        if (!ast) {
          return runFallback(input);
        }
        if (fast === source && !meta.rewritten && isLl1Safe(ast)) {
          compiled = pattern;
          ast = undefined;
          matcher.test = (s: string) => pattern.test(s);
          return pattern.test(input);
        }
        const nfa = compileNfaNode(ast, [], { used: 0 }, true, true, -1, new Map());
        if (nfa) {
          compiled = nfa;
          if (nfa.groupRepeats.length === 0 && nfa.lookaheads.length === 0) {
            ast = undefined;
            matcher.test = (s: string) => runOrFallback(nfa, s);
          }
          return runOrFallback(nfa, input);
        }
      }
      if (!ast) return runFallback(input);
      // unbounded unroll hit state cap; clamp group repeats to a power-of-2 input bound
      const len = input.length;
      if (boundedNfa && len <= boundedBound) return runOrFallback(boundedNfa, input);
      if (len >= failedBound) return runFallback(input);
      let bound = 64;
      while (bound < len) bound *= 2;
      if (bound < failedBound) {
        const nfa = compileNfaNode(ast!, [], { used: 0 }, true, true, bound, new Map());
        if (nfa) {
          boundedBound = bound;
          boundedNfa = nfa;
          return runOrFallback(nfa, input);
        }
        failedBound = bound;
      }
      if (len < bound) {
        const exact = compileNfaNode(ast!, [], { used: 0 }, true, true, len, new Map());
        if (exact) {
          boundedBound = len;
          boundedNfa = exact;
          return runOrFallback(exact, input);
        }
        if (len < failedBound) failedBound = len;
      }
      return runFallback(input);
    },
  };
  return matcher;
}
