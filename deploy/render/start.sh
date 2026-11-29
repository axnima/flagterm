#!/bin/sh
set -eu

: "${RENDER_EXTERNAL_HOSTNAME:?Render must provide the public hostname}"
export FLAGSMITH_DOMAIN="$RENDER_EXTERNAL_HOSTNAME"
export DJANGO_ALLOWED_HOSTS="$RENDER_EXTERNAL_HOSTNAME,localhost,127.0.0.1"
export DJANGO_CSRF_TRUSTED_ORIGINS="https://$RENDER_EXTERNAL_HOSTNAME"
export API_URL="https://$RENDER_EXTERNAL_HOSTNAME/api/v1/"
# Render mounts a fresh /tmp, and migrations load metrics before the server starts.
PROMETHEUS_MULTIPROC_DIR=$(mktemp -d "${TMPDIR:-/tmp}/flagsmith-prometheus.XXXXXX")
export PROMETHEUS_MULTIPROC_DIR

flagsmith migrate
flagsmith shell --command '
import os
from django.contrib.auth import get_user_model
from django.core.validators import validate_email

users = get_user_model().objects
if not users.exists():
    email = os.environ["FLAGTERM_ADMIN_EMAIL"].strip().lower()
    password = os.environ["FLAGTERM_ADMIN_PASSWORD"]
    validate_email(email)
    if len(password) < 16:
        raise ValueError("Choose a Flagsmith admin password with at least 16 characters.")
    users.create_superuser(email=email, password=password, first_name="Flagterm", last_name="Admin")
'
unset FLAGTERM_ADMIN_EMAIL FLAGTERM_ADMIN_PASSWORD
exec flagsmith serve
