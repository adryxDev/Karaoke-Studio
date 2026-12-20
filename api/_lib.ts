import {createClient} from '@supabase/supabase-js';import crypto from 'crypto';
export const db=()=>createClient(process.env.SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false}});
export const rnd=(n:number)=>crypto.randomBytes(n).toString('hex');
// Approved karaoke channels (hard-coded, verified IDs). Tab names are fetched from YouTube itself so they can never be mislabeled.
export const APPROVED_IDS=['UCaPwSXblS8F0owlKHGc6huw','UCNvF5HUXsH185FwSX16eG6g', 'UCwTRjvjVge51X-ILJ4i22ew', 'UC2UxL68LMeVwZLas7jVSZJQ'];
let cached:{name:string;id:string}[]|null=null;
export const channels=async():Promise<{name:string;id:string}[]>=>{
 if(cached)return cached;const fallback=APPROVED_IDS.map((id,i)=>({id,name:'Channel '+(i+1)}));
 if(!process.env.YOUTUBE_API_KEY)return fallback;
 try{const r=await fetch('https://www.googleapis.com/youtube/v3/channels?'+new URLSearchParams({part:'snippet',id:APPROVED_IDS.join(','),key:process.env.YOUTUBE_API_KEY})),j:any=await r.json();
  if(!r.ok)return fallback;const t=new Map<string,string>((j.items||[]).map((i:any)=>[i.id,i.snippet.title]));
  return cached=APPROVED_IDS.map((id,i)=>({id,name:t.get(id)||'Channel '+(i+1)}))}catch{return fallback}};
export const getRoom=async(roomId:string,token:string)=>{const {data}=await db().from('rooms').select('*').eq('id',roomId).maybeSingle();
 return data&&data.token===token&&new Date(data.expires_at)>new Date()?data:null};
