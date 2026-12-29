const $ = (id) => document.getElementById(id);
const obsahEl = $("obsah");
const lista = $("lista");
const ulozitBtn = $("ulozit");

let obsah; // { preise: { data, sha }, aktuelles: …, popup: … } — uložený stav
let instagram; // stav připojení a poslední příspěvky
let otevreno; // název právě otevřené části
const koncepty = {}; // rozpracované kopie dat, zůstávají i při přepnutí jinam
const noveFotky = new Map(); // dočasná adresa blob: → base64, nahraje se až při uložení
let poZmene = () => {}; // co překreslit po každé úpravě (náhled oznámení)

// --- Drobní pomocníci ---

const el = (tag, vlastnosti = {}, ...deti) => {
  const e = Object.assign(document.createElement(tag), vlastnosti);
  e.append(...deti.flat().filter((d) => d !== null && d !== undefined && d !== false));
  return e;
};

const IKONY = {
  prehled: '<rect x="3" y="3" width="7" height="8" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="15" width="7" height="6" rx="1.5"/>',
  preise: '<path d="M12.6 3H5a2 2 0 0 0-2 2v7.6a2 2 0 0 0 .6 1.4l6.9 6.9a2 2 0 0 0 2.8 0l7.6-7.6a2 2 0 0 0 0-2.8L14 3.6A2 2 0 0 0 12.6 3z"/><circle cx="8" cy="8" r="1.2"/>',
  aktuelles: '<rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M3 10h18M8 2.500v4M16 2.500v4"/>',
  galerie: '<rect x="3" y="7" width="14" height="14" rx="2.5"/><path d="M7 3h11a3 3 0 0 1 3 3v11M3.500 18.500l4-4 6 6"/>',
  popup: '<path d="M6 8.5a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 14.5 6 8.5M10 20a2.3 2.3 0 0 0 4 0"/>',
  instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.2 6.800h.01"/>',
  web: '<path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>',
  odhlasit: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  nahoru: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  dolu: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  smazat: '<path d="M4 7h16M9 7V4.500h6V7M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
  pridat: '<path d="M12 5v14M5 12h14"/>',
  obrazek: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
  obnovit: '<path d="M20 11a8 8 0 0 0-14.3-4L3 9.500M3 4v5.500h5.500M4 13a8 8 0 0 0 14.3 4l2.7-2.500M21 20v-5.500h-5.5"/>',
  tucne: '<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.500 3.500 0 0 1 0 7H7z"/>',
  kurziva: '<path d="M10 5h7M7 19h7M14 5l-4 14"/>',
  nadpis: '<path d="M6 5v14M18 5v14M6 12h12"/>',
  odrazky: '<path d="M9 6h11M9 12h11M9 18h11M4.500 6h.01M4.500 12h.01M4.500 18h.01"/>',
  vlevo: '<path d="M4 6h16M4 12h10M4 18h13"/>',
  naStred: '<path d="M4 6h16M7 12h10M5.500 18h13"/>',
  ok: '<circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  chyba: '<circle cx="12" cy="12" r="9"/><path d="M12 7.500v5M12 16h.01"/>',
  zavrit: '<path d="M6 6l12 12M18 6 6 18"/>',
};
const ikona = (jmeno) => {
  const e = el("span", { className: "ikona", ariaHidden: "true" });
  e.innerHTML = `<svg viewBox="0 0 24 24">${IKONY[jmeno]}</svg>`;
  return e;
};

const tlacitko = (text, onclick, { trida = "", obrazek } = {}) =>
  el("button", { type: "button", className: `tl ${trida}`, onclick }, obrazek && ikona(obrazek), text);
const ikonove = (popis, jmeno, onclick, trida = "") =>
  el("button", { type: "button", className: `ctverec ${trida}`, title: popis, ariaLabel: popis, onclick }, ikona(jmeno));
const stitek = (text, trida = "") => el("span", { className: `stitek ${trida}`, textContent: text });

const vypinac = (popis, zapnuto, zmenit) => {
  const b = el("button", { type: "button", className: "vypinac", role: "switch", ariaLabel: popis, ariaChecked: String(zapnuto) });
  b.onclick = () => zmenit(b.ariaChecked !== "true", b);
  return b;
};

const hlava = (nadpis, popis) =>
  el("div", { className: "hlava" }, el("div", {}, el("h1", { textContent: nadpis }), el("p", { textContent: popis })));

const obrazek = (bild, alt = "") =>
  el("img", { loading: "lazy", src: bild.startsWith("blob:") ? bild : `/api/obrazek/${bild}`, alt });

