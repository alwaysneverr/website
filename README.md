# Website
It's a website

## What website tho
It's MY website (static)

## What's gonna be in it
Stuff

Okay not just stuff. Stories, reviews, blogposts. Hell, maybe even games, if that's possible

## Why are you even doing this
I wanna show the whole world who I am

This is the only way I can think of

Well, that, and writing a story and publish it on Royal Road or somethin

## So what's actually in it now
- **Posts** (`/posts/`): years of them. Daily stuff, Nine Thousand Days, the 200 and 1000 words challenges, MouseHunt, all of it
- **Reviews** (`/reviews/`): anime, games, novels. Some of them are their own little websites (the Persona 5 one, the Madoka one with the 3D stuff)
- **Fiction** (`/fiction/`): short stories, a play, the MYPROJECT books, and the Book of Creation
- **Field Notes** (`/field-notes/`): Imosae, Chiramune, Ryuo. Notes on stuff I'm reading, with cards
- **Now Playing**, **Showcase**, **About**, tags, an RSS feed. The usual

No games yet. Give me time

# Prerequisites
- Node 24+ (there's a `.nvmrc`, it says v24.15.0)
- npm
- vite v8
- eleventy v3
- a mind beeg enough to understand scss
- anything else on that package.json idk
- listen to your npm audit warnings, tons of CVEs on packages these days

# How do I run it
```
npm install
npm start
```
Dev server's on `localhost:8080`. Drafts show up there too (anything with `draft: true`), but never in the real build

Other ones:
- `npm run build`: builds the real thing into `_site`
- `npm run check`: checks the MYPROJECT book data. It runs before every build anyway, so a typo stops the build instead of making a broken page
- `npm run clean`: deletes `_site`

It deploys on Netlify. Push to `main`, done

## Where's everything
- `src/`: all the pages. Posts, reviews, fiction, the lot
- `src/layouts/` and `src/_includes/`: the templates
- `src/_data/`: data files (Field Notes, now playing, socials...)
- `src/assets/css/`: the SCSS, sorted the Matthias Ott way (settings, tokens, tools, elements, skeleton, components, utilities). `pages/` has the CSS for the pages that do their own thing
- `src/assets/js/`: the JS. Per-page stuff lives in `modules/`
- `utils/`: the shortcodes, filters and the data checker
- `public/`: files that get copied as they are (images, fonts)

## Can I write without HTML
Yeah mostly. That was the whole point

- **Posts and reviews**: Markdown, like a normal person
- **The Book of Creation**: Markdown too. Verses are `[1:1] ...`, one per paragraph, chapters are `# Chapter 1`. The fancy bits are shortcodes:
  - `{% word "Centro" %}`: a Word of creation, in the Ancient Script with the English under it
  - `{% magika "Eden" %}`: a word left in Magika
  - `{% tn "deep" %}`: a translator's note, written in the front matter
- **The Final Day play**: plain script text. Blank lines between blocks, character names in CAPS, `SCENE` lines for scenes. The layout turns it into the script page
- **The Price of Magic**: Markdown. `## Heading` is a section on the left, `## (right) Heading` goes on the right, `>` quotes become the big highlighted lines

## Branches
- `main`: the live site
- `pre-claude`: the site before I started getting help from Claude. Frozen, don't touch it

## Accessibility
I'm trying. Skip link, visible keyboard focus, reduced motion respected where there's motion. If something's broken for you, open an issue
