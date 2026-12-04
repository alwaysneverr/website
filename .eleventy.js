import markdownIt from 'markdown-it'
import markdownItAnchor from 'markdown-it-anchor'
import EleventyPluginNavigation from '@11ty/eleventy-navigation';
import EleventyPluginRss from '@11ty/eleventy-plugin-rss'
import EleventyPluginSyntaxhighlight from '@11ty/eleventy-plugin-syntaxhighlight'
import EleventyVitePlugin from '@11ty/eleventy-plugin-vite'

import rollupPluginCritical from 'rollup-plugin-critical'
import path from 'node:path'
import fs from 'node:fs'


import filters from './utils/filters.js'
import shortcodes from './utils/shortcodes.js'
import { isContentTag, tagSlug } from './utils/taxonomy.js'
import { checkData } from './utils/check-data.js'

// The dev server's Vite compiles CSS/JS straight from src instead of from copies in _site.
// Copying them on every rebuild made Vite recompile main.scss dozens of times mid-reload,
// and pages sometimes came back without their stylesheet.
const isServing = process.env.ELEVENTY_RUN_MODE === 'serve'
const srcAssets = path.resolve('src/assets').replace(/\\/g, '/')

// Eleventy 3.1 on Windows: a file added while the dev server runs (a new post) didn't become a page until a restart.
// The watcher reports it as src\posts\new.md, and Eleventy's list of files only matches forward slashes
// (FileSystemSearch._modify, unchanged in 3.1.8). This turns the slashes round first. Dev server on Windows only.
if (isServing && process.platform === 'win32') {
	try {
		const { default: FileSystemSearch } = await import(new URL('./FileSystemSearch.js', import.meta.resolve('@11ty/eleventy')))
		const modify = FileSystemSearch.prototype._modify
		if (typeof modify !== 'function') throw new Error('FileSystemSearch._modify is gone')
		// The config reloads when it changes; wrap only once
		if (!modify.slashFix) {
			FileSystemSearch.prototype._modify = function (filePath, operation) {
				return modify.call(this, String(filePath).replace(/\\/g, '/'), operation)
			}
			FileSystemSearch.prototype._modify.slashFix = true
		}
	} catch (error) {
		console.warn(`[dev server] New files will need a restart to show up (the Windows fix didn't apply: ${error.message})`)
	}
}

