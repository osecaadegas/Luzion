import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import {
  classifyLead,
  extractCustomerText,
  parseGeminiAnswer,
  verifyMetaSignature,
} from './logic.mjs';

test('distinguishes a price question from a sales handoff', () => {
  const information = parseGeminiAnswer(JSON.stringify({
    reply: 'O preço anunciado começa em 7.995€.',
    modelInterest: '', purchaseTiming: '', summary: 'Pergunta pelo preço.',
    wantsQuote: false, wantsTestDrive: false, readyToBuy: false, wantsHuman: false,
  }));
  assert.equal(classifyLead({}, information).status, 'information');

  const quote = { ...information, wantsQuote: true };
  assert.equal(classifyLead({}, quote).handoff, true);
  assert.equal(classifyLead({}, quote).status, 'human');
});

test('carries purchase intent across messages and hands off a test drive', () => {
  const prior = { model_interest: 'modelo de três rodas', ready_to_buy: false };
  const answer = {
    reply: 'Podemos organizar um test drive.',
    modelInterest: '', purchaseTiming: '', summary: '',
    wantsQuote: false, wantsTestDrive: true, readyToBuy: false, wantsHuman: false,
  };
  const result = classifyLead(prior, answer);
  assert.equal(result.model_interest, 'modelo de três rodas');
  assert.equal(result.wants_test_drive, true);
  assert.equal(result.handoff, true);
});

test('rejects unusable AI output and extracts supported WhatsApp replies', () => {
  assert.throws(() => parseGeminiAnswer('{"reply":""}'));
  assert.equal(extractCustomerText({ type: 'interactive', interactive: { button_reply: { title: 'Quero test drive' } } }), 'Quero test drive');
  assert.equal(extractCustomerText({ type: 'image' }), '');
});

test('accepts only a valid Meta HMAC over the original request body', async () => {
  const body = new TextEncoder().encode('{"entry":[]}');
  const signature = `sha256=${createHmac('sha256', 'secret').update(body).digest('hex')}`;
  assert.equal(await verifyMetaSignature(body, signature, 'secret'), true);
  assert.equal(await verifyMetaSignature(body, signature, 'wrong'), false);
  assert.equal(await verifyMetaSignature(new TextEncoder().encode('{}'), signature, 'secret'), false);
  assert.equal(await verifyMetaSignature(body, 'sha256=invalid', 'secret'), false);
});
