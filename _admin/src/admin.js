import { CASTI, CESTA_OBRAZKU, ChybaDat } from "./validace.js";

const MAX_OBRAZEK = 4_000_000; // délka base64, tedy asi 3 MB

const HLAVICKY = {
  "Content-Security-Policy":
    "default-src 'self'; img-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex",
  "Referrer-Policy": "same-origin",
};

class ChybaGitHubu extends Error {
  constructor(status) {
    super(`GitHub ${status}`);
    this.status = status;
  }
}

const json = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const chyba = (zprava, status) => json({ chyba: zprava }, status);

const doBase64 = (s) => {
  let bin = "";
  for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b);
  return btoa(bin);
};
const zBase64 = (s) =>
  new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

const github = async (env, cesta, { method = "GET", body, raw = false } = {}) => {
  const dotaz = method === "GET" ? `?ref=${encodeURIComponent(env.GITHUB_BRANCH)}` : "";
  const r = await fetch(
    `https://api.github.com/repos/${env.GITHUB_REPO}/contents/${cesta}${dotaz}`,
    {
      method,
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "website-admin",
      },
      body: body && JSON.stringify({ ...body, branch: env.GITHUB_BRANCH }),
    }
  );
  if (!r.ok) throw new ChybaGitHubu(r.status);
  return r;
};

const nactiObsah = async (env) => {
  const casti = await Promise.all(
    Object.entries(CASTI).map(async ([nazev, { soubor }]) => {
      const { content, sha } = await (await github(env, soubor)).json();
      return [nazev, { data: JSON.parse(zBase64(content)), sha }];
    })
  );
  return json(Object.fromEntries(casti));
};

const ulozCast = async (request, env, nazev) => {
  const { data, sha } = await request.json();
  if (typeof sha !== "string") throw new ChybaDat("Chybí verze obsahu, obnov stránku.");
  const { soubor, popis, over } = CASTI[nazev];
  const cista = over(data);
  const r = await github(env, soubor, {
    method: "PUT",
    body: {
      message: `Administrace: ${popis}`,
      content: doBase64(JSON.stringify(cista, null, 2) + "\n"),
      sha,
    },
  });
  return json({ data: cista, sha: (await r.json()).content.sha });
};

const ulozObrazek = async (request, env) => {
  const { obsah } = await request.json();
  // "/9j/" = začátek každého JPEG v base64; prohlížeč fotky na JPEG převádí sám.
  if (typeof obsah !== "string" || !/^\/9j\/[A-Za-z0-9+/]+=*$/.test(obsah)) {
    throw new ChybaDat("Obrázek se nepodařilo přečíst.");
  }
  if (obsah.length > MAX_OBRAZEK) throw new ChybaDat("Obrázek je moc velký.");
  const cesta = `assets/img/uploads/${crypto.randomUUID()}.jpg`;
  await github(env, cesta, {
    method: "PUT",
    body: { message: "Administrace: nový obrázek", content: obsah },
  });
  return json({ cesta });
};

const nactiObrazek = async (env, cesta) => {
  if (!CESTA_OBRAZKU.test(cesta)) return chyba("Obrázek neexistuje.", 404);
  const r = await github(env, cesta, { raw: true });
  const pripona = cesta.split(".").pop().toLowerCase().replace("jpg", "jpeg");
  return new Response(r.body, {
    headers: { "Content-Type": `image/${pripona}`, "Cache-Control": "private, max-age=3600" },
  });
};

const api = async (request, env, url) => {
  const { method } = request;
  const cesta = url.pathname.slice("/api/".length);
  // Zápis jen z vlastní stránky (ochrana proti CSRF).
  if (method !== "GET" && request.headers.get("Origin") !== url.origin) {
    return chyba("Neplatný požadavek.", 403);
  }
  if (method === "GET" && cesta === "obsah") return nactiObsah(env);
  if (method === "GET" && cesta.startsWith("obrazek/")) {
    return nactiObrazek(env, cesta.slice("obrazek/".length));
  }
  if (method === "POST" && cesta === "obrazek") return ulozObrazek(request, env);
  if (method === "PUT" && Object.hasOwn(CASTI, cesta)) return ulozCast(request, env, cesta);
  return chyba("Nenalezeno.", 404);
};

const vyrid = async (request, env, { prihlasen }) => {
  if (!(await prihlasen(request, env))) return chyba("Nejsi přihlášená.", 403);
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
  try {
    return await api(request, env, url);
  } catch (e) {
    if (e instanceof ChybaDat) return chyba(e.message, 400);
    if (e instanceof SyntaxError) return chyba("Neplatná data.", 400);
    console.error(e);
    if (e.status === 409) {
      return chyba("Obsah mezitím změnil někdo jiný. Obnov stránku a změnu zadej znovu.", 409);
    }
    if (e.status === 401 || e.status === 403) {
      return chyba("Administrace ztratila přístup k webu. Napiš prosím Petrovi.", 502);
    }
    return chyba("Něco se nepovedlo. Zkus to prosím za chvíli znovu.", 502);
  }
};

export const zpracuj = async (request, env, moznosti) => {
  const r = await vyrid(request, env, moznosti);
  const odpoved = new Response(r.body, r);
  for (const [k, v] of Object.entries(HLAVICKY)) odpoved.headers.set(k, v);
  return odpoved;
};
