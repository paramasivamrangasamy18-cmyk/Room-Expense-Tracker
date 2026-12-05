# Room Expenses

Split room rent, common bills, groceries and daily food among roommates, month by month.
One codebase gives the website, the Android app and the iPhone app (Expo), with an API on
Vercel and a Postgres database on Neon. Everything here runs on free plans.

## How the split works

- **Common entries** (the default) are shared by everyone staying the full month.
  Common share = common total ÷ members with *Odd man* off. Every full-month member,
  odd man included, pays that share; what the odd men pay goes into the **room fund**.
- **Specified entries** (Common off) are split equally among only the people ticked,
  for example a day's food for those who ate.
- **Common monthly charges** (rent, Wi-Fi, maid) are set once by the room admin and added
  on the 1st of each month. An amount change applies from the month you choose.
  Bills like electricity can be marked "amount varies"; the app asks for each month's figure.
- Someone who moves in mid-month joins common entries from the next full month.
- Entries paid by "Room fund" are not split; they only reduce the fund.
- **Settle-up** lists the fewest payments; the fund keeper (room admin by default)
  also collects the room fund. "Mark paid" records a payment.

The rules live in `shared/split.ts` and are tested in `tests/split.test.ts`, including the
worked example from the plan document.

## Project layout

| Path | What it is |
| --- | --- |
| `src/app/` | Expo Router screens: sign in, rooms, Month, Add, Expenses, Room |
| `src/lib/`, `src/ui/` | API client, session, formatting, shared UI |
| `shared/split.ts` | The monthly split engine (money in paise) |
| `server/` | API routes, auth (email + password, JWT), database schema |
| `api/index.ts` | The Vercel Function that serves every `/api/*` request |
| `scripts/migrate.ts` | Creates the tables in Neon |
| `scripts/local-server.mts` | Runs the whole app locally with an in-memory database |
| `tests/` | Split engine tests and full API tests against an in-memory Postgres |

## Try it on your computer (no accounts needed)

```bash
npm install
npm test               # 18 tests
npm run build:web
npm run local          # open http://localhost:8787
```

## Deploy for free

### 1. Database: Neon

1. Sign up at [neon.com](https://neon.com) (free plan, no card).
2. Create a project in the **AWS Asia Pacific (Singapore)** region.
3. Copy the connection string from **Connect** (it starts with `postgresql://`).
4. Create the tables once:
   ```bash
   DATABASE_URL="postgresql://..." npm run db:migrate
   ```

### 2. Website and API: Vercel

1. Push this repository to GitHub.
2. In [Vercel](https://vercel.com) (Hobby plan), **Add New → Project**, import the repository.
   `vercel.json` already sets the build command and output folder.
3. Under **Environment Variables** add:
   - `DATABASE_URL`: the Neon connection string
   - `JWT_SECRET`: a long random string (`openssl rand -base64 32`)
4. Deploy. The site and API are live at `https://<project>.vercel.app`.
   Every push to `main` redeploys.

### 3. Android app: Expo (EAS)

1. Put your Vercel address in `eas.json` (`EXPO_PUBLIC_API_URL`, both profiles).
2. Build an installable APK in the cloud (free plan: 15 Android builds a month):
   ```bash
   npx eas-cli@latest login
   npx eas-cli@latest build -p android --profile apk
   ```
3. Share the download link from the build page with roommates; they open it on their phone
   and install (Android asks to allow installs from that source once).

### 4. iPhone

Open the Vercel website in Safari, then **Share → Add to Home Screen**.
A native iPhone app needs the Apple Developer Program (US$99 a year).

### Later, if you want

- Google Play listing: US$25 once, after a 14-day closed test with 12 testers.
- Google sign-in, UPI pay links, a custom domain.

## Using the app

1. Create an account, then **Start a new room**. You become the admin.
2. In **Room**, add roommates (with their move-in date), turn on **Odd man** for whoever
   needs it, choose who holds the room fund, and add monthly charges like rent.
3. Share the invite code. Each roommate creates an account, enters the code and picks
   their name from the list.
4. Anyone can add expenses in **Add**. Use **Daily food** for meals: untick who did not eat.
5. **Month** shows each person's share, paid, balance, the room fund, and who pays whom.
