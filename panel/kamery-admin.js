/* Panel Zarządczy GK — Ustawienia → Serwer → „Kamery” (2026-12-14, tylko Menedżer; hub: /api/v1/admin/kamery, gk_kamery.py).
   Rejestratory (adres w sieci firmowej, login i hasło konta tylko do podglądu — hasło idzie raz na serwer, zaszyfrowane DPAPI,
   nigdy nie wraca: pole pokazuje „zapisane — zostaw puste”), kamery z kanałów i ich widoczność, dziennik oglądania.
   Nic tu nie zmienia rejestratora ani kamer: „Sprawdź połączenie” i „Pobierz nazwy kanałów” tylko czytają.
   „Podgląd” przy kanale (2026-12-14): jedna klatka z /api/v1/admin/kamery/<id>/klatka — także wyłączonej kamery, żeby przed
   włączeniem zobaczyć kadr; hub zapisuje to w dzienniku. Strzałki zmieniają kolejność wierszy, „Zapisz kamery” ją utrwala
   (taka kolejność jest na ekranie Kamery). */
/* global GKKamery */
(() => {
  'use strict';
  const P = window.Panel;
  const { hala, esc, ik } = P;
  let dane = null, blad = '', wczytuje = null, edycja = null, wynik = {}, el = null, wersja = 0;
  // Ustawienia przerysowują Serwer co 20 s — kartę rysujemy od nowa tylko po zmianie (wersja), żeby nie skasować niezapisanych zmian w tabeli.
  const zmien = () => { wersja++; rysuj(el); };

  function wczytaj() {
    if (wczytuje) return wczytuje;
    wczytuje = hala.admin('GET', '/api/v1/admin/kamery')
      .then(r => { dane = r; blad = ''; })
      .catch(e => { blad = P.komunikatBledu(e); })
      .finally(() => { wczytuje = null; zmien(); });
    return wczytuje;
  }
  const wyslij = cialo => hala.admin('POST', '/api/v1/admin/kamery', cialo);

  function stanTekst() {
    if (!dane) return '';
    const s = dane.stan || {}, wl = (dane.kamery || []).filter(k => k.widocznosc).length;
    if (!dane.rejestratory.length) return '<span class="znacznik">Nie skonfigurowane</span>';
    if (s.blad) return '<span class="znacznik alarm">Błąd</span>';
    // Przegląd 15.12 (A4): „Uruchamia się” bez końca, gdy nie ma czego uruchamiać. Hub mówi, dlaczego go2rtc stoi.
    if (!s.dziala && !(dane.kamery || []).length) return '<span class="znacznik">Dodaj kamery, żeby uruchomić podgląd</span>';
    if (!s.dziala && (s.czeka || !wl)) return '<span class="znacznik">Włącz kamerę, żeby uruchomić podgląd</span>';
    if (!s.dziala && s.pobiera) return '<span class="znacznik">Pobieram program podglądu (ok. 8 MB)…</span>';
    return `<span class="znacznik ${s.dziala ? 'ok' : ''}">${s.dziala ? 'Działa' : 'Uruchamia się'} · kamer: ${wl}</span>`;
  }

  function opcjeWidocznosci(w) {
    return Object.entries(dane.widocznosci || {}).map(([k, t]) => `<option value="${esc(k)}"${k === (w || '') ? ' selected' : ''}>${esc(t)}</option>`).join('');
  }

  function formularz(r) {
    const n = r || { nazwa: '', zaklad: '', adres: '', port_rtsp: 554, port_http: 80, login: '', aktywny: 1 };
    return `<form class="admin-ustawienia kamery-rej" data-rej="${esc(n.id || '')}" novalidate>
      <h4>${r ? 'Zmień rejestrator' : 'Nowy rejestrator'}</h4>
      <label>Nazwa<input name="nazwa" required maxlength="80" value="${esc(n.nazwa)}" placeholder="Rejestrator GK Rostarzewo"></label>
      <label>Zakład<input name="zaklad" required maxlength="80" value="${esc(n.zaklad)}" placeholder="GK Rostarzewo" list="kamery-zaklady"></label>
      <datalist id="kamery-zaklady"><option value="GK Rostarzewo"><option value="SP Wolsztyn"><option value="GK Szczecinek"></datalist>
      <label>Adres w sieci firmowej<input name="adres" required value="${esc(n.adres)}" placeholder="10.1.10.50" autocapitalize="none" inputmode="decimal"></label>
      <label>Port RTSP<input name="port_rtsp" type="number" min="1" max="65535" value="${esc(n.port_rtsp)}"></label>
      <label>Port WWW<input name="port_http" type="number" min="1" max="65535" value="${esc(n.port_http)}"></label>
      <label>Login konta do podglądu<input name="login" maxlength="64" value="${esc(n.login)}" autocomplete="off" autocapitalize="none"></label>
      <label>Hasło<input name="haslo" type="password" autocomplete="new-password" placeholder="${r && r.haslo_ustawione ? 'zapisane — zostaw puste, żeby nie zmieniać' : 'hasło konta do podglądu'}"></label>
      ${r && r.haslo_ustawione ? '<label class="zaznacz"><input type="checkbox" name="usun_haslo"> Usuń zapisane hasło</label>' : ''}
      <label class="zaznacz"><input type="checkbox" name="aktywny"${n.aktywny ? ' checked' : ''}> Włączony</label>
      <p class="slaby">Hasło trafia tylko do serwera w biurze (zaszyfrowane) i nigdy nie wraca do przeglądarki. Załóż na rejestratorze osobne konto tylko do podglądu.</p>
      <div class="admin-pasek"><button type="button" data-akcja="kam-anuluj">Anuluj</button><span class="odstep"></span><button type="submit" class="glowny">Zapisz</button></div>
    </form>`;
  }

  function kartaRejestratora(r) {
    const kam = (dane.kamery || []).filter(k => k.rejestrator === r.id);
    const w = wynik[r.id];
    const wiersze = kam.map(k => `<tr data-kanal="${k.kanal}" data-id="${esc(k.id)}">
        <td class="kamery-kolejnosc"><button type="button" class="maly" data-akcja="kam-ruch" data-ruch="-1" aria-label="Wyżej: kanał ${k.kanal}">${ik('strzalka-gora')}</button><button type="button" class="maly" data-akcja="kam-ruch" data-ruch="1" aria-label="Niżej: kanał ${k.kanal}">${ik('strzalka-dol')}</button></td>
        <td>${k.kanal}</td>
        <td><input name="nazwa" maxlength="80" value="${esc(k.nazwa)}" aria-label="Nazwa kamery, kanał ${k.kanal}"></td>
        <td><select name="widocznosc" aria-label="Kto widzi kamerę, kanał ${k.kanal}">${opcjeWidocznosci(k.widocznosc)}</select></td>
        <td><button type="button" class="maly" data-akcja="kam-podglad" aria-expanded="false">${ik('kamera')}Podgląd</button></td></tr>`).join('');
    return `<div class="karta kamery-karta" data-rej="${esc(r.id)}">
      <div class="admin-pasek"><b>${esc(r.nazwa)}</b><span class="slaby">${esc(r.zaklad)} · ${esc(r.adres)}${r.aktywny ? '' : ' · wyłączony'}${r.haslo_ustawione ? '' : ' · bez hasła'}</span>
        <span class="odstep"></span><button type="button" class="maly" data-akcja="kam-zmien">Zmień</button></div>
      <div class="admin-pasek"><button type="button" class="maly" data-akcja="kam-sprawdz">Sprawdź połączenie</button>
        <button type="button" class="maly" data-akcja="kam-kanaly">Pobierz nazwy kanałów</button></div>
      ${w ? `<p class="${w.ok === false ? 'blad' : 'slaby'}">${esc(w.tekst)}</p>` : ''}
      ${kam.length ? `<div class="kamery-tabela-oslona"><table class="tabela kamery-tabela"><thead><tr><th>Kolejność</th><th>Kanał</th><th>Nazwa</th><th>Kto widzi</th><th>Obraz</th></tr></thead><tbody>${wiersze}</tbody></table></div>
        <div class="admin-pasek"><label class="zaznacz">Ustaw wszystkim <select data-wszystkim>${'<option value="-">—</option>' + opcjeWidocznosci('-')}</select></label>
        <span class="odstep"></span><button type="button" class="glowny" data-akcja="kam-zapisz-kamery">Zapisz kamery</button></div>
        <p class="slaby">Nazwy, „Kto widzi” i kolejność (strzałki) zmieniają się w obu aplikacjach po „Zapisz kamery”. „Podgląd” pokazuje kadr także wyłączonej kamery — tylko Tobie, z zapisem w dzienniku.</p>`
      : '<p class="pusto">Brak kamer. Kliknij „Pobierz nazwy kanałów” (potrzebne hasło) albo dodaj kanał ręcznie.</p>'}
      <div class="admin-pasek"><label>Dodaj kanał <input type="number" min="1" max="256" data-nowy-kanal style="width:6em"></label>
        <button type="button" class="maly" data-akcja="kam-dodaj-kanal">Dodaj</button>
        <span class="odstep"></span><button type="button" class="maly" data-akcja="kam-usun">Usuń z listy</button></div>
    </div>`;
  }

  function rysuj(korzen) {
    if (!korzen) return;
    el = korzen;
    const stan = document.getElementById('serwis-kamery-stan');
    if (!dane) {
      korzen.innerHTML = `<p class="pusto">${esc(blad || 'Wczytuję…')}</p>${blad ? '<div class="admin-pasek"><button type="button" class="maly" data-akcja="kam-odswiez">Spróbuj jeszcze raz</button></div>' : ''}`;
      korzen.dataset.wersja = '';
      if (!blad) wczytaj();
      return;
    }
    if (stan) stan.innerHTML = stanTekst();
    if (korzen.dataset.wersja === String(wersja)) return;
    korzen.dataset.wersja = String(wersja);
    const s = dane.stan || {};
    const dz = (dane.dziennik || []).slice(0, 20);
    korzen.innerHTML = `
      <p class="slaby opis-widoku">Podgląd na żywo w GK Produkcja i w GK Strefa Płyt. Obraz idzie przez ten serwer — rejestratorów nie wystawiamy do internetu. Nic nie nagrywamy.</p>
      ${s.blad ? `<p class="blad">${esc(s.blad)}</p>` : ''}
      ${(dane.rejestratory || []).map(kartaRejestratora).join('')}
      ${edycja === 'nowy' ? formularz(null) : (edycja ? formularz(dane.rejestratory.find(r => r.id === edycja)) : '<div class="admin-pasek"><button type="button" data-akcja="kam-nowy">+ Rejestrator</button></div>')}
      <details class="wiecej-opcji jak-dziala"><summary>Kto widzi kamery</summary><p class="slaby">
        Prezes i Menedżer — wszystkie włączone kamery w obu aplikacjach. Kierownik zakładu — kamery „GK Produkcja” w GK Produkcja. Szef Sprzedaży — kamery „GK Strefa Płyt” w GK Strefa Płyt.
        Pozostali nie widzą kamer. Na żywo naraz najwyżej ${esc(dane.maks_na_zywo)} ${Number(dane.maks_na_zywo) >= 2 && Number(dane.maks_na_zywo) <= 4 ? 'osoby' : 'osób'} (łącze biura), każda jedną kamerę. Wejścia zapisujemy w dzienniku na 90 dni.</p></details>
      <details class="wiecej-opcji"><summary>Dziennik oglądania</summary>${dz.length
        ? `<ul class="lista-zwykla">${dz.map(d => `<li>${esc(Hala.dataGodzina(d.czas))} · ${esc(d.osoba)} · ${esc(d.kamera)} · ${esc(({ na_zywo: 'na żywo', na_zywo_hd: 'na żywo, pełna jakość', lista: 'otwarcie listy', klatka: 'klatka', ustawienia: 'podgląd w Ustawieniach' })[d.rodzaj] || d.rodzaj)} · ${esc(d.aplikacja === 'trasy' ? 'GK Strefa Płyt' : 'GK Produkcja')}</li>`).join('')}</ul>`
        : '<p class="pusto">Nikt jeszcze nie oglądał.</p>'}</details>
      <div class="admin-pasek"><span class="slaby">Program podglądu: go2rtc ${esc(s.wersja || '')}${s.strumieni ? ` · oglądają na żywo: ${s.strumieni}` : ''}</span><span class="odstep"></span>
        <button type="button" class="maly" data-akcja="kam-odswiez">Odśwież</button></div>`;
  }

  function kamery(karta) {
    return [...karta.querySelectorAll('tr[data-kanal]')].map((tr, i) => ({
      kanal: Number(tr.dataset.kanal), nazwa: tr.querySelector('[name=nazwa]').value.trim() || `Kanał ${tr.dataset.kanal}`,
      widocznosc: tr.querySelector('[name=widocznosc]').value, kolejnosc: i }));
  }

  async function akcja(b) {
    const a = b.dataset.akcja, karta = b.closest('[data-rej]'), rid = karta && karta.dataset.rej;
    try {
      if (a === 'kam-nowy') { edycja = 'nowy'; zmien(); return; }
      if (a === 'kam-zmien') { edycja = rid; zmien(); return; }
      if (a === 'kam-anuluj') { edycja = null; zmien(); return; }
      if (a === 'kam-odswiez') { dane = null; blad = ''; zmien(); return; }
      if (a === 'kam-ruch') { przesun(b); return; }
      if (a === 'kam-podglad') { await podglad(b); return; }
      if (a === 'kam-sprawdz') { wynik[rid] = { tekst: 'Sprawdzam…' }; zmien(); wynik[rid] = await wyslij({ akcja: 'sprawdz', id: rid }); zmien(); return; }
      if (a === 'kam-kanaly') {
        const r = await wyslij({ akcja: 'pobierz_kanaly', id: rid });
        const juz = new Set(dane.kamery.filter(k => k.rejestrator === rid).map(k => k.kanal));
        const nowe = (r.kanaly || []).filter(k => !juz.has(k.kanal));
        const lista = kamery(karta).concat(nowe.map(k => ({ kanal: k.kanal, nazwa: k.nazwa, widocznosc: '' })));
        // Nazwę z rejestratora dostają nowe kanały i te z nazwą domyślną („Kanał N”) — nazw wpisanych ręcznie nie nadpisujemy.
        // Widoczności nie ruszamy: nowe są wyłączone, Menedżer sam włącza.
        for (const k of lista) { const z = (r.kanaly || []).find(x => x.kanal === k.kanal); if (z && (!k.nazwa || k.nazwa === `Kanał ${k.kanal}`)) k.nazwa = z.nazwa; }
        await wyslij({ akcja: 'zapisz_kamery', id: rid, kamery: lista });
        wynik[rid] = { tekst: `Kanałów: ${(r.kanaly || []).length}, nowych: ${nowe.length} (wyłączone — włącz w kolumnie „Kto widzi”).` };
        dane = null; await wczytaj(); return;
      }
      if (a === 'kam-dodaj-kanal') {
        const nr = Number(karta.querySelector('[data-nowy-kanal]').value);
        if (!(nr >= 1 && nr <= 256)) { P.komunikat('Numer kanału to liczba od 1 do 256.'); return; }
        await wyslij({ akcja: 'zapisz_kamery', id: rid, kamery: kamery(karta).concat([{ kanal: nr, nazwa: `Kanał ${nr}`, widocznosc: '' }]) });
        dane = null; await wczytaj(); return;
      }
      if (a === 'kam-zapisz-kamery') {
        await wyslij({ akcja: 'zapisz_kamery', id: rid, kamery: kamery(karta) });
        P.komunikat('Zapisane.'); dane = null; await wczytaj(); return;
      }
      if (a === 'kam-usun') {
        const r = dane.rejestratory.find(x => x.id === rid);
        if (!(await P.potwierdz(`Usunąć „${r.nazwa}” z listy?`, 'Kamery znikną z Paneli. Rejestrator i nagrania zostają nietknięte.', 'Usuń z listy'))) return;
        await wyslij({ akcja: 'usun_rejestrator', id: rid });
        dane = null; await wczytaj();
      }
    } catch (e) {
      // Błąd zostaje w karcie rejestratora (np. „Pobierz nazwy kanałów” przy złym haśle) — komunikat znika po kilku sekundach.
      if (rid) { wynik[rid] = { ok: false, tekst: P.komunikatBledu(e) }; zmien(); } else P.komunikat(P.komunikatBledu(e));
    }
  }

  // Strzałka: wiersz w górę/dół (otwarty podgląd zamykamy — należy do wiersza). Fokus zostaje na strzałce, jak w checklistach.
  function przesun(b) {
    const tr = b.closest('tr[data-kanal]');
    if (!tr) return;
    zamknijPodglad(tr);
    const krok = Number(b.dataset.ruch);
    let cel = krok < 0 ? tr.previousElementSibling : tr.nextElementSibling;
    if (cel && cel.classList.contains('kamery-podglad')) { zamknijPodglad(krok < 0 ? cel.previousElementSibling : tr); cel = krok < 0 ? tr.previousElementSibling : tr.nextElementSibling; }
    if (!cel) return;
    if (krok < 0) cel.before(tr); else cel.after(tr);
    if (b.isConnected) b.focus();
  }

  function zamknijPodglad(tr) {
    const w = tr && tr.nextElementSibling;
    if (!w || !w.classList.contains('kamery-podglad')) return false;
    const v = w.querySelector('video');
    if (v && v.dataset.adres) URL.revokeObjectURL(v.dataset.adres);
    w.remove();
    const p = tr.querySelector('[data-akcja="kam-podglad"]');
    if (p) p.setAttribute('aria-expanded', 'false');
    return true;
  }

  async function podglad(b) {
    const tr = b.closest('tr[data-kanal]');
    if (!tr || zamknijPodglad(tr)) return;
    const w = document.createElement('tr');
    w.className = 'kamery-podglad';
    w.innerHTML = `<td colspan="5"><div class="kamery-podglad-obraz"><video muted playsinline aria-label="Podgląd kanału ${esc(tr.dataset.kanal)}"></video></div>
      <div class="admin-pasek"><span class="slaby" data-stan>Pobieram obraz…</span><span class="odstep"></span><button type="button" class="maly" data-akcja="kam-podglad-odswiez">${ik('odswiez')}Odśwież obraz</button></div></td>`;
    tr.after(w);
    b.setAttribute('aria-expanded', 'true');
    await pokazPodglad(tr, w);
  }

  async function pokazPodglad(tr, w) {
    const stan = w.querySelector('[data-stan]'), video = w.querySelector('video');
    stan.className = 'slaby'; stan.textContent = 'Pobieram obraz…';
    try {
      const odp = await hala.kamera(`/api/v1/admin/kamery/${tr.dataset.id}/klatka`);
      const blob = await odp.blob();
      // Bez limitu czasu „loadeddata” mogłoby nie przyjść (np. wiersz zamknięty w trakcie) — po 8 s mówimy, co się stało.
      await Promise.race([GKKamery.pokazKlatke(video, blob), new Promise((_, nie) => setTimeout(() => nie(new Error('Ta przeglądarka nie pokazała obrazu z tej kamery.')), 8000))]);
      stan.textContent = `Obraz z ${new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}. Ten podgląd jest zapisany w dzienniku oglądania.`;
    } catch (e) {
      if (!w.isConnected) return;
      stan.className = 'blad';
      stan.textContent = e && e.message === 'klatka' ? 'Ta przeglądarka nie pokazała obrazu z tej kamery.' : P.komunikatBledu(e);
    }
  }

  async function zapiszRejestrator(f) {
    const v = n => (f.elements[n] ? f.elements[n].value.trim() : '');
    for (const n of ['nazwa', 'zaklad', 'adres']) {
      if (!v(n)) { P.komunikat('Uzupełnij: ' + ({ nazwa: 'Nazwa', zaklad: 'Zakład', adres: 'Adres' })[n] + '.'); f.elements[n].focus(); return; }
    }
    const rej = { id: f.dataset.rej || '', nazwa: v('nazwa'), zaklad: v('zaklad'), adres: v('adres'), port_rtsp: Number(v('port_rtsp')) || 554,
      port_http: Number(v('port_http')) || 80, login: v('login'), haslo: f.elements.haslo.value, aktywny: f.elements.aktywny.checked,
      usun_haslo: !!(f.elements.usun_haslo && f.elements.usun_haslo.checked) };
    try {
      await wyslij({ akcja: 'zapisz_rejestrator', rejestrator: rej });
      f.elements.haslo.value = '';
      edycja = null; P.komunikat('Zapisane.'); dane = null; await wczytaj();
    } catch (e) { P.komunikat(P.komunikatBledu(e)); }
  }

  document.addEventListener('click', ev => {
    const b = ev.target.closest && ev.target.closest('[data-akcja^="kam-"]');
    if (!b || !el || !el.contains(b)) return;
    ev.preventDefault();
    if (b.dataset.akcja === 'kam-podglad-odswiez') { const w = b.closest('tr.kamery-podglad'); if (w) pokazPodglad(w.previousElementSibling, w); return; }
    akcja(b);
  });
  document.addEventListener('change', ev => {
    const s = ev.target.closest && ev.target.closest('select[data-wszystkim]');
    if (!s || !el || !el.contains(s) || s.value === '-') return;
    s.closest('.kamery-karta').querySelectorAll('select[name=widocznosc]').forEach(x => { x.value = s.value; });
    s.value = '-';
  });
  document.addEventListener('submit', ev => {
    const f = ev.target.closest && ev.target.closest('form.kamery-rej');
    if (f && el && el.contains(f)) { ev.preventDefault(); zapiszRejestrator(f); }
  });

  P.widoki.kameryAdmin = { rysuj, odswiez() { dane = null; } };
})();
