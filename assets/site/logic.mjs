export function estimateSavings({ dailyDistance, daysPerMonth, currentConsumption, fuelPrice, electricityPrice, electricConsumption }) {
  const values = [dailyDistance, daysPerMonth, currentConsumption, fuelPrice, electricityPrice, electricConsumption].map(Number);
  if (values.some(value => !Number.isFinite(value) || value <= 0)) throw new Error('Introduza valores positivos em todos os campos.');
  if (dailyDistance > 500 || daysPerMonth > 31 || currentConsumption > 20 || fuelPrice > 5 || electricityPrice > 1 || electricConsumption > 50) throw new Error('Verifique os valores introduzidos.');
  const currentPer100 = currentConsumption * fuelPrice;
  const electricPer100 = electricConsumption * electricityPrice;
  const monthly = dailyDistance * daysPerMonth / 100 * (currentPer100 - electricPer100);
  return { monthly, yearly: monthly * 12, currentPer100, electricPer100 };
}

// Previous website's indicative regional distances and rate, restricted to microcar enquiries.
const regionalDistances = [
  [1000, 1999, 365], [2000, 2099, 300], [2400, 2499, 210],
  [2560, 2569, 330], [2900, 2999, 395], [3080, 3089, 170],
  [3000, 3099, 135], [3500, 3599, 125], [3800, 3899, 90],
  [4490, 4499, 45], [4000, 4499, 55],
  [4700, 4719, 10], [4750, 4759, 20], [4800, 4839, 25],
  [4900, 4999, 50], [5000, 5099, 110], [5300, 5399, 195],
  [6000, 6099, 270], [6300, 6399, 190], [7000, 7099, 420],
  [7300, 7399, 320], [7800, 7899, 480], [8000, 8999, 575]
];

export function estimateMicrocarDelivery(postcode) {
  if (!/^\d{4}-\d{3}$/.test(postcode)) throw new Error('Introduza um código postal no formato 0000-000.');
  const first = Number(postcode.slice(0, 4));
  const match = regionalDistances.find(([start, end]) => first >= start && first <= end);
  if (!match) return null;
  const distance = match[2];
  return { distanceKm: distance, estimatedEuro: distance <= 20 ? 0 : distance };
}

export async function submitEnquiry(endpoint, formData, send = fetch) {
  const response = await send(endpoint, { method: 'POST', body: formData, headers: { Accept: 'application/json' } });
  let result;
  try { result = await response.json(); }
  catch { throw new Error('O serviço de contacto devolveu uma resposta inválida.'); }
  if (!response.ok || result?.success !== true) throw new Error(result?.message || 'O pedido não foi aceite. Tente novamente.');
  return result;
}
