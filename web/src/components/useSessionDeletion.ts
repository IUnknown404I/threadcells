import { useEffect, useRef, useState } from 'react'
import { api, type Session, type SessionDeletionPreflight } from '../api'
import { useI18n } from '../i18n'
import { useStore } from '../store'

interface DeletionPlan {
  session: Session
  preflight: SessionDeletionPreflight
}

export function useSessionDeletion(onDeleted: (id: string) => void) {
  const { t } = useI18n()
  const { deleteSession, showSnackbar } = useStore()
  const [plan, setPlan] = useState<DeletionPlan | null>(null)
  const [checkingSession, setCheckingSession] = useState<string | null>(null)
  const [deletingSession, setDeletingSession] = useState(false)
  const request = useRef(0)
  const deleting = useRef(false)
  useEffect(() => () => { request.current++ }, [])

  const closeDeletion = () => {
    if (deleting.current) return
    request.current++
    setPlan(null)
    setCheckingSession(null)
  }

  const reportFailure = (error: unknown) => {
    setPlan(null)
    showSnackbar({ type: 'error', message: error instanceof Error && error.message || t('store.deleteFailed') })
  }

  const showPlan = (session: Session, preflight: SessionDeletionPreflight) => {
    if (preflight.already_deleted) {
      setPlan(null)
      onDeleted(session.id)
      showSnackbar({ type: 'success', message: t('sessionDeletion.alreadyDeleted') })
    } else {
      setPlan({ session, preflight })
    }
  }

  const openDeleteSession = async (session: Session) => {
    if (plan || deleting.current) return
    const current = ++request.current
    setCheckingSession(session.id)
    try {
      const preflight = await api.getSessionDeletionPreflight(session.id)
      if (current === request.current) showPlan(session, preflight)
    } catch (error) {
      if (current === request.current) reportFailure(error)
    } finally {
      if (current === request.current) setCheckingSession(null)
    }
  }

  const handleDeleteSession = async () => {
    if (!plan || deleting.current) return
    const { session, preflight } = plan
    if (!preflight.eligible && !preflight.can_resolve_and_delete && !preflight.can_preserve_protected_workspace) return
    const current = ++request.current
    deleting.current = true
    setDeletingSession(true)
    try {
      const args = [
        session.id, preflight.requires_dirty_confirmation, preflight.requires_cancellation_confirmation,
        preflight.plan_token, preflight.requires_historical_indeterminate_confirmation,
      ] as const
      const deleted = preflight.requires_protected_workspace_confirmation
        ? await deleteSession(...args, true)
        : await deleteSession(...args)
      if (current !== request.current) return
      if (deleted) {
        setPlan(null)
        onDeleted(session.id)
      } else {
        // A rejected plan must never be submitted a second time.
        const refreshed = await api.getSessionDeletionPreflight(session.id)
        if (current === request.current) showPlan(session, refreshed)
      }
    } catch (error) {
      if (current === request.current) reportFailure(error)
    } finally {
      deleting.current = false
      setDeletingSession(false)
    }
  }

  return {
    pendingDeleteSession: plan?.session, deletePreflight: plan?.preflight ?? null,
    checkingSession, deletingSession, handleDeleteSession, openDeleteSession, closeDeletion,
  }
}
