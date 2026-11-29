# Flagterm checklist

- [x] Check Docker and Compose locally and report the first failing prerequisite.
- [x] Implement local Compose startup, persistent PostgreSQL storage, migration ordering, and the API readiness check.
- [ ] Smoke-test a clean install and a restart with a saved flag on a Docker-enabled machine.
- [x] Guide first-admin setup and implement a React mailing-list demo with two flag-controlled flows.
- [x] Create or reuse the demo project, environment, and flag during startup, then launch the sample app.
- [ ] Verify both signup flows in a browser against a live Flagsmith instance.
- [x] Add the hosting menu, Google Cloud CLI installation and sign-in, and Compute Engine deployment with an IAP tunnel. Document cleanup and disk retention.
- [x] Use arrow-key menus, create Google Cloud projects from the wizard, and retry billing checks without restarting.
- [x] Close the local demo and tunnel from a second wizard and stop a selected Google Cloud VM.
- [x] Add Render Blueprint deployment, protected initial admin creation, and local demo connection.
- [x] Test Render URL validation and readiness handling. Check the Blueprint and container startup script locally.
- [x] Commit and push the Render milestone so Render can read the Blueprint from the default branch.
- [ ] Deploy the Blueprint in a Render workspace with both resources on the Free plan. Verify dashboard sign-in and both signup flows.
- [ ] Reconnect through the wizard to the same Render service and verify the project, flag state, and local signups persist. See [the handoff](HANDOFF.md) for the test steps.
- [ ] Verify a clean deployment, admin bootstrap, resumption and both demo flows in a billing-enabled Google Cloud project.
- [x] Add AWS EC2 deployment, Session Manager access, and stop/resume controls.
- [ ] Verify AWS deployment, admin bootstrap, both signup flows, and data retention after stop/resume in an AWS account.
- [x] Add Railway deployment, browser-based CLI sign-in, reconnect, stop, redeploy, and project cleanup.
- [ ] Verify Railway in a live account, including browser sign-in, both signup flows, stop/redeploy with persisted data, and cleanup of a disposable project.
- [ ] Verify a live SDK request over HTTPS and document optional custom DNS setup.
- [ ] Measure signup completion in Flagsmith Experimentation and show its Bayesian results.
- [ ] Guide Grafana and New Relic configuration through their web UIs and confirm a real flag-change event.
- [ ] Record the demo video and add its public link to the README before submission.

## Accounts by milestone

**Local setup.** Use your existing computer with Docker Engine and the Compose plugin, or Docker Desktop. The local Flagsmith admin will be created on your instance during onboarding. The readiness check runs without a cloud account. [Docker installation](https://docs.docker.com/get-started/get-docker/)

**Google Cloud VM.** When ready for the hosted milestone, sign in to the Google Cloud console with a Google account. Choose an existing project or create one in the wizard. If billing is disabled, follow the console link to link an active billing account or complete eligible free-trial enrollment, then retry in the wizard. A running VM, disk, and networking can incur charges depending on your plan. [Cloud console](https://console.cloud.google.com/) · [Free program](https://docs.cloud.google.com/free/docs/free-cloud-features) · [Compute Engine setup](https://docs.cloud.google.com/compute/docs/create-linux-vm-instance)

**Render.** Create a Render account or use an existing workspace. Sign in and confirm both resources are on the Free plan when approving the Blueprint. [Render signup](https://dashboard.render.com/register) · [Free plan limits](https://render.com/docs/free)

**Monitoring.** For the Grafana demo, use local Grafana or sign up for Grafana Cloud and open your stack. For optional New Relic integration, create an account and set up an APM application so you have an App ID. The integration walkthrough will explain where to enter each token in Flagsmith. [Grafana signup](https://grafana.com/auth/sign-up/create-user) · [New Relic signup](https://newrelic.com/signup) · [Flagsmith integrations](https://docs.flagsmith.com/third-party-integrations)

