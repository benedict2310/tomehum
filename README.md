# Tomehum

*The name: a **tome** is a big book, and the **hum** is the voice reading it to you.*

Drop an EPUB, MOBI, PDF, HTML, Markdown or text book on the window and listen to it. Everything runs on your Mac; only the voices are downloaded, once. Written in [Blood](https://blood-lang.org) on [BloodKit](https://github.com/rastreus/bloodkit).

- Finds where the book starts and ends. It trusts the book's own labels where they make sense: EPUB landmarks and contents lists, HTML section types and PDF bookmarks. Otherwise it goes by headings and by how the text reads. Click another line to start there, or press the eye to see the end and move it.
- Leaves out licences, contents lists, page numbers, running headers, footnotes and their marks, and, after the text, thanks, notes, bibliographies, indexes and adverts. Epilogues, afterwords and appendices are read.
- Leaves out program listings, tables with headed columns and, in a PDF, the titles of figures. In a PDF, where nothing marks a listing or a table, some lines still get through.
- Plays while the rest is being spoken, and goes on where it stopped after quitting.
- Downloads a voice from the first screen. A download that stops goes on where it was.
- Keeps a library: its own copy of every book, how far you are, and the audio made so far. With books of several formats, buttons narrow it to one of them. Removing a book deletes all of that, after asking.
- Shows the book's own cover and puts it into the audiobook. A PDF's first page counts if it is a picture. Books without a cover get a drawn one in the library.
- "Show in Finder" saves a finished book as one chaptered M4B in `Music/Tomehum` and selects it, ready to copy anywhere.

With "Reduce motion" on in macOS, the window keeps still.

English only so far. Copy-protected books and scanned PDFs can't be read.

## Voices

| Voice | Download | War and Peace (53 hours) on an M4 Pro | Licence |
| --- | --- | --- | --- |
| Fast: [Phonon 31M](https://huggingface.co/gradium/phonon-31m-en) | 65 MB | 15 minutes | Apache 2.0 |
| Rich: [ZONOS3-Mini](https://huggingface.co/Zyphra/ZONOS3-Mini) | 1.2 GB | about 10 hours (estimated) | Apache 2.0 |

The rich voice sometimes leaves words out. A piece whose audio is too short for its text is spoken again, but a gap of a few words can still get through.

## Build

Needs an Apple silicon Mac with macOS 15, Xcode's command line tools, Blood 0.0.28, Rust and CMake.

```sh
sh engine/build.sh   # once: both voice engines
sh build.sh          # build/Tomehum.app
sh check.sh          # checks, lint and tests
```

`kit/` is BloodKit with accented text, file drop, background callbacks, the space key, 3D books with printed covers and lit cards added. Its licence is in `third_party/`.

## In a browser

`web/` is Tomehum as a web page. It reads books with the same Blood code as the Mac app, compiled to WebAssembly, and speaks them with the fast voice.

```sh
sh web/build.sh      # build/web; also needs Node and wasm-ld (brew install lld)
```

`build/web` is plain files for any web server. Browsers want HTTPS for it, except on `localhost`. Try it with `python3 -m http.server -d build/web`.

To publish it, set Settings → Pages → Source to "GitHub Actions" once, then run the "Pages" workflow on `main` from the Actions tab. Nothing is published without that run. The address is <https://benedict2310.github.io/tomehum/>.

- Books, audio and your place stay in the browser. The page and its voice, which comes from Hugging Face, are downloaded once; after that it works offline.
- A service worker adds the headers that WebAssembly threads need, so the server doesn't have to.
- "Save audiobook" downloads the same chaptered M4B. A browser that can't make AAC sound uses Opus, which Apple's apps don't play.
- PDFs go through PDF.js instead of PDFKit, so a few words can differ from the Mac app. In books with many listings it's more.
- The graphics chip speaks where the browser offers it; otherwise the processor does. On an M4 Pro, that is about 95 and 13 times faster than listening.

## Privacy

Your books, their audio and your place stay on your device. There are no accounts, no cookies and no tracking.

- The voices come from Hugging Face, which sees your IP address when they are downloaded, but nothing about your books.
- The web page comes from GitHub Pages, and GitHub logs the IP addresses of its visitors.

`web/privacy.html` says the same to people who use the page.

## Using the audiobooks

The voices are computer-generated. Say so when you share a recording, and don't pass it off as a real person reading. Only share audio of books you have the rights to.

## Licence

[MIT](LICENSE). Code from others keeps its own licence; [`third_party/`](third_party/README.md) lists it.
