import { buildPrelude, check, evaluate, infer, isEmitter, parse, print } from '@glisp/lang'
import { exposedMeta, hostEditors } from '@glisp/tweeq/choices'
import { reach, withParent } from '@glisp/tweeq/rowsClipboard'
import { referenceAt, viewOf } from '@glisp/tweeq/structure'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { actionsFrame, actionValues } from './actionValues'
import { EMITTERS_TO_ADD, emitterOfBind, type EmitterSources, exposeTriggers, listening, SHORTEST_INTERVAL, triggerSaid, triggersOf, watching, withEmitters, withTrigger } from './emitters'
import { cardsOf, withCardValue, withEmitterAdded } from './cards'
import { withGraphics } from './graphics'
import { matching, nodesIn } from './quickAdd'
import { parse as program } from './program.testing'

/** Sources that fire when a test says so, and say what is listened to. */
function fake() {
	const heard = new Map<string, () => void>()
	const clock = {
		now: 0,
		due: [] as { at: number; next: () => void }[],
		/** Have `ms` go by, and what was due by then happen, the earliest first. */
		pass(ms: number): void {
			const until = clock.now + ms
			for (;;) {
				const next = clock.due.filter(each => each.at <= until).sort((a, b) => a.at - b.at)[0]
				if (next === undefined) break
				clock.due = clock.due.filter(each => each !== next)
				clock.now = next.at
				next.next()
			}
			clock.now = until
		},
	}
	const sources: EmitterSources = {
		press: (bind, next) => {
			heard.set(`press ${bind}`, next)
			return () => heard.delete(`press ${bind}`)
		},
		interval: (ms, next) => {
			heard.set(`interval ${ms}`, next)
			return () => heard.delete(`interval ${ms}`)
		},
		// A clock that only goes on when a test has it go on.
		timeout: (ms, next) => {
			const due = { at: clock.now + ms, next }
			clock.due.push(due)
			return () => void (clock.due = clock.due.filter(each => each !== due))
		},
		now: () => clock.now,
	}
	return { heard, sources, clock }
}

function setUp() {
	const { heard, sources, clock } = fake()
	const done: [string, readonly unknown[]][] = []
	const frame = actionsFrame(withEmitters(withGraphics(buildPrelude()), sources))
	frame.set(
		actionValues(
			[
				{ id: 'file_save', label: 'Save' },
				{ id: 'toast', label: 'Show a Toast', params: [{ name: 'message' }] },
			],
			(id, args) => done.push([id, args])
		)
	)
	return { env: frame.env, heard, done, clock }
}

describe('an emitter of the canvas', () => {
	it('is a value that says when, and listens to nothing by being evaluated', () => {
		const { env, heard } = setUp()
		const key = evaluate(parse('(emitter.press "command+s")'), env)
		expect(key.diagnostics).toEqual([])
		expect(isEmitter(key.value)).toBe(true)
		expect(isEmitter(evaluate(parse('(emitter.interval 1000)'), env).value)).toBe(true)
		expect(heard.size).toBe(0)
	})

	it('goes off no oftener than a frame', () => {
		const { env, heard } = setUp()
		const { value } = evaluate(parse('(emitter.interval 0)'), env)
		if (isEmitter(value)) value.subscribe(() => {})
		expect([...heard.keys()]).toEqual([`interval ${SHORTEST_INTERVAL}`])
	})
})

