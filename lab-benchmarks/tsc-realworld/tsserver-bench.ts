import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

interface TsServerResponse {
  seq: number;
  type: "response" | "event";
  command?: string;
  request_seq?: number;
  success?: boolean;
  message?: string;
  body?: unknown;
}

interface QuickInfoBody {
  kind: string;
  displayString: string;
  documentation: string;
}

interface CompletionEntry {
  name: string;
  kind: string;
}

interface CompletionInfoBody {
  isMemberCompletion: boolean;
  entries: CompletionEntry[];
}

interface DefinitionSpan {
  file: string;
}

interface ProjectInfoBody {
  configFileName: string;
}

interface AnchorSpec {
  file: string;
  anchor: string;
  token: string;
  tokenOffset?: number;
}

interface HoverProbeSpec extends AnchorSpec {
  name: string;
  expectSubstring: string;
  rejectPattern?: RegExp;
}

interface CompletionProbeSpec {
  name: string;
  file: string;
  mode: "in-place" | "eof-insert";
  anchor?: string;
  afterText?: string;
  insertSnippet?: string;
  cursorMarker?: string;
  minEntries: number;
  expectEntries: string[];
}

interface ProbeTiming {
  name: string;
  file: string;
  coldMs: number;
  warmMs: number;
  meta: number;
}

interface RunSummary {
  projectLoadMs: number;
  hovers: ProbeTiming[];
  completions: ProbeTiming[];
  totalHoverColdMs: number;
  totalHoverWarmMs: number;
  totalCompletionColdMs: number;
  totalCompletionWarmMs: number;
  totalInteractiveMs: number;
  resolvedZodFile: string;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const TSSERVER_JS = path.join(REPO_ROOT, "node_modules", "typescript", "lib", "tsserver.js");

const args = process.argv.slice(2);
const builtMode = args.includes("--built");
const jsonMode = args.includes("--json");

function readNumberFlag(flag: string, fallback: number): number {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    let raw: string | undefined;
    if (arg === flag && i + 1 < args.length) raw = args[i + 1];
    else if (arg.startsWith(`${flag}=`)) raw = arg.slice(flag.length + 1);
    if (raw !== undefined) {
      const val = Number(raw);
      return Number.isFinite(val) && val >= 1 ? Math.floor(val) : fallback;
    }
  }
  return fallback;
}

const RUNS = readNumberFlag("--runs", 3);
const WARM_REPEATS = readNumberFlag("--warm", 2);

if (!existsSync(TSSERVER_JS)) {
  throw new Error(`tsserver not found at ${TSSERVER_JS}`);
}
if (builtMode) {
  const builtDecl = path.join(REPO_ROOT, "packages", "zod", "v4", "index.d.ts");
  if (!existsSync(builtDecl)) {
    throw new Error(`Built declarations missing at ${builtDecl}. Run \`nub run build\` first.`);
  }
}

function toTsPath(filePath: string): string {
  return path.resolve(filePath).replace(/\\/g, "/");
}

function findTokenPos(
  source: string,
  anchor: string,
  token: string,
  tokenOffset = 0
): { line: number; offset: number } {
  const anchorIdx = source.indexOf(anchor);
  if (anchorIdx === -1) {
    throw new Error(`Anchor not found: ${JSON.stringify(anchor)}`);
  }
  if (source.indexOf(anchor, anchorIdx + 1) !== -1) {
    throw new Error(`Anchor is not unique: ${JSON.stringify(anchor)}`);
  }
  const relIdx = anchor.indexOf(token);
  if (relIdx === -1) {
    throw new Error(`Token ${JSON.stringify(token)} not found in anchor ${JSON.stringify(anchor)}`);
  }
  const absIdx = anchorIdx + relIdx + tokenOffset;
  let line = 1;
  let lastNewline = -1;
  for (let i = 0; i < absIdx; i++) {
    if (source.charCodeAt(i) === 10) {
      line++;
      lastNewline = i;
    }
  }
  return { line, offset: absIdx - lastNewline };
}

function getEndPos(source: string): { line: number; offset: number } {
  const lines = source.split("\n");
  const lastLine = lines[lines.length - 1] ?? "";
  return { line: lines.length, offset: lastLine.length + 1 };
}

