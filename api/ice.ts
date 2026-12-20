import type {VercelRequest,VercelResponse} from '@vercel/node';
export default (_q:VercelRequest,s:VercelResponse)=>{try{s.json(JSON.parse(process.env.ICE_SERVERS||'[{"urls":"stun:stun.l.google.com:19302"}]'))}catch{s.json([])}};
