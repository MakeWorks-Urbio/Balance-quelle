import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { SignJWT, exportJWK, generateKeyPair } from "jose";
import worker from "../src/index.js";
import { zpracuj } from "../src/admin.js";
import { ENV, falesnyGithub } from "./falesny-github.js";

const WEB = "https://admin.example.test";
const puvodniFetch = globalThis.fetch;
const env = { ...ENV, ASSETS: { fetch: async () => new Response("stránka") } };
let gh;

beforeEach(() => {
  gh = falesnyGithub();
  globalThis.fetch = gh.fetch;
});
afterEach(() => {
  globalThis.fetch = puvodniFetch;
});

const volej = (cesta, { method = "GET", telo, origin = WEB } = {}) =>
  zpracuj(
    new Request(WEB + cesta, {
      method,
      headers: { Origin: origin },
      body: telo && JSON.stringify(telo),
    }),
    env,
    { prihlasen: async () => true }
  );
const obsah = async () => (await volej("/api/obsah")).json();

test("přihlášení: bez platného podpisu nepustí ani na stránku, ani do API", async () => {
  const TEAM_DOMAIN = "https://tym.example.test";
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const cizi = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
  globalThis.fetch = async (u, o) =>
    String(u).startsWith(TEAM_DOMAIN) ? Response.json({ keys: [jwk] }) : gh.fetch(u, o);

  const token = ({ aud = "aplikace", iss = TEAM_DOMAIN, exp = "5m", klic = privateKey } = {}) =>
    new SignJWT({ email: "a@example.test" })
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setIssuer(iss).setAudience(aud).setIssuedAt().setExpirationTime(exp).sign(klic);
  const stav = async (t, e = { TEAM_DOMAIN, POLICY_AUD: "aplikace" }, cesta = "/") =>
    (await worker.fetch(
      new Request(WEB + cesta, { headers: t ? { "Cf-Access-Jwt-Assertion": t } : {} }),
      { ...env, ...e }
    )).status;

  const platny = await token();
  assert.equal(await stav(platny), 200);
  assert.equal(await stav(platny, undefined, "/api/obsah"), 200);
  assert.equal(await stav(null), 403);
  assert.equal(await stav(null, undefined, "/api/obsah"), 403);
  assert.equal(await stav("nesmysl"), 403);
  assert.equal(await stav(await token({ klic: cizi.privateKey })), 403);
  assert.equal(await stav(await token({ aud: "jina" })), 403);
  assert.equal(await stav(await token({ iss: "https://jiny.example.test" })), 403);
  assert.equal(await stav(await token({ exp: Math.floor(Date.now() / 1000) - 3600 })), 403);
  assert.equal(await stav(platny, { TEAM_DOMAIN: "", POLICY_AUD: "" }), 403);
});

test("současný obsah webu projde kontrolou beze změny", async () => {
  for (const [cast, { data, sha }] of Object.entries(await obsah())) {
    const r = await volej(`/api/${cast}`, { method: "PUT", telo: { data, sha } });
    assert.equal(r.status, 200);
    assert.deepEqual((await r.json()).data, data);
  }
});

test("uložení zapíše do správné větve a zachová diakritiku", async () => {
  const { preise } = await obsah();
  preise.data.reiki[0].preis = "45 €";
  preise.data.massage[0].name = "Rücken ß";
  const r = await volej("/api/preise", { method: "PUT", telo: preise });
  assert.equal(r.status, 200);
  assert.equal(gh.pozadavky.at(-1).body.branch, "vetev");
  const po = (await obsah()).preise;
  assert.equal(po.data.reiki[0].preis, "45 €");
  assert.equal(po.data.massage[0].name, "Rücken ß");
  assert.equal(po.sha, (await r.json()).sha);
});

