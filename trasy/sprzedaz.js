/* GK Trasy (Panel Zarządczy SP) — moduł Sprzedaż (projekt docs/SPRZEDAZ-PANEL-SP-PROJEKT-2026-12-15.md, decyzje właściciela 14.12.2026).

   Wszystkie funkcje dawnego CRM w standardzie GK, bez dublowania tego, co już jest: klienci (ta sama lista i karta — tu tylko
   sekcje Sprzedaż / Szanse i zadania / Historia kontaktów), mapa (Pulpit, „Gdzie są auta”), IKOL, dzwonek, Statystyki (część
   „Sprzedaż”), Ustawienia (część „Sprzedaż”), eksport (gk-pliki.js), kolejka zapisów w telefonie (kolejka.js, doKolejki).

   Ekrany:
   - „Sprzedaż” (Szef Sprzedaży, Menedżer, Prezes do odczytu, konto biura z funkcją handlowca): pigułki Mój dzień · Szanse ·
     Zadania · Wizyty · Macierz · Faktury transportowe (dwie ostatnie — kierownictwo);
   - Handlowiec (osobny widok jak kierowca): Dziś · Zadania · Szanse · Klienci, w „Więcej” Dostawy klientów;
   - Przedstawiciel: Dziś (wizyty dnia, Nawiguj, Na miejscu / Zakończ wizytę, notatka głosem, zamówienie do biura) · Wizyty ·
     Klienci · Szanse, w „Więcej” Zadania i Zamówienia;
   - Pulpit kierownictwa: liczby dnia i przedstawiciel na mapie; Spedytor: karta „Do zaplanowania” (zamówienia od przedstawiciela).

   Dane: /api/sprzedaz/... (trasex.py + trasy_sprzedaz.py). Uprawnienia egzekwuje serwer; tu tylko chowamy przyciski. Gdy
   serwer jeszcze nie ma modułu (404), ekran mówi to wprost zamiast się wywracać. Słownik Tras: „trasa”, „dostawa”, „punkt”.
   Ikony tylko z gk-ikony.js (STYL-GK §8), bez emoji. */

/* ------------------------------------------------------------------ dostęp do serwera */

const SP = {
  get(s) { return API.get('/api/sprzedaz' + s); },
  post(s, d) { return API.post('/api/sprzedaz' + s, d || {}); },
  // Zmiany też idą POST-em (serwer ma trasy POST /…/<id> — §6, „PUT nie ma numeru operacji”); nazwa „put” = zmiana istniejącego.
  put(s, d) { return API.post('/api/sprzedaz' + s, d || {}); },
};

function spBrakModulu(e) { return !!e && (e.kod === 404 || e.kod === 405 || e.kod === 501); }
function spOpisBledu(e) {
  return spBrakModulu(e) ? 'Moduł Sprzedaż czeka na aktualizację programu w biurze — po niej dane pojawią się tutaj.' : poLudzku(e);
}
// 403 = to konto nie ma tej części sprzedaży — ponowienie nic nie zmieni (jak Kamery i RCP: sam komunikat, bez przycisku).
function spOdmowa(e) { return !!e && e.kod === 403; }
function spBladHtml(e, tytul) {
  const naglowek = spOdmowa(e) ? 'Niedostępne dla tego konta' : (tytul || 'Nie udało się wczytać');
  const ponow = spBrakModulu(e) || spOdmowa(e) ? '' : '<button type="button" class="glowny" data-sp-ponow>Spróbuj ponownie</button>';
  return `<div class="karta"><h2>${escHtml(naglowek)}</h2><p class="slaby">${escHtml(spOpisBledu(e))}</p>
    ` + ponow + `</div>`;
}
function spPokazBlad(pole, e, tytul) {
  pole.innerHTML = spBladHtml(e, tytul);
  const b = pole.querySelector('[data-sp-ponow]');
  if (b) b.onclick = () => odswiezEkran();
}

/* Pierwsza lista z odpowiedzi — serwer może podać ją wprost albo w polu (np. { szanse: [...] }). */
function spLista(d, ...pola) {
  if (Array.isArray(d)) return d;
  for (const p of pola) if (d && Array.isArray(d[p])) return d[p];
  return [];
}
function spPole(o, ...nazwy) {
  for (const n of nazwy) if (o && o[n] !== undefined && o[n] !== null && o[n] !== '') return o[n];
  return '';
}

/* ------------------------------------------------------------------ funkcje osoby */

function spFunkcje() { return typeof funkcjeSprzedazy === 'function' ? funkcjeSprzedazy() : []; }
function spSzef() { return spFunkcje().includes('szef'); }
function spWidziZespol() { const f = spFunkcje(); return f.includes('szef') || f.includes('odczyt'); }
/* 16.12 (właściciel, jak w CRM): każdy z funkcją sprzedaży WIDZI klientów, szanse, zadania i wizyty wszystkich (filtr „Osoba”),
   a zmienia tylko swoje (serwer: _sp_wglad / zapis=True). Liczby firmy i „Zespół” w Mój dzień — dalej spWidziZespol().
   17.12: kontakt, zadanie i wizytę DODAJE u każdego klienta (serwer _sp_dodaje_aktywnosc) — przyciski na karcie: moznaDodac. */
function spWidziWszystkich() { return spMaSprzedaz(); }
/* Czy rekord jest „mój” (opiekun, odpowiedzialny, zlecający albo opiekun klienta) — wtedy handlowiec/przedstawiciel go zmienia. */
function spMojRekord(...osoby) { const ja = String(spJa()); return osoby.some(o => o != null && String(o) === ja); }
// 16.12: Podgląd Spedycji ogląda Trasy, ale swoją Sprzedaż (funkcja Handlowiec/Przedstawiciel) zmienia jak dotąd.
function spMozeZmieniac() { return !jestPodgladem() || jestPodglademSpedytora(); }
function spMaSprzedaz() { return spFunkcje().length > 0; }
function spJa() { return stan.uz ? stan.uz.id : null; }
function spMoj(o) {
  if (o && typeof o.moj === 'boolean') return o.moj;
  const ja = spJa();
  return ja != null && String(spPole(o, 'opiekun', 'osoba', 'odpowiedzialny')) === String(ja);
}

/* ------------------------------------------------------------------ słowniki i ustawienia */

// Start, gdy serwer nie poda ustawień (te same wartości co startowe tabele w projekcie §2).
const SP_DOMYSLNE = {
  statusy: [
    { kod: 'top', nazwa: '1. TOP' }, { kod: 'rozwojowi', nazwa: '2. Rozwojowi' }, { kod: 'duzy', nazwa: '3. Duży potencjał' },
    { kod: 'maly', nazwa: '4. Mały potencjał' }, { kod: 'potencjalny', nazwa: 'Potencjalny' }, { kod: 'staly', nazwa: 'Stały' },
    { kod: 'nowy', nazwa: 'Nowy' }, { kod: 'utracony', nazwa: 'Utracony' },
  ],
  lejki: [
    { id: 'stolarz', nazwa: 'Stolarz', etapy: ['Kwalifikacja', 'Przygotowanie oferty', 'Telefon dzień po'] },
    { id: 'fabryka', nazwa: 'Fabryka mebli', etapy: ['Kwalifikacja', 'Ustalenie szczegółów oferty', 'Wycena', 'Przesłana oferta', 'Zamknięcie sprzedaży'] },
    { id: 'budowlanka', nazwa: 'Budowlanka', etapy: ['Zapytanie ofertowe', 'Przygotowana oferta', 'Wysłana oferta', 'Omówienie z klientem'] },
  ].map(l => ({ id: l.id, nazwa: l.nazwa, etapy: l.etapy.map((n, i) => ({ id: l.id + '-' + i, nazwa: n, lista: [] })) })),
  powody_utraty: ['Cena', 'Termin', 'Wybrał konkurencję', 'Brak decyzji', 'Inne'],
  cele: [],
};
/* Archiwum klientów z powodem (15.12, jak w CRM) — gdy serwer nie podał listy w ustawieniach. */
const SP_POWODY_ARCHIWUM = ['Brak zamówień od dłuższego czasu', 'Zakończył działalność', 'Duplikat', 'Inny powód'];
const SP_POWOD_INNY = 'Inny powód';
const SP_ZRODLA = [['objazd', 'Objazd'], ['zimny_telefon', 'Zimny telefon'], ['polecenie', 'Polecenie'], ['targi', 'Targi'],
                   ['internet', 'Internet'], ['inne', 'Inne']];
const SP_TYPY_KONTAKTU = [['telefon', 'Telefon', 'telefon-sluchawka'], ['spotkanie', 'Spotkanie', 'osoba'],
                          ['email', 'E-mail', 'poczta'], ['oferta', 'Oferta', 'dokument'], ['notatka', 'Notatka', 'notatka'],
                          ['zmiana', 'Zmiana', 'odswiez']];
const SP_TYPY_ZADAN = [['telefon', 'Telefon', 'telefon-sluchawka'], ['zadanie', 'Zadanie', 'lista'], ['wyjazd', 'Wyjazd', 'ciezarowka']];
const SP_STAN_WIZYTY = { planowana: ['Zaplanowana', 'p-oczekuje'], na_miejscu: ['Na miejscu', 'p-w_toku'],
                         zrobiona: ['Zakończona', 'p-dostarczone'], odwolana: ['Odwołana', 'p-odwolany'] };

let spUstawienia = null;
async function spUst(wymus) {
  if (spUstawienia && !wymus) return spUstawienia;
  try {
    const d = await SP.get('/ustawienia');
    spUstawienia = Object.assign({}, SP_DOMYSLNE, d || {});
    spUstawienia.lejki = spLista(d, 'lejki').length ? spLista(d, 'lejki') : SP_DOMYSLNE.lejki;
    spUstawienia.statusy = spLista(d, 'statusy').length ? spLista(d, 'statusy') : SP_DOMYSLNE.statusy;
  } catch (e) {
    spUstawienia = Object.assign({ zapas: true }, SP_DOMYSLNE);
    return spUstawienia;
  }
  stan._spOsoby = spLista(spUstawienia, 'osoby');
  return spUstawienia;
}
function spNazwaStatusu(kod) {
  const s = ((spUstawienia || SP_DOMYSLNE).statusy || []).find(x => x.kod === kod);
  return s ? s.nazwa : (kod || '');
}
function spLejek(id) { return ((spUstawienia || SP_DOMYSLNE).lejki || []).find(l => String(l.id) === String(id)) || null; }
function spEtapy(lejek) { const l = spLejek(lejek); return l ? (l.etapy || []) : []; }
function spNazwaEtapu(sz) {
  if (sz.etap_nazwa) return sz.etap_nazwa;
  const e = spEtapy(sz.lejek).find(x => String(x.id) === String(sz.etap));
  return e ? e.nazwa : '';
}

/* Osoby sprzedaży (filtry „Osoba”, opiekun, odpowiedzialny) — z /api/sprzedaz/ustawienia (§6.2). */
async function spOsoby() {
  if (stan._spOsoby) return stan._spOsoby;
  const u = await spUst();
  stan._spOsoby = spLista(u, 'osoby');
  return stan._spOsoby;
}
function spImie(id) {
  const o = (stan._spOsoby || []).find(x => String(x.id) === String(id));
  return o ? o.imie : '';
}
function spOpcjeOsob(wybrana, pierwsza) {
  return (pierwsza ? `<option value="">${escHtml(pierwsza)}</option>` : '')
    + (stan._spOsoby || []).map(o => `<option value="${escHtml(o.id)}"${String(o.id) === String(wybrana) ? ' selected' : ''}>${escHtml(o.imie)}</option>`).join('');
}

/* Klienci do wyboru w oknach (nowa szansa, kontakt, zamówienie): moi na wierzchu, potem wszyscy. */
async function spKlienci() {
  if (stan._spKlienci) return stan._spKlienci;
  let lista = [];
  try { lista = spLista(await SP.get('/klienci'), 'klienci'); } catch (e) { lista = []; }
  if (!lista.length) lista = (stan.klienci || []).filter(k => k.aktywny !== 0);
  lista = lista.slice().sort((a, b) => (spMoj(b) - spMoj(a)) || String(a.nazwa).localeCompare(String(b.nazwa), 'pl'));
  stan._spKlienci = lista;
  return lista;
}
function spNapisKlienta(k) { return k.nazwa + (k.miasto ? ' — ' + k.miasto : ''); }
let spLicznikPol = 0;
function spPoleKlienta(id, wybrany) {
  const lista = stan._spKlienci || [];
  const k = lista.find(x => String(x.id) === String(wybrany));
  const dl = 'sp-kl-' + (++spLicznikPol);
  return `<label>Klient<input id="${id}" list="${dl}" autocomplete="off" placeholder="zacznij pisać nazwę" value="${escHtml(k ? spNapisKlienta(k) : '')}"></label>
    <datalist id="${dl}">${lista.slice(0, 800).map(x => `<option value="${escHtml(spNapisKlienta(x))}">`).join('')}</datalist>`;
}
function spKlientZPola(id) {
  const el = document.getElementById(id);
  const t = el ? el.value.trim() : '';
  if (!t) return null;
  const lista = stan._spKlienci || [];
  return lista.find(x => spNapisKlienta(x) === t) || lista.find(x => String(x.nazwa).toLowerCase() === t.toLowerCase()) || null;
}

/* ------------------------------------------------------------------ drobne pomocnicze */

/* Kwoty jednolicie z odstępem tysięcy, także czterocyfrowe („4 800 zł” obok „23 500 zł”; toLocaleString w pl-PL nie grupuje
   liczb do 9 999). Twarda spacja — kwota nie łamie się w środku. */
function spTysiace(n) { const s = String(Math.abs(n)); return (n < 0 ? '-' : '') + s.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0'); }
function spZl(x) {
  if (x === null || x === undefined || x === '' || !Number.isFinite(Number(x))) return '—';
  return spTysiace(Math.round(Number(x))) + '\u00a0zł';
}
/* Liczba z rzeczownikiem w dobrej formie: „1 pozycja”, „3 pozycje”, „5 pozycji” (odmiana z app.js). */
function spIle(n, jeden, kilka, wiele) { const x = Number(n) || 0; return `${x} ${odmiana(x, jeden, kilka, wiele)}`; }
const SP_MIESIACE = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
/* „2026-07” → „lipiec 2026” (jak pola miesiąca). */
function spNazwaMiesiaca(rm) {
  const m = /^(\d{4})-(\d{2})/.exec(String(rm || ''));
  return m ? `${SP_MIESIACE[Number(m[2]) - 1]} ${m[1]}` : String(rm || '');
}
/* Liczba w kratce KPI: najwyżej jedno miejsce po przecinku, tysiące ze spacją („1 250”, „5,6”). */
function spKpiLiczba(x) {
  const r = Math.round(Number(x) * 10) / 10;
  if (!Number.isFinite(r)) return '—';
  const [calk, ulamek] = String(Math.abs(r)).split('.');
  return (r < 0 ? '-' : '') + spTysiace(Number(calk)) + (ulamek ? ',' + ulamek : '');
}
/* Kratka KPI (18.12, Szef Sprzedaży: „każdy ma wiedzieć swój plan”): WYNIK z CELU („21 z 25”; cel tygodnia albo miesiąca z serwera
   — pole `cel` w tygodniu i w `razem`), pod nim realizacja celu w procentach. Cel w procentach: zostaje „x z y” wyniku (ile udanych
   z ilu), a cel stoi w osobnym wierszu („cel 80 %”). Bez wyniku (tydzień przed nami, cel ręczny bez wpisu) — „—” i sam cel. */
function spKpiKratka(c, t) {
  const procentowy = c.format === 'procent';
  const cel = t && t.cel != null && t.cel !== '' ? Number(t.cel) : null;
  if (c.z_tras && !cel && !(t && t.wartosc)) return '<span class="sp-blok">—</span>';   // tydzień bez telefonów Dosprzedaży
  const napisCelu = cel != null ? `<span class="sp-blok male slaby">cel ${escHtml(procentowy ? spProc(cel) : spKpiLiczba(cel))}</span>` : '';
  if (!t || t.wartosc == null) return `<span class="sp-blok">—</span>${napisCelu}`;
  const wynik = procentowy ? (t.z_ilu != null ? `${spKpiLiczba(t.wartosc)} z ${spKpiLiczba(t.z_ilu)}` : spKpiLiczba(t.wartosc))
    : cel != null ? `${spKpiLiczba(t.wartosc)} z ${spKpiLiczba(cel)}` : spKpiLiczba(t.wartosc);
  return `<span class="sp-blok">${escHtml(wynik)}</span>${procentowy ? napisCelu : ''}${t.proc != null ? `<span class="sp-blok male">${escHtml(spProc(t.proc))}</span>` : ''}`;
}
/* Procenty w zdaniach z serwera („80%”, „(54%)”) zapisane jak w reszcie Tras: „80 %”, z jednym miejscem po przecinku. */
function spProcWTekscie(s) {
  return String(s || '').replace(/(\d+(?:[.,]\d+)?)\s?%/g, (m, n) => spProc(n.replace(',', '.')));
}
function spProc(x) { return x === null || x === undefined || x === '' ? '—' : String(Math.round(Number(x) * 10) / 10).replace('.', ',') + ' %'; }
function spData(iso) { return iso ? dzienNaEkranie(String(iso).slice(0, 10)) : ''; }
function spDniOd(iso) {
  if (!iso) return null;
  const d = new Date(String(iso).slice(0, 10) + 'T12:00:00');
  return Math.max(0, Math.round((new Date(dzisiaj() + 'T12:00:00') - d) / 86400000));
}
function spMiesiac() { return dzisiaj().slice(0, 7); }
function spPoniedzialek(iso) {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dataLokalna(d);
}
function spPrzesun(iso, dni) { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + dni); return dataLokalna(d); }
function spIkonaTypu(typ, lista) { const t = (lista || SP_TYPY_ZADAN).find(x => x[0] === typ); return t ? t[2] : 'lista'; }
function spNazwaTypu(typ, lista) { const t = (lista || SP_TYPY_ZADAN).find(x => x[0] === typ); return t ? t[1] : (typ || ''); }
/* Pusty stan (STYL-GK §1d.8): szara ikona i jedno zdanie; „+ Nowe…” stoi w pasku nad listą, gdy osoba może dodać. */
function spPusto(tekst) { return `<div class="pusto"><span class="duza-ikona">${ikonka('pusto')}</span>${escHtml(tekst)}</div>`; }
function spOpcje(lista, wybrany, pierwsza) {
  return (pierwsza !== undefined ? `<option value="">${escHtml(pierwsza)}</option>` : '')
    + lista.map(([k, n]) => `<option value="${escHtml(k)}"${String(k) === String(wybrany) ? ' selected' : ''}>${escHtml(n)}</option>`).join('');
}
/* Trzeci element pozycji (opcjonalny) to gotowy fragment HTML za napisem — liczba alarmu (spLiczbaAlarmu), np. „Pilne 3”. */
function spChipy(lista, wybrany, atr, etykieta) {
  return `<div class="chipy" role="group" aria-label="${escHtml(etykieta || '')}">${lista.map(([k, n, dodatek]) =>
    `<button type="button" class="chip${k === wybrany ? ' wybrany' : ''}" aria-pressed="${k === wybrany}" ${atr}="${escHtml(k)}">${escHtml(n)}${dodatek || ''}</button>`).join('')}</div>`;
}
/* Kafelek jak w Statystykach → Dostawy: podpis, liczba, dopisek pod liczbą (zawsze jest — pusty trzyma liczby rzędu na tej samej
   wysokości) i „i” w prawym górnym rogu z opisem, jak liczymy (ten sam dymek co kafelki Dostaw — MiaryTras). Rząd: spKafelki. */
/* klik (15.12, CRM „Kliknij liczbę, aby zobaczyć listę”): liczba jest przyciskiem z kluczem listy (data-sps-lista). */
function spKafel(napis, wartosc, klasa, dopisek, opis, klik) {
  let info = '';
  if (opis && typeof MiaryTras !== 'undefined') {
    const klucz = 'sp-' + String(napis).toLowerCase().replace(/[^0-9a-ząćęłńóśźż]+/g, '-');
    MiaryTras.DEFINICJE[klucz] = { nazwa: napis, tekst: opis };
    info = MiaryTras.przycisk(klucz);
  }
  return `<div class="${escHtml(['gk-kafelek', klasa].filter(Boolean).join(' '))}"${opis ? ` title="${escHtml(napis + ' — ' + opis)}"` : ''}><span class="etykieta">${escHtml(napis)}</span><b>${klik
    ? `<button type="button" class="sp-liczba-klik" data-sps-lista="${escHtml(klik)}" title="Pokaż listę">${escHtml(String(wartosc))}</button>`
    : escHtml(String(wartosc))}</b><small>${
    escHtml(dopisek || '')}</small>${info}</div>`;
}
/* Rząd kafelków na całą szerokość (4 w rzędzie na komputerze, 2 na telefonie — jak wskaźniki Dostaw). */
function spKafelki(etykieta, kafle) {
  return `<div class="kafelki-liczb gk-kafelki sp-kafelki" aria-label="${escHtml(etykieta)}">${kafle.join('')}</div>`;
}
/* „i” kafelków działa w polu, które je pokazuje (jedno nasłuchiwanie, jak w Statystykach). */
function spPodlaczInfo(pole) { if (pole && typeof MiaryTras !== 'undefined') MiaryTras.podlacz(pole); }

/* 15.12 (wyrównanie do CRM): „dodano 14.12.2026 10:30 · Ewa | zmieniono … · Jan” przy szansie i zadaniu; daty dni słowami. */
function spKtoKiedy(czas, imie) { return [czas ? dataZGodzina(czas) : '', imie || ''].filter(Boolean).join(' · '); }
function spDodanoZmieniono(o, ktoDodal) {
  const dod = spKtoKiedy(o.utworzono, ktoDodal);
  const zm = o.zmieniono && String(o.zmieniono).slice(0, 16) !== String(o.utworzono || '').slice(0, 16) ? spKtoKiedy(o.zmieniono, o.zmienil_imie) : '';
  return [dod ? 'dodano ' + dod : '', zm ? 'zmieniono ' + zm : ''].filter(Boolean).join(' | ');
}
const SP_DNI_KROTKO = ['niedz.', 'pon.', 'wt.', 'śr.', 'czw.', 'pt.', 'sob.'];
const SP_DNI_TYGODNIA = ['Niedziela', 'Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota'];
const SP_MIESIACE_DOPELNIACZ = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października',
  'listopada', 'grudnia'];
function spDzienKrotko(iso) { const d = new Date(iso + 'T12:00:00'); return `${SP_DNI_KROTKO[d.getDay()]}, ${dzienNaEkranie(iso)}`; }
function spDzienSlowami(iso) { const d = new Date(iso + 'T12:00:00'); return `${SP_DNI_TYGODNIA[d.getDay()]}, ${d.getDate()} ${SP_MIESIACE_DOPELNIACZ[d.getMonth()]}`; }
function spDzienMiesiac(iso) { return iso ? dzienNaEkranie(String(iso)) : ''; }   // §1d.6: pełna data z rokiem
/* „Pilne szanse” (CRM): aktywna z terminem w ciągu 7 dni albo po terminie — ten sam próg co serwer (DNI_PILNEJ_SZANSY). */
const SP_DNI_PILNEJ = 7;
function spPilna(s) { return s.stan === 'aktywna' && !!s.termin && String(s.termin).slice(0, 10) <= spPrzesun(dzisiaj(), SP_DNI_PILNEJ); }

/* ------------------------------------------------------------------ hierarchia wyróżnień (15.12, właściciel: „istotne rzeczy
   powinny być dobrze widoczne”). Dwa poziomy w słowniku GK — te same co kafelki (`pilne`/`uwaga`) i karty tygodnia Tras:
   - pilne (czerwony): zadanie po terminie, szansa po terminie, wizyta zaległa, odrzucone zamówienie, „Poza rytmem”;
   - uwaga (bursztyn): termin szansy w ciągu 7 dni, brak następnego kroku, „Lekko za tempem”, zamówienie czeka na zaplanowanie.
   Wiersz listy dostaje pasek z lewej (.sp-wiersz.pilne / .uwaga — jak .karta-tygodnia.kt-problem, bez kolorowego tła)
   i plakietkę z NAPISEM stanu (p-nieudane / p-uwaga), więc stan nie jest tylko kolorem. Przy „Domyślnie” pilne idą na górę. */
const SP_WAGA_POZIOMU = { pilne: 0, uwaga: 1, '': 2 };
function spPoTerminie(iso) { return !!iso && String(iso).slice(0, 10) < dzisiaj(); }
function spPoziomZadania(z) { return z && z.stan !== 'zrobione' && z.stan !== 'anulowane' && spPoTerminie(z.dzien) ? 'pilne' : ''; }
function spPoziomSzansy(s) {
  if (!s || (s.stan && s.stan !== 'aktywna')) return '';
  if (spPoTerminie(s.termin)) return 'pilne';
  return spPilna(Object.assign({}, s, { stan: 'aktywna' })) || !s.nastepny_krok ? 'uwaga' : '';
}
function spPoziomWizyty(v) { return v && v.stan !== 'zrobiona' && v.stan !== 'odwolana' && spPoTerminie(v.dzien) ? 'pilne' : ''; }
function spPoziomZamowienia(z) { return z && z.stan === 'odrzucone' ? 'pilne' : z && z.stan === 'nowe' ? 'uwaga' : ''; }
/* Stabilnie: pilne, potem uwaga, potem reszta — w każdej grupie kolejność, w jakiej przyszła lista. */
function spNajpierwPilne(lista, poziom) {
  return lista.map((x, i) => [SP_WAGA_POZIOMU[poziom(x)] ?? 2, i, x]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(t => t[2]);
}
/* Liczba w nagłówku sekcji albo w pigułce: czerwona plakietka, gdy coś pilnego (jak „Zaległe dostawy”); zero — nic (decyzja 7.12). */
/* Liczba przy nagłówku sekcji (15.12, właściciel: spójność): ta sama plakietka co na Pulpicie („Do zatwierdzenia 5”,
   „Do zaplanowania 2”) — .plakietka.p-uwaga (żółta, słownik 16.12); samo zero nie ma plakietki (decyzja 7.12), proporcja „0/3” czy „1 z 3” — ma.
   Nagłówek z taką plakietką jest rzędem (style.css: :has(> .licznik-naglowka)), więc plakietka stoi na środku wysokości tytułu. */
function spLicznikNaglowka(wartosc, opis) {
  const t = String(wartosc == null ? '' : wartosc);
  if (!t || t === '0') return '';
  return ` <span class="plakietka p-uwaga licznik-naglowka"${opis ? ` title="${escHtml(opis)}"` : ''}>${escHtml(t)}</span>`;
}
function spLiczbaAlarmu(n, opis) {
  const x = Number(n) || 0;
  return x > 0 ? ` <span class="liczba-alarm"${opis ? ` title="${escHtml(opis)}"` : ''}>${escHtml(x > 99 ? '99+' : String(x))}</span>` : '';
}

/* Liczba w pigułce („Zaległe”, „Pilne”): N > 0 — czerwona liczba; zero — zwykłe „(0)” jak sąsiednie liczniki; brak danych — nic. */
function spLiczbaPigulki(n, opis) {
  if (n === null || n === undefined || n === '') return '';
  return Number(n) > 0 ? spLiczbaAlarmu(n, opis) : ' (0)';
}

/* Liczby w menu (15.12): czerwona liczba przy „Sprzedaż” (Szef Sprzedaży i Menedżer — zespół; Spedytor z funkcją handlowca — swoje),
   przy „Dziś” (handlowiec, przedstawiciel: zaległe zadania + szanse po terminie) i przy „Zadania” (zaległe zadania). Ten sam znak co plakietka
   liczby w menu hali (`.plakietka` w hala.css): czerwone pole, biała cyfra, na telefonie w rogu ikony. Dane z /api/sprzedaz/start —
   ekran Mój dzień / Dziś podaje świeżą odpowiedź, inne przejścia pytają najwyżej raz na minutę; podgląd (Prezes) liczb nie ma. */
let spLiczbyMenu = null;
let spLiczbyMenuCzas = 0;
/* Kolor liczby = lista (15.12, testy Sprzedaży): czerwona liczba w menu liczy TYLKO rzeczy po terminie — zaległe zadania i szanse
   po terminie. /start podaje `pilne_szanse` razem z terminem w 7 dni (bursztyn), więc szanse po terminie liczymy z dat listy
   aktywnych szans (/szanse?stan=aktywna) — zakres osoby (moje / zespół) wyznacza serwer, przeglądarka dzieli tylko po dacie. */
function spSzansePoTerminie(lista) { return (lista || []).filter(s => spPoziomSzansy(s) === 'pilne').length; }
async function spPobierzSzansePoTerminie() {
  try { return spSzansePoTerminie(spLista(await SP.get('/szanse?stan=aktywna'), 'szanse')); } catch (e) { return 0; }
}
function spLiczbyZeStartu(d, poTerminie) {
  const ja = (d && d.ja) || {};
  const zalegle = spLista(ja, 'zalegle').length, pilne = Number(poTerminie) || 0;
  const z = spWidziZespol() && d && d.zespol;
  return { zalegle, pilne, razem: z ? (Number(z.zalegle) || 0) + pilne : zalegle + pilne, zespol: !!z,
           zalegleZespolu: z ? Number(z.zalegle) || 0 : 0, pilneZespolu: z ? pilne : 0 };
}
function spWpiszLiczbyMenu() {
  if (typeof document === 'undefined') return;
  const l = spLiczbyMenu;
  const opisRazem = l ? (l.zespol ? `W zespole: ${spIle(l.zalegleZespolu, 'zaległe zadanie', 'zaległe zadania', 'zaległych zadań')}, `
    + spIle(l.pilneZespolu, 'szansa po terminie', 'szanse po terminie', 'szans po terminie') : `${spIle(l.zalegle, 'zaległe zadanie', 'zaległe zadania', 'zaległych zadań')}, `
    + spIle(l.pilne, 'szansa po terminie', 'szanse po terminie', 'szans po terminie')) : '';
  const wartosci = { sprzedaz: [l ? l.razem : 0, opisRazem], dzis: [l ? l.zalegle + l.pilne : 0, opisRazem],
                     zadania: [l ? l.zalegle : 0, l ? spIle(l.zalegle, 'zaległe zadanie', 'zaległe zadania', 'zaległych zadań') : ''] };
  document.querySelectorAll('.menu button[data-ekran], .pasek-dolny button[data-ekran]').forEach(b => {
    const w = wartosci[b.dataset.ekran];
    if (!w) return;
    let el = b.querySelector('.liczba-alarm');
    if (!w[0]) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('span'); el.className = 'liczba-alarm'; b.appendChild(el); }
    el.textContent = w[0] > 99 ? '99+' : String(w[0]);
    el.title = w[1];
  });
}
async function spOdswiezLiczbyMenu(o) {
  const opcje = o || {};
  const dla = !!stan.uz && spMaSprzedaz() && spMozeZmieniac() && (tylkoSprzedaz() || maEkranSprzedazy());
  if (!dla) { spLiczbyMenu = null; spWpiszLiczbyMenu(); return; }
  if (opcje.wymus) { spLiczbyMenu = null; spWpiszLiczbyMenu(); }   // nowe logowanie: bez liczby poprzedniej osoby
  if (opcje.dane) {
    const uz0 = stan.uz;
    spLiczbyMenuCzas = Date.now();
    const poTerminie = await spPobierzSzansePoTerminie();
    if (stan.uz !== uz0) return;
    spLiczbyMenu = spLiczbyZeStartu(opcje.dane, poTerminie); spWpiszLiczbyMenu(); return;
  }
  if (!opcje.wymus && Date.now() - spLiczbyMenuCzas < 60000) { spWpiszLiczbyMenu(); return; }
  spLiczbyMenuCzas = Date.now();
  const uz = stan.uz;
  let d;
  try { d = await SP.get('/start' + (spWidziZespol() ? '?zespol=1' : '')); } catch (e) { return; }   // bez sieci — zostaje, co było
  const poTerminie = await spPobierzSzansePoTerminie();
  if (stan.uz !== uz) return;
  spLiczbyMenu = spLiczbyZeStartu(d, poTerminie);
  spWpiszLiczbyMenu();
}

/* Dyktowanie notatki (Web Speech API przeglądarki): tekst trafia do pola, nagrania nie zapisujemy nigdzie. Bez wsparcia
   przeglądarki przycisku nie ma — zostaje zwykłe pisanie (klawiatura telefonu też ma mikrofon). */
function spMoznaDyktowac() { return typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition); }
function spPrzyciskDyktowania(idPola) {
  if (!spMoznaDyktowac()) return '';
  return `<button type="button" class="maly sp-dyktuj" data-dyktuj="${escHtml(idPola)}" aria-pressed="false">${ikonka('glos')}<span>Dyktuj</span></button>`;
}
let spRozpoznawanie = null;
function spZatrzymajDyktowanie() {
  if (spRozpoznawanie) { try { spRozpoznawanie.stop(); } catch (e) { /* już stoi */ } }
  spRozpoznawanie = null;
  document.querySelectorAll('.sp-dyktuj[aria-pressed="true"]').forEach(b => {
    b.setAttribute('aria-pressed', 'false');
    b.innerHTML = `${ikonka('glos')}<span>Dyktuj</span>`;
  });
}
function spPodepnijDyktowanie(pole, odRazu) {
  pole.querySelectorAll('[data-dyktuj]').forEach(b => {
    const start = () => {
      if (spRozpoznawanie) { spZatrzymajDyktowanie(); return; }
      const Klasa = window.SpeechRecognition || window.webkitSpeechRecognition;
      const cel = document.getElementById(b.dataset.dyktuj);
      if (!Klasa || !cel) return;
      const r = new Klasa();
      r.lang = 'pl-PL';
      r.continuous = true;
      r.interimResults = false;
      r.onresult = ev => {
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          if (!ev.results[i].isFinal) continue;
          const tekst = ev.results[i][0].transcript.trim();
          if (tekst) cel.value = (cel.value ? cel.value.replace(/\s*$/, ' ') : '') + tekst;
          cel.dispatchEvent(new Event('input', { bubbles: true }));
        }
      };
      r.onerror = ev => {
        if (ev && ev.error === 'not-allowed') komunikat('Przeglądarka nie pozwala na mikrofon — zezwól w ustawieniach strony albo pisz.', 'uwaga');
        spZatrzymajDyktowanie();
      };
      r.onend = () => { if (spRozpoznawanie === r) spZatrzymajDyktowanie(); };
      try { r.start(); } catch (e) { return; }
      spRozpoznawanie = r;
      b.setAttribute('aria-pressed', 'true');
      b.innerHTML = `${ikonka('glos-wyl')}<span>Zatrzymaj</span>`;
    };
    b.onclick = start;
    if (odRazu) start();
  });
}

/* Zapis z telefonu w terenie (notatka, stan wizyty, zamówienie): ta sama kolejka co zapisy biura (zapisBiura, nagłówek
   X-GK-Operacja — projekt §6). Bez zasięgu zapis czeka w telefonie i wychodzi sam, powtórka nie zapisze się drugi raz. */
async function spZapisTerenowy(metoda, sciezka, dane, napis, opis) {
  if (typeof zapisBiura === 'function') {
    const w = await sprobuj(() => zapisBiura(metoda, '/api/sprzedaz' + sciezka, dane, { opis: opis || napis }));
    if (w && w.wKolejce) komunikat('Zapisane w telefonie — wyślę, gdy wróci połączenie', 'ok');
    else if (w && napis) komunikat(napis, 'ok');
    return w;
  }
  return sprobuj(() => SP.post(sciezka, dane), napis);
}

/* ================================================================== EKRAN „SPRZEDAŻ” (pigułki) */

const CZESCI_SPRZEDAZY = [
  { id: 'dzien', napis: 'Mój dzień', ikona: 'dom' },
  { id: 'szanse', napis: 'Szanse', ikona: 'trend' },
  { id: 'zadania', napis: 'Zadania', ikona: 'zlecenia' },
  { id: 'wizyty', napis: 'Wizyty', ikona: 'kalendarz' },          // 16.12: wizyty (trasy przedstawicieli) widzi każdy z funkcją sprzedaży
  { id: 'macierz', napis: 'Macierz', ikona: 'lista', zespol: true },
  { id: 'dosprzedaz', napis: 'Dosprzedaż', ikona: 'telefon-sluchawka', zespol: true },   // 28.12: stałe trasy i telefony co tydzień
  { id: 'faktury', napis: 'Faktury transportowe', ikona: 'dokument', zespol: true },
  { id: 'dostawy', napis: 'Dostawy klientów', ikona: 'ciezarowka', handlowiec: true },
];
function czesciSprzedazy() {
  const zespol = spWidziZespol();
  return CZESCI_SPRZEDAZY.filter(c => (c.zespol ? zespol : c.handlowiec ? !zespol : true));
}

EKRANY.sprzedaz = {
  tytul: 'Sprzedaż',
  tylkoSprzedaz: true,
  async rysuj(pole, param) {
    const p = param || {};
    const czesci = czesciSprzedazy();
    let czesc = p.czesc || stan.sprzedazCzesc || 'dzien';
    if (!czesci.some(c => c.id === czesc)) czesc = czesci[0].id;
    stan.sprzedazCzesc = czesc;
    pole.innerHTML = `<div class="chipy czesci-sprzedazy" role="tablist" aria-label="Sprzedaż">
        ${czesci.map(c => `<button type="button" class="chip${c.id === czesc ? ' wybrany' : ''}" role="tab" aria-selected="${c.id === czesc}"
          data-czesc-sp="${c.id}">${ikonka(c.ikona)}${c.napis}</button>`).join('')}
      </div><div id="sp-tresc"><div class="pusto">Wczytuję…</div></div>`;
    pole.querySelectorAll('[data-czesc-sp]').forEach(b => b.onclick = () => {
      if (b.dataset.czescSp !== stan.sprzedazCzesc) pokazEkran('sprzedaz', { czesc: b.dataset.czescSp });
    });
    const tresc = pole.querySelector('#sp-tresc');
    await spUst();
    await spOsoby();
    const rysuj = { dzien: rysujMojDzien, szanse: rysujSzanse, zadania: rysujZadania, wizyty: rysujWizyty,
                    macierz: rysujMacierz, dosprzedaz: rysujDosprzedaz, faktury: rysujFaktury, dostawy: rysujDostawyKlientow }[czesc];
    await rysuj(tresc, p);
  },
};

EKRANY.dzis = {
  tytul: 'Pulpit',   // 19.12: na pasku i w menu „Pulpit” jak u wszystkich (dawne „Dziś”)
  async rysuj(pole, param) {
    await spUst(); await spOsoby();
    // 16.12: przedstawiciel też ma „Zespół” (zadania zespołu i realizacja KPI) — przełącznik u góry widoku terenowego.
    if (jestPrzedstawicielem() && (param || {}).widok !== 'zespol') return rysujDzienPrzedstawiciela(pole, param || {});
    return rysujMojDzien(pole, param || {});
  },
};
EKRANY.szanse = { tytul: 'Szanse', async rysuj(pole, p) { await spUst(); await spOsoby(); return rysujSzanse(pole, p || {}); } };
EKRANY.zadania = { tytul: 'Zadania', async rysuj(pole, p) { await spUst(); await spOsoby(); return rysujZadania(pole, p || {}); } };
EKRANY.wizyty = { tytul: 'Wizyty', async rysuj(pole, p) { await spUst(); await spOsoby(); return rysujWizyty(pole, p || {}); } };
EKRANY.dostawyklientow = { tytul: 'Dostawy klientów', async rysuj(pole, p) { return rysujDostawyKlientow(pole, p || {}); } };
EKRANY.zamowienia = { tytul: 'Zamówienia', async rysuj(pole, p) { return rysujZamowieniaPrzedstawiciela(pole, p || {}); } };

/* Odświeżenie tego, co stoi na ekranie, po zapisie w oknie. */
function spOdswiez() { spLiczbyMenuCzas = 0; odswiezEkran(); }   // po zapisie liczby w menu liczą się od nowa (pokazEkran)

/* ================================================================== MÓJ DZIEŃ / DZIŚ (handlowiec, Szef) */

async function rysujMojDzien(pole, p) {
  // 16.12 (właściciel): widok „Zespół” (zadania zespołu, szanse bez kroku, realizacja KPI) ma każdy ze sprzedaży — handlowiec
  // i przedstawiciel pobierają go dopiero po przełączeniu (?zespol=1), żeby zwykły start nie liczył KPI całej firmy.
  const zespolMozliwy = spWidziZespol() || spWidziWszystkich();
  // Przegląd ról 15.12: Prezes (tylko odczyt) nie ma własnych zadań — „Mój dzień” otwiera mu się od razu w widoku „Zespół”.
  const widok = zespolMozliwy && (p.widok === 'zespol' || (!p.widok && !spMozeZmieniac())) ? 'zespol' : 'ja';
  let d, kpi = null;
  try { d = await SP.get('/start' + (spWidziZespol() || widok === 'zespol' ? '?zespol=1' : '')); } catch (e) { return spPokazBlad(pole, e); }
  spOdswiezLiczbyMenu({ dane: d });
  if (widok === 'zespol') { try { kpi = await SP.get('/kpi?miesiac=' + spMiesiac()); } catch (e) { kpi = null; } }
  const ja = d.ja || {};
  const zadDzis = spLista(ja, 'zadania_dzis'), zalegle = spLista(ja, 'zalegle'), wizyty = spLista(ja, 'wizyty_dzis');
  const zespol = d.zespol || {};
  const bezKroku = widok === 'zespol' ? spLista(zespol, 'szanse_bez_kroku') : spLista(ja, 'szanse_bez_kroku');
  spZapamietaj(zadDzis.concat(zalegle), wizyty);
  const mozna = spMozeZmieniac();
  const zd = zespol.zadania_dzis || {};
  const tempo = zespol.tempo_kpi || (kpi && kpi.zespol) || {};
  const tempoProc = tempo.procent != null ? tempo.procent : tempo.tempo_proc;
  // W7: „Mój dzień” jest raz (pigułka u góry); pod nią mały przełącznik widoku Ja / Zespół jak „Dzień / Tydzień” w Trasach.
  const przelacznik = zespolMozliwy ? `<span class="przelacznik-widoku" role="group" aria-label="Widok">${[['ja', 'Ja'], ['zespol', 'Zespół']].map(([k, n]) =>
    `<button type="button" data-sp-widok="${k}" aria-pressed="${escHtml(String(widok === k))}">${n}</button>`).join('')}</span>` : '';
  pole.innerHTML = `
    ${przelacznik || mozna ? `<div class="pasek-narzedzi sp-akcje">${przelacznik}
      ${mozna ? `<span class="przyciski do-prawej">
        <button type="button" id="sp-nowe-zadanie">+ Nowe zadanie</button>
        <button type="button" id="sp-nowa-szansa">+ Nowa szansa</button>
        <button type="button" class="glowny" id="sp-kontakt" title="Notatkę możesz podyktować przyciskiem „Dyktuj”">${ikonka('glos')}Zarejestruj kontakt</button></span>` : ''}</div>` : ''}
    ${widok === 'zespol' ? `
      ${spKafelki('Zespół dziś', [
        spKafel('Zadania zespołu dziś', `${zd.zrobione || 0} / ${zd.wszystkie || 0}`, '', 'zrobione / wszystkie',
          'Zadania handlowców i przedstawicieli z terminem na dziś: ile już odhaczonych z wszystkich.'),
        spKafel('Zaległe w zespole', zespol.zalegle || 0, zespol.zalegle ? 'pilne' : 'zero', '',
          'Niezrobione zadania zespołu z terminem przed dzisiejszym dniem.'),
        spKafel('Szanse bez kroku', bezKroku.length, bezKroku.length ? 'uwaga' : 'zero', '',
          'Aktywne szanse, przy których nikt nie wpisał następnego kroku — lista niżej.'),
        spKafel('Tempo KPI zespołu', tempoProc != null ? spProc(tempoProc) : '—', spKlasaTempa(tempoProc), '',
          'Wynik celów KPI zespołu od początku miesiąca wobec tego, ile powinno być na dziś. Od 100 % w rytmie, 80–99 % lekko za tempem, poniżej 80 % poza rytmem.'),
      ])}
      <section class="karta"><h2>Rytm zespołu — ${escHtml(spNazwaMiesiaca(spMiesiac()))} <span class="slaby male">tygodnie T1–T5, cele KPI każdej osoby</span></h2>
        ${spRytmHtml(spRytmZKpi(kpi), tempoProc)}</section>
      ${spSygnalyHtml(kpi)}` : `
      ${ja.do_zaplanowania ? `<div class="wstega info">${escHtml(String(ja.do_zaplanowania))} ${odmiana(ja.do_zaplanowania, 'zadanie czeka', 'zadania czekają', 'zadań czeka')} na dzień — Zadania → Do zaplanowania.</div>` : ''}
      ${ja.pilne_szanse ? `<div class="wstega uwaga sp-wstega-akcja"><span>${escHtml(spIle(ja.pilne_szanse, 'pilna szansa', 'pilne szanse', 'pilnych szans'))} — termin w ciągu ${SP_DNI_PILNEJ} dni lub po terminie</span>
        <button type="button" class="maly" id="sp-pokaz-pilne">Pokaż</button></div>` : ''}
      ${zalegle.length ? `<section class="karta"><h2>Zaległe${spLiczbaAlarmu(zalegle.length, 'Zadania po terminie')}</h2>
        <div class="sp-lista">${zalegle.map(spWierszZadania).join('')}</div></section>` : ''}
      <section class="karta"><h2>Moje zadania na dziś${spLicznikNaglowka(zadDzis.length)}</h2>
        ${zadDzis.length ? `<div class="sp-lista">${zadDzis.map(spWierszZadania).join('')}</div>` : spPusto(mozna ? 'Na dziś nic — dodaj telefon albo zadanie.' : 'Na dziś nic.')}</section>
      ${wizyty.length ? `<section class="karta"><h2>Wizyty dziś</h2><div class="sp-lista">${wizyty.map(v => spWierszWizyty(v)).join('')}</div></section>` : ''}`}
    <section class="karta"><h2>Szanse bez następnego kroku${spLicznikNaglowka(bezKroku.length)}</h2>
      ${bezKroku.length ? `<div class="sp-lista">${spNajpierwPilne(bezKroku.slice().sort((a, b) => (Number(b.wartosc) || 0) - (Number(a.wartosc) || 0)),
        spPoziomSzansy).map(s => spWierszSzansy(s)).join('')}</div>` : spPusto(zespolMozliwy && widok === 'ja'
        ? 'Każda Twoja aktywna szansa ma zaplanowany krok — szanse zespołu są w widoku „Zespół”.' : 'Każda aktywna szansa ma zaplanowany krok.')}</section>`;
  pole.querySelectorAll('[data-sp-widok]').forEach(b => b.onclick = () => pokazEkran(stan.ekran, Object.assign({}, p, { widok: b.dataset.spWidok })));
  const k = pole.querySelector('#sp-kontakt');
  if (k) k.onclick = () => oknoKontaktu(null);   // 16.12: mikrofon dopiero po „Dyktuj” (nie od razu prośba o mikrofon)
  const nz = pole.querySelector('#sp-nowe-zadanie');
  if (nz) nz.onclick = () => oknoZadania(null);
  const ns = pole.querySelector('#sp-nowa-szansa');
  if (ns) ns.onclick = () => oknoNowejSzansy(null);
  const pil =pole.querySelector('#sp-pokaz-pilne');
  if (pil) pil.onclick = () => (stan.ekran === 'sprzedaz' ? pokazEkran('sprzedaz', { czesc: 'szanse', filtr: { stan: 'pilne' } })
    : pokazEkran('szanse', { filtr: { stan: 'pilne' } }));
  const szcz = pole.querySelector('[data-sp-szczegoly-kpi]');
  // Szczegóły rytmu — KPI → Cele (19.12: jedna tabela dla całego zespołu, Szefa, Menedżera i Prezesa).
  if (szcz && typeof widziKpi === 'function' && widziKpi()) szcz.onclick = () => pokazEkran('kpi', { czesc: 'cele' });
  else if (szcz) szcz.remove();
  spPodepnijListy(pole);
  spPodlaczInfo(pole);
}

/* Zadania i wizyty z ostatnio narysowanej listy — zapas, gdy GET pojedynczego rekordu się nie uda (bez zasięgu, starszy serwer). */
function spZapamietaj(zadania, wizyty) {
  stan._spZadania = stan._spZadania || {};
  stan._spWizytyId = stan._spWizytyId || {};
  (zadania || []).forEach(z => { stan._spZadania[z.id] = z; });
  (wizyty || []).forEach(v => { stan._spWizytyId[v.id] = v; });
}
/* Luki CRM 15.12: okno zadania / wizyty z powiadomienia (albo z innej listy) bierze rekord z serwera — GET /zadania/<id>,
   /wizyty/<id> (§7.1); dopiero gdy serwer nie odpowie, wiersz z ostatniej listy. null = nie ma ani tu, ani tu. */
async function spPobierzZadanie(id) {
  try {
    const d = await SP.get('/zadania/' + id);
    const z = d && (d.zadanie || (d.id ? d : null));
    if (z) { spZapamietaj([z], []); return z; }
  } catch (e) { /* zapas niżej */ }
  return (stan._spZadania || {})[id] || null;
}
async function spPobierzWizyte(id) {
  try {
    const d = await SP.get('/wizyty/' + id);
    const v = d && (d.wizyta || (d.id ? d : null));
    if (v) { spZapamietaj([], [v]); return v; }
  } catch (e) { /* zapas niżej */ }
  return (stan._spWizytyId || {})[id] || null;
}

/* Rytm zespołu z /kpi (§6.14): osoba → tygodnie T1–T5 jako średni procent celów tygodnia, tempo i stan. */
function spRytmZKpi(kpi) {
  if (!kpi) return [];
  const tyg = spLista(kpi, 'tygodnie');
  return spLista(kpi, 'osoby').map(o => ({
    osoba: o.osoba, imie: o.imie, tempo: o.tempo_proc, stan: o.stan, wynik: o.wynik_proc, pkt: o.pkt,
    tygodnie: tyg.map(t => {
      const proc = spLista(o, 'cele').map(c => (spLista(c, 'tygodnie').find(x => Number(x.nr) === Number(t.nr)) || {}).proc)
        .filter(x => x !== null && x !== undefined && x !== '');
      const przyszly = !!t.od && t.od > dzisiaj();
      return { nr: t.nr, przyszly, procent: proc.length && !przyszly ? proc.reduce((a, x) => a + Number(x), 0) / proc.length : null };
    }),
  }));
}
function spInicjaly(imie) { return String(imie || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0].toUpperCase()).join(''); }
/* Sygnały rytmu (CRM): najlepsze tempo, spadek tydzień do tygodnia, dwa tygodnie poniżej 80 % — „warto porozmawiać i ustalić plan”. */
function spSygnalyHtml(kpi) {
  const sygnaly = spLista(kpi, 'sygnaly');
  if (!sygnaly.length) return '';
  return `<section class="karta"><h2>Sygnały rytmu</h2><ul class="sp-sygnaly">${sygnaly.map(x => {
    const opis = spProcWTekscie(typeof x === 'string' ? x : (x.opis || ''));
    const klasa = x.rodzaj === 'najlepsze_tempo' ? 'w-rytmie' : x.rodzaj === 'spadek' ? 'za-tempem' : 'poza-rytmem';
    return `<li class="${klasa}">${escHtml(opis)}${x.rodzaj === 'dwa_tygodnie_ponizej' ? ' — warto porozmawiać i ustalić plan.' : ''}</li>`;
  }).join('')}</ul></section>`;
}

function spKlasaTempa(t) {
  if (t === null || t === undefined || t === '') return '';
  return t >= 100 ? 'dobrze' : t >= 80 ? 'uwaga' : 'pilne';   // słownik 16.12: ≥ 100 % zielony jak spStanRytmu
}
const SP_STANY_RYTMU = { w_rytmie: ['w rytmie', 'w-rytmie'], lekko_za: ['lekko za tempem', 'za-tempem'], poza_rytmem: ['poza rytmem', 'poza-rytmem'] };
function spStanRytmu(t, stanSerwera) {
  if (stanSerwera && SP_STANY_RYTMU[stanSerwera]) return SP_STANY_RYTMU[stanSerwera];
  if (t === null || t === undefined || t === '') return ['', ''];
  return t >= 100 ? ['w rytmie', 'w-rytmie'] : t >= 80 ? ['lekko za tempem', 'za-tempem'] : ['poza rytmem', 'poza-rytmem'];
}
/* Stan rytmu jako plakietka (hierarchia 15.12): poza rytmem = p-nieudane (pilne), lekko za tempem = p-uwaga (żółty),
   w rytmie = p-dostarczone; licznik zero — szara plakietka bez alarmu. */
function spPlakietkaRytmu(klasa, n) {
  if (!Number(n)) return 'p-oczekuje';
  return { 'poza-rytmem': 'p-nieudane', 'za-tempem': 'p-uwaga', 'w-rytmie': 'p-dostarczone' }[klasa] || 'p-oczekuje';
}
/* Rytm zespołu (§8, CRM): u góry tempo zespołu i liczniki W rytmie / Lekko za tempem / Poza rytmem; wiersz na osobę — inicjały,
   stan, „zrobione N % miesiąca · tempo N % · -N pkt” (zrobione wobec upływu miesiąca) i kafelki T1–T5 (· = tydzień przed nami). */
function spRytmHtml(rytm, tempoZespolu) {
  if (!rytm.length) return spPusto('Brak celów KPI na ten miesiąc — ustawia je Szef Sprzedaży (Ustawienia → Sprzedaż).');
  const ile = { 'w-rytmie': 0, 'za-tempem': 0, 'poza-rytmem': 0 };
  rytm.forEach(r => { const kl = spStanRytmu(r.tempo, r.stan)[1]; if (kl in ile) ile[kl] += 1; });
  const [, klZespolu] = spStanRytmu(tempoZespolu);
  const glowa = `<div class="sp-rytm-glowa">
      <span>Tempo zespołu <b class="sp-stan-rytmu ${klZespolu}">${escHtml(spProc(tempoZespolu))}</b></span>
      <span class="plakietka ${spPlakietkaRytmu('w-rytmie', ile['w-rytmie'])}">W rytmie ${ile['w-rytmie']}</span>
      <span class="plakietka ${spPlakietkaRytmu('za-tempem', ile['za-tempem'])}">Lekko za tempem ${ile['za-tempem']}</span>
      <span class="plakietka ${spPlakietkaRytmu('poza-rytmem', ile['poza-rytmem'])}">Poza rytmem ${ile['poza-rytmem']}</span>
      <button type="button" class="maly sp-rytm-szczegoly" data-sp-szczegoly-kpi>Szczegóły w KPI</button></div>`;
  return glowa + `<div class="sp-rytm">${rytm.map(r => {
    const [napis, klasa] = spStanRytmu(r.tempo, r.stan);
    const tyg = spLista(r, 'tygodnie');
    const imie = r.imie || spImie(r.osoba);
    const pkt = r.pkt === null || r.pkt === undefined ? '' : `${Number(r.pkt) > 0 ? '+' : ''}${Number(r.pkt)} pkt`;
    const opis = [r.wynik != null ? `zrobione ${spProc(r.wynik)} miesiąca` : '', r.tempo != null ? `tempo ${spProc(r.tempo)}` : '', pkt].filter(Boolean).join(' · ');
    return `<div class="sp-rytm-wiersz">
      <span class="sp-inicjaly" aria-hidden="true">${escHtml(spInicjaly(imie))}</span>
      <span class="sp-rytm-osoba"><span><b>${escHtml(imie)}</b>${napis ? ` <span class="plakietka ${spPlakietkaRytmu(klasa, 1)}">${escHtml(napis.charAt(0).toUpperCase() + napis.slice(1))}</span>` : ''}</span>
        <span class="sp-opis" title="Różnica w punktach: zrobiona część celów miesiąca minus część miesiąca, która minęła">${escHtml(opis)}</span></span>
      <span class="sp-rytm-tygodnie">${tyg.map(t => {
        const pr = t.procent === null || t.procent === undefined ? NaN : Number(t.procent);
        const [, kl] = spStanRytmu(Number.isFinite(pr) ? pr : null);
        return `<span class="sp-tydzien ${kl}" title="T${escHtml(t.nr)}: ${escHtml(t.przyszly ? 'tydzień przed nami' : spProc(t.procent))}"><span class="sp-tydzien-nr">T${escHtml(t.nr)}</span>
          <b class="sp-tydzien-proc">${escHtml(t.przyszly ? '·' : Number.isFinite(pr) ? Math.round(pr) + ' %' : '—')}</b>
          <span class="sp-postep"><i class="${kl}" style="width:${Math.max(0, Math.min(100, Number.isFinite(pr) ? pr : 0))}%"></i></span></span>`;
      }).join('')}</span>
    </div>`;
  }).join('')}</div>`;
}

/* ------------------------------------------------------------------ wiersze list */

/* o.meta (lista Zadania): „od: Osoba” (kto zlecił, gdy inna niż wykonawca) i „dodano … | zmieniono …” jak w CRM.
   Bywa wołana przez .map(spWierszZadania) — drugi argument to wtedy numer, nie opcje. */
function spWierszZadania(z, o) {
  const opcje = o && typeof o === 'object' ? o : {};
  const zrobione = z.stan === 'zrobione';
  const termin = [z.dzien ? spData(z.dzien) : 'bez daty', z.godzina || ''].filter(Boolean).join(' ');
  const poziom = spPoziomZadania(z);   // pilne = po terminie (hierarchia wyróżnień 15.12)
  const od = z.zlecil && String(z.zlecil) !== String(z.odpowiedzialny) && z.zlecil_imie ? 'od: ' + z.zlecil_imie : '';
  const meta = opcje.meta ? spDodanoZmieniono(z, z.zlecil_imie) : '';
  // 28.12: telefon Dosprzedaży — na wierzchu klient (temat jest ten sam w całej trasie), bez „od: …” (zakłada go program).
  const klient = z.dosprzedaz ? spPole(z, 'klient_nazwa') : '';
  const tytul = klient || z.temat || spNazwaTypu(z.typ);
  const opis = klient ? [z.temat, spPole(z, 'odpowiedzialny_imie')] : [spPole(z, 'klient_nazwa'), spPole(z, 'odpowiedzialny_imie'), od];
  return `<div class="sp-wiersz${zrobione ? ' sp-zrobione' : ''}${escHtml(poziom ? ' ' + poziom : '')}" data-sp-zadanie="${escHtml(z.id)}">
    <span class="sp-ikona" aria-hidden="true">${ikonka(spIkonaTypu(z.typ))}</span>
    <button type="button" class="sp-srodek" data-sp-otworz-zadanie="${escHtml(z.id)}">
      <span class="sp-tytul">${escHtml(tytul)}</span>
      <span class="sp-opis">${escHtml(opis.filter(Boolean).join(' · '))}</span>
      <span class="sp-opis">${escHtml(spNazwaTypu(z.typ))} · ${escHtml(z.dosprzedaz && z.dzien ? 'do ' + termin : termin)}${poziom ? ' <span class="plakietka p-nieudane">Po terminie</span>' : ''}</span>
      ${z.dosprzedaz && (zrobione || z.proby) ? `<span class="sp-opis">${escHtml(spWynikDosprzedazy(z))}</span>` : ''}
      ${!z.dosprzedaz && zrobione && spWynikKpi(z) ? `<span class="sp-opis">${escHtml(spWynikKpi(z))}</span>` : ''}
      ${meta ? `<span class="sp-opis sp-meta">${escHtml(meta)}</span>` : ''}
    </button>
    ${!zrobione && spMozeZmieniac() ? `<button type="button" class="maly sp-odhacz" data-sp-zrobione="${escHtml(z.id)}" aria-label="Zakończ i zarejestruj wynik"
        title="Zakończ i zarejestruj wynik">${ikonka('haczyk')}<span class="sp-odhacz-napis">Zakończ</span></button>`
      : zrobione ? '<span class="plakietka p-dostarczone">Zrobione</span>' : ''}
  </div>`;
}

function spWierszSzansy(s, o) {
  const bezKlienta = !!(o && o.bezKlienta);   // w karcie klienta nazwa klienta przy każdej szansie to powtórka (W19)
  const dni = s.dni_w_etapie != null ? s.dni_w_etapie : spDniOd(s.etap_od);
  const aktywnaSz = !s.stan || s.stan === 'aktywna';   // karta klienta dostaje aktywne czasem bez pola `stan`
  const bezKroku = aktywnaSz && !s.nastepny_krok;
  // Hierarchia 15.12: stan szansy mówi plakietka po prawej (najważniejszy jeden) i pasek z lewej; „bez kroku” obok innego
  // stanu zostaje słowami w opisie. Data kroku tylko, gdy różna od terminu szansy.
  const poziom = spPoziomSzansy(s);
  const poTerminie = poziom === 'pilne';
  const blisko = !poTerminie && aktywnaSz && spPilna(Object.assign({}, s, { stan: 'aktywna' }));
  const krok = s.nastepny_krok ? 'krok: ' + s.nastepny_krok
    + (s.nastepny_termin && String(s.nastepny_termin).slice(0, 10) !== String(s.termin || '').slice(0, 10) ? ' (' + spData(s.nastepny_termin) + ')' : '') : '';
  // Przegląd 15.12: zamknięta szansa nie ma „etapu · dni w etapie” — pokazuje „Wygrana 14.12” / „Przegrana 14.12”.
  const zamknieta = s.stan === 'wygrana' || s.stan === 'przegrana';
  const kiedy = zamknieta && s.zamknieto_o ? ' ' + dzienNaEkranie(String(s.zamknieto_o)) : '';
  // 15.12 (CRM): lista kontrolna etapu „x/y” i „dodano … | zmieniono …” na karcie listy (o.meta).
  const lista = !zamknieta && Number(s.lista_wszystkie) > 0 ? `lista ${Number(s.lista_zrobione) || 0}/${Number(s.lista_wszystkie)}` : '';
  const meta = o && o.meta ? spDodanoZmieniono(s, s.utworzyl_imie) : '';
  const stanTxt = s.stan === 'wygrana' ? `<span class="plakietka p-dostarczone">Wygrana${escHtml(kiedy)}</span>`
    : s.stan === 'przegrana' ? `<span class="plakietka p-nieudane">Przegrana${escHtml(kiedy)}</span>`
    : poTerminie ? `<span class="plakietka p-nieudane">Po terminie · ${escHtml(spDzienMiesiac(s.termin))}</span>`
    : blisko ? `<span class="plakietka p-uwaga">Termin ${escHtml(spDzienMiesiac(s.termin))}</span>`
    : bezKroku ? '<span class="plakietka p-uwaga">Bez kroku</span>' : '';
  const opisKroku = [spPole(s, 'opiekun_imie'), krok || (bezKroku && (poTerminie || blisko) ? 'bez następnego kroku' : '')].filter(Boolean);
  return `<button type="button" class="sp-wiersz sp-klik${escHtml(poziom ? ' ' + poziom : '')}" data-sp-szansa="${escHtml(s.id)}">
    <span class="sp-ikona" aria-hidden="true">${ikonka('trend')}</span>
    <span class="sp-srodek">
      <span class="sp-tytul">${escHtml(s.nazwa || 'Szansa')}</span>
      <span class="sp-opis">${escHtml([bezKlienta ? '' : spPole(s, 'klient_nazwa'), zamknieta || (o && o.bezEtapu) ? '' : spNazwaEtapu(s),
        !zamknieta && dni != null ? `${dni} dni w etapie` : '', lista].filter(Boolean).join(' · '))}</span>
      <span class="sp-opis">${escHtml(opisKroku.concat(s.termin ? ['termin ' + spData(s.termin)] : []).join(' · '))}</span>
      ${meta ? `<span class="sp-opis sp-meta">${escHtml(meta)}</span>` : ''}
    </span>
    <span class="sp-prawo"><b>${escHtml(spZl(s.wartosc))}</b>${stanTxt}</span>
  </button>`;
}

/* Pilne szanse (CRM): nazwa, klient, etap, kwota, „Po terminie · 14.12” albo termin, następny krok (krok szansy albo najbliższe
   otwarte zadanie przy szansie) albo „Brak zaplanowanego kroku”, opiekun. */
function spWierszPilnej(s) {
  const t = String(s.termin || '').slice(0, 10);
  const po = !!t && t < dzisiaj();
  const krok = s.nastepny_krok ? s.nastepny_krok + (s.nastepny_termin ? ' ' + spDzienMiesiac(s.nastepny_termin) : '')
    : s.zadanie_temat ? s.zadanie_temat + (s.zadanie_dzien ? ' ' + spDzienMiesiac(s.zadanie_dzien) : '') : '';
  // Hierarchia 15.12: po terminie — pasek czerwony, w ciągu 7 dni — bursztynowy; brak kroku to „uwaga” (plakietka z napisem).
  return `<button type="button" class="sp-wiersz sp-klik ${po ? 'pilne' : 'uwaga'}" data-sp-szansa="${escHtml(s.id)}">
    <span class="sp-ikona" aria-hidden="true">${ikonka('trend')}</span>
    <span class="sp-srodek">
      <span class="sp-tytul">${escHtml(s.nazwa || 'Szansa')}</span>
      <span class="sp-opis">${escHtml([spPole(s, 'klient_nazwa'), spNazwaEtapu(s), spPole(s, 'opiekun_imie')].filter(Boolean).join(' · '))}</span>
      <span class="sp-opis">${krok ? escHtml('krok: ' + krok) : '<span class="plakietka p-uwaga">Brak zaplanowanego kroku</span>'}</span>
    </span>
    <span class="sp-prawo"><b>${escHtml(spZl(s.wartosc))}</b><span class="plakietka ${po ? 'p-nieudane' : 'p-uwaga'}">${
      escHtml(po ? 'Po terminie · ' + spDzienMiesiac(t) : 'Termin ' + spDzienMiesiac(t))}</span></span>
  </button>`;
}

/* o.bezDnia / o.bezOsoby: na liście jednego dnia jednej osoby data i własne imię przy każdym wierszu to tylko szum (W21). */
function spWierszWizyty(v, nr, o) {
  const opcje = o || {};
  // Hierarchia 15.12: niezamknięta wizyta z minionego dnia jest „Zaległa” (pilne) — zamiast „Zaplanowana”.
  const poziom = spPoziomWizyty(v);
  const [napis, klasa] = poziom ? ['Zaległa', 'p-nieudane'] : SP_STAN_WIZYTY[v.stan] || [v.stan || '', 'p-oczekuje'];
  const kpi = v.stan === 'zrobiona' ? [v.kpi_na_miejscu ? 'klient na miejscu' : (v.kpi_na_miejscu === 0 ? 'klienta nie było' : ''),
    v.kpi_oferta ? 'oferta' : '', v.kpi_zamowienie ? 'zamówienie' : ''].filter(Boolean).join(' · ') : '';
  return `<button type="button" class="sp-wiersz sp-klik${escHtml(poziom ? ' ' + poziom : '')}" data-sp-wizyta="${escHtml(v.id)}">
    <span class="sp-ikona sp-nr" aria-hidden="true">${nr != null ? escHtml(String(nr)) : ikonka('kalendarz')}</span>
    <span class="sp-srodek">
      <span class="sp-tytul">${escHtml(spPole(v, 'klient_nazwa') || 'Wizyta')}</span>
      <span class="sp-opis">${escHtml([opcje.bezDnia ? '' : spData(v.dzien), v.godzina, opcje.bezOsoby ? '' : spPole(v, 'osoba_imie'), v.cel].filter(Boolean).join(' · '))}</span>
      ${kpi ? `<span class="sp-opis">${escHtml(kpi)}</span>` : ''}
    </span>
    <span class="sp-prawo"><span class="plakietka ${klasa}">${escHtml(napis)}</span></span>
  </button>`;
}

/* Kliknięcia wspólnych wierszy (zadanie, szansa, wizyta) w dowolnym polu. */
function spPodepnijListy(pole) {
  pole.querySelectorAll('[data-sp-po-kolei]').forEach(b => b.onclick = () => spDzwonPoKolei(b.dataset.spPoKolei.split(',').map(Number)));
  pole.querySelectorAll('[data-sp-zrobione]').forEach(b => b.onclick = async ev => {
    ev.stopPropagation();
    spZrobione(Number(b.dataset.spZrobione));
  });
  pole.querySelectorAll('[data-sp-otworz-zadanie]').forEach(b => b.onclick = () => oknoZadania(Number(b.dataset.spOtworzZadanie)));
  pole.querySelectorAll('[data-sp-szansa]').forEach(b => b.onclick = () => oknoSzansy(Number(b.dataset.spSzansa)));
  pole.querySelectorAll('[data-sp-wizyta]').forEach(b => b.onclick = () => oknoWizyty(Number(b.dataset.spWizyta)));
}

/* ================================================================== SZANSE */

async function rysujSzanse(pole, p) {
  const zespol = spWidziWszystkich();
  // 16.12: handlowiec i przedstawiciel zaczynają od swoich szans, w filtrze „Osoba” wybiorą kogoś albo „Wszyscy”.
  const f = Object.assign({ stan: 'aktywna', lejek: '', osoba: spWidziZespol() ? '' : String(spJa()), szukaj: '' }, stan._spFiltrSzans || {}, p.filtr || {});
  stan._spFiltrSzans = f;
  const zapytanie = new URLSearchParams({ stan: f.stan });
  if (f.lejek) zapytanie.set('lejek', f.lejek);
  if (f.osoba && zespol) zapytanie.set('opiekun', f.osoba);
  let lista;
  try { lista = spLista(await SP.get('/szanse?' + zapytanie), 'szanse'); } catch (e) { return spPokazBlad(pole, e); }
  const ust = spUstawienia || SP_DOMYSLNE;
  // 15.12 (CRM „Pilne szanse”): pigułka „Pilne (N)” — liczba z aktywnych (te same filtry), gdy lista je ma.
  const ilePilnych = f.stan === 'aktywna' || f.stan === 'pilne' ? lista.filter(spPilna).length : null;
  // Kolor liczby = lista: czerwona, gdy choć jedna szansa jest po terminie; same terminy w 7 dni — bursztyn (jak „Termin 15.12”,
  // klasa .uwaga dokładana niżej, po narysowaniu pigułek).
  const pilneTylkoUwaga = ilePilnych ? !lista.some(s => spPilna(s) && spPoziomSzansy(s) === 'pilne') : false;
  const rysujListe = () => {
    const fraza = f.szukaj.toLowerCase();
    const w = lista.filter(s => (f.stan === 'pilne' ? spPilna(s) : s.stan === f.stan || !s.stan))
      .filter(s => !f.lejek || String(s.lejek) === String(f.lejek))
      .filter(s => !f.osoba || String(s.opiekun) === String(f.osoba))
      .filter(s => !fraza || `${s.nazwa} ${s.klient_nazwa || ''}`.toLowerCase().includes(fraza));
    const suma = w.reduce((a, s) => a + (Number(s.wartosc) || 0), 0);
    const ile = spIle(w.length, 'szansa', 'szanse', 'szans');
    if (f.stan === 'pilne') {
      return `<p class="male slaby">Szanse z terminem w ciągu 7 dni lub po terminie · ${escHtml(ile)} · razem ${escHtml(spZl(suma))} netto</p>
        ${w.length ? `<div class="sp-lista">${w.map(spWierszPilnej).join('')}</div>` : spPusto('Żadna aktywna szansa nie ma terminu w najbliższym tygodniu.')}`;
    }
    const naglowek = f.stan === 'aktywna' ? `<p class="sp-suma-lejka">Suma netto w lejku: <b>${escHtml(spZl(suma))}</b> · ${escHtml(ile)}</p>`
      : `<p class="male slaby">${escHtml(ile)} · razem ${escHtml(spZl(suma))} netto</p>`;
    if (!w.length) return naglowek + spPusto('Brak szans w tym widoku.');
    if (f.stan !== 'aktywna') return `${naglowek}<div class="sp-lista">${w.map(s => spWierszSzansy(s, { meta: true })).join('')}</div>`;
    // Aktywne (CRM: kolumny etapów): grupy etap po etapie z liczbą i sumą; na komputerze obok siebie jak kolumny.
    return `${naglowek}<div class="sp-etapy-kolumny">${spGrupyEtapow(w, ust, !!f.lejek).map(g => `<section class="sp-etap-grupa">
      <h3 class="sp-etap-naglowek"><span>${escHtml(g.nazwa)}</span><span class="slaby male">${escHtml(String(g.lista.length))} · ${escHtml(spZl(g.suma))}</span></h3>
      ${g.lista.length ? `<div class="sp-lista">${spNajpierwPilne(g.lista, spPoziomSzansy).map(s => spWierszSzansy(s, { meta: true, bezEtapu: true })).join('')}</div>` : spPusto('Pusto.')}
    </section>`).join('')}</div>`;
  };
  pole.innerHTML = `
    <div class="pasek-narzedzi sp-pasek">
      <div class="sp-przewijane">${spChipy([['aktywna', 'Aktywne'], ['pilne', 'Pilne', spLiczbaPigulki(ilePilnych, 'Pilne szanse: termin w ciągu 7 dni lub po terminie')],
        ['wygrana', 'Wygrane'], ['przegrana', 'Przegrane']],
        f.stan, 'data-sp-stan', 'Szanse')}</div>
      ${spMozeZmieniac() ? '<button type="button" class="glowny" id="sp-nowa-szansa">+ Nowa szansa</button>' : ''}
    </div>
    <div class="filtry-listy" role="group" aria-label="Filtry szans"><div class="filtry-pasek">
      <label${f.lejek ? ' class="filtr-aktywny"' : ''}>Lejek<select data-sp-f="lejek">${spOpcje(ust.lejki.map(l => [l.id, l.nazwa]), f.lejek, 'Wszystkie')}</select></label>
      ${zespol ? `<label${f.osoba ? ' class="filtr-aktywny"' : ''}>Osoba<select data-sp-f="osoba">${spOpcjeOsob(f.osoba, 'Wszyscy')}</select></label>` : ''}
      <label>Szukaj<input type="search" data-sp-f="szukaj" value="${escHtml(f.szukaj)}" placeholder="nazwa, klient" autocomplete="off"></label>
    </div></div>
    <div id="sp-szanse-lista">${rysujListe()}</div>`;
  const liczbaPilnych = pole.querySelector('[data-sp-stan="pilne"] .liczba-alarm');
  if (liczbaPilnych && pilneTylkoUwaga) {
    liczbaPilnych.classList.add('uwaga');
    liczbaPilnych.title = 'Pilne szanse: termin w ciągu 7 dni (żadna nie jest po terminie)';
  }
  const odswiezListe = () => { pole.querySelector('#sp-szanse-lista').innerHTML = rysujListe(); spPodepnijListy(pole); };
  pole.querySelectorAll('[data-sp-stan]').forEach(b => b.onclick = () => { f.stan = b.dataset.spStan; pokazEkran(stan.ekran, Object.assign({}, p, { filtr: f })); });
  pole.querySelectorAll('[data-sp-f]').forEach(el => {
    const zmiana = () => { f[el.dataset.spF] = el.value; if (el.dataset.spF === 'szukaj') odswiezListe(); else pokazEkran(stan.ekran, Object.assign({}, p, { filtr: f })); };
    if (el.tagName === 'INPUT') el.oninput = zmiana; else el.onchange = zmiana;
  });
  const nowa = pole.querySelector('#sp-nowa-szansa');
  if (nowa) nowa.onclick = () => oknoNowejSzansy(null);
  spPodepnijListy(pole);
}

/* Szanse aktywne w grupach etapów (kolejność lejków i etapów z ustawień). Jeden lejek w filtrze — wszystkie jego etapy, także
   puste (kształt jak kolumny CRM); bez filtra — tylko etapy z szansami, z nazwą lejka. */
function spGrupyEtapow(lista, ust, jedenLejek) {
  const grupy = [];
  const wg = new Map();
  (ust.lejki || []).forEach(l => (l.etapy || []).forEach(e => {
    const g = { id: String(e.id), nazwa: jedenLejek ? e.nazwa : `${l.nazwa} · ${e.nazwa}`, lejek: String(l.id), lista: [], suma: 0 };
    wg.set(g.id, g);
    grupy.push(g);
  }));
  lista.forEach(s => {
    let g = wg.get(String(s.etap));
    if (!g) { g = { id: String(s.etap), nazwa: spNazwaEtapu(s) || 'Bez etapu', lejek: String(s.lejek), lista: [], suma: 0 }; wg.set(g.id, g); grupy.push(g); }
    g.lista.push(s);
    g.suma += Number(s.wartosc) || 0;
  });
  const lejki = new Set(lista.map(s => String(s.lejek)));
  return grupy.filter(g => g.lista.length || (jedenLejek && lejki.has(g.lejek)));
}

async function oknoNowejSzansy(klient) {
  await spKlienci();
  const ust = await spUst();
  const lejek = ust.lejki[0] || { id: '', etapy: [] };
  okno({
    tytul: 'Nowa szansa',
    tresc: `${spPoleKlienta('ns-klient', klient)}
      <label>Nazwa szansy<input id="ns-nazwa" placeholder="np. Zabudowa kuchni — 12 frontów"></label>
      <div class="dwie">
        <label>Lejek<select id="ns-lejek">${spOpcje(ust.lejki.map(l => [l.id, l.nazwa]), lejek.id)}</select></label>
        <label>Termin<input type="date" id="ns-termin"></label>
      </div>
      <div class="dwie">
        <label>Wartość netto (zł)<input id="ns-wartosc" inputmode="decimal"></label>
        <label>Marża (%)<input id="ns-marza" inputmode="decimal" value="25"></label>
      </div>
      ${spWidziZespol() ? `<label>Opiekun<select id="ns-opiekun">${spOpcjeOsob(spJa(), '— ja —')}</select></label>` : ''}`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Zapisz', klasa: 'glowny', klik: async z => {
        const k = spKlientZPola('ns-klient');
        if (!k) return komunikat('Wybierz klienta z listy', 'blad');
        const nazwa = val('ns-nazwa');
        if (!nazwa) return komunikat('Podaj nazwę szansy', 'blad');
        const dane = { klient: k.id, nazwa, lejek: val('ns-lejek'), termin: val('ns-termin') || null,
                       wartosc: spLiczba(val('ns-wartosc')), marza: spLiczba(val('ns-marza')) ?? 25 };
        const op = document.getElementById('ns-opiekun');
        if (op && op.value) dane.opiekun = Number(op.value);
        const w = await sprobuj(() => SP.post('/szanse', dane), 'Szansa dodana');
        if (!w) return;
        z();
        if (w.id) oknoSzansy(w.id); else spOdswiez();
      } },
    ],
  });
}
function spLiczba(t) {
  const s = String(t == null ? '' : t).replace(/\s/g, '').replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/* Karta szansy: pasek etapów lejka, lista kontrolna etapu (Wymagane / Opcjonalne), wartość, marża, termin, opiekun, dni w etapie,
   następny krok, historia; Wygrana / Przegrana z powodem. */
/* Okno szansy (hierarchia 15.12): ten sam stan co plakietka wiersza listy — po terminie, termin w 7 dni, bez kroku. */
function spPlakietkaSzansy(s) {
  const poziom = spPoziomSzansy(s);
  if (!poziom) return '';
  const napis = spPoTerminie(s.termin) ? 'Po terminie · ' + spDzienMiesiac(s.termin)
    : spPilna(Object.assign({}, s, { stan: 'aktywna' })) ? 'Termin ' + spDzienMiesiac(s.termin) : 'Bez kroku';
  return ` <span class="plakietka ${poziom === 'pilne' ? 'p-nieudane' : 'p-uwaga'}">${escHtml(napis)}</span>`;
}
/* Pozycja listy kontrolnej: „Wymagane” nieodhaczone = plakietka alarmowa (p-nieudane), odhaczone i „Opcjonalne” — szara. */
function spTekstBrakuWymaganych(n) { return n ? 'Najpierw odhacz wymagane: ' + n : ''; }
function spKlasaPozycji(wymagane, zrobione) { return wymagane && !zrobione ? 'p-nieudane' : 'p-oczekuje'; }

async function oknoSzansy(id) {
  let d;
  try { d = await SP.get('/szanse/' + id); } catch (e) { return komunikat(spOpisBledu(e), 'blad'); }
  const s = d.szansa || d;
  const ust = await spUst();
  await spOsoby();
  const etapy = spLista(d, 'etapy').length ? spLista(d, 'etapy') : spEtapy(s.lejek);
  const iBiez = etapy.findIndex(e => String(e.id) === String(s.etap));
  const aktywna = s.stan === 'aktywna' || !s.stan;
  // 16.12: cudzą szansę (widać je wszystkim) handlowiec tylko ogląda.
  const zmienia = spMozeZmieniac() && aktywna && (spSzef() || spMojRekord(s.opiekun, s.klient_opiekun));
  const etap = etapy[iBiez] || null;
  const lista = spLista(d, 'lista').length ? spLista(d, 'lista') : (etap ? spLista(etap, 'lista') : []);
  const historia = spLista(d, 'historia');
  const dni = s.dni_w_etapie != null ? s.dni_w_etapie : spDniOd(s.etap_od);
  // 15.12 (CRM): „Kolejny etap” jednym przyciskiem, lista „x/y”, prognoza marży, kto i kiedy dodał/zmienił, „Historia szansy”.
  const nastepny = zmienia && iBiez >= 0 && iBiez < etapy.length - 1 ? etapy[iBiez + 1] : null;
  const zrobionePoz = lista.filter(x => x.zrobiono_o).length;
  // 15.12 (testy Sprzedaży): „Kolejny etap” od razu mówi, czego brakuje — wyłączony, z podpisem „Najpierw odhacz wymagane: N”;
  // 409 z serwera (brakuje) zostaje jako zabezpieczenie (np. przy kliknięciu etapu na pasku albo starszej kopii okna).
  const brakWymaganych = lista.filter(x => x.wymagane && !x.zrobiono_o).length;
  const marzaProc = s.marza != null ? Number(s.marza) : 25;
  const prognoza = s.marza_pln != null ? s.marza_pln : (Number(s.wartosc) || 0) * (marzaProc || 0) / 100;
  okno({
    tytul: s.nazwa || 'Szansa',
    szerokie: true,
    tresc: `
      <p class="slaby">${escHtml([spPole(s, 'klient_nazwa'), s.lejek_nazwa || (spLejek(s.lejek) ? spLejek(s.lejek).nazwa : ''), aktywna && dni != null ? `${dni} dni w etapie` : ''].filter(Boolean).join(' · '))}
        ${s.stan === 'wygrana' ? ` <span class="plakietka p-dostarczone">Wygrana${s.zamknieto_o ? ' ' + escHtml(dzienNaEkranie(String(s.zamknieto_o))) : ''}</span>` : s.stan === 'przegrana'
          ? ` <span class="plakietka p-nieudane">Przegrana${s.zamknieto_o ? ' ' + escHtml(dzienNaEkranie(String(s.zamknieto_o))) : ''}</span> ${
            escHtml([s.powod_utraty, s.powod_opis].filter(Boolean).join(' — '))}` : spPlakietkaSzansy(s)}</p>
      <div class="sp-etapy" role="group" aria-label="Etapy lejka">${etapy.map((e, i) => `<button type="button" class="sp-etap${
        i < iBiez ? ' zrobiony' : ''}${i === iBiez ? ' biezacy' : ''}" data-sp-etap="${escHtml(e.id)}" ${zmienia && i !== iBiez ? '' : 'disabled'}
        aria-current="${i === iBiez ? 'step' : 'false'}">${i < iBiez ? ikonka('haczyk') : ''}${escHtml(e.nazwa)}</button>`).join('')}</div>
      ${nastepny ? `<div class="sp-kolejny-etap"><div class="przyciski"><button type="button" class="maly" id="sz-kolejny" data-sp-cel="${escHtml(nastepny.id)}">${
        ikonka('strzalka-prawo')}Kolejny etap: ${escHtml(nastepny.nazwa)}</button></div>
        <p class="male slaby" id="sz-kolejny-brak">${escHtml(spTekstBrakuWymaganych(brakWymaganych))}</p></div>` : ''}
      ${lista.length ? `<h3>Lista kontrolna etapu: ${escHtml(etap ? etap.nazwa : '')}${spLicznikNaglowka(`${zrobionePoz}/${lista.length}`)}</h3>
        <div class="sp-lista-kontrolna">${lista.map((x, i) => `<label class="plaska">
        <input type="checkbox" data-sp-poz="${escHtml(x.id != null ? x.id : i)}" ${x.zrobiono_o ? 'checked' : ''} ${zmienia ? '' : 'disabled'}>
        ${escHtml(x.tresc)} <span class="plakietka ${spKlasaPozycji(x.wymagane, x.zrobiono_o)}"${x.wymagane ? ' data-sp-wymagane' : ''}>${x.wymagane ? 'Wymagane' : 'Opcjonalne'}</span></label>`).join('')}</div>` : ''}
      <div class="dwie">
        <label>Wartość netto (zł)<input id="sz-wartosc" inputmode="decimal" value="${escHtml(s.wartosc != null ? s.wartosc : '')}" ${zmienia ? '' : 'disabled'}></label>
        <label>Marża (%)<input id="sz-marza" inputmode="decimal" value="${escHtml(s.marza != null ? s.marza : 25)}" ${zmienia ? '' : 'disabled'}></label>
      </div>
      <div class="dwie">
        <label>Termin<input type="date" id="sz-termin" value="${escHtml(s.termin || '')}" ${zmienia ? '' : 'disabled'}></label>
        <label>Opiekun<select id="sz-opiekun" ${zmienia && spSzef() ? '' : 'disabled'}>${spOpcjeOsob(s.opiekun, '—')}</select></label>
      </div>
      <div class="dwie">
        <label>Następny krok<input id="sz-krok" value="${escHtml(s.nastepny_krok || '')}" placeholder="np. telefon z wyceną" ${zmienia ? '' : 'disabled'}></label>
        <label>Kiedy<input type="date" id="sz-krok-dzien" value="${escHtml(s.nastepny_termin || '')}" ${zmienia ? '' : 'disabled'}></label>
      </div>
      <dl class="sp-fakty">
        <div><dt>Prognoza marży (${escHtml(spProc(marzaProc))})</dt><dd>${escHtml(spZl(prognoza))}</dd></div>
        ${aktywna ? `<div><dt>Dni w etapie</dt><dd>${escHtml(dni != null ? String(dni) : '—')}</dd></div>` : ''}
        <div><dt>Utworzono</dt><dd>${escHtml(spKtoKiedy(s.utworzono, s.utworzyl_imie) || '—')}</dd></div>
        ${s.zmieniono && String(s.zmieniono).slice(0, 16) !== String(s.utworzono || '').slice(0, 16)
          ? `<div><dt>Zmieniono</dt><dd>${escHtml(spKtoKiedy(s.zmieniono, s.zmienil_imie))}</dd></div>` : ''}
      </dl>
      ${zmienia ? `<div class="przyciski"><button type="button" class="maly zielony" id="sz-wygrana">${ikonka('haczyk')}Wygrana</button>
        <button type="button" class="maly niszczacy" id="sz-przegrana">${ikonka('zamknij')}Przegrana</button></div>` : ''}
      <h3 class="sp-sekcja">${ikonka('notatka')}Historia szansy</h3>
      ${spPrzyciskiKontaktu(zmienia)}
      <div class="sp-historia">${historia.length ? historia.map(spWpisHistorii).join('') : spPusto('Bez wpisów.')}</div>`,
    przyciski: zmienia ? [
      { napis: 'Zamknij', klik: z => z() },
      { napis: 'Zapisz', klasa: 'glowny', klik: async z => {
        const dane = { wartosc: spLiczba(val('sz-wartosc')), marza: spLiczba(val('sz-marza')), termin: val('sz-termin') || null,
                       nastepny_krok: val('sz-krok'), nastepny_termin: val('sz-krok-dzien') || null };
        const op = document.getElementById('sz-opiekun');
        if (op && !op.disabled && op.value) dane.opiekun = Number(op.value);
        const w = await sprobuj(() => SP.put('/szanse/' + s.id, dane), 'Zapisano');
        if (w) { z(); spOdswiez(); }
      } },
    ] : [{ napis: 'Zamknij', klik: z => z() }],
    poOtwarciu: pole => {
      pole.querySelectorAll('[data-sp-etap], #sz-kolejny').forEach(b => b.onclick = async () => {
        const cel = b.dataset.spEtap || b.dataset.spCel;
        try {
          await SP.post(`/szanse/${s.id}/etap`, { etap: Number(cel) || cel });
        } catch (e) {
          // 409: dalszy etap wymaga odhaczonych pozycji „Wymagane” bieżącego etapu (§6.5).
          const brak = e && e.dane && Array.isArray(e.dane.brakuje) ? e.dane.brakuje : [];
          return komunikat(brak.length ? 'Najpierw odhacz: ' + brak.join(', ') : spOpisBledu(e), 'blad');
        }
        komunikat('Etap zmieniony', 'ok');
        zamknijOkno(); oknoSzansy(s.id);
      });
      // „Kolejny etap” idzie za listą: wyłączony, dopóki są nieodhaczone „Wymagane” (podpis pod nim mówi ile). Pusty podpis
      // nie zajmuje miejsca (#sz-kolejny-brak:empty).
      const kolejnyEtapZaLista = () => {
        const kol = pole.querySelector('#sz-kolejny'), brakP = pole.querySelector('#sz-kolejny-brak');
        if (!kol || !brakP) return;
        const brak = [...pole.querySelectorAll('[data-sp-poz]')].filter(x => !x.checked && x.parentElement
          && x.parentElement.querySelector('[data-sp-wymagane]')).length;
        kol.disabled = brak > 0;
        if (brak) kol.setAttribute('aria-describedby', 'sz-kolejny-brak'); else kol.removeAttribute('aria-describedby');
        brakP.textContent = spTekstBrakuWymaganych(brak);
      };
      kolejnyEtapZaLista();
      pole.querySelectorAll('[data-sp-poz]').forEach(c => c.onchange = async () => {
        const w = await sprobuj(() => SP.post(`/szanse/${s.id}/lista`, { pozycja: Number(c.dataset.spPoz), zrobione: c.checked }));
        if (!w) c.checked = !c.checked;
        // „Wymagane” jest alarmem, dopóki pozycja nie jest odhaczona (hierarchia 15.12).
        const pl = c.parentElement && c.parentElement.querySelector('[data-sp-wymagane]');
        if (pl) pl.className = 'plakietka ' + spKlasaPozycji(true, c.checked);
        kolejnyEtapZaLista();
      });
      const wyg = pole.querySelector('#sz-wygrana');
      if (wyg) wyg.onclick = async () => {
        if (!await potwierdz('Wygrana?', 'Gratulacje! Szansa zostanie oznaczona jako wygrana i przejdzie do „Wygrane”; Szef Sprzedaży dostanie powiadomienie.',
          { tak: 'Wygrana', nie: 'Anuluj' })) return;
        const w = await sprobuj(() => SP.post(`/szanse/${s.id}/wygrana`), 'Wygrana');
        if (w) { zamknijOkno(); spOdswiez(); }
      };
      const prz = pole.querySelector('#sz-przegrana');
      if (prz) prz.onclick = () => oknoPrzegranej(s, ust);
      spPodepnijKontakt(pole, { klient: s.klient, szansa: s.id, poZapisie: () => { zamknijOkno(); oknoSzansy(s.id); } });
    },
  });
}

/* Przegrana (CRM): powód z listy Szefa, na końcu zawsze „Inny powód” — wtedy opis jest wymagany (serwer pilnuje tego samego).
   Powód i opis idą osobno: Statystyki grupują po samym powodzie. „Inne” ze starej listy startowej = „Inny powód”. */
const SP_INNY_POWOD = 'Inny powód';
function oknoPrzegranej(s, ust) {
  const powody = (ust.powody_utraty || SP_DOMYSLNE.powody_utraty).map(x => (typeof x === 'string' ? x : x.nazwa))
    .filter(x => x && x !== 'Inne' && x !== SP_INNY_POWOD).concat([SP_INNY_POWOD]);
  okno({
    tytul: 'Przegrana — powód utraty',
    tresc: `<label>Powód utraty<select id="pr-powod">${spOpcje(powody.map(x => [x, x]), '', '— wybierz —')}</select></label>
      <label id="pr-opis-pole">Opis (opcjonalnie)<textarea id="pr-opis" placeholder="co zdecydowało"></textarea></label>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => { z(); oknoSzansy(s.id); } },
      { napis: 'Przegrana', klasa: 'niszczacy', klik: async z => {
        const powod = val('pr-powod');
        if (!powod) return komunikat('Wybierz powód utraty', 'blad');
        const opis = val('pr-opis');
        if (powod === SP_INNY_POWOD && !opis) return komunikat('Opisz powód', 'blad');
        const w = await sprobuj(() => SP.post(`/szanse/${s.id}/przegrana`, { powod, opis }), 'Zapisano jako przegraną');
        if (w) { z(); spOdswiez(); }
      } },
    ],
    poOtwarciu: pole => {
      const wybor = pole.querySelector('#pr-powod');
      const etykieta = pole.querySelector('#pr-opis-pole');
      wybor.onchange = () => { etykieta.firstChild.textContent = wybor.value === SP_INNY_POWOD ? 'Opisz powód' : 'Opis (opcjonalnie)'; };
    },
  });
}

/* ================================================================== HISTORIA KONTAKTÓW */

function spWpisHistorii(h) {
  return `<div class="sp-wpis">
    <span class="sp-ikona" aria-hidden="true">${ikonka(spIkonaTypu(h.typ, SP_TYPY_KONTAKTU))}</span>
    <div><div class="male slaby">${escHtml([spNazwaTypu(h.typ, SP_TYPY_KONTAKTU), dataZGodzina(h.czas), spPole(h, 'kto_imie')].filter(Boolean).join(' · '))}</div>
      <div>${escHtml(h.tresc || '')}</div>
      ${h.nastepny_krok ? `<div class="male">${ikonka('strzalka-prawo')}Następny krok: ${escHtml(h.nastepny_krok)}${h.nastepny_termin ? ' — ' + escHtml(spData(h.nastepny_termin)) : ''}</div>` : ''}</div>
  </div>`;
}

/* Formularz kontaktu w karcie (klient, szansa): typ, treść (z dyktowaniem), następny krok z datą. */
let spNrKontaktu = 0;
function spPrzyciskiKontaktu(mozna) {
  if (!mozna) return '';
  const n = ++spNrKontaktu;
  // W19: „+ Dodaj kontakt” to zwykły mały przycisk jak „+ Nowa szansa” (nie pomarańczowy odnośnik); formularz pod nim.
  return `<button type="button" class="maly" data-sp-kontakt-otworz="${n}" aria-expanded="false" aria-controls="hk-${n}">+ Dodaj kontakt</button>
    <div class="sp-nowy-kontakt" id="hk-${n}" data-sp-kontakt-nr="${n}" hidden>
    <div class="dwie"><label>Rodzaj<select id="hk-typ-${n}">${spOpcje(SP_TYPY_KONTAKTU.filter(t => t[0] !== 'zmiana').map(t => [t[0], t[1]]), 'telefon')}</select></label></div>
    <label>Notatka<textarea id="hk-tresc-${n}" placeholder="co ustaliliście"></textarea></label>
    ${spPrzyciskDyktowania('hk-tresc-' + n)}
    <div class="dwie"><label>Następny krok<input id="hk-krok-${n}" placeholder="np. zadzwonić z wyceną"></label>
      <label>Kiedy<input type="date" id="hk-dzien-${n}"></label></div>
    <button type="button" class="glowny" data-hk-zapisz="${n}">Zapisz kontakt</button></div>`;
}
function spPodepnijKontakt(pole, o) {
  spPodepnijDyktowanie(pole);
  pole.querySelectorAll('[data-sp-kontakt-otworz]').forEach(b => b.onclick = () => {
    const f = pole.querySelector('#hk-' + b.dataset.spKontaktOtworz);
    if (!f) return;
    f.hidden = !f.hidden;
    b.setAttribute('aria-expanded', String(!f.hidden));
    if (!f.hidden) { const t = f.querySelector('textarea'); if (t) t.focus(); }
  });
  pole.querySelectorAll('[data-hk-zapisz]').forEach(b => b.onclick = async () => {
    const n = b.dataset.hkZapisz;
    const dane = { typ: val('hk-typ-' + n), tresc: val('hk-tresc-' + n), nastepny_krok: val('hk-krok-' + n),
                   nastepny_termin: val('hk-dzien-' + n) || null };
    if (o.szansa) dane.szansa = o.szansa;
    if (!dane.tresc) return komunikat('Wpisz albo podyktuj notatkę', 'blad');
    spZatrzymajDyktowanie();
    const w = await spZapisTerenowy('POST', `/klienci/${o.klient}/historia`, dane, 'Kontakt zapisany', 'Kontakt z klientem');
    if (w && o.poZapisie) o.poZapisie();
  });
}

/* „Zarejestruj kontakt” (Mój dzień, Dziś; notatkę można podyktować): klient z listy, rodzaj, notatka, następny krok. */
async function oknoKontaktu(klient, opcje) {
  await spKlienci();
  okno({
    tytul: 'Zarejestruj kontakt',
    tresc: `${spPoleKlienta('kt-klient', klient)}
      <label>Rodzaj<select id="kt-typ">${spOpcje(SP_TYPY_KONTAKTU.filter(t => t[0] !== 'zmiana').map(t => [t[0], t[1]]), 'telefon')}</select></label>
      <label>Notatka<textarea id="kt-tresc" placeholder="co ustaliliście"></textarea></label>
      ${spPrzyciskDyktowania('kt-tresc')}
      ${spMoznaDyktowac() ? '' : '<p class="male slaby">Ta przeglądarka nie dyktuje — użyj mikrofonu na klawiaturze telefonu.</p>'}
      <div class="dwie"><label>Następny krok<input id="kt-krok"></label><label>Kiedy<input type="date" id="kt-dzien"></label></div>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => { spZatrzymajDyktowanie(); z(); } },
      { napis: 'Zapisz', klasa: 'glowny', klik: async z => {
        const k = spKlientZPola('kt-klient');
        if (!k) return komunikat('Wybierz klienta z listy', 'blad');
        const dane = { typ: val('kt-typ'), tresc: val('kt-tresc'), nastepny_krok: val('kt-krok'), nastepny_termin: val('kt-dzien') || null };
        if (!dane.tresc) return komunikat('Wpisz albo podyktuj notatkę', 'blad');
        spZatrzymajDyktowanie();
        const w = await spZapisTerenowy('POST', `/klienci/${k.id}/historia`, dane, 'Kontakt zapisany', 'Kontakt: ' + k.nazwa);
        if (w) { z(); spOdswiez(); }
      } },
    ],
    poOtwarciu: pole => spPodepnijDyktowanie(pole, !!(opcje && opcje.dyktuj)),
  });
}

/* ================================================================== ZADANIA */

const SP_WIDOKI_ZADAN = [['tydzien', 'Tydzień'], ['dzis', 'Dziś'], ['jutro', 'Jutro'], ['zalegle', 'Zaległe'],
                         ['do_zaplanowania', 'Do zaplanowania'], ['bez_oferty', 'Bez oferty'], ['dosprzedaz', 'Dosprzedaż'], ['wszystkie', 'Wszystkie']];
/* 28.12: telefon Dosprzedaży widać od poniedziałku, choć termin ma na ostatni dzień przed trasą (ten sam warunek co serwer). */
function spDosprzedazCzeka(z, dzis) { return !!z.dosprzedaz && !!z.dzien && z.dzien > dzis && z.dzien < String(z.dosprzedaz_data || ''); }

function spFiltrWidoku(z, widok) {
  const dzis = dzisiaj();
  const otwarte = z.stan !== 'zrobione' && z.stan !== 'anulowane';
  if (widok === 'dzis') return otwarte && (z.dzien === dzis || spDosprzedazCzeka(z, dzis));
  if (widok === 'dosprzedaz') return !!z.dosprzedaz && z.stan !== 'anulowane';
  if (widok === 'jutro') return otwarte && z.dzien === spPrzesun(dzis, 1);
  if (widok === 'zalegle') return otwarte && !!z.dzien && z.dzien < dzis;
  if (widok === 'tydzien') { const pn = spPoniedzialek(dzis); return !!z.dzien && z.dzien >= pn && z.dzien <= spPrzesun(pn, 6); }
  if (widok === 'do_zaplanowania') return otwarte && !z.dzien;
  if (widok === 'bez_oferty') return !!z.bez_oferty || (z.typ === 'wyjazd' && z.stan === 'zrobione' && z.kpi_oferta === 0);
  return true;
}

/* Zadania (CRM): widoki z licznikami (Zaległe (N), Do zaplanowania (N), Bez oferty (N)), „Masz N zaległe zadania”; widok Tydzień:
   pasek tygodnia pn–nd z liczbą zadań na dzień i strzałkami, pod nim lista wybranego dnia „Poniedziałek, 14 grudnia 1/4”. */
async function rysujZadania(pole, p) {
  const zespol = spWidziWszystkich();
  // 16.12: handlowiec i przedstawiciel zaczynają od swoich zadań, w filtrze „Osoba” wybiorą kogoś albo „Wszyscy”.
  const f = Object.assign({ widok: 'dzis', typ: '', osoba: spWidziZespol() ? '' : String(spJa()), tydzien: '', dzienTyg: '' }, stan._spFiltrZadan || {}, p.filtr || {});
  if (!f.tydzien) f.tydzien = spPoniedzialek(dzisiaj());
  stan._spFiltrZadan = f;
  const q = new URLSearchParams({ widok: f.widok });
  const ql = new URLSearchParams({ od: f.tydzien });
  if (f.osoba && zespol) { q.set('odpowiedzialny', f.osoba); ql.set('odpowiedzialny', f.osoba); }
  if (f.typ) { q.set('typ', f.typ); ql.set('typ', f.typ); }
  if (f.widok === 'tydzien') q.set('od', f.tydzien);
  let lista, licz = null;
  try {
    [lista, licz] = await Promise.all([SP.get('/zadania?' + q).then(d => spLista(d, 'zadania')), SP.get('/zadania/liczniki?' + ql).catch(() => null)]);
  } catch (e) { return spPokazBlad(pole, e); }
  spZapamietaj(lista, []);
  // Widok filtruje serwer (§6.6); tutaj tylko na wypadek starszej odpowiedzi bez filtra (tydzień — ten z paska, nie bieżący).
  const w = lista.filter(z => f.widok === 'bez_oferty' || f.widok === 'tydzien' || spFiltrWidoku(z, f.widok)).filter(z => !f.typ || z.typ === f.typ)
    .filter(z => !f.osoba || String(z.odpowiedzialny) === String(f.osoba))
    .sort((a, b) => String(a.dzien || '9999').localeCompare(String(b.dzien || '9999')) || String(a.godzina || '').localeCompare(String(b.godzina || '')));
  const ile = k => (licz && licz[k] != null ? ` (${licz[k]})` : '');
  // Hierarchia 15.12: „Zaległe” z czerwoną liczbą (zero — zwykłe „(0)”), pozostałe liczniki zwykłym „(N)”.
  // 28.12: „Dosprzedaż” jest na pasku tylko u osoby (albo przy filtrze), która ma takie telefony.
  const widoki = SP_WIDOKI_ZADAN.filter(([k]) => k !== 'dosprzedaz' || f.widok === k || (licz && licz.dosprzedaz_razem > 0)).map(([k, n]) => (k === 'zalegle' ? [k, n, spLiczbaPigulki(licz ? licz.zalegle : null, 'Zadania po terminie')]
    : [k, 'do_zaplanowania bez_oferty dosprzedaz'.split(' ').includes(k) ? n + ile(k) : n]));
  const zal = licz ? Number(licz.zalegle) || 0 : 0;
  const ktoZalegle = zespol && !f.osoba ? `W zespole ${zal} ${odmiana(zal, 'zaległe zadanie', 'zaległe zadania', 'zaległych zadań')}`
    : `Masz ${zal} ${odmiana(zal, 'zaległe zadanie', 'zaległe zadania', 'zaległych zadań')}`;
  let tresc;
  if (f.widok === 'tydzien') {
    const dni = licz && licz.tydzien && Array.isArray(licz.tydzien.dni) ? licz.tydzien.dni
      : [0, 1, 2, 3, 4, 5, 6].map(i => { const d = spPrzesun(f.tydzien, i); const zd = w.filter(z => z.dzien === d); return { dzien: d, wszystkie: zd.length, zrobione: zd.filter(z => z.stan === 'zrobione').length }; });
    const koniec = spPrzesun(f.tydzien, 6);
    let wybrany = f.dzienTyg && f.dzienTyg >= f.tydzien && f.dzienTyg <= koniec ? f.dzienTyg
      : (dzisiaj() >= f.tydzien && dzisiaj() <= koniec ? dzisiaj() : f.tydzien);
    const dnia = w.filter(z => z.dzien === wybrany);
    const zrobDnia = dnia.filter(z => z.stan === 'zrobione').length;
    tresc = `<section class="karta sp-tydzien-karta">
        <div class="tydzien-nawigacja">${nawigacjaOkresu({ wstecz: 'sp-z-wstecz', srodek: 'sp-z-ten', dalej: 'sp-z-dalej' }, 'tydzień', 'Ten tydzień',
          f.tydzien === spPoniedzialek(dzisiaj()))}<span class="tydzien-zakres">${escHtml(spZakresTygodnia(f.tydzien))}</span></div>
        <div class="sp-dni-tygodnia" role="group" aria-label="Dni tygodnia">${dni.map(d => `<button type="button" class="sp-dzien-tyg${
          d.dzien === wybrany ? ' wybrany' : ''}${d.dzien === dzisiaj() ? ' dzisiaj' : ''}" data-sp-dzien-z="${escHtml(d.dzien)}" aria-pressed="${d.dzien === wybrany}">
          <span class="sp-dzien-nazwa">${escHtml(SP_DNI_KROTKO[new Date(d.dzien + 'T12:00:00').getDay()].replace('.', ''))}</span>
          <span class="sp-dzien-nr">${escHtml(String(Number(d.dzien.slice(8, 10))))}</span>
          <span class="sp-dzien-ile${d.wszystkie ? '' : ' zero'}">${escHtml(String(d.wszystkie || 0))}</span></button>`).join('')}</div>
      </section>
      <section class="karta"><h2>${escHtml(spDzienSlowami(wybrany))}${spLicznikNaglowka(`${zrobDnia}/${dnia.length}`, 'zrobione / wszystkie')}</h2>
        ${dnia.length ? `<div class="sp-lista">${dnia.map(z => spWierszZadania(z, { meta: true })).join('')}</div>` : spPusto('Na ten dzień nie ma zadań.')}</section>`;
  } else if (f.widok === 'dosprzedaz') {
    tresc = spListaDosprzedazy(w);
  } else {
    tresc = `${f.widok === 'do_zaplanowania' ? '<p class="male slaby">Telefony i wyjazdy bez daty — przydzielone z Macierzy. Otwórz i wpisz dzień.</p>' : ''}
      ${w.length ? `<div class="sp-lista">${spNajpierwPilne(w, spPoziomZadania).map(z => spWierszZadania(z, { meta: true })).join('')}</div>` : spPusto('Brak zadań w tym widoku.')}`;
  }
  pole.innerHTML = `
    <div class="pasek-narzedzi sp-pasek">
      <div class="sp-przewijane">${spChipy(widoki, f.widok, 'data-sp-widok-z', 'Widok zadań')}</div>
      ${spMozeZmieniac() ? '<button type="button" class="glowny" id="sp-nowe-zadanie">+ Nowe zadanie</button>' : ''}
    </div>
    <div class="filtry-listy" role="group" aria-label="Filtry zadań"><div class="filtry-pasek">
      <label${f.typ ? ' class="filtr-aktywny"' : ''}>Rodzaj<select data-sp-fz="typ">${spOpcje(SP_TYPY_ZADAN.map(t => [t[0], t[1]]), f.typ, 'Wszystkie')}</select></label>
      ${zespol ? `<label${f.osoba ? ' class="filtr-aktywny"' : ''}>Osoba<select data-sp-fz="osoba">${spOpcjeOsob(f.osoba, 'Wszyscy')}</select></label>` : ''}
    </div></div>
    ${zal && f.widok !== 'zalegle' ? `<div class="wstega blad sp-wstega-akcja"><span>${escHtml(ktoZalegle)}</span>
      <button type="button" class="maly" id="sp-pokaz-zalegle">Pokaż</button></div>` : ''}
    ${tresc}`;
  const ustaw = zm => pokazEkran(stan.ekran, Object.assign({}, p, { filtr: Object.assign(f, zm) }));
  pole.querySelectorAll('[data-sp-widok-z]').forEach(b => b.onclick = () => ustaw({ widok: b.dataset.spWidokZ }));
  pole.querySelectorAll('[data-sp-fz]').forEach(el => el.onchange = () => ustaw({ [el.dataset.spFz]: el.value }));
  pole.querySelectorAll('[data-sp-dzien-z]').forEach(b => b.onclick = () => ustaw({ dzienTyg: b.dataset.spDzienZ }));
  const el = id => pole.querySelector(id);
  if (el('#sp-z-wstecz')) {
    el('#sp-z-wstecz').onclick = () => ustaw({ tydzien: spPrzesun(f.tydzien, -7), dzienTyg: '' });
    el('#sp-z-dalej').onclick = () => ustaw({ tydzien: spPrzesun(f.tydzien, 7), dzienTyg: '' });
    el('#sp-z-ten').onclick = () => ustaw({ tydzien: spPoniedzialek(dzisiaj()), dzienTyg: dzisiaj() });
  }
  if (el('#sp-pokaz-zalegle')) el('#sp-pokaz-zalegle').onclick = () => ustaw({ widok: 'zalegle' });
  const n = el('#sp-nowe-zadanie');
  if (n) n.onclick = () => oknoZadania(null, null, f.widok === 'tydzien' ? f.dzienTyg || null : null);
  spPodepnijListy(pole);
}
/* „14–20 grudnia 2026”, „29 grudnia – 4 stycznia 2027”. */
function spZakresTygodnia(pon) {
  const a = new Date(pon + 'T12:00:00'), b = new Date(spPrzesun(pon, 6) + 'T12:00:00');
  if (a.getMonth() === b.getMonth()) return `${a.getDate()}–${b.getDate()} ${SP_MIESIACE_DOPELNIACZ[b.getMonth()]} ${b.getFullYear()}`;
  return `${a.getDate()} ${SP_MIESIACE_DOPELNIACZ[a.getMonth()]}${a.getFullYear() !== b.getFullYear() ? ' ' + a.getFullYear() : ''} – ${b.getDate()} ${SP_MIESIACE_DOPELNIACZ[b.getMonth()]} ${b.getFullYear()}`;
}

/* Okno zadania; `dzien` — dzień podpowiadany nowemu zadaniu (np. wybrany dzień w pasku tygodnia). Szybkie terminy jak w CRM. */
const SP_SZYBKIE_TERMINY = [['0', 'Dziś'], ['1', 'Jutro'], ['3', 'Za 3 dni'], ['7', 'Za tydzień']];
async function oknoZadania(id, klient, dzien) {
  let z = { typ: 'telefon', temat: '', klient: klient || null, dzien: dzien || dzisiaj(), godzina: '', odpowiedzialny: spJa(), uwagi: '', stan: 'otwarte' };
  if (id) {
    // Luki CRM 15.12: rekord z serwera (GET /zadania/<id>) — także z powiadomienia, bez listy w pamięci.
    z = await spPobierzZadanie(id);
    if (!z) return komunikat('Nie udało się wczytać zadania — sprawdź połączenie i spróbuj jeszcze raz', 'blad');
  }
  await spKlienci(); await spOsoby();
  // 16.12: cudze zadanie (widać je wszystkim) handlowiec tylko ogląda; swoje może też przekazać innej osobie.
  const swoje = !id || spSzef() || spMojRekord(z.odpowiedzialny, z.zlecil, z.klient_opiekun);
  const mozna = spMozeZmieniac() && z.stan !== 'anulowane' && swoje;
  const dis = mozna ? '' : 'disabled';
  // Luki CRM 15.12 (Macierz → Wyjazd): otwarty wyjazd z klientem zamienia się w wizytę („Zaplanuj wizytę”); gdy wizyta już
  // jest — „Otwórz wizytę” (tam Na miejscu / Zakończ wizytę). Telefon i zadanie zamyka okno „Zrobione” z wynikiem.
  const wyjazd = !!id && z.typ === 'wyjazd' && z.stan === 'otwarte' && !!z.klient;
  const doZamkniecia = !!id && z.stan === 'otwarte';
  // 16.12 (właściciel, jak w CRM): „Zakończ i zarejestruj wynik” stoi na karcie zadania (wynik do KPI, notatka, następny krok).
  const wynikNaKarcie = mozna && doZamkniecia && !(wyjazd && z.wizyta_id);
  // 28.12: pomyłkę w wyniku Dosprzedaży poprawia dzwoniący (do dnia trasy) albo Szef (zawsze); ślad zostaje w historii klienta.
  const doPoprawy = !!z.dosprzedaz && z.stan === 'zrobione' && spMozeZmieniac()
    && (spSzef() || (String(z.odpowiedzialny) === String(spJa()) && dzisiaj() <= String(z.dosprzedaz_data || '')));
  const doUzupelnienia = !!id && spZadanieDoUzupelnienia(z);
  okno({
    tytul: id ? (z.temat || 'Zadanie') : 'Nowe zadanie',
    tresc: `
      <label>Rodzaj<select id="zd-typ" ${id ? 'disabled' : dis}>${spOpcje(SP_TYPY_ZADAN.map(t => [t[0], t[1]]), z.typ)}</select></label>
      <label>Temat<input id="zd-temat" value="${escHtml(z.temat || '')}" placeholder="np. oddzwonić z wyceną" ${dis}></label>
      ${spPoleKlienta('zd-klient', z.klient)}
      <div class="dwie sp-dzien-godzina"><label>Dzień<input type="date" id="zd-dzien" value="${escHtml(z.dzien || '')}" ${dis}></label>
        <label class="sp-godzina">Godzina<input type="time" id="zd-godzina" value="${escHtml(z.godzina || '')}" ${dis}></label>
        ${mozna ? `<div class="chipy sp-szybkie-terminy" role="group" aria-label="Szybki termin">${SP_SZYBKIE_TERMINY.map(([d, n]) =>
        `<button type="button" class="chip" data-zd-termin="${d}">${escHtml(n)}</button>`).join('')}</div>` : ''}</div>
      ${spWidziWszystkich() ? `<label>Odpowiedzialny<select id="zd-osoba" ${mozna ? '' : 'disabled'}>${spOpcjeOsob(z.odpowiedzialny, '— ja —')}</select></label>` : ''}
      <label>Uwagi<textarea id="zd-uwagi" ${dis}>${escHtml(z.uwagi || '')}</textarea></label>
      ${z.stan === 'zrobione' ? `<p class="male slaby">${ikonka('haczyk')}Zrobione ${escHtml([dataZGodzina(z.zrobiono_o), z.dosprzedaz ? '' : spWynikKpi(z)].filter(Boolean).join(' · '))}</p>${
        doUzupelnienia ? '<p class="male slaby">Ofertę, zamówienie albo umówione spotkanie dopiszesz przyciskiem „Uzupełnij wynik” do końca miesiąca.</p>' : ''}` : ''}
      ${z.dosprzedaz ? `<p class="male slaby">${escHtml('Trasa ' + (z.dosprzedaz_nazwa || '') + ' — ' + spDzienKrotko(z.dosprzedaz_data)
        + (spWynikDosprzedazy(z) ? ' · ' + spWynikDosprzedazy(z) : ''))}</p>${z.stan === 'otwarte' ? spPrzyciskTelefonu(z) : ''}` : ''}
      ${id ? `<p class="male slaby sp-meta">${escHtml([z.zlecil && String(z.zlecil) !== String(z.odpowiedzialny) && z.zlecil_imie ? 'od: ' + z.zlecil_imie : '',
        spDodanoZmieniono(z, z.zlecil_imie)].filter(Boolean).join(' · '))}</p>` : ''}
      ${mozna && wyjazd ? `<div class="okno-inne"><div class="okno-inne-tytul">Wyjazd</div><div class="przyciski">
        ${z.wizyta_id ? `<button type="button" class="maly" id="zd-otworz-wizyte">${ikonka('kalendarz')}Otwórz wizytę</button>`
          : `<button type="button" class="maly" id="zd-zaplanuj-wizyte">${ikonka('kalendarz')}Zaplanuj wizytę</button>`}
      </div>${!z.wizyta_id ? '<p class="male slaby">Wizyta trafi do Wizyt, na „Dziś” osoby, która jedzie, i na mapę.</p>' : ''}</div>` : ''}
      ${wynikNaKarcie ? `<section class="sp-wynik-zadania"><h3>${ikonka('haczyk')}Zakończ i zarejestruj wynik</h3>${spHtmlWyniku(z, 'zw')}
        <button type="button" class="glowny duzy" id="zw-zakoncz">${ikonka('haczyk')}Zakończ zadanie</button></section>` : ''}`,
    poOtwarciu: pole => {
      pole.querySelectorAll('[data-zd-termin]').forEach(b => b.onclick = () => {
        document.getElementById('zd-dzien').value = spPrzesun(dzisiaj(), Number(b.dataset.zdTermin));
        pole.querySelectorAll('[data-zd-termin]').forEach(x => x.classList.toggle('wybrany', x === b));
      });
      const zw = pole.querySelector('#zd-zaplanuj-wizyte');
      if (zw) zw.onclick = () => { zamknijOkno(); oknoNowejWizyty([val('zd-dzien') || z.dzien || '', dzisiaj()].sort()[1], z.odpowiedzialny, z.klient, { zadanie: z }); };
      const ow = pole.querySelector('#zd-otworz-wizyte');
      if (ow) ow.onclick = () => { zamknijOkno(); oknoWizyty(Number(z.wizyta_id)); };
      if (wynikNaKarcie) spPodepnijWynik(pole, z, 'zw', pole.querySelector('#zw-zakoncz'), () => { zamknijOkno(); spOdswiez(); });
    },
    przyciski: mozna ? [
      { napis: 'Anuluj', klik: zz => zz() },
      ...(doPoprawy ? [{ napis: 'Popraw wynik', klik: zz => { zz(); oknoPoprawyWyniku(z); } }] : []),
      ...(doUzupelnienia ? [{ napis: 'Uzupełnij wynik', klik: zz => { zz(); spUzupelnijZadanie(z); } }] : []),
      ...(id && z.stan === 'otwarte' ? [{ napis: 'Anuluj zadanie', klasa: 'niszczacy', klik: async zz => {
        if (!await potwierdz('Anulować zadanie?', 'Zostanie na liście „Wszystkie” jako anulowane.', { tak: 'Anuluj zadanie', nie: 'Zostaw' })) return;
        if (await sprobuj(() => SP.put('/zadania/' + id, { stan: 'anulowane' }), 'Anulowane')) { zz(); spOdswiez(); }
      } }] : []),
      { napis: 'Zapisz', klasa: 'glowny', klik: async zz => {
        const k = spKlientZPola('zd-klient');
        const dane = { temat: val('zd-temat'), dzien: val('zd-dzien') || null, godzina: val('zd-godzina') || null, uwagi: val('zd-uwagi') };
        if (!id) Object.assign(dane, { typ: val('zd-typ'), klient: k ? k.id : null });
        if (!dane.temat) dane.temat = k ? `${spNazwaTypu(val('zd-typ'))}: ${k.nazwa}` : '';
        if (!dane.temat) return komunikat('Podaj temat albo klienta', 'blad');
        const os = document.getElementById('zd-osoba');
        if (os && !os.disabled && os.value) dane.odpowiedzialny = Number(os.value);
        const w = await sprobuj(() => (id ? SP.put('/zadania/' + id, dane) : SP.post('/zadania', dane)), 'Zapisano');
        if (w) { zz(); spOdswiez(); }
      } },
    ] : [{ napis: 'Zamknij', klik: zz => zz() }],
  });
}

/* „Zakończ” (Zakończ i zarejestruj wynik) w wierszu zadania. Wyjazd z zaplanowaną wizytą zamyka się „Zakończ wizytę” (okno wizyty), reszta —
   małe okno „Zrobione” z wynikiem. */
async function spZrobione(id, poZapisie) {
  const z = await spPobierzZadanie(id);
  if (!z) return komunikat('Nie udało się wczytać zadania — sprawdź połączenie i spróbuj jeszcze raz', 'blad');
  if (z.stan !== 'otwarte') { komunikat('To zadanie jest już zamknięte', 'blad'); return spOdswiez(); }
  if (z.typ === 'wyjazd' && z.wizyta_id) return oknoWizyty(Number(z.wizyta_id));
  oknoZrobione(z, poZapisie);
}

/* „Zakończ i zarejestruj wynik” (16.12, właściciel — jak w dawnym CRM, „KPI Telefonu/Zadania”). Serwer (POST /zadania/<id>/zrobione)
   przyjmuje kpi_na_miejscu, kpi_oferta i notatkę (trafia do historii kontaktów klienta: telefon → „Telefon”, wyjazd → „Spotkanie”)
   oraz `nastepny` — nowe zadanie u tego samego klienta („Zaplanuj następny krok”). Zadanie zamknięte z wynikiem liczy się do KPI
   „Telefony”, „Wysłano ofertę / złożył zamówienie” — do ofert. Notatka jest obowiązkowa przy zadaniu z klientem (jak w CRM). */
/* 29.12 (Szef Sprzedaży): „Umówione spotkanie” na karcie telefonu — po zaznaczeniu pojawiają się pola wizyty. Wizyta zapisuje się
   razem z wynikiem jednym żądaniem, więc bez zasięgu nie zostaje sam wynik bez spotkania. Kto jedzie, wybiera Szef. */
function spHtmlUmowienia(z, pre) {
  return `<label class="plaska"><input type="checkbox" id="${pre}-umowione"> Umówione spotkanie</label>
      <div class="sp-nastepny-krok ukryty" id="${pre}-umowione-pola">
        <div class="dwie"><label>Dzień spotkania<input type="date" id="${pre}-um-dzien" value="${escHtml(spPrzesun(dzisiaj(), 1))}"></label>
          <label>Godzina (opcjonalnie)<input type="time" id="${pre}-um-godzina"></label></div>
        ${spSzef() ? `<label>Kto jedzie<select id="${pre}-um-osoba">${spOpcjeOsob(z.odpowiedzialny, '— ja —')}</select></label>` : ''}
        <label>Cel spotkania<input id="${pre}-um-cel" placeholder="np. prezentacja frontów, omówienie oferty"></label>
        <p class="male slaby">Spotkanie trafi do Wizyt i na „Dziś” osoby, która jedzie.</p></div>`;
}
/* Zwraca funkcję, która dopisuje spotkanie do `dane` albo oddaje komunikat, czego brakuje. */
function spPodepnijUmowienie(pole, pre) {
  const um = pole.querySelector('#' + pre + '-umowione');
  if (!um) return () => '';
  um.onchange = () => pole.querySelector('#' + pre + '-umowione-pola').classList.toggle('ukryty', !um.checked);
  return dane => {
    if (!um.checked) return '';
    const dzien = val(pre + '-um-dzien');
    if (!dzien) return 'Podaj dzień umówionego spotkania';
    dane.spotkanie = { dzien, godzina: val(pre + '-um-godzina') || null, cel: val(pre + '-um-cel') };
    const os = pole.querySelector('#' + pre + '-um-osoba');
    if (os && os.value) dane.spotkanie.osoba = Number(os.value);
    return '';
  };
}
/* Wynik wykonanego telefonu, wyjazdu albo wizyty słowami (lista i okno zadania). */
function spWynikKpi(z) {
  return [z.kpi_oferta ? (z.typ === 'telefon' || z.typ === 'zadanie' ? 'oferta / zamówienie' : 'oferta') : '',
    z.kpi_zamowienie ? 'zamówienie' : '', z.kpi_spotkanie ? 'umówione spotkanie' : ''].filter(Boolean).join(' · ');
}
/* 29.12: ofertę i zamówienie dopisuje się do końca miesiąca, w którym liczy się spotkanie albo telefon; potem tylko Szef (serwer
   sprawdza to samo). `dzien` — dzień wizyty albo wykonania zadania. */
function spMoznaUzupelnic(dzien) { return spSzef() || String(dzien || '').slice(0, 7) >= spMiesiac(); }
function spZadanieDoUzupelnienia(z) {
  return z.stan === 'zrobione' && !z.dosprzedaz && !!z.klient && (z.typ !== 'zadanie' || z.kpi_oferta != null) && spMozeZmieniac()
    && (spSzef() || String(z.odpowiedzialny) === String(spJa())) && spMoznaUzupelnic(z.zrobiono_o);
}
/* „Uzupełnij wynik”: o — zadanie (co = 'zadania') albo wizyta (co = 'wizyty'). */
function oknoUzupelnieniaWyniku(o, co) {
  const telefon = co === 'zadania' && o.typ !== 'wyjazd';
  let umowienie = null;
  let trwa = false;
  okno({
    tytul: 'Uzupełnij wynik',
    tresc: `<p class="slaby">${escHtml([o.klient_nazwa, telefon ? spNazwaTypu(o.typ) : 'Spotkanie', spData(co === 'wizyty' ? o.dzien : o.zrobiono_o)].filter(Boolean).join(' · '))}</p>
      <div class="sp-wynik-kpi"><label class="plaska"><input type="checkbox" id="uw-oferta" ${o.kpi_oferta ? 'checked' : ''}> ${telefon ? 'Wysłano ofertę / złożył zamówienie' : 'Wysłano ofertę'}</label>
      ${telefon ? (o.kpi_spotkanie ? '<p class="male slaby">Spotkanie jest już umówione — znajdziesz je w Wizytach.</p>' : spHtmlUmowienia(o, 'uw'))
        : `<label class="plaska"><input type="checkbox" id="uw-zamowienie" ${o.kpi_zamowienie ? 'checked' : ''}> Złożył zamówienie</label>`}</div>
      <p class="male slaby">Wynik liczy się do KPI w dniu ${telefon ? 'telefonu' : 'spotkania'}, nie w dniu uzupełnienia.</p>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Zapisz', klasa: 'glowny', klik: async z => {
        if (trwa) return;
        const dane = { kpi_oferta: document.getElementById('uw-oferta').checked ? 1 : 0 };
        const zam = document.getElementById('uw-zamowienie');
        if (zam) dane.kpi_zamowienie = zam.checked ? 1 : 0;
        const blad = umowienie(dane);
        if (blad) return komunikat(blad, 'blad');
        trwa = true;
        const w = await sprobuj(() => SP.post(`/${co}/${o.id}/wynik`, dane), 'Wynik uzupełniony');
        trwa = false;
        if (w) { z(); spOdswiez(); }
      } },
    ],
    poOtwarciu: pole => { umowienie = spPodepnijUmowienie(pole, 'uw'); },
  });
}
async function spUzupelnijZadanie(z) {
  if (z.typ !== 'wyjazd' || !z.wizyta_id) return oknoUzupelnieniaWyniku(z, 'zadania');
  const v = await spPobierzWizyte(Number(z.wizyta_id));      // wyjazd zamknięty wizytą: wynik jest w wizycie
  if (!v) return komunikat('Nie udało się wczytać wizyty — sprawdź połączenie i spróbuj jeszcze raz', 'blad');
  if (v.stan !== 'zrobiona') return oknoWizyty(v.id);
  oknoUzupelnieniaWyniku(v, 'wizyty');
}

function spHtmlWyniku(z, pre) {
  const zKlientem = !!z.klient;
  const wyjazd = z.typ === 'wyjazd';
  return `${z.dosprzedaz ? spHtmlWynikuDosprzedazy(pre) : zKlientem ? `<div class="sp-wynik-kpi"><div class="okno-inne-tytul">${wyjazd ? 'Wynik wyjazdu (KPI)' : 'Wynik telefonu / zadania (KPI)'}</div>
      ${wyjazd ? `<label class="plaska"><input type="checkbox" id="${pre}-na-miejscu" checked> Klient był na miejscu</label>` : ''}
      <label class="plaska"><input type="checkbox" id="${pre}-oferta"> Wysłano ofertę / złożył zamówienie</label>
      ${wyjazd ? '' : spHtmlUmowienia(z, pre)}
      ${wyjazd ? `<label class="plaska"><input type="checkbox" id="${pre}-zamowienie"> Złożył zamówienie</label>` : ''}</div>
    <label>Notatka z rozmowy <span class="slaby">(wymagana — trafi do historii kontaktów klienta)</span>
      <textarea id="${pre}-notatka" placeholder="Co ustaliliście? Czego dotyczyła rozmowa?"></textarea></label>
    ${spPrzyciskDyktowania(pre + '-notatka')}` : '<p class="male slaby">Zadanie bez klienta — zamknięcie nie dopisuje nic do historii kontaktów ani do KPI.</p>'}
    <label class="plaska"><input type="checkbox" id="${pre}-krok"> Zaplanuj następny krok</label>
    <div class="sp-nastepny-krok ukryty" id="${pre}-krok-pola">
      <div class="dwie"><label>Rodzaj<select id="${pre}-krok-typ">${spOpcje(SP_TYPY_ZADAN.map(t => [t[0], t[1]]), 'telefon')}</select></label>
        <label>Temat<input id="${pre}-krok-temat" placeholder="np. oddzwonić z wyceną"></label></div>
      <div class="dwie sp-dzien-godzina"><label>Dzień<input type="date" id="${pre}-krok-dzien" value="${escHtml(spPrzesun(dzisiaj(), 1))}"></label>
        <label class="sp-godzina">Godzina<input type="time" id="${pre}-krok-godzina"></label>
        <div class="chipy sp-szybkie-terminy" role="group" aria-label="Szybki termin">${SP_SZYBKIE_TERMINY.map(([d, n]) =>
          `<button type="button" class="chip${d === '1' ? ' wybrany' : ''}" data-${pre}-termin="${d}">${escHtml(n)}</button>`).join('')}</div></div>
      <label>Dla kogo<select id="${pre}-krok-osoba">${spOpcjeOsob('', 'Dla mnie')}</select></label>
    </div>`;
}

/* Podpięcie formularza wyniku: przełącznik „Zaplanuj następny krok”, szybkie terminy i dyktowanie. Zwraca funkcję zapisu;
   `przycisk` (karta zadania) dostaje ją od razu, okno „Zakończ i zarejestruj wynik” woła ją ze swojego przycisku. */
function spPodepnijWynik(pole, z, pre, przycisk, poZapisie) {
  const krok = pole.querySelector('#' + pre + '-krok');
  const pola = pole.querySelector('#' + pre + '-krok-pola');
  if (krok) krok.onchange = () => pola.classList.toggle('ukryty', !krok.checked);
  pole.querySelectorAll(`[data-${pre}-termin]`).forEach(b => b.onclick = () => {
    pole.querySelector('#' + pre + '-krok-dzien').value = spPrzesun(dzisiaj(), Number(b.getAttribute(`data-${pre}-termin`)));
    pole.querySelectorAll(`[data-${pre}-termin]`).forEach(x => x.classList.toggle('wybrany', x === b));
  });
  spPodepnijDyktowanie(pole);
  const dosprzedaz = z.dosprzedaz ? spPodepnijWynikDosprzedazy(pole, pre) : null;
  const umowienie = spPodepnijUmowienie(pole, pre);
  let trwa = false;
  const zapisz = async () => {
    if (trwa) return;
    const dane = {};
    if (dosprzedaz) {
      const blad = dosprzedaz(dane);
      if (blad) return komunikat(blad, 'blad');
    } else if (z.klient) {
      const notatka = val(pre + '-notatka').trim();
      if (!notatka) { pole.querySelector('#' + pre + '-notatka').focus(); return komunikat('Wpisz notatkę z rozmowy — trafi do historii klienta', 'blad'); }
      dane.kpi_oferta = pole.querySelector('#' + pre + '-oferta').checked ? 1 : 0;
      dane.notatka = notatka;
      const brak = umowienie(dane);
      if (brak) return komunikat(brak, 'blad');
      if (z.typ === 'wyjazd') {
        dane.kpi_na_miejscu = pole.querySelector('#' + pre + '-na-miejscu').checked ? 1 : 0;
        /* 16.12 (właściciel: „Zamówienia ze spotkań” — „tak jak w CRM”): w dawnym CRM wyjazd z ofertą miał wynik „zamówienie”
           albo „zapytanie” i zamówienie liczyło się do zamówień ze spotkań. Zamówienie jest też ofertą (jak w imporcie). */
        dane.kpi_zamowienie = pole.querySelector('#' + pre + '-zamowienie').checked ? 1 : 0;
        if (dane.kpi_zamowienie) dane.kpi_oferta = 1;
      }
    }
    if (krok && krok.checked) {
      const typ = val(pre + '-krok-typ');
      const n = { typ, temat: val(pre + '-krok-temat') || (z.klient_nazwa ? `${spNazwaTypu(typ)}: ${z.klient_nazwa}` : spNazwaTypu(typ)),
                  dzien: val(pre + '-krok-dzien') || null, godzina: val(pre + '-krok-godzina') || null };
      const os = val(pre + '-krok-osoba');
      if (os) n.odpowiedzialny = Number(os);
      dane.nastepny = n;
    }
    spZatrzymajDyktowanie();
    trwa = true;
    if (przycisk) przycisk.disabled = true;
    const w = await spZapisTerenowy('POST', `/zadania/${z.id}/zrobione`, dane,
      z.dosprzedaz && dane.rozmowa === 0 ? 'Zapisane — telefon zostaje do ponowienia' : dane.spotkanie ? 'Zakończone — spotkanie jest w Wizytach' : dane.nastepny ? 'Zakończone — następny krok zaplanowany' : 'Zakończone', 'Zadanie zakończone: ' + (z.temat || ''));
    trwa = false;
    if (przycisk) przycisk.disabled = false;
    if (w) poZapisie();
  };
  if (przycisk) przycisk.onclick = zapisz;
  return zapisz;
}

/* „Dzwoń po kolei” (28.12, z testowego CRM): po zapisaniu wyniku od razu otwiera się następny klient z listy. „Pomiń” nic nie zapisuje. */
async function spDzwonPoKolei(kolejka) {
  const [id, ...reszta] = kolejka;
  if (id == null) { komunikat('To już wszystkie telefony z tej listy', 'ok'); return spOdswiez(); }
  const z = await spPobierzZadanie(id);
  if (!z) { komunikat('Nie udało się wczytać telefonu — sprawdź połączenie i spróbuj jeszcze raz', 'blad'); return spOdswiez(); }
  if (z.stan !== 'otwarte') return spDzwonPoKolei(reszta);
  oknoZrobione(z, () => spDzwonPoKolei(reszta), { zostalo: reszta.length, pomin: () => spDzwonPoKolei(reszta) });
}
function oknoZrobione(z, poZapisie, kolejno) {
  let zapisz = null;
  okno({
    tytul: kolejno ? z.klient_nazwa || 'Telefon' : 'Zakończ i zarejestruj wynik',
    tresc: `${kolejno ? `<p class="male slaby">${escHtml(kolejno.zostalo ? 'Po tym zostaje: ' + spIle(kolejno.zostalo, 'telefon', 'telefony', 'telefonów') : 'To ostatni telefon z listy')}</p>` : ''}<p class="slaby">${escHtml([z.temat, spNazwaTypu(z.typ), spPole(z, 'klient_nazwa'), z.dzien ? spData(z.dzien) : ''].filter(Boolean).join(' · '))}</p>
      ${z.dosprzedaz ? spPrzyciskTelefonu(z) + (z.dosprzedaz_cel ? `<p><strong>Cel:</strong> ${escHtml(z.dosprzedaz_cel)}</p>` : '') : ''}
      ${spHtmlWyniku(z, 'zz')}`,
    przyciski: [
      { napis: kolejno ? 'Zakończ dzwonienie' : 'Anuluj', klik: o => { spZatrzymajDyktowanie(); o(); if (kolejno) spOdswiez(); } },
      ...(kolejno && kolejno.zostalo ? [{ napis: 'Pomiń', klik: o => { spZatrzymajDyktowanie(); o(); kolejno.pomin(); } }] : []),
      { napis: !kolejno ? 'Zakończ zadanie' : kolejno.zostalo ? 'Zapisz i następny' : 'Zapisz', klasa: 'glowny', klik: () => zapisz && zapisz() },
    ],
    poOtwarciu: pole => {
      zapisz = spPodepnijWynik(pole, z, 'zz', null, () => { zamknijOkno(); if (poZapisie) poZapisie(); else spOdswiez(); });
    },
  });
}

/* ================================================================== DOSPRZEDAŻ (28.12, zgłoszenie Szefa Sprzedaży) */

/* Stała trasa (np. Leszno, co czwartek) ma klientów i osobę, która co tydzień do nich dzwoni przed wyjazdem. Szef układa trasy
   w Sprzedaż → Dosprzedaż; telefony to zwykłe zadania „Telefon” (Zadania → Dosprzedaż, Dziś, Pulpit), tylko wynik jest inny:
   rozmowa tak/nie, zamówienie tak/nie i jego przybliżona wartość. Zamówienie to zapis do KPI i historii, nie dostawa. */
const SP_DNI_PELNE = [[1, 'Poniedziałek'], [2, 'Wtorek'], [3, 'Środa'], [4, 'Czwartek'], [5, 'Piątek'], [6, 'Sobota'], [7, 'Niedziela']];
const SP_DNI_CO = { 1: 'co poniedziałek', 2: 'co wtorek', 3: 'co środę', 4: 'co czwartek', 5: 'co piątek', 6: 'co sobotę', 7: 'co niedzielę' };
function spWynikDosprzedazy(z) {
  if (z.stan !== 'zrobione') return z.proby ? 'nie odebrał' + (z.proby > 1 ? ` (${spIle(z.proby, 'próba', 'próby', 'prób')})` : '') + ' — zadzwoń ponownie' : '';
  if (z.rozmowa === 0) return 'nie udało się porozmawiać';
  return Number(z.kpi_zamowienie) ? 'zamówienie za ok. ' + spZl(z.wartosc) : 'bez zamówienia';
}
function spPrzyciskTelefonu(z) {
  const tel = String(z.klient_telefon || '').replace(/[^\d+]/g, '');
  return tel ? `<p><a class="np-odnosnik" href="tel:${escHtml(tel)}">${ikonka('telefon-sluchawka')}Zadzwoń: ${escHtml(z.klient_telefon)}</a></p>`
    : '<p class="male slaby">Klient nie ma telefonu w kartotece.</p>';
}
function spTakNie(id, napis) {
  return `<div class="sp-taknie" role="group" aria-label="${escHtml(napis)}"><span>${escHtml(napis)}</span>
    <button type="button" class="chip" data-tn-d="${id}" data-w="1" aria-pressed="false">Tak</button>
    <button type="button" class="chip" data-tn-d="${id}" data-w="0" aria-pressed="false">Nie</button></div>`;
}
function spHtmlWynikuDosprzedazy(pre) {
  return `<div class="sp-wynik-kpi">${spTakNie(pre + '-rozmowa', 'Rozmowa z klientem się odbyła?')}
      <p class="male slaby ukryty" id="${pre}-bez-rozmowy">Telefon zostanie na liście z dopiskiem „nie odebrał”.</p>
      <div class="ukryty" id="${pre}-po-rozmowie">${spTakNie(pre + '-zam', 'Jest zamówienie?')}</div>
      <label class="ukryty" id="${pre}-wartosc-pole">Przybliżona wartość zamówienia (zł)<input id="${pre}-wartosc" inputmode="decimal" placeholder="np. 1500"></label></div>
    <label>Notatka <span class="slaby">(opcjonalnie — trafi do historii klienta)</span><textarea id="${pre}-notatka"></textarea></label>
    ${spPrzyciskDyktowania(pre + '-notatka')}`;
}
/* Zwraca funkcję, która dopisuje wynik do `dane` albo oddaje komunikat, czego brakuje. */
function spPodepnijWynikDosprzedazy(pole, pre, byl) {
  const w = {};
  const el = id => pole.querySelector('#' + pre + id);
  pole.querySelectorAll('[data-tn-d]').forEach(b => b.onclick = () => {
    w[b.dataset.tnD.slice(pre.length + 1)] = Number(b.dataset.w);
    pole.querySelectorAll(`[data-tn-d="${b.dataset.tnD}"]`).forEach(x => { x.classList.toggle('wybrany', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    el('-bez-rozmowy').classList.toggle('ukryty', w.rozmowa !== 0 || (!!byl && dzisiaj() > String(byl.dosprzedaz_data || '')));
    el('-po-rozmowie').classList.toggle('ukryty', w.rozmowa !== 1);
    el('-wartosc-pole').classList.toggle('ukryty', !(w.rozmowa === 1 && w.zam === 1));
    if (b.dataset.tnD === pre + '-zam' && w.zam) el('-wartosc').focus();
  });
  if (byl) {                                         // poprawa: formularz zaczyna od zapisanego wyniku
    if (Number(byl.kpi_zamowienie)) el('-wartosc').value = String(byl.wartosc || '').replace('.', ',');
    const kliknij = (n, tak) => { const b = pole.querySelector(`[data-tn-d="${pre}-${n}"][data-w="${tak ? 1 : 0}"]`); if (b) b.onclick(); };
    kliknij('rozmowa', byl.rozmowa !== 0);
    if (byl.rozmowa !== 0) kliknij('zam', Number(byl.kpi_zamowienie));
  }
  return dane => {
    if (w.rozmowa == null) return 'Zaznacz, czy rozmowa się odbyła';
    if (w.rozmowa && w.zam == null) return 'Zaznacz, czy jest zamówienie';
    dane.rozmowa = w.rozmowa;
    dane.kpi_zamowienie = w.rozmowa && w.zam ? 1 : 0;
    if (dane.kpi_zamowienie) {
      dane.wartosc = spLiczba(el('-wartosc').value);
      if (!(dane.wartosc > 0)) return 'Podaj przybliżoną wartość zamówienia, np. 1500';
    }
    const notatka = el('-notatka').value.trim();
    if (notatka) dane.notatka = notatka;
    return '';
  };
}
/* „Popraw wynik” wykonanego telefonu. „Nie” przy rozmowie wraca telefon na listę, jeśli trasa jeszcze przed nami. */
function oknoPoprawyWyniku(z) {
  let zbierz = null;
  let trwa = false;
  okno({
    tytul: 'Popraw wynik',
    tresc: `<p class="slaby">${escHtml([z.klient_nazwa, 'trasa ' + (z.dosprzedaz_nazwa || ''), spDzienKrotko(z.dosprzedaz_data)].filter(Boolean).join(' · '))}</p>
      ${spHtmlWynikuDosprzedazy('pw')}`,
    przyciski: [
      { napis: 'Anuluj', klik: o => { spZatrzymajDyktowanie(); o(); } },
      { napis: 'Zapisz', klasa: 'glowny', klik: async o => {
        if (trwa) return;
        const dane = {};
        const blad = zbierz(dane);
        if (blad) return komunikat(blad, 'blad');
        spZatrzymajDyktowanie();
        trwa = true;
        const w = await sprobuj(() => SP.post(`/zadania/${z.id}/wynik`, dane), 'Wynik poprawiony');
        trwa = false;
        if (w) { o(); spOdswiez(); }
      } },
    ],
    poOtwarciu: pole => { spPodepnijDyktowanie(pole); zbierz = spPodepnijWynikDosprzedazy(pole, 'pw', z); },
  });
}
/* Zadania → Dosprzedaż: telefony zebrane według trasy, najpierw te, które czekają. */
function spListaDosprzedazy(lista) {
  const grupy = new Map();
  lista.forEach(z => { const k = z.dosprzedaz_data + '|' + z.dosprzedaz; if (!grupy.has(k)) grupy.set(k, []); grupy.get(k).push(z); });
  if (!grupy.size) return spPusto('Nie ma teraz telefonów dosprzedażowych.');
  return [...grupy.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([, g]) => {
    const zrob = g.filter(z => z.stan === 'zrobione').length;
    const kolejno = g.filter(z => z.stan !== 'zrobione').concat(g.filter(z => z.stan === 'zrobione'));
    const czekaja = g.filter(z => z.stan !== 'zrobione').map(z => z.id);
    return `<section class="karta"><h2>${escHtml('Trasa ' + (g[0].dosprzedaz_nazwa || ''))}${spLicznikNaglowka(`${zrob}/${g.length}`, 'zrobione / wszystkie')}</h2>
      <p class="male slaby">${escHtml('Wyjazd ' + spDzienKrotko(g[0].dosprzedaz_data) + '. Kolejność telefonów jest dowolna.')}</p>
      ${g[0].dosprzedaz_cel ? `<p><strong>Cel:</strong> ${escHtml(g[0].dosprzedaz_cel)}</p>` : ''}
      ${czekaja.length > 1 && spMozeZmieniac() ? `<div class="przyciski sp-po-kolei"><button type="button" class="glowny" data-sp-po-kolei="${escHtml(czekaja.join(','))}">${ikonka('telefon-sluchawka')}Dzwoń po kolei</button></div>` : ''}
      <div class="sp-lista">${kolejno.map(z => spWierszZadania(z)).join('')}</div></section>`;
  }).join('');
}

/* Wyniki osób za miesiąc albo kwartał (28.12, z testowego CRM). Okres liczy się po dniu trasy, jak tygodnie na karcie trasy. */
function spOkresDosprzedazy(o) {
  const [r, m] = o.miesiac.split('-').map(Number), ile = o.rodzaj === 'kwartal' ? 3 : 1, start = ile === 3 ? m - (m - 1) % 3 : m;
  const dzien = (mm, d) => dataLokalna(new Date(r, mm, d, 12));
  return { od: dzien(start - 1, 1), do: dzien(start - 1 + ile, 0), nazwa: ile === 3 ? `${['I', 'II', 'III', 'IV'][(start - 1) / 3]} kwartał ${r}` : spNazwaMiesiaca(o.miesiac) };
}
const SP_KOLUMNY_DOSP = [['wykonane', 'Wykonane', w => `${w.wykonane} z ${w.wszystkie}`], ['w_terminie', 'W terminie', w => w.w_terminie], ['po_terminie', 'Po terminie', w => w.po_terminie],
  ['rozmowy', 'Rozmowy', w => w.rozmowy], ['zamowienia', 'Zamówienia', w => w.zamowienia],
  ['skutecznosc', 'Skuteczność', w => (w.skutecznosc == null ? '—' : spKpiLiczba(w.skutecznosc) + '%')], ['wartosc', 'Wartość', w => spZl(w.wartosc)]];
async function rysujWynikiDosprzedazy(pole) {
  const o = stan._spOkresDosp = stan._spOkresDosp || { rodzaj: 'miesiac', miesiac: spMiesiac() };
  const okres = spOkresDosprzedazy(o);
  let w;
  try { w = await SP.get(`/dosprzedaz/raport?od=${okres.od}&do=${okres.do}`); } catch (e) { return spPokazBlad(pole, e); }
  if (!pole.isConnected) return;
  const osoby = spLista(w, 'osoby');
  const wiersz = (nazwa, x, razem) => `<tr${razem ? ' class="sp-razem"' : ''}><td data-etykieta="Osoba"><strong>${escHtml(nazwa)}</strong></td>${
    SP_KOLUMNY_DOSP.map(([, n, f]) => `<td data-etykieta="${escHtml(n)}">${escHtml(f(x))}</td>`).join('')}</tr>`;
  pole.innerHTML = `<div class="karta-gora"><h2>Wyniki Dosprzedaży</h2>${osoby.length && typeof menuPobierz === 'function' ? menuPobierz([{ co: 'dosprzedaz', nazwa: '', formaty: 'xlsx pdf csv'.split(' ') }]) : ''}</div>
    <div class="pasek-narzedzi"><label>Okres<select id="sp-dw-rodzaj">${spOpcje([['miesiac', 'Miesiąc'], ['kwartal', 'Kwartał']], o.rodzaj)}</select></label>
      <div class="tydzien-nawigacja">${nawigacjaOkresu({ wstecz: 'sp-dw-wstecz', srodek: 'sp-dw-ten', dalej: 'sp-dw-dalej' }, o.rodzaj === 'kwartal' ? 'kwartał' : 'miesiąc',
        o.rodzaj === 'kwartal' ? 'Ten kwartał' : 'Ten miesiąc', okres.od <= dzisiaj() && dzisiaj() <= okres.do)}<span class="tydzien-zakres">${escHtml(okres.nazwa)}</span></div></div>
    ${osoby.length ? `<div class="tabela-przewijana"><table class="tabela-karty sp-tabela"><thead><tr><th>Osoba</th>${SP_KOLUMNY_DOSP.map(([, n]) => `<th>${escHtml(n)}</th>`).join('')}</tr></thead>
      <tbody>${osoby.map(x => wiersz(x.imie, x)).join('')}${osoby.length > 1 ? wiersz('Razem', w.razem, true) : ''}</tbody></table></div>
      <p class="male slaby">Skuteczność = zamówienia z rozmów. „Po terminie” = wykonane po terminie albo dotąd niewykonane.</p>` : spPusto('W tym okresie nie było telefonów dosprzedażowych.')}`;
  const ustaw = zm => { Object.assign(o, zm); rysujWynikiDosprzedazy(pole); };
  const krok = n => { const [r, m] = o.miesiac.split('-').map(Number); ustaw({ miesiac: dataLokalna(new Date(r, m - 1 + n * (o.rodzaj === 'kwartal' ? 3 : 1), 1, 12)).slice(0, 7) }); };
  const el = id => pole.querySelector('#' + id);
  el('sp-dw-rodzaj').onchange = () => ustaw({ rodzaj: el('sp-dw-rodzaj').value });
  el('sp-dw-wstecz').onclick = () => krok(-1);
  el('sp-dw-dalej').onclick = () => krok(1);
  el('sp-dw-ten').onclick = () => ustaw({ miesiac: spMiesiac() });
  if (typeof GKPliki !== 'undefined') GKPliki.podepnij(pole, async x => {
    const akt = spOkresDosprzedazy(o);
    const kolumny = [{ nazwa: 'Osoba' }, { nazwa: 'Telefony', typ: 'liczba' }, { nazwa: 'Wykonane', typ: 'liczba' }, { nazwa: 'W terminie', typ: 'liczba' }, { nazwa: 'Po terminie', typ: 'liczba' },
      { nazwa: 'Rozmowy', typ: 'liczba' }, { nazwa: 'Zamówienia', typ: 'liczba' }, { nazwa: 'Skuteczność', typ: 'procent' }, { nazwa: 'Wartość (zł)', typ: 'kwota' }];
    const dane = (n, y) => [n, y.wszystkie, y.wykonane, y.w_terminie, y.po_terminie, y.rozmowy, y.zamowienia, y.skutecznosc, y.wartosc];
    const tytul = `Wyniki Dosprzedaży — ${akt.nazwa}`;
    try {
      const p = await GKPliki.zapisz(x.format, { tytul, podtytul: GKPliki.podpis('GK Strefa Płyt'), poziomo: true,
        bloki: [{ typ: 'tabela', nazwa: 'Dosprzedaż', kolumny, wiersze: osoby.map(y => dane(y.imie, y)).concat(osoby.length > 1 ? [dane('Razem', w.razem)] : []) }] }, `dosprzedaz-${akt.od}-${akt.do}`);
      if (!p.druk) komunikat('Pobrano: ' + p.nazwa, 'ok');
    } catch (e) { komunikat((e && e.message) || 'Nie udało się zapisać pliku.', 'blad'); }
  });
}

/* Sprzedaż → Dosprzedaż (Szef układa trasy, Prezes ogląda). */
async function rysujDosprzedaz(pole) {
  let trasy;
  try { trasy = spLista(await SP.get('/dosprzedaz'), 'trasy'); } catch (e) { return spPokazBlad(pole, e); }
  spZapamietaj(trasy.reduce((a, t) => a.concat(t.zadania || []), []), []);
  const szef = spSzef() && spMozeZmieniac();
  const krotko = n => SP_DNI_KROTKO[n % 7];
  const inni = t => [...new Set(t.klienci.filter(k => k.handlowiec && k.handlowiec_aktywny && k.handlowiec !== t.handlowiec).map(k => k.handlowiec_imie))].join(', ');
  const karta = t => {
    const n = t.najblizsza;
    const tyg = n && n.zalozone ? t.tygodnie.find(x => x.data === n.data) : null;
    const stanT = !t.aktywna ? '' : !n ? 'Brak terminu trasy w najbliższych trzech tygodniach.'
      : tyg ? `Trasa ${spDzienKrotko(n.data)}: wykonane ${tyg.zrobione} z ${tyg.wszystkie}, ${tyg.nieodebrane ? `nie odebrali ${tyg.nieodebrane}, ` : ''}zamówienia ${tyg.zamowienia}${tyg.wartosc ? ' za ok. ' + spZl(tyg.wartosc) : ''}.`
      : `Trasa ${spDzienKrotko(n.data)}: telefony ${n.od > dzisiaj() ? 'pojawią się ' + spDzienKrotko(n.od) : 'miały termin ' + spDzienKrotko(n.termin)}.`;
    const bezDnia = spLista(t, 'kalendarz').find(x => !x.data);    // najbliższe święto w dniu trasy — Szef ma je zobaczyć bez rozwijania
    const dawne = t.tygodnie.filter(x => !n || x.data !== n.data);
    return `<section class="karta" data-sp-dosp="${escHtml(t.id)}"><div class="karta-gora"><h2>${escHtml(t.nazwa)}</h2>${
        !t.aktywna ? '<span class="plakietka p-oczekuje">Wyłączona</span>' : !t.handlowiec_aktywny ? '<span class="plakietka p-nieudane">Konto osoby wyłączone</span>' : ''}</div>
      <p>${escHtml(`Trasa ${SP_DNI_CO[t.dzien_trasy]} · telefony ${t.dni_telefonow.map(krotko).join(', ')} · ${t.handlowiec_imie || '—'} · ${
        spIle(t.klienci.length, 'klient', 'klientów', 'klientów')}`)}</p>
      ${t.cel ? `<p><strong>Cel:</strong> ${escHtml(t.cel)}</p>` : ''}
      ${inni(t) ? `<p class="slaby">${escHtml('Do części klientów dzwonią też: ' + inni(t))}</p>` : ''}
      ${stanT ? `<p class="slaby">${escHtml(stanT)}</p>` : ''}
      ${bezDnia ? `<p class="slaby">${escHtml(`${spDzienKrotko(bezDnia.stala)} to święto: bez telefonów i bez celu, dopóki nie wybierzesz innego dnia (Najbliższe tygodnie → Zmień dzień).`)}</p>` : ''}
      ${spLista(t, 'kalendarz').length ? `<details id="sp-dosp-k-${escHtml(t.id)}"><summary>Najbliższe tygodnie</summary><div class="sp-lista">${t.kalendarz.map(x => `<div class="sp-wiersz"><span class="sp-srodek">
        <span class="sp-tytul">${escHtml(spDzienKrotko(x.data || x.stala))}</span><span class="sp-opis">${escHtml(!x.data ? 'święto — bez telefonów i bez celu'
          : `${x.zmieniona ? 'zamiast ' + spDzienKrotko(x.stala) + ' · ' : ''}telefony do ${spDzienKrotko(x.termin)}`)}</span></span>
        ${szef ? `<button type="button" class="maly" data-sp-dosp-dzien="${escHtml(t.id)}|${escHtml(x.tydzien)}">Zmień dzień</button>` : ''}</div>`).join('')}</div></details>` : ''}
      ${t.zadania.length ? `<details id="sp-dosp-${escHtml(t.id)}"><summary>Telefony na tę trasę</summary><div class="sp-lista">${t.zadania.map(z => spWierszZadania(z)).join('')}</div></details>` : ''}
      ${dawne.length ? `<details id="sp-dosp-d-${escHtml(t.id)}"><summary>Poprzednie tygodnie</summary><div class="tabela-przewijana"><table class="tabela-karty sp-tabela"><thead><tr>
        <th>Trasa</th><th>Wykonane</th><th>Nie odebrali</th><th>Rozmowy</th><th>Zamówienia</th><th>Wartość</th></tr></thead><tbody>${dawne.map(x => `<tr>
        <td data-etykieta="Trasa">${escHtml(spData(x.data))}</td><td data-etykieta="Wykonane">${escHtml(x.zrobione + ' z ' + x.wszystkie)}</td>
        <td data-etykieta="Nie odebrali">${escHtml(x.nieodebrane || 0)}</td><td data-etykieta="Rozmowy">${escHtml(x.rozmowy)}</td><td data-etykieta="Zamówienia">${escHtml(x.zamowienia)}</td>
        <td data-etykieta="Wartość">${escHtml(spZl(x.wartosc))}</td></tr>`).join('')}</tbody></table></div></details>` : ''}
      ${szef ? `<div class="przyciski"><button type="button" class="maly" data-sp-dosp-edytuj="${escHtml(t.id)}">Zmień trasę</button></div>` : ''}</section>`;
  };
  pole.innerHTML = `<div class="pasek-narzedzi sp-pasek"><p class="slaby">Stałe trasy z listą klientów. Przed każdym wyjazdem wyznaczona osoba dostaje w Zadaniach telefony do tych klientów, a ich liczba jest jej celem w KPI.</p>
      ${szef ? '<button type="button" class="glowny" id="sp-dosp-nowa">+ Nowa trasa</button>' : ''}</div>
    ${trasy.length ? trasy.map(karta).join('') : `<div class="karta">${spPusto('Nie ma jeszcze tras dosprzedażowych.')}</div>`}
    ${trasy.length ? '<section class="karta" id="sp-dosp-wyniki"></section>' : ''}`;
  if (trasy.length) rysujWynikiDosprzedazy(pole.querySelector('#sp-dosp-wyniki'));
  const nowa = pole.querySelector('#sp-dosp-nowa');
  if (nowa) nowa.onclick = () => oknoDosprzedazy(null);
  pole.querySelectorAll('[data-sp-dosp-dzien]').forEach(b => b.onclick = () => {
    const [id, tydzien] = b.dataset.spDospDzien.split('|');
    const t = trasy.find(x => String(x.id) === id);
    oknoDniaDosprzedazy(t, t.kalendarz.find(x => x.tydzien === tydzien));
  });
  pole.querySelectorAll('[data-sp-dosp-edytuj]').forEach(b => b.onclick = () => oknoDosprzedazy(trasy.find(t => String(t.id) === b.dataset.spDospEdytuj)));
  spPodepnijListy(pole);
}

/* Trasa w jednym tygodniu w inny dzień (np. stały dzień wypada w święto). Pozostałe tygodnie bez zmian. */
function oknoDniaDosprzedazy(t, x) {
  const dni = [0, 1, 2, 3, 4, 5, 6].map(i => spPrzesun(x.tydzien, i)).filter(d => d > dzisiaj() && !spLista(x, 'swieta').includes(d));
  if (!dni.length) return komunikat('W tym tygodniu nie ma już dnia na trasę', 'blad');
  const wybrany = x.data && dni.includes(x.data) ? x.data : dni.find(d => d > x.stala) || dni[0];
  const zapisz = async (z, data, tekst) => {
    const w = await sprobuj(() => SP.post(`/dosprzedaz/${t.id}/dzien`, { tydzien: x.tydzien, data }));
    if (!w) return;
    komunikat(w.zalozone ? `${tekst} — ${spIle(w.zalozone, 'telefon czeka', 'telefony czekają', 'telefonów czeka')} w Zadaniach` : tekst, 'ok');
    z(); spOdswiez();
  };
  okno({
    tytul: `Trasa ${t.nazwa}: inny dzień`,
    tresc: `<p>${escHtml(`Stały dzień w tym tygodniu: ${spDzienKrotko(x.stala)}${x.data || x.zmieniona ? '' : ' (święto)'}. Zmiana dotyczy tylko tego tygodnia.`)}</p>
      <label>Nowy dzień trasy<select id="dd-dzien">${spOpcje(dni.map(d => [d, spDzienKrotko(d)]), wybrany)}</select></label>
      <p class="male slaby">Telefony do klientów trasy będą na liście do ostatniego dnia roboczego przed nowym dniem i liczą się do celu.</p>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      ...(x.zmieniona ? [{ napis: 'Wróć do stałego dnia', klik: z => zapisz(z, null, 'Przywrócono stały dzień') }] : []),
      { napis: 'Zapisz', klasa: 'glowny', klik: z => zapisz(z, val('dd-dzien'), 'Zmieniono dzień trasy') },
    ],
  });
}

async function oknoDosprzedazy(t) {
  await spKlienci(); await spOsoby();
  const m = t ? { nazwa: t.nazwa, dzien: t.dzien_trasy, dni: new Set(t.dni_telefonow), klienci: t.klienci.map(k => Object.assign({}, k, { dni: spLista(k, 'dni').slice() })) }
    : { nazwa: '', dzien: 4, dni: new Set([1, 2, 3]), klienci: [] };
  okno({
    tytul: t ? 'Trasa ' + t.nazwa : 'Nowa trasa dosprzedażowa',
    szerokie: true,
    tresc: `
      <div class="dwie"><label>Nazwa trasy<input id="dt-nazwa" maxlength="80" placeholder="np. Leszno" value="${escHtml(m.nazwa)}"></label>
        <label>Dzień trasy<select id="dt-dzien">${spOpcje(SP_DNI_PELNE, m.dzien)}</select></label></div>
      <div class="sp-pole-dni"><span id="dt-dni-n">Dni telefonów (przed trasą)</span><div class="chipy" role="group" aria-labelledby="dt-dni-n" id="dt-dni"></div></div>
      <label>Kto dzwoni<select id="dt-osoba">${spOpcjeOsob(t ? t.handlowiec : '', '— wybierz —')}</select></label>
      <label>Cel / produkt <span class="slaby">(opcjonalnie — osoba dzwoniąca zobaczy to przy telefonie)</span><input id="dt-cel" maxlength="300" placeholder="np. okucia, nowe dekory" value="${escHtml((t && t.cel) || '')}"></label>
      ${t ? `<label class="plaska"><input type="checkbox" id="dt-aktywna" ${t.aktywna ? 'checked' : ''}> Trasa działa (odznacz, żeby nie zakładać nowych telefonów)</label>` : ''}
      <section class="sp-dosp-klienci"><h3 id="dt-ile"></h3>
        <label>Dodaj klienta<input type="search" id="dt-klient" autocomplete="off" placeholder="nazwa albo miejscowość"></label>
        <div class="sp-lista" id="dt-wyniki" aria-live="polite"></div><h4>Na trasie</h4><div class="sp-lista" id="dt-klienci"></div>
        </section>
      <details class="sp-dosp-klienci" id="dt-podpowiedz"><summary>Podpowiedz klientów z okolicy</summary>
        <label>Przez miejscowości <span class="slaby">(opcjonalnie, po kolei; puste = z nazwy trasy)</span><input id="dt-przez" placeholder="np. Leszno, Rydzyna, Gostyń"></label>
        <label class="plaska"><input type="checkbox" id="dt-bez-okuc"> Ukryj klientów, którzy już kupują okucia</label>
        <div class="sp-dosp-dodaj"><label>Odległość w linii prostej<select id="dt-km">${spOpcje([[10, 'do 10 km'], [20, 'do 20 km'], [30, 'do 30 km'], [50, 'do 50 km']], 20)}</select></label>
          <button type="button" class="maly" id="dt-szukaj">Pokaż</button></div><div id="dt-blisko"></div></details>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Zapisz', klasa: 'glowny', klik: async z => {
        const dane = { nazwa: val('dt-nazwa').trim(), dzien_trasy: m.dzien, dni_telefonow: [...m.dni].sort(), handlowiec: Number(val('dt-osoba')) || null,
                       cel: val('dt-cel').trim(),
                       klienci: m.klienci.map(k => ({ id: k.id, handlowiec: k.handlowiec || null, dni: spLista(k, 'dni') })) };
        if (!dane.nazwa) return komunikat('Podaj nazwę trasy, np. Leszno', 'blad');
        if (!m.dni.size) return komunikat('Wybierz co najmniej jeden dzień telefonów', 'blad');
        if (!dane.handlowiec) return komunikat('Wybierz, kto dzwoni', 'blad');
        if (!m.klienci.length) return komunikat('Dodaj co najmniej jednego klienta', 'blad');
        if (t) dane.aktywna = document.getElementById('dt-aktywna').checked ? 1 : 0;
        const w = await sprobuj(() => SP.post('/dosprzedaz' + (t ? '/' + t.id : ''), dane));
        if (!w) return;
        komunikat(w.zalozone ? `Zapisano — ${spIle(w.zalozone, 'telefon czeka', 'telefony czekają', 'telefonów czeka')} w Zadaniach` : 'Zapisano', 'ok');
        z(); spOdswiez();
      } },
    ],
    poOtwarciu: pole => {
      const el = id => pole.querySelector('#' + id);
      const dni = () => {
        m.dni.delete(m.dzien);                         // w dzień trasy już się nie dzwoni
        el('dt-dni').innerHTML = SP_DNI_PELNE.map(([n, d]) => `<button type="button" class="chip${m.dni.has(n) ? ' wybrany' : ''}" data-dt-dzien="${n}"
          aria-pressed="${m.dni.has(n)}" ${n === m.dzien ? 'disabled title="Dzień trasy"' : ''}>${escHtml(d)}</button>`).join('');
        pole.querySelectorAll('[data-dt-dzien]').forEach(b => b.onclick = () => {
          const n = Number(b.dataset.dtDzien);
          if (m.dni.has(n)) m.dni.delete(n); else m.dni.add(n);
          dni();
        });
      };
      const wlasne = k => {
        const imie = k.handlowiec ? spImie(k.handlowiec) || k.handlowiec_imie || '—' : '';
        const d = spLista(k, 'dni').filter(n => n !== m.dzien);
        return [imie ? 'dzwoni ' + imie : '', d.length ? 'telefon: ' + d.map(n => SP_DNI_KROTKO[n % 7]).join(', ') : ''].filter(Boolean).join(' · ');
      };
      const klienci = () => {
        el('dt-ile').textContent = `Klienci trasy — cel tygodnia: ${spIle(m.klienci.filter(k => k.aktywny !== 0).length, 'rozmowa', 'rozmowy', 'rozmów')}`;
        el('dt-klienci').innerHTML = m.klienci.length ? m.klienci.map(k => `<div class="sp-wiersz"><span class="sp-srodek"><span class="sp-tytul">${escHtml(k.nazwa)}</span>
          <span class="sp-opis">${escHtml([k.miasto, k.aktywny === 0 ? 'w archiwum — bez telefonów' : '', wlasne(k)].filter(Boolean).join(' · '))}</span></span>
          <button type="button" class="maly" data-dt-kto="${escHtml(k.id)}" aria-label="${escHtml('Kto i kiedy dzwoni: ' + k.nazwa)}">Kto i kiedy</button>
          <button type="button" class="ikona-btn" data-dt-usun="${escHtml(k.id)}" aria-label="${escHtml('Usuń z trasy: ' + k.nazwa)}">${ikonka('kosz')}</button></div>`).join('')
          : '<p class="male slaby">Jeszcze nikogo — wpisz nazwę albo miejscowość i dodaj klientów.</p>';
        pole.querySelectorAll('[data-dt-kto]').forEach(b => b.onclick = () => {
          const w = b.closest('.sp-wiersz'), k = m.klienci.find(x => String(x.id) === b.dataset.dtKto);
          if (w.nextElementSibling && w.nextElementSibling.matches('.sp-dosp-wlasne')) return klienci();
          const e = document.createElement('div');
          e.className = 'sp-dosp-wlasne';
          const rys = () => {
            e.innerHTML = `<label>Kto dzwoni<select>${spOpcjeOsob(k.handlowiec || '', 'jak cała trasa')}</select></label>
              <div class="chipy" role="group" aria-label="Dni telefonów do tego klienta (nic nie zaznaczone = jak cała trasa)">${SP_DNI_PELNE.filter(([n]) => n !== m.dzien).map(([n, d]) =>
                `<button type="button" class="chip${k.dni.includes(n) ? ' wybrany' : ''}" data-n="${n}" aria-pressed="${k.dni.includes(n)}">${escHtml(d)}</button>`).join('')}</div>
              <p class="male slaby">Bez zaznaczonych dni — dni telefonów jak cała trasa.</p>`;
            const opis = () => { w.querySelector('.sp-opis').textContent = [k.miasto, wlasne(k)].filter(Boolean).join(' · '); };
            e.querySelector('select').onchange = x => { k.handlowiec = Number(x.target.value) || null; opis(); };
            e.querySelectorAll('[data-n]').forEach(c => c.onclick = () => {
              const n = Number(c.dataset.n);
              k.dni = k.dni.includes(n) ? k.dni.filter(x => x !== n) : k.dni.concat(n).sort();
              opis(); rys();
            });
          };
          rys();
          w.after(e);
        });
        pole.querySelectorAll('[data-dt-usun]').forEach(b => b.onclick = () => { m.klienci = m.klienci.filter(k => String(k.id) !== b.dataset.dtUsun); klienci(); wyniki(); });
      };
      const dodaj = k => { if (!m.klienci.some(x => String(x.id) === String(k.id))) m.klienci.push(Object.assign({}, k, { handlowiec: null, dni: [] })); klienci(); };
      el('dt-dzien').onchange = () => { m.dzien = Number(el('dt-dzien').value); dni(); };
      // Szef Sprzedaży 28.12: klientów trasy wybiera się ręcznie. Pole zostaje po dodaniu — z jednej miejscowości dodaje się kilku.
      const wyniki = () => {
        const slowa = spBezOgonkow(el('dt-klient').value).split(/\s+/).filter(Boolean);
        const naTrasie = new Set(m.klienci.map(k => String(k.id)));
        const pasuja = slowa.length ? (stan._spKlienci || []).filter(k => { const n = spBezOgonkow(k.nazwa + ' ' + (k.miasto || '')); return slowa.every(s => n.includes(s)); }) : [];
        const lista = pasuja.filter(k => !naTrasie.has(String(k.id)));
        el('dt-wyniki').innerHTML = !slowa.length ? '' : !lista.length
          ? `<p class="male slaby">${pasuja.length ? 'Wszyscy pasujący klienci są już na trasie.' : 'Nie ma takiego klienta. Nowego dodasz na ekranie Klienci.'}</p>`
          : lista.slice(0, 8).map(k => `<div class="sp-wiersz"><span class="sp-srodek"><span class="sp-tytul">${escHtml(k.nazwa)}</span><span class="sp-opis">${escHtml(k.miasto || '')}</span></span>
            <button type="button" class="maly" data-dt-dodaj="${escHtml(k.id)}">Dodaj</button></div>`).join('')
            + (lista.length > 8 ? `<p class="male slaby">${escHtml(`Pasuje jeszcze ${lista.length - 8} — wpisz więcej liter.`)}</p>` : '');
        pole.querySelectorAll('[data-dt-dodaj]').forEach(b => b.onclick = () => { dodaj(lista.find(k => String(k.id) === b.dataset.dtDodaj)); wyniki(); });
      };
      el('dt-klient').oninput = wyniki;
      el('dt-klient').onkeydown = e => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const b = pole.querySelector('[data-dt-dodaj]');
        if (b) b.click();
      };
      el('dt-szukaj').onclick = async () => {
        const w = await sprobuj(() => SP.get('/dosprzedaz/w-poblizu?' + new URLSearchParams({ nazwa: val('dt-nazwa'), przez: val('dt-przez'), km: val('dt-km'), klienci: m.klienci.map(k => k.id).join(',') })));
        if (!w) return;
        const bezOkuc = el('dt-bez-okuc').checked;
        const lista = spLista(w, 'klienci').filter(k => !bezOkuc || k.okucia !== true);
        const nieznane = spLista(w, 'nieznane').length ? `<p class="male slaby">${escHtml('Nie znam położenia: ' + w.nieznane.join(', ') + ' (nie ma tam klienta z miejscem na mapie).')}</p>` : '';
        el('dt-blisko').innerHTML = nieznane + (!w.srodek ? '<p class="male slaby">Wpisz w nazwie trasy miejscowość, w której masz klienta, albo dodaj najpierw jednego klienta ręcznie.</p>'
          : !lista.length ? `<p class="male slaby">${escHtml('Nie ma innych klientów w tej odległości od: ' + w.srodek + '.')}</p>`
          : `<p class="male slaby">${escHtml('Odległość od: ' + w.srodek + '.')}</p><div class="sp-lista">${lista.map(k => `<div class="sp-wiersz"><span class="sp-srodek">
            <span class="sp-tytul">${escHtml(k.nazwa)}</span><span class="sp-opis">${escHtml([k.miasto, spKpiLiczba(k.km) + ' km', k.opiekun_imie ? 'opiekun: ' + k.opiekun_imie : '',
              k.obrot != null ? 'obrót 12 mies.: ' + spZl(k.obrot) : '', k.okucia === true ? 'kupuje okucia' : k.okucia === false ? 'nie kupuje okuć' : '',
              k.ostatni_kontakt ? 'ostatni kontakt ' + spData(k.ostatni_kontakt) : 'bez kontaktu w historii', k.trasy ? 'jest już na trasie: ' + k.trasy : ''].filter(Boolean).join(' · '))}</span></span>
            <button type="button" class="maly" data-dt-blisko="${escHtml(k.id)}">Dodaj</button></div>`).join('')}</div>`);
        pole.querySelectorAll('[data-dt-blisko]').forEach(b => b.onclick = () => {
          dodaj(lista.find(k => String(k.id) === b.dataset.dtBlisko));
          b.closest('.sp-wiersz').remove();
        });
      };
      dni(); klienci();
    },
  });
}

/* ================================================================== WIZYTY (Wyjazdy) */

async function rysujWizyty(pole, p) {
  const zespol = spWidziWszystkich();
  // 16.12: każdy widzi wizyty wszystkich; handlowiec i przedstawiciel zaczynają od swoich (filtr „Osoba”).
  const f = Object.assign({ tryb: 'dzien', dzien: dzisiaj(), osoba: spWidziZespol() ? '' : String(spJa()), klient: '' }, stan._spFiltrWizyt || {}, p.filtr || {});
  stan._spFiltrWizyt = f;
  const q = new URLSearchParams();
  if (f.osoba && zespol) q.set('osoba', f.osoba);
  if (f.tryb === 'dzien') q.set('dzien', f.dzien);
  else if (f.tryb === 'tydzien') { q.set('od', spPoniedzialek(f.dzien)); q.set('do', spPrzesun(spPoniedzialek(f.dzien), 6)); }
  else q.set('zalegle', '1');   // §7.3: wszystkie niezamknięte z przeszłości (serwer), bez okna 60 dni
  let lista;
  try { lista = spLista(await SP.get('/wizyty?' + q), 'wizyty'); } catch (e) { return spPokazBlad(pole, e); }
  const klienci = await spKlienci();
  spZapamietaj([], lista);
  const fraza = f.klient.toLowerCase();
  const w = lista.filter(v => !fraza || String(v.klient_nazwa || '').toLowerCase().includes(fraza))
    .filter(v => f.tryb !== 'zalegle' || (v.dzien < dzisiaj() && v.stan !== 'zrobiona' && v.stan !== 'odwolana'))
    .sort((a, b) => String(a.dzien).localeCompare(String(b.dzien)) || (a.kolejnosc || 0) - (b.kolejnosc || 0));
  const mojeDnia = f.tryb === 'dzien' && (!zespol || String(f.osoba) === String(spJa()));
  // 15.12 (CRM „Trasa w Mapach”): trasa całego dnia jednej osoby w Mapach Google, punkty w kolejności godzin.
  const trasaDnia = f.tryb === 'dzien' && new Set(w.map(v => String(v.osoba))).size === 1 ? spTrasaWMapach(w) : null;
  pole.innerHTML = `
    <div class="pasek-narzedzi sp-pasek">
      ${spChipy([['dzien', 'Według daty'], ['tydzien', 'Tydzień'], ['zalegle', 'Zaległe']], f.tryb, 'data-sp-tryb', 'Widok wizyt')}
      ${spMozeZmieniac() ? '<button type="button" class="glowny" id="sp-nowa-wizyta">+ Dodaj wizytę</button>' : ''}
    </div>
    ${f.tryb !== 'zalegle' ? `<div class="pasek-narzedzi pasek-dnia">
      <label class="pole-dnia">Dzień<input type="date" id="sp-w-dzien" value="${escHtml(f.dzien)}"></label>
      ${nawigacjaOkresu({ wstecz: 'sp-w-wstecz', srodek: 'sp-w-dzis', dalej: 'sp-w-dalej' }, f.tryb === 'tydzien' ? 'tydzień' : 'dzień', 'Dziś', f.dzien === dzisiaj())}
      ${trasaDnia ? `<a class="sp-trasa-map do-prawej" id="sp-trasa-map" href="${escHtml(trasaDnia.adres)}" target="_blank" rel="noopener"
        title="${escHtml(trasaDnia.opis)}">${ikonka('mapa')}Trasa w Mapach</a>` : ''}
    </div>` : ''}
    <div class="filtry-listy" role="group" aria-label="Filtry wizyt"><div class="filtry-pasek">
      ${zespol ? `<label${f.osoba ? ' class="filtr-aktywny"' : ''}>Osoba<select data-sp-fw="osoba">${spOpcjeOsob(f.osoba, 'Wszyscy')}</select></label>` : ''}
      <label>Klient<input type="search" data-sp-fw="klient" value="${escHtml(f.klient)}" placeholder="część nazwy" autocomplete="off" list="sp-w-klienci"></label>
      <datalist id="sp-w-klienci">${klienci.map(k => `<option value="${escHtml(k.nazwa)}">`).join('')}</datalist>
    </div></div>
    ${w.length ? `<div class="sp-lista">${w.map((v, i) => `<div class="sp-wizyta-wiersz">${spWierszWizyty(v, f.tryb === 'dzien' ? i + 1 : null,
      { bezDnia: f.tryb === 'dzien', bezOsoby: !zespol })}${
      // W22: strzałki przy KAŻDYM wierszu dnia (nieaktywne przy wizycie już zaczętej) — wiersze mają równą szerokość.
      // 16.12: przy jednej wizycie dnia strzałek nie ma (obie byłyby nieaktywne i zwężały kartę na telefonie).
      mojeDnia && spMozeZmieniac() && w.length > 1 ? `<span class="sp-kolejnosc">
        <button type="button" class="ikona-btn" data-sp-wyzej="${escHtml(v.id)}" aria-label="Wyżej" title="Wyżej" ${i && v.stan === 'planowana' ? '' : 'disabled'}>${ikonka('strzalka-gora')}</button>
        <button type="button" class="ikona-btn" data-sp-nizej="${escHtml(v.id)}" aria-label="Niżej" title="Niżej" ${i < w.length - 1 && v.stan === 'planowana' ? '' : 'disabled'}>${ikonka('strzalka-dol')}</button></span>` : ''}</div>`).join('')}</div>`
      : spPusto(f.tryb === 'zalegle' ? 'Brak zaległych wizyt.' : f.tryb === 'dzien' ? `Brak zaplanowanych wizyt na ${spDzienKrotko(f.dzien)}`
        : 'Brak wizyt w tym tygodniu.')}
    ${!zespol ? '<p class="male slaby">Wizyty zaplanowane przez Szefa Sprzedaży też są na tej liście.</p>' : ''}`;
  const ustaw = zm => pokazEkran(stan.ekran, Object.assign({}, p, { filtr: Object.assign(f, zm) }));
  pole.querySelectorAll('[data-sp-tryb]').forEach(b => b.onclick = () => ustaw({ tryb: b.dataset.spTryb }));
  const krok = f.tryb === 'tydzien' ? 7 : 1;
  const el = id => pole.querySelector(id);
  if (el('#sp-w-dzien')) {
    el('#sp-w-dzien').onchange = e => ustaw({ dzien: e.target.value || dzisiaj() });
    el('#sp-w-wstecz').onclick = () => ustaw({ dzien: spPrzesun(f.dzien, -krok) });
    el('#sp-w-dalej').onclick = () => ustaw({ dzien: spPrzesun(f.dzien, krok) });
    el('#sp-w-dzis').onclick = () => ustaw({ dzien: dzisiaj() });
  }
  pole.querySelectorAll('[data-sp-fw]').forEach(x => {
    if (x.tagName === 'INPUT') x.onchange = () => ustaw({ [x.dataset.spFw]: x.value });
    else x.onchange = () => ustaw({ [x.dataset.spFw]: x.value });
  });
  const przenies = async (id, o) => {
    const i = w.findIndex(v => String(v.id) === String(id));
    const j = i + o;
    if (i < 0 || j < 0 || j >= w.length) return;
    const kolejnosc = w.map(v => v.id);
    [kolejnosc[i], kolejnosc[j]] = [kolejnosc[j], kolejnosc[i]];
    const ok = await sprobuj(() => Promise.all(kolejnosc.map((vid, k) => SP.put('/wizyty/' + vid, { kolejnosc: k + 1 }))));
    if (ok) spOdswiez();
  };
  pole.querySelectorAll('[data-sp-wyzej]').forEach(b => b.onclick = () => przenies(b.dataset.spWyzej, -1));
  pole.querySelectorAll('[data-sp-nizej]').forEach(b => b.onclick = () => przenies(b.dataset.spNizej, 1));
  const nowa = el('#sp-nowa-wizyta');
  if (nowa) nowa.onclick = () => oknoNowejWizyty(f.dzien, spSzef() && f.osoba ? f.osoba : spJa());   // 16.12: wizytę innej osobie planuje tylko Szef
  spPodepnijListy(pole);
}

/* Link „Trasa w Mapach” (Mapy Google, trasa z bieżącego miejsca): wizyty dnia bez odwołanych, po godzinie (bez godziny — po
   kolejności dnia). Punkt = współrzędne klienta albo jego adres; bez nazw firm i osób w adresie (jak „Nawiguj” jednej wizyty).
   Mapy przyjmują cel + do 9 punktów pośrednich — przy większej liczbie link prowadzi przez pierwsze 10, opis to mówi. */
function spTrasaWMapach(wizyty) {
  const punkty = wizyty.filter(v => v.stan !== 'odwolana')
    .slice().sort((a, b) => String(a.godzina || '99:99').localeCompare(String(b.godzina || '99:99')) || (a.kolejnosc || 0) - (b.kolejnosc || 0))
    .map(v => (v.lat != null && v.lon != null ? `${v.lat},${v.lon}` : [v.ulica, [v.kod, v.miasto].filter(Boolean).join(' ')].filter(Boolean).join(', ')))
    .filter(Boolean);
  if (!punkty.length) return null;
  const wziete = punkty.slice(0, 10);
  const cel = wziete[wziete.length - 1];
  const posrednie = wziete.slice(0, -1);
  return { adres: 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + encodeURIComponent(cel)
    + (posrednie.length ? '&waypoints=' + encodeURIComponent(posrednie.join('|')) : ''),
           opis: punkty.length > 10 ? `Mapy Google prowadzą przez 10 pierwszych z ${punkty.length} wizyt dnia` : `Trasa dnia w Mapach Google: ${spIle(punkty.length, 'wizyta', 'wizyty', 'wizyt')}` };
}

/* o.zadanie — wyjazd z Zadań („Zaplanuj wizytę”, luki CRM 15.12): klient stały (ten z zadania), cel podpowiada temat, serwer
   wiąże wizytę z zadaniem (`zadanie`) i ustawia mu dzień; „Zakończ wizytę” zamknie wtedy także zadanie. Kto jedzie — Szef
   wybiera (domyślnie osoba z zadania), handlowiec i przedstawiciel planują siebie. */
async function oknoNowejWizyty(dzien, osoba, klient, o) {
  await spKlienci(); await spOsoby();
  const zad = o && o.zadanie ? o.zadanie : null;
  okno({
    tytul: zad ? 'Zaplanuj wizytę' : 'Nowa wizyta',
    tresc: `${zad ? `<label>Klient<input id="nw-klient-staly" value="${escHtml(zad.klient_nazwa || '')}" disabled></label>
        <p class="male slaby">Z wyjazdu: ${escHtml(zad.temat || '')}</p>` : spPoleKlienta('nw-klient', klient)}
      <div class="dwie"><label>Dzień<input type="date" id="nw-dzien" value="${escHtml(dzien || dzisiaj())}"></label>
        <label>Godzina (opcjonalnie)<input type="time" id="nw-godzina"></label></div>
      ${spWidziZespol() ? `<label>Kto jedzie<select id="nw-osoba" ${spSzef() ? '' : 'disabled'}>${spOpcjeOsob(osoba, '— wybierz —')}</select></label>` : ''}
      <label>Cel wizyty<input id="nw-cel" value="${escHtml(zad ? zad.temat || '' : '')}" placeholder="np. prezentacja frontów, odbiór zamówienia"></label>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: zad ? 'Zaplanuj wizytę' : 'Zapisz', klasa: 'glowny', klik: async z => {
        const k = zad ? { id: zad.klient } : spKlientZPola('nw-klient');
        if (!k) return komunikat('Wybierz klienta z listy', 'blad');
        const dane = { klient: k.id, dzien: val('nw-dzien') || dzisiaj(), godzina: val('nw-godzina') || null, cel: val('nw-cel') };
        if (zad) dane.zadanie = zad.id;
        const os = document.getElementById('nw-osoba');
        if (os && !os.disabled) { if (!os.value) return komunikat('Wybierz, kto jedzie', 'blad'); dane.osoba = Number(os.value); }
        const w = await sprobuj(() => SP.post('/wizyty', dane), zad ? 'Wizyta zaplanowana' : 'Wizyta dodana');
        if (w) { z(); spOdswiez(); }
      } },
    ],
  });
}

function spLinkNawigacji(v) {
  if (v.lat != null && v.lon != null) return 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + encodeURIComponent(v.lat + ',' + v.lon);
  return linkNawigacji({ klient_nazwa: v.klient_nazwa || '', ulica: v.ulica, kod: v.kod, miasto: v.miasto });
}

async function oknoWizyty(id) {
  // Luki CRM 15.12: rekord z serwera (GET /wizyty/<id>, §7.1) — także z powiadomienia i z okna zadania.
  const v = await spPobierzWizyte(id);
  if (!v) return komunikat('Nie udało się wczytać wizyty — sprawdź połączenie i spróbuj jeszcze raz', 'blad');
  const moja = String(v.osoba) === String(spJa());
  const mozna = spMozeZmieniac() && (moja || spSzef());
  const [napis, klasa] = SP_STAN_WIZYTY[v.stan] || [v.stan || '', 'p-oczekuje'];
  const tel = String(v.telefon || '').replace(/\s/g, '');
  okno({
    tytul: v.klient_nazwa || 'Wizyta',
    tresc: `<p><span class="plakietka ${klasa}">${escHtml(napis)}</span> ${escHtml([spData(v.dzien), v.godzina, spPole(v, 'osoba_imie')].filter(Boolean).join(' · '))}</p>
      ${v.cel ? `<p>${ikonka('notatka')}${escHtml(v.cel)}</p>` : ''}
      <p>${adresHtml(v) || '<i>brak adresu</i>'}</p>
      <div class="np-przyciski${tel ? '' : ' np-bez-telefonu'}">
        <a class="np-odnosnik" href="${spLinkNawigacji(v)}" target="_blank" rel="noopener">${ikonka('mapa')}Nawiguj</a>
        ${tel ? `<a class="np-odnosnik" href="tel:${escHtml(tel)}">${ikonka('telefon-sluchawka')}Zadzwoń</a>` : ''}
      </div>
      ${v.stan === 'zrobiona' ? `<p class="male">${escHtml([v.kpi_na_miejscu ? 'Klient na miejscu' : 'Klienta nie było', v.kpi_oferta ? 'oferta wysłana' : 'bez oferty',
        v.kpi_zamowienie ? 'złożył zamówienie' : ''].filter(Boolean).join(' · '))}</p>` : ''}
      ${v.notatka ? `<div class="wstega info">${escHtml(v.notatka)}</div>` : ''}`,
    przyciski: [{ napis: 'Zamknij', klik: z => z() }].concat(mozna && v.stan === 'planowana' ? [
      { napis: 'Odwołaj', klik: async z => {
        if (!await potwierdz('Odwołać wizytę?', 'Wizyta zostanie na liście jako odwołana.', { tak: 'Odwołaj', nie: 'Zostaw' })) return;
        const w = await spZapisTerenowy('POST', `/wizyty/${v.id}/stan`, { stan: 'odwolana' }, 'Odwołana', 'Wizyta odwołana');
        if (w) { z(); spOdswiez(); }
      } },
      { napis: 'Na miejscu', klasa: 'glowny', klik: async z => { z(); await spNaMiejscu(v); } },
    ] : mozna && v.stan === 'na_miejscu' ? [{ napis: 'Zakończ wizytę', klasa: 'glowny', klik: z => { z(); oknoZakonczeniaWizyty(v); } }]
      : mozna && v.stan === 'zrobiona' && spMoznaUzupelnic(v.dzien) ? [{ napis: 'Uzupełnij wynik', klasa: 'glowny', klik: z => { z(); oknoUzupelnieniaWyniku(v, 'wizyty'); } }] : []),
  });
}

async function spNaMiejscu(v) {
  const w = await spZapisTerenowy('POST', `/wizyty/${v.id}/stan`, { stan: 'na_miejscu' }, 'Na miejscu', 'Na miejscu: ' + (v.klient_nazwa || ''));
  if (w) spOdswiez();
}

/* Zakończenie wizyty (§8 Wyjazdy): Klient na miejscu (tak/nie), Wysłano ofertę, Złożył zamówienie, notatka (dyktowanie), krok. */
function oknoZakonczeniaWizyty(v) {
  const wybor = { na_miejscu: 1, oferta: 0, zamowienie: 0 };
  const taknie = (klucz, napis) => `<div class="sp-taknie" role="group" aria-label="${escHtml(napis)}"><span>${escHtml(napis)}</span>
    <button type="button" class="chip${wybor[klucz] ? ' wybrany' : ''}" aria-pressed="${!!wybor[klucz]}" data-tn="${klucz}" data-w="1">Tak</button>
    <button type="button" class="chip${wybor[klucz] ? '' : ' wybrany'}" aria-pressed="${!wybor[klucz]}" data-tn="${klucz}" data-w="0">Nie</button></div>`;
  okno({
    tytul: 'Zakończ wizytę — ' + (v.klient_nazwa || ''),
    tresc: `${taknie('na_miejscu', 'Klient na miejscu')}${taknie('oferta', 'Wysłano ofertę')}${taknie('zamowienie', 'Złożył zamówienie')}
      <label>Notatka z wizyty<textarea id="zw-notatka" placeholder="co ustaliliście, co dalej"></textarea></label>
      ${spPrzyciskDyktowania('zw-notatka')}
      <div class="dwie"><label>Następny krok<input id="zw-krok"></label><label>Kiedy<input type="date" id="zw-dzien"></label></div>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => { spZatrzymajDyktowanie(); z(); } },
      { napis: 'Zakończ wizytę', klasa: 'glowny', klik: async z => {
        spZatrzymajDyktowanie();
        const dane = { stan: 'zrobiona', kpi_na_miejscu: wybor.na_miejscu, kpi_oferta: wybor.oferta,
                       kpi_zamowienie: wybor.zamowienie, notatka: val('zw-notatka') };
        const krok = val('zw-krok');
        const w = await spZapisTerenowy('POST', `/wizyty/${v.id}/stan`, dane, 'Wizyta zakończona', 'Koniec wizyty: ' + (v.klient_nazwa || ''));
        // Następny krok idzie do historii klienta (serwer z nastepny_termin ustawia krok szansy).
        if (w && krok) await spZapisTerenowy('POST', `/klienci/${v.klient}/historia`,
          { typ: 'notatka', tresc: 'Następny krok po wizycie', nastepny_krok: krok, nastepny_termin: val('zw-dzien') || null }, '', 'Następny krok');
        if (w) { z(); spOdswiez(); }
      } },
    ],
    poOtwarciu: pole => {
      spPodepnijDyktowanie(pole);
      pole.querySelectorAll('[data-tn]').forEach(b => b.onclick = () => {
        wybor[b.dataset.tn] = Number(b.dataset.w);
        pole.querySelectorAll(`[data-tn="${b.dataset.tn}"]`).forEach(x => {
          const jest = x === b;
          x.classList.toggle('wybrany', jest);
          x.setAttribute('aria-pressed', String(jest));
        });
      });
    },
  });
}

/* ================================================================== PRZEDSTAWICIEL — DZIŚ */

async function rysujDzienPrzedstawiciela(pole) {
  let d;
  try { d = await SP.get('/start'); } catch (e) { return spPokazBlad(pole, e); }
  spOdswiezLiczbyMenu({ dane: d });
  const ja = d.ja || {};
  const wizyty = spLista(ja, 'wizyty_dzis').slice().sort((a, b) => (a.kolejnosc || 0) - (b.kolejnosc || 0));
  const zadania = spLista(ja, 'zadania_dzis').concat(spLista(ja, 'zalegle'));
  spZapamietaj(zadania, wizyty);
  const nast = wizyty.find(v => v.stan === 'na_miejscu') || wizyty.find(v => v.stan === 'planowana');
  const tel = nast ? String(nast.telefon || '').replace(/\s/g, '') : '';
  const zrobione = wizyty.filter(v => v.stan === 'zrobiona').length;
  pole.innerHTML = `
    <div class="pasek-narzedzi sp-akcje"><span class="przelacznik-widoku" role="group" aria-label="Widok">
      <button type="button" aria-pressed="true">Ja</button>
      <button type="button" data-sp-zespol aria-pressed="false">Zespół</button></span></div>
    ${nast ? `<div class="karta scisla nastepny-punkt sp-nastepna" data-sp-nast="${escHtml(nast.id)}">
      <div class="np-naglowek">${nast.stan === 'na_miejscu' ? 'Jesteś na miejscu' : 'Następna wizyta'} · ${wizyty.indexOf(nast) + 1} z ${wizyty.length}</div>
      <button type="button" class="np-nazwa" data-sp-wizyta="${escHtml(nast.id)}">${escHtml(nast.klient_nazwa || '')}</button>
      <div class="np-adres">${adresHtml(nast) || '<i>brak adresu</i>'}</div>
      ${nast.godzina || nast.cel ? `<div class="dopiski np-dopiski">${nast.godzina ? `<span class="dopis">${ikonka('zegar')}${escHtml(nast.godzina)}</span>` : ''}${
        nast.cel ? `<span class="dopis">${ikonka('notatka')}${escHtml(nast.cel)}</span>` : ''}</div>` : ''}
      <div class="np-przyciski">
        <a class="np-odnosnik" id="sp-nawiguj" href="${spLinkNawigacji(nast)}" target="_blank" rel="noopener">${ikonka('mapa')}Nawiguj</a>
        ${tel ? `<a class="np-odnosnik" href="tel:${escHtml(tel)}">${ikonka('telefon-sluchawka')}Zadzwoń</a>` : ''}
        ${nast.stan === 'na_miejscu' ? `<button type="button" class="zielony" id="sp-zakoncz">${ikonka('haczyk')}Zakończ wizytę</button>`
          : `<button type="button" class="zielony" id="sp-na-miejscu">${ikonka('znacznik-miejsca')}Na miejscu</button>`}
      </div></div>`
      : `<div class="karta">${spPusto(wizyty.length ? `Wszystkie wizyty dnia zakończone (${zrobione}).` : 'Na dziś nie ma zaplanowanych wizyt — dodaj je w „Wizyty”.')}</div>`}
    <div class="przyciski sp-akcje sp-para">
      <button type="button" class="glowny" id="sp-zamowienie">+ Zamówienie / zapytanie</button>
      <button type="button" id="sp-kontakt">${ikonka('glos')}Zarejestruj kontakt</button>
    </div>
    ${wizyty.length ? `<section class="karta"><h2>Wizyty dziś${spLicznikNaglowka(`${zrobione} z ${wizyty.length}`)}</h2>
      <div class="sp-lista">${wizyty.map((v, i) => spWierszWizyty(v, i + 1, { bezDnia: true, bezOsoby: true })).join('')}</div></section>` : ''}
    ${zadania.length ? `<section class="karta"><h2>Zadania${spLiczbaAlarmu(spLista(ja, 'zalegle').length, 'Zadania po terminie')}</h2>
      <div class="sp-lista">${spNajpierwPilne(zadania, spPoziomZadania).map(z => spWierszZadania(z)).join('')}</div></section>` : ''}`;
  const zak = pole.querySelector('#sp-zakoncz');
  if (zak) zak.onclick = () => oknoZakonczeniaWizyty(nast);
  const nm = pole.querySelector('#sp-na-miejscu');
  if (nm) nm.onclick = () => spNaMiejscu(nast);
  pole.querySelector('#sp-zamowienie').onclick = () => oknoZamowienia(nast ? nast.klient : null);
  pole.querySelector('#sp-kontakt').onclick = () => oknoKontaktu(nast ? nast.klient : null);
  pole.querySelector('[data-sp-zespol]').onclick = () => pokazEkran(stan.ekran, { widok: 'zespol' });
  spPodepnijListy(pole);
}

/* Zamówienie / zapytanie od przedstawiciela → do Spedytora jako „Do zaplanowania”. */
async function oknoZamowienia(klient) {
  await spKlienci();
  okno({
    tytul: 'Zamówienie do biura',
    tresc: `${spChipy([['zamowienie', 'Zamówienie'], ['zapytanie', 'Zapytanie']], 'zamowienie', 'data-zm-rodzaj', 'Rodzaj')}
      ${spPoleKlienta('zm-klient', klient)}
      <label>Co zamawia<textarea id="zm-tresc" placeholder="np. płyta 18 mm biała 20 szt., obrzeże"></textarea></label>
      ${spPrzyciskDyktowania('zm-tresc')}
      <div class="dwie"><label>Towar (krótko, do trasy)<input id="zm-towar"></label>
        <label>Dostawa najlepiej<input type="date" id="zm-dzien"></label></div>
      <p class="male slaby">Trafi do Spedytora na Pulpit („Do zaplanowania”) — on wstawi dostawę do trasy.</p>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => { spZatrzymajDyktowanie(); z(); } },
      { napis: 'Wyślij do biura', klasa: 'glowny', klik: async z => {
        const k = spKlientZPola('zm-klient');
        if (!k) return komunikat('Wybierz klienta z listy', 'blad');
        const rodzaj = (document.querySelector('[data-zm-rodzaj].wybrany') || {}).dataset;
        const dane = { rodzaj: rodzaj ? rodzaj.zmRodzaj : 'zamowienie', klient: k.id, tresc: val('zm-tresc'), towar: val('zm-towar'),
                       dzien_pref: val('zm-dzien') || null };
        if (!dane.tresc) return komunikat('Opisz zamówienie', 'blad');
        spZatrzymajDyktowanie();
        const w = await spZapisTerenowy('POST', '/zamowienia', dane, 'Wysłane do biura', 'Zamówienie: ' + k.nazwa);
        if (w) { z(); spOdswiez(); }
      } },
    ],
    poOtwarciu: pole => {
      spPodepnijDyktowanie(pole);
      pole.querySelectorAll('[data-zm-rodzaj]').forEach(b => b.onclick = () => pole.querySelectorAll('[data-zm-rodzaj]').forEach(x => {
        x.classList.toggle('wybrany', x === b); x.setAttribute('aria-pressed', String(x === b));
      }));
    },
  });
}

const SP_STAN_ZAMOWIENIA = { nowe: ['Czeka u Spedytora', 'p-uwaga'], zaplanowane: ['W trasie', 'p-w_toku'], odrzucone: ['Odrzucone', 'p-nieudane'] };
function spWierszZamowienia(z, akcje) {
  const [napis, klasa] = SP_STAN_ZAMOWIENIA[z.stan] || [z.stan || '', 'p-oczekuje'];
  // Hierarchia 15.12: odrzucone — pasek czerwony (pilne), czeka u Spedytora — bursztynowy (uwaga); napis stanu w plakietce.
  return `<div class="sp-wiersz${escHtml(spPoziomZamowienia(z) ? ' ' + spPoziomZamowienia(z) : '')}" data-sp-zam="${escHtml(z.id)}">
    <span class="sp-ikona" aria-hidden="true">${ikonka('paczka')}</span>
    <span class="sp-srodek">
      <span class="sp-tytul">${escHtml(z.klient_nazwa || '')} <span class="plakietka ${z.rodzaj === 'zapytanie' ? 'p-oczekuje' : 'p-planowana'}">${z.rodzaj === 'zapytanie' ? 'Zapytanie' : 'Zamówienie'}</span></span>
      <span class="sp-opis">${escHtml(z.tresc || '')}</span>
      <span class="sp-opis">${escHtml([z.towar, z.dzien_pref ? 'najlepiej ' + spData(z.dzien_pref) : '', spPole(z, 'autor_imie'), dataZGodzina(z.utworzono)].filter(Boolean).join(' · '))}</span>
      ${z.stan === 'odrzucone' && z.powod ? `<span class="sp-opis">${escHtml('Powód: ' + z.powod)}</span>` : ''}
      ${z.stan === 'zaplanowane' && z.trasa ? `<span class="sp-opis">wstawione do trasy Nr ${escHtml(String(z.trasa))}</span>` : ''}
    </span>
    <span class="sp-prawo">${akcje ? akcje : `<span class="plakietka ${klasa}">${escHtml(napis)}</span>`}</span>
  </div>`;
}

async function rysujZamowieniaPrzedstawiciela(pole) {
  let lista;
  try { lista = spLista(await SP.get('/zamowienia?stan=wszystkie'), 'zamowienia'); } catch (e) { return spPokazBlad(pole, e); }
  pole.innerHTML = `<div class="pasek-narzedzi"><button type="button" class="glowny" id="sp-zamowienie">+ Zamówienie / zapytanie</button></div>
    ${lista.length ? `<div class="sp-lista">${lista.map(z => spWierszZamowienia(z)).join('')}</div>` : spPusto('Jeszcze nic nie wysłano do biura.')}`;
  pole.querySelector('#sp-zamowienie').onclick = () => oknoZamowienia(null);
}

/* ================================================================== DOSTAWY KLIENTÓW (handlowiec) */

async function rysujDostawyKlientow(pole, p) {
  await spKlienci();
  pole.innerHTML = `<div class="karta">
      <p class="slaby">Kiedy przyjedzie dostawa — wybierz klienta. Widać dzień, okno godzin i stan dostawy.</p>
      ${spPoleKlienta('dk-klient', p.klient)}
      <div id="dk-wynik"></div></div>`;
  // W24: bez wybranego klienta — najbliższe dostawy MOICH klientów (serwer daje dostawy na klienta, więc pytamy o każdego
  // z moich, najwyżej 25 naraz; zaplanowane i w drodze od dziś, po dniu).
  const najblizsze = async wynik => {
    const moi = (stan._spKlienci || []).filter(spMoj).slice(0, 25);
    if (!moi.length) { wynik.innerHTML = spPusto('Nie masz jeszcze swoich klientów — wybierz klienta z listy.'); return; }
    wynik.innerHTML = '<div class="pusto">Wczytuję…</div>';
    const odp = await Promise.all(moi.map(k => SP.get('/dostawy-klienta/' + k.id)
      .then(d => spLista(d, 'dostawy').map(x => Object.assign({ klient_nazwa: k.nazwa }, x))).catch(() => [])));
    const lista = [].concat(...odp).filter(x => ['zaplanowana', 'w_drodze'].includes(x.stan || x.status) && String(x.dzien || x.data || '') >= dzisiaj())
      .sort((a, b) => String(a.dzien || a.data).localeCompare(String(b.dzien || b.data)) || String(a.okno_od || '').localeCompare(String(b.okno_od || '')));
    if (!wynik.isConnected) return;
    wynik.innerHTML = `<h3 class="sp-sekcja">${ikonka('ciezarowka')}Najbliższe dostawy moich klientów</h3>`
      + (lista.length ? spDostawyHtml(lista, true) : spPusto('Twoi klienci nie mają teraz zaplanowanych dostaw.'));
  };
  const pokaz = async () => {
    const k = spKlientZPola('dk-klient');
    const wynik = pole.querySelector('#dk-wynik');
    if (!k) { await najblizsze(wynik); return; }
    wynik.innerHTML = '<div class="pusto">Wczytuję…</div>';
    try {
      wynik.innerHTML = spDostawyHtml(spLista(await SP.get('/dostawy-klienta/' + k.id), 'dostawy'));
    } catch (e) { wynik.innerHTML = `<p class="slaby">${escHtml(spOpisBledu(e))}</p>`; }
  };
  pole.querySelector('#dk-klient').onchange = pokaz;
  pokaz();
}
function spDostawyHtml(lista, zKlientem) {
  if (!lista.length) return spPusto('Brak zaplanowanych ani ostatnich dostaw tego klienta.');
  const NAPIS = { zaplanowana: ['Zaplanowana', 'p-oczekuje'], dostarczona: ['Dostarczona', 'p-dostarczone'], nieudana: ['Nieudana', 'p-nieudane'],
                  w_drodze: ['W drodze', 'p-w_toku'] };
  return `<div class="sp-lista">${lista.map(x => {
    const [n, k] = NAPIS[x.stan || x.status] || [x.stan || x.status || '', 'p-oczekuje'];
    return `<div class="sp-wiersz"><span class="sp-ikona" aria-hidden="true">${ikonka('ciezarowka')}</span>
      <span class="sp-srodek"><span class="sp-tytul">${escHtml([spData(x.dzien || x.data), zKlientem ? x.klient_nazwa : ''].filter(Boolean).join(' · '))}</span>
        <span class="sp-opis">${escHtml([x.okno_od || x.okno_do ? `${x.okno_od || '…'}–${x.okno_do || '…'}` : '', x.towar].filter(Boolean).join(' · '))}</span></span>
      <span class="sp-prawo"><span class="plakietka ${k}">${escHtml(n)}</span></span></div>`;
  }).join('')}</div>`;
}

/* ================================================================== MACIERZ PORTFELOWA */

// Siatka 2×2 (§8): góra = wysoki obrót, dół = niski; lewo = niska częstotliwość zakupów, prawo = wysoka.
const SP_MACIERZ = [
  { kod: 'duzy', nazwa: '3. Duży potencjał', rola: 'Key Account / wizyty' },
  { kod: 'top', nazwa: '1. TOP', rola: 'Account Manager' },
  { kod: 'maly', nazwa: '4. Mały potencjał', rola: 'B2B / automatyzacja / telefony' },
  { kod: 'rozwojowi', nazwa: '2. Rozwojowi', rola: 'Przedstawiciel terenowy' },
];

async function rysujMacierz(pole, p) {
  const f = Object.assign({ miesiac: spMiesiac(), typ: 'telefon', osoba: '', grupa: '' }, stan._spFiltrMacierzy || {}, p.filtr || {});
  stan._spFiltrMacierzy = f;
  const q = new URLSearchParams({ miesiac: f.miesiac, typ: f.typ });
  if (f.opiekun) q.set('opiekun', f.opiekun);
  if (f.grupa) q.set('grupa', f.grupa);
  let d;
  try { d = await SP.get('/macierz?' + q); } catch (e) { return spPokazBlad(pole, e); }
  const grupy = spLista(d, 'grupy');
  const klienci = spLista(d, 'klienci');
  const ile = kod => { const g = grupy.find(x => x.kod === kod); return g ? (g.ile || 0) : 0; };
  const szef = spSzef() && spMozeZmieniac();
  // W14: licznik w karcie grupy liczy TĘ grupę (serwer podaje rozdysponowano dla całej macierzy).
  const rozdysponowaneWGrupie = klienci.filter(k => k.stan_miesiaca && k.stan_miesiaca.stan && k.stan_miesiaca.stan !== 'nie_przydzielono').length;
  pole.innerHTML = `
    <div class="filtry-listy" role="group" aria-label="Macierz"><div class="filtry-pasek">
      <label>Miesiąc<input type="month" data-sp-fm="miesiac" value="${escHtml(f.miesiac)}"></label>
      <label>Rodzaj<select data-sp-fm="typ">${spOpcje([['telefon', 'Telefon'], ['wyjazd', 'Wyjazd']], f.typ)}</select></label>
      <label${f.opiekun ? ' class="filtr-aktywny"' : ''}>Opiekun<select data-sp-fm="opiekun">${spOpcjeOsob(f.opiekun, 'Wszyscy')}</select></label>
    </div></div>
    <div class="sp-macierz" role="group" aria-label="Macierz portfelowa: w pionie roczny obrót, w poziomie częstotliwość zakupów">
      <span class="sp-os sp-os-pion" aria-hidden="true"><span>${ikonka('strzalka-gora')}obrót wysoki</span><span>obrót niski${ikonka('strzalka-dol')}</span></span>
      ${SP_MACIERZ.map(g => {
        const z = grupy.find(x => x.kod === g.kod) || {};
        return `<button type="button" class="sp-grupa${f.grupa === g.kod ? ' wybrana' : ''}" data-sp-grupa="${g.kod}" aria-pressed="${f.grupa === g.kod}">
          <b>${escHtml(z.nazwa || g.nazwa)}</b><span class="male slaby">${escHtml(z.rola || g.rola)}</span>
          <span class="sp-grupa-liczba">${ile(g.kod)} ${odmiana(ile(g.kod), 'klient', 'klientów', 'klientów')}</span></button>`;
      }).join('')}
      <span class="sp-os sp-os-poziom" aria-hidden="true"><span>${ikonka('strzalka-lewo')}kupują rzadko</span><span>kupują często${ikonka('strzalka-prawo', 16, true)}</span></span>
    </div>
    ${f.grupa ? `<section class="karta">
      <div class="karta-gora"><h2>${escHtml((SP_MACIERZ.find(g => g.kod === f.grupa) || {}).nazwa || '')}</h2>
        <span class="male slaby">Rozdysponowano ${escHtml(String(rozdysponowaneWGrupie))} / ${escHtml(String(klienci.length))} w tej grupie${
          klienci.length > rozdysponowaneWGrupie ? ` (zostało ${escHtml(String(klienci.length - rozdysponowaneWGrupie))})` : ''}</span></div>
      ${klienci.length ? `<div class="tabela-przewijana"><table class="tabela-karty sp-tabela"><thead><tr>${szef ? '<th><label class="zaznacz-cel"><input type="checkbox" id="sp-m-wszyscy" aria-label="Zaznacz wszystkich"></label></th>' : ''}
        <th>Firma</th><th>Opiekun</th><th>Status w wybranym miesiącu</th></tr></thead><tbody>
        ${klienci.map(k => {
          // Luki CRM 15.12: klient, który ma już zadanie tego rodzaju w miesiącu, nie da się zaznaczyć (jak w CRM) — zamiast
          // pominięcia dopiero w komunikacie po zapisie.
          const zajety = !!(k.stan_miesiaca && k.stan_miesiaca.stan && k.stan_miesiaca.stan !== 'nie_przydzielono');
          const tytul = zajety ? 'Klient ma już zadanie w tym miesiącu' : '';
          return `<tr>${szef ? `<td data-etykieta=""><label class="zaznacz-cel"><input type="checkbox" data-sp-m-klient="${escHtml(k.id)}" aria-label="${escHtml(k.nazwa)}"${
            zajety ? ` disabled title="${escHtml(tytul)}"` : ''}></label></td>` : ''}
          <td data-etykieta="Firma">${escHtml(k.nazwa)}${k.nip ? `<span class="male slaby sp-blok">NIP ${escHtml(k.nip)}</span>` : ''}</td><td data-etykieta="Opiekun">${escHtml(k.opiekun_imie || spImie(k.opiekun) || '—')}</td>
          <td data-etykieta="Status">${escHtml(k.stan_opis || spOpisStanuMacierzy(k.stan_miesiaca))}</td></tr>`;
        }).join('')}
      </tbody></table></div>` : spPusto('W tej grupie nie ma klientów.')}
      ${szef && klienci.length ? `<div class="sp-m-przydzial">
        <label>Komu<select id="sp-m-osoba">${spOpcjeOsob(f.osoba, '— wybierz handlowca —')}</select></label>
        <label class="plaska"><input type="checkbox" id="sp-m-opiekun"> ustaw go też opiekunem</label>
        <button type="button" class="glowny" id="sp-m-koszyk">Wrzuć handlowcowi do koszyka „Do zaplanowania”</button></div>` : ''}
    </section>` : '<p class="male slaby">Wybierz grupę, żeby zobaczyć jej klientów i przydzielić telefony albo wyjazdy.</p>'}`;
  const ustaw = zm => pokazEkran(stan.ekran, Object.assign({}, p, { filtr: Object.assign(f, zm) }));
  pole.querySelectorAll('[data-sp-fm]').forEach(el => el.onchange = () => ustaw({ [el.dataset.spFm]: el.value }));
  const mo = pole.querySelector('#sp-m-osoba');
  if (mo) mo.onchange = () => { f.osoba = mo.value; };
  pole.querySelectorAll('[data-sp-grupa]').forEach(b => b.onclick = () => ustaw({ grupa: f.grupa === b.dataset.spGrupa ? '' : b.dataset.spGrupa }));
  const wsz = pole.querySelector('#sp-m-wszyscy');
  if (wsz) wsz.onchange = () => pole.querySelectorAll('[data-sp-m-klient]:not(:disabled)').forEach(c => { c.checked = wsz.checked; });
  const kosz = pole.querySelector('#sp-m-koszyk');
  if (kosz) kosz.onclick = async () => {
    const ids = [...pole.querySelectorAll('[data-sp-m-klient]:checked')].map(c => Number(c.dataset.spMKlient));
    if (!ids.length) return komunikat('Zaznacz klientów', 'blad');
    if (!f.osoba) return komunikat('Wybierz handlowca', 'blad');
    const w = await sprobuj(() => SP.post('/macierz/przydziel', { klienci: ids, typ: f.typ, odpowiedzialny: Number(f.osoba),
      ustaw_opiekuna: !!(pole.querySelector('#sp-m-opiekun') || {}).checked }));
    if (!w) return;
    const ile = spLista(w, 'zadania').length, pom = spLista(w, 'pominieci').length;
    komunikat(`Przydzielono ${ile} — czekają w Zadaniach → Do zaplanowania` + (pom ? ` (pominięto ${pom}: mają już otwarte zadanie)` : ''), 'ok');
    spOdswiez();
  };
}
function spOpisStanuMacierzy(s) {
  if (!s || !s.stan || s.stan === 'nie_przydzielono') return 'Nie przydzielono';
  if (typeof s === 'string') return s;
  const napis = { do_zaplanowania: 'Do zaplanowania', zaplanowano: 'Zaplanowano', wykonano: 'Wykonano' }[s.stan] || s.stan;
  return [napis, spNazwaTypu(s.typ), s.dzien ? spData(s.dzien).slice(0, 5) : '', s.odpowiedzialny_imie].filter(Boolean).join(' · ');
}

/* ================================================================== FAKTURY TRANSPORTOWE */

async function rysujFaktury(pole, p) {
  const f = Object.assign({ stan: 'do_doliczenia', od: dzisiaj().slice(0, 8) + '01', do: dzisiaj() }, stan._spFiltrFaktur || {}, p.filtr || {});
  stan._spFiltrFaktur = f;
  let d;
  try { d = await SP.get('/faktury?' + new URLSearchParams({ stan: f.stan, od: f.od, do: f.do })); } catch (e) { return spPokazBlad(pole, e); }
  const poz = spLista(d, 'pozycje');
  const kaf = d.kafelki || {};
  const lic = d.liczniki || {};
  const ile = k => (lic[{ czeka: 'do_doliczenia' }[k] || k] != null ? lic[{ czeka: 'do_doliczenia' }[k] || k] : (kaf[k] && kaf[k].dostaw) || 0);
  const szef = spSzef() && spMozeZmieniac();
  const uwagi = x => [x.obnizka ? 'obniżka ' + spZl(x.obnizka) : '', x.powod, x.kto_imie].filter(Boolean).join(' — ');
  const zUwagami = poz.some(x => uwagi(x));
  // W9: filtr okresu w karcie filtrów jak na Szansach i Zadaniach (nie luzem nad kafelkami).
  pole.innerHTML = `
    <div class="filtry-listy" role="group" aria-label="Okres"><div class="filtry-pasek">
      <label>Od<input type="date" data-sp-ff="od" value="${escHtml(f.od)}"></label>
      <label>Do<input type="date" data-sp-ff="do" value="${escHtml(f.do)}"></label>
    </div></div>
    ${spRaportFakturHtml(kaf, `${spData(f.od)} – ${spData(f.do)}`)}
    <div class="sp-przewijane">${spChipy([['do_doliczenia', `Do doliczenia do faktury (${ile('czeka')})`], ['doliczone', `Doliczone do faktury (${ile('doliczone')})`],
               ['zwolnione', `Zwolnione z transportu (${ile('zwolnione')})`], ['obnizone', `Obniżone (${ile('obnizone')})`]], f.stan, 'data-sp-fs', 'Faktury transportowe')}</div>
    <p class="male slaby">Pozycje biorą się same z odebranych dostaw klientów, którzy mają kwotę za dostawę.</p>
    ${poz.length ? `<div class="tabela-przewijana"><table class="tabela-karty sp-tabela sp-tabela-faktur"><thead><tr><th>Dzień</th><th>Klient</th><th class="liczba">Należne</th><th class="liczba">Doliczone</th>${zUwagami ? '<th>Uwagi</th>' : ''}${szef ? '<th>Działania</th>' : ''}</tr></thead><tbody>
      ${poz.map(x => `<tr><td data-etykieta="Dzień">${escHtml(spData(x.dzien))}</td><td data-etykieta="Klient">${escHtml(x.klient_nazwa || '')}</td>
        <td data-etykieta="Należne" class="liczba">${escHtml(spZl(x.nalezne))}${x.bez_stawki ? '<br><span class="male slaby">brak stawki w karcie klienta</span>' : ''}</td><td data-etykieta="Doliczone" class="liczba">${escHtml(x.naliczone != null ? spZl(x.naliczone) : '—')}</td>
        ${zUwagami ? `<td data-etykieta="Uwagi">${escHtml(uwagi(x))}</td>` : ''}
        ${szef ? `<td data-etykieta="Działania"><span class="przyciski">${f.stan !== 'doliczone' ? `<button type="button" class="maly" data-sp-dolicz="${escHtml(x.przystanek)}">Dolicz do faktury</button>` : ''}
          ${f.stan === 'do_doliczenia' ? `<button type="button" class="maly" data-sp-zwolnij="${escHtml(x.przystanek)}">Zwolnij</button>` : ''}
          ${f.stan !== 'do_doliczenia' ? `<button type="button" class="maly" data-sp-cofnij="${escHtml(x.przystanek)}">Cofnij</button>` : ''}</span></td>` : ''}</tr>`).join('')}
    </tbody></table></div>` : spPusto('Brak pozycji w tym okresie.')}
    ${spArchiwumCrmHtml(d.archiwum_crm)}`;
  const ustaw = zm => pokazEkran(stan.ekran, Object.assign({}, p, { filtr: Object.assign(f, zm) }));
  const pozycja = id =>poz.find(x => String(x.przystanek) === String(id));
  pole.querySelectorAll('[data-sp-fs]').forEach(b => b.onclick = () => ustaw({ stan: b.dataset.spFs }));
  pole.querySelectorAll('[data-sp-ff]').forEach(el => el.onchange = () => ustaw({ [el.dataset.spFf]: el.value }));
  pole.querySelectorAll('[data-sp-dolicz]').forEach(b => b.onclick = () => oknoDoliczenia(pozycja(b.dataset.spDolicz)));
  pole.querySelectorAll('[data-sp-zwolnij]').forEach(b => b.onclick = async () => {
    if (!await potwierdz('Zwolnić z opłaty za transport?', 'Pozycja przejdzie do „Zwolnione z transportu”.', { tak: 'Zwolnij', nie: 'Anuluj' })) return;
    const w = await sprobuj(() => SP.post('/faktury', { przystanek: Number(b.dataset.spZwolnij), stan: 'zwolnione' }), 'Zwolnione');
    if (w) spOdswiez();
  });
  pole.querySelectorAll('[data-sp-cofnij]').forEach(b => b.onclick = async () => {
    const w = await sprobuj(() => SP.post('/faktury', { przystanek: Number(b.dataset.spCofnij), stan: 'do_doliczenia' }), 'Wróciło do „Do doliczenia”');
    if (w) spOdswiez();
  });
  spPodlaczInfo(pole);
}

/* Luki CRM 15.12: „Archiwum z CRM (N)” — decyzje o fakturach transportowych sprzed przejścia (serwer: archiwum_crm za okres),
   tylko do odczytu, zwinięte pod bieżącym zestawieniem. Starszy serwer pola nie wysyła — wtedy nic. */
function spArchiwumCrmHtml(lista) {
  if (!Array.isArray(lista) || !lista.length) return '';
  const tekstPola = (x, ...pola) => { const p = pola.find(n => x[n] != null && x[n] !== ''); return p ? x[p] : ''; };
  const kwota = x => { const v = tekstPola(x, 'kwota', 'nalezne', 'naliczone'); return v === '' ? '—' : (Number.isFinite(Number(v)) ? spZl(v) : String(v)); };
  const STANY = { do_doliczenia: 'do doliczenia', doliczone: 'doliczone', zwolnione: 'zwolnione z transportu' };
  const decyzja = x => {
    const ob = tekstPola(x, 'obnizka');
    const rodzaj = String(tekstPola(x, 'stan', 'decyzja', 'rodzaj') || '');
    const nal = tekstPola(x, 'naliczone');
    return [STANY[rodzaj] || rodzaj.replace(/_/g, ' '), nal !== '' && Number.isFinite(Number(nal)) ? 'doliczono ' + spZl(nal) : '',
      ob !== '' && Number(ob) ? 'obniżka ' + spZl(ob) : ''].filter(Boolean).join(' · ');
  };
  return `<details class="karta karta-zwijana sp-archiwum-crm"><summary><span>Archiwum z CRM (${escHtml(String(lista.length))})</span></summary>
    <div class="zwijana-tresc"><p class="male slaby">Decyzje zapisane w dawnym CRM — do wglądu, bez zmian.</p>
    <div class="tabela-przewijana"><table class="tabela-karty sp-tabela"><thead><tr><th>Data</th><th>Klient</th><th class="liczba">Należne</th>
      <th>Decyzja</th><th>Powód</th><th>Kto</th></tr></thead><tbody>
    ${lista.map(x => {
      const m = String(tekstPola(x, 'dzien', 'miesiac') || '');
      const opis = tekstPola(x, 'opis');
      return `<tr><td data-etykieta="Data">${escHtml(/^\d{4}-\d{2}$/.test(m) ? spNazwaMiesiaca(m) : m.length >= 10 ? spData(m) : m)}</td>
        <td data-etykieta="Klient">${escHtml(String(tekstPola(x, 'klient_nazwa', 'klient') || ''))} <span class="plakietka p-planowana">z CRM</span>${
          tekstPola(x, 'numer') ? `<span class="male slaby sp-blok">${escHtml('faktura ' + tekstPola(x, 'numer'))}</span>` : ''}</td>
        <td data-etykieta="Należne" class="liczba">${escHtml(kwota(x))}</td>
        <td data-etykieta="Decyzja">${escHtml(decyzja(x))}</td>
        <td data-etykieta="Powód">${escHtml(String(tekstPola(x, 'powod') || ''))}${opis ? `<span class="male slaby sp-blok">${escHtml(String(opis))}</span>` : ''}</td>
        <td data-etykieta="Kto">${escHtml(String(tekstPola(x, 'osoba_imie', 'kto_imie') || ''))}</td></tr>`;
    }).join('')}
    </tbody></table></div></div></details>`;
}

/* Luki CRM 15.12 (§8): realizacja marży miesiąca na tle celu — pasek zrealizowanej marży, kreski końców tygodni T1–T5 w miejscu,
   w którym przy równym tempie powinna być marża na koniec tygodnia (cel × dzień ÷ dni miesiąca), mocna kreska = cel. Serwer
   podaje tygodnie {nr, do}; bez celu nie ma do czego porównać — wtedy nic. */
function spWykresMarzy(m) {
  const cel = Number(m && m.cel) || 0;
  const tyg = spLista(m || {}, 'tygodnie');
  if (!cel || !tyg.length) return '';
  const zreal = Number(m.zrealizowana) || 0;
  const skala = Math.max(cel, zreal, Number(m.prognoza_koncowa) || 0) * 1.05;
  const rm = String(m.miesiac || tyg[0].do || '').slice(0, 7);
  const dniMies = new Date(Number(rm.slice(0, 4)), Number(rm.slice(5, 7)), 0).getDate() || 30;
  const poz = x => Math.max(0, Math.min(100, 100 * x / skala));
  const naKoniec = t => cel * Math.min(dniMies, Number(String(t.do).slice(8, 10)) || dniMies) / dniMies;
  const proc = 100 * zreal / cel;
  const klasa = proc >= 100 ? 'dobrze' : proc >= 80 ? 'uwaga' : 'pilne';
  return `<section class="karta sp-progi-karta"><div class="karta-gora"><h3>Realizacja marży — ${escHtml(spNazwaMiesiaca(rm))}</h3>
      <span class="male slaby">${escHtml(spZl(zreal))} z ${escHtml(spZl(cel))} (${escHtml(spProc(Math.round(proc * 10) / 10))})</span></div>
    <div class="sp-progi" role="img" aria-label="${escHtml(`Marża zrealizowana ${spZl(zreal)} z celu ${spZl(cel)}; kreski T1–T${tyg.length}: tempo równe do końca tygodnia`)}">
      <span class="sp-progi-pasek"><i class="${klasa}" style="width:${poz(zreal)}%"></i>
        ${tyg.map(t => `<b class="sp-prog sp-prog-tydzien" style="left:${poz(naKoniec(t))}%"></b>`).join('')}<b class="sp-prog" style="left:${poz(cel)}%"></b></span>
      <span class="sp-progi-opis" aria-hidden="true"><span style="left:0">0</span>${tyg.map(t => `<span style="left:${poz(naKoniec(t))}%">T${escHtml(String(t.nr))}</span>`).join('')}</span>
    </div>
    <p class="male slaby">Kreski T1–T${escHtml(String(tyg.length))}: ile marży powinno być na koniec tygodnia przy równym tempie; ostatnia kreska to cel miesiąca.</p></section>`;
}

/* Pasek realizacji z kreskami progów 80 % i 100 % (CRM „0 % / 80 % / 100 %”): skala do 120 %, kolor jak kafel „Realizacja”. */
function spPasekProgow(real, klasa) {
  const skala = 120;
  const szer = real == null ? 0 : Math.max(0, Math.min(100, 100 * Number(real) / skala));
  return `<div class="sp-progi" role="img" aria-label="${escHtml('Realizacja ' + (real == null ? 'brak danych' : spProc(real)) + ', progi 80 % i 100 %')}">
    <span class="sp-progi-pasek"><i class="${escHtml(klasa || '')}" style="width:${szer}%"></i>
      <b class="sp-prog" style="left:${100 * 80 / skala}%"></b><b class="sp-prog" style="left:${100 * 100 / skala}%"></b></span>
    <span class="sp-progi-opis" aria-hidden="true"><span style="left:0">0 %</span><span style="left:${100 * 80 / skala}%">80 %</span><span style="left:${100 * 100 / skala}%">100 %</span></span>
  </div>`;
}

/* Raport faktur (§6.12 kafelki): realizacja = doliczone ÷ należne, progi 80 % i 100 %. `okres` — podpis nad paskiem. */
function spRaportFakturHtml(k, okres) {
  const real = k.realizacja_proc != null ? Number(k.realizacja_proc) : null;
  const klasa = k.prog === 'ok' ? 'dobrze' : k.prog === 'uwaga' ? 'uwaga' : k.prog === 'zle' ? 'pilne'
    : real == null ? '' : real >= 100 ? 'dobrze' : real >= 80 ? 'uwaga' : 'pilne';
  const zl = x => spZl(x && x.zl);
  const ile = (x, jeden, kilka, wiele) => (x && x.dostaw != null ? spIle(x.dostaw, jeden, kilka, wiele) : '');
  const zw = (k.zwolnione && k.zwolnione.dostaw) || 0;
  return spKafelki('Faktury transportowe — raport', [
    spKafel('Realizacja', real == null ? '—' : spProc(real), klasa, 'doliczone ÷ należne',
      'Ile z kwot należnych wg stawek klientów doliczono do faktur. Od 100 % zielone, 80–99 % bursztynowe, poniżej 80 % czerwone.'),
    spKafel('Należne wg stawek', zl(k.nalezne), '', ile(k.nalezne, 'płatna dostawa', 'płatne dostawy', 'płatnych dostaw'),
      'Suma kwot za dostawę z kart klientów dla odebranych dostaw w okresie (bez zwolnionych z transportu).'),
    spKafel('Doliczone', zl(k.doliczone), '', ile(k.doliczone, 'pozycja', 'pozycje', 'pozycji'),
      'Kwoty, które Szef Sprzedaży oznaczył jako doliczone do faktury.'),
    spKafel('Czeka na doliczenie', zl(k.czeka), k.czeka && k.czeka.dostaw ? 'uwaga' : 'zero', ile(k.czeka, 'pozycja', 'pozycje', 'pozycji'),
      'Odebrane dostawy płatne, których jeszcze nikt nie doliczył ani nie zwolnił.'),
    spKafel('Obniżki', zl(k.obnizki), '', ile(k.obnizki, 'obniżka z powodem', 'obniżki z powodem', 'obniżek z powodem'),
      'Różnica między należną a doliczoną kwotą, zawsze z wpisanym powodem.'),
    spKafel('Zwolnione z transportu', zw, zw ? '' : 'zero', odmiana(zw, 'dostawa', 'dostawy', 'dostaw'),
      'Dostawy, za które klient nie płaci za transport (zwolnienie na karcie klienta albo przy pozycji).'),
  ]) + `<section class="karta sp-progi-karta"><div class="karta-gora"><h2>Transport doliczony do faktur${okres ? ' — ' + escHtml(okres) : ''}</h2>
    <span class="male slaby">realizacja ${escHtml(real == null ? '—' : spProc(real))}</span></div>
    ${spPasekProgow(real, klasa)}</section>`;
}

function oknoDoliczenia(x) {
  if (!x) return;
  okno({
    tytul: 'Dolicz do faktury — ' + (x.klient_nazwa || ''),
    tresc: `<p class="slaby">Należne wg stawki klienta: <b>${escHtml(spZl(x.nalezne))}</b> (${escHtml(spData(x.dzien))})</p>
      <label>Doliczona kwota (zł netto)<input id="fd-kwota" inputmode="decimal" value="${escHtml(x.naliczone != null ? x.naliczone : x.nalezne != null ? x.nalezne : '')}"></label>
      <label>Powód obniżki (gdy doliczono mniej)<input id="fd-powod" value="${escHtml(x.powod || '')}"></label>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Zapisz', klasa: 'glowny', klik: async z => {
        const kwota = spLiczba(val('fd-kwota'));
        if (kwota == null) return komunikat('Wpisz kwotę', 'blad');
        const obnizka = x.nalezne != null && kwota < Number(x.nalezne) ? Math.round((Number(x.nalezne) - kwota) * 100) / 100 : 0;
        const powod = val('fd-powod');
        if (obnizka && !powod) return komunikat('Kwota niższa od należnej — podaj powód obniżki', 'blad');
        const w = await sprobuj(() => SP.post('/faktury', { przystanek: x.przystanek, stan: 'doliczone', naliczone: kwota, obnizka, powod }), 'Zapisano');
        if (w) { z(); spOdswiez(); }
      } },
    ],
  });
}

/* ================================================================== KARTA KLIENTA (sekcje sprzedaży) */

/* Dokłada do otwartego okna klienta (oknoKlienta w biuro.js) sekcje Sprzedaż, Szanse i zadania, Historia kontaktów i (handlowiec)
   najbliższe dostawy. Jedno okno, jedna karta — bez drugiej kartoteki. */
let spKarta = null;   // otwarta sekcja Sprzedaż karty klienta: { id, miejsce, zbierz, poczatek }
/* Zapis sekcji Sprzedaż razem z kartą (stopka „Zapisz”). true = nic do zapisania albo zapisane; false = błąd (okno zostaje). */
async function spZapiszKarte() {
  const k = spKarta;
  if (!k || !k.miejsce.isConnected) return true;
  const dane = k.zbierz();
  if (JSON.stringify(dane) === k.poczatek) return true;
  const w = await sprobuj(() => SP.put('/klienci/' + k.id, dane));
  if (!w) return false;
  k.poczatek = JSON.stringify(dane);
  stan._spKlienci = null;
  return true;
}
/* Czy handlowiec może zmieniać sprzedaż tego klienta (stopka „Zapisz” w karcie bez uprawnień biura). */
function spMozeZmieniacKarte(k) { return !!k && spMaSprzedaz() && spMozeZmieniac() && (spSzef() || spMoj(k)); }

/* Dosprzedaż na karcie klienta (28.12): na których trasach jest, wynik z roku i ostatnie telefony. */
function spKartaDosprzedazy(x) {
  if (!x) return '';
  const r = x.rok || {};
  return `<h3 class="sp-sekcja">${ikonka('telefon-sluchawka')}Dosprzedaż</h3>
    ${spLista(x, 'trasy').map(t => `<p>${escHtml(`Trasa ${t.nazwa} ${SP_DNI_CO[t.dzien_trasy]} · dzwoni ${t.handlowiec_imie || '—'}${t.cel ? ' · cel: ' + t.cel : ''}`)}</p>`).join('')
      || '<p class="slaby">Teraz nie jest na żadnej trasie.</p>'}
    ${Number(r.wszystkie) ? `<p class="slaby">${escHtml(`Ostatnie 12 miesięcy: wykonane ${r.wykonane} z ${r.wszystkie}, zamówienia ${r.zamowienia}${Number(r.wartosc) ? ' za ok. ' + spZl(r.wartosc) : ''}.`)}</p>` : ''}
    ${spLista(x, 'ostatnie').length ? `<ul class="male">${x.ostatnie.map(z => `<li>${escHtml(`${spData(z.zrobiono_o)}: ${spWynikDosprzedazy(z)} (${z.odpowiedzialny_imie || '—'})`)}</li>`).join('')}</ul>` : ''}`;
}
async function spDolaczDoKarty(k) {
  spKarta = null;
  if (!k || !k.id || !spMaSprzedaz()) return;
  const okienko = document.getElementById('okno-tresc');
  if (!okienko) return;
  const miejsce = document.createElement('div');
  miejsce.className = 'sp-karta';
  miejsce.id = 'sp-karta-klienta';
  miejsce.innerHTML = '<div class="pusto">Wczytuję sprzedaż…</div>';
  const inne = okienko.querySelector('#kl-inne');
  if (inne) okienko.insertBefore(miejsce, inne); else okienko.appendChild(miejsce);
  let d;
  try { d = await SP.get('/klienci/' + k.id); } catch (e) {
    if (miejsce.isConnected) miejsce.innerHTML = `<p class="male slaby">${escHtml(spOpisBledu(e))}</p>`;
    return;
  }
  if (!miejsce.isConnected) return;
  await spUst(); await spOsoby();
  const kl = Object.assign({}, k, d.klient || d);
  const szanse = spLista(d, 'szanse'), zadania = spLista(d, 'zadania'), wizyty = spLista(d, 'wizyty');
  const historia = spLista(d, 'historia'), dostawy = spLista(d, 'dostawy');
  const szef = spSzef();
  const moj = d.moj === true || spMoj(kl);
  const mozna = spMozeZmieniac() && (szef || moj);
  // 17.12 (zgłoszenie zespołu sprzedaży): kontakt (telefon, spotkanie…), zadanie i wizytę dodaje u KAŻDEGO klienta każdy z funkcją
  // zapisu sprzedaży (serwer _sp_dodaje_aktywnosc); pola karty i opiekun — dalej tylko opiekun i Szef (`mozna`).
  // 17.12 (Szef Sprzedaży: „wszyscy działają na klientach wszystkich”): także „+ Nowa szansa” (opiekun szansy = zakładający).
  const moznaDodac = spMozeDodacKlienta();
  const dis = mozna ? '' : 'disabled';
  // Warunki, opis warunków, kwota za dostawę i zwolnienie z transportu — tylko Szef Sprzedaży (decyzja właściciela 15.12;
  // serwer _sp_pola_klienta przyjmuje je tylko od Szefa, więc u handlowca pole aktywne „zapisywało się” po cichu bez skutku).
  const disSzef = szef && mozna ? '' : 'disabled';
  const tylkoSzef = szef ? '' : ' <span class="slaby">(zmienia Szef Sprzedaży)</span>';
  spZapamietaj(zadania, wizyty);
  // Cudzy klient u handlowca / przedstawiciela (§6.1): serwer daje tylko skrót — mówimy, czyj to klient.
  if (!moj && !spWidziWszystkich()) {
    miejsce.innerHTML = `<h3 class="sp-sekcja">${ikonka('trend')}Sprzedaż</h3>
      <p class="slaby">Opiekun: ${escHtml(kl.opiekun_imie || 'brak')}. Szanse, zadania i historię kontaktów tego klienta widzi jego opiekun i Szef Sprzedaży.</p>`;
    return;
  }
  const statusy = ((spUstawienia || SP_DOMYSLNE).statusy || []).filter(s => s.aktywny !== 0).map(s => [s.kod, s.nazwa]);
  // Karta jak w CRM (15.12): Aktywne szanse osobno, zamknięte zwinięte pod nimi; otwarte zadania i wyjazdy osobno.
  const aktywne = szanse.filter(s => !s.stan || s.stan === 'aktywna');
  const zamkniete = szanse.filter(s => s.stan === 'wygrana' || s.stan === 'przegrana');
  const sumaAktywnych = aktywne.reduce((a, s) => a + (Number(s.wartosc) || 0), 0);
  const archiwum = kl.aktywny === 0 || kl.aktywny === false;
  // Dawny opis warunków (jedno pole) zostaje widoczny, gdy ma treść — nowe teksty to „Standardowe” i „Specjalne”.
  const staryOpis = !!(kl.warunki_opis || '').trim();
  // 18.12 (właściciel): data startu prospectingu do wpisania ręcznie — import z CRM bez daty jej nie nadaje. Pole pokazuje 10 znaków;
  // zbierz wysyła ją tylko po zmianie (dawna data z godziną z importu zostaje w bazie bez zmian).
  const prospOd = String(kl.prospecting_od || '').slice(0, 10);
  const disOd = mozna && kl.prospecting ? '' : 'disabled';
  miejsce.innerHTML = `
    <h3 class="sp-sekcja">${ikonka('trend')}Sprzedaż</h3>
    ${spKtoKiedyHtml(kl)}
    ${archiwum ? spArchiwumHtml(kl) : ''}
    <div class="dwie">
      <label>Status<select id="sk-status" ${dis}>${spOpcje(statusy, kl.status_sprz, '—')}</select></label>
      <label>Opiekun<select id="sk-opiekun" ${szef && mozna ? '' : 'disabled'}>${spOpcjeOsob(kl.opiekun, '— brak —')}</select></label>
    </div>
    <div class="dwie">
      <label>Źródło<select id="sk-zrodlo" ${dis}>${spOpcje(SP_ZRODLA, kl.zrodlo, '—')}</select></label>
      <label class="plaska sp-zwolniony"><input type="checkbox" id="sk-prospecting" ${kl.prospecting ? 'checked' : ''} ${dis}>
        Klient z prospectingu</label>
    </div>
    <div class="dwie">
      <label>Prospecting od<input type="date" id="sk-prospecting-od" value="${escHtml(prospOd)}" max="${escHtml(dzisiaj())}"
        ${disOd}></label>
    </div>

    <h3 class="sp-sekcja">${ikonka('ciezarowka')}Transport${tylkoSzef}</h3>
    <label class="plaska"><input type="checkbox" id="sk-fakturujemy" ${spFakturujemy(kl) ? 'checked' : ''} ${disSzef}>
      Fakturujemy za transport</label>
    <div class="dwie">
      <label>Kwota za dostawę (zł netto)<input id="sk-kwota" inputmode="decimal" value="${escHtml(kl.kwota_dostawy != null ? kl.kwota_dostawy : '')}" ${disSzef}></label>
      <label class="plaska sp-zwolniony"><input type="checkbox" id="sk-zwolniony" ${kl.zwolniony_transport ? 'checked' : ''} ${disSzef}>
        Zwolniony z transportu (decyzja Szefa Sprzedaży)</label>
    </div>
    <p class="male slaby" id="sk-transport-uwaga" hidden></p>

    <h3 class="sp-sekcja">${ikonka('dane')}Warunki handlowe${tylkoSzef}</h3>
    <label>Rodzaj warunków<select id="sk-warunki" ${disSzef}>${spOpcje([['standardowe', 'Standardowe'], ['indywidualne', 'Specjalne']], kl.warunki || 'standardowe')}</select></label>
    <label>Standardowe<textarea id="sk-warunki-std" rows="2" ${disSzef}>${escHtml(kl.warunki_standardowe || '')}</textarea></label>
    <label>Specjalne (rabaty, ustalenia specjalne)<textarea id="sk-warunki-spec" rows="2" placeholder="Rabaty, ustalenia specjalne…" ${disSzef}>${escHtml(kl.warunki_specjalne || '')}</textarea></label>
    ${staryOpis ? `<label>Opis warunków<input id="sk-warunki-opis" value="${escHtml(kl.warunki_opis || '')}" ${disSzef}></label>` : ''}
    ${mozna ? `<p class="male slaby">${szef ? 'Status, źródło, transport i warunki' : 'Status, źródło i prospecting'} zapisuje przycisk „Zapisz” na dole okna.</p>` : ''}

    <h3 class="sp-sekcja">${ikonka('trend')}Aktywne szanse${aktywne.length ? ` <span class="slaby">${escHtml(`${aktywne.length} · ${spZl(sumaAktywnych)}`)}</span>` : ''}</h3>
    ${moznaDodac ? '<div class="przyciski"><button type="button" class="maly" id="sk-szansa">+ Nowa szansa</button></div>' : ''}
    ${aktywne.length ? `<div class="sp-lista">${spNajpierwPilne(aktywne, spPoziomSzansy).map(s => spWierszSzansy(s, { bezKlienta: true })).join('')}</div>`
      : '<p class="male slaby">Brak aktywnych szans.</p>'}
    ${zamkniete.length ? `<details class="sp-zamkniete"><summary class="sp-sekcja">${ikonka('trend')}Zamknięte szanse <span class="slaby">${zamkniete.length}</span></summary>
      <div class="sp-lista">${zamkniete.map(s => spWierszSzansy(s, { bezKlienta: true })).join('')}</div></details>` : ''}

    <h3 class="sp-sekcja">${ikonka('kalendarz')}Otwarte zadania i wyjazdy${spLiczbaAlarmu(zadania.filter(spPoziomZadania).length
      + wizyty.filter(spPoziomWizyty).length, 'Po terminie')}</h3>
    ${moznaDodac ? `<div class="przyciski"><button type="button" class="maly" id="sk-zadanie">+ Nowe zadanie</button>
      <button type="button" class="maly" id="sk-wizyta">+ Wizyta</button></div>` : ''}
    ${zadania.length || wizyty.length ? `<div class="sp-lista">${spNajpierwPilne(zadania, spPoziomZadania).map(z => spWierszZadania(z)).join('')}${
      spNajpierwPilne(wizyty, spPoziomWizyty).map(v => spWierszWizyty(v)).join('')}</div>` : '<p class="male slaby">Brak otwartych zadań i wyjazdów.</p>'}

    ${spKartaDosprzedazy(d.dosprzedaz)}

    ${dostawy.length ? `<h3 class="sp-sekcja">${ikonka('ciezarowka')}Dostawy</h3>${spDostawyHtml(dostawy)}` : ''}

    <h3 class="sp-sekcja">${ikonka('notatka')}Historia kontaktów</h3>
    ${spPrzyciskiKontaktu(moznaDodac)}
    <div class="sp-historia">${historia.length ? historia.map(spWpisHistorii).join('') : '<p class="male slaby">Bez wpisów.</p>'}</div>
    ${szef && mozna ? `<div class="okno-inne sp-karta-inne"><div class="okno-inne-tytul">Klient w sprzedaży</div><div class="przyciski">
      ${archiwum ? (kl.polaczony_z || kl.przeniesiony_do ? '' : `<button type="button" class="maly" id="sk-przywroc">${ikonka('cofnij')}Przywróć z archiwum</button>`)
        : `<button type="button" class="maly" id="sk-polacz">${ikonka('zamiana')}Połącz z podobnym</button>
      <button type="button" class="maly" id="sk-archiwizuj">${ikonka('paczka')}Archiwizuj</button>`}</div></div>` : ''}`;
  // B2: pola sprzedaży zapisuje JEDEN „Zapisz” w stopce okna (biuro.js woła SprzedazUI.zapiszKarte) — bez osobnego przycisku.
  if (mozna) {
    const zbierz = () => {
      const dane = { status_sprz: val('sk-status'), zrodlo: val('sk-zrodlo'),
                     prospecting: document.getElementById('sk-prospecting').checked ? 1 : 0 };
      const od = val('sk-prospecting-od');
      if (dane.prospecting && od !== prospOd) dane.prospecting_od = od;   // pusta = bez daty; nowy prospecting bez daty — serwer da dziś
      // Luki CRM 15.12: karta handlowca / przedstawiciela (bez okna kartoteki biura) ma u swojego klienta pola kontaktu
      // (biuro.js, id kh-*) — idą tym samym zapisem; serwer przyjmuje je tylko u klienta, którego osoba jest opiekunem.
      if (document.getElementById('kh-osoba')) {
        Object.assign(dane, { osoba: val('kh-osoba'), telefon: val('kh-telefon'), email: val('kh-email'),
                              uwagi: (document.getElementById('kh-uwagi').value || '').trim() });
      }
      if (szef) {
        Object.assign(dane, { warunki: val('sk-warunki'), kwota_dostawy: spLiczba(val('sk-kwota')),
                              warunki_standardowe: (document.getElementById('sk-warunki-std').value || '').trim(),
                              warunki_specjalne: (document.getElementById('sk-warunki-spec').value || '').trim() });
        if (staryOpis) dane.warunki_opis = val('sk-warunki-opis');
        const op = val('sk-opiekun');
        dane.opiekun = op ? Number(op) : null;
        dane.zwolniony_transport = document.getElementById('sk-zwolniony').checked ? 1 : 0;
        dane.fakturujemy_transport = document.getElementById('sk-fakturujemy').checked ? 1 : 0;
      }
      return dane;
    };
    spKarta = { id: k.id, miejsce, zbierz, poczatek: JSON.stringify(zbierz()) };
    const prosp = document.getElementById('sk-prospecting'), polaOd = document.getElementById('sk-prospecting-od');
    if (prosp && polaOd) prosp.addEventListener('change', () => { polaOd.disabled = !prosp.checked; });
    if (szef) spPodepnijTransport(miejsce);
  }
  const przy = (sel, f) => { const b = miejsce.querySelector(sel); if (b) b.onclick = f; };
  przy('#sk-szansa', () => { zamknijOkno(); oknoNowejSzansy(k.id); });
  przy('#sk-zadanie', () => { zamknijOkno(); oknoZadania(null, k.id); });
  przy('#sk-wizyta', () => { zamknijOkno(); oknoNowejWizyty(dzisiaj(), spJa(), k.id); });
  przy('#sk-archiwizuj', () => oknoArchiwizacji(kl));
  przy('#sk-przywroc', () => spPrzywrocKlienta(kl));
  przy('#sk-polacz', () => oknoPolaczZPodobnym(kl));
  miejsce.querySelectorAll('[data-sp-szansa]').forEach(b => b.onclick = () => { zamknijOkno(); oknoSzansy(Number(b.dataset.spSzansa)); });
  miejsce.querySelectorAll('[data-sp-otworz-zadanie]').forEach(b => b.onclick = () => { zamknijOkno(); oknoZadania(Number(b.dataset.spOtworzZadanie)); });
  miejsce.querySelectorAll('[data-sp-wizyta]').forEach(b => b.onclick = () => { zamknijOkno(); oknoWizyty(Number(b.dataset.spWizyta)); });
  miejsce.querySelectorAll('[data-sp-zrobione]').forEach(b => b.onclick = () => { zamknijOkno(); spZrobione(Number(b.dataset.spZrobione)); });
  spPodepnijKontakt(miejsce, { klient: k.id, poZapisie: () => { zamknijOkno(); if (typeof oknoKlienta === 'function') oknoKlienta(k); } });
}

/* ------------------------------------------------------------------ karta klienta: kto/kiedy, transport, archiwum, łączenie (15.12) */

/* „dodano 01.12.2026 08:15 · Ewa | zmieniono … · Jan” — dla starych wierszy tylko to, co wiadomo (bez osoby). */
function spKtoKiedyHtml(kl) {
  const t = spDodanoZmieniono(kl, kl.utworzyl_imie);
  return t ? `<p class="male slaby sp-kto-kiedy">${escHtml(t)}</p>` : '';
}
/* Dawne dane bez flagi: kwota > 0 = fakturujemy (jak liczą faktury transportowe). */
function spFakturujemy(kl) { return !!Number(kl.fakturujemy_transport) || (Number(kl.kwota_dostawy) > 0 && !kl.zwolniony_transport); }
function spArchiwumHtml(kl) {
  const kiedy = [kl.archiwum_kiedy ? dataZGodzina(kl.archiwum_kiedy) : '', kl.archiwum_kto_imie || ''].filter(Boolean).join(' · ');
  const powod = [kl.archiwum_powod, kl.archiwum_opis].filter(Boolean).join(' — ');
  return `<div class="wstega uwaga"><b>Klient w archiwum.</b> ${escHtml(powod || (kl.polaczony_z ? 'Połączony z innym klientem' : 'Schowany z listy klientów'))}${
    kiedy ? ` <span class="slaby">(${escHtml(kiedy)})</span>` : ''}</div>`;
}
/* „Fakturujemy” i „Zwolniony” wykluczają się (serwer też tego pilnuje); flaga bez kwoty — podpowiedź pod polami. */
function spPodepnijTransport(miejsce) {
  const fk = miejsce.querySelector('#sk-fakturujemy'), zw = miejsce.querySelector('#sk-zwolniony');
  const kw = miejsce.querySelector('#sk-kwota'), uw = miejsce.querySelector('#sk-transport-uwaga');
  const sp = miejsce.querySelector('#sk-warunki-spec'), wa = miejsce.querySelector('#sk-warunki');
  if (!fk || !zw || !kw || !uw) return;
  const odswiez = () => {
    const brakKwoty = fk.checked && !(spLiczba(kw.value) > 0);
    uw.hidden = !brakKwoty;
    uw.textContent = brakKwoty ? 'Podaj kwotę za dostawę — bez niej faktury transportowe pokażą tę dostawę z kwotą 0 zł.' : '';
  };
  fk.addEventListener('change', () => { if (fk.checked) zw.checked = false; odswiez(); });
  zw.addEventListener('change', () => { if (zw.checked) fk.checked = false; odswiez(); });
  kw.addEventListener('input', () => { if (spLiczba(kw.value) > 0 && !zw.checked) fk.checked = true; odswiez(); });
  // Tekst w „Specjalne” = warunki specjalne (wybór obok przestawia się sam; da się go cofnąć).
  if (sp && wa) sp.addEventListener('change', () => { if (sp.value.trim()) wa.value = 'indywidualne'; });
  odswiez();
}
function oknoArchiwizacji(kl) {
  const powody = spLista(spUstawienia || {}, 'powody_archiwum');
  const lista = powody.length ? powody : SP_POWODY_ARCHIWUM;
  okno({
    tytul: 'Archiwizuj klienta',
    tresc: `<p class="slaby">${escHtml(kl.nazwa)} zniknie z listy klientów, Macierzy i wyszukiwarek. Szanse, zadania, historia i dostawy
      zostają — klienta przywrócisz przyciskiem „Przywróć z archiwum” (lista „Archiwum”).</p>
      <label>Powód archiwizacji<select id="ar-powod">${spOpcje(lista.map(x => [x, x]), '', '— wybierz —')}</select></label>
      <label>Opisz powód <span class="slaby" id="ar-opis-wymagany">(opcjonalnie)</span><textarea id="ar-opis" rows="2"></textarea></label>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Archiwizuj', klasa: 'glowny', klik: async z => {
        const powod = val('ar-powod'), opis = val('ar-opis');
        if (!powod) return komunikat('Wybierz powód archiwizacji', 'blad');
        if (powod === SP_POWOD_INNY && !opis) return komunikat('Opisz powód archiwizacji', 'blad');
        const w = await sprobuj(() => SP.post(`/klienci/${kl.id}/archiwizuj`, { powod, opis }), 'Klient przeniesiony do archiwum');
        if (w) { z(); stan._spKlienci = null; pokazEkran('klienci'); }
      } },
    ],
    poOtwarciu: pole => {
      const sel = pole.querySelector('#ar-powod'), dop = pole.querySelector('#ar-opis-wymagany');
      sel.onchange = () => { dop.textContent = sel.value === SP_POWOD_INNY ? '(wymagane)' : '(opcjonalnie)'; };
    },
  });
}
async function spPrzywrocKlienta(kl) {
  if (!await potwierdz('Przywrócić klienta z archiwum?', `${kl.nazwa} wróci na listę klientów, do Macierzy i wyszukiwarek.`)) return;
  const w = await sprobuj(() => SP.post(`/klienci/${kl.id}/przywroc`), 'Klient przywrócony');
  if (w) { zamknijOkno(); stan._spKlienci = null; pokazEkran('klienci'); }
}
const SP_POWODY_DUPLIKATU = { nip: 'ten sam NIP', nazwa_adres: 'ta sama nazwa i adres', telefon: 'ten sam telefon',
  nazwa: 'ta sama nazwa', nip_inny_adres: 'ten sam NIP, inny adres (oddział)' };
function spOpisKlientaPary(x) {
  return [x.nip ? 'NIP ' + x.nip : '', [x.ulica, x.miasto].filter(Boolean).join(', '), x.telefon || '',
    x.opiekun_imie ? 'opiekun: ' + x.opiekun_imie : ''].filter(Boolean).join(' · ');
}
/* Połączenie: drugi klient przechodzi do archiwum (powód „Duplikat”), jego szanse, zadania, wyjazdy, historia i zamówienia
   przechodzą do pierwszego; dostawy w Trasach zostają przy swoich wierszach (serwer /klienci/<id>/polacz). */
async function spPolacz(celId, celNazwa, drugiId, drugiNazwa) {
  if (!await potwierdz('Połączyć klientów?', `Zostaje: ${celNazwa}. Do archiwum (powód „Duplikat”): ${drugiNazwa}. `
    + 'Szanse, zadania, wyjazdy, notatki i zamówienia przejdą do klienta, który zostaje; dostawy w Trasach zostają przy swoich wpisach.')) return false;
  const w = await sprobuj(() => SP.post(`/klienci/${celId}/polacz`, { z: drugiId }), 'Połączono');
  if (w) stan._spKlienci = null;
  return !!w;
}
async function oknoPolaczZPodobnym(kl) {
  zamknijOkno();
  let pary = [];
  try { pary = spLista(await SP.get('/duplikaty')); } catch (e) { pary = []; }
  const moje = pary.filter(p => p.polacz !== false && (String(p.a.id) === String(kl.id) || String(p.b.id) === String(kl.id)))
    .map(p => ({ inny: String(p.a.id) === String(kl.id) ? p.b : p.a, powod: p.powod }));
  await spKlienci();
  okno({
    tytul: 'Połącz z podobnym',
    szerokie: true,
    tresc: `<p class="slaby">Zostaje <b>${escHtml(kl.nazwa)}</b> — uzupełnij w nim właściwe dane. Wybrany klient trafi do archiwum,
      a jego szanse, zadania, wyjazdy i notatki przejdą tutaj.</p>
      ${moje.length ? `<h3 class="sp-sekcja">${ikonka('szukaj')}Podobni</h3><div class="sp-lista">${moje.map(m => `
        <button type="button" class="sp-wiersz sp-klik" data-pl-drugi="${escHtml(m.inny.id)}" data-pl-nazwa="${escHtml(m.inny.nazwa)}">
          <span class="sp-ikona" aria-hidden="true">${ikonka('firma')}</span>
          <span class="sp-srodek"><span class="sp-tytul">${escHtml(m.inny.nazwa)}</span>
            <span class="sp-opis">${escHtml(spOpisKlientaPary(m.inny))}</span></span>
          <span class="sp-prawo"><span class="plakietka p-oczekuje">${escHtml(SP_POWODY_DUPLIKATU[m.powod] || m.powod)}</span></span>
        </button>`).join('')}</div>` : '<p class="male slaby">Program nie znalazł podobnych klientów (NIP, nazwa, adres, telefon). Możesz wskazać klienta ręcznie.</p>'}
      ${spPoleKlienta('pl-inny', '')}`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Połącz z wybranym', klasa: 'glowny', klik: async z => {
        const inny = spKlientZPola('pl-inny');
        if (!inny) return komunikat('Wybierz klienta z listy', 'blad');
        if (String(inny.id) === String(kl.id)) return komunikat('To ten sam klient', 'blad');
        if (await spPolacz(kl.id, kl.nazwa, inny.id, inny.nazwa)) { z(); pokazEkran('klienci'); }
      } },
    ],
    poOtwarciu: pole => pole.querySelectorAll('[data-pl-drugi]').forEach(b => b.onclick = async () => {
      if (await spPolacz(kl.id, kl.nazwa, Number(b.dataset.plDrugi), b.dataset.plNazwa)) { zamknijOkno(); pokazEkran('klienci'); }
    }),
  });
}
/* „Znajdź duplikaty” (Szef, lista klientów): pary podobnych klientów; przy każdej — który zostaje. */
async function oknoDuplikatow() {
  let pary;
  try { pary = spLista(await SP.get('/duplikaty')); } catch (e) { komunikat(spOpisBledu(e), 'blad'); return; }
  const doLaczenia = pary.filter(p => p.polacz !== false), info = pary.filter(p => p.polacz === false);
  const strona = (x, para, ktory) => `<div class="sp-para-klient">
      <b>${escHtml(x.nazwa)}</b><span class="male slaby">${escHtml(spOpisKlientaPary(x)) || '&nbsp;'}</span>
      <button type="button" class="maly" data-dp-para="${para}" data-dp-zostaje="${ktory}">Zostaw ten, połącz</button></div>`;
  okno({
    tytul: 'Znajdź duplikaty',
    szerokie: true,
    tresc: `<p class="slaby">Pary klientów o tym samym NIP-ie, telefonie albo nazwie (po ujednoliceniu). Wybierz, który wpis zostaje —
      drugi trafi do archiwum, a jego szanse, zadania i historia przejdą do pierwszego.</p>
      ${doLaczenia.length ? doLaczenia.map((p, i) => `<div class="karta sp-para">
        <div class="sp-para-powod"><span class="plakietka p-oczekuje">${escHtml(SP_POWODY_DUPLIKATU[p.powod] || p.powod)}</span></div>
        <div class="dwie">${strona(p.a, i, 'a')}${strona(p.b, i, 'b')}</div></div>`).join('')
        : '<div class="pusto">Nie ma podobnych klientów do połączenia.</div>'}
      ${info.length ? `<details class="sp-zamkniete"><summary class="male">Ten sam NIP pod innym adresem — oddziały, tylko informacja (${info.length})</summary>
        <div class="sp-lista">${info.map(p => `<div class="sp-wiersz"><span class="sp-srodek"><span class="sp-tytul">${escHtml(p.a.nazwa)} · ${escHtml(p.b.nazwa)}</span>
          <span class="sp-opis">${escHtml([p.a.miasto, p.b.miasto].filter(Boolean).join(' · '))}</span></span></div>`).join('')}</div></details>` : ''}`,
    przyciski: [{ napis: 'Zamknij', klik: z => { z(); pokazEkran('klienci'); } }],
    poOtwarciu: pole => pole.querySelectorAll('[data-dp-para]').forEach(b => b.onclick = async () => {
      const p = doLaczenia[Number(b.dataset.dpPara)];
      const [cel, drugi] = b.dataset.dpZostaje === 'a' ? [p.a, p.b] : [p.b, p.a];
      if (await spPolacz(cel.id, cel.nazwa, drugi.id, drugi.nazwa)) { zamknijOkno(); oknoDuplikatow(); }
    }),
  });
}

/* ------------------------------------------------------------------ lista klientów: filtry sprzedaży */

/* Ta sama lista klientów co dotąd; z funkcją sprzedaży dochodzą filtry Moi / opiekun / status / źródło (pamiętane do odświeżenia)
   i pola sprzedaży w wierszu. Dane sprzedaży dociągamy raz z /api/sprzedaz/klienci; bez nich lista działa jak dawniej. */
function spFiltrKlientow() {
  return Object.assign({ moi: '', opiekun: '', status: '', zrodlo: '', prospecting: '', archiwum: '' }, stan._spFiltrKlientow || {});
}
/* Pola sprzedaży dokładane do wiersza kartoteki Tras (lista i okno klienta). */
const SP_POLA_WIERSZA = ['status_sprz', 'opiekun', 'opiekun_imie', 'zrodlo', 'prospecting', 'prospecting_od', 'szanse_aktywne', 'szanse_suma',
  'moj', 'nip', 'email', 'osoba', 'telefon', 'archiwum_powod', 'archiwum_opis', 'archiwum_kiedy', 'archiwum_kto_imie', 'polaczony_z'];
async function spWzbogacKlientow(lista) {
  if (!spMaSprzedaz()) return lista;
  const f = spFiltrKlientow();
  let s, arch;
  try {
    [s, arch] = await Promise.all([SP.get('/klienci').then(x => spLista(x, 'klienci')),
      SP.get('/klienci?archiwum=tylko').then(x => spLista(x, 'klienci')).catch(() => [])]);
  } catch (e) { return lista; }
  stan._spKlienci = null;
  stan._spArchiwumIle = arch.length;
  // Handlowiec i przedstawiciel: moi klienci na wierzchu, pod nimi reszta (szukanie obejmuje wszystkich).
  const moiNaWierzch = l => (spWidziZespol() ? l : l.slice().sort((a, b) => spMoj(b) - spMoj(a)));
  const dolacz = (k, x) => {
    const w = Object.assign({}, k);
    SP_POLA_WIERSZA.forEach(p => { if (x[p] !== undefined && (w[p] === undefined || w[p] === null || w[p] === '' || p !== 'telefon')) w[p] = x[p]; });
    return w;
  };
  // „Archiwum N” (15.12): lista samego archiwum z modułu sprzedaży; dane Tras wiersza, gdy kartoteka je ma (pokaż schowane).
  if (f.archiwum) {
    const wgBazy = new Map((lista || []).map(k => [String(k.id), k]));
    return moiNaWierzch(arch.map(x => dolacz(Object.assign({}, x, wgBazy.get(String(x.id)) || {}, { aktywny: 0 }), x)));
  }
  if (!s.length) return lista;
  const wg = new Map(s.map(x => [String(x.id), x]));
  // Handlowiec / przedstawiciel: lista tylko z modułu sprzedaży. Cudzy klient (moj:false) przychodzi skrótem z adresem
  // i położeniem (§6.1) — w liście to zwykły, czynny wiersz z imieniem opiekuna, nie „(ukryty)” (B6).
  if (!lista || !lista.length) return moiNaWierzch(s.map(x => Object.assign({ aktywny: 1 }, x)));
  return moiNaWierzch(lista.map(k => {
    const x = wg.get(String(k.id));
    return x ? dolacz(k, x) : k;
  }));
}
function spFiltryKlientowHtml() {
  if (!spMaSprzedaz()) return '';
  const f = spFiltrKlientow();
  const statusy = ((spUstawienia || SP_DOMYSLNE).statusy || []).map(s => [s.kod, s.nazwa]);
  const akt = k => (f[k] ? ' class="filtr-aktywny"' : '');
  const ileArch = Number(stan._spArchiwumIle) || 0;
  return `<div class="filtry-listy" id="k-filtry-sprzedazy" role="group" aria-label="Filtry sprzedaży"><div class="filtry-pasek">
    <label${akt('moi')}>Czyi klienci<select data-k-sp="moi">${spOpcje([['1', 'Tylko moi']], f.moi, 'Wszyscy klienci')}</select></label>
    ${spWidziWszystkich() ? `<label${akt('opiekun')}>Opiekun<select data-k-sp="opiekun"><option value="">Wszyscy</option><option value="-"${f.opiekun === '-' ? ' selected' : ''}>Bez opiekuna</option>${
      spOpcjeOsob(f.opiekun)}</select></label>` : ''}
    <label${akt('status')}>Status<select data-k-sp="status">${spOpcje(statusy, f.status, 'Wszystkie')}</select></label>
    <label${akt('zrodlo')}>Źródło<select data-k-sp="zrodlo">${spOpcje(SP_ZRODLA, f.zrodlo, 'Wszystkie')}</select></label>
    <label${akt('prospecting')}>Prospecting<select data-k-sp="prospecting">${spOpcje([['1', 'Tylko z prospectingu'], ['0', 'Bez prospectingu']], f.prospecting, 'Wszyscy')}</select></label>
    <button type="button" class="chip${f.archiwum ? ' wybrany' : ''}" aria-pressed="${f.archiwum ? 'true' : 'false'}" data-k-sp-archiwum>${ikonka('paczka')}Archiwum ${escHtml(String(ileArch))}</button>
    ${spSzef() && spMozeZmieniac() ? `<button type="button" class="chip" data-k-sp-duplikaty>${ikonka('szukaj')}Znajdź duplikaty</button>` : ''}
  </div></div>`;
}
/* 17.12 (zgłoszenie „nie da się filtrować prospectingu”): licznik nad listą i pusty wynik muszą wiedzieć, że filtr sprzedaży
   zawęża listę — dawniej licznik stał na „N klientów w kartotece”, a pusty wynik mówił „Kartoteka klientów jest pusta”. */
function spFiltrKlientowAktywny() {
  if (!spMaSprzedaz()) return false;
  const f = spFiltrKlientow();
  return ['moi', 'opiekun', 'status', 'zrodlo', 'prospecting'].some(p => f[p]);
}
function spArchiwumKlientow() { return spMaSprzedaz() && !!spFiltrKlientow().archiwum; }
function spWyczyscFiltryKlientow() { stan._spFiltrKlientow = {}; }
function spPasujeKlient(k) {
  if (!spMaSprzedaz()) return true;
  const f = spFiltrKlientow();
  if (f.moi && !spMoj(k)) return false;
  if (f.opiekun === '-' && k.opiekun) return false;
  if (f.opiekun && f.opiekun !== '-' && String(k.opiekun) !== String(f.opiekun)) return false;
  if (f.status && k.status_sprz !== f.status) return false;
  if (f.zrodlo && k.zrodlo !== f.zrodlo) return false;
  if (f.prospecting === '1' && !Number(k.prospecting)) return false;
  if (f.prospecting === '0' && Number(k.prospecting)) return false;
  return true;
}
/* Szukanie jak w CRM: nazwa, NIP, osoba, telefon, e-mail, miasto (i ulica z kartoteki Tras). */
function spTekstSzukania(k) {
  return [k.nazwa, k.miasto, k.ulica, k.telefon, k.nip, String(k.nip || '').replace(/\D/g, ''), k.osoba, k.email].filter(Boolean).join(' ');
}
/* Status jako plakietka w barwie statusu z Ustawień (W20), obok „opiekun: …” („opiekun: Ty” przy moim kliencie). */
function spPlakietkaStatusu(kod) {
  if (!kod) return '';
  const s = ((spUstawienia || SP_DOMYSLNE).statusy || []).find(x => x.kod === kod) || {};
  const kolor = /^#[0-9a-f]{3,8}$/i.test(s.kolor || '') ? s.kolor : '';
  return `<span class="plakietka sp-status"${kolor ? ` style="--sp-kolor:${kolor}"` : ''}>${escHtml(s.nazwa || kod)}</span>`;
}
/* Wiersz listy jak w CRM: osoba · telefon (tel:) · e-mail (mailto:) — w miejsce dawnego „osoba · telefon”. Odnośnik w wierszu-przycisku
   nie otwiera karty klienta (spZatrzymajKlikKontaktu). */
function spKontaktKlienta(k) {
  const tel = String(k.telefon || '').trim(), mail = String(k.email || '').trim();
  if (!k.osoba && !tel && !mail) return '';
  return `<span class="dopisek sp-kontakt">${[k.osoba ? escHtml(k.osoba) : '',
    tel ? `<a href="tel:${escHtml(tel.replace(/\s/g, ''))}">${escHtml(tel)}</a>` : '',
    mail ? `<a href="mailto:${escHtml(mail)}">${escHtml(mail)}</a>` : ''].filter(Boolean).join(' · ')}</span>`;
}
function spDopisekKlienta(k) {
  if (!spMaSprzedaz()) return '';
  const opiekun = k.opiekun_imie || (k.opiekun ? spImie(k.opiekun) : '');
  // Przegląd 15.12: jeden zapis wszędzie — „opiekun: …”, a przy moim kliencie „opiekun: Ty”.
  const mojKlient = k.moj === true || (k.moj !== false && k.opiekun != null && String(k.opiekun) === String(spJa()));
  const kto = mojKlient ? 'opiekun: Ty' : opiekun ? 'opiekun: ' + opiekun : '';
  const ileSzans = Number(k.szanse_aktywne) || 0;
  const szanse = ileSzans ? `${ileSzans} · ${spZl(k.szanse_suma)}` : '';
  const nip = k.nip ? 'NIP ' + k.nip : '';
  // Archiwum (15.12): powód stoi w plakietce przy nazwie („w archiwum · Duplikat”, biuro.js: etykietaArchiwumKlienta) — tu go nie powtarzamy.
  const prosp = Number(k.prospecting) ? '<span class="plakietka p-planowana">prospecting</span>' : '';
  if (!k.status_sprz && !kto && !szanse && !nip && !prosp) return '';
  return `<span class="dopisek sp-dopisek-klienta">${prosp}${spPlakietkaStatusu(k.status_sprz)}${
    [nip, kto, szanse ? 'szanse: ' + szanse : ''].filter(Boolean).map(t => `<span>${escHtml(t)}</span>`).join('')}</span>`;
}
function spPodepnijFiltryKlientow(pole, przerysuj) {
  pole.querySelectorAll('[data-k-sp]').forEach(el => el.onchange = () => {
    stan._spFiltrKlientow = Object.assign(spFiltrKlientow(), { [el.dataset.kSp]: el.value });
    przerysuj();
  });
  const arch = pole.querySelector('[data-k-sp-archiwum]');
  if (arch) arch.onclick = () => {
    stan._spFiltrKlientow = Object.assign(spFiltrKlientow(), { archiwum: spFiltrKlientow().archiwum ? '' : '1' });
    przerysuj();
  };
  const dup = pole.querySelector('[data-k-sp-duplikaty]');
  if (dup) dup.onclick = () => oknoDuplikatow();
}
/* Telefon i e-mail w wierszu-przycisku listy: klik w odnośnik dzwoni / pisze, a nie otwiera karty (przechwycenie przed przyciskiem). */
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('click', e => {
    if (e.target && e.target.closest && e.target.closest('.sp-kontakt a')) e.stopPropagation();
  }, true);
}

/* ================================================================== PULPIT (kierownictwo i Spedytor) */

/* Pulpit kierownictwa (Menedżer, Szef Sprzedaży, Prezes) — wybory właściciela 17.12.2026:
   P-1  kafelki liczb dnia na samej górze Pulpitu (pod filtrami); dane pobiera Pulpit RAZEM ze swoimi (spDanePulpitu), więc kafelki
        stoją od pierwszego rysunku i nic pod nimi nie skacze. Mapa (wizyty, przedstawiciele) i „Do zaplanowania” rysują się osobno (spNaPulpicie).
   P-4  drugi rząd: sprzedaż miesiąca — marża wobec celu, prognoza na koniec, tempo zespołu (KPI), skuteczność szans.
   P-6  „Rytm zespołu”: pasek na osobę — zrobione % celów miesiąca wobec upływu miesiąca (kreska), kolor = stan rytmu jak w Sprzedaży.
   P-10 na telefonie każdy rząd kafelków to jeden poziomo przewijany rząd (style.css, .pulpit-sp).
   P-11 kafelek prowadzi do swojej listy (spCelKafla) — kafelek GK z „i”: <div class="gk-kafelek"> z <button class="gk-kafelek-cel">.
   Na Pulpicie bez zieleni (STYL-GK §1c): liczba w kafelku jest zwykła, żółta albo czerwona. Spedytor (konto biura) — „Do zaplanowania”. */
async function spDanePulpitu() {
  if (!czytaJakSzef()) return null;
  const [st, marza] = await Promise.all([
    SP.get('/start?zespol=1').catch(() => null),
    SP.get('/marza?miesiac=' + encodeURIComponent(spMiesiac())).catch(() => null),
  ]);
  return st && st.zespol ? { zespol: st.zespol, marza } : null;
}

/* Dokąd prowadzi kafelek Pulpitu (P-11). Czysta funkcja (testy w Node): { ekran, param } albo { przewin: '#id' }. */
function spCelKafla(kod, o) {
  const dzien = (o && o.data) || dzisiaj();
  if (kod === 'dostawy') return { ekran: 'trasy', param: { data: dzien, widok: 'dzien' } };
  if (kod === 'wizyty') return { ekran: 'sprzedaz', param: { czesc: 'wizyty', filtr: { tryb: 'dzien', dzien } } };
  // Zamówienia od przedstawicieli czekają w „Do zaplanowania” niżej na Pulpicie; Prezes tej sekcji nie ma — idzie do Szans.
  if (kod === 'zamowienia') return o && o.doZaplanowania ? { przewin: '#p-do-zaplanowania' } : { ekran: 'sprzedaz', param: { czesc: 'szanse' } };
  if (kod === 'zalegle') return { ekran: 'sprzedaz', param: { czesc: 'zadania', filtr: { widok: 'zalegle', osoba: '' } } };
  if (kod === 'tempo') return { ekran: 'kpi', param: { czesc: 'cele', kpi: { mOkres: 'ten' } } };
  if (kod === 'marza' || kod === 'prognoza' || kod === 'skutecznosc') {
    return { ekran: 'kpi', param: { czesc: 'sprzedaz', sp: { czesc: 'marza', mOkres: 'ten' } } };
  }
  return null;
}

/* Kwota w kafelku: „184 tys.” (od 10 000 zł, żeby liczba mieściła się w kafelku telefonu), mniejsza — pełna („4 800 zł”). */
function spKwotaKafla(x) {
  if (x === null || x === undefined || x === '' || !Number.isFinite(Number(x))) return '—';
  const n = Number(x);
  return Math.abs(n) >= 10000 ? spTysiace(Math.round(n / 1000)) + ' tys.' : spZl(n);
}

/* Kafelek klikalny z „i” (STYL-GK §1c). `kod` = cel kliknięcia (spCelKafla) i zaczep testów. */
function spKafelPulpitu(kod, napis, wartosc, klasa, dopisek, opis) {
  let info = '';
  if (opis && typeof MiaryTras !== 'undefined') {
    const klucz = 'sp-pulpit-' + kod;
    MiaryTras.DEFINICJE[klucz] = { nazwa: napis, tekst: opis };
    info = MiaryTras.przycisk(klucz);
  }
  return `<div class="${escHtml(['gk-kafelek', klasa].filter(Boolean).join(' '))}" data-p-kafel="${escHtml(kod)}"${opis ? ` title="${escHtml(napis + ' — ' + opis)}"` : ''}>`
    + `<button type="button" class="gk-kafelek-cel" data-p-kafel-cel="${escHtml(kod)}" aria-label="${escHtml(`${napis}: ${wartosc}. Pokaż listę`)}">`
    + `<span class="etykieta">${escHtml(napis)}</span><b>${escHtml(String(wartosc))}</b><small>${escHtml(dopisek || '')}</small></button>${info}</div>`;
}

/* Stan liczby w kafelku procentu celu (Pulpit: bez zieleni) — < 80 % czerwona, 80–99 % żółta, od 100 % zwykła. */
function spKlasaPulpitu(proc) {
  if (proc === null || proc === undefined || proc === '' || !Number.isFinite(Number(proc))) return '';
  return Number(proc) >= 100 ? '' : Number(proc) >= 80 ? 'uwaga' : 'pilne';
}
const SP_KLASA_RYTMU_PULPITU = { w_rytmie: '', lekko_za: 'uwaga', poza_rytmem: 'pilne' };

/* HTML trzech bloków: liczby dnia, sprzedaż miesiąca, rytm zespołu. Czysta funkcja (testy w Node). */
function spPulpitHtml(d, o) {
  if (!d || !d.zespol) return '';
  const z = d.zespol, m = d.marza || {};
  const dzien = (o && o.data) || dzisiaj();
  const trasy = (o && o.trasy) || [];
  // Dostawy dnia z Pulpitu (te same trasy co lista niżej); dziś — z serwera sprzedaży, gdy podał (§6.3 dostawy_dzis).
  const dd = dzien === dzisiaj() && z.dostawy_dzis ? z.dostawy_dzis
    : { wszystkie: trasy.reduce((s, t) => s + (t.ile || 0), 0), w_drodze: trasy.filter(t => t.status === 'w_toku').length };
  const wz = z.wizyty_dzis || {};
  const dnia = [
    spKafelPulpitu('dostawy', dzien === dzisiaj() ? 'Dostawy dziś / w drodze' : 'Dostawy dnia / w drodze', `${dd.wszystkie || 0} / ${dd.w_drodze || 0}`, '',
      'wszystkie / w drodze', 'Punkty dostaw dnia na wszystkich trasach i ile z nich jest teraz w drodze. Kliknij — trasy tego dnia.'),
    spKafelPulpitu('wizyty', 'Wizyty w terenie', `${wz.zrobione || 0} / ${wz.wszystkie || 0}`, '', 'zakończone / zaplanowane',
      'Wizyty handlowców i przedstawicieli zaplanowane na dziś (bez odwołanych) i ile z nich już zakończono. Kliknij — wizyty dnia.'),
    spKafelPulpitu('zamowienia', 'Nowe zamówienia i szanse', `${z.nowe_zamowienia || 0} / ${z.nowe_szanse_dzis || 0}`, z.nowe_zamowienia ? 'uwaga' : '',
      'zamówienia / szanse', 'Zamówienia od przedstawicieli czekające u Spedytora i szanse dodane dziś. Kliknij — „Do zaplanowania” albo Szanse.'),
    // GK-KAFELKI (7.12): na Pulpicie kafelka z zerem nie ma; alarm = sama czerwona liczba.
    z.zalegle ? spKafelPulpitu('zalegle', 'Zaległe zadania sprzedaży', z.zalegle, 'pilne', 'po terminie',
      'Niezrobione zadania handlowców i przedstawicieli z terminem przed dziś. Kliknij — lista zaległych zadań.') : '',
  ];
  // P-4: sprzedaż miesiąca. Kafelka bez danych nie ma (cel marży wpisuje Szef Sprzedaży, KPI — cele osób).
  const tempo = z.tempo_kpi || {};
  const miesiac = [
    m.cel != null || m.zrealizowana != null ? spKafelPulpitu('marza', 'Marża wobec celu',
      m.realizacja_proc != null ? spProc(m.realizacja_proc) : spKwotaKafla(m.zrealizowana), '',
      m.cel != null ? `${spKwotaKafla(m.zrealizowana)} z ${spKwotaKafla(m.cel)}` : 'cel nie jest wpisany',
      'Marża zrealizowana w tym miesiącu (wpisuje Szef Sprzedaży) jako procent celu marży. Kliknij — KPI → Sprzedaż → Marża.') : '',
    m.cel != null && m.prognoza_koncowa != null ? spKafelPulpitu('prognoza', 'Prognoza na koniec', spKwotaKafla(m.prognoza_koncowa),
      spKlasaPulpitu(spProcentZ(m.prognoza_koncowa, m.cel)), `${spProc(spProcentZ(m.prognoza_koncowa, m.cel))} celu`,
      'Marża zrealizowana + prognoza z szans w toku: tyle będzie na koniec miesiąca, jeśli szanse zamkną się jak zwykle.') : '',
    tempo.procent != null ? spKafelPulpitu('tempo', 'Tempo zespołu', spProc(tempo.procent), SP_KLASA_RYTMU_PULPITU[tempo.stan] || spKlasaPulpitu(tempo.procent),
      (SP_STANY_RYTMU[tempo.stan] || spStanRytmu(tempo.procent))[0],
      'Średnie tempo celów KPI zespołu: wynik do dziś wobec celu do końca bieżącego tygodnia. Kliknij — KPI → Cele.') : '',
    m.win_rate_miesiac_proc != null ? spKafelPulpitu('skutecznosc', 'Skuteczność szans', spProc(m.win_rate_miesiac_proc), '', 'w tym miesiącu',
      'Udział wygranych wśród szans zamkniętych w tym miesiącu.') : '',
  ].filter(Boolean);
  const dzis = spData(dzisiaj());
  const blokMiesiaca = miesiac.length ? `<section class="karta scisla pulpit-sp-miesiac" aria-label="Sprzedaż w tym miesiącu">
      <h2>Sprzedaż — ${escHtml(spNazwaMiesiaca(spMiesiac()))} <span class="male slaby">stan na ${escHtml(dzis)}</span></h2>
      <div class="gk-kafelki bez-karty sp-kafelki">${miesiac.join('')}</div></section>` : '';
  return `<div class="kafelki-liczb gk-kafelki sp-kafelki" aria-label="Liczby dnia — dostawy i sprzedaż">${dnia.join('')}</div>${blokMiesiaca}${spRytmPulpituHtml(z)}`;
}
function spProcentZ(a, b) { return Number(b) ? Math.round(Number(a) / Number(b) * 1000) / 10 : null; }

/* P-6: „Rytm zespołu” — wiersz na osobę: imię, pasek „zrobione % celów miesiąca” z kreską upływu miesiąca, procent w kolorze stanu
   (te same klasy co Sprzedaż → Rytm zespołu: w rytmie / lekko za tempem / poza rytmem). Bez celów KPI karty nie ma. */
function spRytmPulpituHtml(z) {
  const rytm = spLista(z, 'rytm').filter(r => r && (r.wynik_proc != null || r.tempo_proc != null));
  if (!rytm.length) return '';
  const uplyw = z.uplyw_proc != null ? Number(z.uplyw_proc) : (rytm[0].uplyw_proc != null ? Number(rytm[0].uplyw_proc) : null);
  const szer = x => Math.max(0, Math.min(100, Number(x) || 0));
  return `<section class="karta scisla pulpit-rytm" aria-label="Rytm zespołu">
    <h2>Rytm zespołu${uplyw != null ? ` <span class="male slaby">upłynęło ${escHtml(spProc(uplyw))} miesiąca</span>` : ''}
      <button type="button" class="maly" data-p-kafel-cel="tempo">Szczegóły</button></h2>
    <div class="pulpit-rytm-lista">${rytm.map(r => {
      const imie = r.imie || spImie(r.osoba);
      const [napis, klasa] = spStanRytmu(r.tempo_proc, r.stan);
      const wynik = r.wynik_proc != null ? Number(r.wynik_proc) : null;
      const pkt = r.pkt === null || r.pkt === undefined ? '' : `${Number(r.pkt) > 0 ? '+' : ''}${Number(r.pkt)} pkt`;
      const opis = [wynik != null ? `zrobione ${spProc(wynik)} celów miesiąca` : '', uplyw != null ? `upłynęło ${spProc(uplyw)} miesiąca` : '',
                    r.tempo_proc != null ? `tempo ${spProc(r.tempo_proc)}` : '', pkt, napis].filter(Boolean).join(' · ');
      return `<div class="pulpit-rytm-wiersz" title="${escHtml(imie + ': ' + opis)}">
        <span class="pulpit-rytm-osoba">${escHtml(imie)}</span>
        <span class="pulpit-rytm-pasek" role="img" aria-label="${escHtml(opis)}"><i class="${escHtml(klasa)}" style="width:${szer(wynik)}%"></i>${
          uplyw != null ? `<span class="pulpit-rytm-uplyw" style="left:${szer(uplyw)}%"></span>` : ''}</span>
        <b class="sp-stan-rytmu ${escHtml(klasa)}">${escHtml(wynik != null ? spProc(wynik) : '—')}</b>
      </div>`;
    }).join('')}</div></section>`;
}

/* Rysuje bloki w #p-sprzedaz (wołane przez Pulpit zaraz po wstawieniu szablonu, z danymi z spDanePulpitu) i podpina kliknięcia. */
function spKafelkiPulpitu(el, d, o) {
  if (!el) return;
  el.innerHTML = spPulpitHtml(d, o);
  el.classList.toggle('pulpit-sp', !!el.innerHTML);
  spPodlaczInfo(el);
  el.querySelectorAll('[data-p-kafel-cel]').forEach(b => b.onclick = () => {
    const doZapl = document.getElementById('p-do-zaplanowania');
    const cel = spCelKafla(b.dataset.pKafelCel, { data: (o && o.data) || dzisiaj(), doZaplanowania: !!(doZapl && doZapl.firstElementChild) });
    if (!cel) return;
    if (cel.przewin) { const x = document.querySelector(cel.przewin); if (x) x.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    pokazEkran(cel.ekran, cel.param);
  });
}

/* Po narysowaniu Pulpitu: wizyty i przedstawiciele na mapie „Gdzie są auta” (kierownictwo, dziś) i „Do zaplanowania” (Spedytor). */
async function spNaPulpicie(pole, o) {
  const kierownictwo = czytaJakSzef();
  const zaplanuj = kontoBiura() && !jestPrezesem();
  const doZapl = pole.querySelector('#p-do-zaplanowania');
  const dzien = o.data || dzisiaj();
  if (kierownictwo && o.mapa && dzien === dzisiaj() && typeof Mapa !== 'undefined' && Mapa.znacznikOsoby) {
    const m = await SP.get('/mapa').catch(() => null);
    if (m && pole.isConnected) {
      // B7: wizyty dnia (położenie klienta) — kółko z numerem wizyty w kolejności godzin; przedstawiciel — pomarańczowe inicjały.
      spLista(m, 'wizyty').filter(v => v.lat != null && v.lon != null)
        .sort((a, b) => String(a.godzina || '99').localeCompare(String(b.godzina || '99'))).forEach((v, i) => {
          const [napis] = SP_STAN_WIZYTY[v.stan] || [v.stan || ''];
          Mapa.znacznikOsoby(o.mapa, [v.lat, v.lon], String(i + 1), 'wizyta-sp' + (v.stan === 'zrobiona' ? ' zrobiona' : ''),
            `<b>${escHtml(v.klient_nazwa || '')}</b>${v.miasto ? ', ' + escHtml(v.miasto) : ''}<br>Wizyta${v.godzina ? ' ' + escHtml(v.godzina) : ''}`
            + `${v.osoba_imie ? ' · ' + escHtml(v.osoba_imie) : ''}<br>${escHtml(napis)}`);
        });
      spLista(m, 'auta').filter(x => x.rodzaj === 'przedstawiciel' && x.lat != null && x.lon != null).forEach(x => {
        const imie = x.kierowca_imie || x.nazwa || '';
        const inicjaly = String(imie || '?').split(/\s+/).map(c => c[0] || '').join('').slice(0, 2).toUpperCase();
        Mapa.znacznikOsoby(o.mapa, [x.lat, x.lon], escHtml(inicjaly), 'przedstawiciel',
          `<b>${escHtml(imie)}</b><br>Przedstawiciel${x.czas ? '<br>pozycja: ' + escHtml(dataZGodzina(x.czas)) : ''}`);
      });
    }
  }
  if (zaplanuj && doZapl) await spRysujDoZaplanowania(doZapl, o);
}

async function spRysujDoZaplanowania(el, o) {
  let lista;
  try { lista = spLista(await SP.get('/zamowienia?stan=nowe'), 'zamowienia'); } catch (e) { el.innerHTML = ''; return; }
  if (!el.isConnected) return;
  // 16.12: liczba dla zdania „Wszystko w porządku” na Pulpicie (biuro.js, liczbyPulpitu) — przy zamówieniach do zaplanowania go nie ma.
  if (typeof pulpitSprawy !== 'undefined' && pulpitSprawy && (pulpitSprawy.doZaplanowania || 0) !== lista.length) {
    pulpitSprawy.doZaplanowania = lista.length;
    if (typeof rysujLiczbyPulpitu === 'function') rysujLiczbyPulpitu();
  }
  if (!lista.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<h2 style="margin-top:var(--odstep-16)">Do zaplanowania${spLicznikNaglowka(lista.length)}</h2>
    <p class="male slaby" style="margin:0 0 var(--odstep-8)">Zamówienia i zapytania od sprzedaży — wstaw do trasy albo odrzuć z powodem.</p>
    <div class="karta"><div class="sp-lista">${lista.map(z => spWierszZamowienia(z, `<span class="przyciski">
      <button type="button" class="maly glowny" data-sp-wstaw="${escHtml(z.id)}">Wstaw do trasy</button>
      <button type="button" class="maly" data-sp-odrzuc="${escHtml(z.id)}">Odrzuć</button></span>`)).join('')}</div></div>`;
  el.querySelectorAll('[data-sp-wstaw]').forEach(b => b.onclick = () => oknoWstawDoTrasy(lista.find(z => String(z.id) === b.dataset.spWstaw), o));
  el.querySelectorAll('[data-sp-odrzuc]').forEach(b => b.onclick = () => oknoOdrzucZamowienie(lista.find(z => String(z.id) === b.dataset.spOdrzuc)));
}

async function oknoWstawDoTrasy(z, o) {
  if (!z) return;
  const dzien = z.dzien_pref && z.dzien_pref >= dzisiaj() ? z.dzien_pref : ((o && o.data) || dzisiaj());
  const opcjeTras = async d => {
    try {
      const trasy = await API.get('/api/trasy?data=' + d);
      return trasy.filter(t => t.status !== 'odwolana' && t.status !== 'zakonczona')
        .map(t => `<option value="${escHtml(t.id)}">${escHtml(typeof etykietaTrasy === 'function' ? etykietaTrasy(t) : (t.nazwa || 'Trasa ' + t.id))}</option>`).join('');
    } catch (e) { return ''; }
  };
  okno({
    tytul: 'Wstaw do trasy — ' + (z.klient_nazwa || ''),
    tresc: `<p class="slaby">${escHtml(z.tresc || '')}</p>
      <label>Dzień<input type="date" id="wt-dzien" value="${escHtml(dzien)}"></label>
      <label>Trasa<select id="wt-trasa">${await opcjeTras(dzien)}</select></label>
      <p class="male slaby" id="wt-brak" hidden>Tego dnia nie ma otwartej trasy — zaplanuj ją w Trasach albo wybierz inny dzień.</p>`,
    przyciski: [
      { napis: 'Anuluj', klik: zz => zz() },
      { napis: 'Wstaw', klasa: 'glowny', klik: async zz => {
        const trasa = val('wt-trasa');
        if (!trasa) return komunikat('Wybierz trasę', 'blad');
        const w = await sprobuj(() => SP.post(`/zamowienia/${z.id}/zaplanuj`, { trasa: Number(trasa) }), 'Wstawione do trasy');
        if (w) { zz(); spOdswiez(); }
      } },
    ],
    poOtwarciu: pole => {
      const brak = () => { pole.querySelector('#wt-brak').hidden = !!pole.querySelector('#wt-trasa').options.length; };
      brak();
      pole.querySelector('#wt-dzien').onchange = async e => { pole.querySelector('#wt-trasa').innerHTML = await opcjeTras(e.target.value); brak(); };
    },
  });
}

function oknoOdrzucZamowienie(z) {
  if (!z) return;
  okno({
    tytul: 'Odrzuć — ' + (z.klient_nazwa || ''),
    tresc: `<label>Powód (przedstawiciel go zobaczy)<textarea id="oz-powod"></textarea></label>`,
    przyciski: [
      { napis: 'Anuluj', klik: zz => zz() },
      { napis: 'Odrzuć', klasa: 'niszczacy', klik: async zz => {
        const powod = val('oz-powod');
        if (!powod) return komunikat('Podaj powód', 'blad');
        const w = await sprobuj(() => SP.post(`/zamowienia/${z.id}/odrzuc`, { powod }), 'Odrzucone');
        if (w) { zz(); spOdswiez(); }
      } },
    ],
  });
}

/* ================================================================== STATYSTYKI → SPRZEDAŻ */

/* 19.12 (właściciel: „nie ma co powielać”): KPI → Sprzedaż bez „Tygodniowej realizacji KPI” — ta tabela jest w KPI → Cele. */
const SP_CZESCI_STATYSTYK = [['marza', 'Marża i aktywność'], ['faktury', 'Faktury transportowe'],
                             ['prospecting', 'Prospecting'], ['spotkania', 'Spotkania i telefony']];

/* W9: okresy jak w KPI → Dostawy (te same pigułki i ten sam zapis „Zakres: … (n dni)”, MiaryTras). Część miesięczna
   (Marża; także KPI → Cele) ma pigułki miesięcy: Ten miesiąc · Poprzedni miesiąc · Inny miesiąc. */
// 15.12 (CRM): także Ten tydzień / Poprzedni tydzień / Poprzedni miesiąc — okresy Analityki dawnego CRM obok okresów Dostaw.
const SP_OKRESY = [['dzis', 'Dziś'], ['wczoraj', 'Wczoraj'], ['tydzien', 'Ten tydzień'], ['pop_tydzien', 'Poprzedni tydzień'], ['7dni', 'Ostatnie 7 dni'],
                   ['miesiac', 'Ten miesiąc'], ['pop_miesiac', 'Poprzedni miesiąc'], ['zakres', 'Zakres']];
const SP_OKRESY_MIESIECY = [['ten', 'Ten miesiąc'], ['poprzedni', 'Poprzedni miesiąc'], ['inny', 'Inny miesiąc']];
const SP_OKRESY_CELOW = [['ten', 'Ten miesiąc'], ['nastepny', 'Następny miesiąc'], ['poprzedni', 'Poprzedni miesiąc'], ['inny', 'Inny miesiąc']];   // 28.12: plan na przód
function spMiesiacObok(rm, o) { const d = new Date(rm + '-01T12:00:00'); d.setMonth(d.getMonth() + o); return dataLokalna(d).slice(0, 7); }
function spZakresOkresu(okres, od, doDnia) {
  const dzis = dzisiaj();
  if (okres === 'zakres' && od && doDnia) return [od, doDnia];
  if (okres === 'tydzien') return [spPoniedzialek(dzis), dzis];
  if (okres === 'pop_tydzien') { const pn = spPrzesun(spPoniedzialek(dzis), -7); return [pn, spPrzesun(pn, 6)]; }
  if (okres === 'pop_miesiac') { const d = new Date(dzis.slice(0, 8) + '01T12:00:00'); d.setDate(0); const k = dataLokalna(d); return [k.slice(0, 8) + '01', k]; }
  const z = typeof MiaryTras !== 'undefined' ? MiaryTras.okres(okres, dzis) : null;
  return z ? [z.od, z.do] : [dzis.slice(0, 8) + '01', dzis];
}
function spMiesiacWyboru(f) {
  if (f.mOkres === 'poprzedni') { const d = new Date(dzisiaj().slice(0, 8) + '01T12:00:00'); d.setMonth(d.getMonth() - 1); return dataLokalna(d).slice(0, 7); }
  if (f.mOkres === 'nastepny') return spMiesiacObok(spMiesiac(), 1);
  if (f.mOkres === 'inny' && /^\d{4}-\d{2}$/.test(f.miesiac || '')) return f.miesiac;
  return spMiesiac();
}

async function rysujStatystykiSprzedazy(pole, param) {
  await spUst(); await spOsoby();
  const f = Object.assign({ czesc: 'marza', okres: 'miesiac', od: '', do: '', osoba: '', mOkres: 'ten', miesiac: '' }, stan._spFiltrStat || {}, (param || {}).sp || {});
  if (!SP_OKRESY.some(o => o[0] === f.okres)) f.okres = 'miesiac';
  if (!SP_CZESCI_STATYSTYK.some(c => c[0] === f.czesc)) f.czesc = 'marza';      // zapamiętane „kpi” sprzed 19.12
  stan._spFiltrStat = f;
  const miesieczna = f.czesc === 'marza';
  const miesiac = spMiesiacWyboru(f);
  const [rm, mm] = miesiac.split('-').map(Number);
  const [od, doDnia] = miesieczna ? [miesiac + '-01', dataLokalna(new Date(rm, mm, 0, 12))] : spZakresOkresu(f.okres, f.od, f.do);
  const z = typeof MiaryTras !== 'undefined' ? MiaryTras.zakres(od, doDnia) : { opis: `${spData(od)} – ${spData(doDnia)}`, dni: 0 };
  const osoby = (stan._spOsoby || []).filter(o => spLista(o, 'funkcje').some(x => x === 'handlowiec' || x === 'przedstawiciel'));
  pole.innerHTML = `
    <div class="sp-przewijane">${spChipy(SP_CZESCI_STATYSTYK, f.czesc, 'data-sps-czesc', 'Sprzedaż — części')}</div>
    <div class="sp-przewijane">${miesieczna ? spChipy(SP_OKRESY_MIESIECY, f.mOkres, 'data-sps-mokres', 'Miesiąc')
      : spChipy(SP_OKRESY, f.okres, 'data-sps-okres', 'Okres')}</div>
    ${miesieczna && f.mOkres === 'inny' ? `<div class="filtry-listy"><div class="filtry-pasek"><label>Miesiąc<input type="month" data-sps="miesiac" value="${escHtml(miesiac)}"></label></div></div>` : ''}
    ${!miesieczna && f.okres === 'zakres' && typeof MiaryTras !== 'undefined' ? `<div id="sps-zakres">${MiaryTras.poleZakresu({ od, do: doDnia }, '')}</div>` : ''}
    ${f.czesc !== 'faktury' && osoby.length > 1 ? `<div class="filtry-listy"><div class="filtry-pasek"><label${f.osoba ? ' class="filtr-aktywny"' : ''}>Osoba<select data-sps="osoba"><option value="">Wszyscy</option>${
      osoby.map(o => `<option value="${escHtml(o.id)}"${String(o.id) === String(f.osoba) ? ' selected' : ''}>${escHtml(o.imie)}</option>`).join('')}</select></label></div></div>` : ''}
    <div class="okres-i-pobierz"><p class="slaby okres-opis">${miesieczna ? `Miesiąc: ${escHtml(spNazwaMiesiaca(miesiac))}`
      : `Zakres: ${escHtml(z.opis || '')}${z.dni ? ` (${z.dni} ${z.dni === 1 ? 'dzień' : 'dni'})` : ''}`}</p>
      ${typeof GKPliki !== 'undefined' && (typeof mozePobieracPliki !== 'function' || mozePobieracPliki())
        ? `<span class="sp-druk-pobierz"><button type="button" class="maly" id="sps-drukuj" title="Otworzy się okno druku — możesz też wybrać „Zapisz jako PDF”">${
          ikonka('drukuj')}Drukuj / PDF</button>${GKPliki.menu({ grupy: [{ co: 'sprzedaz', formaty: ['xlsx', 'pdf'] }] })}</span>` : ''}</div>
    <div id="sps-tresc"><div class="pusto">Liczę…</div></div>`;
  const ustaw = zm => pokazEkran('kpi', { czesc: 'sprzedaz', sp: Object.assign(f, zm) });
  pole.querySelectorAll('[data-sps-czesc]').forEach(b => b.onclick = () => ustaw({ czesc: b.dataset.spsCzesc }));
  pole.querySelectorAll('[data-sps-okres]').forEach(b => b.onclick = () => ustaw({ okres: b.dataset.spsOkres, od: f.od || od, do: f.do || doDnia }));
  pole.querySelectorAll('[data-sps-mokres]').forEach(b => b.onclick = () => ustaw({ mOkres: b.dataset.spsMokres, miesiac: f.miesiac || miesiac }));
  pole.querySelectorAll('[data-sps]').forEach(el => el.onchange = () => { if (el.value || el.dataset.sps === 'osoba') ustaw({ [el.dataset.sps]: el.value }); });
  const formZakresu = pole.querySelector('#sps-zakres form');
  if (formZakresu) formZakresu.onsubmit = ev => {
    ev.preventDefault();
    const zz = MiaryTras.zakres(formZakresu.od.value, formZakresu.do.value);
    if (zz.blad) return komunikat(zz.blad, 'blad');
    ustaw({ okres: 'zakres', od: zz.od, do: zz.do });
  };
  const tresc = pole.querySelector('#sps-tresc');
  const os = f.osoba ? { osoba: f.osoba } : {};
  let d;
  try {
    // Każda część z własnego zapytania serwera (§6.12–6.14).
    if (f.czesc === 'faktury') d = { faktury: await SP.get('/faktury?' + new URLSearchParams({ od, do: doDnia, stan: 'wszystkie' })) };
    else {
      const [st, mz] = await Promise.all([
        SP.get('/statystyki?' + new URLSearchParams(Object.assign({ od, do: doDnia }, os))),
        f.czesc === 'marza' ? SP.get('/marza?miesiac=' + miesiac).catch(() => null) : Promise.resolve(null),
      ]);
      d = { st, marza: mz };
    }
  } catch (e) { tresc.innerHTML = spBladHtml(e, 'Nie udało się policzyć statystyk'); return; }
  const bloki = spBlokiStatystyk(f.czesc, d);
  tresc.innerHTML = bloki.html;
  spPodlaczInfo(tresc);
  spPodepnijStatystyki(tresc, miesiac, () => ustaw({}));
  const zapiszPlik = async format => {
    const dok = { tytul: 'Sprzedaż — ' + (SP_CZESCI_STATYSTYK.find(x => x[0] === f.czesc) || ['', ''])[1] + ` ${spData(od)}–${spData(doDnia)}`,
                  podtytul: GKPliki.podpis('GK Strefa Płyt'), poziomo: true, bloki: bloki.dok };
    try {
      const wyn = await GKPliki.zapisz(format, dok, `sprzedaz-${f.czesc}-${od}-${doDnia}`);
      if (wyn && !wyn.druk) komunikat('Pobrano: ' + wyn.nazwa, 'ok');
    } catch (e) { komunikat((e && e.message) || 'Nie udało się zapisać pliku.', 'blad'); }
  };
  if (typeof GKPliki !== 'undefined') GKPliki.podepnij(pole, w => zapiszPlik(w.format));
  // „Drukuj / PDF” (CRM) — ten sam arkusz do druku co PDF w „Pobierz” (gk-pliki.js, okno druku → „Zapisz jako PDF”).
  const druk = pole.querySelector('#sps-drukuj');
  if (druk) druk.onclick = () => zapiszPlik('pdf');
  spPodepnijListyStatystyk(tresc, d.st || {});
}

/* Tabela HTML i ta sama tabela do pliku (GKPliki: kolumny + wiersze). */
/* klik(r, i) — klucz listy dla komórki (wiersz r, kolumna i): liczba > 0 staje się przyciskiem jak w kafelkach (data-sps-lista). */
function spTabela(nazwa, kolumny, wiersze, pusto, klik) {
  // Tekst do lewej, liczby do prawej (W13: „Etap” stał z prawej jak liczba).
  const kl = k => (k.typ === 'liczba' || k.typ === 'kwota' || k.typ === 'procent' ? 'liczba' : 'tekst');
  const komorka = (x, r, i) => {
    const t = escHtml(spFormat(x, kolumny[i].typ));
    const klucz = klik && Number(x) > 0 ? klik(r, i) : '';
    return klucz ? `<button type="button" class="sp-liczba-klik" data-sps-lista="${escHtml(klucz)}" title="Pokaż listę">${t}</button>` : t;
  };
  const html = wiersze.length ? `<section class="karta"><h3>${escHtml(nazwa)}</h3><div class="tabela-przewijana"><table class="tabela-wsk tabela-karty sp-tabela">
    <thead><tr>${kolumny.map(k => `<th class="${kl(k)}">${escHtml(k.nazwa)}</th>`).join('')}</tr></thead>
    <tbody>${wiersze.map((w, r) => `<tr>${w.map((x, i) => `<td class="${kl(kolumny[i])}" data-etykieta="${escHtml(kolumny[i].nazwa)}">${komorka(x, r, i)}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div></section>` : `<section class="karta"><h3>${escHtml(nazwa)}</h3>${spPusto(pusto || 'Brak danych w tym okresie.')}</section>`;
  return { html, dok: [{ typ: 'naglowek', tekst: nazwa }, { typ: 'tabela', nazwa, kolumny, wiersze }] };
}
function spFormat(x, typ) {
  if (x === null || x === undefined || x === '') return '—';
  if (typ === 'kwota') return spZl(x);
  if (typ === 'procent') return spProc(x);
  if (typ === 'data') return spData(x);
  return String(x);
}
/* W13: w tabelach „na osobę” tylko ludzie sprzedaży (handlowiec, przedstawiciel) — konta techniczne i kierownictwo z samymi
   zerami to szum; osoba spoza listy zostaje, gdy ma jakąkolwiek liczbę. */
function spOsobaSprzedazy(x, ...pola) {
  const o = (stan._spOsoby || []).find(y => String(y.id) === String(x.osoba));
  if (o && spLista(o, 'funkcje').some(f => f === 'handlowiec' || f === 'przedstawiciel')) return true;
  return pola.some(p => Number(x[p]) > 0);
}
/* Luki CRM 15.12: wiersz „Razem zespół” pod tabelą „Na osobę” (też w XLSX/PDF — ten sam wiersz trafia do `dok`). Skuteczność
   liczona jak na serwerze: oferty ÷ zakończone wyjazdy. */
function spRazemZespol(osoby) {
  const suma = p => osoby.reduce((a, x) => a + (Number(x[p]) || 0), 0);
  const wyj = suma('wyjazdy'), of = suma('oferty');
  return ['Razem zespół', wyj, suma('na_miejscu'), of, suma('telefony'), wyj ? Math.round(1000 * of / wyj) / 10 : null];
}
function spNazwaZrodla(kod) { return (SP_ZRODLA.find(z => z[0] === kod) || [0, kod || '—'])[1]; }

function spBlokiStatystyk(czesc, d) {
  const czesci = [];
  const dodaj = t => { czesci.push(t); };
  const st = d.st || {};
  let gora = '';
  if (czesc === 'marza') {
    const m = d.marza || {};
    const sz = st.szanse || {};
    // B9: „Brakuje do celu” = cel − zrealizowana (serwer: brakuje); prognoza ma własny dopisek (brakuje_po_prognozie).
    const poPrognozie = m.brakuje_po_prognozie;
    gora = spKafelki('Marża', [
      spKafel('Cel marży (miesiąc)', spZl(m.cel), m.cel ? '' : 'zero', '', 'Cel marży na miesiąc — wpisuje Szef Sprzedaży niżej, w „Cel i marża zrealizowana”.'),
      spKafel('Marża zrealizowana', spZl(m.zrealizowana), '', m.realizacja_proc != null ? `${spProc(m.realizacja_proc)} celu` : '',
        'Marża już zarobiona w tym miesiącu — wpisywana ręcznie przez Szefa Sprzedaży (z systemu księgowego).'),
      spKafel('Prognoza z toku', spZl(m.prognoza_z_toku), '', m.wsp_konwersji != null ? `szanse w toku × ${spProc(m.wsp_konwersji)}` : '',
        'Marża aktywnych szans z terminem w tym miesiącu pomnożona przez współczynnik konwersji.'),
      spKafel('Prognoza końcowa', spZl(m.prognoza_koncowa), m.cel && m.prognoza_koncowa < m.cel ? 'uwaga' : '',
        poPrognozie != null ? (Number(poPrognozie) > 0 ? `po prognozie brakuje ${spZl(poPrognozie)}` : 'prognoza sięga celu') : '',
        'Marża zrealizowana + prognoza z toku: tyle będzie na koniec miesiąca, jeśli szanse zamkną się jak zwykle.'),
      spKafel('Brakuje do celu', spZl(m.brakuje), Number(m.brakuje) > 0 ? 'pilne' : 'dobrze', 'cel minus zrealizowana',
        'Ile marży jeszcze trzeba zarobić w tym miesiącu: cel minus marża zrealizowana.'),
      spKafel('Skuteczność szans (miesiąc)', spProc(sz.win_rate_proc != null ? sz.win_rate_proc : m.win_rate_miesiac_proc), '', 'wygrane ÷ zamknięte',
        'Udział wygranych wśród szans zamkniętych w wybranym miesiącu.'),
      spKafel('Skuteczność szans (cały czas)', spProc(sz.win_rate_caly_proc != null ? sz.win_rate_caly_proc : m.win_rate_caly_proc), '', 'wygrane ÷ zamknięte',
        'Udział wygranych wśród wszystkich zamkniętych szans od początku pracy w module.'),
      spKafel('Wygrane szanse', sz.wygrane ? sz.wygrane.ile || 0 : '—', '', sz.wygrane ? spZl(sz.wygrane.wartosc) : '',
        'Szanse oznaczone jako wygrane w wybranym okresie i ich łączna wartość netto.'),
    ]) + `
    ${spSzef() && spMozeZmieniac() ? `<details class="karta karta-zwijana" id="sps-marza-wpis"><summary><span>Cel i marża zrealizowana tego miesiąca</span></summary>
      <div class="zwijana-tresc"><div class="dwie"><label>Cel marży (zł)<input id="sps-cel" inputmode="decimal" value="${escHtml(m.cel != null ? m.cel : '')}"></label>
        <label>Współczynnik konwersji szans w toku (%)<input id="sps-wsp" inputmode="decimal" value="${escHtml(m.wsp_konwersji != null ? m.wsp_konwersji : '')}"></label></div>
        <label>Marża zrealizowana (zł, wpisz ręcznie)<input id="sps-zreal" inputmode="decimal" value="${escHtml(m.zrealizowana != null ? m.zrealizowana : '')}"></label>
        <button type="button" class="glowny" id="sps-marza-zapisz">Zapisz</button></div></details>` : ''}
    ${spWykresMarzy(m)}`;
    dodaj(spTabela('Marża miesiąc do miesiąca', [{ nazwa: 'Miesiąc' }, { nazwa: 'Zrealizowana', typ: 'kwota' }, { nazwa: 'Cel', typ: 'kwota' }, { nazwa: 'Realizacja', typ: 'procent' }],
      spLista(m, 'miesiace').map(x => [spNazwaMiesiaca(x.miesiac), x.zrealizowana, x.cel, x.proc])));
    dodaj(spTabela('Etapy lejków', [{ nazwa: 'Lejek' }, { nazwa: 'Etap' }, { nazwa: 'W toku', typ: 'liczba' }, { nazwa: 'Wygrane', typ: 'liczba' },
      { nazwa: 'Utracone', typ: 'liczba' }, { nazwa: 'Śr. dni w etapie', typ: 'liczba' }],
      spLista(st, 'etapy').map(x => [x.lejek_nazwa || x.lejek, x.etap_nazwa || x.etap, x.w_toku, x.wygrane, x.utracone, x.sredni_czas_dni])));
    dodaj(spTabela('Powody utraty szans', [{ nazwa: 'Powód' }, { nazwa: 'Szanse', typ: 'liczba' }, { nazwa: 'Suma', typ: 'kwota' }],
      spLista(st, 'powody').map(x => [x.powod, x.ile, x.suma]), 'Bez przegranych szans w tym okresie.'));
    dodaj(spTabela('Wyjazdy i skuteczność', [{ nazwa: 'Osoba' }, { nazwa: 'Wyjazdy', typ: 'liczba' }, { nazwa: 'Klient na miejscu', typ: 'liczba' },
      { nazwa: 'Z ofertą', typ: 'liczba' }, { nazwa: 'Bez oferty', typ: 'liczba' }, { nazwa: 'Skuteczność', typ: 'procent' }, { nazwa: 'Marża wygranych', typ: 'kwota' }],
      spLista(st, 'osoby').filter(x => spOsobaSprzedazy(x, 'wyjazdy', 'oferty', 'telefony', 'szanse_wygrane'))
        .map(x => [x.imie, x.wyjazdy, x.na_miejscu, x.oferty, x.bez_oferty, x.skutecznosc_proc, x.marza_pln])));
    dodaj(spTabela('Źródła klientów', [{ nazwa: 'Źródło' }, { nazwa: 'Klienci', typ: 'liczba' }, { nazwa: 'Szanse', typ: 'liczba' }, { nazwa: 'Wygrane', typ: 'liczba' }],
      spLista(st, 'zrodla').map(x => [spNazwaZrodla(x.zrodlo), x.klienci, x.szanse, x.wygrane])));
  } else if (czesc === 'faktury') {
    const fk = d.faktury || {};
    gora = spRaportFakturHtml(fk.kafelki || {});
    const poz = spLista(fk, 'pozycje');
    dodaj(spTabela('Czeka na doliczenie', [{ nazwa: 'Dzień', typ: 'data' }, { nazwa: 'Klient' }, { nazwa: 'Należne', typ: 'kwota' }],
      poz.filter(x => x.stan === 'do_doliczenia').map(x => [x.dzien, x.klient_nazwa, x.nalezne])));
    dodaj(spTabela('Obniżone kwoty i powody', [{ nazwa: 'Dzień', typ: 'data' }, { nazwa: 'Klient' }, { nazwa: 'Należne', typ: 'kwota' },
      { nazwa: 'Doliczone', typ: 'kwota' }, { nazwa: 'Powód' }], poz.filter(x => Number(x.obnizka) > 0).map(x => [x.dzien, x.klient_nazwa, x.nalezne, x.naliczone, x.powod]),
      'Bez obniżek w tym okresie.'));
  } else if (czesc === 'prospecting') {
    const p = st.prospecting || {};
    const lejek = spLista(p, 'lejek');
    const pierwszy = lejek.length ? Number(lejek[0].ile) || 0 : 0;
    gora = `${spKafelki('Prospecting', [
      spKafel('Nowi klienci z prospectingu', p.nowi != null ? p.nowi : '—', '', p.nowi_poprzedni != null ? `poprzednio ${p.nowi_poprzedni}` : '',
        'Klienci z flagą prospectingu dodani w wybranym okresie (w dopisku — poprzedni okres tej samej długości).'),
      spKafel('Pierwsze zamówienia', p.pierwsze_zamowienia != null ? p.pierwsze_zamowienia : '—', '', p.konwersja_proc != null ? `konwersja ${spProc(p.konwersja_proc)}` : '',
        'Nowi klienci, którzy w okresie złożyli pierwsze zamówienie; konwersja = pierwsze zamówienia ÷ nowi.'),
      spKafel('Zamówili ponownie', p.ponownie != null ? p.ponownie : '—', '', '', 'Klienci z prospectingu z co najmniej drugim zamówieniem.'),
      spKafel('Śr. dni do 1. zamówienia', p.sredni_dni_do_zamowienia != null ? p.sredni_dni_do_zamowienia : '—', '', '',
        'Średnia liczba dni od dodania klienta do jego pierwszego zamówienia.'),
    ])}
    ${lejek.length ? `<section class="karta"><h3>Lejek prospectingu</h3>${lejek.map(e => `<div class="pasek-wsk"><span class="nazwa">${escHtml(e.nazwa || e.etap)}</span>
      <span class="slupek"><i style="width:${Math.max(2, Math.min(100, pierwszy ? 100 * (Number(e.ile) || 0) / pierwszy : 0))}%"></i></span>
      <span class="liczba">${escHtml(String(e.ile))}</span><span class="slaby">${escHtml(e.proc_z_poprzedniego != null ? spProc(e.proc_z_poprzedniego) : '')}</span></div>`).join('')}</section>` : ''}`;
    dodaj(spTabela('Na handlowca', [{ nazwa: 'Osoba' }, { nazwa: 'Nowi', typ: 'liczba' }, { nazwa: '1. zamówienie', typ: 'liczba' }, { nazwa: 'Ponownie', typ: 'liczba' }],
      spLista(p, 'osoby').filter(x => spOsobaSprzedazy(x, 'nowi', 'pierwsze', 'ponownie')).map(x => [x.imie, x.nowi, x.pierwsze, x.ponownie])));
    dodaj(spTabela('Źródła prospectingu', [{ nazwa: 'Źródło' }, { nazwa: 'Nowi', typ: 'liczba' }, { nazwa: '1. zamówienie', typ: 'liczba' }],
      spLista(p, 'zrodla').map(x => [spNazwaZrodla(x.zrodlo), x.nowi, x.pierwsze])));
    dodaj(spTabela('Trend 6 miesięcy', [{ nazwa: 'Miesiąc' }, { nazwa: 'Nowi', typ: 'liczba' }, { nazwa: 'Pierwsze zamówienia', typ: 'liczba' }],
      spLista(p, 'trend').map(x => [spNazwaMiesiaca(x.miesiac), x.nowi, x.pierwsze])));
    dodaj(spTabela('Utknęli w lejku', [{ nazwa: 'Klient' }, { nazwa: 'Opiekun' }, { nazwa: 'Dni bez kontaktu', typ: 'liczba' }, { nazwa: 'Próg' }],
      spLista(p, 'utkneli').map(x => [x.nazwa, x.opiekun_imie, x.dni_bez_kontaktu, x.prog ? `ponad ${x.prog} dni` : '']), 'Nikt nie utknął.'));
  } else {
    const s = st.spotkania || {};
    const tel = st.telefony || {};
    gora = spKafelki('Spotkania i telefony', [
      spKafel('Spotkania', s.spotkania != null ? s.spotkania : '—', '', s.niezamkniete ? spIle(s.niezamkniete, 'niezamknięte', 'niezamknięte', 'niezamkniętych') : '',
        'Wizyty w okresie bez odwołanych; niezamknięte = bez „Zakończ wizytę”.', s.spotkania ? 'sp:wszystkie' : ''),
      spKafel('Klient na miejscu', spProc(s.na_miejscu_proc), '', s.na_miejscu != null ? `${s.na_miejscu} z ${s.zakonczone || 0} zakończonych` : '',
        'Na ilu zakończonych wizytach klient był na miejscu.', s.na_miejscu ? 'sp:na_miejscu' : ''),
      spKafel('Oferty do spotkań', spProc(s.oferty_proc), '', s.oferty != null ? spIle(s.oferty, 'oferta', 'oferty', 'ofert') : '',
        'Na ilu spotkaniach z klientem na miejscu wysłano ofertę.', s.oferty ? 'sp:oferty' : ''),
      spKafel('Zamówienia ze spotkań', s.zamowienia != null ? s.zamowienia : '—', '', '', 'Zakończone wizyty i wyjazdy z odpowiedzią „Złożył zamówienie” (jak w CRM).',
        s.zamowienia ? 'sp:zamowienia' : ''),
      spKafel('Telefony', tel.zapisane != null ? tel.zapisane : '—', '', tel.z_dosprzedazy ? `w tym Dosprzedaż: ${tel.z_dosprzedazy}` : 'zadania i szybkie notatki',
        'Zrobione zadania „Telefon”, zadania zakończone z wynikiem (jak „KPI Telefonu/Zadania” w CRM) i notatki kontaktu z rodzajem „Telefon”. Do celu „Wykonane telefony” nie wchodzą telefony Dosprzedaży — mają własny cel.', tel.zapisane ? 'tel:wszystkie' : ''),
      spKafel('Telefony z Macierzy z ofertą', spProc(tel.macierz_proc), '', tel.z_macierzy != null ? `${tel.macierz_z_oferta || 0} z ${tel.z_macierzy}` : '',
        'Telefony przydzielone z Macierzy, po których klient dostał ofertę.', tel.z_macierzy ? 'tel:macierz' : ''),
    ]) + '<p class="male slaby sp-podpowiedz-listy">Kliknij liczbę, aby zobaczyć listę.</p>';
    const osobyTab = spLista(st, 'osoby').filter(x => spOsobaSprzedazy(x, 'wyjazdy', 'oferty', 'telefony'));
    const kluczeKolumn = [null, 'sp:zakonczone', 'sp:na_miejscu', 'sp:oferty', 'tel:wszystkie', null];
    dodaj(spTabela('Na osobę', [{ nazwa: 'Osoba' }, { nazwa: 'Wyjazdy', typ: 'liczba' }, { nazwa: 'Na miejscu', typ: 'liczba' }, { nazwa: 'Oferty', typ: 'liczba' },
      { nazwa: 'Telefony', typ: 'liczba' }, { nazwa: 'Skuteczność', typ: 'procent' }],
      osobyTab.map(x => [x.imie, x.wyjazdy, x.na_miejscu, x.oferty, x.telefony, x.skutecznosc_proc]).concat(osobyTab.length > 1 ? [spRazemZespol(osobyTab)] : []), '',
      (r, i) => (kluczeKolumn[i] && osobyTab[r] ? `${kluczeKolumn[i]}:${osobyTab[r].osoba}` : kluczeKolumn[i] && r === osobyTab.length ? kluczeKolumn[i] : '')));
  }
  return { html: gora + czesci.map(c => c.html).join(''), dok: czesci.reduce((a, c) => a.concat(c.dok), []) };
}

/* Tygodniowa realizacja KPI (18.12, zgłoszenie Szefa Sprzedaży: „wszyscy mają wiedzieć swój plan realizacji i widzieć innych”):
   karta na osobę — realizacja, tempo i stan rytmu, tabela celów T1–T5 i Miesiąc (kratka: spKpiKratka), „Wpisz tydzień” przy
   własnych celach ręcznych (moge_wpisac z serwera). Kolejność: najpierw zalogowana osoba (plakietka „Ty”), potem reszta
   alfabetycznie. Rysuje ją KPI → Cele (19.12: dawny duplikat w Statystykach → Sprzedaż zniknął). Zwraca { html, dok }. */
function spKolejnoscKpi(osoby) {
  const ja = String(spJa());
  const imie = o => String(o.imie || spImie(o.osoba) || '');
  return osoby.slice().sort((a, b) => (String(b.osoba) === ja) - (String(a.osoba) === ja)
    || imie(a).localeCompare(imie(b), 'pl', { sensitivity: 'base' }));
}
function spTabelaKpi(k) {
  const tyg = spLista(k, 'tygodnie');
  const nr = tyg.map(t => t.nr);
  const osoby = spKolejnoscKpi(spLista(k, 'osoby'));
  const ja = String(spJa());
  const przed = String(k.miesiac || '') > spMiesiac();   // 28.12: miesiąc, który się nie zaczął — sam plan, bez czerwonego „0 %”
  let html = osoby.length ? osoby.map(o => {
    const [napis, klasa] = spStanRytmu(o.tempo_proc, o.stan);
    const moja = String(o.osoba) === ja;
    return `<section class="karta sp-karta-kpi${moja ? ' sp-kpi-moja' : ''}"><div class="karta-gora"><h3>${escHtml(o.imie || spImie(o.osoba))}${moja ? ' <span class="plakietka p-nasze">Ty</span>' : ''}</h3>
      <span>${przed ? 'miesiąc jeszcze się nie zaczął' : `realizacja celów ${escHtml(spProc(o.wynik_proc))} · tempo ${escHtml(spProc(o.tempo_proc))} ${napis ? `<span class="sp-stan-rytmu ${klasa}">${escHtml(napis)}</span>` : ''}`}</span></div>
      <div class="tabela-przewijana"><table class="tabela-wsk tabela-karty sp-tabela sp-tabela-kpi"><colgroup><col class="sp-kpi-cel">${nr.map(() => '<col>').join('')}<col><col class="sp-kpi-wpis"></colgroup><thead><tr><th class="tekst">Cel</th>${nr.map(n => `<th class="liczba">T${escHtml(n)}</th>`).join('')}<th class="liczba">Miesiąc</th><th class="tekst">Wpis</th></tr></thead><tbody>
      ${spLista(o, 'cele').map(c => {
        // B4: przycisk z serwera (moge_wpisac); starszy serwer — cel ręczny, Szef albo osoba wpisująca.
        const moze = spMozeZmieniac() && (c.moge_wpisac != null ? !!c.moge_wpisac
          : c.zrodlo === 'reczne' && (spSzef() || String(c.kto_wpisuje) === String(spJa())));
        return `<tr><td class="tekst" data-etykieta="Cel">${escHtml(c.nazwa)}${c.z_tras ? '<span class="male slaby sp-blok">cel z liczby klientów na trasach</span>' : ''}${c.zrodlo === 'reczne'
          ? `<span class="male slaby sp-blok">wpisuje ręcznie${c.kto_wpisuje_imie ? ': ' + escHtml(c.kto_wpisuje_imie) : ''}</span>` : ''}</td>${nr.map(n => {
        const t = spLista(c, 'tygodnie').find(x => Number(x.nr) === Number(n));
        const [, kl] = spStanRytmu(t ? t.proc : null);
        // W5 + przegląd 15.12 + 18.12: w kratce WYNIK z CELU, pod nim REALIZACJA CELU — tak samo w tygodniach i w miesiącu.
        return `<td data-etykieta="T${escHtml(n)}" class="liczba ${kl}">${spKpiKratka(c, t)}</td>`;
      }).join('')}<td class="liczba ${spStanRytmu(c.razem && !przed ? c.razem.proc : null)[1]}" data-etykieta="Miesiąc">${spKpiKratka(c, przed && c.razem ? { cel: c.razem.cel } : c.razem)}</td>
        <td class="tekst" data-etykieta="Wpis">${moze ? `<button type="button" class="maly" data-sps-wpis="${escHtml(c.id)}" data-sps-format="${escHtml(c.format || 'liczba')}">Wpisz tydzień</button>` : c.zrodlo === 'reczne' ? '' : '<span class="male slaby">z modułu</span>'}</td></tr>`;
      }).join('')}
      </tbody></table></div></section>`;
  }).join('') : `<div class="karta">${spPusto(`Brak celów KPI${k.miesiac ? ' na ' + spNazwaMiesiaca(k.miesiac) : ''} — ustawia je Szef Sprzedaży w Ustawienia → Sprzedaż.`)}</div>`;
  if (osoby.length) html = '<p class="male slaby">W każdej kratce: wynik z celu (tygodnia albo miesiąca), a pod nim realizacja celu w procentach. Przy celu w procentach: „x z y” to wynik, niżej cel.</p>' + html;
  const sygnaly = spLista(k, 'sygnaly');
  if (sygnaly.length) html += `<section class="karta"><h3>Sygnały rytmu</h3><ul>${sygnaly.map(s => `<li>${escHtml(spProcWTekscie(typeof s === 'string' ? s : (s.opis || '')))}</li>`).join('')}</ul></section>`;
  const wiersze = [];
  osoby.forEach(o => spLista(o, 'cele').forEach(c => wiersze.push([o.imie, c.nazwa].concat(nr.map(n => {
    const t = spLista(c, 'tygodnie').find(x => Number(x.nr) === Number(n)); return t ? t.proc : null;
  })).concat([c.razem ? c.razem.proc : null]))));
  return { html, dok: [{ typ: 'tabela', nazwa: 'Tygodniowa realizacja KPI', kolumny: [{ nazwa: 'Osoba' }, { nazwa: 'Cel' }]
    .concat(nr.map(n => ({ nazwa: 'T' + n, typ: 'procent' }))).concat([{ nazwa: 'Miesiąc', typ: 'procent' }]), wiersze }] };
}

/* ================================================================== KPI → CELE (18.12, cały zespół sprzedaży i biuro) */

/* Zakładka „Cele” ekranu KPI (ekran w wskazniki.js, od 19.12 razem z dawnymi Statystykami). Tylko do odczytu (plus „Wpisz
   tydzień” przy własnych celach ręcznych): handlowcy, przedstawiciele, Szef Sprzedaży, Menedżer, Prezes i Spedytor (także bez
   funkcji sprzedaży). Kto — widziKpi() w app.js; egzekwuje serwer (a_sprz_kpi). */

async function rysujKpi(pole, p) {
  const f = Object.assign({ mOkres: 'ten', miesiac: '' }, stan._spFiltrKpi || {}, p.kpi || {});
  if (!SP_OKRESY_CELOW.some(o => o[0] === f.mOkres)) f.mOkres = 'ten';
  stan._spFiltrKpi = f;
  const miesiac = spMiesiacWyboru(f);
  pole.innerHTML = `
    <div class="sp-przewijane">${spChipy(SP_OKRESY_CELOW, f.mOkres, 'data-kpi-mokres', 'Miesiąc')}</div>
    ${f.mOkres === 'inny' ? `<div class="filtry-listy"><div class="filtry-pasek"><label>Miesiąc<input type="month" data-kpi="miesiac" value="${escHtml(miesiac)}"></label></div></div>` : ''}
    <div class="okres-i-pobierz"><p class="slaby okres-opis">Miesiąc: ${escHtml(spNazwaMiesiaca(miesiac))}</p></div>
    <div id="kpi-tresc"><div class="pusto">Liczę…</div></div>`;
  const ustaw = zm => pokazEkran('kpi', { czesc: 'cele', kpi: Object.assign(f, zm) });
  pole.querySelectorAll('[data-kpi-mokres]').forEach(b => b.onclick = () => ustaw({ mOkres: b.dataset.kpiMokres, miesiac: f.miesiac || miesiac }));
  pole.querySelectorAll('[data-kpi]').forEach(el => el.onchange = () => { if (el.value) ustaw({ [el.dataset.kpi]: el.value }); });
  const tresc = pole.querySelector('#kpi-tresc');
  let k;
  try { k = await SP.get('/kpi?' + new URLSearchParams({ miesiac })); } catch (e) { tresc.innerHTML = spBladHtml(e, 'Nie udało się wczytać KPI'); return; }
  tresc.innerHTML = spTabelaKpi(k || {}).html;
  spPodepnijStatystyki(tresc, miesiac, () => ustaw({}));
}

/* Okno z pozycjami za liczbą (CRM „Kliknij liczbę, aby zobaczyć listę”): klucz „sp|tel:rodzaj[:osoba]”, pozycje z /statystyki
   (spotkania_lista, telefony_lista — liczy serwer tym samym zapytaniem co liczby). */
const SP_LISTY_STATYSTYK = {
  'sp:wszystkie': ['Spotkania', () => true],
  'sp:zakonczone': ['Zakończone wyjazdy', x => x.stan === 'zrobiona'],
  'sp:na_miejscu': ['Klient na miejscu', x => x.stan === 'zrobiona' && x.kpi_na_miejscu],
  'sp:oferty': ['Spotkania z ofertą', x => x.stan === 'zrobiona' && x.kpi_oferta],
  'sp:zamowienia': ['Zamówienia ze spotkań', x => x.stan === 'zrobiona' && x.kpi_zamowienie],
  'tel:wszystkie': ['Telefony', () => true],
  'tel:macierz': ['Telefony z Macierzy', x => !!x.macierz],
};
function spPodepnijListyStatystyk(pole, st) {
  pole.querySelectorAll('[data-sps-lista]').forEach(b => b.onclick = ev => {
    ev.stopPropagation();
    const [zrodlo, rodzaj, osoba] = b.dataset.spsLista.split(':');
    const [tytul, warunek] = SP_LISTY_STATYSTYK[zrodlo + ':' + rodzaj] || ['Lista', () => true];
    const pozycje = spLista(st, zrodlo === 'tel' ? 'telefony_lista' : 'spotkania_lista')
      .filter(x => warunek(x) && (!osoba || String(x.osoba) === String(osoba)));
    const kto = osoba ? spImie(osoba) || (pozycje[0] || {}).imie || '' : '';
    okno({
      tytul: tytul + (kto ? ' — ' + kto : ''),
      tresc: pozycje.length ? `<p class="male slaby">${escHtml(spIle(pozycje.length, 'pozycja', 'pozycje', 'pozycji'))}</p><div class="sp-lista">${pozycje.map(x => {
        const flagi = zrodlo === 'tel' ? [x.macierz ? 'z Macierzy' : '', x.dosprzedaz ? 'Dosprzedaż' : '', spWynikKpi(x), x.rodzaj === 'notatka' ? 'notatka kontaktu' : '']
          : [x.rodzaj === 'wizyta' ? 'wizyta' : 'wyjazd', x.stan === 'zrobiona' ? (x.kpi_na_miejscu ? 'klient na miejscu' : 'klienta nie było') : 'niezamknięte',
             x.kpi_oferta ? 'oferta' : '', x.kpi_zamowienie ? 'zamówienie' : ''];
        return `<div class="sp-wiersz"><span class="sp-ikona" aria-hidden="true">${ikonka(zrodlo === 'tel' ? 'telefon-sluchawka' : 'kalendarz')}</span>
          <span class="sp-srodek"><span class="sp-tytul">${escHtml(x.klient_nazwa || 'bez klienta')}</span>
            <span class="sp-opis">${escHtml([spData(x.dzien), x.imie, ...flagi].filter(Boolean).join(' · '))}</span>
            ${x.tresc ? `<span class="sp-opis">${escHtml(x.tresc)}</span>` : ''}</span></div>`;
      }).join('')}</div>` : spPusto('Brak pozycji.'),
      przyciski: [{ napis: 'Zamknij', klik: z => z() }],
    });
  });
}

function spPodepnijStatystyki(pole, miesiac, przerysuj) {
  const zap = pole.querySelector('#sps-marza-zapisz');
  if (zap) zap.onclick = async () => {
    const w = await sprobuj(() => SP.put('/marza', { miesiac, cel: spLiczba(val('sps-cel')), wsp_konwersji: spLiczba(val('sps-wsp')),
                                                      zrealizowana: spLiczba(val('sps-zreal')) }), 'Zapisano');
    if (w) przerysuj();
  };
  pole.querySelectorAll('[data-sps-wpis]').forEach(b => b.onclick = () => {
    const procent = b.dataset.spsFormat === 'procent';
    okno({
      tytul: 'Wynik tygodnia',
      tresc: `<label>Tydzień (dowolny dzień)<input type="date" id="kw-tydzien" value="${escHtml(miesiac && miesiac !== spMiesiac() ? miesiac + '-01' : dzisiaj())}"></label>
        <div class="dwie"><label>${procent ? 'Ile udanych' : 'Wynik'}<input id="kw-wartosc" inputmode="decimal"></label>
        ${procent ? '<label>Z ilu<input id="kw-z-ilu" inputmode="decimal"></label>' : ''}</div>`,
      przyciski: [
        { napis: 'Anuluj', klik: z => z() },
        { napis: 'Zapisz', klasa: 'glowny', klik: async z => {
          const dane = { tydzien_od: spPoniedzialek(val('kw-tydzien') || dzisiaj()), wartosc: spLiczba(val('kw-wartosc')), miesiac };
          if (procent) dane.z_ilu = spLiczba(val('kw-z-ilu'));
          if (dane.wartosc == null) return komunikat('Wpisz wynik', 'blad');
          const w = await sprobuj(() => SP.post(`/cele/${b.dataset.spsWpis}/wpis`, dane), 'Zapisano');
          if (w) { z(); przerysuj(); }
        } },
      ],
    });
  });
}

/* ================================================================== USTAWIENIA → SPRZEDAŻ (Szef Sprzedaży, Menedżer) */

const SP_MIERNIKI = [['spotkania_na_miejscu', 'Spotkania z klientem na miejscu'], ['spotkania_macierz', 'Spotkania z klientem z Macierzy'],
  ['telefony', 'Wykonane telefony'], ['telefony_macierz', 'Wykonane telefony z Macierzy'],
  ['spotkania_efekt', 'Spotkania zakończone ofertą lub zamówieniem'], ['spotkania_macierz_efekt', 'Spotkania z Macierzy zakończone ofertą lub zamówieniem'],
  ['telefony_efekt', 'Telefony zakończone ofertą, zamówieniem lub spotkaniem'],
  ['telefony_macierz_efekt', 'Telefony z Macierzy zakończone ofertą, zamówieniem lub spotkaniem'],
  ['dosprzedaz_rozmowy', 'Dosprzedaż: rozmowy z klientami'],
  ['trasy_z_wyprzedzeniem', 'Trasy zaplanowane z wyprzedzeniem (z Tras)'], ['szanse_wygrane', 'Wygrane szanse'],
  ['dosprzedaz_zamowienia', 'Dosprzedaż: zamówienia'], ['dosprzedaz_wartosc', 'Dosprzedaż: wartość zamówień (zł)'],
  ['dosprzedaz_skutecznosc', 'Dosprzedaż: rozmowy zakończone zamówieniem']];

async function rysujUstawieniaSprzedazy(pole) {
  let d, cele;
  let celeMiesiac = stan._spMiesiacCelow || spMiesiac();   // 28.12: cele ustawia się osobno na każdy miesiąc
  try { [d, cele] = await Promise.all([SP.get('/ustawienia'), SP.get('/cele?miesiac=' + celeMiesiac)]); } catch (e) { return spPokazBlad(pole, e); }
  stan._spOsoby = spLista(d, 'osoby');
  const mierniki = spLista(d, 'mierniki').length ? spLista(d, 'mierniki').filter(x => !x.dawny).map(x => [x.kod, x.nazwa]) : SP_MIERNIKI;
  // 29.12: licznik zastąpiony nowym zostaje na liście tylko przy celu, który już go używa.
  const miernikiCelu = kod => {
    const dawny = spLista(d, 'mierniki').find(x => x.dawny && x.kod === kod);
    return dawny ? [[dawny.kod, dawny.nazwa + ' (dawny)']].concat(mierniki) : mierniki;
  };
  // Model do edycji (kopia): statusy, lejki z etapami i listami, powody utraty, cele KPI, progi macierzy.
  const m = {
    statusy: spLista(d, 'statusy').map(s => Object.assign({ aktywny: 1 }, s)),
    lejki: spLista(d, 'lejki').map(l => Object.assign({ aktywny: 1 }, l, { etapy: spLista(l, 'etapy').map(e => Object.assign({ aktywny: 1 }, e, { lista: spLista(e, 'lista').map(x => Object.assign({}, x)) })) })),
    powody_utraty: spLista(d, 'powody_utraty').map(x => (typeof x === 'string' ? x : x.nazwa)),
    // Luki CRM 15.12: powody archiwizacji jako lista Szefa; „Inny powód” (z opisem) serwer dokłada zawsze sam.
    powody_archiwum: (spLista(d, 'powody_archiwum').length ? spLista(d, 'powody_archiwum') : SP_POWODY_ARCHIWUM)
      .map(x => (typeof x === 'string' ? x : x.nazwa)).filter(x => x && x !== 'Inny powód'),
    cele: spLista(cele, 'cele').map(c => Object.assign({ aktywny: 1 }, c)),
    macierz_progi: Object.assign({ obrot: '', miesiace: '' }, d.macierz_progi || {}),
  };
  if (!m.lejki.length) m.lejki = JSON.parse(JSON.stringify(SP_DOMYSLNE.lejki));
  if (!m.statusy.length) m.statusy = SP_DOMYSLNE.statusy.map(s => Object.assign({ aktywny: 1 }, s));
  const stanImportu = { plik: '', nazwa: '', podglad: null, wynik: null, czyta: false };
  // 15.12 (CRM): cele jednej osoby — wybór osoby, „Wczytaj cele startowe” (tylko osoba bez celów) i „Zapisz cele osoby”.
  let celeOsoba = '';
  let celeZapisane = JSON.stringify(m.cele);
  const celeZmienione = () => JSON.stringify(m.cele) !== celeZapisane;
  const daneCelu = c => ({ osoba: Number(c.osoba), nazwa: c.nazwa, rodzaj: c.rodzaj || 'ilosciowy', zrodlo: c.zrodlo || 'crm',
                           miernik: c.zrodlo === 'reczne' ? null : c.miernik, format: c.format || 'liczba', cel_miesiac: spLiczba(c.cel_miesiac),
                           kto_wpisuje: c.zrodlo === 'reczne' ? Number(c.kto_wpisuje) : null, aktywny: c.aktywny ? 1 : 0,
                           ...(c.id ? {} : { miesiac: celeMiesiac }) });
  const zlyCel = c => !c.osoba || !c.nazwa || (c.zrodlo === 'reczne' ? !c.kto_wpisuje : !c.miernik);
  const rysuj = () => {
    const otwarte = new Set([...pole.querySelectorAll('details[open][id]')].map(x => x.id));
    pole.innerHTML = `
      <div class="karta"><p class="slaby" style="margin:0">Słowniki i cele sprzedaży: statusy klientów, lejki z etapami i listami kontrolnymi, powody utraty i archiwizacji, cele KPI i progi Macierzy. Zmiany widzi cały zespół po zapisie. Cel marży miesiąca wpisujesz w KPI → Sprzedaż.</p></div>
      ${zwin('Statusy klientów', '', `<div class="sp-ust-lista">${m.statusy.map((s, i) => `<div class="sp-ust-wiersz">
          <input type="color" class="sp-kolor" data-p="statusy.${i}.kolor" value="${escHtml(/^#[0-9a-f]{6}$/i.test(s.kolor || '') ? s.kolor : '#6b6b6b')}" aria-label="Barwa statusu" title="Barwa plakietki na liście klientów">
          <input data-p="statusy.${i}.nazwa" value="${escHtml(s.nazwa || '')}" aria-label="Nazwa statusu">
          <label class="plaska"><input type="checkbox" data-p="statusy.${i}.aktywny" ${s.aktywny ? 'checked' : ''}> aktywny</label></div>`).join('')}</div>
        <button type="button" class="maly sp-dodaj" data-dodaj="statusy">+ Dodaj status</button>
        ${jakDziala('Status to grupa klienta (TOP, Rozwojowi…) — po nim działa Macierz i filtr listy klientów. Statusu nie kasujemy (klienci go mają) — odznacz „aktywny”, żeby zniknął z wyboru.')}`, 'u-sp-statusy')}
      ${zwin('Lejki i etapy', '', m.lejki.map((l, i) => `<div class="sp-ust-lejek">
          <div class="sp-ust-wiersz"><input data-p="lejki.${i}.nazwa" value="${escHtml(l.nazwa || '')}" aria-label="Nazwa lejka">
            <label class="plaska"><input type="checkbox" data-p="lejki.${i}.aktywny" ${l.aktywny ? 'checked' : ''}> aktywny</label></div>
          ${l.etapy.map((e, j) => `<div class="sp-ust-etap"><div class="sp-ust-wiersz"><span class="slaby">${j + 1}.</span>
              <input data-p="lejki.${i}.etapy.${j}.nazwa" value="${escHtml(e.nazwa || '')}" aria-label="Nazwa etapu">
              ${e.id && !String(e.id).includes('-') ? `<label class="plaska"><input type="checkbox" data-p="lejki.${i}.etapy.${j}.aktywny" ${e.aktywny ? 'checked' : ''}> aktywny</label>`
                : `<button type="button" class="ikona-btn" data-usun="lejki.${i}.etapy.${j}" aria-label="Usuń etap">${ikonka('kosz')}</button>`}</div>
            ${e.lista.map((x, k) => `<div class="sp-ust-wiersz sp-ust-poz"><input data-p="lejki.${i}.etapy.${j}.lista.${k}.tresc" value="${escHtml(x.tresc || '')}" aria-label="Pozycja listy kontrolnej">
              <label class="plaska"><input type="checkbox" data-p="lejki.${i}.etapy.${j}.lista.${k}.wymagane" ${x.wymagane ? 'checked' : ''}> wymagane</label>
              ${x.id ? `<label class="plaska"><input type="checkbox" data-p="lejki.${i}.etapy.${j}.lista.${k}.aktywny" ${x.aktywny !== 0 ? 'checked' : ''}> aktywna</label>`
                : `<button type="button" class="ikona-btn" data-usun="lejki.${i}.etapy.${j}.lista.${k}" aria-label="Usuń pozycję">${ikonka('kosz')}</button>`}</div>`).join('')}
            <button type="button" class="maly sp-dodaj" data-dodaj="lejki.${i}.etapy.${j}.lista">+ Pozycja listy kontrolnej</button></div>`).join('')}
          <button type="button" class="maly sp-dodaj" data-dodaj="lejki.${i}.etapy">+ Dodaj etap</button></div>`).join('')
        + '<button type="button" class="maly sp-dodaj" data-dodaj="lejki">+ Dodaj lejek</button>'
        + jakDziala('Szansa idzie przez etapy swojego lejka. Pozycje „wymagane” trzeba odhaczyć w karcie szansy, opcjonalne podpowiadają. Etap, w którym są szanse, serwer zostawia (wyłączy się tylko z wyboru).'), 'u-sp-lejki')}
      ${zwin('Powody utraty', '', `<label>Jeden powód w wierszu<textarea data-p-tekst="powody_utraty" rows="6">${escHtml(m.powody_utraty.join('\n'))}</textarea></label>`, 'u-sp-powody')}
      ${zwin('Powody archiwizacji', '', `<label>Jeden powód w wierszu<textarea data-p-tekst="powody_archiwum" rows="5">${escHtml(m.powody_archiwum.join('\n'))}</textarea></label>
        <p class="male slaby">„Inny powód” (z opisem) jest na liście zawsze.</p>`, 'u-sp-powody-archiwum')}
      ${zwin('Cele KPI', '', `<div class="sp-ust-osoba"><label>Miesiąc<input type="month" id="u-sp-cele-miesiac" value="${escHtml(celeMiesiac)}"></label><label>Osoba<select id="u-sp-cele-osoba">${spOpcjeOsob(celeOsoba, 'Wszystkie osoby')}</select></label>
          ${celeOsoba ? `<button type="button" class="maly" id="u-sp-cele-startowe" ${m.cele.some(c => String(c.osoba) === String(celeOsoba)) ? 'disabled title="Ta osoba ma już cele w tym miesiącu"' : ''}>Wczytaj cele startowe</button>
            <button type="button" class="maly glowny" id="u-sp-cele-zapisz">Zapisz cele osoby</button>` : ''}
          <button type="button" class="maly" id="u-sp-cele-kopiuj">Skopiuj z poprzedniego miesiąca</button></div>
        <p class="male slaby">${escHtml('Cele na ' + spNazwaMiesiaca(celeMiesiac) + '. Każdy miesiąc ustawiasz osobno.')}${
          m.cele.some(c => c.id && !c.miesiac) ? ' Cele wpisane przed tą zmianą są wspólne dla tego i wcześniejszych miesięcy.' : ''}</p>
        ${m.cele.some(c => !celeOsoba || String(c.osoba) === String(celeOsoba)) ? m.cele.map((c, i) => (celeOsoba && String(c.osoba) !== String(celeOsoba) ? '' : `<div class="sp-ust-cel">
          <label>Osoba<select data-p="cele.${i}.osoba">${spOpcjeOsob(c.osoba, '— wybierz —')}</select></label>
          <label class="sp-ust-cel-nazwa">Nazwa celu<input data-p="cele.${i}.nazwa" value="${escHtml(c.nazwa || '')}"></label>
          <label>Cel na miesiąc<input data-p="cele.${i}.cel_miesiac" inputmode="decimal" value="${escHtml(c.cel_miesiac != null ? c.cel_miesiac : '')}"></label>
          <label>Rodzaj<select data-p="cele.${i}.rodzaj">${spOpcje([['ilosciowy', 'Ilościowy'], ['jakosciowy', 'Jakościowy']], c.rodzaj || 'ilosciowy')}</select></label>
          <label>Skąd wynik<select data-p="cele.${i}.zrodlo">${spOpcje([['crm', 'Liczy program'], ['reczne', 'Wpisywany ręcznie']], c.zrodlo || 'crm')}</select></label>
          ${c.zrodlo === 'reczne'
            ? `<label>Kto wpisuje<select data-p="cele.${i}.kto_wpisuje">${spOpcjeOsob(c.kto_wpisuje, '— wybierz —')}</select></label>`
            : `<label class="sp-ust-cel-licznik">Licznik<select data-p="cele.${i}.miernik">${spOpcje(miernikiCelu(c.miernik), c.miernik, '— wybierz —')}</select></label>`}
          <label>Format<select data-p="cele.${i}.format">${spOpcje([['liczba', 'Liczba'], ['procent', 'Procent (x z y)']], c.format || 'liczba')}</select></label>
          <label class="plaska"><input type="checkbox" data-p="cele.${i}.aktywny" ${c.aktywny ? 'checked' : ''}> aktywny</label></div>`)).join('')
        : `<p class="male slaby">${celeOsoba ? 'Ta osoba nie ma celów w tym miesiącu — „Skopiuj z poprzedniego miesiąca”, „Wczytaj cele startowe” albo „+ Dodaj cel”.' : 'Brak celów w tym miesiącu.'}</p>`}
        <button type="button" class="maly sp-dodaj" data-dodaj="cele">+ Dodaj cel</button>
        <p class="male slaby">Cel rozmów Dosprzedaży liczy się sam z klientów na trasach. Dodaj go tutaj tylko wtedy, gdy ma być inny — wtedy obowiązuje Twoja liczba.</p>
        ${jakDziala('„Z Macierzy” to telefony i wyjazdy przydzielone w Sprzedaż → Macierz oraz spotkania umówione z takich telefonów. Spotkanie liczy się, gdy klient był na miejscu, a telefon po zakończeniu zadania. Ofertę, zamówienie i umówione spotkanie można dopisać do końca miesiąca. Telefony Dosprzedaży liczą się tylko do Dosprzedaży. Miesiąc dzielimy na tygodnie T1–T5 (poniedziałek–niedziela, przycięte do miesiąca). Cel tygodnia = cel miesiąca × dni tygodnia ÷ dni miesiąca. Stan: w rytmie od 100 %, lekko za tempem 80–99 %, poza rytmem poniżej 80 %. Cel „wpisywany ręcznie” uzupełnia co tydzień wskazana osoba (KPI → Cele).')}`, 'u-sp-cele')}
      ${zwin('Progi Macierzy', '', `<div class="dwie"><label>Wysoki roczny obrót od (zł)<input data-p="macierz_progi.obrot" inputmode="decimal" value="${escHtml(m.macierz_progi.obrot)}"></label>
          <label>Wysoka częstotliwość od (miesięcy zakupowych w roku)<input data-p="macierz_progi.miesiace" inputmode="numeric" value="${escHtml(m.macierz_progi.miesiace)}"></label></div>`, 'u-sp-macierz')}
      <div class="przyciski"><button type="button" class="glowny" id="u-sp-zapisz">Zapisz</button></div>
      ${spSzef() && spMozeZmieniac() ? zwin('Import z CRM', '', '<div id="u-sp-import-tresc"></div>', 'u-sp-import') : ''}`;
    otwarte.forEach(id => { const x = pole.querySelector('#' + id); if (x) x.open = true; });
    // Import z CRM ma własny stan (plik, podgląd) — przerysowanie słowników go nie gubi (§6.18).
    const imp = pole.querySelector('#u-sp-import-tresc');
    if (imp) spRysujImportCrm(imp, stanImportu);
    pole.querySelectorAll('[data-p]').forEach(el => {
      const zmien = () => {
        const v = el.type === 'checkbox' ? (el.checked ? 1 : 0) : el.value;
        const bylo = spCzytajSciezke(m, el.dataset.p);
        spUstawSciezke(m, el.dataset.p, v);
        if (/^cele\.\d+\.zrodlo$/.test(el.dataset.p)) rysuj();
        if (/^cele\.\d+\.miernik$/.test(el.dataset.p)) {
          // 28.12: licznik programu ma swój format (liczba / procent), a nazwa celu podpowiada się z licznika.
          const c = m.cele[Number(el.dataset.p.split('.')[1])];
          const opis = spLista(d, 'mierniki').find(x => x.kod === v);
          const stary = spLista(d, 'mierniki').find(x => x.kod === bylo);
          if (opis) { c.format = opis.format; if (!c.nazwa || (stary && stary.kod !== v && c.nazwa === stary.nazwa)) c.nazwa = opis.nazwa; rysuj(); }
        }
      };
      el.oninput = zmien; el.onchange = zmien;
    });
    pole.querySelectorAll('[data-p-tekst]').forEach(el => el.oninput = () => {
      m[el.dataset.pTekst] = el.value.split('\n').map(x => x.trim()).filter(Boolean);
    });
    pole.querySelectorAll('[data-dodaj]').forEach(b => b.onclick = () => {
      const lista = spCzytajSciezke(m, b.dataset.dodaj);
      const ostatni = b.dataset.dodaj.split('.').pop();
      lista.push(ostatni === 'statusy' ? { kod: '', nazwa: '', aktywny: 1 } : ostatni === 'lejki' ? { nazwa: '', aktywny: 1, etapy: [] }
        : ostatni === 'etapy' ? { nazwa: '', aktywny: 1, lista: [] } : ostatni === 'lista' ? { tresc: '', wymagane: 0 }
        : { osoba: celeOsoba, nazwa: '', rodzaj: 'ilosciowy', zrodlo: 'crm', miernik: '', format: 'liczba', cel_miesiac: '', aktywny: 1 });
      stan._ustawieniaZmiany = true;
      rysuj();
    });
    const wczytajCele = async () => {
      const c = await sprobuj(() => SP.get('/cele?miesiac=' + celeMiesiac));
      if (c) { m.cele = spLista(c, 'cele').map(x => Object.assign({ aktywny: 1 }, x)); rysuj(); }
      return !!c;
    };
    const wyborMiesiaca = pole.querySelector('#u-sp-cele-miesiac');
    wyborMiesiaca.onchange = async () => {
      const nowy = wyborMiesiaca.value;
      if (!/^\d{4}-\d{2}$/.test(nowy) || nowy === celeMiesiac) return;
      // Niezapisane cele zginęłyby razem ze zmianą miesiąca — pytamy, tylko gdy jest co stracić.
      if (celeZmienione() && !await potwierdz('Zmienić miesiąc bez zapisania celów?', `Zmiany celów na ${spNazwaMiesiaca(celeMiesiac)} przepadną.`, { tak: 'Zmień miesiąc', nie: 'Zostań' })) {
        wyborMiesiaca.value = celeMiesiac;
        return;
      }
      const stary = celeMiesiac;
      celeMiesiac = stan._spMiesiacCelow = nowy;
      if (!await wczytajCele()) { celeMiesiac = stan._spMiesiacCelow = stary; wyborMiesiaca.value = stary; return; }
      celeZapisane = JSON.stringify(m.cele);
    };
    pole.querySelector('#u-sp-cele-kopiuj').onclick = async () => {
      if (celeZmienione()) return komunikat('Najpierw zapisz zmienione cele', 'blad');
      const w = await sprobuj(() => SP.post('/cele/kopiuj', Object.assign({ miesiac: celeMiesiac }, celeOsoba ? { osoba: Number(celeOsoba) } : {})));
      if (!w) return;
      komunikat(`Skopiowano ${spIle(w.skopiowane, 'cel', 'cele', 'celów')} — popraw liczby i zapisz`, 'ok');
      if (await wczytajCele()) celeZapisane = JSON.stringify(m.cele);
    };
    const wyborOsoby = pole.querySelector('#u-sp-cele-osoba');
    if (wyborOsoby) wyborOsoby.onchange = () => { celeOsoba = wyborOsoby.value; rysuj(); };
    const startowe = pole.querySelector('#u-sp-cele-startowe');
    if (startowe) startowe.onclick = async () => {
      // Serwer zakłada zestaw tylko osobie bez celów (409 w przeciwnym razie) — liczby Szef poprawia i zapisuje.
      const w = await sprobuj(() => SP.post('/cele/startowe', { osoba: Number(celeOsoba), miesiac: celeMiesiac }), 'Wczytano cele startowe — popraw liczby i zapisz');
      if (!w) return;
      const zmienione = celeZmienione();
      spLista(w, 'cele').forEach(c => m.cele.push(Object.assign({ aktywny: 1 }, c)));
      if (!zmienione) celeZapisane = JSON.stringify(m.cele);
      rysuj();
    };
    const zapiszOsoby = pole.querySelector('#u-sp-cele-zapisz');
    if (zapiszOsoby) zapiszOsoby.onclick = async () => {
      const jej = m.cele.filter(c => String(c.osoba) === String(celeOsoba));
      if (jej.some(zlyCel)) return komunikat('Cel KPI: uzupełnij nazwę i licznik (albo kto wpisuje)', 'blad');
      const w = await sprobuj(async () => {
        for (const c of jej) {
          if (c.id) await SP.put('/cele/' + c.id, daneCelu(c));
          else { const n = await SP.post('/cele', daneCelu(c)); if (n && n.id) c.id = n.id; }
        }
        return true;
      }, 'Zapisano cele osoby');
      if (w) {
        stan._ustawieniaZmiany = false;
        if (m.cele.every(c => c.id)) celeZapisane = JSON.stringify(m.cele);
        rysuj();
      }
    };
    pole.querySelectorAll('[data-usun]').forEach(b => b.onclick = () => {
      const czesci = b.dataset.usun.split('.');
      const ind = Number(czesci.pop());
      spCzytajSciezke(m, czesci.join('.')).splice(ind, 1);
      stan._ustawieniaZmiany = true;
      rysuj();
    });
    pole.querySelector('#u-sp-zapisz').onclick = async () => {
      // Słowniki jednym PUT (§6.2, nic nie jest kasowane), cele KPI osobno: nowe POST, istniejące PUT (§6.14).
      // Identyfikatory tylko z serwera (liczby); zapasowe „stolarz-0” z SP_DOMYSLNE = nowy wiersz.
      const kolejno = (l, kl) => l.map((x, i) => {
        const w = Object.assign({}, x, { kolejnosc: i + 1 }, kl ? kl(x) : {});
        if (w.id != null && !/^\d+$/.test(String(w.id))) delete w.id;
        return w;
      });
      const slowniki = {
        statusy: kolejno(m.statusy).map(s => Object.assign(s, { kod: s.kod || spKodZNazwy(s.nazwa) })),
        lejki: kolejno(m.lejki, l => ({ etapy: kolejno(l.etapy, e => ({ lista: kolejno(e.lista) })) })),
        powody_utraty: m.powody_utraty,
        powody_archiwum: m.powody_archiwum,
        macierz_progi: { obrot: spLiczba(m.macierz_progi.obrot), miesiace: spLiczba(m.macierz_progi.miesiace) },
      };
      const zle = m.cele.find(zlyCel);
      if (zle) return komunikat('Cel KPI: uzupełnij osobę, nazwę i licznik (albo kto wpisuje)', 'blad');
      const w = await sprobuj(async () => {
        await SP.put('/ustawienia', slowniki);
        for (const c of m.cele) {
          const dane = daneCelu(c);
          if (c.id) await SP.put('/cele/' + c.id, dane); else await SP.post('/cele', dane);
        }
        return true;
      }, 'Zapisano');
      if (!w) return;
      stan._ustawieniaZmiany = false;
      spUstawienia = null;
      await spUst(true);
      if (typeof wrocDoUstawien === 'function') wrocDoUstawien();
    };
  };
  rysuj();
}
/* ================================================================== IMPORT Z DOTYCHCZASOWEGO CRM (§6.18, Szef Sprzedaży, Menedżer)
   Plik JSON z „Pobierz kopię (JSON)” starego CRM → podgląd (nic nie zapisuje) → „Importuj” (serwer robi najpierw kopię bazy;
   ponowny import tego samego pliku nie dubluje — crm_id). Dane z Panelu SP wygrywają: różnice to „konflikty”, nic nie znika. */
const SP_RODZAJE_CRM = { klienci: 'Klienci', szanse: 'Szanse', zadania: 'Zadania i wyjazdy', historia: 'Historia kontaktów', cele: 'Cele KPI',
  marza: 'Marża', faktury: 'Faktury (nie przenosimy)', osoby: 'Osoby', etapy: 'Etapy lejków', lejki: 'Lejki' };
const SP_STAN_LACZENIA = { nowy: ['nowy', 'p-planowana'], polaczony: ['połączony', 'p-dostarczone'], bez_zmian: ['bez zmian', 'p-oczekuje'],
  konflikt: ['konflikt', 'p-uwaga'] };
const SP_PO_LACZENIA = { crm_id: 'po identyfikatorze', nip: 'po NIP', nazwa_adres: 'po nazwie i adresie', nazwa_miasto: 'po nazwie i mieście', nazwa: 'po nazwie (jedyny taki klient)' };
// Nazwy pól dla ludzi (konflikty, wartości bez dopasowania); pola klienta z kartoteki biura, gdy jest załadowana.
const SP_POLA_IMPORTU = { opiekun: 'Opiekun', status_sprz: 'Status klienta', status: 'Status klienta', zrodlo: 'Źródło', etap: 'Etap',
  lejek: 'Lejek', kwota_dostawy: 'Kwota za dostawę', warunki: 'Warunki handlowe', zwolniony_transport: 'Zwolniony z transportu',
  obrot_roczny: 'Roczny obrót', miesiace_zakupowe: 'Miesiące zakupowe', fakturujemy_transport: 'Fakturujemy za transport',
  warunki_opis: 'Opis warunków', warunki_standardowe: 'Warunki standardowe', warunki_specjalne: 'Warunki specjalne', prospecting: 'Prospecting' };
function spNazwaPolaImportu(pole) {
  return SP_POLA_IMPORTU[pole] || (typeof NAZWY_POL_KLIENTA !== 'undefined' && NAZWY_POL_KLIENTA[pole]) || pole;
}
function spPlakietkaLaczenia(stanW) {
  const [n, k] = SP_STAN_LACZENIA[stanW] || [stanW || '', 'p-oczekuje'];
  return `<span class="plakietka ${k}">${escHtml(n)}</span>`;
}
function spCzytajPlik(plik) {
  return new Promise((zwroc, odrzuc) => {
    const c = new FileReader();
    c.onload = () => zwroc(c.result);
    c.onerror = () => odrzuc(new Error('Nie udało się odczytać pliku'));
    c.readAsDataURL(plik);
  });
}
function spRysujImportCrm(el, s) {
  const p = s.podglad;
  const zdanie = '<p class="slaby">Wczytaj plik z przycisku „Pobierz kopię (JSON)” w dotychczasowym CRM. Klienci łączą się z kartoteką, dane z GK Strefa Płyt zostają.</p>';
  if (s.czyta) { el.innerHTML = `${zdanie}<p>Czytam plik „${escHtml(s.nazwa)}”…</p><progress class="sp-postep-importu" aria-label="Czytam plik"></progress>`; return; }
  if (s.wynik) {
    const w = s.wynik, kl = w.klienci || {};
    // Liczby z odpowiedzi serwera — Number(), żeby w HTML nie trafił żaden tekst (K-X1, 15.12).
    const ile = x => Number(x && typeof x === 'object' ? (x.dodane != null ? x.dodane : x.nowych || 0) : (x || 0)) || 0;
    el.innerHTML = `<div class="wstega ok"><b>Zaimportowano.</b> Klienci: ${spIle(kl.dodane || 0, 'nowy', 'nowi', 'nowych')}, połączeni ${Number(kl.polaczone) || 0},
        bez zmian ${Number(kl.bez_zmian) || 0}, konflikty ${Number(kl.konflikty) || 0}. Szanse ${ile(w.szanse)}, zadania ${ile(w.zadania)}, historia ${ile(w.historia)},
        cele ${ile(w.cele)}, marża ${ile(w.marza)}, lejki ${ile(w.lejki)}, etapy ${ile(w.etapy)}.
        <div class="male" style="font-weight:400">Kopia bazy sprzed importu: ${escHtml(w.kopia || '—')}${w.geokodowanych ? ` · adresy ${w.geokodowanych} nowych klientów program znajduje w tle` : ''}.</div></div>
      <div class="przyciski"><button type="button" class="maly" id="ic-jeszcze">Wczytaj inny plik</button></div>`;
    el.querySelector('#ic-jeszcze').onclick = () => { Object.assign(s, { plik: '', nazwa: '', podglad: null, wynik: null }); spRysujImportCrm(el, s); };
    return;
  }
  if (!p) {
    el.innerHTML = `${zdanie}<label>Plik kopii CRM (.json, do 12 MB)<input type="file" id="ic-plik" accept=".json,application/json"></label>`;
    el.querySelector('#ic-plik').onchange = async ev => {
      const plik = ev.target.files[0];
      if (!plik) return;
      if (plik.size > 12 * 1024 * 1024) return komunikat('Plik ma ponad 12 MB — wyeksportuj mniejszą kopię', 'blad');
      Object.assign(s, { nazwa: plik.name, czyta: true });
      spRysujImportCrm(el, s);
      try {
        s.plik = await spCzytajPlik(plik);
        s.podglad = await sprobuj(() => SP.post('/import-crm/podglad', { plik: s.plik, nazwa: s.nazwa }));
      } catch (e) { komunikat(poLudzku(e), 'blad'); s.podglad = null; }
      s.czyta = false;
      spRysujImportCrm(el, s);
    };
    return;
  }
  const L = p.liczby || {}, kl = L.klienci || {};
  const trzy = (klucz, napis) => {
    const x = L[klucz] || {};
    return spKafel(napis, x.nowych || 0, x.nowych ? '' : 'zero',
      [x.juz_sa != null ? `już są ${x.juz_sa}` : '', x.uzupelnionych ? `uzupełnione ${x.uzupelnionych}` : '', x.bez_zmian ? `bez zmian ${x.bez_zmian}` : '',
        x.pominiete ? `pominięte ${x.pominiete}` : ''].filter(Boolean).join(' · '));
  };
  const kolekcje = spLista(p, 'kolekcje'), laczenia = spLista(p, 'laczenia'), konflikty = spLista(p, 'konflikty');
  const nierozp = p.nierozpoznane && typeof p.nierozpoznane === 'object' ? Object.entries(p.nierozpoznane).filter(([, v]) => v && v.length) : [];
  const osoby = spLista(p, 'osoby'), bezKonta = spLista(p, 'osoby_niedopasowane');
  const lejki = spLista(p, 'nowe_lejki'), etapy = spLista(p, 'nowe_etapy');
  el.innerHTML = `
    <p class="slaby">Plik: <b>${escHtml(s.nazwa)}</b> — podgląd, nic jeszcze nie zapisano.</p>
    ${spKafelki('Import z CRM — liczby', [
      spKafel('Nowi klienci', kl.nowych || 0, kl.nowych ? '' : 'zero', kl.w_pliku != null ? `w pliku ${kl.w_pliku}` : ''),
      spKafel('Połączeni z kartoteką', kl.polaczonych || 0, kl.polaczonych ? 'dobrze' : 'zero', 'dopisane puste pola'),
      spKafel('Klienci bez zmian', kl.bez_zmian || 0, 'zero', kl.pominiete ? `pominięci ${kl.pominiete}` : ''),
      spKafel('Konflikty', kl.konfliktow || 0, kl.konfliktow ? 'uwaga' : 'zero', 'zostaje GK Strefa Płyt, różnica w historii klienta'),
      trzy('szanse', 'Szanse'), trzy('zadania', 'Zadania'), trzy('historia', 'Historia kontaktów'), trzy('cele', 'Cele KPI'), trzy('marza', 'Marża'),
      spKafel('Faktury w pliku', (L.faktury && L.faktury.w_pliku) || 0, 'zero', 'do archiwum, tylko do wglądu'),
    ])}
    <h3 class="sp-sekcja">${ikonka('lista')}Co jest w pliku</h3>
    <div class="tabela-przewijana"><table class="tabela-karty sp-tabela"><thead><tr><th class="tekst">Kolekcja w pliku</th><th class="tekst">Wczytam jako</th>
      <th class="liczba">Dokumentów</th><th class="tekst">Pola</th></tr></thead><tbody>
      ${kolekcje.map(k => `<tr><td class="tekst" data-etykieta="Kolekcja">${escHtml(k.nazwa)}</td>
        <td class="tekst" data-etykieta="Wczytam jako">${k.rodzaj ? escHtml(SP_RODZAJE_CRM[k.rodzaj] || k.rodzaj) + (k.skad === 'kształt' ? ' <span class="male slaby">(po kształcie)</span>' : '')
          : '<span class="slaby">pominięta</span>'}</td>
        <td class="liczba" data-etykieta="Dokumentów">${escHtml(String(k.dokumentow || 0))}</td>
        <td class="tekst" data-etykieta="Pola">${k.rodzaj ? `<details class="jak-dziala"><summary>${spIle(Object.keys(k.mapowanie || {}).length, 'pole rozpoznane', 'pola rozpoznane', 'pól rozpoznanych')}${
          spLista(k, 'nierozpoznane').length ? `, ${spLista(k, 'nierozpoznane').length} bez dopasowania` : ''}</summary><div class="male">
          ${Object.entries(k.mapowanie || {}).map(([pp, crm]) => `${escHtml(crm)} → ${escHtml(pp)}`).join('<br>')}
          ${spLista(k, 'nierozpoznane').length ? `<p class="slaby">Pomijam: ${escHtml(spLista(k, 'nierozpoznane').join(', '))}</p>` : ''}</div></details>` : ''}</td></tr>`).join('')}
    </tbody></table></div>
    ${laczenia.length ? `<h3 class="sp-sekcja">${ikonka('firma')}Łączenie z kartoteką${spLicznikNaglowka(laczenia.length)}</h3>
    <div class="tabela-przewijana"><table class="tabela-karty sp-tabela"><thead><tr><th class="tekst">Z pliku</th><th class="tekst">Klient w GK Strefa Płyt</th>
      <th class="tekst">Rozpoznany</th><th class="tekst">Stan</th></tr></thead><tbody>
      ${laczenia.map(x => `<tr><td class="tekst" data-etykieta="Z pliku">${escHtml([x.nazwa, x.miasto].filter(Boolean).join(', '))}</td>
        <td class="tekst" data-etykieta="W GK Strefa Płyt">${escHtml(x.klient_nazwa || (x.w_pliku ? 'wcześniejszy wiersz pliku' : ''))}${spLista(x, 'uzupelnij').length
          ? `<span class="male slaby sp-blok">uzupełnię: ${escHtml(spLista(x, 'uzupelnij').map(spNazwaPolaImportu).join(', '))}</span>` : ''}</td>
        <td class="tekst" data-etykieta="Rozpoznany">${escHtml(SP_PO_LACZENIA[x.po] || x.po || '')}</td>
        <td class="tekst" data-etykieta="Stan">${spPlakietkaLaczenia(x.stan)}</td></tr>`).join('')}
    </tbody></table></div>` : ''}
    ${konflikty.length ? `<h3 class="sp-sekcja">${ikonka('ostrzezenie')}Konflikty — zostaje wartość z GK Strefa Płyt${spLicznikNaglowka(konflikty.length)}</h3>
    <div class="tabela-przewijana"><table class="tabela-karty sp-tabela"><thead><tr><th class="tekst">Klient</th><th class="tekst">Pole</th>
      <th class="tekst">W GK Strefa Płyt</th><th class="tekst">W pliku</th></tr></thead><tbody>
      ${konflikty.map(x => `<tr><td class="tekst" data-etykieta="Klient">${escHtml(x.nazwa || '')}</td><td class="tekst" data-etykieta="Pole">${escHtml(spNazwaPolaImportu(x.pole || ''))}</td>
        <td class="tekst" data-etykieta="W GK Strefa Płyt">${escHtml(String(x.w_trasach != null ? x.w_trasach : ''))}</td>
        <td class="tekst" data-etykieta="W pliku">${escHtml(String(x.w_pliku != null ? x.w_pliku : ''))}</td></tr>`).join('')}
    </tbody></table></div>` : ''}
    ${lejki.length || etapy.length ? `<h3 class="sp-sekcja">${ikonka('trend')}Nowe lejki i etapy</h3>
      <p>${lejki.length ? `Lejki: ${escHtml(lejki.map(x => (typeof x === 'string' ? x : x.nazwa)).join(', '))}. ` : ''}${etapy.length
        ? `Etapy: ${escHtml(etapy.map(x => `${x.lejek} → ${x.etap}`).join(', '))}.` : ''} <span class="male slaby">Dopiszę je na końcu, istniejące zostają.</span></p>` : ''}
    ${osoby.length || bezKonta.length ? `<h3 class="sp-sekcja">${ikonka('osoba')}Osoby</h3>
      ${osoby.length ? `<p>${osoby.map(o => `${escHtml(o.crm)} → <b>${escHtml(o.konto)}</b>`).join(' · ')}</p>` : ''}
      ${bezKonta.length ? `<p class="sp-pilne">Bez konta w GK Strefa Płyt (pole opiekuna zostanie puste): ${escHtml(bezKonta.join(', '))}</p>` : ''}` : ''}
    ${nierozp.length ? `<h3 class="sp-sekcja">${ikonka('podpowiedz')}Wartości bez dopasowania</h3>
      <p class="male">${nierozp.map(([pole, v]) => `<b>${escHtml(spNazwaPolaImportu(pole))}</b>: ${escHtml(v.join(', '))}`).join('<br>')}</p>` : ''}
    ${spLista(p, 'uwagi').length ? `<div class="wstega info">${spLista(p, 'uwagi').map(u => escHtml(u)).join('<br>')}</div>` : ''}
    <div class="przyciski"><button type="button" id="ic-inny">Inny plik</button>
      <button type="button" class="glowny" id="ic-importuj">Importuj</button></div>
    <p class="male slaby">Ponowne „Importuj” tego samego pliku niczego nie zdubluje.</p>`;
  el.querySelector('#ic-inny').onclick = () => { Object.assign(s, { plik: '', nazwa: '', podglad: null }); spRysujImportCrm(el, s); };
  el.querySelector('#ic-importuj').onclick = async () => {
    if (!await potwierdz('Zaimportować dane z CRM?',
      `Nowi klienci: ${kl.nowych || 0}, połączeni: ${kl.polaczonych || 0}, konflikty: ${kl.konfliktow || 0} (zostaje GK Strefa Płyt). Przed zapisem program zrobi kopię bazy.`,
      { tak: 'Importuj', nie: 'Anuluj' })) return;
    s.czyta = true; spRysujImportCrm(el, s);
    const w = await sprobuj(() => SP.post('/import-crm/wykonaj', { plik: s.plik, nazwa: s.nazwa }));
    s.czyta = false;
    if (w) { s.wynik = w; stan._spKlienci = null; stan.klienci = []; }
    spRysujImportCrm(el, s);
  };
}

/* START CRM i „Instrukcja CRM” (15.12, tymczasowe) usunięte 16.12 na prośbę właściciela — role nadaje się w Panelu Zarządczym GK,
   a opis Sprzedaży jest w zwykłej Instrukcji (pasek). Endpointy /api/sprzedaz/start-crm zostają na serwerze bez przycisku. */
function spBezOgonkow(n) { return String(n || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l'); }
function spKodZNazwy(n) {
  return spBezOgonkow(n)
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30) || 'status';
}
function spCzytajSciezke(o, s) { return s.split('.').reduce((a, k) => (a == null ? a : a[k]), o); }
function spUstawSciezke(o, s, v) {
  const cz = s.split('.');
  const ost = cz.pop();
  const cel = spCzytajSciezke(o, cz.join('.'));
  if (cel) cel[ost] = v;
}

/* ------------------------------------------------------------------ nowy klient od handlowca / przedstawiciela (luki CRM 15.12) */

/* „+ Nowy klient” w Klientach u handlowca i przedstawiciela (konto biura ma okno kartoteki Tras). Klient trafia do kartoteki
   z opiekunem = ja (serwer: POST /api/sprzedaz/klienci; opiekuna od innej osoby niż Szef pomija). Przy podobnym kliencie serwer
   odpowiada 409 z listą — pokazujemy ją i pytamy „Mimo to dodaj” (jak „Znajdź duplikaty”); ten sam NIP pod innym adresem to
   zwykły drugi punkt dostaw — tylko informacja po zapisie. */
function spMozeDodacKlienta() {
  const f = spFunkcje();
  return spMozeZmieniac() && (f.includes('handlowiec') || f.includes('przedstawiciel') || f.includes('szef'));
}
function spPodobniHtml(lista) {
  return `<div class="sp-lista">${lista.map(m => `<div class="sp-wiersz"><span class="sp-ikona" aria-hidden="true">${ikonka('firma')}</span>
    <span class="sp-srodek"><span class="sp-tytul">${escHtml(m.nazwa || '')}</span>
      <span class="sp-opis">${escHtml([m.miasto, m.nip ? 'NIP ' + m.nip : ''].filter(Boolean).join(' · '))}</span></span>
    <span class="sp-prawo"><span class="plakietka p-oczekuje">${escHtml(SP_POWODY_DUPLIKATU[m.powod] || m.powod || '')}</span></span></div>`).join('')}</div>`;
}
async function oknoNowegoKlientaSprzedazy(poZapisie) {
  await spUst();
  const statusy = ((spUstawienia || SP_DOMYSLNE).statusy || []).filter(s => s.aktywny !== 0).map(s => [s.kod, s.nazwa]);
  okno({
    tytul: 'Nowy klient',
    tresc: `<label>Nazwa <span style="color:var(--czerwony)">*</span><input id="nk-nazwa" autocapitalize="words"></label>
      <label>Ulica i numer<input id="nk-ulica"></label>
      <div class="dwie"><label>Kod pocztowy<input id="nk-kod" placeholder="00-000"></label><label>Miasto<input id="nk-miasto"></label></div>
      <div class="dwie"><label>Osoba kontaktowa<input id="nk-osoba"></label><label>Telefon<input id="nk-telefon" inputmode="tel"></label></div>
      <div class="dwie"><label>E-mail<input id="nk-email" inputmode="email"></label><label>NIP<input id="nk-nip"></label></div>
      <div class="dwie"><label>Status<select id="nk-status">${spOpcje(statusy, '', '—')}</select></label>
        <label>Źródło<select id="nk-zrodlo">${spOpcje(SP_ZRODLA, '', '—')}</select></label></div>
      <label class="plaska"><input type="checkbox" id="nk-prospecting"> Klient z prospectingu</label>
      <label>Uwagi <span class="slaby">(kierowca zobaczy je przy dostawie)</span><textarea id="nk-uwagi"></textarea></label>
      <p class="male slaby">${spSzef() ? 'Opiekuna ustawisz w karcie klienta.' : 'Opiekunem klienta zostajesz Ty.'} Przed zapisem sprawdzę, czy taki klient już jest.</p>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Zapisz', klasa: 'glowny', klik: async z => {
        const dane = { nazwa: val('nk-nazwa'), ulica: val('nk-ulica'), kod: val('nk-kod'), miasto: val('nk-miasto'), osoba: val('nk-osoba'),
                       telefon: val('nk-telefon'), email: val('nk-email'), nip: val('nk-nip'), uwagi: val('nk-uwagi'),
                       status_sprz: val('nk-status'), zrodlo: val('nk-zrodlo'),
                       prospecting: document.getElementById('nk-prospecting').checked ? 1 : 0 };
        if (!dane.nazwa) return komunikat('Podaj nazwę klienta', 'blad');
        if (!spSzef()) dane.opiekun = spJa();
        let w = null;
        zajety(true);
        try { w = await SP.post('/klienci', dane); } catch (e) {
          zajety(false);
          const podobni = e && e.kod === 409 && e.dane ? spLista(e.dane, 'duplikaty') : [];
          if (!podobni.length) { komunikat(spOpisBledu(e), 'blad'); return; }
          if (!await potwierdz('Podobny klient już jest', `<p>${escHtml(e.message || '')}</p>${spPodobniHtml(podobni)}`,
            { html: true, tak: 'Mimo to dodaj', nie: 'Wróć' })) return;
          w = await sprobuj(() => SP.post('/klienci', Object.assign({}, dane, { mimo_duplikatu: 1 })));
          if (!w) return;
        } finally { zajety(false); }
        z();
        stan._spKlienci = null;
        const tenSam = spLista(w, 'ten_sam_nip');
        komunikat(tenSam.length ? `Klient dodany — ten sam NIP ma już ${tenSam.map(x => x.nazwa).join(', ')} (inny punkt dostaw)` : 'Klient dodany', 'ok');
        if (poZapisie) poZapisie(w); else pokazEkran('klienci');
      } },
    ],
  });
}

/* ------------------------------------------------------------------ wpięcia dla biuro.js, wskazniki.js */

/* Adres z powiadomienia (§6.15): zamówienia → Spedytor na Pulpit („Do zaplanowania”), przedstawiciel do swoich zamówień;
   zadania i szanse → ten sam ekran w widoku osoby (sprzedawca) albo pigułka ekranu Sprzedaż; szansa z numerem — od razu jej karta. */
function spOtworzAdres(co, id) {
  const sprzedawca = tylkoSprzedaz();
  // 18.12: kierowca nie ma ekranu „Dziś” — false, a wołający pokazuje ekran domyślny roli.
  if (co === 'zamowienia') { if (sprzedawca) pokazEkran('zamowienia'); else if (jestBiuro()) pokazEkran('pulpit'); else return false; }
  else if (co === 'zadania' || co === 'szanse' || co === 'wizyty') {
    if (sprzedawca) pokazEkran(co);
    else if (maEkranSprzedazy()) pokazEkran('sprzedaz', { czesc: co });
    else return false;
    // Z numerem — od razu okno rekordu (GET pojedynczego zadania / wizyty, luki CRM 15.12).
    if (co === 'szanse' && id) oknoSzansy(id);
    if (co === 'zadania' && id) oknoZadania(id);
    if (co === 'wizyty' && id) oknoWizyty(id);
  } else return false;
  return true;
}

const SprzedazUI = {
  otworzAdres: spOtworzAdres,
  dolaczDoKarty: spDolaczDoKarty,
  mozeDodacKlienta: spMozeDodacKlienta,
  nowyKlient: oknoNowegoKlientaSprzedazy,
  zapiszKarte: spZapiszKarte,
  mozeZmieniacKarte: spMozeZmieniacKarte,
  wzbogacKlientow: spWzbogacKlientow,
  filtryKlientowHtml: spFiltryKlientowHtml,
  pasujeKlient: spPasujeKlient,
  filtrKlientowAktywny: spFiltrKlientowAktywny,
  archiwumKlientow: spArchiwumKlientow,
  wyczyscFiltryKlientow: spWyczyscFiltryKlientow,
  dopisekKlienta: spDopisekKlienta,
  kontaktKlienta: spKontaktKlienta,
  tekstSzukania: spTekstSzukania,
  podepnijFiltryKlientow: spPodepnijFiltryKlientow,
  maSprzedaz: spMaSprzedaz,
  naPulpicie: spNaPulpicie,
  danePulpitu: spDanePulpitu,
  kafelkiPulpitu: spKafelkiPulpitu,
  rysujStatystyki: rysujStatystykiSprzedazy,
  rysujKpi: (pole, p) => rysujKpi(pole, p || {}),
  rysujUstawienia: rysujUstawieniaSprzedazy,
  ustawienia: spUst,
  liczbyMenu: spOdswiezLiczbyMenu,
};
if (typeof window !== 'undefined') window.SprzedazUI = SprzedazUI;
