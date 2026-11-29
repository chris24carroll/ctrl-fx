import { isNodeId, type NodeId } from './nodeid'

/** An HTML attribute, as it will be passed to `setAttribute`. */
export type Attr = { readonly name: string; readonly value: string }

/**
 * A DOM *property*, assigned rather than set as an attribute. The two differ
 * for form controls: `value` as an attribute is only the initial value, so a
 * controlled input has to assign the property.
 */
export type Prop = { readonly name: string; readonly value: unknown }

/** An attribute in the positional form the builders take: `['class', 'row']`. */
export type AttrArg = readonly [name: string, value: string]

/**
 * What a builder accepts before its children: attributes, and optionally one
 * `NodeId` to give the element a stable identity.
 */
export type AttrOrNodeIdArgs = readonly (AttrArg | NodeId)[]

export function attr(name: string, value: string): AttrArg {
  return [name, value]
}

export function id(value: string): AttrArg {
  return ['id', value]
}

export function normalizeAttrArgs(args: AttrOrNodeIdArgs): readonly Attr[] {
  const attrs: Attr[] = []
  for (const arg of args) {
    if (!isNodeId(arg)) attrs.push({ name: arg[0], value: arg[1] })
  }
  return attrs
}

export function findNodeId(args: AttrOrNodeIdArgs): NodeId | undefined {
  for (const arg of args) {
    if (isNodeId(arg)) return arg
  }
  return undefined
}

export function getId(attrs: readonly Attr[]): string | undefined {
  return attrs.find(a => a.name === 'id')?.value
}
