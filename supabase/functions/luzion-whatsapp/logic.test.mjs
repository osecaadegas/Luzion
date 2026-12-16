import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import {
  classifyLead,
  conversationForGemini,
  extractCustomerText,
  geminiModel,
  isRecentCustomerMessage,
  parseGeminiAnswer,
  requestsHuman,
  verifyMetaSignature,
} from './logic.mjs';

test('only a recent customer event can start an automatic WhatsApp reply', () => {
  const now=Date.parse('2026-12-15T15:00:00Z');
  assert.equal(isRecentCustomerMessage(String(now/1000-60),now),true);
  assert.equal(isRecentCustomerMessage(String(now/1000-3600),now),false);
  assert.equal(isRecentCustomerMessage(String(now/1000+3600),now),false);
  assert.equal(isRecentCustomerMessage(undefined,now),false);
});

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

test('qualifies actionable requests and keeps general human support separate', () => {
  for (const [intent,kind] of [['wantsQuote','proposta'],['wantsTestDrive','test-drive'],['wantsDemo','demonstracao'],['wantsFinance','financiamento'],['readyToBuy','proposta']]) {
    const result=classifyLead({}, {[intent]:true});
    assert.equal(result.qualified,true);
    assert.equal(result.handoff,true);
    assert.equal(result.enquiryType,kind);
  }
  const support=classifyLead({}, {wantsHuman:true});
  assert.equal(support.handoff,true);
  assert.equal(support.qualified,false);
  assert.equal(support.enquiryType,'informacao');
  assert.equal(classifyLead({}, {modelInterest:'Raider S4'}).status,'considering');
  assert.equal(requestsHuman('Olá! Quero falar com uma pessoa, por favor.'),true);
  assert.equal(requestsHuman('humano'),true);
  assert.equal(requestsHuman('Não quero falar com uma pessoa.'),false);
});

test('uses Gemini Pro and limits the information sent to the model', () => {
  assert.equal(geminiModel(),'gemini-3.1-pro-preview');
  assert.throws(()=>geminiModel('gemini-3.8-flash'));
  const [clean]=conversationForGemini([{direction:'inbound',phone:'351912345678',body:'Email teste@example.com. Ligue +351 912 345 678. IBAN PT50 0000 0000 0000 0000 0000 0.'}]);
  assert.deepEqual(clean,{direction:'inbound',body:'Email [email]. Ligue [número]. IBAN [IBAN].'});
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
