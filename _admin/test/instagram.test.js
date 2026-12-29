import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { zpracuj } from "../src/admin.js";
import { ENV, falesnyGithub } from "./falesny-github.js";
import { ENV_INSTAGRAM, falesneUloziste, falesnyInstagram } from "./falesny-instagram.js";

const WEB = "https://admin.example.test";
const puvodniFetch = globalThis.fetch;
let gh, ig, env;

beforeEach(() => {
  gh = falesnyGithub();
  gh.zapsane.set("content/instagram.json", Buffer.from('{"aktiv":"ne","konto":"","beitraege":[]}'));
  ig = falesnyInstagram();
  env = { ...ENV, ...ENV_INSTAGRAM, ULOZISTE: falesneUloziste() };
  globalThis.fetch = (a, o) => (String(a).startsWith("https://api.github.com/") ? gh : ig).fetch(a, o);
});
afterEach(() => {
  globalThis.fetch = puvodniFetch;
});

const volej = (cesta, { method = "GET", telo, cookie = "", prihlasen = true } = {}) =>
  zpracuj(
    new Request(WEB + cesta, {
      method,
      headers: { Origin: WEB, Cookie: cookie },
      body: telo && JSON.stringify(telo),
    }),
    env,
    { prihlasen: async () => prihlasen }
  );
const naWebu = () => JSON.parse(gh.zapsane.get("content/instagram.json"));
const nahledy = () =>
  [...gh.zapsane].filter(([k, v]) => k.startsWith("assets/img/instagram/") && v).map(([k]) => k).sort();
const pripoj = async () => {
  const start = await volej("/api/instagram/prihlaseni");
  const stav = new URL(start.headers.get("Location")).searchParams.get("state");
  return volej(`/api/instagram/zpet?code=abc&state=${stav}`, { cookie: `jina=1; ig_stav=${stav}` });
};
const posun = async (dni) => {
  const u = await env.ULOZISTE.get("instagram");
  await env.ULOZISTE.put("instagram", JSON.stringify({ ...u, vyprsi: Date.now() + dni * 86_400_000 }));
};

test("přihlášení vede na Instagram a žádá jen o čtení", async () => {
  const r = await volej("/api/instagram/prihlaseni");
  const kam = new URL(r.headers.get("Location"));
  assert.equal(r.status, 302);
  assert.equal(kam.origin + kam.pathname, "https://www.instagram.com/oauth/authorize");
  assert.equal(kam.searchParams.get("scope"), "instagram_business_basic");
  assert.equal(kam.searchParams.get("redirect_uri"), `${WEB}/api/instagram/zpet`);
  assert.match(r.headers.get("Set-Cookie"), /HttpOnly; Secure; SameSite=Lax/);
});

test("připojení uloží 4 poslední příspěvky, feed zůstane vypnutý a klíč neunikne", async () => {
  const r = await pripoj();
  assert.equal(r.headers.get("Location"), `${WEB}/?instagram=ok#instagram`);
  const web = naWebu();
  assert.equal(web.aktiv, "ne");
  assert.equal(web.konto, "balance_quelle");
  assert.deepEqual(web.beitraege.map((p) => p.id), ["104", "103", "102", "101"]);
  assert.equal(nahledy().length, 4);
  // U videa se uloží náhled, ne video.
  assert.ok(!ig.volani.some(({ url }) => url.pathname.endsWith(".mp4")));

  const stav = await (await volej("/api/instagram")).text();
  assert.match(stav, /"pripojeno":true/);
  for (const text of [stav, ...[...gh.zapsane.values()].map(String)]) {
    assert.ok(!text.includes("dlouhy") && !text.includes("tajne"));
  }
});

