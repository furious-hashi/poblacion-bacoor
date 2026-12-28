# Handoff: Pre-Turnover Review (Dec 28, 2026)

Reviewed by Claude for Sean. The live site (https://poblacion-bacoor.pages.dev) matches `main` (service worker `v10`). All JS passes `node --check`.

## A. Google Sheet tasks (Sean)

These are done in the Google Sheet, not in code.

- [ ] **A1. Hide staff emails.** `SHEET_URLS.announcementsForm` still points to the raw Form Responses tab (`gid=1545734073`), so staff emails are in a public CSV. Create `Announcements_Public` with the QUERY formula (see `google-apps-script/SETUP.md`, section 4), publish only that tab, and stop publishing `Form Responses 1`.
- [ ] **A2. Old Announcements tab.** `SHEET_URLS.Announcements` (`gid=0`) is still linked. If the form tab returns no rows, the site falls back to this tab. Empty it or unlink it (see B1).
- [ ] **A3. Check every linked tab has real rows**: Settings, Hotlines, Officials, Projects, Services, Facilities, Programs, Events, Downloads. Any tab that is empty or has a wrong row 1 header falls back to the sample data in `config.js` (see B2).
- [ ] **A4. Settings keys to fill** so placeholder text is replaced: `hall_address`, `hall_hotline_display`, `hall_hotline_tel`, `hall_email`, `vision`, `mission`, `history`, `fact_puroks`, `fact_fiesta`, `lupon_hours`, `lupon_fee_note`, `dpo_email`, `dpo_phone`.
- [ ] **A5. Concern Desk.** `REPORT_API_URL` is empty. Deploy `ConcernDesk.gs` from the barangay account and put the URL in Settings `report_api_url`. Until then the report page shows the hotline notice.
- [ ] **A6. Optional tabs not linked yet**: Transparency, Evacuation, Charter, Ordinances, GarbageSchedule, Puroks. These sections are hidden. Priority: **Evacuation** (Emergency page) and **Transparency** (Full Disclosure Policy).
- [ ] **A7. Verify** the map link `https://share.google/ZgUOsXINM9U5HSSoD` points to the barangay hall, and that `facebook.com/BarangayPoblacionCityofBacoor` is the official page.

## B. Code tasks (Neon)

- [ ] **B1.** After Sean switches to `Announcements_Public`: set `announcementsForm` to the new link, `ALLOWED_POSTER_HASHES = []`, and `Announcements: ""`.
- [ ] **B2. Remove sample fallback data from `assets/config.js`** (84 lines with "Sample"/"Halimbawa"): `services`, `citizensCharter`, `facilities`, `programs`, `projects`, `officials`, `downloads`. Replace with the real verified data Sean provides, or set to `[]` with a friendly empty-state message, the same way announcements and events already work. Fake officials' names and fees must never appear on the official site, even when Google Sheets fails to load.
- [ ] **B3. Unlabeled placeholder text**: `profile.vision`, `profile.mission`, `profile.history` and `luponGuide.hours` / `luponGuide.feeNote` are invented text shown as official. Clear them (hide when blank) or replace with the barangay's real text.
- [ ] **B4. Open Graph image must be an absolute URL** for Facebook/Messenger previews: change `./og-image.png` to `https://poblacion-bacoor.pages.dev/og-image.png` in both `og:image` and `twitter:image` in `index.html`.
- [ ] **B5. `SETUP.md` section 3** lists `hotline_tel`, but `sheets.js` only reads `hall_hotline_tel`. Fix the doc (or accept both keys in code).
- [ ] **B6.** Bump `CACHE_VERSION` in `sw.js` after these changes.

## C. Already good

- Announcements and events have empty fallbacks (no fake posts).
- Report form shows an honest notice when the backend is not set (no fake reference numbers).
- Optional sections hide automatically until linked.
- `ConcernDesk.gs` has random IDs, locking, formula-injection protection, rate limits and privacy-minimal tracking.
