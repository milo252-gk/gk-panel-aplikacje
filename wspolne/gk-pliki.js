/* GK — wspólny moduł plików: Excel (.xlsx), Word (.docx), PDF (okno druku) i odczyt .xlsx / .csv.

   Właściciel 2026-12-10 (decyzje 4 i 5): „Eksport do Excela, PDF i Worda; import tankowań i kosztów do Floty z Excela”.
   Jeden plik dla całej rodziny GK — źródło tutaj (hub: wspolne/klient/gk-pliki.js), kopie 1:1 w GK Trasy i GK Flota (web/gk-pliki.js),
   pilnowane przez .github/spojnosc.py. Popraw tutaj, skopiuj, uruchom kontrolę spójności.

   Dlaczego własny kod, a nie biblioteka: aplikacje GK nie pobierają nic z internetu (praca bez sieci, żywa produkcja), a .xlsx
   i .docx to zwykłe archiwa ZIP z plikami XML. Kompresja: CompressionStream('deflate-raw'), a gdy przeglądarka jej nie ma —
   ZIP bez kompresji („stored”), który Excel i Word otwierają tak samo. Odczyt .xlsx: DecompressionStream; bez niego jasny
   komunikat, żeby zapisać plik jako CSV. PDF: okno druku przeglądarki (arkusz @media print w ukrytej ramce) → „Zapisz jako PDF”.

   Model dokumentu (jeden dla wszystkich formatów):
     { tytul, podtytul, poziomo?, bloki: [ { typ: 'naglowek', tekst } | { typ: 'akapit', tekst } | { typ: 'lista', pozycje: [...] }
                                          | { typ: 'tabela', nazwa?, kolumny: [{ nazwa, typ?, szer? }], wiersze: [[...]] } ] }
   Typ kolumny: 'tekst' (domyślnie) · 'liczba' · 'kwota' (2 miejsca) · 'procent' (wartość 0–100) · 'data' (RRRR-MM-DD albo DD.MM.RRRR)
   · 'dataczas'. W Excelu liczby są liczbami, daty — datami z formatem dd.mm.rrrr, nagłówek pogrubiony, pierwszy wiersz zamrożony,
   autofiltr i szerokości kolumn; w Wordzie i PDF te same wartości po polsku (przecinek dziesiętny, daty DD.MM.RRRR).

   Wygląd menu „Pobierz ▾” (ten sam wzór w Panelu GK, Panelu SP i GK Flota): GKPliki.menu() + GKPliki.podepnij(). Styl wstrzykuje
   ten plik (blok <style id="gk-pliki-styl">) z tokenów STYL-GK (--karta, --ramka, --tekst…) — jeden wygląd bez zmian w CSS aplikacji. */