test("návrat s cizím nebo chybějícím stavem se odmítne", async () => {
  for (const cookie of ["", "ig_stav=jiny"]) {
    const r = await volej("/api/instagram/zpet?code=abc&state=x", { cookie });
    assert.match(r.headers.get("Location"), /instagram=chyba/);
  }
  assert.equal(await env.ULOZISTE.get("instagram"), null);
  const zruseno = await volej("/api/instagram/zpet?error=access_denied");
  assert.match(zruseno.headers.get("Location"), /instagram=zruseno/);
});

test("bez přihlášení do administrace se k Instagramu nikdo nedostane", async () => {
  for (const c of ["", "/prihlaseni", "/zpet?code=a&state=b"]) {
    assert.equal((await volej(`/api/instagram${c}`, { prihlasen: false })).status, 403);
  }
});

test("zapnutí a vypnutí; bez příspěvků zapnout nejde", async () => {
  const prazdne = await volej("/api/instagram", { method: "PUT", telo: { aktiv: "ano" } });
  assert.equal(prazdne.status, 502);
  await pripoj();
  await volej("/api/instagram", { method: "PUT", telo: { aktiv: "ano" } });
  assert.equal(naWebu().aktiv, "ano");
  await volej("/api/instagram", { method: "PUT", telo: { aktiv: "ne" } });
  assert.equal(naWebu().aktiv, "ne");
  assert.equal(naWebu().beitraege.length, 4);
});

test("pravidelná kontrola: beze změny nezapisuje, nový příspěvek přidá a starý náhled smaže", async () => {
  await pripoj();
  const zapisu = () => gh.pozadavky.filter((p) => p.method !== "GET").length;
  const pred = zapisu();
  await worker.scheduled({}, env);
  assert.equal(zapisu(), pred);

  ig.prispevky.unshift(ig.prispevek("105", "reiki-hand.jpg"));
  await worker.scheduled({}, env);
  assert.deepEqual(naWebu().beitraege.map((p) => p.id), ["105", "104", "103", "102"]);
  assert.deepEqual(nahledy(), [102, 103, 104, 105].map((i) => `assets/img/instagram/${i}.jpg`));
});

test("příspěvek bez použitelného náhledu se přeskočí", async () => {
  delete ig.prispevky[0].thumbnail_url;
  delete ig.prispevky[0].media_url;
  await pripoj();
  assert.deepEqual(naWebu().beitraege.map((p) => p.id), ["103", "102", "101", "100"]);
});

test("přihlášení se prodlužuje až v půlce platnosti", async () => {
  await pripoj();
  const prodlouzeni = () => ig.volani.filter(({ url }) => url.pathname === "/refresh_access_token").length;
  await worker.scheduled({}, env);
  assert.equal(prodlouzeni(), 0);
  await posun(20);
  await worker.scheduled({}, env);
  assert.equal(prodlouzeni(), 1);
  assert.equal((await env.ULOZISTE.get("instagram")).token, "prodlouzeny");
});

test("vypršelé přihlášení se ukáže v administraci a web zůstane beze změny", async () => {
  await pripoj();
  const pred = naWebu();
  ig.vyprselo = true;
  const r = await volej("/api/instagram/nacist", { method: "POST" });
  assert.equal(r.status, 502);
  assert.match((await (await volej("/api/instagram")).json()).chyba, /vypršelo/);
  assert.deepEqual(naWebu(), pred);
});

test("odpojení smaže klíč, příspěvky i náhledy", async () => {
  await pripoj();
  const r = await volej("/api/instagram/odpojit", { method: "POST" });
  assert.equal((await r.json()).pripojeno, false);
  assert.equal(await env.ULOZISTE.get("instagram"), null);
  assert.deepEqual(naWebu(), { aktiv: "ne", konto: "", beitraege: [] });
  assert.deepEqual(nahledy(), []);
});

test("bez nastavené aplikace u Mety se připojení nenabízí", async () => {
  delete env.INSTAGRAM_APP_ID;
  assert.equal((await (await volej("/api/instagram")).json()).nastaveno, false);
  assert.equal((await volej("/api/instagram/prihlaseni")).status, 502);
});
