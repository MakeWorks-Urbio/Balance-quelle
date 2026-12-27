// Lokální náhled administrace bez přihlášení a bez GitHubu: npm run nahled
// Změny se drží jen v paměti a zmizí po vypnutí. Do nasazeného Workeru nepatří.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { zpracuj } from "../src/admin.js";
import { ENV, falesnyGithub } from "./falesny-github.js";

const PORT = 8124;
const TYPY = { html: "text/html", css: "text/css", js: "text/javascript", png: "image/png", woff2: "font/woff2" };

globalThis.fetch = falesnyGithub().fetch;

const ASSETS = {
  fetch: async (request) => {
    const cesta = new URL(request.url).pathname.replace(/\/$/, "/index.html");
    try {
      return new Response(await readFile(new URL(`../public${cesta}`, import.meta.url)), {
        headers: { "Content-Type": TYPY[cesta.split(".").pop()] },
      });
    } catch {
      return new Response("Nenalezeno", { status: 404 });
    }
  },
};

createServer(async (req, res) => {
  const casti = [];
  for await (const c of req) casti.push(c);
  const request = new Request(`http://localhost:${PORT}${req.url}`, {
    method: req.method,
    headers: req.headers,
    body: casti.length ? Buffer.concat(casti) : undefined,
  });
  const r = await zpracuj(request, { ...ENV, ASSETS }, { prihlasen: async () => true });
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(PORT, "127.0.0.1", () => console.log(`Náhled: http://localhost:${PORT}`));
