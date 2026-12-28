# EventCenter

EventCenter runs locally with Supabase Auth, PostgreSQL, PostgREST, Studio, Mailpit and a vanilla JavaScript frontend. The application uses one booking workflow across ten service categories. No remote project or existing production data is needed.

## Start locally

Use Node.js 22.20 or newer and a running Docker Desktop. Run these from the project directory.

```sh
npm ci
npm run db:start
npm start
```

On Windows PowerShell use `npm.cmd` if the shell blocks `npm.ps1`.

| Local service | Address |
| --- | --- |
| EventCenter | http://127.0.0.1:3173/ |
| Test email inbox | http://127.0.0.1:54324/ |
| Supabase Studio | http://127.0.0.1:54323/ |
| Supabase API | http://127.0.0.1:54321/ |

Use the dedicated app server. Opening the HTML files directly skips the build that supplies WebP images, the pinned Supabase client, and browser configuration. Rebuild after changes. The server exposes only `dist/`.

The DB startup command starts the project containers, applies pending migrations locally and writes just the local browser URL and public key to the ignored `.env.local`. The frontend build reads those values or explicit environment variables. Keep private credentials out of all browser configuration. The local database uses the Supabase CLI development defaults. Keep the ports private and use synthetic data.

## Try the workflow

1. Create an account. Open the confirmation link in Mailpit. Password reset uses the same inbox. No real email is sent.
2. Choose a service and submit a request. My Bookings shows the reference, current status, history and cancellation action.
3. To configure an administrator later, verify the intended local account first. Replace the example email with that account's address.

```sh
npm run admin -- your-verified-address@example.org
```

4. Sign in again as the administrator. A manager signs up normally and shares the account ID shown under Your profile. Verify the ID before using Staff permissions to assign the manager role.
5. Assign an active request to that manager. Managers see their assigned work. Administrators can also approve or reject requests and manage listed prices and available stock.

No permanent administrator, shared password or default user is seeded.

## Data model and safeguards

- `supabase/migrations/` is the source of truth for a new database. The migrations do not import the old project. Add new migrations to evolve an existing installation.
- `profiles` is created on signup. Only the display name is editable by its owner. Staff roles come from the database.
- `packages` contains the 69 original offerings. The catalog is sample data. Prices are unit rates in INR and are copied from the catalog when a booking is made. There is no checkout or payment collection.
- `bookings` stores the event and contact information for each request. One customer can have one active request per package and start date. A random request ID allows safe retries. Dates follow Asia/Kolkata. Rooms initially have one unit per category and use exclusive checkout dates. Room inventory can be changed in the admin dashboard.
- Pending requests do not reserve stock. Accepting a request locks its catalog row and checks availability. Staff can accept or reject pending requests, start accepted jobs and complete work in progress. Customers can cancel their own pending or accepted requests.
- Row Level Security restricts reads. Database functions validate identity, role, ownership, transitions and stock. Browser users cannot directly write booking status, prices on bookings, assignments or history.
- `booking_history` records changes. `private.email_queue` tracks delivery attempts to verified account addresses. The app server processes mail every three seconds through local Mailpit. `npm run mail` processes due items once. Failed items retry after one minute up to five attempts.

## Checks

```sh
npm run check
npm test
npx playwright install chromium
npm run test:e2e
```

The check builds the site and verifies local references and script syntax. The database suite applies every migration to an isolated PGlite database with test Auth identities. The browser suite requires the running local stack and a fresh build. It starts a temporary server on port 3174, verifies local emails and exercises the customer, administrator and manager flows. Its database fixtures are removed after the run. Mailpit may retain test messages.

Use `npm run format` for formatting. GitHub Actions runs checks on pushes and pull requests. Stop the app with Ctrl+C and run `npm run db:stop` to stop the local stack while preserving its data.

### Local operations

- Run `npm run health` with the app running to check the site, API, Auth, Studio, inbox and notification backlog.
- Run `npm run db:backup` to create a timestamped PostgreSQL archive under the ignored `backups/` folder. It includes the public, private, Auth and migration schemas.
- Run `npm run db:verify-backup` to restore the newest local archive into a disposable database, check the catalog and migration history, and remove that temporary database. Use trusted local archives only. This check skips owners and grants. It does not verify production permissions or external services.
- Treat archives as confidential. Never expose the repository root over HTTP. Retire any previous development server that serves the whole working directory.

## Before a public launch

This is a local implementation. Review and replace sample inventory, costs, ratings, service terms and contact information. Choose real cancellation, refund and data retention policies. Configure a separate hosted project, apply the migrations to a clean target, allow the production email redirects and configure authenticated SMTP. Provision the first administrator through a trusted database operator. The admin script and Mailpit worker are deliberately local only.

For hosted notifications, use a restricted server-side worker with a production email provider, delivery monitoring and retry handling. Enable backups, test a restore, monitor authentication and database errors, and load-test expected bookings. Use a production HTTPS site URL, support email, Supabase URL and publishable key at build time. Publish only `dist/` and configure the host to honor the generated security headers. Never publish the local environment file, scripts, database connection strings or private keys.
