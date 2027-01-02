# ThreadCells website

The ThreadCells website exports the landing page and documentation as static files. Use Node.js 24, npm and Python 3 for the build. Serve `website/out/` without a Node server, API, database or running ThreadCells instance.

```bash
cd website
npm ci
npx playwright install chromium
export NEXT_PUBLIC_BASE_PATH=/threadcells
npm run check
npm run test:links
npm run test:browser
npm run test:locales
npm run test:lighthouse
```

Keep the same `NEXT_PUBLIC_BASE_PATH` for the build and browser checks. Unset it for a site served from the domain root. The browser scripts start a temporary loopback server. Analytics and its consent controls are limited to the canonical Pages host. The smoke test simulates that host locally and intercepts the Google script request.

The landing page uses typed dictionaries in `lib/landing/`. Update all seven dictionaries together. Its installation snippet comes from the first Bash block in [Quick Setup](../QUICK_SETUP.md) and its translations. Keep that block identical in the [README](../README.md). The browser tests compare the copied commands with the guide, follow the link to the first agent and check the instructions for sending results.

The static documentation comes from the [manifest](../docs/DOCS_MANIFEST.json) and its Markdown files. Link to other articles relative to the current file so the same links work in a clone and on GitHub. The site and the console resolve local links from that file and preserve the reader’s language. See the [translation guide](../docs/LOCALIZATION.md). Set `THREADCELLS_PRODUCT_ROOT` to build the site against a different ThreadCells worktree.

The download buttons and structured data use [downloads.json](../downloads.json). Both `npm run dev` and `npm run build` validate the release URLs and website version, then copy the manifest and the installer and provider screenshots from `docs/assets/` to the public site. The exported manifest is available at `/downloads.json` under the site base path. Update the originals in the repository root and documentation, then rebuild.

The static `/llms.txt` route publishes the canonical guide URLs and release assets from the same manifest. Its links use `SITE_URL`, including the repository base path.

The English and Russian quick guides on the landing page and documentation index come from `web/public/threadcells-start-en.pdf` and `web/public/threadcells-start-ru.pdf`. The build copies them under the site base path. The browser checks verify the PDF headers, and the locale checks verify link destinations and language order.

The screenshots and videos show the console with sample data. After a media or headline change, build the site, run `npm run media:social` and rebuild to include the new share image. The capture updates the image’s SHA-256 digest in both `brand/ASSET_MANIFEST.json` and `brand/SHA256SUMS`. Review these changes with the image.

`SITE_URL` is the externally reachable deployment root, including any repository Pages subpath. The current public authority is `https://iunknown404i.github.io/threadcells`; a future owner-approved custom domain can replace it without changing routes. The canonical repository is `https://github.com/IUnknown404I/threadcells`. Set `NEXT_PUBLIC_BASE_PATH=/threadcells` for repository Pages hosting; public Docs always remain part of this same static export.

Launch-media regeneration is documented in [`../launch-media/README.md`](../launch-media/README.md).

## GitHub Pages

The checked-in workflow deploys automatically from canonical `main` and also supports an explicit manual run. Before publication, the repository owner must:

1. Enable GitHub Pages with **GitHub Actions** as the source.
2. Confirm `actions/configure-pages` supplies `https://iunknown404i.github.io/threadcells` and `/threadcells`.
3. Push the accepted release to `main`, or run **Deploy ThreadCells website** from the Actions tab when an explicit redeploy is needed.

The workflow builds with the exact Pages base URL/path, uploads `website/out/`, and deploys through the protected `github-pages` environment.
