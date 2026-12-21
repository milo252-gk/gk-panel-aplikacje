/* GK Kamery — ekran „Kamery” Panelu Zarządczego GK i Panelu Zarządczego SP (jedno źródło: hub wspolne/klient/gk-kamery.js,
   GK Trasy ma kopię 1:1 w web/ — pilnuje .github/spojnosc.py). Projekt: docs/KAMERY-PODGLAD-PROJEKT-2026-12-14.md.

   - Kafelki: jedna klatka kluczowa z kamery (małe MP4 z huba), odświeżana co 4 s na komputerze i co 8 s na telefonie — tylko
     kafelki widoczne na ekranie, najwyżej 3 zapytania naraz. Ukryta karta, inny ekran aplikacji albo 5 minut bez ruchu = stop
     (oszczędzamy łącze w biurze, którym obraz wychodzi przez tunel).
   - Kliknięcie kafelka: okno nad ekranem z wideo na żywo (fMP4 przez MediaSource; iPhone od iOS 17.1 — ManagedMediaSource),
     „Pełna jakość” przełącza na strumień główny, strzałki — poprzednia/następna kamera. Zamknięcie okna kończy strumień od razu.
     Przeglądarka bez MediaSource dostaje w oknie klatki co 2 s.
   - Nic nie zapisujemy: obraz tylko w pamięci karty (adresy blob: zwalniane od razu). Uprawnienia sprawdza serwer przy każdym
     zapytaniu; ten plik tylko rysuje to, co serwer odda.

   Użycie: GKKamery.ekran(korzen, { lista: async () => ({kamery, zaklady, blad}), obraz: (id, 'klatka'|'na-zywo', {hd, signal})
   => Promise<Response>, komunikatBledu: e => tekst, pamiec: { czytaj: () => tekst|null, zapisz: tekst => … } }) → { odswiez() }.
   Klucz w pamięci przeglądarki trzyma aplikacja przez swoją Pamiec (Panel: 'hala.panel.kamery.<id>', Panel SP: 'gk-trasy.kamery.<id>') — ten plik nie zna
   klucza, więc test kluczy (t_dostep: tylko „hala.” na wspólnym źródle Pages) widzi go w pliku aplikacji. */
