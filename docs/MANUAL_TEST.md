# Manual test in your own Chrome (≈15 minutes)

The automated tests cover everything Kalima does, but YouTube refuses to serve captions to automated
browsers and no real Google key is used in tests. This checklist confirms the last link: **real captions + your
real key, in your normal Chrome**. Do it once after installing, and again after a big Chrome or YouTube change.

Prerequisites: Kalima loaded from `dist/` (see README → Install). A Google Cloud API key is optional
([setup guide](GOOGLE_CLOUD_SETUP.md)).

## 1. Translation service
- [ ] Settings page → *Translation service*: **Google Translate — free, no key** is selected on a fresh install.
- [ ] Only if you use the official API: choose it, paste your key → **Save & test**. Expected: a green result
      with an Arabic sample sentence, and the last 4 characters of your key.

## 2. Subtitles on real videos
Use one video with uploaded English captions (e.g. a TED talk) and one with only auto-generated captions.
- [ ] Within a few seconds: “Subtitles ready” in the player; English line on top, Arabic below (right-to-left).
- [ ] YouTube's own caption box is hidden; you did not need to press CC.
- [ ] Pause, seek back and forward, change speed to 1.5×: the lines stay in sync.
- [ ] Fullscreen and theater mode: subtitles scale and stay above the controls.
- [ ] Click a recommended video: subtitles switch to the new video without reloading the page.
- [ ] Popup: shows the track name, number of lines and “Arabic: N lines translated”.

If subtitles don't appear: open DevTools on the YouTube tab (F12) → Console → type `window.__kalimaDebug` and
press Enter. Save that output; it shows what Kalima asked YouTube for and what came back.

## 3. Words
- [ ] Rest the mouse on a word: a preview card appears with the Arabic and a definition. Move away: it closes.
- [ ] Click a word: the card stays; the video keeps playing (or stays paused).
- [ ] Press **S**: “In your vocabulary · To Learn”; the word is underlined in the subtitles. Press **Esc**.
- [ ] Click another word → **✓ Known**. Click the first word again: it shows its saved status (no duplicate).
- [ ] 🔊 pronounces the word.

## 4. Vocabulary page
- [ ] Popup → **My vocabulary**: your words with Arabic, the sentence (word highlighted) and the video title.
- [ ] Click the video link: YouTube opens at the moment you saved the word.
- [ ] Click a row: the dictionary panel shows definitions, examples and your contexts.
- [ ] **Back up** downloads a `.json` file. Keep it.

## 5. Review
- [ ] Popup → **Review (N)** → **Start review**: English first; **Space** shows the Arabic; **1** / **2** answer.
- [ ] Forget a word: it comes back later in the session. At the end: a summary.
- [ ] **Statistics** shows today's answers.

## 6. Data survives
- [ ] Close Chrome completely and reopen it: your words and review progress are still there.
- [ ] `chrome://extensions` → Kalima → reload (↻): still there. (Only **Remove** deletes data — back up first.)

## 7. Privacy (optional)
- [ ] DevTools → Network on a YouTube tab while watching: Kalima's own requests go only to
      `translate.googleapis.com` in free mode, or `translation.googleapis.com` with a key (from the extension's
      service worker; inspect it via `chrome://extensions` → Kalima → *service worker*), and
      `api.dictionaryapi.dev` when you open a word. Nothing else.

Anything that doesn't match: note the step, the video URL, and the `window.__kalimaDebug` output if subtitles
are involved.
