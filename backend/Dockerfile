# syntax=docker/dockerfile:1.7
#
# Crypto Budget Tracker — backend image
# ===========================================================================
# Build:   docker compose build app
# Context: ./backend            (see backend/.dockerignore — SECURITY CRITICAL)
#
# PHP version pin — 8.4, and it is NOT negotiable without re-locking
# ----------------------------------------------------------------------
# backend/composer.json:9 says "php": "^8.2" and backend/composer.lock
# records platform {"php":"^8.2"}. That is misleading: the locked packages
# require PHP >= 8.4.1. Verified by building the old 8.3 image:
#
#   symfony/clock v8.1.0                  requires php >=8.4.1
#   symfony/css-selector v8.1.6          requires php >=8.4.1
#   symfony/event-dispatcher v8.1.5       requires php >=8.4.1
#   symfony/psr-http-message-bridge v8.1.0 requires php >=8.4.1
#   symfony/string v8.1.7                 requires php >=8.4.1
#   symfony/translation v8.1.5            requires php >=8.4.1
#   symfony/type-info v8.1.5              requires php >=8.4.1
#   symfony/yaml v8.1.6                   requires php >=8.4.1
#   -> your php version (8.3.35) does not satisfy that requirement.
#   ERROR: composer install ... exit code: 2
#
# So `php:8.3-fpm-alpine` could not build this project at all, and neither
# could the CI job that declared php-version: '8.3'. The lock file was
# generated on a machine running PHP 8.5.
#
# 8.4 is the correct pin because it is the LOWEST version that installs the
# committed lock, so the image cannot drift below what the code needs, and
# every locked package accepts it:
#   laravel/framework  v11.56.1  php: ^8.2
#   laravel/passport   v13.8.0   php: ^8.2
#   phpunit/phpunit    11.5.56   php: >=8.2
#
# The alternative — staying on 8.3 and re-running `composer update
# --with-all-dependencies` under a 8.3 platform config to downgrade symfony to
# 7.x — is a dependency change, not an infra change. It is the better long-term
# answer if 8.3 is a hard requirement; it is NOT done here because regenerating
# a 107-package lock file silently, while another engineer is writing app code
# against it, is how you introduce a conflict nobody asked for. Flagged in
# audits/2026-09-27-devops-engineer-infra.md.
#
# ROLLBACK
#   `docker compose up -d --no-deps app` after `git revert <sha>`, or
#   `docker tag <prev-image-sha> ghcr.io/<repo>/backend:rollback` then
#   redeploy. The image is stateless: no data is written to the image, all
#   state is in the db/redis volumes, so a rollback is a container swap only.
#   Migrations are NOT run by this image and NOT run on boot, so the previous
#   image keeps serving against the new schema until a deliberate
#   `php artisan migrate --force` is run.  (project-docs/ROADMAP.md:251)
# ===========================================================================

ARG PHP_VERSION=8.4
# Pinned, not floating. `pecl install redis` with no version resolved a
# different release on every rebuild, which is how you get a build that works
# on your machine and fails in CI.
ARG REDIS_VERSION=6.1.0


# ---------------------------------------------------------------------------
# STAGE 1/3 — backend's own JS bundle (resources/css + resources/js -> Tailwind)
#
# This is the Vite build for the *backend's* welcome/error assets
# (backend/vite.config.js:7 inputs resources/css/app.css, resources/js/app.js).
# It is NOT the React app — that lives in frontend/react and is built by its
# own pipeline and promoted as an artefact, never rebuilt inside this image.
#
# NOTE: backend/ has a package.json but NO package-lock.json, so `npm ci`
# cannot be used and the install is not bit-reproducible. Flagged in the audit;
# not fixed here because the lockfile belongs to the frontend-owner's change.
# ---------------------------------------------------------------------------
FROM node:22-alpine AS assets

WORKDIR /var/www/html

