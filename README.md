# Gamify

A local app for writing down game ideas and turning them into a game design document (GDD), one small step at a time. Your notes are plain Markdown files, so AI tools can read them too.

- **Quick add** (`Alt+N`): save a thought from any page and sort it later.
- **Guided sections**: core loop, story, art direction, audio and more, with short questions instead of blank pages.
- **Mechanics board**: drag features from Idea to Done, with checklists and dependencies.
- **Art direction**: mood board, color palette and style rules.
- **Copy for AI**: bundle one feature with the context it needs, ready to paste.
- **Search** (`Ctrl+K`) across all your games.

## Start

You need [Node.js](https://nodejs.org) 22.12 or newer.

On Windows, double-click `start.bat`. On any system:

```
npm install
npm start
```

The app opens at http://localhost:4400. It runs only on your computer and needs no account.

## Your ideas stay private

Everything you write is saved in a folder named `Gamify` in your user folder (on Windows, `C:\Users\<you>\Gamify`), separate from this code. It is created on first start. Nothing backs it up for you, so make your own copies.

To keep your ideas somewhere else, set `IDEAS_DIR` to another folder before starting. `PORT` changes the port.

## Development

- `npm run dev` starts the app with live reload.
- `npm test` runs the tests.

`server` reads and writes the files, `src` is the React interface, and `shared` holds the section questions and Markdown code used by both. To change the questions, edit `shared/gdd.js`.

## License

[MIT](LICENSE)
