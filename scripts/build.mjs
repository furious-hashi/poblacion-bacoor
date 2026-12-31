import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distDir = path.join(rootDir, "dist");

const ROOT_FILES = [
  "index.html",
  "photo-tool.html",
  "manifest.json",
  "sw.js",
  "icon.svg",
  "favicon-32x32.png",
  "apple-touch-icon.png",
  "pwa-192x192.png",
  "pwa-512x512.png",
  "pwa-maskable-512x512.png",
  "og-image.png",
  "_headers"
];

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

let copiedFiles = 0;
for (const file of ROOT_FILES) {
  const src = path.join(rootDir, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(distDir, file));
    copiedFiles += 1;
  }
}

// functions/ is not copied: Cloudflare Pages reads it from the project root.
for (const dir of ["assets", "attendance"]) {
  const src = path.join(rootDir, dir);
  if (!fs.existsSync(src)) continue;
  fs.cpSync(src, path.join(distDir, dir), { recursive: true, force: true });
  copiedFiles += fs.readdirSync(src, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).length;
}

console.log(`Built Barangay Poblacion portal into dist/ (${copiedFiles} files).`);
