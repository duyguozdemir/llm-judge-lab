// Single source of truth for the tone and sector choices offered by the app.
// Order matters: it is the order shown in the form's <select> elements.

export const TONES = [
  { value: "excited", label: "Excited" },
  { value: "formal", label: "Formal" },
  { value: "friendly", label: "Friendly" },
  { value: "calm", label: "Calm" },
  { value: "playful", label: "Playful" },
  { value: "luxurious", label: "Luxurious" },
  { value: "urgent", label: "Urgent" },
] as const;

export const SECTORS = [
  { value: "automotive", label: "Automotive" },
  { value: "food", label: "Food" },
  { value: "banking", label: "Banking" },
  { value: "travel", label: "Travel" },
  { value: "healthcare", label: "Healthcare" },
  { value: "technology", label: "Technology" },
  { value: "fashion", label: "Fashion" },
] as const;

export type Tone = (typeof TONES)[number]["value"];
export type Sector = (typeof SECTORS)[number]["value"];

export const TONE_VALUES: readonly string[] = TONES.map((t) => t.value);
export const SECTOR_VALUES: readonly string[] = SECTORS.map((s) => s.value);
