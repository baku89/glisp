/** Does heavy work away from the page, one job at a time, and is ended to stop one. */

import { doHeavy, type HeavyJob, type HeavyReply } from './heavyWork'

self.onmessage = ({ data }: MessageEvent<HeavyJob>) => {
	let reply: HeavyReply
	try {
		reply = { id: data.id, path: doHeavy(data.name, data.args) }
	} catch (error) {
		reply = { id: data.id, error: String(error) }
	}
	self.postMessage(reply)
}
