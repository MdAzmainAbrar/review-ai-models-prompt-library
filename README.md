# Prompt Library

A private, local-first dashboard for saving, organising, and reusing your best AI prompts — no account, no server, no data sent anywhere.

---

## Features

### Core
- **Save prompts** with a title, model name, tags, and full content
- **Pin up to 3 prompts** to keep them at the top of the list
- **Star rating** (1–5 stars) to track what works best
- **Sort** by Newest or Highest Rated
- **Notes** per prompt — add, edit, and delete inline
- **Dark / Light mode** toggle with saved preference

### Recently Added
| Feature | Description |
|---|---|
| 🔍 Search | Real-time full-text search across title, content, model, and tags |
| 🏷️ Tags | Comma-separated tags per prompt; clickable filter bar above the list |
| 📋 Copy | One-click copy of prompt content to clipboard |
| 🔀 Duplicate | Clone any prompt as a starting point for a variation |
| 🔢 Live Counter | Character and token estimate updates as you type |
| 🕓 Version History | Every edit saves the previous version; restore any past version |
| 📈 Usage Tracker | Counts how many times each prompt has been copied |
| 📄 Templates | 8 pre-built starter prompts (Blog Post, Code Review, Summarise, Translate, Debug, Email, Explain, Unit Tests) |

### Sidebar Dashboard
- **Library Overview** — live stats: total prompts, pinned, average rating, total uses, top model, unique tags
- **Why Use Prompt Library?** — compact 2-column feature reference

---

## Tech Stack

- HTML5
- CSS3 (custom properties, CSS Grid, `sticky` positioning)
- Vanilla JavaScript (no dependencies, no build step)

---

## Project Structure

```
index.html   — App layout and UI
style.css    — Theme variables, components, responsive layout
script.js    — All logic: storage, render, search, tags, templates,
               version history, usage tracking, import/export
README.md    — This file
```

---

## Run Locally

Just open `index.html` in any modern browser. No install required.

---

## Data Storage

All data is stored in `localStorage` — nothing leaves your browser.

| Key | Contents |
|---|---|
| `promptLibraryItems` | All saved prompts (JSON array) |
| `promptNotes` | Notes keyed by prompt ID |
| `promptLibraryTheme` | `"dark"` or `"light"` |

---

## Export & Import

- **Export** — downloads each prompt as a separate `.json` file with metadata and notes
- **Import** — merges a previously exported file back into the library; duplicate IDs are re-keyed automatically

---

## Deploy to GitHub Pages

```bash
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

Then go to **Settings → Pages → Source → main / root** and save. Your app will be live at `https://<your-username>.github.io/<your-repo>/`.