// --- Hlášky a potvrzení ---

let casovac;
const schovejHlasku = () => {
  clearTimeout(casovac);
  $("hlaska").replaceChildren();
};
// Chyby zůstávají, dokud je člověk nezavře.
const hlaska = (text, { druh = "ok", akce } = {}) => {
  schovejHlasku();
  $("hlaska").append(
    el("div", { className: druh },
      ikona(druh),
      el("span", { textContent: text }),
      akce && tlacitko(akce.text, () => { schovejHlasku(); akce.proved(); }),
      ikonove("Zavřít", "zavrit", schovejHlasku))
  );
  if (druh === "ok") casovac = setTimeout(schovejHlasku, 7000);
};
const hlaskaChyby = (e) => hlaska(e.message, { druh: "chyba" });

const potvrd = (nadpis, text, ano) =>
  new Promise((hotovo) => {
    const d = $("dialog");
    d.returnValue = "";
    d.replaceChildren(
      el("h2", { id: "dialog-nadpis", textContent: nadpis }),
      el("p", { textContent: text }),
      el("div", { className: "radek" },
        tlacitko("Zrušit", () => d.close()),
        tlacitko(ano, () => d.close("ano"), { trida: "nebezpecne" }))
    );
    d.onclose = () => hotovo(d.returnValue === "ano");
    d.showModal();
  });

// --- Data ---

const api = async (cesta, method = "GET", telo) => {
  let r;
  try {
    r = await fetch(`/api/${cesta}`, {
      method,
      headers: telo && { "Content-Type": "application/json" },
      body: telo && JSON.stringify(telo),
    });
  } catch {
    // Vypršelé přihlášení přesměruje jinam a prohlížeč požadavek zastaví.
    throw new Error("Nepodařilo se spojit. Zkontroluj internet, případně obnov stránku a znovu se přihlas.");
  }
  const odpoved = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(odpoved.chyba ?? "Něco se nepovedlo. Zkus to prosím znovu.");
  return odpoved;
};

const koncept = (klic) => (koncepty[klic] ??= structuredClone(obsah[klic].data));
const jeZmeneno = (klic) =>
  klic in koncepty && JSON.stringify(koncepty[klic]) !== JSON.stringify(obsah[klic].data);

const obnovStav = () => {
  lista.hidden = !jeZmeneno(otevreno);
  for (const a of $("menu").children) a.classList.toggle("zmeneno", jeZmeneno(a.hash.slice(1)));
};
const zmena = () => {
  obnovStav();
  poZmene();
};

// --- Stavební prvky formulářů ---

const vstup = (objekt, klic, { maxLength = 120, ...dalsi } = {}) => {
  const v = el("input", { value: objekt[klic] ?? "", maxLength, ...dalsi });
  v.oninput = () => {
    objekt[klic] = v.value;
    zmena();
  };
  return v;
};
const pole = (popis, ovladac, napoveda) =>
  el("label", { className: "pole" }, popis, napoveda && el("small", { textContent: ` ${napoveda}` }), ovladac);

// Zmenší fotku a převede ji na JPEG, aby šla nahrát rovnou z mobilu.
const pripravFotku = async (soubor) => {
  const zdroj = URL.createObjectURL(soubor);
  try {
    const img = el("img", { src: zdroj });
    await img.decode();
    const pomer = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const platno = el("canvas", {
      width: Math.round(img.naturalWidth * pomer),
      height: Math.round(img.naturalHeight * pomer),
    });
    const ctx = platno.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, platno.width, platno.height);
    ctx.drawImage(img, 0, 0, platno.width, platno.height);
    const blob = await new Promise((hotovo) => platno.toBlob(hotovo, "image/jpeg", 0.86));
    const adresa = URL.createObjectURL(blob);
    noveFotky.set(adresa, platno.toDataURL("image/jpeg", 0.86).split(",")[1]);
    return adresa;
  } finally {
    URL.revokeObjectURL(zdroj);
  }
};

const NEJDE_OTEVRIT = "Tenhle obrázek nejde otevřít. Zkus prosím jiný (JPG nebo PNG).";

