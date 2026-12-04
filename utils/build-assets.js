// The CSS and JS for production builds (`npm run build`). The dev server uses @11ty/eleventy-plugin-vite instead.
//
// For builds, that plugin had Vite process all ~1,500 pages and copy public/ a second time, only to bundle a handful of
// stylesheets and scripts. Here, once Eleventy has written the pages, Vite bundles just the files they link to, and the
// links are pointed at the bundled files. Pages come out as they did with the plugin: scripts and stylesheets at the
// end of <head> with `crossorigin`, inline <style> blocks minified, critical CSS inlined on the busiest pages.
//
// The links are collected from the written pages rather than the templates, so draft pages (not published) can't
// change how the published scripts are split up.

import fs from 'node:fs'
import path from 'node:path'
import postcss from 'postcss'
import { build } from 'vite'
import { generate as generateCritical } from 'critical'

import postcssConfig from '../postcss.config.js'

const ASSETS = 'src/assets'
const OUTPUT = '_site'

// Pages whose above-the-fold CSS is inlined, and the screen sizes it's worked out for
const CRITICAL_PAGES = ['index.html', 'posts/index.html', '404.html']
const CRITICAL_DIMENSIONS = [
	{ width: 375, height: 900 },
	{ width: 1280, height: 720 },
	{ width: 1920, height: 1080 },
]

// In a page: a stylesheet link or a module script that points at a file under /assets/css or /assets/js
const ASSET_URL = /(?:href|src)="(\/assets\/(?:css|js)\/[^"?#]+)"/
const ASSET_TAG = /(?:^[ \t]+)?<(?:link\b[^>]*|script\b[^>]*>\s*<\/script)>\n?/gm
const INLINE_STYLE = /(<style\b[^>]*>)([\s\S]*?)(<\/style>)/g

export default function buildAssets(eleventyConfig) {
	eleventyConfig.on('eleventy.after', async ({ results }) => {
		// feed.xml, robots.txt and the like are written to _site/public/ along with the copy of public/, because the
		// dev server's Vite serves that folder as the site root. The published site has them at the root.
		await moveUp(path.join(OUTPUT, 'public'), OUTPUT)
		// The MongoDB export is for local use and was never published
		fs.rmSync(path.join(OUTPUT, 'export.json'), { force: true })

		const pages = results.filter((result) => result.outputPath && result.outputPath.endsWith('.html'))

		let started = performance.now()
		const urls = findAssetUrls(pages)
		const bundled = await bundle(urls)
		started = log(`Bundled the ${urls.size} stylesheets and scripts the pages link to`, started)

		const minifyStyle = styleMinifier()
		for (const page of pages) {
			let html = rewriteAssetTags(page.content, page, bundled)
			html = await replaceAsync(html, INLINE_STYLE, async (_, open, css, close) => open + (await minifyStyle(css)) + close)
			if (html !== page.content) fs.writeFileSync(page.outputPath, html)
		}
		started = log(`Pointed ${pages.length} pages at them`, started)

		await inlineCriticalCss(bundled.get('/assets/css/main.scss'))
		log(`Inlined critical CSS on ${CRITICAL_PAGES.join(', ')}`, started)
	})
}

function log(message, started) {
	console.log(`[build-assets] ${message} in ${((performance.now() - started) / 1000).toFixed(1)}s`)
	return performance.now()
}

// Every file under /assets/css and /assets/js that a page links to, each of which must be in src/assets
function findAssetUrls(pages) {
	const urls = new Set()
	for (const page of pages) {
		for (const [tag] of page.content.matchAll(ASSET_TAG)) {
			const url = tag.match(ASSET_URL)?.[1]
			if (url) urls.add(url)
		}
	}
	const missing = [...urls].filter((url) => !fs.existsSync(sourcePath(url)))
	if (missing.length) throw new Error(`Pages link to files that aren't in ${ASSETS}: ${missing.join(', ')}`)
	return urls
}

function sourcePath(url) {
	return path.join(ASSETS, url.slice('/assets/'.length))
}