const HOVER_PROBES: HoverProbeSpec[] = [
  {
    name: "api-router.AppRouter",
    file: "src/api-router.ts",
    anchor: "export const AppRouter = {",
    token: "AppRouter",
    expectSubstring: "auth.login",
  },
  {
    name: "api-router.AppRouterInputs",
    file: "src/api-router.ts",
    anchor: "export type AppRouterInputs = RouterInputs<AppRouterMap>;",
    token: "AppRouterInputs",
    expectSubstring: '"auth.login":',
    rejectPattern: /=\s*RouterInputs</,
  },
  {
    name: "api-router.AppRouterOutputs",
    file: "src/api-router.ts",
    anchor: "export type AppRouterOutputs = RouterOutputs<AppRouterMap>;",
    token: "AppRouterOutputs",
    expectSubstring: '"auth.login":',
    rejectPattern: /=\s*RouterOutputs</,
  },
  {
    name: "api-router.ordersCreate.input",
    file: "src/api-router.ts",
    anchor: "customerId: input.customerId,",
    token: "input",
    expectSubstring: "totals:",
  },
  {
    name: "api-router.analyticsExport.input",
    file: "src/api-router.ts",
    anchor: "query: input,",
    token: "input",
    expectSubstring: "orgId",
  },
  {
    name: "extend-depth.Depth12Schema",
    file: "src/extend-depth.ts",
    anchor: "export const Depth12Schema = Depth11Schema.extend({",
    token: "Depth12Schema",
    expectSubstring: "ZodUUID",
  },
  {
    name: "extend-depth.Depth12OmittedSchema",
    file: "src/extend-depth.ts",
    anchor: "export const Depth12OmittedSchema = Depth12Schema.omit({",
    token: "Depth12OmittedSchema",
    expectSubstring: "ZodUUID",
  },
  {
    name: "extend-depth.Override12Schema",
    file: "src/extend-depth.ts",
    anchor: "export const Override12Schema = Override11Schema.extend({",
    token: "Override12Schema",
    expectSubstring: "k00: z.ZodNumber",
  },
  {
    name: "events.DomainEventSchema",
    file: "src/events.ts",
    anchor: 'export const DomainEventSchema = z.discriminatedUnion("type", [',
    token: "DomainEventSchema",
    expectSubstring: 'z.ZodLiteral<"user.created">',
  },
  {
    name: "users.OrganizationTreeSchema",
    file: "src/users.ts",
    anchor: "export const OrganizationTreeSchema = z.object({",
    token: "OrganizationTreeSchema",
    expectSubstring: "ZodObject<{",
  },
  {
    name: "users.UserAdminViewSchema",
    file: "src/users.ts",
    anchor: "export const UserAdminViewSchema = UserFullProfileSchema.extend({",
    token: "UserAdminViewSchema",
    expectSubstring: "ZodObject<{",
  },
  {
    name: "common.JsonValueSchema.lazy",
    file: "src/common.ts",
    anchor: "export const JsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>",
    token: "lazy",
    expectSubstring: "ZodLazy<",
  },
];

const COMPLETION_PROBES: CompletionProbeSpec[] = [
  {
    name: "api-router.createInvoice.input.",
    file: "src/api-router.ts",
    mode: "in-place",
    anchor: "totalCents: input.totalCents,",
    afterText: "input.",
    minEntries: 5,
    expectEntries: ["currency", "totalCents", "dueAt"],
  },
  {
    name: "api-router.AppRouter.",
    file: "src/api-router.ts",
    mode: "eof-insert",
    insertSnippet: "\nvoid AppRouter.|;",
    cursorMarker: "|",
    minEntries: 40,
    expectEntries: ["auth.login", "orders.create", "analytics.export"],
  },
  {
    name: "extend-depth.Depth12Schema.",
    file: "src/extend-depth.ts",
    mode: "eof-insert",
    insertSnippet: "\nvoid Depth12Schema.|;",
    cursorMarker: "|",
    minEntries: 20,
    expectEntries: ["parse", "safeParse", "extend", "omit", "pick"],
  },
  {
    name: "extend-depth.Depth12Output.",
    file: "src/extend-depth.ts",
    mode: "eof-insert",
    insertSnippet: "\nfunction __benchDepth12(v: Depth12Output) { return v.|; }",
    cursorMarker: "|",
    minEntries: 20,
    expectEntries: ["id", "f00", "f06", "f12", "createdAt"],
  },
  {
    name: "events.DomainEventSchema.",
    file: "src/events.ts",
    mode: "eof-insert",
    insertSnippet: "\nvoid DomainEventSchema.|;",
    cursorMarker: "|",
    minEntries: 15,
    expectEntries: ["parse", "safeParse", "options"],
  },
  {
    name: "users.UserAdminViewSchema.",
    file: "src/users.ts",
    mode: "eof-insert",
    insertSnippet: "\nvoid UserAdminViewSchema.|;",
    cursorMarker: "|",
    minEntries: 20,
    expectEntries: ["parse", "safeParse", "pick", "omit", "extend"],
  },
];