const foto = (objekt, { povinna = false } = {}) => {
  const obal = el("div", { className: "foto" });
  const vykresliFoto = () => {
    const vyber = el("input", { type: "file", accept: "image/*", hidden: true });
    vyber.onchange = async () => {
      if (!vyber.files[0]) return;
      try {
        objekt.bild = await pripravFotku(vyber.files[0]);
        zmena();
        vykresliFoto();
      } catch {
        hlaska(NEJDE_OTEVRIT, { druh: "chyba" });
      }
    };
    const { bild } = objekt;
    obal.replaceChildren(
      el("button", { type: "button", className: `fotka ${bild ? "ma" : ""}`, onclick: () => vyber.click() },
        bild ? obrazek(bild) : ikona("obrazek"),
        el("span", { className: "popis", textContent: bild ? "Vyměnit" : "Přidat obrázek" })),
      vyber,
      ...(bild && !povinna
        ? [tlacitko("Odebrat", () => { objekt.bild = ""; zmena(); vykresliFoto(); }, { trida: "tiche", obrazek: "smazat" })]
        : [])
    );
  };
  vykresliFoto();
  return obal;
};

// --- Formátovaný text ---

// Převede obsah editoru na HTML jen z povolených značek (stejné hlídá validace.js).
// Styly a značky, které si přidá prohlížeč, se tím zahodí.
const bezpecne = (s) =>
  s.replace(/\u00a0/g, " ").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const PISMO = { B: "strong", STRONG: "strong", I: "em", EM: "em" };
const radkove = (uzel) => {
  if (uzel.nodeType === Node.TEXT_NODE) return bezpecne(uzel.data);
  if (uzel.nodeName === "BR") return "<br>";
  const uvnitr = [...uzel.childNodes].map(radkove).join("");
  const z = PISMO[uzel.nodeName];
  return z && uvnitr ? `<${z}>${uvnitr}</${z}>` : uvnitr;
};
const cistyText = (editor) => {
  const bloky = [];
  const projdi = (rodic, znacka) => {
    let radek = "";
    const uzavri = () => {
      if (radek) bloky.push(`<${znacka}>${radek}</${znacka}>`);
      radek = "";
    };
    for (const u of rodic.childNodes) {
      if (/^(P|DIV|H[1-6]|UL|OL)$/.test(u.nodeName)) {
        uzavri();
        if (/^[UO]L$/.test(u.nodeName)) {
          const body = [...u.children].map((li) => `<li>${radkove(li)}</li>`).join("");
          if (body) bloky.push(`<ul>${body}</ul>`);
        } else {
          projdi(u, u.nodeName[0] === "H" ? "h4" : "p");
        }
      } else {
        radek += radkove(u);
      }
    }
    uzavri();
  };
  projdi(editor, "p");
  const prazdny = (b) => !b.replace(/<[^>]*>/g, "").trim();
  while (bloky.length && prazdny(bloky[0])) bloky.shift();
  while (bloky.length && prazdny(bloky.at(-1))) bloky.pop();
  return bloky.join("");
};
const jenText = (html) =>
  new DOMParser().parseFromString(html.replace(/<\/(p|h4|li)>|<br>/g, " "), "text/html").body.textContent;

const POZADI = [["", "Bez pozadí"], ["creme", "Krémové"], ["sand", "Pískové"], ["mauve", "Fialové"], ["dunkel", "Tmavé"]];
// Barva písma, která je na vlastním pozadí čitelná (podle svítivosti, WCAG).
// Stejná funkce je v assets/js/cms-content.js.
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
const ZAROVNANI = [["links", "Zarovnat vlevo", "vlevo"], ["mitte", "Zarovnat na střed", "naStred"]];

