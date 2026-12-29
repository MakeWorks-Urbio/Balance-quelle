// Instagram na úvodní stránce: přihlášení, načtení posledních příspěvků a jejich
// uložení na web. Náhledy se kopírují do repa, takže se návštěvníci s Instagramem
// vůbec nespojí (DSGVO) a web funguje, i když je Instagram nedostupný.
import { doBase64, github, nactiJson, zapisJson } from "./github.js";

const API = "https://graph.instagram.com";
const VERZE = "v27.0";
const SOUBOR = "content/instagram.json";
const POCET = 4;
const DEN = 86_400_000;
const PRIPONY = { "image/jpeg": "jpg", "image/webp": "webp", "image/png": "png" };

export const CESTA_NAHLEDU = /^assets\/img\/instagram\/\d+\.(jpg|webp|png)$/;

export class ChybaInstagramu extends Error {}

// Klíč k účtu je jen v úložišti Workeru, nikdy v repu ani v odpovědích prohlížeči.
const nactiUcet = (env) => env.ULOZISTE.get("instagram", "json");
const ulozUcet = (env, ucet) => env.ULOZISTE.put("instagram", JSON.stringify(ucet));

const volej = async (adresa, parametry, moznosti) => {
  const r = await fetch(`${adresa}?${new URLSearchParams(parametry)}`, moznosti);
  const data = await r.json().catch(() => ({}));
  if (r.ok) return data;
  console.error("Instagram", r.status, data.error?.code, data.error?.message ?? data.error_message);
  // Kód 190 = přihlášení vypršelo nebo ho Aranka v Instagramu zrušila.
  const e = new ChybaInstagramu(
    data.error?.code === 190
      ? "Přihlášení k Instagramu vypršelo. Připoj ho prosím znovu."
      : "Instagram teď neodpovídá. Zkus to prosím za chvíli znovu."
  );
  e.vyprselo = data.error?.code === 190;
  throw e;
};

// Dokumentace uvádí odpověď zabalenou v poli data, API ji umí vrátit i přímo.
const rozbal = (odpoved) => odpoved.data?.[0] ?? odpoved;

export const adresaPrihlaseni = (env, zpet, stav) => {
  if (!env.INSTAGRAM_APP_ID) throw new ChybaInstagramu("Připojení Instagramu ještě není nastavené.");
  return `https://www.instagram.com/oauth/authorize?${new URLSearchParams({
    client_id: env.INSTAGRAM_APP_ID,
    redirect_uri: zpet,
    response_type: "code",
    scope: "instagram_business_basic",
    state: stav,
  })}`;
};

export const stav = async (env) => {
  const [ucet, { data }] = await Promise.all([nactiUcet(env), nactiJson(env, SOUBOR)]);
  return {
    nastaveno: Boolean(env.INSTAGRAM_APP_ID && env.INSTAGRAM_APP_SECRET),
    pripojeno: Boolean(ucet),
    nacteno: ucet?.nacteno ?? null,
    chyba: ucet?.chyba ?? "",
    ...data,
  };
};

export const zapni = async (env, zapnout) => {
  const { data, sha } = await nactiJson(env, SOUBOR);
  if (zapnout && !data.beitraege.length) {
    throw new ChybaInstagramu("Zatím není co zobrazit. Nejdřív připoj Instagram.");
  }
  const popis = zapnout ? "Instagram zapnutý" : "Instagram vypnutý";
  await zapisJson(env, SOUBOR, { ...data, aktiv: zapnout ? "ano" : "ne" }, sha, popis);
  return stav(env);
};

const stahniNahled = async (env, prispevek) => {
  // U videí a reels je v media_url samo video, náhled je zvlášť.
  const adresa = prispevek.thumbnail_url ?? prispevek.media_url;
  if (!adresa) return null;
  const r = await fetch(adresa);
  const pripona = PRIPONY[r.headers.get("Content-Type")?.split(";")[0]];
  if (!r.ok || !pripona) return null;
  const cesta = `assets/img/instagram/${prispevek.id}.${pripona}`;
  try {
    await github(env, cesta, {
      method: "PUT",
      body: {
        message: "Administrace: náhled z Instagramu",
        content: doBase64(new Uint8Array(await r.arrayBuffer())),
      },
    });
  } catch (e) {
    // 422 = soubor už tam je z dřívějška, stačí ho použít.
    if (e.status !== 422) throw e;
  }
  return cesta;
};

