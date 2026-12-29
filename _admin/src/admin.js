import { github, nactiJson, zapisJson } from "./github.js";
import * as instagram from "./instagram.js";
import { CASTI, CESTA_OBRAZKU, ChybaDat } from "./validace.js";

const MAX_OBRAZEK = 4_000_000; // délka base64, tedy asi 3 MB

const HLAVICKY = {
  "Content-Security-Policy":
    "default-src 'self'; img-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex",
  "Referrer-Policy": "same-origin",
};

const json = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const chyba = (zprava, status) => json({ chyba: zprava }, status);

const nactiObsah = async (env) => {
  const casti = await Promise.all(
    Object.entries(CASTI).map(async ([nazev, { soubor }]) => [nazev, await nactiJson(env, soubor)])
  );
  return json(Object.fromEntries(casti));
};

const ulozCast = async (request, env, nazev) => {
  const { data, sha } = await request.json();
  if (typeof sha !== "string") throw new ChybaDat("Chybí verze obsahu, obnov stránku.");
  const { soubor, popis, over } = CASTI[nazev];
  const cista = over(data);
  return json({ data: cista, sha: await zapisJson(env, soubor, cista, sha, popis) });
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
  if (!CESTA_OBRAZKU.test(cesta) && !instagram.CESTA_NAHLEDU.test(cesta)) {
    return chyba("Obrázek neexistuje.", 404);
  }
  const r = await github(env, cesta, { raw: true });
  const pripona = cesta.split(".").pop().toLowerCase().replace("jpg", "jpeg");
  return new Response(r.body, {
    headers: { "Content-Type": `image/${pripona}`, "Cache-Control": "private, max-age=3600" },
  });
};

const presmeruj = (kam, cookie) =>
  new Response(null, { status: 302, headers: { Location: kam, "Set-Cookie": cookie } });
const cookieStavu = (stav, vterin) =>
  `ig_stav=${stav}; Path=/api/instagram; Max-Age=${vterin}; HttpOnly; Secure; SameSite=Lax`;

const apiInstagram = async (request, env, url, co) => {
  const zpet = `${url.origin}/api/instagram/zpet`;
  switch (co) {
    case "GET instagram":
      return json(await instagram.stav(env));
    case "PUT instagram":
      return json(await instagram.zapni(env, (await request.json()).aktiv === "ano"));
    case "POST instagram/nacist":
      await instagram.synchronizuj(env);
      return json(await instagram.stav(env));
    case "POST instagram/odpojit":
      return json(await instagram.odpoj(env));
    case "GET instagram/prihlaseni": {
      // Náhodný kód v cookie zaručí, že návrat z Instagramu patří k tomuhle přihlášení.
      const stav = crypto.randomUUID();
      return presmeruj(instagram.adresaPrihlaseni(env, zpet, stav), cookieStavu(stav, 600));
    }
    case "GET instagram/zpet": {
      const hotovo = (vysledek) =>
        presmeruj(`${url.origin}/?instagram=${vysledek}#instagram`, cookieStavu("", 0));
      const stav = request.headers.get("Cookie")?.match(/(?:^|; )ig_stav=([\w-]+)/)?.[1];
      if (url.searchParams.has("error")) return hotovo("zruseno");
      if (!stav || url.searchParams.get("state") !== stav) return hotovo("chyba");
      try {
        await instagram.pripoj(env, url.searchParams.get("code"), zpet);
        return hotovo("ok");
      } catch (e) {
        console.error(e);
        return hotovo("chyba");
      }
    }
  }
  return chyba("Nenalezeno.", 404);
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
  if (cesta === "instagram" || cesta.startsWith("instagram/")) {
    return apiInstagram(request, env, url, `${method} ${cesta}`);
  }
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
    if (e instanceof instagram.ChybaInstagramu) return chyba(e.message, 502);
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