const textovyBlok = (objekt) => {
  const editor = el("div", { className: "editor freitext", contentEditable: "true", role: "textbox", ariaMultiLine: "true", ariaLabel: "Text" });
  editor.innerHTML = objekt.text;

  // Po klepnutí na tlačítko musí zůstat označený text, proto mousedown nic neudělá.
  const nastroj = (popis, jmeno, onclick) =>
    Object.assign(ikonove(popis, jmeno, onclick), { onmousedown: (e) => e.preventDefault() });
  const prikaz = (jmeno, hodnota) => {
    editor.focus();
    document.execCommand(jmeno, false, hodnota);
    zmeneno();
  };
  const jeNadpis = () => document.queryCommandValue("formatBlock") === "h4";
  const formaty = [
    [nastroj("Tučně", "tucne", () => prikaz("bold")), () => document.queryCommandState("bold")],
    [nastroj("Kurzíva", "kurziva", () => prikaz("italic")), () => document.queryCommandState("italic")],
    [nastroj("Mezititulek", "nadpis", () => prikaz("formatBlock", jeNadpis() ? "p" : "h4")), jeNadpis],
    [nastroj("Odrážky", "odrazky", () => prikaz("insertUnorderedList")), () => document.queryCommandState("insertUnorderedList")],
  ];
  const obnovFormaty = () => {
    for (const [b, plati] of formaty) b.ariaPressed = String(plati());
  };
  const zmeneno = () => {
    objekt.text = cistyText(editor);
    editor.classList.toggle("prazdny", !editor.textContent && !editor.querySelector("li"));
    obnovFormaty();
    zmena();
  };
  editor.oninput = zmeneno;
  editor.onkeyup = editor.onmouseup = obnovFormaty;
  editor.onfocus = () => {
    document.execCommand("styleWithCSS", false, false);
    document.execCommand("defaultParagraphSeparator", false, "p");
    obnovFormaty();
  };
  editor.onpaste = (e) => {
    e.preventDefault();
    document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
  };
  editor.ondrop = (e) => e.preventDefault();
  editor.classList.toggle("prazdny", !objekt.text);

  // Volba jedné možnosti ze skupiny (zarovnání, pozadí).
  const volba = (klic, tlacitka, ukaz) => {
    const oznac = () => {
      ukaz(objekt[klic]);
      for (const [hodnota, b] of tlacitka) b.ariaPressed = String(hodnota === objekt[klic]);
    };
    const zvol = (hodnota) => {
      objekt[klic] = hodnota;
      oznac();
      zmena();
    };
    for (const [hodnota, b] of tlacitka) b.onclick = () => zvol(hodnota);
    oznac();
    return zvol;
  };
  const zarovnani = ZAROVNANI.map(([h, popis, jmeno]) => [h, nastroj(popis, jmeno)]);
  volba("ausrichtung", zarovnani, (h) => { editor.dataset.ausrichtung = h; });
  const pozadi = POZADI.map(([h, popis]) => {
    const b = el("button", { type: "button", className: "barva", title: popis, ariaLabel: `Pozadí: ${popis}` });
    b.dataset.hintergrund = h;
    return [h, b];
  });
  const paleta = el("input", { type: "color", value: "#b99a6b", ariaLabel: "Pozadí: vlastní barva" });
  const vlastni = el("label", { className: "vlastni", title: "Vlastní barva" }, paleta, el("span", { textContent: "Vlastní" }));
  const zvolPozadi = volba("hintergrund", pozadi, (h) => {
    obarvi(editor, h);
    const jeVlastni = h.startsWith("#");
    if (jeVlastni) paleta.value = h;
    vlastni.classList.toggle("vybrana", jeVlastni);
  });
  paleta.onclick = paleta.oninput = () => zvolPozadi(paleta.value);

  return el("div", { className: "textblok" },
    el("p", { className: "popisek" }, "Text ", el("small", { textContent: "nepovinný" })),
    el("div", { className: "ramecek" },
      el("div", { className: "nastroje", role: "toolbar", ariaLabel: "Vzhled textu" },
        el("div", {}, formaty.map(([b]) => b)),
        el("div", {}, zarovnani.map(([, b]) => b)),
        el("div", { className: "barvy" }, el("span", { textContent: "Pozadí" }), pozadi.map(([, b]) => b), vlastni)),
      editor));
};

// Seznam položek: přidání, mazání (s možností vrátit) a pořadí.
const seznam = (polozky, { nova, nahoru, textPridat, polozka, posuny = ["Posunout výš", "Posunout níž"] }) => {
  const obal = el("div", { className: "vnitrek" });
  const vykresliSeznam = (zaostrit) => {
    const prekresli = () => { zmena(); vykresliSeznam(); };
    const prvky = polozky.map((p, i) => {
      const posun = (o) => () => {
        polozky.splice(i + o, 0, ...polozky.splice(i, 1));
        prekresli();
      };
      const vys = ikonove(posuny[0], "nahoru", posun(-1));
      vys.disabled = i === 0;
      const niz = ikonove(posuny[1], "dolu", posun(1));
      niz.disabled = i === polozky.length - 1;
      const smazat = ikonove("Smazat", "smazat", () => {
        polozky.splice(i, 1);
        prekresli();
        hlaska("Položka smazaná.", {
          akce: { text: "Vrátit", proved: () => { polozky.splice(i, 0, p); prekresli(); } },
        });
      }, "smazat");
      return polozka(p, el("div", { className: "akce" }, vys, niz, smazat));
    });
    const pridat = nova && tlacitko(textPridat, () => {
      polozky[nahoru ? "unshift" : "push"](nova());
      zmena();
      vykresliSeznam(nahoru ? 0 : polozky.length - 1);
    }, { trida: "pridat", obrazek: "pridat" });
    obal.replaceChildren(...(nahoru ? [pridat, ...prvky] : [...prvky, pridat]).filter(Boolean));
    if (zaostrit !== undefined) prvky[zaostrit].querySelector("input:not([type=file])").focus();
  };
  vykresliSeznam();
  return obal;
};

