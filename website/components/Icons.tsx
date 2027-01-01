type IconProps = { size?: number; className?: string }

const Svg = ({ size = 18, className, children }: IconProps & { children: React.ReactNode }) => (
  <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
)

export const Download = (props: IconProps) => <Svg {...props}><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></Svg>
export const ArrowUpRight = (props: IconProps) => <Svg {...props}><path d="M7 17 17 7M7 7h10v10" /></Svg>
export const ArrowRight = (props: IconProps) => <Svg {...props}><path d="M5 12h14M13 6l6 6-6 6" /></Svg>
export const Play = (props: IconProps) => <Svg {...props}><path d="m6 4 13 8-13 8Z" /></Svg>
export const Menu = (props: IconProps) => <Svg {...props}><path d="M3 6h18M3 12h18M3 18h18" /></Svg>
export const Monitor = (props: IconProps) => <Svg {...props}><rect x="2" y="4" width="20" height="13" rx="2"/><path d="M12 17v4M8 21h8" /></Svg>
export const Phone = (props: IconProps) => <Svg {...props}><rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2" /></Svg>
export const Check = (props: IconProps) => <Svg {...props}><path d="m5 12 4 4L19 6" /></Svg>
export const Terminal = (props: IconProps) => <Svg {...props}><path d="m4 6 5 5-5 5M11 18h9"/></Svg>
export const Github = (props: IconProps) => <Svg {...props}><path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3.2-.4 6.5-1.6 6.5-7A5.5 5.5 0 0 0 19 3.7 5.1 5.1 0 0 0 18.9 0S17.7-.4 15 1.5a13.4 13.4 0 0 0-7 0C5.3-.4 4.1 0 4.1 0A5.1 5.1 0 0 0 4 3.7a5.5 5.5 0 0 0-1.5 3.8c0 5.4 3.3 6.6 6.5 7A4.8 4.8 0 0 0 8 18v4"/><path d="M8 19c-3 .9-3-1.5-4-2"/></Svg>
export const Book = (props: IconProps) => <Svg {...props}><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/></Svg>
export const ZoomIn = (props: IconProps) => <Svg {...props}><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M11 8v6M8 11h6"/></Svg>
export const ZoomOut = (props: IconProps) => <Svg {...props}><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M8 11h6"/></Svg>
export const X = (props: IconProps) => <Svg {...props}><path d="M18 6 6 18M6 6l12 12"/></Svg>
export const Copy = (props: IconProps) => <Svg {...props}><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></Svg>

export const Tray = (props: IconProps) => <Svg {...props}><path d="m8 10 4-4 4 4M3 13v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5M3 14h5l2 2h4l2-2h5"/></Svg>
export const Update = (props: IconProps) => <Svg {...props}><path d="M20 10a8 8 0 1 0-2 7M20 4v6h-6M12 8v8m-3-3 3 3 3-3"/></Svg>