test("dvě uložení po sobě projdou, zastaralá verze ne", async () => {
  const { popup } = await obsah();
  const prvni = await (await volej("/api/popup", {
    method: "PUT", telo: { data: { ...popup.data, aktiv: "ano" }, sha: popup.sha },
  })).json();
  const druhe = await volej("/api/popup", {
    method: "PUT", telo: { data: { ...popup.data, aktiv: "ne" }, sha: prvni.sha },
  });
  assert.equal(druhe.status, 200);
  const stare = await volej("/api/popup", {
    method: "PUT", telo: { data: { ...popup.data, titel: "X" }, sha: prvni.sha },
  });
  assert.equal(stare.status, 409);
});

test("neplatná data se nezapíšou", async () => {
  const { preise, aktuelles, popup } = await obsah();
  const spatne = [
    ["preise", { ...preise.data, reiki: [] }],
    ["preise", { ...preise.data, reiki: [{ name: "", dauer: "", preis: "1 €" }] }],
    ["preise", { ...preise.data, reiki: [{ name: "x".repeat(121), dauer: "", preis: "1 €" }] }],
    ["preise", null],
    ["aktuelles", { beitraege: [{ titel: "A", datum: "B", bild: "", text: "" }] }],
    ["aktuelles", { beitraege: [{ titel: "A", datum: "B", bild: "", text: "<p><br></p>" }] }],
    ["aktuelles", { beitraege: [{ titel: "A", text: "<p>A</p>", hintergrund: "url(x)" }] }],
    ["popup", { ...popup.data, hintergrund: "#fff" }],
    ["popup", { ...popup.data, hintergrund: "#ffffff;color:red" }],
    ["popup", { ...popup.data, hintergrund: ["#ffffff"] }],
    ["popup", { ...popup.data, ausrichtung: "rechts" }],
    ["popup", { ...popup.data, text: `<p>${"x".repeat(3001)}</p>` }],
    ["aktuelles", { beitraege: [{ titel: "A", datum: "B", bild: "https://cizi.test/a.jpg" }] }],
    ["popup", { ...popup.data, aktiv: "ano", titel: " " }],
    ["popup", { ...popup.data, button_link: "javascript:alert(1)" }],
    ["popup", { ...popup.data, button_text: "" }],
  ];
  const verze = { preise, aktuelles, popup };
  for (const [cast, data] of spatne) {
    const r = await volej(`/api/${cast}`, { method: "PUT", telo: { data, sha: verze[cast].sha } });
    assert.equal(r.status, 400, JSON.stringify(data));
  }
  assert.equal(gh.zapsane.size, 0);
});

test("formátovaný text: povolené značky projdou, cokoli jiného ne", async () => {
  const { popup } = await obsah();
  const uloz = (text) =>
    volej("/api/popup", { method: "PUT", telo: { data: { ...popup.data, text }, sha: popup.sha } });
  for (const text of [
    '<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '<p onclick="x">A</p>', '<p style="x">A</p>',
    '<a href="javascript:x">A</a>', "<<p>script>alert(1)<<p>/script>", "<scr<p>ipt>", "<P>A</P>", "<!-- x -->",
  ]) {
    assert.equal((await uloz(text)).status, 400, text);
  }
  assert.equal(gh.zapsane.size, 0);
  const dobry = "<h4>Kurs</h4><p>Ä &amp; <strong>B</strong> <em>C</em><br>1 &lt; 2</p><ul><li>D</li></ul>";
  const r = await uloz(dobry);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).data.text, dobry);
});

test("pozadí: projde webová i vlastní barva", async () => {
  let { data, sha } = (await obsah()).popup;
  for (const hintergrund of ["mauve", "#3a7f5c"]) {
    const r = await volej("/api/popup", { method: "PUT", telo: { data: { ...data, hintergrund }, sha } });
    assert.equal(r.status, 200);
    ({ data, sha } = await r.json());
    assert.equal(data.hintergrund, hintergrund);
  }
});

