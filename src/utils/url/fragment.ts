import { parsePath, emptyPath, type Path } from './path'
import { parseAllQueryParams, type QueryParam } from './queryparam'

export interface Fragment {
  path: Path
  queryParams: readonly QueryParam[]
  format: string
}

export const emptyFragment: Fragment = {
  path: emptyPath,
  queryParams: [],
  format: '',
}

export function parseFragment(str: string): Fragment | undefined {
  const normalizedInput = (str.startsWith('#') ? str.substring(1) : str).trim()
  if (normalizedInput.length === 0) {
    return
  }

  const questionMark = normalizedInput.indexOf('?')
  if (questionMark <= -1) {
    return {
      path: parsePath(normalizedInput),
      queryParams: [],
      format: normalizedInput,
    }
  } else {
    return {
      path: parsePath(normalizedInput.substring(0, questionMark)),
      queryParams: parseAllQueryParams(normalizedInput.substring(questionMark)),
      format: normalizedInput,
    }
  }
}
