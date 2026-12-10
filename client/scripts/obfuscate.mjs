import fs from "node:fs";
import path from "node:path";
import JavaScriptObfuscator from "javascript-obfuscator";

const assetsDir = path.resolve("dist/assets");
if (!fs.existsSync(assetsDir)) {
  console.log("No dist/assets directory found; skipping obfuscation.");
  process.exit(0);
}

const files = fs.readdirSync(assetsDir).filter((f) => f.endsWith(".js"));
for (const file of files) {
  const fullPath = path.join(assetsDir, file);
  const code = fs.readFileSync(fullPath, "utf8");
  const result = JavaScriptObfuscator.obfuscate(code, {
    compact: true,
    controlFlowFlattening: false,
    deadCodeInjection: false,
    stringArray: true,
    stringArrayThreshold: 0.75,
    renameGlobals: false,
    selfDefending: false,
  });
  fs.writeFileSync(fullPath, result.getObfuscatedCode(), "utf8");
  console.log(`Obfuscated ${file}`);
}
