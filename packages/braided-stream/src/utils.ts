export function clamp(value: number, lower: number, upper: number): number {
  return Math.max(lower, Math.min(upper, value));
}

export function clampTimeRange(length: number, start: number, end: number): [number, number] {
  const first = clamp(Math.floor(start), 0, length - 1);
  return [first, clamp(Math.floor(end), first, length - 1)];
}

export function compensatedAccumulator() {
  let sum = 0;
  let correction = 0;
  return {
    add(value: number) {
      const next = sum + value;
      correction += Math.abs(sum) >= Math.abs(value) ? sum - next + value : value - next + sum;
      sum = next;
    },
    value: () => sum + correction,
  };
}

export function compensatedSum(values: readonly number[]): number {
  const total = compensatedAccumulator();
  for (const value of values) total.add(value);
  return total.value();
}