# `vite.config.js` is REQUIRED here and its absence is a nasty trap. Without it
# Vite uses its defaults, which means an entry module of `index.html` — a file
# this Laravel project does not have. The result is:
#     Could not resolve entry module "index.html"
#     ✓ 0 modules transformed.
# which reads like a broken vite.config.js rather than a missing one. Caught by
# actually running the build, not by reading it.
#
# NOTE: `artisan` is deliberately NOT copied. It looks like it would be needed
# (laravel-vite-plugin locates the Laravel root somehow) but a 2x2 test proved
# otherwise — the build succeeds identically with and without it.
#   vite.config.js present, artisan absent -> OK, manifest emitted
#   vite.config.js present, artisan present -> OK, manifest emitted
#   vite.config.js absent                  -> fails on index.html
COPY package.json vite.config.js ./
RUN npm install --no-audit --no-fund --no-package-lock

COPY resources/ ./resources/

# The `test -f` is the point: the build can exit 0 having written nothing, and
# a production image that boots with no manifest makes every @vite() directive
# fall back to inline CSS (backend/resources/views/welcome.blade.php:14) —
# silently unstyled, no error. Fail the build instead.
RUN npm run build \
    && test -f public/build/manifest.json \
    || (echo "FATAL: public/build/manifest.json missing after vite build" && exit 1)


# ---------------------------------------------------------------------------
# STAGE 2/3 — composer dependencies
# ---------------------------------------------------------------------------
FROM php:${PHP_VERSION}-fpm-alpine AS vendor

# An ARG declared before the first FROM is only usable in FROM lines. Each
# stage that needs it must re-declare it, or the variable expands to empty and
# you get the least obvious build failure there is:
#     parsePackageName(): "" is neither a valid version nor a valid state in "redis-"
ARG REDIS_VERSION

RUN apk add --no-cache \
        git \
        unzip \
        postgresql-dev \
        icu-dev \
        libzip-dev \
        oniguruma-dev \
        $PHPIZE_DEPS

# pdo is already compiled into the base image (verified:
#   docker run --rm php:8.3-fpm-alpine php -m | grep PDO  ->  PDO
# so it is not reinstalled here.
#   pdo_pgsql  - Laravel's PostgreSQL driver
#   pgsql      - legacy ext, kept for psql-style tooling / BC
#   intl       - ext-intl appears across composer.lock; Carbon/formatting use it
#   bcmath     - Horizon + Passport nonce maths
#   pcntl      - Horizon signal handling / queue workers
#   zip        - lets composer use --prefer-dist natively at runtime stages
RUN docker-php-ext-install -j"$(nproc)" \
        pdo_pgsql \
        pgsql \
        intl \
        bcmath \
        pcntl \
        zip \
    && pecl install "redis-${REDIS_VERSION}" \
    && docker-php-ext-enable redis

COPY --from=composer:2.8 /usr/bin/composer /usr/bin/composer

WORKDIR /var/www/html

# Dependency layer first so a source-only change does not re-download 97MB.
# --no-scripts here on purpose: post-autoload-dump runs `php artisan
# package:discover`, and .dockerignore deliberately keeps .env OUT of the
# context, so there is no APP_KEY at this point. Discovery runs in stage 3
# after the source is copied and a throwaway build key is supplied.
COPY composer.json composer.lock ./
RUN --mount=type=cache,target=/root/.composer/cache \
    composer install \
        --no-dev \
        --no-autoloader \
        --no-scripts \
        --prefer-dist \
        --no-interaction \
        --no-progress \
        --optimize-autoloader


# ---------------------------------------------------------------------------
# STAGE 3/3 — runtime
# ---------------------------------------------------------------------------
FROM php:${PHP_VERSION}-fpm-alpine AS runtime

ARG REDIS_VERSION

LABEL org.opencontainers.image.title="crypto-budget-tracker/backend" \
      org.opencontainers.image.description="Laravel 11 API (PHP-FPM, no HTTP server)" \
      org.opencontainers.image.source="https://github.com/<owner>/crypto-budget-tracker"

