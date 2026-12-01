/**
 * The work that can take long enough to be done away from the page. Only pave is used here, so
 * that this is all a worker has to load, and the same functions do it wherever it is done.
 */

import { exclude, intersect, subtract, unite } from 'pave/path/boolean'
import { merge } from 'pave/path/compound'
import { shadow, shadowFrom } from 'pave/path/shadow'
import { delaunay, voronoi } from 'pave/path/tessellation'

/** A path, as pave has it. */
export type Path = ReturnType<typeof unite>
type Vec = readonly [number, number]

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
	voronoi: (outline: Path, places: Path, gap: number): Path => merge(voronoi(placesOf(places), outline, { gap })),
	delaunay: (outline: Path, places: Path, gap: number): Path => merge(delaunay(placesOf(places), outline, { gap })),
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