describe('what a program says is fired', () => {
	const SKETCH = `[
		save = ^{on: (emitter.press "command+s")} action.fileSave
		note = ^{on: (emitter.interval 1000) canvas-at: [0 0]} (action.toast "Tick")
		later = ^{on: (emitter.press "t")} action.toast
		plain = (action.toast "Not fired")
		odd = ^{on: (emitter.press "x")} 5
		wrong = ^{on: 3} action.fileSave
		c = (path.circle [0 0] 10)
	]`

	it('is each thing to do that says an emitter, and nothing else', () => {
		const { env } = setUp()
		const triggers = triggersOf(program(SKETCH), env)
		expect(triggers.map(({ row }) => row)).toEqual(['binding:save', 'binding:note', 'binding:later'])
		expect(triggers.map(({ emitter }) => emitter.description)).toEqual(['press command+s', 'every 1000 ms', 'press t'])
		// One that still needs something says which action it is, to be asked for the rest.
		expect(triggers.map(({ asks }) => asks)).toEqual([null, null, 'toast'])
	})

	it('is done each time its emitter fires, and not before', () => {
		const { env, heard, done } = setUp()
		const asked: string[] = []
		const running = listening(new Map(), triggersOf(program(SKETCH), env), ({ io, asks }) => {
			if (io) io.run()
			else if (asks) asked.push(asks)
		})
		expect(running.size).toBe(3)
		expect(done).toEqual([])
		heard.get('press command+s')!()
		heard.get('interval 1000')!()
		heard.get('interval 1000')!()
		heard.get('press t')!()
		expect(done).toEqual([['file_save', []], ['toast', ['Tick']], ['toast', ['Tick']]])
		expect(asked).toEqual(['toast'])
	})

	it('goes on being listened to through an edit elsewhere, and stops once it is gone or changed', () => {
		const { env, heard } = setUp()
		const fire = () => {}
		const first = listening(new Map(), triggersOf(program(SKETCH), env), fire)
		const interval = heard.get('interval 1000')
		// Something else changes: what is listened to is the same, and is not begun again.
		const second = listening(first, triggersOf(program(SKETCH.replace('10)', '20)')), env), fire)
		expect(heard.get('interval 1000')).toBe(interval)
		expect(second.size).toBe(3)
		// Its emitter changes: the old one is stopped, and the new one listened to.
		const third = listening(second, triggersOf(program(SKETCH.replace('1000', '500')), env), fire)
		expect(heard.has('interval 1000')).toBe(false)
		expect(heard.has('interval 500')).toBe(true)
		// With nothing left, nothing is listened to.
		listening(third, [], fire)
		expect(heard.size).toBe(0)
	})
})

describe('what fires a row, as a field has it', () => {
	const { env } = setUp()
	const flat = (ast: unknown) => print(ast as never).replace(/\s+/g, ' ')

	it('is a bind, where it is a key or a button of a gamepad', () => {
		const root = program('[a = ^{on: (emitter.press "command+s")} action.fileSave b = ^{on: (emitter.press "gamepad:a")} action.fileSave]')
		expect(triggerSaid(root, env, 'binding:a')).toEqual({ kind: 'bind', bind: 'command+s' })
		expect(triggerSaid(root, env, 'binding:b')).toEqual({ kind: 'bind', bind: 'gamepad:a' })
	})

	it('is as it reads, for anything else, and nothing where nothing is said', () => {
		const root = program('[a = ^{on: (emitter.interval 500)} action.fileSave b = action.fileSave c = ^{canvas-at: [0 0]} action.fileSave]')
		expect(triggerSaid(root, env, 'binding:a')).toEqual({ kind: 'other', source: '(emitter.interval 500)' })
		expect(triggerSaid(root, env, 'binding:b')).toBeNull()
		expect(triggerSaid(root, env, 'binding:c')).toBeNull()
	})

	it('is written as an emitter of what the bind is', () => {
		expect(print(emitterOfBind('command+s'))).toBe('(emitter.press "command+s")')
		expect(print(emitterOfBind('gamepad:a'))).toBe('(emitter.press "gamepad:a")')
		expect(isEmitter(evaluate(emitterOfBind('gamepad:a'), env).value)).toBe(true)
		// One with nothing said yet listens to nothing.
		const { value: never } = evaluate(emitterOfBind(''), env)
		expect(isEmitter(never) && never.description).toBe('never')
	})

	it('is said, said again, and taken away, with what else is said of the row left as it was', () => {
		const root = program('[a = ^{canvas-at: [1 2]} action.fileSave b = action.fileSave]')
		const said = withTrigger(root, env, 'binding:a', emitterOfBind('command+s'))!
		expect(flat(said)).toContain('a = ^{canvas-at: [1 2] on: (emitter.press "command+s")} action.fileSave')
		const again = withTrigger(said, env, 'binding:a', emitterOfBind('gamepad:a'))!
		expect(flat(again)).toContain('a = ^{canvas-at: [1 2] on: (emitter.press "gamepad:a")} action.fileSave')
		expect(flat(withTrigger(again, env, 'binding:a', null))).toContain('a = ^{canvas-at: [1 2]} action.fileSave')
		// With nothing else said, there is no metadata left at all.
		const bare = withTrigger(root, env, 'binding:b', emitterOfBind('t'))!
		expect(flat(bare)).toContain('b = ^{on: (emitter.press "t")} action.fileSave')
		expect(flat(withTrigger(bare, env, 'binding:b', null))).toContain('b = action.fileSave')
		expect(triggersOf(bare, env).map(({ row }) => row)).toEqual(['binding:b'])
	})
})

