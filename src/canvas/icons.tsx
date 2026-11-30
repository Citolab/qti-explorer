import type { SVGProps } from 'react';

const base = (props: SVGProps<SVGSVGElement>) => ({
  width: 14,
  height: 14,
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  ...props
});

export const IconShuffle = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><path d="M2 4h2.5c3 0 4 8 7 8H14M2 12h2.5c1.2 0 2-1.2 2.7-2.6M9.3 6.6C10 5.2 10.8 4 12 4H14M12 2l2 2-2 2M12 10l2 2-2 2" /></svg>
);
export const IconBranch = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><circle cx="4" cy="3.5" r="1.5" /><circle cx="4" cy="12.5" r="1.5" /><circle cx="12" cy="6" r="1.5" /><path d="M4 5v6M12 7.5c0 2.5-3 2.5-6.5 4" /></svg>
);
export const IconGate = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><path d="M3 14V5l5-3 5 3v9M6 14V9h4v5" /></svg>
);
export const IconChevron = ({ open, ...p }: SVGProps<SVGSVGElement> & { open?: boolean }) => (
  <svg {...base(p)} style={{ transform: open ? 'rotate(90deg)' : undefined, transition: 'transform .15s' }}><path d="M6 4l4 4-4 4" /></svg>
);
export const IconDoc = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><path d="M4 2h5l3 3v9H4zM9 2v3h3M6 8h4M6 10.5h4" /></svg>
);
export const IconImage = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><rect x="2" y="3" width="12" height="10" rx="1.5" /><circle cx="6" cy="6.5" r="1.2" /><path d="M2.5 12l3.5-3.5 3 3 2-2 2.5 2.5" /></svg>
);
export const IconMedia = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><rect x="2" y="3" width="12" height="10" rx="1.5" /><path d="M7 6v4l3-2z" /></svg>
);
export const IconCode = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><path d="M6 4L2 8l4 4M10 4l4 4-4 4" /></svg>
);
export const IconSigma = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><path d="M12 3H4l4.5 5L4 13h8" /></svg>
);
export const IconWarning = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><path d="M8 2l6.5 11.5h-13zM8 6.5v3M8 11.5v.2" /></svg>
);
export const IconError = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><circle cx="8" cy="8" r="6" /><path d="M8 5v3.5M8 10.8v.2" /></svg>
);
export const IconInfo = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><circle cx="8" cy="8" r="6" /><path d="M8 7.5V11M8 5v.2" /></svg>
);
export const IconLayers = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><path d="M8 2l6 3-6 3-6-3zM2 8l6 3 6-3M2 11l6 3 6-3" /></svg>
);
export const IconRoute = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><circle cx="3.5" cy="12.5" r="1.5" /><circle cx="12.5" cy="3.5" r="1.5" /><path d="M5 12.5h4.5a2.5 2.5 0 000-5h-3a2.5 2.5 0 010-5H11" /></svg>
);
export const IconLink = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><path d="M7 9a3 3 0 004.2 0l2-2a3 3 0 00-4.2-4.2l-.8.8M9 7a3 3 0 00-4.2 0l-2 2a3 3 0 004.2 4.2l.8-.8" /></svg>
);
export const IconUpload = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><path d="M8 11V2M4.5 5.5L8 2l3.5 3.5M2.5 10.5v3h11v-3" /></svg>
);
export const IconFit = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" /></svg>
);
export const IconLayout = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><rect x="2" y="2" width="4" height="4" rx="1" /><rect x="10" y="2" width="4" height="4" rx="1" /><rect x="10" y="10" width="4" height="4" rx="1" /><path d="M6 4h4M12 6v4" /></svg>
);
export const IconClose = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><path d="M4 4l8 8M12 4l-8 8" /></svg>
);
export const IconPin = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><path d="M6 2h4l-.5 4 2.5 2.5H4L6.5 6zM8 8.5V14" /></svg>
);
export const IconEyeOff = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}><path d="M2 2l12 12M6.5 6.6A2 2 0 009.4 9.5M4.2 4.4C2.9 5.3 2 6.6 1.5 8c1 2.8 3.6 4.5 6.5 4.5 1.2 0 2.3-.3 3.3-.8M7 3.6c.3 0 .7-.1 1-.1 2.9 0 5.5 1.7 6.5 4.5-.3.9-.8 1.7-1.4 2.4" /></svg>
);
export const IconDirection = ({ down, ...p }: SVGProps<SVGSVGElement> & { down?: boolean }) => (
  <svg {...base(p)} style={{ transform: down ? 'rotate(90deg)' : undefined }}><path d="M2 8h11M10 5l3 3-3 3" /></svg>
);
