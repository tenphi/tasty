// Glaze seeds use percentages. The standalone playground config mirrors these
// so a downloaded example can run without importing the site.
export const brandBlue = { hue: 271, saturation: 84 };
export const brandRed = { hue: 29, saturation: 82 };

// Neutrals shared by the editor and Cookbook: the brand hue at a small factor
// of its saturation. The hue is absolute so the tint themes that extend the
// blue one keep these neutrals. Tone 100 makes the light surface plain white.
export const surface = { hue: brandBlue.hue, tone: 100, saturation: 0.15 };
export const ink = { hue: brandBlue.hue, tone: 5, saturation: 0.02 };
export const secondary = { hue: brandBlue.hue, tone: 31, saturation: 0.05 };
export const line = { hue: brandBlue.hue, saturation: 0.06 };
