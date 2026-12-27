const obsahEl = document.getElementById("obsah");
const lista = document.getElementById("lista");
const stavEl = document.getElementById("stav");
const ulozitBtn = document.getElementById("ulozit");

let obsah; // { preise: { data, sha }, aktuelles: …, popup: … } — uložený stav
let otevreno = null; // název právě upravované části
let data = null; // rozpracovaná kopie dat otevřené části
let zmeneno = false;
const noveFotky = new Map(); // dočasná adresa blob: → base64, nahraje se až při uložení

const el = (tag, vlastnosti = {}, ...deti) => {
  const e = Object.assign(document.createElement(tag), vlastnosti);
  e.append(...deti);
  return e;
};
const tlacitko = (text, onclick, className = "") =>
  el("button", { type: "button", textContent: text, onclick, className });

const stav = (text, trida = "") => {
  stavEl.textContent = text;
  stavEl.className = trida;
};
const oznacZmenu = () => {
  zmeneno = true;
  ulozitBtn.disabled = false;
  stav("Máš neuložené změny.");
};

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

// --- Stavební prvky formulářů ---

const pole = (popis, objekt, klic, { napoveda, viceradkove, maxLength = 120 } = {}) => {
  const vstup = el(viceradkove ? "textarea" : "input", { value: objekt[klic] ?? "", maxLength });
  vstup.oninput = () => {
    objekt[klic] = vstup.value;
    oznacZmenu();
  };
  return el("label", {}, popis, ...(napoveda ? [el("small", { textContent: napoveda })] : []), vstup);
};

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

const foto = (popis, objekt, { povinne }) => {
  const obal = el("div", { className: "foto" });
  const vykresli = () => {
    const vyber = el("input", { type: "file", accept: "image/*", hidden: true });
    vyber.onchange = async () => {
      if (!vyber.files[0]) return;
      try {
        objekt.bild = await pripravFotku(vyber.files[0]);
        oznacZmenu();
        vykresli();
      } catch {
        stav("Tenhle obrázek nejde otevřít. Zkus prosím jiný (JPG nebo PNG).", "chyba");
      }
    };
    const { bild } = objekt;
    const akce = el("div", {}, tlacitko(bild ? "Vyměnit obrázek" : "Vybrat obrázek", () => vyber.click()));
    if (bild && !povinne) {
      akce.append(
        tlacitko("Odebrat obrázek", () => {
          objekt.bild = "";
          oznacZmenu();
          vykresli();
        }, "smazat")
      );
    }
    obal.replaceChildren(
      el("p", { textContent: popis }),
      ...(bild
        ? [el("img", { src: bild.startsWith("blob:") ? bild : `/api/obrazek/${bild}`, alt: "Vybraný obrázek" })]
        : []),
      akce,
      vyber
    );
  };
  vykresli();
  return obal;
};

// Karty s položkami: přidání, mazání a pořadí.
const seznam = (polozky, { nova, nahoru, textPridat, nazev, karta }) => {
  const obal = el("div");
  const vykresli = (zaostrit) => {
    const karty = polozky.map((p, i) => {
      const posun = (o) => () => {
        polozky.splice(i + o, 0, ...polozky.splice(i, 1));
        oznacZmenu();
        vykresli();
      };
      const vys = tlacitko("↑", posun(-1));
      vys.ariaLabel = "Posunout výš";
      vys.disabled = i === 0;
      const niz = tlacitko("↓", posun(1));
      niz.ariaLabel = "Posunout níž";
      niz.disabled = i === polozky.length - 1;
      const smazat = tlacitko("Smazat", () => {
        if (!confirm(`Opravdu smazat „${p[nazev] || "novou položku"}“?`)) return;
        polozky.splice(i, 1);
        oznacZmenu();
        vykresli();
      }, "smazat");
      return el("div", { className: "karta" }, ...karta(p), el("div", { className: "ovladani" }, vys, niz, smazat));
    });
    const pridat = tlacitko(textPridat, () => {
      polozky[nahoru ? "unshift" : "push"](nova());
      oznacZmenu();
      vykresli(nahoru ? 0 : polozky.length - 1);
    }, "pridat");
    obal.replaceChildren(...(nahoru ? [pridat, el("p"), ...karty] : [...karty, pridat]));
    if (zaostrit !== undefined) karty[zaostrit].querySelector("input").focus();
  };
  vykresli();
  return obal;
};

// --- Jednotlivé části ---

const cenik = (polozky) =>
  seznam(polozky, {
    nova: () => ({ name: "", dauer: "", preis: "" }),
    textPridat: "+ Přidat položku",
    nazev: "name",
    karta: (p) => [
      pole("Název", p, "name"),
      el("div", { className: "dvojice" },
        pole("Délka", p, "dauer", { maxLength: 40 }),
        pole("Cena", p, "preis", { maxLength: 40 })),
    ],
  });

const STRANKY = [
  ["", "Bez tlačítka"],
  ["aktuelles.html", "Aktuelles (aktuality)"],
  ["index.html#kontakt", "Kontakt"],
  ["pilates.html", "Pilates"],
  ["reiki.html", "Reiki"],
  ["massage.html", "Massage"],
  ["gutscheine.html", "Gutscheine (poukazy)"],
];

