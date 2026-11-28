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
- [ ] Verify a clean deployment, admin bootstrap, resumption and both demo flows in a billing-enabled Google Cloud project.
- [ ] Publish a working HTTPS endpoint after admin setup. Verify an SDK request and guide optional custom DNS setup.
- [ ] Measure signup completion in Flagsmith Experimentation and show its Bayesian results.
- [ ] Guide Grafana and New Relic configuration through their web UIs and confirm a real flag-change event.
- [ ] Record the demo video and add its public link to the README before submission.

## Accounts by milestone

**Local setup.** Use your existing computer with Docker Engine and the Compose plugin, or Docker Desktop. The local Flagsmith admin will be created on your instance during onboarding. The readiness check runs without a cloud account. [Docker installation](https://docs.docker.com/get-started/get-docker/)

**Google Cloud VM.** When ready for the hosted milestone, sign in to the Google Cloud console with a Google account. Choose an existing project or create one in the wizard. If billing is disabled, follow the console link to link an active billing account or complete eligible free-trial enrollment, then retry in the wizard. A running VM, disk, and networking can incur charges depending on your plan. [Cloud console](https://console.cloud.google.com/) · [Free program](https://docs.cloud.google.com/free/docs/free-cloud-features) · [Compute Engine setup](https://docs.cloud.google.com/compute/docs/create-linux-vm-instance)

**Monitoring.** For the Grafana demo, use local Grafana or sign up for Grafana Cloud and open your stack. For optional New Relic integration, create an account and set up an APM application so you have an App ID. The integration walkthrough will explain where to enter each token in Flagsmith. [Grafana signup](https://grafana.com/auth/sign-up/create-user) · [New Relic signup](https://newrelic.com/signup) · [Flagsmith integrations](https://docs.flagsmith.com/third-party-integrations)

