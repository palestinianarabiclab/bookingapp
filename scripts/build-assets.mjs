import {
    copyFileSync,
    cpSync,
    existsSync,
    mkdirSync,
    readdirSync,
    readFileSync,
    rmSync,
    statSync,
    writeFileSync,
} from "node:fs";
import { extname, join } from "node:path";
import { transformSync } from "esbuild";

const rootDir = process.cwd();
const outputDir = join(rootDir, "public");
const publicFiles = [
    "index.html",
    "palestinian-arabic-phrases.html",
    "palestinian-vs-levantine-arabic.html",
    "learn-palestinian-arabic-beginners.html",
    "robots.txt",
    "sitemap.xml",
    "llms.txt",
    "metadata.json",
];
const staticDirectories = ["assets"];

rmSync(outputDir, { recursive: true, force: true });
mkdirSync(outputDir, { recursive: true });

for (const relativePath of publicFiles) {
    const source = join(rootDir, relativePath);
    if (!existsSync(source)) continue;
    copyFileSync(source, join(outputDir, relativePath));
}

for (const relativePath of staticDirectories) {
    const source = join(rootDir, relativePath);
    if (!existsSync(source)) continue;
    cpSync(source, join(outputDir, relativePath), { recursive: true });
}

let rawBytes = 0;
let minBytes = 0;

function writeMinifiedFile(sourcePath, destPath, loader) {
    const sourceCode = readFileSync(sourcePath, "utf8");
    rawBytes += Buffer.byteLength(sourceCode, "utf8");
    const result = transformSync(sourceCode, {
        loader,
        minify: true,
        target: loader === "css" ? "es2020" : "es2020",
        charset: "utf8",
    });
    minBytes += Buffer.byteLength(result.code, "utf8");
    writeFileSync(destPath, result.code, "utf8");
}

function processJsDirectory(srcDir, dstDir) {
    mkdirSync(dstDir, { recursive: true });
    for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
        const srcPath = join(srcDir, entry.name);
        const dstPath = join(dstDir, entry.name);
        if (entry.isDirectory()) {
            processJsDirectory(srcPath, dstPath);
        } else if (entry.isFile()) {
            const ext = extname(entry.name).toLowerCase();
            if (ext === ".js" || ext === ".mjs") {
                writeMinifiedFile(srcPath, dstPath, "js");
            } else {
                copyFileSync(srcPath, dstPath);
            }
        }
    }
}

const cssSource = join(rootDir, "styles.css");
if (existsSync(cssSource)) {
    writeMinifiedFile(cssSource, join(outputDir, "styles.css"), "css");
}

const cssSourceDir = join(rootDir, "css");
if (existsSync(cssSourceDir)) {
    mkdirSync(join(outputDir, "css"), { recursive: true });
    for (const entry of readdirSync(cssSourceDir, { withFileTypes: true })) {
        if (!entry.isFile()) continue;
        const srcPath = join(cssSourceDir, entry.name);
        const dstPath = join(outputDir, "css", entry.name);
        if (extname(entry.name).toLowerCase() === ".css") {
            writeMinifiedFile(srcPath, dstPath, "css");
        } else {
            copyFileSync(srcPath, dstPath);
        }
    }
}

const jsSourceDir = join(rootDir, "js");
if (existsSync(jsSourceDir)) {
    processJsDirectory(jsSourceDir, join(outputDir, "js"));
}

const requiredFiles = [
    "index.html",
    "styles.css",
    "js/app.js",
    "js/firebase-bootstrap.js",
];

for (const relativePath of requiredFiles) {
    const outputPath = join(outputDir, relativePath);
    if (!existsSync(outputPath) || !statSync(outputPath).isFile()) {
        throw new Error(`Missing required build output: ${relativePath}`);
    }
}

const savedPct = rawBytes > 0 ? (((rawBytes - minBytes) / rawBytes) * 100).toFixed(1) : "0.0";
console.log(
    `Static deployment created at ${outputDir} (JS+CSS minified: ${(rawBytes / 1024).toFixed(1)} KB -> ${(minBytes / 1024).toFixed(1)} KB, saved ${savedPct}%)`
);
