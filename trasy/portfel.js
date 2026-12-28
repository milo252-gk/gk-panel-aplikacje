'use strict';
/* Portfel i finanse (28.12.2026, z testowego CRM sprawdzonego przez Szefa Sprzedaży): ekran w ramce (portfel.html), „Zgodność z kartoteką”
   i sekcja na karcie klienta. Serwer: trasy_portfel.py — tam są uprawnienia (Szef wszystko, sprzedawca swoi klienci, Prezes odczyt). */
(() => {
  // Wysyłka mieszka tutaj, nie w ramce: zapis kończy się także wtedy, gdy ktoś w jego trakcie przejdzie na inny ekran. Jedna kolejka = kolejność.
  let kolejka = Promise.resolve(), wToku = 0;
  /* Paczka ma numer: gdy zginie sama odpowiedź, ponawiamy tę samą paczkę, a serwer oddaje wynik pierwszego zapisu. */
  const niepewne = new Map();                              // treść paczki -> numer (odpowiedź nie doszła)
  async function wyslijPaczke(zmiany) {
    const tresc = JSON.stringify(zmiany), op = niepewne.get(tresc) || Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
    for (let proba = 0; ; proba += 1) {
      try {
        const o = await API.post('/api/portfel/zmiany', { zmiany, op });
        niepewne.delete(tresc);
        return o;
      } catch (e) {
        if (e && e.kod && e.kod < 500) throw e;            // serwer odpowiedział odmową — ponawianie nic nie da
        niepewne.set(tresc, op);
        if (proba >= 2) throw e;
        await new Promise(r => setTimeout(r, 1500 * (proba + 1)));
      }
    }
  }
  function wyslijZmiany(tekst) {
    const zmiany = JSON.parse(tekst);
    wToku += 1;
    const wynik = kolejka.then(async () => {
      const w = { zapisane: [], odrzucone: [] };
      for (let i = 0; i < zmiany.length; i += 100) {
        try {
          const o = await wyslijPaczke(zmiany.slice(i, i + 100));
          w.zapisane.push(...o.zapisane);
          w.odrzucone.push(...o.odrzucone);
        } catch (e) { w.blad = (e && e.message) || 'brak połączenia z serwerem'; w.odmowa = !!(e && e.kod && e.kod < 500); break; }
      }
      return w;
    });
    const koniec = () => { wToku -= 1; };
    kolejka = wynik.then(koniec, koniec);
    return wynik;
  }
  window.addEventListener('beforeunload', e => { if (wToku) { e.preventDefault(); e.returnValue = ''; } });
  window.GKPortfelApi = {
    // Nowa ramka czeka, aż poprzednia dośle swoje zmiany — inaczej pokazałaby stan sprzed zapisu.
    get: async s => { await kolejka; return API.get(s); },
    post: async (s, d) => { await kolejka; return API.post(s, d); },
    dosprzedaz: () => (tylkoSprzedaz() ? pokazEkran('zadania', { filtr: { widok: 'dosprzedaz' } })
      : pokazEkran('sprzedaz', { czesc: 'zadania', filtr: { widok: 'dosprzedaz', osoba: '' } })),
    wyslij: wyslijZmiany,
  };
  const T = { get: s => API.get('/api/portfel' + s), post: (s, d) => API.post('/api/portfel' + s, d) };
  const SEGMENTY = { R: 'Rozwijać strategicznie', C: 'Chronić', I: 'Inwestować', O: 'Obsługiwać tanio', D: 'Do oceny' };
  const tys = x => Number(x || 0).toLocaleString('pl-PL', { maximumFractionDigits: 1 }) + ' tys. zł';

  // Stempel wersji z adresu tego pliku: ramka i jej pliki są zawsze z tej samej wersji co program.
  const WERSJA_RAMKI = (document.currentScript && new URL(document.currentScript.src).search) || '';

  /* ---- ekran */
  EKRANY.portfel = {
    tytul: 'Portfel i finanse',
    widac: maPortfel,
    async rysuj(pole, p) {
      p = p || {};
      const zgodnosc = spSzef() && p.czesc === 'zgodnosc';
      pole.innerHTML = (spSzef() ? `<div class="chipy" role="tablist" aria-label="Portfel i finanse">
          <button type="button" class="chip${zgodnosc ? '' : ' wybrany'}" role="tab" aria-selected="${!zgodnosc}" data-pf="portfel">${ikonka('raporty')}Portfel i finanse</button>
          <button type="button" class="chip${zgodnosc ? ' wybrany' : ''}" role="tab" aria-selected="${zgodnosc}" data-pf="zgodnosc">${ikonka('lista')}Zgodność z kartoteką</button>
        </div>` : '') + '<div id="pf-tresc"></div>';
      pole.querySelectorAll('[data-pf]').forEach(b => { b.onclick = () => pokazEkran('portfel', { czesc: b.dataset.pf }); });
      const t = pole.querySelector('#pf-tresc');
      if (zgodnosc) return rysujZgodnosc(t);
      const r = document.createElement('iframe');
      r.className = 'portfel-ramka';
      r.title = 'Portfel i finanse';
      r.src = 'portfel.html' + WERSJA_RAMKI + (p.klient ? '#klient-' + encodeURIComponent(p.klient) : '#dzien');
      t.append(r);
    },
  };

  /* ---- zgodność z kartoteką klientów */
  async function rysujZgodnosc(pole) {
    pole.innerHTML = '<div class="pusto">Sprawdzam zgodność…</div>';
    const d = await T.get('/zgodnosc');
    const pewne = d.niepolaczeni.filter(x => x.kand.some(k => k.pewne));
    const nowi = d.niepolaczeni.filter(x => !x.kand.length && !x.archiwum);
    const reszta = d.niepolaczeni.filter(x => (x.kand.length || x.archiwum) && !x.kand.some(k => k.pewne));
    const zapisz = async (dane, napis) => {
      const w = await sprobuj(() => T.post('/zgodnosc', dane), napis);
      if (w) rysujZgodnosc(pole);
    };
    const wiersz = x => `<tr><td data-etykieta="Klient z danych"><strong>${escHtml(x.n)}</strong><div class="male slaby">${escHtml([x.city || (x.losowy ? 'adres losowy' : 'bez adresu'), x.op].filter(Boolean).join(' · '))}</div>${x.archiwum ? `<div class="male">Jest w archiwum: ${escHtml(x.archiwum)} — przywróć go w Klienci → Archiwum, wtedy da się połączyć.</div>` : ''}</td>
      <td class="liczba" data-etykieta="Obrót 12 mies.">${tys(x.o12)}</td>
      <td data-etykieta="W kartotece"><div class="portfel-kand"><select data-wybor="${escHtml(x.id)}" aria-label="Klient w kartotece dla ${escHtml(x.n)}">
        ${x.kand.map(k => `<option value="${k.id}">${escHtml(k.nazwa + (k.miasto ? ' — ' + k.miasto : '') + ' (' + k.powod + ')')}</option>`).join('')}
        <option value="nowy"${x.kand.length ? '' : ' selected'}>Załóż nowego klienta</option></select>
        <button type="button" data-zatwierdz="${escHtml(x.id)}">Zatwierdź</button></div></td></tr>`;
    const tabela = (tytul, opis, lista, akcja) => (lista.length ? `<section class="karta"><h3>${tytul} (${lista.length})</h3><p class="male slaby">${opis}</p>${akcja}
      <div class="tabela-przewijana"><table class="tabela-wsk tabela-karty"><thead><tr><th class="tekst">Klient z danych</th><th class="liczba">Obrót 12 mies.</th><th class="tekst">W kartotece</th></tr></thead>
      <tbody>${lista.map(wiersz).join('')}</tbody></table></div></section>` : '');
    pole.innerHTML = `<section class="karta"><h3>Portfel a kartoteka klientów</h3>
        <div class="portfel-liczby"><div><b>${d.polaczeni}</b>połączonych</div><div><b>${d.niepolaczeni.length}</b>czeka na decyzję</div><div><b>${d.w_crm}</b>klientów w kartotece</div></div>
        <p class="male slaby">Klient połączony ma jedną kartę: nazwa, adres, telefon, opiekun, zadania i wizyty są wspólne. Przy połączeniu wygrywa kartoteka, a różnice pokażą się niżej. Losowe adresy nigdy nie trafiają do kartoteki.</p>
        <label class="portfel-wybor"><input type="checkbox" id="pf-wszyscy" ${d.pokaz_wszystkich ? 'checked' : ''}> Pokazuj w portfelu także klientów z kartoteki bez danych finansowych</label>
      </section>
      ${d.bez_konta.length ? `<section class="karta"><h3>Handlowcy z danych bez konta (${d.bez_konta.length})</h3>
        <p class="male slaby">Tych nazwisk z pliku nie ma wśród osób ze sprzedaży. Wskaż, czyi to klienci — albo dodaj konto w Panelu GK (Zakład → Ludzie) i wróć tutaj. Bez tego klienci trafią do kartoteki bez opiekuna.</p>
        ${d.bez_konta.map((o, i) => `<div class="portfel-kand portfel-osoba"><strong>${escHtml(o.imie)}</strong><span class="male slaby">klientów: ${o.klienci}</span>
          <select data-osoba="${i}" aria-label="Czyi to klienci: ${escHtml(o.imie)}"><option value="">Wybierz osobę…</option>${d.osoby.map(x => `<option>${escHtml(x)}</option>`).join('')}</select>
          <button type="button" data-przypisz="${i}">Przypisz</button></div>`).join('')}</section>` : ''}
      ${tabela('Pewne dopasowania', 'Ten sam NIP albo identyczna nazwa i tylko jeden taki klient w kartotece.', pewne, `<button type="button" class="glowny" id="pf-pewne">Połącz pewne (${pewne.length})</button>`)}
      ${tabela('Do sprawdzenia', 'Podobne nazwy — program sam ich nie łączy. Wybierz klienta albo załóż nowego.', reszta, '')}
      ${tabela('Nie ma ich w kartotece', 'Program nie znalazł podobnego klienta.', nowi, `<button type="button" class="glowny" id="pf-nowi">Załóż wszystkich (${nowi.length})</button>`)}
      ${d.roznice.length ? `<section class="karta"><h3>Różnice w danych (${d.roznice.length})</h3><p class="male slaby">W kartotece zostaje dotychczasowa wartość, dopóki nie wybierzesz inaczej.</p>
        <div class="tabela-przewijana"><table class="tabela-wsk tabela-karty"><thead><tr><th class="tekst">Klient</th><th class="tekst">Pole</th><th class="tekst">W kartotece</th><th class="tekst">W danych</th><th></th></tr></thead><tbody>
        ${d.roznice.map((r, i) => `<tr><td data-etykieta="Klient">${escHtml(r.n)}</td><td data-etykieta="Pole">${escHtml(r.nazwa_pola)}</td><td data-etykieta="W kartotece">${escHtml(r.crm)}</td><td data-etykieta="W danych">${escHtml(r.nakladka)}</td>
          <td><div class="portfel-kand"><button type="button" data-roznica="${i}" data-co="crm">Zostaw</button><button type="button" data-roznica="${i}" data-co="nakladka">Weź z danych</button></div></td></tr>`).join('')}
        </tbody></table></div></section>` : ''}
      ${d.macierz.wpisac || d.macierz.inne ? `<section class="karta"><h3>Obroty do Macierzy klientów</h3><p>Do wpisania: <strong>${d.macierz.wpisac}</strong>${d.macierz.inne ? ` · inna wartość już wpisana: <strong>${d.macierz.inne}</strong> (nie zmieniam)` : ''}</p>
        ${d.macierz.wpisac ? '<button type="button" class="glowny" id="pf-macierz">Wpisz obroty do Macierzy</button>' : ''}</section>` : ''}
      ${!d.niepolaczeni.length && !d.polaczeni ? '<section class="karta"><p>Nie ma jeszcze danych. Wgraj plik Excel albo kopię: Portfel i finanse → Import danych.</p></section>' : ''}`;
    const naAkcje = lista => lista.map(x => ({ id: x.id, co: x.kand.length ? 'polacz' : 'nowy', klient: (x.kand.find(k => k.pewne) || {}).id }));
    const klik = (id, f) => { const b = pole.querySelector(id); if (b) b.onclick = f; };
    pole.querySelectorAll('[data-przypisz]').forEach(b => { b.onclick = async () => {
      const o = d.bez_konta[b.dataset.przypisz], na = pole.querySelector(`[data-osoba="${b.dataset.przypisz}"]`).value;
      if (!na) return komunikat('Wybierz osobę z listy.', 'blad');
      if (await potwierdz(`Przypisać ${o.klienci} klientów?`, `${o.imie} → ${na}. Dotyczy tylko danych w portfelu; opiekunowie w kartotece się nie zmieniają.`)) zapisz({ osoby: [{ z: o.imie, na }] }, 'Przypisano');
    }; });
    klik('#pf-pewne', () => zapisz({ akcje: naAkcje(pewne) }, 'Połączono'));
    klik('#pf-nowi', async () => { if (await potwierdz(`Założyć ${nowi.length} klientów w kartotece?`, 'Klienci z losowym adresem dostaną pusty adres do uzupełnienia.')) zapisz({ akcje: naAkcje(nowi) }, 'Założono'); });
    klik('#pf-macierz', () => zapisz({ macierz: true }, 'Wpisano obroty'));
    const w = pole.querySelector('#pf-wszyscy');
    w.onchange = () => zapisz({ pokaz_wszystkich: w.checked }, 'Zapisano');
    pole.querySelectorAll('[data-zatwierdz]').forEach(b => { b.onclick = () => {
      const s = [...pole.querySelectorAll('[data-wybor]')].find(x => x.dataset.wybor === b.dataset.zatwierdz).value;
      zapisz({ akcje: [{ id: b.dataset.zatwierdz, co: s === 'nowy' ? 'nowy' : 'polacz', klient: Number(s) || 0 }] }, 'Zapisano');
    }; });
    pole.querySelectorAll('[data-roznica]').forEach(b => { b.onclick = () => { const r = d.roznice[b.dataset.roznica]; zapisz({ roznice: [{ id: r.id, pole: r.pole, wybor: b.dataset.co }] }, 'Zapisano'); }; });
  }

  /* ---- sekcja na karcie klienta */
  const dolacz = SprzedazUI.dolaczDoKarty;
  SprzedazUI.dolaczDoKarty = async function (k) {
    const w = await dolacz(k);
    const karta = document.getElementById('sp-karta-klienta');
    if (!k || !k.id || !karta) return w;
    let d;
    try { d = await T.get('/klient/' + k.id); } catch (e) { return w; }      // cudzy klient handlowca: bez liczb
    if (!karta.isConnected) return w;
    const s = document.createElement('section');
    s.className = 'karta';
    s.id = 'pf-karta';
    s.innerHTML = `<h3>Portfel i finanse</h3>${d.jest ? `<div class="portfel-liczby">
        <div><b>${tys(d.obrot)}</b>obrót, ostatnie ${d.miesiace} mies.</div><div><b>${tys(d.marza)}</b>marża${d.obrot ? ' · ' + (Math.round(d.marza / d.obrot * 1000) / 10).toLocaleString('pl-PL') + '%' : ''}</div></div>
        <p class="male slaby">${escHtml([SEGMENTY[d.segment] && 'Segment: ' + SEGMENTY[d.segment], d.typ, d.grupa && 'Grupa: ' + d.grupa, d.rozmowa ? 'Rozmowa: ' + d.rozmowa : 'Bez rozmowy z handlowcem'].filter(Boolean).join(' · '))}</p>`
      : '<p class="male slaby">Tego klienta nie ma jeszcze w portfelu.</p>'}
      ${d.jest || spMozeZmieniac() ? `<button type="button">${d.jest ? 'Otwórz w portfelu' : 'Dodaj do portfela'}</button>` : ''}`;
    karta.prepend(s);
    const b = s.querySelector('button');
    if (b) b.onclick = async () => {
      const id = d.jest ? d.id : ((await sprobuj(() => T.post('/klient/' + k.id, {}), 'Dodano do portfela')) || {}).id;
      if (!id) return;
      if (typeof zamknijOkno === 'function') zamknijOkno();
      pokazEkran('portfel', { klient: id });
    };
    return w;
  };
})();
