# SALFORD POS: Expo rebuild execution plan (version 3)

Status: Phases 0 to 9 are merged, with the full review and the new home screen. Staff phases S1 to S6 (accounts, permissions, the activity log and the clock guard, discounts, approvals, returns, the employee's account, shifts and the cash count, alerts, the stock count, device protection) are merged. The fixes from the full audit after S6 (database 7), the review fixes and the end-of-day summary (R4, database 8), and the owner's phases F, G and H (loyalty, customers, rewards, birthdays; databases 9 to 11) are merged. Phase I (deposit orders, card B, marketing; database 12), Phase J (refund method, repairs, slow stock, reminders; databases 13 to 15), Phase K (owner rules, encrypted backups, the emergency password; database 16) and Phase L (staff target, ranking, slow-piece bonus, staff report; database 17) are merged, with the full check before phase 10 and step 10.0: all 44 simulator flows passed on iPhone and iPad (runs 76 to 79) and the owner's test list is in `docs/OWNER_TEST_LIST.md` (2026-11-26). Phase 10 is done (2026-11-26): build 1.0.0 (3) is installed on both devices and in real use, with the receipt preview and the reminders confirmed on the devices, and the old app is deleted (10.4). Next: Phase 11, once the Apple Developer account exists.

Every feature of the current app is kept. Items marked **NEW** don't exist in the current app. Unmarked items are the same as the current app, rebuilt with a new design.

## 1. What's fixed

- **iOS only:** one app for iPhone and iPad. No Android.
- **No data sharing.** Each device keeps its own data; a backup file moves data between them.
- **Starts empty.** Nothing is carried over from the current app.
- **New app ID** (`com.salford.pos`), so it installs next to the current app until you switch.
- **Two separate systems,** Jewelry and Scarves, as today.
- **Arabic, right-to-left, digits 0-9 only,** light and dark mode, as today.
- **No Apple Developer account for now.** Builds are unsigned `.ipa` files made on GitHub Actions, as today.
- **Devices:** iPhone on iOS 26.6, iPad on iPadOS 26.7.2. **Minimum iOS 26.0.**
- **Install method:** Sideloadly with a free Apple ID. Installs expire after 7 days; re-installing over the app keeps its data. A free Apple ID allows 3 sideloaded apps per device.
- **Backups stay on the device. No iCloud, no cloud of any kind** until the Apple Developer account exists (Phase 11).
- **Merging into `main` is done by the owner, manually.** Claude pushes to the work branch and opens pull requests; it never merges.
- **Latest stack:** Expo SDK 58 on React Native 0.88. **NEW**
- **Works fully offline.** The app never needs the internet: no web addresses, no network calls. The one connection it makes is a check for instant updates when the device is online (see 8.0a); with no internet it opens straight away with the version it has, and no shop data is ever sent. Only things outside the app need a connection: printing (the printer on the same Wi-Fi), sharing to WhatsApp and similar, the Expo Go preview, and Sideloadly's re-signing every 7 days. Every phase keeps it that way.

## 2. How each step works

**Owner's rule: after every step or task, test it, check it, and push it to the pull request.** No step is reported done until its checks pass and it is pushed.

1. I build the step on a work branch.
2. I test and check it myself before pushing: `npm run check` (TypeScript, lint, formatting, automatic tests **NEW**), `expo-doctor`, and an iOS bundle export.
3. I push it to the phase's open pull request right away, so every step shows up there with its CI results.
4. GitHub Actions builds:
   - the `.ipa` for your iPhone and iPad (as today);
   - **No simulator runs during the build (owner's decision, 2026-11-12).** You test each phase yourself on the iPhone and iPad. The simulator tap-through tests and screenshots, and a full test list of the whole app for you, wait for step 10.0, the last step before the Apple Developer steps. Most simulator failures were the test robot, not the app. Each feature's Maestro flow is still written in its phase, ready for 10.0.
5. **NEW: Expo Go preview.** The stage is published to the owner's Expo account; open it in Expo Go on the iPhone or iPad from the link or QR code.
6. You install the build (Expo Go preview, or the `.ipa` at key stages) and go through a short checklist.
7. Each phase is one pull request into `main`. While steps are pushed it stays a draft and only the fast checks run (about 1 minute). Once it is marked ready, every push also builds the `.ipa` (about 20 minutes). When the phase is complete I publish the Expo Go preview; you test it and the `.ipa` and tell me what needs fixing, then it is **merged by you**.

**Keeping it working for years (standing practice, from the long-life review):**

- **Re-signing until Phase 11:** every 7 days with Sideloadly; the owner treats it as mandatory (if it lapses, the data is safe but the app won't open until it is re-signed; Sideloadly's automatic refresh can help). From Phase 11 the app comes from TestFlight and then the App Store, and no longer expires weekly.
- **Once a year (accepted by the owner):** upgrade to the newest Expo SDK, with a full test run, so the app keeps building with new Xcode and iOS versions. The installed app keeps working without it.
- **The repository stays public:** that is why GitHub's Mac builds are free and unlimited (no shop data is in it). If it became private, the free plan allows only about 8 `.ipa` builds a month.
- **Every phase's self-check also covers growth:** nothing loads a whole table at once, and nothing slows down as the years of data grow.

**Expo Go (changed after the Phase 7 review):** the owner tests with the installed `.ipa`, so Expo Go is no longer a rule. Libraries Expo Go includes are still preferred; a library with its own native code is added only when it is clearly better, after asking the owner. The Expo Go preview is still published each phase while the app runs there. In Expo Go the app shows Expo Go's name and icon, and its data is separate from the installed app (test only).

## 3. Architecture (all NEW under the hood)

**Folder layout** (inside `mobile/` in this repository):

```
mobile/
  src/
    app/                   ← screens (Expo Router)
      index.tsx            ← choose system
      [system]/            ← the same screens for jewelry and scarves
        login.tsx
        (tabs)/            ← dashboard, sale, products, receipts, management
        sales.tsx, customer/[id].tsx, …  ← screens opened from the tabs
    screens/               ← whole screens used by the routes
    features/              ← screen parts per feature (sale, products, receipts, customers, …)
    components/            ← design system
    theme/                 ← colours, fonts, spacing
    domain/                ← business rules (tested)
    db/                    ← schema and migrations, one database per system
    backup/                ← saving, keeping and restoring backups
    security/              ← PIN and Face ID
    state/                 ← cart, lock, appearance
    hooks/                 ← iPad layout helpers
    lib/                   ← money, digits, dates, photos
    receipts/              ← receipt engine and the 5 designs (HTML)
    testing/               ← whole-flow screen tests
  modules/backup-exclusion/ ← the app's only native code (Swift)
  e2e/                     ← tap-through tests (Maestro)
```

**Libraries:**

| Area             | Choice                                                                                                                        |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Screens and tabs | Expo Router with native Liquid Glass tabs                                                                                     |
| Native controls  | `@expo/ui` (SwiftUI sheets, segmented control)                                                                                |
| Database         | `expo-sqlite`, plain SQL (same SQL tested on Node SQLite). **NEW:** replaces the JSON file                                    |
| Files            | `expo-file-system`, `expo-document-picker` (backups, photos, receipts)                                                        |
| Cart state       | Zustand                                                                                                                       |
| Lists            | FlashList                                                                                                                     |
| Photos           | `expo-image`, `expo-image-picker`, `expo-image-manipulator`                                                                   |
| Security         | `expo-secure-store`, `expo-crypto`, `expo-local-authentication`                                                               |
| Receipts         | HTML → `expo-print` and `expo-sharing`; live preview in `react-native-webview`                                                |
| Charts           | The app's own bars (no chart library); Apple's charts were compared in Phase 8 and the owner chose the app's own (2026-11-11) |
| Motion           | Reanimated 4, Gesture Handler, `expo-haptics`                                                                                 |
| Tests            | Jest + Maestro. **NEW**                                                                                                       |
| Previews         | EAS Update opened in Expo Go, through the owner's Expo account. **NEW**                                                       |

**Database:** one file per system.

- **Money as whole dirhams. NEW** No rounding errors.
- **Record numbers are never reused.** Same rule as today.
- **Where data lives (from Phase 8):** the databases and photos in a private folder of the app that the Files app can't show, so they can't be deleted or moved there by mistake. Only Backups and Receipts are in the folder Files shows (On My iPhone / On My iPad → SALFORD POS).
- **Long lists load as you scroll (from Phase 8),** so screens stay fast after years of sales.

| Table                        | Holds                                                                                                                                              |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `settings`                   | Exchange rate, receipt counter and year                                                                                                            |
| `brands`                     | Name, photo                                                                                                                                        |
| `products`                   | SKU, name, brand, category, scarf design id, size, colour, cost (LYD, USD and rate), price, stock, low-stock alert, photo, **archived flag (NEW)** |
| `customers`                  | Name, phone, area, notes                                                                                                                           |
| `sales` + `sale_lines`       | **NEW:** one checkout = one sale with several lines. Each line keeps a copy of name, brand, size, cost, price and rate                             |
| `payments`                   | Debt payments                                                                                                                                      |
| `returns`                    | Linked to the sale line or none, quantity, refund, cost, reason                                                                                    |
| `expenses`                   | Description, amount, month                                                                                                                         |
| `sets` + `set_items`         | Name, discount, pieces                                                                                                                             |
| `receipts` + `receipt_items` | Number, template, price mode, customer, sale link, items                                                                                           |
| `closings`                   | Quarter totals                                                                                                                                     |
| `stock_moves`                | **NEW:** stock adjustments with a reason                                                                                                           |

## 4. Phases and steps

### Phase 0: project setup

- **0.0 Done (PR #2):** the SwiftUI build runs only when SwiftUI files change; `.gitignore` covers Expo and Node output.
- **0.1** Create the branch and `mobile/`, a fresh Expo SDK 58 TypeScript project.
- **0.2** App settings:
  - name "SALFORD POS", ID `com.salford.pos`;
  - iPhone + iPad, all iPad orientations, Split View and Stage Manager;
  - automatic dark mode;
  - Arabic permission texts for Face ID, photos and the camera;
  - backups visible in the Files app under On My iPhone / On My iPad (never iCloud Drive).
- **0.2b** Create the Expo project `salford-pos` on the owner's account; the owner links this GitHub repository to it on expo.dev (one click), so previews can be published. **NEW**
- **0.3** Minimum iOS version 26.0.
- **0.4** Tooling: strict TypeScript, ESLint, Prettier, Jest. **NEW**
- **0.5** Checks workflow: types, lint and tests on every push. **NEW**
- **0.6** `.ipa` workflow: unsigned build for iPhone and iPad (same as today).
- **0.7** Simulator workflow: tap-through tests and screenshots on an iPhone and an iPad. **NEW**
- **0.8** A first empty test build with the SALFORD name and icon.

**You check:** it installs on both devices next to the current app, and the first preview opens in Expo Go.

### Phase 1: design system

- **1.1** Design tokens: colours (navy, gold, ice), light and dark mode, spacing, corners, shadows, text sizes that follow the iPhone setting.
- **1.2** Arabic app font, and receipt fonts matching the current designs.
- **1.3** Right-to-left layout forced on.
- **1.4** Digits: Arabic digits and the Arabic decimal mark typed in are turned into 0-9; the app never shows Arabic digits.
- **1.5** Money: LYD and USD formatting, conversion, and a discount split that never loses a dirham. **NEW:** fully tested.
- **1.6** Dates: month keys, quarters, Arabic month names with digits 0-9, Gregorian calendar.
- **1.7** Components:
  - cards, buttons, fields, number field with a "تم" key, section headers, empty states, KPI cards;
  - brand badges, filter chips;
  - sheets, menus, pickers, confirmation dialogs.
  - **NEW:** native SwiftUI controls and Liquid Glass.
- **1.8** iPad layout helper: side-by-side views and grid column counts. **NEW**
- **1.9** A component gallery screen in test builds only, screenshotted in light and dark mode on iPhone and iPad. **NEW**

**You check:** the gallery on both devices.

### Phase 2: database and business rules

- **2.1** Tables, migrations, automatic migration when a database opens. **NEW**
- **2.2** Database manager:
  - one database per system;
  - a database that can't be read is kept, never wiped.
- **2.3** Rules. Every current rule is kept, and **NEW:** each one has tests.
  - **Products:**
    - automatic SKU, never repeated;
    - edit;
    - delete.
    - **NEW:** a sold product is archived instead of deleted, so history stays correct.
    - **NEW:** stock adjustment with a reason.
  - **Scarf designs:** sizes you type, each with its own price and stock; delete a design.
  - **Brands:** "pandora " matches "Pandora"; add, rename (updates products), delete, photo.
  - **Customers:** found by phone first, then name; suggestions; cannot be deleted while owing money or being owed money.
  - **Cart:**
    - stock checked across the whole cart;
    - same item at the same price merges into one line;
    - quantity and price editable;
    - sets with the discount split between pieces;
    - a set is removed as a whole.
  - **Checkout:** all-or-nothing, with stock checked again, cost and rate copies saved, a customer required for credit, and the receipt issued automatically. **NEW:** saved as one sale with lines.
  - **Receipt numbers:** `GR-` and `SC-` plus the year, restarting every January, never reused.
  - **Returns:** against a sale (up to the quantity not yet returned) or without one; refund what the customer paid; stock goes back; delete reverses it.
  - **Deleting a sale:** puts back the stock not already returned and removes its returns.
  - **Debts:** credit sales − refunds on credit sales − payments; debtors list and total; "له رصيد".
  - **Expenses:** booked to a chosen month.
  - **Reports:**
    - period totals in LYD and USD;
    - breakdowns by brand, by category or material, by size;
    - daily sales.
    - **NEW:** by payment method, and top products.
  - **Quarterly closing:** issue, re-issue, delete.
  - **Backup:** export with photos; import checks the file and the system, asks you to confirm, and saves a safety copy first. **NEW:** the file has a version number.
- **2.4** Automatic tests for every rule, including edge cases (336 tests in the app by the end of Phase 7). **NEW**
- **2.5** Test data for test builds only. Your real app starts empty.

**Done when:** all tests pass. I'll send you the list.

### Phase 3: app shell and security

- **3.1** Root setup: fonts, theme, database, and an error screen that never deletes data.
- **3.2** System chooser with two large cards. **NEW:** remembers the last system you used.
- **3.3** Every screen works for either system.
- **3.4** PIN:
  - 8 digits on a 0-9 keypad, stored as a hash;
  - lockout after 5 wrong attempts, with a wait that grows each time.
  - **NEW:** you create both PINs on first launch; there is no default 01020304.
  - **NEW:** haptics on the keypad.
- **3.5** Face ID for jewelry only; scarves use the PIN.
- **3.6** Auto-lock in the background and a hidden preview in the app switcher.
- **3.7** Tabs: Dashboard, Sale, Products, Receipts, Management. **NEW:** native iOS 26 Liquid Glass tabs.
- **3.8** "Switch system" from the dashboard and from Management.
- **3.9** Tap-through tests for login, lockout and switching systems. **NEW**

**You check:** both PINs, Face ID, auto-lock, the app switcher.

### Phase 4: products, brands, scarves

- **4.1** Products list:
  - search by name, SKU or brand;
  - pinned brand filter;
  - category filter.
  - **NEW:** "low stock" and "out of stock" filters, and sorting.
- **4.2** Product row: photo, name, brand, SKU, price, stock; swipe to edit or delete, with confirmation. **NEW:** swipe to adjust stock.
- **4.3** Product form:
  - photo (camera or library);
  - name, brand (suggestions, or type a new one), category, size, colour;
  - cost in USD × rate = LYD, or LYD directly;
  - price and live margin;
  - stock and low-stock alert;
  - SKU with a duplicate check.
  - **NEW:** photos resized automatically.
- **4.4** Scarves: design cards with all sizes; design form with size rows (typed size, cost, price, stock); quick add for 90×90, 120×120 and 140×140.
- **4.5** Brands management: add, rename, delete, photo or initials badge, product counts.
- **4.6** Stock adjustment sheet with a reason. **NEW**
- **4.7** iPad: list on the leading side (the right, in Arabic), details or form beside it. **NEW**

**You check:** products with photos, scarf designs with sizes, brands.

### Phase 5: selling

- **5.1** Sale screen:
  - search, brand filter, category filter;
  - product grid with photo, name, price and stock.
  - **NEW:** 4–5 columns on iPad.
- **5.2** Tap to add; scarves open the size picker. **NEW:** long-press to choose quantity and price first, plus haptics.
- **5.3** Cart:
  - **iPhone:** cart bar that opens the cart sheet.
  - **iPad NEW:** the cart is always visible on the right.
- **5.4** Cart lines: quantity, price, remove, grouped set lines, stock warnings.
- **5.5** Add a whole set from the sale screen.
- **5.6** Checkout:
  - كاش / بطاقة / تحويل / آجل;
  - customer by phone or name, or new;
  - note;
  - totals in LYD and USD.
  - **NEW:** a success screen with "receipt" and "new sale".
- **5.7** Clear error messages, with the item name and size.

**You check:** a cash sale, a credit sale, a set, a scarf with a size, and an out-of-stock case.

### Phase 6: receipts

- **6.1** Receipt engine: A4 pages with page breaks, long names wrapped, mixed Arabic and English, logos. **NEW:** built from HTML templates.
- **6.2** The 5 templates:
  - jewelry: Salford Royal, Salford White, SALFORD • Swarovski (SALFORD's own receipt for Swarovski pieces; see the decisions);
  - scarves: SALFORD Libya, SALFORD Scarves.
- **6.3** Receipt studio:
  - number, date, time;
  - template cards;
  - "رسمية بالأسعار / هدية بدون أسعار";
  - customer;
  - item cards (title, brand, quantity, price), add and remove;
  - live preview.
  - **NEW:** reorder items.
- **6.4** Print (AirPrint, correct on iPad), share PDF (WhatsApp etc.). **NEW:** save straight to Files, on the device only.
- **6.5** Receipts tab:
  - history, search by number, customer or item;
  - open, edit, delete;
  - new manual receipt.
  - **NEW:** filter by month or template.

**You check:** printing and sharing from both devices, compared with the current receipts.

### Phase 7: management

- **7.1** Grouped hub: Sales, Customers, Money, Catalogue, App.
- **7.2** Sales history:
  - filters by month and payment method, search;
  - sale details, return button, delete with stock restore.
  - **NEW:** shows a whole checkout as one sale.
- **7.3** Returns: from a sale or without one; list; delete.
- **7.4** Customers: list, search, add, edit, details with purchases and balance, delete rules.
- **7.5** Debts: who owes money and the total; customer statement; record and delete payments; "له رصيد".
- **7.6** Expenses: month picker, warning for an already-closed quarter, list, delete. **NEW:** list grouped by month.
- **7.7** Sets: create and edit with a piece picker (scarf sizes shown), discount, price preview, how many are available.
- **7.8** Quarterly closing: choose a quarter, preview, issue or re-issue, history, delete.
- **7.9** Monthly comparison chart. **NEW:** choose the range of months.
- **7.10** Settings:
  - exchange rate editor;
  - change PIN;
  - version.
  - **NEW:** appearance choice (automatic, light or dark).
- **7.11** Backup (on the device only, no cloud):
  - one backup module handles saving, keep-last-10, restore and checks; "the device" is one destination, so iCloud can be added later without touching anything else;
  - backup files have a version number and a checksum, so today's backups still restore after iCloud is added;
  - export to the device's Files (On My iPhone / On My iPad → SALFORD), never iCloud Drive;
  - import only from files on the device, with checks, confirmation and a safety copy;
  - no iCloud features in the app; app data and backups are excluded from the device's own iCloud backup (installed `.ipa` only, not in Expo Go);
  - **NEW:** automatic backup every time the app goes to the background, keeping the last 10;
  - **NEW:** a reminder banner after 7 days without a copied backup, showing when the last copy was made;
  - **NEW:** copy a backup to the other device by AirDrop, or to a computer by cable (Finder or iTunes).
  - **Risk:** deleting the app deletes its data and backups. Re-installing over it is safe. Keep a copy on the other device or a computer.

### Phase 8: dashboard

**First, the fixes from the review of Phases 0 to 7** (approved by the owner on 2026-11-11). None of them changes how the app works:

- **8.0a Instant updates in the installed app** (brought forward from L6; no developer account needed). **NEW**
  - After one new `.ipa` with updates switched on, changes to the app's code (screens, rules, receipts, fixes) reach the iPhone and iPad just by opening the app; only native changes (a new native library or permission, the icon or name, the backup module, an Expo SDK upgrade) still need a new `.ipa`. I say which kind each change is.
  - Two channels: **preview** for testing (Expo Go, as now) and **production** for the installed app. Nothing is published to production without the owner's OK.
  - Each update is tied to the exact `.ipa` it was made for (fingerprint runtime version), so it never reaches an app that can't run it.
  - The app checks when it opens and the device is online, downloads in the background and never waits; the update runs on the next launch, or straight away from an "تحديث جاهز" prompt with a restart button.
  - If an update fails to start, the app goes back to the previous working version by itself; a bad update can also be rolled back with one command. Data, photos and backups are never touched by an update.
  - Settings shows the version running and its date, and a "تحقق من التحديثات" button.
  - Tested on the devices, including what happens after Sideloadly's weekly re-sign.
- **8.0b Hide the live data from the Files app.** The databases and photos move to the app's private folder; an existing install is moved over with all its data on first launch. Backups and Receipts stay visible in Files. Keeping them out of the device's iCloud backup covers the new folder too.
- **8.0c Long lists load as you scroll:** sales history, receipts and the other long lists. The list of months comes from one quick query, not from loading every sale.
- **8.0d The tab bar stays visible inside Management:** Sales, Customers, Debts and the rest open inside the Management tab, as in Apple's own apps, instead of covering the tabs.
- **8.0e iPad layout by type of screen, using the whole width:**
  - list with its details beside it, as in the iPad Settings app: the Management menu, Sales, Customers, Debts, Returns, Receipts;
  - cards that fill the width: Dashboard and Sale;
  - forms open as windows over the screen (as now).
- **8.0f Tap-through tests written** for selling, receipts, management and backup/restore (today only login, lockout, switching and products have them). They run in the final test run (9.6), or earlier for backups.

**Then the long-life fixes** (from the long-life review, approved by the owner on 2026-11-11), so the app keeps working the same after years of data and future upgrades:

- **8.0g Backups as copies of the database file.** Each backup is made by SQLite itself (fast, small, no memory spike), written under a temporary name and renamed only when complete, so a half-written backup can't exist. Whether anything changed is known from a change counter, without reading the whole database. Every backup is checked (database integrity, system, version) before it is kept or restored. Backups already made in the old format still restore.
- **8.0h Copy off the device written and read one photo at a time,** so memory stays small however many photos there are (today all photos are packed into memory at once, which would close the app with a few hundred photos). Copies made in the old format still restore.
- **8.0i Safe database upgrades,** for every future change to the tables:
  - a copy of the database is saved before any upgrade runs;
  - the links between tables are switched off while an upgrade rebuilds a table and checked afterwards, so a rebuild can never delete sale lines, returns or other linked records;
  - every upgrade also upgrades older backups, with a test that restores a backup from the first version;
  - database upgrades ship only in a new `.ipa`, never as an instant update, and a check blocks publishing such an update (otherwise a rollback or the weekly re-sign could bring back older code that can't open the upgraded database).
- **8.0j Restore writes the safety copy to the device first,** before any data is replaced, so it exists even if the app closes in the middle.
- **8.0k Safety net for unexpected errors:** if a screen hits a bug, it shows "حدث خطأ" with "حاول مجدداً" instead of closing the app, and the error is written to a log on the device (no internet involved). Settings can share the log, so every problem is found and fixed once.
- **8.0l Speed test** (moved from 9.4): 2,000 products and 10,000 sales, and a second run with 30,000 sales (about 5 to 10 years of use). Measured: opening every screen (target under a third of a second), a checkout, the dashboard, the long lists, saving a backup and making a copy with photos. Anything slow is fixed; the numbers go in the pull request.

Then the dashboard:

- **8.1** Header: system name with the switch menu, and the "$ rate" button that opens the rate editor.
- **8.2** Today: sales, profit, number of sales and pieces. **NEW:** cash vs credit.
- **8.3** Month picker and month summary: sales, cost, profit, returns, expenses, net profit, in LYD and USD.
- **8.4** Daily sales chart for the selected month: one bar per day, drawn by the app itself (digits 0-9 and the Arabic font guaranteed, right to left). **NEW:** tap a day to see its total. The owner compared it with Apple's own charts and chose the app's drawing (2026-11-11).
- **8.5** Needs attention: low and out-of-stock items, total owed by customers. **NEW:** "no recent backup" warning.
- **8.6** Breakdowns:
  - by category (by material for scarves);
  - by brand;
  - by size for scarves, with stock per size.
  - **NEW:** by payment method, and top products.
  - Shown as ranked rows with a bar in each row (easier to read than a pie when there are many brands).
- **8.7** Latest sales list.
- **8.8** Stock summary.
- **8.9** iPad: multi-column dashboard. **NEW**
- **8.10** End of phase: self-check, Expo Go preview, pull request. (The simulator screenshot run moved to 10.0.)

### Phase 9: polish

- **9.1** Animations and haptics. **NEW**
- **9.2** Arabic VoiceOver labels, very large text sizes, contrast in both modes. **NEW:** improved over today.
- **9.3** iPad:
  - every orientation;
  - Split View and Stage Manager sizes.
  - **NEW:** keyboard shortcuts with a hardware keyboard: ⌘F focuses the search of the screen in front (products, sale, receipts, sales, customers), ⌘N adds a new one (piece or design, receipt, customer); holding ⌘ lists them. A small native module (`modules/key-commands`), added with the owner's OK; needs a new `.ipa`.
- **9.4** Speed test with 2,000 products and 10,000 sales, repeated on the finished app (first done in Phase 8, step 8.0l). **NEW**
- **9.5** App icon, launch screen, app name. Owner's choice (2026-11-12) of two drawn from the logo's typefaces: **A, "Midnight"**: a white S with gold four-point stars and SALFORD in gold on dark navy, with dark-mode and tinted versions; the launch screen shows the same mark on navy.
- **9.6** ~~Full tap-through test run and final screenshots~~: moved to step 10.0 with the owner's full test list (owner's decision, 2026-11-12).

### Staff phases S1 to S6: employees, permissions and shop controls

**NEW** (owner's request and decisions, 2026-11-12). The shop has employees: each one signs in with their own name and PIN, and the owner alone keeps what belongs to the owner. Built in six phases, each delivered, checked and tested by the owner on the iPhone and iPad before the next one starts. They come before Phase 10, so the switch-over starts with the staff in place; the simulator tests of all of it are at the very end, in step 10.0, on both devices.

**The owner's decisions:**

- Two roles only: **owner** and **employee** (no manager).
- An employee's PIN is **6 digits**; an employee works in **both systems**; an employee sees **only their own sales total**.
- The **discount limits** are amounts in dinars, one **per piece** and one **per sale**, set by the owner in Settings; above them, the owner approves on the spot.
- **Returns:** within **24 hours** of the sale, with conditions checked and a **photo** of the returned piece, both required. A used item (warranty sticker removed, scarf worn, washed or perfumed) can't be returned by an employee. The owner may override the time limit and the conditions, with a reason.
- **Charged to the employee:** if a return turns out to break the conditions, the owner marks it "على حساب الموظف" and it goes on that employee's account; the owner may also waive it.
- **Auto-lock** of an employee after **7 minutes** without touching the screen. **2 minutes** before, a distinctive sound, a vibration and a countdown banner; one touch resets it. Both times are owner settings.
- **Shifts and cash count:** yes. Also every suggestion: automatic alerts, a reason for every exception, an owner emergency code, a stock count, an exchange, readiness for syncing, and a guide to lock the device itself (Guided Access, Screen Time).

**Engineering rules for all six phases** (how shops, banks and point-of-sale systems are built):

- **Least privilege, deny by default:** an account can do only what its permissions say; a new permission belongs to the owner until it is given to employees on purpose. If a permission or a setting can't be read, the action is refused (fail closed).
- **Permissions, not roles, in the code:** every action asks "may this person do `returns.create`?", never "is this an employee?". One file lists every permission (fixed names that TypeScript checks), and one table says which role has which. The app does not build if a permission is missing from the table.
- **Defence in layers:** the check runs inside the business rules themselves (the first line of every action that changes data), and every action knows who does it: the compiler refuses a call without the person. Owner-only screens are guarded as a whole (they can't open, even from a link), and buttons are hidden as well. If one layer is forgotten, the next one still refuses, with an Arabic message, before anything is written.
- **Two people for sensitive actions (maker and checker):** the owner's approval on the spot covers that one action only. The employee stays signed in.
- **Separation of duties:** the person who sells can't change stock, delete a sale or edit the log, so nobody can hide their own mistake.
- **A log that can only grow:** every action and its log line are saved in one transaction (both or neither). Each line carries a fingerprint of the line before it (a hash chain, as in bank ledgers), so any change made to the file outside the app is detected and the owner is told.
- **Policies are data:** the 24 hours, the discount limits, the lock times and the return conditions are owner settings with their change history, so a rule changes without an app update, and every action records the policy it was done under.
- **Nothing is really deleted:** an employee who leaves is suspended, not deleted. Every sale keeps a copy of the seller's name, as it already keeps the piece's name and price.
- **The clock is not trusted blindly:** the app remembers the latest time it has seen. If the device clock goes back (to get around the 24 hours), time-based actions are refused and the owner is alerted.
- **Every record gets a unique id and the device's id,** so the iPhone and iPad can be synced later (Phase 11) without collisions.
- **Tests:**
  - every action × every role, checking that a refused action wrote nothing;
  - a test that fails if a new action that changes data has no permission check;
  - edge tests: 23:59 and 24:01 after a sale, a discount at the limit and one dirham over, a clock going back, a suspended employee, the warning at exactly 5 minutes.
- **Database upgrades follow the existing rules:** a copy first; older rows are attributed to the owner; restoring older backups is tested; a schema change ships in a new `.ipa`.

**iPhone and iPad, as usual:** every new screen follows the iPad rules (lists with details beside them, cards filling the width, forms as windows), upright and sideways, in light and dark mode, in Arabic right to left with digits 0-9, fully offline.

#### Phase S1: accounts, sign-in and auto-lock

- **S1.1** Staff accounts, shared by both systems:
  - a small app-level store in the private folder (id, name, role, active, created at, must change PIN);
  - each PIN in the Keychain, hashed with PBKDF2, one per person.
- **S1.2** The owner account:
  - the current PIN of each system becomes the owner's PIN for that system, so nothing changes for the owner;
  - Face ID stays the owner's only;
  - an **emergency code** shown once at setup, to keep off the device; it lets the owner set a new PIN.
- **S1.3** Sign-in:
  - after choosing the system, the active people appear as name cards (a grid on iPad), then the PIN pad (6 digits for an employee);
  - each person has their own wrong-PIN count and lockout;
  - an employee changes the temporary PIN at their first sign-in.
- **S1.4** Staff management (owner only, Management → الموظفون):
  - add an employee with a temporary PIN;
  - reset a PIN;
  - suspend and reactivate;
  - on iPad, the list with the person's details beside it.
- **S1.5** The session:
  - every action knows who is signed in;
  - a "switch user" button;
  - the open cart is kept per person, and nobody else sees it.
- **S1.6** Auto-lock of an employee after 7 minutes without a touch:
  - 2 minutes before, a distinctive sound (it plays even on silent), a vibration and a countdown banner ("سيُقفل الحساب بعد 2:00، المس للمتابعة");
  - one touch resets it;
  - the owner chooses their own lock (the same, or only on leaving the app);
  - both times are settings.
- **S1.7** Copy the staff list to the other device by AirDrop, without the PINs: each employee sets their PIN there at their first sign-in.
- **S1.8** Checks and tests, a new `.ipa` (new tables), owner test on both devices.

**You check:** add two employees; sign in as each on the iPhone and the iPad; a wrong PIN locks only that person; the warning sound at 5 minutes; the lock at 7; your own sign-in unchanged.

#### Phase S2: permissions and what an employee sees

- **S2.1** The permission list and role table; the check inside every business rule that changes data; owner-only screens guarded as a whole.
- **S2.2** An employee's app:
  - selling, receipts, customers and debt payments;
  - no cost, profit, margin, month summary, reports or comparison;
  - products shown with their price and stock only;
  - Management shows only what they may open.
- **S2.3** An employee's home screen: the shortcuts, and their own sales today and this month only.
- **S2.4** The full test matrix (every action × both roles) and the test that catches an action without a check.
- **S2.5** Checks; an instant update if no table changes, otherwise a new `.ipa`; owner test.

**Built in S2 (brought forward from S3.1):** schema 2 records who made each sale and each receipt (with a copy of the name), because S2.3 needs "own sales only". Older records belong to the owner. Backups from schema 1, of both kinds, still restore. This is a table change, so S2 ships in a new `.ipa`. S3.1 adds the same to returns, payments, stock changes and expenses.

**How S2 works:**

- the permissions are in `mobile/src/staff/permissions.ts`;
- every action that changes data starts with `allow(ctx, '…')`;
- sales and receipts queries show an employee only their own (`visibleTo`);
- reports refuse to be read without `reports.view`;
- owner screens are wrapped in `<Allowed>`;
- `src/staff/permissions.test.ts` runs every action × owner, employee and nobody, and fails when an action has no check.

**You check:** as an employee, nothing about cost or profit appears anywhere, on both devices, and owner screens can't be opened; as the owner, everything is as before.

#### Phase S3: who did what, the activity log and the clock

- **S3.1** Every sale, return, payment, stock change, receipt and expense records who did it (with a copy of the name). Database upgrade with a copy first; older records are attributed to the owner.
- **S3.2** The activity log:
  - every action, every sign-in and every wrong PIN;
  - append-only with the hash chain;
  - checked when the system opens, and the owner is alerted if it was changed.
- **S3.3** Owner screens:
  - the log filtered by person and day (on iPad, the line's details beside it);
  - sales per employee in "ملخص الشهر".
- **S3.4** The clock guard: the latest time seen is kept; a clock going back refuses time-based actions and alerts the owner.
- **S3.5** A unique id and the device id on every new record, for syncing later.
- **S3.6** Checks and tests (including restoring older backups), a new `.ipa`, owner test.

**How S3 works:**

- schema 3 adds who did it (`by`, `by_name`) to returns, payments, stock changes and expenses, the `activity` table, and a unique id (`uid`) and the device id (`device`) on every main table; database triggers fill both on every new record, and older records get a unique id in the upgrade;
- every action calls `logAction` in its own transaction, after its changes (both are saved or neither); `src/staff/permissions.test.ts` fails when a checked action writes no line;
- each line holds the SHA-256 of the line before it plus its own content; `verifyLog` walks the chain a page at a time;
- the newest line is also kept in the Keychain, so lines removed from the end are found; when the system opens, the log is checked after the first screen, a break is written to the log once, and the owner sees a banner until they mark it seen;
- sign-ins, wrong PINs and the emergency code happen before the database opens: their lines wait and are written as soon as it does; staff changes go to the open system's log;
- the clock guard (`src/staff/clock.ts`) keeps the latest time seen in the Keychain; a clock more than 10 minutes behind refuses every change (reading still works), writes a log line and shows the owner a banner with "قبول وقت الجهاز";
- restoring a backup stamps this device's id again and starts the log check from the restored log;
- the owner screens: Management → سجل النشاط (by person and by day, a line's details on tap), and "البائع" in the month summary on the home screen (shown once an employee has sold).

**You check:** sell as an employee, then see the sale under their name in the log and in sales per employee; set the device clock back and see it refused and reported.

#### Phase S4: discounts, approvals, returns and the employee's account

- **S4.1** Discount limits in dinars, per piece and per sale, set in Settings. Above them, **the owner's approval on the spot** (Face ID or PIN) for that sale only. A reason is required, chosen from a list ("زبون دائم", "عرض"…) or typed.
- **S4.2** Returns, new rules:
  - only from the sale or its receipt number, and only pieces sold in it;
  - within 24 hours (a setting);
  - a condition checklist per system, editable by the owner (jewelry: warranty sticker intact, piece unworn; scarves: unworn, unwashed, no perfume, in its packaging);
  - a **photo of the returned piece is required**;
  - the refund is what the customer paid, and an employee can't change it;
  - a return of a credit sale lowers the customer's debt.
- **S4.3** Any condition answered "no", or past 24 hours, refuses the return for an employee, with no way around it. The owner may override, with a reason, logged.
- **S4.4** Exchange: a returned piece and a new one in one step, the difference paid or refunded, under the same return rules.
- **S4.5** The employee's account:
  - the owner can mark a return "على حساب الموظف" (or waive it);
  - each employee has a statement of amounts charged and repaid;
  - the owner records repayments.
- **S4.6** Checks and tests (the edges at the limit, 24 hours, overrides), owner test.

**How S4 works:**

- schema 4: a sale keeps its discount (off the list prices, sets excluded), the reason and whether the owner approved it; a return keeps its photo, the conditions as answered, the owner's reason when allowed past the rules, and the sale it was exchanged for; `staff_ledger` holds the employees' accounts;
- the rules are per system, in its settings (`src/domain/policies.ts`), set in Management → قواعد البيع والمرتجعات; until set: no discount without approval, 24 hours, the default conditions;
- the owner's approval on the spot (`src/staff/approvals.ts`): Face ID where it is set up, or the owner PIN, gives a one-time token for that one sale or return, valid two minutes; the business rule uses it up (`ownerSays`);
- returns: from the sale (its number or receipt number, in Management → مرتجع أو استبدال, or from the sale's details); a photo always; past the window or with a condition "no", only the owner allows it, with a reason; the refund is what the customer paid, and only the owner may give back less;
- an exchange is the return and the sale of what is in the cart, in one transaction;
- the returns list puts a refund "على حساب الموظف" or waives it; each employee's account (Management → الموظفون → the person → حساب الموظف) shows charges, waivers and repayments; an employee sees what they owe on their home screen.

**You check:**

- a discount within and over each limit, with your approval;
- a return at 1 hour, refused at 25 hours, refused with a condition "no", then overridden by you;
- an exchange;
- a return charged to an employee, then waived.

#### Phase S5: shifts and the cash count

- **S5.1** Opening a shift: the employee enters the cash in the drawer; selling needs an open shift.
- **S5.2** Cash in and out during the shift (paying a supplier, a change top-up), with a reason.
- **S5.3** Closing:
  - the employee counts the cash;
  - the app shows what should be there (opening + cash sales − cash refunds ± cash moves) and the shortage or extra in that person's name;
  - the owner can charge a shortage to the employee's account.
- **S5.4** The shift report: sales by payment method, returns, discounts, approvals, the count. Shown to the owner, and printable as a PDF.
- **S5.5** Checks and tests, owner test on both devices.

**You check:** a full shift as an employee with a cash sale, a card sale and a return; a count with a shortage of 5 د.ل; the report and the shortage on the employee's account.

**How S5 works:**

- schema 5: `shifts` (who, opened, the opening cash, closed, counted, expected, who closed it) and `cash_moves` (in or out, the amount, the reason); sales, returns, debt payments and the employees' accounts keep the shift they were made in (`shift_id`); one open shift per person;
- an employee sells, takes a return or a debt payment only in an open shift (`shiftFor` in `src/domain/shifts.ts`, refused with "افتح الوردية أولاً"); the owner may work without one, and then those sales are in no shift;
- Management → الوردية: open with the cash in the drawer, cash in or out with a reason, close with a blind count: the expected cash and the shortage or extra show only after closing; the home screen says "افتح الوردية للبيع" when no shift is open;
- expected = opening + cash sales + cash debt payments + cash in − cash out − refunds (a refund is paid from the drawer, except the return of a sale on credit, which lowers the debt);
- Management → الورديات وعدّ النقد (the owner): every shift with its difference, and its report: sales by payment method, returns, discounts, approvals, cash moves and the count; print or share as a PDF; a shortage goes on the employee's account in one tap; a shift an employee left open can be closed by the owner with the count;
- a person can read the report of their own shift.

#### Phase S6: alerts, stock count and device protection

- **S6.1** Automatic alerts for the owner in "يحتاج انتباهك":
  - many discounts or approvals by one person in a day;
  - a return minutes after its sale;
  - repeated wrong PINs;
  - a cash shortage;
  - the clock going back;
  - a log that was changed.
  - The thresholds are settings.
- **S6.2** Stock count:
  - an employee counts the pieces without seeing the expected numbers (a blind count);
  - the owner sees the differences and applies them as stock changes, with the reason "جرد".
- **S6.3** A guide in Arabic to protect the devices with iOS itself:
  - Guided Access keeps an employee inside the app;
  - Screen Time with the owner's code stops the app from being deleted (deleting it deletes the data) and locks "Set Automatically" for the date and time.
- **S6.4** Self-check of the six phases against these decisions; the Maestro flows for every staff feature written, ready for 10.0; docs; owner test.

**You check:** each alert by causing it; a stock count with one piece missing; the devices set up with the guide.

**How S6 works:**

- the owner's alerts (`src/domain/alerts.ts`) are read from what the app already records, over the last days set in the rules: one employee's discounted sales or approvals in a day, a return taken minutes after its sale, wrong PINs in a day, a shift closed short, the clock going back, a changed log; the owner's own discounts and returns raise none; each shows in "يحتاج انتباهك" with "فتح" (the shift report, the return or the log) and "اطلعت", which hides it and is logged;
- the limits are in Management → قواعد البيع والمرتجعات → التنبيهات (0 turns an alert off): 3 discounts, 3 approvals, 30 minutes, 3 wrong PINs, any shortage, over 7 days;
- schema 6: `stock_counts` and `stock_count_lines`; Management → جرد المخزون: anyone who sells starts a count, taps each piece and types how many are there; the stock is never shown; the stock at the moment a piece is counted is kept with it, hidden, so a sale later in the count is not a difference; "إنهاء الجرد" sends it to the owner;
- the owner opens the count (the same screen lists past counts): expected, counted and the difference per piece, missing and extra, at cost, and the pieces nobody counted (left as they are); "تطبيق" changes the stock with the reason "جرد رقم N" (never below 0); or cancel;
- Management → حماية الأجهزة (the owner): Guided Access, Screen Time against deleting the app, the date and time set automatically, Face ID with the owner's face only (it approves discounts and returns), and the employees' PINs.

**S6.4, the six phases against the decisions:** owner and employee roles only; a 6-digit employee PIN; employees see only their own sales; discount limits in dinars per piece and per sale with the owner's approval on the spot; returns within 24 hours with the conditions and a photo; "على حساب الموظف"; auto-lock after 7 minutes; shifts and the cash count; the alerts, the stock count and the guide. All are in place and tested; the Maestro flows (`e2e/staff*.yaml`) cover each staff feature and wait for 10.0.

### Audit fixes (after S6)

The full audit after S6 (a read-only check of the code, flows, tests and speed on a five-year shop) found 4 medium and 9 low issues. The owner approved fixing them in three batches:

- **Batch 1, money and speed:**
  - F-1: a kept cart can't sell at a changed price. Checkout compares each piece with its price now, and each set with the set now, and offers "تحديث الأسعار". A price agreed with the customer stays.
  - F-2: a sale with returns can't be deleted until its returns are undone, so no refund paid out disappears from the reports. A sale or a return in a closed quarter or a closed shift can't be deleted. Deleting a sale asks whether to delete its receipt too.
  - F-3: one save refreshes each open screen once, and a screen out of view reads again only when it comes back.
  - F-6: each open checks only the log lines added since the last check, and the whole chain once a week. A break keeps the next checks walking the whole chain.
  - F-7: the open shift is checked before the owner's approval is used up.
  - F-8: sales from before S3 count as the owner's in sales by seller.
- **Batch 2, safety and tools:** F-9 the staff list survives a crash while saving (the complete temporary file is used); F-10 a failed undo never hides the real error; F-12 the update tool pinned to a tested version (`EAS_CLI` in `scripts/publish-update.mjs`, raised on purpose) and time limits on the CI jobs (20 and 60 minutes); F-13 tests for the staff actions (add, PIN, rename, suspend, lock settings, emergency code, sending and receiving the list). F-11 (wrong PINs at the approval prompt count toward the owner's lockout) stays as it is, so guessing there is no easier than at sign-in.
- **Batch 3, database 7 (a new `.ipa`):**
  - F-5: indexes on the times of sales, returns and shifts (`sales_created`, `returns_created`, `shifts_closed`), for the alerts.
  - F-4: the shop's credit to a customer ("له رصيد") is paid back from the customer's page ("رد الرصيد للزبون", the owner only, `payouts.create`), in cash (it comes out of the shift's expected cash) or by card or transfer. The new `payouts` table is in backups; a payout is in the customer's statement and can be removed there if recorded by mistake. To use the credit on a new piece instead, sell it on credit (آجل) to that customer: it comes off what the shop owes.

### Review fixes and the end-of-day summary (R4, after the audit fixes)

The owner asked for an overall review after the audit fixes and approved six more fixes plus the end-of-day summary:

1. **Backup reminder with proof.** iOS reports the share sheet closing the same way whether the copy was sent or cancelled. The owner is now asked after sharing whether the copy reached the other device, Files on iCloud or a computer; only "نعم" resets the reminder (logged as `backup.copied`). The home screen shows it first and in red after 7 days, with the days counted.
2. **Use a customer's credit at checkout.** When the customer at checkout has "له رصيد", checkout shows it with "استخدام رصيده لهذا البيع", which switches the sale to credit and says what credit or debt is left.
3. **Database 8, returns keep their sale.** The `returns` table is rebuilt with its sale link `ON DELETE RESTRICT`, so the database refuses deleting a sale that has returns (the app already did). The id counter keeps the highest id ever given.
4. **Database 8, customers found by name with an index.** `customers.name_key` (the name as compared: digits 0-9, lower case, single spaces) with an index; filled on upgrade and after restoring an older backup. A migration can now run a step in code after its SQL (`after`).
5. **A kept cart from before the update** can't tell an agreed price from an old one: checkout asks, with "إبقاء السعر المتفق عليه" next to "تحديث الأسعار". Kept, it is a discount from today's price, checked like any other.
6. **The simulator flows run now** instead of waiting for 10.0 (owner's decision, 2026-11-13). Flows were added for the screens none covered (money, sets and an exchange, archived pieces, credit at checkout, the day summary). The first run (55) failed 19 of 26 flows on iPad and 17 on iPhone; a failure on one device is checked on the other and both are fixed together before the next run:
   - app: the PIN keypad could drop a digit when two keys came before the screen redrew; choosing a photo from the library no longer asks for access to the whole library (Apple's picker needs none; the prompt blocked later flows);
   - flows: Management rows are opened by one shared step that scrolls inside the menu column on iPad; the staff flows (S1 to S6), never run before, each stand alone instead of relying on the one before; the picker's first photo is tapped where it shows on iPad;
   - flows, from the iPhone side: the Management tab keeps its last section, so a second tap returns to the menu, and a row is brought to the middle so the floating tab bar doesn't take the tap; buttons below the fold (the return's photo and save) are scrolled to first; a row you can tap reads as one combined label and hides its second line, so checks match the whole label or the row's id (expenses, scarf designs, backups, the activity log); the employee's "no cost, no profit" checks match anywhere in a label.
   - then, at the owner's request, every flow was gone through step by step against the screens on both layouts, so the next run doesn't stop on the next step instead (owner's decision, 2026-11-13): a scroll stops with its target above 70% of the screen height, never under iPhone's tab bar; checkout is scrolled to its confirm button; the number pad is closed before the next tap; on iPad a Management row is tapped only once it is wholly on the screen, and the sale screen's "إضافة طقم" is found in the header's "More" menu when iPad folds it there; the photo picker is tapped at up to three spots, with a picture of it kept;
   - app, for the same pass: the header's icon buttons (إضافة طقم, إضافة قطعة, زبون جديد, طقم جديد, إيصال جديد, مرتجع بدون فاتورة) carry their name, so iPad's "More" menu lists them by name; a customer's purchases have an id for the flows.
   - run 57 (after that pass): iPad 19 of 25 flows passed, iPhone 12. Each failure's cause was checked against the run's screenshots, screen details and logs before fixing, on both layouts: scrolls to the last row of a list ran out of Maestro's 20-second default while it tried to bring the row higher (60 seconds now); the dashboard's last card is reached by swiping at the page's edge, since a drag that starts on the native segmented control doesn't scroll; "Chain Gold", added from the dashboard, is checked in the Products tab; Apple's photo picker was tapped while still loading (iPad) or closed without handing the photo over (iPhone, twice in three), so the flow waits for its photos, taps one by name, and picks again if no photo comes;
   - app, from run 57: the return search closes the keyboard (left open, iOS brought it back over the tab bar after the return form) and reads the sale again after a return ("أُرجع" showed 0); the photo buttons are never locked while a pick waits ("جارٍ تجهيز الصورة…" shows), and a new pick replaces one that never ended.
   - run 58: iPad 20 of 25 flows passed, iPhone 20. Every failure on both was the return photo: the simulator's log shows the picker handing the photo to the app each time, and then the app's resizing never ended. The app now keeps the photo as picked if resizing takes over 15 seconds (larger on disk, shown the same), and writes a slow step to the device log.
7. **End-of-day summary** (Management → المال → ملخص اليوم, and today's card on the home screen; owner only): any day's sales by payment method and by person, discounts and approvals, the cash (sales, debt payments, refunds, credit paid back, in and out, the day's net, shortages and extras), returns, expenses, and each shift with its count. Printed on A4 or shared as a PDF.

Fixes 3 and 4 change the database, so they need a new `.ipa` (database 8, which includes database 7).

### Features F1 to F3 (after R4: features 10, 16, 26, 30 and 34)

The owner chose five features from the list of additions and approved their plan (2026-11-14). Each phase is its own pull request, stacked on the one before and merged once its checks pass and the one before is merged. The simulator flows are written in each phase and run once at the end, on both devices, for all three; the owner installs one `.ipa` after that run passes.

**F1, instant update, no database change.**

1. **Quick discount (feature 10).** Buttons at checkout, "خصم 3% • 10 د.ل", one per percentage the owner sets in Management → قواعد البيع والمرتجعات (starting at 3; up to four, whole numbers from 1 to 50; empty hides them). The percentage is of the pieces' list prices, rounded down to a whole dinar, and taken off in whole dinars per piece so each piece and the receipt keep a round price (when the dinars can't be split evenly over the pieces of one line, the sale gets slightly less, never more). Sets keep their own price. Tapping the chosen button again puts the list prices back. It is a discount like a typed one: the employee limits, the owner's approval with a reason, and the log all apply.
2. **Customers' phones hidden from employees (feature 26).** A new permission "رؤية أرقام الزبائن": the owner's; an employee sees `091•••5678` in the customer list, the debts list, the customer page (no call button), the customer form (the number stays as it is) and the checkout suggestions, and a name holding a number ("زبون 0912345678") is masked the same way. The owner can give it to one trusted employee from الموظفون (tap the person; logged). For an employee, searching the customer list or the checkout suggestions by phone needs the whole number, so part of one lists nobody. Typing the full number at checkout still finds the customer; picking a suggestion doesn't fill in the phone, and the sale still goes to that customer. Printed receipts keep the phone in full.

**F2, database 9 (a new `.ipa`).** Products get `specs` ("المواصفات والخامة", optional free text up to 300 characters, searchable, shown on the product page, the iPad card and under the item on the receipt, with an on/off in the receipt studio). Customers get `gender` (أنثى / ذكر) and `image_file` (an optional real photo), with elegant portraits drawn in the system's colours when there is no photo: a woman (without hijab), a man and a neutral one, in the customer list, the customer page and the checkout customer card. A new `loyalty_moves` table is the points ledger for F3 (earn, redeem, reverse, adjust). Upgrade tests from 8 to 9. Built as planned, plus: the specs are kept on each receipt line (so a printed receipt never changes when the product is edited), the receipt studio has the on/off ("المواصفات والخامة تحت القطع") and a specs field per line, and a customer's photo is part of backups and is removed from the device once nothing uses it. A backup made before database 9 restores with the new fields empty.

**F3, instant update after F2: loyalty points, built switched off.** The owner sets the rules later in Settings → "نقاط الولاء": on/off, dinars per point, a point's value, the minimum to redeem and the largest share of a sale paid in points. Points paid are their own line, "مدفوع بالنقاط", not a discount. On a credit sale, points are earned only once the debt is paid. A return takes back its share of the points. Shown on the customer page, the receipt and the day summary; the owner can adjust a balance, and the change is logged.

As built: Settings → المال → نقاط الولاء (owner). The starting rules, used once they are turned on: a point for each 10 د.ل paid, a point pays 0.1 د.ل, from 100 points, up to 50% of a sale. Points pay part of a cash or card sale only, for a registered customer; the drawer, the shift count and the day summary count only the money ("مدفوع بالنقاط" is its own line on checkout, the sale, the receipt and the day). New points are earned on what was paid in money; on a credit sale, each debt payment earns its points (deleting the payment takes them back). A return takes back its share of the points earned and gives back its share of the points that paid, and the money refunded is the rest; points already spent are never taken below zero. A deleted sale, return or payment takes its points with it. A customer with points can't be deleted; with none, their history goes with them. Database 9 carries the columns this needs (`sales.points_paid`, `receipts.points_paid`, and each move's payment and value), so F3 itself is an instant update.

### Customers G1 to G3: customer details, the customer card, rewards and VIP (after F1 to F3)

The owner chose these on 2026-11-14 and, after the plan was checked against the code, approved every recommendation (answers recorded below). Each phase is its own pull request, built the same way as F1 to F3, with Jest tests and `npm run check` (and the speed test). There is no simulator run for these phases (owner's decision, 2026-11-14); the existing simulator flows are kept, and the one that uses the points button is updated to the new points field. Nothing is built until the owner says go. G1 and G2 change the database (database 10), so they ship together in one new `.ipa`. G3 is an instant update, sent only with the owner's OK.

**Owner's answers (2026-11-14):**

- **Visit reward:**
  - a sale counts as a purchase only from **500 د.ل**; several sales by the same customer on the same day are added together and count as one purchase (300 + 300 on one day is one purchase of 600);
  - after 3 counted purchases, the **4th gets 10% off, at most 250 د.ل**;
  - the 4th purchase itself must be **250 د.ل or more** to use the reward; a smaller sale leaves it waiting;
  - an unused reward **waits for the next purchase** and never expires;
  - the reward purchase doesn't count towards the next reward: counting starts again from the purchase after it;
  - purchases made before the owner turns rewards on don't count: counting starts the day rewards are turned on.
- **The reward with other discounts:** the 10% and the quick discount buttons ("خصم 3%") can't be used together; a price agreed with the customer stays, and the 10% comes off what is left. The 10% covers the whole sale, sets included, still at most 250 د.ل.
- **The reward with points:** the reward comes off first; then points can pay **up to 50%** of what is left.
- **Credit sales:** debts are kept per customer, not per sale, so a credit sale counts towards the reward and VIP when it is made, and a credit sale can use the reward.
- **A full return of the reward purchase** gives the reward back, waiting for the next purchase.
- **VIP:** more than **5,000 د.ل spent in the last 12 months** (sales less refunds), worked out automatically from the history; the owner can also mark a customer VIP, or never VIP, by hand. VIP customers **earn double points**.
- **Points at checkout:** up to 50% of the invoice; the employee types how much the customer wants to use (for example 20%), or taps a quick button.
- **Birthday:** day and month only, no year.
- **Extra details, all optional:** area (the existing "المنطقة"); how they heard about us; ring size and metal (jewelry) or favourite colours (scarves); notes (the existing "ملاحظات"); accepts offer messages.
- **How they heard:** buttons only, never typed: Facebook, Instagram, TikTok, صديق / زبون آخر, أخرى.
- **Employees see a spending range** ("أكثر من 2000 د.ل"), never the exact total; the owner sets the ranges (to start: under 500, 500+, 1000+, 2000+, 5000+, 10000+). On the customer page an employee sees each purchase's date and pieces, without amounts, so the total can't be added up. Only the owner sees the exact total; the owner can give it to a trusted employee, like the phones (F1).
- **WhatsApp buttons** are the owner's (and an employee given the phones), since phones are hidden from employees.
- **One settings screen,** Settings → المال → **"الولاء والمكافآت"** (owner), replacing "نقاط الولاء": points, the visit reward, VIP and the spending ranges, in sections.
- All the further suggestions are approved (G3 and "Rules that keep rewards fair").

**G1, database 10 (a new `.ipa`, together with G2): customer details and the customer card.**

1. **New customer at checkout.** The phone stays the main field. If it matches a customer, their card shows. If not:
   - name and gender (أنثى / ذكر / غير محدد, one tap, on the checkout itself; it sets the portrait);
   - the existing area field;
   - a button "تفاصيل إضافية (اختياري)" opening a half-sheet with: birthday (day and month), how they heard (the five buttons), ring size and metal (jewelry) or favourite colours (scarves), notes, accepts offer messages.

   A sale with only a phone still works. Details typed at checkout only fill a customer's empty fields; they never change what is already saved (that is done on the customer page). Notes typed at checkout replace the automatic "تمت الإضافة تلقائياً من نافذة البيع". The same fields are on the customer form, in sections (basic, details, preferences).

2. **The customer card at checkout,** compact, with "المزيد" for the rest:
   - portrait, name and phone (masked for employees, as in F1);
   - badge: جديد / عائد / VIP;
   - visits and the last visit ("منذ 12 يوماً");
   - spending: the exact total for the owner, the range for employees;
   - the reward progress ("●●●○");
   - points: the balance and what it is worth in dinars;
   - debt or credit warning ("عليه دين 120 د.ل" / "له رصيد 50 د.ل");
   - birthday this week (never the year);
   - ring size or preferences and notes;
   - the last 3 purchases;
   - a one-tap gender choice when the customer has none yet.

   On iPad the card is in two columns: the customer on one side, points and reward on the other. The card is worked out once per customer, not on every key press, and is timed in the speed test on the five-year test shop.

3. **The customer page** shows the same, plus the full history (amounts for the owner only). The owner sees the exact total and can set VIP by hand (automatic / always VIP / never VIP; logged).
4. **The customer list** shows the VIP badge, and for employees the spending range, on one line.
5. **New permissions:** set VIP by hand (owner), see the exact total spent (owner; grantable to an employee, like the phones), merge duplicate customers (owner, used in G3). Seeing permissions go after `costs.view` in the list, since the ones before it are the writes. The permission tests are updated.
6. **Database 10:**
   - customers get: birthday (month and day), how they heard, ring size, metal, favourite colours, accepts offers, and the owner's VIP choice;
   - sales get the reward taken off (`reward_off`) and whether the sale is an exchange's;
   - receipts get the reward line and the text printed under the total at the time of the sale (the points balance and "one purchase left"), so a receipt printed again later never changes;
   - a new table of wanted pieces for G3 (customer, what they want, the date, done or not), included in backups, so G3 needs no database change;
   - upgrade tests from 9 to 10; a backup made before database 10 restores with the new fields empty.

**G1 as built (2026-11-14):** everything above, with these notes:

- the extra details open in place on the checkout ("تفاصيل إضافية (اختياري)") instead of a half-sheet, so the keyboard and the scroll stay as they are on the rest of the checkout;
- whether a sale is an exchange's is read from the return that points to it (`returns.exchange_sale_id`, from S4), so no new column was needed on sales;
- the card's reward dots and the points line come with G2, which owns the reward and the new points field; the debt warning ("عليه دين") and the existing "له رصيد" are on the card now;
- the card's numbers are worked out once per customer and timed in the speed test (customer card, and the customer list with VIP and spending);
- new simulator flow `e2e/customer-card.yaml`, run only in the final simulator run.

**G2, ships with G1: visit reward, VIP and choosing the points.**

1. **"الولاء والمكافآت"** (owner), the visit reward off until turned on. To start: purchases from 500 د.ل, every 3 purchases, then 10% off at most 250 د.ل on a purchase of 250 د.ل or more; VIP from 5,000 د.ل in 12 months with double points; the spending ranges employees see. Every change is logged.
2. **The purchase count is worked out from the sales and returns,** from the day rewards were turned on and after the last reward used; it is not kept as a number. So a return, a deleted sale or an exchange corrects it by itself.
3. **At checkout,** on the reward purchase (250 د.ل or more), the progress dots show on the customer card and the button "تطبيق مكافأة 10%" shows in the totals, next to the quick discount buttons (which it turns off).
   - The 10% is taken off the pieces' prices in whole dinars, the way the quick discount is, and marked as the reward. So returns, profit, the shift's cash count and the day summary stay right without anything else.
   - The owner set it up in advance, so it needs no approval and isn't counted in the employee's discount limit (a typed discount on top still is); it is logged.
   - On the receipt it is its own line: "مكافأة الزيارة الرابعة".
   - If the seller doesn't apply it, checkout asks "لم يستخدم الزبون المكافأة؟" and keeps it for the next purchase.
4. **Choosing the points:** the "الدفع بالنقاط" button becomes a field in the totals showing the most that can be used ("حتى 120 د.ل (50%)"), with quick buttons (20%, 30%, the most) or a typed amount. More than 50% of what is left after the reward, or more than the balance, is refused with a clear message.
5. **VIP double points:** a VIP earns twice the points on what they pay in money, on cash and card sales and on debt payments. Points earned before becoming VIP aren't changed; a return already takes back its share of what was earned.
6. **On the receipt:** "بقيت لك عملية شراء واحدة للحصول على خصم 10%" and "رصيد نقاطك: 1,240 نقطة", saved with the receipt.
7. **The end-of-day summary and the activity log** show the rewards given and what they cost, apart from the other discounts.

**Rules that keep rewards fair (G2):**

- several sales by the same customer on the same day are added together and count as one purchase;
- a sale fully returned is taken off the count and the spending; a return on the reward purchase refunds the price paid after the 10%, and a full return gives the reward back;
- a deleted sale takes its count with it; if it used the reward, the reward goes back to waiting;
- an exchange is not a new purchase and can't use the reward;
- a purchase counts only for a registered customer with a phone.

**G2 as built (2026-11-14):** everything above, with these notes:

- the reward is applied by checkout itself (`reward: true`): it checks the reward is ready, the sale is 250 د.ل or more and no quick discount is chosen, then takes the 10% off the prices it saves; the employee's discount limit is checked on the prices before it;
- "ready" also needs the purchase that completed the count to be on an earlier day, since a day's sales are one purchase;
- the points field takes a number of points, with 20%, 30% and "الأقصى" (the most allowed, half of what is left after the reward);
- the receipt prints "Visit reward / مكافأة الزيارة" and a footer kept from the sale (points left, purchases to the next reward); the day summary shows the rewards used;
- `e2e/loyalty-points.yaml` now taps "الأقصى" and photographs the reward section; a 4-visit reward can't be shown in one simulator day, so it is covered by the Jest tests.

**G3, instant update after G1 and G2 (no database change).**

1. **Birthdays:** an optional birthday gift or discount in the birthday week (set in "الولاء والمكافآت"); a list on the home screen, "أعياد ميلاد هذا الأسبوع"; a WhatsApp button for customers who accept offers.
2. **"Haven't come back":** customers with no purchase in 90 days, each with a WhatsApp button (only those who accept offers).
3. **WhatsApp:** a `wa.me` link with the number in international form and a ready message, so it needs no native change; the app itself stays offline. The buttons are the owner's (and an employee given the phones).
4. **Wanted pieces (jewelry):** note a piece a customer asked for ("تريد سوار ذهب عيار 21"); when a matching product is added, the app reminds the owner who wanted it.
5. **Owner reports:** where customers come from (Facebook, Instagram, TikTok, friend, other) with what each brought in; the top customers this month and this year; the share of returning customers; rewards and points given and what they cost.
6. **Duplicate customers:** a warning when the same name appears with two phones, with a merge (owner; logged) that moves the purchases, payments, credit paid back, points, receipts, wanted pieces and notes to the customer kept.

**G3 as built (2026-11-14):** everything above, with these notes:

- the birthday gift is a short text the owner sets in "الولاء والمكافآت" ("هدية مجانية", "خصم 5%"); it shows on the customer card in the birthday week and in the birthday message, and the seller gives it (a gift, or the usual discount);
- birthdays, "لم يعودوا" (90 days), the duplicates and the owner's report are one screen, Customers → "متابعة الزبائن"; the home screen's "يحتاج انتباهك" lists this week's birthdays and opens it;
- tapping a customer there offers a ready WhatsApp message (`wa.me`) when they accept offers and the person may see phones, or opens their page;
- wanted pieces are on the customer page (both shops); a new piece whose name, brand, category or colour shares a word with an open request shows who asked for it;
- the merge moves sales, debt payments, credit paid back, points and wanted pieces, fills the empty details, joins the notes, and is logged;
- new simulator flow `e2e/customer-care.yaml`, run only in the final simulator run.

### Customers H1 to H3: birthday discount, shop contact, setup markers, rewards card (after G1 to G3)

**Owner's answers (2026-11-14):**

- **Birthday discount:** 10%, with a cap the owner sets (off until the cap is set); from 3 days before to 3 days after the birthday; once a year; for a customer with a phone number; a birthday saved less than 30 days before it needs the owner's approval.
- **Rewards and other discounts:** one reward a purchase (the visit reward or the birthday discount), and never with any other discount, an agreed price included. This replaces the G1 rule that kept an agreed price and took the 10% off what was left. Set prices are not a discount.
- **Rewards card for customers:** the ivory design only, made from the rules that are on; the shop's WhatsApp as a QR code and a number; Instagram, Facebook and TikTok if filled in; a print-shop PDF with 3 mm bleed and crop marks.
- **Setup markers:** the owner sees what still needs setting up, as a badge and a notice.
- Database 11, so it ships in a new `.ipa` built when the pull request is merged.

**H1 to H3 as built (2026-11-14):** everything above, with these notes:

- database 11 adds `sales.birthday_off`, `receipts.birthday_off` and `customers.birthday_set_at` (a birthday saved before database 11 is trusted);
- "once a year" is "not again within 330 days", so a use late in last year's window never blocks this year's; a full return gives it back;
- the discount comes off the prices, like the visit reward, so returns refund the right amount; it is on the receipt ("Birthday gift / هدية عيد الميلاد"), the sale details, the day summary, the owner's report and the log;
- an employee's sale that needs the owner's approval asks for it on the spot; it is counted with the owner's other approvals (day summary, shift, alerts); the owner's own sales need none, and the owner is not shown "يحتاج موافقة المالك";
- at checkout, a reward turns off when a price is lowered; confirming with an unused reward asks once and offers each one ready;
- the G3 birthday gift text is replaced by the discount; if one was set, the owner is told about it (setup list and the birthday section) until the discount is on;
- the shop's contact details (WhatsApp, Instagram, Facebook, TikTok) are set in "الولاء والمكافآت";
- setup markers, for the owner only: a badge on the Management tab, a notice in Management and on the dashboard, "يحتاج إعداد" on the settings row, and the list at the top of "الولاء والمكافآت", whose items can be put aside and shown again; "راجع بطاقة المكافآت" appears once the required items are done or put aside;
- the card page (Settings → الولاء والمكافآت → بطاقة المكافآت): preview, the print-shop PDF (127 × 170 mm: A6 with 3 mm bleed and the crop-mark margin; front, then back), a test print on A6 and save to Files; the review reminder clears when the card is printed, saved, or sent and confirmed (iOS can't tell a sent file from a closed share sheet);
- new simulator flows `e2e/birthday-discount.yaml` and `e2e/reward-card.yaml`, run only in the final simulator run; `e2e/loyalty-points.yaml` scrolls past the setup list.

### Customers I1 to I4: deposit orders, the membership card, the shift bar, marketing (after H1 to H3)

The owner chose these on 2026-11-15, from the plan page and the seven card designs. Nothing is built until the owner says go. Database 12, so one new `.ipa`; the work starts once PR #34 (database 11) is merged. Each part is its own pull request, with Jest tests, `npm run check` and the speed test; simulator flows are written but run only when the owner asks.

**Owner's answers (2026-11-15):**

- **Deposits (عربون):** for a piece ordered for a customer (Swarovski, Tiffany, Pandora…) and for holding a piece in stock (حجز), in both shops:
  - at least **50%** of the agreed price; less only with the owner's approval;
  - the price is **fixed** once the deposit is taken;
  - stages: بانتظار الشراء → **تم الشراء من المورد** → وصلت → سُلّمت, or ملغاة;
  - "تم الشراء" is the owner's: he enters the cost and types the expected arrival date; only the owner types or changes the date, staff see it (and the customer is offered a WhatsApp message with the date);
  - cancelled **before** "تم الشراء": the customer chooses her balance (له رصيد) or a refund the way she paid (cash, card or transfer); staff need the owner's approval;
  - cancelled **after** "تم الشراء": not refunded, the deposit stays with the shop (owner only); the owner may move it to her balance as an exception;
  - a **hold** is refundable at any time (balance, or the way she paid);
  - staff may take deposits, add payments, mark arrived and deliver;
  - reminders on the home screen: orders without a date, late orders, pieces arrived but not collected after 14 days (with a WhatsApp message), holds not collected after 14 days;
  - the deposit receipt prints the owner's policy line, default "العربون يُسترد قبل طلب القطعة من المورد، ولا يُسترد بعد طلبها. عربون حجز قطعة موجودة يُسترد.".
- **Customer card:** design B, the membership card: black and gold for VIP, the shop colour for returning customers, ivory for new ones; her name, points and visit dots on the card, the things to act on in rows under it.
- **Shift bar** at the top of an employee's home; selling locked until the shift is open; the close-shift reminder at 9 pm, in the app.
- **Shortcuts:** طلب بعربون, مرتجع, دفعة دين, زبون; for the owner a second row with إيصال جديد and قطعة جديدة.
- **Marketing,** every message typed by the owner, with fill-ins (name, occasion, date):
  - gift memory: at checkout, who the gift is for and the occasion date, and "نذكّرك السنة القادمة؟"; a week before next year, a home-screen row;
  - occasion calendar: Valentine's Day and Mother's Day set, Ramadan and the Eids typed each year; the owner picks who gets each (only customers who accept offers);
  - thank-you after a purchase: to every customer with a phone (not an offer), one message;
  - bring a friend: a new customer picks who sent her; she gets 2% off her first purchase (no minimum; a reward, so never with another discount); the customer who sent her gets double the points that purchase earns, taken back if it is fully returned; printed on the rewards card; needs points on;
  - VIP first look: the message only;
  - we miss you: the owner picks frequent buyers who haven't come back; each gets a real one-time discount (the owner's percent, cap and days), used at checkout like the birthday discount, and the report shows who came back.
- **Not possible here:** phone notifications while the app is closed (native code; also a risk for a Sideloadly install) and sending WhatsApp messages automatically (a paid online service). Reminders show in the app; each message opens WhatsApp ready, and the person sends it; the app remembers who it was opened for.

**Code check before building (2026-11-15).** Reading the code for each part found what the plan must also cover:

1. **Money paid before the sale:** the delivery sale keeps `deposit_used`, like `points_paid`; every sum of money taken uses `total − points_paid − deposit_used` (shift expected cash, the day summary by method, the shift and day reports), and a credit sale's debt is `total − deposit_used` (today `debts.balance` counts the whole total).
2. **The agreed price at delivery** is the line's list price, so it is not a discount: no approval, and rewards still work.
3. **Reserved stock:** available = stock − reserved; a reserved piece can't be sold to anyone else, on the sale screen or at checkout; a special-order piece shows "محجوز لـ …" in Products and can't be edited, archived or deleted until it is delivered or the order cancelled.
4. **Cost:** staff can't see costs (`costs.view`), so the owner enters the cost at "تم الشراء" (USD or LYD, as in the product form); "وصلت" then needs none.
5. **Deposit to her balance:** a payment with method `order` (not cash): it shows on her statement as credit, checkout can use it (R4.2), and the drawer is not touched.
6. **Receipts:** a deposit receipt can't be edited or deleted while its order exists (`deleteReceipt` has no such check today); the 5 designs print the deposit lines, and the delivery receipt prints the deposit paid and its receipt number.
7. **Customers:** the merge also moves orders, gifts, offers, referrals and the message log; deleting a customer with orders is refused.
8. **Backups and photos:** the new tables join `TABLES` in order; order photos join the backup's photo list (`photoNames`) and `photoInUse`, or a photo cleanup could delete them.
9. **Points:** `loyalty_moves` kinds are fixed by a CHECK, and `reverseOnReturn` only sees the sale's own customer, so the referral bonus is its own record (`referrals`) with an `adjust` move, taken back separately when the friend's first sale is fully returned.
10. **Shift lock:** the sale tab sells too, so the cart's checkout button is locked with the same message, not only the home shortcut. The `open-shift` id stays (5 simulator flows use it).
11. **Customer card:** the ids the simulator flows use stay (`checkout-known`, `-facts`, `-birthday`, `-more`, `customer-card`); the customer's photo (F2) goes on the card; points show only when points are on and visit dots only when the visit reward is on; the same card heads the customer page.
12. **Reports:** a deposit kept by the shop is income: `reports.summary` and the quarterly closing gain a line (`closings.other_income`); deposits held show on the reports page.
13. **Exchanges** pass the new rewards as off, like the birthday discount.
14. **Approvals:** new purposes for a deposit under 50% and for cancelling an order.
15. **Permissions:** `orders.take`, `orders.deliver` (employees yes), `orders.purchase`, `orders.cancel` (owner), each in the permission test with its log entry.

**Database 12:** tables `orders`, `order_payments`, `gifts`, `referrals`, `offers`, `message_log` (each with unique ids and the device); `sales.deposit_used`, `sales.friend_off`, `sales.offer_off`; `receipts.kind`, `receipts.order_id`, `receipts.deposit`, `receipts.friend_off`, `receipts.offer_off`; `customers.referred_by`; `closings.other_income`. Settings, with no schema change: the deposit policy line, message templates, occasions, the shift reminder time, the referral and offer rules.

**Parts:**

- **I1 – deposit rules:** database 12, orders and payments, checkout delivery, money in every report, receipts, backups, merge, tests (including the upgrade to 12 from 10 and 11).
- **I2 – deposit screens:** new order and hold, the orders list, the order page (تم الشراء, وصلت, deliver, cancel), the home shortcut, WhatsApp messages, dashboard rows, the customer page section.
- **I3 – the look:** customer card B, the shift bar and the sale lock, the shortcuts.
- **I4 – marketing:** gift memory, occasions, thank-you, bring a friend (with the rewards card), VIP first look, we miss you, the message templates and the step-by-step sender.

**Owner's answer (2026-11-15):** a special-order piece can be returned within 24 hours, under the normal return rules.

**I1 as built (2026-11-15):**

- **Database 12** as planned, plus `orders.cost`, `cost_usd` and `cost_rate`, the expected date, each stage's time, how it was cancelled and what was settled, and the balance payment it became. A copy of the database is saved before the upgrade, as for every upgrade. Backups (both kinds) check links when the restore finishes, not row by row, so a customer can point at the customer who sent her.
- **`domain/orders.ts`:** take an order or a hold (with its deposit receipt), add a payment, تم الشراء (owner: cost in dinars or dollars, and the date), change the date (owner), وصلت (the piece becomes a product at the agreed price and the owner's cost), cancel, the orders list with search and pages, the home reminders (no date, late, not collected after the owner's days), deposits held, and the owner's rules (minimum %, the policy line, reminder days) in Settings.
- **Delivery** is a checkout with the order: the order's customer, its piece in the cart at the agreed price (the list price, so not a discount), the deposit used off what is paid now (points pay only the rest). Deleting that sale puts the order back.
- **Held pieces:** checkout sells only stock − held; a held piece can't have its stock taken under what is held, nor be deleted or archived; an ordered piece that arrived can't be edited at all until delivered or cancelled. An arrived piece whose order is cancelled stays in stock as the shop's.
- **Money:** shift expected cash, the shift report, the day summary and its PDF, the dashboard's money by method, debts and the statement, the monthly report and the quarterly closing (a line for deposits kept), as in the code check.
- **Receipts:** the 5 designs print the deposit paid and what is left (deposit receipt), or the deposit paid before and what was paid now (delivery receipt, with the deposit receipts' numbers). A deposit receipt can't be deleted, nor its pieces or customer changed (its design can).
- **Customers:** merge moves orders, gifts, offers, messages and who sent whom; a customer with orders can't be deleted.
- **Tests:** `domain/orders.test.ts` (24), `db/database-12.test.ts` (upgrade from 10 and 11), the permission matrix (7 new actions). No screens yet, so no simulator flow: the flows come with I2.
- **Choices made while building, for the owner to check:**
  1. a deposit needs the customer's name **and phone** (the shop calls her when the piece is ready);
  2. if a reward would bring the sale under the deposit already paid, the delivery is refused with a message (the reward is kept for another purchase) rather than putting the difference on her balance;
  3. an employee needs the owner's approval for every cancel, a hold included;
  4. an order can be for more than one of the same piece (the price typed is for one).

**Owner's answer (2026-11-15):** all four choices above are fine.

**I2 as built (2026-11-15):**

- **Management → الطلبات بعربون** (anyone who may take deposits): the open orders (by expected date) or the delivered and cancelled ones, search by customer or piece, pages as you scroll, and the deposits held. The + menu: "طلب قطعة من المورد" or "حجز قطعة موجودة".
- **New deposit** (sheet): the customer's name with suggestions and the phone (someone who can't see numbers picks a known customer without typing it); a hold picks a piece in stock (only what is not held already); an order has an optional photo, the piece, brand, category, size and colour and the price of one piece; how many, the total, the deposit with the minimum under it, how it was paid, a note and the policy line. Under the minimum an employee asks the owner on the spot. The deposit receipt opens when it is saved.
- **The order page:** the photo, the stage, the customer, paid and left, the cost and date (the owner), and the buttons for each stage: تم الشراء (owner: cost in dollars or dinars, the date a week ahead to start with), change the date (owner), وصلت, deliver, add a payment, cancel (before purchase: her balance or a refund; after: kept by the shop or her balance as an exception; an employee asks the owner), and the WhatsApp message (the date, or ready to collect with what is left) for people who see numbers, with when it was last opened. The payments and their receipts, and the sale it became.
- **Delivery** opens checkout with the order alone (the shop's cart is not touched): her customer card, the piece at the agreed price, the deposit taken off ("تأكيد التسليم").
- **Home:** the shortcut "طلب بعربون" (owner and employees who may take deposits) and a card of reminders: not bought yet (owner only), late, ready and not collected. One order opens it; more open the list.
- **Elsewhere:** the customer page lists her orders with a button for a new one; Products shows "محجوز n" on a held piece; the sale screen and the cart count only stock not held; a sale's page shows the deposit paid before and links to its order; Management → قواعد البيع والمرتجعات has the deposit rules (minimum %, reminder days, the policy line).
- **Messages:** each WhatsApp message opened is remembered (`message_log`) and logged; only someone who may see numbers can open one (`customers.phones`).
- **Tests:** `domain/orders-screens.test.ts`, `features/orders/model.test.ts`, `testing/orders-flow.test.tsx` (take, buy, arrive, deliver on the real screens), the permission matrix (`recordMessage`). Simulator flows written, not run yet: `e2e/deposit-order.yaml`, `e2e/deposit-hold.yaml`.
- **Left for later:** scarf designs don't show the held badge yet (Products for jewellery does); I3 adds the remaining home shortcuts.

**I3 as built (2026-11-15):**

- **The membership card (design B):** a card with SALFORD and her tier at the top (عضوية VIP, زبون عائد, جديد), her photo or portrait and her name, and at the foot her visit dots (only when the visit reward is on) and points (only when points are on). VIP is black and gold, a returning customer the shop's colour, a new one ivory; VIP and new look the same in dark mode, like a card in the hand. At checkout the rows under it are the things to act on: visits, last visit and spending, the visit reward, a debt, a birthday this week, the note and "المزيد". The same card heads the customer page. The ids the simulator flows use are kept.
- **The shift bar** at the top of an employee's home: closed ("الوردية مغلقة: افتحها للبيع", the `open-shift` id of S5), open since a time with its sales, or past the owner's hour ("حان وقت إغلاق الوردية", also for a shift left open from an earlier day). Each opens the shift screen. It never shows the expected cash: the count at closing stays blind.
- **The close-shift reminder hour** is in قواعد البيع والمرتجعات → الوردية: 21 (9 pm) to start with, 0 turns it off; logged. It shows in the bar (no phone notification, as planned).
- **The sale lock:** an employee with no open shift sees the sale tab locked ("البيع مقفل حتى تفتح الوردية", with "فتح الوردية"), and the cart's "إتمام البيع" is greyed out with the reason. Checkout already refused it (S5).
- **Shortcuts:** "بيعة جديدة" across the top; then طلب بعربون, مرتجع (finding the sale), دفعة دين (the debts list) and زبون (the customers list), each only for someone who may; for the owner a second row with إيصال جديد and قطعة جديدة (تصميم جديد for scarves). Employees no longer have the receipt shortcut on their home; they make receipts from the Receipts tab.
- **Tests:** the card colours, the reminder hour (rules and the bar), the sale lock, and the employee flow (closed bar, her shortcuts, the locked sale tab, then the open bar and the sale tab back). Simulator flow written, not run: `e2e/shift-bar-shortcuts.yaml`.

**I4 as built (2026-11-15):**

- **Management → التسويق** (the owner, new permission `marketing.manage`), in the Customers group, with five tabs:
  - **المناسبات:** Valentine's (14/2) and Mother's Day (21/3) are fixed; Ramadan, Eid al-Fitr and Eid al-Adha wait for this year's date (asked for before anything is sent). A tap on an occasion lists the customers who accept offers and have a phone, all ticked; the owner unticks who shouldn't get it, then «إرسال». **VIP: أول من يرى** is the same, for VIP customers only.
  - **نفتقدك:** the offer (percent, the most it takes off, how many days it lasts) and who is suggested (bought on at least N days, not for N days, no offer running). The owner ticks customers and taps «إعطاء العرض وإرسال». Each gets a real one-time offer, shown at checkout as «عرض «نفتقدك»», like the birthday discount.
  - **صديقة:** bring a friend on or off (needs points), the friend's percent and the sender's points (times what the purchase earns).
  - **رسائل:** the templates, each with the fill-ins it may use ({الاسم}, {المناسبة}, {التاريخ}, {الخصم}, {الحد}, {حتى}, {لمن}); the birthday and order messages were added in the fixes below.
  - **التقرير:** offers given, how many came back and used one, what they spent and what came off; an open offer can be cancelled.
- **The step-by-step sender:** one customer at a time ("2 من 7"), the message ready to change, «فتح واتساب» (remembered, then WhatsApp opens, then the next) or «تخطي». It warns when the same message was opened for that customer before. SALFORD never sends anything itself.
- **Checkout:**
  - «من أرسلك؟» for a new customer (no purchase yet) when bring a friend is on. The chip «🤍 هدية الصديقة 2%» takes the gift off; never with another reward or discount.
  - «عرض «نفتقدك»» when she has one.
  - «هدية؟ نذكّرك السنة القادمة»: for whom, the occasion, the day and month.
- **The thank-you:** «رسالة شكر (واتساب)» on the sold screen and the sale page, for every customer with a phone (it is not an offer), remembered per sale. The sale page also shows the friend's gift and the offer.
- **Home:** «تذكير الهدايا» a week before a gift's date (saved in an earlier year). A tap offers the WhatsApp reminder (then it is done for the year), «تم», or the customer's page. Shown on both homes, to whoever may edit customers. If she no longer accepts messages (يقبل العروض off), the row still shows, marked «لا تريد رسائل», without the WhatsApp button.
- **The customer's page:**
  - her offer;
  - who sent her, or «من أرسلها؟» before her first purchase;
  - the friends she sent, with the points each brought;
  - her gifts (a tap deletes one).
- **The rewards card, for men and for women** (owner's choice, 2026-11-15): the card screen has «للنساء / للرجال». Each version speaks to its reader throughout (اشتري / اشترِ، وتكسبين / وتكسب، سجّلي / سجّل، امسحي / امسح، تابعينا / تابعنا), and each is shared, saved or printed on its own, with "women" or "men" in the file name. Bring a friend adds «أرسلي صديقة» or «أرسل صديقاً» when it is on (only with the points), between VIP and the birthday. Both backs still fit with all five parts.
- **Tests:** the rules (15), the card part, and a screen flow:
  - a friend's gift and a gift saved at checkout;
  - the thank-you;
  - both customers' pages;
  - «نفتقدك» given, sent and used at checkout, and the report;
  - an occasion sent only to customers who accept offers;
  - a moving date typed.

  Simulator flow written, not run: `e2e/marketing.yaml`.

**Fixes after the full check of phase I (2026-11-15, owner approved all 27):**

- **Wording:** a cap reads «بحد أقصى 250 د.ل للخصم» everywhere (the rewards card, the rules lines, «نفتقدك», the birthday message, the customer's page); a saved «نفتقدك» message the owner never changed follows the new wording.
- **Every message is the owner's to word:** «رسائل» now also has the birthday wishes ({عزيزتنا}, {الهدية}) and the three deposit-order messages: the expected date ({القطعة}, {رقم}, {الموعد}), ready to collect and the reminder ({طلبك}, {الباقي}). A customer typed by phone only is greeted «أهلاً،» without the made-up name «زبون 09…».
- **WhatsApp keeps your place:** when SALFORD itself opens WhatsApp (the sender, a reminder, a thank-you, an order message), coming back within 1 minute finds the same screen (2 minutes until phase K); leaving any other way still locks at once.
- **Bring a friend:** the sender's points come with the friend's first purchase of any kind (a deposit order collected counts); on credit they wait until the friend has paid her debt (the customer's page says so); an exchange keeps them (the new piece becomes the purchase); «من أرسلك؟» is asked only for a typed phone that matches nobody (a name alone may be an existing customer).
- **Checkout:** the «unused reward» question now includes the friend's gift and «نفتقدك», and is not asked once any reward is on.
- **«نفتقدك»:** only customers who accept offers are suggested; the ticks clear after the offers are given; counts in correct Arabic («لـ5 زبائن», «3 زيارات»); dates as «1 ديسمبر 2026»; a cancelled offer shows «أُلغي». Customer care's old «لم يعودوا» tab opens Marketing → «نفتقدك».
- **Gifts:** reminders work across the new year (a gift on 3 January is reminded in late December), once per date; deleting a sale deletes its gift.
- **Reports:** the end-of-day summary (page and PDF) and the customer report show the friends' gifts and the «نفتقدك» offers used.
- **Scarves:** the size picker leaves out pieces held by a deposit; the design card shows «محجوز».
- **Smaller:** shorter marketing tab names; spacing around «من أرسلها؟» on the customer's page; the sender and the customer's page scroll a typed field clear of the keyboard; the photo and camera texts name every use (products, brands, customers, orders, returns); `expo-device` removed (`expo-glass-effect` stays: Expo Router uses it).
- **Speed:** the VIP list now reads everyone's spending in one query (it took 369 ms with 30,000 sales, now well under the 333 ms target); new speed lines for open orders, held pieces, gift reminders, VIP, occasion lists, «نفتقدك» and the offers report.
- **Tests:** a screen test for each screen that had none (loyalty, rewards card, customer care, policies, settings, backup, archived, an employee's account, an order payment, a return's details, sets, the PIN change, a photo); the rules for the year-end gift, credit then payment, the exchange, a deleted sale's gift, the deposit order, the reports, the templates and the 2-minute grace. Simulator flows updated: `e2e/marketing.yaml` (the new messages), `e2e/customer-care.yaml` (to «نفتقدك»).
- **Simulator run 65 (2026-11-15)**, every failure traced to its cause in Maestro's logs, screen trees and screenshots:
  - **An app bug, from the React Compiler:** the installed app is built with it (`app.json`), and it kept database reads made while drawing a screen, so a saved wanted piece still showed «قطع يطلبها (0)», and the same kind of stale read was in the customer's orders, member card and marketing card, the loyalty and return screens, the cart's warnings and the clock banner. These screens now read through `useRead`, which reads again on every data change, and the clock banner through `useClockBehind`. The Jest tests didn't see it because Jest ran the code without the compiler; they now run the app's code through it with the release build's options (`mobile/babel.config.js`), and a screen test saves a wanted piece and a deposit order and checks the page shows them at once (it failed before the fix).
  - **iPad: Maestro's driver stopped** after 30 minutes (XCTest could not read the keyboard's window), and the 33 flows after it "failed" in seconds without being tested. The workflow now runs those flows once more on a restarted simulator (`mobile/scripts/driver-killed-flows.mjs`); a flow that failed by itself still fails the job.
  - **Flow fixes:** a customer row, the member card and the shift bar are each read as one element, so they are matched by id or with `.*` (deposit-hold, customer-card, shift-bar-shortcuts); the gift's day and month were under the keyboard and their taps typed «i» and «e» (marketing); the save button was below the screen (specs-portraits); the birth day stayed under the sheet's header (customer-card); after saving, the loyalty page stays scrolled and iOS keeps the tab bar minimised to the current tab, so the flow scrolls back up before tapping بيع (loyalty-points). One iPad tap on a sale tile reached the app but the piece was not in the cart (it passed in runs 61 and 64); audit-fixes now keeps a screenshot if it happens and taps once more.
- **Simulator run 66 (2026-11-15), iPad:** the run 65 fixes passed (audit-fixes, loyalty-points, marketing, deposit-hold, customer-card). New, all from the tests, none from the app:
  - The test iPad is an iPad mini: the section pane beside the Management menu is 444 points wide with the tab bar across the top, and iOS folds the customers toolbar («زبون جديد», «متابعة الزبائن») into «More» (•••). The flows use `e2e/subflows/toolbar-button.yaml`, which opens «More» when needed.
  - The purchase sheet of a deposit order opens at 70% height, centred on iPad, and its «تم الشراء» button was laid out below the sheet's edge: the tap closed the sheet unsaved (the device log has no save). The flow uses the sheet's «حفظ».
  - Maestro's driver stopped again after 3 hours (XCTest could not read the status bar) without run 65's restart message, so its 3 cut-off flows were not run again; the workflow now also recognises the driver's test case ending.
- **Simulator run 66, iPhone:** 33 of 36 passed, with every run 65 fix that ran there (customer-care with the wanted piece shown at once, deposit-hold, specs-portraits, customer-card, the gift dates in marketing). The three left are the tab bar:
  - Once a page is scrolled down, iOS shrinks the tab bar to the current tab alone, and scrolling back up did not bring it back (loyalty-points, and marketing even on a page that was not scrolled). `e2e/subflows/open-tab.yaml` taps the shrunken bar first; a screenshot is kept to show it opens.
  - A tap on المنتجات reached the app (touch down and up in the device log) but the tab did not change (shift-bar-shortcuts); the cause is not known. open-tab checks the tab is selected and otherwise keeps a screenshot and taps once more.
- **Simulator run 67 (2026-11-16), iPad:** the first 14 flows passed, including the run 66 fixes (loyalty-points, birthday-discount through «More», audit-fixes). The other 22 failed from one cause in the tests, not the app:
  - The gallery flow opens the app's own link, and iOS asks «Open in “SALFORD POS”?». The flow looked for the question once, before it appeared (its screen tree has no dialog then), so it went on without answering. The question stayed above the app through every later launch, and the 21 flows after it could not reach the code screen (their screenshots show it over the screen). gallery now waits up to a minute for the question or the gallery, and `subflows/fresh-launch.yaml` answers «Cancel» to a question left over, so one system question can't stop the flows after it.
- **Simulator run 67, iPhone:** 35 of 36 passed, with every run 66 fix (loyalty-points, marketing, shift-bar-shortcuts: the tab bar opened each time). One failed, from the tests:
  - birthday-discount: Maestro's centring swipe carried «أكبر مبلغ للخصم» from y 662 to y 83 in one go (its log), under the title bar, which ends at y 116. The tap on the field's middle (y 106) landed on the bar, the field never had the keyboard (the screen tree has no keyboard and the field is empty) and the amount was lost. It passed in run 66 because the swipe stopped lower. All 30 places where a flow scrolls to a text field and types now use `e2e/subflows/scroll-to-field.yaml`, which checks the keyboard's «تم» bar appears and otherwise pulls the form down a little and taps again.
  - The same screen tree shows the tab bar shrunk after the long loyalty page, and the flow later taps «بيع». Every tab tap in the flows (44) now goes through `open-tab.yaml`, which also scrolls the page back to its top if tapping the shrunk tab does not open the bar.
- **Simulator run 68 (2026-11-16), iPhone: all 36 flows passed**, birthday-discount included. The tab bar was found shrunk once (loyalty-points); tapping the shrunk tab opened it again and the flow went on (screenshot `iPhone-tab-bar-minimised`).
  - The run took 272 minutes of tests against 216 in run 67. Maestro's log shows why: a `when: notVisible` that turns out false waits up to 7 seconds for the element to go away (Maestro's source: 7-second lookup), and each tab tap had two of them, each field tap one (about 45 minutes per run). The shrunk-bar checks now run on iPhone only (the iPad's tab bar is at the top and never shrinks), and the check after a tab tap is the tap's own retry when the screen does not change.
  - **iPad:** the tests ran into the job's 340-minute limit, GitHub stopped the machine and its upload never ran, so nothing of the iPad run was kept. The test step now has its own limit (275 minutes), so the upload always has time; the job limit is 355.
  - The owner copied the one iPad failure from the job's live page: customer-care, «Element not found: متابعة الزبائن». The wait for «متابعة الزبائن» or «More» passed, so «More» was opened and the button was not in what Maestro saw; in birthday-discount the same step found «زبون جديد» in that menu. The difference: customer-care opens «More» right after the back button, while the page slides back to the list. Without the screen tree, what the menu showed can't be known, so on iPad the flow no longer uses that menu: it opens «متابعة الزبائن» from the home screen's «أعياد ميلاد هذا الأسبوع» row (`attention-birthdays`, the same page, read from the same `birthdaysThisWeek`). The iPhone keeps the toolbar button (it passed in run 68), after waiting for the list. `toolbar-button.yaml` keeps a screenshot of the open menu for the flows that still use it.
- **Simulator run 71 (2026-11-16):**
  - **iPad: all 36 flows passed**, in 225 minutes of tests (the cheaper checks), and its results were kept. Proven from the run's commands: gallery waited for iOS's «Open in» question, tapped «Open» and the gallery opened; customer-care opened «متابعة الزبائن» from the home row «أعياد ميلاد هذا الأسبوع: 1».
  - **iPhone: 35 of 36 passed.** loyalty-points stopped while creating the scarves PIN at first launch: the dots showed 7 of 8 and «أكّد الرمز» never came, although Maestro reported all 8 taps done. The device log proves why: every tap shows the screen touched and released ("contact 2 presence: touching", then "presence: none"), except the «6» at 12:59:44.54, which has no release; a key counts only on release, so the simulator lost that digit, not the app. Lost taps were already handled at sign-in (pin-retry.yaml) and for سارة's PINs (run 61), but not in the first-launch setup, which runs at the start of nearly every flow (32 taps). A check for this was tried in run 72 and removed (below); the setup is as in runs 68 and 71.
- **Simulator run 72 (2026-11-16): broken by the test change, not the app; reverted.** iPhone: 34 of 36 flows failed at the first-launch PIN setup. The run's commands and maestro.log show why: after all 8 digits were typed, copyTextFrom read the dots' label, and the retry `when: true: ${/[1-7] من 8$/.test(maestro.copiedText)}` still ran every time (it was never false), so it cleared and retyped the PIN onto the next screen and used up the confirm step; then «أنشئ رمز نظام الأوشحة» or pin-key-5 was not found. The two `pin-*-checked.yaml` files were deleted and `setup-pins.yaml` is back to the version that passed in runs 68 and 71. No further simulator run was started (owner's decision): runs 68 (iPhone 36/36) and 71 (iPad 36/36, iPhone 35/36, the one failure a tap the simulator lost) together cover every flow.
- **Simulator run 74 (2026-11-18): broken by the test change, not the app; reverted.** A retry was added after each first-launch PIN entry (if the dots show 1 to 7 of 8, clear and retype). On both devices 38 of 40 flows failed at «أنشئ رمز نظام الأوشحة»: 0.3 seconds after the last tap of the jewelry confirm, the simulator still reported the dots from before that tap, so the retry typed the PIN again onto the scarves screen. Two checks here (runs 72 and 74) have now each broken every flow, while the lost tap they guard against stopped one flow once (run 71). `setup-pins.yaml` is back to the version of runs 68 and 71, and stays that way.
- **Simulator run 75 (2026-11-18): iPad 39 of 40 passed** (slow-stock, repairs and notifications among them, with the keyboard screenshot). The one failure, audit-fixes, was its first flow on a just-booted simulator: Maestro typed «Ring Zircon» so fast that the cursor jumped back after «Ring» and the piece was saved as «R Zirconing» (the app's name field is a plain field; the same piece was added correctly in about 20 other flows). Every multi-word text in the flows is now typed in two parts, and add-ring waits until the field shows the whole name. The iPhone job was stopped by the owner after a few flows, before its screenshots were kept: slow-stock had failed after the tap on «الراكدة» in the «ترتيب وفلترة» menu (the iPad passed it, and toolbar menus have tripped the tests before, run 68). If the page has not opened within 15 seconds, the flow now keeps a screenshot of the menu and opens the page by its link (`salfordpos://jewelry/products/slow`, the address the Jest flow test uses), so the page itself is still tested.

### Phase J: fixes from the full check, and new tools for the counter (after I1 to I4)

**Owner's choices (2026-11-17),** after the full check of the app (code, flows, screenshots, three busy years of simulated use and a 100,000-sale load test; no change made by the check):

- One `.ipa` at the end of the phase; nothing goes out as an instant update before it (databases 13 to 15 and the reminders need a new `.ipa` anyway).
- The 2 TB iPad is the till; the backup copies kept on the device stay as they are (10 newest plus one a day for 7 days).
- Not now: suppliers and receiving stock, gift vouchers, staff targets, scanning with the camera, price tags. iCloud backup stays in Phase 11.
- Built in this order, one draft pull request for the phase, each part pushed as it is done, with Jest tests (a failing test first for every bug) and a Maestro flow for every new screen. `npm run check`, `npm run speed` and `npx expo-doctor` before every push.

**J1 – Fixes from the full check** ✅

1. ✅ **Set prices in whole dinars.** A set's price is split over its pieces to the dirham today, so a receipt shows prices like 329.412; with 2 of the same piece the receipt total came to 1,100.001 for a sale of 1,100.000. The split becomes whole dinars per piece, the same way the quick % discount and the rewards already work, so every line and the receipt total match the sale exactly. Old sales and receipts are not changed. Test first: the set with 2 of a piece, receipt total = sale total. *Done:* `setLineTotals` in `domain/cart.ts`; a discount with dirhams (50.500) goes on one piece that can carry it exactly, and only when none can is it spread to the dirham (still exact in total). A set kept in a cart from before is compared by its total, so it shows no false price change (`set-prices.test.ts`).
2. ✅ **Restore shows "please wait".** The restore starts in the same moment as the spinner, so the screen freezes without one (2 seconds at the planned size, 5.5 seconds after three busy years). The screen first shows «جارٍ الاستعادة… قد يستغرق ذلك دقيقة», then restores. The same for «نسخة الآن» and the copy to send off the device. *Done:* `components/working.tsx` covers the screen with the message (nothing behind it can be tapped) and gives it a moment to draw before the work starts; the copy's message closes just before the share sheet opens.
3. ✅ **Faster customer report.** «عملاء عادوا هذه السنة» reads each customer's purchases one by one (0.7 s at the planned size, 5.5 s with 10,000 customers). One grouped query instead; a speed-test line with 10,000 customers, target 1 s. *Done:* the speed test now also runs 30,000 sales with 10,000 customers. It found more than the report:
   - **Restore took 10 s** with 10,000 customers: `customers.referred_by` (and 9 other links) had no index, so each row deleted read the whole table pointing at it. **Database 13** adds an index under every link (indexes only, no row changes; `database-13.test.ts` checks every link has one, and the upgrade from 4 and 12 keeps every row). Restore: 10.2 s → 2.3 s.
   - Lists that read each customer one by one (who owes, not back in 90 days, VIP and occasion messages, «نفتقدك», birthdays, duplicates) now read them together (`customersById`). At 10,000 customers: who owes 464 → 157 ms, not back 334 → 104 ms, the report 875 → 175 ms.
4. ✅ **Earlier off-device reminder:** after 3 days without a copy leaving the device, instead of 7 (no iCloud yet).
5. ✅ **Faster "today" on the home screen** and the sales list's one-day filter: they read every sale ever made; a date range uses the index. *Done:* both read from midnight up to the next day (`nextDayKey` in `lib/dates`, shared with the day summary); `day-range.test.ts` checks the day's edges and that SQLite reads them with `sales_created`.
6. ✅ **The shop simulation becomes a permanent test:** 120 days of an employee's shifts, sales, returns, exchanges, debts, deposits, deliveries, cancellations, points and deleted sales, with an independent record of the drawer, stock, debts and points checked every day (it found no difference in about 12 simulated shop-years; it guards every future change). *Done:* `src/testing/shop-simulation.test.ts`, 12 s in every `npm run check`. It also sells sets (some discounts with dirhams), checks every receipt against its sale, and the first quarter's closing (sales and refunds) against its own record, and fails if a kind of step never happened. Checked that it catches the old set split (receipt 2,563.001 for a sale of 2,563.000 on its third day). Longer runs: `SEED=7 DAYS=365 BUSY=2 npx jest shop-simulation`. J2 changes how refunds leave the drawer, so it updates the simulation's drawer the same way.

**J2 – How a refund is paid back (database 14)** ✅

- A return asks how the money went back: **كاش، بطاقة، تحويل، or رصيد للزبونة** (her له رصيد, to use at checkout). It starts on the way the sale was paid. A return of a sale on credit lowers her debt, as now (no choice).
- Only cash refunds come out of the drawer: the shift's expected cash, the day summary and its PDF, the shift report and the dashboard follow the method. «رصيد للزبونة» needs a customer on the sale.
- An exchange: the difference is refunded the chosen way, or paid as a normal sale.
- The return receipt and the sale's page show the method; the returns list can filter by it.
- **Database 14:** `returns.refund_method` ('cash', 'card', 'transfer', 'balance', 'debt'). The upgrade sets 'debt' for returns of credit sales and 'cash' for the rest (what the app assumed until now), so no past figure changes. Saved copy first, foreign keys checked, older backups upgraded, a test restoring a backup from schema 1.
- *Done:* `refundChoices` and the rules in `domain/sales.ts`; a return without a sale goes back in cash, on a card or by transfer. The return form has «طريقة إعادة المبلغ» (with what each way does to the drawer); the shift report and the day summary list what went back each way; the customer's balance and statement count «رصيد للزبون» refunds. The app has no printed return receipt, so the method shows on the return's details page, next to «أُرجع» on the sale's page, and as a badge in the returns list, which filters by it (toolbar). One change to note: a return of a card or transfer sale now goes back the same way by default, no longer out of the drawer, so the employee chooses «كاش» when she hands cash back. Tests: `refund-method.test.ts`, `database-14.test.ts` (from 4 and 13, a backup from database 1), the report tests, the return flow; the shop simulation pays refunds back every allowed way (also 240 days, seed 7, twice as busy). Maestro: `staff-returns.yaml` checks the choice is on the form.

**J3 – Repairs and services, صيانة (database 15)** ✅

- **New repair:** the customer (name and phone), the piece (description and photos), what to do (تصغير أو تكبير المقاس، لحام، تلميع، تغيير قفل، تبديل حجر، أخرى), notes, the price agreed (0 for free), the date it will be ready, and an optional deposit (cash, card or transfer).
- **Stages:** استُلمت → في الورشة → جاهزة → سُلّمت, or ملغاة (the deposit back or to her balance, as for deposit orders). The workshop's cost (owner only) for the profit.
- **Repair ticket** printed for her, with its number (R-2026-0001) and the shop's repair note; she shows it to collect.
- **Delivery:** the rest paid (any method, or on credit); the money counts in the shift, the day summary, the dashboard and the quarterly closing as **دخل الصيانة**, apart from product sales (no stock moves).
- **WhatsApp «جاهزة للاستلام»** message, typed by the owner in التسويق → الرسائل with fill-ins.
- **Home reminders:** due today, late, ready and not collected after 14 days. Her repairs on her customer page; Management → الصيانة, the list with search and stages.
- Permissions `repairs.take`, `repairs.deliver` (employees yes), `repairs.cost`, `repairs.cancel` (owner), in the permission test with their log lines. Backups carry the repair photos.
- **Database 15:** tables `repairs` and `repair_payments` (unique ids, the device, the shift), upgrade tests from 12 and 14.
- *Done:* the rules in `domain/repairs.ts`. The ticket number is the record's own number (R-2026-0001), so a printed ticket never repeats, even after restoring an older backup; it counts on across years (R-2027-0153), not from 1 each year. The deposit and the rest at delivery are repair payments by method; only cash counts in the drawer. «دخل الصيانة» is the agreed price of the repairs delivered in the month, less the workshop's cost, in the net profit of the reports, the dashboard (named under صافي الربح) and the quarterly closing (two new columns); the day summary and the shift report list the repair money apart. The rest on credit goes on her account (balance and statement, «صيانة آجل»). A cancel with the deposit to her balance is a payment with method 'repair'. Merging moves her repairs; a customer with repairs is not deleted. Screens: Management → الصيانة (stages, search by name, phone, piece or ticket, deposits held), the form (up to 6 photos, the six works, 0 for free), the details (to the workshop, ready, WhatsApp «جاهزة للاستلام», delivery with the way the rest is paid, a new date, the workshop's cost and cancelling for the owner), the ticket (print or share PDF, English and Arabic like the receipts, with the shop's repair note), the home reminders and a «صيانة» shortcut, her repairs on her customer page; the owner's repair note and reminder days are in قواعد البيع والمرتجعات. The «الصيانة: جاهزة للاستلام» message is in التسويق → الرسائل with {الاسم} {القطعة} {رقم} {الباقي}. Tests: `repairs.test.ts`, `database-15.test.ts` (from 12 and 14, a backup from database 1), the permission matrix, `features/repairs/model.test.ts`, `testing/repairs-flow.test.tsx` (take, ticket, workshop, ready, deliver on the real screens); the shop simulation takes, moves, delivers and cancels repairs and checks the drawer, the day summary, balances and the month's repair income. Maestro: `e2e/repairs.yaml`, not run yet.

**J4 – Profit by brand, category and piece** ✅

- Management → المال → **الأرباح** (owner only): a month, a quarter or a year; for each brand its sales, pieces, cost, profit and margin, after returns; tap a brand for its categories, a category for its pieces; sorted by profit or by margin.
- From the costs each sale kept, so a later price or cost change never changes the past. A PDF to share. Speed-test line.
- *Done:* `domain/profits.ts` (`profitRows`, `profitTotals`, the period helpers). A return counts in the month it was made, as in the month summary: its refund comes off the sales and the cost of the piece back in stock off the cost; a return without a sale goes to the piece's brand and category today. The brands add up to the summary's sales profit (tested). Pieces are sold less returned. The report has no expenses and no repair income (it is the profit of the pieces). Sales with no brand or category are «بدون ماركة» / «بدون فئة» and still open. Owner only (`costs.view`). Screen: Management → المال → الأرباح, شهر / ربع / سنة with السابق and التالي, sorted by profit or margin, a brand opens its categories and a category its pieces (each its own screen, so back returns one level), the total of the level shown, print and PDF. Tests: `profits.test.ts`, `features/profits/report.test.ts`, `testing/profits-flow.test.tsx`; speed test 12 ms for a year with 30,000 sales. Maestro: `e2e/profits.yaml`, not run yet.

**J5 – Slow-moving stock** ✅

- Products → **الراكدة** (owner): pieces in stock with no sale in 60, 90 or 180 days (or never sold since they came in), how long, and the money tied up in them (cost × stock), by brand.
- Tap a piece to change its price (logged). Sorted by money tied up. Speed-test line.
- *Done:* `domain/slow-stock.ts` (`slowStock`, `setProductPrice`). A piece is idle since its last sale or since stock last came in (added, or raised by hand: a new delivery), whichever is later; returns don't count as coming in. Pieces out of stock and archived pieces are left out. The money tied up is cost × stock; the list is sorted by it, with the brands added up above it and the total at the top. Owner only (`costs.view`), in both systems: the products tab's ترتيب وفلترة menu → «الراكدة». A tap opens the piece's price (needs `products.edit`); the change is logged as «تغيير سعر» with the old and new price and changes nothing else. Tests: `slow-stock.test.ts`, `features/slow-stock/model.test.ts`, `testing/slow-stock-flow.test.tsx`, the permission matrix; speed test 112 ms at most with 30,000 sales. Maestro: `e2e/slow-stock.yaml`, not run yet.

**J6 – Reminders on the iPad while the app is closed** ✅ (built; confirmed by the owner on the Sideloadly install, 2026-11-26)

- `expo-notifications`, **local reminders only** (scheduled on the device, no internet, no Apple push service): an order or repair due or late, a repair or order ready and not collected, a gift date next week, birthdays this morning, the shift-closing hour for an open shift, and the off-device backup reminder.
- Settings → التنبيهات: each kind on or off and the time of day; the lock screen shows no customer phone, and the owner can hide names there.
- **Checked first:** when phase I was planned, reminders were marked not possible with a Sideloadly install. Local reminders don't need Apple's push service, so they should work: the first step builds the `.ipa` with local reminders only (no push entitlement) and the owner installs it with Sideloadly. If it can't be installed or the reminders don't show, J6 moves to Phase 11 (signed builds) and the in-app reminders stay as they are.
- *Done:* `domain/notify.ts` holds the owner's choices (`getNotifyRules`, `setNotifyRules`, `settings.edit`, logged) and works out the week (`planReminders`): each morning at the owner's time (09:00 at first) one reminder per kind: repairs due that day, late, or ready and not collected; orders expected that day (`ordersDueOn`), late, or arrived and not collected; gift dates (all of the coming week today, then each a week before); birthdays that day; the off-device backup once, the first morning it is due; and while a shift is open, its closing time (21:30 at first) each day of the week, and once the morning after it was left open past closing («وردية أمس ما زالت مفتوحة»; owner's decision, 2026-11-17); closing the shift removes them. Three names at most («و2 غيرهن»), or only the count when names are hidden; never a phone. At most 60 (iOS keeps 64). `features/notifications/scheduler.ts` hands them to iOS as local notifications: each system replaces only its own, when it opens, 3 seconds after a change, and every time the app goes to the background. `expo-notifications` is set with `enableRemoteNotifications: false`, so the build has no push entitlement (`aps-environment`), which a Sideloadly install can't carry. Screen: Settings → التنبيهات (owner): the permission (asked only when the owner taps «السماح بالتنبيهات»; when refused, a button to the device's Settings), how many are scheduled, each kind on or off, hide names on the lock screen, the morning and closing times. Tests: `notify.test.ts`, `features/notifications/scheduler.test.ts` and `model.test.ts`, `testing/notifications-flow.test.tsx`, the permission matrix. Maestro: `e2e/notifications.yaml`, not run yet. **Still to do by the owner:** install the next `.ipa` with Sideloadly and check one reminder shows with the app closed; if not, this moves to Phase 11. **Confirmed 2026-11-26 (10.3):** the owner saw a reminder with the app closed on the installed build 3, so reminders stay in this phase.

**J7 – End of the phase**

- Self-check of the whole phase against this plan and real use at the counter (the iPad as the till: refunds, repairs, the reports, the reminders); every new screen at iPad width, upright and sideways.
- Maestro flows for every new screen, ready for 10.0 (no simulator run during the build, as decided).
- Expo's newer patch versions brought in first (`npx expo install --check`: on 2026-11-17 expo-doctor listed 6 packages, among them expo-router, expo-sqlite and expo-file-system), so the one native build has them; then the full checks again.
- The `.ipa` built and installed, then recorded for instant updates (`npm run update:record`).
- *Done so far (2026-11-17):* the six patch versions brought in (`@expo/ui` 58.0.29, `expo` 58.0.26, `expo-file-system` 58.0.14, `expo-router` 58.0.32, `expo-sqlite` 58.0.18, `jest-expo` 58.0.15); `npx expo install --check` is clean and expo-doctor's only failures are the two that need the internet. Full checks pass (1,206 tests), the speed test passes. Maestro flows for every new screen of the phase are in `e2e/` (`staff-returns.yaml` for J2, `repairs.yaml`, `profits.yaml`, `slow-stock.yaml`, `notifications.yaml`), their ids checked against the code; ready for the simulator run, which is not started until the owner says so. **Still to do:** the self-check of the whole phase (when the owner asks), the simulator run, then the `.ipa` build (it carries the new native module `expo-notifications`, so an instant update alone can't bring J6) with the Sideloadly reminder check, and `npm run update:record`.

**Check of the phase (2026-11-17)**, asked by the owner after J7; six things fixed, each with a test first:

1. **An exchange moves only the difference, one way.** The return form asked how the returned piece's money went back and, apart, how the new piece was paid. A card sale exchanged with the difference paid in cash put the new piece's whole price in the expected cash, so the count showed a shortage (which could be charged to the employee). Now the one way chosen for the exchange carries both, so only the difference moves (`exchange.ts`); a sale on credit stays on her account (the return off her debt, the new piece on it). The form shows one choice for an exchange. The shop simulation follows.
2. **Reminders show while the app is open** (a banner), as the iPad is the till and usually open: before, iOS showed them only with the app closed.
3. **الراكدة leaves out what is held for customers** (a deposit hold, a piece bought for an order): it is sold, not slow; and the price of a piece bought for an order is not changed there, as on its form.
4. **A reminder says which system it is from** («الصيانة • المجوهرات»).
5. **With names hidden,** gifts and birthdays read «العدد: 2», not a bare number.
6. **التنبيهات says its settings are for this system alone**, and that each system's reminders are planned again when it is opened.

Also: a speed-test line for planning the week's reminders. Not done in the check: every new screen at iPad width, upright and sideways, waits for the simulator run (the owner's word).

**The keyboard over a field (2026-11-18)**, found by the owner on التنبيهات: tapping a time put the keyboard over it. Five screens used the plain page scroll, which does not move a field clear of the keyboard: التنبيهات, الراكدة (the new price), الإغلاق الربعي (the note), تقرير الوردية (the counted cash) and the emergency code at sign-in. All five now scroll the field above the keyboard, as the forms do. A test reads every screen with a typing field and fails if one does not (the stock count's search, at the top of its page, is left as it is). The simulator run now taps a time on التنبيهات and takes a screenshot with the keyboard open.

Before the simulator run, the tap-through tests were checked against the app: every id and every fixed text they tap or look for exists on its screen; nothing in the app's layout is fixed to the left or right (for Arabic) apart from the logo artwork; no list sits inside another scrolling page.

### Phase K: fixes and owner rules from the full check (2026-11-19 to 2026-11-21, owner approved)

Each fix has a test written first, which failed before the change.

- **K1 (fix 11):** a sale's receipt keeps the sale's pieces, prices and customer for employees; only the design and «hide prices» can change.
- **K2 (fixes 1, 12, 13):** Face ID stays off until the owner switches it on. It never opens a system during a PIN lockout, and an employee's first sign-in on this device never asks for it.
- **K3 (fix 3):** reminders hide customer names on the lock screen until the owner shows them.
- **K4 (rule A):** each employee signs in only to the systems the owner ticks.
- **K5 (rule B):** credit (آجل) needs the owner's 4-digit credit code, for employees only. It covers sales, exchanges, delivering a repair and delivering a deposit order. The code is set and changed by hand in Settings (`code.credit`; hashed, with the PIN lockout). Every use is logged.
- **K6 (rule D):** fixed repair prices, database 16 (`repair_services`, `repair_lines`).
  - The owner lists the services with a price, or «السعر يحدده المالك».
  - Employees tick services and cannot type a price once the list exists.
  - The owner prices the open lines (`repairs.price`). A repair can't be delivered while a line has no price.
  - New A4 repair ticket design (`receipts/templates/repair-ticket.ts`), approved by the owner on 2026-11-21 and now the only ticket. It has the services with their prices, the phone masked for staff, the first photo of the piece and the shop's note. It prints through AirPrint and shares as a PDF (`receipts/repair-ticket-output.ts`).
- **K7:** original invoices, jewelry only (`original_invoices`, `original_invoice_products`).
  - The owner adds a photo or PDF and links it to several pieces.
  - Staff open it with the owner's 4-digit invoice code (`code.invoice`).
  - It can be shown and printed only (an image is fitted on A4), never shared or saved.
  - Every opening is logged and alerts the owner. The files are in the private folder and in backups.
- **K8 (fix 2):** backups are sealed with the owner's backup password.
  - The key is PBKDF2-SHA256 with 100,000 rounds, from a password of at least 8 characters, typed twice.
  - Encryption is AES-256-GCM in 1 MB chunks, each tied to the header, its number and whether it is last. The device's own AES (expo-crypto) does the work, and it is already in the installed build.
  - Files keep their `.db` name. Copies leave the device only sealed. Restore asks for the password.
  - Changing the password seals the existing backups again.
  - Measured: sealing and opening 40 MB takes about 2 s in the tests.
- **K9 small fixes:**
  - 6: the WhatsApp grace is now 1 minute. It is only given to leaving within 5 s of SALFORD opening the other app, and only once.
  - 7: an employee's open shift report hides the expected cash, on the screen and in the PDF.
  - 14: typing (an iPad keyboard) counts as activity for the idle lock (`lib/typing.ts`).
  - 15: a staff change is written in both systems' logs. The other system writes it when it next opens, under the person who made it.
  - 16: an employee who may not see phones is told «مسجل مسبقاً لزبون آخر», without the name.
  - 17: a damaged PIN record counts as a wrong PIN.
- **K10: the owner's emergency password and PIN resets (owner's decision, 2026-11-21; done).**
  - **The emergency password:** the owner chooses it; it replaces the 12-digit random code.
    - Rules: at least 10 characters, with at least one letter and one digit; letters and digits only. English or Arabic letters; Arabic digits are read as 0-9; ends trimmed. Capital and small letters count as the same.
    - Refused: one character run or repeat for both letters and digits («abc123», «aaaa1111»), fewer than 5 different characters, «salford» or «password» and similar words. A PIN or a phone number can't be one, because it has no letter.
    - Setting it: الموظفون → «كلمة سر الطوارئ». The owner's PIN (or Face ID) first, then typed twice. It is never shown or logged.
    - Storage: a PBKDF2 hash in the Keychain, with the PIN lockout (5 tries, then a wait that doubles).
    - The old 12-digit code keeps working until the password is set. Until then, الموظفون asks for it.
    - Code: `security/pin.ts` (`emergencyPasswordProblem`, `setEmergencyPassword`, `emergencyKind`), `features/staff/actions.ts` (`emergencyPasswordFlow`).
  - **Point 1:** after 3 wrong PINs (or during a lockout), «نسيت الرمز؟» stands out, with a line saying what to do. The owner is told to use the emergency password; an employee is told to ask the owner.
  - **Point 3:** an employee who forgot their PIN taps «نسيت الرمز؟» on their own sign-in screen. The owner approves with the owner's PIN (or Face ID), then the employee chooses a new PIN at once. Their own PIN can't approve it.
  - **Point 4:** every use of the emergency password, every wrong emergency password, and every employee PIN reset is logged (`pin.emergency`, `pin.emergency.wrong`, `pin.reset`). Each use and each reset is an owner alert («استُخدمت كلمة سر الطوارئ», «أعاد المالك رمز سارة»). Wrong emergency passwords count toward the wrong-PIN alert.
  - **Point 5:** the emergency password also opens sealed backups.
    - Backups sealed from now on carry a second lock: the file's key, sealed (AES-GCM) with a key made from the emergency password (PBKDF2, 100,000 rounds). This is the version 2 header in `backup/seal.ts`, and the lock is tied to the file's salt.
    - Setting or changing the emergency password seals the backups already on the device again with the new lock, in both systems. The old emergency password no longer opens them.
    - At restore, the password typed may be either the backup password or the emergency password. Version 1 files still open as before.
  - **Tests:** the vault, the seal format, the store (another device, a new emergency password), the staff flow and screen, sign-in (password, point 1, point 3), and the alerts. The Maestro flow `e2e/emergency-password.yaml` is ready and not run.
  - Ships in the phase K `.ipa`, with the rest of phase K (not as an instant update).
- **Phase K check (owner's decision, 2026-11-21; done):** a read-only check of K1 to K10 found the points below; the owner asked for all of them.
  - **Names on the lock screen:** the app before phase K saved «show names» with every reminder setting, even when only the time was changed. Database 16 hides names once on every device; the owner can show them again in التنبيهات.
  - **Rule A on the other device:** the staff list sent by AirDrop now carries the systems ticked for each person, also for people already on the other device. A list from an older app changes no one's systems.
  - **Both logs:** a use of the emergency password, a wrong emergency password and an employee's PIN reset are written in both systems' logs and alerts, like staff changes («... (في نظام المجوهرات)»).
  - **Manual receipts are the owner's** (`receipts.manual`, not given to employees). An employee prints and restyles the receipts of sales and deposits, and can't make a receipt by hand or change the pieces, prices or customer of any receipt. «إيصال جديد» is hidden for employees.
  - **The emergency password reminder:** «اختر كلمة سر الطوارئ» on the owner's dashboard until it is chosen on this device.
  - **Small fixes:**
    - Opening an original invoice is reading: it works while the device clock is behind. Adding or changing one is still refused then.
    - The repair ticket lists the services in the order they were ticked, and reads the repair once, not on every redraw.
    - A staff or emergency line waiting for the other system's log is kept if writing it fails, and written at the next opening.
    - If the emergency password is saved but the backups' second lock can't be added, the owner is told the password works and to choose it again later.
    - A deposit is taken while a service waits for the owner's price. The owner's price can't be under what was paid.
- Rule C (cash out): kept as it is (owner's decision).
- **Still to do:** a new `.ipa`. No new native module is added, but database 16 always ships in a new `.ipa`, never as an instant update. The build is a CI run after the phase K check (run 193 was before it). After it, install with Sideloadly on both devices and run `npm run update:record`. The simulator run waits for the owner's word.
- **For the owner:**
  - Install the new `.ipa` on both devices first: an older app can't open the new backups (version 2).
  - The codes and passwords are kept on each device, never copied: set the credit code, the invoice code, the backup password and the emergency password on both devices. A device without the emergency password has no way back if the PIN is forgotten.
  - List the repair services.
  - After choosing the emergency password, copy a new backup off the device: backups made before it have no second lock and open only with the backup password.
  - The backup password and the emergency password can't be recovered. A sealed backup opens with either one; without both, it can't be opened.

### Phase L: staff motivation (2026-11-26, owner approved)

The owner chose: one monthly target for everyone, a ranking the staff can see, a bonus on slow pieces added to the employee's account, and a monthly staff report. No commission percentage.

- [x] **L0 Database 17:**
  - pieces get a `bonus` (none until the owner sets one; 0 is refused);
  - sale lines keep the `bonus` each piece earned at checkout (0 for the owner, and for old sales);
  - the employee account takes three new kinds of line: `bonus` (a month's bonus, owed by the shop), `bonus_back` (a month whose returns took back more than was earned) and `payout` (the owner paid the employee). Each month's bonus goes in once per person (a unique index). Every old line, its id and the id counter are kept.
- [x] **L1 The monthly target and the ranking:**
  - the owner sets one amount for every employee in الموظفون → «الأهداف والمكافآت» (empty or 0: no target);
  - what counts is the employee's sales in the month less the returns of their sales in that month;
  - the employee's home shows: % of the target with a bar, what is left, days left, and what a day needs. Reaching it shows «تحقق الهدف! عمل رائع» with a haptic, once a month on each device;
  - the ranking: every employee of the system, best first, by % of the target only, never anyone else's amounts; the best seller is marked «الأفضل». The owner's own sales are not in it. (Planned for the sign-in screen; it is on the employee's home instead, which only signed-in staff see.)
- [x] **L2 The bonus on slow pieces:**
  - slow means no sale for 90 days (the bonus stops by itself when the last piece goes). In Products → الراكدة, the owner taps a piece unsold 90 days or more and chooses «مكافأة للموظف على كل قطعة تُباع» (the suggested amount first, 20 د.ل unless changed in «الأهداف والمكافآت»). A list at the top shows every piece with a bonus, to change or stop it;
  - the sale screen shows «مكافأة +X» on those pieces;
  - an employee earns the bonus on each piece sold, as it was at that moment: changing or stopping it later never changes what was earned. The owner never earns it;
  - a return takes the piece's bonus back, in the month of the return (like the target);
  - the employee's home shows this month's bonus so far (earned, taken back, net);
  - after the month ends, the owner adds it to the accounts from «تقرير الموظفين» (once per person). The account then shows «له من المكافآت», and the owner records «دفع المكافآت للموظف» when paid (see the check below);
  - the dashboard reminds the owner while an ended month's bonuses aren't added.
- [x] **L3 The monthly staff report** (Management → المال → «تقرير الموظفين», the owner only): any month back; each person's net sales, % of the target, sales and pieces, average sale, returns, discounts, new customers and bonus (in the account or not yet), best first; the button to add an ended month's bonuses; print or share as a PDF.
- [x] Tests: database 17, the rules (target, ranking, bonus earned and returned, adding once, paying out, who may do what), the employee's home, the owner's screens, and the speed test (under 30 ms with 30,000 sales).
- [x] **Phase L check (2026-11-26), owner's answers:** staff sell only on the iPad, so one device holds their sales, targets and accounts (no change); the ranking keeps the %; the bonus is kept apart from what an employee owes; paying a bonus asks whether the cash came from the drawer.
  - **The bonus kept apart:** the account has two parts, «عليه» (returns charged, shift shortages, less repayments and waives) and «له من المكافآت» (bonuses added, less bonuses taken back and payouts). Neither pays the other. If returns took back more than was paid, the bonus part shows it as taken from the next bonuses. The staff list and the employee's home show both apart.
  - **Paying:** never more than the shop owes in bonuses. The owner is asked «من الدرج؟»: yes takes the cash out of the open shift on the device (the owner's own, else the employee's), so the count stays right; no shift open, it is refused and nothing is paid.
  - **Fixes:** the celebration is marked by the employee's id, not the name (two names of the same length shared one mark); 0 as a bonus is refused with a message; days are counted in Arabic («21 يوماً», «يومين», «آخر يوم من الشهر»); each account line says «عليه / له / خُصم من …» instead of +/−; the dashboard reminds the owner of every ended month not added, not only last month, and opens the report on the oldest; a piece's bonus stops by itself when its last piece goes (the sale that took it still earns it), so new stock doesn't carry it.
  - **Simulator flow:** `e2e/staff-goals.yaml` (the target, the report) is written and not run.
- **Still to do:** a new `.ipa` (database 17 ships only in a new `.ipa`, never as an instant update), then `npm run update:record`. The simulator run waits for the owner's word.

### Full check before phase 10 (2026-11-26, owner approved "do all")

After phase L was merged, the whole app was checked again: every test, the speed test, a heavier load, every screen against the simulator flows, and the time the simulator run takes. Nothing was changed before the owner's word.

- **Tests:** all 1,352 pass; the speed test's 108 timings are all inside their targets (slowest: restoring a backup, 2.2 of 3 seconds at 30,000 sales).
- **Heavy load (not kept in the repo):** 5,000 pieces, 100,000 sales, 20,000 customers. Every screen stays fast except restoring a backup, 8.9 seconds (the screen says «جارٍ الاستعادة… قد يستغرق ذلك دقيقة» while it works), and the customer list with VIP and spending, 353 ms (target 333) at 20,000 customers. Both are kept as they are.
- **Fixed, the supplier purchase screen:** «تم الشراء من المورد» (`order-buy`) is now refused to an employee opening it by a link («للمالك فقط»), like the other owner screens; saving was already refused.
- **Fixed, screens no simulator flow opened:** eight screens had Jest tests only. Steps were added to the flows that already reach them: the employee's account with a repayment (staff-shift), the stock sheet with a reason, the original invoices and the photo viewer (products), adding with quantity and price by a long press (sale), a second payment on a deposit order (deposit-order), a return's details (management), and the message sender page, opened by its link (marketing; its sending is covered by Jest).
- **Fixed, the simulator run's time:** run 75 took 242 of the iPad's 275 minutes for 40 flows; there are 42 now, with more steps. The app is built once (`build` job) and shared; each device runs in two halves on machines side by side (`scripts/flow-parts.mjs` splits the flows by length, every flow in exactly one half, tested in Jest). The simulator is given 5 minutes to settle after booting, since it no longer boots during the build.
- **Duplicate builds stopped:** .ipa runs 201 and 202 (the same code as 203, built from main after the merge) were cancelled.
- **Phase 10 and 11 checked step by step (owner's request, 2026-11-26):**
  - 10.0 asks for screenshots upright and sideways, the employee's auto-lock warning, and returns refused and overridden; none had a flow. Added: `ipad-sideways.yaml` (the iPad turned sideways on home, sale with the cart, products, receipts and Management; the iPhone app is upright only, so on iPhone it does nothing; the iPad is turned upright again even if a step fails), `staff-auto-lock.yaml` (the shortest times, 3 minutes with the warning 1 before: the banner, then the lock), and in `staff-returns.yaml` a condition answered «لا»: «المرتجع مرفوض», then «موافقة المالك» with the owner's PIN. 44 flows, 22 in each half.
  - 10.1 asks that the test-only screens be absent. The test data was never reachable in the app, but the design gallery was in every build, the owner's too. It now opens only in the simulator build (`EXPO_PUBLIC_TEST_SCREENS=1`, read when the app is built; tested in Jest); in the owner's app its link opens the start screen.
  - 10.1 to 10.3 are otherwise ready: version 1.0.0 is set (the build number goes up in 10.1), instant updates point at the production channel, and the last .ipa recorded for them is from 2026-11-18 (database 15), so the 10.1 .ipa is installed and recorded before any instant update. 10.2 and 10.4 are the owner's steps.
  - Phase 11 waits for the owner's Apple Developer account; nothing in it can start before.
- **Checked, no change:** every screen has the retry screen; the new «تقرير الموظفين» row keeps the menu's last rows reachable on iPad and iPhone; staff-shift, the staff sign-up steps, sign-in names and the two flows never run yet (emergency-password, staff-goals) match the app step by step.

### Phase 10: switching over

- **10.0** **NEW** Full test of the whole app, before switching over and before the Apple Developer steps (owner's decision, 2026-11-12):
  - the simulator tap-through tests (Maestro) and screenshots on an iPhone and an iPad, upright and sideways, including every staff feature of phases S1 to S6 (signing in as owner and as employee, what an employee can't see, the auto-lock warning, discounts and approvals, returns refused and overridden, a full shift); I fix what fails and every layout problem the screenshots show;
  - a complete test list for you: every screen and action of both systems, as owner and as employee, step by step, to tick off on your iPhone and iPad.
  - **Run 76 (2026-11-26), first full run, three of four parts read (iPhone part 2 still running):** iPhone part 1 20 of 22 passed, iPad part 1 20 of 22, iPad part 2 20 of 22. All five failures were the test robot, not the app, fixed in the flows: `deposit-order` (both devices) typed the part payment after the 500 already in the amount box, so the app rightly refused 500100: the box is now cleared first; `staff-auto-lock` and `emergency-password` looked for a row's value alone, but a row reads as one label («يُقفل بعد عدم الاستخدام، 3 دقائق»), and the scroll back to «إضافة موظف» looked for the row that only exists once there is an employee; `ipad-sideways` waited for the sales summary on an empty history (nothing is sold in that flow): it now waits for «لا توجد مبيعات بعد»; `credit-checkout` (iPhone) checked «لا ديون» without scrolling to it below the customer card. All 269 screenshots read: no layout problem upright or sideways on either device. One thing to confirm: the iPad receipt preview beside the list was still white when its picture was taken; `receipts.yaml` now waits for the receipt's own words inside the preview before the picture, so the next run shows whether it is only slow to draw.
  - **iPhone part 2 (run 76):** 20 of 22 after its automatic retry (the Maestro driver stopped once and the cut-off flows ran again and passed). `staff-auto-lock` was the same as on iPad (already fixed); two more were iPhone-only scrolling: `customer-credit` checked «له رصيد» below the customer card without scrolling, and `emergency-password` tapped the emergency row while it was still below the screen, so the tap landed on the tab bar (المنتجات). Both now scroll the row on screen first.
  - **Run 77 (the 7 fixed flows, 2026-11-26):** iPad 6 of 7 passed. `staff-auto-lock` showed the warning after 2 minutes (picture kept), but its single 2-minute wait for the lock gave up after about 10 seconds while the countdown was still running; it now waits in 10-second steps (at most 15). The iPad receipt preview beside the list: the test found the receipt's own words («Receipt No:») inside the preview, so the page is there, yet the simulator's picture of it is still white, which is how the simulator captures web pages; the owner's test list asks to confirm it on the iPad.
  - **Run 77 iPhone and run 78 (auto-lock only):** every other fixed flow passed on the iPhone too. `staff-auto-lock` again showed the warning on both devices, but with the countdown on screen each short wait ended after about 3 seconds whatever its timeout, so 15 tries covered under a minute; now up to 80 tries (at least 3 minutes).
  - **Run 79: 10.0's simulator part done (2026-11-26).** `staff-auto-lock` passed on iPhone and iPad: the warning after 2 minutes, then the lock to «من يستخدم النظام؟» with سارة on it. All 44 flows have now passed on both devices across runs 76 to 79, every failure was the test robot (none in the app), and the 269 screenshots showed no layout problem upright or sideways. Left for the owner on the devices: the test list below, including the iPad receipt preview (step 7.1).
  - **The owner's test list:** `docs/OWNER_TEST_LIST.md`, 18 sections (first start and PINs, the emergency password, employees and what they cannot do, products, selling, receipts, customers and loyalty, returns, orders and repairs, the shift, money and reports, marketing and reminders, the stock count, backups, settings and offline, iPad sideways and Split View, Arabic and large text), each step with what should happen and a box for the iPhone and one for the iPad.
  - The simulator workflow can now be started for named flows only (the «flows» box when starting it by hand, e.g. `deposit-order staff-auto-lock`): they all run on part 1 of each device, so the six fixed flows are checked in well under an hour instead of a full four-hour run. Empty runs every flow as before.
- **10.1** Release build, version 1.0.0:
  - version 1.0.0, a new build number, the test-only screens (component gallery, test data) confirmed absent;
  - speed test and the full checks once more; the `.ipa` installed on both devices and recorded for instant updates;
  - the Expo Go preview retired (the installed app is the only way to test from here).
  - **Started 2026-11-26:** build number 3 (the `.ipa` installed before was build 2; the version was already 1.0.0), held by `release-build.test.ts`, which also checks that the `.ipa` build never sets the switch for the component gallery (only the simulator build does; without it the gallery's link opens the home screen, and the test data is not in the app at all). The full checks (1,361 tests), the speed test (3 of 3) and expo-doctor (only the 2 known network checks) pass. The `.ipa` is built from this branch for the owner to install on both devices; once installed, `npm run update:record` records it so instant updates reach it.
  - **Done 2026-11-26:** the owner installed build 3 on the iPhone and the iPad. Recorded in `updates/installed-build.json` (commit dc1385b, database 17, fingerprint 5505fe86…); production updates now reach it. The Expo Go preview is retired: no more previews are published (`mobile/AGENTS.md`), the installed app is the only way to test. Next: 10.2, the owner sets up both PINs and enters the products and brands.
  - The pull request's fast checks once stopped `seal.test.ts` (sealing a 40 MB backup) at Jest's default 5 seconds on a slow machine, before the test's own 20-second limit could decide; it now has 30 seconds, so its own limit counts.
- **10.2** You set up both PINs and enter your products and brands (the new app starts empty, as decided). Then the first backup, copied to the other device.
  - **Done 2026-11-26** (owner): both PINs and the emergency password set, products and brands entered, the first backup made and copied to the other device. Next: 10.3, a few days of real use.
- **10.3** A few days of real use with the current app still installed. What you find is fixed and sent as instant updates (or a new `.ipa` when native).
  - **Done 2026-11-26** (owner): real use on build 3 with nothing to fix. The two checks the simulator could not make pass on the devices: the iPad receipt preview draws the A4 page (step 7.1 of the owner's list; the white simulator screenshot was only the capture), and a reminder appears with the app closed (J6). No instant update was needed.
- **10.4** Delete the old app, only after a fresh backup has been copied off the device.
  - The owner's own step, whenever ready: make a fresh backup, copy it to the other device, check it shows there, then delete the old app. Nothing in the new app depends on it.
  - **Done 2026-11-26** (owner): the old app is deleted, after a fresh backup was copied off. **Phase 10 is done.** Phase 11 waits for the Apple Developer account.
- **10.5** **Done by the owner (2026-11-16):** the old SwiftUI app was removed from the repository (its folders, `codemagic.yaml`, `README_AR.md` and its build workflow); its code stays in the history, and only the Expo app is built now.

### Phase M: Faster daily work, iPad first

Asked for by the owner on 2026-12-24 after a study of the whole app. The shop sells mainly on the iPad, so device sync stays out and each screen is designed for the iPad first.

- **M1 Small fixes** (built 2026-12-24; no database or native change). M1, M2 and M3 were sent to the installed app as one instant update on 2026-12-24 with the owner's OK:
  - **M1.1 Search:** every search finds a word however it is written (أ إ آ ا, ة ه, ى ي, tashkeel) and in any order (`src/lib/search.ts`). Customer suggestions prefer the words as typed. A phone typed in small groups still finds nobody for someone who may not see the numbers.
  - **M1.2 Exchange:** the return form asks «إرجاع المبلغ» or «استبدال بقطعة أخرى» first; the new piece is picked in the form, and the open cart is used only when its button is pressed. The difference shows beside the new piece and counts a smaller refund typed by the owner.
  - **M1.3 Reading order and switching:** a line with Arabic in it is always read from the right, even when it starts with a code or brand; + and − are on the same sides in the cart and the product form; «التبديل إلى …» opens the other system's PIN at once and locks the one left.
  - **M1.4 Half-filled forms:** a new piece, design, order, repair, customer or a checkout open when the app locks is given back when the same person opens it again, for 12 hours (`src/state/drafts.ts`). Not kept: edits (an old stock or price could overwrite a newer one), photos, and a form closed by hand. A checkout comes back only for the same cart.
- **M2 iPad checkout in the cart panel** (design approved, built 2026-12-24; no database or native change): the whole sale stays in the panel beside the products: cart, payment (cash received gives the change), customer (one search by phone or name), note or gift, sold with print and share (`src/features/sale/sale-panel.tsx`, `sold-panel.tsx`, `use-checkout.ts`). A piece tapped while paying goes back to the cart; a piece tapped after a sale starts the next one. iPhone and the delivery of a deposit order keep the checkout sheet. The drawn «واتساب» button is «مشاركة»: iOS cannot hand a PDF straight to a WhatsApp number.
- **M3 Home, tabs and customers** (design approved, built 2026-12-24; no database or native change): iPad's home on one screen (`src/screens/home-wide.tsx`): small logo in the corner, four shortcuts and +, today, the shift with its drawer, the month, and one list «المطلوب اليوم» with a button per row (`src/features/dashboard/todo.ts`). The profit is hidden until «إظهار الربح». The chart, breakdowns, latest sales and stock are in «تفاصيل الشهر» (also in Management). The tab «الإيصالات» became «الزبائن»; receipts are in Management under المبيعات. iPhone's home is unchanged.
  - The simulator flows were updated for M2 and M3 but not run yet; the screens were checked with Jest and with pictures drawn in a browser from the app's own code, not on a device.
- **M4 Split payment, receiving stock, barcodes** (designs approved, built 2026-12-24; database 18, the native library `expo-camera` and a change in the app's own keyboard module, so only a new `.ipa`, build 4, brings it):
  - **M4.1 Split payment:** one sale paid with any mix of cash, card, transfer and credit (`sale_payments`, `src/domain/payment-parts.ts`). A credit part needs a customer and only it becomes a debt; only the cash part counts in the drawer. A return takes the money off the credit part first, then gives back the ways it was paid, never more than each.
  - **M4.2 Receiving stock** (Products → the box → «استلام بضاعة», owner only): one page for a delivery: pieces, quantities, costs in د.ل or $, supplier, invoice number and photo; one press adds all of it (`src/domain/deliveries.ts`). The new cost replaces the piece's cost (owner's choice); an empty cost keeps the old one. Unsaved work is kept when the page is left or the app locks. The supplier's invoice photo is in the original invoices for the owner alone (jewelry only: scarves have no original invoices).
  - **M4.3 Scanning:** a Bluetooth scanner (read by the place of the keys, so the iPad's keyboard language does not matter: `modules/key-commands`, `src/lib/scan-keys.ts`) or the camera, in the sale, receiving and labels pages. What a scanner types into the field in use is taken out again (`src/lib/typing.ts`). A factory's barcode is linked to its piece once, from the receiving page, and removed in the stock sheet.
  - **M4.4 Labels** (Products → the box → «طباعة الملصقات»): name, price (shown or hidden) and the piece's own code as Code 128, on A4 stickers (24 of 70 × 37 mm a sheet) or a label printer (50 × 25 mm). iPadOS prints to AirPrint printers only. Every label drawn at 203 and 300 dpi was read back by a barcode reader; no real scanner, camera or printer was tried.
  - **Fixed on the way:** restoring a backup left out the original invoices, the list of repair services and the services ticked on repairs, although the backup files hold them. A test now fails if any table is left out.
  - **Checks:** all tests, the speed test (3 of 3); expo-doctor's one failure is newer patch versions, left as they are. `e2e/split-payment.yaml` and `e2e/receive-stock.yaml` are written, not run. Build 4 (CI run 51521450699) installed by the owner on 2026-12-24 and recorded for instant updates.
- **M5 Newer library versions** (owner approved, 2026-12-24): the 19 packages Expo listed, no app code changed: `expo` 58.1.5, `expo-router` 58.1.2, `@expo/ui` 58.2.1, `react-native` 0.88.2, `react-native-screens` 4.31.0, `react-native-worklets` 0.13.3, and patch versions of 13 others. The Expo notes were read against the code; the notes of React Native, screens and worklets could not be opened from the work environment. Useful here: sharing twice no longer crashes the iPad, and reading the reminder permission no longer holds up the secure store. They need a new `.ipa`, build 5; until the owner installs it, `updates/installed-build.json` stays at build 4 and an instant update from this code is refused.

### Phase 11: Apple Developer account and the App Store

Once the build (Phases 0 to 10) is finished, the owner gets the Apple Developer account ($99 a year) and the project ends by putting the app on the App Store (owner's decision, 2026-11-11). This replaces the old "Later" list; its step numbers are kept in brackets. All **NEW**:

- **11.1 The account:** the owner creates it; the app's ID (`com.salford.pos`) and name ("SALFORD POS") are reserved in App Store Connect. If another developer already holds either, a close one is chosen before anything else.
- **11.2 Signed builds** (L1): GitHub Actions signs each build and uploads it to App Store Connect. The signing keys are kept as GitHub secrets, never in the repository.
- **11.3 TestFlight on both devices** (L5), replacing Sideloadly. Before switching, a copy is made off each device; if the data doesn't carry over to the signed app, the copy is restored. The PINs are set again, as the signed app has its own secure storage.
- **11.4 iCloud backup** (L2) and **choosing where each backup goes** (L3: device only, iCloud only, or both). Owner's choice of iCloud Drive or private iCloud storage.
- **11.5 Stronger file protection** (L4): the data stays locked while the device is locked.
- **11.6 Final polish for the App Store:**
  - store icon, screenshots for iPhone and iPad, Arabic name, subtitle, description and keywords;
  - App Privacy: "no data collected"; a privacy policy and support page (a simple free page);
  - review notes for Apple (how to create the two PINs and try the app);
  - other companies' brand names kept out of the listing and screenshots;
  - a last full tap-through test run and screenshots on iPhone and iPad.
- **11.7 Submit** (L7): public on the App Store, or unlisted (found only through its link), owner's choice. Anything Apple's review asks for is fixed and resubmitted.
- **11.8 After approval:** native changes go out as App Store updates; fixes to the app's code as instant updates (8.0a), within Apple's rules.

Instant updates (L6) were already moved to Phase 8 (8.0a).

## 5. Summary

|                       | Count                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Current features kept | All. Nothing is removed.                                                                                                                                                                                                                                                                                                                                                                  |
| New features          | 17: iPad layout, automatic backups and reminder, archived products, one sale per checkout, stock reasons, stock filters and sorting, long-press add, receipt item reordering, receipt filters, payment-method and top-product breakdowns, cash vs credit today, appearance setting, no default PIN, remembering the last system, keyboard shortcuts, animations and haptics, Liquid Glass |
| New under the hood    | SQLite database, money as whole dirhams, automatic tests, tap-through tests with screenshots                                                                                                                                                                                                                                                                                              |

## 6. Decisions on record

- Rebuild in `mobile/` in this repository, next to the SwiftUI app.
- New app, starts empty; no data migration.
- iOS only (iPhone and iPad), minimum iOS 26.0; no Android; no device sync.
- Unsigned `.ipa` from GitHub Actions, installed with Sideloadly.
- Previews in Expo Go through the owner's Expo account. Until Phase 7 only Expo Go-compatible libraries were used; since the Phase 7 review Expo Go is preferred but no longer a rule (see section 2).
- Backups on the device only; iCloud backup postponed to Phase 11 (11.4).
- The owner merges every pull request.
- Keep every receipt template; digits 0-9 only. The Swarovski London design is not rebuilt as it was: it copied a Swarovski store's name, address, phone and thanks, which makes it a receipt from a real company that did not make the sale. Its place is SALFORD's own receipt for the Swarovski pieces it sells (owner to confirm in Phase 6).
- After every step or task: test, check, push to the pull request.
- Database: plain SQL instead of Drizzle, so every rule is tested against a real SQLite database with the exact SQL the app runs.
- Design approved: Mix B + C with the centred logo, light and dark (`docs/DESIGN.md`). Logos redrawn as lettering.
- Everything kept up to date: newest stable Xcode on `macos-26`, latest GitHub Actions, Node LTS, and the newest package versions the Expo SDK supports.
- The old SwiftUI app keeps its minimum iOS 16 (no effect on the owner's devices; it is being replaced).
- PINs: 8 digits, salted SHA-256 in the Keychain (this device only, never backed up). Easy PINs (one digit repeated, straight runs) are refused. First-launch setup only asks for a system that has no PIN yet, so an interrupted setup can't be used to replace a saved PIN.
- Locking: going to the background locks; the app switcher and the Face ID prompt only hide the screen behind the logos. The start screen always locks, so entering any system needs its PIN (or Face ID for jewelry).
- The design gallery is opened only by its link (`salfordpos://gallery`), not from the start screen.
- End of every phase (owner's rule): before the phase is handed over, Claude re-checks the whole phase against this plan and against how the app is really used, and fixes or adds anything missed or done wrong, without waiting to be asked (as with the exchange-rate editor in Phase 4). What was found is listed in the pull request.
- Testing: every push runs the fast checks (types, lint, unit and screen tests) and builds the `.ipa`; Claude publishes the Expo Go preview each phase. The owner tests on the iPhone and iPad and reports what needs fixing. No simulator runs during the build (owner's decision, 2026-11-12): the simulator tap-through and screenshots, and the owner's full test list, are step 10.0.
- Photos: taken or chosen, resized to at most 1600 px, kept in the app's own folder per system (only the file name is in the database). A photo file is deleted only when no product, scarf size or brand shows it.
- A cost entered in dollars keeps the rate it was bought at; editing a piece reprices it only when the dollar cost itself changes.
- iPad: the list is on the leading side (the right, in Arabic, as in iOS's own apps) and the open piece beside it.
- Face ID works only in the installed `.ipa`: Expo Go cannot use Face ID on iOS (Expo's own limitation). In Expo Go the login says so and the PIN is used; in the app, a failed or blocked Face ID says why.
- The exchange-rate editor is on the dashboard from Phase 4 (tap "سعر الصرف"), because dollar costs need the real rate; Phase 7 adds it to Settings too.
- Selling: while a sale is open, the cart bar sits above the tabs on iPhone (the iOS 26 tab bar accessory, as in Apple Music) and the Sale tab shows the number of pieces; on iPad the cart is always beside the products, on the right. The cart is kept until checkout, also while the app is locked; fully closing the app empties it (nothing is sold until checkout).
- Sets management (create, edit, delete; item 7.7) was brought forward into Phase 5 so a set can be sold and tested now. It is under Management → Sets and from the sets button on the sale screen.
- After checkout the success screen shows the total and the receipt number; "الإيصال" opens the receipt studio to print, share or edit it.
- Receipts: printing makes an A6 PDF (105 × 148 mm, the shop's receipt paper, with narrower side margins and tighter spacing so a usual receipt fits on one sheet); sharing and Files use A4. Both run edge to edge: every size is a fraction of the paper's width, so the receipt fills the page whatever scale iOS prints at. Printing or sharing saves the receipt first, so the PDF has its number. iOS's web printing cannot put "page 1 / 2" on each page; instead each continued page repeats the table header with the receipt number. Saved PDFs go to the app's Receipts folder (Files → On My iPhone/iPad → SALFORD POS → Receipts); in Expo Go they stay inside Expo Go.
- Management (Phase 7): the hub is grouped (sales, customers, money, catalogue, app). Changing a PIN asks for the current PIN first (wrong attempts count towards the lockout). Appearance (automatic, light, dark) applies to the whole app, native parts included. The monthly comparison is drawn with plain bars (no chart library) and offers 3, 6 or 12 months; Phase 8 decides the dashboard's charts.
- Backups (Phase 7; from Phase 8 as copies of the database file, see 8.0g): saved on the device as JSON, last 10 per system, by hand, and automatically when the app goes to the background, when the system is locked or switched (skipped when nothing changed). These copies hold the data; the photos stay in the app's folder. A copy made to leave the device (AirDrop, Files, a computer) is one file with the data and the photos. Restoring checks the file, shows what it holds, asks, and saves a safety copy first (restorable). The reminder shows after 7 days without a copy off the device (before any copy, counted from the first backup).
- Keeping the data out of the device's own iCloud backup needs one iOS setting that no Expo library offers, so the app has one small module of its own (`mobile/modules/backup-exclusion`, Swift). It runs in the installed `.ipa` only; Expo Go does not have it and the app works there without it. It is the app's only native code.

- Review of Phases 0 to 7 (2026-11-11), approved by the owner, without changing how the app works:
  - **Fixes**, done first in Phase 8 (8.0b to 8.0e): the live data hidden from the Files app; long lists loaded as you scroll; the tab bar kept inside Management; the iPad layout planned by type of screen (list with details beside it, cards filling the width, forms as windows).
  - **Plan changes:** the speed test moved to Phase 8 (8.0l); no chart library: the dashboard draws its own bars, with tap-to-see the day's total and breakdowns as ranked rows, and the first Phase 8 preview compares them with Apple's own charts; the missing tap-through tests written in Phase 8 (8.0f); this document brought up to date.
  - **Way of working:** a screenshot run on iPhone and iPad at the end of every phase (replaced on 2026-11-12: all simulator runs moved to step 10.0); Expo Go no longer limits the choice of libraries (a native library only when clearly better, after asking).
  - **Instant updates** (L6) brought forward to the first step of Phase 8 (8.0a): they don't need the developer account. Updates go to the installed app only with the owner's OK; offline use is unchanged.
- After the Phase 8 test (2026-11-12): the backup picker accepts every file (iOS has no type for ".db"); one automatic backup per hour plus the newest of each of the last 7 days; date-first backup names; a new home screen and photo cards for products on iPad, sent as an instant update. Opening a backup straight from AirDrop or Files ("Open in SALFORD") was offered and declined: a backup is restored from Backup → Restore.
- Full review (2026-11-12), all approved by the owner: a quick second tap can no longer save twice (sale, payment, expense, product, return, receipt); the open cart is kept across iOS closing the app; the database signals every change so screens can't miss a refresh; a weekly database check shown on the home screen; PINs stored with PBKDF2; the receipt preview runs no scripts; archived pieces can be brought back from Management; a note when a piece is priced below its cost; the biggest files split and leftover code removed.
- Home screen like the old app (owner's request, 2026-11-12), in both systems: three shortcuts at the top (بيعة جديدة, إيصال جديد, قطعة جديدة / تصميم جديد) and "ملخص الشهر" with a calendar chip for the month and four tiles (صافي المبيعات, ربح المبيعات with the margin, المصاريف والمرتجعات, صافي الربح in dollars), each with a dot comparing with the month before.
- Staff (2026-11-12): owner and employees with their own PINs, permissions, returns within 24 hours with conditions and a photo, discount limits per piece and per sale, shifts and cash count, an activity log, alerts, stock count; planned as phases S1 to S6 before Phase 10 (see the staff phases).
- Offline: the app works fully without the internet, and every phase's self-check confirms nothing new needs it.
- Long-life review (2026-11-11), approved by the owner: backups become copies of the database file, written safely and checked (8.0g); the copy off the device is handled one photo at a time (8.0h); database upgrades are made safe and ship only in a new `.ipa` (8.0i); restore saves its safety copy first (8.0j); errors show a retry screen and go to a log on the device (8.0k); the speed test also runs with 30,000 sales (8.0l). Standing practice: Sideloadly's automatic refresh, one Expo SDK upgrade a year, the repository kept public (section 2).
- Owner (2026-11-11): re-signing every 7 days is mandatory until the developer account, and the yearly Expo SDK upgrade is accepted. Once the build is finished the owner gets the Apple Developer account, and the project ends with Phase 11: TestFlight, iCloud backup, final polish and submitting to the App Store (no longer optional).

- Phase 8 (built, owner to test): instant updates need one new `.ipa` (build 2) before they reach the devices; after installing it, it is recorded with `npm run update:record`. Backups are now copies of the database file (`.db`); `.json` backups from before still restore. A restore keeps sale and receipt numbers from ever repeating, also from an older backup (found while testing 8.0g). The speed test is `npm run speed`: with 2,000 products and 30,000 sales every screen reads in under 25 ms on a computer (Customers and Debts were changed to one query for all balances). The dashboard's daily chart has a temporary switch to Apple's charts so the owner can choose; the other one is removed afterwards. Errors are kept in a log on the device (Settings → سجل الأخطاء).

Status: Phases 0 to 9 are merged, with the full review and the new home screen. Staff phases S1 to S6 (accounts, permissions, the activity log and the clock guard, discounts, approvals, returns, the employee's account, shifts and the cash count, alerts, the stock count, device protection) are merged. The fixes from the full audit after S6 (database 7), the review fixes and the end-of-day summary (R4, database 8), and the owner's phases F, G and H (loyalty, customers, rewards, birthdays; databases 9 to 11) are merged. Phase I (deposit orders, card B, marketing; database 12), Phase J (refund method, repairs, slow stock, reminders; databases 13 to 15), Phase K (owner rules, encrypted backups, the emergency password; database 16) and Phase L (staff target, ranking, slow-piece bonus, staff report; database 17) are merged, with the full check before phase 10 and step 10.0: all 44 simulator flows passed on iPhone and iPad (runs 76 to 79) and the owner's test list is in `docs/OWNER_TEST_LIST.md` (2026-11-26). Phase 10 is done (2026-11-26): build 1.0.0 (3) is installed on both devices and in real use, with the receipt preview and the reminders confirmed on the devices, and the old app is deleted (10.4). Next: Phase 11, once the Apple Developer account exists.
