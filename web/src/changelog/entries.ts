// The changelog is a build-time artifact: entries are authored here (newest first) and bundled
// into the SPA, so it can only change with a deploy — never at runtime. The newest entry's
// version must equal APP_VERSION in ./version.ts (the shell's eager import — this file stays
// out of the main bundle): a release adds the entry AND bumps that literal; entries.test.ts
// pins the pair. Bodies are markdown, one per language (content, not chrome — hence not in
// locales/); keep the phrases tests assert on in plain text runs, and follow the Polish style
// conventions (declined loanword "feedback", inclusive slash forms, active voice).
interface ChangelogEntry {
  version: string;
  /** Release date, YYYY-MM-DD. Keep the array strictly descending by date. */
  date: string;
  /** Markdown body, English. */
  en: string;
  /** Markdown body, Polish. */
  pl: string;
}

export const CHANGELOG: readonly ChangelogEntry[] = [
  {
    version: "4.26.1",
    date: "2026-12-21",
    en: `Safer encryption keys, for whoever runs Lettuce.

- **Changing the encryption key.** Administrators of the installation can now replace the key that protects feedback, 1:1 notes, reviews and other confidential text by following a step-by-step guide. An interrupted change continues where it stopped.
- **No silent mistakes.** If Lettuce is started with a key that can't open the stored data, it now refuses to start and explains how to fix it, instead of showing errors on individual pages.`,
    pl: `Bezpieczniejsze klucze szyfrujące, dla osób utrzymujących Lettuce.

- **Zmiana klucza szyfrującego.** Osoby administrujące instalacją mogą teraz wymienić klucz chroniący feedback, notatki ze spotkań 1:1, oceny i inne poufne teksty, korzystając z instrukcji krok po kroku. Przerwana zmiana rusza dalej od miejsca, w którym się zatrzymała.
- **Koniec z cichymi pomyłkami.** Jeśli ktoś uruchomi Lettuce z kluczem, który nie otwiera zapisanych danych, aplikacja nie wystartuje i wyjaśni, jak to naprawić, zamiast pokazywać błędy na pojedynczych stronach.`,
  },
  {
    version: "4.26.0",
    date: "2026-12-16",
    en: `Get help with the page you are using.

- **Walkthroughs throughout the app.** Click the question mark just before Search to start the walkthrough for the current sidebar destination. All 29 destinations now have a guide, including "Shared", "My activity", and the pages under "Config" and "Dictionaries". Forms and individual records open help for that view.
- **See how the workflows fit together.** New diagrams show how open 1:1 actions carry over, how paid leave balances are calculated, what makes Pulse results anonymous, and how to structure an impact log entry.
- **Find any guide from your account menu.** Open "Tutorials" to browse the guides available to you or replay "Quick app tour".`,
    pl: `Skorzystaj z pomocy dotyczącej strony, na której jesteś.

- **Samouczki w całej aplikacji.** Kliknij znak zapytania tuż przed wyszukiwarką, aby uruchomić przewodnik po bieżącej stronie z menu bocznego. Przewodniki mają wszystkie 29 stron, w tym "Udostępnione", "Moja aktywność" oraz strony z grup "Konfiguracja" i "Słowniki". Formularze i widoki poszczególnych rekordów pokazują pomoc dotyczącą bieżącego widoku.
- **Zobacz, jak działają najważniejsze procesy.** Nowe schematy pokazują przenoszenie otwartych zadań między spotkaniami 1:1, obliczanie salda płatnych dni wolnych, zasady anonimowości wyników Pulsu oraz strukturę wpisu w dzienniku wpływu.
- **Znajdź dowolny przewodnik w menu konta.** Otwórz "Samouczki", aby przejrzeć dostępne przewodniki lub odtworzyć "Szybki przegląd aplikacji".`,
  },
  {
    version: "4.25.1",
    date: "2026-12-03",
    en: `Small fixes to Team KPIs, and one to single sign-on.

- **Target labels no longer overlap.** On the comparison chart, two targets close together (or equal) now print their labels on different sides of the line, so both stay readable.
- **Dashed target line.** A single KPI's Graph tab now draws its target as a dashed line, as its description always said.
- **Team names fit.** The tick column on the Team KPI lists is only as wide as its checkbox, and a long team name wraps onto a second line instead of being cut off.
- **Tutorial.** "How team KPIs work" now has a step on ticking KPIs for "Show on chart" and "Enter data".
- **Single sign-on.** A sign-in call to the identity provider that is cancelled at the very moment it connects no longer keeps one of the few connection slots busy for up to 10 seconds.`,
    pl: `Drobne poprawki w KPI zespołów i jedna w logowaniu jednokrotnym.

- **Etykiety celów już się nie nakładają.** Na wykresie porównania dwa bliskie (albo równe) cele mają etykiety po różnych stronach linii, więc oba da się przeczytać.
- **Przerywana linia celu.** Zakładka Wykres pojedynczego KPI rysuje cel przerywaną linią, tak jak zawsze mówił jej opis.
- **Nazwy zespołów się mieszczą.** Kolumna zaznaczania na listach KPI zespołów jest tylko tak szeroka jak jej pole wyboru, a długa nazwa zespołu przechodzi do drugiego wiersza zamiast się ucinać.
- **Samouczek.** "Jak działają KPI zespołów" ma nowy krok o zaznaczaniu KPI dla "Pokaż na wykresie" i "Wpisz dane".
- **Logowanie jednokrotne.** Wywołanie dostawcy tożsamości anulowane dokładnie w chwili łączenia nie blokuje już jednego z niewielu połączeń na maksymalnie 10 sekund.`,
  },
  {
    version: "4.25.0",
    date: "2026-12-03",
    en: `Compare team KPIs on one chart, and enter their data in one grid.

- **Compare KPIs on one chart.** Tick up to seven KPIs on the Team KPIs lists and choose "Show on chart": each KPI gets its own line, colour and dashed target line on a shared timeline, and you can hide the targets or open the numbers as a table. You can share the link to a comparison, and Back returns you to the same selection. Number and percentage KPIs can't be mixed on one chart.
- **Enter data for several KPIs at once.** With KPIs ticked, choose "Enter data" to open a grid with one column per KPI and one row per date. Type to add or correct a value, clear a cell to remove it, move with the arrow keys and Enter, or paste a block copied from a spreadsheet. Changed cells are highlighted, and one Save stores everything together — or nothing, if something is wrong.
- **Fewer notifications.** Saving the grid sends your team one notification per KPI instead of one per value.`,
    pl: `Porównuj KPI zespołów na jednym wykresie i wpisuj ich dane w jednej siatce.

- **Porównanie KPI na jednym wykresie.** Zaznacz do siedmiu KPI na listach KPI zespołów i wybierz "Pokaż na wykresie": każde KPI ma własną linię, kolor i przerywaną linię celu na wspólnej osi czasu, a Ty możesz ukryć cele albo otworzyć liczby w tabeli. Link do porównania możesz komuś wysłać, a przycisk Wstecz przywraca to samo zaznaczenie. Na jednym wykresie nie da się łączyć KPI liczbowych z procentowymi.
- **Dane kilku KPI naraz.** Gdy masz zaznaczone KPI, wybierz "Wpisz dane", aby otworzyć siatkę: jedna kolumna na KPI, jeden wiersz na datę. Wpisz wartość, aby ją dodać lub poprawić, wyczyść komórkę, aby ją usunąć, poruszaj się strzałkami i klawiszem Enter albo wklej blok skopiowany z arkusza. Siatka wyróżnia zmienione komórki, a jedno "Zapisz" zapisuje wszystko razem — albo nic, jeśli coś jest nie tak.
- **Mniej powiadomień.** Po zapisaniu siatki Twój zespół dostaje jedno powiadomienie na KPI zamiast jednego na każdą wartość.`,
  },
  {
    version: "4.24.0",
    date: "2026-12-02",
    en: `All your open action items in one place, and inactive people kept out of the way.

- **Open action items for everyone.** The "Open action items" tab in 1:1 meetings now lists every unresolved item from your latest 1:1 with each person — your managers as well as your team members — so you no longer have to open meetings one by one to collect them. The "With" column names the other person, the "Owner" column says whether the item is yours, and you can filter by person or by owner. If you lead a team, the "Meetings" filter narrows the list to the 1:1s with your team members or with your managers.
- **Jump there from the dashboard.** The open-items count on a card on My managers now opens the same list, filtered to that manager — just like the cards on My subordinates.
- **Inactive people are hidden by default.** Wherever the app lists people, deactivated accounts are now hidden until you choose to show them: the team details roster, both mass share screens, the days-off calendar and the team budgets have a Status filter (set to Active), and the org chart has a "Show inactive people" checkbox. When you show them, they are marked "Inactive". A short note tells you when someone is hidden.`,
    pl: `Wszystkie Twoje otwarte zadania w jednym miejscu, a nieaktywne osoby nie wchodzą Ci w drogę.

- **Otwarte zadania dla wszystkich.** Karta "Otwarte zadania" w spotkaniach 1:1 pokazuje teraz każde nierozwiązane zadanie z Twojego ostatniego spotkania 1:1 z każdą osobą — zarówno z Twoimi menedżerami, jak i z członkami Twojego zespołu — więc nie musisz już otwierać spotkań po kolei, żeby je zebrać. Kolumna "Z kim" wskazuje drugą osobę, kolumna "Właściciel" mówi, czy zadanie należy do Ciebie, a listę możesz filtrować po osobie lub po właścicielu. Jeśli prowadzisz zespół, filtr "Spotkania" zawęża listę do spotkań z członkami Twojego zespołu albo z Twoimi menedżerami.
- **Przejdź tam z pulpitu.** Liczba otwartych zadań na karcie w sekcji Moi menedżerowie otwiera teraz tę samą listę, zawężoną do tego menedżera — tak samo jak karty w sekcji Moi podwładni.
- **Nieaktywne osoby są domyślnie ukryte.** Wszędzie, gdzie aplikacja pokazuje listę osób, dezaktywowane konta są teraz ukryte, dopóki nie zdecydujesz się ich pokazać: skład zespołu na stronie szczegółów, oba ekrany masowego udostępniania, kalendarz dni wolnych i budżety zespołu mają filtr Status (ustawiony na Aktywny), a schemat organizacyjny ma pole wyboru "Pokaż nieaktywne osoby". Gdy je pokażesz, są oznaczone jako "Nieaktywny". Krótka notka informuje Cię, gdy ktoś jest ukryty.`,
  },
  {
    version: "4.23.0",
    date: "2026-12-02",
    en: `Sign in with your company account, if your organization turns it on.

- **Sign in through Okta (SSO).** When your administrator enables single sign-on (SSO), the sign-in page offers a "Sign in with Okta" button above the password form; the password form still works for accounts that have a password. Your Activity log shows these sign-ins as "Signed in with SSO", and logging out also signs you out of Okta.
- **Administrators approve the link.** An existing account is connected to a person's SSO identity by email address only after an administrator allows it on the account, and only when the provider has verified that same address. On a user's details page an administrator sees an SSO badge and can use "Unlink SSO identity", which ends that person's sessions.
- **Accounts without a password.** Someone created through SSO has no password, so "Change password" is not offered to them. An administrator can set one later if needed, and an account with ADMIN or HR access, or with email sign-in codes switched on, must have a password first.`,
    pl: `Logowanie kontem firmowym, jeśli Twoja organizacja je włączy.

- **Logowanie przez Okta (SSO).** Gdy administrator/ka włączy logowanie jednokrotne (SSO), strona logowania pokazuje nad formularzem hasła przycisk "Zaloguj przez Okta"; formularz hasła nadal działa dla kont, które mają hasło. W Twoim dzienniku aktywności takie logowania widnieją jako "Zalogował/a się przez SSO", a wylogowanie wylogowuje Cię także z Okta.
- **Administrator/ka zatwierdza powiązanie.** Istniejące konto łączy się z tożsamością SSO po adresie e-mail dopiero wtedy, gdy administrator/ka na to zezwoli na tym koncie, a dostawca logowania zweryfikuje ten sam adres. Na stronie szczegółów użytkownika/użytkowniczki administrator/ka widzi znacznik SSO i może użyć "Odłącz tożsamość SSO", co kończy sesje tej osoby.
- **Konta bez hasła.** Osoba utworzona przez SSO nie ma hasła, więc nie zobaczy opcji "Zmień hasło". Administrator/ka może ustawić hasło później, a konto z dostępem ADMIN lub HR albo z włączonymi kodami logowania przez e-mail musi najpierw mieć hasło.`,
  },
  {
    version: "4.22.1",
    date: "2026-11-15",
    en: `A shorter left menu. "Change password" and "Changelog" are no longer listed at the bottom of the left menu, because both are in the account menu under your name in the top right, and the search box finds them too. The version number at the very bottom of the left menu still opens the changelog, and its red dot still tells you when there is something new.`,
    pl: `Krótsze menu po lewej stronie. Pozycje "Zmień hasło" i "Historia zmian" zniknęły z dołu lewego menu, bo obie znajdziesz w menu konta pod swoim imieniem i nazwiskiem w prawym górnym rogu, a także w wyszukiwarce. Numer wersji na samym dole lewego menu nadal otwiera historię zmian, a czerwona kropka przy nim nadal informuje Cię o nowościach.`,
  },
  {
    version: "4.22.0",
    date: "2026-11-15",
    en: `A tidier top bar, with search.

- **Search or jump to any page.** The new search box in the top bar finds any page you can open — type a few letters and press Enter. Press ⌘K on a Mac or Ctrl K elsewhere to open it without the mouse. On phones it is the magnifier icon.
- **Everything about your account in one menu.** Click your name in the top right to see your name, email and roles, and to switch the language or the theme. The theme now has a third choice, System, which follows your device's light or dark setting. The same menu holds your password, notification settings, tutorials, replaying the tour, the changelog (marked "New" when there is something you haven't read) and logging out.
- **A calmer top bar.** The separate language, theme and help buttons are gone; the top bar keeps only search, notifications and your account, and it is a little slimmer.`,
    pl: `Uporządkowany górny pasek z wyszukiwaniem.

- **Wyszukaj lub przejdź do dowolnej strony.** Nowe pole wyszukiwania w górnym pasku znajduje każdą stronę, którą możesz otworzyć — wpisz kilka liter i naciśnij Enter. Naciśnij ⌘K na Macu lub Ctrl K na innych komputerach, żeby otworzyć je bez myszy. Na telefonie to ikona lupy.
- **Wszystko o Twoim koncie w jednym menu.** Kliknij swoje imię i nazwisko w prawym górnym rogu, żeby zobaczyć swoje dane, e-mail i role oraz zmienić język lub motyw. Motyw ma teraz trzecią opcję, Systemowy, która podąża za jasnym lub ciemnym ustawieniem Twojego urządzenia. W tym samym menu znajdziesz hasło, preferencje powiadomień, samouczki, ponowne uruchomienie przewodnika, historię zmian (oznaczoną jako "Nowe", gdy czeka na Ciebie coś nieprzeczytanego) i wylogowanie.
- **Spokojniejszy górny pasek.** Osobne przyciski języka, motywu i pomocy zniknęły; w górnym pasku zostały tylko wyszukiwanie, powiadomienia i Twoje konto, a sam pasek jest nieco niższy.`,
  },
  {
    version: "4.21.0",
    date: "2026-11-15",
    en: `A round of accessibility and polish across the whole app.

- **Every page has its own title.** The browser tab, history and bookmarks now name the page you are on ("Goals · Lettuce" instead of just "Lettuce"), and each page's title is its main heading, so screen readers can jump straight to it.
- **Moving between pages is easier with a keyboard or screen reader.** After you open another page, the focus moves to its title, so the next Tab starts on the new page and screen readers announce where you are. A page that puts the cursor in a field itself keeps doing so.
- **Signing in works better with password managers.** The sign-in form now tells password managers which field is the login, and changing a password saves the new one against the right account. The six-digit sign-in code reads each box by its position.
- **Loading is announced.** Spinners now tell screen readers that something is loading.
- **Wide tables are easier to read.** Tables that scroll sideways, such as the reviews dashboard, pulse results, mass share and the leave planner, show a soft shadow on the side where more columns are hidden, and keep the person column pinned while you scroll.
- **Cut-off names can be read in full.** When a name or email is too long for its card or table cell, hovering over it or focusing its link shows the whole text.
- **Comfortable line length.** Long texts such as feedback, goals and 1:1 notes no longer stretch across wide screens, and paragraphs avoid ending with a single stray word.
- **Windows High Contrast mode.** Status dots, labels and the leave planner's day markers stay visible when Windows forces its high-contrast colours.
- **Small touches.** On phones the browser bar follows the app's light or dark scheme and the sign-in screen no longer jumps when the address bar hides. Cards and dashboard tiles respond to keyboard focus and to a press, and their hover effect no longer sticks after a tap. Pages you are about to open start loading as soon as you point at their link in the menu.`,
    pl: `Seria usprawnień dostępności i dopracowania w całej aplikacji.

- **Każda strona ma własny tytuł.** Karta przeglądarki, historia i zakładki nazywają teraz stronę, na której jesteś ("Cele · Lettuce" zamiast samego "Lettuce"), a tytuł każdej strony jest jej głównym nagłówkiem, więc czytnik ekranu przeskakuje do niego od razu.
- **Przechodzenie między stronami jest łatwiejsze z klawiatury i czytnika ekranu.** Po otwarciu innej strony fokus przechodzi na jej tytuł, więc kolejne naciśnięcie Tab zaczyna się na nowej stronie, a czytnik ekranu ogłasza, gdzie jesteś. Strona, która sama ustawia kursor w polu, nadal to robi.
- **Logowanie lepiej współpracuje z menedżerami haseł.** Formularz logowania wskazuje menedżerom haseł, które pole jest loginem, a zmiana hasła zapisuje nowe hasło przy właściwym koncie. Czytnik ekranu odczytuje każde pole sześciocyfrowego kodu logowania według jego pozycji.
- **Czytniki ekranu ogłaszają ładowanie.** Wskaźniki ładowania informują teraz czytnik ekranu, że coś się wczytuje.
- **Łatwiej przeczytasz szerokie tabele.** Tabele przewijane w bok, takie jak panel ocen, wyniki ankiet pulse, udostępnianie zbiorcze i planer nieobecności, pokazują delikatny cień po stronie, gdzie kryją się kolejne kolumny, i przypinają kolumnę z osobą podczas przewijania.
- **Przeczytasz ucięte nazwy w całości.** Gdy imię i nazwisko lub e-mail nie mieści się w karcie lub komórce tabeli, najechanie na nie albo ustawienie fokusu na jego linku pokazuje cały tekst.
- **Wygodna długość wiersza.** Długie teksty, takie jak feedback, cele i notatki 1:1, nie rozciągają się już na całą szerokość dużych ekranów, a akapity unikają kończenia się jednym samotnym słowem.
- **Tryb wysokiego kontrastu Windows.** Kropki statusu, etykiety i oznaczenia dni w planerze nieobecności pozostają widoczne, gdy Windows wymusza kolory wysokiego kontrastu.
- **Drobne usprawnienia.** Na telefonach pasek przeglądarki dopasowuje się do jasnego lub ciemnego motywu aplikacji, a ekran logowania nie przeskakuje już, gdy chowa się pasek adresu. Karty i kafelki pulpitu reagują na fokus z klawiatury i na naciśnięcie, a efekt najechania nie zostaje już po stuknięciu. Strony, które zamierzasz otworzyć, zaczynają się wczytywać, gdy tylko wskażesz ich link w menu.`,
  },
  {
    version: "4.20.1",
    date: "2026-10-29",
    en: `The telemetry panel is easier to use from the keyboard. Opening it from the account menu now moves the focus into the panel, to its "Telemetry" heading, so the next Tab reaches its controls instead of walking through the whole page first. On narrower screens, where the panel covers the page, the page behind it can no longer be reached with Tab while the panel is open. Closing the panel returns the focus to the page, as before, and a panel that was already open when you reload the page leaves the focus where it was.`,
    pl: `Panel telemetrii jest wygodniejszy w obsłudze z klawiatury. Otwarcie go z menu konta przenosi teraz fokus do panelu, na nagłówek "Telemetria", więc kolejne naciśnięcie Tab trafia do jego elementów zamiast najpierw przechodzić przez całą stronę. Na węższych ekranach, gdzie panel zasłania stronę, przy otwartym panelu Tab nie przechodzi już do strony pod nim. Zamknięcie panelu, jak dotąd, zwraca fokus na stronę, a panel otwarty już w chwili przeładowania strony nie przejmuje fokusu.`,
  },
  {
    version: "4.20.0",
    date: "2026-10-28",
    en: `Admins can now watch the app's own vital signs. A new "Telemetry panel" item in the account menu opens a panel beside the page with four sections: Memory (how much of its memory the server uses), Database (connections in use out of the pool, the size of the database and of each feature's data, and how many users, feedbacks, 1:1 meetings, goals, reviews and other records it holds), Requests (how many calls the server answered, how fast, and how many failed or were rate-limited, in total and per API route) and JVM (threads, garbage collection and processor use). Each section has a trend chart for the last 24 hours, 7 days or 90 days, with the exact figures one click away. The server records these figures every five minutes and keeps them for up to 90 days; they describe the server, never people or their content. The panel remembers on this device whether it is open, and only admins can see it.`,
    pl: `Administratorzy/ki mogą teraz śledzić parametry życiowe samej aplikacji. Nowa pozycja "Panel telemetrii" w menu konta otwiera panel obok strony z czterema sekcjami: Pamięć (ile pamięci zużywa serwer), Baza danych (połączenia w użyciu na tle puli, rozmiar bazy i danych każdej funkcji oraz liczba użytkowników, feedbacków, spotkań 1:1, celów, ocen i innych rekordów), Żądania (ile wywołań serwer obsłużył, jak szybko i ile z nich zakończyło się błędem lub limitem, łącznie i dla każdej ścieżki API) oraz JVM (wątki, odśmiecanie pamięci i użycie procesora). Każda sekcja ma wykres trendu z ostatnich 24 godzin, 7 dni lub 90 dni, a dokładne wartości są o jedno kliknięcie dalej. Serwer zapisuje te wartości co pięć minut i przechowuje je do 90 dni; opisują one serwer, nigdy osoby ani ich treści. Panel zapamiętuje na tym urządzeniu, czy jest otwarty, i widzą go tylko administratorzy/ki.`,
  },
  {
    version: "4.19.0",
    date: "2026-10-28",
    en: `Managers can now see every open action item from their 1:1 meetings in one place. A new "Open action items" tab on the 1:1 meetings page lists the unfinished items from your latest meeting with each team member, whether they are yours or the team member's, so nothing has to wait for the next meeting to be remembered. Items with the nearest due date come first, overdue ones are marked "Overdue", and "Open since" shows when an item first appeared. You can filter by owner or team member, open the meeting to resolve an item, or see its history across meetings. On the Dashboard, the open-items count on a team member's card now opens this list for that person.`,
    pl: `Menedżerowie widzą teraz w jednym miejscu wszystkie otwarte zadania ze swoich spotkań 1:1. Nowa zakładka "Otwarte zadania" na stronie spotkań 1:1 pokazuje niezakończone zadania z ostatniego spotkania z każdym członkiem zespołu, zarówno Twoje, jak i członka zespołu, więc o żadnym nie trzeba pamiętać aż do następnego spotkania. Na początku są zadania z najbliższym terminem, przeterminowane są oznaczone "Po terminie", a kolumna "Otwarte od" pokazuje, kiedy zadanie pojawiło się po raz pierwszy. Możesz filtrować według właściciela lub członka zespołu, otworzyć spotkanie, żeby zamknąć zadanie, albo zobaczyć jego historię na kolejnych spotkaniach. Na pulpicie liczba otwartych zadań na karcie członka zespołu otwiera teraz tę listę dla tej osoby.`,
  },
  {
    version: "4.18.2",
    date: "2026-10-14",
    en: `Performance review ratings have new colours. A 3, "Meets expectations", is now a calm grey-green instead of yellow, so the expected result no longer looks like a warning. The scale runs orange (1), yellow (2), grey-green (3), light green (4), green (5) and violet (6, "Exceptional"), each rating in its own colour. The rating pills in tables and on the review page are now pale with dark numbers, so every number is easy to read in both the light and the dark theme, and the rating numbers along the edges of the "Quadrants" view are easier to read too.`,
    pl: `Skala ocen w ocenach okresowych ma nowe kolory. Ocena 3, "Spełnia oczekiwania", jest teraz spokojna, szarozielona zamiast żółtej, więc oczekiwany wynik nie wygląda już jak ostrzeżenie. Skala biegnie od pomarańczowego (1), przez żółty (2), szarozielony (3), jasnozielony (4) i zielony (5), do fioletowego (6, "Poziom wyjątkowy"), a każda ocena ma własny kolor. Znaczniki ocen w tabelach i na stronie oceny są teraz jasne, z ciemną cyfrą, więc każdą ocenę łatwo odczytać zarówno w jasnym, jak i w ciemnym motywie; łatwiej też odczytać numery ocen na krawędziach widoku "Kwadranty".`,
  },
  {
    version: "4.18.1",
    date: "2026-10-14",
    en: `Three small fixes. On a phone, the account menu now lists the tutorials directly under a "Tutorials" heading; the submenu used to cover the menu itself, and tapping it did not open it. The feedback list keeps its table layout on a 1280-pixel laptop screen with the side menu open, instead of turning every feedback into a card. And when you share many documents at once with an end date, part of the batch fails, and you press "Retry" after midnight, the now-past "Until" date is shown with its error so you can pick a new one; before, the retry silently did nothing.`,
    pl: `Trzy drobne poprawki. Na telefonie menu konta pokazuje teraz samouczki bezpośrednio, pod nagłówkiem "Samouczki"; wcześniej podmenu zasłaniało samo menu, a dotknięcie go nie otwierało. Lista feedbacku zachowuje układ tabeli na ekranie laptopa o szerokości 1280 pikseli z otwartym menu bocznym, zamiast zamieniać każdy feedback w kartę. A gdy udostępniasz wiele dokumentów naraz z datą końcową, część partii się nie powiedzie i po północy naciśniesz "Ponów", data "Do dnia", która właśnie minęła, pojawia się z komunikatem błędu, żebyś mógł/mogła wybrać nową; wcześniej ponowienie po cichu nic nie robiło.`,
  },
  {
    version: "4.18.0",
    date: "2026-10-14",
    en: `The activity log now records team-structure changes. Everything an admin does to the structure of teams (creating, renaming and deleting a team, adding and removing members, handing a team to a new manager, and editing the dated membership and manager periods) appears in that admin's own activity log under a new "Team membership" filter, worded with the team and people as they were named at that moment. Each entry links to the team's history page. The log of the person a change concerned does not show it; their own team history is on their "Teams" page, as before. Only changes made from now on are recorded. For integrations: the GraphQL API now exposes team membership and manager history ("Team.memberships", "Team.managerPeriods", "User.teamMemberships" and "User.managedTeamPeriods").`,
    pl: `Dziennik aktywności zapisuje teraz zmiany struktury zespołów. Wszystko, co administrator robi ze strukturą zespołów (tworzenie, zmiana nazwy i usuwanie zespołu, dodawanie i usuwanie członków, przekazanie zespołu nowemu menedżerowi/nowej menedżerce oraz edycja datowanych okresów członkostwa i kierowania), pojawia się w jego własnym dzienniku aktywności pod nowym filtrem "Członkostwo w zespołach", z zespołem i osobami nazwanymi tak, jak nazywali się w tamtej chwili. Każdy wpis prowadzi do strony historii zespołu. Dziennik osoby, której zmiana dotyczyła, jej nie pokazuje; jej własna historia zespołów jest, jak dotąd, na stronie "Zespoły". Zapisywane są tylko zmiany wprowadzone od teraz. Dla integracji: API GraphQL udostępnia teraz członkostwo w zespołach i historię kierowania ("Team.memberships", "Team.managerPeriods", "User.teamMemberships" i "User.managedTeamPeriods").`,
  },
  {
    version: "4.17.0",
    date: "2026-10-14",
    en: `Team membership and team management are now dated. Every team keeps a history of who managed it and who belonged to it, day by day: open a team and use the new "History" button to see the managers as a timeline and every membership period in a table, newest first. Admins can add, correct and delete periods there, including back-dated and future ones; the page explains any conflict, such as overlapping periods or a manager who would also be a member. A person's "Teams" page shows their own team history, past and upcoming periods included, and the teams they managed. The org chart has a new "As of" date: pick any day to see the organization, rosters and managers as they were then, including teams deleted since; "Today" brings you back. Access rights, notifications and reports still follow today's structure only.`,
    pl: `Członkostwo w zespołach i kierowanie zespołami mają teraz daty. Każdy zespół zachowuje historię tego, kto nim kierował i kto do niego należał, dzień po dniu: otwórz zespół i użyj nowego przycisku "Historia", aby zobaczyć menedżerów/ki na osi czasu oraz każdy okres członkostwa w tabeli, od najnowszego. Administratorzy/ki mogą tam dodawać, poprawiać i usuwać okresy, także wsteczne i przyszłe; strona wyjaśnia każdy konflikt, na przykład nakładające się okresy albo menedżera/kę, który/a byłby/aby jednocześnie członkiem/nią zespołu. Strona "Zespoły" danej osoby pokazuje jej własną historię zespołów, wraz z okresami minionymi i przyszłymi, oraz zespoły, którymi zarządzał/a. Struktura organizacji ma nową datę "Stan na": wybierz dowolny dzień, aby zobaczyć organizację, składy i menedżerów/ki takimi, jakimi byli wtedy, także zespoły usunięte od tamtej pory; przycisk "Dziś" przywraca bieżący widok. Uprawnienia, powiadomienia i raporty nadal opierają się wyłącznie na dzisiejszej strukturze.`,
  },
  {
    version: "4.16.0",
    date: "2026-10-13",
    en: `Deactivated accounts are treated the same way everywhere. A gray "Inactive" pill now marks a deactivated person on the manager and team member cards, on the person's details page, on the "Team's performance" rosters and in the org chart, where their box is also shaded. The users list and those card views have a Status filter (Active, Inactive, or cleared for everyone) that starts on "Active", so deactivated people are hidden until you ask for them; documents written with them stay listed as before. People pickers no longer offer deactivated accounts when you create something new — feedback, a 1:1, a goal, a review, days off recorded on someone's behalf, a team member or manager, a share or a succession candidate — while a person already chosen stays shown. Deactivating an account now signs that person out on their next action instead of up to 15 minutes later. A deactivated person receives no notifications or emails, and when an admin reactivates the account they get a notice that they can sign in again.`,
    pl: `Dezaktywowane konta są wszędzie traktowane tak samo. Szara etykieta "Nieaktywny" oznacza teraz dezaktywowaną osobę na kartach osób zarządzających i członków zespołu, na stronie szczegółów osoby, na listach zakładki "Oceny zespołu" i w strukturze organizacji, gdzie jej pole jest dodatkowo wyszarzone. Lista użytkowników i te widoki kart mają filtr statusu ("Aktywny", "Nieaktywny" albo pusty — wszyscy), który domyślnie jest ustawiony na "Aktywny", więc dezaktywowane osoby są ukryte, dopóki ich nie wybierzesz; dokumenty z ich udziałem pozostają na listach jak dotąd. Listy wyboru osób nie proponują już dezaktywowanych kont przy tworzeniu czegoś nowego — feedbacku, spotkania 1:1, celu, oceny, dni wolnych zapisywanych w czyimś imieniu, członka lub osoby zarządzającej zespołem, udostępnienia czy kandydata w planie sukcesji — a osoba już wybrana nadal jest widoczna. Dezaktywacja konta wylogowuje teraz tę osobę przy jej następnej czynności, a nie nawet do 15 minut później. Dezaktywowana osoba nie otrzymuje powiadomień ani e-maili, a gdy administrator ponownie aktywuje konto, dostaje informację, że może się znowu zalogować.`,
  },
  {
    version: "4.15.3",
    date: "2026-10-04",
    en: `The sidebar now brings the active page into view when you open a link or expand the navigation. Dictionary pages near the bottom of the menu no longer leave their selected item hidden behind the pinned footer. Your page position and keyboard focus stay where they were.`,
    pl: `Menu boczne przewija się teraz do aktywnej strony po otwarciu linku lub rozwinięciu nawigacji. Wybrana pozycja słownika na dole menu nie pozostaje już ukryta pod przypiętą stopką. Pozycja strony i fokus klawiatury pozostają bez zmian.`,
  },
  {
    version: "4.15.2",
    date: "2026-10-04",
    en: `Steadier pages while they load. Screens no longer jump as their data arrives: the account menu in the header keeps room for your name from the first moment, so the icons beside it stay put; the list footer (total and page buttons) appears together with the list instead of being pushed down by it; the dashboard tiles and the days-off page reserve the size of what is about to load — on "Days off" the entries list now appears together with the budget card above it, so it is no longer pushed down by a card with several leave pools — and page-header buttons that arrive late, such as "Record days off" for managers, no longer nudge the buttons next to them. Nothing else changes.`,
    pl: `Spokojniejsze strony podczas ładowania. Ekrany nie skaczą już, gdy napływają dane: menu konta w nagłówku od pierwszej chwili rezerwuje miejsce na imię i nazwisko, więc ikony obok niego stoją w miejscu; stopka listy (liczba pozycji i przyciski stron) pojawia się razem z listą, zamiast być spychana w dół; kafelki pulpitu i strona dni wolnych rezerwują rozmiar tego, co za chwilę się wczyta — na stronie "Dni wolne" lista wpisów pojawia się teraz razem z kartą budżetu nad nią, więc nie jest już spychana przez kartę z kilkoma pulami urlopowymi — a przyciski nagłówka strony, które pojawiają się z opóźnieniem, jak "Zapisz dni wolne" dla osób zarządzających, nie przesuwają już sąsiednich przycisków. Nic więcej się nie zmienia.`,
  },
  {
    version: "4.15.1",
    date: "2026-10-04",
    en: `Faster first paint. Every page now appears about a third of a second sooner on a fresh load: the app fetches the page's code before it draws, so the spinner that used to sit between the shell and the content is gone. The first visit after a deploy downloads about 30% less — the app's own files are now 8 instead of 38, the Polish texts load only for people who use Polish, the announcement banner's text renderer loads in the background once the page is idle instead of with the first load, and the calendar styles load with the first date picker. Nothing else changes.`,
    pl: `Szybsze pierwsze wyświetlenie. Każda strona pojawia się teraz około jednej trzeciej sekundy wcześniej przy świeżym wczytaniu: aplikacja pobiera kod strony, zanim ją narysuje, więc zniknął wskaźnik ładowania, który pokazywał się między powłoką a treścią. Pierwsza wizyta po wdrożeniu pobiera około 30% mniej — pliki aplikacji to teraz 8 zamiast 38, polskie teksty wczytują się tylko osobom używającym polskiego, renderer tekstu baneru ogłoszeń wczytuje się w tle, gdy strona jest bezczynna, a nie razem z pierwszym wczytaniem, a style kalendarza wczytują się razem z pierwszym polem daty. Nic innego się nie zmienia.`,
  },
  {
    version: "4.15.0",
    date: "2026-10-04",
    en: `Faster drill-down pages and 1:1 lists. Opening a person's activity, 1:1 meetings, goals, reviews, days off, impact log, succession plans or teams from a card now looks up that one person instead of loading the whole directory first — five requests fewer on every such page, and the same for the manager filter on the "Teams" screen. The "Latest 1:1 only" filter on the 1:1 lists is answered by a new database index and a leaner query: for a manager with many reports it is now about as fast as the plain list (it used to take several times longer). On the pulse "Results" tab each team card is read with fewer queries, and the small trend chart on a card loads when the card scrolls into view — HR's all-teams view starts with a fraction of the requests. Behind the scenes: the users list accepts a repeated "id" filter, and the query budgets in CI pin the new costs.`,
    pl: `Szybsze strony szczegółów i listy 1:1. Otwierając z karty aktywność osoby, jej spotkania 1:1, cele, oceny, dni wolne, dziennik wpływu, plany sukcesji lub zespoły, aplikacja pobiera teraz tylko tę jedną osobę, zamiast najpierw ładować cały katalog — o pięć żądań mniej na każdej takiej stronie, podobnie w filtrze osoby zarządzającej na ekranie "Zespoły". Filtr "Tylko ostatnie spotkania 1:1" na listach 1:1 korzysta z nowego indeksu w bazie i prostszego zapytania: dla osoby zarządzającej wieloma podwładnymi działa teraz niemal tak szybko jak zwykła lista (wcześniej trwał kilka razy dłużej). Na zakładce "Wyniki" pulsu aplikacja odczytuje każdą kartę zespołu mniejszą liczbą zapytań, a mały wykres trendu wczytuje dopiero wtedy, gdy karta pojawi się na ekranie — widok wszystkich zespołów dla HR zaczyna od ułamka dotychczasowych żądań. Pod maską: lista użytkowników przyjmuje powtarzany filtr "id", a budżety zapytań w CI przypinają nowe koszty.`,
  },
  {
    version: "4.14.1",
    date: "2026-10-04",
    en: `Hardening. The server now refuses any request whose body is larger than 4 MiB before reading it in full: it answers "413 Payload Too Large" with the usual problem details and closes the connection, instead of loading the whole payload into memory first, and compressed request bodies are no longer unpacked. Nothing changes in everyday use — the cap is sized for the largest document the app accepts (a 1:1 meeting with every list filled to its limit, a little over 3 MB at worst). Behind the scenes: the limit is configurable and checked at startup (HTTP_MAX_BODY_BYTES), the API contract declares the new status on every operation that takes a body, and the rejection of negative ids inside request bodies is now pinned by tests.`,
    pl: `Wzmocnienie zabezpieczeń. Serwer odrzuca teraz każde żądanie, którego treść przekracza 4 MiB, zanim wczyta ją w całości: odpowiada "413 Payload Too Large" ze standardowym opisem problemu i zamyka połączenie, zamiast najpierw ładować cały ładunek do pamięci, a skompresowanych treści żądań już nie rozpakowuje. W codziennym użyciu nic się nie zmienia — limit uwzględnia największy dokument, jaki przyjmuje aplikacja (spotkanie 1:1 z każdą listą wypełnioną do maksimum, w najgorszym razie nieco ponad 3 MB). Pod maską: limit można skonfigurować i jest sprawdzany przy starcie (HTTP_MAX_BODY_BYTES), kontrakt API deklaruje nowy status na każdej operacji przyjmującej treść, a odrzucanie ujemnych identyfikatorów w treści żądań jest teraz przypięte testami.`,
  },
  {
    version: "4.14.0",
    date: "2026-10-04",
    en: `Faster pages for large teams. The "Team's performance" tab and the dashboard's "My subordinates" cards now load the latest 1:1 and review of each person in a handful of database queries instead of one per person — for a manager with hundreds of reports the roster is several times faster. The pulse "Trend" and HR's all-teams "Results" screen read every survey cycle at once instead of one cycle at a time. The org chart fetches the whole organization in a few requests instead of one per team. Behind the scenes: the browser now caches the app's own files between visits and re-checks only the page shell, the server runs with the full JIT compiler for more headroom under load, and API responses are marked as never cacheable.`,
    pl: `Szybsze strony dla dużych zespołów. Zakładka "Oceny zespołu" i karty "Moi podwładni" na pulpicie wczytują ostatnie 1:1 i ocenę każdej osoby kilkoma zapytaniami do bazy zamiast jednym na osobę — dla osoby zarządzającej setkami podwładnych lista działa kilka razy szybciej. "Trend" pulsu i ekran "Wyniki" dla HR ze wszystkimi zespołami odczytują wszystkie cykle ankiety naraz, a nie po jednym. Struktura organizacji pobiera całą organizację kilkoma żądaniami zamiast jednego na zespół. Pod maską: przeglądarka zapamiętuje teraz pliki samej aplikacji między wizytami i sprawdza tylko powłokę strony, serwer działa z pełnym kompilatorem JIT, co daje większy zapas wydajności pod obciążeniem, a odpowiedzi API są oznaczone jako niepodlegające buforowaniu.`,
  },
  {
    version: "4.13.0",
    date: "2026-10-03",
    en: `Several list filters now accept more than one value. Pick any number of statuses on the feedback, goals, team KPIs, performance reviews and "Shared" lists; several teams on the team members cards, the "Feature flags" table, the team KPIs list (its team filter is now a team picker instead of a text box) and the auditor's all-teams days-off calendar; and several types on the days-off list — "All paid", single paid pools and "Unpaid" in any combination. On "Team's performance" and the career pyramid, the team, career path, specialization and seniority filters work the same way. A list shows the rows matching any of the picked values. Filters saved before this version start out empty once. Behind the scenes: the API accepts a repeated query key as "any of" for these filters, and the HR audit record of a team-narrowed view now lists the team ids as text (for example "3,7").`,
    pl: `Kilka filtrów list przyjmuje teraz więcej niż jedną wartość. Możesz wybrać dowolną liczbę statusów na listach feedbacku, celów, KPI zespołów, ocen okresowych i "Udostępnione"; kilka zespołów na kartach członków zespołu, w tabeli "Flagi funkcji", na liście KPI zespołów (jej filtr zespołu jest teraz listą wyboru zamiast pola tekstowego) i w audytorskim kalendarzu dni wolnych wszystkich zespołów; oraz kilka typów na liście dni wolnych — "Wszystkie płatne", pojedyncze pule płatne i "Bezpłatne" w dowolnym zestawieniu. Na zakładce "Oceny zespołu" i w piramidzie kariery tak samo działają filtry zespołu, ścieżki kariery, specjalizacji i poziomu. Lista pokazuje wiersze pasujące do dowolnej z wybranych wartości. Filtry zapisane przed tą wersją jednorazowo zaczynają od pustego wyboru. Pod maską: API traktuje powtórzony parametr zapytania jako "dowolną z wartości" dla tych filtrów, a zapis audytu HR widoku zawężonego do zespołów podaje identyfikatory zespołów jako tekst (np. "3,7").`,
  },
  {
    version: "4.12.1",
    date: "2026-10-03",
    en: `Small fixes after a review of the sharing screens. The "Shared with you by ..." note is now announced politely by screen readers instead of interrupting them. On the mass-share lists, the "Inactive" marker now looks the same as everywhere else, and a person's team badges are links to the team page. Behind the scenes: the mail server port setting is now validated at startup, the sign-in history clean-up runs in small batches, and the app container reports its health in the local Docker setup.`,
    pl: `Drobne poprawki po przeglądzie ekranów udostępniania. Informacja "... udostępnił/a Ci ten dokument" jest teraz odczytywana przez czytniki ekranu łagodnie, bez przerywania. Na listach masowego udostępniania znacznik "Nieaktywny" wygląda tak samo jak w pozostałych miejscach, a odznaki zespołów przy osobie są linkami do strony zespołu. Pod maską: ustawienie portu serwera poczty jest teraz sprawdzane przy starcie, czyszczenie historii logowań działa małymi partiami, a kontener aplikacji zgłasza swój stan w lokalnym środowisku Docker.`,
  },
  {
    version: "4.12.0",
    date: "2026-10-03",
    en: `Pulse survey results can now be shared, read-only. Each team card on the pulse "Results" tab has a "Share" button whenever you can see that team's results yourself, as a member or as a manager. People you share with find the team in the new "Shared with me" view, and the share stays up to date as new survey cycles close, until its end date or until it is withdrawn. They see at most what you see: a cycle you didn't take part in stays closed to them, small groups stay hidden as before, and comments pass on only if you can read them and never to someone who answered that survey for the team. Because of that, the people you share with can tell which cycles you took part in; the Share dialog says so. The team's manager and the managers above them see and can withdraw every share of their team's results.`,
    pl: `Wyniki ankiet pulsu można teraz udostępniać — tylko do odczytu. Każda karta zespołu na zakładce "Wyniki" ma przycisk "Udostępnij", gdy sam/a widzisz wyniki tego zespołu, jako członek/członkini lub osoba zarządzająca. Osoby, którym udostępnisz wyniki, znajdą zespół w nowym widoku "Udostępnione mi", a udostępnienie pozostaje aktualne, gdy zamykają się kolejne cykle ankiety, aż do daty końcowej lub wycofania. Widzą co najwyżej to, co Ty: cykl, w którym nie brałeś/aś udziału, pozostaje dla nich zamknięty, małe grupy są ukryte jak dotąd, a komentarze trafiają do nich tylko wtedy, gdy sam/a możesz je czytać, i nigdy do osoby, która odpowiadała w ankiecie tego zespołu. Dlatego osoby, którym udostępnisz wyniki, mogą rozpoznać, w których cyklach brałeś/aś udział — okno udostępniania o tym informuje. Osoba zarządzająca zespołem i osoby nad nią widzą i mogą wycofać każde udostępnienie wyników swojego zespołu.`,
  },
  {
    version: "4.11.0",
    date: "2026-10-03",
    en: `Days-off calendars can now be shared, read-only. In the days-off calendar, a Share icon next to a person lets you share their calendar with a colleague, open-ended or until a date; you can share your own calendar, and managers can share the calendars of everyone in their reporting line. To share many at once, use "Share calendars…" on the "My team" tab: pick people by team, manager, career path, specialization or seniority, press "Select all matching", and choose up to 20 recipients. Recipients find the people in the new "Shared with me" view of their days-off calendar, and it stays up to date, future absences included. They see absences the way teammates do, so the type of leave and the remaining days stay private. Each person sees and can withdraw every share of their own calendar.`,
    pl: `Kalendarze dni wolnych można teraz udostępniać — tylko do odczytu. W kalendarzu dni wolnych ikona udostępniania przy osobie pozwala udostępnić jej kalendarz koledze lub koleżance, bezterminowo albo do wybranej daty; możesz udostępnić własny kalendarz, a osoby zarządzające — kalendarze wszystkich osób w swojej linii raportowania. Aby udostępnić wiele naraz, użyj przycisku "Udostępnij kalendarze…" na zakładce "Mój zespół": wybierz osoby według zespołu, osoby przełożonej, ścieżki kariery, specjalizacji lub poziomu, kliknij "Zaznacz wszystkie pasujące" i wybierz do 20 odbiorców. Odbiorcy znajdą te osoby w nowym widoku "Udostępnione mi" w swoim kalendarzu dni wolnych, który pozostaje aktualny, także dla przyszłych nieobecności. Widzą nieobecności tak jak osoby z zespołu, więc rodzaj urlopu i pozostałe dni pozostają prywatne. Każda osoba widzi i może wycofać każde udostępnienie swojego kalendarza.`,
  },
  {
    version: "4.10.0",
    date: "2026-10-02",
    en: `Managers can now share several performance reviews at once. On the "Team's performance" tab, the new "Share reviews…" button opens a list of everyone in your reporting line for the selected period, including the people in your reports' teams. Narrow it down by team, manager, career path, specialization, seniority, review status or overall rating, press "Select all matching", then pick up to 20 recipients and, optionally, an end date. Each recipient gets one notification for the whole set, and every review becomes an ordinary read-only share that you can withdraw one by one. People whose review you can't share (no review in that period, or another manager's draft) stay on the list, greyed out, with the reason.`,
    pl: `Osoby zarządzające mogą teraz udostępnić kilka ocen okresowych naraz. Na zakładce "Oceny zespołu" nowy przycisk "Udostępnij oceny…" otwiera listę wszystkich osób w Twojej linii raportowania dla wybranego okresu, także tych z zespołów Twoich podwładnych. Zawęź ją według zespołu, osoby przełożonej, ścieżki kariery, specjalizacji, poziomu, statusu oceny lub oceny ogólnej, kliknij "Zaznacz wszystkie pasujące", a potem wybierz do 20 odbiorców i, jeśli chcesz, datę końcową. Każdy odbiorca dostaje jedno powiadomienie o całym zestawie, a każda ocena staje się zwykłym udostępnieniem tylko do odczytu, które możesz wycofać pojedynczo. Osoby, których oceny nie możesz udostępnić (brak oceny w tym okresie albo szkic innej osoby zarządzającej), pozostają na liście jako wyszarzone, z podanym powodem.`,
  },
  {
    version: "4.9.0",
    date: "2026-10-02",
    en: `A new "My activity" screen in the menu lists what you did, in order: your changes to feedback, 1:1 meetings, goals, team KPIs, performance reviews, impact log entries and succession plans, the documents you shared or stopped sharing, your days-off and career-position actions, and your sign-ins and sign-outs. Filter it by area and by date. Managers can open a report's activity log from the person card ("Activity"): it shows only the entries about documents the manager could read themselves — a report's draft goal or review, or a feedback not delivered to you, never appears. HR auditors can open anyone's log from the Audit section on the person's details page and see every entry; that access is recorded. The log shows what happened, never the text of a document, comment or rating. It builds on the history documents already keep, so it reaches back as far as they do — but days-off and career-position actions and sign-ins are recorded only from this version on, and the sign-in history is kept for 90 days.`,
    pl: `Nowy ekran "Moja aktywność" w menu pokazuje po kolei to, co zrobiłeś/aś: Twoje zmiany w feedbacku, spotkaniach 1:1, celach, KPI zespołów, ocenach okresowych, wpisach w dzienniku wpływu i planach sukcesji, dokumenty, które udostępniłeś/aś lub przestałeś/aś udostępniać, Twoje działania dotyczące dni wolnych i historii kariery oraz logowania i wylogowania. Możesz filtrować go po obszarze i dacie. Menedżerowie/ki mogą otworzyć dziennik aktywności podwładnego/ej z karty osoby ("Aktywność"): widać w nim tylko wpisy dotyczące dokumentów, które menedżer/ka sam/a mógł/mogła przeczytać — szkic celu lub oceny podwładnego/ej czy feedback niedostarczony Tobie nigdy się tam nie pojawia. Audytorzy/ki HR mogą otworzyć dziennik dowolnej osoby z sekcji Audyt na stronie jej szczegółów i widzą wszystkie wpisy; ten dostęp jest zapisywany. Dziennik pokazuje, co się wydarzyło, nigdy treści dokumentu, komentarza ani oceny. Opiera się na historiach, które dokumenty już prowadzą, więc sięga tak daleko wstecz jak one — ale działania dotyczące dni wolnych i historii kariery oraz logowania są zapisywane dopiero od tej wersji, a historia logowań jest przechowywana przez 90 dni.`,
  },
  {
    version: "4.8.0",
    date: "2026-10-02",
    en: `You can now share a document with a colleague, read-only. Feedback, 1:1 meetings, goals, performance reviews, team KPIs, impact log entries and succession plans each have a new "Share" button on their view screen: pick one or more people, optionally set an end date, and they can read exactly what you can read — never edit it. They get a notification (and an email, if they have those on) with a link straight to the document, and the page tells them it was shared with them and by whom. A new "Shared" screen in the menu lists everything shared with you and everything you shared with others; you can withdraw an active share from there or from the document's Share dialog, and the person is notified. The author of a document — for example the provider of a feedback — sees every share of it and can withdraw any of them. A share works only as long as the person who made it could still open the document themselves: if they leave the chain, lose their part in the document or are deactivated, it stops working on its own, and a share with an end date stops at the end of that day. Shared documents cannot be shared onward, and the HR auditor role alone does not let anyone share. Days-off entries are not shareable yet.`,
    pl: `Możesz teraz udostępnić dokument koledze lub koleżance — tylko do odczytu. Feedback, spotkania 1:1, cele, oceny okresowe, KPI zespołów, wpisy w dzienniku wpływu i plany sukcesji mają na ekranie podglądu nowy przycisk "Udostępnij": wybierasz jedną lub więcej osób, opcjonalnie ustawiasz datę końcową, a te osoby mogą czytać dokładnie to, co Ty — bez możliwości edycji. Dostają powiadomienie (a także e-mail, jeśli je mają włączone) z linkiem prosto do dokumentu, a strona informuje, że dokument został im udostępniony i przez kogo. Nowy ekran "Udostępnione" w menu pokazuje wszystko, co udostępniono Tobie, i wszystko, co Ty udostępniłeś/aś innym; aktywne udostępnienie możesz tam wycofać albo z okna "Udostępnij" przy dokumencie, a ta osoba dostanie powiadomienie. Autor/ka dokumentu — na przykład wystawiający feedback — widzi wszystkie udostępnienia swojego dokumentu i może wycofać każde z nich. Udostępnienie działa tylko dopóki osoba, która je utworzyła, sama może otworzyć dokument: jeśli wypadnie z łańcucha zarządzania, straci swoją rolę w dokumencie albo zostanie dezaktywowana, udostępnienie przestaje działać samo, a to z datą końcową wygasa z końcem tego dnia. Udostępnionego dokumentu nie można udostępnić dalej, a sama rola audytora HR nie pozwala nikomu udostępniać. Wpisy dni wolnych nie są jeszcze udostępniane.`,
  },
  {
    version: "4.7.1",
    date: "2026-09-30",
    en: `Behind the scenes: when the database stops answering, Lettuce now reports an error within about 20 seconds instead of leaving pages loading indefinitely, and a single dropped database connection is replaced before it is used instead of failing a request. Long-running database statements are stopped after 30 seconds. On Kubernetes, only the front door can reach the application and only the application can reach its database.`,
    pl: `Zmiany techniczne: gdy baza danych przestaje odpowiadać, Lettuce zgłasza teraz błąd w ciągu około 20 sekund, zamiast pozostawiać strony w nieskończonym ładowaniu, a pojedyncze zerwane połączenie z bazą zastępuje nowym, zanim go użyje, więc przez nie żadne żądanie nie kończy się już błędem. Lettuce przerywa też polecenia bazy danych trwające dłużej niż 30 sekund. W Kubernetesie do aplikacji dociera tylko ruch z bramy wejściowej, a do bazy danych tylko sama aplikacja.`,
  },
  {
    version: "4.7.0",
    date: "2026-09-30",
    en: `The days-off calendar now shows which day is today: today's column header is highlighted and thin lines run down the column, while every day off in it stays exactly as visible as on any other day. The legend explains the mark, and hovering the header says "Today". The date pickers' calendars highlight today too.`,
    pl: `Kalendarz dni wolnych pokazuje teraz, który dzień jest dzisiaj: wyróżnia nagłówek dzisiejszej kolumny i prowadzi wzdłuż niej cienkie linie, a każdy dzień wolny w tej kolumnie widać tak samo dobrze jak w każdy inny dzień. Legenda objaśnia to oznaczenie, a po najechaniu na nagłówek pojawia się podpowiedź "Dzisiaj". Kalendarze w polach wyboru daty także wyróżniają dzisiejszy dzień.`,
  },
  {
    version: "4.6.0",
    date: "2026-09-30",
    en: `"Back" and "Cancel" now take you back to where you actually came from. Open a person from a list, a dashboard tab or a team page, or a team from a badge, the org chart or My teams, and the "Back to ..." link returns you to that same page, on the same tab, and names it, instead of dropping you on a default list. Team pages remember their own origin too, so going from the org chart or My teams to a team, then to a person, a feedback list or the team's KPIs, and back again retraces every step. "Cancel" on a new feedback, goal, 1:1, impact log entry, succession plan, team KPI or days off screen returns you to the tab you clicked "New" from, and "Provide feedback" on the Users list returns you to Users. An existing feedback opened from a duplicate warning now returns you to where you were before you started filling in the form. Links that try to send you to another website are ignored, as before, and now also in several more disguised forms.`,
    pl: `Przyciski "Powrót" i "Anuluj" prowadzą teraz tam, skąd naprawdę przyszedłeś/przyszłaś. Gdy otworzysz osobę z listy, z zakładki pulpitu lub ze strony zespołu, albo zespół ze znacznika, ze struktury organizacji lub z "Moich zespołów", link "Powrót do ..." zabiera Cię na tę samą stronę i zakładkę oraz podaje jej nazwę, zamiast rzucać Cię na domyślną listę. Strony zespołów pamiętają też własne pochodzenie, więc droga ze struktury organizacji lub "Moich zespołów" do zespołu, potem do osoby, listy feedbacku albo wskaźników KPI zespołu i z powrotem wraca dokładnie tą samą trasą. "Anuluj" na ekranie nowego feedbacku, celu, spotkania 1:1, wpisu w dzienniku wpływu, planu sukcesji, wskaźnika KPI zespołu lub urlopu zabiera Cię do zakładki, na której kliknąłeś/kliknęłaś "Nowy", a "Wystaw feedback" na liście użytkowników wraca do użytkowników. Z istniejącego feedbacku otwartego z ostrzeżenia o duplikacie wracasz teraz tam, skąd przyszedłeś/przyszłaś przed jego wypełnieniem. Lettuce nadal ignoruje linki, które próbują przenieść Cię na inną stronę internetową, a teraz rozpoznaje też kilka kolejnych zamaskowanych postaci takich linków.`,
  },
  {
    version: "4.5.2",
    date: "2026-09-30",
    en: `Security hardening behind the scenes. Sign-in tokens without a unique identifier are no longer accepted, so every session can always be ended by signing out. Sign-in rate limits can no longer be sidestepped behind proxies that add their own forwarding header, and an invalid forwarded port no longer causes an error. Lockout and code-expiry settings now reject values that would silently switch them off. Server libraries with published security advisories were updated, and every change to the server's libraries is now checked against the advisory database automatically.`,
    pl: `Zmiany techniczne wzmacniające bezpieczeństwo. Lettuce nie akceptuje już tokenów logowania bez unikalnego identyfikatora, więc każdą sesję zawsze można zakończyć wylogowaniem. Limitów prób logowania nie da się już obejść za serwerami proxy, które dodają własny nagłówek przekierowania, a nieprawidłowy przekazany port nie powoduje już błędu. Ustawienia blokady konta i ważności kodów odrzucają teraz wartości, które po cichu by je wyłączały. Zaktualizowaliśmy biblioteki serwera z opublikowanymi ostrzeżeniami bezpieczeństwa, a każda zmiana w bibliotekach serwera jest teraz automatycznie sprawdzana w bazie ostrzeżeń.`,
  },
  {
    version: "4.5.1",
    date: "2026-09-30",
    en: `Behind the scenes: Microsoft Teams notifications are now sent without tying up the server while Microsoft is slow or unreachable, so the rest of Lettuce, emails included, stays responsive during a Teams outage. The database driver and the build tooling were updated as well.`,
    pl: `Zmiany techniczne: Lettuce wysyła teraz powiadomienia w Microsoft Teams bez blokowania serwera, gdy Microsoft odpowiada wolno lub jest niedostępny, więc reszta aplikacji, w tym e-maile, działa sprawnie także podczas awarii Teams. Zaktualizowaliśmy też sterownik bazy danych i narzędzia do budowania aplikacji.`,
  },
  {
    version: "4.5.0",
    date: "2026-09-25",
    en: `Notifications can now reach you in Microsoft Teams too. Once your organization connects Lettuce to Teams and an administrator turns on "Microsoft Teams notifications" for you, a new "Microsoft Teams" column appears in your notification preferences, and each notification you leave on there arrives as a direct message from the Lettuce app in Teams. As with in-app and email, you choose per type what comes through; security notices such as a password change always do. Administrators: the setup needs a Teams app registered by your Microsoft 365 administrator, and nothing changes until it is configured.`,
    pl: `Powiadomienia mogą teraz docierać do Ciebie także w Microsoft Teams. Gdy Twoja organizacja połączy Lettuce z Teams, a administrator włączy dla Ciebie "Powiadomienia w Microsoft Teams", w ustawieniach powiadomień pojawi się nowa kolumna "Microsoft Teams", a każde pozostawione tam powiadomienie trafi do Ciebie jako wiadomość bezpośrednia od aplikacji Lettuce w Teams. Tak jak w przypadku powiadomień w aplikacji i e-maili, sam/a wybierasz, które typy mają docierać; powiadomienia o bezpieczeństwie, takie jak zmiana hasła, docierają zawsze. Administratorzy: konfiguracja wymaga aplikacji Teams zarejestrowanej przez administratora Microsoft 365, a do tego czasu nic się nie zmienia.`,
  },
  {
    version: "4.4.1",
    date: "2026-09-24",
    en: `The quick app tour no longer comes back after you skip it for a tutorial. If you started a feature tutorial while the tour was still running at your first sign-in, the tour used to start again the next time you signed in; now it counts as seen. You can still replay it at any time.`,
    pl: `Szybki przegląd aplikacji nie wraca już, gdy przerwiesz go samouczkiem. Jeśli przy pierwszym logowaniu uruchomiłeś/aś samouczek funkcji, zanim przegląd się skończył, przegląd startował ponownie przy następnym logowaniu; teraz liczy się jako obejrzany. Nadal możesz go odtworzyć w dowolnej chwili.`,
  },
  {
    version: "4.4.0",
    date: "2026-09-24",
    en: `Every guided walkthrough is now one click away from anywhere: your account menu has a new "Tutorials" list with the "Quick app tour" and each feature's "How … works" tutorial. Picking one from any page opens that feature and starts the walkthrough. The list shows only the tutorials for areas you can use.`,
    pl: `Każdy przewodnik jest teraz o jedno kliknięcie od Ciebie, z dowolnego miejsca: menu konta ma nową listę "Samouczki" z pozycją "Szybki przegląd aplikacji" i samouczkiem każdej funkcji. Gdy wybierzesz jeden z nich na dowolnej stronie, aplikacja otworzy tę funkcję i uruchomi samouczek. Lista pokazuje tylko samouczki obszarów, z których możesz korzystać.`,
  },
  {
    version: "4.3.1",
    date: "2026-09-24",
    en: `Status pills in tables no longer break in the middle of a word. In the "Team's performance" table on narrower screens, "Published" and "Calibration" used to split over two lines; the Status column now grows to fit the whole word, and a longer label such as "No review yet" wraps only between words.`,
    pl: `Etykiety statusu w tabelach nie dzielą już słów w połowie. W tabeli "Oceny zespołu" na węższych ekranach "Opublikowana" i "Kalibracja" rozpadały się na dwie linie; kolumna statusu poszerza się teraz, by zmieścić całe słowo, a dłuższa etykieta, taka jak "Brak oceny", zawija się tylko między słowami.`,
  },
  {
    version: "4.3.0",
    date: "2026-09-24",
    en: `HR can now see team performance for everyone: the "Team's performance" tab on the Performance page is available to HR, with a new "Everyone (auditor)" reports scope that lists every active user and their review for the chosen period, read-only. HR who also manage a team keep their own direct and all-reports scopes. On Pulse surveys, the "Participation" tab has a team picker, so HR and managers can look at one team at a time instead of one long list.`,
    pl: `HR widzi teraz wyniki zespołów dla wszystkich: zakładka "Oceny zespołu" na stronie "Oceny okresowe" jest dostępna dla HR, z nowym zakresem "Wszyscy (audytor)", który pokazuje każdego aktywnego użytkownika i jego ocenę w wybranym okresie, tylko do odczytu. Osoby z HR, które same zarządzają zespołem, zachowują swoje zakresy bezpośrednich i wszystkich podwładnych. W ankietach pulsu zakładka "Udział" ma wybór zespołu, więc HR i przełożeni mogą przeglądać jeden zespół naraz zamiast jednej długiej listy.`,
  },
  {
    version: "4.2.0",
    date: "2026-09-24",
    en: `The 1:1 meetings list has a new "Latest 1:1 only" filter on every tab: it shows just the most recent meeting of each manager and report pair. The 1:1 edit page has a "New 1:1" button that starts the next meeting with the same person, already selected; if you have unsaved changes, it asks first whether to save or discard them.`,
    pl: `Lista spotkań 1:1 ma nowy filtr "Tylko ostatnie spotkania 1:1" na każdej zakładce: pokazuje wyłącznie najnowsze spotkanie każdej pary przełożony i podwładny. Na stronie edycji spotkania 1:1 pojawił się przycisk "Nowe 1:1", który zaczyna kolejne spotkanie z tą samą, już wybraną osobą; jeśli masz niezapisane zmiany, najpierw pyta, czy je zapisać, czy odrzucić.`,
  },
  {
    version: "4.1.1",
    date: "2026-09-24",
    en: `Person cards show the last review's status as a coloured dot before the review period, so the "Last review" line no longer breaks onto two lines in the two-column card layout; hover or focus the dot to see the status name. The team pyramid's distribution chart now lists career paths, specializations and seniority levels in their dictionary order instead of by headcount.`,
    pl: `Karty osób pokazują status ostatniej oceny jako kolorową kropkę przed okresem oceny, więc wiersz "Ostatnia ocena" nie łamie się już na dwie linie w dwukolumnowym układzie karty; najedź na kropkę lub ustaw na niej fokus, żeby zobaczyć nazwę statusu. Wykres rozkładu w piramidzie zespołu pokazuje teraz ścieżki kariery, specjalizacje i poziomy seniority w kolejności ze słownika, a nie według liczby osób.`,
  },
  {
    version: "4.1.0",
    date: "2026-09-24",
    en: `Added a seeded HR demo account (hr@lettuce.local, password changeme) — a relationship-less auditor with the HR role only, no admin rights, no team and no reports, so the audit features are reachable in the demo without minting a throwaway user. The local and demo stacks create this account automatically; a production deployment never creates it, and removes it if a development database carried it over.`,
    pl: `Dodaliśmy przykładowe konto HR (hr@lettuce.local, hasło changeme) — audytora bez żadnych relacji, wyłącznie z rolą HR, bez uprawnień administratora, bez zespołu i bez podwładnych, dzięki czemu funkcje audytu są dostępne w wersji demonstracyjnej bez tworzenia tymczasowego użytkownika. Środowisko lokalne i demonstracyjne tworzy to konto automatycznie; w środowisku produkcyjnym aplikacja go nie tworzy i usuwa je, jeśli trafiło tam z bazy deweloperskiej.`,
  },
  {
    version: "4.0.4",
    date: "2026-09-23",
    en: `The mass import results table gives the one-time passwords enough room: each password, its show button and "Copy" now sit on one line, and the narrow line-number column no longer takes an equal share.`,
    pl: `Tabela wyników masowego importu daje jednorazowym hasłom wystarczająco dużo miejsca: hasło, przycisk pokazania i "Skopiuj" mieszczą się teraz w jednej linii, a wąska kolumna numeru wiersza nie zajmuje już takiej samej szerokości jak pozostałe.`,
  },
  {
    version: "4.0.3",
    date: "2026-09-23",
    en: `Fixed a rare mix-up: saving notification preferences from two open tabs at the same moment no longer mixes the two saves together — the last one now always wins. Behind the scenes, the API also rejects a save that lists the same notification type and channel twice, instead of quietly ignoring the duplicate.`,
    pl: `Naprawiliśmy rzadki błąd: zapisywanie preferencji powiadomień z dwóch otwartych kart w tej samej chwili nie miesza już obu zapisów — teraz zawsze obowiązuje ostatni z nich. W tle API odrzuca też zapis, który zawiera dwukrotnie tę samą parę typu powiadomienia i kanału, zamiast po cichu ignorować duplikat.`,
  },
  {
    version: "4.0.2",
    date: "2026-09-23",
    en: `Behind-the-scenes housekeeping: the lifecycle diagrams on feedback, goal, team KPI and performance review pages now share one drawing component, the server's startup log no longer prints the full database address, and the API description names its "include indirect reports" option once instead of thirteen times. Nothing you see changes.`,
    pl: `Porządki za kulisami: diagramy cyklu życia na stronach informacji zwrotnych, celów, wskaźników KPI zespołu i ocen okresowych korzystają teraz z jednego wspólnego komponentu, dziennik startowy serwera nie wypisuje już pełnego adresu bazy danych, a opis API definiuje opcję "uwzględnij podwładnych pośrednich" raz zamiast trzynaście razy. Nic, co widzisz, się nie zmienia.`,
  },
  {
    version: "4.0.1",
    date: "2026-09-22",
    en: `Housekeeping for the days-off list and calendar: a malformed audit request now gets the same "invalid request" answer for everyone, whatever their role. Nothing you see changes.`,
    pl: `Porządki w liście i kalendarzu dni wolnych: niepoprawne zapytanie audytowe dostaje teraz tę samą odpowiedź "nieprawidłowe zapytanie" niezależnie od roli pytającego. Nic, co widzisz, się nie zmienia.`,
  },
  {
    version: "4.0.0",
    date: "2026-09-22",
    en: `You now decide what reaches you and how. The account menu's "Notification preferences" (replacing "Email notifications") lists every kind of notification, grouped by area, each with its own in-app and email switch — turn off the ones you don't want, on either channel, independently. Section shortcuts turn a whole group on or off at once, and the "Send me emails" master switch from before still governs the email column overall. The security receipt for a password change always stays on.`,
    pl: `Teraz Ty decydujesz, co i jak do Ciebie dociera. "Preferencje powiadomień" w menu konta (dawniej "Powiadomienia e-mail") pokazują każdy rodzaj powiadomienia, pogrupowany według obszaru, z osobnym przełącznikiem dla aplikacji i dla e-maila — możesz wyłączyć to, czego nie chcesz, niezależnie na każdym kanale. Skróty przy każdej sekcji włączają lub wyłączają całą grupę naraz, a dotychczasowy główny przełącznik "Wysyłaj mi e-maile" nadal steruje całą kolumną e-mail. Potwierdzenie zmiany hasła jest zawsze włączone.`,
  },
  {
    version: "3.25.4",
    date: "2026-09-22",
    en: `Maintenance release. If you sign in with an email address longer than any account can have, you now see a clear message instead of a server error. Behind the scenes, we keep the server's building blocks in step more strictly, and a few internal checks now share one implementation. Nothing else changes in how the app looks or works.`,
    pl: `Wydanie porządkowe. Gdy logujesz się adresem e-mail dłuższym, niż może mieć jakiekolwiek konto, zobaczysz teraz jasny komunikat zamiast błędu serwera. Za kulisami ściślej pilnujemy zgodności elementów składowych serwera, a kilka wewnętrznych kontroli korzysta teraz z jednej wspólnej implementacji. Poza tym nic się nie zmienia w wyglądzie ani działaniu aplikacji.`,
  },
  {
    version: "3.25.3",
    date: "2026-09-22",
    en: `Notifications work again on installations upgraded from an older version. The bell showed no count and opened onto an error, because days-off notifications created before the approval step was removed were stored in a form this version no longer recognized. Those older notices now read in the current wording, and an unrecognizable notice can never again take the whole list down with it.`,
    pl: `Powiadomienia znowu działają w instalacjach zaktualizowanych ze starszej wersji. Dzwonek nie pokazywał licznika i otwierał się z błędem, ponieważ powiadomienia o dniach wolnych zapisane przed usunięciem kroku akceptacji miały postać, której ta wersja już nie rozpoznaje. Starsze powiadomienia są teraz opisane w obecnym brzmieniu, a nierozpoznane powiadomienie nie jest już w stanie zepsuć całej listy.`,
  },
  {
    version: "3.25.2",
    date: "2026-09-22",
    en: `A 1:1 meeting's action items are a proper table again, on every screen — the read-only meeting document had been showing them one stacked card per item, the layout meant for a phone. The "Mass import" results table is fixed the same way.`,
    pl: `Zadania w notatce ze spotkania 1:1 znowu tworzą normalną tabelę, na każdym ekranie — dotąd widok spotkania pokazywał każde zadanie jako osobną kartę, czyli w układzie przeznaczonym na telefon. Tak samo poprawiona jest tabela wyników "Importu masowego".`,
  },
  {
    version: "3.25.1",
    date: "2026-09-21",
    en: `The "Team's performance" table shows its rating values again — the coloured boxes had become too narrow for their digits, so they rendered empty.`,
    pl: `Tabela na karcie "Oceny zespołu" znowu pokazuje wartości ocen — kolorowe pola zrobiły się za wąskie na cyfry i renderowały się puste.`,
  },
  {
    version: "3.25.0",
    date: "2026-09-21",
    en: `HR auditors can now see the whole organization's days off in the calendar — a new "All teams" scope on the Days off calendar, optionally narrowed to one team, showing everyone who is off that month.`,
    pl: `Audytorzy/audytorki HR mogą teraz zobaczyć wszystkie dni wolne w całej organizacji w kalendarzu — nowy zakres "Wszystkie zespoły" w kalendarzu dni wolnych, opcjonalnie zawężony do jednego zespołu, pokazujący wszystkich, którzy mają wolne w tym miesiącu.`,
  },
  {
    version: "3.24.0",
    date: "2026-09-21",
    en: `HR auditors can now open any team's KPIs — a new "All teams" tab on Team KPIs and a Team KPIs link on a team's page. They can also see the paid-leave budget behind the corrections they audit, and pick an explicit "All teams" scope in Pulse Results and Trend.`,
    pl: `Audytorzy/audytorki HR mogą teraz otwierać KPI każdego zespołu — nowa zakładka "Wszystkie zespoły" na stronie KPI zespołów i link KPI zespołu na stronie zespołu. Mogą również zobaczyć budżet płatnych dni stojący za poprawkami, które audytują, i wybrać osobny zakres "Wszystkie zespoły" w wynikach i trendach pulsu.`,
  },
  {
    version: "3.23.0",
    date: "2026-09-21",
    en: `A shorter welcome tour — the guided tour now just walks the menu: one short stop per item on the left, then the icons at the top, without opening any page. Every feature page keeps its own "How … works" walkthrough for the details. Replay the tour any time from the help icon.`,
    pl: `Krótszy przewodnik powitalny — przewodnik przechodzi teraz tylko po menu: jeden krótki przystanek przy każdej pozycji po lewej, potem ikony u góry, bez otwierania żadnej strony. Każda strona funkcji zachowuje własny przewodnik "Jak działa…" ze szczegółami. Przewodnik możesz odtworzyć w każdej chwili z ikony pomocy.`,
  },
  {
    version: "3.22.0",
    date: "2026-09-21",
    en: `How succession plans work — a short guided walkthrough from the Succession plans page: what a plan records (the seat, role criticality, retention risk, bench depth and loss impact), your plans and their filters, your subordinates' plans with the Reports scope, the New plan form, how nominations work (readiness, one Primary, competency gaps, development action items), the Review screen with Complete review and Close plan, who can read a plan, and the Succession plan button on the My subordinates cards. It only looks around — nothing is created or changed.`,
    pl: `Jak działają plany sukcesji — krótki przewodnik uruchamiany ze strony Plany sukcesji: co zawiera plan (stanowisko, krytyczność roli, ryzyko odejścia, docelową głębokość ławki i skutki utraty), Twoje plany i ich filtry, plany Twoich podwładnych z zakresem Podwładni, formularz Nowy plan, jak działają nominacje (poziom gotowości, jedna Główna, luki kompetencyjne, działania rozwojowe), zakładki Podstawowe informacje | Nominacje | Historia i akcje Zakończ przegląd oraz Zamknij plan, kto może czytać plan i przycisk Plan sukcesji na kartach Moi podwładni. Przewodnik tylko pokazuje — niczego nie tworzy ani nie zmienia.`,
  },
  {
    version: "3.21.0",
    date: "2026-09-21",
    en: `How pulse surveys work — a short guided walkthrough from the Pulse surveys page: what the survey asks and how answering works, how anonymity is protected, and what the Results and Trend tabs show. Managers additionally see the Participation tab; administrators see the Pulse cycles page — settings, scheduling a cycle and the cycle registry with its actions. It only looks around — nothing is created or changed.`,
    pl: `Jak działają ankiety pulsu — krótki przewodnik uruchamiany ze strony Ankiety pulsu: o co pyta ankieta i jak się na nią odpowiada, jak chroniona jest anonimowość oraz co pokazują zakładki Wyniki i Trend. Jeśli zarządzasz zespołem, zobaczysz dodatkowo zakładkę Udział. Administratorzy/administratorki zobaczą stronę Cykle pulsu — Ustawienia, Nowy cykl i rejestr cykli z jego akcjami. Przewodnik tylko pokazuje — niczego nie tworzy ani nie zmienia.`,
  },
  {
    version: "3.20.0",
    date: "2026-09-21",
    en: `How team KPIs work — a short guided walkthrough from the Team KPIs page: the Draft → Active → Archived lifecycle (with a new Lifecycle tab on every KPI), your teams' KPIs and their filters, how the team records values on the KPI data tab, and the Graph and History tabs. Managers additionally see Managed KPIs with the Reports scope, the New team KPI form, the lifecycle actions, and the Team KPIs button on My teams. It only looks around — nothing is created or changed.`,
    pl: `Jak działają KPI zespołów — krótki przewodnik uruchamiany ze strony KPI zespołów: cykl Szkic → Aktywne → Zarchiwizowane (z nową zakładką Cykl życia na każdym KPI), KPI moich zespołów i ich filtry, jak zespół zapisuje wartości na zakładce Dane KPI oraz zakładki Wykres i Historia. Jeśli zarządzasz zespołem, zobaczysz dodatkowo Zarządzane KPI z zakresem Podwładni, formularz Nowe KPI zespołu, akcje cyklu życia i przycisk KPI zespołu na zakładce Moje zespoły. Przewodnik tylko pokazuje — niczego nie tworzy ani nie zmienia.`,
  },
  {
    version: "3.19.0",
    date: "2026-09-21",
    en: `How the impact log works — a short guided walkthrough from the Impact log page: what a journal entry holds (a title, the period it covers and the four sections — what happened, my contribution, why it mattered, evidence), how the step-by-step form works, who can read your journal and who is notified, your list and its filters, and the entry's Content and History tabs. Managers additionally see My subordinates' journals with the Reports scope and the Impact log button on the My subordinates cards. It only looks around — nothing is created or changed.`,
    pl: `Jak działa dziennik wpływu — krótki przewodnik uruchamiany ze strony Dziennik wpływu: co zawiera wpis w dzienniku (tytuł, okres jaki obejmuje oraz cztery sekcje — co się wydarzyło, mój wkład, dlaczego to ważne, dowody), jak działa krok po kroku formularz, kto może czytać Twój dziennik i kto otrzymuje powiadomienia, Twoja lista i filtry oraz zakładki Treść i Historia wpisu. Jeśli zarządzasz zespołem, zobaczysz dodatkowo Dzienniki moich podwładnych z zakresem Podwładni oraz przycisk Dziennik wpływu na kartach Moi podwładni. Przewodnik tylko pokazuje — niczego nie tworzy ani nie zmienia.`,
  },
  {
    version: "3.18.0",
    date: "2026-09-20",
    en: `How 1:1 meetings work — a short guided walkthrough from the 1:1 meetings page: what a meeting record holds (points, decisions, action items with owners, due dates and history), how open action items carry over to the next 1:1, why only the latest meeting is editable, your list and its filters, and the Last 1:1 stat on the My managers cards. Managers additionally see their own and their subordinates' meeting lists, the New 1:1 form, the editor, and the My subordinates cards. It only looks around — nothing is created or changed.`,
    pl: `Jak działają spotkania 1:1 — krótki przewodnik uruchamiany ze strony Spotkania 1:1: co zawiera dokument spotkania (omówione punkty, podjęte decyzje, zadania z właścicielami, terminami i historią), jak otwarte zadania przenoszą się na następne 1:1, dlaczego edytować można tylko ostatnie spotkanie, Twoja lista i filtry, oraz statystyka Ostatnie 1:1 na kartach Moi menedżerowie. Jeśli zarządzasz zespołem, zobaczysz dodatkowo swoje spotkania i spotkania swoich podwładnych, formularz Nowe 1:1, edytor i karty Moi podwładni. Przewodnik tylko pokazuje — niczego nie tworzy ani nie zmienia.`,
  },
  {
    version: "3.17.0",
    date: "2026-09-20",
    en: `How performance reviews work — a short guided walkthrough from the Performance page: the Draft → Calibration → Published lifecycle (with a new Lifecycle tab on every review), My performance and its filters, and the five rated categories. Managers additionally see Team's performance with its Period picker, the Table | Distribution | Quadrants views and filters, the New review form, and the lifecycle actions. It only looks around — nothing is created or changed.`,
    pl: `Jak działają oceny okresowe — krótki przewodnik uruchamiany ze strony Oceny okresowe: cykl Szkic → Kalibracja → Opublikowana (z nową zakładką Cykl życia na każdej ocenie), Moje oceny i ich filtry oraz pięć ocenianych kategorii. Menedżerowie/menedżerki widzą dodatkowo Oceny zespołu z wyborem okresu, widoki Tabela | Rozkład | Kwadranty i filtry, formularz nowej oceny oraz akcje cyklu życia. Przewodnik tylko pokazuje — niczego nie tworzy ani nie zmienia.`,
  },
  {
    version: "3.16.2",
    date: "2026-09-20",
    en: `A database outage while your request was being authenticated used to answer "invalid token", so the app signed you out for no reason of yours. It now reports a server error and keeps your session, so a retry a moment later just works.`,
    pl: `Awaria bazy danych w trakcie uwierzytelniania Twojego żądania kończyła się odpowiedzią "niepoprawny token", więc aplikacja wylogowywała Cię bez Twojej winy. Teraz zgłasza błąd serwera i zachowuje Twoją sesję, więc ponowna próba chwilę później po prostu działa.`,
  },
  {
    version: "3.16.1",
    date: "2026-09-20",
    en: `Database connections now go through a bounded pool (20 per instance by default), so a burst of parallel requests can no longer exhaust PostgreSQL's connection limit and fail with server errors. No visible change in normal use.`,
    pl: `Połączenia z bazą danych przechodzą teraz przez ograniczoną pulę (domyślnie 20 na instancję), więc nagły wysyp równoległych żądań nie wyczerpie już limitu połączeń PostgreSQL i nie skończy się błędami serwera. W codziennym użyciu nic się nie zmienia.`,
  },
  {
    version: "3.16.0",
    date: "2026-09-20",
    en: `How days off work — a short guided walkthrough from the Days off page: you record absences yourself and nobody approves them, the team calendar with its month pager, your own entries and the paid-days budget per pool, and the New days off form with its working-day cost preview and Submit. Managers additionally see the calendar's Whose calendar scope, the My team tab with Entries | Budgets, and Record days off on a report's behalf. It only looks around — nothing is recorded or deleted.`,
    pl: `Jak działają dni wolne — krótki przewodnik uruchamiany ze strony Dni wolne: dni wolne zapisujesz samodzielnie i nikt ich nie zatwierdza, kalendarz zespołu z przełączaniem miesięcy, Twoje wpisy i budżet płatnych dni w każdej puli oraz formularz Nowe dni wolne z podglądem kosztu w dniach roboczych i przyciskiem Wyślij. Jeśli zarządzasz zespołem, zobaczysz dodatkowo pole "Czyj kalendarz", zakładkę Mój zespół z przełącznikiem Wpisy | Budżety oraz Zapisz dni wolne w imieniu podwładnego/podwładnej. Przewodnik tylko pokazuje — niczego nie zapisuje ani nie usuwa.`,
  },
  {
    version: "3.15.0",
    date: "2026-09-20",
    en: `How goals work — a short guided walkthrough from the Goals page: what a goal is, how it moves from draft to active to archived, where your goals live, how both sides record progress, and the Goals button on your managers' cards. Managers additionally see Goals I've set, the Reports scope, the New goal form, the lifecycle actions and the subordinates cards. It only looks around — nothing is created or changed. A goal's page also gained a Lifecycle tab with the same diagram.`,
    pl: `Jak działają cele — krótki przewodnik uruchamiany ze strony Cele: czym jest cel, jak przechodzi od szkicu przez aktywny do zarchiwizowanego, gdzie znajdziesz swoje cele, jak obie strony zapisują postęp i przycisk Cele na kartach Twoich menedżerów. Jeśli zarządzasz zespołem, zobaczysz dodatkowo zakładkę Cele wyznaczone przeze mnie, zakres podwładnych, formularz nowego celu, akcje cyklu życia i karty podwładnych. Przewodnik tylko pokazuje — niczego nie tworzy ani nie zmienia. Strona celu zyskała też zakładkę Cykl życia z tym samym diagramem.`,
  },
  {
    version: "3.14.0",
    date: "2026-09-20",
    en: `How feedback works — a short guided walkthrough from the Feedback page: what feedback is, how it moves from a request through a draft to sent, where received and written feedback live, how to write and send one, and how to ask for it. Managers additionally see the My team tab, the Reports scope and requesting feedback about a report. It only looks around — nothing is created or changed.`,
    pl: `Jak działa feedback — krótki przewodnik uruchamiany ze strony Feedback: czym jest feedback, jak przechodzi od prośby przez wersję roboczą do wysłania, gdzie znajdziesz feedback otrzymany i wystawiony, jak go napisać i wysłać oraz jak o niego poprosić. Jeśli zarządzasz zespołem, zobaczysz dodatkowo zakładkę Mój zespół, zakres podwładnych i proszenie o feedback o podwładnym. Przewodnik tylko pokazuje — niczego nie tworzy ani nie zmienia.`,
  },
  {
    version: "3.13.3",
    date: "2026-09-20",
    en: `Sign-in codes are capped per account. An account with the emailed second factor can have at most five pending sign-in codes at a time; further sign-ins are refused with a clear message until the earlier codes expire. This stops someone who knows a password from flooding the account's mailbox with codes. Each code keeps its own expiry and guess limit as before.`,
    pl: `Kody logowania mają limit na konto. Konto z drugim składnikiem wysyłanym e-mailem może mieć naraz najwyżej pięć oczekujących kodów logowania; kolejne logowania odrzucamy z czytelnym komunikatem, dopóki wcześniejsze kody nie wygasną. Dzięki temu osoba znająca hasło nie zaleje skrzynki tego konta kodami. Każdy kod zachowuje jak dotąd własny termin ważności i limit prób.`,
  },
  {
    version: "3.13.2",
    date: "2026-09-20",
    en: `Housekeeping. Team badges look and behave the same everywhere: the Team columns on the days-off team tab now link to the team's details, like the badges on person cards and the feature-flags list. The app refuses to start on a nonsensical sign-in lockout or sign-in code setting (a zero duration, a zero threshold) instead of silently running with it, and a browser that abandons a page download mid-way no longer leaves an error in the server log.`,
    pl: `Porządki. Odznaki zespołów wyglądają i działają wszędzie tak samo: kolumny Zespół na zakładce Mój zespół w dniach wolnych prowadzą teraz do szczegółów zespołu, tak jak odznaki na kartach osób i na liście flag funkcji. Aplikacja odmawia startu przy bezsensownym ustawieniu blokady logowania lub kodu logowania (zerowy czas, zerowy próg), zamiast po cichu z nim pracować, a przeglądarka, która przerwie pobieranie strony w połowie, nie zostawia już błędu w logu serwera.`,
  },
  {
    version: "3.13.1",
    date: "2026-09-20",
    en: `Fix: the sign-in lockout now counts simultaneous attempts exactly. Each attempt is reserved before the password is checked, so a burst of wrong passwords fired at the same moment can no longer slip past the limit of failed attempts per account. Nothing changes for an ordinary sign-in.`,
    pl: `Poprawka: blokada logowania liczy teraz dokładnie także równoczesne próby. Każdą próbę rezerwujemy, zanim sprawdzimy hasło, więc seria błędnych haseł wysłanych w tej samej chwili nie prześlizgnie się już poza limit nieudanych prób na konto. Dla zwykłego logowania nic się nie zmienia.`,
  },
  {
    version: "3.13.0",
    date: "2026-09-19",
    en: `Days off across your whole chain. Managers can switch the days-off calendar and the My team tab from direct reports to all reports, including indirect ones — the same Reports choice as on the other team screens. Every person on the managed calendar and in the team tables now shows the team they belong to.`,
    pl: `Dni wolne w całym Twoim łańcuchu. Jako menedżer możesz przełączyć kalendarz dni wolnych i zakładkę Mój zespół z bezpośrednich podwładnych na wszystkich, także pośrednich — tym samym wyborem "Podwładni" co na innych ekranach zespołu. Każda osoba w zarządzanym kalendarzu i w tabelach zespołu pokazuje teraz zespół, do którego należy.`,
  },
  {
    version: "3.12.2",
    date: "2026-09-18",
    en: `Fix: the sign-in code's attempt limit now follows its configured value. Since 3.11.0 every emailed sign-in code silently allowed exactly three guesses regardless of the setting (the default is five); a wrong guess counted correctly, but the limit itself was fixed. Nothing changes for you unless your administrator tuned that limit.`,
    pl: `Poprawka: limit prób dla kodu logowania stosuje teraz skonfigurowaną wartość. Od wersji 3.11.0 każdy kod logowania wysłany e-mailem po cichu dopuszczał dokładnie trzy próby niezależnie od ustawienia (domyślnie pięć); błędne próby liczyliśmy poprawnie, ale sam limit był stały. Nic się dla Ciebie nie zmienia, chyba że administrator/ka dostroił/a ten limit.`,
  },
  {
    version: "3.12.1",
    date: "2026-09-18",
    en: `The new succession plan form is easier to read: the seat's criticality, retention risk and target bench depth sit in one "Seat & criticality" section on three evenly aligned columns, the loss-impact list has its own section, and the same layout applies while editing a plan and to the nomination form's readiness, type and awareness fields.`,
    pl: `Formularz nowego planu sukcesji czyta się teraz łatwiej: krytyczność stanowiska, ryzyko odejścia i docelową głębokość ławki umieściliśmy w jednej sekcji „Stanowisko i krytyczność” w trzech równo wyrównanych kolumnach, lista skutków utraty dostała własną sekcję, a ten sam układ stosujemy podczas edycji planu oraz w polach gotowości, typu i świadomości w formularzu nominacji.`,
  },
  {
    version: "3.12.0",
    date: "2026-09-18",
    en: `Old notifications are now cleaned up automatically: a notification you have already seen, or one you deleted, is removed for good 30 days after it was created. Unread notifications stay until you see them. There is nothing to do on your side — the cleanup runs quietly in the background whenever new notifications are created.`,
    pl: `Stare powiadomienia sprzątamy teraz automatycznie: powiadomienie, które już zobaczyłeś/aś lub usunąłeś/usunęłaś, usuwamy na stałe 30 dni po jego utworzeniu. Nieprzeczytane powiadomienia zostają, dopóki ich nie zobaczysz. Nie musisz nic robić — porządki uruchamiamy po cichu przy tworzeniu nowych powiadomień.`,
  },
  {
    version: "3.11.1",
    date: "2026-09-18",
    en: `Team's performance table now fits a laptop screen: the five rating headers stand upright so those columns take a fifth of the width they did, the specialty column and filter read "Specialty", and the scroll hint appears only when there is actually something to scroll.`,
    pl: `Tabela wyników zespołu mieści się teraz na ekranie laptopa: nagłówki pięciu ocen ustawiliśmy pionowo, więc te kolumny zajmują teraz jedną piątą dotychczasowej szerokości; kolumnę i filtr nazwaliśmy „Specjalność”; podpowiedź o przewijaniu pokazujemy tylko wtedy, gdy jest co przewijać.`,
  },
  {
    version: "3.11.0",
    date: "2026-09-18",
    en: `Hardening round. Automatic history entries — such as a feedback request expiring — are now stored with no acting person and always read as "Automatic", instead of being filed under the provider. Login lockouts, password-reset throttling and sign-in codes are kept in the database, so they survive a restart and are shared by every instance. The feedback-request expiry check runs at most once a minute instead of on every list load. Under the hood: CI actions pinned to exact commits with automatic update proposals, a fix for the flaky web test job, a hardened database pod, and a written protocol for breaking changes in the integration API.`,
    pl: `Runda wzmacniająca. Automatyczne wpisy w historii — na przykład wygaśnięcie prośby o feedback — zapisujemy teraz bez osoby wykonującej i zawsze pokazujemy jako „Automatycznie”, zamiast przypisywać je wystawiającemu. Blokady logowania, ograniczenie resetów hasła i kody logowania trzymamy w bazie danych, więc przetrwają restart i są wspólne dla wszystkich instancji. Sprawdzanie wygasłych próśb o feedback uruchamiamy najwyżej raz na minutę, a nie przy każdym wczytaniu listy. Pod maską: akcje CI przypięliśmy do konkretnych commitów z automatycznymi propozycjami aktualizacji, naprawiliśmy niestabilne zadanie testów webowych, wzmocniliśmy pod bazy danych i spisaliśmy protokół zmian łamiących w API integracyjnym.`,
  },
  {
    version: "3.10.3",
    date: "2026-09-18",
    en: `Checkup #35 round. The product tour now describes days off as they actually work: add or remove your own, no approvals involved. Deleting a day off uses the same confirmation dialog as every other list. Long words no longer break mid-word on page headers, the dictionary editor, and pulse cards. Documentation refreshed to match.`,
    pl: `Runda porządkowa #35. Przewodnik po produkcie opisuje teraz dni wolne tak, jak działają naprawdę: dodajesz i usuwasz własne, bez akceptacji. Usuwanie dnia wolnego korzysta z tego samego okna potwierdzenia, co inne listy. Długie słowa nie łamią się już w środku na nagłówkach stron, w edytorze słowników i na kartach ankiet pulsu. Odświeżyliśmy też dokumentację.`,
  },
  {
    version: "3.10.2",
    date: "2026-09-17",
    en: `Feedback visibility is now shown as a compact pill — P+S, P+R, P+R+S or Public — with the full wording on hover, so the lists no longer spend a wide column on it; screen readers still get the full text.`,
    pl: `Widoczność feedbacku jest teraz pokazywana jako zwięzła etykieta — W+Po, W+Pr, W+Pr+Po lub Publiczna — z pełnym opisem po najechaniu, więc listy nie tracą już szerokiej kolumny; czytniki ekranu nadal otrzymują pełny tekst.`,
  },
  {
    version: "3.10.1",
    date: "2026-09-17",
    en: `The one-of-many view selectors (e.g. Table / Distribution / Quadrants on Team's performance, and the team and calculation pickers on Pulse results) and the list tables' column headers and cells no longer break their text mid-word or take extra rows on a wide screen — selector labels stay on one line again (wrapping only at word boundaries on a phone), and table text wraps only between words while long values such as emails still fit their column.`,
    pl: `Przełączniki widoków (np. Tabela / Rozkład / Kwadranty w ocenach zespołu oraz wybór zespołów i sposobu liczenia w wynikach pulsu) oraz nagłówki i komórki tabel nie łamią już tekstu w środku wyrazu i nie zajmują dodatkowych wierszy na szerokim ekranie — etykiety przełączników znów mieszczą się w jednym wierszu (na telefonie zawijają się tylko na granicy wyrazów), a tekst w tabelach zawija się wyłącznie między wyrazami, przy czym długie wartości, takie jak adresy e-mail, nadal mieszczą się w swojej kolumnie.`,
  },
  {
    version: "3.10.0",
    date: "2026-09-17",
    en: `New **Aptitude** review dimension — performance reviews now include a fifth assessment category capturing a person's growth potential, adaptability, and appetite for change, rated and summarised just like the existing categories.`,
    pl: `Nowy wymiar oceny — **Potencjał**: oceny zawierają teraz piątą kategorię obejmującą potencjał rozwoju danej osoby, jej zdolność adaptacji i otwartość na zmiany — oceniany i opisywany tak samo jak pozostałe kategorie.`,
  },
  {
    version: "3.9.1",
    date: "2026-09-17",
    en: `Managers and HR can now see when a person last signed in, shown on their profile card. It's a simple signal of how actively someone is using Lettuce. You can always see your own last sign-in.`,
    pl: `Przełożeni oraz HR widzą teraz na karcie profilu, kiedy dana osoba ostatnio się zalogowała. To prosty sygnał, jak aktywnie ktoś korzysta z Lettuce. Swoje własne ostatnie logowanie widzisz zawsze.`,
  },
  {
    version: "3.9.0",
    date: "2026-09-16",
    en: `Days off no longer need approval. Add or remove your own days off directly — nobody has to accept or reject them. Your team and their manager get notified when you add or remove one, so everyone stays in the picture.`,
    pl: `Dni wolne nie wymagają już akceptacji. Dodawaj i usuwaj własne dni wolne bezpośrednio — nikt nie musi ich przyjmować ani odrzucać. Twój zespół i jego przełożony dostają powiadomienie, gdy dodasz lub usuniesz dzień wolny, więc wszyscy są na bieżąco.`,
  },
  {
    version: "3.8.6",
    date: "2026-09-15",
    en: `Fixed dictionary layouts for non-admin users. Entries are compact numbered rows again, with aligned values and language counts on desktop and mobile. Long values and translation popovers wrap within the available width.`,
    pl: `Naprawiliśmy układ słowników dla osób bez uprawnień administracyjnych. Wpisy znów tworzą zwarte, numerowane wiersze z wyrównanymi wartościami i liczbą języków na komputerach i telefonach. Długie wartości i okienka tłumaczeń mieszczą się w dostępnej szerokości.`,
  },
  {
    version: "3.8.5",
    date: "2026-09-14",
    en: `Lists now adapt consistently to the available screen width. Long names and labels wrap, and narrow screens show labelled rows with accessible actions and sorting. Feedback buttons stay within the screen; comparison tables and calendars scroll within their own area. The mobile header also stays clear of page content.`,
    pl: `Listy dostosowują się teraz spójnie do dostępnej szerokości ekranu. Długie nazwy i etykiety zawijają się, a na wąskich ekranach wiersze mają etykiety oraz dostępne akcje i sortowanie. Przyciski feedbacku pozostają w obrębie ekranu; tabele porównawcze i kalendarze przewijają się we własnym obszarze. Nagłówek na telefonie nie zasłania już treści strony.`,
  },
  {
    version: "3.8.4",
    date: "2026-09-09",
    en: `Editing a dictionary now warns before you navigate away with unsaved changes, matching the other edit screens. Plus internal tidying and documentation fixes.`,
    pl: `Edycja słownika ostrzega teraz przed opuszczeniem ekranu z niezapisanymi zmianami, tak jak pozostałe ekrany edycji. Do tego wewnętrzne porządki i poprawki w dokumentacji.`,
  },
  {
    version: "3.8.3",
    date: "2026-09-09",
    en: `A feedback request that expires on its own now shows "Automatic" in the history instead of a person's name, and expiring a request can no longer collide with someone picking it up at the same moment. Plus reliability and deployment hardening under the hood.`,
    pl: `Prośba o feedback, która wygasa samoczynnie, pokazuje teraz w historii „Automatycznie" zamiast imienia i nazwiska osoby, a wygaśnięcie prośby nie może już zderzyć się z jej przyjęciem w tym samym momencie. Do tego usprawnienia niezawodności i wzmocnienie wdrożenia pod maską.`,
  },
  {
    version: "3.8.2",
    date: "2026-09-08",
    en: `On a person's card, the last review's period now uses short month names ("Aug 2026 – Jan 2027") so it fits on one line next to its status instead of wrapping.`,
    pl: `Na karcie osoby okres ostatniej oceny używa teraz skróconych nazw miesięcy ("sie 2026 – sty 2027"), dzięki czemu mieści się w jednej linii obok statusu, zamiast zawijać się do kolejnej.`,
  },
  {
    version: "3.8.1",
    date: "2026-09-08",
    en: `Fixed the layout of a person's card on the Dashboard's subordinate/peer/manager tabs: when a row's value ran onto a second line (for example the last review's period next to its status), the label no longer sits misaligned against it — it now lines up with the first line.`,
    pl: `Poprawiliśmy układ karty osoby na zakładkach podwładnych/współpracowników/przełożonych na pulpicie: gdy wartość wiersza przechodziła do drugiej linii (na przykład okres ostatniej oceny obok jej statusu), etykieta nie jest już względem niej przesunięta — wyrównuje się teraz z pierwszą linią.`,
  },
  {
    version: "3.8.0",
    date: "2026-09-08",
    en: `Requesting feedback now lets you attach an optional deadline — no expiration (as before), in 1 week, 2 weeks, 30 days, or a date you pick. The provider sees the deadline on the request. If nobody picks it up or declines by then, it is automatically declined, and both of you get a notification and a history entry recording it.`,
    pl: `Zamawiając feedback, możesz teraz opcjonalnie ustawić termin ważności prośby — bez terminu (jak dotychczas), za tydzień, za 2 tygodnie, za 30 dni, albo wybraną datę. Wystawiający widzi ten termin przy prośbie. Jeśli nikt jej nie przyjmie ani nie odrzuci do tego czasu, prośba zostaje automatycznie odrzucona, a obie strony dostają powiadomienie i wpis w historii.`,
  },
  {
    version: "3.7.0",
    date: "2026-09-08",
    en: `Every "pick a person" list — feedback recipients, a report for a 1:1/goal/review/days-off request, a succession candidate, a team's manager — now shows each person's team(s) as a small line under their name, and typing a team name filters the list to that team's members. The picked name itself still shows and saves exactly as before, with no team text attached.`,
    pl: `Każda lista wyboru osoby — odbiorcy feedbacku, pracownik do 1:1/celu/oceny/urlopu, kandydat do sukcesji, kierownik zespołu — pokazuje teraz zespół(y) danej osoby małą linią pod imieniem i nazwiskiem, a wpisanie nazwy zespołu filtruje listę do jego członków. Wybrane imię i nazwisko nadal wyświetla się i zapisuje dokładnie jak wcześniej, bez dopisanej nazwy zespołu.`,
  },
  {
    version: "3.6.2",
    date: "2026-09-05",
    en: `Deployment behind a real hostname. The Kubernetes manifests now include the ingress and TLS wiring for serving Lettuce at its own domain, the client address a proxy reports is trusted in a way that can't be faked, and the sign-in and notification links in emails are no longer silently dropped when the deployment's address isn't configured — the server now warns about it at startup. Nothing changes on screen.`,
    pl: `Wdrożenie pod prawdziwą nazwą domenową. Manifesty Kubernetes zawierają teraz konfigurację ingressu i TLS do serwowania Lettuce pod własną domeną, adres klienta zgłaszany przez proxy jest ufany w sposób, którego nie da się podrobić, a linki do logowania i powiadomień w e-mailach nie znikają już po cichu, gdy adres wdrożenia nie jest skonfigurowany — serwer ostrzega o tym przy starcie. Na ekranie nic się nie zmienia.`,
  },
  {
    version: "3.6.1",
    date: "2026-09-04",
    en: `A deployment fix round after checking the Kubernetes manifests. The app's health checks now pass in production mode (they used to follow the HTTPS redirect and restart the app every minute), a plain-HTTP request in production mode no longer logs an error for every redirect, and the secrets template moved out of the deployed folder so a routine deploy can no longer overwrite the real secrets. Nothing changes on screen.`,
    pl: `Runda poprawek wdrożenia po sprawdzeniu manifestów Kubernetes. Kontrole stanu aplikacji przechodzą teraz w trybie produkcyjnym (wcześniej podążały za przekierowaniem na HTTPS i restartowały aplikację co minutę), zwykłe żądanie HTTP w trybie produkcyjnym nie zapisuje już błędu przy każdym przekierowaniu, a szablon sekretów przeniósł się poza wdrażany katalog, więc rutynowe wdrożenie nie nadpisze już prawdziwych sekretów. Na ekranie nic się nie zmienia.`,
  },
  {
    version: "3.6.0",
    date: "2026-09-04",
    en: `Unsaved changes are now protected everywhere. Until now only a form's own Cancel button asked before discarding your edits; clicking a sidebar entry, a card link or the browser's Back button while a form was dirty just left, and the work was gone. Every such departure is now held by the same "Discard changes?" question — Keep editing returns you to the form exactly as it was, Discard lets you leave. Saving a form and landing on its list works as before, without a prompt.`,
    pl: `Niezapisane zmiany są teraz chronione wszędzie. Dotąd tylko przycisk Anuluj formularza pytał, zanim odrzucił Twoje zmiany; kliknięcie pozycji w menu bocznym, linku na karcie albo przycisku Wstecz w przeglądarce przy niezapisanym formularzu po prostu wychodziło, a praca przepadała. Każde takie wyjście zatrzymuje teraz to samo pytanie „Odrzucić zmiany?” — Kontynuuj edycję wraca do formularza dokładnie w takim stanie, w jakim był, a Odrzuć pozwala wyjść. Zapisanie formularza i przejście na jego listę działa jak dotąd, bez pytania.`,
  },
  {
    version: "3.5.2",
    date: "2026-09-04",
    en: `The hardening round after the design releases. Date fields now accept only a complete, valid date — a half-typed value or an impossible day such as February 30 no longer slips into the form as a wrong date (the picker used to guess). An alert's "Visible from"/"Visible until" bound with the time missing is flagged instead of quietly saving as no bound, and a time typed before its date is kept. The alert banner reads clearly in dark mode and meets the contrast ratio in both schemes. The notifications panel dims the page like every other dialog, a cancel started from a row menu shows its pending state, and the open filters panel keeps its text legible in dark mode. Smaller fixes: the per-person Feedback page has its New feedback button in the header, the Dictionaries page shares the standard header and loader, a person's page no longer titles itself from the link when the person doesn't exist, single-day impact-log periods read as one date, and the pulse cycles table gains a named actions column and room for long questions.`,
    pl: `Runda utwardzania po wydaniach poświęconych wyglądowi. Pola daty przyjmują teraz tylko pełną, poprawną datę — niedokończony wpis albo niemożliwy dzień, jak 30 lutego, nie trafia już do formularza jako błędna data (wybór daty wcześniej zgadywał). Zakres „Widoczne od”/„Widoczne do” alertu bez godziny jest oznaczany zamiast po cichu zapisywać się jako brak ograniczenia, a godzina wpisana przed datą jest zachowywana. Baner alertów jest czytelny w trybie ciemnym i spełnia współczynnik kontrastu w obu trybach. Panel powiadomień przyciemnia stronę jak każde inne okno, anulowanie z menu wiersza pokazuje stan oczekiwania, a otwarty panel filtrów zachowuje czytelny tekst w trybie ciemnym. Drobniejsze poprawki: strona feedbacku danej osoby ma przycisk Nowy feedback w nagłówku, strona słowników używa standardowego nagłówka i wskaźnika ładowania, strona osoby nie bierze już tytułu z linku, gdy osoba nie istnieje, jednodniowe okresy w dzienniku wpływu wyświetlają się jako jedna data, a tabela cykli pulsu ma nazwaną kolumnę akcji i miejsce na długie pytania.`,
  },
  {
    version: "3.5.1",
    date: "2026-09-04",
    en: `A new logo. The generic leaf on the green tile became a lettuce leaf — a frilled margin, a midrib and veins — in the app header, on the login card, and as the browser tab icon, in both light and dark mode.`,
    pl: `Nowe logo. Zwykły listek na zielonym kafelku stał się liściem sałaty — z falistym brzegiem, nerwem głównym i żyłkami — w nagłówku aplikacji, na karcie logowania i jako ikona karty przeglądarki, w trybie jasnym i ciemnym.`,
  },
  {
    version: "3.5.0",
    date: "2026-09-04",
    en: `The third and last design release: detail views, forms and dates. Every date field is now a proper date picker — a calendar in your language, Monday first — that still accepts a typed date, and the alert bounds pick a date and a time separately. Timestamps everywhere read in your language ("Sep 3, 2026, 9:07 AM") instead of the old technical format. Forms share one layout: the title and hint above the card, the context line (manager, team member, meeting date) in one row, long forms split into sections, and one Cancel behaviour — it leaves straight away when nothing changed and asks first when something would be lost, also when you close the tab. Detail screens share one layout too: the title with its status pill and actions at the top, the identity row below, then the content tabs, with content boxes sized to what they hold. Every drill-down page links back the same way and shows the person's name even when opened from a bare link.`,
    pl: `Trzecie i ostatnie wydanie poświęcone wyglądowi: widoki szczegółów, formularze i daty. Każde pole daty to teraz prawdziwy wybór daty — kalendarz w Twoim języku, tydzień od poniedziałku — który nadal przyjmuje wpisaną datę, a zakresy alertów wybierają osobno datę i godzinę. Znaczniki czasu wszędzie wyświetlają się w Twoim języku („3 wrz 2026, 09:07”) zamiast dawnego technicznego formatu. Formularze mają jeden układ: tytuł i podpowiedź nad kartą, wiersz kontekstu (menedżer, członek zespołu, data spotkania) w jednej linii, długie formularze podzielone na sekcje i jedno zachowanie przycisku Anuluj — wychodzi od razu, gdy nic się nie zmieniło, a pyta, gdy coś mogłoby przepaść, także przy zamykaniu karty. Ekrany szczegółów też mają jeden układ: tytuł z plakietką statusu i akcjami u góry, wiersz tożsamości poniżej, potem zakładki z treścią, a pola treści dopasowują się do zawartości. Każda strona szczegółów osoby wraca tym samym linkiem i pokazuje imię osoby nawet po otwarciu z gołego linku.`,
  },
  {
    version: "3.4.0",
    date: "2026-09-04",
    en: `The second design release: lists, dashboard and registries. Every table now shows one action cell per row — the main action as an icon with a tooltip and the rest, deletions included, behind a ⋯ menu — and an empty list offers a "Create your first …" link. The Config registries (public holidays, review periods, paid-leave pools, integration clients, pulse cycles, dictionaries) became full-width list pages with the add form on top and a compact table below. On the Dashboard the summary tiles fill the row whatever their number, the person cards are shorter — a two-column body, the team badges next to the name, all actions in one icon row at the bottom — and up to three cards sit side by side on a wide screen; the last-opened tab is remembered. A person's details page shows the card beside an actions panel, team details open with a compact identity row, the Days off team tab switches between Requests and Budgets, and kudos read as individual cards.`,
    pl: `Drugie wydanie poświęcone wyglądowi: listy, pulpit i rejestry. Każda tabela ma teraz jedną kolumnę akcji na wiersz — główną akcję jako ikonę z podpowiedzią, a pozostałe, w tym usuwanie, w menu ⋯ — a pusta lista proponuje link „Utwórz swój pierwszy…”. Rejestry w Konfiguracji (święta, okresy ocen, pule urlopowe, klienci integracji, cykle pulsu, słowniki) stały się pełnoszerokimi stronami list z formularzem dodawania na górze i zwartą tabelą poniżej. Na pulpicie kafelki podsumowania wypełniają cały wiersz niezależnie od ich liczby, karty osób są niższe — dwukolumnowa treść, plakietki zespołów obok nazwiska, wszystkie akcje w jednym rzędzie ikon na dole — a na szerokim ekranie mieszczą się trzy karty obok siebie; ostatnio otwarta zakładka jest zapamiętywana. Strona szczegółów osoby pokazuje kartę obok panelu akcji, szczegóły zespołu otwiera zwarty wiersz tożsamości, zakładka zespołu w Dniach wolnych przełącza się między Wnioskami a Budżetami, a kudosy wyglądają jak osobne karty.`,
  },
  {
    version: "3.3.0",
    date: "2026-09-04",
    en: `The first of three design releases. The navigation is grouped into Overview, My work, Team and Administration, the account links moved to a quiet footer, and hiding the navigation now leaves a slim icon rail with tooltips instead of removing it. Every list's New button sits in the page header, the Users list gained a quick search box next to Filters, status pills read in sentence case with a colour dot, tables are more compact, and long names shorten with an ellipsis instead of spilling into the next column. Feedback templates show a single ⋯ menu per row for the rarer actions, notifications open in a side panel, dark mode covers the leave planner and the editor, and every text and badge colour now meets the WCAG AA contrast ratio in both light and dark mode — the accessibility check runs with no waived rules.`,
    pl: `Pierwsze z trzech wydań poświęconych wyglądowi aplikacji. Nawigacja jest pogrupowana w sekcje Przegląd, Moja praca, Zespół i Administracja, linki konta trafiły do dyskretnej stopki, a ukrycie nawigacji zostawia teraz wąską listwę ikon z podpowiedziami zamiast ją usuwać. Przycisk Nowy/Nowa na każdej liście znajduje się w nagłówku strony, lista użytkowników zyskała pole szybkiego wyszukiwania obok filtrów, plakietki statusu są pisane jak zdania i mają kolorową kropkę, tabele są bardziej zwarte, a długie nazwy skracają się wielokropkiem zamiast wchodzić na sąsiednią kolumnę. Szablony feedbacku mają jedno menu ⋯ na wiersz dla rzadszych akcji, powiadomienia otwierają się w panelu bocznym, tryb ciemny obejmuje planer urlopów i edytor, a każdy kolor tekstu i plakietki spełnia teraz współczynnik kontrastu WCAG AA w trybie jasnym i ciemnym — test dostępności działa bez wyłączonych reguł.`,
  },
  {
    version: "3.2.1",
    date: "2026-09-03",
    en: `The paid-pools hardening round. Teammates still see on the calendar that a colleague is off, but which paid pool the days come from is now private to the person, their managers, and HR. The days-off request form no longer lets a submit through before your pools have loaded, and a pool you picked stays picked while the budget refreshes. Requests and on-behalf recordings now name the pool in the bell and in the mirrored emails, and Polish emails no longer fall back to an English pool name. Editing a budget correction shows its pool read-only instead of a blank field, and a correction can never be silently moved to another pool. Archiving a pool kind now confirms as "Pool kind archived", and a pool whose kind was retired underneath it shows as archived everywhere.`,
    pl: `Runda utwardzenia pul płatnych dni. Współpracownicy nadal widzą w kalendarzu, że ktoś ma wolne, ale to, z której puli pochodzą dni, pozostaje widoczne tylko dla tej osoby, jej menedżerów i HR. Formularz wniosku nie pozwala już wysłać go, zanim wczytają się Twoje pule, a wybrana pula zostaje wybrana podczas odświeżania budżetu. Wnioski i wpisy w imieniu podwładnych podają nazwę puli w dzwonku i w wysyłanych e-mailach, a polskie e-maile nie wstawiają już angielskiej nazwy puli. Edycja korekty budżetu pokazuje jej pulę tylko do odczytu zamiast pustego pola, a korekty nie da się po cichu przenieść do innej puli. Archiwizacja rodzaju puli potwierdza się komunikatem „Rodzaj puli zarchiwizowany”, a pula, której rodzaj wycofano, wszędzie wyświetla się jako zarchiwizowana.`,
  },
  {
    version: "3.2.0",
    date: "2026-09-03",
    en: `Paid days off now come in **pools**. Admins define the organization's pool kinds under Config → Paid-leave pools (for example "Maternal leave"), each marked as carrying unused days over to the next year or resetting every January; the pool everyone already had is the default kind and stays as it was. Managers grant extra pools to their reports on the person's days-off page (Add pool), set each pool's own yearly allowance, and archive a pool that is no longer needed — its history keeps counting. Every paid request draws on exactly one pool: the create form's Type picker lists the person's pools next to Unpaid, and the requests table, the calendar tooltips, and the bell name the pool. Budgets show one line per pool — on your requests tab, on the team budgets table, and on the drill-down — and budget corrections adjust one pool. Unpaid days off are unchanged.`,
    pl: `Płatne dni wolne dzielą się teraz na **pule**. Administratorzy definiują rodzaje pul organizacji w Konfiguracja → Pule płatnych dni (np. „Urlop macierzyński”), zaznaczając, czy niewykorzystane dni przechodzą na kolejny rok, czy pula zeruje się każdego stycznia; pula, którą każdy miał do tej pory, jest rodzajem domyślnym i działa jak dotąd. Menedżerowie przyznają swoim podwładnym dodatkowe pule na stronie dni wolnych danej osoby (Dodaj pulę), ustawiają osobny roczny limit każdej puli i archiwizują pulę, która nie jest już potrzebna — jej historia nadal się liczy. Każdy płatny wniosek korzysta z dokładnie jednej puli: pole Typ w formularzu wniosku wymienia pule danej osoby obok opcji Bezpłatne, a tabela wniosków, podpowiedzi kalendarza i dzwonek podają nazwę puli. Budżety pokazują jedną linię na pulę — na karcie Twoich wniosków, w tabeli budżetów zespołu i na stronie osoby — a korekty budżetu dotyczą jednej puli. Bezpłatne dni wolne działają bez zmian.`,
  },
  {
    version: "3.1.1",
    date: "2026-09-02",
    en: `Fixes from a thorough review of multi-recipient feedback. A manager's "who reports to you" notification now names only the recipients who actually report to them, instead of everyone the feedback was sent to. The Recipients picker tells you when the four-person limit is reached (picking a fifth person used to do nothing silently) and drops anyone who has since been deactivated, its pills and hint are fully readable by assistive technology, and it fits narrow screens. Long recipient names in the feedback tables shorten with an ellipsis instead of stretching the column. Under the hood: the "last feedback given" stat and the recipient lists always agree with who may read a feedback, the shared database got a better index for inbox and team lookups, and a handful of edge cases gained tests.`,
    pl: `Poprawki po gruntownym przeglądzie feedbacku dla wielu odbiorców. Powiadomienie menedżera „osoby, która Ci podlega" wymienia teraz tylko odbiorców, którzy faktycznie mu podlegają, a nie wszystkich adresatów feedbacku. Pole Odbiorcy informuje o osiągnięciu limitu czterech osób (wybór piątej osoby wcześniej po cichu nic nie robił) i usuwa osoby dezaktywowane w międzyczasie, jego etykiety i podpowiedzi są w pełni czytelne dla technologii wspomagających, a całość mieści się na wąskich ekranach. Długie nazwiska odbiorców w tabelach feedbacku są skracane wielokropkiem zamiast rozciągać kolumnę. Pod maską: statystyka „ostatni wystawiony feedback" oraz listy odbiorców zawsze zgadzają się z tym, kto może dany feedback czytać, baza danych zyskała lepszy indeks dla skrzynki odbiorczej i widoków zespołu, a kilka przypadków brzegowych dostało testy.`,
  },
  {
    version: "3.1.0",
    date: "2026-09-02",
    en: `A feedback can now go to several people at once. The New feedback and New kudo screens gained a Recipients picker that takes up to four people; everyone picked reads the same feedback in their Received list, each is notified when it is sent or withdrawn, and their managers are told as before. Opening a feedback from a person's card or the users list still addresses that one person, and asking for or requesting feedback stays one-to-one. The usual protection against duplicates applies per recipient: while a draft naming someone is still open, you cannot start another one for them, and the create screen warns you which recipient is affected. Lists show every recipient; sorting by subject uses the first one. Also: the Public holidays list and the days-off request tables now show the day of the week next to each date.`,
    pl: `Feedback można teraz wystawić kilku osobom naraz. Ekrany Nowy feedback i Nowe kudo zyskały pole Odbiorcy, w którym wybierzesz maksymalnie cztery osoby; każda z nich czyta ten sam feedback na swojej liście otrzymanych, każda dostaje powiadomienie o wysłaniu lub wycofaniu, a ich menedżerowie są informowani jak dotąd. Feedback otwarty z karty osoby albo z listy użytkowników nadal dotyczy tej jednej osoby, a proszenie o feedback pozostaje jeden do jednego. Ochrona przed duplikatami działa per odbiorca: dopóki szkic z czyimś nazwiskiem jest otwarty, nie zaczniesz dla tej osoby kolejnego, a ekran tworzenia wskazuje, którego odbiorcy to dotyczy. Listy pokazują wszystkich odbiorców; sortowanie po podmiocie używa pierwszego z nich. Ponadto: lista dni wolnych ustawowo oraz tabele wniosków urlopowych pokazują teraz dzień tygodnia obok każdej daty.`,
  },
  {
    version: "3.0.1",
    date: "2026-08-28",
    en: `Hardening from a thorough review of the new integration API. Schema discovery now truly works out of the box — the standard GraphQL introspection query used by client tooling was being rejected by an over-tight depth limit. Date and year filters are validated strictly (a malformed date used to silently drop rows from sync results instead of erroring). Rate limiting can no longer be sidestepped by varying the request's authorization header, oversized alias tricks that could overload the server are rejected, and a malformed request body can no longer cause an internal error. On the admin screen, creating a second client right after revealing the first key now shows the new key masked again, and revoking a client also dismisses its one-time key panel. The schema now documents every enum value and explains how references to since-removed people and teams behave.`,
    pl: `Wzmocnienia po gruntownym przeglądzie nowego API integracyjnego. Odkrywanie schematu działa teraz naprawdę od ręki — standardowe zapytanie introspekcyjne GraphQL, używane przez narzędzia klienckie, było odrzucane przez zbyt ciasny limit głębokości. Filtry dat i lat są ściśle walidowane (zniekształcona data potrafiła po cichu wycinać wiersze z wyników synchronizacji zamiast zgłosić błąd). Limitów zapytań nie da się już obchodzić przez zmienianie nagłówka autoryzacji, przesadzone sztuczki z aliasami mogące przeciążyć serwer są odrzucane, a zniekształcone treści żądań nie powodują już błędu wewnętrznego. Na ekranie administratora utworzenie drugiego klienta zaraz po odsłonięciu pierwszego klucza pokazuje nowy klucz ponownie zamaskowany, a unieważnienie klienta zamyka też jego jednorazowy panel z kluczem. Schemat dokumentuje teraz każdą wartość wyliczeniową i wyjaśnia, jak zachowują się odwołania do usuniętych osób i zespołów.`,
  },
  {
    version: "3.0.0",
    date: "2026-08-27",
    en: `Lettuce opens up to other systems. A new read-only integration API lets your other tools — data warehouses, BI dashboards, HR systems — pull people data straight from lettuce: users with their career history, teams with members and KPIs, days off with budgets, performance reviews and review periods, all through one flexible GraphQL endpoint. Access is for dedicated technical clients only: an administrator registers a client on the new Config → Integration clients screen and receives its API key exactly once — after that only a fingerprint of the key is stored, and a key can be revoked at any moment, immediately and permanently. The whole surface is off by default and enabled per deployment, every request is rate-limited and recorded in the audit trail, and the schema itself is a versioned, documented contract other teams can build against. Succession plans and personal feedback stay out of it by design.`,
    pl: `Lettuce otwiera się na inne systemy. Nowe integracyjne API tylko do odczytu pozwala Twoim pozostałym narzędziom — hurtowniom danych, pulpitom BI, systemom HR — pobierać dane wprost z lettuce: użytkowników z historią kariery, zespoły z członkami i KPI, urlopy z budżetami, przeglądy okresowe i ich okresy, wszystko przez jeden elastyczny punkt GraphQL. Dostęp mają wyłącznie dedykowani klienci techniczni: administrator rejestruje klienta na nowym ekranie Konfiguracja → Klienci integracji i otrzymuje jego klucz API dokładnie raz — potem przechowywany jest tylko odcisk klucza, a klucz można w każdej chwili unieważnić, natychmiast i trwale. Cała funkcja jest domyślnie wyłączona i włączana per wdrożenie, każde zapytanie podlega limitom i trafia do dziennika audytu, a sam schemat jest wersjonowanym, udokumentowanym kontraktem, na którym inne zespoły mogą budować. Plany sukcesji i osobisty feedback celowo pozostają poza zasięgiem tego API.`,
  },
  {
    version: "2.47.2",
    date: "2026-08-26",
    en: `Three small succession-plan touches. The person's name on a plan now links to their details page. The criticality and risk sliders keep their labels neatly inside the card. And wherever a person card shows the "Succession plan" button, its Profile section now also tells you when that plan was last reviewed — right under Seniority, as "Succession reviewed: … ago".`,
    pl: `Trzy drobne szlify planów sukcesji. Nazwisko osoby na planie prowadzi teraz do jej strony szczegółów. Suwaki krytyczności i ryzyka trzymają swoje etykiety schludnie wewnątrz karty. A wszędzie tam, gdzie karta osoby pokazuje przycisk „Plan sukcesji", sekcja Profil informuje teraz także, kiedy ten plan był ostatnio przeglądany — tuż pod Poziomem, jako „Przegląd sukcesji: … temu".`,
  },
  {
    version: "2.47.1",
    date: "2026-08-26",
    en: `Fixes from a thorough review round, all in succession plans. Removing or reordering loss-impact items now always saves when you complete a review — previously such edits could be silently lost if nothing else changed. Closing a plan now warns about unsaved edits (closing is final, so they would be gone for good). Opening a plan from a person card and adding a nomination now returns you all the way back to that card. The under-bench cue follows the bench target as you edit it. A candidate who was deactivated after being nominated shows properly in the nomination editor instead of a blank picker, and the new-goal window starts clean each time. A page-navigation crash on user details was fixed along the way.`,
    pl: `Poprawki z gruntownej rundy przeglądu, wszystkie w planach sukcesji. Usunięcie lub zmiana kolejności skutków odejścia zawsze zapisuje się teraz przy zakończeniu przeglądu — wcześniej takie zmiany mogły przepaść bez śladu, jeśli nic innego się nie zmieniło. Zamknięcie planu ostrzega teraz o niezapisanych zmianach (zamknięcie jest ostateczne, więc przepadłyby na dobre). Otwarcie planu z karty osoby i dodanie nominacji prowadzi teraz z powrotem aż do tej karty. Wskazówka o ławce podąża za celem w trakcie edycji. Kandydat/ka dezaktywowany/a po nominacji wyświetla się poprawnie w edytorze nominacji zamiast pustego pola wyboru, a okno nowego celu zaczyna za każdym razem od czystego stanu. Przy okazji naprawiono błąd nawigacji na stronie szczegółów użytkownika.`,
  },
  {
    version: "2.47.0",
    date: "2026-08-26",
    en: `A shortcut from people to their plans. When you keep an open succession plan for one of your reports, their person card — on the dashboard's subordinates tab and on their details page — now shows a "Succession plan" button right next to Career progression, taking you straight to that plan. The button only appears for people you actually have an open plan for, and disappears when the plan is closed or deleted.`,
    pl: `Skrót od ludzi do ich planów. Gdy prowadzisz otwarty plan sukcesji dla któregoś ze swoich podwładnych, jego karta — na zakładce podwładnych pulpitu i na stronie szczegółów — pokazuje teraz przycisk „Plan sukcesji" tuż obok Historii kariery, prowadzący wprost do tego planu. Przycisk pojawia się tylko przy osobach, dla których naprawdę masz otwarty plan, i znika po zamknięciu lub usunięciu planu.`,
  },
  {
    version: "2.46.0",
    date: "2026-08-26",
    en: `Succession plans keep their history now. A new History tab on the plan screen shows the full trail of changes, newest first — when the plan was created, every change to criticality, risk or bench depth, completed reviews, each nomination added, edited or removed (including when a new primary choice moved the previous one to secondary), and the closing — each with who did it and when. The trail is visible to exactly the people who can see the plan: you, the managers above you, and HR — the people the plan concerns still see nothing, and nobody gets notified.`,
    pl: `Plany sukcesji mają teraz swoją historię. Nowa zakładka Historia na ekranie planu pokazuje pełny ślad zmian, od najnowszych — utworzenie planu, każdą zmianę krytyczności, ryzyka lub głębokości ławki, zakończone przeglądy, każdą dodaną, zmienioną lub usuniętą nominację (w tym moment, gdy nowy wybór głównego następcy przesunął poprzedniego do rezerwy) oraz zamknięcie — każdy wpis z informacją, kto i kiedy. Historię widzą dokładnie te osoby, które widzą plan: Ty, przełożeni nad Tobą i HR — osoby, których plan dotyczy, nadal nie widzą niczego, i nikt nie dostaje powiadomień.`,
  },
  {
    version: "2.45.1",
    date: "2026-08-26",
    en: `A small polish on competency gaps: the filled checkbox now sits to the left of the gap's text, next to the row number, so ticking off progress reads naturally like a checklist.`,
    pl: `Drobny szlif luk kompetencyjnych: pole wyboru „uzupełniona" znajduje się teraz po lewej stronie tekstu luki, obok numeru wiersza, więc odhaczanie postępu czyta się naturalnie jak listę zadań.`,
  },
  {
    version: "2.45.0",
    date: "2026-08-26",
    en: `Competency gaps track progress now. Each gap on a successor nomination has a checkbox: tick it when the candidate has filled that gap. On the plan's nomination cards, filled gaps show struck through, so a glance at the bench tells you how far each successor's preparation has come. Existing nominations carry on unchanged — their gaps simply start unticked.`,
    pl: `Luki kompetencyjne pokazują teraz postęp. Każda luka w nominacji następcy ma pole wyboru: zaznacz je, gdy kandydat/ka uzupełni tę lukę. Na kartach nominacji w planie uzupełnione luki są przekreślone, więc jeden rzut oka na ławkę mówi, jak daleko posunęło się przygotowanie każdego następcy. Istniejące nominacje działają bez zmian — ich luki zaczynają po prostu jako niezaznaczone.`,
  },
  {
    version: "2.44.0",
    date: "2026-08-26",
    en: `Succession plans got a proper review workflow. Opening a plan from the list (the button now says "Review") lands on a two-tab screen — Basic info and Nominations — where the owner edits everything in place: no separate view and edit modes anymore. Role criticality and retention risk are now colored sliders instead of drop-downs, the bench-depth hint moved into a small info icon, and the criticality/risk badges got a high-contrast look that is actually readable on the list and the plan. Leaving the screen is explicit about what it means: "Complete review" saves your changes and updates the plan's last-reviewed date — now the only thing that ever updates it, so the list truly shows when each plan was last looked at — while "Close" warns you that leaving this way won't count as a review. Closing the plan for good works as before, and deleting now happens from the list.`,
    pl: `Plany sukcesji zyskały pełny proces przeglądu. Otwarcie planu z listy (przycisk nazywa się teraz „Przegląd") prowadzi na ekran z dwiema zakładkami — Podstawowe informacje i Nominacje — na którym właściciel edytuje wszystko na miejscu: nie ma już osobnych trybów podglądu i edycji. Krytyczność roli i ryzyko odejścia to teraz kolorowe suwaki zamiast list rozwijanych, podpowiedź o głębokości ławki przeniosła się do małej ikony informacji, a plakietki krytyczności i ryzyka dostały kontrastowy wygląd, który da się odczytać na liście i na planie. Wyjście z ekranu jasno mówi, co oznacza: „Zakończ przegląd" zapisuje zmiany i aktualizuje datę ostatniego przeglądu planu — teraz to jedyna rzecz, która ją zmienia, więc lista naprawdę pokazuje, kiedy każdy plan był ostatnio przeglądany — a „Zamknij" ostrzega, że takie wyjście nie liczy się jako przegląd. Zamykanie planu na stałe działa jak dotąd, a usuwanie odbywa się teraz z listy.`,
  },
  {
    version: "2.43.0",
    date: "2026-08-26",
    en: `One primary successor per seat. A succession plan's bench now holds at most one primary nomination: when you nominate or edit a successor and set the type to primary while another nomination already holds it, the app asks you to confirm — continuing makes the new choice primary and changes the previous one to secondary in the same step. When a plan already has a primary successor, a new nomination starts as secondary, so the question only comes up when you deliberately pick primary. Plans that held several primary nominations before this release keep the most recently edited one as primary.`,
    pl: `Jeden główny następca na stanowisko. Ławka planu sukcesji ma teraz co najwyżej jedną główną nominację: gdy nominujesz lub edytujesz następcę i wybierasz typ „główna", a inna nominacja już go ma, aplikacja poprosi Cię o potwierdzenie — kontynuując, ustawiasz nowy wybór jako główny, a poprzednia nominacja w tym samym kroku zmienia się na rezerwową. Gdy plan ma już głównego następcę, nowa nominacja zaczyna jako rezerwowa, więc pytanie pojawia się tylko wtedy, gdy świadomie wybierzesz typ główny. W planach, które przed tym wydaniem miały kilka głównych nominacji, główną pozostaje ta ostatnio edytowana.`,
  },
  {
    version: "2.42.0",
    date: "2026-08-25",
    en: `Succession plans, a private planning space for managers. Mark a critical role/seat on your team — how critical it is, how likely the person is to leave, and what would be lost if they did — set a target bench depth, and nominate successors: anyone in the organization, each with a readiness window, a nomination type (primary, secondary or cross-team), their competency gaps, and whether they know about it. Nominations can link the candidate's personal goals as development action items, and a new goal can be created right from the nomination — linked immediately. A colored cue warns while a seat has fewer nominated successors than its target, and the list shows how long ago each plan was last reviewed. Plans are visible only to their owner, the managers above them, and HR — never to the people they concern; nobody is notified about anything. A finished plan can be closed (browsable but read-only) or deleted.`,
    pl: `Plany sukcesji — prywatna przestrzeń planowania dla menedżerów. Oznacz kluczową rolę/stanowisko w swoim zespole — jak bardzo jest krytyczne, jak duże jest ryzyko odejścia tej osoby i co by przepadło, gdyby odeszła — ustaw docelową głębokość ławki i nominuj następców: dowolną osobę w organizacji, każdą z oknem gotowości, rodzajem nominacji (główna, rezerwowa lub międzyzespołowa), lukami kompetencyjnymi i informacją, czy o nominacji wie. Do nominacji możesz powiązać cele osobiste kandydata/ki jako działania rozwojowe, a nowy cel utworzysz wprost z nominacji — od razu powiązany. Kolorowa wskazówka ostrzega, dopóki stanowisko ma mniej nominowanych następców niż cel, a lista pokazuje, jak dawno każdy plan był ostatnio przeglądany. Plany widzi tylko ich właściciel, przełożeni nad nim i HR — nigdy osoby, których dotyczą; nikt nie dostaje żadnych powiadomień. Ukończony plan można zamknąć (do przeglądania, bez edycji) albo usunąć.`,
  },
  {
    version: "2.41.0",
    date: "2026-08-25",
    en: `Targets now know which way is better. When defining a numeric or percentage goal or team KPI you pick the target's direction: "at least" (acquire at least 10 customers — more is better) or "at most" (keep churn at most 5% — less is better). Existing goals and KPIs read as "at least", the way they were always understood. The direction shows up everywhere the target does (as "≥ 10" or "≤ 5%"), and it drives two new cues: every value in a KPI's data list shows how far above or below the target it sits, colored green when it is on the good side and red when it is not — a goal's current value gets the same badge on its view and update screens — and the KPI graph tints the good side of the target line, so one glance tells you whether the line should stay above or below it.`,
    pl: `Wartości docelowe wiedzą teraz, w którą stronę jest lepiej. Definiując liczbowy lub procentowy cel albo KPI zespołu, wybierasz kierunek wartości docelowej: „co najmniej" (pozyskaj co najmniej 10 klientów — więcej znaczy lepiej) albo „co najwyżej" (utrzymaj churn na co najwyżej 5% — mniej znaczy lepiej). Istniejące cele i KPI czytamy jako „co najmniej", tak jak zawsze były rozumiane. Kierunek pojawia się wszędzie tam, gdzie wartość docelowa (jako „≥ 10" lub „≤ 5%"), i napędza dwie nowe wskazówki: każda wartość na liście danych KPI pokazuje, o ile jest powyżej lub poniżej wartości docelowej — na zielono, gdy jest po dobrej stronie, na czerwono, gdy nie — cel pokazuje taką samą plakietkę przy bieżącej wartości na ekranach podglądu i aktualizacji — a wykres KPI podbarwia dobrą stronę linii celu, więc jedno spojrzenie mówi, czy linia powinna trzymać się nad nią, czy pod nią.`,
  },
  {
    version: "2.40.1",
    date: "2026-08-25",
    en: `Fixes from the latest review round. The Impact log button on a team page's member cards now opens that person's journal — it used to send managers to their own journal instead. Renaming a journal entry now shows up properly in its history ("Title" instead of a raw technical token, in both languages). Journal tables no longer reserve space for a column that was removed a while ago, and a few small internal inconsistencies were tidied up along the way.`,
    pl: `Poprawki z ostatniej rundy przeglądu. Przycisk Dziennik wpływu na kartach członków strony zespołu otwiera teraz dziennik tej osoby — wcześniej odsyłał menedżerów do ich własnego dziennika. Zmiana tytułu wpisu w dzienniku wyświetla się teraz poprawnie w jego historii („Tytuł" zamiast surowego technicznego tokenu, w obu językach). Tabele dziennika nie rezerwują już miejsca na kolumnę usuniętą jakiś czas temu, a przy okazji uporządkowaliśmy kilka drobnych wewnętrznych niespójności.`,
  },
  {
    version: "2.40.0",
    date: "2026-08-24",
    en: `The org chart got readable at depth. The chart now flows left to right instead of top to bottom, so an organization three or more levels deep reads as a tree instead of a paper-thin band stretching off the screen. Team nodes also gained a chevron: collapse a team to fold its members away — including anything they manage further down — and the node shows how many people it is hiding. Everything starts expanded, and expanding a team brings its whole branch back.`,
    pl: `Struktura organizacji stała się czytelna w głąb. Wykres płynie teraz od lewej do prawej zamiast z góry na dół, więc organizacja o trzech lub więcej poziomach wygląda jak drzewo, a nie jak cienki pasek uciekający poza ekran. Węzły zespołów zyskały też strzałkę: zwiń zespół, aby schować jego członków — razem ze wszystkim, czym kierują niżej — a węzeł pokaże, ile osób ukrywa. Wszystko zaczyna rozwinięte, a rozwinięcie zespołu przywraca całą jego gałąź.`,
  },
  {
    version: "2.39.0",
    date: "2026-08-24",
    en: `Career timelines can now be backfilled. Until now a new position had to start after the current one, so a gap in someone's recorded history could never be filled in. Managers can now record a position with any past start date and the timeline sorts itself out: a position added before all the others ends the day before the previously-earliest one begins, and a start date landing inside an existing position splits it there — the old position keeps the part before the new date, and the new one takes over until the next position begins. Two rules keep the history honest, and the form flags both before you submit: no two positions may start on the same day, and a position must always differ from its neighbors on the timeline (the same path, specialization, and seniority twice in a row is not a step).`,
    pl: `Historię kariery można teraz uzupełniać wstecz. Dotychczas nowe stanowisko musiało zaczynać się po obecnym, więc luki w zapisanej historii nie dało się wypełnić. Menedżerowie mogą teraz zapisać stanowisko z dowolną przeszłą datą rozpoczęcia, a oś czasu sama się porządkuje: stanowisko dodane przed wszystkimi innymi kończy się dzień przed początkiem dotychczas najwcześniejszego, a data rozpoczęcia trafiająca w środek istniejącego stanowiska dzieli je w tym miejscu — stare stanowisko zachowuje część sprzed nowej daty, a nowe przejmuje resztę aż do początku kolejnego. Dwie zasady chronią spójność historii, a formularz sygnalizuje obie jeszcze przed zapisem: dwa stanowiska nie mogą zaczynać się tego samego dnia, a stanowisko musi zawsze różnić się od sąsiednich na osi czasu (ta sama ścieżka, specjalizacja i poziom dwa razy z rzędu to nie krok).`,
  },
  {
    version: "2.38.2",
    date: "2026-08-24",
    en: `The templates page now says "Feedback templates" in its heading too, matching the renamed menu entry.`,
    pl: `Strona szablonów ma teraz w nagłówku „Szablony feedbacku" — spójnie ze zmienioną nazwą pozycji menu.`,
  },
  {
    version: "2.38.1",
    date: "2026-08-24",
    en: `The Config section's "Templates" menu entry is now called "Feedback templates" — saying what the templates are actually for, and leaving room for templates on other topics in the future.`,
    pl: `Pozycja „Szablony" w sekcji Konfiguracja nazywa się teraz „Szablony feedbacku" — mówi wprost, do czego te szablony służą, i zostawia miejsce na szablony innych rzeczy w przyszłości.`,
  },
  {
    version: "2.38.0",
    date: "2026-08-24",
    en: `Managers can now jump straight from a person to their journal. On a subordinate's card — the dashboard's subordinates grid and the person's details page — the Performance section gained an Impact log button next to Performance reviews: it opens that person's journal entries in a read-only list (indirect reports included), with the usual sorting and filters. The same drill-down keeps working for HR auditors from the Audit section, as before.`,
    pl: `Menedżerowie mogą teraz przejść prosto od osoby do jej dziennika. Na karcie podwładnego/podwładnej — w siatce podwładnych na pulpicie i na stronie szczegółów osoby — sekcja Wyniki zyskała przycisk Dziennik wpływu obok Ocen okresowych: otwiera on wpisy dziennika tej osoby na liście tylko do odczytu (łącznie z pośrednimi podwładnymi), ze zwykłym sortowaniem i filtrami. Ten sam podgląd działa jak dotąd dla audytorów HR z sekcji Audyt.`,
  },
  {
    version: "2.37.0",
    date: "2026-08-24",
    en: `Writing an Impact log entry is now a guided journey instead of one long form. The create and edit screens walk you through the four sections one at a time — What happened, My contribution, Why it mattered, Evidence — with a step rail on top that always shows every step's name, its order, and where you are. You can step back at any time (or click any step you've already visited) without losing a word you've written, but you can't skip ahead: each section wants to be filled before the next opens. The period dates stay visible and editable above the steps the whole time, and the journey ends on a Review step that shows your entire entry rendered — one last read before you create or save it. On the Review step and on the entry's read-only view, each section can now be contracted and expanded (they start expanded) — fold away what you're done reading. And every entry now carries a required short title — it names the entry on the journal lists (where it replaced the "What happened" preview, and is sortable and filterable) and in the view and edit headers.`,
    pl: `Pisanie wpisu w Dzienniku wpływu to teraz prowadzona podróż zamiast jednego długiego formularza. Ekrany tworzenia i edycji przeprowadzają Cię przez cztery sekcje po kolei — Co się wydarzyło, Mój wkład, Dlaczego to ważne, Dowody — z paskiem kroków u góry, który zawsze pokazuje nazwy wszystkich kroków, ich kolejność i miejsce, w którym jesteś. W każdej chwili możesz się cofnąć (albo kliknąć dowolny odwiedzony już krok) i nie stracisz ani słowa z tego, co napisałeś/aś — ale nie da się przeskoczyć do przodu: każda sekcja chce być wypełniona, zanim otworzy się następna. Daty okresu pozostają cały czas widoczne i edytowalne nad krokami, a podróż kończy się krokiem Podsumowanie, który pokazuje cały wpis w docelowym wyglądzie — ostatnia lektura przed utworzeniem lub zapisaniem. Na kroku Podsumowanie oraz w podglądzie wpisu każdą sekcję można teraz zwinąć i rozwinąć (na start są rozwinięte) — schowaj to, co już przeczytałeś/aś. Każdy wpis ma też teraz wymagany krótki tytuł — to on reprezentuje wpis na listach dziennika (zastąpił podgląd sekcji „Co się wydarzyło", można po nim sortować i filtrować) oraz w nagłówkach podglądu i edycji.`,
  },
  {
    version: "2.36.0",
    date: "2026-08-24",
    en: `Say hello to the Impact log — and goodbye to Self-reflection. The new left-menu section is your personal journal of accomplishments: each entry covers a period of your choosing and tells the story in four parts — what happened, what your contribution was, why it mattered, and what evidence or feedback backs it up — all with rich formatting. The journal is yours alone to write: you create, edit and delete your own entries (each change is kept in the entry's History tab), while your managers — all the way up the chain — and HR can read them; your direct managers get a notification whenever you add, change or remove an entry. Managers get a second tab, My subordinates' journals, listing their reports' entries with an optional widening to the whole chain, and HR can audit any journal from the person's details page. The old Self-reflection screen is gone — writing feedback about yourself is no longer possible (the Impact log is the better home for that story); previously written self-reflections remain readable and behave as before.`,
    pl: `Przywitaj Dziennik wpływu — i pożegnaj Autorefleksję. Nowa sekcja w menu bocznym to Twój osobisty dziennik osiągnięć: każdy wpis obejmuje wybrany przez Ciebie okres i opowiada historię w czterech częściach — co się wydarzyło, jaki był Twój wkład, dlaczego miało to znaczenie i jakie dowody lub feedback to potwierdzają — wszystko z bogatym formatowaniem. Dziennik piszesz wyłącznie Ty: tworzysz, edytujesz i usuwasz własne wpisy (każda zmiana zostaje w zakładce Historia wpisu), a Twoi menedżerowie — w górę całego łańcucha — oraz HR mogą je czytać; bezpośredni przełożeni dostają powiadomienie, gdy dodasz, zmienisz lub usuniesz wpis. Menedżerowie mają drugą zakładkę, Dzienniki moich podwładnych, z wpisami swoich podwładnych i opcjonalnym poszerzeniem na cały łańcuch, a HR może audytować dowolny dziennik ze strony szczegółów danej osoby. Stary ekran Autorefleksji zniknął — feedbacku o sobie nie da się już napisać (Dziennik wpływu to lepsze miejsce na tę historię); wcześniej napisane autorefleksje pozostają czytelne i działają jak dotąd.`,
  },
  {
    version: "2.35.0",
    date: "2026-08-22",
    en: `A hardening release, driven by an external security-style test pass. The biggest fix: create screens (1:1, goal, review, team KPI, feedback) no longer trust anything a link tells them about WHO — the person or team shown in the locked field is now always resolved from your own data, so a crafted link can no longer display one name while acting on someone else, and a link pointing at someone outside your management chain simply falls back to the regular picker. Cancel/Close buttons stopped honoring return addresses that lead outside the app — a doctored link can no longer turn them into a door to an external page. Email addresses became one identity regardless of casing or stray spaces: signing in with ADMIN@… now finds admin@…, and a second account differing only in case can no longer be created. Names of people, teams and templates are trimmed and refuse control characters. And a handful of rough edges in error answers got filed down: wrong-method calls and malformed requests now answer with proper, non-revealing error bodies, repeated query parameters are rejected instead of silently half-applied, and a missing performance review finally says "not found" instead of a generic failure.`,
    pl: `Wydanie wzmacniające, napędzone zewnętrznym przeglądem bezpieczeństwa. Najważniejsza poprawka: ekrany tworzenia (1:1, cel, ocena, KPI zespołu, feedback) nie ufają już temu, co link mówi o KIM — osoba lub zespół w zablokowanym polu jest teraz zawsze ustalana z Twoich własnych danych, więc spreparowany link nie może już pokazywać jednego nazwiska, działając na kimś innym, a link wskazujący osobę spoza Twojego łańcucha zarządzania po prostu wraca do zwykłej listy wyboru. Przyciski Anuluj/Zamknij przestały honorować adresy powrotu prowadzące poza aplikację — podrobiony link nie zamieni ich już w furtkę na zewnętrzną stronę. Adres e-mail stał się jedną tożsamością niezależnie od wielkości liter i przypadkowych spacji: logowanie jako ADMIN@… znajduje teraz admin@…, a drugiego konta różniącego się tylko wielkością liter nie da się już utworzyć. Nazwy osób, zespołów i szablonów są przycinane i odrzucają znaki sterujące. Wygładziliśmy też kilka szorstkich krawędzi w odpowiedziach o błędach: wywołania złą metodą i zniekształcone żądania dostają porządne, nieujawniające szczegółów odpowiedzi, powtórzone parametry zapytania są odrzucane zamiast po cichu połowicznie stosowane, a nieistniejąca ocena okresowa mówi wreszcie „nie znaleziono" zamiast ogólnego błędu.`,
  },
  {
    version: "2.34.0",
    date: "2026-08-22",
    en: `A follow-up to the chain rule: the buttons now match the rights. Managers higher up the chain already had the right to add a team KPI or maintain a report's career history — but the screens only showed those affordances to the direct manager. Both now follow the server's answer, like every other capability in the app: the New team KPI button appears for anyone up the team's management chain, and the career editor (new position, corrections, deletions) for anyone in the person's chain. Also in this release: a request that arrives without a body now gets a proper "bad request" answer instead of a server error, and the app's failure screens — a failing list, a failing save, a hiccup during the silent sign-in refresh — are now exercised by automated browser tests, so they stay honest.`,
    pl: `Ciąg dalszy zasady łańcucha: przyciski nadążyły za uprawnieniami. Menedżerowie wyżej w łańcuchu już wcześniej mieli prawo dodać KPI zespołu albo prowadzić historię kariery podwładnego/podwładnej — ale ekrany pokazywały te możliwości tylko bezpośredniemu przełożonemu/bezpośredniej przełożonej. Teraz oba miejsca kierują się odpowiedzią serwera, jak każda inna zdolność w aplikacji: przycisk Nowy KPI zespołu widzi każdy w łańcuchu zarządzania zespołem, a edytor kariery (nowa pozycja, korekty, usunięcia) — każdy w łańcuchu danej osoby. Poza tym: żądanie bez treści dostaje teraz porządną odpowiedź „błędne żądanie" zamiast błędu serwera, a ekrany awarii aplikacji — nieudane wczytanie listy, nieudany zapis, czkawka podczas cichego odświeżania sesji — są od teraz sprawdzane automatycznymi testami przeglądarkowymi, więc pozostaną uczciwe.`,
  },
  {
    version: "2.33.0",
    date: "2026-08-22",
    en: `One simple rule now governs manager rights across the whole app: whatever a manager may do for their reports, every manager above them in the chain may do too. If your direct manager is away, someone higher up can step in — accept or reject your days-off request, record days off on your behalf, adjust your budget corrections, or start a new goal, 1:1 or performance review for you (the person doing it becomes its author, exactly as if they were your direct manager). The pickers on those create screens now list everyone down your management subtree, not just direct reports. What deliberately does not change: documents still belong to their authors (nobody above can rewrite someone else's 1:1 notes or draft review), drafts stay private, and notifications keep their old, quiet routing — new requests still ping only the direct managers. One thing moves the other way: creating, renaming, staffing and deleting teams is now purely an administrator's job, matching what the app always showed on screen.`,
    pl: `Jedna prosta zasada rządzi teraz uprawnieniami menedżerskimi w całej aplikacji: cokolwiek może zrobić przełożony/a dla swoich podwładnych, może to też każdy menedżer wyżej w łańcuchu. Gdy Twój bezpośredni przełożony/a jest nieobecny/a, ktoś wyżej może przejąć pałeczkę — zaakceptować lub odrzucić Twój wniosek o dni wolne, zapisać dni wolne w Twoim imieniu, skorygować budżet albo założyć dla Ciebie nowy cel, spotkanie 1:1 czy ocenę okresową (osoba, która to robi, staje się autorem/autorką — dokładnie tak, jakby była Twoim bezpośrednim przełożonym/przełożoną). Listy wyboru na ekranach tworzenia obejmują teraz wszystkich w poddrzewie zarządzania, nie tylko bezpośrednich podwładnych. Co celowo się nie zmienia: dokumenty nadal należą do swoich autorów (nikt z góry nie przepisze cudzych notatek z 1:1 ani szkicu oceny), szkice pozostają prywatne, a powiadomienia zachowują dotychczasowy, spokojny obieg — o nowych wnioskach wciąż słyszą tylko bezpośredni przełożeni. Jedna rzecz idzie w drugą stronę: tworzenie, zmienianie, obsadzanie i usuwanie zespołów to teraz wyłącznie zadanie administratora — zgodnie z tym, co aplikacja i tak zawsze pokazywała na ekranie.`,
  },
  {
    version: "2.32.1",
    date: "2026-08-22",
    en: `A small visual polish on the days-off budget headers. On a person's days-off page and on the My team tab's budgets table, the year picker used to carry its own stacked label, which made the header row look broken — the title, the picker and the Corrections button all sat at different heights. The row is now one compact line: a slimmer year picker (still announced as "Year" to screen readers) aligned on the same centerline as the title and the button.`,
    pl: `Drobny szlif wyglądu nagłówków budżetu dni wolnych. Na stronie dni wolnych danej osoby oraz w tabeli budżetów na zakładce Mój zespół selektor roku miał własną etykietę nad polem, przez co wiersz nagłówka wyglądał na rozjechany — tytuł, selektor i przycisk Korekty siedziały na różnych wysokościach. Teraz to jeden zwarty wiersz: smuklejszy selektor roku (czytniki ekranu nadal słyszą „Rok") wyrównany w jednej linii z tytułem i przyciskiem.`,
  },
  {
    version: "2.32.0",
    date: "2026-08-22",
    en: `The yearly pool of paid days off is now in managers' hands, not administrators'. Each person's allowance is set by their manager — anyone up the management chain, actually — right on the person's days-off page, next to the budget it feeds: a small pencil beside the Allowance figure opens the editor. The field is gone from the admin's user-edit form, and the person hears about every change through a notification saying who set what. Managers higher up the chain can now open a report's days-off page even for indirect reports and see the same budget strip and request list — approving and rejecting requests, like budget corrections, stays with the direct manager.`,
    pl: `Roczna pula płatnych dni wolnych jest teraz w rękach menedżerów, nie administratorów. Pulę każdej osoby ustawia jej przełożony/a — właściwie ktokolwiek w górę łańcucha zarządzania — bezpośrednio na stronie dni wolnych tej osoby, obok budżetu, który z niej wynika: mały ołówek przy polu Pula roczna otwiera edytor. Pole zniknęło z administracyjnego formularza edycji użytkownika, a osoba dowiaduje się o każdej zmianie z powiadomienia mówiącego, kto co ustawił. Menedżerowie wyżej w łańcuchu mogą teraz otworzyć stronę dni wolnych także pośredniego podwładnego/pośredniej podwładnej i zobaczyć ten sam pasek budżetu oraz listę wniosków — akceptowanie i odrzucanie wniosków, podobnie jak korekty budżetu, pozostaje przy bezpośrednim przełożonym/bezpośredniej przełożonej.`,
  },
  {
    version: "2.31.0",
    date: "2026-08-22",
    en: `Days-off cancellation got simpler and more accountable. A request in Requested or Accepted state can now be cancelled regardless of its dates — including past ones, handy for fixing records — and not just by its owner: any of their managers, all the way up the chain, can cancel too. Every cancellation now requires a short reason, which stays visible afterwards behind a small info icon next to the Cancelled status. Both sides always hear about it: the person the days off belong to and their managers each get a notification saying who cancelled and when.`,
    pl: `Anulowanie dni wolnych stało się prostsze i bardziej przejrzyste. Wniosek w stanie Złożony lub Zaakceptowany można teraz anulować niezależnie od dat — także z przeszłości, co przydaje się przy porządkowaniu ewidencji — i nie tylko przez właściciela/kę: może to zrobić również każdy z przełożonych, w górę całego łańcucha. Każde anulowanie wymaga teraz krótkiego powodu, który pozostaje widoczny za małą ikoną informacji obok statusu Anulowany. Obie strony zawsze się o tym dowiadują: osoba, której dotyczą dni wolne, i jej przełożeni dostają powiadomienie mówiące, kto anulował i kiedy.`,
  },
  {
    version: "2.30.0",
    date: "2026-08-22",
    en: `People's names are now clickable everywhere. The feedback, goals, 1:1s, team-KPI, reviews and days-off tables — plus the Kudos wall and the pulse participation view — now render each person's name as a link to their profile page, the same way the Users and Teams screens already did. Your own name and deleted accounts stay plain text, as always. Under the hood this release also ships a round of internal clean-ups from an external code review — including a consistent loading spinner on every History tab.`,
    pl: `Imiona i nazwiska są teraz klikalne wszędzie. Tabele feedbacków, celów, spotkań 1:1, KPI zespołów, ocen i dni wolnych — a także ściana Kudos i widok udziału w ankietach pulse — pokazują teraz nazwisko każdej osoby jako link do jej strony profilowej, tak samo jak robiły to już ekrany Użytkownicy i Zespoły. Twoje własne nazwisko i usunięte konta pozostają zwykłym tekstem, jak zawsze. Pod maską to wydanie zawiera też rundę wewnętrznych porządków po zewnętrznym przeglądzie kodu — w tym spójny wskaźnik ładowania na każdej zakładce Historia.`,
  },
  {
    version: "2.29.1",
    date: "2026-08-21",
    en: `A round of polish from a quality audit. The Team's performance tab now opens on the period containing today instead of the newest one in the registry (which could be a future period prepared ahead of time), and its wide table scrolls inside its own frame instead of stretching the whole page sideways. Delete confirmations now explain failures in plain words instead of showing a technical error code. The "New feedback" screen reached from the Feedback page is titled "New feedback" like its button. The Polish days-off cost preview finally declines properly — "1 dzień roboczy", "2 dni robocze", "2,5 dnia roboczego". A few form pickers also gained a clear message when their options fail to load.`,
    pl: `Runda szlifów po audycie jakości. Zakładka Oceny zespołu otwiera się teraz na okresie obejmującym dzisiejszy dzień zamiast na najnowszym w rejestrze (który mógł być okresem przyszłym, dodanym z wyprzedzeniem), a jej szeroka tabela przewija się we własnej ramce zamiast rozciągać całą stronę na boki. Potwierdzenia usuwania wyjaśniają teraz niepowodzenia po ludzku zamiast pokazywać techniczny kod błędu. Ekran „Nowy feedback" otwierany ze strony Feedback nosi tytuł „Nowy feedback" — tak jak jego przycisk. Polski podgląd kosztu dni wolnych wreszcie poprawnie się odmienia — „1 dzień roboczy", „2 dni robocze", „2,5 dnia roboczego". Kilka pól wyboru w formularzach dostało też czytelny komunikat, gdy nie uda się wczytać opcji.`,
  },
  {
    version: "2.29.0",
    date: "2026-08-21",
    en: `Managers can now record days off on behalf of their direct reports — made for backfilling vacation history without asking everyone to file retroactive requests. The Days off page's My team tab got a "New days off" button under the request list: pick the person, pick the period (past dates are fine), and hit "Submit auto-accepted" — since you are the one who would approve it anyway, the entry is created already accepted, with you on record as the approver. Both of you get a notification, the usual rules still apply (no overlaps, paid entries must fit the person's budget), and the entry behaves like any accepted request afterwards — the owner can still cancel a future one.`,
    pl: `Menedżerowie i menedżerki mogą teraz zapisywać dni wolne w imieniu swoich bezpośrednich podwładnych — z myślą o uzupełnianiu historii urlopów bez proszenia wszystkich o wsteczne wnioski. Zakładka Mój zespół na stronie Dni wolne dostała przycisk „Nowe dni wolne" pod listą wniosków: wybierz osobę, wybierz okres (daty z przeszłości są w porządku) i kliknij „Wyślij jako zaakceptowany" — skoro to i tak Ty byś ten wniosek zatwierdzał/a, wpis powstaje od razu jako zaakceptowany, z Tobą odnotowanym/ą jako osoba zatwierdzająca. Oboje dostaniecie powiadomienie, zwykłe zasady nadal obowiązują (bez nakładania się okresów, płatne wpisy muszą mieścić się w budżecie danej osoby), a wpis zachowuje się potem jak każdy zaakceptowany wniosek — właściciel/ka wciąż może anulować przyszły.`,
  },
  {
    version: "2.28.1",
    date: "2026-08-21",
    en: `The "New feedback" button found its proper home: it now sits under the Provided list, on the right — where the application's "New …" buttons usually live — instead of in the page header. Nothing else about it changed.`,
    pl: `Przycisk „Nowy feedback" trafił na swoje właściwe miejsce: znajduje się teraz pod listą wystawionych feedbacków, po prawej stronie — tam, gdzie zwykle mieszkają przyciski „Nowy …" w aplikacji — zamiast w nagłówku strony. Poza tym nic się nie zmieniło.`,
  },
  {
    version: "2.28.0",
    date: "2026-08-21",
    en: `Writing feedback no longer starts at the person. The Feedback page got a "New feedback" button next to its title: it opens the familiar create screen with one addition — a subject picker, so you choose who the feedback is about right there. Everything else works exactly as before: pick the visibility, write, and save as a draft or send. Links that already point at a specific person (the users list, person cards) keep working unchanged.`,
    pl: `Pisanie feedbacku nie musi już zaczynać się od osoby. Strona Feedback dostała przycisk „Nowy feedback" obok tytułu: otwiera znajomy ekran tworzenia z jednym dodatkiem — wyborem osoby, której feedback dotyczy, bezpośrednio na miejscu. Cała reszta działa dokładnie jak dotąd: wybierz widoczność, napisz i zapisz jako szkic albo wyślij. Odnośniki wskazujące już konkretną osobę (lista użytkowników, karty osób) działają bez zmian.`,
  },
  {
    version: "2.27.0",
    date: "2026-08-21",
    en: `The Kudos wall got its own way in. The page header — title, description, and a new "New kudo" button — now stays pinned while you scroll the wall. The button opens a dedicated create screen: pick the person you want to praise, write your kudo, and send it — visibility is fixed to Public, so it lands on the wall for everyone the moment it is sent. Under the hood it is an ordinary feedback: you can also save it as a draft and finish it later from your Provided list.`,
    pl: `Ściana kudosów dostała własne wejście. Nagłówek strony — tytuł, opis i nowy przycisk „Nowe kudo" — pozostaje teraz przypięty podczas przewijania ściany. Przycisk otwiera dedykowany ekran tworzenia: wybierz osobę, którą chcesz pochwalić, napisz kudo i wyślij — widoczność jest na stałe ustawiona na „Publiczny", więc kudo trafia na ścianę dla wszystkich w momencie wysłania. Od kuchni to zwykły feedback: możesz też zapisać go jako szkic i dokończyć później z listy wystawionych.`,
  },
  {
    version: "2.26.1",
    date: "2026-08-21",
    en: `Fixed a midnight timezone glitch: shortly after midnight, recording a KPI data point or a career position dated "today" could be rejected as "in the future", and for users far west of the server picking today as a goal's due date could be rejected as "in the past" — because the server compared your local date against its own clock. Date checks now allow one day of timezone slack in the right direction. And when the server does reject a KPI data point for an unexpected reason, the message now includes the error code instead of a generic "could not update".`,
    pl: `Naprawiliśmy nocną usterkę stref czasowych: tuż po północy zapis punktu danych KPI albo pozycji w karierze z dzisiejszą datą mógł zostać odrzucony jako „z przyszłości", a dla osób daleko na zachód od serwera wybranie dzisiejszej daty jako terminu celu mogło zostać odrzucone jako „z przeszłości" — bo serwer porównywał Twoją lokalną datę z własnym zegarem. Kontrole dat dopuszczają teraz jeden dzień luzu strefowego we właściwą stronę. A gdy serwer odrzuci punkt danych KPI z niespodziewanego powodu, komunikat zawiera teraz kod błędu zamiast ogólnego „nie udało się zaktualizować".`,
  },
  {
    version: "2.26.0",
    date: "2026-08-20",
    en: `Team KPIs now work across your whole reporting line. The former "KPIs I've set" tab is now "Managed KPIs": besides the KPIs of teams you manage directly, the Reports filter can widen it to every team below you — whoever set their KPIs — and a new sortable Creator column shows exactly that. Creating a KPI works the same way: pick any team you manage directly or indirectly. Recording the measurements is now the team's shared work — team members can add, correct, and remove data points of an active KPI, and the manager is notified of every change. Changing a KPI's state (activating, archiving, reopening) stays with the team's manager and the managers above them — never team members.`,
    pl: `KPI zespołów działają teraz w całej Twojej linii raportowania. Dawna zakładka „KPI wyznaczone przeze mnie" nazywa się teraz „Zarządzane KPI": oprócz KPI zespołów, którymi zarządzasz bezpośrednio, filtr Podwładni może rozszerzyć ją na każdy zespół poniżej Ciebie — niezależnie od tego, kto wyznaczył ich KPI — a nowa sortowalna kolumna „Utworzył/a" pokazuje właśnie to. Tworzenie KPI działa tak samo: wybierz dowolny zespół, którym zarządzasz bezpośrednio lub pośrednio. Zapisywanie pomiarów to teraz wspólna praca zespołu — członkowie/kinie zespołu mogą dodawać, poprawiać i usuwać punkty danych aktywnego KPI, a menedżer/ka dostaje powiadomienie o każdej zmianie. Zmiana stanu KPI (aktywacja, archiwizacja, ponowne otwarcie) pozostaje w rękach menedżera/ki zespołu i przełożonych powyżej — nigdy członków/kiń zespołu.`,
  },
  {
    version: "2.25.0",
    date: "2026-08-20",
    en: `Seniority levels are private now. A person's seniority level is visible only to themselves, to the managers above them (their manager, that manager's manager, and so on), and to people with the HR role — administrators get no special access. Career paths and specializations stay visible to everyone, so person cards still show what people do — just not their level. The career history page follows the same rule: you can open your own, your reports', and — with the HR role — anyone's; other people's timelines are no longer reachable, and the cards of your teammates and managers no longer offer the link. Where a card would have shown a seniority you are not entitled to see, the row is simply absent rather than pretending the level is not set.`,
    pl: `Poziomy zaszeregowania są teraz prywatne. Poziom danej osoby widzą tylko ona sama, przełożeni/one nad nią (jej menedżer/ka, menedżer/ka tego menedżera/ki i tak dalej) oraz osoby z rolą HR — administratorzy/ki nie mają specjalnego dostępu. Ścieżki kariery i specjalizacje pozostają widoczne dla wszystkich, więc karty osób nadal pokazują, czym kto się zajmuje — tylko bez poziomu. Strona historii kariery działa według tej samej zasady: otworzysz własną, swoich podwładnych, a z rolą HR — każdą; historie innych osób nie są już dostępne, a karty Twoich koleżanek/kolegów i przełożonych nie oferują już tego odnośnika. Tam, gdzie karta pokazałaby poziom, którego nie masz prawa widzieć, wiersz jest po prostu nieobecny, zamiast udawać, że poziom nie został ustawiony.`,
  },
  {
    version: "2.24.0",
    date: "2026-08-19",
    en: `When only part of an action succeeds, you now see exactly what happened. The bulk feature switch names the people whose change failed — everyone else is updated — and offers a one-click retry for just them. Requesting feedback from several people at once reports the outcome per person: successful requests leave the list, failed ones stay with the reason next to their name, so retrying never re-asks anyone twice. Places that used to go quietly blank when a load failed — history timelines, the KPI graph, people and dictionary pickers, the pulse settings — now say so instead of pretending to be empty. And moving between pages no longer blanks the whole window while a page loads: the navigation stays put.`,
    pl: `Gdy tylko część działania się powiedzie, widzisz teraz dokładnie, co się stało. Zbiorczy przełącznik funkcji wymienia osoby, dla których zmiana się nie powiodła — pozostałe są zaktualizowane — i oferuje ponowienie jednym kliknięciem tylko dla nich. Prośba o feedback do kilku osób naraz raportuje wynik dla każdej osoby: udane prośby znikają z listy, nieudane zostają z powodem obok nazwiska, więc ponowienie nigdy nie pyta nikogo dwa razy. Miejsca, które przy nieudanym wczytywaniu po cichu świeciły pustką — osie historii, wykres KPI, wybieranie osób i słowników, ustawienia pulsu — teraz o tym mówią, zamiast udawać puste. A przechodzenie między stronami nie wygasza już całego okna podczas ładowania: nawigacja zostaje na miejscu.`,
  },
  {
    version: "2.23.0",
    date: "2026-08-19",
    en: `Dictionary screens are ready for more languages. The editor now shows English beside a single translation column — a "Translation language" picker above the list chooses which language you are translating into, so the screen stays the same comfortable width no matter how many languages the application ever supports; values you typed into other languages are kept and saved along. If a hidden language has a problem (say, a duplicate value), saving switches the view straight to it and marks it in the picker. The read-only dictionary view got tidier too: each entry is one line, and entries with translations carry a small language-count badge — click it to see every translation.`,
    pl: `Ekrany słowników są gotowe na więcej języków. Edytor pokazuje teraz angielski obok jednej kolumny tłumaczenia — selektor „Język tłumaczenia" nad listą wybiera, na który język właśnie tłumaczysz, więc ekran zachowuje tę samą wygodną szerokość niezależnie od tego, ile języków aplikacja kiedykolwiek będzie wspierać; wartości wpisane w innych językach są zachowywane i zapisywane razem. Jeśli ukryty język ma problem (np. powtórzoną wartość), zapis przełącza widok wprost na niego i oznacza go w selektorze. Widok słownika tylko do odczytu też jest schludniejszy: każdy wpis to jedna linia, a wpisy z tłumaczeniami mają małą plakietkę z liczbą języków — kliknij ją, aby zobaczyć wszystkie tłumaczenia.`,
  },
  {
    version: "2.22.0",
    date: "2026-08-19",
    en: `The application now fails gracefully. When something breaks — the server is briefly unreachable, a request times out, or a page crashes — you get a clear message and a way forward instead of a frozen spinner or a blank screen: a crashed page shows a "Something went wrong" panel with a Reload button while the navigation keeps working, a mistyped address lands on a proper "Page not found" page, and loading errors say what actually happened ("Can't reach the server…") instead of showing internal codes. A brief network hiccup no longer signs you out of a working session, signing out works even while offline, and after an update the application refreshes itself instead of going blank.`,
    pl: `Aplikacja radzi sobie teraz z awariami z klasą. Gdy coś się zepsuje — serwer jest chwilowo nieosiągalny, żądanie przekroczy limit czasu albo strona ulegnie awarii — dostajesz czytelny komunikat i drogę wyjścia zamiast zamrożonego wskaźnika ładowania czy pustego ekranu: uszkodzona strona pokazuje panel „Coś poszło nie tak" z przyciskiem Odśwież, a nawigacja dalej działa, błędny adres trafia na porządną stronę „Nie znaleziono strony", a błędy wczytywania mówią, co naprawdę się stało („Brak połączenia z serwerem…"), zamiast pokazywać wewnętrzne kody. Krótka czkawka sieci nie wylogowuje Cię już z działającej sesji, wylogowanie działa nawet offline, a po aktualizacji aplikacja odświeża się sama, zamiast pokazywać pusty ekran.`,
  },
  {
    version: "2.21.0",
    date: "2026-08-17",
    en: `Every email now speaks your language. Each person has a language of their own — administrators pick it when creating an account (English by default), and switching the language in the header saves it to your profile, so signing in on any device brings your language back. All emails the application sends — welcome messages, password resets, sign-in codes, and notification copies — arrive in the recipient's language instead of the previous two-language combo, falling back to English where no translation exists. Administrators can also correct someone's language from the user edit form.`,
    pl: `Każdy e-mail mówi teraz w Twoim języku. Każda osoba ma własny język — administratorzy/ki wybierają go przy zakładaniu konta (domyślnie angielski), a przełączenie języka w nagłówku zapisuje go w Twoim profilu, więc logowanie na dowolnym urządzeniu przywraca Twój język. Wszystkie e-maile wysyłane przez aplikację — wiadomości powitalne, resety hasła, kody logowania i kopie powiadomień — przychodzą w języku odbiorcy/czyni zamiast dotychczasowej dwujęzycznej sklejki, z angielskim tam, gdzie brakuje tłumaczenia. Administratorzy/ki mogą też poprawić czyjś język w formularzu edycji osoby.`,
  },
  {
    version: "2.20.0",
    date: "2026-08-17",
    en: `The application is ready for many languages. The header language control is now a menu listing each language by its native name, and the whole language machinery — interface translations, dictionaries, and the pulse survey's rotating question — works for any number of languages, with English as the default. Dictionaries changed the most: only the English value of an entry is required now, every other language is optional, and wherever a translation is missing the English value is shown instead — so administrators can translate at their own pace without blocking a save. English and Polish remain the two available languages today; adding another is now a small, well-defined step instead of a rebuild.`,
    pl: `Aplikacja jest gotowa na wiele języków. Kontrolka języka w nagłówku to teraz menu z nazwami języków w ich własnym brzmieniu, a cała maszyneria językowa — tłumaczenia interfejsu, słowniki i rotacyjne pytanie ankiety pulse — działa dla dowolnej liczby języków, z angielskim jako domyślnym. Najbardziej zmieniły się słowniki: wymagana jest teraz tylko angielska wartość wpisu, każdy inny język jest opcjonalny, a tam, gdzie brakuje tłumaczenia, pokazywana jest wartość angielska — więc administratorzy/ki mogą tłumaczyć we własnym tempie, bez blokowania zapisu. Angielski i polski pozostają dziś dwoma dostępnymi językami; dodanie kolejnego to teraz mały, dobrze zdefiniowany krok, a nie przebudowa.`,
  },
  {
    version: "2.19.0",
    date: "2026-08-16",
    en: `Every person can now carry a unique ID — an employee-number-like reference, visible wherever users are listed. Administrators assign it when creating an account or later from the edit form; it must be unique among active users (a clear message points at the field if the value is taken), and once set it can be changed but not cleared. The users list shows the ID in its own sortable column, an orange "Not set" badge flags people still missing one, and new filters find someone by ID or list exactly those without one — so working down the backlog is one filter away.`,
    pl: `Każda osoba może teraz mieć unikalny identyfikator — odpowiednik numeru pracownika, widoczny wszędzie tam, gdzie wyświetlana jest lista osób. Administratorzy nadają go przy zakładaniu konta albo później w formularzu edycji; musi być unikalny wśród aktywnych osób (czytelny komunikat wskaże pole, jeśli wartość jest zajęta), a raz ustawiony można go zmienić, ale nie wyczyścić. Lista osób pokazuje identyfikator w osobnej, sortowalnej kolumnie, pomarańczowa plakietka „Nie ustawiono" oznacza osoby, które jeszcze go nie mają, a nowe filtry pozwalają znaleźć kogoś po identyfikatorze albo wyświetlić dokładnie te osoby bez niego — więc uzupełnienie zaległości jest o jeden filtr stąd.`,
  },
  {
    version: "2.18.3",
    date: "2026-08-16",
    en: `An accessibility pass. The page-navigation buttons under every list (first/previous/next/last page) now announce proper names to screen readers instead of being nameless icons, and the application's main screens are checked against the WCAG accessibility rules by an automated scan on every test run — so regressions in labels, roles, and structure get caught before they ship.`,
    pl: `Szlif dostępności. Przyciski nawigacji po stronach pod każdą listą (pierwsza/poprzednia/następna/ostatnia strona) przedstawiają się teraz czytnikom ekranu właściwymi nazwami, zamiast być bezimiennymi ikonami, a główne ekrany aplikacji są sprawdzane pod kątem reguł dostępności WCAG przez automatyczny skan przy każdym uruchomieniu testów — więc regresje etykiet, ról i struktury zostają wychwycone przed wydaniem.`,
  },
  {
    version: "2.18.2",
    date: "2026-08-16",
    en: `A polish pass after an external code review. The percentage-point unit in the pulse survey results ("pp") is now translated — the Polish view shows the correct "p.p." abbreviation — and a handful of internal inconsistencies flagged by the review were cleaned up behind the scenes, with no visible changes.`,
    pl: `Szlif po zewnętrznym przeglądzie kodu. Jednostka punktów procentowych w wynikach ankiet pulse („pp") jest teraz tłumaczona — polski widok pokazuje poprawny skrót „p.p." — a kilka wewnętrznych niespójności wskazanych w przeglądzie zostało uporządkowanych za kulisami, bez widocznych zmian.`,
  },
  {
    version: "2.18.1",
    date: "2026-08-16",
    en: `Password length rules are now consistent everywhere. The technical limit was always 71 bytes (a property of the password-hashing algorithm), but the API documentation claimed 64 characters — long-but-valid passwords looked forbidden on paper, while some passwords with many non-Latin characters passed the documented rule yet were rejected. The documentation now states the real limit, and the change-password form checks it up front with a clear message instead of letting the server reject the save.`,
    pl: `Reguły długości hasła są teraz wszędzie spójne. Techniczny limit zawsze wynosił 71 bajtów (właściwość algorytmu haszującego hasła), ale dokumentacja API podawała 64 znaki — długie, lecz poprawne hasła wyglądały na papierze na zabronione, a niektóre hasła z wieloma znakami spoza alfabetu łacińskiego spełniały udokumentowaną regułę, ale były odrzucane. Dokumentacja podaje teraz prawdziwy limit, a formularz zmiany hasła sprawdza go od razu, z czytelnym komunikatem, zamiast pozwolić serwerowi odrzucić zapis.`,
  },
  {
    version: "2.18.0",
    date: "2026-08-16",
    en: `Text fields now show how much room is left. Every capped text area and editor — feedback content, goal and KPI descriptions, milestones, 1:1 notes, review summaries, comments, and more — displays a live character counter (like 123 / 4000); short single-line fields such as names show theirs once the text approaches the limit. Limits are enforced as you type, so overlong text is caught in the form instead of surfacing as a server error, and three previously unlimited fields (feedback content, the request message, and template content) now have sensible caps end to end.`,
    pl: `Pola tekstowe pokazują teraz, ile miejsca zostało. Każde ograniczone pole tekstowe i edytor — treść feedbacku, opisy celów i KPI, kamienie milowe, notatki 1:1, podsumowania ocen, komentarze i inne — wyświetla licznik znaków na żywo (np. 123 / 4000); krótkie pola jednowierszowe, jak nazwy, pokazują swój licznik, gdy tekst zbliża się do limitu. Limity są egzekwowane podczas pisania, więc zbyt długi tekst zostaje wychwycony w formularzu, zamiast kończyć się błędem serwera, a trzy dotąd nieograniczone pola (treść feedbacku, wiadomość do proszonej osoby i treść szablonu) mają teraz rozsądne limity od początku do końca.`,
  },
  {
    version: "2.17.0",
    date: "2026-08-15",
    en: `The Team pyramid learned to time travel, and deactivation closes the career timeline. A new slider above the pyramid rewinds both the table and the chart to any past date — each person appears with the position they actually held then, tenures counted up to that date, back to the earliest recorded position in the organization; one click returns to today. And when an administrator deactivates an account, the person's current career position is closed with that day's date (visible as a normal end date on their timeline; reactivating the account reopens it). The pyramid lists only people who actively held a position at the chosen date — a deactivated person disappears after their last day but reappears when you slide back into their time.`,
    pl: `Piramida zespołu nauczyła się podróży w czasie, a dezaktywacja zamyka oś kariery. Nowy suwak nad piramidą przewija tabelę i wykres do dowolnej przeszłej daty — każda osoba pojawia się ze stanowiskiem, które wtedy faktycznie zajmowała, ze stażem liczonym do tej daty, aż do najwcześniejszego zapisanego stanowiska w organizacji; jedno kliknięcie wraca do dziś. A gdy administrator/ka dezaktywuje konto, obecne stanowisko tej osoby zostaje zamknięte z datą tego dnia (widoczną jako zwykła data zakończenia na osi kariery; ponowna aktywacja konta ją otwiera). Piramida pokazuje tylko osoby, które w wybranym dniu faktycznie zajmowały stanowisko — osoba dezaktywowana znika po swoim ostatnim dniu, ale wraca, gdy przesuniesz suwak w jej czasy.`,
  },
  {
    version: "2.16.0",
    date: "2026-08-15",
    en: `A new Career section in the menu. "My career" shows your own position history — every career path, specialization, and seniority you have held, with the current position highlighted. Managers additionally get "Team pyramid": all their subordinates (direct reports, or everyone below including indirect) with each person's current role, seniority, time at the current position, and time in the organization — as a filterable, sortable table or as a distribution chart showing the team's composition for any of those variables, including who has no recorded position yet.`,
    pl: `Nowa sekcja Kariera w menu. „Moja kariera" pokazuje Twoją historię stanowisk — każdą ścieżkę kariery, specjalizację i poziom, z wyróżnionym obecnym stanowiskiem. Menedżerowie dostają dodatkowo „Piramidę zespołu": wszystkich swoich podwładnych (bezpośrednich albo wszystkich poniżej, razem z pośrednimi) z obecną rolą, poziomem, stażem na obecnym stanowisku i stażem w organizacji — jako filtrowalną, sortowalną tabelę albo wykres rozkładu pokazujący strukturę zespołu według dowolnej z tych zmiennych, w tym osoby bez zapisanego stanowiska.`,
  },
  {
    version: "2.15.2",
    date: "2026-08-15",
    en: `Every career step must be a real change. A new position can no longer repeat the previous one exactly — at least one of the three fields (career path, specialization, seniority level) has to differ, and corrections may not make a position identical to its neighbor either. The form explains this on the spot: with the fields pre-filled from the current position, the start button stays disabled until something actually changes.`,
    pl: `Każdy krok kariery musi być realną zmianą. Nowe stanowisko nie może już dokładnie powtarzać poprzedniego — przynajmniej jedno z trzech pól (ścieżka kariery, specjalizacja, poziom) musi się różnić, a korekta także nie może upodobnić stanowiska do sąsiedniego. Formularz tłumaczy to na bieżąco: przy polach wypełnionych wartościami obecnego stanowiska przycisk rozpoczęcia pozostaje wyłączony, dopóki coś faktycznie się nie zmieni.`,
  },
  {
    version: "2.15.1",
    date: "2026-08-15",
    en: `Career position form polish. A position now always carries the complete set — career path, specialization, and seniority are all required (marked with asterisks; the confusing "missing" warning is gone). When starting a new position, the three fields begin pre-filled from the person's current position, so a promotion is just changing what's new plus the start date. Correcting an older entry that predates this rule simply means completing its missing fields.`,
    pl: `Dopracowany formularz stanowiska. Stanowisko zawsze niesie teraz komplet danych — ścieżka kariery, specjalizacja i poziom są wymagane (oznaczone gwiazdkami; mylące ostrzeżenie o „braku wartości" zniknęło). Przy rozpoczynaniu nowego stanowiska trzy pola startują z wartościami obecnego stanowiska, więc awans to tylko zmiana tego, co nowe, plus data rozpoczęcia. Poprawa starszego wpisu sprzed tej reguły oznacza po prostu uzupełnienie brakujących pól.`,
  },
  {
    version: "2.15.0",
    date: "2026-08-14",
    en: `Career progression, with history. A person's career path, specialization, and seniority are no longer a single admin-edited value — they are a timeline of positions. Every person card and the user details page gained a Career progression button showing when each position started and ended, with the current one highlighted; anyone in the organization can view it. The person's managers (their manager, that manager's manager, and so on) maintain the timeline: starting a new position concludes the current one automatically, and historical entries can be corrected or removed — the timeline stays continuous, without gaps or overlaps. The person is notified whenever a new position is recorded for them. Administrators no longer edit career fields on the user form, and existing career values were reset — managers record each person's current position as the first timeline entry.`,
    pl: `Historia kariery. Ścieżka kariery, specjalizacja i poziom nie są już pojedynczą wartością edytowaną przez administratora — to oś czasu stanowisk. Każda karta osoby i widok szczegółów użytkownika zyskały przycisk Historia kariery, pokazujący, kiedy każde stanowisko się zaczęło i skończyło, z wyróżnionym obecnym; może ją obejrzeć każdy w organizacji. Oś czasu prowadzą menedżerowie danej osoby (jej menedżer/ka, menedżer/ka tego menedżera i tak dalej): rozpoczęcie nowego stanowiska automatycznie kończy obecne, a wpisy historyczne można poprawiać i usuwać — oś czasu pozostaje ciągła, bez luk i nakładania. Osoba dostaje powiadomienie, gdy ktoś odnotuje dla niej nowe stanowisko. Administratorzy nie edytują już pól kariery w formularzu użytkownika, a dotychczasowe wartości zostały wyzerowane — menedżerowie zapisują obecne stanowisko każdej osoby jako pierwszy wpis osi czasu.`,
  },
  {
    version: "2.14.0",
    date: "2026-08-14",
    en: `The Trend chart now compares teams directly. Instead of picking one team from a list, every team of the current view is a pill under the chart — toggle pills on and off to draw several teams as separate lines on the same chart. In "Teams I manage" the familiar calculation switch decides what each line counts: "Direct members only" or "Including everyone below". The metric switch (eNPS or a question's favorable share) works as before.`,
    pl: `Wykres trendu porównuje teraz zespoły bezpośrednio. Zamiast wybierać jeden zespół z listy, każdy zespół bieżącego widoku jest pigułką pod wykresem — włączasz i wyłączasz pigułki, aby narysować kilka zespołów jako osobne linie na tym samym wykresie. W „Zespołach, którymi zarządzam" znajomy przełącznik obliczeń decyduje, co liczy każda linia: „Tylko bezpośredni członkowie" albo „Razem ze wszystkimi poniżej". Przełącznik metryki (eNPS albo udział odpowiedzi pozytywnych dla pytania) działa jak dotąd.`,
  },
  {
    version: "2.13.0",
    date: "2026-08-14",
    en: `The Trend tab follows the same two views as Results. "Teams I belong to" shows a single line — your team's direct members over the closed cycles — while "Teams I manage" keeps the full comparison chart with a toggleable line for the team's members, everyone below, and each sub-team. The metric switch (eNPS or a question's favorable share) works in both views, and each tab remembers its own view choice.`,
    pl: `Zakładka Trend działa teraz w tych samych dwóch widokach co Wyniki. „Zespoły, do których należę" pokazuje jedną linię — bezpośrednich członków Twojego zespołu w kolejnych zamkniętych cyklach — a „Zespoły, którymi zarządzam" zachowuje pełny wykres porównawczy z przełączalnymi liniami dla członków zespołu, wszystkich poniżej i każdego podzespołu. Przełącznik metryki (eNPS albo udział odpowiedzi pozytywnych dla pytania) działa w obu widokach, a każda zakładka pamięta swój wybór widoku osobno.`,
  },
  {
    version: "2.12.0",
    date: "2026-08-14",
    en: `Pulse results, organized by your role. The Results tab now has two clear views instead of one mode switch: "Teams I belong to" shows only the teams you are a member of, and "Teams I manage" shows the teams you manage — directly or through the managers below you. In the managed view a calculation toggle decides what the numbers cover: "Direct members only" counts just each team's own roster, while "Including everyone below" also counts everyone reporting into it. The separate "Sub-team comparison" table is gone — the managed view with the toggle, and the Trend tab, cover what it did more clearly.`,
    pl: `Wyniki pulsu uporządkowane według Twojej roli. Zakładka Wyniki ma teraz dwa czytelne widoki zamiast jednego przełącznika trybu: „Zespoły, do których należę" pokazuje tylko zespoły, których jesteś członkiem/członkinią, a „Zespoły, którymi zarządzam" — zespoły, którymi zarządzasz bezpośrednio lub poprzez menedżerów poniżej. W widoku zarządzania przełącznik obliczeń decyduje, co obejmują liczby: „Tylko bezpośredni członkowie" liczy wyłącznie skład danego zespołu, a „Razem ze wszystkimi poniżej" — także wszystkich, którzy do niego raportują. Osobna tabela „Porównanie podzespołów" znika — widok zarządzania z przełącznikiem oraz zakładka Trend pokazują to samo czytelniej.`,
  },
  {
    version: "2.11.0",
    date: "2026-08-14",
    en: `Watch your teams' pulse over time. The Pulse section grew a Trend tab: pick a team and see how its results move across the closed survey cycles — the team's direct members, the team with everyone below it, and each sub-team as separate lines on one chart, with chips to show or hide any line. A metric switch charts either the eNPS score or, for each fixed survey question, the share of favorable answers (the rotating question has no trend — it changes between cycles). Anonymity rules are unchanged: a cycle where a group had fewer than 3 responses — or one you did not take part in — simply leaves a gap in the line.`,
    pl: `Obserwuj puls swoich zespołów w czasie. Sekcja Pulsu zyskała zakładkę Trend: wybierz zespół i zobacz, jak jego wyniki zmieniają się w kolejnych zamkniętych cyklach ankiety — członkowie zespołu, zespół ze wszystkimi poniżej i każdy podzespół jako osobne linie na jednym wykresie, z żetonami do pokazywania i ukrywania każdej linii. Przełącznik metryki rysuje albo wynik eNPS, albo — dla każdego stałego pytania ankiety — udział odpowiedzi pozytywnych (pytanie rotacyjne nie ma trendu — zmienia się między cyklami). Zasady anonimowości pozostają bez zmian: cykl, w którym grupa miała mniej niż 3 odpowiedzi — albo w którym nie wziąłeś/wzięłaś udziału — po prostu zostawia przerwę w linii.`,
  },
  {
    version: "2.10.0",
    date: "2026-08-14",
    en: `Compare your sub-teams at a glance. The pulse results tab grew a third view next to "Team members only" and "The team and everyone below" (the clearer new name of "Including sub-teams"): Sub-team comparison. For each of your teams it shows one packed table — a row for the people reporting directly to the team plus a row per sub-team (each covering that sub-team and everything below it) — with the response rate, the color-coded eNPS score and its change versus the previous cycle, and the favorable share for every survey question, side by side. Anonymity rules are unchanged: any row with fewer than 3 responses shows only its response count, and this view never shows comments.`,
    pl: `Porównaj swoje podzespoły jednym spojrzeniem. Zakładka wyników pulsu zyskała trzeci widok obok „Tylko członkowie zespołu" i „Zespół i wszyscy poniżej" (to czytelniejsza nowa nazwa opcji „Razem z podzespołami"): Porównanie podzespołów. Dla każdego z Twoich zespołów pokazuje jedną zwartą tabelę — wiersz dla osób raportujących bezpośrednio do zespołu oraz wiersz na każdy podzespół (każdy obejmuje ten podzespół i wszystkich poniżej) — z odsetkiem odpowiedzi, kolorowanym wynikiem eNPS i jego zmianą względem poprzedniego cyklu oraz udziałem odpowiedzi pozytywnych dla każdego pytania ankiety, obok siebie. Zasady anonimowości pozostają bez zmian: każdy wiersz z mniej niż 3 odpowiedziami pokazuje tylko liczbę odpowiedzi, a ten widok nigdy nie pokazuje komentarzy.`,
  },
  {
    version: "2.9.0",
    date: "2026-08-14",
    en: `Done/not-done goals grew into plans. The old yes-or-no goal type is now called Plan and holds an ordered list of milestones, each with its own description and checkbox. The manager defines the milestones while the goal is a draft (add, edit, reorder, remove — a plan needs at least one milestone to be activated), and once the goal is active both the manager and the team member tick milestones off (or back on) from the Update screen, optionally with a comment — every change lands in the goal's history and notifies the other party, as before. Completed milestones are visibly settled: struck through and dimmed wherever the list appears, and goal lists show the plan's progress as a "done / total" count. Existing yes-or-no goals were converted automatically: each carries a single "Done" milestone reflecting its previous state.`,
    pl: `Cele „zrobione/niezrobione" wyrosły na plany. Dawny zero-jedynkowy typ celu nazywa się teraz Plan i zawiera uporządkowaną listę kamieni milowych, każdy z własnym opisem i polem wyboru. Menedżer definiuje kamienie milowe, dopóki cel jest szkicem (dodawanie, edycja, zmiana kolejności, usuwanie — plan potrzebuje co najmniej jednego kamienia milowego, żeby dało się go aktywować), a gdy cel jest aktywny, zarówno menedżer, jak i członek zespołu odhaczają kamienie milowe (albo cofają odhaczenie) na ekranie aktualizacji, opcjonalnie z komentarzem — każda zmiana trafia do historii celu i powiadamia drugą stronę, tak jak dotąd. Ukończone kamienie milowe widać od razu: są przekreślone i przygaszone wszędzie tam, gdzie pojawia się lista, a listy celów pokazują postęp planu jako licznik „ukończone / wszystkie". Istniejące cele zero-jedynkowe zostały przekonwertowane automatycznie: każdy ma teraz jeden kamień milowy „Done" odzwierciedlający poprzedni stan.`,
  },
  {
    version: "2.8.2",
    date: "2026-08-14",
    en: `Histories read like news now. Every History tab — feedback, 1:1 meetings, goals, team KPIs, and performance reviews — shows the newest entries first, just like notifications, so the latest change is always at the top instead of at the end of a growing timeline. The 1:1 action items' "Carried over" history follows the same rule: the current copy first, its origins below.`,
    pl: `Historie czyta się teraz jak wiadomości. Każda zakładka „Historia" — feedbacku, spotkań 1:1, celów, KPI zespołów i ocen okresowych — pokazuje najnowsze wpisy jako pierwsze, tak jak powiadomienia, więc ostatnia zmiana jest zawsze na górze, a nie na końcu rosnącej osi czasu. Historia „Przeniesione” punktów działań z 1:1 działa według tej samej reguły: najpierw bieżąca kopia, niżej jej początki.`,
  },
  {
    version: "2.8.1",
    date: "2026-08-14",
    en: `Goals start clean. A new goal no longer pretends to have progress: instead of an automatic 0 (or "Not achieved"), it simply has no recorded value until someone enters the first one — lists show a dash, the goal view says "No value recorded yet", and the history's first entry reads "Progress set to X". Existing goals whose value was never actually set were cleaned up the same way. On the update screen the value field is now optional while the goal has no value, so a comment-only status note works there too (a value, once set, cannot be unset). The Lifecycle menu also got its icons.`,
    pl: `Cele zaczynają z czystą kartą. Nowy cel nie udaje już postępu: zamiast automatycznego 0 (albo „Nieosiągnięty") po prostu nie ma zapisanej wartości, dopóki ktoś nie wprowadzi pierwszej — listy pokazują kreskę, widok celu mówi „Nie zapisano jeszcze żadnej wartości", a pierwszy wpis w historii brzmi „Ustawiono postęp na X". Istniejące cele, których wartości nikt nigdy nie ustawił, zostały wyczyszczone w ten sam sposób. Na ekranie aktualizacji pole wartości jest teraz opcjonalne, dopóki cel nie ma wartości, więc działa tam też sama notatka z komentarzem (raz ustawionej wartości nie można cofnąć). Menu „Cykl życia" dostało też swoje ikony.`,
  },
  {
    version: "2.8.0",
    date: "2026-08-14",
    en: `Goal progress belongs to both of you. Team members can now update the progress of their own active goals — not just watch: an active goal's row (and its details view) shows an Update button for both the manager and the team member, leading to a focused update screen where only the current value can be changed. Each update can carry an optional comment giving the context of the change ("what happened here?") — comments land in the goal's history and are stored encrypted, and every update notifies the other party (bell and email). The goal's lifecycle stays with the manager: active rows in the goals list gained a Lifecycle menu with Return to draft and Archive, both asking for confirmation first (archiving still records the mandatory summary). Saving with nothing changed now tells you there is nothing to save, and closing the update screen with unsaved changes asks before discarding them.`,
    pl: `Postęp celu należy do Was obojga. Członkowie zespołu mogą teraz aktualizować postęp swoich aktywnych celów — a nie tylko go obserwować: wiersz aktywnego celu (oraz jego widok szczegółów) pokazuje przycisk „Aktualizuj" zarówno menedżerowi, jak i członkowi zespołu, prowadząc do skupionego ekranu aktualizacji, na którym można zmienić wyłącznie wartość bieżącą. Każda aktualizacja może mieć opcjonalny komentarz z kontekstem zmiany („co się tu wydarzyło?") — komentarze trafiają do historii celu i są przechowywane zaszyfrowane, a każda aktualizacja powiadamia drugą stronę (dzwonek i e-mail). Cykl życia celu pozostaje przy menedżerze: aktywne wiersze na liście celów zyskały menu „Cykl życia" z akcjami „Wróć do szkicu" i „Zarchiwizuj cel", obie z potwierdzeniem (archiwizacja nadal wymaga podsumowania). Zapis bez żadnych zmian informuje teraz, że nie ma nic do zapisania, a zamknięcie ekranu aktualizacji z niezapisanymi zmianami pyta, zanim je odrzuci.`,
  },
  {
    version: "2.7.0",
    date: "2026-08-12",
    en: `Quadrants view for team performance. The Team's performance tab gained a third view next to Table and Distribution: pick two rating categories for the X and Y axes (attitude, delivery, skills, overall) and see every rated team member's avatar placed on a 6×6 plane — people with identical ratings sit together as a group, the plane's coloring runs from orange (low on both axes) to green (high on both), and swapping an axis re-draws instantly. People without a rating for the picked axes are listed below the plane. The period and all filters apply to this view exactly like to the other two.`,
    pl: `Widok kwadrantów dla wyników zespołu. Zakładka wyników zespołu zyskała trzeci widok obok Tabeli i Rozkładu: wybierz dwie kategorie ocen dla osi X i Y (nastawienie, dostarczanie, umiejętności, ogółem), a każda oceniona osoba z zespołu pojawi się jako awatar na płaszczyźnie 6×6 — osoby z identycznymi ocenami stoją razem jako grupa, kolory płaszczyzny biegną od pomarańczowego (nisko na obu osiach) do zielonego (wysoko na obu), a zamiana osi natychmiast przerysowuje widok. Osoby bez oceny dla wybranych osi są wymienione pod płaszczyzną. Okres i wszystkie filtry działają w tym widoku dokładnie tak samo jak w dwóch pozostałych.`,
  },
  {
    version: "2.6.4",
    date: "2026-08-12",
    en: `Pulse results explained. The results tab now carries small info icons with plain-language explanations of how each figure is calculated: the eNPS score (promoter/passive/detractor bands and the −100..+100 scale), and every column of the per-question table — mean, favorable, unfavorable, the n count, and both change-vs-previous-cycle columns. Hover (or focus) an icon to see its explanation.`,
    pl: `Wyniki pulsu z objaśnieniami. Zakładka wyników ma teraz małe ikony informacyjne z prostymi objaśnieniami, jak liczona jest każda wartość: wynik eNPS (grupy promotorów/neutralnych/krytyków i skala od −100 do +100) oraz każda kolumna tabeli pytań — średnia, odpowiedzi pozytywne i negatywne, liczba n oraz obie kolumny zmian względem poprzedniego cyklu. Najedź na ikonę (lub ją zaznacz), aby zobaczyć objaśnienie.`,
  },
  {
    version: "2.6.3",
    date: "2026-08-12",
    en: `Tighter Kudos previews. Collapsed cards on the Kudos wall now show three lines of content instead of five, so more kudos fit on screen at once — "Show more" still expands the full text whenever a card overflows.`,
    pl: `Zwięźlejsze podglądy Kudos. Zwinięte karty na tablicy Kudos pokazują teraz trzy linie treści zamiast pięciu, więc na ekranie mieści się naraz więcej kudosów — „Pokaż więcej" nadal rozwija pełny tekst, gdy karta się nie mieści.`,
  },
  {
    version: "2.6.2",
    date: "2026-08-11",
    en: `Pulse results hardening. An audit of the results calculation confirmed the algorithm follows the standard eNPS methodology and added a battery of edge-case tests (score ties, declines, all-"not applicable" questions, tiny teams). Improvements that came out of it: the eNPS score is now computed in a way immune to floating-point drift for hairline ties; the per-question table gained a "Δ favorable" column showing how the favorable share changed versus the previous cycle; the headline score carries a contextual color and label (concern / okay / good / excellent); and small groups show a reminder that individual answers move the numbers a lot.`,
    pl: `Wzmocnienie wyników pulse. Audyt obliczania wyników potwierdził, że algorytm stosuje standardową metodologię eNPS, i dodał baterię testów przypadków brzegowych (remisy wyniku, spadki, pytania w całości „nie dotyczy", małe zespoły). Ulepszenia, które z niego wynikły: wynik eNPS jest teraz liczony w sposób odporny na dryf zmiennoprzecinkowy przy granicznych remisach; tabela pytań zyskała kolumnę „Δ pozytywnych" pokazującą zmianę udziału odpowiedzi pozytywnych względem poprzedniego cyklu; główny wynik ma kontekstowy kolor i etykietę (niepokojący / w porządku / dobry / świetny); a małe grupy widzą przypomnienie, że pojedyncze odpowiedzi mocno zmieniają te liczby.`,
  },
  {
    version: "2.6.1",
    date: "2026-08-11",
    en: `Dictionary editor polish. The two text columns in the dictionary editor now carry visible "English" and "Polish" headers, so it is always clear which language goes where — previously the hint disappeared as soon as a field was filled.`,
    pl: `Dopracowanie edytora słowników. Dwie kolumny tekstowe w edytorze słowników mają teraz widoczne nagłówki „Angielski" i „Polski", więc zawsze wiadomo, który język wpisać gdzie — wcześniej podpowiedź znikała, gdy tylko pole zostało wypełnione.`,
  },
  {
    version: "2.6.0",
    date: "2026-08-11",
    en: `Dictionaries speak both languages. Every dictionary entry — career paths, specializations, seniority levels, and the pulse survey's rotating questions — now holds an English and a Polish text, and the app shows the one matching your language. That closes the gap where pulse question 6 stayed English for Polish users while every other question was translated: career profiles on people cards, the reviews dashboard, and the pulse survey and its results all follow your language now. Administrators edit both texts side by side in the dictionary editor; the built-in values ship with Polish translations out of the box.`,
    pl: `Słowniki mówią w obu językach. Każdy wpis słownika — ścieżki kariery, specjalizacje, poziomy zaszeregowania i pytania rotacyjne ankiety pulse — ma teraz tekst angielski i polski, a aplikacja pokazuje ten zgodny z Twoim językiem. To domyka lukę, w której pytanie 6 ankiety pulse pozostawało po angielsku dla polskich użytkowników, choć wszystkie inne pytania były przetłumaczone: profile kariery na kartach osób, panel ocen okresowych oraz ankieta pulse i jej wyniki podążają teraz za Twoim językiem. Administratorzy edytują oba teksty obok siebie w edytorze słowników; wbudowane wartości mają polskie tłumaczenia od razu.`,
  },
  {
    version: "2.5.9",
    date: "2026-08-11",
    en: `Pulse survey polish. Answering a question no longer jumps ahead on its own — you always move forward with the Next button, so it is clear which question you are on (all questions remain required). The agreement answers are now stacked vertically, which keeps the empty radio circles from blending with the colored scale markers, and the 0–10 scale's end labels sit exactly under 0 and 10. Finally, once you have submitted the survey, the tab shows a clear "your answers are saved" notice with an "Edit my answers" button instead of silently reopening the first question.`,
    pl: `Dopracowanie ankiety pulse. Odpowiedź na pytanie nie przeskakuje już samoczynnie dalej — do przodu przechodzisz zawsze przyciskiem „Dalej", więc wiadomo, na którym pytaniu jesteś (wszystkie pytania pozostają wymagane). Odpowiedzi na skali zgody są teraz ułożone pionowo, dzięki czemu puste kółka nie zlewają się z kolorowymi znacznikami skali, a etykiety końców skali 0–10 znajdują się dokładnie pod 0 i 10. Wreszcie po wysłaniu ankiety zakładka pokazuje czytelną informację „Twoje odpowiedzi są zapisane" z przyciskiem „Edytuj moje odpowiedzi" zamiast po cichu otwierać pierwsze pytanie od nowa.`,
  },
  {
    version: "2.5.8",
    date: "2026-08-11",
    en: `The navigation menu scrolls. On shorter screens, expanding a section like Config could push the bottom menu entries off the screen with no way to reach them. The menu list now scrolls — mouse wheel included — whenever it outgrows the window, and the version stamp stays pinned at the bottom. Also: on the Feature flags screen, user names now open the user details view, just like names everywhere else in the app.`,
    pl: `Menu nawigacji się przewija. Na niższych ekranach rozwinięcie sekcji takiej jak Konfiguracja mogło wypchnąć dolne pozycje menu poza ekran bez możliwości dotarcia do nich. Lista menu przewija się teraz — także kółkiem myszy — zawsze gdy przerośnie okno, a stopka z wersją pozostaje przypięta na dole. Dodatkowo: na ekranie Flag funkcji nazwy użytkowników otwierają teraz widok szczegółów użytkownika, tak jak nazwy wszędzie indziej w aplikacji.`,
  },
  {
    version: "2.5.7",
    date: "2026-08-11",
    en: `Team details has its own address. The team page now lives at /teams/…/details — the URL finally says what the page is, after the members screen grew into the full team-details view over the last releases. Old links keep working: both the former members and subordinates addresses redirect to the new one, bookmarks included.`,
    pl: `Szczegóły zespołu mają własny adres. Strona zespołu znajduje się teraz pod /teams/…/details — adres w końcu mówi, czym jest ta strona, po tym jak ekran członków rozrósł się w ostatnich wydaniach do pełnego widoku szczegółów zespołu. Stare linki nadal działają: zarówno dawny adres członków, jak i podwładnych przekierowuje do nowego, łącznie z zakładkami.`,
  },
  {
    version: "2.5.6",
    date: "2026-08-11",
    en: `Tour completeness and housekeeping. The guided tour now also introduces the email-notification settings reached from the account menu, so every screen has its stop. Under the hood, an external code audit was reviewed and applied: documentation now matches the product exactly, a handful of unused code paths were removed, and browser tests cover several previously untested flows — deleting a notification, unpaid days off, and taking a performance review all the way back from published to deleted.`,
    pl: `Kompletność samouczka i porządki. Samouczek wprowadza teraz także ustawienia powiadomień e-mail dostępne z menu konta, więc każdy ekran ma swój przystanek. Pod maską przejrzeliśmy i zastosowaliśmy zewnętrzny audyt kodu: dokumentacja dokładnie odpowiada teraz produktowi, usunęliśmy trochę nieużywanego kodu, a testy przeglądarkowe pokrywają kilka wcześniej nietestowanych ścieżek — usunięcie powiadomienia, bezpłatne dni wolne oraz cofnięcie oceny okresowej całą drogę od opublikowanej do usuniętej.`,
  },
  {
    version: "2.5.5",
    date: "2026-08-11",
    en: `One team page for everyone. The separate per-team subordinates screen is gone — clicking a team name always opens the team details page, which now adapts to who you are: the team's manager sees their people as the familiar stat cards with quick actions, administrators see the roster with member management, and an admin who also manages the team gets both. The extra "Subordinates" button on My teams is gone too — the team name is the way in.`,
    pl: `Jedna strona zespołu dla wszystkich. Osobny ekran podwładnych zespołu zniknął — kliknięcie nazwy zespołu zawsze otwiera stronę szczegółów zespołu, która dostosowuje się teraz do tego, kim jesteś: menedżer zespołu widzi swoich ludzi jako znane karty ze statystykami i szybkimi akcjami, administratorzy widzą skład z zarządzaniem członkami, a administrator, który jednocześnie zarządza zespołem, dostaje jedno i drugie. Dodatkowy przycisk „Podwładni" w Moich zespołach również zniknął — wejściem jest nazwa zespołu.`,
  },
  {
    version: "2.5.4",
    date: "2026-08-10",
    en: `Team names are now links. Wherever a team appears — the Teams list, a user's Teams screen, the team badges on people cards and on the Feature flags screen, and the My teams tab — clicking its name opens the team details view. The separate "Members" buttons are gone. On My teams, a "Subordinates" button still opens the per-team card view with collaboration stats. Together with the previous release: people and teams are opened by clicking their names, everywhere.`,
    pl: `Nazwy zespołów są teraz linkami. Wszędzie tam, gdzie pojawia się zespół — na liście Zespołów, na ekranie Zespoły użytkownika, na odznakach zespołów na kartach osób i na ekranie Flagi funkcji oraz w zakładce Moje zespoły — kliknięcie jego nazwy otwiera widok szczegółów zespołu. Osobne przyciski „Członkowie" zniknęły. W Moich zespołach przycisk „Podwładni" nadal otwiera widok kart zespołu ze statystykami współpracy. Razem z poprzednim wydaniem: osoby i zespoły otwiera się, klikając ich nazwy — wszędzie.`,
  },
  {
    version: "2.5.3",
    date: "2026-08-10",
    en: `Team details view. A team's Members screen is now a full team-details view: the team name and its manager sit at the top as read-only fields, with the member roster below under its own header. The manager's name is clickable — like everywhere else since the last release, it opens their user details.`,
    pl: `Widok szczegółów zespołu. Ekran Członkowie zespołu jest teraz pełnym widokiem szczegółów zespołu: nazwa zespołu i jego menedżer znajdują się na górze jako pola tylko do odczytu, a skład zespołu poniżej pod własnym nagłówkiem. Imię i nazwisko menedżera jest klikalne — tak jak wszędzie od poprzedniego wydania, otwiera jego/jej szczegóły użytkownika.`,
  },
  {
    version: "2.5.2",
    date: "2026-08-10",
    en: `Names are now links. On the Users and Teams lists, a team's roster, and a user's Teams screen, clicking a person's name opens their details view directly — the separate "User details" buttons are gone, which also declutters the tables. Your own name and deleted users stay plain, as before.`,
    pl: `Imiona i nazwiska są teraz linkami. Na listach Użytkowników i Zespołów, w składzie zespołu oraz na ekranie Zespoły użytkownika kliknięcie czyjegoś imienia i nazwiska otwiera bezpośrednio widok szczegółów tej osoby — osobne przyciski „Szczegóły użytkownika" zniknęły, co dodatkowo porządkuje tabele. Twoje własne imię i nazwisko oraz usunięci użytkownicy pozostają zwykłym tekstem, jak dotychczas.`,
  },
  {
    version: "2.5.1",
    date: "2026-08-10",
    en: `Kudos cards polished. Each kudos now sits in the same bordered content frame the rest of the app uses, and the preview shows properly rendered formatting instead of raw markdown source. Short kudos display in full with nothing to click; only longer ones are trimmed to five lines with an explicit "Show more" / "Show less" control below.`,
    pl: `Dopracowane karty Kudos. Każdy kudos znajduje się teraz w tej samej obramowanej ramce treści, której używa reszta aplikacji, a podgląd pokazuje poprawnie wyrenderowane formatowanie zamiast surowego zapisu markdown. Krótkie kudosy wyświetlają się w całości i nie mają nic do klikania; tylko dłuższe są przycinane do pięciu linii z wyraźnym przyciskiem „Pokaż więcej" / „Pokaż mniej" poniżej.`,
  },
  {
    version: "2.5.0",
    date: "2026-08-10",
    en: `Emoji everywhere. The rich-text editor toolbar (feedback, templates, alerts, goals, team KPIs) gains an emoji button with a full picker — search, categories, skin tones, in your language. The same picker sits in comment and summary fields too: 1:1 discussion points and action items, review summaries, closing summaries, pulse comments, request messages and days-off correction comments. And GitHub-style codes like :tada: now render as real emoji wherever formatted text is displayed — including the Kudos wall.`,
    pl: `Emoji wszędzie. Pasek narzędzi edytora tekstu (feedback, szablony, alerty, cele, KPI zespołów) zyskuje przycisk emoji z pełnym wyborem — wyszukiwarka, kategorie, odcienie skóry, w Twoim języku. Ten sam wybór znajdziesz też w polach komentarzy i podsumowań: punkty dyskusji i zadania ze spotkań 1:1, podsumowania ocen, podsumowania zamknięcia, komentarze pulsu, wiadomości próśb oraz komentarze korekt dni wolnych. A kody w stylu GitHuba, takie jak :tada:, wyświetlają się teraz jako prawdziwe emoji wszędzie tam, gdzie pokazujemy sformatowany tekst — także na ścianie Kudos.`,
  },
  {
    version: "2.4.2",
    date: "2026-08-10",
    en: `Tidier dashboard tiles. The stat tiles at the top of the Dashboard now line up: every tile reserves the same space for its label, so the numbers sit on one line across the row regardless of how long a label is (also in Polish, where labels run longer). The "vs previous 30 days" trend under the received-feedback count moved into a small info icon next to the number — hover it to see the comparison — so all tiles share the same clean shape.`,
    pl: `Bardziej uporządkowane kafelki pulpitu. Kafelki statystyk na górze Pulpitu są teraz wyrównane: każdy kafelek rezerwuje tyle samo miejsca na etykietę, więc liczby leżą w jednej linii w całym rzędzie niezależnie od długości etykiety (także po polsku, gdzie etykiety są dłuższe). Trend „vs poprzednie 30 dni" pod liczbą otrzymanego feedbacku przenieśliśmy do małej ikony informacji obok liczby — najedź na nią, aby zobaczyć porównanie — dzięki czemu wszystkie kafelki mają ten sam czysty kształt.`,
  },
  {
    version: "2.4.1",
    date: "2026-08-09",
    en: `Consistency fixes across the app. People pickers no longer truncate in large organizations — every list that offers users, teams, or direct reports now loads all of them, not just the first hundred (the "ask for feedback" provider picker, team rosters, and the goal, 1:1, and review subordinate pickers included). Success states now use one color everywhere: the notification bell's sent/activated/published/accepted entries match the teal badges the tables use. The pulse survey tabs share one width, "You" and deleted users render consistently on the Kudos wall and participation lists, and changes managers make to days-off budget corrections are now recorded in the security audit log.`,
    pl: `Poprawki spójności w całej aplikacji. Listy wyboru osób nie ucinają się już w dużych organizacjach — każda lista oferująca użytkowników, zespoły lub podwładnych ładuje teraz wszystkich, a nie tylko pierwszą setkę (w tym wybór dostarczycieli w prośbie o feedback, składy zespołów oraz wybór podwładnych przy celach, spotkaniach 1:1 i ocenach). Stany sukcesu mają teraz jeden kolor wszędzie: wpisy dzwonka o wysłaniu, aktywacji, publikacji i akceptacji pasują do morskich odznak w tabelach. Zakładki ankiety pulsu mają wspólną szerokość, „Ty" i usunięci użytkownicy wyświetlają się spójnie na ścianie Kudos i listach udziału, a zmiany korekt budżetu dni wolnych wprowadzane przez menedżerów są teraz zapisywane w dzienniku audytu.`,
  },
  {
    version: "2.4.0",
    date: "2026-08-09",
    en: `Optional two-step sign-in. Administrators can now require a second sign-in step for selected accounts: with the new MFA flag enabled, entering the correct password emails you a 6-digit code, and signing in finishes only once you type it in. Codes expire after a few minutes and each one works exactly once. MFA is off for everyone by default — an administrator enables it per person on the user's Features screen, or for a whole team at once on the Feature flags screen.`,
    pl: `Opcjonalne logowanie dwuetapowe. Administratorzy mogą teraz wymagać drugiego kroku logowania dla wybranych kont: przy włączonej nowej fladze MFA po wpisaniu poprawnego hasła otrzymujesz e-mailem 6-cyfrowy kod, a logowanie kończy się dopiero po jego wpisaniu. Kody wygasają po kilku minutach i każdy działa dokładnie raz. MFA jest domyślnie wyłączone dla wszystkich — administrator włącza je pojedynczo na ekranie Funkcje użytkownika albo dla całego zespołu naraz na ekranie Flagi funkcji.`,
  },
  {
    version: "2.3.0",
    date: "2026-08-09",
    en: `Notifications now reach your inbox too. Every notification the app shows you — a feedback request, a published review, an accepted leave, a pulse survey opening — is also sent to your email address the moment it appears, in both English and Polish, with a link straight to the item when there is one. That way you learn about things that concern you even on days you don't open Lettuce. It's on for everyone by default; if you'd rather keep notifications in-app only, the new "Email notifications" entry in your account menu (top right) has a single switch to turn the emails off — and back on — whenever you like.`,
    pl: `Powiadomienia trafiają teraz także na Twoją skrzynkę. Każde powiadomienie, które aplikacja Ci pokazuje — prośba o feedback, opublikowana ocena, zaakceptowany urlop, otwarcie ankiety pulsu — wysyłamy również na Twój adres e-mail w chwili, gdy się pojawia, po angielsku i po polsku, z linkiem prowadzącym wprost do elementu, którego dotyczy. Dzięki temu dowiadujesz się o sprawach, które Cię dotyczą, nawet w dni, gdy nie otwierasz Lettuce. Opcja jest domyślnie włączona dla wszystkich; jeśli wolisz powiadomienia tylko w aplikacji, nowa pozycja „Powiadomienia e-mail" w menu konta (prawy górny róg) ma jeden przełącznik, którym w każdej chwili wyłączysz — i ponownie włączysz — wysyłkę.`,
  },
  {
    version: "2.2.0",
    date: "2026-08-09",
    en: `Kudos — public feedback finally has a home. Until now a feedback marked Public was readable by anyone in theory, but nobody was told it existed. The new "Kudos" entry in the menu opens a wall of every public feedback across the organization, newest first: who gave it, who received it, and the content itself, trimmed to five lines — click a card to read the whole thing. No filters and no page buttons; just scroll, and older kudos keep loading. Part of the Feedbacks feature, so it follows the same feature flag.`,
    pl: `Kudos — publiczny feedback ma wreszcie swoje miejsce. Dotąd feedback oznaczony jako publiczny teoretycznie mógł przeczytać każdy, ale nikt nie wiedział o jego istnieniu. Nowa pozycja „Kudos" w menu otwiera ścianę wszystkich publicznych feedbacków z całej organizacji, od najnowszych: kto go przekazał, kto otrzymał i sama treść, przycięta do pięciu linii — kliknij kartę, aby przeczytać całość. Bez filtrów i bez przycisków stron; po prostu przewijasz, a starsze kudosy się dogrywają. To część funkcji Feedbacki, więc podlega tej samej fladze funkcji.`,
  },
  {
    version: "2.1.1",
    date: "2026-08-09",
    en: `The guided tour now covers the whole app. It had fallen behind as new screens landed, so it gained thirteen steps: the "My performance" tab, all three Days off tabs, all three Pulse tabs, and the Config screens it never mentioned — Review periods, Public holidays, Pulse cycles, Feature flags and Alerts — plus a stop at the Dictionaries group. Every left-menu entry and every tab it opens is now explained, and each step still appears only for people who can actually see that screen.`,
    pl: `Przewodnik obejmuje teraz całą aplikację. Nie nadążał za nowymi ekranami, więc zyskał trzynaście kroków: zakładkę „Moje oceny", wszystkie trzy zakładki Dni wolnych, wszystkie trzy zakładki Pulsu oraz ekrany Konfiguracji, o których dotąd milczał — Okresy ocen, Święta, Cykle pulsu, Flagi funkcji i Alerty — a także przystanek przy grupie Słowniki. Każda pozycja lewego menu i każda otwierana przez nią zakładka ma teraz swoje wyjaśnienie, a poszczególne kroki nadal pokazują się tylko tym, którzy dany ekran faktycznie widzą.`,
  },
  {
    version: "2.1.0",
    date: "2026-08-08",
    en: `Feature flags can now be changed for a whole team at once. The Feature flags screen (Config) gains a Team filter and a Teams column showing each user's teams, and two new bulk actions — "Enable for all matching" and "Disable for all matching" — that flip the picked feature for every user matching the current filters, after a confirmation stating exactly how many people will be affected. Pick a team, click once, done.`,
    pl: `Flagi funkcji można teraz zmieniać dla całego zespołu naraz. Ekran Flagi funkcji (Konfiguracja) zyskuje filtr Zespół i kolumnę Zespoły z zespołami każdego użytkownika oraz dwie nowe akcje zbiorcze — „Włącz dla wszystkich pasujących" i „Wyłącz dla wszystkich pasujących" — które przełączają wybraną funkcję dla każdego użytkownika pasującego do bieżących filtrów, po potwierdzeniu z dokładną liczbą osób objętych zmianą. Wybierasz zespół, klikasz raz, gotowe.`,
  },
  {
    version: "2.0.1",
    date: "2026-08-08",
    en: `The pulse survey is now a step-by-step wizard: one question per screen, with Back and Next to move around and an automatic step forward right after you answer. Progress shows both where you are ("Question 3 of 7") and how much is answered. Answers are also color-coded by favourability — from orange for the least favourable ("Strongly disagree", low eNPS scores) through yellow to green for the most favourable ("Strongly agree", high scores) — the same color language as the performance-review ratings.`,
    pl: `Ankieta pulsu jest teraz krok po kroku: jedno pytanie na ekran, z przyciskami Wstecz i Dalej oraz automatycznym przejściem dalej zaraz po udzieleniu odpowiedzi. Pasek postępu pokazuje zarówno miejsce w ankiecie („Pytanie 3 z 7"), jak i liczbę udzielonych odpowiedzi. Odpowiedzi mają też kolory według przychylności — od pomarańczowego dla najmniej przychylnych („Zdecydowanie się nie zgadzam", niskie oceny eNPS) przez żółty po zielony dla najbardziej przychylnych („Zdecydowanie się zgadzam", wysokie oceny) — ten sam język kolorów co oceny okresowe.`,
  },
  {
    version: "2.0.0",
    date: "2026-08-08",
    en: `Pulse surveys arrive — a new major feature, and the reason for the 2.0 version. Every few weeks the administrator opens a short anonymous survey: the eNPS question ("How likely are you to recommend this company as a place to work?"), four fixed statements about everyday work, one rotating question drawn from an admin-editable bank, and an optional written comment. You'll find it under the new "Pulse" entry in the menu, get a notification when a cycle opens, and can edit your answers until the cycle closes.

Results are anonymous by design. Once a cycle closes, the Results tab shows each team's eNPS, the promoter/passive/detractor split, per-question scores with changes against the previous cycle, and an eNPS trend chart — always aggregated by team (your teams and those below them), never per person, and only when at least 3 people responded. You see a closed cycle's results if you took part in it. Managers additionally see who has submitted (never the answers) and read the written comments for their teams — anonymized and shuffled; HR sees the same across the whole organization.

Administrators manage everything under Config → Pulse cycles: schedule a cycle (dates prefilled from the new cadence settings), open it, extend it, close it, or cancel it, with participation counts along the way. The rotating-question bank lives under Dictionaries → Pulse questions, and the new Pulse Surveys feature flag works like the other six.`,
    pl: `Debiutują ankiety pulsu — nowa duża funkcja i powód wersji 2.0. Co kilka tygodni administrator otwiera krótką anonimową ankietę: pytanie eNPS („Jak bardzo prawdopodobne jest, że polecisz naszą firmę jako miejsce pracy?"), cztery stałe stwierdzenia o codziennej pracy, jedno pytanie rotacyjne z edytowalnej przez administratora puli oraz opcjonalny komentarz. Znajdziesz ją pod nową pozycją „Puls" w menu, dostaniesz powiadomienie o otwarciu cyklu i możesz edytować swoje odpowiedzi aż do jego zamknięcia.

Wyniki są z założenia anonimowe. Po zamknięciu cyklu zakładka Wyniki pokazuje eNPS każdego zespołu, podział na promotorów/neutralnych/krytyków, wyniki poszczególnych pytań ze zmianami względem poprzedniego cyklu oraz wykres trendu eNPS — zawsze zagregowane per zespół (Twoje zespoły i te poniżej), nigdy per osoba, i tylko gdy odpowiedziały co najmniej 3 osoby. Wyniki zamkniętego cyklu widzisz, jeśli wziąłeś/wzięłaś w nim udział. Menedżerowie dodatkowo widzą, kto wypełnił ankietę (nigdy odpowiedzi), i czytają komentarze swoich zespołów — anonimowe i w losowej kolejności; HR widzi to samo w całej organizacji.

Administratorzy zarządzają wszystkim w Konfiguracja → Cykle pulsu: planują cykl (daty podpowiadane z nowych ustawień częstotliwości), otwierają go, przedłużają, zamykają lub anulują, widząc po drodze liczby uczestników. Pula pytań rotacyjnych mieszka w Słownikach → Pytania pulsu, a nowa flaga funkcji Ankiety pulsu działa jak pozostałe sześć.`,
  },
  {
    version: "1.53.0",
    date: "2026-08-07",
    en: `Administrators can now tailor the app per person with feature flags. Any of the six feature areas — Feedbacks (including self-reflection), 1:1 Meetings, Goals, Team KPIs, Performance Reviews, and Days Off — can be switched off for a specific user, which hides it from their menus, dashboard, cards, and notifications entirely (and blocks the underlying access too). Everything stays on by default. Two places to manage it: "Features" in a user's "Modify" menu on the Users list edits one person's switches, and the new "Feature flags" screen under Config starts from a feature and lets you toggle it per user. Turning a feature back on restores everything, including notifications that arrived in the meantime.`,
    pl: `Administratorzy mogą teraz dopasować aplikację do każdej osoby za pomocą flag funkcji. Każdy z sześciu obszarów — Feedbacki (wraz z autorefleksją), Spotkania 1:1, Cele, KPI zespołów, Oceny okresowe i Dni wolne — można wyłączyć dla wybranego użytkownika, co całkowicie ukrywa go w jego menu, pulpicie, kartach i powiadomieniach (i blokuje też sam dostęp). Domyślnie wszystko pozostaje włączone. Zarządzasz tym w dwóch miejscach: pozycja „Funkcje" w menu „Modyfikuj" na liście użytkowników edytuje przełączniki jednej osoby, a nowy ekran „Flagi funkcji" w Konfiguracji wychodzi od funkcji i pozwala przełączać ją per użytkownik. Ponowne włączenie funkcji przywraca wszystko, łącznie z powiadomieniami, które przyszły w międzyczasie.`,
  },
  {
    version: "1.52.0",
    date: "2026-08-07",
    en: `The Users list is tidier for administrators. The four account actions on each row — Edit details, Change password, Deactivate (or Reactivate), and Delete — are now grouped behind one "Modify" button that opens a small menu, next to the existing "Feedback" one. The actions themselves work exactly as before.`,
    pl: `Lista użytkowników jest bardziej przejrzysta dla administratorów. Cztery akcje konta w każdym wierszu — Edytuj dane, Zmień hasło, Dezaktywuj (lub Aktywuj ponownie) i Usuń — są teraz zgrupowane pod jednym przyciskiem „Modyfikuj", który otwiera małe menu, obok istniejącego przycisku „Feedback". Same akcje działają dokładnie jak wcześniej.`,
  },
  {
    version: "1.51.0",
    date: "2026-08-07",
    en: `Person cards take less space. The feedback actions (Provide, Ask, Request, and the feedback list) are now grouped behind one "Feedbacks" button, and the 1:1 actions (New 1:1 and the meeting list) behind one "1:1 meetings" button — click either to open a small menu. Where only a single action exists (say, just the 1:1 list on a manager's card), it stays a plain button as before. Goals, Performance reviews, and Days off keep their own buttons.

Also fixed: the manager picker on team forms and the Teams filter now offers every user — previously it silently stopped at the first hundred names.`,
    pl: `Karty osób zajmują mniej miejsca. Akcje feedbacku (Wystaw, Poproś, Zamów i lista feedbacków) są teraz zgrupowane pod jednym przyciskiem „Feedbacki", a akcje 1:1 (Nowe 1:1 i lista spotkań) pod przyciskiem „Spotkania 1:1" — kliknięcie otwiera małe menu. Tam, gdzie dostępna jest tylko jedna akcja (np. sama lista 1:1 na karcie menedżera), pozostaje ona zwykłym przyciskiem jak dotąd. Cele, oceny okresowe i dni wolne zachowują własne przyciski.

Poprawione przy okazji: wybór menedżera w formularzach zespołów i filtrze Zespołów obejmuje teraz wszystkich użytkowników — wcześniej po cichu kończył się na pierwszej setce nazwisk.`,
  },
  {
    version: "1.50.0",
    date: "2026-08-07",
    en: `Person cards are easier to read. Each card's details (the Dashboard grids and user details) are now laid out in two columns — labels on the left, values on the right — with one shared split for the whole card, so every value lines up in a single column no matter which section it belongs to. Nothing was added or removed; the same information is simply easier to scan.`,
    pl: `Karty osób czyta się teraz łatwiej. Dane na każdej karcie (siatki Pulpitu i szczegóły osoby) są ułożone w dwie kolumny — etykiety po lewej, wartości po prawej — ze wspólnym podziałem dla całej karty, więc każda wartość trafia do jednej kolumny niezależnie od sekcji, w której się znajduje. Nic nie doszło ani nie zniknęło; te same informacje po prostu łatwiej przejrzeć.`,
  },
  {
    version: "1.49.0",
    date: "2026-08-07",
    en: `Performance-review ratings are now encrypted in the database, just like the written summaries have always been — a database backup or a stolen disk reveals neither the numbers nor the texts of anyone's review. One visible consequence: a review's History tab now records that a rating changed, without showing the old and new values.`,
    pl: `Oceny liczbowe w ocenach okresowych są teraz szyfrowane w bazie danych — tak samo, jak od zawsze pisemne podsumowania. Kopia zapasowa bazy ani skradziony dysk nie ujawnią ani liczb, ani tekstów niczyjej oceny. Jedna widoczna zmiana: zakładka Historia odnotowuje teraz, że ocena się zmieniła, bez pokazywania starej i nowej wartości.`,
  },
  {
    version: "1.48.0",
    date: "2026-08-06",
    en: `Administrators can now deactivate a user account — and bring it back. A deactivated person cannot sign in (they see a clear "account has been deactivated" message) and cannot be newly added to teams or given new goals, 1:1s, reviews, or feedback — but everything they did stays visible exactly as before, and reactivating restores access with the same password. Look for the Deactivate action and the new Status filter on the Users list; inactive accounts carry an "Inactive" badge there.`,
    pl: `Administratorzy mogą teraz dezaktywować konto użytkownika — i je przywrócić. Osoba dezaktywowana nie może się zalogować (widzi wyraźny komunikat „konto zostało dezaktywowane") i nie można jej dodawać do zespołów ani przypisywać nowych celów, spotkań 1:1, ocen czy feedbacków — ale wszystko, co zrobiła, pozostaje widoczne dokładnie jak wcześniej, a ponowna aktywacja przywraca dostęp z tym samym hasłem. Szukaj akcji Dezaktywuj i nowego filtra Status na liście użytkowników; nieaktywne konta mają tam znaczek „Nieaktywny".`,
  },
  {
    version: "1.47.0",
    date: "2026-08-06",
    en: `Search ignores Polish diacritics now. Every list filter (people, teams, goals, KPIs, reviews, feedback, days off, templates, alerts) and every searchable dropdown (picking a manager, a subordinate, a team, a template…) matches accent-insensitively in both directions: typing "zolw" finds "Żółw", and typing "Żółw" finds "Zolw". Capital letters with diacritics work too.`,
    pl: `Wyszukiwanie ignoruje teraz polskie znaki. Każdy filtr list (osoby, zespoły, cele, KPI, oceny, feedbacki, dni wolne, szablony, ogłoszenia) i każda przeszukiwalna lista rozwijana (wybór menedżera, podwładnego, zespołu, szablonu…) dopasowuje bez rozróżniania znaków diakrytycznych w obie strony: wpisując „zolw" znajdziesz „Żółw", a wpisując „Żółw" znajdziesz „Zolw". Wielkie litery ze znakami też działają.`,
  },
  {
    version: "1.46.0",
    date: "2026-08-06",
    en: `Person cards got tidied up. The information on each card (the Dashboard grids and user details) is now grouped into clearly labeled sections: Profile (career path, specialization, seniority), Collaboration (last 1:1, feedback, active goals — with the feedback, 1:1, and goal buttons right there), Performance (last review with its button), and Days off (next vacation and budget left with theirs). Every button now sits next to the information it relates to, instead of piling up at the bottom of the card.`,
    pl: `Karty osób zostały uporządkowane. Informacje na każdej karcie (siatki Pulpitu i szczegóły osoby) są teraz pogrupowane w wyraźnie opisane sekcje: Profil (ścieżka kariery, specjalizacja, poziom), Współpraca (ostatnie 1:1, feedback, aktywne cele — z przyciskami feedbacku, 1:1 i celów tuż obok), Oceny okresowe (ostatnia ocena ze swoim przyciskiem) oraz Dni wolne (najbliższy urlop i pozostały budżet ze swoim). Każdy przycisk sąsiaduje teraz z informacją, której dotyczy, zamiast piętrzyć się na dole karty.`,
  },
  {
    version: "1.45.0",
    date: "2026-08-05",
    en: `Performance found its place in the menu. The left-side item is now called "Performance" and opens two tabs: "My performance" (your published reviews — the old page, unchanged) and, for managers, "Team's performance" — the per-period completion view that used to live as a Dashboard tab. Every big feature in the menu now follows the same shape: your own perspective first, the manager's beside it. Old bookmarks keep working and land on the right tab.`,
    pl: `Oceny okresowe znalazły swoje miejsce w menu. Pozycja po lewej nazywa się teraz „Oceny okresowe" i otwiera dwie zakładki: „Moje oceny" (Twoje opublikowane oceny — dawna strona, bez zmian) oraz, dla menedżerów, „Oceny zespołu" — widok kompletności ocen za wybrany okres, który dotąd był zakładką Pulpitu. Każda duża funkcja w menu ma teraz ten sam kształt: najpierw Twoja perspektywa, obok menedżerska. Stare zakładki w przeglądarce nadal działają i trafiają na właściwą zakładkę.`,
  },
  {
    version: "1.44.0",
    date: "2026-08-05",
    en: `Person cards know about days off now. Your direct reports' cards (on the Dashboard and their details pages) show the start date of their next accepted vacation and how much of this year's paid budget they have left; teammate cards show the next vacation too (budgets stay private). Each report's card also gained a "Days off" button opening a dedicated per-person view — their requests (with accept/reject at hand), their yearly budget, and their corrections — without wading through the whole team tab.`,
    pl: `Karty osób znają teraz dni wolne. Karty Twoich bezpośrednich podwładnych (na Pulpicie i na stronach szczegółów) pokazują datę początku najbliższego zaakceptowanego urlopu oraz ile zostało im z tegorocznego płatnego budżetu; karty osób z zespołu też pokazują najbliższy urlop (budżety pozostają prywatne). Karta każdego podwładnego zyskała też przycisk „Dni wolne" otwierający dedykowany widok tej osoby — jej wnioski (z akceptacją/odrzuceniem pod ręką), roczny budżet i korekty — bez przedzierania się przez całą zakładkę zespołu.`,
  },
  {
    version: "1.43.0",
    date: "2026-08-05",
    en: `Days off got three upgrades. The calendar now clearly marks weekends (gray) and public holidays (warm tint, name on hover) as two distinct kinds of off days. The public-holiday list comes pre-filled with the confirmed Polish statutory holidays for 2026 and 2027 — including movable feasts and the Christmas Eve day off. And managers can now add budget corrections: ± days (halves allowed) on a chosen year of a report's paid-days budget, with a mandatory reason — applied immediately, no approval step, editable and deletable, visible to the person (who also gets a notification), their management chain, and HR — never to teammates.`,
    pl: `Dni wolne dostały trzy ulepszenia. Kalendarz wyraźnie oznacza teraz weekendy (szare) i święta (ciepły odcień, nazwa po najechaniu) jako dwa różne rodzaje dni wolnych. Lista świąt jest wstępnie wypełniona potwierdzonymi polskimi dniami ustawowo wolnymi na lata 2026 i 2027 — łącznie ze świętami ruchomymi i wolną Wigilią. Menedżerowie mogą też dodawać korekty budżetu: ± dni (dozwolone połówki) w wybranym roku budżetu płatnych dni podwładnego, z obowiązkowym uzasadnieniem — działają natychmiast, bez akceptacji, można je edytować i usuwać, widzą je: dana osoba (dostaje też powiadomienie), jej łańcuch menedżerski i HR — nigdy koledzy z zespołu.`,
  },
  {
    version: "1.42.0",
    date: "2026-08-05",
    en: `Days off arrived. The new "Days off" section has a team calendar (everyone sees their teammates' days off; managers also their reports'), your own requests with a paid-days budget — an annual allowance set by an administrator, with unused days carrying over to the next year — and, for managers, a tab to accept or reject their reports' requests and review budgets. A request covers one consecutive period (half days allowed on its first and last day); weekends and the new admin-maintained public holidays never count against the budget.`,
    pl: `Doszły dni wolne. Nowa sekcja „Dni wolne" zawiera kalendarz zespołu (każdy widzi dni wolne osób ze swoich zespołów, menedżerowie także podwładnych), Twoje wnioski z budżetem płatnych dni — roczną pulą ustawianą przez administratora, z przenoszeniem niewykorzystanych dni na kolejny rok — a dla menedżerów zakładkę do akceptowania lub odrzucania wniosków podwładnych i przeglądu budżetów. Wniosek obejmuje jeden ciągły okres (pierwszy i ostatni dzień mogą być połówkami); weekendy oraz nowe, prowadzone przez administratorów święta nigdy nie pomniejszają budżetu.`,
  },
  {
    version: "1.41.0",
    date: "2026-08-04",
    en: `Goals are now "archived" instead of "closed" — the same wording Team KPIs already use, so finishing a goal no longer sounds like closing a window. The status badge, the Archive action (with its summary), "Save & archive", and notifications all use the new wording; existing closed goals and their history were converted automatically.`,
    pl: `Cele są teraz „archiwizowane" zamiast „zamykane" — tak samo jak KPI zespołów, więc zakończenie celu nie brzmi już jak zamykanie okna. Znaczek statusu, akcja Archiwizuj (z podsumowaniem), „Zapisz i zarchiwizuj" oraz powiadomienia używają nowego nazewnictwa; istniejące zamknięte cele i ich historia zostały przekonwertowane automatycznie.`,
  },
  {
    version: "1.40.1",
    date: "2026-08-04",
    en: `The card on a user's details page now renders at the same width as the Dashboard's person cards — no more cramped, narrow layout on wide screens.`,
    pl: `Karta na stronie szczegółów użytkownika ma teraz tę samą szerokość co karty osób na Pulpicie — koniec ze ściśniętym, wąskim układem na szerokich ekranach.`,
  },
  {
    version: "1.40.0",
    date: "2026-08-04",
    en: `The Performance reviews dashboard gained a Distribution view: a toggle next to the period picker switches the table to bar charts showing how ratings spread across your selected group — one tab per category (attitude, delivery, skills, overall), bars colored by the rating scale, with a note on how many people are rated. The period and all filters apply exactly as they do to the table, so a manager can quickly check whether the ratings in any slice of the team are balanced.`,
    pl: `Pulpit ocen okresowych zyskał widok Rozkład: przełącznik obok wyboru okresu zamienia tabelę na wykresy słupkowe pokazujące, jak oceny rozkładają się w wybranej grupie — po jednej zakładce na kategorię (postawa, dostarczanie, umiejętności, ogółem), słupki w kolorach skali ocen, z informacją ile osób jest ocenionych. Okres i wszystkie filtry działają dokładnie tak jak dla tabeli, więc menedżer może szybko sprawdzić, czy oceny w dowolnym wycinku zespołu są zbalansowane.`,
  },
  {
    version: "1.39.0",
    date: "2026-08-04",
    en: `The Dashboard's "Feedback received" tile now counts by the moment feedback was actually delivered (not when it was last edited) and shows a small trend — how the last 30 days compare with the 30 before. Also fixed: opening Feedbacks, 1:1s, Goals, or Reviews from a person's details page now returns you to that details page instead of a Dashboard tab.`,
    pl: `Kafelek „Otrzymany feedback" na Pulpicie liczy teraz według momentu faktycznego dostarczenia feedbacku (a nie ostatniej edycji) i pokazuje mały trend — jak ostatnie 30 dni wypada wobec poprzednich 30. Poprawione też: otwarcie Feedbacków, spotkań 1:1, Celów lub Ocen ze strony szczegółów osoby wraca teraz na tę stronę szczegółów, a nie na zakładkę Pulpitu.`,
  },
  {
    version: "1.38.0",
    date: "2026-08-04",
    en: `Every successful action now confirms itself with a small green toast at the top of the screen — saving a draft, sending feedback, activating a goal, recording a KPI value, publishing a review, changing a password, and every other save or delete. Errors keep appearing right next to the form, as before.`,
    pl: `Każda udana akcja potwierdza się teraz małym zielonym powiadomieniem u góry ekranu — zapisanie wersji roboczej, wysłanie feedbacku, aktywacja celu, zapisanie wartości KPI, publikacja oceny, zmiana hasła i każdy inny zapis lub usunięcie. Błędy nadal pojawiają się bezpośrednio przy formularzu, tak jak dotychczas.`,
  },
  {
    version: "1.37.0",
    date: "2026-08-04",
    en: `Your name and avatar in the header are now a menu: click them to see your email, jump to changing your password, or sign out. The standalone Logout button is gone — signing out lives in the menu, where every modern app keeps it.`,
    pl: `Twoje imię i awatar w nagłówku są teraz menu: kliknij je, aby zobaczyć swój e-mail, przejść do zmiany hasła lub się wylogować. Osobny przycisk wylogowania zniknął — wylogowanie mieszka w menu, tam gdzie trzyma je każda nowoczesna aplikacja.`,
  },
  {
    version: "1.36.0",
    date: "2026-08-04",
    en: `The Dashboard opens with an at-a-glance row of your numbers: feedback requests waiting for your reply, your active goals, and feedback received over the last 30 days — managers additionally see their direct-report count and how many performance reviews they've written for the current period (e.g. 3/7). Every tile is a shortcut to the screen behind the number.`,
    pl: `Pulpit otwiera się teraz rzędem Twoich liczb: prośby o feedback czekające na Twoją odpowiedź, Twoje aktywne cele i feedback otrzymany w ostatnich 30 dniach — menedżerowie widzą dodatkowo liczbę bezpośrednich podwładnych oraz ile ocen okresowych napisali za bieżący okres (np. 3/7). Każdy kafelek jest skrótem do ekranu, z którego pochodzi liczba.`,
  },
  {
    version: "1.35.1",
    date: "2026-08-04",
    en: `Consistent page widths: forms and detail screens now come in exactly two sizes — compact for simple settings forms, comfortable for everything with content — so the layout no longer jumps between narrow and wide as you move through a flow. Editing a feedback or creating a 1:1 now gets the same roomy width as the rest of its flow.`,
    pl: `Spójne szerokości stron: formularze i ekrany szczegółów mają teraz dokładnie dwa rozmiary — zwarty dla prostych formularzy ustawień, wygodny dla wszystkiego z treścią — więc układ nie skacze już między wąskim a szerokim w trakcie przechodzenia przez proces. Edycja feedbacku czy tworzenie 1:1 dostają teraz tę samą przestronną szerokość co reszta ich procesu.`,
  },
  {
    version: "1.35.0",
    date: "2026-08-04",
    en: `A visual refresh across the whole app — the clean, professional look of modern business software. A new logo; a calmer, deeper brand green reserved for buttons, links, and navigation; teal for "delivered/active/published" states so status colors stop imitating the brand; white header and sidebar over a softly tinted canvas; data tables framed as cards with quiet, compact headers and row highlighting; a redesigned sign-in screen; filters on their own surface; softer shadows and tuned typography throughout. Dark mode got the same treatment.`,
    pl: `Wizualne odświeżenie całej aplikacji — czysty, profesjonalny wygląd nowoczesnego oprogramowania biznesowego. Nowe logo; spokojniejsza, głębsza zieleń marki zarezerwowana dla przycisków, linków i nawigacji; morski (teal) dla stanów „wysłany/aktywny/opublikowany", by kolory statusów nie udawały marki; biały nagłówek i panel boczny na delikatnie przyciemnionym tle; tabele danych w ramkach jak karty, z cichymi, zwartymi nagłówkami i podświetlaniem wierszy; przeprojektowany ekran logowania; filtry na własnej powierzchni; miększe cienie i dopracowana typografia w całej aplikacji. Tryb ciemny dostał to samo traktowanie.`,
  },
  {
    version: "1.34.2",
    date: "2026-08-04",
    en: `A performance review can no longer be created for a review period that hasn't started yet. Future periods appear greyed-out in the period picker, the newest already-started period is preselected, and the server enforces the same rule. The currently-running period remains reviewable.`,
    pl: `Oceny okresowej nie można już utworzyć dla okresu, który jeszcze się nie rozpoczął. Przyszłe okresy są wyszarzone w wyborze okresu, domyślnie wybierany jest najnowszy już rozpoczęty okres, a serwer egzekwuje tę samą zasadę. Trwający obecnie okres pozostaje dostępny do oceny.`,
  },
  {
    version: "1.34.1",
    date: "2026-08-04",
    en: `Review periods opened up: Config → Review periods is now visible to everyone, read-only — like Templates. Anyone can check the timeline (with the *Current* marker); adding and deleting periods stays with administrators.`,
    pl: `Okresy ocen otwarte dla wszystkich: Konfiguracja → Okresy ocen jest teraz widoczna dla każdego, tylko do odczytu — jak Szablony. Każdy może sprawdzić oś czasu (ze znacznikiem *Bieżący*); dodawanie i usuwanie okresów pozostaje w rękach administratorów.`,
  },
  {
    version: "1.34.0",
    date: "2026-08-03",
    en: `A round of app-wide polish. The left navigation can now be **hidden and brought back** with the toggle next to the logo — the choice sticks per device, and replaying the tour brings the menu back so every step has its anchor. The review period containing **today** carries a green *Current* marker everywhere periods appear: the period pickers, the Config timeline, and the review screens. Subordinate cards gained a **Last review** line (the period you assessed plus its status), and the dashboard person cards got roomier — two wider cards per row instead of three cramped ones, with long stat lines wrapping cleanly instead of breaking the card.`,
    pl: `Runda szlifów w całej aplikacji. Lewą nawigację można teraz **ukryć i przywrócić** przełącznikiem obok logo — wybór zapamiętuje się na urządzeniu, a ponowne odtworzenie samouczka przywraca menu, by każdy krok miał swój punkt zaczepienia. Okres ocen obejmujący **dzisiaj** nosi zielony znacznik *Bieżący* wszędzie tam, gdzie pojawiają się okresy: w wyborach okresu, na osi czasu w Konfiguracji i na ekranach ocen. Karty podwładnych zyskały wiersz **Ostatnia ocena** (okres, który oceniłeś/aś, plus jej status), a karty osób na Pulpicie mają więcej miejsca — dwie szersze karty w wierszu zamiast trzech ściśniętych, z długimi wierszami statystyk zawijającymi się czysto zamiast rozjeżdżać kartę.`,
  },
  {
    version: "1.33.4",
    date: "2026-08-02",
    en: `The Dashboard's Performance reviews tab now behaves like every other list: the scope and career filters live in the collapsible, auto-saved Filters panel (the period picker stays always visible — it defines what you're looking at), every column is sortable (ratings sort numerically with missing reviews last; status by lifecycle stage), and long teams paginate.`,
    pl: `Zakładka Oceny okresowe na Pulpicie zachowuje się teraz jak każda inna lista: filtry zakresu i kariery mieszkają w zwijanym, samozapisującym się panelu Filtrów (wybór okresu pozostaje zawsze widoczny — on określa, na co patrzysz), każda kolumna jest sortowalna (oceny sortują się liczbowo z brakującymi ocenami na końcu; status według etapu cyklu życia), a długie zespoły są stronicowane.`,
  },
  {
    version: "1.33.3",
    date: "2026-08-02",
    en: `Review periods list each range once: the redundant raw "2026-01 – 2026-06" line under the formatted period is gone.`,
    pl: `Okresy ocen pokazują każdy zakres tylko raz: zbędny surowy wiersz „2026-01 – 2026-06" pod sformatowanym okresem zniknął.`,
  },
  {
    version: "1.33.2",
    date: "2026-08-02",
    en: `Adding a review period no longer requires knowing any date format: the fixed start month is shown as plain text (with the no-gaps rule spelled out), the period's end is picked from month and year dropdowns that simply don't offer anything before the start, a 6-month period comes pre-selected, and a live preview shows exactly what "Add period" will create — including when defining the very first period.`,
    pl: `Dodawanie okresu ocen nie wymaga już znajomości żadnego formatu dat: stały miesiąc początkowy jest zwykłym tekstem (z wyjaśnioną zasadą braku luk), koniec okresu wybiera się z list rozwijanych miesiąca i roku, które po prostu nie oferują niczego przed początkiem, sześciomiesięczny okres jest wstępnie wybrany, a podgląd na żywo pokazuje dokładnie, co utworzy „Dodaj okres" — także przy definiowaniu pierwszego okresu.`,
  },
  {
    version: "1.33.1",
    date: "2026-08-02",
    en: `Performance-review ratings now carry a consistent color scale everywhere they appear — the lower the rating the more orange, the higher the more green. Tables and the Dashboard show colored rating pills, the review screen pairs the colored number with its wording, and the editor's rating picker previews each step's color.`,
    pl: `Oceny w ocenach okresowych mają teraz spójną skalę kolorów wszędzie tam, gdzie się pojawiają — im niższa ocena, tym bardziej pomarańczowa, im wyższa, tym bardziej zielona. Tabele i Pulpit pokazują kolorowe plakietki ocen, ekran oceny łączy kolorowy numer z jego opisem, a wybieraki ocen w edytorze pokazują kolor każdego stopnia.`,
  },
  {
    version: "1.33.0",
    date: "2026-08-02",
    en: `**Performance reviews** arrive. Administrators define the global **review periods** (month ranges, appended without gaps, under Config → Review periods). A manager writes one review per team member and period — four categories (attitude, delivery, skills, overall), each a **1–6 rating** plus a written summary — and walks it through *draft → calibration → published*; during calibration, managers up the chain can read it. Once published, the team member sees it under the new **My performance** menu and gets a notification. Managers get two new vantage points: a **Performance reviews** button on each subordinate's card, and a Dashboard tab showing **every subordinate's review for a chosen period** — including who has none yet — filterable by team, career path, specialization, and seniority. HR auditors can inspect any person's reviews from the user-details page.`,
    pl: `Nadchodzą **oceny okresowe**. Administratorzy definiują globalne **okresy ocen** (zakresy miesięcy, dodawane bez luk, w Konfiguracja → Okresy ocen). Menedżer pisze jedną ocenę na członka zespołu i okres — cztery kategorie (postawa, realizacja, umiejętności, ocena ogólna), każda z **oceną 1–6** i pisemnym podsumowaniem — i prowadzi ją przez *szkic → kalibrację → publikację*; podczas kalibracji ocenę widzą menedżerowie wyżej w strukturze. Po publikacji członek zespołu widzi ją w nowym menu **Moje oceny** i dostaje powiadomienie. Menedżerowie zyskują dwa nowe widoki: przycisk **Oceny okresowe** na karcie każdego podwładnego oraz zakładkę Pulpitu pokazującą **oceny wszystkich podwładnych za wybrany okres** — także tych, którzy jeszcze oceny nie mają — z filtrami zespołu, ścieżki kariery, specjalizacji i poziomu. Audytorzy HR przeglądają oceny dowolnej osoby ze strony szczegółów użytkownika.`,
  },
  {
    version: "1.32.2",
    date: "2026-08-02",
    en: `Person-card polish: the career column now sits reliably beside the stats on every card — previously it silently dropped below whenever the stats ran wide, so some grids appeared single-column. The redundant "Career profile" caption is gone, and the card labels are compact (Path, Specialization, Seniority); the edit forms keep the full wordings.`,
    pl: `Szlif kart osób: kolumna kariery stoi teraz niezawodnie obok statystyk na każdej karcie — wcześniej po cichu spadała niżej, gdy statystyki były szerokie, przez co niektóre listy wyglądały na jednokolumnowe. Zbędny nagłówek „Profil kariery" zniknął, a etykiety na kartach są zwięzłe (Ścieżka, Specjalizacja, Poziom); formularze edycji zachowują pełne nazwy.`,
  },
  {
    version: "1.32.1",
    date: "2026-08-02",
    en: `The career profile moved into the person cards themselves: on the user-details page and on all three Dashboard grids (My managers, My peers, My subordinates), each card now shows the career path, specialization, and seniority level in a second column next to the existing stats — with the orange "Not set" marker where a value is still missing. The separate panel on the details page is gone.`,
    pl: `Profil kariery przeniósł się do samych kart osób: na stronie szczegółów użytkownika i na wszystkich trzech listach Pulpitu (Moi menedżerowie, Moi współpracownicy, Moi podwładni) każda karta pokazuje teraz ścieżkę kariery, specjalizację i poziom zaszeregowania w drugiej kolumnie obok dotychczasowych statystyk — z pomarańczowym znacznikiem „Nie ustawiono" tam, gdzie wartości wciąż brakuje. Osobny panel na stronie szczegółów zniknął.`,
  },
  {
    version: "1.32.0",
    date: "2026-08-02",
    en: `Every user now carries a **career profile**: a career path, a career specialization, and a seniority level, picked from the global dictionaries. The values appear on the user-details page for everyone; administrators set them when creating a user or later on the edit form. They start empty — an orange hint flags what's still missing — but once set, a value can only be replaced, never removed. Renaming a dictionary entry updates every profile that uses it, immediately.`,
    pl: `Każda osoba ma teraz **profil kariery**: ścieżkę kariery, specjalizację i poziom zaszeregowania, wybierane z globalnych słowników. Wartości widać na stronie szczegółów użytkownika dla każdego; administratorzy ustawiają je przy tworzeniu konta lub później w formularzu edycji. Na starcie są puste — pomarańczowa wskazówka pokazuje, czego jeszcze brakuje — ale raz ustawioną wartość można tylko zastąpić, nigdy usunąć. Zmiana nazwy wpisu w słowniku natychmiast aktualizuje każdy profil, który z niego korzysta.`,
  },
  {
    version: "1.31.1",
    date: "2026-08-02",
    en: `The global dictionaries no longer start empty: **Career paths** (Software Engineer, System Analyst, QA Engineer, QA Specialist), **Career specializations** (N/A, Java, Python, PHP, Front-End), and **Seniority levels** (Associate through Principal) come pre-filled with sensible defaults. Values an administrator already entered are left untouched.`,
    pl: `Globalne słowniki nie zaczynają już od zera: **Ścieżki kariery** (Software Engineer, System Analyst, QA Engineer, QA Specialist), **Specjalizacje** (N/A, Java, Python, PHP, Front-End) i **Poziomy zaszeregowania** (od Associate po Principal) mają teraz sensowne wartości domyślne. Wartości wprowadzone wcześniej przez administratora pozostają nietknięte.`,
  },
  {
    version: "1.31.0",
    date: "2026-08-02",
    en: `Three global dictionaries arrive under the new **Dictionaries** menu: **Career paths**, **Career specializations**, and **Seniority levels**. Everyone can browse the ordered values; administrators curate each list in place — add, rename, reorder, and remove entries, then save the whole dictionary in one go. Values are unique within a dictionary, and removed entries are retired rather than erased.`,
    pl: `Pod nowym menu **Słowniki** pojawiają się trzy globalne słowniki: **Ścieżki kariery**, **Specjalizacje** i **Poziomy zaszeregowania**. Każdy może przeglądać uporządkowane wartości; administratorzy pielęgnują każdą listę na miejscu — dodają, zmieniają, przestawiają i usuwają wpisy, a potem zapisują cały słownik za jednym razem. Wartości są unikalne w obrębie słownika, a usunięte wpisy są wycofywane, nie kasowane.`,
  },
  {
    version: "1.30.2",
    date: "2026-08-02",
    en: `The org chart no longer loses people: users who belong to no team (and manage none) now appear in a **Not in any team** section below the chart, as ordinary clickable nodes — previously they were missing from the picture entirely.`,
    pl: `Struktura organizacji nie gubi już ludzi: osoby, które nie należą do żadnego zespołu (i żadnym nie kierują), pojawiają się teraz w sekcji **Poza zespołami** pod strukturą, jako zwykłe klikalne kafelki — wcześniej w ogóle brakowało ich na obrazie.`,
  },
  {
    version: "1.30.1",
    date: "2026-08-02",
    en: `Housekeeping after the Team-KPI releases: the guided tour caught up with reality (KPIs are *archived*, not closed; the KPI data tab and the wider notification bell get a mention), the Goals page's "Goals I've set" tab gained its own **New goal** button (no more detouring through a subordinate's card), and KPIs of a disbanded team now say *(deleted)* next to the team's name in the list.`,
    pl: `Porządki po wydaniach KPI zespołów: samouczek dogonił rzeczywistość (KPI się *archiwizuje*, nie zamyka; zakładka Dane KPI i szerszy dzwonek powiadomień doczekały się wzmianki), zakładka „Cele wyznaczone przeze mnie" na stronie Celów zyskała własny przycisk **Nowy cel** (koniec z okrężną drogą przez kartę podwładnego), a KPI rozwiązanego zespołu mają teraz dopisek *(usunięty)* przy nazwie zespołu na liście.`,
  },
  {
    version: "1.30.0",
    date: "2026-08-02",
    en: `Team members now hear about their KPIs' data changing, not just their lifecycle: when the manager records, corrects, or removes a data point, every member gets a notification naming the value and its date ("Mona recorded 72% for Jul 27, 2026 on the KPI …"), linking straight to the KPI. Activation and archiving notified already — the set is now complete.`,
    pl: `Członkowie zespołu dowiadują się teraz o zmianach danych swoich KPI, nie tylko o ich cyklu życia: gdy menedżer zapisze, poprawi lub usunie punkt danych, każdy członek dostaje powiadomienie z wartością i jej datą („Mona zapisała 72% z dnia 27 lip 2026 w KPI …"), prowadzące prosto do KPI. Aktywacja i archiwizacja powiadamiały już wcześniej — zestaw jest teraz kompletny.`,
  },
  {
    version: "1.29.2",
    date: "2026-08-01",
    en: `A percentage team KPI's history now says so: value and target entries carry the % suffix ("Value 72% recorded for Jul 27, 2026."), matching how the rest of the screen formats them.`,
    pl: `Historia procentowego KPI zespołu w końcu to pokazuje: wpisy o wartościach i celu mają przyrostek % („Zapisano wartość 72% z dnia 27 lip 2026"), tak jak formatuje je reszta ekranu.`,
  },
  {
    version: "1.29.1",
    date: "2026-08-01",
    en: `Team-KPI polish: the graph's hover tooltip renders as one tidy card again (a missing chart stylesheet had been scattering its pieces across the plot), a draft KPI's row button in the lists is now **Edit** — straight into the editor, no detour through the view — and the *New team KPI* button moved below the list, where every other create button in the app lives.`,
    pl: `Szlify KPI zespołów: dymek na wykresie znów wyświetla się jako jedna schludna karta (brakujący arkusz stylów wykresów rozrzucał jego elementy po całym rysunku), przycisk wiersza szkicu KPI na listach to teraz **Edytuj** — prosto do edytora, bez skoku przez widok — a przycisk *Nowe KPI zespołu* przeniósł się pod listę, gdzie mieszkają wszystkie pozostałe przyciski tworzenia w aplikacji.`,
  },
  {
    version: "1.29.0",
    date: "2026-08-01",
    en: `The Team-KPI screen was rebuilt around **editable data points**: one screen with four tabs — *General* (title, description, type, target), the new **KPI data** (every collected date + value, newest first, where the manager of an active KPI adds, corrects, and removes points directly — each change applies immediately), *Graph*, and *History*. Lists always open a KPI in this view (the separate progress editor is gone), the current value simply follows the latest-dated point, and closing a KPI is now called **archiving** — the status reads *Archived*. The graph also got two fixes: hovering a point no longer conjures a phantom second value, and the dashed target line stays visible even when all recorded values are far from it.`,
    pl: `Ekran KPI zespołu został przebudowany wokół **edytowalnych punktów danych**: jeden ekran z czterema zakładkami — *Ogólne* (tytuł, opis, typ, wartość docelowa), nowa zakładka **Dane KPI** (wszystkie zebrane pary data + wartość, od najnowszych, gdzie menedżer aktywnego KPI dodaje, poprawia i usuwa punkty bezpośrednio — każda zmiana zapisuje się od razu), *Wykres* i *Historia*. Listy zawsze otwierają KPI w tym widoku (osobny edytor postępu zniknął), wartość bieżąca po prostu podąża za punktem o najnowszej dacie, a zamykanie KPI nazywa się teraz **archiwizacją** — status brzmi *Zarchiwizowane*. Wykres dostał też dwie poprawki: najechanie na punkt nie wyczarowuje już widmowej drugiej wartości, a przerywana linia celu pozostaje widoczna nawet wtedy, gdy wszystkie zapisane wartości są od niej daleko.`,
  },
  {
    version: "1.28.0",
    date: "2026-08-01",
    en: `Team-KPI refinements: recording a value now asks **when it was measured** — the new *Value date* field defaults to today and accepts any past date (never a future one), so history can be backfilled; the graph plots each value at its measurement date, the KPI's *Current* value always reflects the latest-dated recording (a backfill never overwrites it), and the view shows *Current* with its "as of" date. The **Graph** tab is also available while updating progress, so a manager sees the trend as they record.`,
    pl: `Usprawnienia KPI zespołów: przy zapisie wartości aplikacja pyta teraz, **kiedy ją zmierzono** — nowe pole *Data wartości* domyślnie wskazuje dziś i przyjmuje dowolną datę z przeszłości (nigdy z przyszłości), więc można uzupełniać historię wstecz; wykres umieszcza każdą wartość pod datą pomiaru, *Wartość bieżąca* KPI zawsze odpowiada zapisowi o najnowszej dacie (uzupełnienie wsteczne nigdy jej nie nadpisuje), a widok pokazuje ją wraz z datą „na dzień". Zakładka **Wykres** jest też dostępna podczas aktualizacji postępu, więc menedżer widzi trend już w trakcie zapisywania.`,
  },
  {
    version: "1.27.0",
    date: "2026-08-01",
    en: `New feature: **Team KPIs** — measurable indicators a manager sets for a whole team (a number or a percentage, with a target and a tracked current value; same draft/active/closed lifecycle as goals, without a due date). The team's current manager defines and updates them; team members see every active or closed KPI of their teams under the new left-menu **Team KPIs** section and are notified about status changes. Each KPI's view offers a **Graph** tab plotting its value over time against the target, and the Dashboard's *My teams* tab gained a per-team **Team KPIs** button.`,
    pl: `Nowa funkcja: **KPI zespołów** — mierzalne wskaźniki, które menedżer wyznacza całemu zespołowi (liczba lub procent, z wartością docelową i śledzoną wartością bieżącą; ten sam cykl życia szkic/aktywny/zamknięty co przy celach, ale bez terminu). Definiuje i aktualizuje je aktualny menedżer zespołu; członkowie zespołu widzą każde aktywne lub zamknięte KPI swoich zespołów w nowej sekcji **KPI zespołów** w menu bocznym i otrzymują powiadomienia o zmianach statusu. Widok każdego KPI ma zakładkę **Wykres** z wartością w czasie na tle celu, a zakładka *Moje zespoły* na Pulpicie zyskała przycisk **KPI zespołu** przy każdym zespole.`,
  },
  {
    version: "1.26.0",
    date: "2026-08-01",
    en: `The **Admin** role is now strictly a management role: admins create and manage users, teams, and templates (and alerts), but no longer have any special access to feedbacks, 1:1 meetings, goals, or other users' notifications — there they act as regular users. Auditing (the *Audit* section on a user's details page and its read-only views) now belongs exclusively to the **HR** role; a person who needs both capabilities simply holds both roles.`,
    pl: `Rola **Administrator** jest teraz ściśle rolą zarządczą: administratorzy tworzą i zarządzają użytkownikami, zespołami i szablonami (oraz alertami), ale nie mają już żadnego specjalnego dostępu do feedbacków, spotkań 1:1, celów ani powiadomień innych użytkowników — tam działają jak zwykli użytkownicy. Audyt (sekcja *Audyt* na stronie szczegółów użytkownika i jej widoki tylko do odczytu) należy teraz wyłącznie do roli **HR**; osoba potrzebująca obu możliwości po prostu posiada obie role.`,
  },
  {
    version: "1.25.0",
    date: "2026-07-31",
    en: `A new **HR** role turns its holder into a read-only auditor: they can browse everything any user is a party to — feedbacks (drafts included), 1:1 meetings, and goals — without gaining any write access; other users' data stays exactly as editable as before, which for HR means not at all. Auditors reach it from a user's details page via the new *Audit* section, and every such access is recorded in the security audit trail. Admins get the same browsing surface.`,
    pl: `Nowa rola **HR** czyni jej posiadacza/posiadaczkę audytorem tylko do odczytu: może przeglądać wszystko, czego stroną jest dowolny użytkownik — feedbacki (łącznie ze szkicami), spotkania 1:1 i cele — nie zyskując żadnych praw zapisu; dane innych użytkowników pozostają dokładnie tak edytowalne jak wcześniej, czyli dla HR wcale. Audytorzy docierają do nich ze strony szczegółów użytkownika przez nową sekcję *Audyt*, a każdy taki dostęp jest rejestrowany w dzienniku bezpieczeństwa. Administratorzy dostają tę samą możliwość przeglądania.`,
  },
  {
    version: "1.24.1",
    date: "2026-07-31",
    en: `Accessibility fix: the remove button on each selected role in the *Roles* field now announces itself to screen readers ("Remove role Admin") instead of being an unnamed button.`,
    pl: `Poprawka dostępności: przycisk usuwania przy każdej wybranej roli w polu *Role* przedstawia się teraz czytnikom ekranu („Usuń rolę Administrator") zamiast być przyciskiem bez nazwy.`,
  },
  {
    version: "1.24.0",
    date: "2026-07-31",
    en: `User roles work differently now: everyone is a regular user by default, and roles such as **Admin** are additional grants on top — a user can hold none, one, or (in the future) several. The user form's single role dropdown became a *Roles* multi-select, the *Users* list shows a badge per additional role (and a dash for none), and the role column is no longer sortable. Nothing changes about what admins can do — their privileges still add to, never replace, regular-user rights.`,
    pl: `Role użytkowników działają teraz inaczej: każdy jest domyślnie zwykłym użytkownikiem, a role takie jak **Administrator** są dodatkowymi uprawnieniami — użytkownik może nie mieć żadnej, mieć jedną albo (w przyszłości) kilka. Pojedyncza lista rozwijana roli w formularzu użytkownika stała się polem wielokrotnego wyboru *Role*, lista *Użytkownicy* pokazuje odznakę dla każdej dodatkowej roli (a kreskę przy jej braku), a kolumny ról nie da się już sortować. Zakres możliwości administratorów się nie zmienia — ich uprawnienia nadal dodają się do praw zwykłego użytkownika, nigdy ich nie zastępują.`,
  },
  {
    version: "1.23.2",
    date: "2026-07-31",
    en: `The top bar now shows your initials avatar next to your name — the same colored avatar you know from the dashboard cards and lists — instead of a generic icon.`,
    pl: `Górny pasek pokazuje teraz obok Twojego imienia awatar z inicjałami — ten sam kolorowy awatar, który znasz z kart pulpitu i list — zamiast ogólnej ikony.`,
  },
  {
    version: "1.23.1",
    date: "2026-07-30",
    en: `Fix: opening a team from the *Org chart* now shows a *Back to Org chart* link on the roster — previously it pointed back to the teams list.`,
    pl: `Poprawka: po otwarciu zespołu ze *Struktury organizacji* lista członków ma teraz link *Powrót do: Struktura organizacji* — wcześniej prowadził z powrotem do listy zespołów.`,
  },
  {
    version: "1.23.0",
    date: "2026-07-30",
    en: `A new **Org chart** (Config → Org chart) draws the whole organization on one zoomable canvas: each manager connects down to the teams they run, teams connect to their members — and a member who manages a team of their own links onward, so the full chain is visible at a glance. Click a person to open their details, or a team to open its roster. The guided tour introduces the new page.`,
    pl: `Nowa **Struktura organizacji** (Konfiguracja → Struktura organizacji) rysuje całą organizację na jednym przybliżanym diagramie: każdy menedżer łączy się w dół z zespołami, którymi kieruje, zespoły ze swoimi członkami — a członek kierujący własnym zespołem prowadzi dalej, więc cały łańcuch widać od razu. Kliknij osobę, aby otworzyć jej szczegóły, albo zespół, aby zobaczyć jego skład. Samouczek przedstawia nową stronę.`,
  },
  {
    version: "1.22.2",
    date: "2026-07-30",
    en: `The *Teams* list now offers *User details* right next to each team's manager, opening the manager's relationship-aware card; its back link returns to the teams list. On the *Users* list the row actions lead with *User details* and *Teams*.`,
    pl: `Lista *Zespoły* oferuje teraz *Szczegóły użytkownika* tuż obok menedżera każdego zespołu — przycisk otwiera kartę menedżera dobraną według Waszej relacji, a link powrotny prowadzi z powrotem do listy zespołów. Na liście *Użytkownicy* akcje wiersza zaczynają się teraz od *Szczegółów użytkownika* i *Zespołów*.`,
  },
  {
    version: "1.22.1",
    date: "2026-07-30",
    en: `The guided tour caught up with the new *Goals* page: it now walks both tabs — *My goals* for everyone, and *Goals I've set* (with its Reports filter) for managers.`,
    pl: `Samouczek nadrobił nową stronę *Cele*: przechodzi teraz przez obie zakładki — *Moje cele* dla wszystkich oraz *Cele wyznaczone przeze mnie* (z filtrem Podwładni) dla menedżerów.`,
  },
  {
    version: "1.22.0",
    date: "2026-07-29",
    en: `The left-menu *My goals* is now **Goals**, with two tabs. *My goals* is the list you know — every goal your managers set for you. The new *Goals I've set* tab (managers only) lists the goals you created across all your team members, with a subordinate column and filter, plus a *Reports* filter: your own goals by default, or — with *All reports (including indirect)* — also the goals set by managers further down your chain (their drafts stay private).`,
    pl: `Pozycja *Moje cele* w lewym menu to teraz **Cele**, z dwiema zakładkami. *Moje cele* to znana Ci lista — wszystkie cele wyznaczone Ci przez menedżerów. Nowa zakładka *Cele wyznaczone przeze mnie* (tylko dla menedżerów) pokazuje cele, które utworzyłeś/aś dla wszystkich swoich podwładnych, z kolumną i filtrem podwładnego oraz filtrem *Podwładni*: domyślnie Twoje własne cele, a z opcją *Wszyscy podwładni (także pośredni)* — również cele wyznaczone przez menedżerów niżej w Twoim łańcuchu (ich szkice pozostają prywatne).`,
  },
  {
    version: "1.21.0",
    date: "2026-07-29",
    en: `A new read-only **User details** view shows a person's card — the same card as on the Dashboard, picked by your relationship to them (one of your managers, one of your subordinates, or a peer), with the matching stats and quick actions. Open it with the new *User details* button next to each person on the *Users* list and on a team's members list; a link takes you back to where you came from.`,
    pl: `Nowy widok **Szczegóły użytkownika** (tylko do odczytu) pokazuje kartę osoby — taką samą jak na Pulpicie, dobraną według Twojej relacji z tą osobą (jeden/jedna z Twoich menedżerów, podwładnych albo współpracowników), z pasującymi statystykami i szybkimi akcjami. Otwórz go nowym przyciskiem *Szczegóły użytkownika* obok każdej osoby na liście *Użytkownicy* oraz na liście członków zespołu; link przeniesie Cię z powrotem tam, skąd przyszedłeś/przyszłaś.`,
  },
  {
    version: "1.20.0",
    date: "2026-07-27",
    en: `A new **My teams** tab on the Dashboard lists the teams you manage. Each team opens its own members view — the same cards, stats, and actions as *My subordinates*, just limited to that one team — and every screen you open from there (feedback forms, 1:1s, goals) brings you back to it.`,
    pl: `Nowa zakładka **Moje zespoły** na Pulpicie pokazuje zespoły, którymi zarządzasz. Każdy zespół otwiera własny widok członków — te same karty, statystyki i akcje co *Moi podwładni*, tylko ograniczone do tego jednego zespołu — a każdy ekran otwarty z tego miejsca (formularze feedbacku, spotkania 1:1, cele) przywraca Cię do niego.`,
  },
  {
    version: "1.19.0",
    date: "2026-07-27",
    en: `Goals now have a **due date** — the date by which the goal should be completed. It is required when creating a goal, editable while the goal is a draft, and shown on the goal's pages and as a new sortable *Due date* column in every goals list. The due date can never be set in the past, a stale draft must get a fresh date before it can be activated, and an active goal past its due date is flagged with an orange *Overdue* badge.`,
    pl: `Cele mają teraz **termin** — datę, do której cel powinien zostać zrealizowany. Jest wymagany przy tworzeniu celu, edytowalny póki cel jest szkicem i widoczny na stronach celu oraz jako nowa sortowalna kolumna *Termin* na każdej liście celów. Terminu nie można ustawić w przeszłości, przeterminowany szkic musi dostać nowy termin przed aktywacją, a aktywny cel po terminie jest oznaczony pomarańczową plakietką *Po terminie*.`,
  },
  {
    version: "1.18.6",
    date: "2026-07-26",
    en: `Polish under the hood: the Dashboard's *Active goals* and *Last 1:1* card stats now refresh immediately after you change a goal or 1:1 meeting (no page reload needed); on a goal's page each action button shows its own progress spinner; and goal lists show plain *You* instead of your own avatar chip.`,
    pl: `Szlify pod maską: statystyki *Aktywne cele* i *Ostatnie 1:1* na kartach Pulpitu odświeżają się teraz natychmiast po zmianie celu lub spotkania 1:1 (bez przeładowania strony); na stronie celu każdy przycisk akcji pokazuje własny wskaźnik postępu; a listy celów pokazują zwykłe *Ty* zamiast Twojego własnego awatara.`,
  },
  {
    version: "1.18.5",
    date: "2026-07-26",
    en: `The guided tour now walks the whole left menu first — including a new step for the *Changelog* page — and only then the top-right header icons (notifications, language, theme).`,
    pl: `Samouczek przechodzi teraz najpierw przez całe lewe menu — w tym nowy krok dla strony *Historia zmian* — a dopiero potem przez ikony w prawym górnym rogu (powiadomienia, język, motyw).`,
  },
  {
    version: "1.18.4",
    date: "2026-07-26",
    en: `The guided tour now also introduces the *My goals* page — the step comes right after the 1:1 meetings section.`,
    pl: `Samouczek obejmuje teraz także stronę *Moje cele* — ten krok pojawia się zaraz po sekcji spotkań 1:1.`,
  },
  {
    version: "1.18.3",
    date: "2026-07-26",
    en: `After creating a goal you're now asked whether to activate it immediately — *Yes* makes it active on the spot, *No* keeps it a draft — and either way you return to the screen you started from, instead of landing in the goal's editor.`,
    pl: `Po utworzeniu celu pojawia się teraz pytanie, czy od razu go aktywować — *Tak* natychmiast go aktywuje, *Nie* pozostawia szkic — i niezależnie od odpowiedzi wracasz na ekran, z którego przyszedłeś/przyszłaś, zamiast lądować w edytorze celu.`,
  },
  {
    version: "1.18.2",
    date: "2026-07-26",
    en: `Creating a goal now takes you straight to its editor — the same place a new 1:1 meeting lands — so you can keep refining the draft or activate it with one click, instead of passing through the read-only view first.`,
    pl: `Utworzenie celu przenosi Cię teraz prosto do jego edytora — tam, gdzie ląduje też nowe spotkanie 1:1 — więc możesz dalej dopracowywać szkic albo aktywować go jednym kliknięciem, zamiast przechodzić najpierw przez widok tylko do odczytu.`,
  },
  {
    version: "1.18.1",
    date: "2026-07-26",
    en: `The manager and subordinate cards on the Dashboard now show *Active goals* — the number of currently active goals between you and that person (goals they set for you on the *My managers* tab, goals you set for them on *My subordinates*), next to the existing *Last 1:1* and *Last feedback* stats.`,
    pl: `Karty menedżerów i podwładnych na Pulpicie pokazują teraz *Aktywne cele* — liczbę aktualnie aktywnych celów między Tobą a daną osobą (cele wyznaczone Tobie na zakładce *Moi menedżerowie*, cele wyznaczone przez Ciebie na *Moich podwładnych*), obok dotychczasowych statystyk *Ostatnie 1:1* i *Ostatni feedback*.`,
  },
  {
    version: "1.18.0",
    date: "2026-07-26",
    en: `A new *My goals* entry in the left menu opens all the goals your managers set for you — across every manager — in one list, with a *Manager* column (sortable and filterable) showing who each goal comes from. Opening a goal from a notification now also returns you to *My goals* instead of the dashboard.`,
    pl: `Nowa pozycja *Moje cele* w lewym menu otwiera wszystkie cele wyznaczone Ci przez menedżerów — od wszystkich naraz — na jednej liście, z kolumną *Menedżer* (sortowaną i filtrowaną) pokazującą, od kogo pochodzi każdy cel. Otwarcie celu z powiadomienia wraca teraz także do *Moich celów* zamiast na pulpit.`,
  },
  {
    version: "1.17.2",
    date: "2026-07-26",
    en: `The active goal editor completes the pattern: its footer now offers *Return to draft* (saves your progress, then reopens the definition for editing right there) and *Save & close* (saves and opens the closing dialog, which requires a summary) alongside the plain *Save*.`,
    pl: `Edytor aktywnego celu domyka wzorzec: jego stopka oferuje teraz *Wróć do szkicu* (zapisuje postęp i od razu otwiera definicję do edycji) oraz *Zapisz i zamknij* (zapisuje i otwiera okno zamknięcia, które wymaga podsumowania) obok zwykłego *Zapisz*.`,
  },
  {
    version: "1.17.1",
    date: "2026-07-26",
    en: `The draft goal editor can now move the goal forward directly: its footer offers *Save draft* and *Save & activate* (the feedback editor's pattern), so activating a finished draft no longer requires a detour through the goal's view.`,
    pl: `Edytor szkicu celu może teraz od razu przenieść cel dalej: jego stopka oferuje *Zapisz wersję roboczą* i *Zapisz i aktywuj* (wzorem edytora feedbacku), więc aktywacja gotowego szkicu nie wymaga już wchodzenia w widok celu.`,
  },
  {
    version: "1.17.0",
    date: "2026-07-25",
    en: `Managers can now create goals. Each direct-report card on the Dashboard's *My subordinates* tab gained a *Goals* button opening the list of goals you set for that person, and at its bottom a *New goal* button (the *New 1:1* pattern) opens the goal form with that team member preselected — title, description, type and target. A created goal starts as a draft and lands on its view, where *Activate* is one click away.`,
    pl: `Menedżerowie mogą teraz tworzyć cele. Każda karta bezpośredniego podwładnego na zakładce *Moi podwładni* na Pulpicie zyskała przycisk *Cele*, otwierający listę celów, które wyznaczyłeś/aś tej osobie, a na jej dole przycisk *Nowy cel* (wzorem *Nowe 1:1*) otwiera formularz celu z wybranym już członkiem zespołu — tytuł, opis, typ i wartość docelowa. Utworzony cel zaczyna jako szkic i otwiera się w swoim widoku, gdzie *Aktywuj* jest o jedno kliknięcie.`,
  },
  {
    version: "1.16.0",
    date: "2026-07-25",
    en: `Goals arrive: a manager can set tracked goals for their team members (done/not-done, numeric, or percentage targets). Each manager card on the Dashboard's *My managers* tab gained a *Goals* button opening the list of goals that manager set for you — filterable by title, creation date and status, sortable and paginated — and every goal opens into a full view with its description, progress and change history. Managers activate, close (with a summary) and reopen goals, and you get a notification on every such change.`,
    pl: `Nadchodzą cele: menedżer może wyznaczać członkom zespołu śledzone cele (zrobione/niezrobione, liczbowe lub procentowe). Każda karta menedżera na zakładce *Moi menedżerowie* na Pulpicie zyskała przycisk *Cele*, otwierający listę celów, które ten menedżer wyznaczył dla Ciebie — filtrowaną po tytule, dacie utworzenia i statusie, sortowaną i stronicowaną — a każdy cel otwiera się w pełnym widoku z opisem, postępem i historią zmian. Menedżerowie aktywują, zamykają (z podsumowaniem) i ponownie otwierają cele, a Ty dostajesz powiadomienie o każdej takiej zmianie.`,
  },
  {
    version: "1.15.9",
    date: "2026-07-24",
    en: `When editing a 1:1 meeting, all three lists — *Points discussed*, *Decisions made* and *Action items* — now number their rows (separately per list), so you can see the order you are rearranging with the up/down arrows.`,
    pl: `Podczas edycji spotkania 1:1 wszystkie trzy listy — *Omówione punkty*, *Podjęte decyzje* i *Zadania* — numerują teraz swoje wiersze (osobno w każdej liście), więc widzisz kolejność, którą zmieniasz strzałkami w górę/w dół.`,
  },
  {
    version: "1.15.8",
    date: "2026-07-24",
    en: `On the read-only 1:1 meeting view, the *Action items* table now shows each item's position in a leading *#* column — the saved order was always there, but only *Points discussed* and *Decisions made* displayed their numbering.`,
    pl: `W widoku spotkania 1:1 tylko do odczytu tabela *Zadania* pokazuje teraz pozycję każdego zadania w początkowej kolumnie *Lp.* — zapisana kolejność zawsze istniała, ale numerację wyświetlały dotąd tylko *Omówione punkty* i *Podjęte decyzje*.`,
  },
  {
    version: "1.15.7",
    date: "2026-07-23",
    en: `The row *Feedback* dropdown (Users list and team members screen) gained a third entry: *List feedbacks* opens the two-way "Feedbacks with …" view for that person, and its "Back to …" link correctly returns to the screen you came from.`,
    pl: `Lista rozwijana *Feedback* w wierszach (lista użytkowników i ekran członków zespołu) zyskała trzecią pozycję: *Pokaż feedbacki* otwiera dwukierunkowy widok „Feedbacki dotyczące …" danej osoby, a jego link „Powrót do …" poprawnie wraca do ekranu, z którego przyszedłeś/aś.`,
  },
  {
    version: "1.15.6",
    date: "2026-07-23",
    en: `On the Users list and the team members screen, the per-row *Provide feedback* and *Ask for feedback* buttons are now grouped behind a single compact *Feedback* dropdown, so rows take less horizontal space. The Dashboard cards keep their inline buttons.`,
    pl: `Na liście użytkowników i na ekranie członków zespołu przyciski *Wystaw feedback* i *Poproś o feedback* w wierszach są teraz zgrupowane w jednej zwięzłej liście rozwijanej *Feedback*, dzięki czemu wiersze zajmują mniej miejsca w poziomie. Karty na Pulpicie zachowują osobne przyciski.`,
  },
  {
    version: "1.15.5",
    date: "2026-07-23",
    en: `The per-person "Feedbacks with …" screen (opened from the Dashboard's managers, peers and subordinates cards) now shows its two directions — *From them to you* and *From you to them* — as tabs instead of two stacked lists, and returning from a feedback you opened there lands back on the tab you left.`,
    pl: `Ekran „Feedbacki dotyczące …" (otwierany z kart menedżerów, współpracowników i podwładnych na Pulpicie) pokazuje teraz oba kierunki — *Od nich do Ciebie* i *Od Ciebie do nich* — jako zakładki zamiast dwóch list jedna pod drugą, a powrót z otwartego tam feedbacku prowadzi z powrotem do zakładki, z której wyszedłeś/aś.`,
  },
  {
    version: "1.15.4",
    date: "2026-07-23",
    en: `The guided tour caught up with the app: it now walks you through the 1:1 meetings section (including the manager-side tabs, shown only to managers) and points out Self-reflection. Replay it anytime from the "?" button in the header.`,
    pl: `Przewodnik dogonił aplikację: teraz oprowadza po sekcji spotkań 1:1 (łącznie z zakładkami menedżerskimi, widocznymi tylko dla menedżerów) i pokazuje Autorefleksję. Odtworzysz go w każdej chwili przyciskiem „?" w nagłówku.`,
  },
  {
    version: "1.15.3",
    date: "2026-07-12",
    en: `Starting a 1:1 from a subordinate's Dashboard card or the per-person drill-down now returns you there after you create it — no more landing on the generic managed list. The "New 1:1" button also uses the same plus icon as every other create button.`,
    pl: `Rozpoczęcie 1:1 z karty podwładnego na Pulpicie lub z widoku konkretnej osoby wraca teraz właśnie tam po utworzeniu spotkania — koniec z lądowaniem na ogólnej liście zarządzanych. Przycisk „Nowe 1:1" ma też tę samą ikonę plusa co pozostałe przyciski tworzenia.`,
  },
  {
    version: "1.15.2",
    date: "2026-07-12",
    en: `Creation buttons now speak one language: *New <thing>* (New team, New user, New template, New feedback, New alert, New 1:1) opens a create screen, *Add* appends an item to a list you are editing, and *Create* submits the form. The Polish labels follow suit: *Nowy/Nowe*, *Dodaj*, *Utwórz*.`,
    pl: `Przyciski tworzenia mówią teraz jednym językiem: *Nowy/Nowe <coś>* (Nowy zespół, Nowy użytkownik, Nowy szablon, Nowy feedback, Nowy alert, Nowe 1:1) otwiera ekran tworzenia, *Dodaj* dokłada pozycję do edytowanej listy, a *Utwórz* zatwierdza formularz. Angielskie etykiety idą tym samym śladem: *New*, *Add*, *Create*.`,
  },
  {
    version: "1.15.1",
    date: "2026-07-12",
    en: `The *1:1 meetings with …* screen (opened from a subordinate's Dashboard card) now offers its own *New 1:1* button, with that person already selected — same as the button on their card.`,
    pl: `Ekran *Spotkania 1:1 z…* (otwierany z karty podwładnego na Pulpicie) ma teraz własny przycisk *Nowe 1:1* z tą osobą już wybraną — tak samo jak przycisk na jej karcie.`,
  },
  {
    version: "1.15",
    date: "2026-07-12",
    en: `1:1 meetings now stay in chronological order: a new meeting cannot be dated before the most recent one with the same person (same-day follow-ups are fine), and the edit form enforces the same floor on the date field. Documenting 1:1s is a continuous record, not a scrapbook.`,
    pl: `Spotkania 1:1 zachowują teraz porządek chronologiczny: nowego spotkania nie można datować przed najnowszym spotkaniem z tą samą osobą (dogrywki tego samego dnia są w porządku), a formularz edycji pilnuje tej samej granicy w polu daty. Dokumentowanie 1:1 to ciągły zapis, nie album z wycinkami.`,
  },
  {
    version: "1.14.2",
    date: "2026-07-12",
    en: `The *My subordinates* cards on the Dashboard gained a *New 1:1* button: it opens the usual new-meeting screen with that person already selected (and locked), so documenting a fresh 1:1 is one click away.`,
    pl: `Karty *Moi podwładni* na Pulpicie zyskały przycisk *Nowe 1:1*: otwiera on zwykły ekran nowego spotkania z tą osobą już wybraną (bez możliwości zmiany), więc udokumentowanie świeżego 1:1 jest o jedno kliknięcie.`,
  },
  {
    version: "1.14.1",
    date: "2026-07-12",
    en: `Navigation fix: closing a 1:1 meeting opened from the *I'm a manager* tab now returns you there — previously you landed on *I'm a subordinate*. The same context is kept when an older, read-only meeting bounces from its edit link to the view screen.`,
    pl: `Poprawka nawigacji: zamknięcie spotkania 1:1 otwartego z zakładki *Jestem menedżerem/ką* wraca teraz właśnie tam — wcześniej lądowałeś/aś w *Jestem podwładnym/ą*. Ten sam kontekst jest zachowany, gdy starsze spotkanie (tylko do odczytu) przekierowuje z linku edycji do podglądu.`,
  },
  {
    version: "1.14",
    date: "2026-07-12",
    en: `Past 1:1 meetings are now immutable records: only the most recent meeting with each person can be edited or deleted. Older meetings open read-only, and their table rows offer View instead of Edit. Deleting the most recent meeting makes the previous one editable again.`,
    pl: `Minione spotkania 1:1 są teraz niezmiennym zapisem: edytować i usuwać można tylko najnowsze spotkanie z daną osobą. Starsze spotkania otwierają się w trybie tylko do odczytu, a ich wiersze w tabeli oferują Podgląd zamiast Edycji. Usunięcie najnowszego spotkania ponownie odblokowuje edycję poprzedniego.`,
  },
  {
    version: "1.13.2",
    date: "2026-07-12",
    en: `Visual fix on the 1:1 meeting screens: the header fields (manager, team member, meeting date) now sit flush on one line — the meeting date no longer floats slightly above the others.`,
    pl: `Poprawka wizualna na ekranach spotkań 1:1: pola nagłówka (menedżer, członek zespołu, data spotkania) leżą teraz równo w jednej linii — data spotkania nie unosi się już nieco ponad pozostałymi.`,
  },
  {
    version: "1.13.1",
    date: "2026-07-12",
    en: `Carried-over action items on the 1:1 screens now show since when they have been open — the badge reads *Carried over since <date>*, naming the meeting where the item first appeared. Continually postponed items stand out at a glance.`,
    pl: `Przenoszone zadania na ekranach 1:1 pokazują teraz, od kiedy pozostają otwarte — plakietka brzmi *Przeniesione od <data>*, wskazując spotkanie, na którym zadanie pojawiło się po raz pierwszy. Stale odkładane zadania widać na pierwszy rzut oka.`,
  },
  {
    version: "1.13",
    date: "2026-07-12",
    en: `No more accidental duplicates: while a feedback for the same subject, provider, and requester is still in progress (a draft or a pending request), a second one cannot be created. The create screens tell you right away — before you type anything — and link straight to the existing feedback.`,
    pl: `Koniec z przypadkowymi duplikatami: dopóki feedback dla tej samej osoby, wystawiającego i proszącego jest w toku (szkic lub oczekująca prośba), nie da się utworzyć drugiego. Ekrany tworzenia informują o tym od razu — zanim cokolwiek wpiszesz — i prowadzą prosto do istniejącego feedbacku.`,
  },
  {
    version: "1.12",
    date: "2026-07-12",
    en: `Notifications now cover every moment something starts concerning you: managers are notified when feedback about one of their direct reports is delivered; abandoning a draft notifies the subject just like a retraction (the record appears in their list either way); every password change — by you, by an administrator, or via email reset — leaves a notification; and documenting a 1:1 meeting now confirms to the manager as well as the subordinate.`,
    pl: `Powiadomienia obejmują teraz każdy moment, w którym coś zaczyna Cię dotyczyć: menedżerowie dostają powiadomienie, gdy feedback o ich bezpośrednim podwładnym zostaje dostarczony; porzucenie szkicu powiadamia osobę, której dotyczył, tak samo jak wycofanie (wpis i tak pojawia się na jej liście); każda zmiana hasła — przez Ciebie, przez administratora lub przez reset e-mailem — zostawia powiadomienie; a udokumentowanie spotkania 1:1 potwierdza się teraz także menedżerowi, nie tylko podwładnemu.`,
  },
  {
    version: "1.11.2",
    date: "2026-07-12",
    en: `Sending feedback right away with *Save & send* now notifies the recipient (and the requester, for requested feedback) exactly like sending a saved draft does. Previously only the draft path produced notifications — the direct one was silent.`,
    pl: `Wysłanie feedbacku od razu przyciskiem *Zapisz i wyślij* powiadamia teraz odbiorcę (a przy feedbacku na prośbę także osobę proszącą) dokładnie tak samo, jak wysłanie zapisanego szkicu. Wcześniej powiadomienia powstawały tylko na ścieżce ze szkicem — bezpośrednia wysyłka była cicha.`,
  },
  {
    version: "1.11.1",
    date: "2026-07-12",
    en: `Table headers across the app now carry a subtle green tint, so they stand out clearly from the data rows — in both the light and the dark theme.`,
    pl: `Nagłówki tabel w całej aplikacji mają teraz delikatne zielone tło, dzięki czemu wyraźnie odróżniają się od wierszy z danymi — zarówno w jasnym, jak i ciemnym motywie.`,
  },
  {
    version: "1.11",
    date: "2026-07-12",
    en: `The *My peers* cards on the Dashboard complete the stats revamp: each teammate card now shows the two feedback directions between you — when you last gave that person feedback, and when they last gave you feedback you can see.`,
    pl: `Karty *Moi współpracownicy* na Pulpicie domykają odświeżenie statystyk: karta każdej osoby pokazuje teraz oba kierunki feedbacku między Wami — kiedy ostatnio przekazałeś/aś tej osobie feedback oraz kiedy ta osoba ostatnio przekazała Ci feedback, który możesz zobaczyć.`,
  },
  {
    version: "1.10",
    date: "2026-07-12",
    en: `The *My subordinates* cards on the Dashboard now show the same stats your manager cards got in 1.9 — from the other side: for each direct report, how long ago your last 1:1 with them was, how many action items from that meeting are still open, and when you last gave them feedback. The stats appear while the Reports filter is set to direct reports.`,
    pl: `Karty *Moi podwładni* na Pulpicie pokazują teraz te same statystyki, które karty menedżerów zyskały w 1.9 — z drugiej strony: przy każdej osobie z bezpośrednich podwładnych widzisz, jak dawno odbyło się Wasze ostatnie 1:1, ile zadań z tego spotkania wciąż jest otwartych oraz kiedy ostatnio przekazałeś/aś tej osobie feedback. Statystyki są widoczne, gdy filtr podwładnych jest ustawiony na bezpośrednich.`,
  },
  {
    version: "1.9",
    date: "2026-07-12",
    en: `The *My managers* cards on the Dashboard now show, for each manager, how long ago your last 1:1 with them was, how many action items from that meeting are still open, and when they last gave you feedback.`,
    pl: `Karty *Moi menedżerowie* na Pulpicie pokazują teraz przy każdym menedżerze/ce, jak dawno odbyło się Wasze ostatnie 1:1, ile zadań z tego spotkania wciąż jest otwartych oraz kiedy ostatnio ta osoba przekazała Ci feedback.`,
  },
  {
    version: "1.8.1",
    date: "2026-07-11",
    en: `Notifications got two small upgrades: you can now *delete* a notification from the bell menu, and older notifications are reachable through a pager instead of being cut off at the newest fifty. Plus a round of polish: deleted users are labelled consistently in the 1:1 lists, the *New 1:1* button moved next to the other create buttons, and a load failure no longer shows a misleading "empty list" message underneath the error.`,
    pl: `Powiadomienia zyskały dwa drobne ulepszenia: możesz teraz *usunąć* powiadomienie z menu dzwonka, a starsze powiadomienia są dostępne dzięki stronicowaniu, zamiast urywać się na najnowszych pięćdziesięciu. Do tego porcja szlifów: usunięci użytkownicy są spójnie oznaczeni na listach 1:1, przycisk *Nowe 1:1* przeniósł się obok pozostałych przycisków tworzenia, a przy błędzie ładowania nie pojawia się już mylący komunikat o pustej liście pod treścią błędu.`,
  },
  {
    version: "1.8",
    date: "2026-07-11",
    en: `The Dashboard person cards now offer a *1:1 meetings* button for your managers and your direct subordinates. It opens a per-person view of every 1:1 between the two of you — in both directions, so meetings from before a role switch stay visible in one place.`,
    pl: `Karty osób na Pulpicie mają teraz przycisk *Spotkania 1:1* dla Twoich menedżerów i bezpośrednich podwładnych. Otwiera on widok wszystkich spotkań 1:1 między Wami — w obu kierunkach, więc spotkania sprzed zamiany ról pozostają widoczne w jednym miejscu.`,
  },
  {
    version: "1.7.1",
    date: "2026-07-11",
    en: `Clearer 1:1 meeting tabs: *I'm a manager* (meetings you run), *I'm a subordinate* (meetings with your manager), and *My subordinate's a manager* — the 1:1s your own reports run with their teams, with the existing direct/all-reports filter. The last tab previously listed meetings by who attended them; it now lists them by who runs them.`,
    pl: `Czytelniejsze zakładki spotkań 1:1: *Jestem menedżerem/ką* (spotkania, które prowadzisz), *Jestem podwładnym/ą* (spotkania z Twoim menedżerem) oraz *Mój podwładny/a jest menedżerem/ką* — spotkania 1:1, które Twoi podwładni prowadzą ze swoimi zespołami, z dotychczasowym filtrem podwładnych bezpośrednich/wszystkich. Ostatnia zakładka pokazywała wcześniej spotkania według uczestników; teraz pokazuje je według prowadzącego.`,
  },
  {
    version: "1.7",
    date: "2026-07-11",
    en: `Managers can now document *1:1 meetings* with their team members: the meeting date, points discussed, decisions made, and action items with an owner, a due date, and a resolved flag. Unresolved action items carry over automatically into the next 1:1 with the same person, with a full cross-meeting history per item. Team members see their meetings read-only and get a notification when one is documented; every change is tracked in the meeting's history.`,
    pl: `Menedżerowie mogą teraz dokumentować *spotkania 1:1* z członkami swoich zespołów: datę spotkania, omówione punkty, podjęte decyzje oraz zadania z właścicielem, terminem i oznaczeniem realizacji. Nierozwiązane zadania przechodzą automatycznie do kolejnego 1:1 z tą samą osobą, a każde zadanie ma pełną historię między spotkaniami. Członkowie zespołu widzą swoje spotkania w trybie tylko do odczytu i dostają powiadomienie o nowym wpisie; każda zmiana trafia do historii spotkania.`,
  },
  {
    version: "1.6",
    date: "2026-07-11",
    en: `Creating a single user can now email them their credentials directly — the same option the mass import already had — with the delivery outcome shown in the confirmation window. The email checkboxes also read more clearly.`,
    pl: `Tworząc pojedynczego użytkownika, możesz teraz od razu wysłać mu e-mail z danymi logowania — tak jak w imporcie masowym — a wynik wysyłki widać w oknie potwierdzenia. Pola wyboru dotyczące e-maila są też czytelniej opisane.`,
  },
  {
    version: "1.5",
    date: "2026-07-10",
    en: `Generated passwords (single user creation and mass import) are now hidden behind stars until you press the eye button — no more shoulder-surfing while the confirmation is on screen. Copying works without revealing.`,
    pl: `Wygenerowane hasła (tworzenie pojedynczego użytkownika i import masowy) są teraz ukryte za gwiazdkami, dopóki nie naciśniesz przycisku z okiem — koniec z podglądaniem przez ramię, gdy potwierdzenie jest na ekranie. Kopiowanie działa bez odsłaniania.`,
  },
  {
    version: "1.4",
    date: "2026-07-10",
    en: `Administrators can now onboard whole teams at once: *Mass import* on the Users page accepts a simple CSV (name,email per line), creates each account with a generated password, shows a per-row summary with copyable passwords, and can optionally email every new user their credentials.`,
    pl: `Administratorzy mogą teraz wdrażać całe zespoły naraz: *Import masowy* na stronie Użytkowników przyjmuje prosty plik CSV (nazwa,e-mail w każdym wierszu), tworzy każde konto z wygenerowanym hasłem, pokazuje podsumowanie wierszy z hasłami do skopiowania i opcjonalnie wysyła każdemu nowemu użytkownikowi e-mail z danymi logowania.`,
  },
  {
    version: "1.3",
    date: "2026-07-10",
    en: `Forgot your password? The sign-in screen now offers a self-service reset: enter your email address and, if an account exists, a new password lands in your inbox. Change it after signing back in.`,
    pl: `Nie pamiętasz hasła? Ekran logowania oferuje teraz samodzielny reset: podaj swój adres e-mail, a jeśli konto istnieje, nowe hasło trafi na Twoją skrzynkę. Po ponownym zalogowaniu zmień je.`,
  },
  {
    version: "1.2",
    date: "2026-07-10",
    en: `Faster onboarding: after creating a user, the confirmation window now offers a *Compose onboarding email* button that opens your mail client with a ready-to-send draft — the sign-in link and the generated password included.`,
    pl: `Szybsze wdrażanie: po utworzeniu użytkownika okno potwierdzenia oferuje teraz przycisk *Przygotuj e-mail powitalny*, który otwiera Twój program pocztowy z gotowym do wysłania szkicem — z linkiem do logowania i wygenerowanym hasłem.`,
  },
  {
    version: "1.1",
    date: "2026-07-09",
    en: `Added a changelog page — click the version stamp or the *Changelog* menu entry to see what changed in each release. A small dot on the version stamp marks news you haven't seen yet.`,
    pl: `Dodaliśmy stronę historii zmian — kliknij numer wersji lub pozycję *Historia zmian* w menu, aby zobaczyć, co zmieniło się w każdym wydaniu. Mała kropka przy numerze wersji oznacza nowości, których jeszcze nie widziałeś/aś.`,
  },
  {
    version: "1.0",
    date: "2026-07-01",
    en: `Initial release: the full feedback lifecycle (requesting, drafting, sending, withdrawing), self-reflections, team management, feedback templates, in-app notifications, admin announcement alerts, and a bilingual English/Polish interface.`,
    pl: `Pierwsze wydanie: pełny cykl życia feedbacku (proszenie o feedback, szkice, wysyłanie, wycofywanie), autorefleksje, zarządzanie zespołami, szablony feedbacku, powiadomienia w aplikacji, alerty administracyjne oraz dwujęzyczny interfejs (angielski i polski).`,
  },
];
