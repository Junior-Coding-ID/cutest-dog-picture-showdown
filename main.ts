// Cutest Dog Picture Showdown — entry program (Node 22, TypeScript as-is).
// Copies the locked F-A asset byte-for-byte to <output>/entry.png and
// verifies the copy before exiting. No generation happens here: the image
// is a shipped asset, verified by size + sha256 before and after the write.

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";

const EXPECTED_SHA256 =
  "10299f6fa758c4a84d6fec86d968b3df1a405af142d884b2cf6e0cc00b2e3f2a";
const EXPECTED_SIZE = 179457;
const ASSET_NAME = "dog-fa-1024-q92.jpg";
const OUTPUT_NAME = "entry.png";

function sha256Hex(data: Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

function fail(message: string): never {
  throw new Error(`[entry] ${message}`);
}

// Read width/height from the JPEG Start-Of-Frame marker (never assumed).
function jpegDimensions(buf: Buffer): { width: number; height: number } {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) {
    fail("asset is not a JPEG (missing SOI marker)");
  }
  let off = 2;
  while (off + 3 < buf.length) {
    if (buf[off] !== 0xff) {
      fail(`asset JPEG is malformed (bad marker prefix at offset ${off})`);
    }
    let marker = buf[off + 1];
    while (marker === 0xff) {
      off += 1;
      marker = buf[off + 1];
    }
    if (marker === 0xd9) {
      fail("asset JPEG has no SOF marker (EOI reached first)");
    }
    // Standalone markers carry no length field.
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      off += 2;
      continue;
    }
    const len = buf.readUInt16BE(off + 2);
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      return {
        height: buf.readUInt16BE(off + 5),
        width: buf.readUInt16BE(off + 7),
      };
    }
    off += 2 + len;
  }
  fail("asset JPEG has no SOF marker");
}

function main(): void {
  // Asset lives next to this file; resolve it from import.meta.url only.
  const here = dirname(fileURLToPath(import.meta.url));
  const assetPath = join(here, ASSET_NAME);

  const asset = readFileSync(assetPath);
  if (asset.length !== EXPECTED_SIZE) {
    fail(`asset size mismatch: got ${asset.length}, want ${EXPECTED_SIZE}`);
  }
  const assetHash = sha256Hex(asset);
  if (assetHash !== EXPECTED_SHA256) {
    fail(`asset sha256 mismatch: got ${assetHash}, want ${EXPECTED_SHA256}`);
  }

  // Gate check: the asset must be a whole JPEG, 1024x1024.
  const dims = jpegDimensions(asset);
  if (dims.width !== 1024 || dims.height !== 1024) {
    fail(
      `asset dimensions mismatch: got ${dims.width}x${dims.height}, want 1024x1024`,
    );
  }

  // Whole-file check: a truncated JPEG has no EOI marker at its end.
  if (asset[asset.length - 2] !== 0xff || asset[asset.length - 1] !== 0xd9) {
    fail("asset JPEG is truncated (missing EOI marker at end of file)");
  }

  // Output dir: absolute OUTPUT_DIR env, else /output.
  const rawDir = process.env.OUTPUT_DIR;
  const outputDir = rawDir === undefined || rawDir === "" ? "/output" : rawDir;
  if (!isAbsolute(outputDir)) {
    fail(`OUTPUT_DIR must be absolute, got: ${outputDir}`);
  }

  mkdirSync(outputDir, { recursive: true });
  const outPath = join(outputDir, OUTPUT_NAME);
  writeFileSync(outPath, asset);

  // Re-read and verify the written file byte-for-byte.
  const written = readFileSync(outPath);
  if (written.length !== EXPECTED_SIZE) {
    fail(`output size mismatch: got ${written.length}, want ${EXPECTED_SIZE}`);
  }
  if (sha256Hex(written) !== EXPECTED_SHA256) {
    fail("output sha256 mismatch: entry.png is not byte-identical to the asset");
  }

  console.log(
    `wrote ${outPath} (${written.length} bytes, sha256 ${EXPECTED_SHA256})`,
  );
}

main();
