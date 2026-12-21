import {useEffect,useRef,useState} from 'react';import {sb} from './rt';import type {Mixer} from './audio';import {toMp3} from './mp3';import {Circle,Square,Download,Trash2,Play} from 'lucide-react';
type Rec={id:string;title:string;duration_s:number;path:string;mime:string;created_at:string};
const dl=(b:Blob,name:string)=>{const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4e3)};
const fmt=(s:number)=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
export default function Recordings({mixer,uid,onRec,onErr}:{mixer:()=>Mixer;uid:string;onRec:(on:boolean)=>void;onErr:(m:string)=>void}){
 const [list,setList]=useState<Rec[]>([]);const [rec,setRec]=useState(false);const [sec,setSec]=useState(0);const [busy,setBusy]=useState('');const [play,setPlay]=useState<{id:string;u:string}>();
 const mr=useRef<MediaRecorder>();const chunks=useRef<Blob[]>([]);const t0=useRef(0);
 const load=async()=>{const {data,error}=await sb.from('recordings').select('*').order('created_at',{ascending:false});if(error)onErr('Recordings: '+error.message);else setList(data as Rec[])};
 useEffect(()=>{load()},[]);
 useEffect(()=>{if(!rec)return;const i=setInterval(()=>setSec(Math.floor((Date.now()-t0.current)/1000)),500);return()=>clearInterval(i)},[rec]);
 const save=async(blob:Blob,dur:number)=>{setBusy('Saving…');const id=crypto.randomUUID(),ext=blob.type.includes('mp4')?'m4a':'webm',path=`${uid}/${id}.${ext}`;
  const up=await sb.storage.from('recordings').upload(path,blob,{contentType:blob.type});
  if(up.error){onErr('Upload failed ('+up.error.message+'). Your recording was downloaded to this device instead.');dl(blob,'karaoke.'+ext);setBusy('');return}
  const ins=await sb.from('recordings').insert({id,user_id:uid,title:'Karaoke '+new Date().toLocaleString(),duration_s:dur,path,mime:blob.type});
  if(ins.error){await sb.storage.from('recordings').remove([path]);onErr(ins.error.message);dl(blob,'karaoke.'+ext)}setBusy('');load()};
 const stop=()=>{if(mr.current?.state==='recording')mr.current.stop();setRec(false);onRec(false)};
 const start=async()=>{const m=mixer();await m.resume();let hasTab=false;
  if(navigator.mediaDevices?.getDisplayMedia){try{const ds=await navigator.mediaDevices.getDisplayMedia({video:true,audio:true,preferCurrentTab:true,selfBrowserSurface:'include',systemAudio:'include'} as any);
    if(ds.getAudioTracks().length){m.setTabAudio(ds,stop);hasTab=true}else{ds.getTracks().forEach(t=>t.stop());onErr('No tab audio shared — recording microphones only.')}}catch{}}
  if(m.ch.size===0&&!hasTab)return onErr('Start a microphone or share tab audio before recording.');
  const mime=['audio/webm;codecs=opus','audio/webm','audio/mp4'].find(t=>MediaRecorder.isTypeSupported(t));
  const r=new MediaRecorder(m.rec.stream,mime?{mimeType:mime}:undefined);chunks.current=[];r.ondataavailable=e=>{if(e.data.size)chunks.current.push(e.data)};
  r.onstop=()=>{m.setTabAudio(null);save(new Blob(chunks.current,{type:r.mimeType}),Math.round((Date.now()-t0.current)/1000))};
  r.start(1000);mr.current=r;t0.current=Date.now();setSec(0);setRec(true);onRec(true)};
 const doPlay=async(r:Rec)=>{const {data,error}=await sb.storage.from('recordings').createSignedUrl(r.path,3600);if(error||!data)return onErr('Could not load recording');setPlay({id:r.id,u:data.signedUrl})};
 const mp3=async(r:Rec)=>{setBusy('Converting to MP3…');try{const {data,error}=await sb.storage.from('recordings').download(r.path);if(error||!data)throw error;dl(await toMp3(data),r.title.replace(/[^\w\- ]/g,'')+'.mp3')}catch(e:any){onErr('MP3 conversion failed: '+(e?.message||'unknown error'))}setBusy('')};
 const del=async(r:Rec)=>{if(!confirm('Delete this recording permanently?'))return;await sb.storage.from('recordings').remove([r.path]);await sb.from('recordings').delete().eq('id',r.id);if(play?.id===r.id)setPlay(undefined);load()};
 return <section className="bg-zinc-900 rounded p-3 space-y-2"><div className="flex items-center gap-3 flex-wrap"><h2 className="font-semibold">Recordings</h2>
  {rec?<button onClick={stop} className="px-3 py-1.5 rounded bg-red-700 flex gap-1 items-center"><Square size={14}/>Stop · {fmt(sec)}</button>
   :<button onClick={start} className="px-3 py-1.5 rounded bg-fuchsia-600 flex gap-1 items-center"><Circle size={14}/>Record voices + music</button>}
  {rec&&<span className="text-red-400 text-sm animate-pulse">● REC — singers are notified</span>}{busy&&<span className="text-sm text-amber-400">{busy}</span>}</div>
  <p className="text-xs text-zinc-500">Records all microphone channels (with their effects) plus YouTube music when you share this tab’s audio. Tell everyone before you record.</p>
  {list.length===0&&<p className="text-sm text-zinc-500">No recordings yet.</p>}
  {list.map(r=><div key={r.id} className="bg-zinc-800 rounded p-2 text-sm space-y-1"><div className="flex items-center gap-2"><span className="flex-1 truncate">{r.title} · {fmt(r.duration_s)}</span>
   <button title="Play" onClick={()=>doPlay(r)}><Play size={16}/></button><button title="Download MP3" onClick={()=>mp3(r)}><Download size={16}/></button><button title="Delete" onClick={()=>del(r)}><Trash2 size={16}/></button></div>
   {play?.id===r.id&&<audio controls autoPlay src={play.u} className="w-full"/>}</div>)}</section>}
