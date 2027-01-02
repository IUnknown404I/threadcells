# ThreadCells product media

The capture script runs the React console in a temporary loopback Vite server.
Playwright intercepts API calls and serves fictional checkout and billing work
from [demo-data.mjs](demo-data.mjs). It blocks external requests. No running
installation, provider account, terminal log or production database is needed.

From the repository root, use Node 24, npm, Python 3.11+ and FFmpeg with
libx264 and libvpx-vp9. Set `FFMPEG` to an executable path if needed.

```bash
npm ci --prefix web
npm ci --prefix website
(cd web && npx playwright install chromium)
node launch-media/capture-product.mjs
```

Use `screens` for eight 1440×960 captures and the 1440×860 provider setup
image in `docs/assets/`, `videos` for the two recorded
walkthroughs or `check` to exercise the screenshot routes without writing
files. Run resource-heavy jobs through `threadcells-heavy-run` on managed hosts.

- `output/screenshots/` contains PNG masters. The script writes identical WebP
  copies to `website/public/media/screenshots/` and `web/public/media/screenshots/`.
- [Find a review](output/demo/threadcells-demo.mp4) shows session expansion,
  the queue, a history search and how to forward a saved result in an editable
  Inbox draft. The website also gets WebM.
- [Message an agent](output/demo/threadcells-inbox.mp4) shows the mobile Inbox,
  an explicit recipient and a pending delivery. Neither video contains audio.
- [History GIF](output/demo/threadcells-history.gif) and [Inbox GIF](output/demo/threadcells-inbox.gif)
  are smaller looping previews.

Review every capture, including the first and last video frames. Keep sample
data clearly identified. Regenerate the share image as described in the
[website guide](../website/README.md) after changing the home screenshot.
