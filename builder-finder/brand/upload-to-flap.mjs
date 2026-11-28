// Uploads the Builder Finder logo and banner through Flap's upload API and prints the
// image CID for each. Run from the repo root:
//   node builder-finder/brand/upload-to-flap.mjs
//
// Flap's API (per Flap): POST https://funcs.flap.sh/api/upload (GraphQL multipart upload).
// data.create is the CID of a metadata JSON; that JSON's "image" field is the image CID.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const images = [
  { name: "logo.webp", type: "image/webp", label: "logo" },
  // banner-wide.jpg is already on Flap: bafybeieminhzl3cok7cifz5yqoldlsx3dsisqievhpxql6qegs7gri3roi
];
const MUTATION = `mutation Create($file: Upload!, $meta: MetadataInput!) {
  create(file: $file, meta: $meta)
}`;
const results = {};

for (const image of images) {
  const bytes = await readFile(path.join(here, image.name));
  const form = new FormData();
  form.append(
    "operations",
    JSON.stringify({
      query: MUTATION,
      variables: {
        file: null,
        meta: {
          website: "",
          twitter: "https://x.com/thebnbmascot",
          telegram: "",
          description: `Builder Finder ${image.label}`,
          creator: "0x0000000000000000000000000000000000000000",
        },
      },
    }),
  );
  form.append("map", JSON.stringify({ 0: ["variables.file"] }));
  form.append("0", new Blob([bytes], { type: image.type }), image.name);

  let text = "";
  try {
    const response = await fetch("https://funcs.flap.sh/api/upload", { method: "POST", body: form });
    text = await response.text();
    const metaCid = JSON.parse(text)?.data?.create;
    if (!response.ok || !metaCid) throw new Error(`HTTP ${response.status}`);
    const metaResponse = await fetch(`https://flap.mypinata.cloud/ipfs/${metaCid}`);
    const meta = await metaResponse.json();
    const imageCid = String(meta?.image ?? "").replace(/^ipfs:\/\//, "").replace(/^.*\/ipfs\//, "");
    if (!imageCid) throw new Error(`metadata ${metaCid} has no image field: ${JSON.stringify(meta).slice(0, 200)}`);
    results[image.label] = imageCid;
    console.log(`${image.label}: ${imageCid}`);
  } catch (error) {
    console.log(`${image.label}: FAILED (${error.message}) ${text.slice(0, 300)}`);
  }
}

console.log("\nCopy everything below and send it to Claude:\n");
console.log(JSON.stringify(results, null, 2));
