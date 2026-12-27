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

const obrazek = (hodnota, povinne) => {
  if (!hodnota && !povinne) return "";
  if (!hodnota) throw new ChybaDat("Obrázek: prosím vyber.");
  if (!CESTA_OBRAZKU.test(hodnota)) throw new ChybaDat("Obrázek: neplatná cesta.");
  return hodnota;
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
    over: (d) => ({
      beitraege: seznam(d?.beitraege, "Aktuality", 50).map((p) => ({
        titel: text(p?.titel, "Nadpis"),
        datum: text(p?.datum, "Datum", { max: 40 }),
        bild: obrazek(p?.bild, true),
      })),
    }),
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
        text: text(d?.text, "Text", { max: 600, povinne: false }),
        bild: obrazek(d?.bild, false),
        button_text: text(d?.button_text, "Nápis na tlačítku", {
          max: 40,
          povinne: Boolean(button_link),
        }),
        button_link,
      };
    },
  },
};
