import Svg, { Circle, Path, Rect } from "react-native-svg";

type IconProps = { size?: number; color?: string };

export function FlameIcon({ size = 20, color = "#FF3A00" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
      <Path d="M12.6 2.2c.4 2.7-.8 4.9-2.2 6.4-1.3 1.4-2.1 2.5-2.1 4.1 0 1.3.9 2.4 2.1 2.7-.5-1.1-.3-2.5.7-3.4.9-.8 1.5-1.7 1.7-2.9 1.6 1.2 3.1 3.2 3.1 5.6 0 3.1-2.4 5.5-5.6 5.5-3.3 0-5.8-2.5-5.8-5.9 0-2.6 1.3-4.9 3.1-6.9 1.7-1.9 3.6-3.4 5-5.2Z" />
    </Svg>
  );
}

export function QrIcon({ size = 20, color = "#0A8767" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Rect x="3" y="3" width="7" height="7" rx="1.5" />
      <Rect x="14" y="3" width="7" height="7" rx="1.5" />
      <Rect x="3" y="14" width="7" height="7" rx="1.5" />
      <Path d="M14 14h3v3h-3zM20 14v.01M20 20h-3v-3M14 20h.01" />
    </Svg>
  );
}

export function CheckCircleIcon({ size = 20, color = "#0A8767" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx="12" cy="12" r="9.5" />
      <Path d="m8.5 12.3 2.4 2.4 4.8-5.2" />
    </Svg>
  );
}

export function ClockIcon({ size = 18, color = "#4A665C" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx="12" cy="12" r="9.5" />
      <Path d="M12 7v5l3.2 2" />
    </Svg>
  );
}

export function SunIcon({ size = 18, color = "#F2FBF7" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx="12" cy="12" r="4" />
      <Path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </Svg>
  );
}

export function MoonIcon({ size = 18, color = "#F2FBF7" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a6.7 6.7 0 0 0 9.8 9.8Z" />
    </Svg>
  );
}

export function ShieldIcon({ size = 16, color = "#0A8767" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M12 3 5 6v6c0 4.5 3 8.1 7 9.5 4-1.4 7-5 7-9.5V6l-7-3Z" />
      <Path d="m9.2 12.2 2 2 3.8-4.2" />
    </Svg>
  );
}

export function BellIcon({ size = 18, color = "#0A8767" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <Path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </Svg>
  );
}
