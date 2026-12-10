#!/usr/bin/env node
/**
 * Sync data/question-banks/*.js|json into Supabase public.jee_questions.
 *
 * The public (publishable) key can only read the table because of Row Level
 * Security, so writes need a service-role/secret key. Keep that key out of the
 * browser and out of git; pass it through the environment for this script only.
 *
 * Usage:
 *   node supabase/sync-question-banks.mjs                     # plan only
 *   node supabase/sync-question-banks.mjs --verify            # plan + count check
 *   SUPABASE_SERVICE_ROLE_KEY=... node supabase/sync-question-banks.mjs --apply --prune
 *
 * Options:
 *   --apply             write missing/changed rows (requires service key)
 *   --prune             delete remote rows for a selected source_file that no
 *                       longer exist locally (needed for regenerated ID ranges)
 *   --only=a.js,b.js    sync just these bank files
 *   --batch=200         rows per POST (default 200)
 *   --verify            re-read and compare counts after planning/applying
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const BANKS_DIR = path.join(ROOT, "data", "question-banks");

function readBrowserConfig() {
  const file = path.join(ROOT, "supabase-config.js");
  const text = fs.readFileSync(file, "utf8");
  const url = text.match(/"url"\s*:\s*"([^"]+)"/)?.[1] ?? "";
  const key = text.match(/"publishableKey"\s*:\s*"([^"]+)"/)?.[1] ?? "";
  return { url, key };
}

const browserConfig = readBrowserConfig();
const SUPABASE_URL = (process.env.SUPABASE_URL || browserConfig.url).replace(/\/+$/, "");
const READ_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || browserConfig.key;
const WRITE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || "";

const argv = process.argv.slice(2);
const hasFlag = name => argv.includes("--" + name);
const argValue = name => {
  const prefix = "--" + name + "=";
  const hit = argv.find(a => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : null;
};
const APPLY = hasFlag("apply");
const PRUNE = hasFlag("prune");
const VERIFY = hasFlag("verify");
const BATCH = Math.max(1, Math.min(500, Number(argValue("batch") || 200)));
const ONLY = (argValue("only") || "").split(",").map(s => s.trim()).filter(Boolean);

if (!SUPABASE_URL) throw new Error("Missing Supabase URL (supabase-config.js or SUPABASE_URL).");
if (!READ_KEY) throw new Error("Missing publishable key (supabase-config.js or SUPABASE_PUBLISHABLE_KEY).");
if (APPLY && !WRITE_KEY) {
  throw new Error(
    "Writes need SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY). " +
    "The publishable key is read-only because RLS blocks inserts/updates/deletes."
  );
}

function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map(k => JSON.stringify(k) + ":" + canonical(value[k])).join(",") + "}";
  }
  return JSON.stringify(value);
}
const hash = value => crypto.createHash("sha256").update(canonical(value)).digest("hex").slice(0, 16);

function loadBankFile(file) {
  const full = path.join(BANKS_DIR, file);
  const text = fs.readFileSync(full, "utf8");
  if (file.endsWith(".json")) {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed;
    const arrays = Object.values(parsed).filter(Array.isArray);
    return arrays.flat();
  }
  const ctx = { window: {}, console: { log() {}, warn() {}, error() {} } };
  vm.createContext(ctx);
  vm.runInContext(text, ctx, { filename: full, timeout: 60000 });
  const arrays = Object.values(ctx.window).filter(Array.isArray);
  try {
    const questionArray = vm.runInContext(
      "typeof QUESTIONS !== 'undefined' ? QUESTIONS : (typeof questions !== 'undefined' ? questions : null)",
      ctx
    );
    if (Array.isArray(questionArray)) arrays.push(questionArray);
  } catch {
    // Some banks only define window.* arrays.
  }
  // Every array in these files is a question bank (several files hold 2-3 chapters).
  return arrays.flat();
}

const bankFiles = fs.readdirSync(BANKS_DIR)
  .filter(f => /\.(js|json)$/.test(f))
  .filter(f => !ONLY.length || ONLY.includes(f))
  .sort();

if (!bankFiles.length) throw new Error("No matching bank files.");

function headers(key, extra = {}) {
  return {
    apikey: key,
    Authorization: "Bearer " + key,
    Accept: "application/json",
    ...extra
  };
}

async function request(url, options = {}, attempt = 1) {
  const res = await fetch(url, options);
  if (res.ok) return res;
  const body = (await res.text()).slice(0, 800);
  if ((res.status === 429 || res.status >= 500) && attempt < 5) {
    await new Promise(r => setTimeout(r, 500 * 2 ** (attempt - 1)));
    return request(url, options, attempt + 1);
  }
  throw new Error(`HTTP ${res.status} ${res.statusText}: ${body}`);
}

async function fetchRemoteRows(sourceFile, key) {
  const rows = [];
  let offset = 0;
  while (true) {
    const url = new URL("/rest/v1/jee_questions", SUPABASE_URL);
    url.searchParams.set("select", "question_id,question");
    url.searchParams.set("source_file", "eq." + sourceFile);
    url.searchParams.set("order", "question_id.asc");
    url.searchParams.set("limit", "1000");
    url.searchParams.set("offset", String(offset));
    const res = await request(url, { headers: headers(key) });
    const page = await res.json();
    rows.push(...page);
    if (page.length < 1000) break;
    offset += page.length;
  }
  return rows;
}

function chunk(items, size) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function upsertRows(sourceFile, rows) {
  const url = new URL("/rest/v1/jee_questions", SUPABASE_URL);
  url.searchParams.set("on_conflict", "source_file,question_id");
  for (const batch of chunk(rows, BATCH)) {
    await request(url, {
      method: "POST",
      headers: headers(WRITE_KEY, {
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal"
      }),
      body: JSON.stringify(batch)
    });
  }
}

async function deleteRows(sourceFile, questionIds) {
  for (const ids of chunk(questionIds, 100)) {
    const url = new URL("/rest/v1/jee_questions", SUPABASE_URL);
    url.searchParams.set("source_file", "eq." + sourceFile);
    url.searchParams.set("question_id", "in.(" + ids.map(id => `"${String(id).replace(/"/g, '\\"')}"`).join(",") + ")");
    await request(url, {
      method: "DELETE",
      headers: headers(WRITE_KEY, { Prefer: "return=minimal" })
    });
  }
}

const summary = [];
let totalUpserts = 0;
let totalDeletes = 0;

for (const file of bankFiles) {
  const questions = loadBankFile(file);
  const localById = new Map();
  for (const q of questions) {
    if (q?.id === undefined || q?.id === null || String(q.id) === "") {
      throw new Error(`${file}: question without an id`);
    }
    const id = String(q.id);
    if (localById.has(id)) throw new Error(`${file}: duplicate question id ${id}`);
    localById.set(id, q);
  }

  const remoteRows = await fetchRemoteRows(file, WRITE_KEY || READ_KEY);
  const remoteById = new Map(remoteRows.map(r => [String(r.question_id), r]));
  const missing = [];
  const changed = [];
  for (const [id, q] of localById) {
    const remote = remoteById.get(id);
    if (!remote) missing.push({ source_file: file, question_id: id, question: q });
    else {
      const remoteQuestion = typeof remote.question === "string" ? JSON.parse(remote.question) : remote.question;
      if (hash(q) !== hash(remoteQuestion)) changed.push({ source_file: file, question_id: id, question: q });
    }
  }
  const stale = [...remoteById.keys()].filter(id => !localById.has(id));
  const upsert = [...missing, ...changed];

  totalUpserts += upsert.length;
  totalDeletes += PRUNE ? stale.length : 0;

  summary.push({
    file, local: localById.size, remote: remoteById.size,
    missing: missing.length, changed: changed.length, stale: stale.length,
    mode: APPLY ? "apply" : "plan"
  });

  console.log(
    `${file.padEnd(62)} local=${String(localById.size).padStart(5)} remote=${String(remoteById.size).padStart(5)} ` +
    `upsert=${String(upsert.length).padStart(5)} stale=${String(stale.length).padStart(4)}`
  );

  if (!APPLY) continue;
  if (upsert.length) {
    await upsertRows(file, upsert);
    console.log(`  upserted ${upsert.length} row(s)`);
  }
  if (PRUNE && stale.length) {
    await deleteRows(file, stale);
    console.log(`  deleted ${stale.length} stale row(s)`);
  }
}

if (!APPLY) {
  console.log(`\nPlan only. ${totalUpserts} row(s) need upserting; ${summary.reduce((n, s) => n + s.stale, 0)} stale row(s) would be pruned with --prune.`);
  console.log("Run again with --apply --prune (and SUPABASE_SERVICE_ROLE_KEY set) to write.");
} else {
  console.log(`\nDone. Upserted ${totalUpserts} row(s); pruned ${PRUNE ? totalDeletes : 0} row(s).`);
}

if (VERIFY || APPLY) {
  console.log("\nVerification (remote ids + content hashes):");
  let ok = true;
  for (const item of summary) {
    const rows = await fetchRemoteRows(item.file, READ_KEY);
    const remoteHashes = new Map(rows.map(r => {
      const q = typeof r.question === "string" ? JSON.parse(r.question) : r.question;
      return [String(r.question_id), hash(q)];
    }));
    const local = loadBankFile(item.file);
    const localHashes = new Map(local.map(q => [String(q.id), hash(q)]));
    const missing = [...localHashes.keys()].filter(id => !remoteHashes.has(id)).length;
    const extra = [...remoteHashes.keys()].filter(id => !localHashes.has(id)).length;
    const changed = [...localHashes.keys()].filter(id => remoteHashes.has(id) && remoteHashes.get(id) !== localHashes.get(id)).length;
    const good = !missing && !extra && !changed && remoteHashes.size === localHashes.size;
    if (!good) ok = false;
    console.log(
      `${item.file.padEnd(62)} remote=${String(remoteHashes.size).padStart(5)} expected=${String(localHashes.size).padStart(5)} ` +
      `missing=${missing} extra=${extra} changed=${changed} ${good ? "OK" : "MISMATCH"}`
    );
  }
  if (!ok) process.exitCode = 1;
}
