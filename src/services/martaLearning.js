import { query } from '../core/apiClient.js';

// RLS and the two RPCs are authoritative. Only the server captures message text.
const context = 'id,created_at,event_type,channel,failure_type,topic,marked_at,notes,client_last_message,marta_previous_reply,human_reply_sent';
export const pageSize = 12;

export function pendingInterventions(db, contact) {
  return query(db.from('marta_learning_logs').select(context)
    .eq('contact_id',contact).eq('review_status','pending')
    .order('created_at',{ascending:false}).order('id',{ascending:false}).limit(20));
}

export function flagIntervention(db, {contact, log, failure, topic, notes}) {
  return query(db.rpc('cms_flag_marta_case',{
    p_contact:contact,p_log:log || null,p_failure:failure,p_topic:topic,p_notes:notes.trim() || null
  }));
}

export function reviewQueue(db, {status, topic, event, page}) {
  const start = page * pageSize;
  const request = db.from('marta_learning_logs')
    .select(context + ',review_status,sanitized_pattern,marta_learned_patterns(weight)')
    .eq('review_status',status);
  if (topic) request.eq('topic',topic);
  if (event) request.eq('event_type',event);
  if (status === 'pending') request.order('marked_at',{ascending:false,nullsFirst:false});
  return query(request.order('created_at',{ascending:false}).order('id',{ascending:false})
    .range(start,start+pageSize));
}

export function reviewIntervention(db, entry, style, topic, weight) {
  return query(db.rpc('cms_review_marta_case',{
    p_log:entry.id,p_previous:entry.review_status,p_style:style || null,
    p_topic:topic,p_weight:Number(weight)
  }));
}
