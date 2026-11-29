# Flagterm handoff

Flagterm is a Toggle Wars Track 3 terminal wizard that deploys self-hosted Flagsmith and starts a local React newsletter demo. The `signup_flow` flag switches between a single form and a two-step signup. Both flows save submissions to a local SQLite database.

## Current state

- **Render** uses a Blueprint to deploy a Docker web service and managed PostgreSQL. The container migrates the database and creates the first admin before serving requests. The wizard connects over the public `onrender.com` HTTPS URL, seeds the demo, and starts it locally. The dashboard requires sign-in, and public account registration is disabled.
- **Google Cloud** provisions or resumes a Compute Engine VM with an authenticated IAP tunnel. The existing test VM was stopped. A clean deployment through admin setup and the browser demo still needs verification.
- **AWS** provisions or resumes an EC2 instance and opens a Session Manager tunnel. Complete a fresh deploy and stop/resume test in an AWS account. See [AWS setup](README.md#deploy-on-aws).
- **Railway** uses browser-based CLI sign-in and deploys the same Flagsmith image as Render into a dedicated project with PostgreSQL. Run the live test below. [Railway setup](README.md#deploy-on-railway)
- **Local Docker** remains available through `flagterm --local`.
- **Verification** covers automated tests, local Blueprint and script checks, and a mocked container startup sequence. A live Render deploy is the next milestone.

## First live Render test

1. Use the [Blueprint](render.yaml) on GitHub’s default branch. If you already created the service, push the startup fix and select **Manual Deploy → Deploy latest commit** on that service. [Render manual deploys](https://render.com/docs/deploys#manual-deploys)
2. Install Flagterm using the [README](README.md#install-flagterm) and run `flagterm`. Select **Render → Deploy a new instance**. The Blueprint opens in your browser. Use the link printed in the terminal if the browser does not open.
3. Sign in on Render and confirm that both the web service and PostgreSQL are on **Free**. Set `FLAGTERM_ADMIN_EMAIL` and `FLAGTERM_ADMIN_PASSWORD` in Render. The password must be at least 16 characters. Approve the Blueprint.
4. Paste the service’s `https://…onrender.com` URL in the wizard. After the health check succeeds, sign in with the same Flagsmith credentials. If startup fails, open **Events** and **Logs** for the web service and check the first failing build, migration, or startup step. Share the relevant error without credentials or connection strings.
5. Open the local demo at `http://127.0.0.1:4173` and submit a test address with the flag Off. In the Flagsmith dashboard, open **Flagterm Demo → Development**, turn `signup_flow` On, and refresh the local demo. Submit a second test address and confirm both were saved using the SQLite command in the [README](README.md#try-the-two-mailing-list-signup-flows).
6. Press Ctrl+C and run the wizard again. Choose **Render → Connect to an existing instance**, enter the same URL, and verify that the project and flag state persist and the local subscriber records are still present. Update the [checklist](CHECKLIST.md) with what passed.

Closing the wizard stops the local demo. Use **Render → Manage an existing deployment** for cancellation and deletion through the Render CLI. Its browser login authorizes the session. Open the dashboard for web service suspension, resumption, and Blueprint disconnect. Disconnect the Blueprint before deleting its resources. The free web service sleeps when idle, and free PostgreSQL expires after 30 days. Deleting the database removes Flagsmith data. [Render CLI](https://render.com/docs/cli) · [Free plan limits](https://render.com/docs/free)

## First live Railway test

1. Install the current Railway CLI and run `flagterm`. Choose **Railway → Deploy a new instance**, complete browser sign-in, and choose a workspace with room for a new project. Save the project link printed by the CLI.
2. Verify Flagsmith dashboard sign-in, submit with `signup_flow` Off and On, and confirm both local SQLite rows. Exit and choose **Connect to an existing instance** with the same Railway URL.
3. Exit the local demo and choose **Stop Flagsmith** for that project and environment. Verify the web deployment is offline. Choose **Redeploy Flagsmith** in the same environment and confirm that the admin and flag state survive. Only when finished with the disposable project, choose **Delete a Flagterm project** and confirm its removal. [Railway setup](README.md#deploy-on-railway)

## Code entry points

- [src/cli.ts](src/cli.ts) selects the provider and launches the demo. [src/render.ts](src/render.ts) handles the Blueprint handoff and cleanup. [src/railway.ts](src/railway.ts) provisions Railway and handles its deployment lifecycle.
- [render.yaml](render.yaml) provisions Render resources. [deploy/render/start.sh](deploy/render/start.sh) runs migrations and creates the first admin for both Render and Railway.
- [src/setup.ts](src/setup.ts) signs in and creates or reuses demo resources. [demo/server.ts](demo/server.ts) serves the local app and stores signups.