class TsServerClient {
  private child: ChildProcessWithoutNullStreams;
  private seq = 0;
  private buf = Buffer.alloc(0);
  private pending = new Map<
    number,
    { resolve: (res: TsServerResponse) => void; reject: (err: Error) => void; command: string }
  >();
  private stderrChunks: string[] = [];

  constructor(cwd: string) {
    this.child = spawn(process.execPath, [TSSERVER_JS, "--disableAutomaticTypingAcquisition"], {
      cwd,
      stdio: ["pipe", "pipe", "pipe"],
    });

    this.child.stdout.on("data", (chunk: Buffer) => {
      this.buf = Buffer.concat([this.buf, chunk]);
      this.drain();
    });

    this.child.stderr.on("data", (chunk: Buffer) => {
      this.stderrChunks.push(chunk.toString("utf8"));
    });

    this.child.on("error", (err) => {
      for (const [, waiter] of this.pending) {
        waiter.reject(new Error(`tsserver error while awaiting ${waiter.command}: ${err.message}`));
      }
      this.pending.clear();
    });

    this.child.on("exit", (code) => {
      for (const [, waiter] of this.pending) {
        waiter.reject(
          new Error(`tsserver exited (${String(code)}) while awaiting ${waiter.command}: ${this.stderrChunks.join("")}`)
        );
      }
      this.pending.clear();
    });
  }

  private drain(): void {
    const headerEndMarker = Buffer.from("\r\n\r\n");
    while (true) {
      const sepIdx = this.buf.indexOf(headerEndMarker);
      if (sepIdx === -1) return;
      const header = this.buf.subarray(0, sepIdx).toString("ascii");
      const match = /Content-Length:\s*(\d+)/i.exec(header);
      if (!match) {
        this.buf = this.buf.subarray(sepIdx + 4);
        continue;
      }
      const byteLen = Number(match[1]);
      const bodyStart = sepIdx + 4;
      if (this.buf.length < bodyStart + byteLen) return;
      const rawJson = this.buf.subarray(bodyStart, bodyStart + byteLen).toString("utf8");
      this.buf = this.buf.subarray(bodyStart + byteLen);

      const msg = JSON.parse(rawJson) as TsServerResponse;
      if (msg.type === "response" && typeof msg.request_seq === "number") {
        const waiter = this.pending.get(msg.request_seq);
        if (waiter) {
          this.pending.delete(msg.request_seq);
          waiter.resolve(msg);
        }
      }
    }
  }

  notify(command: string, argsObj?: Record<string, unknown>): void {
    const seq = ++this.seq;
    const payload = { seq, type: "request", command, ...(argsObj ? { arguments: argsObj } : {}) };
    this.child.stdin.write(`${JSON.stringify(payload)}\n`);
  }

  request<T>(command: string, argsObj?: Record<string, unknown>): Promise<T> {
    const seq = ++this.seq;
    const payload = { seq, type: "request", command, ...(argsObj ? { arguments: argsObj } : {}) };
    return new Promise<T>((resolve, reject) => {
      this.pending.set(seq, {
        command,
        resolve: (res) => {
          if (!res.success) {
            reject(new Error(`tsserver ${command} failed: ${res.message ?? "unknown error"}`));
            return;
          }
          resolve(res.body as T);
        },
        reject,
      });
      this.child.stdin.write(`${JSON.stringify(payload)}\n`);
    });
  }

