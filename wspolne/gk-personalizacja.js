/* GKPersonalizacja — wygląd konta (tryb: Jak w systemie / Jasny / Ciemny / Wysoki kontrast, wielkość tekstu) w GK Trasy i GK Flota:
   kopia w urządzeniu, zapis na koncie, wspólny telefon. Od 12.12.2026 motyw jest jeden (GK Factory): kod dawnego motywu firmowego
   w kopii albo na koncie czyta się jak GK Factory, a wybór jest w Ustawieniach → Moje konto → „Wygląd” (bez przycisku w nagłówku). Plik żyje w hubie (wspolne/klient/gk-personalizacja.js); GK Trasy i GK Flota mają kopie 1:1 w web/
   (pilnuje .github/spojnosc.py). Poprawiaj tutaj, potem skopiuj do obu programów i przestempluj je.

   Listy i barwy: gk-motywy.js (window.GKMotywy). Aplikacja tworzy obiekt raz, przy starcie:
     const Personalizacja = window.GKPersonalizacja.utworz({ pamiec, api, osoba, motyw, komunikat, slowoUrzadzenia });
   pamiec { czytaj(k), zapisz(k, v), usun(k) } — przedrostek (np. „gk-flota.”) dokłada aplikacja, klucz 'personalizacja';
   api { get(adres), post(adres, dane) } — GET/POST /api/personalizacja programu ({ personalizacja, zapisana, zmieniono });
   osoba() → id zalogowanej osoby albo null; motyw — obiekt Motyw aplikacji (odczytaj, systemCiemny, zastosuj — tryb urządzenia
   „gk.motyw”, tylko do odczytu); komunikat(tekst, rodzaj); slowoUrzadzenia('miejscownik').

   Kopia w urządzeniu: { uz, motyw, tryb, tekst, doWyslania }. Wybór osoby nie pisze „gk.motyw”: telefon bywa wspólny, a ekran
   logowania rysuje się, zanim wiadomo, kto wchodzi — wygląd urządzenia (GK Factory, „gk.motyw”, zwykły tekst) obowiązuje bez
   zalogowania i u innej osoby niż ta z kopii. Hala (Panel GK, Produkcja, UR, KJ) ma własny zapis (motyw.js, konto.js —
   /api/v1/konto/wyglad, klucze hala.<app>.wyglad) z tymi samymi regułami. */
