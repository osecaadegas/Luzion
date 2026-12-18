export const defaults = [30, 6.5, 1.75, 0.22, 7];

export function estimate([km, litres, petrol, electricity, kwh], days = 30) {
  const gas = km / 100 * litres * petrol;
  const electric = km / 100 * kwh * electricity;
  const delta = gas - electric;
  return {
    costs: [gas * days, electric * days],
    saving: delta * days,
    monthly: delta * 30,
    yearly: delta * 365,
    // EPA: 8.887 kg of tailpipe CO₂ per US gallon of petrol.
    co2: km / 100 * litres * 365 * 8.887 / 3.785411784
  };
}