# Runtime shared libraries only — the -dev packages stay in the build stage.
RUN apk add --no-cache \
        libpq \
        icu-libs \
        libzip \
        oniguruma \
        postgresql-libs \
        curl \
        supervisor \
    && apk add --no-cache --virtual .build-deps \
        icu-dev \
        libzip-dev \
        oniguruma-dev \
        postgresql-dev \
        $PHPIZE_DEPS \
    && docker-php-ext-install -j"$(nproc)" \
        pdo_pgsql \
        pgsql \
        intl \
        bcmath \
        pcntl \
        zip \
    && pecl install "redis-${REDIS_VERSION}" \
    && docker-php-ext-enable redis \
    && apk del .build-deps

# Explicitly pin FPM behaviour that the app depends on, instead of inheriting
# whatever the base image happens to ship:
#   clear_env = no  -> the OS environment (DB_*, REDIS_*, APP_KEY) must reach
#                      the PHP process, otherwise Laravel boots with an empty
#                      config and every query fails. Today the base image sets
#                      this at /usr/local/etc/php-fpm.d/docker.conf:12, so this
#                      is hardening against a base-image change, not a fix for
#                      a live break.
#   listen = 9000   -> matches `upstream php { server app:9000; }` in
#                      backend/docker/nginx.conf and the EXPOSE below.
COPY docker/php-fpm-zz-app.conf /usr/local/etc/php-fpm.d/zz-app.conf

COPY --from=vendor /var/www/html /var/www/html
COPY --from=assets /var/www/html/public/build ./public/build

WORKDIR /var/www/html

# APP_KEY is supplied at RUNTIME by the platform secret store. The build-time
# key below is generated fresh inside the image and is immediately invalidated:
# it exists only so `php artisan package:discover` can boot the framework.
# The image ships a key that is not, and never becomes, the production key.
RUN set -eux; \
    mkdir -p \
        storage/framework/cache/data \
        storage/framework/sessions \
        storage/framework/views \
        storage/framework/testing \
        storage/logs \
        storage/app/public \
        bootstrap/cache; \
    chown -R www-data:www-data storage bootstrap/cache; \
    chmod -R 775 storage bootstrap/cache; \
    chmod -R 775 public/build; \
    APP_KEY="base64:$(head -c 32 /dev/urandom | base64)" php artisan package:discover --ansi; \
    APP_KEY="base64:$(head -c 32 /dev/urandom | base64)" php artisan view:cache --ansi; \
    # Never let a cached config bake build-time environment into the image:
    # config:cache is deliberately NOT run, because compose injects DB_*/REDIS_*
    # at container start and a cached config would freeze the build-time values.
    APP_KEY="base64:$(head -c 32 /dev/urandom | base64)" php artisan config:clear --ansi

# Fail the build rather than ship an image that cannot boot.
RUN php -r 'exit(class_exists("Laravel\\Framework\\Application") ? 0 : 1);' \
    && php -m | grep -qx redis \
    && php -m | grep -qx pdo_pgsql

# supervisord runs php-fpm (the FastCGI worker) and the scheduler.
# Horizon is deliberately NOT in here — it is its own compose service
# (docker-compose.yml `horizon:`) so a queue worker can be restarted
# independently of web traffic. Running it in both places starts two worker
# pools against one queue and silently doubles job throughput.
COPY docker/supervisor.conf /etc/supervisor/conf.d/supervisor.conf
COPY docker/healthcheck.php /usr/local/bin/app-healthcheck

# Readiness, not liveness. Exits 0 only when the app can actually serve a
# request: APP_KEY present, PostgreSQL reachable, Redis reachable, Passport
# signing keys readable. A liveness probe alone would pass while the database
# is down — which is exactly the failure this is meant to catch.
HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
    CMD ["php", "/usr/local/bin/app-healthcheck"]

# FastCGI only. This process speaks the FastCGI protocol, NOT HTTP.
# Nothing outside the compose network should ever reach port 9000.
EXPOSE 9000

CMD ["/usr/bin/supervisord", "-c", "/etc/supervisor/conf.d/supervisor.conf"]
