import { receivingLines } from '../../../cms/admin.procurement-xlsx.mjs';
import {groupRows} from '../../core/collections.js';

// Keep in sync with cms_admin_overview. Drafts, trash and cancelled orders are never incoming.
export const openStates = ['processing','pending_approval','ready','sent','quotation','confirmed','deposit','production','ready_shipping','shipped','customs'];
export const receivableStates = ['processing','shipped','customs'];
export const closedStates = ['received','completed'];

// An order may have legacy VIN receipts or quantity checklists. VINs attached to
// a checklist are identifiers, not a second stock movement.
export function receiptProgress(order, lines, parts, vehicles, receivedParts, checklist = []) {
  const ids = new Set(checklist.map(row=>row.receipt_id));
  const {vehicleLines,partLines} = receivingLines(order,lines,parts,
    vehicles.filter(unit=>!unit.receipt_id || !ids.has(unit.receipt_id)),receivedParts);
  const apply = (line, kind, key) => {
    const accepted = checklist.filter(row=>row.kind===kind && row[key]===line[key])
      .reduce((sum,row)=>sum+row.accepted,0);
    const pending = Math.max(0,line.pending-accepted);
    return {...line,pending,received:line.quantity-pending};
  };
  const cars = vehicleLines.map(line=>apply(line,'vehicle','position'));
  const spares = partLines.filter(line=>line.quantity>0).map(line=>apply(line,'part','part_id'));
  return {
    vehicleLines:cars, partLines:spares,
    pendingVehicles:cars.reduce((sum,line)=>sum+line.pending,0),
    pendingParts:spares.reduce((sum,line)=>sum+line.pending,0),
    received:[...cars,...spares].reduce((sum,line)=>sum+line.received,0)
  };
}

export async function collectPages(create) {
  const rows=[];
  for(let offset=0;;offset+=500) {
    const {data,error}=await create().range(offset,offset+499);
    if(error)throw error;
    rows.push(...data);
    if(data.length<500)return rows;
  }
}

export async function checklistRows(db, ids) {
  if(!ids.length)return [];
  try {
    return await collectPages(()=>db.from('cms_supplier_receipt_lines')
      .select('order_id,receipt_id,kind,position,part_id,accepted,discrepancy,discrepancy_quantity,note')
      .in('order_id',ids).order('order_id').order('receipt_id').order('position').order('part_id'));
  } catch(error) {
    // Older installations can still use the original VIN workflow.
    if(['PGRST205','42P01'].includes(error.code))return null;
    throw error;
  }
}

export async function incomingOrders(db) {
  const active=await collectPages(()=>db.from('cms_purchase_orders')
    .select('id,number,status,expected_date,supplier_snapshot').is('deleted_at',null)
    .in('status',openStates).order('expected_date',{nullsFirst:false}).order('id'));
  const result=[];
  for(let offset=0;offset<active.length;offset+=50) {
    const batch=active.slice(offset,offset+50);
    const ids=batch.map(order=>order.id);
    const read=(table,columns,...sort)=>collectPages(()=>sort.reduce((op,key)=>op.order(key),
      db.from(table).select('order_id,'+columns).in('order_id',ids).order('order_id')));
    const groups=await Promise.all([
      read('cms_purchase_order_items','position,quantity,snapshot','position'),
      read('cms_purchase_order_parts','part_id,quantity,snapshot','part_id'),
      read('cms_received_vehicles','position,serial,receipt_id','position','serial'),
      read('cms_received_parts','ordered_part_id,quantity,receipt_id','receipt_id'),
      checklistRows(db,ids)
    ]);
    if(!groups[4] && batch.some(order=>order.status==='processing'))throw Error('Checklist indisponível.');
    const grouped=groups.map(items=>groupRows(items||[],row=>row.order_id));
    for(const order of batch){
      const progress=receiptProgress(order,...grouped.map(group=>group.get(order.id) || []));
      result.push({...order,...progress});
    }
  }
  return result;
}

// The same operation on the same saved revision has one key even after a
// timeout, a reload or simultaneous clicks in two tabs. No VIN is persisted locally.
export async function receiptKey(order,entry) {
  const data=new TextEncoder().encode(JSON.stringify([order.id,order.version,entry]));
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',data),0,16);
  bytes[6]=(bytes[6]&15)|128;
  bytes[8]=(bytes[8]&63)|128;
  const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}

export function parseSerials(value,accepted) {
  const serials=value.split(/\r?\n/).map(v=>v.trim().toUpperCase()).filter(Boolean);
  if(serials.length && (serials.length!==accepted || serials.some(v=>v.length<3 || v.length>100) ||
      new Set(serials).size!==serials.length))
    throw Error('Indica um VIN ou chassis diferente por veículo recebido, com 3 a 100 caracteres.');
  return serials;
}