const CASTI = {
  preise: {
    nazev: "Ceník",
    popis: "Ceny a délky u Reiki a masáží",
    formular: (d) => [
      el("h2", { textContent: "Reiki" }), cenik(d.reiki),
      el("h2", { textContent: "Massage" }), cenik(d.massage),
    ],
  },
  aktuelles: {
    nazev: "Aktuality",
    popis: "Kurzy a novinky na stránce Aktuelles",
    formular: (d) => [
      seznam(d.beitraege, {
        nova: () => ({ titel: "", datum: "", bild: "" }),
        nahoru: true,
        textPridat: "+ Přidat aktualitu",
        nazev: "titel",
        karta: (p) => [
          pole("Nadpis", p, "titel"),
          pole("Datum", p, "datum", { napoveda: "Tak, jak se má zobrazit, třeba 8. Apr.", maxLength: 40 }),
          foto("Obrázek nebo leták", p, { povinne: true }),
        ],
      }),
    ],
  },
  popup: {
    nazev: "Oznámení na úvodní stránce",
    popis: "Okno, které se návštěvníkům ukáže po otevření webu",
    formular: (d) => {
      const volby = [["ano", "Zobrazovat"], ["ne", "Nezobrazovat"]].map(([hodnota, text]) => {
        const b = tlacitko(text, () => {
          d.aktiv = hodnota;
          oznacZmenu();
          oznac();
        });
        b.dataset.hodnota = hodnota;
        return b;
      });
      const oznac = () => volby.forEach((b) => { b.ariaPressed = String(b.dataset.hodnota === d.aktiv); });
      oznac();

      const napis = pole("Nápis na tlačítku", d, "button_text", { maxLength: 40 });
      const stranka = el("select", {}, ...STRANKY.map(([value, textContent]) => el("option", { value, textContent })));
      stranka.value = d.button_link;
      napis.hidden = !d.button_link;
      stranka.onchange = () => {
        d.button_link = stranka.value;
        napis.hidden = !d.button_link;
        oznacZmenu();
      };
      return [
        el("div", { className: "prepinac", role: "group", ariaLabel: "Zobrazování oznámení" }, ...volby),
        el("div", { className: "karta" },
          pole("Nadpis", d, "titel"),
          pole("Text", d, "text", { viceradkove: true, maxLength: 600 }),
          foto("Obrázek nebo leták", d, { povinne: false }),
          el("label", {}, "Kam vede tlačítko", stranka),
          napis),
      ];
    },
  },
};

// --- Obrazovky ---

const zahodFotky = () => {
  for (const adresa of noveFotky.keys()) URL.revokeObjectURL(adresa);
  noveFotky.clear();
};

const rozcestnik = () => {
  otevreno = null;
  zmeneno = false;
  zahodFotky();
  lista.hidden = true;
  obsahEl.replaceChildren(
    el("h1", { textContent: "Co chceš upravit?" }),
    el("p", { className: "uvod", textContent: "Nic se nemůže rozbít, každá změna se dá vrátit." }),
    ...Object.entries(CASTI).map(([klic, c]) => {
      const zapnuto = klic === "popup" ? ` Teď je ${obsah.popup.data.aktiv === "ano" ? "zapnuté" : "vypnuté"}.` : "";
      return el("button", { type: "button", className: "dlazdice", onclick: () => otevri(klic) },
        el("strong", { textContent: c.nazev }),
        el("span", { textContent: `${c.popis}.${zapnuto}` }));
    })
  );
  scrollTo(0, 0);
};

const vykresliFormular = () => {
  data = structuredClone(obsah[otevreno].data);
  obsahEl.replaceChildren(
    tlacitko("← Zpět", () => {
      if (!zmeneno || confirm("Máš neuložené změny. Odejít bez uložení?")) rozcestnik();
    }, "zpet"),
    el("h1", { textContent: CASTI[otevreno].nazev }),
    el("p", { className: "uvod", textContent: "Texty piš německy, na webu se zobrazí přesně tak, jak je napíšeš." }),
    ...CASTI[otevreno].formular(data)
  );
};

const otevri = (klic) => {
  otevreno = klic;
  vykresliFormular();
  ulozitBtn.disabled = true;
  stav("");
  lista.hidden = false;
  scrollTo(0, 0);
};

ulozitBtn.onclick = async () => {
  ulozitBtn.disabled = true;
  obsahEl.inert = true;
  stav("Ukládám…");
  try {
    const sFotkou = otevreno === "aktuelles" ? data.beitraege : [data];
    for (const p of sFotkou) {
      if (!noveFotky.has(p.bild)) continue;
      const { cesta } = await api("obrazek", "POST", { obsah: noveFotky.get(p.bild) });
      p.bild = cesta;
    }
    obsah[otevreno] = await api(otevreno, "PUT", { data, sha: obsah[otevreno].sha });
    zmeneno = false;
    zahodFotky();
    vykresliFormular();
    stav("✓ Uloženo. Na webu se změna objeví během několika minut.", "ok");
  } catch (e) {
    ulozitBtn.disabled = false;
    stav(e.message, "chyba");
  } finally {
    obsahEl.inert = false;
  }
};

addEventListener("beforeunload", (e) => {
  if (zmeneno) e.preventDefault();
});

try {
  obsah = await api("obsah");
  rozcestnik();
} catch (e) {
  obsahEl.replaceChildren(
    el("p", { className: "nacitani chyba", textContent: e.message }),
    tlacitko("Zkusit znovu", () => location.reload())
  );
}