// --- Přehled ---

const kartaPrehledu = (klic, stav, nahled, popis) =>
  el("a", { className: "karta", href: `#${klic}` },
    el("div", { className: "radek" }, ikona(klic), el("h2", { textContent: CASTI[klic].nazev }), stav),
    nahled,
    el("p", { className: "maly sedy", textContent: popis }));
const prazdno = (text) => el("div", { className: "prazdno", textContent: text });
const radaObrazku = (polozky) =>
  el("div", { className: "obrazky" }, polozky.slice(0, 4).map((p) =>
    p.bild ? obrazek(p.bild) : el("span", { textContent: p.titel })));

const prehled = () => {
  const { preise, aktuelles, galerie, popup } = Object.fromEntries(Object.entries(obsah).map(([k, v]) => [k, v.data]));
  const zapnuto = popup.aktiv === "ano";
  const ceny = [...preise.reiki, ...preise.massage];
  return [
    hlava("Přehled webu", "Vyber, co chceš upravit. Nic se nemůže rozbít, každá změna se dá vrátit."),
    el("div", { className: "prehled" },
      kartaPrehledu("aktuelles", null,
        aktuelles.beitraege.length ? radaObrazku(aktuelles.beitraege) : prazdno("Zatím žádné aktuality"),
        `Na webu: ${aktuelles.beitraege.length}`),
      kartaPrehledu("galerie", null, radaObrazku(galerie.bilder), `Fotek na webu: ${galerie.bilder.length}`),
      instagram.nastaveno && kartaPrehledu("instagram", stavInstagramu(),
        instagram.beitraege?.length ? radaObrazku(instagram.beitraege) : prazdno("Poslední příspěvky na úvodní stránce"),
        instagram.pripojeno ? `Připojený účet @${instagram.konto}` : "Účet zatím není připojený"),
      kartaPrehledu("popup", stitek(zapnuto ? "Zapnuté" : "Vypnuté", zapnuto ? "ano" : ""),
        el("div", { className: "ukazka" },
          popup.bild && obrazek(popup.bild),
          el("div", {}, el("strong", { textContent: popup.titel }), el("p", { className: "sedy", textContent: jenText(popup.text) }))),
        zapnuto ? "Návštěvníci ho vidí po otevření webu" : "Návštěvníci ho teď nevidí"),
      kartaPrehledu("preise", null,
        el("ul", { className: "ceny" }, ceny.slice(0, 4).map((c) =>
          el("li", {}, el("span", { textContent: c.name }), el("b", { textContent: c.preis })))),
        "Reiki a masáže")),
  ];
};

// --- Ceník ---

const cenik = (nadpis, polozky) =>
  el("section", { className: "karta cenik" },
    el("div", { className: "zahlavi" },
      el("h2", { textContent: nadpis }),
      el("div", { className: "polozka popisky", ariaHidden: "true" },
        ["Název", "Délka", "Cena"].map((textContent) => el("span", { textContent })))),
    seznam(polozky, {
      nova: () => ({ name: "", dauer: "", preis: "" }),
      textPridat: "Přidat položku",
      polozka: (p, akce) =>
        el("div", { className: "polozka" },
          vstup(p, "name", { ariaLabel: "Název", placeholder: "Název" }),
          vstup(p, "dauer", { ariaLabel: "Délka", placeholder: "Délka", maxLength: 40 }),
          vstup(p, "preis", { ariaLabel: "Cena", placeholder: "Cena", maxLength: 40 }),
          akce),
    }));

// --- Galerie ---

const fotkyGalerie = (bilder) => {
  const vyber = el("input", { type: "file", accept: "image/*", multiple: true, hidden: true });
  const pridat = tlacitko("Přidat fotky", () => vyber.click(), { trida: "pridat", obrazek: "pridat" });
  vyber.onchange = async () => {
    pridat.disabled = true;
    const nove = [];
    let chyb = 0;
    for (const soubor of vyber.files) {
      try {
        nove.push({ bild: await pripravFotku(soubor), alt: "" });
      } catch {
        chyb++;
      }
    }
    bilder.unshift(...nove);
    if (otevreno === "galerie") vykresli();
    else obnovStav();
    if (chyb) hlaska(chyb === 1 ? NEJDE_OTEVRIT : `Obrázky, které nejdou otevřít: ${chyb}. Zkus prosím jiné (JPG nebo PNG).`, { druh: "chyba" });
  };
  const fotky = seznam(bilder, {
    posuny: ["Posunout dopředu", "Posunout dozadu"],
    polozka: (b, akce) =>
      el("section", { className: "karta" },
        foto(b, { povinna: true }),
        vstup(b, "alt", { ariaLabel: "Popis fotky", placeholder: "Popis (nepovinný)" }),
        akce),
  });
  fotky.className = "galerie";
  return [vyber, pridat, fotky];
};

