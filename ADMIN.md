# Administrace obsahu

Aranka si sama mění **ceník** (Reiki, Massage), **aktuality**, **fotky
v galerii** a **oznámení na úvodní stránce** na adrese `admin.balance-quelle.com`. Přihlašuje se kódem,
který jí přijde na e-mail. GitHub ani heslo nepotřebuje. Návod pro ni je
v NAVOD-ARANKA.md.

## Jak to funguje

```
Aranka → Cloudflare Access (kód na e-mail) → Worker (_admin/) → GitHub → web
```

- Obsah je v `content/*.json`, stránky ho načítají přes
  `assets/js/cms-content.js`. Statický obsah v HTML je záloha pro případ, že
  se JSON nenačte.
- Uložení = commit do repa („Administrace: …“), každá změna jde tedy vrátit.
- Nahrané fotky prohlížeč zmenší na max. 1600 px a uloží jako JPEG do
  `assets/img/uploads/`.
- Worker ověřuje podpis přihlášení z Access u každého požadavku. Bez vyplněných
  `TEAM_DOMAIN` a `POLICY_AUD` nepustí nikoho.
- Klíč ke GitHubu je jen v Cloudflare jako tajná proměnná, nikdy v repu.
- Složka začíná podtržítkem, aby ji GitHub Pages nepublikovaly.
- **Instagram** (zatím vypnutý, viz krok 6): Aranka se přihlásí tlačítkem v administraci. Worker pak každou
  hodinu zkontroluje 4 poslední příspěvky, náhledy uloží do
  `assets/img/instagram/` a seznam do `content/instagram.json`. Prohlížeč
  návštěvníka se s Instagramem spojí až po kliknutí na příspěvek.
  Klíč k účtu je v úložišti Workeru (KV) a prodlužuje se sám.
- Ceník Pilates v administraci není, protože na webu ceny Pilates nejsou.

## Vyzkoušení na počítači

```bash
cd _admin && npm install && npm run nahled
```

Administrace běží na http://localhost:8124, web s právě provedenými změnami na
http://localhost:8125. Bez přihlášení, nic se nikam neukládá a místo skutečného
Instagramu jsou ukázkové příspěvky.
Testy: `npm test`.

## Zprovoznění (jednou, potřebuje účty majitele)

1. **Klíč ke GitHubu** — účet MakeWorks-Urbio → Settings → Developer settings →
   Fine-grained tokens. Jen repozitář `Balance-quelle`, jen oprávnění
   **Contents: Read and write**. Poznač si datum vypršení: po něm přestane
   administrace fungovat, dokud se klíč nevymění (krok 4).
2. **Cloudflare Access** — Zero Trust → Access → Applications → Self-hosted:
   - doména `admin.balance-quelle.com`, celá (bez cesty)
   - pravidlo Allow → Emails: Arančin e-mail a tvůj
   - způsob přihlášení One-time PIN (u nových účtů je potřeba ho zapnout)
   - délka přihlášení 1 měsíc
3. Do `_admin/wrangler.jsonc` doplň `TEAM_DOMAIN`
   (`https://<tým>.cloudflareaccess.com`) a `POLICY_AUD` (AUD tag aplikace).
   Nejsou tajné.
4. V `_admin/`: `npx wrangler login`, `npm run deploy` a pak
   `npx wrangler secret put GITHUB_TOKEN` (klíč vložit až na výzvu).
5. **Zkouška:** `GITHUB_BRANCH` ve `wrangler.jsonc` přepni na `cms` a znovu
   `npm run deploy`, změny se pak na ostrém webu neprojeví. Ověř přihlášení,
   uložení, a že cizí e-mail se dovnitř nedostane.
6. **Instagram** (odložený, 29. 12. 2026): dokud chybí `INSTAGRAM_APP_ID`
   a `INSTAGRAM_APP_SECRET`, v administraci se neukazuje.
   - Administrace je napsaná pro „Instagram login“. Ten Meta novým aplikacím
     nenabízí, jen „Unified login“. `_admin/src/instagram.js` by se tedy musel
     přepsat.
   - „Unified login“ vyžaduje i oprávnění ke zprávám (nejde odebrat) a podle
     dokumentace musí mít Aranka roli v aplikaci a vlastní firemní portfolio.
   - Aplikace „Balance Quelle Web“ u Mety je založená pod portfoliem
     „Balance Quelle“, žádný účet k ní připojený není.
   - Před zapnutím: v `datenschutz.html` vrátit větu o náhledech z Instagramu
     (commit `2e12532`) a do NAVOD-ARANKA.md doplnit část o Instagramu.
7. **Ostrý provoz:** `GITHUB_BRANCH` je `main` (spuštěno 29. 12. 2026).

Po spuštění platí `git pull` před každou prací dvojnásob: Aranka zapisuje do
stejného repa.
