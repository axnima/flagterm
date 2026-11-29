# Flagterm

A terminal setup wizard for self-hosting open-source Flagsmith. Built for Toggle Wars, Track 3.

## Install Flagterm

Run the CLI directly from GitHub with Node.js 24.2 or newer.

```sh
npm exec --yes --package=git+https://github.com/axnima/flagterm.git -- flagterm
```

To install `flagterm` as a persistent command, pack it first and install the tarball.

```sh
npm pack git+https://github.com/axnima/flagterm.git
npm install --global ./create-flagterm-0.1.0.tgz
flagterm
```

Run the CLI from the folder where you want the demo to store `flagterm-subscribers.sqlite`. Use the same folder for later runs to reuse your signups and local Docker credentials.

For development from a clone, run `npm ci` and `npm start`.

## Deploy on Google Cloud

You need Node.js 24.2 or newer, and a Google account. Choose a project you can administer or create one in the wizard. To deploy, link an active Cloud Billing account or enroll in the free trial if eligible. [Create a project](https://console.cloud.google.com/projectcreate) · [Billing](https://console.cloud.google.com/billing) · [Google Cloud Free Program](https://docs.cloud.google.com/free/docs/free-cloud-features)

1. Run `flagterm`. Use the **Up** and **Down** arrows to highlight **Google Cloud**, then press **Enter**. The terminal offers to install Google's CLI in your home directory on Linux and macOS if it is missing. Use Google's installer on other platforms. [Google Cloud CLI installation](https://docs.cloud.google.com/sdk/docs/install-sdk)
2. Sign in through your browser. In the terminal, select an existing project or **Create a new project** and enter a name and project ID. If billing is disabled, open the link shown, link an active billing account to that project, then select **Retry billing check**. The wizard stays open while you do this.
3. Choose a zone and VM size. Review the VM, disk, and networking before confirming. Allow about 10 minutes after confirmation for a first deployment. The wizard shows the current step and elapsed time. The VM, disk, and external IPv4 address can incur charges. [Compute Engine pricing](https://cloud.google.com/compute/vm-instance-pricing)
4. When Flagsmith is healthy, enter a first-admin email and password in the terminal. Flagterm creates **Flagterm Demo → Development**, seeds the signup flags and beta segment, and starts the React demo.

- **Flagsmith dashboard** at http://127.0.0.1:18000
- **Signup demo** at http://127.0.0.1:4173

Flagsmith and its PostgreSQL database run on the same Compute Engine VM. Keep the wizard open while using the dashboard and demo. The dashboard address forwards through an authenticated Google Cloud IAP tunnel. The React app and its subscriber database run on your computer. [Google Cloud IAP TCP forwarding](https://docs.cloud.google.com/iap/docs/using-tcp-forwarding)

## Deploy on Render

1. Run `flagterm` and select **Render → Deploy a new instance**. The wizard opens the Blueprint in your browser and prints a fallback link. Sign in to Render or create an account there. The Blueprint must be on the GitHub repository's default branch before Render can read it. [Render signup](https://dashboard.render.com/register) · [Deploy to Render](https://render.com/docs/deploy-to-render)
2. Confirm both resources are on the **Free** plan. In Render, enter `FLAGTERM_ADMIN_EMAIL` and `FLAGTERM_ADMIN_PASSWORD` of at least 16 characters. The container applies migrations and creates your admin before it starts accepting traffic.
3. Paste the web service's `https://…onrender.com` URL into the wizard. After the health check succeeds, enter those same Flagsmith credentials in the terminal. Flagterm seeds the demo project and serves the React app locally at **http://127.0.0.1:4173**.
4. On later runs, choose **Connect to an existing instance** and paste the same Render URL.

Render publishes the service at a public HTTPS URL. Creating new Flagsmith accounts is disabled, and managing flags requires signing in. The PostgreSQL database accepts private connections from Render. The web service sleeps after 15 minutes idle and free PostgreSQL expires after 30 days. Both resources are free within their limits. Bandwidth or build usage above the included allowance can be billed if a payment method is on file. [Render Free plans and limits](https://render.com/docs/free)

Close the local app with Ctrl+C. To cancel an in-progress deploy or delete a resource from the terminal, install the Render CLI and choose **Render → Manage an existing deployment**. The CLI opens a browser for authorization on your first run. Confirm the active workspace, then use the listed resource IDs. [Render CLI setup](https://render.com/docs/cli#setup)

Use **Open Render dashboard** to suspend or resume the web service or disconnect its Blueprint. For a full teardown, disconnect the Blueprint before deleting resources so a later sync cannot recreate them. **Deleting PostgreSQL permanently removes your Flagsmith data.** [Render dashboard](https://dashboard.render.com/) · [Blueprint resource lifecycle](https://render.com/docs/infrastructure-as-code#deleting-resources)

If you are retrying a failed deploy after a fix is pushed, use **Manual Deploy → Deploy latest commit** on the existing service. [Render manual deploys](https://render.com/docs/deploys#manual-deploys)

## Deploy on AWS

1. On Linux or macOS, install AWS CLI v2 and the Session Manager plugin. Sign in to your AWS CLI profile. Set `AWS_PROFILE` when using a named profile. The profile needs permission to create the Flagterm CloudFormation stack and its EC2, security group, and IAM resources, pass the instance role, read the public Ubuntu AMI parameter, and start a Session Manager port-forwarding session. [AWS CLI installation](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) · [Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html)
2. Run `flagterm` and select **AWS → Deploy or resume**. Choose a region with a default VPC and a default subnet that has internet access. Review the AWS account and confirm the deployment. The `flagterm` stack creates one `t3.medium` instance with an encrypted 20 GB disk and a public IPv4 for outbound access. Flagsmith and PostgreSQL run on the instance. The instance security group has no inbound rules. EC2, the disk, and the public IPv4 can incur charges. [EC2 pricing](https://aws.amazon.com/ec2/pricing/on-demand/) · [Session Manager port forwarding](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-sessions-start.html#sessions-start-portforwarding)
3. Keep the wizard open while using **http://localhost:18000** for the Flagsmith dashboard and **http://127.0.0.1:4173** for the signup demo. Set up the first admin when prompted. On a later run, choose the same AWS profile and region to reconnect or resume.
4. Use **AWS → Stop the instance** to stop compute while keeping your data. Disk charges can continue. To remove everything, delete the `flagterm` stack in the CloudFormation console for that region. **Deleting the stack deletes the Flagsmith database.** [CloudFormation console](https://console.aws.amazon.com/cloudformation/home)

## Deploy on Railway

1. Install the current Railway CLI with `npm install -g @railway/cli`. Run `flagterm` and choose **Railway → Deploy a new instance**. The wizard opens Railway sign-in in your browser if needed. Select a workspace and confirm that its plan has room for a project, two services, and a PostgreSQL volume. Both services count toward Railway usage. [Railway CLI](https://docs.railway.com/cli#installing-the-cli) · [Railway Free plan](https://docs.railway.com/pricing/free-plan)
2. Enter a Flagsmith admin email and a password of at least 16 characters. The wizard creates a `flagterm` project, adds PostgreSQL, and deploys Flagsmith at a generated HTTPS URL. Keep the printed project link for logs and cleanup. The flags and admin live in Railway Postgres. Signups are saved on your computer. [Railway PostgreSQL](https://docs.railway.com/databases/postgresql)
3. On later runs, choose **Connect to an existing instance** and paste the `https://…up.railway.app` URL. To take the web service offline and keep its database, choose **Stop Flagsmith** and select the same project and environment. PostgreSQL can continue to use resources. Choose **Redeploy Flagsmith** with the same project and environment to bring the web service back. [Railway down](https://docs.railway.com/cli/down)
4. Choose **Delete a Flagterm project** for a full teardown. Select the dedicated `flagterm` project in Railway's CLI prompt and verify the project before confirming. **Deleting the project permanently removes its Flagsmith database and any other resources in the project.** [Railway project deletion](https://docs.railway.com/cli/delete)

## Try the two mailing-list signup flows

Open the dashboard printed by the wizard and select **Flagterm Demo → Development**. Open the [public signup](http://127.0.0.1:4173/) and the [beta signup](http://127.0.0.1:4173/?audience=beta) in two browser tabs.

1. **Feature flag.** Turn `signup_topic_picker` off and refresh the public signup. The interest picker disappears. Turn it back on and refresh to bring it back.
2. **Segment targeting.** Leave `signup_flow` off at the environment level. In the public tab, email and name appear together. In the beta tab, enter a test email and choose **Continue** to reach the second step. In Flagsmith, open `signup_flow` and show the enabled **Beta preview** segment override.
3. **Remote Config.** Set the `signup_headline` value to `See familiar places differently.` and save. Refresh the public tab to see the new headline. Pick a topic and subscribe with a test address.

Both flows save signups to `flagterm-subscribers.sqlite`. Run this from the folder where you launched Flagterm to inspect the saved preferences.

```sh
node -e "const db = new (require('node:sqlite').DatabaseSync)('flagterm-subscribers.sqlite', { readOnly: true }); console.table(db.prepare('SELECT email, name, topics FROM subscribers ORDER BY email').all())"
```

The wizard adds any missing flags when you reconnect to an older demo project and preserves existing values. `signup_button_text` and `signup_privacy_note` also control the submit label and the optional storage note. The demo reads settings from the self-hosted Flagsmith instance through the Flags API. [Flagsmith API overview](https://docs.flagsmith.com/integrating-with-flagsmith/flagsmith-api-overview)

### Try segment targeting

Run `flagterm` and deploy or reconnect through the wizard. It creates the **Beta preview** segment for identities with `demo_cohort=beta` and adds an enabled override for `signup_flow` in **Development**. The wizard reuses existing segments and overrides.

The beta link sends the `demo_cohort=beta` trait to Flagsmith for a synthetic identity. Flagsmith evaluates the segment and applies the override. [Flagsmith Segments](https://docs.flagsmith.com/flagsmith-concepts/segments)

From a source checkout, to check a public HTTPS endpoint with the official Node.js SDK, copy the client-side key from **Flagterm Demo → Development → Environment Settings** and use your Render service URL. [Flagsmith SDK setup](https://docs.flagsmith.com/getting-started/quick-start)

```sh
FLAGTERM_ENVIRONMENT_KEY='your-client-side-key' npm run check:https -- https://your-service.onrender.com
```

For a custom domain on Render, add the domain to the service, set the DNS records Render gives you, and wait for TLS verification. Then use that HTTPS origin in the SDK check. [Render custom domains](https://render.com/docs/custom-domains)

## Connect an existing hosted instance

If you already self-host Flagsmith at an HTTPS URL and have created the first admin, run this command and sign in when prompted. Flagterm seeds the hosted instance and serves the sample app on your computer.

```sh
FLAGTERM_FLAGSMITH_URL=https://flags.example.com flagterm
```

## Stop, resume, and clean up

Press Ctrl+C in the terminal running the demo, or start a second wizard and select **Close the local demo** on Linux or macOS. This closes the local signup app and IAP tunnel. The cloud VM remains active until you stop it.

To stop compute charges while keeping the data, run `flagterm` and select **Google Cloud → Stop an existing VM**. Reuse your Google Cloud session, select the project and running Flagterm VM, and confirm **Stop VM**. You can also stop it from the Compute Engine console. Disk charges can continue. To resume, choose **Deploy or resume** with the same project and zone. [Stop or restart a VM](https://docs.cloud.google.com/compute/docs/instances/stop-start-instance)

To remove the deployment entirely, delete the VM and its boot disk, then delete the matching firewall rule, subnet, and VPC. **Deleting the boot disk deletes your Flagsmith data.** [Compute Engine instances](https://console.cloud.google.com/compute/instances) · [VPC networks](https://console.cloud.google.com/networking/networks)

## Run without a cloud account

Install Docker with Compose, start the Docker engine, and run `flagterm --local`. Use `flagterm --check` for Docker diagnostics. Stop the local stack from the same directory with `flagterm --stop-local`. [Flagsmith Docker prerequisites](https://docs.flagsmith.com/getting-started/run-locally-with-a-coding-agent)

Run `npm test` for automated checks.

## Project website

The static landing page lives in [`docs/`](docs/index.html). To publish it at `https://axnima.github.io/flagterm/`, push the files to `main`, then open **Settings → Pages**, choose **Deploy from a branch**, and select **main → /docs → Save**. [GitHub Pages setup](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
