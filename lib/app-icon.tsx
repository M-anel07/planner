import { ImageResponse } from "next/og";

/** Icône de l'app : une page de calendrier cochée, générée en PNG. */
export function appIcon(size: number) {
  const u = size / 100;
  const ring = (left: number) => (
    <div style={{ position: "absolute", top: 10 * u, left: left * u, width: 10 * u, height: 22 * u, borderRadius: 5 * u, background: "#ffffff", display: "flex" }} />
  );
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: "#5fc2ba" }}>
        <div
          style={{
            position: "absolute",
            top: 20 * u,
            left: 14 * u,
            width: 72 * u,
            height: 66 * u,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            borderRadius: 13 * u,
            background: "#ffffff",
          }}
        >
          <div style={{ height: 20 * u, display: "flex", background: "#1c2942" }} />
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div
              style={{
                width: 34 * u,
                height: 18 * u,
                display: "flex",
                marginTop: -7 * u,
                borderLeft: `${9 * u}px solid #1c2942`,
                borderBottom: `${9 * u}px solid #1c2942`,
                transform: "rotate(-45deg)",
              }}
            />
          </div>
        </div>
        {ring(28)}
        {ring(62)}
      </div>
    ),
    { width: size, height: size },
  );
}
