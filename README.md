# Gamify

A local app for writing down game ideas and turning them into a game design document (GDD), one small step at a time. Your notes are plain text files, so AI tools can read them too.

- **Quick add** (`Alt+N`): save a thought from any page and sort it later.
- **Guided sections**: core loop, story, art direction, audio and more, with headings to start from instead of blank pages.
- **Boards**: drag mechanics from Idea to Done, and add boards of your own for art, levels or bugs.
- **Boxes**: add headings, text, containers, fields, dropdowns with your own choices, checklists, tables, pictures and color palettes anywhere, up to three side by side. Pages are saved as plain Markdown, but you never have to write any.
- **Undo and redo**: Ctrl+Z and Ctrl+Y, or the arrows on every page and card.
- **Your own controls**: combine boxes in the control editor, then add them to any page like the built-in ones.
- **Made for AI tools**: copy a game's folder path and give it to any tool that reads files.
- **Search** (`Ctrl+K`) across all your games.

## Make it your own

Every game starts with the same guided sections, and you can change them for each game. **Add page** and **Add board** create your own sections. The edit button next to the game's name renames, reorders and deletes them. Headings are boxes like any other, so you rename, move and delete them on the page. Click a title or description on a page to change it. Deleted sections go to the `.trash` folder. On the homepage, the buttons under a game edit its details or delete it.

Click a column's name to rename it, use its menu to move or delete it or leave it out of the progress, and add columns at the end of the board. When you like a setup, click **Save template** and pick it the next time you create a game. Templates hold only the setup, never your ideas.

The setup is saved as `template.yaml` in the game's folder. Every game has its own folder in `games`, named with an id that never changes. Any other Markdown file you put there shows up as a section too. `game.yaml` holds only the details of the game: name, idea, status, genre, platform and image.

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
