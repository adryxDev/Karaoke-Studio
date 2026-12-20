import type {VercelRequest,VercelResponse} from '@vercel/node';import {channels} from './_lib.js';
const cache=new Map<string,{t:number;d:any}>();
// One channelId-scoped YouTube search per approved channel, run in parallel, then merged (results alternate between channels).
export default async function h(q:VercelRequest,s:VercelResponse){const KEY=process.env.YOUTUBE_API_KEY,term=String(q.query.q||'').trim();
 if(!KEY)return s.status(503).json({error:'YOUTUBE_API_KEY not configured'});if(!term)return s.json([]);
 const one=async(ch:{id:string})=>{const k=ch.id+'|'+term.toLowerCase(),hit=cache.get(k);if(hit&&Date.now()-hit.t<10*60e3)return hit.d as any[];
  const u=new URLSearchParams({part:'snippet',type:'video',channelId:ch.id,videoEmbeddable:'true',videoSyndicated:'true',maxResults:'10',q:/karaoke/i.test(term)?term:term+' karaoke',key:KEY});
  const r=await fetch('https://www.googleapis.com/youtube/v3/search?'+u),j:any=await r.json();
  if(!r.ok){const quota=j.error?.errors?.some((e:any)=>/quota/i.test(e.reason));throw new Error(quota?'YouTube API quota exceeded — try again later':j.error?.message||'YouTube error')}
  const d=(j.items||[]).filter((i:any)=>i.snippet.channelId===ch.id).map((i:any)=>({id:i.id.videoId,title:i.snippet.title,thumb:i.snippet.thumbnails?.medium?.url,channel:i.snippet.channelTitle}));
  cache.set(k,{t:Date.now(),d});return d as any[]};
 const rs=await Promise.allSettled((await channels()).map(one));
 const ok=rs.filter((r):r is PromiseFulfilledResult<any[]>=>r.status==='fulfilled').map(r=>r.value);
 if(!ok.length){const e=rs.find((r):r is PromiseRejectedResult=>r.status==='rejected');return s.status(502).json({error:e?.reason?.message||'Network failure reaching YouTube'})}
 const out:any[]=[];for(let i=0;out.length<ok.reduce((n,a)=>n+a.length,0);i++)for(const a of ok)if(a[i])out.push(a[i]);
 s.json(out)}
