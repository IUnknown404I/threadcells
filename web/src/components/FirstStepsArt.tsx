// Shared by the interactive home page and the printable sheet.
export const stops = ['providers', 'profiles', 'projects', 'session'] as const
export type Stop = typeof stops[number]

const drawings = {
  providers: <>
    <path d="M29 42Q4 61 19 77Q30 87 41 76L51 66" />
    <path fill="currentColor" fillOpacity=".15" d="M21 44L44 21L60 36L39 59Q28 56 21 44Z"/>
    <path d="M21 44Q22 56 38 59L59 37M20 43L44 20M17 40L41 17M24 33L15 24M34 23L25 14"/>
    <path d="M43 50L35 41M52 41L44 33M60 38Q70 28 78 34Q90 42 78 56L66 67"/>
    <path fill="currentColor" fillOpacity=".18" d="M46 66Q54 56 64 54L76 66L56 83L44 71Z"/>
    <path d="M46 69L39 76M54 77L48 84M69 22L75 13M79 26L89 22M59 19L58 10"/>
  </>,
  profiles: <>
    <path d="M26 27L20 26Q17 26 16 32L11 69Q11 73 16 74L33 76"/>
    <path fill="currentColor" fillOpacity=".12" d="M24 28Q24 23 29 23L76 18Q81 18 81 22L86 71Q86 75 82 75L32 80Q28 80 28 76Z"/>
    <path d="M45 32L44 17Q44 11 49 11Q54 11 54 16L56 31M41 33L60 31"/>
    <path d="M60 47C60 36 44 37 44 48C44 59 61 59 60 47ZM38 68Q39 58 53 58Q66 57 69 66Q53 69 38 68Z"/>
    <path d="M17 19L11 14M25 15L23 8M82 11L86 5M87 17L94 15"/>
  </>,
  projects: <>
    <path fill="currentColor" fillOpacity=".13" d="M12 72L9 27Q9 22 14 22L35 20L45 29L76 26Q81 26 81 32L81 45L75 71Z"/>
    <path d="M16 64L17 39L44 37L51 31L75 30L75 43M23 53L26 42L69 38"/>
    <path fill="currentColor" fillOpacity=".19" d="M12 73Q18 64 23 50Q24 47 29 47L88 42Q93 42 90 48L78 73Q77 76 71 76L15 76Q12 76 12 73Z"/>
    <path d="M35 55L51 54M32 61L42 60M49 18L50 9M58 19L64 10M66 22L75 17"/>
  </>,
  session: <>
    <path d="M44 25L43 17M47 13Q46 7 41 9Q36 10 39 15Q44 19 47 13ZM12 40Q5 38 6 49Q6 55 14 54M80 34Q87 31 87 43Q87 47 81 48"/>
    <path fill="currentColor" fillOpacity=".14" d="M14 56Q9 31 20 28Q37 24 67 24Q79 24 80 35L81 52Q81 63 70 64L43 66L26 79L28 66Q15 66 14 56Z"/>
    <path strokeWidth="4.5" d="M32 41L32 46M60 39L60 44"/>
    <path d="M40 51Q47 58 54 50M84 20L91 15M76 16L78 8M70 74L70 86M64 80L77 79"/>
  </>,
}

export function StepArt({ step }: { step: Stop }) {
  return <svg aria-hidden="true" viewBox="0 0 100 94" fill="none" stroke="currentColor" strokeWidth="2.8"
    strokeLinecap="round" strokeLinejoin="round" className="step-art">
    <path strokeWidth="4" opacity=".14" d="M14 84Q51 80 85 82M25 88L73 86"/>
    {drawings[step]}
  </svg>
}

export function SketchArrow() {
  return <svg className="step-arrow" aria-hidden="true" viewBox="0 0 112 40" fill="none"
    stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 26Q47 -8 106 24M93 9L107 25Q100 25 85 30"/>
  </svg>
}

export function Underline() {
  return <svg aria-hidden="true" className="step-underline" viewBox="0 0 300 18" preserveAspectRatio="none" fill="none" stroke="currentColor" strokeLinecap="round">
    <path strokeWidth="4" d="M4 14Q132 -3 296 8"/><path strokeWidth="2.2" d="M56 15Q203 4 264 12"/>
  </svg>
}
