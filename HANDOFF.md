# Handoff: Pre-Turnover Review (Dec 28, 2026)

Reviewed by Claude for Sean. The live site (https://poblacion-bacoor.pages.dev) matches `main` (service worker `v10`). All JS passes `node --check`.

## A. Google Sheet tasks (Sean)

These are done in the Google Sheet, not in code.

- [x] **A1. Hide staff emails.** Done Dec 28, 2026: `Announcements_Public` (`gid=1603569334`) is published and `Announcements_Form` is no longer published. Never publish `Announcements_Form` or `Staff_Allowlist`.
- [x] **A2. Old Announcements tab.** Unlinked in `config.js` (see B1).
- [ ] **A3. Check every linked tab has real rows**: Settings, Hotlines, Officials, Projects, Services, Facilities, Programs, Events, Downloads. Any tab that is empty or has a wrong row 1 header falls back to the sample data in `config.js` (see B2).
- [ ] **A4. Settings keys to fill** so placeholder text is replaced: `hall_address`, `hall_hotline_display`, `hall_hotline_tel`, `hall_email`, `vision`, `mission`, `history`, `fact_puroks`, `fact_fiesta`, `lupon_hours`, `lupon_fee_note`, `dpo_email`, `dpo_phone`.
- [ ] **A5. Concern Desk.** `REPORT_API_URL` is empty. Deploy `ConcernDesk.gs` from the barangay account and put the URL in Settings `report_api_url`. Until then the report page shows the hotline notice.
- [ ] **A6. Optional tabs not linked yet**: Transparency, Evacuation, Charter, Ordinances, GarbageSchedule, Puroks. These sections are hidden. Priority: **Evacuation** (Emergency page) and **Transparency** (Full Disclosure Policy).
- [ ] **A7. Verify** the map link `https://share.google/ZgUOsXINM9U5HSSoD` points to the barangay hall, and that `facebook.com/BarangayPoblacionCityofBacoor` is the official page.

## B. Code tasks (Neon)

- [x] **B1.** Done. After Sean switches to `Announcements_Public`: set `announcementsForm` to the new link, `ALLOWED_POSTER_HASHES = []`, and `Announcements: ""`.
- [x] **B2. Remove sample fallback data from `assets/config.js`** (84 lines with "Sample"/"Halimbawa"): `services`, `citizensCharter`, `facilities`, `programs`, `projects`, `officials`, `downloads`. Replace with the real verified data Sean provides, or set to `[]` with a friendly empty-state message, the same way announcements and events already work. Fake officials' names and fees must never appear on the official site, even when Google Sheets fails to load.
- [x] **B3. Unlabeled placeholder text**: `profile.vision`, `profile.mission`, `profile.history` and `luponGuide.hours` / `luponGuide.feeNote` are invented text shown as official. Clear them (hide when blank) or replace with the barangay's real text.
- [x] **B4. Open Graph image must be an absolute URL** for Facebook/Messenger previews: change `./og-image.png` to `https://poblacion-bacoor.pages.dev/og-image.png` in both `og:image` and `twitter:image` in `index.html`.
- [x] **B5. `SETUP.md` section 3** lists `hotline_tel`, but `sheets.js` only reads `hall_hotline_tel`. Fix the doc (or accept both keys in code).
- [x] **B6.** Bump `CACHE_VERSION` in `sw.js` after these changes.

## C. Already good

- Announcements and events have empty fallbacks (no fake posts).
- Report form shows an honest notice when the backend is not set (no fake reference numbers).
- Optional sections hide automatically until linked.
- `ConcernDesk.gs` has random IDs, locking, formula-injection protection, rate limits and privacy-minimal tracking.

## D. Attendance system (added Dec 31, 2026)

**Status:** built and tested with a simulated Google Sheet, Cloudflare's local runtime and a real browser. Not yet set up on the barangay's accounts or tried on real WiFi.

**Next:** follow `google-apps-script/attendance/SETUP.md`.

**How it works:** phone > `functions/api/attendance.js` (is this a building's WiFi?) > `Attendance.gs` (is this the official's phone and PIN?) > private Google Sheet.

**Decisions to keep**
- Officials use their own registered phones, only on the WiFi of Daang Bukid, Campo Santo or Tabing Dagat.
- Server time only. One row per shift. A missing Time Out is never invented. No offline queue.
- Corrections need a reason and go to `AuditLog`. Nothing is deleted: wrong shifts are voided.
- A shift counts on the day it started. Days Present counts dates, not shifts.
- The phone token lives only in an HttpOnly cookie, never in localStorage, so it cannot be copied to another phone.
- The Building In-Charge signs in with their own registered phone and PIN. This replaced the planned setup codes and Cloudflare Access.
- The Admin Panel runs inside the Sheet, so Google's own login protects it. Never add `doGet`.
- The attendance Sheet stays separate from the website's published content Sheet.

**Not built yet:** public "Officials on Duty" list (leave Tanods out), QR IDs.

**Before real use (not code)**
- [ ] Barangay owns the Google, Cloudflare and GitHub accounts
- [ ] A second person can reach the Google account
- [ ] Punong Barangay approves it in writing; Secretary and Treasurer accept the DTR layout
- [ ] Barangay confirms the privacy notice contact and how long records are kept
- [ ] One month beside the paper logbook
