import {app} from './app';
import {startDb,stopDb} from './db';
import {env,dbMode} from './config';
await startDb();
const port=Number(env.PORT||4310);
const server=app().listen(port,'127.0.0.1',()=>console.log(JSON.stringify({event:'listening',port,database:dbMode})));
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{server.closeAllConnections();server.close(async()=>{await stopDb();process.exit(0);});});
