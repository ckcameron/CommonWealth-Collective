export const fundingCategories=['donations','grants','dues','founder contributions','other funding'] as const
export const expenseCategories=['formation and regulatory','hosting and domains','infrastructure','registered agent','bookkeeping','phone and email','data archiving','promotional materials','community programs','other expenses'] as const
export const validFinanceMonth=(v:unknown):v is string=>typeof v==='string'&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(v)
export function financialDraft(input:unknown,isTest:boolean){
 if(!input||typeof input!=='object')return null
 const b=input as Record<string,unknown>
 if(isTest&&b.synthetic!==true)return null
 if(typeof b.transaction_date!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(b.transaction_date))return null
 const date=new Date(b.transaction_date+'T00:00:00Z')
 if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==b.transaction_date||date.getTime()>Date.now())return null
 if(b.kind!=='funding'&&b.kind!=='expense')return null
 const choices:readonly string[]=b.kind==='funding'?fundingCategories:expenseCategories
 if(typeof b.category!=='string'||!choices.includes(b.category))return null
 if(typeof b.amount_cents!=='string'||! /^[1-9][0-9]{0,11}$/.test(b.amount_cents))return null
 const safe=(v:unknown,max:number)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max&&!v.includes('\0')?v.trim():null
 const label=safe(b.source_label,160),description=safe(b.description,2000)
 if(!label||!description)return null
 return {transaction_date:b.transaction_date,kind:b.kind,amount_cents:b.amount_cents,category:b.category,source_label:label,description}
}
