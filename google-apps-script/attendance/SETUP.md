# Attendance: Setup

For the person installing it. Daily use is in [GUIDE.md](./GUIDE.md). Allow about 45 minutes, plus one visit to each building.

## 1. The Google Sheet
Use a Google account **owned by the barangay**, not a personal one.

1. Create a **new** Google Sheet named `Barangay Attendance`. Do not use the website's content Sheet: parts of that one are public.
2. Open **Extensions > Apps Script**.
3. Delete what is in `Code.gs` and paste in all of `Attendance.gs`.
4. Click **+ > HTML**, name it `AdminPanel`, and paste in all of `AdminPanel.html`.
5. Save. Choose **setupAttendance** in the toolbar, click **Run**, and approve the permissions. Google may say the app is not verified: it is your own script, so choose Advanced, then continue.
6. **Deploy > New deployment > Web app**. Execute as **Me**, access **Anyone**. Copy the URL ending in `/exec`.
7. In **Project Settings > Script Properties**, copy the value of `SHARED_SECRET`. Do not post it anywhere or put it in GitHub.

Sharing: give the Secretary and Punong Barangay **Viewer** access. Only people who run the Admin Panel need **Editor**.

## 2. Cloudflare Pages
1. Open the website's project, then **Settings > Variables and Secrets**, **Production** only. Add both as **Secret**:
   - `APPS_SCRIPT_URL`: the `/exec` URL
   - `SHARED_SECRET`: the value from step 1.7
2. Deploy the site again. Variables only take effect on a new deployment.

The site must be deployed from GitHub. Drag-and-drop uploads in the dashboard do not run the `functions/` folder.

## 3. First visit to each building
1. Connect a phone to that building's WiFi and turn **mobile data off**.
2. Open `https://<website>/attendance/site-ip/`. It shows the provider, IPv4 and IPv6.
3. In the Sheet, open **Attendance > Open Admin Panel > Buildings**. Type the IPv4 and IPv6 for that building and choose its In-Charge. Save, then wait one minute.
4. Add officials in the **Officials** tab and register their phones there. **Get phone code** works for 10 minutes.
   - iPhone: Add to Home Screen first, then register inside that icon.
5. The In-Charge should open the same `/attendance/site-ip/` page once on their registered phone, to confirm it says the WiFi matches.

## 4. Test before anyone relies on it
| # | Do this | Expect | OK |
|---|---|---|---|
| 1 | Time In on building WiFi | Green check, correct time, row in the Attendance tab | |
| 2 | Enter the PIN again | Only TIME OUT is offered | |
| 3 | Time Out | Same row, status Complete, correct hours | |
| 4 | Turn WiFi off and use mobile data | Blocked, WiFi message | |
| 5 | Open the page on an unregistered phone | Asks for a code, shows no names | |
| 6 | Wrong PIN 5 times, then reset it in the Admin Panel | Locked, then works again | |
| 7 | Time In at one building, Time Out at another | One row, both buildings shown | |
| 8 | Register one iPhone and one Android | Both still registered the next day | |
| 9 | Restart one router, then use the In-Charge page if blocked | Works again right after saving | |
| 10 | Correct a shift, then print a DTR | Reason is in AuditLog, DTR shows Corrected | |
| 11 | Time 5 Time Ins with a stopwatch | A few seconds each | |

Run it beside the paper logbook for a month before using it alone for honoraria.

## Updating later
- `Attendance.gs` or `AdminPanel.html`: paste the new version, save, then **Deploy > Manage deployments > Edit > New version**. Never "New deployment", because that changes the URL.
- New permissions or automatic tasks: run **setupAttendance** again. It never erases data.
- Never change `APP_PEPPER`. Every PIN and registered phone would stop working.
- Never add a `doGet` function to the script. It would open the Admin Panel's functions to the public.
- To check changes on a computer: `npm run check` and `npm test`.
