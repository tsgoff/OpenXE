# OpenXE Playwright E2E-Testumgebung

Automatisierte End-to-End-Tests mit **Playwright** gegen ein vollstaendiges OpenXE-Dummy-Setup (`bios/openxe:latest` + MariaDB im RAM + Mailpit als lokaler SMTP-Catcher).

## Was wird getestet?

- **Auth-Setup (`specs/auth.setup.js`)**: Vollstaendiger Login gegen `#frmlogin`, Speicherung des Session-Status fuer alle weiteren Tests.
- **Core-Module Smoke (`specs/01-smoke-modules.spec.js`)**: Prueft 17 Kernmodule (Startseite, Adressen, Artikel, Angebote, Auftraege, Lieferscheine, Rechnungen, Gutschriften, Bestellungen, Verbindlichkeiten, Produktion, Projekte, Lager, Zahlungsweisen, Versandarten, Grundeinstellungen, Benutzer) auf HTTP-Status, Session-Stabilitaet, PHP-Fatals/Uncaught-Errors und JS-PageErrors.
- **Stammdaten-CRUD (`specs/02-master-data-crud.spec.js`)**: Legt echte Adressen und Artikel ueber die UI an und prueft die Persistenz nach Reload.
- **Belege & PDF (`specs/03-documents-and-pdf.spec.js`)**: Oeffnet Belege aus `beispiel.sql`, legt einen neuen Auftrag an und prueft die PDF-Generierung (`%PDF-`-Header).
- **Einstellungen & Mailpit (`specs/04-settings-and-mailpit.spec.js`)**: Prueft Grundeinstellungen sowie die Erreichbarkeit von Mailpit (`:8025/api/v1/messages`) fuer E-Mail-Flows.
- **Kompletter Verkaufs-Flow (`specs/05-full-sales-flow.spec.js`)**: Adresse + Rolle Kunde (Kundennummer) → Artikel → Auftrag + Kunde uebernehmen + Position hinzufuegen + Freigabe + Auftrag-PDF → Weiterfuehren als Rechnung + Freigabe + Rechnungs-PDF → E-Mail-Versand und Verifikation von Empfaenger + PDF-Anhang ueber die Mailpit-API.
- **Angebot, Lieferschein & Gutschrift (`specs/06-quote-to-delivery-creditnote.spec.js`)**: Angebot anlegen + Position + Freigabe + PDF → Weiterfuehren als Auftrag → Lieferschein + Freigabe + PDF → Rechnung + Freigabe → Gutschrift/Storno + Freigabe + PDF.
- **Einkauf, Lager & Verbindlichkeiten (`specs/07-procurement-and-warehouse.spec.js`)**: Lieferant + Rolle → Lagerartikel → Bestellung + Position + Freigabe + PDF → Verbindlichkeit anlegen & persistieren → Lager einlagern (+10 auf `Lagerplatz1`) & auslagern (-4 → Restbestand 6).
- **Projekte & Produktion (`specs/08-production-and-projects.spec.js`)**: Projekt anlegen & persistieren → Produktion anlegen → Stueckliste `700012` planen → zusaetzliche Produktionsposition hinzufuegen (Live-Verifikation von `F04948`) → Freigabe + Produktions-PDF.
- **Tickets, Wiki, SuperSearch & Einstellungen (`specs/09-tickets-wiki-and-search.spec.js`)**: Ticket anlegen & persistieren, Wiki-Seite anlegen, SuperSearch-Live-Suche gegen Seed-Daten, Zahlungsweisen-/Versandarten-Anlage.

## Lokal starten

### Variante A: Gegen das fertige Docker-Image (`bios/openxe:latest`)

```bash
docker compose -f tests/e2e/docker-compose.yml up -d --wait
docker compose -f tests/e2e/docker-compose.yml exec -T db \
  mariadb -uopenxe -popenxe openxe < tests/e2e/seed-e2e.sql

cd tests/e2e
npm install
npx playwright install chromium
npm test
```

Aufraeumen:

```bash
docker compose -f tests/e2e/docker-compose.yml down -v
```

### Variante B: Gegen den aktuellen lokalen Branch (Overlay auf `bios/openxe:latest`)

```bash
docker compose -f tests/e2e/docker-compose.yml -f tests/e2e/docker-compose.overlay.yml up -d --build --wait
docker compose -f tests/e2e/docker-compose.yml exec -T db \
  mariadb -uopenxe -popenxe openxe < tests/e2e/seed-e2e.sql

cd tests/e2e && npm test
```

### Cronjobs / Prozessstarter gezielt im Test ausfuehren

```bash
docker compose -f tests/e2e/docker-compose.yml exec -T app \
  php /var/www/html/cronjobs/starter2.php
```

## GitHub Actions (`.github/workflows/e2e.yml`)

- **Pull Requests**: laufen automatisch im `source`-Modus (Branch-Overlay auf `bios/openxe:latest`).
- **Woechentlicher Schedule**: laeuft automatisch im `image`-Modus direkt gegen `bios/openxe:latest`.
- **Manueller Start (`Run workflow`)**: Modus (`image` oder `source`) sowie Ziel-Image (z. B. `bios/openxe:latest` oder `bios/openxe:V.1.13`) frei waehlbar.
- **Artifacts**: Playwright HTML-Report, Screenshots, Videos und Traces werden bei jedem Lauf fuer 14 Tage hochgeladen.
