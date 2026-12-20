import type {VercelRequest,VercelResponse} from '@vercel/node';import {channels} from './_lib.js';
const cache=new Map<string,{t:number;d:any}>();
export default async function h(q:VercelRequest,s:VercelResponse){const KEY=process.env.YOUTUBE_API_KEY,ch=(await channels()).find(c=>c.name===q.query.channel),term=String(q.query.q||'').trim();
 if(!KEY)return s.status(503).json({error:'YOUTUBE_API_KEY not configured'});if(!ch)return s.status(400).json({error:'Unknown or unapproved channel'});if(!term)return s.json([]);
 const k=ch.id+'|'+term.toLowerCase(),hit=cache.get(k);if(hit&&Date.now()-hit.t<10*60e3)return s.json(hit.d);
 const u=new URLSearchParams({part:'snippet',type:'video',channelId:ch.id,videoEmbeddable:'true',videoSyndicated:'true',maxResults:'12',q:/karaoke/i.test(term)?term:term+' karaoke',key:KEY});
 try{const r=await fetch('https://www.googleapis.com/youtube/v3/search?'+u),j:any=await r.json();
  if(!r.ok){const quota=j.error?.errors?.some((e:any)=>/quota/i.test(e.reason));return s.status(quota?429:502).json({error:quota?'YouTube API quota exceeded — try again later':j.error?.message||'YouTube error'})}
  const d=(j.items||[]).filter((i:any)=>i.snippet.channelId===ch.id).map((i:any)=>({id:i.id.videoId,title:i.snippet.title,thumb:i.snippet.thumbnails?.medium?.url,channel:i.snippet.channelTitle}));
  cache.set(k,{t:Date.now(),d});s.json(d)}catch{s.status(502).json({error:'Network failure reaching YouTube'})}}