// --- Oznámení ---

const STRANKY = [
  ["", "Bez tlačítka"],
  ["aktuelles.html", "Aktuelles (aktuality)"],
  ["index.html#kontakt", "Kontakt"],
  ["pilates.html", "Pilates"],
  ["reiki.html", "Reiki"],
  ["massage.html", "Massage"],
  ["gutscheine.html", "Gutscheine (poukazy)"],
];

const oznameni = (d) => {
  const napis = pole("Nápis na tlačítku", vstup(d, "button_text", { maxLength: 40 }));
  const stranka = el("select", {}, STRANKY.map(([value, textContent]) => el("option", { value, textContent })));
  stranka.value = d.button_link;
  napis.hidden = !d.button_link;
  stranka.onchange = () => {
    d.button_link = stranka.value;
    napis.hidden = !d.button_link;
    zmena();
  };

  const okno = el("div", { className: "okno" });
  poZmene = () => {
    const text = el("div", { className: "freitext" });
    text.innerHTML = d.text;
    const telo = el("div", { className: "telo" },
      el("h3", { textContent: d.titel }),
      d.text && text,
      d.button_link && d.button_text && el("b", { textContent: d.button_text }));
    telo.dataset.ausrichtung = d.ausrichtung;
    obarvi(telo, d.hintergrund);
    okno.classList.toggle("vypnuto", d.aktiv !== "ano");
    okno.replaceChildren(
      el("div", { className: "platno" },
        el("div", { className: "popup" }, d.bild && obrazek(d.bild), telo))
    );
  };
  poZmene();

  return el("div", { className: "sloupce" },
    el("div", {},
      el("section", { className: "karta vnitrek radek" },
        el("div", { className: "text" },
          el("h2", { textContent: "Zobrazovat na webu" }),
          el("p", { className: "maly sedy", textContent: "Až přestane platit, vypni ho a ulož." })),
        vypinac("Zobrazovat na webu", d.aktiv === "ano", (zapnout, b) => {
          b.ariaChecked = String(zapnout);
          d.aktiv = zapnout ? "ano" : "ne";
          zmena();
        })),
      el("section", { className: "karta vnitrek" },
        pole("Nadpis", vstup(d, "titel")),
        textovyBlok(d),
        foto(d),
        pole("Kam vede tlačítko", stranka),
        napis)),
    el("div", { className: "nahled" }, el("p", { textContent: "Náhled" }), okno));
};

// --- Instagram ---

const stavInstagramu = () => {
  if (instagram.chyba) return stitek("Připojit znovu", "pozor");
  if (!instagram.pripojeno) return stitek("Nepřipojeno");
  return instagram.aktiv === "ano" ? stitek("Zapnutý", "ano") : stitek("Vypnutý");
};

const pred = (cas) => {
  const minut = Math.round((Date.now() - cas) / 60_000);
  const f = new Intl.RelativeTimeFormat("cs", { numeric: "auto" });
  if (minut < 1) return "právě teď";
  if (minut < 60) return f.format(-minut, "minute");
  if (minut < 1440) return f.format(-Math.round(minut / 60), "hour");
  return f.format(-Math.round(minut / 1440), "day");
};

// Zavolá server, během čekání zamkne tlačítko a výsledek rovnou ukáže.
const instagramAkce = async (b, volani, hotovo) => {
  b.disabled = true;
  try {
    instagram = await volani();
    vykresli();
    hlaska(hotovo);
  } catch (e) {
    instagram = await api("instagram").catch(() => instagram);
    vykresli();
    hlaskaChyby(e);
  }
};

const odkazPripojit = (text) =>
  el("a", { className: "tl hlavni", href: "/api/instagram/prihlaseni" }, ikona("instagram"), text);

