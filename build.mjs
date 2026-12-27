import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(root, "dist");
await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
const html = await readFile(path.join(root, "take_a_leap_plataforma_integrada.html"), "utf8");
await writeFile(path.join(dist, "index.html"), html, "utf8");
await copyFile(path.join(root, "auth-client.js"), path.join(dist, "auth-client.js"));\nconsole.log("Built Take a Leap static site.");
