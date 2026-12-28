# Tank

A self-hosted place for what you find: posts, threads, books, people, pictures, links, thoughts. New things float on the **Surface** and slowly sink into the **Depth**. **Categories** say what something is, **Currents** say what it belongs to.

Runs on your own small server, with a web app and an iPhone app with a share menu. Works without AI.

## Install the server

You need an Ubuntu server with nothing else on ports 80 and 443, and a domain with an A record pointing to it. Then, on the server:

```
curl -fsSL https://github.com/pad-mac/tank-clipper/releases/latest/download/install.sh | sudo bash
```

It installs Docker, asks for your domain, gets a certificate and prints a link. Open the link and choose a password.

| | |
|---|---|
| `tank update` | get the newest version; goes back by itself if it does not start |
| `tank export [file]` | save everything into one zip |
| `tank restore <file>` | replace everything with an export |
| `tank check <link>` | show what your server gets to see of a page |
| `tank password` | choose a new password, signs out every device |

Everything lives in `/opt/tank/data`.

## iPhone

In [SideStore](https://sidestore.io) add this source and install Tank from it:

```
https://github.com/pad-mac/tank-clipper/releases/latest/download/sidestore.json
```

Or open `Tank.ipa` from the [latest release](https://github.com/pad-mac/tank-clipper/releases/latest) with SideStore. Tank counts as two apps there, itself and its share menu. Enter your server address and password once. In the share menu, scroll the row of apps to the end, tap More and add Tank to your favourites.

## Keeping the text of a page

**Full text** in the share menu keeps the whole article behind a link on your server, as Markdown with its pictures. It says how long the reading takes, and is not shown where there is nothing to read, like a post on X or a video. Open the entry and tap **Full text** to read it; the menu there copies it as Markdown. For something you saved earlier, choose **Keep the full text** in its menu.

Wikipedia articles stay whole: the box of facts, tables, galleries, formulas and notes. For other pages two readers work side by side ([Defuddle](https://github.com/kepano/defuddle), made for the Obsidian clipper, and Mozilla's [Readability](https://github.com/mozilla/readability)) and the fuller text wins. An export holds every text as a Markdown file with its pictures, ready for Obsidian.

## Other languages

Posts from X in another language get the English translation X itself offers, and so do the ten most liked comments. Both texts are kept and can be searched; a tap on **Translated from …** shows the other one. Settings, **Languages** says what you read yourself and want left alone. Tank translates nothing on its own: where X has no translation, the text stays as it is.

## Handling many at once

Hold an entry and choose **Select**, or use the round check at the top of a category, a current or the search. Then tap entries, or sweep sideways over them. The bar at the bottom changes the category, currents and priority of all of them, copies their links or moves them to the trash, and every change can be undone right after.

The gavel at the top of a category leads to its rules: what happens with everything that is saved there, and which fields its entries have.

## Backup

Settings, **Export and restore** writes one zip with the whole database, the original files, a readable list of every entry (`readable/items.jsonl`) and a `bookmarks.html` that every browser can open. The same zip brings everything back, on this server or a new one. The export holds everything, so keep it private.

For a regular copy, add a line like this to root's crontab and fetch the file from elsewhere:

```
17 4 * * 0 /usr/local/bin/tank export /root/tank-weekly.zip
```

## Good to know

- The iPhone app and the server are updated separately, and new things only work once both have the same version. The app says so on Surface when one of them is behind.
- Posts from X are read through [FxEmbed](https://github.com/FxEmbed/FxEmbed), books through Open Library, people through Wikipedia. Those services see which link or name was looked up.
- X shows a thread's replies only in part from outside. Tank keeps the 20 most liked comments and the author's own replies it can see, with their pictures.
- Tank reads pages under its own name and does not pretend to be a browser. Where a site offers an official address for other programs (YouTube, Vimeo, SoundCloud, Spotify, TikTok, Reddit, Flickr, Pinterest, Behance, The New York Times, The Met), it uses that too.
- Some sites turn servers away. **Sharing from Safari** still works, because the share menu takes title, summary, artist and pictures from the page you have open. For links from other apps the iPhone tries by itself, also for older entries while Tank is open. **Read again** in an entry's menu keeps its place, notes and dates.
- Settings, **Links and pages** shows how reading the last links went. `tank check <link>` shows what your server gets to see.
- **Read text in pictures** in an entry's menu reads all its pictures and puts what they say below them, line by line. **Read words in pictures** is a rule per category, off by default, that does it after saving for English and German, for the search and for titles. Both run on your server with [Tesseract](https://github.com/naptha/tesseract.js), some seconds per picture. On request it also knows French, Spanish, Italian, Portuguese, Turkish and Russian, and follows the language of the post and those in Settings, **Languages**. Clear print works well, drawn lettering does not.
- Where someone described a picture on X, that description is kept and shown below it.
- For books, a title from a cover is only taken when Open Library knows a book by that name and author, or when it stands out clearly.
- Recipes, track lists, release dates, prices and the like come from the description most sites put into their pages for search engines ([schema.org](https://schema.org)). One reader for all of them, no rules per site and no AI. A page without that description stays title, text and pictures.
- Links under a post on X get a small card. For that your server opens the linked page once. Videos you do not save play straight from X while they exist there.
- Small site icons are fetched by your server from the sites themselves and kept there.
- Settings, **Links and pages**, **Look at older links again** goes through everything saved earlier, slowly and in the background. It only adds, and what you typed stays.
- Titles Tank finds in capitals become title case. What you type stays as you typed it.
- Raindrop imports with a test token, Eagle by choosing the library folder in a browser on your computer. Both keep their dates.

## Working on it

```
cd server && npm ci && npm run dev     # port 8080
cd web && npm ci && npm run dev        # talks to the server above
cd server && npm test
```

The iPhone project is made with [XcodeGen](https://github.com/yonaskolb/XcodeGen) from `ios/project.yml`; the interface is the web build copied to `ios/Web`. GitHub Actions builds all of it and tests the server; the workflow *Try the iPhone app in a simulator* is started by hand. A tag `v…` or `[release]` in a commit message makes a release.

Fonts: Intern (SIL OFL 1.1), Selectric (SIL OFL), Source Serif 4 (SIL OFL). Their licences are in `web/src/fonts`.
