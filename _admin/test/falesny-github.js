import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const KOREN = new URL("../../", import.meta.url);

// Nahradí volání GitHub API: čte soubory z projektu, zápisy drží jen v paměti.
export const falesnyGithub = () => {
  const zapsane = new Map();
  const pozadavky = [];
  const precti = async (cesta) => zapsane.get(cesta) ?? readFile(new URL(cesta, KOREN));
  const otisk = (b) => createHash("sha1").update(b).digest("hex");

  const fetch = async (adresa, { method, headers, body }) => {
    const url = new URL(adresa);
    const cesta = url.pathname.split("/contents/")[1];
    pozadavky.push({ url, method, headers, body: body && JSON.parse(body) });
    const stary = await precti(cesta).catch(() => null);
    if (method === "PUT") {
      const { content, sha } = JSON.parse(body);
      if (stary && otisk(stary) !== sha) return Response.json({}, { status: 409 });
      const novy = Buffer.from(content, "base64");
      zapsane.set(cesta, novy);
      return Response.json({ content: { sha: otisk(novy) } });
    }
    if (!stary) return Response.json({}, { status: 404 });
    if (headers.Accept.includes("raw")) return new Response(stary);
    return Response.json({ content: stary.toString("base64"), sha: otisk(stary) });
  };
  return { fetch, zapsane, pozadavky };
};

export const ENV = { GITHUB_REPO: "test/web", GITHUB_BRANCH: "vetev", GITHUB_TOKEN: "test" };
