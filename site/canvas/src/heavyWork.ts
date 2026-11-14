/**
 * The work that can take long enough to be done away from the page. Only pave is used here, so
 * that this is all a worker has to load, and the same functions do it wherever it is done.
 */

import { exclude, intersect, subtract, unite } from 'pave/path/boolean'
import { shadow, shadowFrom } from 'pave/path/shadow'
import { delaunay, voronoi } from 'pave/path/tessellation'

/** A path, as pave has it. */
export type Path = ReturnType<typeof unite>
type Vec = readonly [number, number]

/**
 * Several paths as one, for what does work to give back: all of their curves, and how many of
 * them each path has, to take them apart again by.
 */
export type Packed = Path & { readonly counts?: readonly number[] }
const packed = (paths: readonly Path[]): Packed => ({
	curves: paths.flatMap(({ curves }) => curves),
	counts: paths.map(({ curves }) => curves.length),
})
/** The paths that were packed as one, or none if it is not one that was. */
export const unpacked = ({ curves, counts }: Packed): Path[] => {
	let at = 0
	return (counts ?? []).map(count => ({ curves: curves.slice(at, (at += count)) }))
}
/** The places a line goes through, which is how places are given to work, to be counted as work. */
const placesOf = (line: Path): [number, number][] =>
	line.curves.flatMap(({ vertices }) => vertices.map(({ point }): [number, number] => [point[0], point[1]]))

export const HEAVY = {
	shadow: (path: Path, by: Vec, length: number): Path => shadow(path, [by[0], by[1]], length),
	shadowFrom: (path: Path, light: Vec, scale: number): Path => shadowFrom(path, [light[0], light[1]], scale),
	unite: (paths: Path[]): Path => unite(paths),
	subtract: (paths: Path[]): Path => subtract(paths[0]!, paths.slice(1)),
	intersect: (paths: Path[]): Path => intersect(paths),
	exclude: (paths: Path[]): Path => exclude(paths),
	voronoi: (outline: Path, places: Path): Path => packed(voronoi(placesOf(places), outline)),
	delaunay: (outline: Path, places: Path): Path => packed(delaunay(placesOf(places), outline)),
} satisfies Record<string, (...args: never[]) => Path>

export type HeavyName = keyof typeof HEAVY

/** What is passed to a worker, and what comes back. */
export interface HeavyJob {
	readonly id: number
	readonly name: HeavyName
	readonly args: readonly unknown[]
}
export type HeavyReply = { readonly id: number; readonly path: Path } | { readonly id: number; readonly error: string }

export const doHeavy = (name: HeavyName, args: readonly unknown[]): Path =>
	(HEAVY[name] as (...args: unknown[]) => Path)(...args)
