import { describe, expect, it } from 'vitest'
import { makeDom, type Div } from '../dom/index'
import { testApplication, type DomElement, type DomNode } from '../testing'
import { makeSvgDom, SVG_NAMESPACE } from './svg'

/**
 * Every SVG element has to reach the DOM through createElementNS: createElement
 * would produce an HTMLUnknownElement the browser never renders as SVG, and it
 * lowercases the tag, which breaks `linearGradient` and friends
 * (github.com/chris24carroll/ctrl-fx/issues/1).
 *
 * This package gets that from ctrl-fx's `namespace` element option -- it has no
 * privileged access to the renderer, so these tests double as proof that the
 * public extension surface is enough to build a real element library on.
 */

const SVG = SVG_NAMESPACE

const { div, p, button } = makeDom<null, never>()

const {
  svg,
  circle,
  rect,
  path,
  line,
  ellipse,
  polyline,
  polygon,
  use,
  image,
  g,
  defs,
  symbol,
  marker,
  clipPath,
  mask,
  pattern,
  linearGradient,
  radialGradient,
  stop,
  text,
  tspan,
  textPath,
  title,
  desc,
  svgElement,
} = makeSvgDom<null, never>()

function flatten(node: DomNode, out: DomElement[] = []): DomElement[] {
  if (typeof node === 'string') return out
  out.push(node)
  node.childNodes.forEach(child => flatten(child, out))
  return out
}

function render(view: () => Div<null, never>): DomElement[] {
  return flatten(testApplication(view, null).run().dom.body)
}

describe('svg builders', () => {
  it('creates the svg root and its children in the SVG namespace', () => {
    const elements = render(() =>
      div(
        p('Rendered via the typed SVG builders:'),
        svg(['width', '200'], ['height', '200'])(
          circle(['cx', '60'], ['cy', '60'], ['r', '40'], ['fill', 'red']),
          rect(
            ['x', '100'],
            ['y', '20'],
            ['width', '80'],
            ['height', '80'],
            ['fill', 'blue'],
          ),
        ),
      ),
    )

    expect(elements.map(e => e.tag)).toEqual([
      'body',
      'div',
      'div',
      'p',
      'svg',
      'circle',
      'rect',
    ])
    expect(
      elements
        .filter(e => e.namespaceURI !== null)
        .map(e => [e.tag, e.namespaceURI]),
    ).toEqual([
      ['svg', SVG],
      ['circle', SVG],
      ['rect', SVG],
    ])
  })

  it('leaves HTML elements in the HTML namespace', () => {
    const elements = render(() => div(p('plain html')))
    expect(elements.every(e => e.namespaceURI === null)).toBe(true)
  })

  it('keeps attributes on namespaced elements', () => {
    const [shape] = render(() =>
      div(svg(['viewBox', '0 0 10 10'])(circle(['cx', '5'], ['r', '4']))),
    ).filter(e => e.tag === 'circle')

    expect(shape?.attrs).toEqual([
      { name: 'cx', value: '5' },
      { name: 'r', value: '4' },
    ])
  })

  it('namespaces every SVG builder, not just the ones with a shared HTML name', () => {
    // `image` and `use` are the interesting pair: `image` has an HTML sibling
    // spelling and `use` has none, and neither may fall back to createElement.
    const elements = render(() =>
      div(
        svg(
          circle(),
          ellipse(),
          image(),
          line(),
          polyline(),
          polygon(),
          path(),
          rect(),
          use(),
        ),
      ),
    )

    const svgTags = elements.filter(e => e.namespaceURI === SVG).map(e => e.tag)
    expect(svgTags).toEqual([
      'svg',
      'circle',
      'ellipse',
      'image',
      'line',
      'polyline',
      'polygon',
      'path',
      'rect',
      'use',
    ])
  })
})

