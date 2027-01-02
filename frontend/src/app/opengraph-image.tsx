import { ImageResponse } from "next/og";

/**
 * Default Open Graph / Twitter card image (1200x630), generated at build time
 * and served at /opengraph-image. Uses only system-safe inline styles.
 */
export const alt = "KARSAVENA — From raw ideas to traceable innovation";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px",
          background: "linear-gradient(135deg, #0b1424 0%, #14243f 55%, #1d3a63 100%)",
          color: "#f7f9fc",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ width: 44, height: 44, borderRadius: 12, background: "#5b9dff", display: "flex" }} />
          <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: 2 }}>KARSAVENA</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <div style={{ fontSize: 72, fontWeight: 700, lineHeight: 1.05, maxWidth: 960 }}>
            From raw ideas to traceable innovation
          </div>
          <div style={{ fontSize: 30, color: "#b9c7dc", maxWidth: 900 }}>
            Every idea has a flow: references, evidence, decisions and an evolution you can follow.
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 24, color: "#8fa3bf" }}>karsavena.my.id</div>
      </div>
    ),
    { ...size },
  );
}
