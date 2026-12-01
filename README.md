# Contact form: Resend email delivery to thatomakhafola@gmail.com

## Is the site Next.js?
No. The portfolio is a single static HTML page (`index.html`), not a Next.js project, so a Next.js API route
can't run inside it. The same logic is provided as a Vercel serverless function (`api/contact.js`), which Vercel
runs automatically next to a static site, with no framework needed. That is what this folder uses.
A Next.js version of the same endpoint is kept outside this folder in `extras/` for a future rebuild.

## How it is connected
- The existing Contact form is unchanged visually. It posts Name, Email, Phone, Subject and Message to `/api/contact`
  (set by `const CONTACT_API="/api/contact"` in index.html). Leave this value as it is everywhere, including the claude.ai copy:
  where there is no email service (claude.ai), the form says the email service couldn't be reached and gives the email address instead.
- `api/contact.js` validates, then calls Resend: `to` is fixed to thatomakhafola@gmail.com, `reply_to` is the visitor's
  email, and name, email, phone, subject and message are in the body. Success is only reported when Resend returns an id.
- The key is only the `RESEND_API_KEY` environment variable. It is never in the page, the repository or the browser.

## Deploy on Vercel
1. resend.com: sign up with **thatomakhafola@gmail.com** > API Keys > Create (Sending access) > copy `re_...`.
   (Without a verified domain, Resend only delivers to the address you signed up with, which is your Gmail.)
2. vercel.com: sign up > Add New > Project. Upload this whole `deploy` folder (drag-and-drop), or run `npx vercel` in it.
   Framework preset: "Other". No build command, output directory: leave empty.
3. Project > Settings > Environment Variables: name `RESEND_API_KEY`, value your key, all environments. Save, then Redeploy.
4. Open your .vercel.app address > Contact > send a message from a different email address.
   Check Gmail (and Spam the first time). Press Reply: it is addressed to the sender.
Optional: verify your own domain in Resend, then add `CONTACT_FROM` = `Thato Portfolio <contact@yourdomain.com>`.

## Check the connection (safe, sends nothing)
Open https://thato-portfolio-ebon.vercel.app/api/contact in a browser. It shows `"configured": true` when Vercel can see
`RESEND_API_KEY`, and `"keyLooksValid": true` when it starts with `re_`. The key itself is never shown.
If a message still fails, Vercel > Project > Logs shows Resend's exact reason (the key is never logged).

## Test before launch
In this folder create `.env` with `RESEND_API_KEY=re_...`, run `npx vercel dev`, open http://localhost:3000.

## Editing later
The case-study editor only works inside claude.ai. After editing there, copy the new page over index.html.
No other change is needed: `CONTACT_API` stays `"/api/contact"`.
