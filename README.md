# Gamify

A local app for writing down game ideas and turning them into a game design document (GDD), one small step at a time. Your notes are plain Markdown files, so AI tools can read them too.

- **Quick add** (`Alt+N`): save a thought from any page and sort it later.
- **Guided sections**: core loop, story, art direction, audio and more, with short questions instead of blank pages.
- **Mechanics board**: drag features from Idea to Done, with checklists and dependencies.
- **Art direction**: mood board, color palette and style rules.
- **Copy for AI**: bundle one feature with the context it needs, ready to paste.
- **Search** (`Ctrl+K`) across all your games.

## Make it your own

Every game starts with the same guided sections, and you can change them for each game. **Edit sections** adds, reorders and hides sections. **Customize** on a section changes its name and questions, or turns it into one free page. Hiding a section or removing a question never deletes your text.

**Customize** on the board changes its columns. When you like a setup, save it as a template in **Edit sections** and pick it the next time you create a game. Templates hold only the setup, never your ideas.

The setup is saved as `template.md` in the game's folder. Any other Markdown file you put there shows up as a section too.

## Start

You need [Node.js](https://nodejs.org) 22.12 or newer.

On Windows, double-click `start.bat`. On any system:

```
npm install
npm start
```

The app opens at http://localhost:4400. It runs only on your computer and needs no account.

## Your ideas stay private

Everything you write is saved in a folder named `Gamify` in your user folder (on Windows, `C:\Users\<you>\Gamify`), separate from this code. It is created on first start. Use the **Backup** page to keep a copy on GitHub.

To keep your ideas somewhere else, set `IDEAS_DIR` to another folder before starting. `PORT` changes the port.

## Backup with GitHub

1. Create an empty **private** repo on GitHub.
2. Open **Backup** in Gamify and paste the repo link.
3. Click **Connect and sync**, and sign in to GitHub if a window opens.

After that, **Sync now** uploads your changes and downloads the ones from your other computers. If the same text changed in two places, Gamify asks which version to keep. It refuses to upload to a public repo.

This needs [Git](https://git-scm.com/downloads) 2.38 or newer. Git for Windows includes the GitHub sign-in. On Mac and Linux, install [Git Credential Manager](https://github.com/git-ecosystem/git-credential-manager) or set up your own Git sign-in for HTTPS.

## Development

- `npm run dev` starts the app with live reload.
- `npm test` runs the tests.

`server` reads and writes the files, `src` is the React interface, and `shared` holds the section questions and Markdown code used by both. The default sections and questions are in `shared/gdd.js`.

## License

[MIT](LICENSE)