(function (global) {
  'use strict';

  // Bez gk-motywy.js (nie powinno się zdarzyć — jest w paczce i w sw.js): sam dzisiejszy wygląd.
  const ZAPAS = {
    MOTYWY: [{ kod: 'gk', nazwa: 'GK Factory', pasek: { jasny: '#4E4E4E', ciemny: '#191817', kontrast: '#000000' } }],
    TRYBY: [['system', 'Jak w systemie'], ['jasny', 'Jasny'], ['ciemny', 'Ciemny']],
    TEKSTY: [['zwykly', 'Zwykły']],
    DOMYSLNY: 'gk',
    motyw(kod) { return this.MOTYWY.find(m => m.kod === kod) || null; },
    rozwiaz(tryb, systemCiemny) { return { baza: tryb === 'ciemny' || (tryb !== 'jasny' && systemCiemny) ? 'ciemny' : 'jasny', kontrast: false }; },
    pasek(kod, ciemny) { const m = this.motyw(kod) || this.MOTYWY[0]; return ciemny ? m.pasek.ciemny : m.pasek.jasny; },
  };

  function utworz(o) {
    const MOTYWY_GK = global.GKMotywy || ZAPAS;
    const zapisz = (P, p) => o.pamiec.zapisz(P.KLUCZ, JSON.stringify(p));
    return {
      KLUCZ: 'personalizacja',
      MOTYWY_GK,
      /* Kopia z urządzenia. Zepsuty zapis = brak. */
      czytaj() {
        try {
          const p = JSON.parse(o.pamiec.czytaj(this.KLUCZ) || 'null');
          return p && typeof p === 'object' && !Array.isArray(p) ? p : null;
        } catch (e) { return null; }
      },
      /* Tryb urządzenia („gk.motyw”: auto → system) — gdy osoba nic nie wybrała. */
      trybUrzadzenia() {
        const w = o.motyw.odczytaj();
        return w === 'jasny' || w === 'ciemny' ? w : 'system';
      },
      /* Kopia z urządzenia, ale tylko zalogowanej osoby (przed zalogowaniem — kopia jak jest, liczy się zKonta). */
      kopiaOsoby() {
        const p = this.czytaj();
        if (!p) return null;
        const kto = o.osoba();
        return kto != null && p.uz !== kto ? null : p;
      },
      /* Bieżące wartości: nieznany motyw → domyślny (GK Factory); kopia innej osoby (wspólny telefon) się nie liczy. */
      obecne() {
        const p = this.kopiaOsoby() || {};
        const jest = (lista, k) => lista.some(x => x[0] === k);
        return {
          motyw: MOTYWY_GK.motyw(p.motyw) ? p.motyw : MOTYWY_GK.DOMYSLNY,
          tryb: jest(MOTYWY_GK.TRYBY, p.tryb) ? p.tryb : this.trybUrzadzenia(),
          tekst: jest(MOTYWY_GK.TEKSTY, p.tekst) ? p.tekst : 'zwykly',
        };
      },
      /* Czy pokazywać zapisany wygląd osoby. Na starcie tak (pierwszy obraz zalogowanej osoby bez mignięcia); ekran logowania
         i wylogowanie wyłączają (bezKonta), wejście osoby włącza (pobierz). */
      zKonta: true,
      bezKonta() { if (this.zKonta) { this.zKonta = false; this.zastosuj(); } },
      /* Ustalone personalizacją: { motyw, baza, kontrast, pasek, tekst } albo null (wygląd urządzenia). baza = 'jasny' | 'ciemny'
         (to trafia do data-motyw przez Motyw.zastosuj aplikacji); wysoki kontrast stoi na jasnej bazie (gk-motywy.js → rozwiaz). */
      wymuszony() {
        try {
          if (!this.zKonta || !this.kopiaOsoby()) return null;
          const w = this.obecne();
          const r = MOTYWY_GK.rozwiaz(w.tryb, o.motyw.systemCiemny());
          return { motyw: w.motyw, baza: r.baza, kontrast: r.kontrast, tekst: w.tekst,
                   pasek: MOTYWY_GK.pasek(w.motyw, r.baza === 'ciemny', r.kontrast) };
        } catch (e) { return null; }   // przed startem aplikacji — wygląd urządzenia
      },
      zastosuj() {
        const korzen = document.documentElement;
        const w = this.wymuszony();
        if (w && w.kontrast) korzen.setAttribute('data-gk-kontrast', 'tak'); else korzen.removeAttribute('data-gk-kontrast');
        korzen.removeAttribute('data-gk-motyw');   // atrybut motywów firmowych sprzed 12.12 (mógł zostać po starszej kopii skryptu)
        if (w && w.tekst !== 'zwykly') korzen.setAttribute('data-tekst', w.tekst); else korzen.removeAttribute('data-tekst');
        return o.motyw.zastosuj();
      },
      /* Zmiana z okna „Personalizacja”: od razu w urządzeniu (obraz się zmienia), potem na koncie; bez połączenia — czeka. Z obecne(),
         nie z surowej kopii: kopia innej osoby nie może dołożyć swojego wyglądu do tej zmiany. */
      ustaw(zmiana, bezZapisuNaKoncie) {
        const kto = o.osoba();
        const p = Object.assign({}, this.obecne(), zmiana || {});
        if (kto != null) p.uz = kto;
        if (!bezZapisuNaKoncie && kto != null) p.doWyslania = true;
        zapisz(this, p);
        this.zastosuj();
        if (!bezZapisuNaKoncie && kto != null) this.wyslij();
      },
      /* Na konto idzie komplet, jeden zapis naraz: szybkie kliknięcia nie dojdą do serwera w odwrotnej kolejności. Kliknięcia
         w trakcie zapisu wysyła jeden następny zapis ze stanem z chwili wysłania. */
      wyslij() {
        if (this._wToku) { this._jeszcze = true; return this._wToku; }
        this._wToku = (async () => {
          let ok;
          try {
            do { this._jeszcze = false; ok = await this._wyslijTeraz(); } while (ok && this._jeszcze);
          } finally { this._wToku = null; }
          return ok;
        })();
        return this._wToku;
      },
      async _wyslijTeraz() {
        const kto = o.osoba();
        const kopia = this.czytaj();
        if (kto == null || !kopia || kopia.uz !== kto) return false;      // nikt / inna osoba — nie wysyłamy cudzego wyglądu
        const w = this.obecne();
        try {
          await o.api.post('/api/personalizacja', { motyw: w.motyw, tryb: w.tryb, tekst: w.tekst });
        } catch (e) {
          // Dymek raz na brak połączenia; zapis ponawia się przy „online”, po powrocie do karty (odswiez) i przy wejściu (pobierz).
          if (!this._czekaNaSiec) {
            this._czekaNaSiec = true;
            o.komunikat(`Wygląd zapisany w ${o.slowoUrzadzenia('miejscownik')} — na koncie zapisze się, gdy wróci połączenie`, '');
            global.addEventListener('online', () => {
              this._czekaNaSiec = false;
              const p = this.czytaj();
              if (o.osoba() != null && p && p.uz === o.osoba() && p.doWyslania) this.wyslij();
            }, { once: true });
          }
          return false;
        }
        // „Do wysłania” znika tylko, gdy konto ma to, co urządzenie — późniejsza zmiana czeka na swój zapis.
        const p = this.czytaj() || {};
        const t = this.obecne();
        if (p.uz === kto && t.motyw === w.motyw && t.tryb === w.tryb && t.tekst === w.tekst) {
          delete p.doWyslania;
          zapisz(this, p);
        }
        return true;
      },
      /* Po zalogowaniu: wygląd z konta. Zmiana zrobiona bez połączenia (doWyslania tej samej osoby) wygrywa i idzie na konto.
         Bez połączenia — kopia z urządzenia, ale tylko tej osoby; konto bez zapisu — wygląd urządzenia, nie wybór poprzedniej osoby. */
      async pobierz() {
        const kto = o.osoba();
        if (kto == null) { this.bezKonta(); return; }
        const p = this.czytaj();
        const moja = p && p.uz === kto;
        this.zKonta = true;
        this._odczyt = Date.now();
        if (moja && p.doWyslania) { this.zastosuj(); await this.wyslij(); return; }
        this.zastosuj();
        try {
          const w = await o.api.get('/api/personalizacja');
          // Spóźniona odpowiedź: w międzyczasie wylogowanie albo inna osoba — nic nie zapisujemy i nie rysujemy.
          if (o.osoba() !== kto) return;
          // Osoba zmieniła wygląd, zanim przyszła odpowiedź — jej wybór jest nowszy niż konto (idzie tam przez wyslij()).
          const teraz = this.czytaj();
          if (teraz && teraz.uz === kto && teraz.doWyslania) { this.zastosuj(); return; }
          const z = (w && w.personalizacja) || {};
          if (w && w.zapisana) zapisz(this, Object.assign({ uz: kto }, z));
          else if (!moja) o.pamiec.usun(this.KLUCZ);
        } catch (e) {
          if (o.osoba() !== kto) return;
          if (!moja) o.pamiec.usun(this.KLUCZ);
        }
        this.zastosuj();
      },
      /* Wybór z innej aplikacji GK (jeden wygląd konta przez hub) przychodzi po powrocie do karty, najwyżej raz na 30 s.
         Rysujemy tylko, gdy coś się zmieniło (bez mignięcia). */
      ODSWIEZ_CO_MS: 30000,
      async odswiez() {
        const kto = o.osoba();
        if (kto == null || !this.zKonta || Date.now() - (this._odczyt || 0) < this.ODSWIEZ_CO_MS) return;
        this._odczyt = Date.now();
        const p = this.czytaj();
        if (p && p.uz === kto && p.doWyslania) { await this.wyslij(); return; }
        let w;
        try { w = await o.api.get('/api/personalizacja'); } catch (e) { return; }
        if (o.osoba() !== kto || !w || !w.zapisana) return;
        const teraz = this.czytaj();
        if (teraz && teraz.uz === kto && teraz.doWyslania) return;          // osoba zmieniła wygląd w międzyczasie
        const z = w.personalizacja || {};
        const stare = teraz && teraz.uz === kto ? [teraz.motyw, teraz.tryb, teraz.tekst] : null;
        if (JSON.stringify(stare) === JSON.stringify([z.motyw, z.tryb, z.tekst])) return;
        zapisz(this, Object.assign({ uz: kto }, z));
        this.zastosuj();
      },
    };
  }

  global.GKPersonalizacja = { utworz };
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
