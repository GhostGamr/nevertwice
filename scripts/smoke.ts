import {randomUUID} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {z} from 'zod';
import {db,startDb,stopDb} from '../server/db';
import {env,Fault,missing,safeError,sleep} from '../server/config';
import {MekoError,memoryID,parseSearch,stringField} from '../server/meko';
import {scopedMeko} from '../server/workflow';
import {usage} from '../server/store';
import {openai,type Role} from '../server/llm';
async function smoke(){
  await startDb();
  const m=scopedMeko(null),agent='nt-smoke',conv=randomUUID();
  try{
    const n=(await db().query('SELECT count(*)::int AS n FROM customers')).rows[0].n;
    if(n<6)throw new Fault(503,'Run make seed before smoke');
    console.log('PASS PostgreSQL and seeded domain tables');
    const missingMeko=missing(['MEKO_API_KEY','MEKO_DATAPACK_ID']);
    if(missingMeko.length)console.log('SKIP hosted Meko canary. Missing '+missingMeko.join(', '));
    else{
      await m.describe();
      const inventory=await m.inventory();
      for(const name of ['memory_add','context_search','memory_get_by_id','memory_update','memory_delete_by_id'])if(!inventory.includes(name))throw new Fault(503,'Canary requires '+name);
      const marker='NeverTwice temporary connectivity canary '+conv;
      const id=memoryID(await m.call('memory_add',agent,conv,{text:marker}));
      let matched=false;
      try{
        for(let i=0;i<5;i++){
          const result=parseSearch(await m.call('context_search',agent,conv,{query:marker,force_source:'memory',limit:5}));
          matched=result.hits.some(h=>h.id===id&&h.text.includes(marker));
          if(matched)break;if(i<4)await sleep(2000);
        }
        if(!matched)throw new Fault(502,'Canary was not retrieved through context_search within five attempts');
        await m.call('memory_update',agent,conv,{memory_id:id,text:marker+' updated'});
        const updated=await m.call('memory_get_by_id',agent,conv,{memory_id:id});
        if(stringField(updated,'memory','text','data')!==marker+' updated')throw new Fault(502,'Canary readback did not contain the updated text');
      }finally{
        try{
          await m.call('memory_delete_by_id',agent,conv,{memory_id:id});
          try{await m.call('memory_get_by_id',agent,conv,{memory_id:id});throw new Fault(502,'Canary still exists after deletion');}
          catch(e){if(!(e instanceof MekoError)||!['not_found','memory_not_found'].includes(e.code.toLowerCase()))throw e;}
        }catch{throw new Fault(502,'Canary cleanup unverified. Inspect memory '+id+' under nt-smoke.');}
      }
      writeFileSync('tests/fixtures/hosted-tool-names.json',JSON.stringify(inventory,null,2)+'\n');
      console.log('PASS hosted Meko discovery, canary retrieval, update and verified deletion');
    }
    const tested=new Set<string>();
    for(const role of ['SPECIALIST','CURATOR','EVAL'] as Role[]){
      const model=env['OPENAI_'+role+'_MODEL'];
      if(!model||!env.OPENAI_API_KEY){console.log('SKIP OpenAI '+role+' probe. Missing '+missing(['OPENAI_API_KEY','OPENAI_'+role+'_MODEL']).join(', '));continue;}
      if(tested.has(model))continue;
      const response=await openai.ask(role,z.object({ok:z.boolean()}),'Return ok equal to true.',{},u=>usage(null,'nt-smoke','llm','model probe',u));
      if(!response.ok)throw new Fault(502,'Model probe returned false');
      tested.add(model);console.log('PASS configured model probe for '+role);
    }
  }finally{await m.close();await stopDb();}
}
smoke().catch(e=>{console.error(safeError(e));process.exitCode=1;});
