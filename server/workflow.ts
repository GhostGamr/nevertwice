import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {db,locked} from './db';
import {Fault,hash,safeError} from './config';
import {Meko,parseSearch,memoryID,stringField,obj,type MemoryService,type Hit,type Obj} from './meko';
import {openai,type Reasoner,type Observer} from './llm';
import {reads,sqlRead,type ReadName} from './evidence';
import {ticket,event,traces,usage,type Ticket} from './store';
export const policy=(score:number|null)=>score!==null&&score>=.75?'REUSE':score!==null&&score>=.50?'AUGMENT':'SOLVE';
export const routeSchema=z.object({agent:z.enum(['payments','platform']),category:z.string(),read:z.enum(['payments','deliveries','incidents','configuration']),runbookQuery:z.string()});
export const resolutionSchema=z.object({resolved:z.boolean(),cause:z.string(),fix:z.string(),evidenceQuote:z.string(),rationale:z.string(),usedIds:z.array(z.string())});
export const applicabilitySchema=z.object({applies:z.boolean(),evidenceQuote:z.string(),reason:z.string()});
type Evidence=Awaited<ReturnType<typeof sqlRead>>[];
export function corroborated(quote:string,evidence:{rows:Record<string,unknown>[]}[]){
  return quote.trim().length>=4 && evidence.some(e=>e.rows.some(r=>Object.values(r).some(v=>typeof v==='string'&&v.toLowerCase().includes(quote.toLowerCase()))));
}
export const resolutionPrompt='Diagnose this ticket from scoped current evidence. Escalate if it does not explain the specific reported symptom. State a safe proposed resolution, cite a verbatim distinctive observation or code from a database field, and identify retrieved item IDs actually supporting it. Never claim to have performed a fix.';
export const routePrompt='Classify this Acme Pay issue. Assign payments for checkout, charges, refunds or payment failures; platform for webhooks, API, tiers or infrastructure. Choose the most informative named SQL read and a concise runbook query.';
export async function rankHits(hits:Hit[],run:string|null){
  // A local review may invalidate a previously indexed copy. Local rows only label remote hits.
  const reviews=(await db().query(`SELECT id::text,review,agent,data->>'memoryId' AS mid,data->>'memoryText' AS body
    FROM tickets WHERE data ? 'memoryId' AND eval_run IS NOT DISTINCT FROM $1::uuid`,[run])).rows;
  return hits.map(h=>{
    const row=reviews.find(r=>r.mid===h.id||h.text.includes(r.id));
    const stale=row && (row.review==='rejected'||(row.review==='corrected'&&!h.text.includes(row.body)));
    return {...h,agent:h.agent??row?.agent??null,verified:!!row&&['approved','corrected'].includes(row.review)&&!stale,excluded:!!stale};
  }).sort((a,b)=>Number(a.excluded)-Number(b.excluded)||band(b.score)-band(a.score)||Number(b.verified)-Number(a.verified)||(b.score??0)-(a.score??0));
}
const band=(s:number|null)=>s!==null&&s>=.75?2:s!==null&&s>=.5?1:0;
export const scopedMeko=(id:string|null,pack?:string)=>new Meko(pack,async(name,agent)=>usage(id,agent,'meko',name));
export async function processTicket(id:string,options:{service?:MemoryService;llm?:Reasoner;pack?:string;prefix?:string}={}){
  return locked(id,async()=>{
    const t=await ticket(id);
    if(!['queued','blocked'].includes(t.status))throw new Fault(409,'Ticket has already entered processing');
    const m=options.service??scopedMeko(id,options.pack), llm=options.llm??openai;
    const prefix=options.prefix??'nt-',triage=prefix+'triage';
    let agent=triage,conv=id,remoteWrites=false;
    const call=(name:string,args:Obj={},as=agent)=>m.call(name,as,conv,args);
    const record=(stage:string,detail:Obj={},patch:Obj={},status?:string)=>event(id,stage,agent,detail,patch,status);
    const observe=(operation:string):Observer=>async u=>{
      await usage(id,agent,'llm',operation,u);
      if(u.input!==null&&u.output!==null&&u.total!==null)await call('track_token_usage',{name:operation,model:u.model,input_tokens:u.input,output_tokens:u.output,total_tokens:u.total});
    };
    try{
      await record('triage',{title:t.title},{},'processing');
      if(!options.llm && (!process.env.OPENAI_API_KEY||!process.env.OPENAI_SPECIALIST_MODEL))throw new Fault(503,'Configure OPENAI_API_KEY and OPENAI_SPECIALIST_MODEL');
      const created=await call('conversation_create',{session_id:id,title:t.title});
      conv=stringField(created,'id','conversation_id');
      const query=t.title+'\n'+t.description;
      const route=await llm.ask('SPECIALIST',routeSchema,routePrompt,{ticket:query},observe('triage'));
      await record('assigned',route,{assigned:prefix+route.agent,conversation:conv,triage});
      const search=parseSearch(await call('context_search',{query,limit:5}));
      const sorted=await rankHits(search.hits,t.eval_run);
      const eligible=sorted.filter(h=>!h.excluded&&!/error|fail|unavailable/i.test(search.status[h.source]));
      const top=eligible[0],initial=policy(top?.score??null);
      await record('search',{query,quality:search.quality,sources:search.status,items:sorted});
      agent=prefix+route.agent;
      let mode=initial;
      await record('policy',{attempt:initial,score:top?.score??null,priorAgent:top?.agent??null});
      const evidence:Evidence=[];
      async function read(name:ReadName){
        if(evidence.some(r=>r.name===name))return;
        const result=await sqlRead(name,t.customer_id);
        evidence.push(result);await usage(id,agent,'sql','sql_read');await record('sql_read',result);
      }
      await read('configuration');await read(route.read);
      if(mode==='REUSE'&&top){
        const check=await llm.ask('SPECIALIST',applicabilitySchema,'Does the specific retrieved fix apply to the current symptom, region, version and SQL evidence? Require a previous solution and quote a distinctive current database value verbatim. Reject conflicting or incomplete matches.',{query,prior:top,evidence},observe('applicability'));
        const accepted=check.applies&&corroborated(check.evidenceQuote,evidence);
        await record('applicability',{...check,accepted,id:top.id});
        if(!accepted)mode='SOLVE';
      }
      let supporting=mode==='SOLVE'?[]:eligible.slice(0,mode==='REUSE'?1:4);
      if(mode!=='REUSE'){
        await read('incidents');
        if(route.read==='configuration'||route.read==='incidents')await read(route.agent==='payments'?'payments':'deliveries');
        const books=await call('knowledgebase_search',{query:route.runbookQuery,limit:3});
        const kb=parseSearch({results:{knowledge_base:books.results??books.hits??[]}}).hits;
        const ranked=await rankHits(kb,t.eval_run);
        supporting=[...supporting,...ranked.filter(h=>!h.excluded)];
        await record('get_runbook',{query:route.runbookQuery,items:ranked});
      }
      const answer=await llm.ask('SPECIALIST',resolutionSchema,resolutionPrompt,{query,mode,evidence,context:supporting},observe('resolution'));
      const used=supporting.filter(h=>h.id&&answer.usedIds.includes(h.id));
      if(mode==='REUSE'&&!used.some(h=>h.id===top?.id))mode='SOLVE';
      const resolved=answer.resolved&&corroborated(answer.evidenceQuote,evidence);
      await record('diagnosis',{...answer,resolved,used,rejected:[...sorted,...supporting].filter(h=>!used.some(u=>u.source===h.source&&u.id===h.id)).map(h=>h.id)},
        {answer:{...answer,resolved},policy:mode,evidence,used,searchQuality:search.quality});
      const kbScores=eligible.filter(h=>h.source==='knowledge_base').map(h=>h.score??0);
      if(!t.eval_run && !/fail|error|unavailable/i.test(search.status.knowledge_base)&&Math.max(0,...kbScores)<.75){
        await db().query('INSERT INTO knowledge_gaps(id,ticket_id,query,before_score,source) VALUES($1,$2,$3,$4,$5) ON CONFLICT(ticket_id) DO NOTHING',[randomUUID(),id,query,Math.max(0,...kbScores),'Ticket search trace']);
        await record('knowledge_gap',{source:'knowledge_base',bestScore:Math.max(0,...kbScores)});
      }
      if(!resolved){await record('escalated',{reason:answer.rationale},{},'escalated');return;}
      remoteWrites=true;
      const config=obj(evidence[0].rows[0]);
      const body=['# '+t.title,'Ticket '+id,'Agent '+agent,'Symptom: '+query,'Cause: '+answer.cause,'Fix: '+answer.fix,
        'Evidence: '+answer.evidenceQuote,'Version: '+config.version,'Region: '+config.region,'Decision: '+answer.rationale].join('\n\n');
      const artifact=await call('artifact_put',{filename:id+'.md',content_base64:Buffer.from(body).toString('base64'),content_type:'text/markdown'});
      const digest=stringField(artifact,'content_hash');
      if(digest!==hash(body))throw new Fault(502,'Artifact hash mismatch');
      const memoryText=body+'\n\nResolution artifact SHA-256: '+digest;
      await record('artifact',{hash:digest},{artifact:digest});
      const mid=memoryID(await call('memory_add',{text:memoryText}));
      await record('memory_added',{id:mid},{memoryId:mid,memoryText});
      const trace=await traces(id);
      await call('conversation_add_message',{input:query,output:memoryText,reasoning:answer.rationale,seed:id,metadata:JSON.stringify({policy:mode,trace})},triage);
      await record('resolved',{policy:mode,previousAgent:used[0]?.agent??null},{},'resolved');
    }catch(e){
      const status=remoteWrites?'needs_reconciliation':e instanceof Fault&&e.status===503?'blocked':'failed';
      await record(status,{message:safeError(e)},{error:safeError(e)},status);
      throw e;
    } finally{if(m instanceof Meko && !options.service)await m.close();}
  });
}