const strankaInstagramu = () => {
  const znak = () => el("div", { className: "znak" }, ikona("instagram"));
  if (!instagram.pripojeno) {
    return [
      el("section", { className: "karta uvitani" },
        znak(),
        el("h2", { textContent: "Ukaž svůj Instagram na webu" }),
        el("p", { textContent: "Na úvodní stránce se zobrazí náhledy 4 posledních příspěvků. Nové se načtou samy, nemusíš na nic myslet." }),
        odkazPripojit("Připojit Instagram"),
        el("p", { className: "maly", textContent: "Otevře se Instagram, tam se přihlásíš a potvrdíš přístup. Web uvidí jen tvoje příspěvky, heslo se nikam neukládá." })),
    ];
  }

  const zobrazeno = instagram.aktiv === "ano";
  const nacist = tlacitko("Načíst teď", () =>
    instagramAkce(nacist, () => api("instagram/nacist", "POST"), "Příspěvky jsou aktuální."), { obrazek: "obnovit" });
  const odpojit = tlacitko("Odpojit", async () => {
    const ano = await potvrd("Odpojit Instagram?", "Příspěvky zmizí z úvodní stránky. Kdykoli ho můžeš připojit znovu.", "Odpojit");
    if (ano) instagramAkce(odpojit, () => api("instagram/odpojit", "POST"), "Instagram je odpojený.");
  }, { trida: "tiche" });

  return [
    instagram.chyba &&
      el("div", { className: "upozorneni" }, el("p", { textContent: instagram.chyba }), odkazPripojit("Připojit znovu")),
    el("section", { className: "karta" },
      el("div", { className: "vnitrek radek ucet" },
        znak(),
        el("div", { className: "text" },
          el("h2", { textContent: `@${instagram.konto}` }),
          el("p", { className: "maly sedy", textContent: instagram.nacteno ? `Načteno ${pred(instagram.nacteno)}` : "Zatím nenačteno" })),
        el("div", { className: "akce" }, nacist, odpojit)),
      el("div", { className: "vnitrek radek oddel" },
        el("div", { className: "text" },
          el("h2", { textContent: "Zobrazit na úvodní stránce" }),
          el("p", { className: "maly sedy", textContent: "Přepnutí se uloží hned, na webu se projeví během několika minut." })),
        vypinac("Zobrazit na úvodní stránce", zobrazeno, (zapnout, b) =>
          instagramAkce(b, () => api("instagram", "PUT", { aktiv: zapnout ? "ano" : "ne" }),
            zapnout ? "Instagram se zobrazí na úvodní stránce." : "Instagram na webu už nebude vidět.")))),
    el("section", { className: "karta vnitrek" },
      el("div", { className: "radek" },
        el("h2", { className: "text", textContent: zobrazeno ? "Tohle je na webu" : "Tohle se zobrazí" }),
        stavInstagramu()),
      el("br"),
      instagram.beitraege.length ? radaObrazku(instagram.beitraege) : prazdno("Na Instagramu zatím nejsou žádné příspěvky.")),
  ].filter(Boolean);
};

// --- Obrazovky ---

const TEXTY = "Texty piš německy, na webu budou přesně tak, jak je napíšeš.";

const CASTI = {
  prehled: { nazev: "Přehled", siroka: true, stranka: prehled },
  aktuelles: {
    nazev: "Aktuality",
    stranka: () => {
      const s = seznam(koncept("aktuelles").beitraege, {
        nova: () => ({ titel: "", datum: "", bild: "", text: "", hintergrund: "", ausrichtung: "links" }),
        nahoru: true,
        textPridat: "Přidat aktualitu",
        polozka: (p, akce) =>
          el("section", { className: "karta vnitrek aktualita" },
            foto(p),
            pole("Nadpis", vstup(p, "titel")),
            textovyBlok(p),
            el("div", { className: "paticka" },
              el("span", { className: "maly sedy", textContent: p.datum ? `Zveřejněno ${p.datum}` : "Datum se doplní samo" }),
              akce)),
      });
      s.className = "aktuality";
      return [hlava("Aktuality", `Kurzy a novinky na stránce Aktuelles. ${TEXTY}`), s];
    },
  },
  galerie: {
    nazev: "Galerie",
    stranka: () => [
      hlava("Galerie", "Fotky na stránce Gallery. Popis na webu vidět není, čtou ho nevidomým čtečky a vyhledávače. Piš ho německy."),
      ...fotkyGalerie(koncept("galerie").bilder),
    ],
  },
  popup: {
    nazev: "Oznámení",
    siroka: true,
    stranka: () => [
      hlava("Oznámení", `Okno, které se návštěvníkům ukáže po otevření webu. ${TEXTY}`),
      oznameni(koncept("popup")),
    ],
  },
  preise: {
    nazev: "Ceník",
    stranka: () => [
      hlava("Ceník", `Ceny a délky u Reiki a masáží. ${TEXTY}`),
      cenik("Reiki", koncept("preise").reiki),
      cenik("Massage", koncept("preise").massage),
    ],
  },
  instagram: {
    nazev: "Instagram",
    stranka: () => [hlava("Instagram", "Poslední příspěvky na úvodní stránce webu."), ...strankaInstagramu()],
  },
};

