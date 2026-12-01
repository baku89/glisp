import { describe, expect, it } from 'vitest'

import { htmlOfText, textOfHtml } from './richText'

const STYLE = { size: 50, font: 'Noto Sans JP', letterSpacing: 0 }

describe('text as rich text', () => {
	it('says how it is set, and what is added before a character of the one before it', () => {
		// 20 thousandths of 50 is 1.
		expect(htmlOfText('abc', [[2, 20]], STYLE)).toBe(
			`<span style="font-family:'Noto Sans JP';font-size:50px;letter-spacing:0px;white-space:pre-wrap">a<span style="letter-spacing:1px">b</span>c</span>`
		)
	})

	it('says what cannot be in HTML another way, and its lines', () => {
		expect(htmlOfText('a<b\n&', [], STYLE)).toContain('>a&lt;b<br>&amp;</span>')
	})

	it('comes back as the characters and the kerning it was', () => {
		for (const [text, kerning, style] of [
			['abc', [[2, 20]], STYLE],
			['あい\nうえ', [[1, -35], [4, 7]], { ...STYLE, size: 48 }],
			// What is after every character is not kerning, and what is between two is over it.
			['a<&>b c', [[1, 10], [6, -120]], { ...STYLE, size: 13, letterSpacing: 2.5 }],
		] as const) {
			expect(textOfHtml(htmlOfText(text, kerning, style))).toEqual({ text, kerning })
		}
	})

	it('is read as a browser hands it over, with what is around it', () => {
		const html = `<html>\n<head><meta charset="utf-8"><style>p { color: red }</style></head>\n<body>\n<!--StartFragment-->${htmlOfText('abc', [[1, 20]], STYLE)}<!--EndFragment-->\n</body>\n</html>`
		expect(textOfHtml(html)).toEqual({ text: 'abc', kerning: [[1, 20]] })
	})

	it('has no kerning where every character is spaced the same, or where nothing is said of it', () => {
		expect(textOfHtml('<p style="font-size: 20px; letter-spacing: 2px">ab<b>c</b></p>')).toEqual({ text: 'abc', kerning: [] })
		expect(textOfHtml('<b>a&nbsp;b</b>')).toEqual({ text: 'a b', kerning: [] })
	})

	it('reads spacing said in ems', () => {
		expect(textOfHtml('<span>a<span style="letter-spacing: -0.05em">b</span>c</span>')).toEqual({ text: 'abc', kerning: [[2, -50]] })
	})
})
