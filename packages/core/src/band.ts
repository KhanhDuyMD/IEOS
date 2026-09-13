export function clampBand(value: number): number {
  return Math.min(9, Math.max(0, value));
}

export function roundIeltsBand(value: number): number {
  return clampBand(Math.round(value * 2) / 2);
}

export function calculateOverallBand(bands: readonly number[]): number {
  if (bands.length === 0) throw new Error('At least one band is required');
  return roundIeltsBand(bands.reduce((sum, band) => sum + band, 0) / bands.length);
}

export function updateEstimatedBand(current: number, observed: number, weight: number): number {
  const safeWeight = Math.min(1, Math.max(0, weight));
  return roundIeltsBand(current + (observed - current) * safeWeight);
}
