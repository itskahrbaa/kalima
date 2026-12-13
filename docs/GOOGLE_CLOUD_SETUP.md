# Setting up Google Cloud Translation for Kalima

This guide sets up the optional official **Google Cloud Translation API (Basic edition, v2)** with **your own
API key**. Kalima only ever uses Google: either this API or the free Google Translate address, whichever you
choose in settings. There is no silent fallback between them: if the chosen one fails, Kalima shows that error
on the Arabic line.

> **You may not need this guide.** Kalima works without any key: by default it uses Google Translate's free
> web address (`translate.googleapis.com`, the one Google's own translate widgets use). That address is not an
> official API — Google can slow it down or change it at any time, and then Kalima shows an error on the
> Arabic line. Set up the official API below if you want a reliable service, then choose
> **Google Cloud Translation API** under *Kalima settings → Translation service*.

## What you need
- A Google account.
- A Google Cloud project with **billing enabled**. Google requires a billing account even if your usage stays
  inside the free monthly allowance.

## Costs (check before you start)
Google bills Cloud Translation per character sent. At the time of writing there is a monthly free allowance
for the Basic edition, then a per-million-character price — always check the current numbers on
<https://cloud.google.com/translate/pricing>.

How Kalima keeps the bill small:
- Only subtitle lines **near what you are watching** are translated (about 30 lines at a time, refilled as
  you go). A video you only watch for 2 minutes is not translated in full.
- Every distinct line is translated **once** and saved on your computer. Re-watching, seeking back, reloading
  or opening the same video in another tab uses the saved translation and costs nothing.
- Turning the Arabic line off in the popup stops all requests.
- **Kalima settings → Usage & cache** shows how many characters were sent to Google this month.

A typical 15-minute talk has roughly 10,000–20,000 characters of subtitles.

## Steps

1. **Create or choose a project.** Open <https://console.cloud.google.com/projectcreate>, give it a name
   (e.g. "kalima"), and create it. Make sure it is selected in the project picker at the top.
2. **Enable billing.** Console menu → *Billing* → link a billing account to the project.
3. **Enable the API.** Open <https://console.cloud.google.com/apis/library/translate.googleapis.com> and press
   **Enable**.
4. **Create an API key.** Go to *APIs & Services → Credentials*
   (<https://console.cloud.google.com/apis/credentials>) → **Create credentials → API key**. Copy the key
   (it starts with `AIza`).
5. **Restrict the key** (important). Click the key's name:
   - *API restrictions* → **Restrict key** → select **Cloud Translation API** only → Save.
     If the key leaked, it could then only be used for translation, nothing else in your account.
   - *Application restrictions* → leave **None**. "Websites" (HTTP referrer) restrictions don't work for
     browser extensions, and "IP addresses" would break whenever your IP changes.
6. **Cap the cost** (recommended). *APIs & Services → Cloud Translation API → Quotas & system limits*:
   lower "Characters per day" to a number you are comfortable with (for example 200,000). Optionally add a
   budget alert under *Billing → Budgets & alerts*.
7. **Add the key to Kalima.** Open Kalima's settings (popup → *Translation settings & API key*, or right-click
   the Kalima icon → *Options*), paste the key, press **Save & test**. Kalima translates a sample sentence;
   the key is saved only if that works. Open YouTube tabs start translating right away, with no reload needed.

## Where the key is kept, and who sees it
- Saved in Kalima's private IndexedDB database inside your Chrome profile. YouTube's pages and Kalima's
  content scripts cannot read it. Only the background service worker reads it.
- Sent only to `translation.googleapis.com`, in the `X-Goog-Api-Key` request header, never in a URL.
- Never written to source code, the repository or any file in the project. `.gitignore` also excludes
  `.env` files and private keys, in case you keep notes there.
- **Remove saved key** in settings deletes it. Removing the extension deletes it too.

### Why no backend server?
A backend only adds protection when the extension is distributed to other people: the key would then live on
the server instead of in every user's browser. For a single user on their own computer it would mean running
and paying for a server, and adding another party that sees your subtitles. The restricted key plus a quota
cap gives the same practical protection for personal use. If you ever publish Kalima, put a small proxy
(e.g. a Cloud Run function) in front of the API and let it hold the key.

### Why the Basic (v2) API and not Advanced (v3)?
v3 does not accept API keys; it needs OAuth or a service-account private key, which cannot be kept secret
inside an extension. Both editions use the same Google translation model for English→Arabic text.

## Troubleshooting
| Message on the Arabic line / in settings | Fix |
|---|---|
| *needs your Google Cloud API key* | Add a key in Kalima settings. |
| *Google rejected the API key* | Copy the key again; make sure the whole key was pasted. |
| *Cloud Translation API is not enabled* | Step 3, in the same project as the key. |
| *Billing is not enabled* | Step 2. |
| *key's restrictions block Kalima* | Step 5: API restriction = Cloud Translation API, application restriction = None. |
| *quota or rate limit reached* | Wait (Kalima retries after 20 s) or raise the daily quota you set in step 6. |
| *Kalima was updated — reload this YouTube tab* | Tabs opened before an extension update lose their connection; reload the tab. |
