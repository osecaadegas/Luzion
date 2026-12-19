const nonempty = value => value !== null && value !== undefined && value !== '' && (!Array.isArray(value) || value.length > 0);
const unique = (values, key = value => JSON.stringify(value)) => [...new Map(values.map(value => [key(value), value])).values()];

// Keep the published identity and confirmed specifications. Preserve the complete
// former record as provenance rather than deleting its publication history.
export function consolidationPlan(source, target, {name, specs, cover, timestamp}) {
  if (!source || !target || source.id === target.id) throw new Error('Indique dois produtos distintos.');
  if (source.stock_quantity > 0) throw new Error('Transfira primeiro as unidades em stock.');
  if (source.data?.mergedInto) throw new Error('Esta ficha já foi consolidada.');
  if (target.status !== 'published') throw new Error('O produto de destino deve estar publicado.');
  const data = {...source.data};
  for (const [key, value] of Object.entries(target.data || {})) if (nonempty(value)) data[key] = value;
  data.specs = {...source.data?.specs, ...target.data?.specs, ...specs};
  for (const key of ['images','documentation','keyFeatures','applications','variants','colours','relatedProducts']) {
    data[key] = unique([...(target.data?.[key] || []), ...(source.data?.[key] || [])], key === 'images' ? item => item.src || item.storagePath : key === 'documentation' ? item => item.url : undefined);
  }
  if (cover) data.images = unique([{src:cover,alt:name,fit:'contain'},...data.images], item => item.src || item.storagePath);
  data.mainImage = data.images[0]?.src || target.data?.mainImage;
  data.consolidation = {createdAt:timestamp,source:structuredClone(source),previousTarget:structuredClone(target)};
  return {
    source: {status:'archived',featured:false,sku:null,data:{...source.data,mergedInto:target.id,mergedAt:timestamp}},
    target: {name,model:'SQ4',sku:target.sku || source.sku,featured:target.featured || source.featured,
      display_order:Math.min(target.display_order,source.display_order),data}
  };
}
