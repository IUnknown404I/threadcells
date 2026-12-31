'use client'

import { useEffect, useRef, useState } from 'react'
import type { MeshCopy } from '@/lib/mesh-copy'
import { Play } from './Icons'
import { attachMesh, ports } from './execution-scene'
import styles from './ExecutionMesh.module.css'

const icons = {
  task: <path d="m5 6 6 6-6 6m8 0h6" />,
  code: <path d="m6 8-4 4 4 4m12-8 4 4-4 4M14 4l-4 16" />,
  review: <><circle cx="10.5" cy="10.5" r="7.5" /><path d="m16 16 5 5M7.5 10.5l2 2 4-4" /></>,
  result: <path d="m4 12 5 5L20 6" />,
}

export function ExecutionMesh({ copy }: { copy: MeshCopy }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<ReturnType<typeof attachMesh> | null>(null)
  const [playing, setPlaying] = useState<boolean | null>(null)
  useEffect(() => {
    if (!canvas.current) return
    const controller = attachMesh(canvas.current, setPlaying)
    scene.current = controller
    return () => {
      controller?.destroy()
      scene.current = null
    }
  }, [])

  const action = playing ? copy.pause : copy.play
  return (
    <figure className={styles.frame} data-mesh="">
      <div className={styles.map} role="img" aria-label={copy.description}>
        <canvas ref={canvas} aria-hidden="true" />
        {playing === null && (
          <svg className={styles.fallback} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path d="M17.5 22.5 C33 22.5 30 46 50 46 S67 22.5 82.5 22.5 M17.5 71.5 C33 71.5 30 46 50 46 S67 71.5 82.5 71.5" />
            <ellipse cx="50" cy="46" rx="14" ry="5.5" transform="rotate(36 50 46)" />
            <ellipse cx="50" cy="46" rx="14" ry="5.5" transform="rotate(-36 50 46)" />
          </svg>
        )}
        {ports.map(({ id, x, y, provider }) => (
          <div className={styles.port} key={id} data-node={id} style={{ left: x * 100 + '%', top: y * 100 + '%' }}>
            <span className={styles.icon}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[id]}</svg>
            </span>
            <span className={styles.label}>{copy[id]}{provider && <small>{provider}</small>}</span>
          </div>
        ))}
        <div className={styles.lead} data-node="lead">
          <span className={styles.label}>{copy.lead}<small>Codex</small></span>
        </div>
      </div>
      {playing !== null && (
        <button type="button" className={styles.toggle} onClick={() => scene.current?.toggle()} aria-label={action} title={action}>
          {playing
            ? <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="4" y="3" width="2.5" height="10" rx="1" /><rect x="9.5" y="3" width="2.5" height="10" rx="1" /></svg>
            : <Play size={17} />}
        </button>
      )}
    </figure>
  )
}
