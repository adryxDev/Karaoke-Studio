import {createClient} from '@supabase/supabase-js';
// Anon key is public by design; the tables are locked by RLS, so this client can only use Realtime channels.
export const sb=createClient(import.meta.env.VITE_SUPABASE_URL,import.meta.env.VITE_SUPABASE_ANON_KEY);
