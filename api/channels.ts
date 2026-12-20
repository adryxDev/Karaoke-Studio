import type {VercelRequest,VercelResponse} from '@vercel/node';import {channels} from './_lib.js';
export default async(_q:VercelRequest,s:VercelResponse)=>{s.setHeader('cache-control','no-store');s.json((await channels()).map(c=>c.name))};
