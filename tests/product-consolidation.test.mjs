import test from 'node:test';
import assert from 'node:assert/strict';
import {consolidationPlan} from '../cms/product-consolidation.mjs';
import {publicVehicle} from '../assets/site/luzion-colours.mjs';
import {publishedProducts} from '../data/catalogue.mjs';
import {createRenderer} from '../scripts/render-site.mjs';

test('transferred manuals work with both original and escaped filenames',()=>{
  const product=publishedProducts.find(item=>item.slug==='xiangyuan-sx-sq4');
  for(const url of ['/assets/manuais/MANUAL DO UTILIZADOR LUZION X.pdf','/assets/manuais/MANUAL%20DO%20UTILIZADOR%20LUZION%20X.pdf']){
    const html=createRenderer({dynamic:true}).productPage({...product,documentation:[{url,label:'Manual Luzion'}]});
    assert.ok(html.includes('href="/assets/manuais/MANUAL%20DO%20UTILIZADOR%20LUZION%20X.pdf"'));
    assert.ok(!html.includes('MANUAL%2520DO'));
  }
});

test('public names preserve the consolidated SQ4 identity without renaming other models',()=>{
  assert.deepEqual(publicVehicle({slug:'xiangyuan-sx-sq4',name:'Old name',model:'SX-SQ4'}),{slug:'xiangyuan-sx-sq4',name:'Microcarro Luzion SQ4',model:'SQ4'});
  assert.equal(publicVehicle({slug:'luzion-tres-rodas'}).name,'Luzion SQ3');
});

test('consolidation keeps the published identity, source documents and complete history',()=>{
  const source={id:'old',status:'draft',sku:'SQ4',featured:true,display_order:0,data:{videoUrl:'video',specs:{motorPower:'old',charger:'Externo'},images:[{src:'red'}],documentation:[{url:'manual'}]}};
  const target={id:'current',status:'published',sku:null,featured:false,display_order:7,data:{videoUrl:'',specs:{motorPower:'confirmed'},images:[{src:'blue'}]}};
  const result=consolidationPlan(source,target,{name:'Microcarro Luzion SQ4',cover:'alpha',specs:{motorPower:'3 000 W'},timestamp:'now'});
  assert.equal(result.source.status,'archived');
  assert.equal(result.source.data.mergedInto,target.id);
  assert.equal(result.target.sku,'SQ4');
  assert.equal(result.target.featured,true);
  assert.equal(result.target.data.videoUrl,'video');
  assert.equal(result.target.data.specs.motorPower,'3 000 W');
  assert.equal(result.target.data.specs.charger,'Externo');
  assert.deepEqual(result.target.data.images.map(item=>item.src),['alpha','blue','red']);
  assert.deepEqual(result.target.data.consolidation.source,source);
  assert.deepEqual(result.target.data.consolidation.previousTarget,target);
  assert.throws(()=>consolidationPlan({...source,stock_quantity:1},target,{}),/stock/);
  assert.throws(()=>consolidationPlan({...source,data:{mergedInto:target.id}},target,{}),/consolidada/);
});