// Zapíše seznam příspěvků na web a smaže náhledy, které už se nepoužívají.
const zapisPrispevky = async (env, { data, sha }, nova, popis) => {
  await zapisJson(env, SOUBOR, nova, sha, popis);
  const pouzite = new Set(nova.beitraege.map((p) => p.bild));
  for (const { bild } of data.beitraege) {
    if (pouzite.has(bild)) continue;
    const soubor = await (await github(env, bild)).json();
    await github(env, bild, {
      method: "DELETE",
      body: { message: "Administrace: starý náhled z Instagramu", sha: soubor.sha },
    });
  }
};

const nactiPrispevky = async (env, ucet) => {
  const { data: prispevky } = await volej(`${API}/${VERZE}/${ucet.id}/media`, {
    fields: "id,media_type,media_url,thumbnail_url,permalink,caption,timestamp",
    limit: POCET * 2, // rezerva za příspěvky bez použitelného náhledu
    access_token: ucet.token,
  });
  const ulozene = await nactiJson(env, SOUBOR);
  const beitraege = [];
  for (const p of prispevky) {
    if (beitraege.length === POCET) break;
    const bild =
      ulozene.data.beitraege.find((s) => s.id === p.id)?.bild ?? (await stahniNahled(env, p));
    if (!bild) continue;
    beitraege.push({
      id: p.id,
      bild,
      link: p.permalink,
      text: (p.caption ?? "").trim().slice(0, 300),
      datum: p.timestamp,
      video: p.media_type === "VIDEO",
    });
  }
  const nova = { aktiv: ulozene.data.aktiv, konto: ucet.jmeno, beitraege };
  if (JSON.stringify(nova) !== JSON.stringify(ulozene.data)) {
    await zapisPrispevky(env, ulozene, nova, "nové příspěvky z Instagramu");
  }
};

export const synchronizuj = async (env) => {
  const ucet = await nactiUcet(env);
  if (!ucet) return;
  try {
    // Přihlášení platí 60 dní, v půlce ho prodloužíme.
    if (ucet.vyprsi - Date.now() < 30 * DEN) {
      const novy = await volej(`${API}/refresh_access_token`, {
        grant_type: "ig_refresh_token",
        access_token: ucet.token,
      });
      ucet.token = novy.access_token;
      ucet.vyprsi = Date.now() + novy.expires_in * 1000;
      await ulozUcet(env, ucet);
    }
    await nactiPrispevky(env, ucet);
    await ulozUcet(env, { ...ucet, nacteno: Date.now(), chyba: "" });
  } catch (e) {
    if (e.vyprselo) await ulozUcet(env, { ...ucet, chyba: e.message });
    throw e;
  }
};

export const pripoj = async (env, kod, zpet) => {
  const kratky = rozbal(
    await volej("https://api.instagram.com/oauth/access_token", {}, {
      method: "POST",
      body: new URLSearchParams({
        client_id: env.INSTAGRAM_APP_ID,
        client_secret: env.INSTAGRAM_APP_SECRET,
        grant_type: "authorization_code",
        redirect_uri: zpet,
        code: kod,
      }),
    })
  );
  const dlouhy = await volej(`${API}/access_token`, {
    grant_type: "ig_exchange_token",
    client_secret: env.INSTAGRAM_APP_SECRET,
    access_token: kratky.access_token,
  });
  const profil = rozbal(
    await volej(`${API}/${VERZE}/me`, {
      fields: "user_id,username",
      access_token: dlouhy.access_token,
    })
  );
  await ulozUcet(env, {
    token: dlouhy.access_token,
    vyprsi: Date.now() + dlouhy.expires_in * 1000,
    id: profil.user_id,
    jmeno: profil.username,
  });
  await synchronizuj(env);
};

export const odpoj = async (env) => {
  const ulozene = await nactiJson(env, SOUBOR);
  await env.ULOZISTE.delete("instagram");
  await zapisPrispevky(env, ulozene, { aktiv: "ne", konto: "", beitraege: [] }, "Instagram odpojený");
  return stav(env);
};
