/* „Zaproś kierowcę” — jak wsadzić GK Trasy do telefonu kierowcy (D33).

   Ekran biura, pokazywany kierowcy stojącemu obok. Cała robota polega na tym,
   żeby nikt nie przepisywał adresu: kierowca skanuje kod aparatem, dodaje
   stronę do ekranu głównego i ma aplikację. Wzór: „Dla kierowców” w GK Flota.

   Adres jest zawsze NAJLEPSZY dostępny: stały adres na GitHub Pages, potem
   adres tunelu, a na końcu adres w firmowym wifi. Ekran mówi też wprost, czy
   ten kod będzie działał jutro — adres szybkiego tunelu zmienia się po każdym
   uruchomieniu programu, więc wydrukowany kod przestaje prowadzić donikąd.  */

EKRANY.zaproszenie = {
  tytul: 'Zaproś kierowcę',
  tylkoBiuro: true,

  async rysuj(pole) {
    const z = await API.get('/api/zaproszenie');
    const naGithubie = z.skad === 'github';
    const tunelowy = z.skad === 'tunel';
    // Na Pages stały jest adres SAMEJ aplikacji — dane nadal stoją w biurze.
    // Bez tunelu kierowca spod domu zobaczy tylko ekran logowania, dlatego to
    // dwa osobne zdania, a nie jedno.
    const daneWSwiat = !!z.adres_danych;
    const admin = jestAdministratorem();

    // Decyzja 8.12 (D5): każda wstęga to JEDNO zdanie stanu, a „co zrobić” jest pod rozwijanym „Co zrobić?”.
    // Czytelność 2 (pkt 11): pod „Co zrobić?” jedno zdanie (te same zdania co GK Flota), ścieżka nazywa się jak w Panelu
    // („Dostęp z telefonów → Tunel / Stały adres (GitHub Pages)”), a administrator ma przycisk prosto do tej części Ustawień.
    const otworz = sekcja => admin
      ? ` <button type="button" class="maly" data-zp-sekcja="${sekcja}">Otwórz ustawienie</button>` : '';
    const TUNEL = 'Administracja → Ustawienia → Zaawansowane → Dostęp z telefonów → Tunel';
    const PAGES = 'Administracja → Ustawienia → Zaawansowane → Dostęp z telefonów → Stały adres (GitHub Pages)';
    pole.innerHTML = `
      ${z.skad === 'siec' ? `<div class="wstega uwaga wstega-zaproszenia">
        <b>Ten adres działa tylko w firmowym wifi.</b>
        <details class="co-zrobic"><summary>Co zrobić?</summary>${admin
          ? `Żeby aplikacja otwierała się z każdej sieci, włącz tunel: <b>${TUNEL}</b>.`
          : 'Żeby aplikacja otwierała się z każdej sieci, tunel musi włączyć Szef Sprzedaży (albo Menedżer).'}${otworz('u-tunel')}</details></div>` : ''}

      ${naGithubie && daneWSwiat ? `<div class="wstega ok wstega-zaproszenia">
        <b>Ten adres jest stały i działa w każdej sieci.</b>
        <details class="co-zrobic"><summary>Co zrobić?</summary>Kod możesz wydrukować i powiesić w szatni.</details></div>` : ''}

      ${naGithubie && !daneWSwiat ? `<div class="wstega uwaga wstega-zaproszenia">
        <b>Aplikacja otworzy się wszędzie, ale program w biurze nie ma teraz adresu w internecie.</b>
        <details class="co-zrobic"><summary>Co zrobić?</summary>Uruchom program ponownie albo sprawdź
        <b>${TUNEL}</b>.${otworz('u-tunel')}</details></div>` : ''}

      ${naGithubie && daneWSwiat && z.pages && !z.pages.adres_aktualny ? `<div class="wstega uwaga wstega-zaproszenia">
        <b>Panel Zarządczy GK jeszcze nie wpisał nowego adresu tunelu na stały adres.</b>
        <details class="co-zrobic"><summary>Co zrobić?</summary>Zwykle trwa to chwilę po starcie; jeśli nie minie, sprawdź
        <b>${PAGES}</b>.${otworz('u-pages')}</details></div>` : ''}

      ${naGithubie && z.pages && z.pages.starsza && admin ? `<div class="wstega uwaga wstega-zaproszenia">
        <b>Na stałym adresie jest jeszcze starsza wersja aplikacji niż program w biurze.</b>
        <details class="co-zrobic"><summary>Co zrobić?</summary>Panel Zarządczy GK wysyła nową sam; jeśli to nie minie, sprawdź
        <b>${PAGES}</b>.${otworz('u-pages')}</details></div>` : ''}

      ${tunelowy && !z.adres_trwaly ? `<div class="wstega uwaga wstega-zaproszenia">
        <b>Ten adres zmieni się po ponownym uruchomieniu programu albo gdy strażnik tunelu sam uruchomi nowy tunel.</b>
        <details class="co-zrobic"><summary>Co zrobić?</summary>Nie drukuj tego kodu — stały adres wysyła sam Panel Zarządczy
        GK, a telefony z aplikacją z GitHub Pages znajdą nowy adres tunelu same${admin ? `; stan: <b>${PAGES}</b>.`
          : '; jeśli to nie minie, powiedz Szefowi Sprzedaży.'}${otworz('u-pages')}</details></div>` : ''}

      ${tunelowy && z.adres_trwaly ? `<div class="wstega ok wstega-zaproszenia">
        <b>Adres jest stały (tunel stały).</b>
        <details class="co-zrobic"><summary>Co zrobić?</summary>Kod możesz wydrukować i powiesić w szatni.</details></div>` : ''}

      <div class="karta">
        <div class="karta-gora"><h3>Zeskanuj telefonem</h3>
          <button class="maly" id="zp-drukuj">Drukuj</button></div>
        <div class="zaproszenie">
          <div class="zaproszenie-kod">${z.qr}</div>
          <div class="zaproszenie-obok">
            <p class="slaby male" style="margin:0 0 6px">Adres aplikacji:</p>
            <p class="zaproszenie-adres" id="zp-adres">${escHtml(z.adres)}</p>
            <div class="przyciski"><button id="zp-kopiuj">Skopiuj adres</button></div>
            <p class="slaby male">Aparat telefonu sam rozpozna kod — wyceluj i dotknij powiadomienia.</p>
          </div>
        </div>
      </div>

      <div class="karta">
        <h3>Powiedz kierowcy, żeby zrobił to raz</h3>
        <p class="slaby male">Bez tego kroku aplikacja otwiera się jako zwykła strona.
          Po nim ma własną ikonę, pełny ekran i — pod adresem <code>https://</code> —
          otwiera się także bez zasięgu.</p>
        <div class="dwie-kolumny">
          <div>
            <h4>iPhone (Safari)</h4>
            <ol class="kroki">
              <li>Zeskanuj kod i otwórz stronę.</li>
              <li>Dotknij <b>Udostępnij</b> (kwadrat ze strzałką, na dole ekranu).</li>
              <li>Wybierz <b>Dodaj do ekranu początkowego</b> i dotknij <b>Dodaj</b>.</li>
            </ol>
          </div>
          <div>
            <h4>Android (Chrome)</h4>
            <ol class="kroki">
              <li>Zeskanuj kod i otwórz stronę.</li>
              <li>Dotknij <b>trzech kropek</b> w prawym górnym rogu.</li>
              <li>Wybierz <b>Zainstaluj aplikację</b> albo <b>Dodaj do ekranu głównego</b>.</li>
            </ol>
          </div>
        </div>
        <div class="wstega info" style="margin-top:12px">Kierowca loguje się imieniem
          i nazwiskiem (albo loginem) i swoim hasłem — tym samym, co w innych
          aplikacjach GK.</div>
        ${naGithubie ? `<div class="wstega info"><b>Ten krok robi się raz na zawsze.</b>
          Ikona na telefonie prowadzi pod stały adres, więc kierowca nie skanuje kodu
          drugi raz — ani po zmianie adresu tunelu, ani po restarcie komputera w biurze.
          Zapisy czekające na zasięg zostają tam, gdzie były.</div>` : ''}
      </div>`;

    pole.querySelector('#zp-kopiuj').onclick = () => skopiujAdres(z.adres);
    pole.querySelector('#zp-drukuj').onclick = () => window.print();
    // „Otwórz ustawienie” (tylko administrator): prosto do części „Tunel” albo „Stały adres” — otworzSekcjeUstawien
    // rozwija „Zaawansowane” i „Dostęp z telefonów”.
    pole.querySelectorAll('[data-zp-sekcja]').forEach(b => {
      b.onclick = () => pokazEkran('ustawienia', { sekcja: b.dataset.zpSekcja });
    });
  },
};

/* Kopiowanie dwiema drogami: schowek przeglądarki działa tylko pod https://
   albo na localhost, a biuro bywa pod http://192.168…                     */
async function skopiujAdres(adres) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(adres);
      komunikat('Adres skopiowany', 'ok');
      return;
    }
  } catch (e) { /* lecimy dalej, jest druga droga */ }
  try {
    const pomocnicze = document.createElement('textarea');
    pomocnicze.value = adres;
    pomocnicze.setAttribute('readonly', '');
    pomocnicze.style.position = 'fixed';
    pomocnicze.style.opacity = '0';
    document.body.appendChild(pomocnicze);
    pomocnicze.select();
    const udalo = document.execCommand('copy');
    document.body.removeChild(pomocnicze);
    komunikat(udalo ? 'Adres skopiowany' : 'Zaznacz adres i skopiuj ręcznie', udalo ? 'ok' : 'blad');
  } catch (e) {
    komunikat('Zaznacz adres i skopiuj ręcznie', 'blad');
  }
}