export default function (eleventyConfig) {
	// The MYPROJECT book data is checked before every build and dev-server rebuild; a problem stops the build
	// with a list of what's wrong (utils/check-data.js, or run it alone with `npm run check`)
	eleventyConfig.on('eleventy.before', () => checkData());

	// The dev server rebuilds only what a change affects (--incremental), and a new picture is only copied. So when a
	// MYPROJECT picture is added or replaced, touch that book's page data: Eleventy then rebuilds the book's pages too.
	if (isServing) {
		const BOOK_DATA = {
			book1: 'src/fiction/myproject/book1-characters.11tydata.js',
			book2: 'src/fiction/myproject/book2-weapons.11tydata.js',
		};
		eleventyConfig.on('eleventy.beforeWatch', (changedFiles) => {
			for (const [book, dataFile] of Object.entries(BOOK_DATA)) {
				if (changedFiles.some((file) => file.replace(/\\/g, '/').includes(`public/assets/images/myproject/${book}/`))) {
					const now = new Date();
					fs.utimesSync(dataFile, now, now);
				}
			}
		});
	}

	// Drafts, see also _data/eleventyDataSchema.js
	eleventyConfig.addPreprocessor("drafts", "*", (data, content) => {
		if (data.draft) {
			data.title = `${data.title} (draft)`;
		}

		if(data.draft && process.env.ELEVENTY_RUN_MODE === "build") {
			// Returning false alone skips writing the page but leaves it in collections, so lists linked to a 404
			data.eleventyExcludeFromCollections = true;
			return false;
		}
	});


	eleventyConfig.setServerPassthroughCopyBehavior('copy');
	eleventyConfig.addPassthroughCopy("public");
	
	// Plugins
	eleventyConfig.addPlugin(EleventyPluginNavigation)
	eleventyConfig.addPlugin(EleventyPluginRss)
	eleventyConfig.addPlugin(EleventyPluginSyntaxhighlight)
	eleventyConfig.addPlugin(EleventyVitePlugin, {
		tempFolderName: '.11ty-vite', // Default name of the temp folder

		// Vite options (equal to vite.config.js inside project root)
		viteOptions: {
			publicDir: 'public',
			clearScreen: false,
			server: {
				middlewareMode: true,
			},
			appType: 'custom',
			resolve: {
				alias: isServing ? { '/assets/css': `${srcAssets}/css`, '/assets/js': `${srcAssets}/js` } : {},
			},
			assetsInclude: ['**/*.xml', '**/*.txt'],
			build: {
				sourcemap: true,
				manifest: true,
				// This puts CSS and JS in subfolders – remove if you want all of it to be in /assets instead
				rolldownOptions: {
					output: {
						assetFileNames: 'assets/css/[name].[hash][extname]',
						chunkFileNames: 'assets/js/[name].[hash].js',
						entryFileNames: 'assets/js/[name].[hash].js'
					},
					plugins: [rollupPluginCritical({
							criticalUrl: './_site/',
							criticalBase: './_site/',
							criticalPages: [
								{ uri: 'index.html', template: 'index' },
								{ uri: 'posts/index.html', template: 'posts/index' },
								{ uri: '404.html', template: '404' },
							],
							criticalConfig: {
								// Only the sitewide bundle: the plugin otherwise feeds in every page's CSS (Madoka, Tunnel, ...)
								css: ['./_site/assets/css/main.*.css'],
								inline: true,
								dimensions: [
									{
									  height: 900,
									  width: 375,
									},
									{
									  height: 720,
									  width: 1280,
									},
									{
										height: 1080,
										width: 1920,
									}
								],
								penthouse: {
									forceInclude: ['.fonts-loaded-1 body', '.fonts-loaded-2 body'],
								  }
							}
						})
					]
				}
			}
		}
	})

	// Collection

	eleventyConfig.addCollection("recentReviews", function(collectionApi) {
	// Fetch all items tagged as "reviews" and sort them newest-first natively
	const sortedReviews = collectionApi.getFilteredByTag("reviews")
		.sort((a, b) => b.date - a.date);

	// Safe slice buffer: returns exactly your top 3 newest timeline posts
	return sortedReviews.slice(0, 3);
	});

	eleventyConfig.addCollection("paginatedTagsCollection", function(collectionApi) {
		const POSTS_PER_PAGE = 10;
		const chunksCollection = [];
		
		// Use collectionApi to fetch all items safely
		const allItems = collectionApi.getAll();
		const tagMap = {};

		// 1. Manually group posts by tags to avoid early-boot data null errors
		allItems.forEach(item => {
			if (item.data && item.data.tags) {
			item.data.tags.forEach(tag => {
				if (isContentTag(tag)) {
				if (!tagMap[tag]) tagMap[tag] = [];
				tagMap[tag].push(item);
				}
			});
			}
		});

		// 2. Chunk each tag's timeline array into individual pages
		Object.keys(tagMap).forEach(tag => {
			// Newest first. getAll() isn't date-ordered, so sort explicitly; same-day posts go by file name (day10 after day9)
			const fullItemsList = [...tagMap[tag]].sort((a, b) =>
				(b.date - a.date) || b.inputPath.localeCompare(a.inputPath, undefined, { numeric: true }));
			const totalPagesCount = Math.ceil(fullItemsList.length / POSTS_PER_PAGE);

			for (let pageIdx = 0; pageIdx < totalPagesCount; pageIdx++) {
			const startOffset = pageIdx * POSTS_PER_PAGE;
			const endOffset = startOffset + POSTS_PER_PAGE;
			const slicedPostsPage = fullItemsList.slice(startOffset, endOffset);
			const sluggedTagName = tagSlug(tag);

			chunksCollection.push({
				tagName: tag,
				slug: sluggedTagName,
				posts: slicedPostsPage,
				pageNumber: pageIdx,
				totalPages: totalPagesCount
			});
			}
		});

		return chunksCollection;
	});


	// Filters
	Object.keys(filters).forEach((filterName) => {
		eleventyConfig.addFilter(filterName, filters[filterName])
	})

	// Shortcodes
	Object.keys(shortcodes).forEach((shortcodeName) => {
		eleventyConfig.addShortcode(shortcodeName, shortcodes[shortcodeName])
	})

	// Customize Markdown library and settings:
	let markdownLibrary = markdownIt({
		html: true,
		breaks: true,
		linkify: true
	}).use(markdownItAnchor, {
		permalink: markdownItAnchor.permalink.ariaHidden({
			placement: 'after',
			class: 'direct-link',
			symbol: '#'
		}),
		level: [1, 2, 3, 4],
		slugify: eleventyConfig.getFilter('slug')
	})
	eleventyConfig.setLibrary('md', markdownLibrary)

	// Layouts
	eleventyConfig.addLayoutAlias('base', 'base.njk')
	eleventyConfig.addLayoutAlias('post', 'post.njk')
	eleventyConfig.addLayoutAlias('empty', 'empty.njk')
	eleventyConfig.addLayoutAlias('review', 'review.njk')
	eleventyConfig.addLayoutAlias('play', 'play.njk')
	eleventyConfig.addLayoutAlias('fiction', 'fiction.njk')

	// Copy/pass-through files. Builds still need these in _site for Vite to bundle; the dev server reads src (see isServing).
	if (!isServing) {
		eleventyConfig.addPassthroughCopy('src/assets/css')
		eleventyConfig.addPassthroughCopy('src/assets/js')
	} else {
		// Not copied while serving, so watch them to still reload the page when they change
		eleventyConfig.addWatchTarget('src/assets/css/')
		eleventyConfig.addWatchTarget('src/assets/js/')
	}

	return {
		templateFormats: ['md', 'njk', 'html', 'liquid'],
		htmlTemplateEngine: 'njk',
		dir: {
			input: 'src',
			// better not use "public" as the name of the output folder (see above...)
			output: '_site',
			includes: '_includes',
			layouts: 'layouts',
			data: '_data'
		}
	}
}
