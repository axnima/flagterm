# Flagterm

A terminal setup wizard for self-hosting open-source Flagsmith. Built for Toggle Wars, Track 3.

## Run locally

Install Node.js 24.2 or newer and Docker with Compose. Start the Docker engine, allocate at least 4 GB of memory to Docker, and free port 8000. [Flagsmith prerequisites](https://docs.flagsmith.com/getting-started/run-locally-with-a-coding-agent)

```sh
git clone https://github.com/axnima/flagterm.git
cd flagterm
npm ci
npm start
```

Accept the prompt and enter the email and password you want for the first Flagsmith admin. If you already have an account on this instance, sign in with it. Flagterm starts Flagsmith and PostgreSQL, creates or reuses the **Flagterm Demo** project and its **Development** environment, seeds `signup_flow` with a default of Off, and starts the local React app with the matching environment key. Changes to an existing flag are preserved.

## Try the two mailing-list signup flows

1. Open **http://127.0.0.1:4173**. The seeded flag starts Off, so the form shows email and name together.
2. Open **http://localhost:8000**, select **Flagterm Demo → Development**, and turn `signup_flow` on. Refresh the demo to try the two-step form.
3. Use example addresses such as `one@example.com` and `two@example.com`. Both flows save subscribers to `flagterm-subscribers.sqlite` in the project folder and show confirmation on screen. To inspect the saved signups, run this in another terminal.

   ```sh
   node -e "const db = new (require('node:sqlite').DatabaseSync)('flagterm-subscribers.sqlite', { readOnly: true }); console.table(db.prepare('SELECT email, name FROM subscribers ORDER BY email').all())"
   ```

The demo reads the flag from your self-hosted Flagsmith instance through the Flags API. [Flagsmith API overview](https://docs.flagsmith.com/integrating-with-flagsmith/flagsmith-api-overview)

## Connect an existing hosted instance

If you already self-host Flagsmith at an HTTPS URL and have created the first admin, run this command and sign in when prompted. Flagterm seeds the hosted instance and serves the sample app on your computer.

```sh
FLAGTERM_FLAGSMITH_URL=https://flags.example.com npm start
```

## Stop and resume

Press Ctrl+C to stop the signup app. For a local Flagsmith install, run `docker compose --env-file .env.flagterm down` to stop the services. Keep the generated `.env.flagterm` file and the PostgreSQL volume. Run `npm start` again to resume with the same credentials and data.

Use `npm start -- --check` for Docker diagnostics and `npm test` for the automated checks.
