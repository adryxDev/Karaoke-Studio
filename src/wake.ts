import {useEffect} from 'react';
// Keeps the screen on while active (supported browsers only); re-acquired when the tab becomes visible again.
export function useWakeLock(on:boolean){useEffect(()=>{if(!on||!('wakeLock' in navigator))return;let l:any;
 const get=async()=>{try{l=await (navigator as any).wakeLock.request('screen')}catch{}};get();
 const v=()=>{if(document.visibilityState==='visible')get()};document.addEventListener('visibilitychange',v);
 return()=>{document.removeEventListener('visibilitychange',v);l?.release().catch(()=>{})}},[on])}
