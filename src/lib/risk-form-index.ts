// Public navigation metadata only. The corresponding canonical Markdown templates
// are validated by tests and loaded separately on the policy-library route.
export const riskFormIndex = [
  ['01-volunteer-participation','Volunteer participation and risk acknowledgment'],
  ['02-media-consent','Optional media consent'],
  ['03-driver-verification','Driver and vehicle verification'],
  ['04-task-boundaries','Mutual aid task boundaries'],
  ['05-partner-host-mou','Partner host MOU'],
  ['06-event-participant','Event vendor and performer agreement'],
  ['07-incident-report','Incident and near-miss report'],
  ['08-equipment-inventory','Equipment inventory and storage'],
  ['09-broker-quote-checklist','Insurance broker quote checklist'],
] as const
