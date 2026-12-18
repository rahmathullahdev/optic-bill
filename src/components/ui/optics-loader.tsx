"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";

interface OpticsLoaderProps {
  size?: "sm" | "md" | "lg";
  label?: string;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<OpticsLoaderProps["size"]>, string> = {
  sm: "w-16 h-auto",
  md: "w-24 h-auto",
  lg: "w-32 h-auto",
};

const SIZE_PX: Record<NonNullable<OpticsLoaderProps["size"]>, number> = { sm: 64, md: 96, lg: 128 };

export function OpticsLoader({
  size = "md",
  label,
  className,
}: OpticsLoaderProps) {
  const rawId = useId();
  const uid = rawId.replace(/:/g, "");
  const leftClipId = `${uid}-lensL`;
  const rightClipId = `${uid}-lensR`;

  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-2 select-none",
        className
      )}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 200 140"
        role="img"
        aria-label={label || "Loading"}
        // Size in the markup too, so the logo stays small while the stylesheet is still loading.
        width={SIZE_PX[size]}
        className={SIZE_CLASSES[size]}
      >
        <style>{`
          .ol-frame {
            fill: none;
            stroke: #635CCD;
            stroke-width: 6;
            stroke-linecap: round;
            stroke-linejoin: round;
          }
          .ol-lens-ring {
            stroke-dasharray: 176;
            stroke-dashoffset: 176;
            animation: ol-draw 2.4s ease-in-out infinite;
          }
          .ol-lens-ring-r {
            animation-delay: 0.15s;
          }
          .ol-bridge, .ol-temple {
            stroke-dasharray: 40;
            stroke-dashoffset: 40;
            animation: ol-draw 2.4s ease-in-out infinite;
            animation-delay: 0.3s;
          }
          @keyframes ol-draw {
            0% { stroke-dashoffset: 176; }
            40%, 80% { stroke-dashoffset: 0; }
            100% { stroke-dashoffset: -176; }
          }
          .ol-lens-fill {
            fill: #E6E4F8;
            opacity: 0.7;
          }
          .ol-pupil {
            fill: #635CCD;
            animation: ol-look 2.4s ease-in-out infinite;
          }
          @keyframes ol-look {
            0%, 15% { transform: translateX(0); }
            30%, 45% { transform: translateX(-9px); }
            60%, 75% { transform: translateX(9px); }
            90%, 100% { transform: translateX(0); }
          }
          .ol-glint {
            fill: #ffffff;
            opacity: 0.85;
            animation: ol-shine 2.4s ease-in-out infinite;
          }
          @keyframes ol-shine {
            0%, 35% { transform: translateX(-70px) skewX(-20deg); }
            65%, 100% { transform: translateX(70px) skewX(-20deg); }
          }
          .ol-dot {
            fill: #635CCD;
            animation: ol-pulse 1.2s ease-in-out infinite;
            transform-box: fill-box;
            transform-origin: center;
          }
          .ol-dot:nth-of-type(2) {
            animation-delay: 0.2s;
          }
          .ol-dot:nth-of-type(3) {
            animation-delay: 0.4s;
          }
          @keyframes ol-pulse {
            0%, 100% { opacity: 0.25; transform: scale(0.7); }
            50% { opacity: 1; transform: scale(1); }
          }
        `}</style>

        <defs>
          <clipPath id={leftClipId}>
            <circle cx="60" cy="60" r="25" />
          </clipPath>
          <clipPath id={rightClipId}>
            <circle cx="140" cy="60" r="25" />
          </clipPath>
        </defs>

        {/* lenses */}
        <circle className="ol-lens-fill" cx="60" cy="60" r="25" />
        <circle className="ol-lens-fill" cx="140" cy="60" r="25" />

        {/* eyes looking around */}
        <circle className="ol-pupil" cx="60" cy="62" r="7" />
        <circle className="ol-pupil" cx="140" cy="62" r="7" />

        {/* shine sweep */}
        <g clipPath={`url(#${leftClipId})`}>
          <rect className="ol-glint" x="52" y="20" width="9" height="80" />
        </g>
        <g clipPath={`url(#${rightClipId})`}>
          <rect className="ol-glint" x="132" y="20" width="9" height="80" />
        </g>

        {/* frame */}
        <circle className="ol-frame ol-lens-ring" cx="60" cy="60" r="28" />
        <circle
          className="ol-frame ol-lens-ring ol-lens-ring-r"
          cx="140"
          cy="60"
          r="28"
        />
        <path className="ol-frame ol-bridge" d="M88 56 Q100 44 112 56" />
        <path className="ol-frame ol-temple" d="M32 54 L12 44" />
        <path className="ol-frame ol-temple" d="M168 54 L188 44" />

        {/* loading dots */}
        <g>
          <circle className="ol-dot" cx="86" cy="118" r="6" />
          <circle className="ol-dot" cx="100" cy="118" r="6" />
          <circle className="ol-dot" cx="114" cy="118" r="6" />
        </g>
      </svg>

      {label && (
        <p className="text-sm text-muted-foreground font-medium">{label}</p>
      )}
    </div>
  );
}
