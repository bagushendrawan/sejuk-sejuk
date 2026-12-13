import { useState } from 'react'

export function DocumentPreview({ url, name, mimeType }: { url: string; name: string; mimeType?: string }) {
  const [imageFailed, setImageFailed] = useState(false)
  const video = mimeType?.startsWith('video/')
  const pdf = mimeType === 'application/pdf' || name.toLowerCase().endsWith('.pdf')
  return (
    <div className="document-preview">
      {video ? (
        <video src={url} controls preload="metadata" aria-label={name} />
      ) : pdf || imageFailed ? (
        <iframe src={url} title={`Preview: ${name}`} loading="lazy" />
      ) : (
        <img src={url} alt={name} loading="lazy" onError={() => setImageFailed(true)} />
      )}
      <a href={url} target="_blank" rel="noreferrer">Open {name} ↗</a>
    </div>
  )
}
