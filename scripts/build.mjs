import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { build as bundle } from "esbuild";

const root = process.cwd();
const out = new URL("../dist/", import.meta.url);
const dist = new URL("./", out);

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
await mkdir(new URL("assets/", dist), { recursive: true });

let html = await readFile(new URL("../take_a_leap_plataforma_integrada.html", import.meta.url), "utf8");
html = html.replace(/<script type="module" src="\.\/src\/auth-client\.js"><\/script>/g, "");
html = html.replace("</body>", '<script type="module" src="./assets/auth-client.js"></script></body>');
html = html.replace("<head>", '<head>\n  <base href="/take-a-leap/">');

await writeFile(new URL("index.html", dist), html, "utf8");
await bundle({
  entryPoints: [new URL("../src/auth-client.js", import.meta.url).pathname],
  outfile: new URL("assets/auth-client.js", dist).pathname,
  bundle: true,
  format: "esm",
  platform: "browser",
  target: ["es2022"],
  minify: true,
});
console.log("Static Pages bundle created in dist/");
