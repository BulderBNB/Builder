// Uploads the Builder Finder brand images to Flap's image service (the same one the
// Flap app uploader uses) and prints the CID for each. Run from the repo root:
//   node builder-finder/brand/upload-to-flap.mjs
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const images = ["mascot.png", "banner-wide.jpg"];
const results = {};

for (const name of images) {
  const bytes = await readFile(path.join(here, name));
  const form = new FormData();
  form.set("kind", "image");
  form.set("chainId", "56");
  form.set("file", new Blob([bytes], { type: name.endsWith(".png") ? "image/png" : "image/jpeg" }), "image");
  const response = await fetch("https://flap.sh/api/runtime/upload", { method: "POST", body: form });
  const text = await response.text();
  let cid;
  try { cid = JSON.parse(text)?.data?.cid; } catch {}
  if (!response.ok || !cid) {
    console.log(`${name}: FAILED (HTTP ${response.status}) ${text.slice(0, 200)}`);
    continue;
  }
  results[name] = cid;
  console.log(`${name}: ${cid}`);
  await new Promise((r) => setTimeout(r, 1500));
}

console.log("\nCopy everything below and send it to Claude:\n");
console.log(JSON.stringify(results, null, 2));
