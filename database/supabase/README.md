# Friends, chats and traveller notifications

1. In the Supabase project used for Trekora login, open SQL Editor, paste social.sql, and run it as the project owner. The migration can be rerun.
2. Keep the project's existing VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY environment variables. Redeploy the frontend. For a fresh local checkout, put those variables in .env.local and run npm ci followed by npm run dev.
3. Sign in with two confirmed accounts. Under Friends, search at least two characters of a registered name, send a request and accept it in the other account. Under Groups, select friends and create a group. Open Members in that chat to message one member privately.

The Notifications page has the matching opt-in. Two confirmed accounts that both opt in and share a mood, climate or vibe can see each other in their inboxes before becoming friends. The navigation badge refreshes every minute while the page is visible. Marking a match as read persists across devices. These notifications appear inside Trekora.

Chat updates every four seconds while visible. Images are converted to JPEG in the browser and stored with the message in the private database schema (up to 400 KiB each). Monitor database usage as photo sharing grows.

## Group QR invitations

Rerun social.sql when upgrading an existing social installation. Under Groups, create a named group with or without selected friends. Share the displayed QR or invite link. Members can reopen it from the conversation. Each code lasts 24 hours. Opening an expired group's QR in the app generates a fresh code.

Travellers can scan with their phone camera, use Scan QR code in Groups on HTTPS or localhost, or paste the link. Sign in on the same site and press Join group. Membership grants access to the group chat history.