// Bundle the files with Vite. Returns, for each URL, what a page needs instead:
// { file, imports (chunks to preload), css (stylesheets a script brings in) }
async function bundle(urls) {
	const input = {}
	for (const url of urls) {
		// Named after the file, which also gives its folder in the output: css/pages/madoka.css -> css/madoka
		// (assets/css/madoka.[hash].css), js/modules/tunnel/visual.js -> js/tunnel/visual
		const name = url
			.replace(/^\/assets\//, '')
			.replace(/^(css|js)\/(pages|modules)\//, '$1/')
			.replace(/\.[^./]+$/, '')
		input[name] = path.resolve(sourcePath(url))
	}

	await build({
		configFile: false,
		root: process.cwd(),
		// Only so that /assets/... URLs inside the CSS are recognised as files from public/ and left as they are
		publicDir: 'public',
		clearScreen: false,
		logLevel: 'warn',
		build: {
			outDir: OUTPUT,
			emptyOutDir: false,
			copyPublicDir: false,
			manifest: true,
			sourcemap: true,
			// The scripts don't share code, so there's nothing to preload (a <link rel="modulepreload"> is still added
			// if they ever do); the polyfill only matters for browsers from before 2023
			modulePreload: { polyfill: false },
			rolldownOptions: {
				input,
				output: {
					// A stylesheet is named after its entry (css/main -> assets/css/main.[hash].css); anything else
					// the CSS pulls in goes beside it
					assetFileNames: (asset) =>
						asset.names.some((name) => name.endsWith('.css'))
							? 'assets/[name].[hash][extname]'
							: 'assets/css/[name].[hash][extname]',
					chunkFileNames: 'assets/js/[name].[hash].js',
					entryFileNames: 'assets/[name].[hash].js',
				},
			},
		},
	})

	const manifest = JSON.parse(fs.readFileSync(path.join(OUTPUT, '.vite', 'manifest.json'), 'utf8'))
	fs.rmSync(path.join(OUTPUT, '.vite'), { recursive: true })

	const toUrl = (file) => `/${file}`
	const chunkImports = (key, seen = new Set()) => {
		for (const imported of manifest[key].imports ?? []) {
			if (!seen.has(imported)) {
				seen.add(imported)
				chunkImports(imported, seen)
			}
		}
		return seen
	}

	const bundled = new Map()
	for (const url of urls) {
		const key = path.relative(process.cwd(), sourcePath(url)).split(path.sep).join('/')
		const entry = manifest[key]
		if (!entry) throw new Error(`Vite didn't bundle ${key} (it bundled ${Object.keys(manifest).join(', ')})`)
		const imports = [...chunkImports(key)]
		bundled.set(url, {
			file: toUrl(entry.file),
			imports: imports.map((imported) => toUrl(manifest[imported].file)),
			css: [key, ...imports].flatMap((k) => manifest[k].css ?? []).map(toUrl),
		})
	}
	return bundled
}

// Point a page's links at the bundled files, moving them to the end of <head> as Vite did:
// scripts (with preloads for the chunks they import) first, then stylesheets
function rewriteAssetTags(content, page, bundled) {
	const scripts = []
	const stylesheets = []
	const html = content.replace(ASSET_TAG, (tag) => {
		const url = tag.match(ASSET_URL)?.[1]
		if (!url) return tag
		const { file, imports, css } = bundled.get(url)
		const attributes = (tag.trim().match(/^<\w+\s+([^>]*?)\s*\/?>/)?.[1] ?? '').replace(url, file)
		if (tag.trimStart().startsWith('<script')) {
			scripts.push(`<script ${addCrossorigin(attributes)}></script>`)
			for (const chunk of imports) scripts.push(`<link rel="modulepreload" crossorigin href="${chunk}">`)
			for (const sheet of css) stylesheets.push(`<link rel="stylesheet" crossorigin href="${sheet}">`)
		} else {
			stylesheets.push(`<link ${addCrossorigin(attributes)}>`)
		}
		return ''
	})

	const tags = [...new Set([...scripts, ...stylesheets])]
	if (!tags.length) return content
	if (!html.includes('</head>')) throw new Error(`${page.inputPath} links to CSS or JS but has no </head>`)
	return html.replace('</head>', `  ${tags.join('\n  ')}\n</head>`)
}

function addCrossorigin(attributes) {
	return /\bcrossorigin\b/.test(attributes) ? attributes : attributes.replace(/^(\S+)/, '$1 crossorigin')
}

// Inline <style> blocks go through the same PostCSS setup as the stylesheets (nesting, prefixes, minifying).
// Most pages share the same few blocks, so each different block is only processed once.
function styleMinifier() {
	const processor = Promise.all(
		Object.entries(postcssConfig.plugins).map(async ([name, options]) => (await import(name)).default(options)),
	).then((plugins) => postcss(plugins))
	const cache = new Map()
	return (css) => {
		if (!css.trim()) return css
		if (!cache.has(css)) {
			cache.set(css, processor.then((p) => p.process(css, { from: undefined })).then((result) => result.css))
		}
		return cache.get(css)
	}
}

async function replaceAsync(text, pattern, replacer) {
	const replacements = await Promise.all([...text.matchAll(pattern)].map((match) => replacer(...match)))
	let i = 0
	return text.replace(pattern, () => replacements[i++])
}

// Move the contents of `from` into `to`, merging folders that are in both
async function moveUp(from, to) {
	if (!fs.existsSync(from)) return
	for (const name of fs.readdirSync(from)) {
		const source = path.join(from, name)
		const target = path.join(to, name)
		if (fs.existsSync(target) && fs.statSync(target).isDirectory() && fs.statSync(source).isDirectory()) {
			await moveUp(source, target)
		} else {
			await move(source, target)
		}
	}
	fs.rmSync(from, { recursive: true })
}

// On Windows a rename can fail for a moment while something (antivirus, the search indexer) has a file that was
// just written open. Try again for a few seconds, then copy instead.
async function move(source, target) {
	for (let attempt = 1; ; attempt++) {
		try {
			return fs.renameSync(source, target)
		} catch (error) {
			if (!['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error
			if (attempt === 10) break
			await new Promise((resolve) => setTimeout(resolve, attempt * 100))
		}
	}
	console.log(`[build-assets] Copying ${source} instead of moving it (it stayed locked)`)
	fs.cpSync(source, target, { recursive: true })
	fs.rmSync(source, { recursive: true, force: true, maxRetries: 10 })
}

// Inline the CSS needed for the first screen; the full stylesheet then loads without holding up the page.
// One page at a time: running them together was slower.
async function inlineCriticalCss(mainCss) {
	if (!mainCss) throw new Error('No template links to /assets/css/main.scss')
	for (const page of CRITICAL_PAGES) {
		await generateCritical({
			base: `${OUTPUT}/`,
			src: `${OUTPUT}/${page}`,
			target: page,
			css: [path.join(OUTPUT, mainCss.file)],
			inline: true,
			extract: false,
			dimensions: CRITICAL_DIMENSIONS,
			penthouse: { forceInclude: ['.fonts-loaded-1 body', '.fonts-loaded-2 body'] },
		})
	}
}
