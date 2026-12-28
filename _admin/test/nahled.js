// Lokální náhled administrace bez přihlášení a bez GitHubu: npm run nahled
// Změny se drží jen v paměti a zmizí po vypnutí. Do nasazeného Workeru nepatří.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { zpracuj } from "../src/admin.js";
import { ENV, falesnyGithub } from "./falesny-github.js";
import { ENV_INSTAGRAM, falesneUloziste, falesnyInstagram } from "./falesny-instagram.js";

const PORT = Number(process.env.PORT ?? 8124);
const TYPY = {
  html: "text/html", css: "text/css", js: "text/javascript", json: "application/json",
  png: "image/png", svg: "image/svg+xml", jpg: "image/jpeg", mp4: "video/mp4", woff2: "font/woff2",
};

const { fetch: github, precti } = falesnyGithub();
const instagram = falesnyInstagram().fetch;
globalThis.fetch = (adresa, moznosti) =>
  String(adresa).startsWith("https://api.github.com/") ? github(adresa, moznosti) : instagram(adresa, moznosti);
const ULOZISTE = falesneUloziste();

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
  const r = await zpracuj(request, { ...ENV, ...ENV_INSTAGRAM, ULOZISTE, ASSETS }, { prihlasen: async () => true });
  // Místo na skutečný Instagram se rovnou vrátí, jako by přihlášení proběhlo.
  const kam = r.headers.get("Location");
  if (kam?.startsWith("https://www.instagram.com/")) {
    const { redirect_uri, state } = Object.fromEntries(new URL(kam).searchParams);
    r.headers.set("Location", `${redirect_uri}?code=nahled&state=${state}`);
  }
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(PORT, "127.0.0.1", () => console.log(`Náhled: http://localhost:${PORT}`));

// Web s právě provedenými změnami, ať je vidět výsledek.
createServer(async (req, res) => {
  const cesta = new URL(req.url, "http://localhost").pathname.slice(1) || "index.html";
  const soubor = await precti(cesta).catch(() => null);
  res.writeHead(soubor ? 200 : 404, { "Content-Type": TYPY[cesta.split(".").pop()] ?? "text/plain" });
  res.end(soubor);
}).listen(PORT + 1, "127.0.0.1", () => console.log(`Web se změnami: http://localhost:${PORT + 1}`));
