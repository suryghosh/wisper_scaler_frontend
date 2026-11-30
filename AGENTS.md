## Application architecture

- Keep this prototype frontend-only: no Cloud, external AI, or real government endpoints; browser speech and IndexedDB/localStorage avoid external backend usage.
- Centralize civic models, authentication, conversational extraction, speech playback and persistence in `src/services/civicApi.ts` and `src/services/civicDb.ts` so a future backend can replace the local store without changing views.
- Publish local persistence changes through same-tab events and the browser storage event so citizen and official views stay synchronized across tabs.
- Require explicit confirmation at the civic API boundary before creating any grievance, not only in the presentation layer.
- Keep citizen, tracker, voice capture and official operations in focused modules; the index route composes them in the shared dashboard shell.
