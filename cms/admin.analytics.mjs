const portugalDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit'
});
const shortDate = new Intl.DateTimeFormat('pt-PT', {
  timeZone: 'UTC', day: 'numeric', month: 'short'
});
const periods = { 7: 1, 30: 5, 90: 15 };
const dayMs = 86400000;
const dayKey = timestamp => new Date(timestamp).toISOString().slice(0, 10);

export function analyticsPeriod(days, now = new Date()) {
  if (!Object.hasOwn(periods, days)) throw new RangeError('Período inválido.');
  const end = Date.parse(portugalDate.format(now));
  const start = end - (days - 1) * dayMs;
  return {
    start: dayKey(start),
    end: dayKey(end),
    // Include the previous UTC day so Lisbon midnight is covered during summer time.
    since: new Date(start - dayMs).toISOString(),
    until: now.toISOString(),
    days,
    interval: periods[days]
  };
}

export function summariseEnquiries(enquiries, period) {
  const stages = new Map(), products = new Map();
  const intervals = [];
  const firstDay = Date.parse(period.start);
  for (let offset = 0; offset < period.days; offset += period.interval) {
    const first = firstDay + offset * dayMs;
    const last = first + (Math.min(period.interval, period.days - offset) - 1) * dayMs;
    intervals.push({
      label: first === last ? shortDate.format(first) : shortDate.formatRange(first, last),
      count: 0
    });
  }
  let total = 0;
  for (const enquiry of enquiries) {
    const date = portugalDate.format(new Date(enquiry.created_at));
    if (date < period.start || date > period.end || Date.parse(enquiry.created_at) > Date.parse(period.until)) continue;
    const index = Math.floor((Date.parse(date) - firstDay) / dayMs / period.interval);
    intervals[index].count++;
    stages.set(enquiry.status, (stages.get(enquiry.status) ?? 0) + 1);
    products.set(enquiry.product_id, (products.get(enquiry.product_id) ?? 0) + 1);
    total++;
  }
  return { total, stages, products, intervals };
}