describe('an emitter kept in a program', () => {
	const { env } = setUp()
	const flat = (ast: unknown) => print(ast as never).replace(/\s+/g, ' ')
	const SKETCH = `[
		k = ^{canvas-at: [0 0]} (emitter.press "command+s")
		t = ^{canvas-at: [0 40]} (emitter.interval 500)
		save = ^{on: k} action.fileSave
	]`

	it('is on the canvas as a card: one of a key or a button to press again, any other as what it is', () => {
		const cards = cardsOf(program(SKETCH), env)
		expect(cards.map(({ row, kind, bind }) => [row, kind, bind])).toEqual([
			['binding:k', 'emitter', 'command+s'],
			['binding:t', 'other', undefined],
		])
	})

	it('is another key once one is pressed there, with where it is left as it was', () => {
		const next = withCardValue(program(SKETCH), env, 'binding:k', 'gamepad:a')!
		expect(flat(next)).toContain('k = ^{canvas-at: [0 0]} (emitter.press "gamepad:a")')
	})

	it('fires what refers to it by its name', () => {
		const triggers = triggersOf(program(SKETCH), env)
		expect(triggers.map(({ row, emitter }) => [row, emitter.description])).toEqual([['binding:save', 'press command+s']])
		expect(triggerSaid(program(SKETCH), env, 'binding:save')).toEqual({ kind: 'other', source: 'k' })
	})
})

