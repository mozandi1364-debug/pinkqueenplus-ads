# Cloudflare Pages deployment targets

The repository is connected to two Cloudflare Pages projects. Keep both projects on the same production branch and build configuration.

| Project | Purpose | Production branch | Build command | Output |
| --- | --- | --- | --- | --- |
| `pinkqueenplus-ads-preview` | Existing Pages deployment retained as the current reference | `main` | `node scripts/build-pages.mjs` | `dist` |
| `pinkqueenplus-ads-global` | Independent Pages deployment used to verify a clean public hostname | `main` | `node scripts/build-pages.mjs` | `dist` |

## Release checks

1. Confirm the Pages project is connected to `mozandi1364-debug/pinkqueenplus-ads`.
2. Confirm production deployments are enabled and the production branch is `main`.
3. Confirm the build command and output directory match the table above.
4. Verify a preview deployment is created from a pull request before merging a change intended to trigger the production deployment.
5. After merge, verify the production deployment commit, public homepage, `/api/health`, and database connectivity independently.

A connected source repository is not proof of a successful deployment. Do not mark a project live until its deployment and public routes have been tested. Keep the original Pages project intact while validating the independent hostname.

## Cost and data safeguards

Use the existing free-tier configuration only. Do not add paid services, custom domains, billing upgrades, production database writes, or fabricated marketplace inventory as part of deployment verification.