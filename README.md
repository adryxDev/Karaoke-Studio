# Karaoke Studio (100% Vercel + Supabase)
Host page (`/`) = karaoke machine; phones open `/phone?code=XXXXXX` and act as wireless mics. One RTCPeerConnection per phone; WebRTC signaling and presence run over **Supabase Realtime** channels (no custom server). Room/device/queue data lives in Supabase tables, accessed only by Vercel functions in `api/`.

## Deploy
1. Supabase: create a project, run `supabase/migrations/001_init.sql`, then `002_cleanup.sql` and `003_accounts_recordings_keepalive.sql`, in the SQL editor (002 schedules a job every 15 minutes that deletes expired rooms and their devices). Settings → API: copy Project URL, `anon` key, `service_role` key.
2. Push this folder to GitHub, import it in Vercel (framework: Vite).
3. Add every variable from `.env.example` in Vercel → Settings → Environment Variables, then redeploy. `service_role` and `YOUTUBE_API_KEY` must NOT have a `VITE_` prefix.
4. Open the deployed `https://…vercel.app` URL on the computer; phones scan the QR. (Vercel is HTTPS, which phone mics require. Use a Preview/Production URL for phone tests; `vercel dev` is HTTP on localhost only.)

## TURN
Set `ICE_SERVERS`, e.g. `[{"urls":"stun:stun.l.google.com:19302"},{"urls":"turn:turn.example.com:3478","username":"u","credential":"p"}]`. Needed on cellular or guest Wi-Fi. Credentials sent to browsers are visible to users, so use a time-limited TURN credential service if that matters.

## Audio
Per channel: input gain → 3-band EQ → dry + echo (delay with feedback clamped ≤0.85) + convolver reverb → channel gain → master → output. Presets in `src/audio.ts`. Echo/reverb are creative effects, separate from echo cancellation. YouTube audio is never touched; use headphones.

## Test with 5 phones
Open the host page, optionally start the local mic, click **Connect phone**, scan the QR on 5 phones, tap *Allow mic & join*. Each phone gets its own meter, volume, mute and effects. Mute one, kick one, close one tab, reload it (it rejoins with the same device ID). Play a song during all of it.

## Limits
Anyone holding a room's code can join until it expires (12h) or the room is full. Channel access is by unguessable channel ID, not per-message auth. The kick button is enforced by the phone client, not the server. Rate limiting is not built in: enable Vercel's Firewall rules. No separate Library/Settings pages or output-device picker UI yet, and no automated tests.

## Approved channels
Hard-coded in `api/_lib.ts` (`APPROVED_IDS`). Tab names come from YouTube's own channel titles; add more IDs to that array.

## Accounts, recordings, room lifetime
- Hosts sign up / log in with email + password (Supabase Auth). In Supabase → Authentication, either disable "Confirm email" for quick testing or keep it on and set the Site URL to your Vercel URL. Phones don't need accounts.
- **Record voices** captures every mic channel with its effects, per account, into a private Supabase Storage bucket (50 MB/file limit); only the owner can read or delete a file. Phones show a "recording" banner. **Download MP3** converts in the browser.
- The YouTube music is NOT recorded: the embedded player's audio can't be captured, and copying it would break YouTube's API terms.
- Rooms stay alive while the host page is open (keep-alive every 5 min extends expiry by 12 h). They are deleted 12 h after the host page was last open; their devices go with them.
