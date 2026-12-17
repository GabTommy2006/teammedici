import { useId } from "react";

export function TeamMediciLogo({
  size = 38,
  className,
}: {
  size?: number;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const ringGrad = `${uid}-ring`;
  const greenGrad = `${uid}-green`;
  const limeGrad = `${uid}-lime`;
  const clipId = `${uid}-clip`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 200 200"
      width={size}
      height={size}
      className={className ? `tm-logo ${className}` : "tm-logo"}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={ringGrad} x1="100" y1="6" x2="100" y2="194" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#c9f31c" />
          <stop offset="52%" stopColor="#58ca45" />
          <stop offset="100%" stopColor="#0da87d" />
        </linearGradient>
        <linearGradient id={greenGrad} x1="40" y1="75" x2="90" y2="172" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6ad642" />
          <stop offset="60%" stopColor="#45c24a" />
          <stop offset="100%" stopColor="#14a87c" />
        </linearGradient>
        <linearGradient id={limeGrad} x1="46" y1="74" x2="94" y2="168" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#d8f71d" />
          <stop offset="100%" stopColor="#8ae22c" />
        </linearGradient>
        <clipPath id={clipId}>
          <circle cx="100" cy="100" r="75" />
        </clipPath>
      </defs>

      <circle
        className="tm-logo-ring"
        cx="100"
        cy="100"
        r="95"
        fill={`url(#${ringGrad})`}
        stroke="var(--logo-outer-stroke, #ffffff)"
        strokeWidth="3"
      />
      <circle cx="100" cy="100" r="86" fill="var(--logo-disc, #ffffff)" />
      <circle cx="100" cy="100" r="83.5" fill="var(--logo-dark-ring, #0a1210)" />
      <circle cx="100" cy="100" r="76" fill="var(--logo-disc, #ffffff)" />

      <g clipPath={`url(#${clipId})`}>
        <path
          className="tm-logo-star"
          fill="var(--logo-star, #0fa87c)"
          d="M 100 38 Q 104 60 119 71 Q 104 82 100 104 Q 96 82 81 71 Q 96 60 100 38 Z"
        />
        <g className="tm-leaf-left">
          <path
            fill={`url(#${greenGrad})`}
            d="M 96 174 C 58 164, 28 131, 33 84 C 34 74, 36 67, 39 63 C 38 90, 46 114, 63 134 C 76 149, 88 160, 96 174 Z"
          />
          <path
            fill={`url(#${limeGrad})`}
            d="M 96 170 C 87 148, 74 133, 60 118 C 47 104, 42 87, 43 70 C 48 90, 57 106, 72 121 C 84 134, 92 149, 96 170 Z"
          />
        </g>
        <g className="tm-leaf-right">
          <g transform="translate(200, 0) scale(-1, 1)">
            <path
              fill={`url(#${greenGrad})`}
              d="M 96 174 C 58 164, 28 131, 33 84 C 34 74, 36 67, 39 63 C 38 90, 46 114, 63 134 C 76 149, 88 160, 96 174 Z"
            />
            <path
              fill={`url(#${limeGrad})`}
              d="M 96 170 C 87 148, 74 133, 60 118 C 47 104, 42 87, 43 70 C 48 90, 57 106, 72 121 C 84 134, 92 149, 96 170 Z"
            />
          </g>
        </g>
      </g>
    </svg>
  );
}
