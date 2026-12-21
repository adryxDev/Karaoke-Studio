import type {VercelRequest,VercelResponse} from '@vercel/node';import {db,getRoom} from './_lib.js';
export default async function h(q:VercelRequest,s:VercelResponse){if(q.method!=='POST')return s.status(405).end();
 let b:any=q.body;if(typeof b==='string'){try{b=JSON.parse(b)}catch{b={}}}
 const {roomId,token,code,deviceId}=b||{};
 if(!deviceId)return s.status(400).json({error:'Missing deviceId'});
 const d=db();
 if(roomId&&token){const r=await getRoom(String(roomId),String(token));if(!r)return s.status(403).json({error:'Unauthorized'});
  await d.from('devices').delete().eq('id',String(deviceId)).eq('room_id',r.id);return s.json({ok:true})}
 if(code){const {data:r}=await d.from('rooms').select('id').eq('code',String(code)).maybeSingle();
  if(r)await d.from('devices').delete().eq('id',String(deviceId)).eq('room_id',r.id);return s.json({ok:true})}
 return s.status(400).json({error:'Missing room credentials'})}