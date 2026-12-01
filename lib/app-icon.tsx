import { ImageResponse } from "next/og";

/** Icône de l'app : trois créneaux aux couleurs de la palette, générée en PNG. */
export function appIcon(size: number) {
  const u = size / 100;
  const bar = (width: number, color: string) => (
    <div style={{ width: width * u, height: 11 * u, borderRadius: 6 * u, background: color, display: "flex" }} />
  );
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          justifyContent: "center",
          gap: 9 * u,
          paddingLeft: 22 * u,
          background: "#1c2942",
        }}
      >
        {bar(56, "#5fc2ba")}
        {bar(38, "#ffffff")}
        {bar(48, "#5fc2ba")}
      </div>
    ),
    { width: size, height: size },
  );
}
