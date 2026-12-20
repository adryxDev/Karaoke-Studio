import type {VercelRequest,VercelResponse} from '@vercel/node';import {db,rnd} from './_lib.js';
export default async function h(q:VercelRequest,s:VercelResponse){if(q.method!=='POST')return s.status(405).end();
 // Fallback cleanup (also runs via pg_cron, see supabase/migrations/002_cleanup.sql). Devices cascade with their room.
 const now=new Date().toISOString();await db().from('rooms').delete().lt('expires_at',now);

 for(let i=0;i<5;i++){const code=String(Math.floor(100000+Math.random()*900000)),r={id:rnd(6),code,token:rnd(24),channel:rnd(16),expires_at:new Date(Date.now()+12*3600e3).toISOString()};
  const {error}=await db().from('rooms').insert(r);if(!error)return s.json({roomId:r.id,code,token:r.token,channel:r.channel})}
 s.status(500).json({error:'Could not create room'})}
