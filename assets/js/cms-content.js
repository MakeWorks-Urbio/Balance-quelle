// Obsah spravovaný přes administraci (_admin/): ceny, aktuality, galerie, Instagram, popup.
// Statický obsah v HTML zůstává jako fallback — přepíše se jen při úspěšném
// načtení JSON, takže bez content/ souborů web vypadá beze změny.

const escapeHtml = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );

const loadJSON = async (path) => {
  try {
    const r = await fetch(path, { cache: "no-store" });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
};

// Formátovaný text (pole text) je HTML, které před uložením kontroluje
// _admin/src/validace.js: jen odstavce, nadpisy, seznamy, tučné a kurzíva.

// Barva písma, která je na vlastním pozadí čitelná (podle svítivosti, WCAG).
// Stejná funkce je v _admin/public/admin.js.
const citelnaBarva = (pozadi) => {
  const [r, g, b] = pozadi.match(/\w\w/g).map((h) => {
    const c = parseInt(h, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const svitivost = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return svitivost > 0.31 ? "#372e32" : svitivost > 0.18 ? "#000" : "#fff";
};

// Pozadí je buď název webové barvy, nebo vlastní barva ve tvaru #rrggbb.
const obarvi = (prvek, barva) => {
  const vlastni = /^#[0-9a-f]{6}$/.test(barva);
  const pismo = vlastni ? citelnaBarva(barva) : "";
  prvek.dataset.hintergrund = !vlastni ? barva : pismo === "#fff" ? "dunkel" : "eigen";
  prvek.style.background = vlastni ? barva : "";
  prvek.style.color = pismo;
};

// --- Ceník (reiki.html / massage.html) ---
const priceList = document.querySelector("[data-preise]");
if (priceList) {
  loadJSON("content/preise.json").then((data) => {
    const items = data?.[priceList.dataset.preise];
    if (!Array.isArray(items) || !items.length) return;
    priceList.innerHTML = items
      .map(
        (i) => `<li>
          <span class="what">${escapeHtml(i.name)}<span class="meta">${escapeHtml(i.dauer)}</span></span>
          <span class="price">${escapeHtml(i.preis)}</span>
        </li>`
      )
      .join("");
  });
}

// --- Aktuality (aktuelles.html) ---
const postsWrap = document.querySelector("[data-aktuelles]");
if (postsWrap) {
  loadJSON("content/aktuelles.json").then((data) => {
    const posts = data?.beitraege;
    if (!Array.isArray(posts)) return;
    postsWrap.innerHTML = posts
      .map(
        (p) => `<article class="post-card">
          ${p.bild ? `<img src="${escapeHtml(p.bild)}" alt="${escapeHtml(p.titel)}" loading="lazy">` : ""}
          <div class="post-body" data-ausrichtung="${escapeHtml(p.ausrichtung)}">
            <h3>${escapeHtml(p.titel)}</h3>
            ${p.text ? `<div class="freitext">${p.text}</div>` : ""}
            <p class="post-date">${escapeHtml(p.datum)}</p>
          </div>
        </article>`
      )
      .join("");
    postsWrap.querySelectorAll(".post-body").forEach((b, i) => obarvi(b, posts[i].hintergrund ?? ""));
  });
}

// --- Galerie (galerie.html) ---
const galerie = document.querySelector("[data-galerie]");
if (galerie) {
  loadJSON("content/galerie.json").then((data) => {
    const bilder = data?.bilder;
    if (!Array.isArray(bilder) || !bilder.length) return;
    galerie.innerHTML = bilder
      .map((b) => `<figure class="reveal"><img src="${escapeHtml(b.bild)}" alt="${escapeHtml(b.alt)}" loading="lazy"></figure>`)
      .join("");
    // observer je v main.js, postupně odkrývá prvky při scrollu
    galerie.querySelectorAll(".reveal").forEach((f) => observer.observe(f));
  });
}

// --- Instagram (index.html) ---
// Náhledy leží na našem webu, s Instagramem se prohlížeč spojí až po kliknutí.
const insta = document.getElementById("instagram");
if (insta) {
  loadJSON("content/instagram.json").then((data) => {
    if (data?.aktiv !== "ano" || !data.beitraege?.length) return;
    insta.querySelector("h2").textContent = `@${data.konto}`;
    insta.querySelector(".insta-btn").href = `https://www.instagram.com/${encodeURIComponent(data.konto)}/`;
    insta.querySelector(".insta-grid").innerHTML = data.beitraege
      .map(
        (p) => `<li><a href="${escapeHtml(p.link)}" target="_blank" rel="noopener">
          <img src="${escapeHtml(p.bild)}" alt="${escapeHtml(p.text || "Instagram")}" loading="lazy">
          ${p.video ? '<span class="insta-video"><svg viewBox="0 0 12 14" aria-hidden="true"><path d="M0 0l12 7-12 7z"/></svg></span>' : ""}
          ${p.text ? `<span class="insta-text" aria-hidden="true"><span>${escapeHtml(p.text)}</span></span>` : ""}
        </a></li>`
      )
      .join("");
    insta.hidden = false;
  });
}

// --- Popup s oznámením (index.html) ---
const popup = document.getElementById("popup");
if (popup) {
  loadJSON("content/popup.json").then((data) => {
    // aktiv: "ano" z administrace (starší verze používaly true)
    const zapnuto = data?.aktiv === true || String(data?.aktiv).toLowerCase() === "ano";
    if (!zapnuto || sessionStorage.getItem("popupDismissed")) return;

    popup.querySelector("h3").textContent = data.titel ?? "";
    const textEl = popup.querySelector(".popup-text");
    textEl.innerHTML = data.text ?? "";
    textEl.hidden = !data.text;
    const telo = popup.querySelector(".popup-body");
    obarvi(telo, data.hintergrund ?? "");
    telo.dataset.ausrichtung = data.ausrichtung ?? "mitte";

    const img = popup.querySelector(".popup-bild");
    if (data.bild) {
      img.src = data.bild;
      img.alt = data.titel ?? "";
      img.hidden = false;
    }

    const btn = popup.querySelector(".popup-btn");
    if (data.button_text && data.button_link) {
      btn.textContent = data.button_text;
      btn.href = data.button_link;
      btn.hidden = false;
    }

    popup.hidden = false;
    document.body.classList.add("popup-open");

    const close = () => {
      popup.hidden = true;
      document.body.classList.remove("popup-open");
      sessionStorage.setItem("popupDismissed", "1");
    };
    popup.querySelector(".popup-close").addEventListener("click", close);
    popup.addEventListener("click", (e) => {
      if (e.target === popup) close();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !popup.hidden) close();
    });
  });
}