  async close(): Promise<void> {
    if (this.child.exitCode !== null || this.child.signalCode !== null) return;
    const closed = new Promise<void>((resolve) => {
      const killTimer = setTimeout(() => {
        if (this.child.exitCode === null && this.child.signalCode === null) {
          this.child.kill("SIGKILL");
        }
        resolve();
      }, 3000);
      killTimer.unref();
      this.child.once("close", () => {
        clearTimeout(killTimer);
        resolve();
      });
    });
    this.notify("exit");
    this.child.stdin.end();
    await closed;
  }
}

function prepareProjectDir(): { projectDir: string; cleanup: () => void } {
  if (!builtMode) {
    return { projectDir: __dirname, cleanup: () => {} };
  }

  // mirror tsconfig.built.json into an external temp workspace so tsserver loads a real ConfiguredProject without mutating repo files
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), "zod-tsserver-built-"));
  const srcDest = path.join(tmpDir, "src");
  mkdirSync(srcDest, { recursive: true });
  cpSync(path.join(__dirname, "src"), srcDest, { recursive: true });

  const builtCfg = {
    compilerOptions: {
      target: "es2022",
      lib: ["es2022", "dom"],
      module: "esnext",
      moduleResolution: "bundler",
      customConditions: [],
      strict: true,
      exactOptionalPropertyTypes: false,
      noEmit: true,
      skipLibCheck: true,
      incremental: false,
      types: [],
      paths: {
        zod: [toTsPath(path.join(REPO_ROOT, "packages", "zod", "index.d.ts"))],
        "zod/v4": [toTsPath(path.join(REPO_ROOT, "packages", "zod", "v4", "index.d.ts"))],
        "zod/mini": [toTsPath(path.join(REPO_ROOT, "packages", "zod", "mini", "index.d.ts"))],
        "zod/v4/mini": [toTsPath(path.join(REPO_ROOT, "packages", "zod", "v4", "mini", "index.d.ts"))],
        "zod/v4/core": [toTsPath(path.join(REPO_ROOT, "packages", "zod", "v4", "core", "index.d.ts"))],
      },
    },
    include: ["src/**/*.ts"],
  };
  writeFileSync(path.join(tmpDir, "tsconfig.json"), `${JSON.stringify(builtCfg, null, 2)}\n`, "utf8");

  return {
    projectDir: tmpDir,
    cleanup: () => {
      rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

function median(nums: number[]): number {
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function roundMs(ms: number): number {
  return Number(ms.toFixed(2));
}

function assertNonAnyQuickInfo(probe: HoverProbeSpec, info: QuickInfoBody): void {
  const display = (info.displayString ?? "").trim();
  if (display.length === 0) {
    throw new Error(`Empty quickinfo displayString for ${probe.name}`);
  }
  if (/[:=]\s*any\s*$/.test(display) || /\bany\s*\|\s*error\b/i.test(display) || /\bZod\w+<\s*any\b/.test(display)) {
    throw new Error(`Unresolved any quickinfo for ${probe.name}: ${display}`);
  }
  if (probe.rejectPattern?.test(display)) {
    throw new Error(
      `Quickinfo failed rejectPattern ${String(probe.rejectPattern)} for ${probe.name}: ${display.slice(0, 240)}`
    );
  }
  if (!display.includes(probe.expectSubstring)) {
    throw new Error(
      `Quickinfo mismatch for ${probe.name}: expected substring ${JSON.stringify(probe.expectSubstring)}, got: ${display.slice(0, 240)}`
    );
  }
}

async function runSingleSession(projectDir: string): Promise<RunSummary> {
  const uniqueRelFiles = Array.from(
    new Set([...HOVER_PROBES.map((p) => p.file), ...COMPLETION_PROBES.map((p) => p.file)])
  );
  const sources = new Map<string, string>();
  const tsPaths = new Map<string, string>();
  for (const rel of uniqueRelFiles) {
    const abs = path.join(projectDir, rel);
    sources.set(rel, readFileSync(abs, "utf8"));
    tsPaths.set(rel, toTsPath(abs));
  }

  const client = new TsServerClient(projectDir);
  try {
    await client.request("configure", {
      hostInfo: "zod-tsserver-bench",
      preferences: {
        includeCompletionsForModuleExports: false,
        includeCompletionsWithInsertText: true,
      },
    });

    const loadStart = performance.now();
    for (const rel of uniqueRelFiles) {
      client.notify("open", { file: tsPaths.get(rel)!, scriptKindName: "TS" });
    }
    const projInfo = await client.request<ProjectInfoBody>("projectInfo", {
      file: tsPaths.get("src/api-router.ts")!,
      needFileNameList: false,
    });
    const projectLoadMs = performance.now() - loadStart;

    const expectedConfig = toTsPath(path.join(projectDir, "tsconfig.json")).toLowerCase();
    if (!projInfo.configFileName || projInfo.configFileName.toLowerCase() !== expectedConfig) {
      throw new Error(`tsserver loaded unexpected config ${projInfo.configFileName} (expected ${expectedConfig})`);
    }

    // pass 1: cold hover timings across all probes
    const hoverCold = new Map<string, { ms: number; len: number }>();
    const hoverPositions = new Map<string, { file: string; line: number; offset: number }>();
    for (const probe of HOVER_PROBES) {
      const pos = findTokenPos(sources.get(probe.file)!, probe.anchor, probe.token, probe.tokenOffset ?? 0);
      const file = tsPaths.get(probe.file)!;
      hoverPositions.set(probe.name, { file, ...pos });
      const t0 = performance.now();
      const info = await client.request<QuickInfoBody>("quickinfo", { file, line: pos.line, offset: pos.offset });
      const elapsed = performance.now() - t0;
      assertNonAnyQuickInfo(probe, info);
      hoverCold.set(probe.name, { ms: elapsed, len: info.displayString.length });
    }

    // pass 2: warm hover timings (median of WARM_REPEATS)
    const hoverWarmSamples = new Map<string, number[]>();
    for (const probe of HOVER_PROBES) hoverWarmSamples.set(probe.name, []);
    for (let r = 0; r < WARM_REPEATS; r++) {
      for (const probe of HOVER_PROBES) {
        const pos = hoverPositions.get(probe.name)!;
        const t0 = performance.now();
        const info = await client.request<QuickInfoBody>("quickinfo", pos);
        const elapsed = performance.now() - t0;
        if (!info.displayString) throw new Error(`Empty warm quickinfo for ${probe.name}`);
        hoverWarmSamples.get(probe.name)!.push(elapsed);
      }
    }

    const hovers: ProbeTiming[] = HOVER_PROBES.map((probe) => {
      const cold = hoverCold.get(probe.name)!;
      return {
        name: probe.name,
        file: probe.file,
        coldMs: roundMs(cold.ms),
        warmMs: roundMs(median(hoverWarmSamples.get(probe.name)!)),
        meta: cold.len,
      };
    });

    // pass 3: completionInfo probes (first pass = cold keystroke latency, plus WARM_REPEATS)
    const completions: ProbeTiming[] = [];
    for (const probe of COMPLETION_PROBES) {
      const src = sources.get(probe.file)!;
      const file = tsPaths.get(probe.file)!;
      let coldMs = 0;
      const warmTimes: number[] = [];
      let entryCount = 0;

      if (probe.mode === "in-place") {
        const pos = findTokenPos(src, probe.anchor!, probe.afterText!, probe.afterText!.length);
        for (let pass = 0; pass <= WARM_REPEATS; pass++) {
          const t0 = performance.now();
          const comp = await client.request<CompletionInfoBody>("completionInfo", {
            file,
            line: pos.line,
            offset: pos.offset,
            triggerKind: 2,
            triggerCharacter: ".",
          });
          const elapsed = performance.now() - t0;
          if (pass === 0) {
            validateCompletion(probe, comp);
            entryCount = comp.entries.length;
            coldMs = elapsed;
          } else {
            warmTimes.push(elapsed);
          }
        }
      } else {
        const snippet = probe.insertSnippet!;
        const markerIdx = snippet.indexOf(probe.cursorMarker!);
        if (markerIdx === -1) throw new Error(`Missing cursor marker in ${probe.name}`);
        const cleanSnippet = snippet.slice(0, markerIdx) + snippet.slice(markerIdx + probe.cursorMarker!.length);
        const endBefore = getEndPos(src);
        const afterSource = src + cleanSnippet;
        const endAfter = getEndPos(afterSource);
        const cursorPos = getEndPos(src + snippet.slice(0, markerIdx));

        // insert once to measure real edit-then-autocomplete latency, then repeat warm queries before reverting
        client.notify("change", {
          file,
          line: endBefore.line,
          offset: endBefore.offset,
          endLine: endBefore.line,
          endOffset: endBefore.offset,
          insertString: cleanSnippet,
        });

        try {
          for (let pass = 0; pass <= WARM_REPEATS; pass++) {
            const t0 = performance.now();
            const comp = await client.request<CompletionInfoBody>("completionInfo", {
              file,
              line: cursorPos.line,
              offset: cursorPos.offset,
              triggerKind: 2,
              triggerCharacter: ".",
            });
            const elapsed = performance.now() - t0;
            if (pass === 0) {
              validateCompletion(probe, comp);
              entryCount = comp.entries.length;
              coldMs = elapsed;
            } else {
              warmTimes.push(elapsed);
            }
          }
        } finally {
          client.notify("change", {
            file,
            line: endBefore.line,
            offset: endBefore.offset,
            endLine: endAfter.line,
            endOffset: endAfter.offset,
            insertString: "",
          });
        }
      }

      completions.push({
        name: probe.name,
        file: probe.file,
        coldMs: roundMs(coldMs),
        warmMs: roundMs(median(warmTimes)),
        meta: entryCount,
      });
    }

    // verify zod/v4 resolves to .d.ts in --built mode and .ts in source mode after timing passes
    const defPos = findTokenPos(
      sources.get("src/extend-depth.ts")!,
      "export const Depth00Schema = z.object({",
      "object"
    );
    const defs = await client.request<DefinitionSpan[]>("definition", {
      file: tsPaths.get("src/extend-depth.ts")!,
      line: defPos.line,
      offset: defPos.offset,
    });
    const resolvedZodFile = (defs[0]?.file ?? "").replace(/\\/g, "/");
    if (!resolvedZodFile) {
      throw new Error("Failed to resolve z.object definition via tsserver");
    }
    if (
      builtMode &&
      (!resolvedZodFile.includes("/packages/zod/v4/") ||
        resolvedZodFile.includes("/packages/zod/src/") ||
        !resolvedZodFile.endsWith(".d.ts"))
    ) {
      throw new Error(`--built mode expected /packages/zod/v4/*.d.ts resolution, got ${resolvedZodFile}`);
    }
    if (
      !builtMode &&
      (!resolvedZodFile.includes("/packages/zod/src/v4/") ||
        !resolvedZodFile.endsWith(".ts") ||
        resolvedZodFile.endsWith(".d.ts"))
    ) {
      throw new Error(`source mode expected /packages/zod/src/v4/*.ts resolution, got ${resolvedZodFile}`);
    }

    const totalHoverColdMs = roundMs(hovers.reduce((sum, h) => sum + h.coldMs, 0));
    const totalHoverWarmMs = roundMs(hovers.reduce((sum, h) => sum + h.warmMs, 0));
    const totalCompletionColdMs = roundMs(completions.reduce((sum, c) => sum + c.coldMs, 0));
    const totalCompletionWarmMs = roundMs(completions.reduce((sum, c) => sum + c.warmMs, 0));

    return {
      projectLoadMs: roundMs(projectLoadMs),
      hovers,
      completions,
      totalHoverColdMs,
      totalHoverWarmMs,
      totalCompletionColdMs,
      totalCompletionWarmMs,
      totalInteractiveMs: roundMs(projectLoadMs + totalHoverColdMs + totalCompletionColdMs),
      resolvedZodFile,
    };
  } finally {
    await client.close();
  }
}

function validateCompletion(probe: CompletionProbeSpec, comp: CompletionInfoBody): void {
  const entries = comp?.entries ?? [];
  if (entries.length < probe.minEntries) {
    throw new Error(`Completion ${probe.name} returned ${entries.length} entries (expected >= ${probe.minEntries})`);
  }
  const names = new Set(entries.map((e) => e.name));
  for (const expected of probe.expectEntries) {
    if (!names.has(expected)) {
      throw new Error(`Completion ${probe.name} missing expected entry ${JSON.stringify(expected)}`);
    }
  }
}

async function main(): Promise<void> {
  const { projectDir, cleanup } = prepareProjectDir();
  try {
    const runs: RunSummary[] = [];
    for (let i = 0; i < RUNS; i++) {
      runs.push(await runSingleSession(projectDir));
    }

    const first = runs[0]!;
    const aggregateProbes = (selector: (r: RunSummary) => ProbeTiming[]): ProbeTiming[] => {
      const base = selector(first);
      return base.map((item, idx) => ({
        name: item.name,
        file: item.file,
        coldMs: roundMs(median(runs.map((r) => selector(r)[idx]!.coldMs))),
        warmMs: roundMs(median(runs.map((r) => selector(r)[idx]!.warmMs))),
        meta: item.meta,
      }));
    };

    const summary = {
      projectLoadMs: roundMs(median(runs.map((r) => r.projectLoadMs))),
      totalHoverColdMs: roundMs(median(runs.map((r) => r.totalHoverColdMs))),
      totalHoverWarmMs: roundMs(median(runs.map((r) => r.totalHoverWarmMs))),
      totalCompletionColdMs: roundMs(median(runs.map((r) => r.totalCompletionColdMs))),
      totalCompletionWarmMs: roundMs(median(runs.map((r) => r.totalCompletionWarmMs))),
      totalInteractiveMs: roundMs(median(runs.map((r) => r.totalInteractiveMs))),
    };
    const hovers = aggregateProbes((r) => r.hovers);
    const completions = aggregateProbes((r) => r.completions);

    const report = {
      meta: {
        timestamp: new Date().toISOString(),
        node: process.version,
        platform: `${process.platform}-${process.arch}`,
        mode: builtMode ? "built" : "source",
        runs: RUNS,
        warmRepeats: WARM_REPEATS,
        resolvedZodFile: path.relative(REPO_ROOT, first.resolvedZodFile).replace(/\\/g, "/"),
      },
      summary,
      hovers,
      completions,
    };

    if (jsonMode) {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
      return;
    }

    console.log(
      `Zod v4 tsserver Hover & Autocomplete Benchmark | mode=${report.meta.mode} | runs=${RUNS} | warm=${WARM_REPEATS} | resolved=${report.meta.resolvedZodFile}\n`
    );
    console.log("Summary (median across fresh tsserver sessions):");
    const summaryRows: Array<[string, string]> = [
      ["Project load", `${summary.projectLoadMs.toFixed(2)} ms`],
      ["Hover total (cold)", `${summary.totalHoverColdMs.toFixed(2)} ms`],
      ["Hover total (warm)", `${summary.totalHoverWarmMs.toFixed(2)} ms`],
      ["Completion total (cold)", `${summary.totalCompletionColdMs.toFixed(2)} ms`],
      ["Completion total (warm)", `${summary.totalCompletionWarmMs.toFixed(2)} ms`],
      ["Interactive total", `${summary.totalInteractiveMs.toFixed(2)} ms`],
    ];
    for (const [k, v] of summaryRows) {
      console.log(`  ${k.padEnd(26)} ${v.padStart(12)}`);
    }

    console.log("\nHover (quickinfo) probes:");
    console.log(`  ${"Probe".padEnd(38)} ${"Cold ms".padStart(10)} ${"Warm ms".padStart(10)} ${"Chars".padStart(8)}`);
    for (const h of hovers) {
      console.log(
        `  ${h.name.padEnd(38)} ${h.coldMs.toFixed(2).padStart(10)} ${h.warmMs.toFixed(2).padStart(10)} ${String(h.meta).padStart(8)}`
      );
    }

    console.log("\nAutocomplete (completionInfo) probes:");
    console.log(`  ${"Probe".padEnd(38)} ${"Cold ms".padStart(10)} ${"Warm ms".padStart(10)} ${"Entries".padStart(8)}`);
    for (const c of completions) {
      console.log(
        `  ${c.name.padEnd(38)} ${c.coldMs.toFixed(2).padStart(10)} ${c.warmMs.toFixed(2).padStart(10)} ${String(c.meta).padStart(8)}`
      );
    }
  } finally {
    cleanup();
  }
}

await main();
