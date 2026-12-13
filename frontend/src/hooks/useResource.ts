import { useEffect, useState } from 'react'
import { message } from '../components/common'
import { request } from '../services/api'

export function useResource<T>(path: string | null, token: string) {
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState<{
    path: string
    token: string
    revision: number
    data?: T
    error: string
  }>()
  useEffect(() => {
    if (!path) return
    let current = true
    request<T>(path, token)
      .then((data) => {
        if (current) setResult({ path, token, revision, data, error: '' })
      })
      .catch((error) => {
        if (current) setResult({ path, token, revision, error: message(error) })
      })
    return () => {
      current = false
    }
  }, [path, token, revision])
  const match =
    result && result.path === path && result.token === token
      ? result
      : undefined
  return {
    data: match?.data,
    error: match?.revision === revision ? match.error : '',
    loading: Boolean(path && match?.revision !== revision),
    reload: () => setRevision((value) => value + 1),
  }
}
