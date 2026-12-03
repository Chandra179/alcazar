import katex from "katex"
import { memo } from "react"

import "katex/dist/katex.min.css"

function formulaLatex(expression: string): string {
  return expression.replace(/\b[a-z][a-z0-9_]*\b/g, (name) => {
    if (["sum", "over", "same"].includes(name)) return `\\text{${name}}`
    return `\\text{${name.replaceAll("_", " ")}}`
  }).replaceAll("*", "\\times ")
}

export default memo(function Formula({ expression, latex }: { expression: string; latex?: string }) {
  const html = katex.renderToString(latex || formulaLatex(expression), {
    displayMode: true,
    trust: false,
    throwOnError: false,
  })

  return (
    <div
      className="audit-formula min-w-0 overflow-x-auto rounded-md bg-muted px-2 py-3 sm:px-4 sm:py-5"
      role="img"
      aria-label={expression}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
})
