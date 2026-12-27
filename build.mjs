import { build } from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
await rm(dist, { recursive: true, force: true });
await mkdir(path.join(dist, "assets"), { recursive: true });

let html = await readFile(path.join(root, "take_a_leap_plataforma_integrada.html"), "utf8");
html = html.replace(/<script type="module" src="\.\/src\/auth-client\.js"><\/script>/g, "");
html = html.replace("</body>", '<script type="module" src="./assets/auth-client.js"></script></body>');
html = html.replace("<head>", '<head>\n  <base href="/take-a-leap/">');
await writeFile(path.join(dist, "index.html"), html, "utf8");

await build({
  entryPoints: [path.join(root, "src/auth-client.js")],
  outfile: path.join(dist, "assets/auth-client.js"),
  bundle: true,
  format: "esm",
  platform: "browser",
  target: ["es2022"],
  minify: true,
});
console.log("Built static GitHub Pages output.");
