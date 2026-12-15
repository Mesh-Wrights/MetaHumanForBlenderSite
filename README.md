# MetaHuman for Blender: website

The landing page and the documentation site of
[MetaHuman for Blender](https://github.com/Mesh-Wrights/MetaHumanForBlender), a free, open source Blender
add-on for MetaHuman characters.

It is an independent project, with no affiliation with Epic Games, the maker of Unreal Engine and
MetaHuman, or with the Blender Foundation, and it is not endorsed or sponsored by either.

## Build it

You need Node 22 or newer, and git.

```
npm ci
npm run build
npm test          # links, canonical links, sitemap, no inline style
npm run serve     # http://localhost:4173
```

The build asks GitHub for the latest release of the add-on and reads `docs/` at that release's tag.
The version, the download links, their sizes and the whole guide come from there, so the site only
describes what people can install. `TAG=v1.0.8 npm run build` builds for another release.

`SITE_URL` is the address the site is published at, with a final `/`. The canonical and sharing links,
the sitemap, `robots.txt` and the links of the 404 page are made from it.

`SITE_URL=https://… npm run check:live` checks a published site: its pages, `robots.txt`, the search
index, the downloads, and that an unknown address answers 404. With `BUILD_ID`, it also waits until every
file is the one of that build, as `build.json` lists them. **Deploy** runs it at the end.

## What is where

| | |
|---|---|
| `src/index.html` | The landing page |
| `src/roadmap.json` | Coming next. `checked` is the release it was last compared with |
| `src/docs.html`, `src/doc.html` | The documentation home, and the frame around each guide page |
| `src/404.html` | The page for an address that has none |
| `src/assets/` | Styles and scripts, no framework. No inline style in the pages: it goes in a stylesheet |
| `src/img/hero`, `turn` | Frames posed by the add-on and rendered in Blender, wearing a generated illustration: its clay, hair and clothes follow the posed mesh |
| `src/img/ui` | Screenshots of the add-on in Blender |
| `src/img/bench`, `art` | Generated illustrations |
| `build.mjs` | Builds `dist/`, with `sitemap.xml` and `robots.txt` |
| `check.mjs`, `check-live.mjs` | Check `dist/`, and the published site |
| `site.mjs` | The form of the site's address and of its sitemap, shared by the three |
| `tools/` | Makes the pictures in `src/img` from the originals |

The guide itself is edited in the add-on's repository, in `docs/`.

## After a release of the add-on

1. In `src/roadmap.json`, take out what shipped and set `checked` to the new version. Until then the
   build warns, and **Check** (on every pull request) and **Deploy** fail. A new guide page also needs
   its place in `GROUPS` and its description in `DESCRIPTION`, in `build.mjs`.
2. Add new tools to `src/index.html`, and remove what is no longer true.
3. Run the **Deploy** workflow. It ends by checking the published site.

## Never commit

Epic's files: no characters, DNA, textures or Maya files. Pictures of the interface must not show a
folder path.

## Licence

GPL-3.0-or-later, like the add-on. The typeface is
[Mona Sans](https://github.com/github/mona-sans), under the SIL Open Font License 1.1.