(function (g) {
  'use strict';
  const ODSTEP_KOMPUTER_MS = 4000, ODSTEP_TELEFON_MS = 8000, NARAZ = 3, BEZCZYNNOSC_MS = 5 * 60 * 1000, PONOW_PO_BLEDZIE_MS = 15000;
  const BEZ_KLATKI_MS = 15000;
  const NIE_WYSWIETLI = 'Nie można wyświetlić obrazu w tej przeglądarce.';
  const telefon = () => !!(g.matchMedia && g.matchMedia('(max-width: 820px)').matches);
  const ik = (n, r) => (g.GKIkony ? g.GKIkony.html(n, r || 20) : '');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, z => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[z]));

  /* Czyste funkcje (testy w Node: wspolne/testy/kamery-testy.js). */
  function odstepOdswiezania(naTelefonie) { return naTelefonie ? ODSTEP_TELEFON_MS : ODSTEP_KOMPUTER_MS; }
  function sprzed(ms) {
    if (ms == null) return '';
    const s = Math.max(0, Math.round(ms / 1000));
    return s < 60 ? `sprzed ${s} s` : `sprzed ${Math.round(s / 60)} min`;
  }
  function doPokazania(kamery, zaklad) { return (kamery || []).filter(k => !zaklad || k.zaklad === zaklad); }
  function sasiad(lista, id, krok) {
    const i = lista.findIndex(k => k.id === id);
    if (i < 0 || !lista.length) return null;
    return lista[(i + krok + lista.length) % lista.length];
  }
  function zrodloMediow() { return g.ManagedMediaSource || g.MediaSource || null; }
  function obslugujeNaZywo(typ) {
    const Z = zrodloMediow();
    try { return !!(Z && typ && Z.isTypeSupported(typ)); } catch (e) { return false; }
  }

  /* Wideo na żywo: odpowiedź (fetch z tokenem) → MediaSource. Zwraca { zatrzymaj }. naStan(kod, tekst). */
  function odtworz(video, odp, naStan) {
    const typ = (odp.headers.get('Content-Type') || '').trim();
    if (!obslugujeNaZywo(typ) || !odp.body || !odp.body.getReader) throw Object.assign(new Error('bez-mse'), { bezMse: true });
    const Z = zrodloMediow();
    const ms = new Z();
    let adres = null, sb = null, stop = false, dodano = false;   // dodano: segment inicjujący już w buforze
    const kolejka = [];
    if (g.ManagedMediaSource && ms instanceof g.ManagedMediaSource) { video.disableRemotePlayback = true; video.srcObject = ms; }
    else { adres = URL.createObjectURL(ms); video.src = adres; }
    const czytnik = odp.body.getReader();
    const przytnij = () => {
      if (!sb || sb.updating || !video.buffered.length) return false;
      const pocz = video.buffered.start(0), kon = video.buffered.end(video.buffered.length - 1);
      if (kon - pocz > 20) { try { sb.remove(pocz, kon - 8); return true; } catch (e) { /* następnym razem */ } }
      return false;
    };
    const doganiaj = () => {
      if (!video.buffered.length) return;
      const kon = video.buffered.end(video.buffered.length - 1);
      if (kon - video.currentTime > 3) video.currentTime = Math.max(0, kon - 0.5);     // na żywo, nie z opóźnieniem
      if (video.paused) { const p = video.play(); if (p && p.catch) p.catch(() => {}); }
    };
    const pompuj = () => {
      if (stop || !sb || sb.updating || !kolejka.length) return;
      try { sb.appendBuffer(kolejka[0]); kolejka.shift(); dodano = true; }
      catch (e) {
        if (e && e.name === 'QuotaExceededError') { przytnij(); return; }
        zakoncz(); naStan('blad', 'Nie udało się odtworzyć obrazu z tej kamery.');
      }
    };
    ms.addEventListener('sourceopen', () => {
      try { sb = ms.addSourceBuffer(typ); sb.mode = 'segments'; }
      catch (e) { zakoncz(); naStan('blad', NIE_WYSWIETLI); return; }
      sb.addEventListener('updateend', () => { doganiaj(); if (!przytnij()) pompuj(); });
      pompuj();
    }, { once: true });
    // „Na żywo” dopiero, gdy przeglądarka złożyła pierwszą klatkę (loadeddata/playing) — same bajty z sieci to jeszcze nie
    // obraz: strumień, którego przeglądarka nie zdekoduje, pokazywał „Na żywo” nad czarnym ekranem (przegląd 15.12, A2).
    const gra = () => { if (!stop && video.readyState >= 2) naStan('gra', 'Na żywo'); };
    const bladWideo = () => { if (stop) return; zakoncz(); naStan('blad', NIE_WYSWIETLI); };
    video.addEventListener('loadeddata', gra);
    video.addEventListener('playing', gra);
    video.addEventListener('error', bladWideo);
    // Dane płyną, a klatki nie ma: przeglądarka nie umie złożyć obrazu (np. nieznany format) — po 15 s mówimy to wprost,
    // zamiast wiecznego „Łączę…”. go2rtc wysyła początek strumienia od klatki kluczowej, więc zwykle obraz jest po 1–3 s.
    let zegarKlatki = null;
    (async () => {
      try {
        for (;;) {
          const { done, value } = await czytnik.read();
          if (done || stop) break;
          if (!zegarKlatki) zegarKlatki = setTimeout(() => { if (!stop && video.readyState < 2) bladWideo(); }, BEZ_KLATKI_MS);
          kolejka.push(value);
          // Zawieszona karta nie zjada pamięci — ale nigdy przed pierwszym dodaniem (bez segmentu inicjującego obraz się nie złoży).
          if (dodano && kolejka.length > 200) kolejka.splice(0, kolejka.length - 200);
          pompuj();
        }
        if (!stop) naStan('koniec', 'Podgląd się zakończył.');
      } catch (e) { if (!stop) naStan('koniec', 'Połączenie z kamerą przerwane.'); }
    })();
    function zakoncz() {
      if (stop) return;
      stop = true;
      clearTimeout(zegarKlatki);
      video.removeEventListener('loadeddata', gra); video.removeEventListener('playing', gra); video.removeEventListener('error', bladWideo);
      try { czytnik.cancel(); } catch (e) { /* już zamknięty */ }
      try { if (ms.readyState === 'open') ms.endOfStream(); } catch (e) { /* bez znaczenia */ }
      try { video.pause(); } catch (e) { /* bez znaczenia */ }
      video.removeAttribute('src'); if ('srcObject' in video) video.srcObject = null;
      try { video.load(); } catch (e) { /* bez znaczenia */ }
      if (adres) URL.revokeObjectURL(adres);
    }
    return { zatrzymaj: zakoncz };
  }

  /* Klatka (MP4 z jedną klatką) w elemencie <video> — pierwszy obraz, bez odtwarzania. */
  function pokazKlatke(video, blob) {
    return new Promise((ok, nie) => {
      const stary = video.dataset.adres;
      const adres = URL.createObjectURL(blob);
      const sprzataj = () => { video.removeEventListener('loadeddata', gotowe); video.removeEventListener('error', blad); };
      const gotowe = () => { sprzataj(); try { video.currentTime = 0; } catch (e) { /* */ } if (stary) URL.revokeObjectURL(stary); ok(); };
      const blad = () => { sprzataj(); URL.revokeObjectURL(adres); video.dataset.adres = stary || ''; nie(Object.assign(new Error(NIE_WYSWIETLI), { dekodowanie: true })); };
      video.addEventListener('loadeddata', gotowe);
      video.addEventListener('error', blad);
      video.muted = true; video.playsInline = true; video.preload = 'auto';
      video.dataset.adres = adres;
      video.src = adres;
    });
  }

  const STYL = `
.gkk{display:grid;gap:12px}
.gkk-pasek{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.gkk-chip{display:inline-flex;align-items:center;gap:6px;min-height:var(--dotyk,44px);padding:0 14px;border-radius:999px;
  border:1px solid var(--ramka);background:var(--karta);color:var(--tekst);font:inherit;font-size:14px;cursor:pointer}
.gkk-chip[aria-pressed="true"]{background:var(--granat);border-color:var(--granat);color:var(--na-marce,#fff)}
.gkk-odstep{flex:1}
.gkk-pasek [data-odswiez]{display:inline-flex;align-items:center;gap:6px}
.gkk-pasek:empty{display:none}
.gkk-info{margin:0;color:var(--tekst-slaby);font-size:13px}
.gkk-siatka{display:grid;gap:12px;grid-template-columns:repeat(2,minmax(0,1fr))}
.gkk-siatka.gkk-k3{grid-template-columns:repeat(3,minmax(0,1fr))}
.gkk-kafel{display:grid;padding:0;margin:0;border:1px solid var(--ramka);border-radius:var(--promien-12,12px);overflow:hidden;
  background:var(--karta);color:var(--tekst);text-align:left;cursor:pointer;min-height:0;font:inherit}
.gkk-kafel:hover{filter:none;border-color:var(--ramka-mocna,var(--ramka))}
.gkk-ekran{position:relative;aspect-ratio:16/9;background:#1b1b1c}
.gkk-ekran video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
.gkk-brak{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:8px;color:#d5d5d8;font-size:13px;padding:8px;text-align:center}
/* Panel SP nie ma ogólnego [hidden]{display:none} — bez tego „Brak obrazu” zostawał na obrazie. */
.gkk-brak[hidden],.gkk-stan[hidden]{display:none}
.gkk-podpis{display:flex;justify-content:space-between;gap:8px;padding:8px 12px;font-size:14px;align-items:baseline}
.gkk-podpis b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gkk-podpis span{color:var(--tekst-slaby);font-size:12px;white-space:nowrap}
.gkk-wstrzymany{display:grid;gap:8px;justify-items:center;padding:24px 16px;border:1px dashed var(--ramka-mocna,var(--ramka));border-radius:var(--promien-12,12px);color:var(--tekst-slaby)}
dialog.gkk-okno{width:min(1100px,calc(100vw - 24px));max-width:none;box-sizing:border-box;border:0;border-radius:12px;padding:0;
  background:var(--karta);color:var(--tekst)}
dialog.gkk-okno::backdrop{background:var(--zaslona,rgba(0,0,0,.45))}
.gkk-okno-glowa{display:flex;align-items:center;gap:8px;padding:12px 64px 12px 16px}   /* z prawej miejsce na krzyżyk okna (okna-x.js) */
/* Jeden zamykacz (przegląd 15.12, A3): gdzie okna-x.js dał X w nagłówku (Panel GK — klasa ma-x), „Zamknij” w stopce znika;
   Panel SP X-a nie dokłada, więc tam zostaje „Zamknij”. */
dialog.gkk-okno.ma-x [data-zamknij]{display:none}
.gkk-okno-glowa h2{margin:0;font-size:18px;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gkk-okno-glowa .slaby{color:var(--tekst-slaby);font-size:13px}
.gkk-okno-obraz{position:relative;background:#111;aspect-ratio:16/9;max-height:calc(100vh - 190px);width:100%}
.gkk-okno-obraz video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
.gkk-stan{position:absolute;left:12px;top:12px;display:inline-flex;align-items:center;white-space:nowrap;max-width:calc(100% - 24px);
  background:rgba(0,0,0,.6);color:#fff;font-size:13px;line-height:1.3;padding:4px 10px;border-radius:999px}
.gkk-stan.na-zywo::before{content:"";display:inline-block;flex:none;width:8px;height:8px;border-radius:50%;background:#E0922E;margin-right:6px}
.gkk-okno-stopka{display:flex;gap:8px;padding:12px 16px;align-items:center;flex-wrap:wrap}
.gkk-okno-stopka .gkk-odstep{flex:1}
.gkk-ikona{display:inline-flex;align-items:center;justify-content:center;min-width:var(--dotyk,44px)}
@media (max-width:820px){
  .gkk-siatka,.gkk-siatka.gkk-k3{grid-template-columns:1fr}
  .gkk-pasek{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}
  .gkk-pasek::-webkit-scrollbar{display:none}
  .gkk-pasek>*{flex:none}
  .gkk-pasek>.gkk-odstep{flex:1}   /* „Odśwież” przy prawej krawędzi jak na komputerze, nie 8 px od lewej (przegląd 15.12) */
  .gkk-tylko-komputer{display:none!important}
  dialog.gkk-okno{width:100vw;margin:auto 0 0;border-radius:12px 12px 0 0;max-height:100vh}
  .gkk-okno-glowa{padding-right:72px}   /* X na telefonie ma 52 px (hala.css) — nazwa zakładu nie dotyka krzyżyka */
  .gkk-okno-obraz{max-height:calc(100vh - 200px)}
}`;
  function dodajStyl() {
    if (!g.document || g.document.getElementById('gkk-styl')) return;
    const s = g.document.createElement('style');
    s.id = 'gkk-styl'; s.textContent = STYL;
    g.document.head.appendChild(s);
  }

  function ekran(korzen, o) {
    dodajStyl();
    const pamiec = (() => { try { return JSON.parse((o.pamiec && o.pamiec.czytaj()) || '{}') || {}; } catch (e) { return {}; } })();
    const S = { kamery: [], zaklady: [], zaklad: pamiec.zaklad || '', uklad: pamiec.uklad === 3 ? 3 : 2, blad: '', wczytano: false,
                stan: new Map(), widoczne: new Set(), wtoku: 0, ruch: Date.now(), wstrzymany: false, zegar: null };
    const zapamietaj = () => { try { if (o.pamiec) o.pamiec.zapisz(JSON.stringify({ zaklad: S.zaklad, uklad: S.uklad })); } catch (e) { /* tryb prywatny */ } };
    const kom = e => (o.komunikatBledu ? o.komunikatBledu(e) : (e && e.message) || 'Błąd');
    const lista = () => doPokazania(S.kamery, S.zaklad);
    const naWidoku = () => korzen.isConnected && korzen.offsetParent !== null && !(g.document && g.document.hidden);

    korzen.innerHTML = '<div class="gkk"><div class="gkk-pasek" role="group" aria-label="Filtry kamer"></div>' +
      '<p class="gkk-info"></p><div class="gkk-tresc"></div></div>';
    const pasek = korzen.querySelector('.gkk-pasek'), info = korzen.querySelector('.gkk-info'), tresc = korzen.querySelector('.gkk-tresc');
    const obserwator = g.IntersectionObserver ? new g.IntersectionObserver(wpisy => {
      for (const w of wpisy) { const id = w.target.dataset.id; if (w.isIntersecting) S.widoczne.add(id); else S.widoczne.delete(id); }
    }, { rootMargin: '100px' }) : null;

    // Błąd wczytania listy (np. brak połączenia z Panelem GK): bez filtrów i układu — tylko karta „Nie udało się wczytać” (przegląd 15.12).
    const bladListy = () => S.wczytano && S.blad && !S.kamery.length;

    function rysujPasek() {
      if (bladListy()) { pasek.innerHTML = ''; return; }
      const chip = (atr, wartosc, napis, wybrany) =>
        `<button type="button" class="chip gkk-chip" ${atr}="${esc(wartosc)}" aria-pressed="${wybrany}">${napis}</button>`;
      pasek.innerHTML = (S.zaklady.length > 1
        ? chip('data-zaklad', '', 'Wszystkie', !S.zaklad) + S.zaklady.map(z => chip('data-zaklad', z, esc(z), S.zaklad === z)).join('')
        : '') + '<span class="gkk-odstep"></span>' +
        `<span class="gkk-tylko-komputer" style="display:inline-flex;gap:8px">${chip('data-uklad', '2', '2 × 2', S.uklad === 2)}${chip('data-uklad', '3', '3 × 3', S.uklad === 3)}</span>` +
        `<button type="button" class="maly" data-odswiez title="Odśwież listę kamer">${ik('odswiez', 16)} Odśwież</button>`;
    }

    function rysuj() {
      rysujPasek();
      if (obserwator) obserwator.disconnect();
      S.widoczne.clear();
      if (!S.wczytano) { info.textContent = ''; tresc.innerHTML = '<p class="pusto">Wczytuję…</p>'; return; }
      if (bladListy()) {
        info.textContent = '';
        tresc.innerHTML = S.odmowa
          ? `<div class="karta"><h2>Kamery są niedostępne dla tego konta</h2><p class="slaby">${esc(S.blad)}</p></div>`
          : `<div class="karta"><h2>Nie udało się wczytać kamer</h2><p class="slaby">${esc(S.blad)}</p>` +
            '<button type="button" class="glowny" data-odswiez>Spróbuj ponownie</button></div>';
        return;
      }
      const k = lista();
      if (!k.length) {
        info.textContent = '';
        tresc.innerHTML = '<p class="pusto">Brak kamer do podglądu. Kamery ustawia Menedżer w GK Produkcja: Ustawienia → Serwer → Kopie i dane → Kamery.</p>';
        return;
      }
      info.textContent = S.blad || `Obraz odświeża się co ${odstepOdswiezania(telefon()) / 1000} s. Kliknij kamerę, żeby oglądać na żywo.`;
      if (S.wstrzymany) {
        tresc.innerHTML = '<div class="gkk-wstrzymany"><span>' + (S.sesja ? 'Sesja wygasła — zaloguj się ponownie, żeby zobaczyć obraz.' : 'Podgląd wstrzymany po 5 minutach bez ruchu — oszczędzamy internet w biurze.') + '</span>' +
          `<button type="button" class="glowny" data-wznow>${ik('odtworz', 18)} Wznów podgląd</button></div>`;
        return;
      }
      tresc.innerHTML = `<div class="gkk-siatka${S.uklad === 3 ? ' gkk-k3' : ''}">` + k.map(x => {
        const st = S.stan.get(x.id) || {};
        return `<button type="button" class="gkk-kafel" data-id="${esc(x.id)}" aria-label="${esc(x.nazwa)} — oglądaj na żywo">` +
          `<span class="gkk-ekran"><video muted playsinline preload="auto" aria-hidden="true"></video>` +
          `<span class="gkk-brak"${st.blad ? '' : ' hidden'}>${ik('kamera', 18)} <span data-brak>${esc(st.blad === 'dekodowanie' ? NIE_WYSWIETLI : 'Brak obrazu')}</span></span></span>` +
          `<span class="gkk-podpis"><b>${esc(x.nazwa)}</b><span data-czas>${esc(S.zaklady.length > 1 ? x.zaklad : '')}</span></span></button>`;
      }).join('') + '</div>';
      for (const el of tresc.querySelectorAll('.gkk-kafel')) {
        const st = S.stan.get(el.dataset.id);
        if (st && st.blob) pokazKlatke(el.querySelector('video'), st.blob).catch(() => {});
        if (obserwator) obserwator.observe(el); else S.widoczne.add(el.dataset.id);
      }
    }

    function podpisCzasu(id) {
      const el = tresc.querySelector(`.gkk-kafel[data-id="${id}"] [data-czas]`);
      const st = S.stan.get(id) || {}, k = S.kamery.find(x => x.id === id) || {};
      if (el) el.textContent = [S.zaklady.length > 1 ? k.zaklad : '', st.czas ? sprzed(Date.now() - st.czas) : ''].filter(Boolean).join(' · ');
    }

    async function pobierzKlatke(id) {
      const st = S.stan.get(id) || {};
      st.wtoku = true; S.stan.set(id, st); S.wtoku++;
      const kontrola = g.AbortController ? new g.AbortController() : null;
      const limit = setTimeout(() => kontrola && kontrola.abort(), 15000);
      try {
        const odp = await o.obraz(id, 'klatka', { signal: kontrola && kontrola.signal });
        const blob = await odp.blob();
        st.proba = Date.now();
        const kafel = tresc.querySelector(`.gkk-kafel[data-id="${id}"]`);
        // Najwyżej 5 s na „loadeddata” — kafel podmieniony przez rysuj() albo karta w tle nie mogą trzymać miejsca w kolejce na zawsze.
        // Klatka, której przeglądarka nie zdekoduje, to brak obrazu, nie świeży kadr „sprzed 1 s” (przegląd 15.12, A2).
        const wynik = kafel ? await Promise.race([pokazKlatke(kafel.querySelector('video'), blob).then(() => 'ok', e => e),
          new Promise(r => setTimeout(() => r('czas'), 5000))]) : 'ok';
        if (wynik && wynik.dekodowanie) throw wynik;
        st.blob = blob; st.czas = Date.now(); st.blad = false;
        if (kafel) kafel.querySelector('.gkk-brak').hidden = true;
      } catch (e) {
        st.blad = e && e.dekodowanie ? 'dekodowanie' : true; st.blob = null; st.czas = 0;
        st.proba = Date.now() + PONOW_PO_BLEDZIE_MS - odstepOdswiezania(telefon());
        const kafel = tresc.querySelector(`.gkk-kafel[data-id="${id}"]`);
        if (kafel) {
          kafel.querySelector('[data-brak]').textContent = st.blad === 'dekodowanie' ? NIE_WYSWIETLI : 'Brak obrazu';
          kafel.querySelector('.gkk-brak').hidden = false;
        }
        if (e && e.kod === 401) { S.wstrzymany = true; S.sesja = true; }
      } finally {
        clearTimeout(limit); st.wtoku = false; S.wtoku--; podpisCzasu(id);
      }
    }

    function tik() {
      S.zegar = setTimeout(tik, 500);
      if (!naWidoku() || S.wstrzymany || okno.open) return;
      if (Date.now() - S.ruch > BEZCZYNNOSC_MS) { S.wstrzymany = true; rysuj(); return; }
      const odstep = odstepOdswiezania(telefon());
      for (const k of lista()) {
        if (S.wtoku >= NARAZ) break;
        if (!S.widoczne.has(k.id)) continue;
        const st = S.stan.get(k.id) || {};
        if (st.wtoku || (st.proba && Date.now() - st.proba < odstep)) continue;
        pobierzKlatke(k.id);
      }
      for (const k of lista()) if (S.widoczne.has(k.id)) podpisCzasu(k.id);
    }

    async function wczytaj() {
      try {
        const d = await o.lista();
        S.kamery = d.kamery || []; S.zaklady = d.zaklady || []; S.blad = d.blad || ''; S.odmowa = false;
        if (S.zaklad && !S.zaklady.includes(S.zaklad)) S.zaklad = '';
      } catch (e) {
        S.blad = kom(e); S.kamery = [];
        // 403 = to konto nie ma kamer — ponowienie nic nie zmieni (jak w RCP: sam komunikat, bez przycisku).
        S.odmowa = !!e && [e.kod, e.status, e.kodHttp].includes(403);
      }
      S.wczytano = true; S.ostatnia = Date.now();
      rysuj();
    }

    // --- okno „na żywo”
    const okno = g.document.createElement('dialog');
    okno.className = 'gkk-okno';
    okno.setAttribute('aria-label', 'Kamera na żywo');
    okno.innerHTML = '<div class="gkk-okno-glowa"><h2></h2><span class="slaby" data-zaklad-okna></span></div>' +
      '<div class="gkk-okno-obraz"><video muted playsinline autoplay></video><span class="gkk-stan">Łączę…</span></div>' +
      '<div class="gkk-okno-stopka"><button type="button" data-zamknij>Zamknij</button><span class="gkk-odstep"></span>' +
      `<button type="button" class="gkk-ikona" data-krok="-1" aria-label="Poprzednia kamera" title="Poprzednia kamera">${ik('strzalka-lewo')}</button>` +
      `<button type="button" class="gkk-ikona" data-krok="1" aria-label="Następna kamera" title="Następna kamera">${ik('strzalka-prawo')}</button>` +
      '<button type="button" class="glowny" data-hd>Pełna jakość</button></div>';
    g.document.body.appendChild(okno);
    const video = okno.querySelector('video'), stanEl = okno.querySelector('.gkk-stan');
    const N = { id: null, hd: false, odtwarzacz: null, kontrola: null, zegarKlatek: null, pokolenie: 0 };
    const pokazStan = (kod, tekst) => { stanEl.textContent = tekst; stanEl.classList.toggle('na-zywo', kod === 'gra'); stanEl.hidden = false; };

    function zatrzymajNaZywo() {
      N.pokolenie++;
      if (N.odtwarzacz) { N.odtwarzacz.zatrzymaj(); N.odtwarzacz = null; }
      if (N.kontrola) { try { N.kontrola.abort(); } catch (e) { /* */ } N.kontrola = null; }
      clearTimeout(N.zegarKlatek);
      if (video.dataset.adres) { URL.revokeObjectURL(video.dataset.adres); video.dataset.adres = ''; }
    }

    async function klatkiWOknie(pok) {           // przeglądarka bez MediaSource: klatki co 2 s
      if (pok !== N.pokolenie || !okno.open) return;
      try {
        const odp = await o.obraz(N.id, 'klatka', {});
        if (pok !== N.pokolenie) return;
        await pokazKlatke(video, await odp.blob());
        pokazStan('klatki', 'Zdjęcia co 2 s — ta przeglądarka nie odtwarza wideo na żywo');
      } catch (e) { pokazStan('blad', e && e.dekodowanie ? e.message : kom(e)); }
      N.zegarKlatek = setTimeout(() => klatkiWOknie(pok), 2000);
    }

    async function startNaZywo() {
      zatrzymajNaZywo();
      const pok = N.pokolenie;
      const k = S.kamery.find(x => x.id === N.id);
      if (!k) return;
      okno.querySelector('h2').textContent = k.nazwa;
      okno.querySelector('[data-zaklad-okna]').textContent = k.zaklad || '';
      okno.querySelector('[data-hd]').textContent = N.hd ? 'Podgląd (mniej danych)' : 'Pełna jakość';
      pokazStan('laczy', 'Łączę…');
      const st = S.stan.get(k.id);
      if (st && st.blob) pokazKlatke(video, st.blob).catch(() => {});
      if (!obslugujeNaZywo('video/mp4; codecs="avc1.42E01E"')) { klatkiWOknie(pok); return; }
      N.kontrola = g.AbortController ? new g.AbortController() : null;
      try {
        const odp = await o.obraz(k.id, 'na-zywo', { hd: N.hd, signal: N.kontrola && N.kontrola.signal });
        if (pok !== N.pokolenie) { try { odp.body && odp.body.cancel(); } catch (e) { /* */ } return; }
        if (video.dataset.adres) { URL.revokeObjectURL(video.dataset.adres); video.dataset.adres = ''; }
        N.odtwarzacz = odtworz(video, odp, (kod, tekst) => {
          if (pok !== N.pokolenie) return;
          if (kod === 'koniec') pokazStan(kod, tekst + ' Kliknij „' + (N.hd ? 'Podgląd' : 'Pełna jakość') + '” albo zamknij okno.');
          else pokazStan(kod, tekst);
        });
      } catch (e) {
        if (pok !== N.pokolenie) return;
        if (e && e.bezMse) { klatkiWOknie(pok); return; }
        if (e && e.name === 'AbortError') return;
        pokazStan('blad', kom(e));
      }
    }

    function otworzOkno(id) {
      N.id = id; N.hd = false;
      if (!okno.open) { if (okno.showModal) okno.showModal(); else okno.setAttribute('open', ''); }
      startNaZywo();
    }
    function zamknijOkno() { zatrzymajNaZywo(); if (okno.open) okno.close(); }
    okno.addEventListener('close', zatrzymajNaZywo);
    okno.addEventListener('click', ev => {
      if (ev.target === okno) { zamknijOkno(); return; }                       // klik w zaciemnienie
      const b = ev.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-zamknij')) zamknijOkno();
      else if (b.hasAttribute('data-hd')) { N.hd = !N.hd; startNaZywo(); }
      else if (b.dataset.krok) { const s = sasiad(lista(), N.id, Number(b.dataset.krok)); if (s) { N.id = s.id; N.hd = false; startNaZywo(); } }
    });
    okno.addEventListener('keydown', ev => {
      if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
        const s = sasiad(lista(), N.id, ev.key === 'ArrowLeft' ? -1 : 1);
        if (s) { ev.preventDefault(); N.id = s.id; N.hd = false; startNaZywo(); }
      }
    });

    korzen.addEventListener('click', ev => {
      S.ruch = Date.now();
      const b = ev.target.closest('button');
      if (!b || !korzen.contains(b)) return;
      if (b.hasAttribute('data-zaklad')) { S.zaklad = b.dataset.zaklad; zapamietaj(); rysuj(); }
      else if (b.dataset.uklad) { S.uklad = Number(b.dataset.uklad) === 3 ? 3 : 2; zapamietaj(); rysuj(); }
      else if (b.hasAttribute('data-odswiez')) { S.wczytano = false; rysuj(); wczytaj(); }
      else if (b.hasAttribute('data-wznow')) { S.wstrzymany = false; S.sesja = false; S.ruch = Date.now(); for (const st of S.stan.values()) st.proba = 0; rysuj(); }
      else if (b.classList.contains('gkk-kafel')) otworzOkno(b.dataset.id);
    });
    // Nasłuchy na całym oknie zdejmuje zamknij() — przy zmianie osoby ekran powstaje od nowa i nie mogą się kumulować.
    const ruch = () => { S.ruch = Date.now(); };
    const ukryta = () => { if (g.document.hidden && okno.open) zamknijOkno(); };
    const RUCH = ['pointermove', 'keydown', 'scroll', 'touchstart', 'wheel'];
    for (const zd of RUCH) g.addEventListener(zd, ruch, { passive: true, capture: true });
    if (g.document) g.document.addEventListener('visibilitychange', ukryta);

    rysuj();
    wczytaj();
    tik();
    return {
      odswiez() { if (Date.now() - (S.ostatnia || 0) > 60000) { S.ostatnia = Date.now(); wczytaj(); } },
      zamknij() {
        zamknijOkno(); clearTimeout(S.zegar); okno.remove();
        for (const zd of RUCH) g.removeEventListener(zd, ruch, { capture: true });
        if (g.document) g.document.removeEventListener('visibilitychange', ukryta);
      }
    };
  }

  g.GKKamery = { ekran, odtworz, pokazKlatke, odstepOdswiezania, sprzed, doPokazania, sasiad, obslugujeNaZywo };
})(typeof window !== 'undefined' ? window : globalThis);
