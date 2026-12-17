export const roles = {super:'Super administrador',admin:'Administrador',manager:'Gestor',commercial:'Colaborador comercial',editor:'Editor de conteúdo',analyst:'Analista',
  affiliate_manager:'Gestor de parceiros',finance_manager:'Gestor financeiro'};
// Controla apenas a navegação. As decisões sobre dados são sempre da RLS/RPC e da API.
export function permissions(current){
  const canManageSales = () => ['super','admin'].includes(current()?.role);
  const canManage = () => ['super','admin','manager'].includes(current()?.role);
  const canReviewWhatsAppContacts = () => ['super','admin'].includes(current()?.role);
  const canProcure = () => ['super','admin'].includes(current()?.role);
  const canViewReports = () => canManage() || current()?.role==='analyst';
  const canViewLeads = () => canManage() || current()?.role==='commercial';
  const canEditContent = () => canManage() || current()?.role==='editor';
  const canViewPartners=()=>canManage() || ['affiliate_manager','finance_manager'].includes(current()?.role);
  return {canManageSales,canManage,canReviewWhatsAppContacts,canProcure,canViewReports,canViewLeads,canEditContent,canViewPartners};
}
