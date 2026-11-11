/** Heavy work done in a worker of this page. Stopping a job ends the worker, and the next has a new one. */

import { setHeavyRunner } from './heavy'
import type { HeavyJob, HeavyReply } from './heavyWork'
import HeavyWorker from './heavyWorker?worker'

export function startHeavyWork(): void {
	let worker: Worker | null = null
	setHeavyRunner((job: HeavyJob, done) => {
		worker ??= new HeavyWorker()
		const mine = worker
		mine.onmessage = ({ data }: MessageEvent<HeavyReply>) => {
			if (data.id === job.id) done('path' in data ? data.path : null)
		}
		mine.onerror = () => {
			if (worker === mine) worker = null
			mine.terminate()
			done(null)
		}
		mine.postMessage(job)
		return () => {
			if (worker === mine) worker = null
			mine.terminate()
		}
	})
}
