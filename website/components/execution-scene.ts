// Coordinates shared by the illustrated routes and the accessible HTML labels.
export const ports = [
  { id: 'task', x: .175, y: .225, provider: null },
  { id: 'code', x: .825, y: .225, provider: 'DeepSeek' },
  { id: 'review', x: .825, y: .715, provider: 'Claude Code' },
  { id: 'result', x: .175, y: .715, provider: null },
] as const

const tau = 2 * Math.PI
type Context = CanvasRenderingContext2D
type Point = [number, number]
const mint = '#80ffb0'
const cyan = '#51fdef'
// A round trip each for implementation and review, in between input and output.
const flights = { task: [0], code: [1.5, 3.1], review: [4.6, 6.2], result: [7.7] }
const fract = (v: number) => v - Math.floor(v)
const noise = (seed: number) => fract(Math.sin(seed * 13.791) * 42963.729)

function circle(ctx: Context, x: number, y: number, radius: number) {
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, tau)
}

function light(ctx: Context, [x, y]: Point, radius: number, color: string) {
  const fill = ctx.createRadialGradient(x, y, 0, x, y, radius)
  fill.addColorStop(0, color)
  fill.addColorStop(.28, color + '54')
  fill.addColorStop(1, color + '00')
  ctx.fillStyle = fill
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
}

// Staggered glyphs are rasterized once per resize. Only the columns move.
function rainLayer(width: number, height: number, pixelRatio: number) {
  const cell = width < 450 ? 10 : 13
  const count = Math.floor(width / cell)
  const sheet = document.createElement('canvas')
  const size = Math.ceil(cell * pixelRatio)
  sheet.width = size * count
  sheet.height = size * Math.ceil(height / cell)
  const ink = sheet.getContext('2d')!
  ink.font = '500 ' + Math.floor(size * .77) + 'px monospace'
  const alphabet = '0110001101<>+{}:*/'
  const streams = Array.from({ length: count }, (_, col) => {
    const seed = 80 * col + 12
    const length = 9 + Math.floor(noise(seed) * 15)
    const color = col < count / 2 ? mint : cyan
    for (let row = 0; row < length; row++) {
      ink.globalAlpha = (.12 + .88 * (row / length) ** 2) * (.3 + noise(seed + row) * .7)
      ink.fillStyle = row === length - 1 ? '#dafff5' : color
      ink.fillText(alphabet[Math.floor(noise(seed + row + 41) * alphabet.length)], col * size, (row + 1) * size)
    }
    return { col, offset: noise(seed + 23), speed: .035 + noise(seed + 37) * .06,
      alpha: .12 + .48 * noise(seed + 56) ** 2 }
  })
  return (ctx: Context, time: number) => {
    for (const { col, offset, alpha, speed } of streams) {
      const y = height * fract(offset + speed * time)
      ctx.globalAlpha = alpha
      for (const top of [y, y - height]) {
        ctx.drawImage(sheet, col * size, 0, size, sheet.height, cell * col, top, cell, height)
      }
    }
    ctx.globalAlpha = 1
  }
}

// Four families of cubic traces bend into the central knot. Sampling the
// same curve for the filaments and highlights keeps the sparks on track.
function route(x: number, y: number, dx: number, dy: number) {
  return (t: number, spread = 0): Point => {
    const s = 1 - t
    return [
      x + dx * (1.38 * s * s * t + 1.23 * s * t * t + t ** 3),
      y + dy * (3 * s * t * t + t ** 3) + spread * Math.sin(Math.PI * t) ** 2,
    ]
  }
}

