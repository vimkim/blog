host := env_var_or_default("HOST", "0.0.0.0")
dev2_host := "192.168.4.2"
port := env_var_or_default("PORT", "4321")

[private]
default:
    @just --list

# Install npm dependencies from package-lock.json.
install:
    npm ci

# Run the Astro dev server on all interfaces.
dev:
    npx astro dev --host {{host}} --port {{port}}

# Run the Astro dev server on the dev2 interface.
dev-dev2:
    npx astro dev --host {{dev2_host}} --port {{port}}

# Build the static site and Pagefind search index into dist/.
build:
    npm run build

# Serve the built dist/ site on all interfaces.
serve:
    npx astro preview --host {{host}} --port {{port}}

# Serve the built dist/ site on the dev2 interface.
serve-dev2:
    npx astro preview --host {{dev2_host}} --port {{port}}

# Run Astro type/content checks and verify dist/ artifacts.
check:
    npm run check

# Re-fetch public Velog posts and images into src/data/blog/ and public/images/posts/.
migrate:
    python3 scripts/migrate-velog.py

# Trigger manual GitHub Pages deployment from origin/main.
publish:
    utils/publish.sh
