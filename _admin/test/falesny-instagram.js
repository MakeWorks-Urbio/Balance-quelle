import { readFile } from "node:fs/promises";

const OBRAZKY = new URL("../../assets/img/web/", import.meta.url);
const CDN = "https://nahledy.example.test/";

export const ENV_INSTAGRAM = { INSTAGRAM_APP_ID: "123", INSTAGRAM_APP_SECRET: "tajne" };

export const falesneUloziste = () => {
  const data = new Map();
  return {
    get: async (k) => JSON.parse(data.get(k) ?? "null"),
    put: async (k, v) => void data.set(k, v),
    delete: async (k) => void data.delete(k),
  };
};

// Ukázkové příspěvky s fotkami, které už na webu jsou.
const prispevek = (id, obrazek, media_type = "IMAGE", caption = "Yoga mit Aranka") => ({
  id,
  media_type,
  ...(media_type === "VIDEO"
    ? { media_url: `${CDN}video.mp4`, thumbnail_url: CDN + obrazek }
    : { media_url: CDN + obrazek }),
  permalink: "https://www.instagram.com/balance_quelle/",
  caption,
  timestamp: "2026-04-08T10:00:00+0000",
});

export const falesnyInstagram = () => {
  const ig = {
    volani: [],
    vyprselo: false,
    prispevky: [
      prispevek("104", "galerie-abend.jpg", "VIDEO", "Yoga mit Aranka"),
      prispevek("103", "aktuell-yoga-mit-aranka.jpg", "VIDEO", "Yoga mit Aranka"),
      prispevek("102", "aktuell-yoga-kurs.jpg", "IMAGE", "YOGA KURS"),
      prispevek("101", "galerie-studio.jpg", "CAROUSEL_ALBUM", "Pilates"),
      prispevek("100", "reiki-steine.jpg", "IMAGE", "Reiki"),
    ],
    prispevek,
  };
  ig.fetch = async (adresa, { method = "GET", body } = {}) => {
    const url = new URL(adresa);
    ig.volani.push({ url, method, body });
    if (String(adresa).startsWith(CDN)) {
      const typ = url.pathname.endsWith(".mp4") ? "video/mp4" : "image/jpeg";
      return new Response(await readFile(new URL(url.pathname.slice(1), OBRAZKY)), {
        headers: { "Content-Type": typ },
      });
    }
    if (url.href.startsWith("https://api.instagram.com/oauth/access_token")) {
      if (body.get("client_secret") !== "tajne") return Response.json({}, { status: 400 });
      return Response.json({ access_token: "kratky", user_id: "9" });
    }
    if (ig.vyprselo) return Response.json({ error: { code: 190 } }, { status: 400 });
    const token = url.searchParams.get("access_token");
    if (url.pathname === "/access_token" && token === "kratky") {
      return Response.json({ access_token: "dlouhy", expires_in: 5_184_000 });
    }
    if (url.pathname === "/refresh_access_token") {
      return Response.json({ access_token: "prodlouzeny", expires_in: 5_184_000 });
    }
    if (url.pathname.endsWith("/me")) {
      return Response.json({ data: [{ user_id: "17841", username: "balance_quelle" }] });
    }
    if (url.pathname.endsWith("/17841/media")) return Response.json({ data: ig.prispevky });
    return Response.json({ error: { code: 100 } }, { status: 400 });
  };
  return ig;
};