function drawRoute(ctx: Context, width: number, height: number, index: number, time: number) {
  const port = ports[index]
  const x = port.x * width, y = port.y * height
  const color = port.x < .5 ? mint : cyan
  const curve = route(x, y, width * .5 - x, height * .46 - y)
  const size = Math.max(.68, width / 650)
  const cycle = time % 9.6
  const legs = flights[port.id]
  const focus = Math.max(0, 1 - Math.max(legs[0] - cycle, cycle - legs[legs.length - 1] - 1.5, 0) * 2)
  if (focus > 0) {
    ctx.globalAlpha = .52 * focus
    light(ctx, [x, y], 88 * size, color)
  }
  ctx.strokeStyle = color
  for (let strand = -5; strand <= 5; strand++) {
    ctx.lineWidth = strand === 0 ? 1.35 : .78
    ctx.globalAlpha = strand === 0 ? .72 + focus * .28 : .39 - Math.abs(strand) * .05 + focus * .24
    ctx.beginPath()
    for (let n = 0; n <= 42; n++) {
      const t = n / 42
      ctx.lineTo(...curve(t, strand * size * (5.8 + 3.7 * Math.cos(7 * t + time * 1.3 + index))))
    }
    ctx.stroke()
  }
  ctx.fillStyle = color
  for (let i = 0; i < 55; i++) {
    const t = fract(noise(i) + time * (.045 + noise(i + 77) * .09) * (index === 0 ? 1 : -1))
    const [px, py] = curve(t, (noise(i + 144) - .5) * 59 * size)
    ctx.globalAlpha = (.24 + noise(i + 322) * .65) * Math.min(1, 4 * t, 4 * (1 - t))
    ctx.fillRect(px, py, 1.35, 1.35)
  }
  ctx.globalAlpha = 1

  for (const start of legs) {
    const inbound = index === 0 || start === legs[1]
    const progress = (cycle - start) / 1.5
    if (progress < -.24 || progress > 1.24) continue
    const head = Math.max(0, Math.min(progress, 1))
    const at = (u: number) => curve(.1 + .49 * (inbound ? u : 1 - u))
    const arrival = inbound ? 1 - progress : progress
    ctx.globalAlpha = Math.max(0, 1 - Math.abs(arrival - 1) * 3)
    circle(ctx, x, y, Math.min(30, Math.max(20, width * .0465)) + 6 + Math.max(0, arrival - 1) * 58)
    ctx.lineWidth = 1.7
    ctx.stroke()
    ctx.globalAlpha = 1
    if (progress !== head) continue
    ctx.lineCap = 'round'
    for (let n = 12; n > 0; n--) {
      ctx.lineWidth = 3 * size
      ctx.globalAlpha = (1 - n / 13) ** 1.5
      ctx.beginPath()
      ctx.moveTo(...at(Math.max(0, head - n * .018)))
      ctx.lineTo(...at(Math.max(0, head - (n - 1) * .018)))
      ctx.stroke()
    }
    ctx.globalAlpha = 1
    light(ctx, at(head), 26 * size, color)
    circle(ctx, ...at(head), 3.4 * size)
    ctx.fillStyle = '#eefff9'
    ctx.fill()
  }
}

function drawDial(ctx: Context, r: number, time: number) {
  ctx.strokeStyle = '#69edc538'
  ctx.lineWidth = .8
  circle(ctx, 0, 0, r * 1.02)
  ctx.stroke()
  circle(ctx, 0, 0, r * .91)
  ctx.stroke()
  ctx.save()
  ctx.rotate(time * .055)
  for (let i = 0; i < 120; i++) {
    ctx.rotate(tau / 120)
    const major = i % 10 === 0
    ctx.fillStyle = major ? '#9affd379' : '#92ffe539'
    ctx.fillRect(r * .96, 0, major ? r * .056 : 1.4, 1)
  }
  for (const angle of [.3, Math.PI + .3]) {
    ctx.strokeStyle = '#75ffd993'
    ctx.lineWidth = 1.3
    ctx.beginPath()
    ctx.arc(0, 0, r * 1.02, angle - .64, angle)
    ctx.stroke()
    const point: Point = [Math.cos(angle) * r * 1.02, Math.sin(angle) * r * 1.02]
    light(ctx, point, 9, '#52f4c5')
    ctx.fillStyle = '#defff9'
    circle(ctx, ...point, 1.9)
    ctx.fill()
  }
  ctx.restore()
}