const vykresli = () => {
  poZmene = () => {};
  obsahEl.className = CASTI[otevreno].siroka ? "siroka" : "";
  obsahEl.replaceChildren(...CASTI[otevreno].stranka());
  obnovStav();
};

const otevri = () => {
  const klic = location.hash.slice(1);
  otevreno = Object.hasOwn(CASTI, klic) ? klic : "prehled";
  document.title = `${CASTI[otevreno].nazev} | Správa webu`;
  for (const a of $("menu").children) a.ariaCurrent = a.hash === `#${otevreno}` ? "page" : null;
  schovejHlasku();
  vykresli();
  scrollTo(0, 0);
};

$("zahodit").onclick = async () => {
  if (!(await potvrd("Zahodit změny?", "Všechno v téhle části se vrátí do posledního uloženého stavu.", "Zahodit"))) return;
  delete koncepty[otevreno];
  schovejHlasku();
  vykresli();
};

ulozitBtn.onclick = async () => {
  const klic = otevreno;
  const data = koncepty[klic];
  schovejHlasku();
  lista.inert = obsahEl.inert = $("menu").inert = true;
  ulozitBtn.textContent = "Ukládám…";
  try {
    for (const p of data.beitraege ?? data.bilder ?? [data]) {
      if (!noveFotky.has(p.bild)) continue;
      const adresa = p.bild;
      p.bild = (await api("obrazek", "POST", { obsah: noveFotky.get(adresa) })).cesta;
      URL.revokeObjectURL(adresa);
      noveFotky.delete(adresa);
    }
    obsah[klic] = await api(klic, "PUT", { data, sha: obsah[klic].sha });
    delete koncepty[klic];
    vykresli();
    hlaska("Uloženo. Na webu se změna objeví během několika minut.");
  } catch (e) {
    hlaskaChyby(e);
  } finally {
    lista.inert = obsahEl.inert = $("menu").inert = false;
    ulozitBtn.textContent = "Uložit";
  }
};

addEventListener("hashchange", () => {
  otevri();
  obsahEl.focus({ preventScroll: true });
});
addEventListener("beforeunload", (e) => {
  if (Object.keys(koncepty).some(jeZmeneno)) e.preventDefault();
});

const odkaz = (text, jmeno, vlastnosti) =>
  el("a", { title: text, ...vlastnosti }, ikona(jmeno), el("span", { className: "slovo", textContent: text }));
$("odkazy").append(
  odkaz("Otevřít web", "web", { href: "https://balance-quelle.com", target: "_blank", rel: "noopener" }),
  odkaz("Odhlásit", "odhlasit", { href: "/cdn-cgi/access/logout" })
);

try {
  [obsah, instagram] = await Promise.all([api("obsah"), api("instagram")]);
  // Dokud není nastavená aplikace u Mety, Instagram se v administraci neukazuje.
  if (!instagram.nastaveno) delete CASTI.instagram;
  $("menu").append(
    ...Object.entries(CASTI).map(([klic, c]) => el("a", { href: `#${klic}` }, ikona(klic), c.nazev))
  );
  // Výsledek přihlášení předává server v adrese, po zobrazení ho z ní uklidíme.
  const vysledek = new URLSearchParams(location.search).get("instagram");
  if (vysledek) history.replaceState(null, "", "/#instagram");
  otevri();
  if (vysledek === "ok") hlaska("Instagram je připojený. Teď ho můžeš zapnout.");
  if (vysledek === "zruseno") hlaska("Připojení bylo zrušené.", { druh: "chyba" });
  if (vysledek === "chyba") hlaska("Instagram se nepodařilo připojit. Zkus to prosím znovu.", { druh: "chyba" });
} catch (e) {
  obsahEl.replaceChildren(
    el("section", { className: "karta uvitani" },
      el("h2", { textContent: "Nepodařilo se načíst obsah" }),
      el("p", { textContent: e.message }),
      tlacitko("Zkusit znovu", () => location.reload(), { trida: "hlavni" }))
  );
}
