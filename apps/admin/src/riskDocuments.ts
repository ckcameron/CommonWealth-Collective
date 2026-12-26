import policy from '../../../docs/insurance-risk-management-policy.md?raw'
import participation from '../../../docs/risk-forms/01-volunteer-participation.md?raw'
import media from '../../../docs/risk-forms/02-media-consent.md?raw'
import driver from '../../../docs/risk-forms/03-driver-verification.md?raw'
import task from '../../../docs/risk-forms/04-task-boundaries.md?raw'
import partner from '../../../docs/risk-forms/05-partner-host-mou.md?raw'
import event from '../../../docs/risk-forms/06-event-participant.md?raw'
import incident from '../../../docs/risk-forms/07-incident-report.md?raw'
import inventory from '../../../docs/risk-forms/08-equipment-inventory.md?raw'
import broker from '../../../docs/risk-forms/09-broker-quote-checklist.md?raw'

const documents=[
 ['insurance-risk-management-policy.md','Organizational insurance and risk management policy',policy],
 ['01-volunteer-participation.md','CW-R01 — Volunteer participation and assumption of risk',participation],
 ['02-media-consent.md','CW-R02 — Optional media permission',media],
 ['03-driver-verification.md','CW-R03 — Driver and vehicle acknowledgment / verification',driver],
 ['04-task-boundaries.md','CW-R04 — Mutual aid task boundaries and assignment checklist',task],
 ['05-partner-host-mou.md','CW-R05 — Partner host memorandum of understanding',partner],
 ['06-event-participant.md','CW-R06 — Event vendor, exhibitor and performer agreement',event],
 ['07-incident-report.md','CW-R07 — Incident / near-miss report',incident],
 ['08-equipment-inventory.md','CW-R08 — Equipment inventory and home-storage checklist',inventory],
 ['09-broker-quote-checklist.md','CW-R09 — Insurance quotation and readiness checklist',broker],
] as const

// Blank draft materials only. No editable field, upload, POST, or private data.
export const riskDocumentsMarkup=()=>`<section class="panel" id="risk-document-panel"><div class="risk-document-controls">
<p class="eyebrow">GOVERNANCE / SAFETY &amp; INSURANCE</p><h2>SAFETY POLICY &amp; BLANK FORMS</h2>
<p>Draft for counsel, broker and governing-body review. Not adopted, not for execution, and not proof of insurance. Download a blank editable Markdown file or print/save a PDF. Do not enter or submit any personal information here.</p>
<label>Choose document<select id="risk-document-select"></select></label>
<button type="button" id="risk-document-download" class="primary">DOWNLOAD EDITABLE MARKDOWN</button>
<button type="button" id="risk-document-print" class="quiet">PRINT / SAVE PDF</button>
<p role="status" id="risk-document-status"></p></div><article id="risk-document-preview"><h3>DRAFT — NOT ADOPTED / NOT FOR EXECUTION</h3><pre id="risk-document-text"></pre></article></section>`

export function bindRiskDocuments(root:HTMLElement){
 const panel=root.querySelector<HTMLElement>('#risk-document-panel')!
 const selection=panel.querySelector<HTMLSelectElement>('#risk-document-select')!
 const preview=panel.querySelector<HTMLElement>('#risk-document-text')!
 const status=panel.querySelector<HTMLElement>('#risk-document-status')!
 for(const [filename,title] of documents)selection.add(new Option(title,filename))
 const selected=()=>documents.find(doc=>doc[0]===selection.value)??documents[0]
 // Canonical Markdown is inserted as literal text (no HTML parser or renderer).
 const show=()=>{preview.textContent=selected()[2];status.textContent=''}
 selection.addEventListener('change',show);show()
 panel.querySelector('#risk-document-download')!.addEventListener('click',()=>{
  const [filename,,source]=selected()
  const url=URL.createObjectURL(new Blob([source],{type:'text/markdown;charset=utf-8'}))
  const a=document.createElement('a');a.href=url;a.download=filename;a.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
  status.textContent='Blank editable draft download requested.'
 })
 panel.querySelector('#risk-document-print')!.addEventListener('click',()=>{
  document.body.classList.add('risk-document-print')
  try{window.print()}finally{document.body.classList.remove('risk-document-print')}
 })
}
