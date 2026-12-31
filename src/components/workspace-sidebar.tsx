import { useEffect, useState } from 'react'
import { Link, useLocation } from '@tanstack/react-router'
import { requireSupabase } from '../lib/supabase-client'

type Props = {
  mode: 'member' | 'admin'
  active?: string
  onSelect?: (id: string) => void
  isOwner?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
}
const memberItems = [
  ['dashboard','Dashboard','/dashboard'],
  ['projects','Projects','/residences'],
  ['orders','Orders','/orders'],
  ['account','Account','/account'],
  ['support','Support','/support'],
] as const
const adminItems = [
  ['overview','Dashboard'],
  ['repeatTasks','Repeat Customer Tasks'],
  ['announcements','Announcements'],
  ['properties','Projects'],
  ['badges','Badge Management'],
  ['enquiries','Enquiries'],
  ['users','Users'],
  ['creditScore','Credit Score'],
  ['activity','Activity'],
  ['promotions','Promotions'],
  ['fortune','Fortune Box'],
  ['finance','Cashout'],
  ['deductions','Wallet Deduction'],
  ['transactions','History'],
  ['settings','Website Content & Settings'],
  ['team','Team & Access'],
  ['support','Support'],
] as const

export function WorkspaceSidebar({ mode, active, onSelect, isOwner = false, open: controlledOpen, onOpenChange }: Props) {
  const [internalOpen, setInternalOpen] = useState(false)
  const open = controlledOpen ?? internalOpen
  const setOpen = (value: boolean) => { if (controlledOpen === undefined) setInternalOpen(value); onOpenChange?.(value) }
  const [authReady, setAuthReady] = useState(mode === 'admin')
  const [authenticated, setAuthenticated] = useState(mode === 'admin')
  const location = useLocation()
  const isAdmin = mode === 'admin'
  const [activeAnnouncements, setActiveAnnouncements] = useState<{ id: string; heading: string; message: string; ends_at: string | null }[]>([])
  const signOut = async () => {
    const { error } = await requireSupabase().auth.signOut()
    if (!error) window.location.assign('/login')
  }

  useEffect(() => {
    if (isAdmin) return
    const client = requireSupabase()
    let mounted = true
    void client.auth.getUser().then(({ data }) => {
      if (mounted) {
        setAuthenticated(Boolean(data.user))
        setAuthReady(true)
      }
    }).catch(() => {
      if (mounted) {
        setAuthenticated(false)
        setAuthReady(true)
      }
    })
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      if (mounted) {
        setAuthenticated(Boolean(session?.user))
        setAuthReady(true)
        if (!session?.user) setOpen(false)
      }
    })
    return () => {
      mounted = false
      listener.subscription.unsubscribe()
    }
  }, [isAdmin])

  useEffect(() => {
    if (isAdmin) return
    const client = requireSupabase()
    let mounted = true
    let heartbeatTimer: number | undefined
    const heartbeat = async (userId: string) => {
      const { error } = await client.from('member_presence').upsert(
        { user_id: userId, last_seen_at: new Date().toISOString() },
        { onConflict: 'user_id' },
      )
      if (error && mounted) console.warn('Customer presence update failed:', error.message)
    }
    const start = async () => {
      const { data } = await client.auth.getUser()
      if (!mounted || !data.user) return
      await heartbeat(data.user.id)
      if (mounted) heartbeatTimer = window.setInterval(() => void heartbeat(data.user!.id), 30000)
    }
    void start()
    return () => {
      mounted = false
      if (heartbeatTimer !== undefined) window.clearInterval(heartbeatTimer)
    }
  }, [isAdmin])

  useEffect(() => {
    if (isAdmin || !authenticated) { setActiveAnnouncements([]); return }
    const client = requireSupabase()
    let mounted = true
    let timer: number | undefined
    const load = async () => {
      const { data, error } = await client.rpc('member_active_announcements')
      if (!mounted) return
      if (!error) setActiveAnnouncements((data ?? []) as { id: string; heading: string; message: string; ends_at: string | null }[])
    }
    void load()
    timer = window.setInterval(() => void load(), 5000)
    const { data: listener } = client.auth.onAuthStateChange(() => void load())
    return () => { mounted = false; if (timer !== undefined) window.clearInterval(timer); listener.subscription.unsubscribe() }
  }, [isAdmin, authenticated])

  if (!isAdmin && (!authReady || !authenticated)) return null

  const items = isAdmin ? adminItems : memberItems
  return <>
    {controlledOpen === undefined ? <button type="button" aria-label="Open workspace navigation" aria-expanded={open} onClick={() => setOpen(!open)}
      className="fixed left-4 top-4 z-[70] flex h-11 w-11 items-center justify-center rounded-lg border border-[#d8b56d]/70 bg-[#123c2d] text-xl leading-none text-[#d8b56d] shadow-lg transition-colors hover:border-[#e7c77f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d8b56d]/70">☰</button> : null}
    {open ? <button aria-label="Close navigation overlay" onClick={() => setOpen(false)} className="fixed inset-0 z-[60] bg-black/55 lg:hidden" /> : null}
    <aside id={!isAdmin ? 'customer-sidebar' : undefined} className={['fixed inset-y-0 left-0 z-[65] flex w-64 flex-col border-r border-[#d8b56d]/65 bg-gradient-to-b from-[#06452f] via-[#075136] to-[#063b2b] text-white shadow-2xl transition-transform duration-200', open ? 'translate-x-0' : '-translate-x-full'].join(' ')}>
      <div className="flex min-h-24 items-center justify-between border-b border-[#d8b56d]/55 px-4 py-3">
        <Link to={isAdmin ? "/admin" : "/dashboard"} aria-label="Msheireb Properties home" className="flex min-w-0 flex-1 flex-col items-center justify-center gap-1.5">
          <img src="/msheireb-logo-hd(1).png" alt="Msheireb Properties" className="block h-auto max-h-14 w-full max-w-[210px] object-contain object-center" width="1696" height="444" decoding="async" />
          {isAdmin ? <span className="text-center text-[8px] font-semibold tracking-[0.18em] text-[#d8b56d]">ADMINISTRATION</span> : null}
        </Link>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close navigation" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#d8b56d]/70 bg-white/5 text-xl leading-none text-[#f0d28a] transition-colors hover:border-[#f0d28a] hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d8b56d]/70">×</button>
      </div>
      <nav aria-label={isAdmin ? 'Admin navigation' : 'Customer navigation'} className="flex-1 space-y-1 overflow-y-auto px-3 py-5">
        {items.map((item) => {
          const id = item[0]
          const label = item[1]
          const href = isAdmin ? undefined : (item as readonly [string, string, string])[2]
          const selected = isAdmin ? active === id : location.pathname === href?.split('#')[0] && (href?.includes('#') ? location.hash === '#' + href.split('#')[1] : true)
          const cls = ['flex w-full items-center gap-3 rounded-sm px-4 py-3 text-left text-sm transition-colors', isAdmin ? (selected ? 'border-l-2 border-[#d8b56d] bg-white/10 text-[#e7c77f]' : 'border-l-2 border-transparent text-white/75 hover:bg-white/5 hover:text-white') : (selected ? 'border-l-2 border-[#d8b56d] bg-white/10 font-semibold text-[#e7c77f]' : 'border-l-2 border-transparent text-white/70 hover:bg-white/5 hover:text-white')].join(' ')
          return isAdmin ? <button key={id} type="button" className={cls} onClick={() => { onSelect?.(id); setOpen(false) }}><span className="w-5 text-center text-[#d8b56d]">◇</span>{label}</button>
            : <Link key={id} to={href as any} onClick={() => setOpen(false)} className={cls}><span className="w-5 text-center text-[#d8b56d]">◇</span>{label}</Link>
        })}
      </nav>
      <div className="border-t border-[#d8b56d]/45 px-5 py-4">{isAdmin ? <p className="text-[10px] tracking-widest text-white/45">MUSCAT · SULTANATE OF OMAN</p> : <button type="button" onClick={() => void signOut()} className="flex w-full items-center gap-3 py-2 text-left text-sm text-white/65 transition hover:text-[#e7c77f]"><span aria-hidden="true">↪</span>Log out</button>}</div>
    </aside>
    {!isAdmin && activeAnnouncements.length > 0 ? <div className="fixed inset-0 z-[200] flex items-center justify-center overflow-y-auto bg-[#123c2d]/85 p-4 backdrop-blur-md" role="presentation"><section role="dialog" aria-modal="true" aria-labelledby="member-announcement-title" className="my-auto w-full max-w-xl rounded-3xl border-2 border-[#d8b56d] bg-white p-7 text-center text-[#20251f] shadow-2xl sm:p-9"><div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-[#f5edcf] text-3xl text-[#92743a]" aria-hidden="true">◖))</div><p className="eyebrow mt-5 text-xs tracking-[0.25em] text-[#9a793b]">ANNOUNCEMENT</p><h2 id="member-announcement-title" className="display mt-3 text-3xl">{activeAnnouncements[0].heading}</h2><p className="mt-5 whitespace-pre-wrap text-base leading-8 text-[#666]">{activeAnnouncements[0].message}</p><p className="mt-6 border-t border-[#e7e1d2] pt-4 text-xs leading-5 text-[#777]">Dashboard access is temporarily restricted while this announcement is active. Access will return automatically when the scheduled end time is reached.</p>{activeAnnouncements[0].ends_at ? <p className="mt-2 text-xs font-semibold text-[#92743a]">Access resumes: {new Date(activeAnnouncements[0].ends_at).toLocaleString()}</p> : <p className="mt-2 text-xs font-semibold text-[#92743a]">Access resumes when the administrator ends this announcement.</p>}</section></div> : null}
  </>
}
