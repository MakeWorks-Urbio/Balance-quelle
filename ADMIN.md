# Administrace obsahu (větev `cms`)

Aranka si sama mění **ceník** (Reiki, Massage), **aktuality**, **oznámení
na úvodní stránce** a zobrazení **Instagramu** na adrese `admin.balance-quelle.com`. Přihlašuje se kódem,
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
- **Instagram:** Aranka se přihlásí tlačítkem v administraci. Worker pak každou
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
5. **Zkouška:** `GITHUB_BRANCH` je `cms`, změny se tedy na ostrém webu
   neprojeví. Ověř přihlášení, uložení, a že cizí e-mail se dovnitř nedostane.
6. **Instagram** (nepovinné, jde doplnit kdykoli):
   - Arančin účet musí být profesní a veřejný (`balance_quelle` je).
   - Na https://developers.facebook.com/apps vytvoř aplikaci s use case
     **Manage messaging & content on Instagram** a v něm (*Customize*) otevři
     **API setup with Instagram login**. Ne „Unified login“, ten administrace
     nepoužívá. Schválení Metou (App Review) není potřeba, stačí Standard
     Access, dokud aplikace slouží jen účtu, který je v ní přidaný.
   - V části *Generate access tokens* → **Add account** přidej účet
     `balance_quelle`. Pozvánku Aranka přijme na instagram.com: Settings →
     Website permissions → Apps and websites → Tester invites. Token
     negeneruj, administrace si ho vyřídí sama. Webhooks přeskoč.
   - *Set up Instagram business login* → Redirect URL
     `https://admin.balance-quelle.com/api/instagram/zpet`
   - **Instagram app ID** (ne „App ID“ z App settings) dej do
     `INSTAGRAM_APP_ID` ve `wrangler.jsonc`. **Instagram app secret** vlož přes
     `npx wrangler secret put INSTAGRAM_APP_SECRET`, pak `npm run deploy`.
     Potom už Aranka klikne na „Připojit Instagram“.
   - **Datenschutz:** před zapnutím na ostrém webu upravit větu v
     `datenschutz.html`, že se na webu nezobrazuje obsah sociálních sítí
     („…es werden keine Inhalte oder Plugins der Plattformen eingebunden“).
7. **Ostrý provoz:** sloučit `cms` do `main`, přepnout `GITHUB_BRANCH` na
   `main` a znovu `npm run deploy`.

Po spuštění platí `git pull` před každou prací dvojnásob: Aranka zapisuje do
stejného repa.