test("aktualita: datum zveřejnění doplní server jen nové, obrázek není povinný", async () => {
  const { aktuelles } = await obsah();
  const nova = { titel: "Neu", bild: "", text: "<p>Text</p>", hintergrund: "sand", ausrichtung: "mitte" };
  const r = await volej("/api/aktuelles", {
    method: "PUT",
    telo: { data: { beitraege: [nova, ...aktuelles.data.beitraege] }, sha: aktuelles.sha },
  });
  assert.equal(r.status, 200);
  const [prvni, ...ostatni] = (await r.json()).data.beitraege;
  assert.match(prvni.datum, /^\d{1,2}\. [A-Za-zä]+\.? \d{4}$/);
  assert.deepEqual({ ...prvni, datum: undefined }, { ...nova, datum: undefined });
  assert.deepEqual(ostatni, aktuelles.data.beitraege);
});

test("smazání všech aktualit je povolené", async () => {
  const { aktuelles } = await obsah();
  const r = await volej("/api/aktuelles", { method: "PUT", telo: { data: { beitraege: [] }, sha: aktuelles.sha } });
  assert.equal(r.status, 200);
});

test("galerie: přidání, pořadí a popis se uloží, prázdná nebo cizí fotka ne", async () => {
  const { galerie } = await obsah();
  const uloz = (bilder) =>
    volej("/api/galerie", { method: "PUT", telo: { data: { bilder }, sha: galerie.sha } });
  const cizi = { bild: "https://cizi.test/a.jpg", alt: "" };
  for (const spatne of [[], undefined, [{ bild: "", alt: "A" }], [cizi], Array(101).fill(galerie.data.bilder[0])]) {
    assert.equal((await uloz(spatne)).status, 400);
  }
  assert.equal(gh.zapsane.size, 0);
  const nove = [{ bild: "assets/img/uploads/nova.jpg", alt: "" }, ...galerie.data.bilder.toReversed()];
  const r = await uloz(nove);
  assert.equal(r.status, 200);
  assert.deepEqual((await r.json()).data.bilder, nove);
});

test("obrázek: JPEG se nahraje a jde zobrazit, jiný soubor ne", async () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString("base64");
  const r = await volej("/api/obrazek", { method: "POST", telo: { obsah: jpeg } });
  const { cesta } = await r.json();
  assert.match(cesta, /^assets\/img\/uploads\/[\w-]+\.jpg$/);
  const zpet = await volej(`/api/obrazek/${cesta}`);
  assert.equal(zpet.headers.get("Content-Type"), "image/jpeg");
  assert.equal(Buffer.from(await zpet.arrayBuffer()).toString("base64"), jpeg);

  const svg = Buffer.from("<svg onload=alert(1)>").toString("base64");
  assert.equal((await volej("/api/obrazek", { method: "POST", telo: { obsah: svg } })).status, 400);
  const velky = "/9j/" + "A".repeat(4_000_000);
  assert.equal((await volej("/api/obrazek", { method: "POST", telo: { obsah: velky } })).status, 400);
});

test("přes obrázky nejde číst jiné soubory", async () => {
  for (const c of ["CLAUDE.md", "content/popup.json", "assets/img/web/%2e%2e/x.jpg"]) {
    assert.equal((await volej(`/api/obrazek/${c}`)).status, 404);
  }
});

test("zápis z cizí stránky je odmítnutý", async () => {
  const { popup } = await obsah();
  const r = await volej("/api/popup", { method: "PUT", telo: popup, origin: "https://cizi.test" });
  assert.equal(r.status, 403);
  assert.equal(gh.zapsane.size, 0);
});

test("neznámé adresy API vrací 404 a výpadek přístupu srozumitelnou chybu", async () => {
  assert.equal((await volej("/api/constructor", { method: "PUT", telo: {} })).status, 404);
  globalThis.fetch = async () => Response.json({}, { status: 401 });
  const r = await volej("/api/obsah");
  assert.equal(r.status, 502);
  assert.match((await r.json()).chyba, /ztratila přístup/);
});
