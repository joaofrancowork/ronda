/**
 * NEWS2, the early warning score published by the Royal College of Physicians (2017). Six
 * measurements become one number that says how worried to be. Oxygen scale 1 only.
 */
export interface Vitals {
  breaths: number;
  oxygen: number;
  onOxygen: boolean;
  systolic: number;
  pulse: number;
  alert: boolean;
  temperature: number;
}

export type Measure =
  "breathing" | "oxygen" | "blood pressure" | "pulse" | "alertness" | "temperature";

/** Points for a value, from bands written as [highest value in the band, points]. */
const points = (value: number, bands: [upTo: number, points: number][]) =>
  bands.find(([upTo]) => value <= upTo)?.[1] ?? 0;

export function scoreParts(v: Vitals): Record<Measure, number> {
  return {
    breathing: points(v.breaths, [
      [8, 3],
      [11, 1],
      [20, 0],
      [24, 2],
      [Infinity, 3],
    ]),
    oxygen:
      points(v.oxygen, [
        [91, 3],
        [93, 2],
        [95, 1],
        [Infinity, 0],
      ]) + (v.onOxygen ? 2 : 0),
    "blood pressure": points(v.systolic, [
      [90, 3],
      [100, 2],
      [110, 1],
      [219, 0],
      [Infinity, 3],
    ]),
    pulse: points(v.pulse, [
      [40, 3],
      [50, 1],
      [90, 0],
      [110, 1],
      [130, 2],
      [Infinity, 3],
    ]),
    alertness: v.alert ? 0 : 3,
    temperature: points(v.temperature, [
      [35, 3],
      [36, 1],
      [38, 0],
      [39, 1],
      [Infinity, 2],
    ]),
  };
}

export const score = (vitals: Vitals) =>
  Object.values(scoreParts(vitals)).reduce((sum, part) => sum + part, 0);

/** From 5 up, the guidance asks for an urgent review. */
export const URGENT = 5;

/** The bands NEWS2 uses for a total: 7 up is an emergency, 5 and 6 are urgent. */
export const bandOf = (total: number) => (total >= 7 ? "high" : total >= URGENT ? "medium" : "low");