describe('svg containers, text and gradients', () => {
  it('namespaces grouping and definition elements', () => {
    const elements = render(() =>
      div(
        svg(
          defs(
            symbol(['id', 'dot'])(circle(['r', '2'])),
            marker(['id', 'arrow'])(path(['d', 'M0,0 L6,3 L0,6 z'])),
            clipPath(['id', 'clip'])(rect(['width', '10'])),
            mask(['id', 'fade'])(rect(['width', '10'])),
            pattern(['id', 'hatch'])(line(['x2', '4'])),
          ),
          g(['transform', 'translate(5 5)'])(circle(['r', '3'])),
        ),
      ),
    )

    expect(
      elements.filter(e => e.namespaceURI === SVG).map(e => e.tag),
    ).toEqual([
      'svg',
      'defs',
      'symbol',
      'circle',
      'marker',
      'path',
      'clipPath',
      'rect',
      'mask',
      'rect',
      'pattern',
      'line',
      'g',
      'circle',
    ])
  })

  it('keeps camelCase tag names intact', () => {
    // createElement lowercases in HTML; createElementNS does not, and
    // linearGradient/clipPath/textPath only resolve under their exact spelling.
    const tags = render(() =>
      div(
        svg(
          defs(
            linearGradient(['id', 'fade'])(
              stop(['offset', '0'], ['stop-color', 'red']),
              stop(['offset', '1'], ['stop-color', 'blue']),
            ),
            radialGradient(['id', 'glow'])(stop(['offset', '0'])),
          ),
        ),
      ),
    )
      .filter(e => e.namespaceURI === SVG)
      .map(e => e.tag)

    expect(tags).toEqual([
      'svg',
      'defs',
      'linearGradient',
      'stop',
      'stop',
      'radialGradient',
      'stop',
    ])
  })

  it('renders text runs and their content', () => {
    const elements = render(() =>
      div(
        svg(
          text(['x', '10'], ['y', '20'])(
            'Total: ',
            tspan(['font-weight', 'bold'])('42'),
            textPath(['href', '#curve'])(' along a path'),
          ),
        ),
      ),
    )

    const label = elements.find(e => e.tag === 'text')
    expect(label?.namespaceURI).toBe(SVG)
    expect(label?.childNodes).toEqual([
      'Total: ',
      {
        tag: 'tspan',
        namespaceURI: SVG,
        attrs: [{ name: 'font-weight', value: 'bold' }],
        childNodes: ['42'],
      },
      {
        tag: 'textPath',
        namespaceURI: SVG,
        attrs: [{ name: 'href', value: '#curve' }],
        childNodes: [' along a path'],
      },
    ])
  })

  it('renders the accessible name and description', () => {
    const elements = render(() =>
      div(svg(title('Sales by quarter'), desc('Q1 through Q4'), rect())),
    )

    expect(
      elements
        .filter(e => e.tag === 'title' || e.tag === 'desc')
        .map(e => [e.tag, e.namespaceURI, e.childNodes]),
    ).toEqual([
      ['title', SVG, ['Sales by quarter']],
      ['desc', SVG, ['Q1 through Q4']],
    ])
  })

  it('treats stop as void, so it takes attributes and no children', () => {
    // foldNode decides void-ness from a tag list; a missing entry sends the
    // element down the non-void branch, which reads .children and throws.
    const gradientStop = render(() =>
      div(svg(defs(linearGradient(stop(['offset', '0.5']))))),
    ).find(e => e.tag === 'stop')

    expect(gradientStop?.childNodes).toEqual([])
    expect(gradientStop?.attrs).toEqual([{ name: 'offset', value: '0.5' }])
  })
})

describe('svgElement', () => {
  it('namespaces a tag that has no typed builder', () => {
    const blur = render(() =>
      div(
        svg(
          svgElement('filter')(['id', 'soften'])(
            svgElement('feGaussianBlur')(['stdDeviation', '2'])(),
          ),
        ),
      ),
    ).find(e => e.tag === 'feGaussianBlur')

    expect(blur?.namespaceURI).toBe(SVG)
    expect(blur?.attrs).toEqual([{ name: 'stdDeviation', value: '2' }])
  })

  it('sends the HTML children of a foreignObject back to the HTML namespace', () => {
    const elements = render(() =>
      div(svg(svgElement('foreignObject')(['width', '100'])(p('html here')))),
    )

    expect(elements.find(e => e.tag === 'foreignObject')?.namespaceURI).toBe(
      SVG,
    )
    expect(
      elements.filter(e => e.tag === 'p').map(e => e.namespaceURI),
    ).toEqual([null])
  })
})

describe('svg in HTML content models', () => {
  it('nests inside an inline element, which is where icons go', () => {
    // `svg` is phrasing content, so a button takes one. If PhrasingContent
    // stops naming it this fails to compile rather than at runtime.
    const elements = render(() => div(button(svg(circle(['r', '4'])), 'Save')))

    expect(elements.map(e => e.tag)).toEqual([
      'body',
      'div',
      'div',
      'button',
      'svg',
      'circle',
    ])
    expect(
      elements.filter(e => e.namespaceURI === SVG).map(e => e.tag),
    ).toEqual(['svg', 'circle'])
  })
})