describe('what fires something to do, as a row of it', () => {
	const { env } = setUp()
	const flat = (ast: unknown) => print(ast as never).replace(/\s+/g, ' ')
	const rowsOf = (source: string) => {
		const ast = parse(source)
		return { ast, view: viewOf(ast, env) }
	}

	beforeAll(() => exposeTriggers())
	afterAll(() => {
		exposedMeta.clear()
		hostEditors.length = 0
	})

	it('is a row under its own heading, after what it is given, where it comes to something to do', () => {
		const { view } = rowsOf('(action.toast "Saved")')
		expect(view.slots.map(({ key, label }) => [key, label])).toEqual([['arg0', 'message'], ['meta:on', 'On']])
		expect(view.sections).toEqual([
			{ title: '', keys: ['arg0'], options: true, append: true },
			{ title: 'Trigger', keys: ['meta:on'] },
		])
		expect(view.slots.at(-1)!.expected?.typeName).toBe('Emitter')
	})

	it('is of an action that needs nothing, and of one that still needs something, too', () => {
		expect(rowsOf('action.fileSave').view.slots.map(({ key }) => key)).toEqual(['meta:on'])
		expect(rowsOf('action.toast').view.slots.map(({ key }) => key)).toEqual(['meta:on'])
	})

	it('is of nothing else: a number, a shape, or what is given to something to do', () => {
		expect(rowsOf('(path.circle [0 0] 10)').view.slots.map(({ key }) => key)).not.toContain('meta:on')
		expect(rowsOf('(+ 1 2)').view.slots.map(({ key }) => key)).not.toContain('meta:on')
		const { view } = rowsOf('(action.toast "Saved")')
		const message = view.slots[0]!
		expect(viewOf(message.ast, message.env, message.expected).slots).toEqual([])
	})

	it('is an empty place until it is said, and is written into the metadata once it is filled', () => {
		const { view } = rowsOf('(action.toast "Saved")')
		const on = view.slots.at(-1)!
		expect(print(on.ast)).toBe('()')
		expect(on.remove).toBeUndefined()
		expect(flat(on.replace(parse('(emitter.press "t")')))).toBe('^{on: (emitter.press "t")} (action.toast "Saved")')
		// A reference to an emitter kept elsewhere, as pointing at one writes.
		expect(flat(on.replace(parse('k')))).toBe('^{on: k} (action.toast "Saved")')
	})

	it('is what is written there, to be changed or taken away, with what else is said left as it was', () => {
		const { view } = rowsOf('^{canvas-at: [1 2] on: (emitter.press "t")} (action.toast "Saved")')
		expect(view.slots.map(({ key }) => key)).toEqual(['arg0', 'meta:on'])
		const on = view.slots.at(-1)!
		expect(print(on.ast)).toBe('(emitter.press "t")')
		expect(flat(on.replace(parse('(emitter.interval 500)')))).toBe('^{canvas-at: [1 2] on: (emitter.interval 500)} (action.toast "Saved")')
		expect(flat(on.remove!())).toBe('^{canvas-at: [1 2]} (action.toast "Saved")')
		// With nothing else said, there is no metadata left.
		expect(flat(rowsOf('^{on: (emitter.press "t")} action.fileSave').view.slots.at(-1)!.remove!())).toBe('action.fileSave')
		// What it is given is still changed inside what is said of it.
		expect(flat(view.slots[0]!.replace(parse('"Done"')))).toBe('^{canvas-at: [1 2] on: (emitter.press "t")} (action.toast "Done")')
	})

	it('is reached by its path, as any row is, for it to be pointed at something', () => {
		const root = program('[save = (action.toast "Saved") k = (emitter.press "t")]')
		const slot = reach(root, env, 'binding:save/meta:on')?.chain.at(-1)
		expect(slot?.label).toBe('On')
		const next = withParent(reach(root, env, 'binding:save/meta:on')!.chain, slot!.replace(parse('k')))
		expect(flat(next)).toContain('save = ^{on: k} (action.toast "Saved")')
		expect(triggersOf(next, env).map(({ row, emitter }) => [row, emitter.description])).toEqual([['binding:save', 'press t']])
	})

	it('refers to an emitter it is pointed at, by its name, and to nothing that is no emitter', () => {
		const root = program('[k = ^{canvas-at: [0 0]} (emitter.press "t") save = (action.toast "Saved") plain = action.fileSave]')
		expect(flat(referenceAt(root, env, 'binding:save/meta:on', 'binding:k'))).toContain('save = ^{on: k} (action.toast "Saved")')
		expect(flat(referenceAt(root, env, 'binding:plain/meta:on', 'binding:k'))).toContain('plain = ^{on: k} action.fileSave')
	})

	it('is said by pressing, right beside its name: empty, or of a key or a button', () => {
		const empty = rowsOf('(action.toast "Saved")').view.slots.at(-1)!
		const editor = viewOf(empty.ast, empty.env, empty.expected).editor
		expect(editor).toMatchObject({ kind: 'bind', value: '' })
		if (editor?.kind !== 'bind') return
		// What is pressed is written as the emitter of it, in the metadata.
		expect(flat(empty.replace(editor.rewrite!('command+s')))).toBe('^{on: (emitter.press "command+s")} (action.toast "Saved")')
		const said = rowsOf('^{canvas-at: [1 2] on: (emitter.press "t")} action.fileSave').view.slots.at(-1)!
		const again = viewOf(said.ast, said.env, said.expected).editor
		expect(again).toMatchObject({ kind: 'bind', value: 't' })
		if (again?.kind !== 'bind') return
		expect(flat(said.replace(again.rewrite!('gamepad:a')))).toBe('^{canvas-at: [1 2] on: (emitter.press "gamepad:a")} action.fileSave')
		// Cleared, it is no longer said at all.
		expect(flat(said.replace(again.rewrite!('')))).toBe('^{canvas-at: [1 2]} action.fileSave')
	})

	it('is shown as what it is, where it is some other emitter', () => {
		for (const source of ['^{on: (emitter.interval 500)} action.fileSave', '^{on: (emitter.take (emitter.press "t") 1)} action.fileSave']) {
			const on = rowsOf(source).view.slots.at(-1)!
			expect(viewOf(on.ast, on.env, on.expected).editor, source).toBeNull()
		}
	})

	it('has its own rows once it is written: what is pressed, as a bind', () => {
		const { view } = rowsOf('^{on: (emitter.press "command+s")} action.fileSave')
		const on = view.slots.at(-1)!
		const inside = viewOf(on.ast, on.env, on.expected)
		const bind = inside.slots[0]!
		expect(viewOf(bind.ast, bind.env, bind.expected).editor?.kind).toBe('bind')
	})
})

