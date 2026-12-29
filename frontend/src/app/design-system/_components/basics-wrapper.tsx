"use client";

import { ElevationSection, IconographySection, MotionSection, SpacingSection, TypographySection } from "./basics-sections";

/** Client wrapper so the server page can render the interactive motion demo. */
export function BasicsSections() {
  return (
    <>
      <TypographySection />
      <SpacingSection />
      <ElevationSection />
      <MotionSection />
      <IconographySection />
    </>
  );
}
