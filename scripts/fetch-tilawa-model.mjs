#!/usr/bin/env node
/**
 * Downloads the Tilawa v2 lite ONNX model (23.54 MiB, under Cloudflare Pages' 25 MiB per-file limit)
 * from the official yazinsai/tilawa GitHub Release into public/tilawa/v2/ and verifies its SHA-256.
 *
 *   node scripts/fetch-tilawa-model.mjs [outBase]
 *
 * Existing files with matching size and SHA-256 are skipped, so it is safe to re-run.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const SOURCE_URL =
  "https://github.com/yazinsai/tilawa/releases/download/models-v2/tilawa-v2-lite-c16-l128-int8-1.onnx";
const REL_PATH = "models/tilawa-v2-lite-c16-l128-int8/1/model.onnx";
const EXPECTED_BYTES = 24_684_101;
const EXPECTED_SHA256 = "46a9eb19dd20174dd7236364202f98d6f35027c6aba9e1c550d4ad69f34557af";

const outBase = process.argv[2] ?? "public/tilawa/v2";
const dest = path.join(outBase, REL_PATH);

function sha256Of(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

if (fs.existsSync(dest) && fs.statSync(dest).size === EXPECTED_BYTES) {
  const existingHash = sha256Of(fs.readFileSync(dest));
  if (existingHash === EXPECTED_SHA256) {
    console.log(`tilawa-v2-lite already verified at ${dest}`);
    process.exit(0);
  }
}

fs.mkdirSync(path.dirname(dest), { recursive: true });

let lastErr;
for (let attempt = 1; attempt <= 4; attempt++) {
  try {
    const res = await fetch(SOURCE_URL, { headers: { "User-Agent": "kafi-data-build" } });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} downloading ${SOURCE_URL}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length !== EXPECTED_BYTES) {
      throw new Error(`Size mismatch: got ${buf.length}, expected ${EXPECTED_BYTES}`);
    }
    const hash = sha256Of(buf);
    if (hash !== EXPECTED_SHA256) {
      throw new Error(`SHA-256 mismatch: got ${hash}, expected ${EXPECTED_SHA256}`);
    }
    const tmp = `${dest}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, dest);
    console.log(`tilawa-v2-lite verified (${buf.length} bytes) -> ${dest}`);
    process.exit(0);
  } catch (err) {
    lastErr = err;
    await new Promise((r) => setTimeout(r, 800 * attempt));
  }
}

throw lastErr ?? new Error("Failed to download Tilawa model");