describe('an emitter made of others', () => {
	/** How many times `source` has fired, listened to from now, and how to stop. */
	function listen(source: string) {
		const { env, heard, clock } = setUp()
		const { value, diagnostics } = evaluate(parse(source), env)
		expect(diagnostics).toEqual([])
		if (!isEmitter(value)) throw new Error(`${source} is no emitter`)
		let fired = 0
		const stop = value.subscribe(() => fired++)
		return { fired: () => fired, press: (bind: string) => heard.get(`press ${bind}`)?.(), heard, clock, stop, description: value.description }
	}

	it('never fires, or fires once after a while', () => {
		const never = listen('emitter.never')
		never.clock.pass(10000)
		expect(never.fired()).toBe(0)
		const timer = listen('(emitter.timer 500)')
		timer.clock.pass(499)
		expect(timer.fired()).toBe(0)
		timer.clock.pass(1)
		timer.clock.pass(5000)
		expect(timer.fired()).toBe(1)
	})

	it('fires when any of several does, and stops listening to all of them', () => {
		const any = listen('(emitter.merge (emitter.press "a") (emitter.press "b"))')
		any.press('a')
		any.press('b')
		any.press('a')
		expect(any.fired()).toBe(3)
		expect(any.description).toBe('press a or press b')
		any.stop()
		expect(any.heard.size).toBe(0)
	})

	it('takes the first few, and then listens no more', () => {
		const first = listen('(emitter.take (emitter.press "a") 2)')
		first.press('a')
		first.press('a')
		expect(first.heard.has('press a')).toBe(false)
		expect(first.fired()).toBe(2)
		expect(listen('(emitter.take (emitter.press "a") 0)').heard.size).toBe(0)
	})

	it('skips the first few', () => {
		const later = listen('(emitter.skip (emitter.press "a") 2)')
		for (let i = 0; i < 5; i++) later.press('a')
		expect(later.fired()).toBe(3)
	})

	it('fires no oftener than it is throttled to', () => {
		const slow = listen('(emitter.throttle (emitter.press "a") 100)')
		slow.press('a')
		slow.press('a')
		slow.clock.pass(99)
		slow.press('a')
		expect(slow.fired()).toBe(1)
		slow.clock.pass(1)
		slow.press('a')
		expect(slow.fired()).toBe(2)
	})

	it('fires once it has been quiet for a while, after it has fired', () => {
		const quiet = listen('(emitter.debounce (emitter.press "a") 100)')
		quiet.press('a')
		quiet.clock.pass(60)
		quiet.press('a')
		quiet.clock.pass(60)
		expect(quiet.fired()).toBe(0)
		quiet.clock.pass(40)
		expect(quiet.fired()).toBe(1)
		// Stopped while it waits, nothing more comes of it.
		quiet.press('a')
		quiet.stop()
		quiet.clock.pass(1000)
		expect(quiet.fired()).toBe(1)
	})

	it('fires a while after each time', () => {
		const late = listen('(emitter.delay (emitter.press "a") 100)')
		late.press('a')
		late.clock.pass(50)
		late.press('a')
		late.clock.pass(50)
		expect(late.fired()).toBe(1)
		late.clock.pass(50)
		expect(late.fired()).toBe(2)
	})

	it('goes one after another in a pipe, each keeping its own count for whoever listens', () => {
		const source = '(|> (emitter.press "a") #(emitter.skip % 1) #(emitter.take % 2))'
		const piped = listen(source)
		for (let i = 0; i < 5; i++) piped.press('a')
		expect(piped.fired()).toBe(2)
		expect(piped.description).toBe('press a, after the first 1, the first 2')
		// Another listening to the same begins its own count.
		const again = listen(source)
		for (let i = 0; i < 2; i++) again.press('a')
		expect(again.fired()).toBe(1)
	})

	it('is each an emitter, by its type, to what checks a program', () => {
		const { env } = setUp()
		for (const source of ['(emitter.timer 1)', '(emitter.merge (emitter.press "a"))', '(emitter.take (emitter.press "a") 1)', '(emitter.throttle emitter.never 10)']) {
			expect(infer(parse(source), env)?.typeName, source).toBe('Emitter')
			expect(check(parse(source), env), source).toEqual([])
		}
		expect(check(parse('(emitter.take 5 1)'), env).length).toBeGreaterThan(0)
	})
})

