import type {VercelRequest,VercelResponse} from '@vercel/node';import {db,getRoom} from './_lib.js';
export default async function h(q:VercelRequest,s:VercelResponse){
 const b=q.method==='POST'?q.body||{}:q.query,r=await getRoom(String(b.roomId),String(b.token));if(!r)return s.status(401).json({error:'expired'});
 if(q.method==='POST'){await db().from('rooms').update({state:b.state}).eq('id',r.id);return s.json({ok:1})}
 s.json({state:r.state,channel:r.channel})}
