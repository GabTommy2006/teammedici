import Svg, { Circle, ClipPath, Defs, G, LinearGradient, Path, Stop } from "react-native-svg";
import { lightPalette, type Palette } from "../theme";

export function TeamMediciLogo({
  size = 44,
  palette = lightPalette,
  onDark = false,
}: {
  size?: number;
  palette?: Palette;
  onDark?: boolean;
}) {
  const disc = onDark ? "#FFFFFF" : palette.logoDisc;
  const darkRing = onDark ? "#0A1210" : palette.logoDarkRing;
  const outerStroke = onDark ? "#FFFFFF" : palette.logoOuterStroke;
  const starColor = onDark ? "#0FA87C" : palette.logoStar;

  return (
    <Svg viewBox="0 0 200 200" width={size} height={size}>
      <Defs>
        <LinearGradient id="tmRingGrad" x1="100" y1="6" x2="100" y2="194" gradientUnits="userSpaceOnUse">
          <Stop offset="0%" stopColor="#c9f31c" />
          <Stop offset="52%" stopColor="#58ca45" />
          <Stop offset="100%" stopColor="#0da87d" />
        </LinearGradient>
        <LinearGradient id="tmGreenGrad" x1="40" y1="75" x2="90" y2="172" gradientUnits="userSpaceOnUse">
          <Stop offset="0%" stopColor="#6ad642" />
          <Stop offset="60%" stopColor="#45c24a" />
          <Stop offset="100%" stopColor="#14a87c" />
        </LinearGradient>
        <LinearGradient id="tmLimeGrad" x1="46" y1="74" x2="94" y2="168" gradientUnits="userSpaceOnUse">
          <Stop offset="0%" stopColor="#d8f71d" />
          <Stop offset="100%" stopColor="#8ae22c" />
        </LinearGradient>
        <ClipPath id="tmClip">
          <Circle cx="100" cy="100" r="75" />
        </ClipPath>
      </Defs>

      <Circle cx="100" cy="100" r="95" fill="url(#tmRingGrad)" stroke={outerStroke} strokeWidth={3} />
      <Circle cx="100" cy="100" r="86" fill={disc} />
      <Circle cx="100" cy="100" r="83.5" fill={darkRing} />
      <Circle cx="100" cy="100" r="76" fill={disc} />

      <G clipPath="url(#tmClip)">
        <Path
          fill={starColor}
          d="M 100 38 Q 104 60 119 71 Q 104 82 100 104 Q 96 82 81 71 Q 96 60 100 38 Z"
        />
        <G>
          <Path
            fill="url(#tmGreenGrad)"
            d="M 96 174 C 58 164, 28 131, 33 84 C 34 74, 36 67, 39 63 C 38 90, 46 114, 63 134 C 76 149, 88 160, 96 174 Z"
          />
          <Path
            fill="url(#tmLimeGrad)"
            d="M 96 170 C 87 148, 74 133, 60 118 C 47 104, 42 87, 43 70 C 48 90, 57 106, 72 121 C 84 134, 92 149, 96 170 Z"
          />
        </G>
        <G transform="translate(200, 0) scale(-1, 1)">
          <Path
            fill="url(#tmGreenGrad)"
            d="M 96 174 C 58 164, 28 131, 33 84 C 34 74, 36 67, 39 63 C 38 90, 46 114, 63 134 C 76 149, 88 160, 96 174 Z"
          />
          <Path
            fill="url(#tmLimeGrad)"
            d="M 96 170 C 87 148, 74 133, 60 118 C 47 104, 42 87, 43 70 C 48 90, 57 106, 72 121 C 84 134, 92 149, 96 170 Z"
          />
        </G>
      </G>
    </Svg>
  );
}