describe('an emitter added by itself', () => {
	const flat = (ast: unknown) => print(ast as never).replace(/\s+/g, ' ')

	it('is put on the canvas as a card, of each kind that is offered', () => {
		const { env } = setUp()
		for (const { name, code } of EMITTERS_TO_ADD) {
			const added = withEmitterAdded(program('[]'), env, parse(code), name, [10.4, 20.6])!
			expect(added.row, name).toBe(`binding:${name}1`)
			expect(flat(added.ast), name).toContain(`${name}1 = ^{canvas-at: [10 21]} ${code}`)
			expect(cardsOf(added.ast, env).map(({ row }) => row)).toEqual([added.row])
		}
	})

	it('is not added where it is no emitter', () => {
		const { env } = setUp()
		expect(withEmitterAdded(program('[]'), env, parse('5'), 'five', [0, 0])).toBeNull()
	})
})

describe('an emitter shown firing', () => {
	it('is listened to for each that is shown, and says which row fired', () => {
		const { env, heard, clock } = setUp()
		const root = program('[k = ^{canvas-at: [0 0]} (emitter.press "t") t = ^{canvas-at: [0 40]} (emitter.interval 500)]')
		const shown = cardsOf(root, env).flatMap(card => (isEmitter(card.value) ? [{ row: card.row, emitter: card.value, written: card.bind ?? card.value.description }] : []))
		const fired: string[] = []
		let watched = watching(new Map(), shown, row => fired.push(row))
		heard.get('press t')!()
		heard.get('interval 500')!()
		expect(fired).toEqual(['binding:k', 'binding:t'])
		// The same goes on being listened to; with none shown, nothing is.
		const again = watching(watched, shown, row => fired.push(row))
		expect(again.size).toBe(2)
		watched = watching(again, [], () => {})
		expect(heard.size).toBe(0)
		void clock
	})
})

describe('emitters among what is added', () => {
	it('are each a function of the type `emitter`, found by what they are called', () => {
		const { env } = setUp()
		const items = nodesIn(program('[]'), env)
		const named = (name: string) => items.find(item => item.name === name)
		for (const name of ['emitter.press', 'emitter.interval', 'emitter.timer', 'emitter.merge', 'emitter.take', 'emitter.throttle']) {
			expect(named(name)?.group, name).toBe('Emitter')
		}
		// What is there by itself is found by the word for what it is, too.
		expect(matching(items, 'emitter').slice(0, 3).map(({ name }) => name)).toEqual(expect.arrayContaining(['value:press']))
		expect(matching(items, 'hotkey').map(({ name }) => name)).toContain('value:press')
	})

	it('go on being called as they were, by the name of the type', () => {
		const { env } = setUp()
		expect(isEmitter(evaluate(parse('(emitter.press "t")'), env).value)).toBe(true)
		expect(isEmitter(evaluate(parse('emitter.never'), env).value)).toBe(true)
		expect(infer(parse('(emitter.take (emitter.press "t") 1)'), env)?.typeName).toBe('Emitter')
	})
})

