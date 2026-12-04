import type { AnalysisDistribution, ProbabilityMeasure } from "braided-stream/core";

type DensityPoint = [value: number, density: number];

export interface TooltipDistribution {
  domain: [number, number];
  bins: { low: number; high: number; density: number }[];
  curve: DensityPoint[];
  median: number;
  mean: number;
  modes: DensityPoint[];
  pointMass: number | null;
  basinBoundaries: readonly number[];
}

export function sampleTooltipDistribution(measure: ProbabilityMeasure, analysis: AnalysisDistribution): TooltipDistribution {
  const { summary, pointMass, basinBoundaries } = analysis;
  const { representative: median, mean, bandwidth } = summary;
  if (pointMass !== null) {
    const padding = Math.max(1, pointMass * 0.05);
    return {
      domain: [Math.max(0, pointMass - padding), pointMass + padding],
      bins: [], curve: [], median, mean, modes: [], pointMass, basinBoundaries,
    };
  }

  let min = Infinity;
  let max = 0;
  for (const part of measure.components) {
    min = Math.min(min, part.kind === "atom" ? part.value : part.low);
    max = Math.max(max, part.kind === "atom" ? part.value : part.high);
  }
  const count = Math.min(16, Math.max(4, Math.ceil(Math.sqrt(measure.components.length))));
  const width = (max - min) / count;
  const bins = Array.from({ length: count }, (_, index) => ({
    low: min + index * width,
    high: index === count - 1 ? max : min + (index + 1) * width,
    density: 0,
  })).filter(bin => bin.high > bin.low);
  for (const part of measure.components) {
    if (part.kind === "atom") {
      const bin = bins.find(bin => part.value < bin.high) ?? bins.at(-1)!;
      bin.density += part.mass / (bin.high - bin.low);
    } else {
      for (const bin of bins) {
        const overlap = Math.max(0, Math.min(bin.high, part.high) - Math.max(bin.low, part.low));
        bin.density += part.mass * (overlap / (part.high - part.low)) / (bin.high - bin.low);
      }
    }
  }

  const low = Math.max(0, min - 4 * bandwidth);
  const high = max + 4 * bandwidth;
  const points = new Set(Array.from({ length: 161 }, (_, index) => low + (high - low) * index / 160));
  const modes: DensityPoint[] = summary.modes.map(({ location }) => [location, analysis.density(location)]);
  // Keep narrow modes visible when the raw support spans a wide range.
  for (const [location] of modes) {
    for (let step = -8; step <= 8; step++) {
      const value = location + step * bandwidth / 2;
      if (value >= low && value <= high) points.add(value);
    }
  }
  const curve: DensityPoint[] = [...points].sort((a, b) => a - b).map(value => [value, analysis.density(value)]);
  return { domain: [low, high], bins, curve, median, mean, modes, pointMass, basinBoundaries };
}
