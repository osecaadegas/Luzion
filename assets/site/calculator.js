import { estimateSavings } from './logic.mjs';

const form = document.getElementById('savings-calculator');
if (form) {
  const euro = value => new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format(value);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const error = document.getElementById('calculator-error');
    error.textContent = '';
    try {
      const inputs = Object.fromEntries(['dailyDistance', 'daysPerMonth', 'currentConsumption', 'fuelPrice', 'electricityPrice', 'electricConsumption'].map(id => [id, Number(document.getElementById(id).value)]));
      const result = estimateSavings(inputs);
      document.getElementById('moneySaved').textContent = euro(result.monthly);
      document.getElementById('yearSavings').textContent = euro(result.yearly);
      document.getElementById('currentCost').textContent = euro(result.currentPer100);
      document.getElementById('luzionCost').textContent = euro(result.electricPer100);
    } catch (reason) {
      error.textContent = reason.message;
    }
  });
}

const chatButton = document.querySelector("[data-calculator-chat]");
chatButton?.addEventListener("click", () => document.querySelector("[data-chat-open]")?.click());
