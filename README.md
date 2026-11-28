# Flagterm

A terminal setup wizard for self-hosting open-source Flagsmith. Built for Toggle Wars, Track 3.

## Deploy on Google Cloud

You need Node.js 24.2 or newer, and a Google account. Choose a project you can administer or create one in the wizard. To deploy, link an active Cloud Billing account or enroll in the free trial if eligible. [Create a project](https://console.cloud.google.com/projectcreate) · [Billing](https://console.cloud.google.com/billing) · [Google Cloud Free Program](https://docs.cloud.google.com/free/docs/free-cloud-features)

```sh
git clone https://github.com/axnima/flagterm.git
cd flagterm
npm ci
npm start
```

1. Use the **Up** and **Down** arrows to highlight **Google Cloud**, then press **Enter**. The terminal offers to install Google's CLI in your home directory on Linux and macOS if it is missing. Use Google's installer on other platforms. [Google Cloud CLI installation](https://docs.cloud.google.com/sdk/docs/install-sdk)
2. Sign in through your browser. In the terminal, select an existing project or **Create a new project** and enter a name and project ID. If billing is disabled, open the link shown, link an active billing account to that project, then select **Retry billing check**. The wizard stays open while you do this.
3. Choose a zone and VM size. Review the VM, disk, and networking before confirming. Allow about 10 minutes after confirmation for a first deployment. The wizard shows the current step and elapsed time. The VM, disk, and external IPv4 address can incur charges. [Compute Engine pricing](https://cloud.google.com/compute/vm-instance-pricing)
4. When Flagsmith is healthy, enter a first-admin email and password in the terminal. Flagterm creates **Flagterm Demo → Development**, seeds `signup_flow` with a default of Off, and starts the React demo.

- **Flagsmith dashboard** at http://127.0.0.1:18000
- **Signup demo** at http://127.0.0.1:4173

Flagsmith and its PostgreSQL database run on the same Compute Engine VM. Keep the wizard open while using the dashboard and demo. The dashboard address forwards through an authenticated Google Cloud IAP tunnel. The React app and its subscriber database run on your computer. [Google Cloud IAP TCP forwarding](https://docs.cloud.google.com/iap/docs/using-tcp-forwarding)

## Try the two mailing-list signup flows

1. Open **http://127.0.0.1:4173**. The seeded flag starts Off, so the form shows email and name together.
2. Open the **Flagsmith dashboard** printed by the wizard, select **Flagterm Demo → Development**, and turn `signup_flow` on. Refresh the demo to try the two-step form.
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

## Stop, resume, and clean up

Press Ctrl+C in the terminal running the demo, or start a second wizard and select **Close the local demo** on Linux or macOS. This closes the local signup app and IAP tunnel. The cloud VM remains active until you stop it.

To stop compute charges while keeping the data, run `npm start` and select **Google Cloud → Stop an existing VM**. Reuse your Google Cloud session, select the project and running Flagterm VM, and confirm **Stop VM**. You can also stop it from the Compute Engine console. Disk charges can continue. To resume, choose **Deploy or resume** with the same project and zone. [Stop or restart a VM](https://docs.cloud.google.com/compute/docs/instances/stop-start-instance)

To remove the deployment entirely, delete the VM and its boot disk, then delete the matching firewall rule, subnet, and VPC. **Deleting the boot disk deletes your Flagsmith data.** [Compute Engine instances](https://console.cloud.google.com/compute/instances) · [VPC networks](https://console.cloud.google.com/networking/networks)

## Run without a cloud account

Install Docker with Compose, start the Docker engine, and run `npm start -- --local`. Use `npm start -- --check` for Docker diagnostics. Stop the local stack with `docker compose --env-file .env.flagterm down`. [Flagsmith Docker prerequisites](https://docs.flagsmith.com/getting-started/run-locally-with-a-coding-agent)

Run `npm test` for automated checks.
