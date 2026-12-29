// Kontrola dat před zápisem do repa. Vrací očištěná data, nebo vyhodí ChybaDat.

export class ChybaDat extends Error {}

const text = (hodnota, popis, { max = 120, povinne = true } = {}) => {
  if (typeof hodnota !== "string") throw new ChybaDat(`${popis}: chybí hodnota.`);
  const t = hodnota.trim();
  if (povinne && !t) throw new ChybaDat(`${popis}: prosím vyplň.`);
  if (t.length > max) throw new ChybaDat(`${popis}: text je moc dlouhý (nejvíc ${max} znaků).`);
  return t;
};

const seznam = (hodnota, popis, max) => {
  if (!Array.isArray(hodnota)) throw new ChybaDat(`${popis}: chybí seznam.`);
  if (hodnota.length > max) throw new ChybaDat(`${popis}: nejvíc ${max} položek.`);
  return hodnota;
};

export const CESTA_OBRAZKU = /^assets\/img\/(web|uploads)\/[\w-]+\.(jpe?g|png|webp)$/i;

const obrazek = (hodnota) => {
  if (!hodnota) return "";
  if (!CESTA_OBRAZKU.test(hodnota)) throw new ChybaDat("Obrázek: neplatná cesta.");
  return hodnota;
};

// Formátovaný text: jen tyhle značky a bez atributů, takže do webu nejde vložit
// skript, styl ani cizí obsah. Cokoli jiného v lomených závorkách se odmítne.
const ZNACKY = /<\/?(?:p|h4|ul|li|strong|em)>|<br>/g;

const formatovany = (hodnota) => {
  const t = text(hodnota ?? "", "Text", { max: 10_000, povinne: false });
  const holy = t.replace(ZNACKY, "");
  if (/[<>]/.test(holy)) throw new ChybaDat("Text: obsahuje nepovolené formátování.");
  if (holy.length > 3000) throw new ChybaDat("Text: je moc dlouhý (nejvíc 3000 znaků).");
  return holy.trim() && t;
};

const HINTERGRUND = ["", "creme", "sand", "mauve", "dunkel"];
const VLASTNI_BARVA = /^#[0-9a-f]{6}$/;
const AUSRICHTUNG = ["links", "mitte"];

const vyber = (hodnota, moznosti, popis) => {
  if (!moznosti.includes(hodnota)) throw new ChybaDat(`${popis}: vyber z nabídky.`);
  return hodnota;
};

const textovyBlok = (d, ausrichtung) => ({
  text: formatovany(d?.text),
  hintergrund: typeof d?.hintergrund === "string" && VLASTNI_BARVA.test(d.hintergrund)
    ? d.hintergrund
    : vyber(d?.hintergrund ?? "", HINTERGRUND, "Pozadí"),
  ausrichtung: vyber(d?.ausrichtung ?? ausrichtung, AUSRICHTUNG, "Zarovnání"),
});

// Datum zveřejnění německy, třeba „8. Apr. 2026“.
const dnes = () =>
  new Intl.DateTimeFormat("de-DE", {
    day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Berlin",
  }).format();

const aktualita = (p) => {
  const cista = {
    titel: text(p?.titel, "Nadpis"),
    // Nová aktualita přijde bez data, starým zůstane datum prvního uložení.
    datum: text(p?.datum ?? "", "Datum", { max: 40, povinne: false }) || dnes(),
    bild: obrazek(p?.bild),
    ...textovyBlok(p, "links"),
  };
  if (!cista.bild && !cista.text) {
    throw new ChybaDat(`Aktualita „${cista.titel}“: přidej obrázek nebo text.`);
  }
  return cista;
};

const cenik = (polozky, popis) => {
  if (!seznam(polozky, popis, 30).length) {
    throw new ChybaDat(`${popis}: v ceníku musí zůstat aspoň jedna položka.`);
  }
  return polozky.map((p) => ({
    name: text(p?.name, `${popis} – název`),
    dauer: text(p?.dauer, `${popis} – délka`, { max: 40, povinne: false }),
    preis: text(p?.preis, `${popis} – cena`, { max: 40 }),
  }));
};

export const CASTI = {
  preise: {
    soubor: "content/preise.json",
    popis: "ceník",
    over: (d) => ({ reiki: cenik(d?.reiki, "Reiki"), massage: cenik(d?.massage, "Massage") }),
  },
  aktuelles: {
    soubor: "content/aktuelles.json",
    popis: "aktuality",
    over: (d) => ({ beitraege: seznam(d?.beitraege, "Aktuality", 50).map(aktualita) }),
  },
  galerie: {
    soubor: "content/galerie.json",
    popis: "galerie",
    over: (d) => {
      const bilder = seznam(d?.bilder, "Galerie", 100).map((b) => ({
        bild: obrazek(b?.bild),
        alt: text(b?.alt ?? "", "Popis fotky", { povinne: false }),
      }));
      if (!bilder.length) throw new ChybaDat("Galerie: musí zůstat aspoň jedna fotka.");
      if (bilder.some((b) => !b.bild)) throw new ChybaDat("Galerie: chybí fotka.");
      return { bilder };
    },
  },
  popup: {
    soubor: "content/popup.json",
    popis: "oznámení",
    over: (d) => {
      const aktiv = d?.aktiv === "ano" ? "ano" : "ne";
      const button_link = text(d?.button_link, "Kam tlačítko vede", { povinne: false });
      if (button_link && !/^[a-z]+\.html(#[a-z]+)?$/.test(button_link)) {
        throw new ChybaDat("Kam tlačítko vede: vyber stránku ze seznamu.");
      }
      return {
        aktiv,
        titel: text(d?.titel, "Nadpis", { povinne: aktiv === "ano" }),
        ...textovyBlok(d, "mitte"),
        bild: obrazek(d?.bild),
        button_text: text(d?.button_text, "Nápis na tlačítku", {
          max: 40,
          povinne: Boolean(button_link),
        }),
        button_link,
      };
    },
  },
};
