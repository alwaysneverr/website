// When files were last committed, for dating pages in the sitemap that have no date of their own.
//
// One `git log` over the whole history, read once per build (it's lazy: only the sitemap asks). Files that aren't
// committed (new or untracked) have no date. In a shallow clone, the oldest commits it has list every file, so a file
// last seen there has an unknown date too, rather than the date the clone happens to stop at.

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'

let commits = null

// Forget what was read, so the next build reads the history again (the dev server keeps running across commits)
export function resetGitDates() {
	commits = null
}

// The latest commit date among `sources`: repository paths relative to the site's folder, and a path ending in `/`
// stands for every file under it. Null if none of them has a known date.
export function lastCommitDate(sources) {
	const dates = read()
	let latest = 0
	for (const source of sources) {
		const path = String(source).replace(/\\/g, '/').replace(/^\.\//, '')
		if (path.endsWith('/')) {
			for (const [file, time] of dates) if (file.startsWith(path) && time > latest) latest = time
		} else if (dates.get(path) > latest) {
			latest = dates.get(path)
		}
	}
	return latest ? new Date(latest) : null
}

// file -> time of the newest commit that changed it (0 if unknown in a shallow clone)
function read() {
	if (commits) return commits
	commits = new Map()
	try {
		const git = (...args) => execFileSync('git', ['-c', 'core.quotePath=false', ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
		let boundary = new Set()
		const shallowFile = git('rev-parse', '--git-path', 'shallow').trim()
		if (fs.existsSync(shallowFile)) boundary = new Set(fs.readFileSync(shallowFile, 'utf8').split(/\s+/).filter(Boolean))

		// Newest first: "@<hash> <unix time>", then the files that commit changed
		let time = 0
		for (const line of git('log', '--format=@%H %ct', '--name-only', '--relative').split('\n')) {
			if (line.startsWith('@')) {
				const [hash, seconds] = line.slice(1).split(' ')
				time = boundary.has(hash) ? 0 : Number(seconds) * 1000
			} else if (line && !commits.has(line)) {
				commits.set(line, time)
			}
		}
		if (boundary.size) console.warn('[git-dates] Shallow clone: files not changed in its commits get no date in the sitemap')
	} catch (error) {
		console.warn(`[git-dates] No commit dates for the sitemap (${error.message.split('\n')[0]})`)
	}
	return commits
}
