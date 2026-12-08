import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

function walk(dir, results = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === ".git" || entry.name === "node_modules") continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            walk(full, results);
        } else {
            results.push(full);
        }
    }
    return results;
}

const allFiles = walk(ROOT_DIR);
const htmlFiles = allFiles.filter((f) => f.endsWith(".html"));
const jsFiles = allFiles.filter((f) => f.endsWith(".js") || f.endsWith(".mjs"));

let errors = 0;

// 1. Check JS syntax for standalone JS files
for (const file of jsFiles) {
    try {
        execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
    } catch (err) {
        errors++;
        console.error(`JS syntax error in ${path.relative(ROOT_DIR, file)}:\n${err.stderr}`);
    }
}

// 2. Check inline JS syntax & local refs in HTML files
for (const file of htmlFiles) {
    const rel = path.relative(ROOT_DIR, file).replace(/\\/g, "/");
    const dir = path.dirname(file);
    const content = fs.readFileSync(file, "utf8");

    // Check inline scripts
    const scriptRegex = /<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/gi;
    let match;
    let idx = 0;
    while ((match = scriptRegex.exec(content)) !== null) {
        idx++;
        const tmpFile = path.join(os.tmpdir(), `eventcenter-check-${process.pid}-${idx}.js`);
        fs.writeFileSync(tmpFile, match[1], "utf8");
        try {
            execFileSync(process.execPath, ["--check", tmpFile], { stdio: "pipe" });
        } catch (err) {
            errors++;
            console.error(`Inline JS syntax error in ${rel} (script #${idx}):\n${err.stderr}`);
        } finally {
            fs.unlinkSync(tmpFile);
        }
    }

    // Check href / src local targets
    const refRegex = /(?:href|src)=["']([^"'#?:]+)(?:[#?][^"']*)?["']/gi;
    while ((match = refRegex.exec(content)) !== null) {
        const target = match[1];
        if (target.startsWith("http://") || target.startsWith("https://") || target.startsWith("data:") || target.startsWith("mailto:") || target.startsWith("tel:")) {
            continue;
        }
        const resolved = path.resolve(dir, target);
        if (!fs.existsSync(resolved)) {
            errors++;
            console.error(`Broken ref in ${rel}: ${target}`);
        }
    }

    // Check window.location redirects
    const locRegex = /window\.location(?:\.href)?\s*=\s*["']([^"'#?]+)["']/gi;
    while ((match = locRegex.exec(content)) !== null) {
        const target = match[1];
        if (target.startsWith("http://") || target.startsWith("https://")) continue;
        const resolved = path.resolve(dir, target);
        if (!fs.existsSync(resolved)) {
            errors++;
            console.error(`Broken window.location target in ${rel}: ${target}`);
        }
    }
}

if (errors > 0) {
    console.error(`\nCheck failed with ${errors} error(s).`);
    process.exit(1);
}

console.log(`All ${htmlFiles.length} HTML files and ${jsFiles.length} JS files passed syntax and reference checks.`);
