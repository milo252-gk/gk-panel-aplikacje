/* GK Produkcja — „Więcej” na telefonie jako wysuwane menu boczne, jak w GK Strefa Płyt (decyzja właściciela 22.12.2026).

   Jeden wygląd w powłoce kierownictwa (powloka.js rysuje pozycje sama) i w wejściach bezpośrednich (Produkcja, Magazyn, UR, KJ — ten plik
   podpina się sam pod przycisk „Więcej” dolnego paska): z lewej, 250 px, na górze znak GK, osoba, rola i „GK Produkcja”, potem pełna lista
   ekranów (przewijana — dół listy blednie, gdy jest co przewinąć), w stopce Ustawienia, Instrukcja, Wyloguj i wersja. Pod spodem
   przyciemnienie (--zaslona). Zamyka: dotknięcie zasłony, przesunięcie palcem w lewo, × i Esc.

   Szuflada to <dialog> otwierany showModal(): przeglądarka sama robi warstwę nad wszystkim, blokuje stronę pod spodem i obsługuje Esc.
   Pozycje wywołują te same przyciski co dotąd (menu modułu, ekran „Więcej” modułu) — bez nowych adresów, kluczy pamięci i zapisów.
   Komputer (≥ 821 px) bez zmian: tam menu boczne stoi na stałe.

     HalaSzuflada.nowa({ id, etykieta, poZamknieciu })  → { el, lista, stopka, naglowek(dane), otworz(), zamknij(), otwarta() }
     HalaSzuflada.pozycja({ ikona | svg, podpis, plakietka, wybrana, klik, href, nowaKarta })  → <button>/<a> w wyglądzie szuflady */
