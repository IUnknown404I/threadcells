import sharp from 'sharp'

// Static exports have no Next image server. Keep the masters in public,
// and size only the deployed logos for the header and footer at up to 3×.
for (const [name, width] of [
  ['threadcells-symbol.webp', 156],
  ['threadcells-logo-horizontal-true-black.webp', 900],
]) {
  await sharp(`public/${name}`).resize({ width, withoutEnlargement: true })
    .webp({ quality: 90 }).toFile(`out/${name}`)
}

// Keep the original capture for the lightbox. A phone can start with a
// lighter preview while a larger display loads the full-size capture.
await sharp('public/media/screenshots/threadcells-home.webp').resize({ width: 768 })
  .webp({ quality: 88 }).toFile('out/threadcells-home-small.webp')
