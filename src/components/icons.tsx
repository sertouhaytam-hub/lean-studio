/**
 * Line icons drawn on a 16px grid with a 1.5px stroke, so they sit evenly next
 * to 13–14px text. They are decorative: the control's text or aria-label
 * carries the meaning, so every icon is hidden from assistive technology.
 */
import type { ReactNode, SVGProps } from "react";

type IconProps = Omit<SVGProps<SVGSVGElement>, "children"> & { size?: number };

function Icon({ size = 16, children, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const IconSearch = (p: IconProps) => <Icon {...p}><circle cx="7" cy="7" r="4.25" /><path d="m10.25 10.25 3.25 3.25" /></Icon>;
export const IconChevronDown = (p: IconProps) => <Icon {...p}><path d="m4.5 6.25 3.5 3.5 3.5-3.5" /></Icon>;
export const IconPlus = (p: IconProps) => <Icon {...p}><path d="M8 3.5v9M3.5 8h9" /></Icon>;
export const IconClose = (p: IconProps) => <Icon {...p}><path d="m4.5 4.5 7 7m0-7-7 7" /></Icon>;
export const IconCheck = (p: IconProps) => <Icon {...p}><path d="m3.5 8.5 3 3 6-7" /></Icon>;
export const IconAlert = (p: IconProps) => <Icon {...p}><path d="M8 2.75 14 13.25H2L8 2.75Z" /><path d="M8 6.75v3M8 11.75v.01" /></Icon>;
export const IconSparkle = (p: IconProps) => <Icon {...p}><path d="M8 2.25 9.3 6.7 13.75 8 9.3 9.3 8 13.75 6.7 9.3 2.25 8 6.7 6.7 8 2.25Z" /></Icon>;
export const IconGear = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="8" cy="8" r="2.1" />
    <path d="M8 1.75v1.6M8 12.65v1.6M1.75 8h1.6M12.65 8h1.6M3.6 3.6l1.13 1.13M11.27 11.27l1.13 1.13M3.6 12.4l1.13-1.13M11.27 4.73l1.13-1.13" />
  </Icon>
);
export const IconHelp = (p: IconProps) => <Icon {...p}><circle cx="8" cy="8" r="6" /><path d="M6.3 6.3a1.8 1.8 0 1 1 2.5 1.65c-.5.23-.8.6-.8 1.15v.3M8 11.6v.01" /></Icon>;
export const IconDownload = (p: IconProps) => <Icon {...p}><path d="M8 2.75v7.5M4.75 7 8 10.25 11.25 7M3 13.25h10" /></Icon>;
export const IconArrowLeft = (p: IconProps) => <Icon {...p}><path d="M12.5 8h-9M7 4.5 3.5 8 7 11.5" /></Icon>;
export const IconArrowRight = (p: IconProps) => <Icon {...p}><path d="M3.5 8h9M9 4.5 12.5 8 9 11.5" /></Icon>;
export const IconGrid = (p: IconProps) => <Icon {...p}><rect x="2.75" y="2.75" width="4" height="4" rx="0.75" /><rect x="9.25" y="2.75" width="4" height="4" rx="0.75" /><rect x="2.75" y="9.25" width="4" height="4" rx="0.75" /><rect x="9.25" y="9.25" width="4" height="4" rx="0.75" /></Icon>;
export const IconTable = (p: IconProps) => <Icon {...p}><rect x="2.25" y="3" width="11.5" height="10" rx="1" /><path d="M2.25 6.25h11.5M6.25 6.25v6.75" /></Icon>;
