'use client'

import { useState } from 'react'
import { Monitor, Phone } from '@/components/Icons'
import { assetPath } from '@/lib/site'
import type { LandingCopy } from '@/lib/landing/en'

type DemoCopy = Pick<LandingCopy, 'demoTitle' | 'demoText' | 'demoMobileText' | 'demoDesktop' | 'demoMobile' | 'videoError'>

export function ProductDemo({ copy }: { copy: DemoCopy }) {
  const [mobile, setMobile] = useState(false)
  const source = assetPath(mobile ? '/media/demo/threadcells-inbox' : '/media/demo/threadcells-demo')
  return (
    <section id="demo" className="demo section-shell" aria-labelledby="demo-title">
      <div>
        <h2 id="demo-title">{copy.demoTitle}</h2>
        <p id="demo-description" aria-live="polite">{mobile ? copy.demoMobileText : copy.demoText}</p>
        <div className="demo-switch" role="group" aria-labelledby="demo-title">
          <button type="button" aria-pressed={!mobile} onClick={() => setMobile(false)}><Monitor /> {copy.demoDesktop}</button>
          <button type="button" aria-pressed={mobile} onClick={() => setMobile(true)}><Phone /> {copy.demoMobile}</button>
        </div>
      </div>
      <video
        key={source}
        className={mobile ? 'demo-mobile' : 'demo-desktop'}
        controls loop muted playsInline
        preload={mobile ? 'metadata' : 'none'}
        poster={mobile ? undefined : assetPath('/media/screenshots/threadcells-session-workflow.webp')}
        aria-label={mobile ? copy.demoMobile : copy.demoDesktop}
        aria-describedby="demo-description"
      >
        <source src={`${source}.webm`} type="video/webm" />
        <source src={`${source}.mp4`} type="video/mp4" />
        {copy.videoError}
      </video>
    </section>
  )
}
