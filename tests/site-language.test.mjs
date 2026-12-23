import test from 'node:test';
import assert from 'node:assert/strict';
import {countryLanguage,requestLanguage,martaLanguageCopy} from '../assets/site/languages.mjs';
import {publicTranslationTexts,validateTranslations,translatePublicTexts,protectTranslationValues} from '../cms/site-language.mjs';
import {conversationLanguage} from '../cms/support-chat-policy.mjs';
import {createRenderer} from '../scripts/render-site.mjs';
const turns=text=>[{role:'user',parts:[{text}]}];
test('country default and browser fallback use only supported languages and trusted geo',()=>{
 assert.equal(countryLanguage('FR','en'),'fr');assert.equal(countryLanguage('PT','fr'),'pt');assert.equal(countryLanguage('GB','pt'),'en');assert.equal(countryLanguage('BR'),'pt');
 assert.equal(countryLanguage('BE','nl;q=1,fr;q=0.9,en;q=0.8'),'fr');assert.equal(countryLanguage('', 'de;q=0,en;q=0.8'),'en');assert.equal(countryLanguage('JP','ja'),'en');assert.equal(countryLanguage(''),'pt');
 assert.equal(requestLanguage({headers:{'x-vercel-ip-country':'FR','accept-language':'en'}},false),'en');assert.equal(requestLanguage({headers:{'x-vercel-ip-country':'FR','accept-language':'en'}},true),'fr');
});
test('Marta starts with the default, switches on customer language and retains ambiguous replies',()=>{
 assert.equal(conversationLanguage(turns('ok'),{language:'fr'}),'fr');assert.equal(conversationLanguage(turns('What is the price?'),{language:'fr'}),'en');assert.equal(conversationLanguage(turns('Quero saber o preço'),{language:'en'}),'pt');assert.equal(conversationLanguage(turns('Bonjour'),{language:'de'}),'fr');assert.equal(conversationLanguage(turns('Danke'),{language:'en'}),'de');
 for(const copy of Object.values(martaLanguageCopy)){assert.ok(copy.greeting.includes('Marta'));assert.ok(copy.virtual);assert.ok(copy.privacy);}
});
test('translation extracts public copy but excludes scripts, customer input and source URLs',()=>{
 const html='<p>Preço &amp; condições: 100 €</p><script>private-secret</script><textarea>customer private message</textarea><input value="private input" placeholder="A sua pergunta"><p>https://example.com</p>';
 const source=publicTranslationTexts(html);assert.ok(source.includes('Preço & condições: 100 €'));assert.ok(source.includes('A sua pergunta'));assert.ok(!source.some(text=>/private|https:/.test(text)));
 assert.throws(()=>validateTranslations(['Até 100 km — 45 km/h'],['Up to 200 km — 45 km/h']));assert.throws(()=>validateTranslations(['A','B'],['A']));assert.deepEqual(validateTranslations(['Preço 100 €'],['Price 100 €']),['Price 100 €']);
});
test('public translation uses structured output and reuses a complete cached result',async()=>{
 let calls=0;const options={apiKey:'test',fetchImpl:async(url,request)=>{calls++;assert.ok(!request.body.includes('customer private'));return {ok:true,json:async()=>({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({translations:[JSON.parse(JSON.parse(request.body).contents[0].parts[0].text)[0].replace('Preço teste','Price test')]})}]}}]})};}};
 const first=await translatePublicTexts(['Preço teste 123 €'],'en',options);const second=await translatePublicTexts(['Preço teste 123 €'],'en',options);assert.equal(calls,1);assert.deepEqual(first,second);
});
test('all public pages provide a manual language selector without exposing withdrawn parts',async()=>{
 const renderer=createRenderer();const pages=await renderer.getPages();for(const [path,page] of pages){if(!page.includes('http-equiv="refresh"'))assert.ok(page.includes('data-site-language-select'),path);assert.ok(!page.includes('href="/pecas/'),path);}assert.equal(renderer.routes().has('/pecas/'),false);
});

test('price punctuation and technical values remain exact even in French translations',()=>{
 const original='Desde 7.995 € · SQ4 · até 100 km/h · IVA 23%';
 const masked=protectTranslationValues(original);
 assert.ok(!masked.text.includes('7.995'));
 const restored=masked.restore(masked.text.replace('Desde','À partir de').replace('até','jusqu’à'));
 assert.equal(restored,'À partir de 7.995 € · SQ4 · jusqu’à 100 km/h · IVA 23%');
 assert.throws(()=>masked.restore(masked.text.replace('__LZ_0__','7 995')));
 assert.throws(()=>masked.restore(masked.text+' __LZ_0__'));
});
