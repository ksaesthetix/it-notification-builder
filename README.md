# Inigo Incident Notification Builder

A small static web app for writing branded Technology incident / maintenance / advisory
notifications and sending them from your own Outlook mailbox. No build step, no server-side
code – it runs entirely in the browser and is hosted on GitHub Pages.

## Layout

```
index.html              page markup
css/styles.css          styles
js/app.js               all behaviour (status, templates, rich-text editors, preview, .eml / mailto)
config/templates.json   shared templates and the "Impacted" business-area / system options
assets/inigo-logo.png   logo shown in the page and embedded in the email
.nojekyll               tells GitHub Pages to serve the files as-is
```

## Hosting on GitHub Pages (one-off)

1. Create a repository (e.g. `inigo-notification-builder`) and push these files to its `main` branch.
2. In the repo go to **Settings → Pages**.
3. Under **Build and deployment** set **Source** to *Deploy from a branch*, pick `main` and `/ (root)`, then **Save**.
4. After a minute or so the site is live at `https://<org-or-user>.github.io/inigo-notification-builder/`.
   Bookmark that link / share it with the team.

Every push to `main` redeploys automatically.

> Internal-only: if the repo is private, Pages is only available on GitHub Enterprise Cloud / Pro
> plans. On a free plan the repo has to be public for Pages to work – the page contains no
> secrets, but check that's acceptable before publishing.

## Managing the shared templates

Templates and the "Impacted" options live in `config/templates.json`. Two ways to change them:

**From the builder (no JSON editing)**

1. Use *Save as template* / *Delete* / the chip × buttons in the page as normal – these changes
   are saved in your browser only.
2. Click **Export templates** – this downloads a `templates.json` containing everything currently
   in your browser.
3. Replace `config/templates.json` in the repo with that file (drag-and-drop in the GitHub web UI
   works fine) and commit. Everyone picks the change up on their next visit.

**By hand** – edit `config/templates.json` directly. Each template looks like:

```json
{
  "id": "idp-load",
  "name": "IDP Load Failure",
  "status": "Identified",
  "priority": "P1 – Critical",
  "title": "IDP Load Failure",
  "summary": "…",
  "desc": "…plain text or simple HTML (<b>, <i>, <u>, <ul>/<ol>/<li>, <a href>, <div>, <br>)…",
  "impact": "…",
  "workaround": "…",
  "nextSteps": "…",
  "impactedMode": "areas",
  "impacted": ["Finance feeds"]
}
```

`status` must match one of the status buttons exactly (`Investigating`, `Identified`, `Update`,
`Monitoring`, `Resolved`, `Scheduled Maintenance`, `Technology Advisory`). `impactedMode` is
`areas` or `systems`. `to`, `cc` and `bcc` are optional.

### How local changes and the shared file interact

- The page fingerprints `templates.json` when it loads. While the file is unchanged, whatever you
  saved in your browser wins.
- When the shared file changes, the page takes the shared templates and options and merges in any
  *extra* templates/options you had added locally (matched by id or name), so nothing is lost.
- **Reset to shared templates** in the page throws your local changes away and reloads from the repo.
- **Import templates** loads a `templates.json` someone else exported into your browser.

## Running locally

Because the page fetches `config/templates.json`, opening `index.html` straight from disk
(`file://`) is blocked by the browser. Serve the folder instead, e.g.

```
python -m http.server 8000
```

then open <http://localhost:8000/>. Or use the VS Code *Live Server* extension.

## How sending works

- **Open in Outlook** builds a `.eml` file (MIME `multipart/related`, with the logo as an inline
  `cid:` image and the `X-Unsent: 1` header) and downloads it. Opening it in Outlook desktop shows
  it as a new, unsent message from your mailbox.
- **Copy & open new email** copies the rendered preview to the clipboard and opens a `mailto:`
  link with the recipients and subject filled in, for clients that won't open `.eml` files.

The email HTML is table-based with inline styles so it renders consistently in Outlook.