(function (global) {
  'use strict';

  // ------------------------------------------------------------------------------------------------ narzędzia
  const koder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  const naBajty = s => koder.encode(String(s));
  const dwa = n => String(n).padStart(2, '0');
  // Znaki niedozwolone w XML 1.0 (sterujące poza tab/LF/CR) — z telefonu bywa wklejony np. \u000b; Excel odmówiłby otwarcia pliku.
  const bezSterujacych = s => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '');
  const xml = s => bezSterujacych(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const html = s => String(s === null || s === undefined ? '' : s)
    .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NAGLOWEK_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

  // ------------------------------------------------------------------------------------------------ CRC-32 i ZIP
  const TABLICA_CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(b) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < b.length; i++) c = TABLICA_CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  async function przezStrumien(dane, Klasa) {
    const s = new Blob([dane]).stream().pipeThrough(new Klasa('deflate-raw'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  const maKompresje = () => typeof CompressionStream !== 'undefined' && typeof Blob !== 'undefined' && typeof Response !== 'undefined';
  const maDekompresje = () => typeof DecompressionStream !== 'undefined' && typeof Blob !== 'undefined' && typeof Response !== 'undefined';

  /* Kompresja jednego pliku: deflate-raw albo null (wtedy „stored”). Starszy Safari (< 16.4) nie ma 'deflate-raw' — rzuca przy
     tworzeniu strumienia; plik bez kompresji jest tylko większy, Excel i Word otwierają go tak samo. */
  async function deflate(dane) {
    if (!maKompresje()) return null;
    try { return await przezStrumien(dane, CompressionStream); } catch (e) { return null; }
  }
  async function inflate(dane) {
    if (!maDekompresje()) throw new Error('Ta przeglądarka nie otworzy pliku Excela (.xlsx). Zapisz go w Excelu jako CSV (Plik → Zapisz jako → CSV) i wczytaj ten plik.');
    return przezStrumien(dane, DecompressionStream);
  }

  function czasDos(d) {
    const t = d || new Date();
    return { czas: (t.getHours() << 11) | (t.getMinutes() << 5) | Math.floor(t.getSeconds() / 2),
             data: ((Math.max(1980, t.getFullYear()) - 1980) << 9) | ((t.getMonth() + 1) << 5) | t.getDate() };
  }

  /* ZIP z listy { nazwa, dane: Uint8Array|string }. opcje.bezKompresji — sam „stored” (testy zapasu starszych przeglądarek). */
  async function zip(pliki, opcje) {
    const o = opcje || {};
    const { czas, data } = czasDos(o.kiedy);
    const lokalne = [], centralne = [];
    let przesuniecie = 0;
    for (const p of pliki) {
      const nazwa = naBajty(p.nazwa);
      const dane = typeof p.dane === 'string' ? naBajty(p.dane) : p.dane;
      const crc = crc32(dane);
      const scisniete = o.bezKompresji ? null : await deflate(dane);
      const uzyj = scisniete && scisniete.length < dane.length ? scisniete : null;
      const metoda = uzyj ? 8 : 0, tresc = uzyj || dane;
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, metoda, true);
      lh.setUint16(10, czas, true); lh.setUint16(12, data, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, tresc.length, true); lh.setUint32(22, dane.length, true); lh.setUint16(26, nazwa.length, true); lh.setUint16(28, 0, true);
      lokalne.push(new Uint8Array(lh.buffer), nazwa, tresc);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
      ch.setUint16(10, metoda, true); ch.setUint16(12, czas, true); ch.setUint16(14, data, true); ch.setUint32(16, crc, true);
      ch.setUint32(20, tresc.length, true); ch.setUint32(24, dane.length, true); ch.setUint16(28, nazwa.length, true);
      ch.setUint32(42, przesuniecie, true);
      centralne.push(new Uint8Array(ch.buffer), nazwa);
      przesuniecie += 30 + nazwa.length + tresc.length;
    }
    const rozmiarKatalogu = centralne.reduce((s, b) => s + b.length, 0);
    const eocd = new DataView(new ArrayBuffer(22));
    eocd.setUint32(0, 0x06054b50, true); eocd.setUint16(8, pliki.length, true); eocd.setUint16(10, pliki.length, true);
    eocd.setUint32(12, rozmiarKatalogu, true); eocd.setUint32(16, przesuniecie, true);
    const czesci = [...lokalne, ...centralne, new Uint8Array(eocd.buffer)];
    const wynik = new Uint8Array(czesci.reduce((s, b) => s + b.length, 0));
    let i = 0;
    for (const c of czesci) { wynik.set(c, i); i += c.length; }
    return wynik;
  }

  /* Rozpakowanie ZIP: { nazwa → Uint8Array }. filtr(nazwa) — tylko potrzebne pliki (arkusz .xlsx bywa z obrazkami). */
  async function rozpakuj(bajty, filtr) {
    const b = bajty instanceof Uint8Array ? bajty : new Uint8Array(bajty);
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let eocd = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('To nie jest plik Excela (.xlsx) — uszkodzony albo inny format.');
    const ile = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    if (p === 0xFFFFFFFF) throw new Error('Plik jest za duży (ZIP64) — zapisz go jako CSV.');
    const dekoder = new TextDecoder('utf-8');
    const wynik = {};
    for (let n = 0; n < ile; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('Uszkodzony plik .xlsx (katalog archiwum).');
      const metoda = dv.getUint16(p + 10, true), rozmiar = dv.getUint32(p + 20, true);
      const dlNazwy = dv.getUint16(p + 28, true), dlDod = dv.getUint16(p + 30, true), dlKom = dv.getUint16(p + 32, true);
      const lokalny = dv.getUint32(p + 42, true);
      const nazwa = dekoder.decode(b.subarray(p + 46, p + 46 + dlNazwy));
      p += 46 + dlNazwy + dlDod + dlKom;
      if (filtr && !filtr(nazwa)) continue;
      if (dv.getUint32(lokalny, true) !== 0x04034b50) throw new Error('Uszkodzony plik .xlsx (nagłówek pliku).');
      const start = lokalny + 30 + dv.getUint16(lokalny + 26, true) + dv.getUint16(lokalny + 28, true);
      const surowe = b.subarray(start, start + rozmiar);
      if (metoda === 0) wynik[nazwa] = surowe.slice();
      else if (metoda === 8) wynik[nazwa] = await inflate(surowe);
      else throw new Error('Nieznana kompresja w pliku .xlsx — zapisz go jeszcze raz w Excelu albo jako CSV.');
    }
    return wynik;
  }

  // ------------------------------------------------------------------------------------------------ liczby i daty po polsku
  /* Liczba z tekstu po polsku: „1 234,56”, „1234.5”, „12,5 l”, „199,99 zł”, „-3”. null, gdy to nie liczba. */
  function liczba(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (v === null || v === undefined || typeof v === 'boolean') return null;
    let s = String(v).replace(/[  \s']/g, '').replace(/(zł|zl|pln|l|km|%)$/i, '');
    if (!s || !/^[-+]?[\d.,]+$/.test(s)) return null;
    const przecinek = s.lastIndexOf(','), kropka = s.lastIndexOf('.');
    if (przecinek >= 0 && kropka >= 0) {
      s = przecinek > kropka ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    } else if (przecinek >= 0) {
      s = (s.match(/,/g).length > 1) ? s.replace(/,/g, '') : s.replace(',', '.');
    } else if (kropka >= 0 && s.match(/\./g).length > 1) {
      s = s.replace(/\./g, '');                 // „1.234.567” — kropki tysięcy
    }
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  /* Dokładnie liczba (bez jednostek, bez zer wiodących jak w numerze) — do zgadywania typu kolumny z CSV. */
  const LICZBA_SCISLA = /^-?(0|[1-9]\d{0,2}( ?\s?\d{3})*|[1-9]\d*)([.,]\d+)?$/;
  const czyLiczbaScisla = s => typeof s === 'number' || LICZBA_SCISLA.test(String(s).trim());

  const MS_DOBY = 86400000;
  /* Data z tekstu: RRRR-MM-DD, DD.MM.RRRR, DD-MM-RRRR, DD/MM/RRRR, DD.MM.RR, z godziną albo bez; liczba = numer seryjny Excela.
     Zwraca { data: 'RRRR-MM-DD', czas: 'GG:MM' | '' } albo null. */
  function rozbierzDate(v) {
    if (v instanceof Date && !isNaN(v)) return { data: `${v.getFullYear()}-${dwa(v.getMonth() + 1)}-${dwa(v.getDate())}`, czas: `${dwa(v.getHours())}:${dwa(v.getMinutes())}` };
    if (typeof v === 'number') {
      if (!(v > 0 && v < 2958466)) return null;
      const t = new Date(Math.round((v - 25569) * MS_DOBY));
      const czas = v % 1 ? `${dwa(t.getUTCHours())}:${dwa(t.getUTCMinutes())}` : '';
      return { data: `${t.getUTCFullYear()}-${dwa(t.getUTCMonth() + 1)}-${dwa(t.getUTCDate())}`, czas };
    }
    const s = String(v === null || v === undefined ? '' : v).trim();
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?)?(?:Z|[+-]\d{2}:?\d{2})?$/.exec(s);
    let r, mi, d, g, min;
    if (m) { [, r, mi, d, g, min] = m; } else {
      m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::\d{2})?)?$/.exec(s);
      if (!m) return null;
      [, d, mi, r, g, min] = m;
      if (r.length === 2) r = String(2000 + Number(r));
    }
    const rok = Number(r), mies = Number(mi), dzien = Number(d);
    const proba = new Date(Date.UTC(rok, mies - 1, dzien));
    if (proba.getUTCFullYear() !== rok || proba.getUTCMonth() !== mies - 1 || proba.getUTCDate() !== dzien) return null;
    return { data: `${rok}-${dwa(mies)}-${dwa(dzien)}`, czas: g !== undefined ? `${dwa(g)}:${min}` : '' };
  }
  const data = v => { const d = rozbierzDate(v); return d ? d.data : null; };
  /* Numer seryjny Excela (system 1900, jak Excel w Polsce) — data jako liczba, żeby filtr i sortowanie w arkuszu działały. */
  function naSerial(v) {
    const d = rozbierzDate(v);
    if (!d) return null;
    const [r, m, dz] = d.data.split('-').map(Number);
    let s = Date.UTC(r, m - 1, dz) / MS_DOBY + 25569;
    if (d.czas) { const [g, mi] = d.czas.split(':').map(Number); s += (g * 60 + mi) / 1440; }
    return s;
  }
  const dataPl = v => { const d = rozbierzDate(v); if (!d) return v === null || v === undefined ? '' : String(v); const [r, m, dz] = d.data.split('-'); return `${dz}.${m}.${r}`; };
  const dataCzasPl = v => { const d = rozbierzDate(v); if (!d) return v === null || v === undefined ? '' : String(v); return dataPl(d.data) + (d.czas ? ' ' + d.czas : ''); };
  const tysiace = s => s.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  function liczbaPl(v, miejsca) {
    const n = liczba(v);
    if (n === null) return v === null || v === undefined ? '' : String(v);
    const t = miejsca === undefined ? String(Math.round(n * 1e6) / 1e6) : n.toFixed(miejsca);
    const [c, u] = t.split('.');
    return (c.startsWith('-') ? '-' + tysiace(c.slice(1)) : tysiace(c)) + (u ? ',' + u : '');
  }
  /* Wartość komórki do Worda i PDF (tekst po polsku według typu kolumny). */
  function wartoscTekst(v, typ) {
    if (v === null || v === undefined || v === '') return '';
    if (typeof v === 'boolean') return v ? 'tak' : 'nie';
    switch (typ) {
      case 'liczba': return liczbaPl(v);
      case 'kwota': return liczba(v) === null ? String(v) : liczbaPl(v, 2);
      case 'procent': return liczba(v) === null ? String(v) : liczbaPl(v) + ' %';
      case 'data': return dataPl(v);
      case 'dataczas': return dataCzasPl(v);
      default: return typeof v === 'number' ? liczbaPl(v) : String(v);
    }
  }
  const PRAWO = new Set(['liczba', 'kwota', 'procent']);

  // ------------------------------------------------------------------------------------------------ Excel (.xlsx)
  const MIME = {
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    csv: 'text/csv;charset=utf-8',
  };
  const kolumnaLitery = n => { let s = ''; for (n += 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
  const tabele = dok => (dok.bloki || []).filter(b => b && b.typ === 'tabela');
  // Styl komórki (indeks w cellXfs niżej): 0 zwykła, 1 nagłówek, 2 data, 3 data z godziną, 4 kwota, 5 procent, 6 długi tekst (zawijany).
  const STYL = { zwykly: 0, naglowek: 1, data: 2, dataczas: 3, kwota: 4, procent: 5, dlugi: 6 };

  function nazwaArkusza(n, zajete) {
    let s = bezSterujacych(n || 'Arkusz').replace(/[\[\]:*?/\\]/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 31) || 'Arkusz';
    let k = 2;
    const baza = s;
    while (zajete.has(s.toLowerCase())) s = baza.slice(0, 28) + ' ' + (k++);
    zajete.add(s.toLowerCase());
    return s;
  }

  function komorka(adres, v, typ) {
    if (v === null || v === undefined || v === '') return '';
    const liczbowa = (n, styl) => `<c r="${adres}"${styl ? ` s="${styl}"` : ''}><v>${n}</v></c>`;
    if (typ === 'liczba' || typ === 'kwota' || typ === 'procent') {
      const n = liczba(v);
      if (n !== null) return liczbowa(typ === 'procent' ? n / 100 : n, typ === 'kwota' ? STYL.kwota : typ === 'procent' ? STYL.procent : 0);
    } else if (typ === 'data' || typ === 'dataczas') {
      const s = naSerial(v);
      if (s !== null) return liczbowa(s, typ === 'dataczas' && s % 1 ? STYL.dataczas : STYL.data);
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      return liczbowa(v, 0);
    }
    const t = typeof v === 'boolean' ? (v ? 'tak' : 'nie') : String(v).slice(0, 32767);
    return `<c r="${adres}" t="inlineStr"${t.length > 60 || t.includes('\n') ? ` s="${STYL.dlugi}"` : ''}><is><t xml:space="preserve">${xml(t)}</t></is></c>`;
  }

  function arkuszXml(t) {
    const kol = t.kolumny || [];
    const wiersze = t.wiersze || [];
    const ostatnia = kolumnaLitery(Math.max(0, kol.length - 1));
    const zakres = `A1:${ostatnia}${wiersze.length + 1}`;
    // Szerokość: najdłuższy tekst (nagłówek i do 300 wierszy) po polsku, 8–60 znaków; data zawsze mieści DD.MM.RRRR.
    const szer = kol.map((k, i) => {
      if (k.szer) return k.szer;
      let m = String(k.nazwa || '').length;
      for (const w of wiersze.slice(0, 300)) m = Math.max(m, ...String(wartoscTekst(w[i], k.typ)).split('\n').map(x => x.length));
      return Math.min(60, Math.max(k.typ === 'data' ? 11 : k.typ === 'dataczas' ? 16 : 8, m + 2));
    });
    const cols = kol.length ? `<cols>${szer.map((s, i) => `<col min="${i + 1}" max="${i + 1}" width="${s}" customWidth="1"/>`).join('')}</cols>` : '';
    const naglowek = `<row r="1">${kol.map((k, i) => `<c r="${kolumnaLitery(i)}1" t="inlineStr" s="${STYL.naglowek}"><is><t xml:space="preserve">${xml(k.nazwa || '')}</t></is></c>`).join('')}</row>`;
    const tresc = wiersze.map((w, r) => `<row r="${r + 2}">${kol.map((k, i) => komorka(kolumnaLitery(i) + (r + 2), w[i], k.typ)).join('')}</row>`).join('');
    return NAGLOWEK_XML + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
      + '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>'
      + `<dimension ref="${zakres}"/>`
      + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>'
      + '<sheetFormatPr defaultRowHeight="15"/>' + cols
      + `<sheetData>${naglowek}${tresc}</sheetData>`
      + (kol.length ? `<autoFilter ref="${zakres}"/>` : '')
      + '<pageMargins left="0.4" right="0.4" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>'
      + `<pageSetup paperSize="9" orientation="${kol.length > 6 ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>`
      + '</worksheet>';
  }

  const STYLE_XLSX = NAGLOWEK_XML + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + '<numFmts count="3"><numFmt numFmtId="164" formatCode="dd.mm.yyyy"/><numFmt numFmtId="165" formatCode="dd.mm.yyyy hh:mm"/><numFmt numFmtId="166" formatCode="#,##0.00"/></numFmts>'
    + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>'
    + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
    + '<fill><patternFill patternType="solid"><fgColor rgb="FFE7E6E6"/><bgColor indexed="64"/></patternFill></fill></fills>'
    + '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FF808080"/></bottom><diagonal/></border></borders>'
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + '<cellXfs count="7">'
    + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
    + '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'
    + '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
    + '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
    + '<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
    + '<xf numFmtId="9" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
    + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>'
    + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  function wlasciwosci(tytul, kiedy) {
    const t = (kiedy || new Date()).toISOString().replace(/\.\d+Z$/, 'Z');
    return NAGLOWEK_XML + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
      + 'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" '
      + 'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
      + `<dc:title>${xml(tytul || '')}</dc:title><dc:creator>GK Factory</dc:creator><dc:language>pl-PL</dc:language>`
      + `<dcterms:created xsi:type="dcterms:W3CDTF">${t}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${t}</dcterms:modified>`
      + '</cp:coreProperties>';
  }
  const APP_XML = NAGLOWEK_XML + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>GK Factory</Application></Properties>';
  const RELS_PAKIETU = cel => NAGLOWEK_XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="${cel}"/>`
    + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
    + '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>'
    + '</Relationships>';

  /* Excel z dokumentu: każda tabela to osobny arkusz (nazwa: tabela.nazwa albo tytuł). Zwraca Uint8Array. */
  async function xlsx(dok, opcje) {
    const lista = tabele(dok);
    if (!lista.length) throw new Error('Brak tabeli do zapisania w Excelu.');
    const zajete = new Set();
    const arkusze = lista.map((t, i) => ({ nazwa: nazwaArkusza(t.nazwa || (lista.length === 1 ? dok.tytul : `Tabela ${i + 1}`), zajete), t }));
    const pliki = [
      { nazwa: '[Content_Types].xml', dane: NAGLOWEK_XML + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
        + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        + arkusze.map((a, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
        + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
        + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
        + '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>' },
      { nazwa: '_rels/.rels', dane: RELS_PAKIETU('xl/workbook.xml') },
      { nazwa: 'docProps/core.xml', dane: wlasciwosci(dok.tytul, (opcje || {}).kiedy) },
      { nazwa: 'docProps/app.xml', dane: APP_XML },
      { nazwa: 'xl/workbook.xml', dane: NAGLOWEK_XML + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        + '<bookViews><workbookView/></bookViews><sheets>'
        + arkusze.map((a, i) => `<sheet name="${xml(a.nazwa)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets>'
        + '<definedNames>' + arkusze.map((a, i) => `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xml(a.nazwa.replace(/'/g, "''"))}'!$A$1:$${kolumnaLitery(Math.max(0, (a.t.kolumny || []).length - 1))}$${(a.t.wiersze || []).length + 1}</definedName>`).join('') + '</definedNames>'
        + '</workbook>' },
      { nazwa: 'xl/_rels/workbook.xml.rels', dane: NAGLOWEK_XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + arkusze.map((a, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
        + `<Relationship Id="rId${arkusze.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
      { nazwa: 'xl/styles.xml', dane: STYLE_XLSX },
      ...arkusze.map((a, i) => ({ nazwa: `xl/worksheets/sheet${i + 1}.xml`, dane: arkuszXml(a.t) })),
    ];
    return zip(pliki, opcje);
  }

  // ------------------------------------------------------------------------------------------------ Word (.docx)
  const W_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const runy = (tekst, rPr) => String(tekst === null || tekst === undefined ? '' : tekst).split('\n')
    .map((l, i) => `${i ? '<w:r><w:br/></w:r>' : ''}<w:r>${rPr || ''}<w:t xml:space="preserve">${xml(l)}</w:t></w:r>`).join('');
  const akapit = (tekst, styl, pPrDod, rPr) => `<w:p>${styl || pPrDod ? `<w:pPr>${styl ? `<w:pStyle w:val="${styl}"/>` : ''}${pPrDod || ''}</w:pPr>` : ''}${runy(tekst, rPr)}</w:p>`;
  const KRAWEDZ = s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="A6A6A6"/>`;

  function tabelaDocx(t, szerokoscStrony) {
    const kol = t.kolumny || [];
    if (!kol.length) return '';
    // Szerokości proporcjonalne do treści (nagłówek i do 200 wierszy), minimum 6 znaków — żeby daty i liczby się nie łamały.
    const wagi = kol.map((k, i) => {
      let m = Math.max(4, ...String(k.nazwa || '').split(' ').map(s => s.length));
      for (const w of (t.wiersze || []).slice(0, 200)) m = Math.max(m, Math.min(40, String(wartoscTekst(w[i], k.typ)).length));
      return Math.max(6, m);
    });
    const suma = wagi.reduce((a, b) => a + b, 0);
    const szer = wagi.map(w => Math.floor(szerokoscStrony * w / suma));
    const komorkaDocx = (tekst, i, naglowek) => `<w:tc><w:tcPr><w:tcW w:w="${szer[i]}" w:type="dxa"/>${naglowek ? '<w:shd w:val="clear" w:color="auto" w:fill="E7E6E6"/>' : ''}</w:tcPr>`
      + akapit(tekst, null, `<w:spacing w:before="20" w:after="20"/>${!naglowek && PRAWO.has(kol[i].typ) ? '<w:jc w:val="right"/>' : ''}`, naglowek ? '<w:rPr><w:b/></w:rPr>' : '') + '</w:tc>';
    return `<w:tbl><w:tblPr><w:tblW w:w="${szer.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(KRAWEDZ).join('')}</w:tblBorders>`
      + '<w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="70" w:type="dxa"/><w:right w:w="70" w:type="dxa"/></w:tblCellMar><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/></w:tblPr>'
      + `<w:tblGrid>${szer.map(s => `<w:gridCol w:w="${s}"/>`).join('')}</w:tblGrid>`
      + `<w:tr><w:trPr><w:tblHeader/></w:trPr>${kol.map((k, i) => komorkaDocx(k.nazwa || '', i, true)).join('')}</w:tr>`
      + (t.wiersze || []).map(w => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${kol.map((k, i) => komorkaDocx(wartoscTekst(w[i], k.typ), i, false)).join('')}</w:tr>`).join('')
      + '</w:tbl>';
  }

  const poziomo = dok => dok.poziomo !== undefined ? !!dok.poziomo : tabele(dok).some(t => (t.kolumny || []).length > 6);

  /* Word z dokumentu (tytuł, podtytuł, nagłówki, akapity, listy, tabele). Zwraca Uint8Array. */
  async function docx(dok, opcje) {
    const lezaco = poziomo(dok);
    const szerokosc = (lezaco ? 16838 : 11906) - 2 * 850;
    let cialo = akapit(dok.tytul || '', 'Title') + (dok.podtytul ? akapit(dok.podtytul, 'Subtitle') : '');
    for (const b of dok.bloki || []) {
      if (!b) continue;
      if (b.typ === 'naglowek') cialo += akapit(b.tekst, 'Heading1');
      else if (b.typ === 'akapit') cialo += akapit(b.tekst);
      else if (b.typ === 'lista') cialo += (b.pozycje || []).map(p => akapit('• ' + p, null, '<w:ind w:left="284" w:hanging="200"/>')).join('');
      else if (b.typ === 'tabela') {
        if (b.nazwa && b.pokazNazwe !== false && tabele(dok).length > 1) cialo += akapit(b.nazwa, 'Heading1');
        cialo += tabelaDocx(b, szerokosc) + akapit('', null, '<w:spacing w:after="60"/>');
        if (!(b.wiersze || []).length) cialo += akapit(b.pusto || 'Brak pozycji.');
      }
    }
    const sekcja = `<w:sectPr><w:pgSz w:w="${lezaco ? 16838 : 11906}" w:h="${lezaco ? 11906 : 16838}"${lezaco ? ' w:orient="landscape"' : ''}/>`
      + '<w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="850" w:header="425" w:footer="425" w:gutter="0"/></w:sectPr>';
    const pliki = [
      { nazwa: '[Content_Types].xml', dane: NAGLOWEK_XML + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
        + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        + '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
        + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
        + '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>' },
      { nazwa: '_rels/.rels', dane: RELS_PAKIETU('word/document.xml') },
      { nazwa: 'docProps/core.xml', dane: wlasciwosci(dok.tytul, (opcje || {}).kiedy) },
      { nazwa: 'docProps/app.xml', dane: APP_XML },
      { nazwa: 'word/_rels/document.xml.rels', dane: NAGLOWEK_XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
      { nazwa: 'word/styles.xml', dane: NAGLOWEK_XML + `<w:styles ${W_NS}>`
        + '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="pl-PL"/></w:rPr></w:rPrDefault>'
        + '<w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>'
        + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
        + '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="40"/></w:pPr><w:rPr><w:b/><w:sz w:val="34"/><w:szCs w:val="34"/></w:rPr></w:style>'
        + '<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="200"/></w:pPr><w:rPr><w:color w:val="595959"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr></w:style>'
        + '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="220" w:after="80"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:style>'
        + '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>'
        + '</w:styles>' },
      { nazwa: 'word/document.xml', dane: NAGLOWEK_XML + `<w:document ${W_NS}><w:body>${cialo}${sekcja}</w:body></w:document>` },
    ];
    return zip(pliki, opcje);
  }

  // ------------------------------------------------------------------------------------------------ PDF: arkusz do druku
  /* Strona HTML do okna druku (@page A4, nagłówek tabeli powtarzany na każdej stronie, wiersze nie łamią się w pół). Czysta funkcja. */
  function htmlDruku(dok) {
    const lezaco = poziomo(dok);
    let tresc = '';
    for (const b of dok.bloki || []) {
      if (!b) continue;
      if (b.typ === 'naglowek') tresc += `<h2>${html(b.tekst)}</h2>`;
      else if (b.typ === 'akapit') tresc += `<p>${html(b.tekst)}</p>`;
      else if (b.typ === 'lista') tresc += `<ul>${(b.pozycje || []).map(p => `<li>${html(p)}</li>`).join('')}</ul>`;
      else if (b.typ === 'tabela') {
        if (b.nazwa && b.pokazNazwe !== false && tabele(dok).length > 1) tresc += `<h2>${html(b.nazwa)}</h2>`;
        const kol = b.kolumny || [];
        tresc += (b.wiersze || []).length ? `<table><thead><tr>${kol.map(k => `<th>${html(k.nazwa)}</th>`).join('')}</tr></thead><tbody>`
          + b.wiersze.map(w => `<tr>${kol.map((k, i) => `<td${PRAWO.has(k.typ) ? ' class="l"' : ''}>${html(wartoscTekst(w[i], k.typ))}</td>`).join('')}</tr>`).join('')
          + '</tbody></table>' : `<p class="pusto">${html(b.pusto || 'Brak pozycji.')}</p>`;
      }
    }
    return `<!DOCTYPE html><html lang="pl"><head><meta charset="utf-8"><title>${html(dok.tytul || 'GK')}</title><style>
@page { size: A4 ${lezaco ? 'landscape' : 'portrait'}; margin: 12mm 10mm; }
* { box-sizing: border-box; }
html, body { background: #fff; color: #111; }
body { font: 10pt/1.35 "Segoe UI", Calibri, Arial, sans-serif; margin: 0; }
h1 { font-size: 16pt; margin: 0 0 1.5mm; }
.podtytul { color: #555; font-size: 8.5pt; margin: 0 0 5mm; }
h2 { font-size: 12pt; margin: 5mm 0 2mm; break-after: avoid; page-break-after: avoid; }
p { margin: 0 0 2mm; white-space: pre-wrap; }
ul { margin: 0 0 2mm 5mm; padding: 0; }
table { width: 100%; border-collapse: collapse; font-size: 8.5pt; margin: 0 0 4mm; }
thead { display: table-header-group; }
tr { break-inside: avoid; page-break-inside: avoid; }
th { background: #e7e6e6; text-align: left; font-weight: 700; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
th, td { border: 0.5pt solid #9a9a9a; padding: 1.1mm 1.5mm; vertical-align: top; }
td.l { text-align: right; white-space: nowrap; }
.pusto { color: #666; }
@media screen { body { padding: 16px 20px; max-width: ${lezaco ? 1200 : 860}px; margin: 0 auto; } }
</style></head><body><h1>${html(dok.tytul || '')}</h1>${dok.podtytul ? `<p class="podtytul">${html(dok.podtytul)}</p>` : ''}${tresc}</body></html>`;
  }

  /* PDF przez okno druku w ukrytej ramce (jak druk kodów QR w hali i w GK Trasy): arkusz bez skryptów (sandbox bez allow-scripts),
     allow-same-origin — żeby rodzic mógł wywołać print(), allow-modals — okno druku. W oknie druku: „Zapisz jako PDF”. */
  function drukuj(dok) {
    const ramka = document.createElement('iframe');
    ramka.setAttribute('aria-hidden', 'true');
    ramka.setAttribute('sandbox', 'allow-modals allow-same-origin');
    ramka.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    const sprzatnij = () => setTimeout(() => ramka.remove(), 1000);
    ramka.onload = () => {
      const w = ramka.contentWindow;
      w.addEventListener('afterprint', sprzatnij);
      w.focus();
      w.print();
      setTimeout(() => { if (ramka.isConnected) ramka.remove(); }, 120000);   // przeglądarka bez afterprint
    };
    ramka.srcdoc = htmlDruku(dok);
    document.body.appendChild(ramka);
  }

  // ------------------------------------------------------------------------------------------------ CSV (zapis)
  // Komórka zaczynająca się od = + - @ to w Excelu formuła — dopisujemy apostrof (jak „Do Excela (CSV)” Wyników).
  const bezFormuly = s => (typeof s === 'string' && /^[=+\-@\t\r]/.test(s) && !czyLiczbaScisla(s) ? `'${s}` : s);
  function csv(t) {
    const kol = t.kolumny || [];
    const pole = (v, typ) => {
      const s = String(bezFormuly(v === null || v === undefined ? '' : (PRAWO.has(typ) && liczba(v) !== null ? liczbaPl(v, typ === 'kwota' ? 2 : undefined).replace(/ /g, '') : typ === 'data' || typ === 'dataczas' ? wartoscTekst(v, typ) : v)));
      return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return '﻿' + [kol.map(k => pole(k.nazwa)).join(';'), ...(t.wiersze || []).map(w => kol.map((k, i) => pole(w[i], k.typ)).join(';'))].join('\r\n') + '\r\n';
  }

  // ------------------------------------------------------------------------------------------------ odczyt: tekst, CSV, XLSX
  /* Tekst z bajtów pliku: UTF-8 (z BOM albo bez), a gdy to nie UTF-8 — Windows-1250 (polski Excel zapisuje „CSV” w tej stronie kodowej). */
  function tekstZBajtow(bajty) {
    const b = bajty instanceof Uint8Array ? bajty : new Uint8Array(bajty);
    if (b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) return new TextDecoder('utf-8').decode(b.subarray(3));
    if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b.subarray(2));
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { /* nie UTF-8 */ }
    try { return new TextDecoder('windows-1250').decode(b); } catch (e) { return new TextDecoder('utf-8').decode(b); }
  }

  function zgadnijSeparator(tekst) {
    const linie = tekst.split(/\r?\n/).filter(l => l.trim()).slice(0, 5);
    const ile = (l, z) => { let n = 0, cudz = false; for (const c of l) { if (c === '"') cudz = !cudz; else if (!cudz && c === z) n++; } return n; };
    let najlepszy = ';', wynik = -1;
    for (const z of [';', '\t', ',']) {
      const s = linie.reduce((a, l) => a + ile(l, z), 0);
      if (s > wynik) { wynik = s; najlepszy = z; }
    }
    return wynik > 0 ? najlepszy : ';';
  }

  /* CSV → wiersze (tablice tekstów). Średnik, przecinek albo tabulator (zgadywany; „sep=;” z Excela też), cudzysłowy z "" i nowymi
     liniami w środku, BOM. Puste wiersze na końcu znikają. */
  function czytajCsv(tekst, separator) {
    let t = String(tekst || '').replace(/^﻿/, '');
    const wskazowka = /^sep=(.)\r?\n/i.exec(t);
    if (wskazowka) t = t.slice(wskazowka[0].length);
    const sep = separator || (wskazowka && wskazowka[1]) || zgadnijSeparator(t);
    const wiersze = [];
    let wiersz = [], pole = '', cudz = false, poczatek = true;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (cudz) {
        if (c === '"') { if (t[i + 1] === '"') { pole += '"'; i++; } else cudz = false; } else pole += c;
        continue;
      }
      if (c === '"' && poczatek) { cudz = true; poczatek = false; continue; }
      if (c === sep) { wiersz.push(pole); pole = ''; poczatek = true; continue; }
      if (c === '\r') continue;
      if (c === '\n') { wiersz.push(pole); wiersze.push(wiersz); wiersz = []; pole = ''; poczatek = true; continue; }
      pole += c; poczatek = false;
    }
    if (pole !== '' || wiersz.length) { wiersz.push(pole); wiersze.push(wiersz); }
    while (wiersze.length && wiersze[wiersze.length - 1].every(x => !String(x).trim())) wiersze.pop();
    return wiersze;
  }

  const ENCJE = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
  const zXml = s => String(s).replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi, (m, e) => (e[0] === '#'
    ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENCJE[e.toLowerCase()]))
    .replace(/_x([0-9A-Fa-f]{4})_/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
  const atrybut = (znacznik, nazwa) => { const m = new RegExp(`(?:^|\\s)${nazwa}="([^"]*)"`).exec(znacznik); return m ? zXml(m[1]) : null; };
  const tekstyT = frag => { let s = ''; const re = /<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>|<(?:\w+:)?t\s*\/>/g; let m; while ((m = re.exec(frag))) s += zXml(m[1] || ''); return s; };
  // Wbudowane formaty dat Excela (numFmtId) — reszta to formaty własne z pliku.
  const DATY_WBUDOWANE = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);
  const formatDaty = kod => { const s = String(kod || '').replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, ''); return /[dmyhs]/i.test(s) && !/^general$/i.test(s); };

  /* Excel (.xlsx) → { arkusze: [{ nazwa, wiersze }] }. Liczby jako liczby, daty (komórki z formatem daty) jako 'RRRR-MM-DD'
     (z godziną 'RRRR-MM-DD GG:MM'), tekst jak w arkuszu. Formuły — ostatnia policzona wartość. */
  async function czytajXlsx(bajty) {
    const b = bajty instanceof Uint8Array ? bajty : new Uint8Array(bajty);
    if (!(b[0] === 0x50 && b[1] === 0x4B)) throw new Error('To nie jest plik Excela (.xlsx).');
    const pliki = await rozpakuj(b, n => /^\/?xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml)$/i.test(n));
    const dek = new TextDecoder('utf-8');
    const plik = n => { const k = Object.keys(pliki).find(x => x.replace(/^\//, '').toLowerCase() === n.toLowerCase()); return k ? dek.decode(pliki[k]) : null; };
    const skoroszyt = plik('xl/workbook.xml');
    if (!skoroszyt) throw new Error('W pliku nie ma skoroszytu Excela — to inny format.');
    const rels = {};
    for (const m of (plik('xl/_rels/workbook.xml.rels') || '').matchAll(/<Relationship\b[^>]*>/g)) {
      const cel = atrybut(m[0], 'Target') || '';
      rels[atrybut(m[0], 'Id')] = cel.startsWith('/') ? cel.slice(1) : 'xl/' + cel.replace(/^\.\//, '');
    }
    const wspolne = [];
    for (const m of (plik('xl/sharedStrings.xml') || '').replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '').matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>|<(?:\w+:)?si\s*\/>/g)) wspolne.push(tekstyT(m[1] || ''));
    const style = plik('xl/styles.xml') || '';
    const wlasne = {};
    for (const m of style.matchAll(/<(?:\w+:)?numFmt\b[^>]*>/g)) wlasne[Number(atrybut(m[0], 'numFmtId'))] = atrybut(m[0], 'formatCode');
    const xfs = ((/<(?:\w+:)?cellXfs\b[^>]*>([\s\S]*?)<\/(?:\w+:)?cellXfs>/.exec(style) || [])[1] || '');
    const stylDaty = [];
    for (const m of xfs.matchAll(/<(?:\w+:)?xf\b[^>]*>/g)) { const id = Number(atrybut(m[0], 'numFmtId') || 0); stylDaty.push(DATY_WBUDOWANE.has(id) || (id >= 164 && formatDaty(wlasne[id]))); }
    const rok1904 = /date1904="(1|true)"/.test(skoroszyt);
    const arkusze = [];
    for (const m of skoroszyt.matchAll(/<(?:\w+:)?sheet\b[^>]*>/g)) {
      const rid = (/\s[\w]+:id="([^"]+)"/.exec(m[0]) || [])[1];
      const sciezka = rels[rid];
      const tresc = sciezka ? plik(sciezka) : null;
      if (tresc === null) continue;
      const wiersze = [];
      for (const r of tresc.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
        const nr = Number(atrybut(r[1], 'r')) || wiersze.length + 1;
        const wiersz = [];
        let kolejna = 0;
        for (const c of (r[2] || '').matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
          const adres = atrybut(c[1], 'r');
          let k = kolejna;
          if (adres) { k = 0; for (const z of adres.replace(/\d+$/, '').toUpperCase()) k = k * 26 + z.charCodeAt(0) - 64; k -= 1; }
          kolejna = k + 1;
          const typ = atrybut(c[1], 't') || 'n', s = Number(atrybut(c[1], 's') || 0), w = c[2] || '';
          const v = (/<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/.exec(w) || [])[1];
          let wartosc = '';
          if (typ === 's') wartosc = wspolne[Number(v)] || '';
          else if (typ === 'inlineStr') wartosc = tekstyT((/<(?:\w+:)?is>([\s\S]*?)<\/(?:\w+:)?is>/.exec(w) || [])[1] || '');
          else if (typ === 'str') wartosc = zXml(v || '');
          else if (typ === 'b') wartosc = v === '1';
          else if (typ === 'e') wartosc = '';
          else if (v !== undefined && v !== '') {
            const n = Number(v);
            if (!Number.isFinite(n)) wartosc = zXml(v);
            else if (stylDaty[s]) { const d = rozbierzDate(n + (rok1904 ? 1462 : 0)); wartosc = d ? d.data + (d.czas && d.czas !== '00:00' ? ' ' + d.czas : '') : n; }
            else wartosc = n;
          }
          wiersz[k] = wartosc;
        }
        while (wiersze.length < nr - 1) wiersze.push([]);
        wiersze[nr - 1] = Array.from(wiersz, x => (x === undefined ? '' : x));
      }
      while (wiersze.length && wiersze[wiersze.length - 1].every(x => x === '' || x === null || x === undefined)) wiersze.pop();
      arkusze.push({ nazwa: atrybut(m[0], 'name') || `Arkusz ${arkusze.length + 1}`, wiersze });
    }
    return { arkusze };
  }

  /* Plik wybrany przez człowieka (File/Blob z nazwą) → { nazwa, rodzaj: 'xlsx'|'csv', arkusze: [{ nazwa, wiersze }] }.
     Stary .xls i inne formaty — błąd po polsku z instrukcją. */
  async function czytajPlik(plik) {
    const nazwa = (plik && plik.name) || '';
    const bajty = new Uint8Array(await plik.arrayBuffer());
    if (bajty.length > 20 * 1024 * 1024) throw new Error('Plik jest za duży (ponad 20 MB). Podziel go na mniejsze części.');
    if (bajty[0] === 0xD0 && bajty[1] === 0xCF && bajty[2] === 0x11 && bajty[3] === 0xE0)
      throw new Error('To stary format Excela (.xls). Otwórz plik w Excelu i zapisz jako .xlsx albo CSV.');
    if (bajty[0] === 0x50 && bajty[1] === 0x4B) return Object.assign({ nazwa, rodzaj: 'xlsx' }, await czytajXlsx(bajty));
    if (/\.(xlsx|xlsm|xls|ods|pdf|docx?)$/i.test(nazwa)) throw new Error('Nie umiem przeczytać tego pliku. Wybierz plik Excela (.xlsx) albo CSV.');
    return { nazwa, rodzaj: 'csv', arkusze: [{ nazwa: nazwa.replace(/\.[^.]+$/, '') || 'CSV', wiersze: czytajCsv(tekstZBajtow(bajty)) }] };
  }

  // ------------------------------------------------------------------------------------------------ import: dopasowanie kolumn
  const normuj = s => String(s === null || s === undefined ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, ' ').trim();
  /* Zgaduje kolumny po nagłówkach. pola: [{ klucz, nazwy: ['data', 'dzień', …] }]. Zwraca { klucz: indeks kolumny | -1 }.
     Najpierw dokładne nazwy, potem nagłówek zaczynający się od nazwy / zawierający ją; jedna kolumna — jedno pole. */
  function dopasujKolumny(naglowki, pola) {
    const n = (naglowki || []).map(normuj);
    const wynik = {}, zajete = new Set();
    for (const tryb of ['rowne', 'zaczyna', 'zawiera']) {
      for (const p of pola) {
        if (wynik[p.klucz] !== undefined && wynik[p.klucz] >= 0) continue;
        const nazwy = (p.nazwy || [p.klucz]).map(normuj);
        const i = n.findIndex((h, j) => !zajete.has(j) && h && nazwy.some(x => (tryb === 'rowne' ? h === x : tryb === 'zaczyna' ? h.startsWith(x + ' ') || h.startsWith(x) : (` ${h} `).includes(` ${x} `))));
        if (i >= 0) { wynik[p.klucz] = i; zajete.add(i); }
      }
    }
    for (const p of pola) if (wynik[p.klucz] === undefined) wynik[p.klucz] = -1;
    return wynik;
  }
  /* Wiersz nagłówka: pierwszy z pierwszych 15, w którym rozpoznano najwięcej pól (co najmniej dwa). -1, gdy żadnego. */
  function wierszNaglowka(wiersze, pola) {
    let najlepszy = -1, ile = 1;
    (wiersze || []).slice(0, 15).forEach((w, i) => {
      const d = dopasujKolumny(w, pola);
      const n = Object.values(d).filter(x => x >= 0).length;
      if (n > ile) { ile = n; najlepszy = i; }
    });
    return najlepszy;
  }

  /* Tabela z tekstu CSV zestawienia serwera: nagłówek z pierwszego wiersza, typy kolumn zgadnięte z wartości (liczby z przecinkiem →
     liczby, DD.MM.RRRR / RRRR-MM-DD → daty). Kolumny z numerami (telefon, kod, dokument, VIN, rejestracja…) zostają tekstem —
     inaczej Excel zjadłby zera i spacje. opcje: { nazwa, typy: { 'Nagłówek': 'kwota' } }. */
  const TYLKO_TEKST = /telefon|\btel\b|nip|\bkod\b|kod pocz|dokument|numer|\bnr\b|vin|polis|rejestrac|login|karta|brelok|zam[oó]wien|\bid\b/i;
  const KWOTA = /kwota|pln|zł|koszt|cena|warto[sś][cć]/i;
  function tabelaZCsv(tekst, opcje) {
    const o = opcje || {};
    const w = czytajCsv(tekst);
    const naglowki = (w[0] || []).map(String);
    const wiersze = w.slice(1);
    const kolumny = naglowki.map((n, i) => {
      if (o.typy && o.typy[n]) return { nazwa: n, typ: o.typy[n] };
      const wart = wiersze.map(x => String(x[i] === undefined ? '' : x[i]).trim()).filter(Boolean);
      if (!wart.length || TYLKO_TEKST.test(n)) return { nazwa: n, typ: 'tekst' };
      const d = wart.map(rozbierzDate);
      if (d.every(Boolean) && wart.every(x => /\d{4}|\d{2}\.\d{2}\.\d{2}/.test(x))) return { nazwa: n, typ: d.some(x => x.czas) ? 'dataczas' : 'data' };
      if (wart.every(czyLiczbaScisla)) return { nazwa: n, typ: KWOTA.test(n) ? 'kwota' : 'liczba' };
      return { nazwa: n, typ: 'tekst' };
    });
    return { typ: 'tabela', nazwa: o.nazwa, kolumny, wiersze };
  }

  // ------------------------------------------------------------------------------------------------ pobieranie i menu „Pobierz ▾”
  function pobierzPlik(dane, nazwa, mime) {
    const blob = dane instanceof Blob ? dane : new Blob([dane], { type: mime || 'application/octet-stream' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = nazwa; a.rel = 'noopener'; a.style.display = 'none';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);   // przeglądarka musi zdążyć zacząć zapis
    return { nazwa, rozmiar: blob.size };
  }

  /* Zapis dokumentu w wybranym formacie. nazwa — bez rozszerzenia (np. „gk-wyniki-2026-12-01-2026-12-10”). */
  async function zapisz(format, dok, nazwa) {
    if (format === 'xlsx') return pobierzPlik(await xlsx(dok), nazwa + '.xlsx', MIME.xlsx);
    if (format === 'docx') return pobierzPlik(await docx(dok), nazwa + '.docx', MIME.docx);
    if (format === 'csv') return pobierzPlik(csv(tabele(dok)[0] || { kolumny: [], wiersze: [] }), nazwa + '.csv', MIME.csv);
    if (format === 'pdf') { drukuj(dok); return { nazwa: nazwa + '.pdf', druk: true }; }
    throw new Error('Nieznany format: ' + format);
  }

  const FORMATY = {
    xlsx: { napis: 'Excel', opis: 'Excel (.xlsx) — liczby i daty gotowe do liczenia' },
    pdf: { napis: 'PDF', opis: 'PDF — otworzy się okno druku: wybierz „Zapisz jako PDF”' },
    docx: { napis: 'Word', opis: 'Word (.docx)' },
    csv: { napis: 'CSV', opis: 'CSV (średnik) — ten sam plik co dotąd „Do Excela”' },
  };
  const ikona = n => (global.GKIkony && global.GKIkony.html ? `<span class="ik" aria-hidden="true">${global.GKIkony.html(n, 16)}</span>` : '');

  /* HTML menu „Pobierz ▾” (jeden wzór we wszystkich aplikacjach). opcje: { napis = 'Pobierz', grupy: [{ co, nazwa?, formaty: ['xlsx','pdf'…],
     atrybuty?: { csv: 'data-w-csv' } }], okres?: { od, do, miesiace? }, uwaga?, otwarte?, klasa? }. Format CSV zawsze na końcu. */
  function menu(opcje) {
    wstrzyknijStyl();
    const o = Object.assign({ napis: 'Pobierz', grupy: [] }, opcje || {});
    const kolejnosc = ['xlsx', 'pdf', 'docx', 'csv'];
    const typDaty = o.okres && o.okres.miesiace ? 'month' : 'date';
    const okres = o.okres ? `<div class="gk-pobierz-okres"><label>Od<input type="${typDaty}" data-gk-od value="${html(o.okres.od || '')}"></label>`
      + `<label>Do<input type="${typDaty}" data-gk-do value="${html(o.okres.do || '')}"></label></div>` : '';
    const grupy = o.grupy.map(g => `<div class="gk-pobierz-grupa">${g.nazwa ? `<span class="gk-pobierz-nazwa">${html(g.nazwa)}</span>` : ''}<div class="gk-pobierz-formaty">`
      + kolejnosc.filter(f => (g.formaty || []).includes(f)).map(f => `<button type="button" class="maly" data-gk-format="${f}" data-gk-co="${html(g.co || '')}" title="${html(FORMATY[f].opis)}"${g.atrybuty && g.atrybuty[f] ? ' ' + g.atrybuty[f] : ''}>${ikona('pobierz')}${FORMATY[f].napis}</button>`).join('')
      + '</div></div>').join('');
    // tylkoIkona: w ciasnym pasku (np. widok dnia Tras) sama ikona pobierania — napis zostaje dla czytnika ekranu i w dymku.
    return `<details class="gk-pobierz${o.tylkoIkona ? ' gk-pobierz-ikona' : ''}${o.klasa ? ' ' + html(o.klasa) : ''}"${o.otwarte ? ' open' : ''}>`
      + `<summary class="gk-pobierz-przycisk"${o.tylkoIkona ? ` title="${html(o.napis)}"` : ''}>${ikona('pobierz')}<span${o.tylkoIkona ? ' class="gk-pobierz-ukryty"' : ''}>${html(o.napis)}</span></summary>`
      + `<div class="gk-pobierz-menu" role="group" aria-label="${html(o.napis)}">${okres}${grupy}${o.uwaga ? `<p class="gk-pobierz-uwaga">${html(o.uwaga)}</p>` : ''}</div></details>`;
  }

  /* Podpina obsługę kliknięć menu w kontenerze `el` (raz; kolejne wywołanie tylko podmienia obsługę — ekrany przerysowują się często).
     obsluga({ format, co, od, do, przycisk, menu }) może zwrócić Promise — na ten czas przycisk jest wyłączony. */
  function podepnij(el, obsluga) {
    if (!el) return;
    el._gkPlikiObsluga = obsluga;
    if (el._gkPlikiPodpiete) return;
    el._gkPlikiPodpiete = true;
    el.addEventListener('click', async ev => {
      const b = ev.target.closest && ev.target.closest('[data-gk-format]');
      if (!b || !el.contains(b) || b.disabled) return;
      const m = b.closest('.gk-pobierz');
      const od = m && m.querySelector('[data-gk-od]'), do_ = m && m.querySelector('[data-gk-do]');
      const wybor = { format: b.dataset.gkFormat, co: b.dataset.gkCo || '', od: od ? od.value : '', do: do_ ? do_.value : '', przycisk: b, menu: m };
      if (m && m.open) m.open = false;
      b.disabled = true;
      try { await el._gkPlikiObsluga(wybor); } finally { b.disabled = false; }
    });
  }

  let styl = false;
  /* Styl menu z tokenów STYL-GK (te same nazwy w hala.css, GK Trasy i GK Flota). Jeden blok dla wszystkich aplikacji, wstawiany raz. */
  /* Przegląd spójności 10.12 (właściciel): „Pobierz” ma wysokość pola dotyku razem z ramką (box-sizing — było 46/54 px obok 44/52 px),
     róg 8 px jak każdy przycisk (STYL-GK §1a), boki ze skali odstępów (16 px, sama ikona 8 px). */
  function wstrzyknijStyl() {
    if (styl || typeof document === 'undefined' || !document.head) return;
    styl = true;
    if (document.getElementById('gk-pliki-styl')) return;
    const s = document.createElement('style');
    s.id = 'gk-pliki-styl';
    s.textContent = `
.gk-pobierz { position: relative; display: inline-block; }
.gk-pobierz > summary { list-style: none; display: inline-flex; align-items: center; gap: 6px; min-height: var(--dotyk, 44px); padding: 0 16px;
  box-sizing: border-box; border: 1px solid var(--ramka-mocna, #c7c7cb); border-radius: 8px; background: var(--karta, #fff); color: var(--tekst, #2b2b2d);
  font-weight: 600; cursor: pointer; user-select: none; white-space: nowrap; }
.gk-pobierz > summary::-webkit-details-marker { display: none; }
.gk-pobierz > summary::after { content: ''; width: 8px; height: 8px; margin-left: 4px; border: solid currentColor; border-width: 0 2px 2px 0;
  transform: translateY(-2px) rotate(45deg); transition: transform .15s; }
.gk-pobierz[open] > summary::after { transform: translateY(2px) rotate(-135deg); }
.gk-pobierz > summary:focus-visible { outline: 2px solid var(--akcent, #C87C1C); outline-offset: 2px; }
.gk-pobierz > summary .ik { display: inline-flex; }
.gk-pobierz-menu { position: absolute; z-index: 60; top: calc(100% + 6px); left: 0; min-width: 280px; max-width: min(92vw, 420px); padding: 10px;
  display: grid; gap: 8px; background: var(--karta, #fff); color: var(--tekst, #2b2b2d); border: 1px solid var(--ramka, #e2e2e4);
  border-radius: var(--promien, 12px); box-shadow: var(--cien-mocny, 0 18px 50px rgba(0,0,0,.28)); }
.gk-pobierz:is(.do-prawej, .gk-pobierz-auto-prawo) .gk-pobierz-menu { left: auto; right: 0; }
.gk-pobierz-ikona > summary { padding: 0 8px; }
.gk-pobierz-ukryty { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.gk-pobierz-grupa { display: grid; gap: 6px; }
.gk-pobierz-grupa + .gk-pobierz-grupa { border-top: 1px solid var(--ramka, #e2e2e4); padding-top: 8px; }
.gk-pobierz-nazwa { font-weight: 600; font-size: 14px; }
.gk-pobierz-formaty { display: flex; flex-wrap: wrap; gap: 6px; }
.gk-pobierz-formaty button { flex: 1 1 auto; min-width: 72px; display: inline-flex; align-items: center; justify-content: center; gap: 4px; }
.gk-pobierz-okres { display: flex; gap: 8px; flex-wrap: wrap; }
.gk-pobierz-okres label { display: grid; gap: 2px; font-size: 13px; color: var(--tekst-slaby, #6d6d72); flex: 1 1 120px; }
.gk-pobierz-uwaga { margin: 0; font-size: 13px; color: var(--tekst-slaby, #6d6d72); }
@media (max-width: 600px) {
  /* Dolny arkusz 8 px od obu krawędzi — także gdy menu dostało „do prawej” (silniejszy selektor dawał left:auto; right:0). */
  .gk-pobierz .gk-pobierz-menu, .gk-pobierz:is(.do-prawej, .gk-pobierz-auto-prawo) .gk-pobierz-menu { position: fixed; left: 8px; right: 8px; top: auto; bottom: calc(var(--dol-wys, 60px) + 12px + env(safe-area-inset-bottom, 0px));
    max-width: none; max-height: 70vh; overflow: auto; }
  .gk-pobierz-formaty button { min-height: 48px; }
}`;
    document.head.appendChild(s);
    // Klik poza menu i Escape zamykają otwarte „Pobierz ▾” (details sam się nie zamyka).
    document.addEventListener('pointerdown', ev => {
      for (const d of document.querySelectorAll('details.gk-pobierz[open]')) if (!d.contains(ev.target)) d.open = false;
    }, true);
    // Menu przy prawej krawędzi ekranu otwiera się w lewo (inaczej wychodziło poza okno — pasek Tras, Floty).
    document.addEventListener('toggle', ev => {
      const d = ev.target;
      if (!d || !d.classList || !d.classList.contains('gk-pobierz') || !d.open) return;
      d.classList.remove('gk-pobierz-auto-prawo');
      const m = d.querySelector('.gk-pobierz-menu');
      if (m && getComputedStyle(m).position === 'absolute' && m.getBoundingClientRect().right > document.documentElement.clientWidth - 8)
        d.classList.add('gk-pobierz-auto-prawo');
    }, true);
    document.addEventListener('keydown', ev => {
      if (ev.key !== 'Escape') return;
      for (const d of document.querySelectorAll('details.gk-pobierz[open]')) { d.open = false; const s2 = d.querySelector('summary'); if (s2) s2.focus(); }
    });
  }

  /* „Pobrano: 10.12.2026 14:05 · <źródło>” — podtytuł każdego dokumentu. */
  const podpis = (zrodlo, kiedy) => { const t = kiedy || new Date(); return `Pobrano: ${dwa(t.getDate())}.${dwa(t.getMonth() + 1)}.${t.getFullYear()} ${dwa(t.getHours())}:${dwa(t.getMinutes())}${zrodlo ? ' · ' + zrodlo : ''}`; };

  const GKPliki = {
    WERSJA: 1, MIME, FORMATY,
    zip, rozpakuj, crc32, xlsx, docx, htmlDruku, drukuj, csv, zapisz, pobierzPlik, menu, podepnij,
    czytajCsv, czytajXlsx, czytajPlik, tekstZBajtow, tabelaZCsv, dopasujKolumny, wierszNaglowka, normuj,
    liczba, data, rozbierzDate, naSerial, dataPl, dataCzasPl, liczbaPl, wartoscTekst, podpis,
  };
  global.GKPliki = GKPliki;
  if (typeof module !== 'undefined' && module.exports) module.exports = GKPliki;
})(typeof window !== 'undefined' ? window : globalThis);
