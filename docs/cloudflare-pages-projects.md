# Cloudflare Pages deployment targets

The repository is connected to two Cloudflare Pages projects. Keep both projects on the same production branch and build configuration.

| Project | Purpose | Production branch | Build command | Output |
| --- | --- | --- | --- | --- |
| `pinkqueenplus-ads-preview` | Existing Pages deployment retained as the current reference | `main` | `node scripts/build-pages.mjs` | `dist` |
| `pinkqueenplus-ads-global` | Independent production hostname | `main` | `node scripts/build-pages.mjs` | `dist` |

## Host-specific build configuration

The build script reads `PAGES_SITE_URL` and uses it to rewrite canonical URLs, robots.txt, sitemap.xml, and security.txt.

- Existing reference project: keep the default `https://pinkqueenplus-ads-preview.pages.dev` unless its configuration explicitly overrides it.
- Global project: set `PAGES_SITE_URL=https://pinkqueenplus-ads-global.pages.dev` in both Preview and Production build environment variables.
- Keep `NODE_VERSION=22`, build command `node scripts/build-pages.mjs`, output directory `dist`, and root directory `/`.

Do not point the global site's canonical metadata or sitemap at the preview hostname.

## Release checks

1. Confirm the Pages project is connected to `mozandi1364-debug/pinkqueenplus-ads`.
2. Confirm production deployments are enabled and the production branch is `main`.
3. Confirm the build command, output directory, root directory, and host-specific `PAGES_SITE_URL`.
4. Verify a preview deployment is created from a pull request before merging a change intended to trigger the production deployment.
5. After merge, verify the production deployment commit, public homepage, `/api/health`, robots.txt, sitemap.xml, security.txt, and database connectivity independently.

A connected source repository is not proof of a successful deployment. Do not mark a project live until its deployment and public routes have been tested. Keep the original Pages project intact.

## Cost and data safeguards

Use the existing free-tier configuration only. Do not add paid services, custom domains, billing upgrades, production database writes, or fabricated marketplace inventory as part of deployment verification.
