import {useEffect,useState} from 'react';import {sb} from './rt';import type {User} from '@supabase/supabase-js';import App from './App';
export default function Auth(){
 const [user,setUser]=useState<User|null>();const [mode,setMode]=useState<'in'|'up'>('in');const [email,setEmail]=useState('');const [pw,setPw]=useState('');const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);
 useEffect(()=>{sb.auth.getSession().then(({data})=>setUser(data.session?.user??null));const {data:l}=sb.auth.onAuthStateChange((_e,s)=>setUser(s?.user??null));return()=>l.subscription.unsubscribe()},[]);
 if(user===undefined)return <div className="p-8 text-zinc-400">Loading…</div>;
 if(user)return <App user={user}/>;
 const submit=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setMsg('');
  const r=mode==='in'?await sb.auth.signInWithPassword({email,password:pw}):await sb.auth.signUp({email,password:pw});setBusy(false);
  if(r.error)setMsg(r.error.message);else if(mode==='up'&&!r.data.session)setMsg('Account created. Check your email to confirm it, then log in.')};
 return <form onSubmit={submit} className="max-w-sm mx-auto mt-24 p-6 bg-zinc-900 rounded space-y-3">
  <h1 className="text-2xl font-bold text-fuchsia-400">🎤 Karaoke Studio</h1><p className="text-sm text-zinc-400">{mode==='in'?'Log in to host karaoke and save recordings.':'Create an account.'}</p>
  <input className="w-full p-3 rounded bg-zinc-800" type="email" required placeholder="Email" value={email} onChange={e=>setEmail(e.target.value)}/>
  <input className="w-full p-3 rounded bg-zinc-800" type="password" required minLength={6} placeholder="Password (6+ characters)" value={pw} onChange={e=>setPw(e.target.value)}/>
  <button disabled={busy} className="w-full p-3 rounded bg-fuchsia-600 font-semibold disabled:opacity-50">{busy?'…':mode==='in'?'Log in':'Sign up'}</button>
  {msg&&<p className="text-sm text-amber-400">{msg}</p>}
  <button type="button" className="text-sm text-zinc-400 underline" onClick={()=>{setMode(mode==='in'?'up':'in');setMsg('')}}>{mode==='in'?'No account? Sign up':'Have an account? Log in'}</button></form>}
