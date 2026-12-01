import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

// renders model text as markdown; raw HTML is not allowed and links open in a new tab
export function Markdown({ children }: { children: string }) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{ a: ({ node: _n, ...p }) => <a {...p} target="_blank" rel="noopener noreferrer" /> }}
      >
        {children}
      </ReactMarkdown>
    </div>
  )
}
