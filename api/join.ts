import type {VercelRequest,VercelResponse} from '@vercel/node';import {db,rnd} from './_lib.js';
export default async function h(q:VercelRequest,s:VercelResponse){if(q.method!=='POST')return s.status(405).end();
 const {code,name,deviceId}=q.body||{},d=db();
 const {data:r}=await d.from('rooms').select('id,channel,expires_at').eq('code',String(code)).maybeSingle();
 if(!r||new Date(r.expires_at)<new Date())return s.status(404).json({error:'Invalid or expired room code'});
 const {data:devs}=await d.from('devices').select('id').eq('room_id',r.id);const known=devs?.some(x=>x.id===deviceId);
 if(!known&&(devs?.length||0)>=+(process.env.MAX_DEVICES||8))return s.status(403).json({error:'Room is full'});
 const id=known?deviceId:rnd(6),nm=String(name||'').slice(0,24)||'Guest '+((devs?.length||0)+1);
 await d.from('devices').upsert({id,room_id:r.id,name:nm});s.json({deviceId:id,name:nm,channel:r.channel})}
