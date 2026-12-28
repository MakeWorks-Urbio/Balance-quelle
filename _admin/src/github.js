class ChybaGitHubu extends Error {
  constructor(status) {
    super(`GitHub ${status}`);
    this.status = status;
  }
}

export const doBase64 = (bajty) => {
  let bin = "";
  for (const b of bajty) bin += String.fromCharCode(b);
  return btoa(bin);
};
const zBase64 = (s) =>
  new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

export const github = async (env, cesta, { method = "GET", body, raw = false } = {}) => {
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

export const nactiJson = async (env, soubor) => {
  const { content, sha } = await (await github(env, soubor)).json();
  return { data: JSON.parse(zBase64(content)), sha };
};

// Zapíše JSON a vrátí jeho novou verzi (sha).
export const zapisJson = async (env, soubor, data, sha, popis) => {
  const r = await github(env, soubor, {
    method: "PUT",
    body: {
      message: `Administrace: ${popis}`,
      content: doBase64(new TextEncoder().encode(JSON.stringify(data, null, 2) + "\n")),
      sha,
    },
  });
  return (await r.json()).content.sha;
};
