// Entry for the member page (view.html). Kept apart from the organizer app so members
// don't download its offline database, purchases or phone plugins.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import MemberView from './MemberView'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MemberView />
  </StrictMode>,
)
