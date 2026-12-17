/* Przewidywana godzina dojazdu.

   Liczona w przeglądarce, nie na serwerze — dzięki temu działa też w telefonie
   bez zasięgu, a kierowca w trasie potrzebuje jej właśnie tam. Dokładność jest
   szacunkowa i taka ma być: odległość w linii prostej razy 1,35 (bo drogi nie
   są proste), podzielona przez średnią prędkość, plus stały czas rozładunku.

   W ciągu dnia liczymy od ostatniej zamkniętej dostawy, a nie od porannego
   planu — inaczej po pierwszym opóźnieniu wszystkie godziny są nieprawdziwe.

   modelCzasu() jest DOSŁOWNYM tłumaczeniem funkcji model_czasu z trasex.py —
   te same nazwy pól, ta sama kolejność działań, wyłącznie liczby całkowite.
   Testy porównują obie strony co do minuty (testy/t_zgodnosc.py) w modelu
   BEZ zegara. Ekran trasy (biuro i kierowca) dokłada zegar (zegarTrasy) —
   Pulpit „Na żywo” liczy na serwerze bez niego, celowo: tam alarm „minęło
   N min bez potwierdzenia” ma pokazać spóźnienie, a nie je przesunąć.      */

const ETA = (() => {
  const KRETOSC_DOMYSLNA = 1.35;

  /* Domyślne liczby przerw — punkt wyjścia, nie obowiązek. Każdą z nich biuro
     ustawia ręcznie w Ustawieniach. Muszą być identyczne z DOMYSLNY_MODEL_CZASU
     w trasex.py. */
  const MODEL = {
    przepisy: true,
    jazda_do_przerwy_min: 270,
    przerwa_min: 45,
    dobowy_limit_jazdy_min: 540,
    praca_do_przerwy_min: 360,
    przerwa_pracownicza_min: 30,
    dluga_praca_min: 540,
    przerwa_dlugiej_pracy_min: 45,
    doba_pracy_min: 780,
  };

  /* Odpowiednik liczbowe() z trasex.py: pole ustawień jest zwykłym tekstem,
     więc „1,35" albo „45 km/h" nie może wywrócić rachunku. */
  function liczba(wartosc, domyslna) {
    const s = String(wartosc == null ? '' : wartosc).replace(',', '.');
    const x = parseFloat(s.replace(/[^0-9.\-]/g, ''));
    return isFinite(x) && x > 0 ? x : domyslna;
  }

  /* POSTÓJ U KLIENTA NIE JEST PRZERWĄ — rozładunek to w rozumieniu przepisów
     inna praca, więc nie zeruje licznika 4,5 godziny prowadzenia. */
  function modelCzasu(kroki, parametry) {
    const p = Object.assign({}, MODEL, parametry || {});
    const lista = kroki || [];
    let jazda = 0, postoje = 0, zaladunki = 0;
    lista.forEach(k => {
      jazda += Math.trunc(k.jazda_min || 0);
      postoje += Math.trunc(k.postoj_min || 0);
      if (k.nasze) zaladunki += Math.trunc(k.postoj_min || 0);
    });

    const punkty = [], przerwy = [];
    if (!p.przepisy) {
      let zegar = 0;
      lista.forEach(k => {
        zegar += Math.trunc(k.jazda_min || 0);
        punkty.push({ przerwa_przed_min: 0, dojazd_min: zegar });
        zegar += Math.trunc(k.postoj_min || 0);
      });
      const razemBez = jazda + postoje;
      return {
        minuty: razemBez, minuty_jazdy: jazda, minuty_postojow: postoje,
        minuty_zaladunkow: zaladunki, minuty_przerw: 0, ile_przerw: 0,
        przerwy: [], punkty: punkty, przepisy: false,
        limit_jazdy_przekroczony: false,
        doba_przekroczona: razemBez > Math.trunc(p.doba_pracy_min),
      };
    }

    const limitJazdy = Math.max(1, Math.trunc(p.jazda_do_przerwy_min));
    const limitPracy = Math.max(1, Math.trunc(p.praca_do_przerwy_min));
    const dlugoscJazdy = Math.max(0, Math.trunc(p.przerwa_min));
    const dlugoscPracy = Math.max(0, Math.trunc(p.przerwa_pracownicza_min));
    let ciagla = 0, odPrzerwy = 0, zegar = 0, minutyPrzerw = 0;
    lista.forEach(k => {
      let zostalo = Math.trunc(k.jazda_min || 0);
      let przerwaTu = 0;
      for (;;) {
        let przejechane, dlugosc;
        if (ciagla + zostalo > limitJazdy) {
          // Math.max(0, ...) — próg pracy bywa przekroczony już na postoju,
          // a wtedy „ile jeszcze wolno jechać" wychodzi ujemne.
          przejechane = Math.max(0, limitJazdy - ciagla);
          dlugosc = dlugoscJazdy;
        } else if (odPrzerwy + zostalo > limitPracy) {
          przejechane = Math.max(0, limitPracy - odPrzerwy);
          dlugosc = dlugoscPracy;
        } else break;
        zegar += przejechane + dlugosc;
        zostalo -= przejechane;
        przerwaTu += dlugosc;
        minutyPrzerw += dlugosc;
        przerwy.push(dlugosc);
        ciagla = 0;
        odPrzerwy = 0;
      }
      zegar += zostalo;
      ciagla += zostalo;
      odPrzerwy += zostalo;
      punkty.push({ przerwa_przed_min: przerwaTu, dojazd_min: zegar });
      const postoj = Math.trunc(k.postoj_min || 0);
      zegar += postoj;
      odPrzerwy += postoj;          // postój to praca, ale nie jazda
    });

    // Bezpiecznik: przepis mówi o ŁĄCZNYM wymiarze przerwy w dniu pracy.
    const praca = jazda + postoje;
    let wymagana = 0;
    if (praca > Math.trunc(p.dluga_praca_min)) wymagana = Math.trunc(p.przerwa_dlugiej_pracy_min);
    else if (praca > limitPracy) wymagana = dlugoscPracy;
    if (wymagana > minutyPrzerw) {
      przerwy.push(wymagana - minutyPrzerw);
      minutyPrzerw = wymagana;
    }

    const razem = jazda + postoje + minutyPrzerw;
    return {
      minuty: razem, minuty_jazdy: jazda, minuty_postojow: postoje,
      minuty_zaladunkow: zaladunki, minuty_przerw: minutyPrzerw,
      ile_przerw: przerwy.length, przerwy: przerwy, punkty: punkty, przepisy: true,
      limit_jazdy_przekroczony: jazda > Math.trunc(p.dobowy_limit_jazdy_min),
      doba_przekroczona: razem > Math.trunc(p.doba_pracy_min),
    };
  }

  /* Godzina wyjazdu i baza są teraz cechą KONKRETNEJ trasy, a nie całej firmy:
     trasa może mieć własną godzinę, a kierowca własny magazyn. Ustawienia
     zostają tylko jako wartości domyślne, gdy trasa nic nie mówi. */
  function ustawienia(trasa) {
    const u = stan.ustawienia || {};
    const t = trasa || {};
    /* Przerwy dolicza się tylko pojazdom, które podlegają przepisom o czasie
       pracy kierowcy (powyżej 3,5 t). Gdy trasa nie ma jeszcze busa, liczymy
       ostrożnie — z przerwami — bo zaniżony czas jest groźniejszy od zawyżonego. */
    const pojazd = (stan.pojazdy || []).find(x => x.id === t.pojazd);
    const cecha = t.pojazd_czas_pracy != null ? t.pojazd_czas_pracy
      : (pojazd ? pojazd.czas_pracy : null);
    return {
      predkosc: Math.max(20, liczba(u.srednia_predkosc, 50)),
      /* Postój z historii firmy, policzony przez serwer (szacuj_trase) — bez
         niego telefon brał samo ustawienie i pokazywał inne godziny niż biuro. */
      rozladunek: (t.szacunek && t.szacunek.postoj_min != null)
        ? Math.max(0, Math.round(Number(t.szacunek.postoj_min)))
        : Math.max(0, Math.round(liczba(u.czas_rozladunku_min, 15))),
      zaladunek: Math.max(0, Math.round(liczba(u.czas_zaladunku_min, 30))),
      kretosc: liczba(u.kretosc_drogi, KRETOSC_DOMYSLNA),
      wyjazd: t.wyjazd || t.wyjazd_o || u.godzina_wyjazdu || '08:00',
      baza: t.baza_lat != null ? [t.baza_lat, t.baza_lon]
        : (u.baza_lat ? [Number(u.baza_lat), Number(u.baza_lon)] : null),
      /* Układ zlecenia: baza NIE jest już założeniem. Przy „start u pierwszego
         klienta" nie ma czego liczyć z bazy — dzień zaczyna się w punkcie. */
      startWBazie: (t.uklad || 'baza_baza') === 'baza_baza'
        || (t.uklad || 'baza_baza') === 'baza_punkt',
      model: {
        przepisy: String(u.przerwy_wlaczone || '1') !== '0'
          && (cecha == null ? true : !!Number(cecha)),
        jazda_do_przerwy_min: Math.round(liczba(u.jazda_do_przerwy_min, 270)),
        przerwa_min: Math.round(liczba(u.przerwa_min, 45)),
        praca_do_przerwy_min: Math.round(liczba(u.praca_do_przerwy_min, 360)),
        przerwa_pracownicza_min: Math.round(liczba(u.przerwa_pracownicza_min, 30)),
        dluga_praca_min: Math.round(liczba(u.dluga_praca_min, 540)),
        przerwa_dlugiej_pracy_min: Math.round(liczba(u.przerwa_dlugiej_pracy_min, 45)),
        dobowy_limit_jazdy_min: Math.round(liczba(u.dobowy_limit_jazdy_min, 540)),
        doba_pracy_min: Math.round(liczba(u.doba_pracy_min, 780)),
      },
    };
  }

  function minutyPrzejazdu(z, doPunktu, predkosc, kretosc) {
    if (!z || !doPunktu) return null;
    const km = odlegloscKm(z[0], z[1], doPunktu[0], doPunktu[1])
      * (kretosc || KRETOSC_DOMYSLNA);
    return Math.round(km / predkosc * 60);
  }

  function odlegloscKm(aLat, aLon, bLat, bLon) {
    const R = 6371, rad = Math.PI / 180;
    const f1 = aLat * rad, f2 = bLat * rad;
    const df = (bLat - aLat) * rad, dl = (bLon - aLon) * rad;
    const h = Math.sin(df / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  function naMinuty(godzina) {
    const m = /^(\d{1,2}):(\d{2})/.exec(String(godzina || ''));
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  }

  /* Odpowiednik minuty_od_poczatku_dnia z trasex.py: pełny czas liczy się
     RAZEM Z DATĄ zlecenia — dostawa zamknięta o 00:30 następnego dnia to 1470
     minut, a nie 30, więc dalsze godziny nie cofają się na rano tego dnia. */
  function minutyOdPoczatkuDnia(czas, data) {
    const s = String(czas || '');
    const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(s);
    const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(data || ''));
    if (!m) return naMinuty(s);
    if (!d) return naMinuty(s.slice(11, 16));
    const dni = Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3])
      - Date.UTC(+d[1], +d[2] - 1, +d[3])) / 86400000);
    return dni * 1440 + Number(m[4]) * 60 + Number(m[5]);
  }

  function naGodzine(minuty) {
    const m = ((Math.round(minuty) % 1440) + 1440) % 1440;
    return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  }

  /* „Teraz” w minutach od północy DNIA TRASY — albo null, gdy zegara nie stosujemy.
     Zegar dotyczy tylko trasy, która dzieje się teraz: dzisiejszej albo w toku (ta
     może przejść przez północ). Trasa jutrzejsza, zakończona czy odwołana zostaje
     przy planie. `teraz` (Date) podają testy; ekran bierze bieżącą chwilę.
     Trasa „w toku” sprzed więcej niż doby (kierowca nie zamknął ostatniego punktu) też zostaje
     przy planie — inaczej zegar dawał „ok. 10:15 (za 3 dni)” i 76 h trasy (recenzja 5.12). */
  function zegarTrasy(trasa, teraz) {
    if (!trasa || trasa.status === 'zakonczona' || trasa.status === 'odwolana') return null;
    const d = teraz instanceof Date ? teraz : new Date();
    const dw = (n) => String(n).padStart(2, '0');
    const dzis = d.getFullYear() + '-' + dw(d.getMonth() + 1) + '-' + dw(d.getDate());
    if (trasa.status !== 'w_toku' && String(trasa.data || '').slice(0, 10) !== dzis) return null;
    const minuty = minutyOdPoczatkuDnia(dzis + ' ' + dw(d.getHours()) + ':' + dw(d.getMinutes()), trasa.data);
    // Dzisiejsza (0–1439) albo wczorajsza przez północ (1440–2879); jutrzejsza ruszona dziś ma minuty ujemne.
    if (minuty != null && minuty >= 2 * 1440) return null;
    return minuty;
  }

  /* Dokłada każdemu punktowi pola: eta (HH:MM), spoznienie (minuty po oknie)
     i za_wczesnie (minuty przed oknem), a trasie pole koniec_teraz (koniec
     albo powrót do bazy liczony z tego, co już się wydarzyło). Zwraca liczbę
     punktów, dla których dało się policzyć godzinę.

     Kierowca 3.12.2026: „gdy czynności trwały dłużej lub krócej, czas całej
     trasy się nie zmienia”. Dlatego (decyzja właściciela) godziny idą też
     z ZEGAREM: gdy kierowca powinien już skończyć bieżący punkt, a nic nie
     zamknął, reszta dnia przesuwa się o tyle, o ile minęła przewidziana
     godzina — zanim cokolwiek kliknie. Odbicie zostaje od ostatniej
     zamkniętej dostawy (nie od GPS). */
  function policz(trasa, teraz) {
    const u = ustawienia(trasa);
    const punkty = trasa.przystanki.filter(p => p.status !== 'odwolany');
    punkty.forEach(p => {
      p.eta = null; p.eta_dni = 0; p.spoznienie = null; p.za_wczesnie = null; p.przerwa_przed = 0;
    });
    trasa.koniec_teraz = null;
    const chwilaTeraz = zegarTrasy(trasa, teraz);

    // punkt startowy: ostatnia zamknięta dostawa (jeśli dziś już jeżdżą),
    // w przeciwnym razie baza i planowana godzina wyjazdu.
    // Ostatnia W CZASIE, nie na liście — kierowca bywa u piątego klienta przed
    // trzecim (tak samo liczy godziny_dojazdu w trasex.py).
    const zamkniete = punkty.filter(p => p.status !== 'oczekuje' && p.zamkniete_o);
    const ostatnia = zamkniete.reduce((naj, p) =>
      (!naj || String(p.zamkniete_o) > String(naj.zamkniete_o) ? p : naj), null);
    let skad = null;
    let minuty = null;
    if (ostatnia && ostatnia.mapa_lat != null) {
      skad = [ostatnia.mapa_lat, ostatnia.mapa_lon];
      minuty = minutyOdPoczatkuDnia(ostatnia.zamkniete_o, trasa.data);
    } else {
      skad = u.startWBazie ? u.baza : null;
      minuty = trasa.start_o ? minutyOdPoczatkuDnia(trasa.start_o, trasa.data)
        : naMinuty(u.wyjazd);
      // Trasa jeszcze nie ruszyła, a godzina wyjazdu minęła: nie wyjedzie wcześniej niż teraz.
      if (minuty != null && chwilaTeraz != null && !trasa.start_o && !ostatnia) {
        minuty = Math.max(minuty, chwilaTeraz);
      }
    }
    if (minuty == null) return 0;
    const poczatek = trasa.start_o ? minutyOdPoczatkuDnia(trasa.start_o, trasa.data) : minuty;

    /* Kroki dla modelu: jeden na każdy punkt, który został do zrobienia.
       Punkt bez odnalezionego adresu nie dostanie godziny, ale jego postój
       i tak przesuwa resztę dnia — tak samo liczy to serwer. */
    const doZrobienia = punkty.filter(p => p.status === 'oczekuje');
    const kroki = [];
    let poprzedni = skad;
    doZrobienia.forEach(p => {
      const jazda = (p.mapa_lat != null && poprzedni)
        ? minutyPrzejazdu(poprzedni, [p.mapa_lat, p.mapa_lon], u.predkosc, u.kretosc) : 0;
      kroki.push({
        jazda_min: jazda || 0,
        postoj_min: p.nasze ? u.zaladunek : u.rozladunek,
        nasze: !!p.nasze,
      });
      if (p.mapa_lat != null) poprzedni = [p.mapa_lat, p.mapa_lon];
    });
    /* Powrót do bazy jako ostatni krok bez postoju — tak jak w szacuj_trase().
       Ostatni krok nie zmienia godzin wcześniejszych punktów. */
    const powrotWBazie = ['baza_baza', 'punkt_baza'].includes(trasa.uklad || 'baza_baza') && !!u.baza;
    if (powrotWBazie && poprzedni) {
      kroki.push({ jazda_min: minutyPrzejazdu(poprzedni, u.baza, u.predkosc, u.kretosc) || 0,
        postoj_min: 0, nasze: false });
    }

    const wynik = modelCzasu(kroki, u.model);

    /* Zegar: bieżący (pierwszy czekający) punkt miał się skończyć o
       dojazd + postój. Gdy ta chwila minęła, a punkt dalej czeka, cała reszta
       dnia przesuwa się o spóźnienie. Sam bieżący punkt nie pokazuje godziny
       z przeszłości — najwcześniej „teraz”. */
    let przesuniecie = 0;
    if (chwilaTeraz != null && doZrobienia.length && wynik.punkty[0]) {
      const koniecBiezacego = minuty + wynik.punkty[0].dojazd_min + kroki[0].postoj_min;
      przesuniecie = Math.max(0, chwilaTeraz - koniecBiezacego);
    }

    let policzonych = 0;
    doZrobienia.forEach((p, i) => {
      const krok = wynik.punkty[i];
      if (!krok) return;
      p.przerwa_przed = krok.przerwa_przed_min;
      if (p.mapa_lat == null) return;
      let chwila = minuty + krok.dojazd_min;
      if (i === 0) { if (chwilaTeraz != null) chwila = Math.max(chwila, chwilaTeraz); }
      else chwila += przesuniecie;
      p.eta = naGodzine(chwila);
      // Ile dni po dniu trasy wypada ta godzina (0 = ten sam dzień). Bez tego długa trasa „zawijała się” przez północ
      // i „ok. 07:13” po „ok. 23:40” wyglądało jak pomyłka (recenzja 2026-11-25, D5). p.eta zostaje samym HH:MM.
      p.eta_dni = Math.max(0, Math.floor(chwila / 1440));
      policzonych += 1;

      const od = naMinuty(p.okno_od), doGodz = naMinuty(p.okno_do);
      if (doGodz != null && chwila > doGodz) p.spoznienie = Math.round(chwila - doGodz);
      if (od != null && chwila < od) p.za_wczesnie = Math.round(od - chwila);
    });

    /* Koniec trasy: start dnia + cały model + przesunięcie z zegara. Gdy zostało
       coś do zrobienia (punkt albo powrót), nie wcześniej niż teraz. Bez punktów
       i bez powrotu trasa praktycznie się skończyła — o godzinie ostatniej dostawy. */
    if (doZrobienia.length || kroki.length) {
      let koniec = minuty + wynik.minuty + przesuniecie;
      if (chwilaTeraz != null) koniec = Math.max(koniec, chwilaTeraz);
      trasa.koniec_teraz = {
        godzina: naGodzine(koniec),
        dni: Math.max(0, Math.floor(koniec / 1440)),
        minuty: koniec,
        trwa_min: poczatek != null ? Math.max(0, koniec - poczatek) : null,
        // Chwila, od której liczy się dzień: start z telefonu albo — trasa nieruszona po godzinie wyjazdu — teraz.
        // Karta biura pokazuje ją jako „Start”, żeby Start + czas = Koniec (przegląd 2026-12-05: było 07:00 + 1 h = 16:37).
        start: poczatek != null ? naGodzine(poczatek) : null,
        powrot: powrotWBazie,
        // Liczony z tego, co już się wydarzyło (start, zamknięte dostawy, zegar) — ekran
        // pokazuje wtedy tę godzinę zamiast porannego szacunku.
        zywy: chwilaTeraz != null || !!trasa.start_o || !!ostatnia,
      };
    } else if (ostatnia) {
      const koniec = minuty;
      trasa.koniec_teraz = {
        godzina: naGodzine(koniec), dni: Math.max(0, Math.floor(koniec / 1440)), minuty: koniec,
        trwa_min: poczatek != null ? Math.max(0, koniec - poczatek) : null,
        start: poczatek != null ? naGodzine(poczatek) : null,
        powrot: false, zywy: true,
      };
    }
    return policzonych;
  }

  /* „Koniec trasy ok. 15:40” / „Powrót do bazy ok. 15:40” — linijka dla kierowcy. */
  function opisKonca(trasa) {
    const k = trasa && trasa.koniec_teraz;
    if (!k) return '';
    const dzien = k.dni > 0 ? (k.dni === 1 ? ' (następnego dnia)' : ` (za ${k.dni} dni)`) : '';
    return ikonka('zegar') + (k.powrot ? 'Powrót do bazy ok. ' : 'Koniec trasy ok. ')
      + '<b>' + k.godzina + '</b>' + dzien;
  }

  /* Ekran z trasą odświeża godziny co minutę, bez przerysowania całości (otwarte
     okna, przewinięcie i wpisany tekst zostają). Aktualizowane są tylko elementy
     z data-eta-punkt / data-eta-koniec / data-eta-trwa tej trasy. */
  let pilnowana = null, zegarEkranu = null;
  function odswiezEkran() {
    const t = pilnowana;
    if (!t || typeof document === 'undefined') return;
    const w = document.querySelectorAll('[data-eta-trasa="' + t.id + '"]');
    if (!w.length) return;
    policz(t);
    w.forEach(el => {
      if (el.dataset.etaPunkt) {
        const p = (t.przystanki || []).find(x => String(x.id) === el.dataset.etaPunkt);
        el.innerHTML = p && p.eta ? opis(p) : '';
      } else if (el.dataset.etaPole === 'koniec') {
        el.innerHTML = opisKonca(t);
      } else if (el.dataset.etaPole === 'start') {
        if (t.koniec_teraz && t.koniec_teraz.start) el.textContent = t.koniec_teraz.start;
      } else if (el.dataset.etaPole === 'godzina') {
        el.textContent = t.koniec_teraz ? t.koniec_teraz.godzina : '—';
        // 16.12: dopisek dnia w podpisie kafelka, nie w liczbie (liczba = sama godzina).
        const podpis = el.parentElement && el.parentElement.querySelector('.etykieta[data-etykieta]');
        if (podpis) podpis.textContent = podpisZDniem(podpis.dataset.etykieta, t.koniec_teraz && t.koniec_teraz.dni);
      } else if (el.dataset.etaPole === 'trwa' && t.koniec_teraz && t.koniec_teraz.trwa_min != null
        && typeof godzinyMinuty === 'function') {
        el.textContent = godzinyMinuty(t.koniec_teraz.trwa_min);
        // Plakietka czasu w biurze: czerwona, gdy przewidywany koniec przeszedł za koniec zmiany w trakcie
        // oglądania (wcześniej rosła tylko liczba, kolor zostawał zielony do przerysowania ekranu).
        if (el.classList.contains('plakietka')) {
          const s = t.szacunek || {};
          const granica = naMinuty(s.koniec_zmiany);
          const zle = !!(s.doba_przekroczona || s.limit_jazdy_przekroczony
            || (granica != null && t.koniec_teraz.minuty > granica));
          el.classList.toggle('p-nieudane', zle);
          el.classList.toggle('p-dostarczone', !zle);
        }
      }
    });
  }
  function pilnuj(trasa) {
    pilnowana = trasa || null;
    if (!zegarEkranu && typeof setInterval === 'function') zegarEkranu = setInterval(odswiezEkran, 60000);
  }

  /* Krótki opis pod punktem — to, co człowiek ma przeczytać. */
  /* Dopisek dnia do godziny: „następnego dnia”, „za 2 dni” — tylko gdy godzina wypada po dniu trasy. */
  function dzienEta(p) {
    const slowo = slowoDnia(p && p.eta_dni);
    return slowo ? ` (${slowo})` : '';
  }
  /* To samo bez nawiasu — do podpisu kafelka („Koniec ok. · następnego dnia”); liczba kafelka to sama godzina (16.12). */
  function slowoDnia(dni) {
    const n = Number(dni) || 0;
    if (n <= 0) return '';
    return n === 1 ? 'następnego dnia' : `za ${n} dni`;
  }
  /* Podpis kafelka z godziną: stały napis z data-etykieta + „· następnego dnia”, gdy godzina wypada po dniu trasy. */
  function podpisZDniem(etykieta, dni) {
    const slowo = slowoDnia(dni);
    return slowo ? etykieta + ' · ' + slowo : etykieta;
  }

  function opis(p) {
    if (!p.eta) return '';
    const godzina = p.eta + dzienEta(p);
    /* Przerwa jest częścią tej godziny — bez dopisku wygląda jak strata czasu
       albo pomyłka w rachunku. */
    const przerwa = p.przerwa_przed
      ? `<span class="slaby"> · ${ikonka('przerwa')}w drodze przerwa ${p.przerwa_przed} min</span>` : '';
    if (p.spoznienie) {
      return `<span style="color:var(--czerwony);font-weight:700">${ikonka('ostrzezenie')}${godzina} — nie zdążysz,`
        + (p.nasze ? ` termin ${escHtml(p.okno_do)}` : ` zamykają ${escHtml(p.okno_do)}`) + '</span>' + przerwa;
    }
    if (p.za_wczesnie && p.za_wczesnie > 15) {
      return `<span style="color:var(--zolty)">${ikonka('zegar')}${godzina} — otwierają dopiero`
        + ` ${escHtml(p.okno_od)}</span>` + przerwa;
    }
    return `<span class="slaby">${ikonka('zegar')}ok. ${godzina}</span>` + przerwa;
  }

  return { policz, opis, odlegloscKm, naGodzine, naMinuty, minutyOdPoczatkuDnia, modelCzasu,
    liczba, dzienEta, slowoDnia, podpisZDniem, zegarTrasy, opisKonca, pilnuj, odswiezEkran };
})();
