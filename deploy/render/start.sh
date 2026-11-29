#!/bin/sh
set -eu

host=${RAILWAY_PUBLIC_DOMAIN:-${RENDER_EXTERNAL_HOSTNAME:-}}
: "${host:?The hosting provider must supply a public hostname}"
export FLAGSMITH_DOMAIN="$host"
export DJANGO_ALLOWED_HOSTS="$host,localhost,127.0.0.1"
if [ -n "${RAILWAY_PUBLIC_DOMAIN:-}" ]; then
    export DJANGO_ALLOWED_HOSTS="$DJANGO_ALLOWED_HOSTS,healthcheck.railway.app"
fi
export DJANGO_CSRF_TRUSTED_ORIGINS="https://$host"
export API_URL="https://$host/api/v1/"
# The platform can mount a fresh /tmp, and migrations load metrics before serving.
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
