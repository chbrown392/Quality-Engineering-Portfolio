# User Guide (for Chas)

- **Dashboard data:** the demo records live in `assets/data/aging-demo.json`. They must stay fictional (no real names, ticket keys or comments). Change `asOfDate` and the `created` dates together; the page works out the ages.
- **Workflow diagram:** the 12 steps are plain text in `index.html`, under "Story workflow". Edit the words there.
- **Run the checks:** `node --test tests/aging-core.test.js` needs only Node. The browser check also needs playwright-core and axe-core (see the top of `tests/browser-check.js`).
- **Edit a number:** open `index.html`, search for the figure (for example `78%`), change it in both the hero stats and the Results card, and keep the "How measured" line honest.
- **Publish:** changes go live when they're merged into `main`; GitHub Pages updates within a few minutes.
- **Keep it sanitized:** no employer, client or person names unless you have permission.