// Split the first ring at the tips so that one half passes in front of
// the other ring and one behind. Each strand twists around its spine.
function ribbon(ctx: Context, tilt: number, start: number, end: number, time: number) {
  ctx.save()
  ctx.rotate(tilt)
  const gradient = ctx.createLinearGradient(-100, 0, 100, 0)
  gradient.addColorStop(0, '#86ff75')
  gradient.addColorStop(.5, '#48ffbf')
  gradient.addColorStop(1, '#30f5ff')
  const spine = (t: number, strand: number): Point => {
    const roll = 2 * t + time * .82 + tilt
    const width = strand * (8.8 + 4.6 * Math.sin(roll))
    return [(100 + width) * Math.cos(t), (33 + width) * Math.sin(t)]
  }
  // Use both moving edges for occlusion. A fixed-width stroke would mask
  // the opposite half at the two tips as the ribbon narrows.
  const steps = Math.round((end - start) * 25)
  const trace = (n: number, strand: number) => {
    ctx.lineTo(...spine(start + (end - start) * n / steps, strand))
  }
  ctx.beginPath()
  for (let n = 0; n <= steps; n++) trace(n, -1)
  for (let n = steps; n >= 0; n--) trace(n, 1)
  ctx.closePath()
  ctx.fillStyle = '#03150f'
  ctx.fill()
  ctx.strokeStyle = gradient
  for (let i = -7; i <= 7; i++) {
    ctx.beginPath()
    for (let n = 0; n <= steps; n++) trace(n, i / 7)
    const edge = Math.abs(i) === 7
    ctx.globalAlpha = edge ? .98 : .29 + .46 * (1 + Math.sin(time + i * .6)) / 2
    ctx.lineWidth = edge ? 2 : .9
    ctx.stroke()
    if (edge) {
      ctx.globalAlpha = .16
      ctx.lineWidth = 5
      ctx.stroke()
    }
  }
  ctx.globalAlpha = 1
  for (let i = 0; i < 3; i++) {
    const t = tau * fract(time * .17 + i / 3 + tilt)
    if (t < start || t > end) continue
    const point = spine(t, i === 1 ? -1 : 1)
    light(ctx, point, 14, '#7ffff0')
    circle(ctx, ...point, 1.65)
    ctx.fillStyle = 'white'
    ctx.fill()
  }
  ctx.restore()
}

function buildFrame(ctx: Context, width: number, height: number, ratio: number) {
  const rain = rainLayer(width, height, ratio)
  const radius = width * .18
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 1.35)
  glow.addColorStop(0, '#083029')
  glow.addColorStop(.55, '#071c1a')
  glow.addColorStop(.73, '#061e1be8')
  glow.addColorStop(1, '#061e1b00')
  return (time: number) => {
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, width, height)
    rain(ctx, time)
    ports.forEach((_, index) => drawRoute(ctx, width, height, index, time))
    ctx.translate(width * .5, height * .46)
    ctx.fillStyle = glow
    circle(ctx, 0, 0, radius * 1.35)
    ctx.fill()
    drawDial(ctx, radius, time)
    ctx.scale(radius / 121, radius / 121)
    ctx.rotate(Math.sin(time * .63) * .065)
    ribbon(ctx, .68, Math.PI, tau, time)
    ribbon(ctx, -.68, 0, tau, time)
    ribbon(ctx, .68, 0, Math.PI, time)
  }
}

export function attachMesh(canvas: HTMLCanvasElement, onChange: (playing: boolean) => void) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const preference = matchMedia('(prefers-reduced-motion: reduce)')
  let enabled = !preference.matches
  let paused = false
  let visible = false
  let frame = 0
  let time = .64
  let last = 0
  let paint: ((seconds: number) => void) | undefined

  function tick(now: number) {
    if (!last || now - last >= 1000 / 30 - 1) {
      if (last) time += Math.min(now - last, 80) / 1000
      last = now
      paint?.(time)
    }
    frame = requestAnimationFrame(tick)
  }

  function sync() {
    cancelAnimationFrame(frame)
    last = 0
    if (visible && !document.hidden && enabled) frame = requestAnimationFrame(tick)
    onChange(enabled)
  }

  const resize = new ResizeObserver(([{ contentRect: { width, height } }]) => {
    if (!width || !height) return
    const ratio = Math.min(2, Math.max(1.5, window.devicePixelRatio || 1))
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    paint = buildFrame(ctx, width, height, ratio)
    paint(time)
    sync()
  })
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    sync()
  })
  function motion() {
    enabled = !preference.matches && !paused
    sync()
  }
  resize.observe(canvas)
  intersection.observe(canvas)
  document.addEventListener('visibilitychange', sync)
  preference.addEventListener('change', motion)
  return {
    toggle() {
      enabled = !enabled
      paused = !enabled
      sync()
    },
    destroy() {
      cancelAnimationFrame(frame)
      resize.disconnect()
      intersection.disconnect()
      document.removeEventListener('visibilitychange', sync)
      preference.removeEventListener('change', motion)
    },
  }
}
