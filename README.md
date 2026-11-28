# Flagterm

A terminal setup wizard for self-hosting open-source Flagsmith. Built for Toggle Wars, Track 3.

## Run locally

Install Node.js 24.2 or newer and Docker with Compose. Start the Docker engine, allocate at least 4 GB of memory to Docker, and free port 8000. [Flagsmith prerequisites](https://docs.flagsmith.com/getting-started/run-locally-with-a-coding-agent)

```sh
git clone https://github.com/axnima/flagterm.git
cd flagterm
npm start
```

Accept the prompt to start the local stack. Flagterm checks Docker, generates local secrets, starts PostgreSQL, runs the Flagsmith migrations, and waits for the API to respond. Open **http://localhost:8000** and choose **Get Started** to create your local admin account and organization.

## Try a feature flag

Create a project and a flag named `new_checkout` in the dashboard. Copy the client-side SDK key for the environment you are editing and read its flags:

```sh
curl -fsS http://localhost:8000/api/v1/flags/ -H 'X-Environment-Key: YOUR_CLIENT_SIDE_KEY'
```

Toggle the flag in that environment and repeat the request. The `enabled` field shows the value an application would receive from your own instance. [Flagsmith quickstart](https://docs.flagsmith.com/getting-started/quick-start)

## Stop and resume

Run `docker compose --env-file .env.flagterm down` to stop the services. Keep the generated `.env.flagterm` file and the PostgreSQL volume. Run `npm start` again to resume with the same credentials and data.

Use `npm start -- --check` for Docker diagnostics and `npm test` for the automated checks.