(function (global) {
  'use strict';
  const doc = global.document;
  if (!doc) return;

  const TELEFON = '(max-width: 820px)';
  const telefon = () => typeof global.matchMedia === 'function' && global.matchMedia(TELEFON).matches;
  // Pozycje ekranu „Więcej” modułów (ten sam selektor co w powloka.js → wpisyWiecejModulu).
  const WPISY_WIECEJ = '.menu > a, .menu > button, .menu-wiecej > a, .menu-wiecej > button, #wiecej-lista > button, [data-pozycja-stopki]';
  const PRZYCISK_WIECEJ = '.hala-uklad > .hala-menu > [data-ekran="wiecej"], .hala-uklad > .hala-menu > [data-widok="wiecej"]';
  const NA_DOL = ['Ustawienia', 'Instrukcja'];          // w stopce, nad „Wyloguj” (jak w Strefie)

  function ikonaHtml(nazwa, rozmiar) {
    return global.GKIkony && nazwa ? global.GKIkony.html(nazwa, rozmiar || 20) : '';
  }

  function pozycja(o) {
    const el = doc.createElement(o.href ? 'a' : 'button');
    if (o.href) { el.href = o.href; if (o.nowaKarta) { el.target = '_blank'; el.rel = 'noopener'; } } else el.type = 'button';
    el.className = 'hala-szuflada-pozycja';
    const ik = doc.createElement('span');
    ik.className = 'ikona'; ik.setAttribute('aria-hidden', 'true');
    ik.innerHTML = o.svg || ikonaHtml(o.ikona || 'wiecej', 20);       // nasz rysunek z gk-ikony.js (ta sama strona), nie dane
    el.appendChild(ik);
    const s = doc.createElement('span'); s.className = 'hala-szuflada-napis'; s.textContent = o.podpis || ''; el.appendChild(s);
    if (o.plakietka) { const p = doc.createElement('span'); p.className = 'plakietka'; p.textContent = o.plakietka; el.appendChild(p); }
    if (o.wybrana) el.setAttribute('aria-current', 'page');
    if (typeof o.klik === 'function') el.addEventListener('click', ev => o.klik(ev));
    return el;
  }

  function nowa(o) {
    const opcje = Object.assign({ id: '', etykieta: 'Więcej', poZamknieciu: null }, o || {});
    const d = doc.createElement('dialog');
    d.className = 'hala-szuflada';
    if (opcje.id) d.id = opcje.id;
    d.setAttribute('aria-label', opcje.etykieta);
    d.hidden = true;
    d.innerHTML = '<div class="hala-szuflada-naglowek"><img src="../wspolne/logo-gkf.png" alt="GK Factory" class="hala-szuflada-logo">'
      + '<div class="hala-szuflada-nazwa" data-nazwa></div><div class="hala-szuflada-rola" data-rola></div><div class="hala-szuflada-kto" data-program>GK Produkcja</div>'
      + '<button type="button" class="hala-szuflada-zamknij" aria-label="Zamknij menu">' + ikonaHtml('zamknij', 20) + '</button></div>'
      + '<div class="hala-szuflada-lista" data-lista><nav aria-label="Ekrany"></nav></div>'
      + '<div class="hala-szuflada-stopka" data-stopka></div>';
    doc.body.appendChild(d);
    const lista = d.querySelector('[data-lista]');
    const api = { el: d, lista: lista.querySelector('nav'), stopka: d.querySelector('[data-stopka]') };

    // Lista dłuższa niż ekran: dół blednie (maska), dopóki jest co przewinąć — na iPhonie pasek przewijania jest niewidoczny.
    const przewin = () => lista.classList.toggle('da-sie-przewinac', lista.scrollHeight - lista.clientHeight - lista.scrollTop > 4);
    lista.addEventListener('scroll', przewin, { passive: true });
    api.przelicz = () => { przewin(); setTimeout(przewin, 250); };   // po animacji wjazdu i wczytaniu ikon

    let zegar = null;
    api.otwarta = () => d.open;
    api.otworz = () => {
      if (d.open) return;
      clearTimeout(zegar);
      d.hidden = false;
      try { d.showModal(); } catch (e) { d.setAttribute('open', ''); }
      d.classList.remove('zamyka');
      lista.scrollTop = 0;
      api.przelicz();
    };
    api.zamknij = () => {
      if (!d.open) return;
      d.classList.add('zamyka');           // wyjazd w lewo (hala.css), potem close()
      clearTimeout(zegar);
      zegar = setTimeout(() => { if (d.open) d.close(); }, 200);
    };
    d.addEventListener('close', () => {
      clearTimeout(zegar);
      d.classList.remove('zamyka');
      d.hidden = true;
      if (typeof opcje.poZamknieciu === 'function') opcje.poZamknieciu();
    });
    d.querySelector('.hala-szuflada-zamknij').addEventListener('click', api.zamknij);
    // Dotknięcie przyciemnienia: klik w sam <dialog> poza jego prostokątem (::backdrop należy do dialogu).
    d.addEventListener('click', ev => {
      if (ev.target !== d) return;
      const r = d.getBoundingClientRect();
      if (ev.clientX > r.right || ev.clientX < r.left || ev.clientY < r.top || ev.clientY > r.bottom) api.zamknij();
    });
    // Przesunięcie palcem w lewo zamyka (jak zsunięcie menu w Strefie i w systemach telefonów).
    let start = null;
    d.addEventListener('touchstart', ev => { const t = ev.touches && ev.touches[0]; start = t ? { x: t.clientX, y: t.clientY } : null; }, { passive: true });
    d.addEventListener('touchend', ev => {
      const t = ev.changedTouches && ev.changedTouches[0];
      if (!start || !t) return;
      const dx = t.clientX - start.x, dy = t.clientY - start.y;
      start = null;
      if (dx < -60 && Math.abs(dx) > 1.5 * Math.abs(dy)) api.zamknij();
    }, { passive: true });
    // Komputer: menu stoi na stałe — szuflada otwarta przy obrocie / poszerzeniu okna się zamyka.
    try { global.matchMedia(TELEFON).addEventListener('change', e => { if (!e.matches && d.open) d.close(); }); } catch (e) { /* stara przeglądarka */ }

    api.naglowek = dane => {
      const x = dane || {};
      d.querySelector('[data-nazwa]').textContent = x.nazwa || '';
      d.querySelector('[data-rola]').textContent = x.rola || '';
      d.querySelector('[data-program]').textContent = x.program || 'GK Produkcja';
    };
    return api;
  }

  /* Ustawienia i Instrukcja z listy → do stopki (kolejność NA_DOL), pod nimi Wyloguj i wersja. Pozycje stopki bez powtórek. */
  function wypelnij(api, pozycje, stopka, wersja) {
    api.lista.textContent = '';
    api.stopka.textContent = '';
    const dol = [];
    for (const p of pozycje) {
      const napis = (p.querySelector('.hala-szuflada-napis') || p).textContent.trim();
      if (NA_DOL.includes(napis)) { if (!dol.some(x => x.napis === napis)) dol.push({ napis, p }); continue; }
      api.lista.appendChild(p);
    }
    dol.sort((a, b) => NA_DOL.indexOf(a.napis) - NA_DOL.indexOf(b.napis));
    for (const { p } of dol) api.stopka.appendChild(p);
    for (const p of stopka || []) {
      const napis = (p.querySelector('.hala-szuflada-napis') || p).textContent.trim();
      if (!dol.some(x => x.napis === napis)) api.stopka.appendChild(p);
    }
    if (wersja && wersja.tekst) {
      const w = doc.createElement('p');
      w.className = 'hala-menu-wersja hala-szuflada-wersja';
      w.textContent = wersja.tekst;
      if (wersja.title) w.title = wersja.title;
      api.stopka.appendChild(w);
    }
    api.przelicz();
  }

  // ---------------------------------------------------------------- wejście bezpośrednie (moduł bez powłoki)

  function napis(el) {
    const k = el.cloneNode(true);
    k.querySelectorAll('.ikona, .ik, svg, .plakietka, .tylko-telefon').forEach(x => x.remove());
    return k.textContent.replace(/\s+/g, ' ').trim();
  }
  function svgZ(el) {
    const s = el.querySelector('.ikona svg, .ik svg, svg');
    return s ? s.outerHTML : '';
  }
  function plakietkaZ(el) {
    const p = el.querySelector('.plakietka');
    return p && !p.hidden && p.textContent.trim() ? p.textContent.trim() : '';
  }
  // Czy pozycję menu widać tej osobie: na telefonie `.w-wiecej` jest schowane zawsze — sprawdzamy resztę reguł (rola, hidden) bez niej.
  function widocznaPozycja(el) {
    if (el.hidden || el.classList.contains('tylko-komputer')) return false;
    const w = el.classList.contains('w-wiecej');
    if (w) el.classList.remove('w-wiecej');
    const widac = global.getComputedStyle(el).display !== 'none';
    if (w) el.classList.add('w-wiecej');
    return widac;
  }
  function ekranWiecej() {
    const def = ['UR', 'KJ', 'Lider'].map(n => global[n] && global[n].ekrany && global[n].ekrany.wiecej).find(x => x && typeof x.rysuj === 'function');
    if (def) { const div = doc.createElement('div'); def.rysuj(div); return div; }
    return doc.getElementById('wiecej');           // Zakład: ekran Więcej stoi w index.html
  }

  let szuflada = null, obejscie = false;

  function otworzWModule(nav, przycisk) {
    if (!szuflada) szuflada = nowa({ id: 'szuflada-wiecej' });
    const s = szuflada;
    s.naglowek({
      nazwa: (nav.querySelector('.hala-menu-nazwa') || {}).textContent,
      rola: (nav.querySelector('.hala-menu-rola') || {}).textContent,
      program: (nav.querySelector('.hala-menu-kto') || {}).textContent,
    });
    const wybierz = el => () => { s.zamknij(); el.click(); };
    const pasek = [], reszta = [], juz = new Set();
    for (const el of nav.children) {
      if (!el.matches('a, button') || el === przycisk || !widocznaPozycja(el)) continue;
      const podpis = napis(el);
      if (!podpis || juz.has(podpis)) continue;
      juz.add(podpis);
      const p = pozycja({ svg: svgZ(el), podpis, plakietka: plakietkaZ(el), klik: wybierz(el),
        wybrana: el.getAttribute('aria-current') === 'page' || el.getAttribute('aria-selected') === 'true' });
      (el.classList.contains('w-wiecej') ? reszta : pasek).push(p);
    }
    // Pozycje ekranu „Więcej” modułu (Kody QR aplikacji, Moje zgłoszenia, Liczniki, Ustawienia, Instrukcja…), których nie ma w menu.
    const kody = [];
    try {
      const ekran = ekranWiecej();
      for (const el of ekran ? ekran.querySelectorAll(WPISY_WIECEJ) : []) {
        if (el.hidden || el.classList.contains('tylko-komputer')) continue;
        const podpis = napis(el);
        if (!podpis || juz.has(podpis)) continue;
        juz.add(podpis);
        const href = el.tagName === 'A' ? el.getAttribute('href') || '' : '';
        let klik;
        if (el.tagName === 'A' && el.target === '_blank') {
          const adres = new global.URL(href, global.location.href).href;
          klik = () => { s.zamknij(); global.open(adres, '_blank', 'noopener'); };
        } else if (href.charAt(0) === '#' && href.length > 1) {
          klik = () => { s.zamknij(); global.location.hash = href; };
        } else {
          // Przycisk z ekranu „Więcej” (Raport zmiany, Kody QR aplikacji…): pokazujemy ten ekran i klikamy tę samą pozycję w nim.
          klik = () => {
            s.zamknij();
            obejscie = true;
            try { przycisk.click(); } finally { obejscie = false; }
            let proby = 0;
            const szukaj = () => {
              const cel = Array.from(doc.querySelectorAll(WPISY_WIECEJ)).find(x => x.offsetParent !== null && !x.closest('.hala-szuflada') && napis(x) === podpis);
              if (cel) { cel.click(); return; }
              if (++proby < 30) setTimeout(szukaj, 50);
            };
            setTimeout(szukaj, 0);
          };
        }
        const p = pozycja({ svg: svgZ(el), podpis, plakietka: plakietkaZ(el), klik });
        (podpis === 'Kody QR aplikacji' ? kody : reszta).push(p);
      }
    } catch (e) { /* bez ekranu „Więcej” — sama lista menu */ }
    // Stopka menu modułu (komputer): Instrukcja, Wyloguj, wersja — te same elementy, wywołane klikiem.
    const st = nav.querySelector('.hala-menu-stopka');
    const stopka = [];
    const instr = st && st.querySelector('a.hala-menu-instrukcja');
    if (instr) stopka.push(pozycja({ ikona: 'notatka', podpis: 'Instrukcja', klik: () => { s.zamknij(); global.open(instr.href, '_blank', 'noopener'); } }));
    const wyl = st && st.querySelector('#menu-wyloguj');
    if (wyl) stopka.push(pozycja({ ikona: 'wyloguj', podpis: 'Wyloguj', klik: wybierz(wyl) }));
    const w = st && st.querySelector('.hala-menu-wersja');
    wypelnij(s, pasek.concat(kody, reszta), stopka, w ? { tekst: w.textContent.trim(), title: w.title } : null);
    s.otworz();
  }

  function podepnijModul() {
    if (doc.body && doc.body.classList.contains('gk-powloka')) return;          // powłoka rysuje swoją szufladę (powloka.js)
    doc.addEventListener('click', ev => {
      const b = ev.target && ev.target.closest ? ev.target.closest(PRZYCISK_WIECEJ) : null;
      // W ramce powłoki z menu (gk-powloka-menu) dolny pasek modułu jest schowany — „Więcej” klika tam powłoka (ekran Więcej modułu).
      if (!b || obejscie || !telefon() || doc.documentElement.classList.contains('gk-powloka-menu')) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      otworzWModule(b.closest('.hala-menu'), b);
    }, true);
  }

  global.HalaSzuflada = { nowa, pozycja, wypelnij, napis, TELEFON, WPISY_WIECEJ, PRZYCISK_WIECEJ, NA_DOL };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.HalaSzuflada;
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', podepnijModul); else podepnijModul();
})(typeof window !== 'undefined' ? window : globalThis);
