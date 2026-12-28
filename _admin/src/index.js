import { createRemoteJWKSet, jwtVerify } from "jose";
import { zpracuj } from "./admin.js";
import { synchronizuj } from "./instagram.js";

let klice;

// Ověří podpis přihlášení z Cloudflare Access. Bez platného podpisu vrací false.
const prihlasen = async (request, env) => {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token || !env.TEAM_DOMAIN || !env.POLICY_AUD) return false;
  try {
    klice ??= createRemoteJWKSet(new URL(`${env.TEAM_DOMAIN}/cdn-cgi/access/certs`));
    await jwtVerify(token, klice, { issuer: env.TEAM_DOMAIN, audience: env.POLICY_AUD });
    return true;
  } catch {
    return false;
  }
};

export default {
  fetch: (request, env) => zpracuj(request, env, { prihlasen }),
  // Pravidelné načtení nových příspěvků (crons ve wrangler.jsonc).
  scheduled: (_, env) => synchronizuj(env),
};
