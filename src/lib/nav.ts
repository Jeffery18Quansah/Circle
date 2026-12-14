import type { NavigateFunction } from 'react-router-dom'

/**
 * Goes back one screen when there is one in this app; otherwise to `fallback`.
 * React Router keeps the history position in `history.state.idx`.
 */
export function goBack(navigate: NavigateFunction, fallback = '/') {
  const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
  if (idx > 0) navigate(-1)
  else navigate(fallback, { replace: true })
}
