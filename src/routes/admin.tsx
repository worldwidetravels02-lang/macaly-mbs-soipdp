import { WorkspaceSidebar } from '../components/workspace-sidebar'
import { AuthPanel } from '../components/auth-panel'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import type { User } from '@supabase/supabase-js'
import { ArrowRight, SiteFooter, SiteHeader } from '../components/site-chrome'
import { requireSupabase } from '../lib/supabase-client'
import { errorMessage } from '../lib/errors'
import { canonicalUrl } from '../lib/canonical-url'
import siteMetadata from '../metadata.json'

// Admin data spans several Supabase tables whose generated client schema is not yet unified.
// Keep these dynamically selected admin rows flexible until database.types.ts is generated.
type Row = any
type Section = 'overview' | 'announcements' | 'repeatTasks' | 'properties' | 'badges' | 'enquiries' | 'users' | 'creditScore' | 'activity' | 'promotions' | 'finance' | 'investments' | 'commissions' | 'verifications' | 'tasks' | 'payments' | 'content' | 'team' | 'support' | 'settings' | 'transactions' | 'fortune' | 'deductions'
const SECTIONS: { id: Section; label: string }[] = [
  { id: 'overview', label: 'Dashboard' },
  { id: 'repeatTasks', label: 'Repeat Customer Tasks' },
  { id: 'announcements', label: 'Announcements' },
  { id: 'properties', label: 'Projects' },
  { id: 'badges', label: 'Badge Management' },
  { id: 'enquiries', label: 'Enquiries' },
  { id: 'users', label: 'Users' },
  { id: 'creditScore', label: 'Credit Score' },
  { id: 'promotions', label: 'Promotions' },
  { id: 'fortune', label: 'Fortune Box' },
  { id: 'finance', label: 'Cashout' },
  { id: 'transactions', label: 'History' },
  { id: 'settings', label: 'Website Content & Settings' },
  { id: 'team', label: 'Team & Access' },
  { id: 'support', label: 'Support' },
]
const meta = siteMetadata['/admin']
const money = (value: unknown, currency = 'OMR') => {
  if (currency !== 'OMR') return 'Legacy non-OMR record (not converted)'
  const amount = Number(value)
  return new Intl.NumberFormat('en', { style: 'currency', currency: 'OMR', maximumFractionDigits: 2 }).format(Number.isFinite(amount) ? amount : 0)
}
const date = (value: unknown) => {
  if (!value) return '—'
  const timestamp = Date.parse(String(value))
  return Number.isFinite(timestamp) ? new Date(timestamp).toLocaleString() : 'Date unavailable'
}
const text = (value: unknown) => String(value ?? '')
const customerNumber = (value: unknown) => text(value).replace(/\D/g, '').slice(-4).padStart(4, '0')
const normalizeAdminStatus = (value: unknown) => text(value).trim().toLowerCase().replace(/[\s-]+/g, '_')
const inputClass = 'w-full border border-input bg-background px-3 py-3 text-sm outline-none focus:border-brass'
const buttonClass = 'eyebrow inline-flex items-center justify-center gap-2 bg-primary px-5 py-3 text-[0.56rem] text-primary-foreground disabled:opacity-50'
const softButton = 'eyebrow border border-border px-4 py-2.5 text-[0.52rem] transition-colors hover:border-brass disabled:opacity-50'

export const Route = createFileRoute('/admin')({
  head: () => {
    const canonical = canonicalUrl('/admin')
    return {
      meta: [{ title: meta.title }, { name: 'description', content: meta.description }, { name: 'robots', content: 'noindex' }],
      links: canonical ? [{ rel: 'canonical', href: canonical }] : [],
    }
  },
  component: AdminPage,
})

function AdminPage() {
  const [user, setUser] = useState<User | null>(null)
  const [authorized, setAuthorized] = useState(false)
  const [adminRole, setAdminRole] = useState<'owner' | 'admin' | ''>('')
  const [ownerPinSet, setOwnerPinSet] = useState(false)
  const [ownerVerified, setOwnerVerified] = useState(false)
  const [ownerPin, setOwnerPin] = useState('')
  const [newOwnerPin, setNewOwnerPin] = useState('')
  const [confirmOwnerPin, setConfirmOwnerPin] = useState('')
  const [currentOwnerPin, setCurrentOwnerPin] = useState('')
  const [checking, setChecking] = useState(true)
  const [section, setSection] = useState<Section>('overview')
  const [rows, setRows] = useState<Record<string, Row[]>>({})
  const customerNumber = (value: unknown) => {
    const profile = (rows.users ?? []).find((item) => text(item.id) === text(value))
    return profile?.member_code ? String(profile.member_code).padStart(4, '0') : '—'
  }
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [propertyDraft, setPropertyDraft] = useState({ name: '', slug: '', location: 'Muscat, Oman', description: '', price_label: 'Price on request', price_amount: '', order_percentages: [10, 25, 50, 75, 100] as number[], cover_image_url: '', project_level: 'Junior Trial', set_number: '1', sort_order: '0', status: 'draft' })
  const [orderPercentagesInput, setOrderPercentagesInput] = useState('10, 25, 50, 75, 100')
  const [levelCommissionDrafts, setLevelCommissionDrafts] = useState<Record<string, string>>({})
  const [editingPropertyId, setEditingPropertyId] = useState('')
  const [propertySaveFeedback, setPropertySaveFeedback] = useState('')
  const [propertySearch, setPropertySearch] = useState('')
  const [propertyStatusFilter, setPropertyStatusFilter] = useState('all')
  const [propertyCatalogueLevel, setPropertyCatalogueLevel] = useState('Junior Trial')
  const [propertyCatalogueSet, setPropertyCatalogueSet] = useState(1)
  const [promotionDraft, setPromotionDraft] = useState({ title: '', description: '', image_url: '', property_slug: '', active: false })
  const [editingPromotionId, setEditingPromotionId] = useState('')
  const [promotionSearch, setPromotionSearch] = useState('')
  const [promotionStatusFilter, setPromotionStatusFilter] = useState('all')
  const [customerSearch, setCustomerSearch] = useState('')
  const [usersView, setUsersView] = useState<'search' | 'requests'>('search')
  const [historyCustomerSearch, setHistoryCustomerSearch] = useState('')
  const [historyCustomerId, setHistoryCustomerId] = useState('')
  const [historyRecords, setHistoryRecords] = useState<Row[]>([])
  const [historyCustomerProfile, setHistoryCustomerProfile] = useState<Row | null>(null)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [activityCustomerSearch, setActivityCustomerSearch] = useState('')
  const [activityCustomer, setActivityCustomer] = useState<Row | null>(null)
  const [activityData, setActivityData] = useState<Record<string, Row[]>>({})
  const [activityLoading, setActivityLoading] = useState(false)
  const [activityError, setActivityError] = useState('')
  const [creditAdjustment, setCreditAdjustment] = useState('')
  const [creditReason, setCreditReason] = useState('')
  const [creditSaving, setCreditSaving] = useState(false)
  const [creditError, setCreditError] = useState('')
  const [creditCustomerSearch, setCreditCustomerSearch] = useState('')
  const [creditCustomer, setCreditCustomer] = useState<Row | null>(null)
  const [creditScoreData, setCreditScoreData] = useState<Row[]>([])
  const [creditHistoryData, setCreditHistoryData] = useState<Row[]>([])
  const [creditCustomerLoading, setCreditCustomerLoading] = useState(false)
  const [creditCustomerError, setCreditCustomerError] = useState('')
  const [enquirySearch, setEnquirySearch] = useState('')
  const [enquiryStatus, setEnquiryStatus] = useState('all')
  const [enquiryFromDate, setEnquiryFromDate] = useState('')
  const [enquiryToDate, setEnquiryToDate] = useState('')
  const [selectedEnquiryId, setSelectedEnquiryId] = useState('')
  const [profileCustomerId, setProfileCustomerId] = useState('')
  const [levelAccessCustomerId, setLevelAccessCustomerId] = useState('')
  const [repeatTaskCustomerSearch, setRepeatTaskCustomerSearch] = useState('')
  const [repeatTaskLevel, setRepeatTaskLevel] = useState('Senior')
  const [announcementDraft, setAnnouncementDraft] = useState({ heading: '', message: '', customerSearch: '', user_id: '', starts_at: '', ends_at: '' })
  const [announcementSaving, setAnnouncementSaving] = useState(false)
  const [levelAccessSearch, setLevelAccessSearch] = useState('')
  const [badgeProgressDrafts, setBadgeProgressDrafts] = useState<Record<string, string>>({})
  const [profileAddress, setProfileAddress] = useState('')
  const [profileInterest, setProfileInterest] = useState('')
  const [profileLevel, setProfileLevel] = useState('0')
  const [notificationDraft, setNotificationDraft] = useState({ user_id: '', title: '', body: '' })
  const [profitDraft, setProfitDraft] = useState({ user_id: '', amount: '', currency: 'OMR', period_start: '', period_end: '', description: 'Monthly profit credited to customer wallet' })
  const [commissionDraft, setCommissionDraft] = useState({ user_id: '', plan_id: '', base_amount: '', currency: 'OMR', commission_type: 'referral', source_user_id: '', reference: '', description: '' })
  const [manualWalletDraft, setManualWalletDraft] = useState({ user_id: '', amount: '', currency: 'OMR', description: 'Balance added by administrator' })
  const [trialBonusDraft, setTrialBonusDraft] = useState({ user_id: '', amount: '', description: 'Trial bonus added by administrator' })
  const [trialBonusCustomerSearch, setTrialBonusCustomerSearch] = useState('')
  const [walletHoldDraft, setWalletHoldDraft] = useState({ user_id: '', amount: '', currency: 'OMR', reason: 'Amount held by administrator' })
  const [walletHoldReleaseDrafts, setWalletHoldReleaseDrafts] = useState<Record<string, string>>({})
  const [manualWalletSearch, setManualWalletSearch] = useState('')
  const [walletDeductionDraft, setWalletDeductionDraft] = useState({ user_id: '', amount: '', reason: '' })
  const [walletDeductionSearch, setWalletDeductionSearch] = useState('')
  const [walletSearch, setWalletSearch] = useState('')
  const [cashoutWalletCustomerId, setCashoutWalletCustomerId] = useState('')
  const [cashoutProfitCustomerId, setCashoutProfitCustomerId] = useState('')
  const [cashoutAuditCustomerId, setCashoutAuditCustomerId] = useState('')
  const [cashoutInvestmentCustomerId, setCashoutInvestmentCustomerId] = useState('')
  const [cashoutHistorySearch, setCashoutHistorySearch] = useState('')
  const [walletHistoryExpanded, setWalletHistoryExpanded] = useState(false)
  const [profitHistoryExpanded, setProfitHistoryExpanded] = useState(false)
  const [auditHistoryExpanded, setAuditHistoryExpanded] = useState(false)
  
  const [walletDirectionFilter, setWalletDirectionFilter] = useState('all')
  const [walletFromDate, setWalletFromDate] = useState('')
  const [walletToDate, setWalletToDate] = useState('')
  const [financeSearch, setFinanceSearch] = useState('')
  const [financeStatus, setFinanceStatus] = useState('all')
  const [financeFromDate, setFinanceFromDate] = useState('')
  const [financeToDate, setFinanceToDate] = useState('')
  const [investmentSearch, setInvestmentSearch] = useState('')
  const [investmentStatus, setInvestmentStatus] = useState('all')
  const [investmentFromDate, setInvestmentFromDate] = useState('')
  const [investmentToDate, setInvestmentToDate] = useState('')
  const [commissionSearch, setCommissionSearch] = useState('')
  const [commissionStatus, setCommissionStatus] = useState('all')
  const [commissionFromDate, setCommissionFromDate] = useState('')
  const [commissionToDate, setCommissionToDate] = useState('')
  const [verificationSearch, setVerificationSearch] = useState('')
  const [verificationStatus, setVerificationStatus] = useState('all')
  const [verificationFromDate, setVerificationFromDate] = useState('')
  const [verificationToDate, setVerificationToDate] = useState('')
  const [notificationSearch, setNotificationSearch] = useState('')
  const [notificationStatus, setNotificationStatus] = useState('all')
  const [selectedThread, setSelectedThread] = useState('')
  const [supportSearch, setSupportSearch] = useState('')
  const [supportStatus, setSupportStatus] = useState('all')
  const [supportMessageVersion, setSupportMessageVersion] = useState(0)
  const [reply, setReply] = useState('')
  const [postDraft, setPostDraft] = useState({ title: '', slug: '', category: 'News', excerpt: '', content: '', cover_image_url: '', author_name: 'Msheireb Properties' })
  const [postSearch, setPostSearch] = useState('')
  const [postStatusFilter, setPostStatusFilter] = useState('all')
  const [paymentDetailsDraft, setPaymentDetailsDraft] = useState({ bank_name: '', account_name: '', account_number: '', iban: '', swift: '', note: '' })
  const [telegramUsername, setTelegramUsername] = useState('')
  const [siteContentDrafts, setSiteContentDrafts] = useState<Record<'about' | 'terms', { title: string; content: string; sections: { header: string; description: string }[] }>>({ about: { title: 'About Msheireb Properties', content: '', sections: [] }, terms: { title: 'Terms & Conditions', content: '', sections: [] } })
  const [homeContentDraft, setHomeContentDraft] = useState({ title: 'Homepage', eyebrow: 'Muscat · Luxury residential', headline: 'Redefining', highlight: 'urban living.', content: 'Explore a concept presentation of luxury homes in Muscat. Property names, images and specifications are illustrative until verified project information is approved.' })
  const [adminEmail, setAdminEmail] = useState('')
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({})
  const [planDrafts, setPlanDrafts] = useState<Record<string, { name: string; minimum_amount: string; profit_percent: string; commission_percent: string; active: boolean }>>({})
  const [newPlanDraft, setNewPlanDraft] = useState({ code: '', level: '1', name: '', minimum_amount: '0', profit_percent: '0', commission_percent: '0', active: false })
  const [taskDraft, setTaskDraft] = useState({ user_id: '', title: '', detail: '', target_level: '1' })
  const [taskSearch, setTaskSearch] = useState('')
  const [taskStatusFilter, setTaskStatusFilter] = useState('all')
  const [taskFromDate, setTaskFromDate] = useState('')
  const [taskToDate, setTaskToDate] = useState('')
  const [fortuneDraft, setFortuneDraft] = useState({ user_id: '', level_name: 'Senior', badge_number: '1', position: '1', rewards: ['5', '10', '20'] })
  const [fortuneMode, setFortuneMode] = useState<'fortune' | 'premium'>('fortune')
  const [fortuneCustomerSearch, setFortuneCustomerSearch] = useState('')
  const [premiumCustomerSearch, setPremiumCustomerSearch] = useState('')
  const [premiumDraft, setPremiumDraft] = useState({ user_id: '', level_name: 'Senior', badge_number: '1', position: '1', project_name: '', deposit_amount: '', commission_percent: '' })

  const load = useCallback(async () => {
    setChecking(true)
    setError('')
    try {
      const client = requireSupabase()
      const { data: auth, error: authError } = await client.auth.getSession()
      if (authError) throw authError
      const currentUser = auth.session?.user ?? null
      setUser(currentUser)
      if (!currentUser) { setAuthorized(false); return }
      const { data: membership, error: membershipError } = await client.from('admin_members').select('role').eq('user_id', currentUser.id).maybeSingle()
      if (membershipError || !membership) { setAuthorized(false); setAdminRole(''); return }
      setAdminRole(membership.role === 'owner' ? 'owner' : 'admin')
      if (membership.role === 'owner') {
        const { data: pinSet, error: pinStatusError } = await client.rpc('owner_pin_is_set')
        if (pinStatusError) throw pinStatusError
        setOwnerPinSet(Boolean(pinSet))
        // Keep owner verification for this browser tab across refreshes.
        // sessionStorage is cleared when the tab/session is closed.
        const ownerVerificationKey = `msheireb-owner-verified:${currentUser.id}`
        setOwnerVerified(typeof window !== 'undefined' && window.sessionStorage.getItem(ownerVerificationKey) === '1')
      } else {
        setOwnerPinSet(false)
        setOwnerVerified(true)
      }
      setAuthorized(true)
      const queries: Record<string, PromiseLike<any>> = {
        properties: client.from('properties').select('*').order('created_at', { ascending: false }),
        levelSettings: client.from('project_level_settings').select('*').order('display_order'),
        customerLevelAccess: client.from('customer_project_level_access').select('*'),
        customerProjectSetAccess: client.from('customer_project_set_access').select('*'),
        taskCycles: client.from('member_project_task_cycles').select('*'),
        enquiries: client.from('enquiries').select('*,properties(name)').order('created_at', { ascending: false }).limit(100),
        accountRequests: client.from('account_requests').select('*').order('created_at', { ascending: false }).limit(500),
        promotions: client.from('promotions').select('*').order('created_at', { ascending: false }),
        topups: client.from('topup_requests').select('*').order('created_at', { ascending: false }).limit(100),
        withdrawals: client.from('withdrawal_requests').select('*').order('created_at', { ascending: false }).limit(100),
        investments: client.from('investments').select('*').order('created_at', { ascending: false }).limit(100),
        profits: client.from('profit_payouts').select('*').order('created_at', { ascending: false }).limit(100),
        commissions: client.from('commission_records').select('*').order('created_at', { ascending: false }).limit(200),
        threads: client.from('support_threads').select('*').order('updated_at', { ascending: false }).limit(100),
        prices: client.from('property_prices').select('*').order('slug'),
        plans: client.from('membership_plans').select('*').order('level'),
        investmentRequests: client.from('investment_requests').select('*').order('created_at', { ascending: false }).limit(1000),
        verifications: client.from('verifications').select('*').order('submitted_at', { ascending: false }).limit(100),
        tasks: client.from('member_tasks').select('*').order('created_at', { ascending: false }).limit(100),
        payments: client.from('payments').select('*').order('created_at', { ascending: false }).limit(100),
        reservationDeposits: client.from('reservation_deposits').select('*').order('created_at', { ascending: false }).limit(100),
        posts: client.from('posts').select('*').order('created_at', { ascending: false }).limit(100),
        admins: client.from('admin_members').select('*').order('created_at', { ascending: false }),
        accounts: client.from('account_states').select('*'),
        paymentDetails: client.from('payment_details').select('*').order('updated_at', { ascending: false }),
        supportSettings: client.from('support_settings').select('*').eq('id', 'default').limit(1),
        siteContent: client.from('site_content').select('slug,title,content,published,updated_at'),
        memberProfiles: client.from('member_profiles').select('*').order('created_at', { ascending: false }).limit(200),
        notifications: client.from('notifications').select('*').order('created_at', { ascending: false }).limit(100),
        announcements: client.from('member_announcements').select('*').order('created_at', { ascending: false }).limit(200),
        announcementRecipients: client.from('member_announcement_recipients').select('*'),
        financialAudit: client.from('financial_audit_log').select('*').order('created_at', { ascending: false }).limit(200),
        walletTransactions: client.from('wallet_transactions').select('*').order('created_at', { ascending: false }).limit(200),
        todayCommissionRevenue: client.rpc('admin_today_commission_revenue'),
        walletHolds: client.from('wallet_holds').select('*').order('created_at', { ascending: false }).limit(200),
        trialBonusTransactions: client.from('trial_bonus_transactions').select('*').order('created_at', { ascending: false }).limit(200),
        fortuneAssignments: client.from('fortune_box_assignments').select('*').order('created_at', { ascending: false }).limit(200),
        premiumAssignments: client.from('premium_project_assignments').select('*').order('created_at', { ascending: false }).limit(200),
        fortuneRewards: client.from('fortune_reward_transactions').select('*').order('created_at', { ascending: false }).limit(200),
      }
      const names = Object.keys(queries)
      const results = await Promise.all(names.map((name) => queries[name]))
      const next: Record<string, Row[]> = {}
      const failedLoads: string[] = []
      results.forEach((result, index) => {
        if (result.error) {
          failedLoads.push(`${names[index]}: ${result.error.message}`)
          next[names[index]] = []
          return
        }
        next[names[index]] = (result.data ?? []) as Row[]
      })
      // Load every customer profile in pages; Supabase may cap each response at 1,000 rows.
      const allProfiles: Row[] = []
      const profilePageSize = 1000
      for (let offset = 0; ; offset += profilePageSize) {
        const { data: profilePage, error: profileError } = await client
          .from('profiles')
          .select('id,member_code,full_name,mobile,preferred_language,created_at')
          .order('created_at', { ascending: false })
          .range(offset, offset + profilePageSize - 1)
        if (profileError) {
          failedLoads.push(`users: ${profileError.message}`)
          break
        }
        allProfiles.push(...((profilePage ?? []) as Row[]))
        if (!profilePage || profilePage.length < profilePageSize) break
      }
      next.users = allProfiles
      setRows(next)
      setLevelCommissionDrafts(Object.fromEntries((next.levelSettings ?? []).filter((item) => ['Senior', 'Master', 'Expert'].includes(text(item.level_name))).map((item) => [text(item.level_name), text(item.commission_rate)])))
      if (failedLoads.length) {
        setError(`Some admin data could not refresh: ${failedLoads.join(' | ')}`)
      }
      setPriceDrafts(Object.fromEntries((next.prices ?? []).map((row) => [text(row.id), text(row.price_label)])))
      setPlanDrafts(Object.fromEntries((next.plans ?? []).map((row) => [text(row.id), { name: text(row.name), minimum_amount: text(row.minimum_amount), profit_percent: text(row.profit_percent), commission_percent: text(row.commission_percent), active: Boolean(row.active) }])))
      setTelegramUsername(text(next.supportSettings?.[0]?.telegram_username))
      const siteRows = next.siteContent ?? []
      const aboutStored = text(siteRows.find((item) => item.slug === 'about')?.content)
      let aboutContent = aboutStored
      let aboutSections: { header: string; description: string }[] = []
      try {
        const parsed = JSON.parse(aboutStored)
        if (parsed?.format === 'msheireb-about-sections-v1') {
          aboutContent = text(parsed.intro)
          aboutSections = Array.isArray(parsed.sections) ? parsed.sections.filter((item: any) => item && typeof item.header === 'string' && typeof item.description === 'string').map((item: any) => ({ header: item.header, description: item.description })) : []
        }
      } catch { /* Existing plain-text About content remains supported. */ }
      const homeStored = text(siteRows.find((item) => item.slug === 'home')?.content)
      try {
        const parsed = JSON.parse(homeStored)
        if (parsed?.format === 'msheireb-home-v1') setHomeContentDraft({
          title: text(siteRows.find((item) => item.slug === 'home')?.title) || 'Homepage',
          eyebrow: text(parsed.eyebrow) || 'Muscat · Luxury residential',
          headline: text(parsed.headline) || 'Redefining',
          highlight: text(parsed.highlight) || 'urban living.',
          content: text(parsed.intro),
        })
      } catch { /* Keep homepage defaults when no published homepage content exists. */ }
      setSiteContentDrafts({
        about: { title: text(siteRows.find((item) => item.slug === 'about')?.title) || 'About Msheireb Properties', content: aboutContent, sections: aboutSections },
        terms: { title: text(siteRows.find((item) => item.slug === 'terms')?.title) || 'Terms & Conditions', content: text(siteRows.find((item) => item.slug === 'terms')?.content), sections: [] },
      })
      const paymentDetails = next.paymentDetails?.[0]
      if (paymentDetails) setPaymentDetailsDraft({ bank_name: text(paymentDetails.bank_name), account_name: text(paymentDetails.account_name), account_number: text(paymentDetails.account_number), iban: text(paymentDetails.iban), swift: text(paymentDetails.swift), note: text(paymentDetails.note) })
    } catch (cause) {
      setError(errorMessage(cause, 'Could not load administration data.'))
    } finally {
      setChecking(false)
    }
  }, [])

  useEffect(() => {
    void load()
    const client = requireSupabase()
    const { data: listener } = client.auth.onAuthStateChange(() => { void load() })
    return () => listener.subscription.unsubscribe()
  }, [load])

  const customerLabel = (userId: unknown) => {
    const profile = (rows.users ?? []).find((item) => item.id === userId)
    return text(profile?.full_name) || text(profile?.mobile) || text(userId) || 'Unknown customer'
  }

  const topupRequestsWithCustomer = useMemo(() => (rows.topups ?? []).map((item) => ({
    ...item, customer_name: customerLabel(item.user_id), customer_mobile: text((rows.users ?? []).find((profile) => profile.id === item.user_id)?.mobile),
  })), [rows.topups, rows.users])

  const withdrawalRequestsWithCustomer = useMemo(() => (rows.withdrawals ?? []).map((item) => ({
    ...item, customer_name: customerLabel(item.user_id), customer_mobile: text((rows.users ?? []).find((profile) => profile.id === item.user_id)?.mobile),
  })), [rows.withdrawals, rows.users])

  const financeRequestMatches = (item: Row) => {
    const query = financeSearch.trim().toLowerCase()
    const normalizeStatus = (value: unknown) => text(value).trim().toLowerCase().replace(/[\s-]+/g, '_')
    const status = normalizeStatus(item.status)
    const selectedStatus = normalizeStatus(financeStatus)
    const matchesQuery = !query || [item.customer_name, item.customer_mobile, item.user_id, item.id, item.amount, item.currency, item.payment_reference, item.payout_method, item.payout_details, item.admin_note, item.created_at]
      .some((value) => text(value).toLowerCase().includes(query))
    const created = text(item.created_at).slice(0, 10)
    const matchesFrom = !financeFromDate || (created && created >= financeFromDate)
    const matchesTo = !financeToDate || (created && created <= financeToDate)
    return matchesQuery && matchesFrom && matchesTo && (selectedStatus === 'all' || status === selectedStatus)
  }
  const filteredTopupRequests = useMemo(() => topupRequestsWithCustomer.filter(financeRequestMatches), [topupRequestsWithCustomer, financeSearch, financeStatus, financeFromDate, financeToDate])
  const filteredWithdrawalRequests = useMemo(() => withdrawalRequestsWithCustomer.filter(financeRequestMatches), [withdrawalRequestsWithCustomer, financeSearch, financeStatus, financeFromDate, financeToDate])

  const cashoutHistoryFiltered = useMemo(() => {
    const query = cashoutHistorySearch.replace(/\\D/g, '').slice(0, 4)
    return withdrawalRequestsWithCustomer
      .filter((item) => !query || customerNumber(item.user_id) === query)
      .sort((a, b) => new Date(text(b.created_at)).getTime() - new Date(text(a.created_at)).getTime())
  }, [withdrawalRequestsWithCustomer, cashoutHistorySearch, rows.users])

  const pendingCashoutsByCustomer = useMemo(() => {
    const groups = new Map<string, Row[]>()
    for (const item of filteredWithdrawalRequests.filter((request) => ['pending', 'submitted', 'under_review'].includes(normalizeAdminStatus(request.status)))) {
      const key = text(item.user_id)
      groups.set(key, [...(groups.get(key) ?? []), item])
    }
    return [...groups.entries()].map(([userId, requests]) => ({
      userId,
      customerName: text(requests[0]?.customer_name) || 'Customer',
      customerMobile: text(requests[0]?.customer_mobile),
      customerId: customerNumber(userId),
      requests,
    }))
  }, [filteredWithdrawalRequests, rows.users])

  const notificationsWithCustomer = useMemo(() => (rows.notifications ?? []).map((item) => {
    const profile = (rows.users ?? []).find((customer) => customer.id === item.user_id)
    return { ...item, customer_name: text(profile?.full_name) || text(profile?.mobile) || 'Unknown customer', customer_mobile: text(profile?.mobile) }
  }), [rows.notifications, rows.users])
  const notificationCounts = useMemo(() => notificationsWithCustomer.reduce((counts, item) => {
    if (item.read_at) counts.read += 1
    else counts.unread += 1
    return counts
  }, { read: 0, unread: 0 }), [notificationsWithCustomer])
  const filteredNotifications = useMemo(() => notificationsWithCustomer.filter((item) => {
    const query = notificationSearch.trim().toLowerCase()
    const matchesStatus = notificationStatus === 'all' || (notificationStatus === 'read' ? Boolean(item.read_at) : !item.read_at)
    const matchesSearch = !query || [item.customer_name, item.customer_mobile, item.user_id, item.title, item.body].some((value) => text(value).toLowerCase().includes(query))
    return matchesStatus && matchesSearch
  }), [notificationsWithCustomer, notificationSearch, notificationStatus])

  const verificationsWithCustomer = useMemo(() => (rows.verifications ?? []).map((item) => {
    const profile = (rows.users ?? []).find((customer) => customer.id === item.user_id)
    return { ...item, customer_name: text(profile?.full_name) || text(profile?.mobile) || 'Unknown customer', customer_mobile: text(profile?.mobile) }
  }), [rows.verifications, rows.users])
  const verificationCounts = useMemo(() => verificationsWithCustomer.reduce((counts, item) => {
    const status = normalizeAdminStatus(item.status)
    if (['pending', 'submitted', 'under_review'].includes(status)) counts.pending += 1
    else if (['approved', 'verified'].includes(status)) counts.approved += 1
    else if (['rejected', 'declined'].includes(status)) counts.rejected += 1
    else counts.other += 1
    return counts
  }, { pending: 0, approved: 0, rejected: 0, other: 0 }), [verificationsWithCustomer])
  const filteredVerifications = useMemo(() => verificationsWithCustomer.filter((item) => {
    const query = verificationSearch.trim().toLowerCase()
    const status = normalizeAdminStatus(item.status)
    const matchesStatus = verificationStatus === 'all' || (verificationStatus === 'pending' ? ['pending','submitted','under_review'].includes(status) : verificationStatus === 'approved' ? ['approved','verified'].includes(status) : verificationStatus === 'rejected' ? ['rejected','declined'].includes(status) : true)
    const matchesSearch = !query || [item.customer_name, item.customer_mobile, item.user_id, item.id, item.document_type, item.document_name, item.status, item.note, item.review_note].some((value) => text(value).toLowerCase().includes(query))
    const submitted = text(item.submitted_at || item.created_at).slice(0, 10)
    const matchesFrom = !verificationFromDate || (submitted && submitted >= verificationFromDate)
    const matchesTo = !verificationToDate || (submitted && submitted <= verificationToDate)
    return matchesStatus && matchesSearch && matchesFrom && matchesTo
  }).sort((a, b) => new Date(text(b.submitted_at || b.created_at)).getTime() - new Date(text(a.submitted_at || a.created_at)).getTime()), [verificationsWithCustomer, verificationSearch, verificationStatus, verificationFromDate, verificationToDate])

  const investmentRequestsWithCustomer = useMemo(() => (rows.investmentRequests ?? []).map((item) => ({
    ...item, customer_name: customerLabel(item.user_id),
  })), [rows.investmentRequests, rows.users])

  const fundedInvestmentsWithCustomer = useMemo(() => (rows.investments ?? []).map((item) => ({
    ...item, customer_name: customerLabel(item.user_id),
  })), [rows.investments, rows.users])

  const investmentRecordMatches = (item: Row) => {
    const query = investmentSearch.trim().toLowerCase()
    const matchesQuery = !query || [item.customer_name, item.user_id, item.id, item.property_id, item.property_name, item.plan_code, item.reference, item.amount, item.currency, item.status, item.created_at]
      .some((value) => text(value).toLowerCase().includes(query))
    const normalizeStatus = (value: unknown) => text(value).trim().toLowerCase().replace(/[\s-]+/g, '_')
    const matchesStatus = normalizeStatus(investmentStatus) === 'all' || normalizeStatus(item.status) === normalizeStatus(investmentStatus)
    const created = text(item.created_at).slice(0, 10)
    const matchesFrom = !investmentFromDate || (created && created >= investmentFromDate)
    const matchesTo = !investmentToDate || (created && created <= investmentToDate)
    return matchesQuery && matchesStatus && matchesFrom && matchesTo
  }
  const filteredInvestmentRequests = useMemo(() => investmentRequestsWithCustomer.filter(investmentRecordMatches).sort((a, b) => new Date(text(b.created_at)).getTime() - new Date(text(a.created_at)).getTime()), [investmentRequestsWithCustomer, investmentSearch, investmentStatus, investmentFromDate, investmentToDate])
  const filteredFundedInvestments = useMemo(() => fundedInvestmentsWithCustomer.filter(investmentRecordMatches).sort((a, b) => new Date(text(b.created_at)).getTime() - new Date(text(a.created_at)).getTime()), [fundedInvestmentsWithCustomer, investmentSearch, investmentStatus, investmentFromDate, investmentToDate])

  const commissionsWithCustomers = useMemo(() => (rows.commissions ?? []).map((item) => ({
    ...item,
    customer_name: customerLabel(item.user_id),
    source_customer_name: item.source_user_id ? customerLabel(item.source_user_id) : '—',
  })), [rows.commissions, rows.users])

  const commissionRecordMatches = (item: Row) => {
    const query = commissionSearch.trim().toLowerCase()
    const matchesQuery = !query || [item.customer_name, item.user_id, item.source_customer_name, item.source_user_id, item.commission_type, item.reference, item.description, item.amount, item.currency, item.status, item.created_at]
      .some((value) => text(value).toLowerCase().includes(query))
    const normalizeStatus = (value: unknown) => text(value).trim().toLowerCase().replace(/[\s-]+/g, '_')
    const matchesStatus = normalizeStatus(commissionStatus) === 'all' || normalizeStatus(item.status) === normalizeStatus(commissionStatus)
    const created = text(item.created_at).slice(0, 10)
    const matchesFrom = !commissionFromDate || (created && created >= commissionFromDate)
    const matchesTo = !commissionToDate || (created && created <= commissionToDate)
    return matchesQuery && matchesStatus && matchesFrom && matchesTo
  }
  const filteredCommissions = useMemo(() => commissionsWithCustomers.filter(commissionRecordMatches).sort((a, b) => new Date(text(b.created_at)).getTime() - new Date(text(a.created_at)).getTime()), [commissionsWithCustomers, commissionSearch, commissionStatus, commissionFromDate, commissionToDate])

  const investmentCustomerSummary = useMemo(() => {
    const grouped = new Map<string, Row>()
    for (const item of investmentRequestsWithCustomer) {
      const currency = text(item.currency) || 'OMR'
      const key = `${text(item.user_id)}:${currency}`
      const status = normalizeAdminStatus(item.status)
      const entry = grouped.get(key) ?? {
        customer_name: item.customer_name, user_id: item.user_id, currency,
        request_count: 0, requested_amount: 0, pending_count: 0,
        approved_count: 0, funded_count: 0, completed_count: 0, rejected_count: 0,
      }
      entry.request_count += 1
      entry.requested_amount += Number(item.amount || 0)
      if (status === 'pending') entry.pending_count += 1
      else if (status === 'approved') entry.approved_count += 1
      else if (status === 'funded' || status === 'active') entry.funded_count += 1
      else if (status === 'completed') entry.completed_count += 1
      else if (status === 'rejected') entry.rejected_count += 1
      grouped.set(key, entry)
    }
    return Array.from(grouped.values()).sort((a, b) => text(a.customer_name).localeCompare(text(b.customer_name)))
  }, [investmentRequestsWithCustomer])

  const commissionCustomerSummary = useMemo(() => {
    const grouped = new Map<string, Row>()
    for (const item of commissionsWithCustomers) {
      const currency = text(item.currency) || 'OMR'
      const key = `${text(item.user_id)}:${currency}`
      const status = normalizeAdminStatus(item.status)
      const entry = grouped.get(key) ?? {
        customer_name: item.customer_name, user_id: item.user_id, currency,
        commission_count: 0, total_commission: 0, pending_amount: 0,
        approved_amount: 0, credited_amount: 0, rejected_amount: 0,
      }
      const amount = Number(item.amount || 0)
      entry.commission_count += 1
      entry.total_commission += amount
      if (status === 'pending') entry.pending_amount += amount
      else if (status === 'approved') entry.approved_amount += amount
      else if (['credited', 'paid', 'completed'].includes(status)) entry.credited_amount += amount
      else if (status === 'rejected') entry.rejected_amount += amount
      grouped.set(key, entry)
    }
    return Array.from(grouped.values()).sort((a, b) => text(a.customer_name).localeCompare(text(b.customer_name)))
  }, [commissionsWithCustomers])

  const filteredWalletTransactions = useMemo(() => {
    const query = walletSearch.trim().toLowerCase()
    const customers = rows.users ?? []
    return (rows.walletTransactions ?? []).filter((item) => {
      const customer = customers.find((profile) => profile.id === item.user_id)
      const matchesSearch = !query || [item.user_id, customer?.full_name, customer?.mobile, item.description, item.transaction_type, item.status, item.amount, item.currency, item.created_at]
        .some((value) => text(value).toLowerCase().includes(query))
      
      const direction = normalizeAdminStatus(item.direction)
      const matchesDirection = walletDirectionFilter === 'all' || direction === normalizeAdminStatus(walletDirectionFilter)
      const created = item.created_at ? new Date(item.created_at).getTime() : 0
      const afterFrom = !walletFromDate || created >= new Date(walletFromDate + 'T00:00:00').getTime()
      const beforeTo = !walletToDate || created <= new Date(walletToDate + 'T23:59:59.999').getTime()
      return matchesSearch && matchesDirection && afterFrom && beforeTo
    }).map((item) => {
      const customer = customers.find((profile) => profile.id === item.user_id)
      return { ...item, customer_name: text(customer?.full_name) || text(customer?.mobile) || 'Unknown customer' }
    })
  }, [rows.walletTransactions, rows.users, walletSearch, walletDirectionFilter, walletFromDate, walletToDate])

  const customerSearchResult = useMemo(() => {
    const query = customerSearch.replace(/\D/g, '').slice(0, 4)
    if (!/^\d{4}$/.test(query)) return []
    return (rows.users ?? []).filter((item) => String(item.member_code ?? '').padStart(4, '0') === query)
  }, [rows.users, customerSearch])

  const pendingAccountRequests = useMemo(
    () => (rows.accountRequests ?? []).filter((item) => normalizeAdminStatus(item.status) === 'pending'),
    [rows.accountRequests],
  )

  const tasksWithCustomer = useMemo(() => (rows.tasks ?? []).map((item) => ({ ...item, customer_name: customerLabel(item.user_id), customer_mobile: text((rows.users ?? []).find((profile) => profile.id === item.user_id)?.mobile) })), [rows.tasks, rows.users])
  const taskCounts = useMemo(() => tasksWithCustomer.reduce((counts, item) => { const status = normalizeAdminStatus(item.status || 'assigned'); if (['submitted', 'pending', 'under_review'].includes(status)) counts.review += 1; else if (['approved', 'completed'].includes(status)) counts.approved += 1; else if (['rejected', 'returned'].includes(status)) counts.returned += 1; else counts.assigned += 1; return counts }, { review: 0, approved: 0, returned: 0, assigned: 0 }), [tasksWithCustomer])
  const filteredMemberTasks = useMemo(() => tasksWithCustomer.filter((item) => { const query = taskSearch.trim().toLowerCase(); const status = normalizeAdminStatus(item.status || 'assigned'); const matchesQuery = !query || [item.customer_name, item.customer_mobile, item.user_id, item.id, item.title, item.detail, item.target_level, item.status, item.review_note].some((value) => text(value).toLowerCase().includes(query)); const matchesStatus = taskStatusFilter === 'all' || status === normalizeAdminStatus(taskStatusFilter); const created = text(item.created_at).slice(0, 10); return matchesQuery && matchesStatus && (!taskFromDate || (created && created >= taskFromDate)) && (!taskToDate || (created && created <= taskToDate)) }).sort((a, b) => new Date(text(b.created_at)).getTime() - new Date(text(a.created_at)).getTime()), [tasksWithCustomer, taskSearch, taskStatusFilter, taskFromDate, taskToDate])

  const filteredPosts = useMemo(() => {
    const query = postSearch.trim().toLowerCase()
    return (rows.posts ?? []).filter((post) => {
      const matchesQuery = !query || [post.title, post.slug, post.category, post.excerpt, post.author_name]
        .some((value) => text(value).toLowerCase().includes(query))
      const matchesStatus = postStatusFilter === 'all' ||
        (postStatusFilter === 'published' ? Boolean(post.published) : !post.published)
      return matchesQuery && matchesStatus
    })
  }, [rows.posts, postSearch, postStatusFilter])

  const filteredPromotions = useMemo(() => {
    const query = promotionSearch.trim().toLowerCase()
    return (rows.promotions ?? []).filter((item) => {
      const matchesQuery = !query || [item.title, item.description, item.property_slug]
        .some((value) => text(value).toLowerCase().includes(query))
      const matchesStatus = promotionStatusFilter === 'all' ||
        (promotionStatusFilter === 'active' ? Boolean(item.active) : !item.active)
      return matchesQuery && matchesStatus
    })
  }, [rows.promotions, promotionSearch, promotionStatusFilter])

  const filteredProperties = useMemo(() => {
    const query = propertySearch.trim().toLowerCase()
    const matchingProperties = (rows.properties ?? []).filter((item) => {
      const isJuniorTrial = propertyCatalogueLevel.trim().toLowerCase() === 'junior trial'
      const matchesLevel = text(item.project_level).trim().toLowerCase() === propertyCatalogueLevel.trim().toLowerCase()
        && (isJuniorTrial
          ? Number(item.set_number || 1) === 1 && normalizeAdminStatus(item.status || 'draft') === 'published'
          : Number(item.set_number || 1) === propertyCatalogueSet)
      const matchesQuery = !query || [item.name, item.slug, item.location, item.price_label, item.description]
        .some((value) => text(value).toLowerCase().includes(query))
      const status = normalizeAdminStatus(item.status || 'draft') || 'draft'
      const matchesStatus = propertyStatusFilter === 'all' || status === propertyStatusFilter
      return matchesLevel && matchesQuery && matchesStatus
    })
    // Junior Trial is limited to its first 20 matching published properties, preserving database order.
    return propertyCatalogueLevel.trim().toLowerCase() === 'junior trial'
      ? matchingProperties.slice(0, 20)
      : matchingProperties
  }, [rows.properties, propertySearch, propertyStatusFilter, propertyCatalogueLevel, propertyCatalogueSet])

  const filteredEnquiries = useMemo(() => {
    const query = enquirySearch.trim().toLowerCase()
    return (rows.enquiries ?? []).filter((item) => {
      const relatedProperty = Array.isArray(item.properties) ? item.properties[0] : item.properties
      const propertyName = text(relatedProperty?.name)
      const matchesQuery = !query || [item.full_name, item.mobile, item.email, item.message, propertyName]
        .some((value) => text(value).toLowerCase().includes(query))
      const normalizedStatus = normalizeAdminStatus(item.status || 'new') || 'new'
      const matchesStatus = enquiryStatus === 'all' || normalizedStatus === normalizeAdminStatus(enquiryStatus)
      const created = item.created_at ? new Date(item.created_at).getTime() : 0
      const afterFrom = !enquiryFromDate || created >= new Date(enquiryFromDate + 'T00:00:00').getTime()
      const beforeTo = !enquiryToDate || created <= new Date(enquiryToDate + 'T23:59:59.999').getTime()
      return matchesQuery && matchesStatus && afterFrom && beforeTo
    }).map((item) => {
      const relatedProperty = Array.isArray(item.properties) ? item.properties[0] : item.properties
      return { ...item, status: normalizeAdminStatus(item.status || 'new') || 'new', property_name: relatedProperty?.name || 'General enquiry' }
    })
  }, [rows.enquiries, enquirySearch, enquiryStatus, enquiryFromDate, enquiryToDate])

  const selectedEnquiry = filteredEnquiries.find((item) => text(item.id) === selectedEnquiryId) ?? null

  const supportThreadsWithCustomer = useMemo(() => (rows.threads ?? []).map((thread) => {
    const customer = (rows.users ?? []).find((profile) => text(profile.id) === text(thread.user_id))
    return {
      ...thread,
      customer_name: customerLabel(thread.user_id),
      customer_mobile: text(customer?.mobile),
    }
  }), [rows.threads, rows.users])

  const supportThreadCounts = useMemo(() => supportThreadsWithCustomer.reduce((counts, thread) => {
    const status = normalizeAdminStatus(thread.status || 'open')
    if (['closed', 'resolved', 'completed'].includes(status)) counts.closed += 1
    else counts.open += 1
    return counts
  }, { open: 0, closed: 0 }), [supportThreadsWithCustomer])

  const filteredSupportThreads = useMemo(() => {
    const query = supportSearch.trim().toLowerCase()
    return supportThreadsWithCustomer.filter((thread) => {
      const matchesQuery = !query || [thread.customer_name, thread.customer_mobile, thread.user_id, thread.id, thread.subject, thread.status]
        .some((value) => text(value).toLowerCase().includes(query))
      const status = normalizeAdminStatus(thread.status || 'open')
      const matchesStatus = supportStatus === 'all' || status === normalizeAdminStatus(supportStatus)
      return matchesQuery && matchesStatus
    }).sort((a, b) => new Date(text(b.updated_at || b.created_at)).getTime() - new Date(text(a.updated_at || a.created_at)).getTime())
  }, [supportThreadsWithCustomer, supportSearch, supportStatus])

  const selectedSupportThread = supportThreadsWithCustomer.find((thread) => text(thread.id) === selectedThread) ?? null

  const customerActivity = useMemo(() => {
    if (!profileCustomerId) return []
    const sources: [string, Row[]][] = [
      ['Top-up', rows.topups ?? []], ['Withdrawal', rows.withdrawals ?? []],
      ['Profit payout', rows.profits ?? []], ['Funded investment', rows.investments ?? []],
      ['Investment request', rows.investmentRequests ?? []], ['Commission', rows.commissions ?? []],
      ['Wallet transaction', rows.walletTransactions ?? []],
      ['Payment', rows.payments ?? []], ['Reservation deposit', rows.reservationDeposits ?? []],
    ]
    return sources.flatMap(([type, items]) => items
      .filter((item) => item.user_id === profileCustomerId)
      .map((item) => ({
        id: type + '-' + text(item.id), type,
        amount: item.amount ?? item.amount_aed ?? item.total_amount ?? '—',
        currency: item.currency ?? '—',
        status: item.status ?? item.direction ?? '—',
        reference: item.reference ?? item.payment_reference ?? item.transaction_reference ?? item.id,
        details: item.description ?? item.admin_note ?? item.payout_method ?? item.payment_method ?? '—',
        created_at: item.created_at ?? item.requested_at ?? item.submitted_at ?? item.date ?? null,
      })))
      .sort((a, b) => new Date(String(b.created_at ?? 0)).getTime() - new Date(String(a.created_at ?? 0)).getTime())
  }, [profileCustomerId, rows])

  const selectedHistoryCustomer = useMemo(() => {
    const query = historyCustomerSearch.replace(/\\D/g, '').slice(-4)
    if (query.length !== 4) return null
    return (rows.users ?? []).find((item) => String(item.member_code ?? '').padStart(4, '0') === query) ?? null
  }, [historyCustomerSearch, rows.users])

  const selectedHistoryRecords = historyRecords
    .slice()
    .sort((a, b) => new Date(String(b.created_at ?? 0)).getTime() - new Date(String(a.created_at ?? 0)).getTime())

  const searchCustomerActivity = async () => {
    const memberCode = activityCustomerSearch.replace(/\\D/g, '').slice(-4)
    if (memberCode.length !== 4) return
    setActivityLoading(true)
    setActivityError('')
    setActivityCustomer(null)
    setActivityData({})
    try {
      const client = requireSupabase()
      const { data: customer, error: customerError } = await client.from('profiles')
        .select('id,member_code,full_name,mobile,preferred_language,preferred_currency,created_at,updated_at')
        .eq('member_code', Number(memberCode)).maybeSingle()
      if (customerError) throw new Error('Customer lookup: ' + customerError.message)
      if (!customer) throw new Error('No customer found with this ID.')
      const userId = text(customer.id)
      const queries = {
        wallet: client.from('wallet_balances').select('balance').eq('user_id', userId).eq('currency', 'OMR').maybeSingle(),
        walletDetails: client.from('member_wallets').select('hold_balance').eq('user_id', userId).maybeSingle(),
        ledger: client.from('wallet_transactions').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(300),
        commissions: client.from('commission_records').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(300),
        trialBonus: client.from('trial_bonus_transactions').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(300),
        deposits: client.from('wallet_requests').select('*').eq('user_id', userId).eq('request_type', 'deposit').order('created_at', { ascending: false }).limit(100),
        investments: client.from('investment_requests').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(100),
        withdrawals: client.from('withdrawal_requests').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(100),
        orders: client.from('investment_requests').select('*,properties(name)').eq('user_id', userId).order('created_at', { ascending: false }).limit(300),
        levels: client.from('customer_project_level_access').select('*').eq('user_id', userId).order('updated_at', { ascending: false }),
        tasks: client.from('member_tasks').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(100),
        badgeProgress: client.from('member_badge_progress').select('*,project_badges(level,badge_number,title)').eq('user_id', userId).order('updated_at', { ascending: false }).limit(20),
        presence: client.from('member_presence').select('last_seen_at').eq('user_id', userId).maybeSingle(),
        bankAccounts: client.from('member_bank_accounts').select('*').eq('user_id', userId).order('updated_at', { ascending: false }),
        accountState: client.from('account_states').select('*').eq('user_id', userId).maybeSingle(),
        creditScore: client.from('member_credit_scores').select('score,updated_at').eq('user_id', userId).maybeSingle(),
        creditHistory: client.from('member_credit_score_history').select('id,previous_score,new_score,adjustment,reason,created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(20),
      }
      const names = Object.keys(queries) as (keyof typeof queries)[]
      const results = await Promise.all(names.map((name) => queries[name]))
      const next: Record<string, Row[]> = {}
      results.forEach((result: any, index) => {
        if (result.error) throw new Error(names[index] + ': ' + result.error.message)
        next[names[index]] = Array.isArray(result.data) ? result.data as Row[] : result.data ? [result.data as Row] : []
      })
      if (next.wallet[0]) {
        next.wallet[0] = { ...next.wallet[0], hold_balance: next.walletDetails[0]?.hold_balance ?? 0 }
      } else {
        next.wallet = [{ balance: 0, hold_balance: next.walletDetails[0]?.hold_balance ?? 0 }]
      }
      if (!next.creditScore.length) next.creditScore = [{ score: 600 }]
      setActivityCustomer(customer as Row)
      setActivityData(next)
      setCreditAdjustment('')
      setCreditReason('')
      setCreditError('')
    } catch (cause) {
      setActivityError(errorMessage(cause, 'Could not load this customer activity.'))
    } finally {
      setActivityLoading(false)
    }
  }

  const searchCreditScoreCustomer = async () => {
    const memberCode = creditCustomerSearch.replace(/\D/g, '').slice(-4)
    if (memberCode.length !== 4) return
    setCreditCustomerLoading(true); setCreditCustomerError(''); setCreditCustomer(null); setCreditScoreData([]); setCreditHistoryData([]); setCreditError('')
    try {
      const client = requireSupabase()
      const { data: customer, error: customerError } = await client.from('profiles').select('id,member_code,full_name,mobile').eq('member_code', Number(memberCode)).maybeSingle()
      if (customerError) throw customerError
      if (!customer) throw new Error('No customer found with this ID.')
      const [scoreResult, historyResult] = await Promise.all([
        client.from('member_credit_scores').select('score,updated_at').eq('user_id', text(customer.id)).maybeSingle(),
        client.from('member_credit_score_history').select('id,previous_score,new_score,adjustment,reason,created_at').eq('user_id', text(customer.id)).order('created_at', { ascending: false }).limit(20),
      ])
      if (scoreResult.error) throw scoreResult.error
      if (historyResult.error) throw historyResult.error
      setCreditCustomer(customer as Row); setCreditScoreData([scoreResult.data ?? { score: 71 }]); setCreditHistoryData(historyResult.data ?? [])
      setCreditAdjustment(''); setCreditReason('')
    } catch (cause) { setCreditCustomerError(errorMessage(cause, 'Could not load this customer credit score.')) }
    finally { setCreditCustomerLoading(false) }
  }

  const adjustSearchedCustomerCreditScore = async (direction: 1 | -1) => {
    const amount = Number(creditAdjustment)
    if (!creditCustomer?.id || !Number.isInteger(amount) || amount < 1 || amount > 100) { setCreditError('Enter a whole-number adjustment from 1 to 100.'); return }
    if (!creditReason.trim()) { setCreditError('Enter a reason for this score adjustment.'); return }
    setCreditSaving(true); setCreditError('')
    try {
      const { data, error: rpcError } = await requireSupabase().rpc('admin_adjust_member_credit_score', { p_user_id: text(creditCustomer.id), p_adjustment: amount * direction, p_reason: creditReason.trim() })
      if (rpcError) throw rpcError
      const { data: history, error: historyError } = await requireSupabase().from('member_credit_score_history').select('id,previous_score,new_score,adjustment,reason,created_at').eq('user_id', text(creditCustomer.id)).order('created_at', { ascending: false }).limit(20)
      if (historyError) throw historyError
      setCreditScoreData([{ score: Number(data) }]); setCreditHistoryData(history ?? []); setCreditAdjustment(''); setCreditReason('')
    } catch (cause) { setCreditError(errorMessage(cause, 'Could not update this customer credit score.')) }
    finally { setCreditSaving(false) }
  }

  const adjustCustomerCreditScore = async (direction: 1 | -1) => {
    const amount = Number(creditAdjustment)
    if (!activityCustomer?.id || !Number.isInteger(amount) || amount < 1 || amount > 100) {
      setCreditError('Enter a whole-number adjustment from 1 to 100.')
      return
    }
    if (!creditReason.trim()) { setCreditError('Enter a reason for this score adjustment.'); return }
    setCreditSaving(true); setCreditError('')
    try {
      const { data, error: rpcError } = await requireSupabase().rpc('admin_adjust_member_credit_score', {
        p_user_id: text(activityCustomer.id), p_adjustment: amount * direction, p_reason: creditReason.trim(),
      })
      if (rpcError) throw rpcError
      const { data: history, error: historyError } = await requireSupabase().from('member_credit_score_history')
        .select('id,previous_score,new_score,adjustment,reason,created_at')
        .eq('user_id', text(activityCustomer.id)).order('created_at', { ascending: false }).limit(20)
      if (historyError) throw historyError
      setActivityData(current => ({ ...current, creditScore: [{ score: Number(data) }], creditHistory: history ?? [] }))
      setCreditAdjustment(''); setCreditReason('')
    } catch (cause) {
      setCreditError(errorMessage(cause, 'Could not update this customer credit score.'))
    } finally { setCreditSaving(false) }
  }

  useEffect(() => {
    const userId = text(activityCustomer?.id)
    if (!userId) return
    let active = true
    const refreshLiveActivity = async () => {
      const client = requireSupabase()
      const [presence, tasks, badgeProgress] = await Promise.all([
        client.from('member_presence').select('last_seen_at').eq('user_id', userId).maybeSingle(),
        client.from('member_tasks').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(100),
        client.from('member_badge_progress').select('*,project_badges(level,badge_number,title)').eq('user_id', userId).order('updated_at', { ascending: false }).limit(20),
      ])
      if (!active) return
      setActivityData((current) => ({
        ...current,
        presence: presence.error ? current.presence : presence.data ? [presence.data as Row] : [],
        tasks: tasks.error ? current.tasks : (tasks.data ?? []) as Row[],
        badgeProgress: badgeProgress.error ? current.badgeProgress : (badgeProgress.data ?? []) as Row[],
      }))
    }
    void refreshLiveActivity()
    const timer = window.setInterval(() => void refreshLiveActivity(), 15000)
    return () => { active = false; window.clearInterval(timer) }
  }, [activityCustomer?.id])

  const searchCustomerHistory = async () => {
    const requestedCustomerNumber = historyCustomerSearch.replace(/\\D/g, '').slice(-4)
    if (requestedCustomerNumber.length !== 4) return
    const tables = [
      ['Wallet transaction', 'wallet_transactions'],
      ['Deposit request', 'topup_requests'],
      ['Withdrawal request', 'withdrawal_requests'],
      ['Property order / investment request', 'investment_requests'],
      ['Funded investment', 'investments'],
      ['Commission', 'commission_records'],
      ['Profit credit', 'profit_payouts'],
      ['Payment', 'payments'],
      ['Reservation deposit', 'reservation_deposits'],
      ['Wallet hold', 'wallet_holds'],
      ['Trial bonus', 'trial_bonus_transactions'],
      ['Fortune assignment', 'fortune_box_assignments'],
      ['Fortune reward', 'fortune_reward_transactions'],
      ['Premium project assignment', 'premium_project_assignments'],
    ] as const
    setHistoryLoading(true)
    setHistoryError('')
    setHistoryCustomerId(customerId)
    setHistoryRecords([])
    setHistoryCustomerProfile(null)
    try {
      const client = requireSupabase()
      const profiles: Row[] = []
      for (let from = 0; ; from += 1000) {
        const { data, error: profileError } = await client.from('profiles').select('id,member_code,full_name,mobile,preferred_language,created_at').range(from, from + 999)
        if (profileError) throw new Error('Customer lookup: ' + profileError.message)
        const page = (data ?? []) as Row[]
        profiles.push(...page)
        if (page.length < 1000) break
      }
      const customer = profiles.find((item) => String(item.member_code ?? '').padStart(4, '0') === requestedCustomerNumber)
      if (!customer) {
        setHistoryCustomerId('')
        setHistoryError('No customer found with this ID.')
        return
      }
      const customerId = text(customer.id)
      setHistoryCustomerProfile(customer)
      const results = await Promise.all(tables.map(async ([recordType, table]) => {
        const collected: Row[] = []
        const pageSize = 1000
        for (let from = 0; ; from += pageSize) {
          const { data, error: queryError } = await client.from(table).select('*').eq('user_id', customerId).range(from, from + pageSize - 1)
          if (queryError) throw new Error(table + ': ' + queryError.message)
          const page = (data ?? []) as Row[]
          collected.push(...page.map((item) => ({
            ...item,
            record_type: recordType,
            history_amount: item.amount ?? item.deposit_amount ?? item.reward_amount ?? '—',
            history_currency: item.currency ?? 'OMR',
            history_status: item.status ?? item.direction ?? '—',
            history_reference: item.reference ?? item.payment_reference ?? item.transaction_reference ?? item.id,
            history_description: item.description ?? item.admin_note ?? item.project_name ?? item.transaction_type ?? '—',
            history_created_at: item.created_at ?? item.requested_at ?? item.submitted_at ?? item.date ?? null,
          })))
          if (page.length < pageSize) break
        }
        return collected
      }))
      setHistoryRecords(results.flat())
    } catch (cause) {
      setHistoryError(errorMessage(cause, 'Could not load this customer history.'))
    } finally {
      setHistoryLoading(false)
    }
  }

  const selectedCustomerFinancialSummary = useMemo(() => {
    if (!profileCustomerId) return []
    const grouped = new Map<string, Row>()
    const getEntry = (currencyValue: unknown) => {
      const currency = text(currencyValue) || 'OMR'
      if (!grouped.has(currency)) grouped.set(currency, {
        currency, investment_requests: 0, funded_investments: 0,
        pending_commissions: 0, approved_commissions: 0, credited_commissions: 0,
        wallet_credits: 0, wallet_debits: 0,
      })
      return grouped.get(currency)!
    }
    for (const item of rows.investmentRequests ?? []) if (item.user_id === profileCustomerId) getEntry(item.currency).investment_requests += Number(item.amount || 0)
    for (const item of rows.investments ?? []) if (item.user_id === profileCustomerId) getEntry(item.currency).funded_investments += Number(item.amount || 0)
    for (const item of rows.commissions ?? []) if (item.user_id === profileCustomerId) {
      const status = text(item.status).toLowerCase()
      const entry = getEntry(item.currency)
      if (status === 'pending') entry.pending_commissions += Number(item.amount || 0)
      else if (status === 'approved') entry.approved_commissions += Number(item.amount || 0)
      else if (['credited', 'paid', 'completed'].includes(status)) entry.credited_commissions += Number(item.amount || 0)
    }
    for (const item of rows.walletTransactions ?? []) if (item.user_id === profileCustomerId) {
      const entry = getEntry(item.currency)
      const amount = Number(item.amount || 0)
      const direction = text(item.direction).toLowerCase()
      if (['credit', 'in', 'incoming'].includes(direction)) entry.wallet_credits += amount
      else if (['debit', 'out', 'outgoing'].includes(direction)) entry.wallet_debits += amount
    }
    return Array.from(grouped.values()).sort((a, b) => text(a.currency).localeCompare(text(b.currency)))
  }, [profileCustomerId, rows])

  const stats = useMemo(() => {
    const properties = rows.properties ?? []
    const enquiries = rows.enquiries ?? []
    const topups = rows.topups ?? []
    const withdrawals = rows.withdrawals ?? []
    const investmentRequests = rows.investmentRequests ?? []
    const commissions = rows.commissions ?? []
    const verifications = rows.verifications ?? []
    const isPending = (value: unknown) => ['pending', 'submitted', 'under_review', 'in_review'].includes(normalizeAdminStatus(value))
    const isApproved = (value: unknown) => ['approved', 'accepted'].includes(normalizeAdminStatus(value))
    const enquiryStatus = (row: Row) => normalizeAdminStatus(row.status || 'new')
    return {
      properties: properties.filter((row) => normalizeAdminStatus(row.status) === 'published').length,
      enquiries: enquiries.filter((row) => ['new', ''].includes(enquiryStatus(row))).length,
      totalEnquiries: enquiries.length,
      contactedEnquiries: enquiries.filter((row) => ['contacted', 'in_progress', 'follow_up', 'followup'].includes(enquiryStatus(row))).length,
      closedEnquiries: enquiries.filter((row) => ['closed', 'resolved', 'completed'].includes(enquiryStatus(row))).length,
      customers: (rows.users ?? []).length,
      pending: topups.filter((row) => isPending(row.status)).length + withdrawals.filter((row) => isPending(row.status)).length,
      pendingInvestmentReviews: investmentRequests.filter((row) => isPending(row.status)).length,
      approvedInvestmentFunding: investmentRequests.filter((row) => isApproved(row.status)).length,
      pendingCommissionReviews: commissions.filter((row) => isPending(row.status)).length,
      approvedCommissionCredits: commissions.filter((row) => isApproved(row.status)).length,
      pendingIdentityReviews: verifications.filter((row) => isPending(row.status)).length,
    }
  }, [rows])

  const financeSummary = useMemo(() => ({
    topups: (rows.topups ?? []).length,
    withdrawals: (rows.withdrawals ?? []).length,
    profitCredits: (rows.profits ?? []).length,
    pendingTopups: (rows.topups ?? []).filter((row) => normalizeAdminStatus(row.status) === 'pending').length,
    pendingWithdrawals: (rows.withdrawals ?? []).filter((row) => normalizeAdminStatus(row.status) === 'pending').length,
    approvedWithdrawals: (rows.withdrawals ?? []).filter((row) => normalizeAdminStatus(row.status) === 'approved').length,
  }), [rows])

  const recentAdminActivity = useMemo(() => {
    const entries = [
      ...(rows.enquiries ?? []).map((item) => ({ id: `enquiry-${item.id}`, kind: 'Enquiry received', detail: text(item.full_name) || text(item.mobile) || 'New customer enquiry', created_at: item.created_at, section: 'enquiries' as Section })),
      ...(rows.topups ?? []).map((item) => ({ id: `topup-${item.id}`, kind: 'Deposit request', detail: `${customerLabel(item.user_id)} · ${money(item.amount, text(item.currency) || 'AED')}`, created_at: item.created_at, section: 'finance' as Section })),
      ...(rows.withdrawals ?? []).map((item) => ({ id: `withdrawal-${item.id}`, kind: 'Withdrawal request', detail: `${customerLabel(item.user_id)} · ${money(item.amount, text(item.currency) || 'AED')}`, created_at: item.created_at, section: 'finance' as Section })),
      ...(rows.verifications ?? []).map((item) => ({ id: `verification-${item.id}`, kind: 'Identity check submitted', detail: customerLabel(item.user_id), created_at: item.submitted_at || item.created_at, section: 'verifications' as Section })),
      ...(rows.threads ?? []).map((item) => ({ id: `support-${item.id}`, kind: 'Support conversation updated', detail: customerLabel(item.user_id), created_at: item.updated_at || item.created_at, section: 'support' as Section })),
    ]
    return entries.filter((item) => item.created_at).sort((a, b) => new Date(text(b.created_at)).getTime() - new Date(text(a.created_at)).getTime()).slice(0, 8)
  }, [rows.enquiries, rows.investmentRequests, rows.topups, rows.withdrawals, rows.verifications, rows.threads, rows.users])

  const adminAlerts = useMemo(() => [
    { label: 'Financial requests awaiting review', count: stats.pending, section: 'finance' as Section },
    { label: 'Commissions awaiting review', count: stats.pendingCommissionReviews, section: 'commissions' as Section },
    { label: 'Approved commissions awaiting credit', count: stats.approvedCommissionCredits, section: 'commissions' as Section },
    { label: 'Identity checks awaiting review', count: stats.pendingIdentityReviews, section: 'verifications' as Section },
  ].filter((item) => item.count > 0), [stats])

  const financePendingByCurrency = useMemo(() => {
    const totals = new Map<string, { topups: number; withdrawals: number; approvedWithdrawals: number }>()
    for (const item of rows.topups ?? []) {
      if (normalizeAdminStatus(item.status) !== 'pending') continue
      const code = text(item.currency) || 'AED'
      const entry = totals.get(code) ?? { topups: 0, withdrawals: 0, approvedWithdrawals: 0 }
      entry.topups += Number(item.amount || 0)
      totals.set(code, entry)
    }
    for (const item of rows.withdrawals ?? []) {
      const status = normalizeAdminStatus(item.status)
      if (status !== 'pending' && status !== 'approved') continue
      const code = text(item.currency) || 'AED'
      const entry = totals.get(code) ?? { topups: 0, withdrawals: 0, approvedWithdrawals: 0 }
      if (status === 'pending') entry.withdrawals += Number(item.amount || 0)
      if (status === 'approved') entry.approvedWithdrawals += Number(item.amount || 0)
      totals.set(code, entry)
    }
    return [...totals.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [rows.topups, rows.withdrawals])

  useEffect(() => {
    if (!notice && !error) return
    const timeout = window.setTimeout(() => { setNotice(''); setError('') }, 3600)
    return () => window.clearTimeout(timeout)
  }, [notice, error])

  const run = async (work: () => Promise<unknown>, success: string) => {
    setBusy(true); setError(''); setNotice('')
    try { await work(); await load(); setError(''); setNotice(success) }
    catch (cause) { setError(errorMessage(cause, 'The action could not be completed.')) }
    finally { setBusy(false) }
  }

  const saveLevelCommission = async (levelName: 'Senior' | 'Master' | 'Expert') => {
    const rate = Number(levelCommissionDrafts[levelName])
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) { setError('Commission rate must be between 0 and 100%.'); return }
    await run(async () => {
      const { error: saveError } = await requireSupabase().from('project_level_settings').update({ commission_rate: rate, updated_at: new Date().toISOString(), updated_by: user?.id ?? null }).eq('level_name', levelName)
      if (saveError) throw saveError
    }, `${levelName} commission rate saved for all three badges.`)
  }

  const saveProperty = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const existingProperty = editingPropertyId ? (rows.properties ?? []).find((item) => text(item.id) === editingPropertyId) : null
    const isNonTrialProperty = editingPropertyId ? Boolean(existingProperty && text(existingProperty.project_level) !== 'Junior Trial') : propertyDraft.project_level !== 'Junior Trial'
    if (isNonTrialProperty) {
      setBusy(true)
      setPropertySaveFeedback('')
      setError('')
      setNotice('')
      try {
        const client = requireSupabase()
        const priceAmount = propertyDraft.price_amount.trim() ? Number(propertyDraft.price_amount) : null
        const percentages = [...new Set(orderPercentagesInput.split(',').map((value) => value.trim()).filter(Boolean).map(Number).filter((value) => Number.isInteger(value) && value >= 0 && value <= 100))].sort((a, b) => a - b)
        const generatedSlug = (propertyDraft.slug.trim() || propertyDraft.name.trim()).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
        const payload = { name: propertyDraft.name.trim(), slug: generatedSlug, location: propertyDraft.location.trim(), description: propertyDraft.description.trim(), price_label: propertyDraft.price_label.trim(), price_amount: priceAmount, order_percentages: percentages, cover_image_url: propertyDraft.cover_image_url.trim() || null, project_level: propertyDraft.project_level, set_number: propertyDraft.project_level === 'Junior Trial' ? 1 : Number(propertyDraft.set_number), sort_order: Number(propertyDraft.sort_order), status: propertyDraft.status, updated_at: new Date().toISOString() }
        if (!payload.name || !payload.slug) throw new Error('Enter a valid property name using letters or numbers.')
        if (payload.price_amount !== null && (!Number.isFinite(payload.price_amount) || payload.price_amount <= 0)) throw new Error('Enter a valid project price greater than zero.')
        if (payload.price_amount !== null && payload.order_percentages.length === 0) throw new Error('Enter at least one whole-number percentage from 0 to 100.')
        if (orderPercentagesInput.split(',').some((value) => value.trim() && (!Number.isInteger(Number(value.trim())) || Number(value.trim()) < 0 || Number(value.trim()) > 100))) throw new Error('Use whole-number percentages from 0 to 100, separated by commas.')
        if (payload.cover_image_url && !payload.cover_image_url.startsWith('https://')) throw new Error('Project image must use a secure HTTPS URL.')
        let savedProperty: Row
        if (editingPropertyId) {
          const { data, error: saveError } = await client.from('properties').update(payload).eq('id', editingPropertyId).select('*').maybeSingle()
          if (saveError) throw saveError
          if (!data) throw new Error('Supabase returned no updated property. Check that this admin account is authorised to edit properties.')
          savedProperty = data as Row
        } else {
          const existingLevelProjects = (rows.properties ?? []).filter((item) => text(item.project_level).trim().toLowerCase() === payload.project_level.trim().toLowerCase())
          if (existingLevelProjects.filter((item) => Number(item.set_number || 1) === payload.set_number).length >= 20) throw new Error(payload.project_level + ' Badge ' + payload.set_number + ' already has 20 projects. Edit an existing project instead.')
          const { data, error: saveError } = await client.from('properties').insert(payload).select('*').single()
          if (saveError) throw saveError
          if (!data) throw new Error('Supabase did not return the newly saved property.')
          savedProperty = data as Row
        }
        setRows((current) => ({ ...current, properties: [savedProperty, ...(current.properties ?? []).filter((item) => text(item.id) !== text(savedProperty.id))] }))
        setEditingPropertyId('')
        setPropertyDraft({ name: '', slug: '', location: 'Muscat, Oman', description: '', price_label: 'Price on request', price_amount: '', order_percentages: [10, 25, 50, 75, 100], cover_image_url: '', project_level: 'Junior Trial', set_number: '1', sort_order: '0', status: 'draft' })
        setOrderPercentagesInput('10, 25, 50, 75, 100')
        setPropertySaveFeedback(payload.status === 'published' ? 'Changes saved successfully. Refresh the customer panel to see the updated property card.' : 'Changes saved as a draft. Publish the property when you want it visible in the customer panel.')
      } catch (cause) {
        setPropertySaveFeedback('Save failed: ' + errorMessage(cause, 'The property could not be saved.'))
      } finally {
        setBusy(false)
      }
      return
    }
    await run(async () => {
      const client = requireSupabase()
      const priceAmount = propertyDraft.price_amount.trim() ? Number(propertyDraft.price_amount) : null
      const percentages = [...new Set(orderPercentagesInput.split(',').map((value) => value.trim()).filter(Boolean).map(Number).filter((value) => Number.isInteger(value) && value >= 0 && value <= 100))].sort((a, b) => a - b)
      const generatedSlug = (propertyDraft.slug.trim() || propertyDraft.name.trim()).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
      const payload = { name: propertyDraft.name.trim(), slug: generatedSlug, location: propertyDraft.location.trim(), description: propertyDraft.description.trim(), price_label: propertyDraft.price_label.trim(), price_amount: priceAmount, order_percentages: percentages, cover_image_url: propertyDraft.cover_image_url.trim() || null, project_level: propertyDraft.project_level, set_number: propertyDraft.project_level === 'Junior Trial' ? 1 : Number(propertyDraft.set_number), sort_order: Number(propertyDraft.sort_order), status: propertyDraft.status, updated_at: new Date().toISOString() }
      if (!payload.name || !payload.slug) throw new Error('Enter a valid property name using letters or numbers.')
      if (payload.price_amount !== null && (!Number.isFinite(payload.price_amount) || payload.price_amount <= 0)) throw new Error('Enter a valid project price greater than zero.')
      if (payload.price_amount !== null && payload.order_percentages.length === 0) throw new Error('Enter at least one whole-number percentage from 0 to 100.')
      if (orderPercentagesInput.split(',').some((value) => value.trim() && (!Number.isInteger(Number(value.trim())) || Number(value.trim()) < 0 || Number(value.trim()) > 100))) throw new Error('Use whole-number percentages from 0 to 100, separated by commas.')
      if (payload.cover_image_url && !/^https:\/\//i.test(payload.cover_image_url)) throw new Error('Project image must use a secure HTTPS URL.')
      if (editingPropertyId) {
        const { data: updated, error: saveError } = await client.from('properties').update(payload).eq('id', editingPropertyId).select('id').maybeSingle()
        if (saveError) throw saveError
        if (!updated?.id) throw new Error('No project was updated. Check that your admin account has permission to edit properties, then refresh the admin panel.')
      } else {
        const existingLevelProjects = (rows.properties ?? []).filter((item) => text(item.project_level).trim().toLowerCase() === payload.project_level.trim().toLowerCase())
        if ((payload.project_level === 'Junior Trial' ? existingLevelProjects.length : existingLevelProjects.filter((item) => Number(item.set_number || 1) === payload.set_number).length) >= 20) throw new Error(payload.project_level === 'Junior Trial' ? 'Junior Trial already has its 20 properties. Edit an existing property instead.' : `${payload.project_level} Badge ${payload.set_number} already has 20 projects. Edit an existing project instead.`)
        const { error: saveError } = await client.from('properties').insert(payload)
        if (saveError) throw saveError
      }
      setEditingPropertyId('')
      setPropertyDraft({ name: '', slug: '', location: 'Muscat, Oman', description: '', price_label: 'Price on request', price_amount: '', order_percentages: [10, 25, 50, 75, 100], cover_image_url: '', project_level: 'Junior Trial', set_number: '1', sort_order: '0', status: 'draft' })
      setOrderPercentagesInput('10, 25, 50, 75, 100')
    }, editingPropertyId ? 'Property changes saved.' : 'Property saved.')
  }

  const saveCustomerProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!profileCustomerId) { setError('Select a customer first.'); return }
    const level = Number(profileLevel)
    if (!Number.isInteger(level) || level < 0) { setError('Membership level must be a whole number of zero or higher.'); return }
    await run(async () => {
      const { error: saveError } = await requireSupabase().from('member_profiles').upsert({
        user_id: profileCustomerId,
        address: profileAddress.trim() || null,
        interest: profileInterest.trim() || null,
        membership_level: level,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' })
      if (saveError) throw saveError
    }, 'Customer profile saved.')
  }

  const saveAnnouncement = async (event: FormEvent<HTMLFormElement>, publish: boolean) => {
    event.preventDefault()
    const heading = announcementDraft.heading.trim()
    const message = announcementDraft.message.trim()
    if (!announcementDraft.user_id) { setError('Search and select a customer first.'); return }
    if (!heading || !message) { setError('Announcement heading and message are required.'); return }
    if (!announcementDraft.starts_at || !Number.isFinite(new Date(announcementDraft.starts_at).getTime())) { setError('Choose a valid announcement start date and time.'); return }
    const startsAt = new Date(announcementDraft.starts_at).toISOString()
    const endsAt = announcementDraft.ends_at ? new Date(announcementDraft.ends_at).toISOString() : null
    if (endsAt && new Date(endsAt).getTime() <= new Date(startsAt).getTime()) { setError('End time must be later than start time.'); return }
    setAnnouncementSaving(true)
    try {
      const client = requireSupabase()
      const { data: created, error: insertError } = await client.from('member_announcements').insert({ heading, message, display_mode: 'popup', status: publish ? 'published' : 'draft', starts_at: startsAt, ends_at: endsAt, created_by: user?.id ?? null }).select('id').single()
      if (insertError) throw insertError
      const { error: recipientError } = await client.from('member_announcement_recipients').insert({ announcement_id: created.id, user_id: announcementDraft.user_id })
      if (recipientError) { await client.from('member_announcements').delete().eq('id', created.id); throw recipientError }
      setAnnouncementDraft({ heading: '', message: '', customerSearch: '', user_id: '', starts_at: '', ends_at: '' })
      setNotice(publish ? 'Announcement published and scheduled for the selected customer.' : 'Announcement saved as a draft.')
      const [{ data: fresh }, { data: freshRecipients }] = await Promise.all([
        client.from('member_announcements').select('*').order('created_at', { ascending: false }).limit(200),
        client.from('member_announcement_recipients').select('*'),
      ])
      setRows((current) => ({ ...current, announcements: fresh ?? [], announcementRecipients: freshRecipients ?? [] }))
    } catch (cause) { setError(errorMessage(cause)) }
    finally { setAnnouncementSaving(false) }
  }

  const updateAnnouncementStatus = async (id: string, status: 'published' | 'paused') => {
    await run(async () => {
      const { error: updateError } = await requireSupabase().from('member_announcements').update({ status, updated_at: new Date().toISOString() }).eq('id', id)
      if (updateError) throw updateError
    }, status === 'published' ? 'Announcement published.' : 'Announcement paused.')
  }

  const sendCustomerNotification = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const userId = notificationDraft.user_id.trim()
    const title = notificationDraft.title.trim()
    const body = notificationDraft.body.trim()
    if (!userId || !title || !body) { setError('Customer ID, title and message are required.'); return }
    if (title.length > 160 || body.length > 4000) { setError('Title must be 160 characters or less and message 4,000 characters or less.'); return }
    await run(async () => {
      const { error: insertError } = await requireSupabase().from('notifications').insert({ user_id: userId, title, body })
      if (insertError) throw insertError
      setNotificationDraft({ user_id: '', title: '', body: '' })
    }, 'Customer notification sent.')
  }

  const saveFortuneAssignment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const amounts = fortuneDraft.rewards.map((value) => Number(value))
    const position = Number(fortuneDraft.position)
    const badgeNumber = Number(fortuneDraft.badge_number)
    if (!fortuneDraft.user_id) { setError('Select a customer first.'); return }
    if (!Number.isInteger(position) || position < 1 || position > 20 || !Number.isInteger(badgeNumber) || badgeNumber < 1 || badgeNumber > 3) { setError('Choose a valid badge and property position.'); return }
    if (amounts.some((amount) => !Number.isFinite(amount) || amount < 0 || amount > 100000)) { setError('Enter three valid reward credit amounts.'); return }
    await run(async () => {
      const { error: insertError } = await requireSupabase().from('fortune_box_assignments').insert({
        user_id: fortuneDraft.user_id, level_name: fortuneDraft.level_name,
        badge_number: badgeNumber, position,
        rewards: amounts.map((amount) => ({ amount, label: `Reward ${amount}` })),
        status: 'active',
        created_by: user?.id,
      })
      if (insertError) throw insertError
      setFortuneDraft({ user_id: '', level_name: 'Senior', badge_number: '1', position: '1', rewards: ['5', '10', '20'] })
    }, 'Fortune Box assignment created.')
  }

  const savePremiumAssignment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const position = Number(premiumDraft.position)
    const badgeNumber = Number(premiumDraft.badge_number)
    const depositAmount = Number(premiumDraft.deposit_amount)
    const commissionPercent = Number(premiumDraft.commission_percent)
    if (!premiumDraft.user_id) { setError('Select a customer first.'); return }
    if (!Number.isInteger(position) || position < 1 || position > 20 || !Number.isInteger(badgeNumber) || badgeNumber < 1 || badgeNumber > 3) { setError('Choose a valid badge and property position.'); return }
    if (!premiumDraft.project_name.trim() || premiumDraft.project_name.trim().length > 160) { setError('Enter a Premium Project name (160 characters maximum).'); return }
    if (!Number.isFinite(depositAmount) || depositAmount <= 0 || depositAmount > 100000000) { setError('Enter a valid deposit amount in OMR.'); return }
    if (!Number.isFinite(commissionPercent) || commissionPercent < 0 || commissionPercent > 100) { setError('Commission must be between 0 and 100 percent.'); return }
    await run(async () => {
      const { error: insertError } = await requireSupabase().from('premium_project_assignments').insert({
        user_id: premiumDraft.user_id, level_name: premiumDraft.level_name, badge_number: badgeNumber,
        position, project_name: premiumDraft.project_name.trim(), deposit_amount: depositAmount,
        commission_percent: commissionPercent, currency: 'OMR', status: 'active', created_by: user?.id,
      })
      if (insertError) throw insertError
      setPremiumDraft({ user_id: '', level_name: 'Senior', badge_number: '1', position: '1', project_name: '', deposit_amount: '', commission_percent: '' })
    }, 'Premium Project assignment created.')
  }

  const setPremiumAssignmentStatus = async (id: string, status: 'completed' | 'cancelled') => {
    await run(async () => {
      const { data, error: updateError } = await requireSupabase()
        .from('premium_project_assignments')
        .update({ status })
        .eq('id', id)
        .in('status', ['active', 'presented', 'accepted'])
        .select('id')
        .maybeSingle()
      if (updateError) throw updateError
      if (!data) throw new Error('This assignment is no longer unresolved. Refresh and check its current status.')
    }, status === 'completed' ? 'Premium Project assignment marked completed.' : 'Premium Project assignment cancelled.')
  }

  const savePromotion = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const title = promotionDraft.title.trim()
    if (!title) { setError('Enter a promotion title.'); return }
    if (title.length > 160 || promotionDraft.description.trim().length > 2000 || promotionDraft.property_slug.trim().length > 180) { setError('Promotion title, description or property reference exceeds the allowed length.'); return }
    if (promotionDraft.image_url.trim() && !/^https:\/\//i.test(promotionDraft.image_url.trim())) { setError('Promotion image must use a secure HTTPS URL.'); return }
    const payload = { ...promotionDraft, title, description: promotionDraft.description.trim(), image_url: promotionDraft.image_url.trim(), property_slug: promotionDraft.property_slug.trim() }
    await run(async () => {
      const query = editingPromotionId
        ? requireSupabase().from('promotions').update({ ...payload, updated_at: new Date().toISOString() }).eq('id', editingPromotionId)
        : requireSupabase().from('promotions').insert(payload)
      const { error: saveError } = await query
      if (saveError) throw saveError
      setEditingPromotionId('')
      setPromotionDraft({ title: '', description: '', image_url: '', property_slug: '', active: false })
    }, editingPromotionId ? 'Promotion changes saved.' : 'Promotion created.')
  }

  const reviewTopup = (id: string, approve: boolean) => run(async () => {
    const { error: rpcError } = await requireSupabase().rpc('admin_review_topup', { p_request_id: id, p_approve: approve, p_admin_note: approve ? 'Approved by administrator' : 'Rejected by administrator' })
    if (rpcError) throw rpcError
  }, approve ? 'Top-up approved and ledger credited.' : 'Top-up rejected.')

  const reviewWithdrawal = (id: string, action: 'approve' | 'reject' | 'pay') => {
    const confirmation = action === 'pay'
      ? 'Confirm that the external bank/payment transfer has already been completed. Only then mark this withdrawal as paid.'
      : action === 'approve'
        ? 'Approve this withdrawal request? This does not transfer money; the external payout must still be completed.'
        : 'Reject this withdrawal request?'
    if (!window.confirm(confirmation)) return
    return run(async () => {
    const note = action === 'pay' ? 'External payout confirmed by administrator' : action === 'approve' ? 'Approved by administrator; external payout still required' : 'Rejected by administrator'
    const { error: rpcError } = await requireSupabase().rpc('admin_review_withdrawal', { p_request_id: id, p_action: action, p_admin_note: note })
    if (rpcError) throw rpcError
    }, action === 'pay' ? 'Withdrawal marked paid in the internal ledger.' : action === 'approve' ? 'Withdrawal approved; no bank transfer was made.' : 'Withdrawal rejected.')
  }

  const addWalletBalance = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const amount = Number(manualWalletDraft.amount)
    if (!manualWalletDraft.user_id || !(rows.users ?? []).some((profile) => profile.id === manualWalletDraft.user_id)) { setError('Select a valid customer account before adding wallet funds.'); return }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) { setError('Enter a wallet credit greater than zero and no more than 100,000,000.'); return }
    if (!manualWalletDraft.description.trim() || manualWalletDraft.description.trim().length > 240) { setError('Enter a transaction description of 1–240 characters.'); return }
    await run(async () => {
      const { error: rpcError } = await requireSupabase().rpc('admin_add_wallet_balance', {
        p_user_id: manualWalletDraft.user_id,
        p_amount: amount,
        p_currency: manualWalletDraft.currency,
        p_description: manualWalletDraft.description,
      })
      if (rpcError) throw rpcError
      setManualWalletDraft({ user_id: '', amount: '', currency: 'OMR', description: 'Balance added by administrator' })
    }, 'Wallet balance added to the customer account.')
  }

  const deductWalletBalance = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const amount = Number(walletDeductionDraft.amount)
    if (!walletDeductionDraft.user_id || !(rows.users ?? []).some((profile) => text(profile.id) === walletDeductionDraft.user_id)) { setError('Select a valid customer account before deducting wallet funds.'); return }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) { setError('Enter a wallet deduction greater than zero and no more than 100,000,000 OMR.'); return }
    if (walletDeductionDraft.reason.trim().length > 240) { setError('Reason must be 240 characters or fewer.'); return }
    const customer = (rows.users ?? []).find((profile) => text(profile.id) === walletDeductionDraft.user_id)
    const balance = (rows.walletTransactions ?? []).filter((item) => text(item.user_id) === walletDeductionDraft.user_id && text(item.currency) === 'OMR' && normalizeAdminStatus(item.status) === 'posted').reduce((total, item) => total + (text(item.direction) === 'credit' ? Number(item.amount || 0) : -Number(item.amount || 0)), 0)
    if (!window.confirm(`Deduct ${money(amount)} from ${text(customer?.full_name) || text(customer?.mobile) || 'this customer'}? Available ledger balance shown: ${money(balance)}. The database will recheck available funds before posting.`)) return
    await run(async () => {
      const { error: rpcError } = await requireSupabase().rpc('admin_deduct_wallet_balance', {
        p_user_id: walletDeductionDraft.user_id,
        p_amount: amount,
        p_currency: 'OMR',
        p_description: walletDeductionDraft.reason.trim() || null,
      })
      if (rpcError) throw rpcError
      setWalletDeductionDraft({ user_id: '', amount: '', reason: '' })
      setWalletDeductionSearch('')
      await load()
    }, 'Wallet amount deducted and recorded in customer transaction history.')
  }

  const addTrialBonus = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const amount = Number(trialBonusDraft.amount)
    if (!trialBonusDraft.user_id || !(rows.users ?? []).some((profile) => profile.id === trialBonusDraft.user_id)) { setError('Select a valid customer account before adding Trial Bonus.'); return }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) { setError('Enter a Trial Bonus amount greater than zero and no more than 100,000,000 OMR.'); return }
    if (!trialBonusDraft.description.trim() || trialBonusDraft.description.trim().length > 240) { setError('Enter a Trial Bonus description of 1–240 characters.'); return }
    await run(async () => {
      const { error: rpcError } = await requireSupabase().rpc('admin_add_trial_bonus', {
        p_user_id: trialBonusDraft.user_id,
        p_amount: amount,
        p_description: trialBonusDraft.description.trim(),
      })
      if (rpcError) throw rpcError
      setTrialBonusDraft({ user_id: '', amount: '', description: 'Trial bonus added by administrator' })
    }, 'Trial Bonus added to the customer Trial Bonus balance.')
  }

  const holdWalletBalance = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const amount = Number(walletHoldDraft.amount)
    if (!walletHoldDraft.user_id || !(rows.users ?? []).some((profile) => profile.id === walletHoldDraft.user_id)) { setError('Select a valid customer account before placing a hold.'); return }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) { setError('Enter a valid hold amount greater than zero.'); return }
    if (!walletHoldDraft.reason.trim() || walletHoldDraft.reason.trim().length > 240) { setError('Enter a hold reason of 1–240 characters.'); return }
    await run(async () => {
      const { error: rpcError } = await requireSupabase().rpc('admin_hold_wallet_balance', {
        p_user_id: walletHoldDraft.user_id, p_amount: amount,
        p_currency: walletHoldDraft.currency, p_reason: walletHoldDraft.reason.trim(),
      })
      if (rpcError) throw rpcError
      setWalletHoldDraft({ user_id: '', amount: '', currency: 'OMR', reason: 'Amount held by administrator' })
    }, 'Customer wallet amount placed on hold. The funds remain in the wallet but cannot be withdrawn.')
  }

  const releaseWalletHold = async (holdId: string, releaseAll = false) => {
    const amountText = releaseAll ? '' : walletHoldReleaseDrafts[holdId]
    const amount = amountText?.trim() ? Number(amountText) : null
    if (amount !== null && (!Number.isFinite(amount) || amount <= 0)) { setError('Enter a valid release amount greater than zero.'); return }
    if (!window.confirm(amount === null ? 'Release the full remaining held amount?' : 'Release ' + amount + ' from this wallet hold?')) return
    await run(async () => {
      const { error: rpcError } = await requireSupabase().rpc('admin_release_wallet_hold', {
        p_hold_id: holdId, p_amount: amount,
      })
      if (rpcError) throw rpcError
      setWalletHoldReleaseDrafts((current) => ({ ...current, [holdId]: '' }))
    }, 'Wallet hold amount released and made available for withdrawal.')
  }

  const creditProfit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    await run(async () => {
      const { error: rpcError } = await requireSupabase().rpc('admin_credit_profit_payout', {
        p_user_id: profitDraft.user_id, p_amount: Number(profitDraft.amount), p_currency: profitDraft.currency,
        p_period_start: profitDraft.period_start, p_period_end: profitDraft.period_end, p_description: profitDraft.description,
      })
      if (rpcError) throw rpcError
      setProfitDraft({ user_id: '', amount: '', currency: 'OMR', period_start: '', period_end: '', description: 'Monthly profit credited to customer wallet' })
    }, 'Profit credited to the customer internal wallet.')
  }

  const createCommission = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const baseAmount = Number(commissionDraft.base_amount)
    if (!commissionDraft.user_id || !commissionDraft.plan_id) { setError('Select a customer and an active commission plan.'); return }
    if (!Number.isFinite(baseAmount) || baseAmount <= 0 || baseAmount > 100000000) { setError('Enter a valid commission base amount.'); return }
    await run(async () => {
      const { error: rpcError } = await requireSupabase().rpc('admin_create_commission', {
        p_user_id: commissionDraft.user_id,
        p_plan_id: commissionDraft.plan_id,
        p_base_amount: baseAmount,
        p_currency: commissionDraft.currency,
        p_commission_type: commissionDraft.commission_type,
        p_source_user_id: commissionDraft.source_user_id || null,
        p_reference: commissionDraft.reference || null,
        p_description: commissionDraft.description || null,
      })
      if (rpcError) throw rpcError
      setCommissionDraft({ user_id: '', plan_id: '', base_amount: '', currency: 'OMR', commission_type: 'referral', source_user_id: '', reference: '', description: '' })
    }, 'Commission calculated from the selected plan rate and added to the pending review queue.')
  }

  const reviewCommission = (id: string, action: 'credit' | 'reject') => run(async () => {
    const { error: rpcError } = await requireSupabase().rpc('admin_review_commission', {
      p_commission_id: id,
      p_action: action,
      p_admin_note: action === 'credit' ? 'Approved and credited by administrator' : 'Rejected by administrator',
    })
    if (rpcError) throw rpcError
  }, action === 'credit' ? 'Commission approved and credited to the internal wallet.' : 'Commission rejected.')

  const reviewInvestmentRequest = async (id: string, action: 'approve' | 'reject') => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { error: rpcError } = await requireSupabase().rpc('admin_review_investment_request', {
        p_request_id: id,
        p_action: action,
        p_admin_note: action === 'approve' ? 'Approved by administrator' : 'Rejected by administrator',
      })
      if (rpcError) throw rpcError
      const message = action === 'approve' ? 'Investment request approved successfully.' : 'Investment request rejected successfully.'
      setNotice(message)
      window.alert(message)
      await load()
    } catch (cause) {
      const message = errorMessage(cause, 'The investment request could not be updated.')
      setError(message)
      window.alert(message)
    } finally {
      setBusy(false)
    }
  }

  const fundProjectOrder = async (id: string) => {
    if (!window.confirm('Complete funding for this approved project order? The customer balance will be handled according to the project level and badge, and any configured commission will be credited to the main OMR wallet.')) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { error: rpcError } = await requireSupabase().rpc('admin_fund_investment_request', { p_request_id: id })
      if (rpcError) throw rpcError
      const message = 'Project order funded. Any applicable commission was credited to the main OMR wallet.'
      setNotice(message)
      window.alert(message)
      await load()
    } catch (cause) {
      const message = errorMessage(cause, 'The project order could not be funded.')
      setError(message)
      window.alert(message)
    } finally {
      setBusy(false)
    }
  }

  const setAccountState = (customerId: string, status: 'active' | 'frozen' | 'blocked') => run(async () => {
    const { error: stateError } = await requireSupabase().from('account_states').upsert({ user_id: customerId, status, reason: status === 'active' ? null : 'Updated by administrator', updated_by: user?.id, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
    if (stateError) throw stateError
  }, `Customer account set to ${status}.`)

  const openIdentityDocument = async (objectPath: string) => {
    try {
      const { data, error: signedUrlError } = await requireSupabase().storage.from('identity-documents').createSignedUrl(objectPath, 60)
      if (signedUrlError) throw signedUrlError
      if (data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not open the private identity document.')
    }
  }

  const updateStatus = (table: string, id: string, patch: Row, success: string) => run(async () => {
    const { error: updateError } = await requireSupabase().from(table).update(patch).eq('id', id)
    if (updateError) throw updateError
  }, success)

  const sendReply = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedThread || !reply.trim() || !user) return
    if (text(selectedSupportThread?.status || 'open').toLowerCase() === 'closed') {
      setError('This conversation is closed. Reopen it before sending another reply.')
      return
    }
    await run(async () => {
      const client = requireSupabase()
      const { error: sendError } = await client.from('support_messages').insert({ thread_id: selectedThread, sender_id: user.id, message: reply.trim() })
      if (sendError) throw sendError
      const { error: threadError } = await client.from('support_threads').update({ updated_at: new Date().toISOString() }).eq('id', selectedThread)
      if (threadError) throw threadError
      setReply('')
      setSupportMessageVersion((version) => version + 1)
    }, 'Reply sent.')
  }

  const changeSupportStatus = async (status: 'open' | 'closed') => {
    if (!selectedThread) return
    const action = status === 'closed' ? 'close' : 'reopen'
    if (!window.confirm(`Are you sure you want to ${action} this support conversation?`)) return
    await run(async () => {
      const { error: updateError } = await requireSupabase()
        .from('support_threads')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', selectedThread)
      if (updateError) throw updateError
    }, status === 'closed' ? 'Support conversation closed.' : 'Support conversation reopened.')
  }

  const savePost = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const title = postDraft.title.trim()
    const slug = postDraft.slug.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    if (!title || !slug) { setError('Enter a journal title and a valid URL slug.'); return }
    if (title.length > 180 || slug.length > 180 || postDraft.category.trim().length > 80 || postDraft.excerpt.trim().length > 500 || postDraft.author_name.trim().length > 120 || postDraft.content.length > 100000) { setError('One or more journal fields exceed their allowed length.'); return }
    if (postDraft.cover_image_url.trim() && !/^https:\/\//i.test(postDraft.cover_image_url.trim())) { setError('Cover image must use a secure HTTPS URL.'); return }
    await run(async () => {
      const payload = { ...postDraft, title, slug, category: postDraft.category.trim(), excerpt: postDraft.excerpt.trim(), author_name: postDraft.author_name.trim(), cover_image_url: postDraft.cover_image_url.trim(), updated_by: user?.id }
      const { error: saveError } = await requireSupabase().from('posts').insert(payload)
      if (saveError) throw saveError
      setPostDraft({ title: '', slug: '', category: 'News', excerpt: '', content: '', cover_image_url: '', author_name: 'Msheireb Properties' })
    }, 'Journal post created as a draft.')
  }

  const assignMemberTask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const userId = taskDraft.user_id.trim()
    const title = taskDraft.title.trim()
    const level = Number(taskDraft.target_level)
    if (!userId || !(rows.users ?? []).some((customer) => customer.id === userId) || !title) { setError('Select a valid customer and enter a task title.'); return }
    if (title.length > 160 || taskDraft.detail.trim().length > 4000) { setError('Task title must be 160 characters or fewer and instructions 4,000 characters or fewer.'); return }
    if (!Number.isInteger(level) || level < 0) { setError('Target level must be a whole number of zero or higher.'); return }
    await run(async () => {
      const { error: insertError } = await requireSupabase().from('member_tasks').insert({
        user_id: userId,
        title,
        detail: taskDraft.detail.trim() || null,
        target_level: level,
        status: 'assigned',
      })
      if (insertError) throw insertError
      setTaskDraft({ user_id: '', title: '', detail: '', target_level: '1' })
    }, 'Task assigned to the customer.')
  }

  const createMembershipPlan = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const level = Number(newPlanDraft.level)
    const minimum = Number(newPlanDraft.minimum_amount)
    const profit = Number(newPlanDraft.profit_percent)
    const commission = Number(newPlanDraft.commission_percent)
    const code = newPlanDraft.code.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '')
    if (!code || !newPlanDraft.name.trim()) { setError('Enter a plan name and unique plan code.'); return }
    if (code.length > 48 || newPlanDraft.name.trim().length > 100) { setError('Plan code must be 48 characters or fewer and plan name 100 characters or fewer.'); return }
    if ((rows.plans ?? []).some((plan) => text(plan.code).trim().toLowerCase() === code)) { setError('That plan code already exists. Choose a different code.'); return }
    if (!Number.isInteger(level) || level < 0 || ![minimum, profit, commission].every(Number.isFinite) || minimum < 0 || profit < 0 || profit > 100 || commission < 0 || commission > 100) {
      setError('Enter a valid level, minimum amount and percentages from 0 to 100.')
      return
    }
    await run(async () => {
      const { error: saveError } = await requireSupabase().from('membership_plans').insert({
        code, level, name: newPlanDraft.name.trim(), minimum_amount: minimum,
        profit_percent: profit, commission_percent: commission, active: newPlanDraft.active,
        updated_at: new Date().toISOString(), updated_by: user?.id,
      })
      if (saveError) throw saveError
      setNewPlanDraft({ code: '', level: '1', name: '', minimum_amount: '0', profit_percent: '0', commission_percent: '0', active: false })
    }, 'Investment plan created.')
  }

  const saveHomeContent = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const draft = homeContentDraft
    void run(async () => {
      if (!draft.title.trim() || !draft.headline.trim() || !draft.highlight.trim() || !draft.content.trim()) throw new Error('Complete the homepage title, heading and introduction before publishing.')
      const content = JSON.stringify({ format: 'msheireb-home-v1', eyebrow: draft.eyebrow.trim(), headline: draft.headline.trim(), highlight: draft.highlight.trim(), intro: draft.content.trim() })
      const { error: saveError } = await requireSupabase().from('site_content').upsert({ slug: 'home', title: draft.title.trim(), content, published: true, updated_by: user?.id, updated_at: new Date().toISOString() }, { onConflict: 'slug' })
      if (saveError) throw saveError
      setRows((current) => ({ ...current, siteContent: [ ...(current.siteContent ?? []).filter((item) => item.slug !== 'home'), { slug: 'home', title: draft.title.trim(), content, published: true, updated_at: new Date().toISOString() } ] }))
    }, 'Homepage content published.')
  }

  const saveSiteContent = (slug: 'about' | 'terms') => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const draft = siteContentDrafts[slug]
    void run(async () => {
      if (!draft.title.trim() || (!draft.content.trim() && (slug !== 'about' || !draft.sections.some((item) => item.header.trim() && item.description.trim())))) throw new Error('Enter a page title and page content before publishing.')
      const savedContent = slug === 'about' ? JSON.stringify({ format: 'msheireb-about-sections-v1', intro: draft.content.trim(), sections: draft.sections.filter((item) => item.header.trim() && item.description.trim()) }) : draft.content.trim()
      const { error: saveError } = await requireSupabase().from('site_content').upsert({
        slug, title: draft.title.trim(), content: savedContent, published: true,
        updated_by: user?.id, updated_at: new Date().toISOString(),
      }, { onConflict: 'slug' })
      if (saveError) throw saveError
      setRows((current) => ({ ...current, siteContent: [ ...(current.siteContent ?? []).filter((item) => item.slug !== slug), { slug, ...draft, content: savedContent, published: true, updated_at: new Date().toISOString() } ] }))
    }, slug === 'about' ? 'About Us page published.' : 'Terms & Conditions page published.')
  }

  const saveTelegramSupport = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const username = telegramUsername.trim().replace(/^@/, '')
    if (username && !/^[A-Za-z0-9_]{5,32}$/.test(username)) { setError('Enter a valid Telegram username (5–32 letters, numbers or underscores), without the @ symbol.'); return }
    await run(async () => {
      const { error: saveError } = await requireSupabase().from('support_settings').upsert({ id: 'default', telegram_username: username || null, updated_by: user?.id, updated_at: new Date().toISOString() }, { onConflict: 'id' })
      if (saveError) throw saveError
    }, 'Telegram support contact saved.')
  }

  const savePaymentDetails = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const fields = [
      ['Bank name', paymentDetailsDraft.bank_name, 120],
      ['Account name', paymentDetailsDraft.account_name, 160],
      ['Account number', paymentDetailsDraft.account_number, 64],
      ['IBAN', paymentDetailsDraft.iban, 64],
      ['SWIFT / BIC', paymentDetailsDraft.swift, 24],
      ['Payment note', paymentDetailsDraft.note, 500],
    ] as const
    const invalidField = fields.find(([, value, limit]) => value.trim().length > limit)
    if (invalidField) { setError(`${invalidField[0]} must be ${invalidField[2]} characters or fewer.`); return }
    if (paymentDetailsDraft.swift.trim() && !/^[A-Za-z0-9]{8}(?:[A-Za-z0-9]{3})?$/.test(paymentDetailsDraft.swift.trim())) { setError('Enter a valid 8- or 11-character SWIFT / BIC code.'); return }
    if (paymentDetailsDraft.iban.trim() && !/^[A-Za-z0-9 ]{15,34}$/.test(paymentDetailsDraft.iban.trim())) { setError('Enter an IBAN containing 15–34 letters, numbers or spaces.'); return }
    await run(async () => {
      const payload = { bank_name: paymentDetailsDraft.bank_name.trim(), account_name: paymentDetailsDraft.account_name.trim(), account_number: paymentDetailsDraft.account_number.trim(), iban: paymentDetailsDraft.iban.trim().replace(/\\s+/g, '').toUpperCase(), swift: paymentDetailsDraft.swift.trim().toUpperCase(), note: paymentDetailsDraft.note.trim(), updated_by: user?.id, updated_at: new Date().toISOString() }
      const existing = rows.paymentDetails?.[0]
      const query = existing?.id ? requireSupabase().from('payment_details').update(payload).eq('id', existing.id) : requireSupabase().from('payment_details').insert(payload)
      const { error: saveError } = await query
      if (saveError) throw saveError
    }, 'Payment instructions saved.')
  }

  const submitOwnerPin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true); setError(''); setNotice('')
    try {
      const client = requireSupabase()
      if (!ownerPinSet) {
        if (!/^\d{4}$/.test(newOwnerPin)) throw new Error('Choose exactly four digits.')
        if (newOwnerPin !== confirmOwnerPin) throw new Error('The two codes do not match.')
        const { error: saveError } = await client.rpc('owner_set_pin', { p_new_pin: newOwnerPin, p_current_pin: null })
        if (saveError) throw saveError
        const { data: verified, error: verifyError } = await client.rpc('owner_verify_pin', { p_pin: newOwnerPin })
        if (verifyError) throw verifyError
        if (!verified) throw new Error('Owner code was saved, but verification did not complete. Please sign in again.')
        setOwnerPinSet(true); setOwnerVerified(true)
        if (user?.id && typeof window !== 'undefined') window.sessionStorage.setItem(`msheireb-owner-verified:${user.id}`, '1')
        const { data: adminDirectory, error: directoryError } = await client.rpc('admin_manage_access', { p_action: 'list', p_email: null, p_user_id: null })
        if (directoryError) throw directoryError
        setRows((current) => ({ ...current, admins: (adminDirectory ?? []) as Row[] }))
        setNewOwnerPin(''); setConfirmOwnerPin('')
        setNotice('Owner security code created. You are now verified for this login.')
      } else {
        const { data: verified, error: verifyError } = await client.rpc('owner_verify_pin', { p_pin: ownerPin })
        if (verifyError) throw verifyError
        if (!verified) throw new Error('Incorrect code. Please try again.')
        setOwnerVerified(true); setOwnerPin('')
        if (user?.id && typeof window !== 'undefined') window.sessionStorage.setItem(`msheireb-owner-verified:${user.id}`, '1')
        const { data: adminDirectory, error: directoryError } = await client.rpc('admin_manage_access', { p_action: 'list', p_email: null, p_user_id: null })
        if (directoryError) throw directoryError
        setRows((current) => ({ ...current, admins: (adminDirectory ?? []) as Row[] }))
        setNotice('Owner access verified.')
      }
    } catch (cause) { setError(errorMessage(cause, 'Owner verification failed.')) }
    finally { setBusy(false) }
  }

  const changeOwnerPin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!/^\d{4}$/.test(newOwnerPin)) { setError('Choose exactly four digits.'); return }
    if (newOwnerPin !== confirmOwnerPin) { setError('The two codes do not match.'); return }
    await run(async () => {
      const { error: saveError } = await requireSupabase().rpc('owner_set_pin', { p_new_pin: newOwnerPin, p_current_pin: currentOwnerPin })
      if (saveError) throw saveError
      setNewOwnerPin(''); setConfirmOwnerPin(''); setCurrentOwnerPin('')
    }, 'Owner security code changed.')
  }

  const signOut = async () => {
    if (user?.id && typeof window !== 'undefined') window.sessionStorage.removeItem(`msheireb-owner-verified:${user.id}`)
    await requireSupabase().auth.signOut()
    setUser(null); setAuthorized(false); setOwnerVerified(false); setAdminRole('')
  }

  return (
    <div className="dashboard-typography min-h-screen bg-slate-50 text-slate-900">
      <WorkspaceSidebar mode="admin" active={section} isOwner={adminRole === 'owner'} onSelect={(id) => setSection(id as Section)} />
      <SiteHeader hideMenuButton />
      <main id="main" className="pb-20 pt-28 sm:pt-36 lg:ml-64">
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-7">
          <header className="mb-7 flex flex-col gap-4 rounded-xl border border-[#b9a16a]/45 bg-[#123c2d] p-6 text-white shadow-sm sm:flex-row sm:items-end sm:justify-between">
            <div><p className="eyebrow text-brass">Private workspace</p><h1 className="display mt-3 text-3xl sm:text-4xl">Administration</h1><p className="mt-2 text-sm text-ink-soft">Msheireb Properties · Secure Supabase workspace</p></div>
            <div className="flex gap-3"><Link to="/dashboard" className={softButton}>Customer view <ArrowRight /></Link>{user ? <button type="button" onClick={signOut} className={softButton}>Sign out</button> : null}</div>
          </header>

          {checking ? <div className="border border-border bg-card p-10 text-center text-sm text-ink-soft">Checking administrator access…</div> : null}
          {!checking && !authorized ? (user ? <section className="max-w-2xl border border-border bg-card p-8 sm:p-12"><p className="eyebrow text-brass">Administrator access</p><h2 className="display mt-4 text-2xl">This account is not an administrator.</h2><p className="mt-3 text-sm leading-7 text-ink-soft">Please sign out and use an approved administrator account. Admin access is granted only by the site owner.</p><button type="button" onClick={signOut} className={buttonClass + ' mt-6'}>Sign out</button></section> : <section className="mx-auto grid w-full max-w-xl gap-6 border border-border bg-card p-6 sm:p-10"><div><p className="eyebrow text-brass">Private workspace</p><h2 className="display mt-3 text-3xl">Administrator login</h2><p className="mt-3 text-sm leading-7 text-ink-soft">Sign in with your approved administrator phone number and password.</p></div><AuthPanel mode="login" adminOnly /></section>) : null}
           {notice || error ? <div className={error ? 'admin-action-toast admin-action-toast-error' : 'admin-action-toast admin-action-toast-success'} role={error ? 'alert' : 'status'} aria-live="assertive"><span className="admin-action-toast-icon" aria-hidden="true">{error ? '!' : '✓'}</span><span className="min-w-0 flex-1">{error || notice}</span><button type="button" className="admin-action-toast-close" aria-label="Dismiss notification" onClick={() => { setNotice(''); setError('') }}>×</button></div> : null}


          {authorized && adminRole === 'owner' && !ownerVerified ? <section className="mx-auto max-w-xl border border-border bg-card p-8 sm:p-10"><p className="eyebrow text-brass">Owner security</p><h2 className="display mt-4 text-2xl">{ownerPinSet ? 'Enter your owner code' : 'Create your owner code'}</h2><p className="mt-3 text-sm leading-7 text-ink-soft">{ownerPinSet ? 'Enter your private four-digit code to unlock the owner workspace. Administrators do not need this code.' : 'Create a private four-digit code. You will enter it whenever you sign in to the owner workspace. Do not share it with administrators.'}</p><form onSubmit={submitOwnerPin} className="mt-6 grid gap-4">{ownerPinSet ? <input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{4}" maxLength={4} type="password" className={inputClass} placeholder="Four-digit owner code" value={ownerPin} onChange={(e) => setOwnerPin(e.target.value.replace(/\D/g, '').slice(0, 4))} /> : <><input required inputMode="numeric" pattern="[0-9]{4}" maxLength={4} type="password" className={inputClass} placeholder="Create four-digit code" value={newOwnerPin} onChange={(e) => setNewOwnerPin(e.target.value.replace(/\D/g, '').slice(0, 4))} /><input required inputMode="numeric" pattern="[0-9]{4}" maxLength={4} type="password" className={inputClass} placeholder="Confirm four-digit code" value={confirmOwnerPin} onChange={(e) => setConfirmOwnerPin(e.target.value.replace(/\D/g, '').slice(0, 4))} /></>}{error ? <p role="alert" className="border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">{error}</p> : null}<button disabled={busy} className={buttonClass}>{busy ? 'Please wait…' : ownerPinSet ? 'Verify owner code' : 'Create owner code'} <ArrowRight /></button></form></section> : null}
          {authorized && (adminRole !== 'owner' || ownerVerified) ? <>
{section === 'overview' ? <section>
              <div className="mb-5"><h1 className="display text-2xl">Dashboard</h1><p className="mt-1 text-sm text-ink-soft">A simple overview of your projects, customers and pending actions.</p></div>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {[
                  ['Today’s Revenue', (rows.todayCommissionRevenue ?? []).length
                    ? (rows.todayCommissionRevenue ?? []).map((item) => money(item.total_amount, text(item.currency) || 'OMR')).join(' · ')
                    : money(0, 'OMR')],
                  ['Published projects', stats.properties],
                  ['Customers', stats.customers],
                  ['Pending cashouts', stats.pending],
                  ['Commissions to review', stats.pendingCommissionReviews],
                  ['Identity checks', stats.pendingIdentityReviews],
                ].map(([label, value]) => <div key={label} className="rounded-xl border border-slate-200 border-t-2 border-t-[#c5a45d] bg-white p-5 shadow-sm"><p className="eyebrow text-[0.5rem] text-slate-500">{label}</p><p className="display mt-3 text-3xl">{value}</p></div>)}
              </div>
            </section> : null}
            {section === 'properties' ? <section className="grid gap-6">
              <div className="border border-brass/40 bg-card p-5">
                <h2 className="display text-xl">Customer-specific level access</h2>
                <p className="mt-2 text-xs leading-5 text-ink-soft">Level access is controlled separately for each customer. Select a customer below in Customers, then unlock only the level they have completed. This does not unlock the level for other customers.</p>
              </div>
              <section className="grid gap-4 border border-brass/40 bg-card p-5"><div><h2 className="display text-xl">Level commission rates</h2><p className="mt-1 text-xs leading-5 text-ink-soft">One rate applies to every property in that level, across Badge 1, Badge 2 and Badge 3. Junior Trial keeps its existing separate commission settings.</p></div><div className="grid gap-3 sm:grid-cols-3">{(['Senior', 'Master', 'Expert'] as const).map((levelName) => <form key={levelName} className="grid gap-2 border border-border p-3" onSubmit={(event) => { event.preventDefault(); void saveLevelCommission(levelName) }}><label className="grid gap-1 text-xs text-ink-soft">{levelName} commission (%)<input required type="number" min="0" max="100" step="0.0001" className={inputClass} value={levelCommissionDrafts[levelName] ?? ''} onChange={(event) => setLevelCommissionDrafts((current) => ({ ...current, [levelName]: event.target.value }))} placeholder="e.g. 0.15" /></label><p className="text-[10px] text-ink-soft">Same rate for all 3 badges</p><button type="submit" disabled={busy || levelCommissionDrafts[levelName] === ''} className={softButton}>Save {levelName} rate</button></form>)}</div></section>
              <section className="grid gap-6 xl:grid-cols-[minmax(18rem,0.8fr)_1.2fr]">
              <form id="property-editor" onSubmit={saveProperty} className="h-fit border border-border bg-card p-6"><h2 className="display text-xl">{editingPropertyId ? 'Edit property' : 'Add property'}</h2><div className="mt-5 grid gap-3">
                <input className={inputClass} required placeholder="Property name" value={propertyDraft.name} onChange={(e) => setPropertyDraft({ ...propertyDraft, name: e.target.value, slug: propertyDraft.slug || e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '-') })} />
                <input className={inputClass} placeholder="Location" value={propertyDraft.location} onChange={(e) => setPropertyDraft({ ...propertyDraft, location: e.target.value })} />
                <input className={inputClass} placeholder="Price label (e.g. From OMR 50,000)" value={propertyDraft.price_label} onChange={(e) => setPropertyDraft({ ...propertyDraft, price_label: e.target.value })} />
                <label className="grid gap-1 text-xs text-ink-soft">Project value (OMR)<input className={inputClass} type="number" min="0.01" step="0.01" placeholder="Enter confirmed numeric price in OMR" value={propertyDraft.price_amount} onChange={(e) => setPropertyDraft({ ...propertyDraft, price_amount: e.target.value })} /></label>
                {propertyDraft.project_level === 'Junior Trial' ? <><label className="grid gap-1 text-xs text-ink-soft">Commission percentage options (comma-separated, 0–100)<input className={inputClass} inputMode="numeric" placeholder="Example: 5, 15, 30, 60, 100" value={orderPercentagesInput} onChange={(e) => setOrderPercentagesInput(e.target.value)} /></label><p className="text-[0.68rem] text-ink-soft">Junior Trial commission remains configured separately for each property.</p></> : <p className="text-xs text-ink-soft">Commission is controlled by the {propertyDraft.project_level} level rate above and is shared by all three badges.</p>}
                <input className={inputClass} placeholder="Cover image URL" value={propertyDraft.cover_image_url} onChange={(e) => setPropertyDraft({ ...propertyDraft, cover_image_url: e.target.value })} />
                 <select className={inputClass} aria-label="Project level" value={propertyDraft.project_level} onChange={(e) => setPropertyDraft({ ...propertyDraft, project_level: e.target.value, set_number: e.target.value === 'Junior Trial' ? '1' : propertyDraft.set_number })}><option>Junior Trial</option><option>Senior</option><option>Master</option><option>Expert</option></select>
                 {propertyDraft.project_level !== 'Junior Trial' ? <select className={inputClass} aria-label="Project badge set" value={propertyDraft.set_number} onChange={(e) => setPropertyDraft({ ...propertyDraft, set_number: e.target.value })}><option value="1">Badge 1</option><option value="2">Badge 2</option><option value="3">Badge 3</option></select> : <p className="text-xs text-ink-soft">Junior Trial contains 20 properties in one progression. No badge sets.</p>}
                 <input className={inputClass} type="number" min="0" step="1" aria-label="Project display order" placeholder="Display order" value={propertyDraft.sort_order} onChange={(e) => setPropertyDraft({ ...propertyDraft, sort_order: e.target.value })} />
                <textarea className={inputClass} rows={4} placeholder="Description" value={propertyDraft.description} onChange={(e) => setPropertyDraft({ ...propertyDraft, description: e.target.value })} />
                <select className={inputClass} value={propertyDraft.status} onChange={(e) => setPropertyDraft({ ...propertyDraft, status: e.target.value })}><option value="draft">Draft</option><option value="published">Published</option></select>
                <div className="flex flex-wrap gap-2">{propertySaveFeedback ? <p role={propertySaveFeedback.startsWith('Save failed:') ? 'alert' : 'status'} aria-live="polite" className={propertySaveFeedback.startsWith('Save failed:') ? 'text-sm text-destructive' : 'text-sm text-emerald-700'}>{propertySaveFeedback}</p> : null}<button type="submit" disabled={busy} className={buttonClass + ' cta-sheen property-save-button'}>{busy ? 'Saving property…' : editingPropertyId ? 'Save changes' : 'Save property'} <ArrowRight /></button>{editingPropertyId ? <button type="button" disabled={busy} className={softButton} onClick={() => { setEditingPropertyId(''); setOrderPercentagesInput('10, 25, 50, 75, 100'); setPropertyDraft({ name: '', slug: '', location: 'Muscat, Oman', description: '', price_label: 'Price on request', price_amount: '', order_percentages: [10, 25, 50, 75, 100], cover_image_url: '', project_level: 'Junior Trial', set_number: '1', sort_order: '0', status: 'draft' }) }}>Cancel edit</button> : null}</div>
              </div></form>
              <div className="border border-border bg-card"><div className="grid gap-4 border-b border-border px-5 py-4"><div><h2 className="display text-xl">Property catalogue</h2><p className="mt-1 text-xs text-ink-soft">{propertyCatalogueLevel} · Showing {filteredProperties.length} of 20 properties</p></div><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{['Junior Trial','Senior','Master','Expert'].map((levelName) => { const count = Math.min(20, (rows.properties ?? []).filter((item) => text(item.project_level).trim().toLowerCase() === levelName.toLowerCase() && (levelName === 'Junior Trial' ? Number(item.set_number || 1) === 1 && normalizeAdminStatus(item.status || 'draft') === 'published' : Number(item.set_number || 1) === propertyCatalogueSet)).length); return <button key={levelName} type="button" onClick={() => { setPropertyCatalogueLevel(levelName); setPropertyStatusFilter('all') }} className={propertyCatalogueLevel === levelName ? buttonClass + ' w-full' : softButton + ' w-full'}>{levelName}<span className="ml-1 opacity-75">({count}/20)</span></button> })}</div>{propertyCatalogueLevel !== 'Junior Trial' ? <div className="grid grid-cols-3 gap-2">{[1,2,3].map((setNumber) => <button key={setNumber} type="button" onClick={() => { setPropertyCatalogueSet(setNumber); setEditingPropertyId(''); setPropertyDraft((current) => ({ ...current, set_number: String(setNumber) })) }} className={propertyCatalogueSet === setNumber ? buttonClass + ' w-full' : softButton + ' w-full'}>Badge {setNumber}</button>)}</div> : null}<div className="grid gap-2 sm:grid-cols-[1fr_auto]"><input aria-label="Search properties" className={inputClass} value={propertySearch} onChange={(event) => setPropertySearch(event.target.value)} placeholder="Name, location, slug or price" /><div className="flex gap-2">{propertyCatalogueLevel === 'Junior Trial' ? <span className="self-center text-xs text-ink-soft">Published properties only</span> : <select aria-label="Filter property status" className={inputClass} value={propertyStatusFilter} onChange={(event) => setPropertyStatusFilter(event.target.value)}><option value="all">All statuses</option><option value="published">Published</option><option value="draft">Draft</option></select>}<button type="button" className={softButton} onClick={() => { setPropertySearch(""); setPropertyStatusFilter("all") }}>Clear</button></div></div><div className="divide-y divide-border">{filteredProperties.map((item) => <div key={item.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"><div><b className="text-sm">{text(item.name)}</b><p className="mt-1 text-xs text-ink-soft">{text(item.location)} · {text(item.price_label)} · {item.price_amount ? money(item.price_amount, 'OMR') : 'No numeric price'} · {text(item.project_level) || 'Unassigned'}{text(item.project_level) === 'Junior Trial' ? '' : ' · Badge ' + text(item.set_number || 1)} · Order {text(item.sort_order || 0)}</p>{text(item.project_level) === 'Junior Trial' ? <p className="mt-1 text-[0.65rem] text-ink-soft">Junior Trial commission options: {(Array.isArray(item.order_percentages) ? item.order_percentages : [10,25,50,75,100]).join('% · ')}%</p> : <p className="mt-1 text-[0.65rem] text-ink-soft">Level commission: {text((rows.levelSettings ?? []).find((setting) => text(setting.level_name) === text(item.project_level))?.commission_rate) || 'Set by admin'}%</p>}<p className="mt-1 text-[0.65rem] text-ink-soft">{text(item.slug)}</p></div><div className="flex flex-wrap gap-2"><span className="eyebrow self-center text-[0.48rem] text-brass">{text(item.status)}</span><button disabled={busy} className={softButton} onClick={() => { setEditingPropertyId(text(item.id)); setOrderPercentagesInput((Array.isArray(item.order_percentages) && item.order_percentages.length ? item.order_percentages : [10,25,50,75,100]).join(', ')); setPropertyDraft({ name: text(item.name), slug: text(item.slug), location: text(item.location), description: text(item.description), price_label: text(item.price_label), price_amount: item.price_amount == null ? '' : text(item.price_amount), order_percentages: Array.isArray(item.order_percentages) ? item.order_percentages.map(Number) : [10,25,50,75,100], cover_image_url: text(item.cover_image_url), project_level: text(item.project_level) || 'Junior Trial', set_number: text(item.project_level) === 'Junior Trial' ? '1' : text(item.set_number || 1), sort_order: text(item.sort_order) || '0', status: text(item.status) }); setError(''); setNotice('Project loaded into the editor. Scroll to the project form to make your changes.'); document.getElementById('property-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}>Edit</button><button disabled={busy} type="button" className={softButton} onClick={() => { setEditingPropertyId(text(item.id)); setOrderPercentagesInput((Array.isArray(item.order_percentages) && item.order_percentages.length ? item.order_percentages : [10,25,50,75,100]).join(', ')); setPropertyDraft({ name: text(item.name), slug: text(item.slug), location: text(item.location), description: text(item.description), price_label: text(item.price_label), price_amount: item.price_amount == null ? '' : text(item.price_amount), order_percentages: Array.isArray(item.order_percentages) ? item.order_percentages.map(Number) : [10,25,50,75,100], cover_image_url: text(item.cover_image_url), project_level: text(item.project_level) || 'Junior Trial', set_number: text(item.project_level) === 'Junior Trial' ? '1' : text(item.set_number || 1), sort_order: text(item.sort_order) || '0', status: text(item.status) }); setError(''); setNotice(text(item.project_level) === 'Junior Trial' ? 'Set the confirmed price and Junior Trial commission options, then save.' : 'Set the confirmed price. Commission is controlled by the level rate above.'); document.getElementById('property-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}>Set price</button>{item.status !== 'published' ? <button disabled={busy} onClick={() => updateStatus('properties', text(item.id), { status: 'published', updated_at: new Date().toISOString() }, 'Property published.')} className={softButton}>Publish</button> : <button disabled={busy} onClick={() => updateStatus('properties', text(item.id), { status: 'draft', updated_at: new Date().toISOString() }, 'Property moved to draft.')} className={softButton}>Unpublish</button>}</div></div>)}{!filteredProperties.length ? <p className="p-6 text-sm text-ink-soft">{(rows.properties ?? []).length ? 'No properties match these filters.' : 'No properties yet.'}</p> : null}</div></div></div>
              </section>
            </section> : null}

            {section === 'enquiries' ? <section className="grid gap-4"><div className="grid gap-3 border border-border bg-card p-4 sm:grid-cols-2 xl:grid-cols-4"><input aria-label="Search enquiries" className={inputClass} value={enquirySearch} onChange={(event) => setEnquirySearch(event.target.value)} placeholder="Name, phone, email, property or message" /><select aria-label="Filter enquiry status" className={inputClass} value={enquiryStatus} onChange={(event) => setEnquiryStatus(event.target.value)}><option value="all">All statuses</option><option value="new">New</option><option value="contacted">Contacted</option><option value="closed">Closed</option></select><input aria-label="Enquiries from date" type="date" className={inputClass} value={enquiryFromDate} onChange={(event) => setEnquiryFromDate(event.target.value)} /><input aria-label="Enquiries to date" type="date" min={enquiryFromDate || undefined} className={inputClass} value={enquiryToDate} onChange={(event) => setEnquiryToDate(event.target.value)} /><div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2 xl:col-span-4"><p className="text-xs text-ink-soft">Showing {filteredEnquiries.length} of {(rows.enquiries ?? []).length} enquiries · New: {(rows.enquiries ?? []).filter((item) => ['new','submitted','pending'].includes(normalizeAdminStatus(item.status || 'new'))).length} · Contacted: {(rows.enquiries ?? []).filter((item) => ['contacted','in_progress','follow_up'].includes(normalizeAdminStatus(item.status))).length} · Closed: {(rows.enquiries ?? []).filter((item) => ['closed','resolved','complete','completed'].includes(normalizeAdminStatus(item.status))).length}</p><button type="button" className={softButton} onClick={() => { setEnquirySearch(''); setEnquiryStatus('all'); setEnquiryFromDate(''); setEnquiryToDate(''); setSelectedEnquiryId('') }}>Clear filters</button></div></div>{selectedEnquiry ? <section className="grid gap-4 border border-brass/40 bg-card p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="eyebrow text-[0.5rem] text-brass">Selected enquiry · {text(selectedEnquiry.status || 'new')}</p><h2 className="display mt-1 text-xl">{text(selectedEnquiry.full_name) || 'Customer enquiry'}</h2><p className="mt-1 text-xs text-ink-soft">{text(selectedEnquiry.property_name)} · Received {date(selectedEnquiry.created_at)}</p></div><button type="button" className={softButton} onClick={() => setSelectedEnquiryId('')}>Close details</button></div><div className="grid gap-3 sm:grid-cols-2"><div className="border border-border p-3"><p className="eyebrow text-[0.48rem] text-ink-soft">Phone</p><p className="mt-1 break-all text-sm">{text(selectedEnquiry.mobile) || 'Not provided'}</p></div><div className="border border-border p-3"><p className="eyebrow text-[0.48rem] text-ink-soft">Email</p><p className="mt-1 break-all text-sm">{text(selectedEnquiry.email) || 'Not provided'}</p></div></div><div><p className="eyebrow text-[0.48rem] text-ink-soft">Customer message</p><p className="mt-2 whitespace-pre-wrap text-sm leading-6">{text(selectedEnquiry.message) || 'No message provided.'}</p></div><div className="flex flex-wrap gap-2">{text(selectedEnquiry.mobile) ? <a className={softButton} href={'tel:' + text(selectedEnquiry.mobile).replace(/[^+\\d]/g, '')}>Call customer</a> : null}{text(selectedEnquiry.email) ? <a className={softButton} href={'mailto:' + text(selectedEnquiry.email) + '?subject=' + encodeURIComponent('Your enquiry to Msheireb Properties')}>Email customer</a> : null}{selectedEnquiry.status !== 'contacted' ? <button type="button" disabled={busy} className={softButton} onClick={() => updateStatus('enquiries', text(selectedEnquiry.id), { status: 'contacted' }, 'Enquiry marked contacted.')}>Mark contacted</button> : null}{selectedEnquiry.status !== 'closed' ? <button type="button" disabled={busy} className={softButton} onClick={() => updateStatus('enquiries', text(selectedEnquiry.id), { status: 'closed' }, 'Enquiry closed.')}>Close enquiry</button> : null}</div><p className="text-[0.65rem] text-ink-soft">Follow-up actions open your phone or email app. Enquiry status is saved; private follow-up notes are not stored.</p></section> : null}<DataTable profiles={rows.users ?? []} title="Customer enquiries" rows={filteredEnquiries} columns={['full_name','mobile','email','property_name','message','status','created_at']} render={(item) => { const phone = text(item.mobile).replace(/[^+\\d]/g, ''); const email = text(item.email); const subject = encodeURIComponent('Your enquiry to Msheireb Properties'); const body = encodeURIComponent('Hello ' + (text(item.full_name) || 'there') + ',\\n\\nThank you for your enquiry about ' + (text(item.property_name) || 'our properties') + '. Our team would be happy to assist you.\\n\\nMsheireb Properties'); return <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-ink-soft">{text(item.status || 'new')}</span><button type="button" className={softButton} onClick={() => setSelectedEnquiryId(text(item.id))}>View details</button>{phone ? <a className={softButton} href={'tel:' + phone}>Call customer</a> : null}{email ? <a className={softButton} href={'mailto:' + email + '?subject=' + subject + '&body=' + body}>Email follow-up</a> : null}<button className={softButton} disabled={busy || item.status === 'contacted'} onClick={() => updateStatus('enquiries', text(item.id), { status: 'contacted' }, 'Enquiry marked contacted.')}>Mark contacted</button><button className={softButton} disabled={busy || item.status === 'closed'} onClick={() => updateStatus('enquiries', text(item.id), { status: 'closed' }, 'Enquiry closed.')}>Close</button></div> }} /></section> : null}

            {section === 'repeatTasks' ? <section className="grid max-w-3xl gap-5">
              <div><h2 className="display text-2xl">Repeat Customer Tasks</h2><p className="mt-1 text-sm text-ink-soft">Start a fresh property task cycle for a customer who has completed all 60 properties in a level. Previous orders and financial records remain unchanged.</p></div>
              <section className="grid gap-3 border border-border bg-card p-5">
                <label className="grid gap-2 text-xs text-ink-soft">Search customer by 4-digit ID
                  <input aria-label="Search customer for repeat tasks" inputMode="numeric" autoComplete="off" maxLength={4} className={inputClass} value={repeatTaskCustomerSearch} onChange={(event) => { setRepeatTaskCustomerSearch(event.target.value.replace(/\D/g, '').slice(0, 4)); }} placeholder="Enter 4-digit customer ID" />
                </label>
                {repeatTaskCustomerSearch.length === 4 ? (() => {
                  const customer = (rows.users ?? []).find((item) => customerNumber(item.id) === repeatTaskCustomerSearch)
                  if (!customer) return <p className="text-sm text-destructive">No customer found with this ID.</p>
                  return <div className="grid gap-3">
                    <div className="border border-brass/40 bg-brass/5 p-3 text-sm"><strong>{customerLabel(customer.id)}</strong><p className="mt-1 text-xs text-ink-soft">Customer ID {repeatTaskCustomerSearch}</p></div>
                    <label className="grid gap-2 text-xs text-ink-soft">Level to repeat
                      <select className={inputClass} value={repeatTaskLevel} onChange={(event) => setRepeatTaskLevel(event.target.value)}><option>Senior</option><option>Master</option><option>Expert</option></select>
                    </label>
                    <p className="text-xs leading-5 text-ink-soft">Only the selected level's task progress and badge unlock progress will restart. Wallet, commissions, revenue, deposits, withdrawals, orders, and transaction history will not be edited.</p>
                    <button type="button" disabled={busy} className={buttonClass} onClick={() => {
                      if (!window.confirm('Start a new ' + repeatTaskLevel + ' task cycle for customer ' + repeatTaskCustomerSearch + '? Previous financial and order records will be preserved.')) return
                      void run(async () => {
                        const { data, error: repeatError } = await requireSupabase().rpc('admin_repeat_customer_level_tasks', { p_user_id: customer.id, p_level_name: repeatTaskLevel })
                        if (repeatError) throw repeatError
                        setNotice(repeatTaskLevel + ' tasks restarted for customer ' + repeatTaskCustomerSearch + ' (cycle ' + text(data) + ').')
                      }, repeatTaskLevel + ' tasks restarted for customer ' + repeatTaskCustomerSearch + '.')
                    }}>Start level tasks again</button>
                  </div>
                })() : <p className="border border-dashed border-border p-5 text-center text-sm text-ink-soft">Enter the full 4-digit customer ID to continue.</p>}
              </section>
            </section> : null}
            {section === 'announcements' ? <section className="grid max-w-4xl gap-5"><div><h2 className="display text-2xl">Customer announcements</h2><p className="mt-1 text-sm text-ink-soft">Publish a scheduled popup for one selected customer. Dashboard access remains blocked until the end time.</p></div><form onSubmit={(event) => void saveAnnouncement(event, true)} className="grid gap-4 border border-border bg-card p-5"><div className="grid gap-2"><label className="text-xs font-semibold">Search customer</label><input inputMode="numeric" autoComplete="off" maxLength={4} className={inputClass} placeholder="Enter 4-digit customer ID" value={announcementDraft.customerSearch} onChange={(event) => { const value = event.target.value.replace(/\\D/g, '').slice(0,4); const match = (rows.users ?? []).find((item) => String(item.member_code ?? '').padStart(4,'0') === value); setAnnouncementDraft((current) => ({ ...current, customerSearch: value, user_id: match?.id ?? '' })) }} /><p className="text-xs text-ink-soft">{announcementDraft.user_id ? (() => { const item = (rows.users ?? []).find((customer) => customer.id === announcementDraft.user_id); return `${text(item?.full_name) || text(item?.mobile) || 'Customer'} · ID ${announcementDraft.customerSearch}` })() : 'Enter a customer ID to select the recipient.'}</p></div><div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-2 text-xs font-semibold">Heading<input required maxLength={160} className={inputClass} placeholder="A short, clear heading" value={announcementDraft.heading} onChange={(event) => setAnnouncementDraft((current) => ({ ...current, heading: event.target.value }))} /></label><label className="grid gap-2 text-xs font-semibold">Show as<select className={inputClass} value="popup" disabled><option value="popup">Popup</option></select></label></div><label className="grid gap-2 text-xs font-semibold">Message<textarea required rows={5} maxLength={12000} className={inputClass} placeholder="Write the announcement message" value={announcementDraft.message} onChange={(event) => setAnnouncementDraft((current) => ({ ...current, message: event.target.value }))} /></label><div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-2 text-xs font-semibold">Start<input required type="datetime-local" className={inputClass} value={announcementDraft.starts_at} onChange={(event) => setAnnouncementDraft((current) => ({ ...current, starts_at: event.target.value }))} /></label><label className="grid gap-2 text-xs font-semibold">End (optional)<input type="datetime-local" min={announcementDraft.starts_at || undefined} className={inputClass} value={announcementDraft.ends_at} onChange={(event) => setAnnouncementDraft((current) => ({ ...current, ends_at: event.target.value }))} /></label></div><p className="text-xs leading-5 text-ink-soft">While the announcement is active, the selected customer cannot enter dashboard pages. Leaving the end time blank keeps access blocked until an administrator pauses the announcement.</p><div className="flex flex-wrap justify-end gap-2"><button type="button" className={softButton} onClick={() => setAnnouncementDraft({ heading: '', message: '', customerSearch: '', user_id: '', starts_at: '', ends_at: '' })}>Cancel</button><button type="button" disabled={announcementSaving} className={softButton} onClick={(event) => { const form = (event.currentTarget as HTMLButtonElement).form; if (form) void saveAnnouncement({ preventDefault: () => {}, currentTarget: form } as FormEvent<HTMLFormElement>, false) }}>Save draft</button><button type="submit" disabled={announcementSaving} className={buttonClass}>{announcementSaving ? 'Publishing…' : 'Publish now'}</button></div></form><div className="grid gap-3">{(rows.announcements ?? []).map((item) => { const recipient = (rows.announcementRecipients ?? []).find((entry) => entry.announcement_id === item.id); const profile = (rows.users ?? []).find((entry) => entry.id === recipient?.user_id); return <article key={item.id} className="grid gap-2 border border-border bg-card p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="eyebrow text-[0.5rem] text-brass">{text(item.status).toUpperCase()}</p><h3 className="display mt-1 text-lg">{text(item.heading)}</h3><p className="mt-1 text-xs text-ink-soft">Customer {String(profile?.member_code ?? '—').padStart(4,'0')} · Starts {date(item.starts_at)} · Ends {item.ends_at ? date(item.ends_at) : 'No end time'}</p></div><div className="flex gap-2">{item.status === 'paused' ? <button type="button" className={softButton} onClick={() => void updateAnnouncementStatus(item.id, 'published')}>Publish</button> : item.status === 'published' ? <button type="button" className={softButton} onClick={() => void updateAnnouncementStatus(item.id, 'paused')}>Pause</button> : null}</div></div><p className="whitespace-pre-wrap text-sm text-ink-soft">{text(item.message)}</p></article> })}{!(rows.announcements ?? []).length ? <p className="border border-dashed border-border p-5 text-sm text-ink-soft">No announcements yet.</p> : null}</div></section> : null}

            {section === 'badges' ? <section className="grid gap-4"><form onSubmit={addTrialBonus} className="grid gap-3 border border-brass/40 bg-card p-5"><div><h3 className="display text-lg">Add Junior Trial Bonus</h3><p className="mt-1 text-xs leading-5 text-ink-soft">This is a separate OMR balance used only for Junior Trial property orders. It does not add money to the main wallet.</p></div><div className="grid gap-3 sm:grid-cols-3"><select required className={inputClass} value={trialBonusDraft.user_id} onChange={(event) => setTrialBonusDraft({ ...trialBonusDraft, user_id: event.target.value })}><option value="">Select customer</option>{(rows.users ?? []).map((customer) => <option key={text(customer.id)} value={text(customer.id)}>{customerLabel(customer.id)} · {customerNumber(customer.id)}</option>)}</select><input required type="number" min="0.01" max="100000000" step="0.01" className={inputClass} placeholder="Amount (OMR)" value={trialBonusDraft.amount} onChange={(event) => setTrialBonusDraft({ ...trialBonusDraft, amount: event.target.value })} /><input required maxLength={240} className={inputClass} placeholder="Reason / description" value={trialBonusDraft.description} onChange={(event) => setTrialBonusDraft({ ...trialBonusDraft, description: event.target.value })} /></div><button disabled={busy || !trialBonusDraft.user_id || !trialBonusDraft.amount} className={buttonClass}>Add Trial Bonus <ArrowRight /></button></form><section className="grid gap-3 border border-border bg-card p-5">
                <div><h3 className="display text-lg">Trial Bonus ledger records</h3><p className="mt-1 text-xs text-ink-soft">Enter a customer's 4-digit ID to view only that customer's Trial Bonus records.</p></div>
                <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                  <label className="grid gap-2 text-xs text-ink-soft">Search customer ID
                    <input aria-label="Search Trial Bonus records by 4-digit customer ID" inputMode="numeric" autoComplete="off" maxLength={4} className={inputClass} placeholder="Enter 4-digit customer ID" value={trialBonusCustomerSearch} onChange={(event) => setTrialBonusCustomerSearch(event.target.value.replace(/\\D/g, '').slice(0, 4))} />
                  </label>
                  <button type="button" className={softButton + ' self-end'} onClick={() => setTrialBonusCustomerSearch('')} disabled={!trialBonusCustomerSearch}>Clear search</button>
                </div>
                {trialBonusCustomerSearch.length === 4 ? (() => {
                  const customer = (rows.users ?? []).find((item) => customerNumber(item.id) === trialBonusCustomerSearch)
                  if (!customer) return <p className="text-sm text-destructive">No customer found with this ID.</p>
                  const customerRecords = (rows.trialBonusTransactions ?? []).filter((item) => text(item.user_id) === text(customer.id)).map((item) => ({ ...item, customer: customerLabel(item.user_id) }))
                  return <div className="grid gap-3">
                    <p className="text-sm">Customer: <strong>{customerLabel(customer.id)}</strong> · ID <span className="font-mono">{trialBonusCustomerSearch}</span></p>
                    <DataTable profiles={rows.users ?? []} title="Trial Bonus ledger" rows={customerRecords} columns={['customer','direction','amount','currency','description','created_at']} />
                    {!customerRecords.length ? <p className="text-sm text-ink-soft">No Trial Bonus records found for this customer.</p> : null}
                  </div>
                })() : <p className="border border-dashed border-border p-5 text-center text-sm text-ink-soft">Trial Bonus records are hidden. Enter the full 4-digit customer ID to view records.</p>}
              </section><section className="grid gap-4 border border-brass/40 bg-card p-5">
                <div><h3 className="display text-lg">Badge Management and level access</h3><p className="mt-1 text-xs leading-5 text-ink-soft">Choose a customer to view funded progress across all three badges. Unlocking a badge or level here affects that customer only.</p></div>
                <div className="grid gap-2">
                  <label htmlFor="level-access-customer-search" className="eyebrow text-[0.55rem] text-ink-soft">Search customer by 4-digit ID</label>
                  <input id="level-access-customer-search" className={inputClass} inputMode="numeric" autoComplete="off" maxLength={4} value={levelAccessSearch} onChange={(event) => { const value = event.target.value.replace(/\D/g, '').slice(0, 4); setLevelAccessSearch(value); setLevelAccessCustomerId('') }} placeholder="Enter 4-digit customer ID" />
                  {levelAccessSearch.length > 0 ? <div className="grid gap-2 border border-border bg-background p-3">
                    {(rows.users ?? []).filter((customer) => customerNumber(customer.id).startsWith(levelAccessSearch)).slice(0, 8).map((customer) => <button key={text(customer.id)} type="button" className="flex flex-wrap items-center justify-between gap-2 border border-border px-3 py-3 text-left hover:border-brass" onClick={() => { setLevelAccessCustomerId(text(customer.id)); setLevelAccessSearch(customerNumber(customer.id)) }}>
                      <span className="text-sm font-medium">{text(customer.full_name) || 'Customer'} <span className="ml-2 font-mono tracking-widest text-brass">{customerNumber(customer.id)}</span></span>
                      <span className="text-xs text-ink-soft">{text(customer.mobile) || 'No mobile number'}</span>
                    </button>)}
                    {!(rows.users ?? []).some((customer) => customerNumber(customer.id).startsWith(levelAccessSearch)) ? <p className="text-xs text-ink-soft">No customer found with that ID.</p> : null}
                  </div> : null}
                  {levelAccessCustomerId ? <div className="flex flex-wrap items-center justify-between gap-2 border border-brass/40 bg-brass/5 p-3">
                    <p className="text-sm">Selected: <strong>{customerLabel(levelAccessCustomerId)}</strong> · <span className="font-mono tracking-widest">{customerNumber(levelAccessCustomerId)}</span></p>
                    <button type="button" className={softButton} onClick={() => { setLevelAccessCustomerId(''); setLevelAccessSearch('') }}>Change customer</button>
                  </div> : null}
                </div>
                {levelAccessCustomerId ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{['Junior Trial','Senior','Master','Expert'].map((levelName) => {
                  const access = (rows.customerLevelAccess ?? []).find((entry) => text(entry.user_id) === levelAccessCustomerId && text(entry.level_name) === levelName)
                  const isUnlockedForCustomer = levelName === 'Junior Trial' ? true : Boolean(access?.is_unlocked)
                  const allLevelProjects = (rows.properties ?? [])
                    .filter((project) => text(project.project_level) === levelName && text(project.status) === 'published' && (levelName !== 'Junior Trial' || Number(project.set_number || 1) === 1))
                    .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0) || text(a.name).localeCompare(text(b.name)))
                  // Count only the configured 20-property progression in each badge.
                  // Legacy excess property rows remain in the database but do not inflate progress.
                  const levelProjects = levelName === 'Junior Trial'
                    ? allLevelProjects.slice(0, 20)
                    : [1, 2, 3].flatMap((setNo) => allLevelProjects.filter((project) => Number(project.set_number || 1) === setNo).slice(0, 20))
                  const cycleStart = (rows.taskCycles ?? []).find((cycle) => text(cycle.user_id) === levelAccessCustomerId && text(cycle.level_name) === levelName)?.started_at
                  const customerOrders = (rows.investmentRequests ?? []).filter((request) => text(request.user_id) === levelAccessCustomerId && text(request.plan_code) === 'project_order' && normalizeAdminStatus(request.status) === 'funded' && (!cycleStart || !request.created_at || text(request.created_at) >= text(cycleStart)))
                  const completed = levelProjects.filter((project) => customerOrders.some((request) => text(request.property_id) === text(project.id))).length
                  return <div key={levelName} className="border border-border p-4"><p className="text-sm font-medium">{levelName}</p><p className="mt-1 text-xs text-ink-soft">{completed} / {levelProjects.length} properties funded across this level</p><p className="mt-1 text-xs font-medium text-ink-soft">{levelName === 'Junior Trial' ? 'Junior Trial property progress · no badges' : [1,2,3].every((setNo) => levelProjects.filter((project) => Number(project.set_number || 1) === setNo).length === 20 && levelProjects.filter((project) => Number(project.set_number || 1) === setNo).every((project) => customerOrders.some((request) => text(request.property_id) === text(project.id)))) ? 'All three badges completed' : 'Progress toward badge completion'}</p><p className="mt-1 text-xs text-ink-soft">{levelName === 'Junior Trial' ? 'Automatically available to every customer' : isUnlockedForCustomer ? 'Level unlocked for this customer' : 'Level locked for this customer'}</p>{levelName !== 'Junior Trial' ? <><button type="button" disabled={busy} className={softButton + ' mt-3'} onClick={() => {
                    const nextUnlocked = !isUnlockedForCustomer
                    const customerId = customerNumber(levelAccessCustomerId)
                    const action = nextUnlocked ? 'unlock' : 'lock'
                    if (!window.confirm(`Confirm ${action} of ${levelName} for customer ${customerId}?\n\nPress OK to confirm or Cancel to go back.`)) return
                    void run(async () => {
                      const { error: accessError } = await requireSupabase().from('customer_project_level_access').upsert({ user_id: levelAccessCustomerId, level_name: levelName, is_unlocked: nextUnlocked, updated_at: new Date().toISOString(), updated_by: user?.id ?? null }, { onConflict: 'user_id,level_name' })
                      if (accessError) throw accessError
                      setRows((current) => ({ ...current, customerLevelAccess: [...(current.customerLevelAccess ?? []).filter((entry) => !(text(entry.user_id) === levelAccessCustomerId && text(entry.level_name) === levelName)), { user_id: levelAccessCustomerId, level_name: levelName, is_unlocked: nextUnlocked }] }))
                    }, nextUnlocked ? levelName + ' unlocked for this customer.' : levelName + ' locked for this customer.')
                  }}>{isUnlockedForCustomer ? 'Lock level' : 'Unlock level'}</button></> : null}{levelName !== 'Junior Trial' ? <div className="mt-4 grid gap-2">{[1,2,3].map((setNumber) => {
                    const badgeAccess = (rows.customerProjectSetAccess ?? []).find((entry) => text(entry.user_id) === levelAccessCustomerId && text(entry.level_name) === levelName && Number(entry.set_number) === setNumber)
                    const badgeUnlocked = badgeAccess ? Boolean(badgeAccess.is_unlocked) : setNumber === 1
                    const badgeProjects = levelProjects.filter((project) => Number(project.set_number || 1) === setNumber).slice(0, 20)
                    const badgeCompleted = badgeProjects.filter((project) => customerOrders.some((request) => text(request.property_id) === text(project.id))).length
                    const progressKey = `${levelAccessCustomerId}:${levelName}:${setNumber}`
                    const savedProgress = Math.max(0, Math.min(100, Number(badgeAccess?.progress_percent ?? 0)))
                    const progressDraft = badgeProgressDrafts[progressKey] ?? String(savedProgress)
                    return <div key={setNumber} className="grid gap-2 border border-border/70 p-3"><div className="flex items-center justify-between gap-2"><div><p className="text-xs font-medium">Badge {setNumber}</p><p className="text-[10px] text-ink-soft">{badgeCompleted} / 20 funded · Admin-set progress {savedProgress}%</p></div><button type="button" disabled={busy} className={softButton} onClick={() => {
                      const nextUnlocked = !badgeUnlocked
                      const customerId = customerNumber(levelAccessCustomerId)
                      if (!window.confirm(`Confirm ${nextUnlocked ? 'unlock' : 'lock'} of ${levelName} Badge ${setNumber} for customer ${customerId}?`)) return
                      void run(async () => {
                        const { error: setAccessError } = await requireSupabase().from('customer_project_set_access').upsert({ user_id: levelAccessCustomerId, level_name: levelName, set_number: setNumber, is_unlocked: nextUnlocked, updated_at: new Date().toISOString(), updated_by: user?.id ?? null }, { onConflict: 'user_id,level_name,set_number' })
                        if (setAccessError) throw setAccessError
                        setRows((current) => ({ ...current, customerProjectSetAccess: [...(current.customerProjectSetAccess ?? []).filter((entry) => !(text(entry.user_id) === levelAccessCustomerId && text(entry.level_name) === levelName && Number(entry.set_number) === setNumber)), { ...(badgeAccess ?? {}), user_id: levelAccessCustomerId, level_name: levelName, set_number: setNumber, is_unlocked: nextUnlocked }] }))
                      }, nextUnlocked ? levelName + ' Badge ' + setNumber + ' unlocked.' : levelName + ' Badge ' + setNumber + ' locked.')
                    }}>{badgeUnlocked ? 'Lock badge' : 'Unlock badge'}</button></div><form className="grid grid-cols-[1fr_auto] items-end gap-2" onSubmit={(event) => { event.preventDefault(); const value = Number(progressDraft); if (!Number.isFinite(value) || value < 0 || value > 100) { setError('Badge progress must be between 0 and 100.'); return } void run(async () => { const payload = { user_id: levelAccessCustomerId, level_name: levelName, set_number: setNumber, progress_percent: value, is_unlocked: badgeUnlocked, updated_at: new Date().toISOString(), updated_by: user?.id ?? null }; const { error: progressError } = await requireSupabase().from('customer_project_set_access').upsert(payload, { onConflict: 'user_id,level_name,set_number' }); if (progressError) throw progressError; setRows((current) => ({ ...current, customerProjectSetAccess: [...(current.customerProjectSetAccess ?? []).filter((entry) => !(text(entry.user_id) === levelAccessCustomerId && text(entry.level_name) === levelName && Number(entry.set_number) === setNumber)), { ...(badgeAccess ?? {}), ...payload }] })); setBadgeProgressDrafts((current) => ({ ...current, [progressKey]: String(value) })); }, `${levelName} Badge ${setNumber} progress saved at ${value}%.`); }}><label className="grid gap-1 text-[10px] text-ink-soft">Set progress (0–100%)<input type="number" min="0" max="100" step="1" required className={inputClass} value={progressDraft} onChange={(event) => setBadgeProgressDrafts((current) => ({ ...current, [progressKey]: event.target.value }))} /></label><button type="submit" disabled={busy || progressDraft.trim() === ''} className={softButton}>Save %</button></form></div>
                  })}</div> : <p className="mt-4 text-xs text-ink-soft">Junior Trial has property progression only. Badge unlocking and badge progress controls do not apply.</p>}</div>
                })}</div> : <p className="text-xs text-ink-soft">Select a customer to see their level progress and individual unlock controls.</p>}
              </section></section> : null}
            {section === 'users' ? <section className="grid gap-4">
              <div className="flex flex-wrap gap-2 border-b border-border pb-3">
                <button type="button" className={usersView === 'search' ? buttonClass : softButton} onClick={() => setUsersView('search')}>Customer Search</button>
                <button type="button" className={usersView === 'requests' ? buttonClass : softButton} onClick={() => setUsersView('requests')}>Account Requests ({pendingAccountRequests.length})</button>
              </div>
              {usersView === 'search' ? <section className="grid gap-4">
                <div><h2 className="display text-xl">Find Customer</h2><p className="mt-1 text-xs text-ink-soft">Enter the customer's 4-digit ID.</p></div>
                <input aria-label="4-digit customer ID" inputMode="numeric" maxLength={4} pattern="[0-9]{4}" className={inputClass} value={customerSearch} onChange={(event) => setCustomerSearch(event.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="Enter 4-digit Customer ID" />
                {customerSearch.length === 4 ? customerSearchResult.length ? customerSearchResult.map((item) => {
                  const accountStatus = normalizeAdminStatus((rows.accounts ?? []).find((entry) => entry.user_id === item.id)?.status ?? 'active') || 'active'
                  return <article key={text(item.id)} className="grid gap-2 border border-border bg-card p-4">
                    <p className="text-xs text-ink-soft">Customer ID</p>
                    <p className="font-mono text-lg font-semibold tracking-widest">{String(item.member_code ?? '').padStart(4, '0')}</p>
                    <p className="text-sm font-semibold">{text(item.full_name) || 'Customer'}</p>
                    <p className="text-sm text-ink-soft">{text(item.mobile) || 'No mobile number'}</p>
                    <p className="text-xs capitalize text-ink-soft">Account status: {accountStatus.replace(/_/g, ' ')}</p>
                  </article>
                }) : <p className="border border-dashed border-border p-5 text-sm text-ink-soft">No customer found with this ID.</p> : null}
              </section> : <section className="grid gap-3">
                <div><h2 className="display text-xl">New Account Requests</h2><p className="mt-1 text-xs text-ink-soft">Review new customer registrations before allowing sign-in.</p></div>
                {pendingAccountRequests.map((request) => {
                  const customer = (rows.users ?? []).find((profile) => profile.id === request.user_id)
                  return <article key={text(request.id)} className="grid gap-3 border border-border bg-card p-4">
                    <div><p className="text-xs text-ink-soft">Customer ID</p><p className="font-mono text-lg font-semibold tracking-widest">{customer?.member_code ? String(customer.member_code).padStart(4, '0') : 'Pending profile'}</p></div>
                    <div><p className="font-semibold">{text(customer?.full_name) || 'New customer'}</p><p className="text-sm text-ink-soft">{text(customer?.mobile) || 'Mobile number unavailable'}</p><p className="mt-1 text-xs text-ink-soft">Submitted: {date(request.created_at)}</p></div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" disabled={busy} className={buttonClass} onClick={() => void run(async () => { const { error: reviewError } = await requireSupabase().from('account_requests').update({ status: 'approved', reviewed_at: new Date().toISOString(), reviewed_by: user?.id ?? null }).eq('id', request.id).eq('status', 'pending'); if (reviewError) throw reviewError }, 'Customer account approved.')}>Approve</button>
                      <button type="button" disabled={busy} className={softButton} onClick={() => void run(async () => { const { error: reviewError } = await requireSupabase().from('account_requests').update({ status: 'rejected', reviewed_at: new Date().toISOString(), reviewed_by: user?.id ?? null }).eq('id', request.id).eq('status', 'pending'); if (reviewError) throw reviewError }, 'Customer account request rejected.')}>Reject</button>
                    </div>
                  </article>
                })}
                {!pendingAccountRequests.length ? <p className="border border-dashed border-border p-5 text-sm text-ink-soft">There are no pending account requests.</p> : null}
              </section>}
            </section> : null}
            {section === 'fortune' ? <section className="grid gap-6">
              <div className="flex flex-wrap gap-2"><button type="button" className={fortuneMode === 'fortune' ? buttonClass : softButton} onClick={() => setFortuneMode('fortune')}>Fortune Box</button><button type="button" className={fortuneMode === 'premium' ? buttonClass : softButton} onClick={() => setFortuneMode('premium')}>Premium Project</button></div>
              {fortuneMode === 'fortune' ? <section className="grid gap-6 xl:grid-cols-[minmax(18rem,0.8fr)_1.2fr]">
              <form onSubmit={saveFortuneAssignment} className="h-fit grid gap-4 border border-border bg-card p-6">
                <div><h2 className="display text-xl">Create Fortune Box assignment</h2><p className="mt-2 text-xs leading-5 text-ink-soft">Assign one three-card reward to a customer at a specific badge position. Credits are promotional only and are not withdrawable or exchangeable for cash.</p></div>
                <label className="grid gap-2 text-xs">Search customer<input type="search" className={inputClass} value={fortuneCustomerSearch} onChange={(e) => setFortuneCustomerSearch(e.target.value)} placeholder="Search name, mobile or member ID" /><select required className={inputClass} value={fortuneDraft.user_id} onChange={(e) => setFortuneDraft({ ...fortuneDraft, user_id: e.target.value })}><option value="">Select customer</option>{(rows.users ?? []).filter((item) => { const query = fortuneCustomerSearch.trim().toLowerCase(); const label = `${text(item.full_name)} ${text(item.mobile)} ${text(item.member_code)} ${text(item.id)}`.toLowerCase(); return !query || label.includes(query) || text(item.id) === fortuneDraft.user_id }).map((item) => <option key={item.id} value={text(item.id)}>{text(item.full_name) || text(item.mobile) || text(item.id)} · {text(item.mobile)} · ID {text(item.member_code)}</option>)}</select></label>
                <select className={inputClass} value={fortuneDraft.level_name} onChange={(e) => setFortuneDraft({ ...fortuneDraft, level_name: e.target.value })}>{['Senior','Master','Expert'].map((level) => <option key={level}>{level}</option>)}</select>
                <select className={inputClass} value={fortuneDraft.badge_number} onChange={(e) => setFortuneDraft({ ...fortuneDraft, badge_number: e.target.value })}>{[1,2,3].map((badge) => <option key={badge} value={badge}>Badge {badge}</option>)}</select>
                <label className="grid gap-1 text-xs">Property position<input required type="number" min="1" max="20" className={inputClass} value={fortuneDraft.position} onChange={(e) => setFortuneDraft({ ...fortuneDraft, position: e.target.value })} /></label>
                <div className="grid gap-2"><p className="eyebrow text-ink-soft">Reward credits for each card</p>{fortuneDraft.rewards.map((amount, index) => <label key={index} className="grid gap-1 text-xs">Card {index + 1}<input required type="number" min="0" max="100000" step="0.01" className={inputClass} value={amount} onChange={(e) => setFortuneDraft((draft) => ({ ...draft, rewards: draft.rewards.map((value, i) => i === index ? e.target.value : value) }))} /></label>)}</div>
                <button disabled={busy} className={buttonClass}>Create assignment <ArrowRight /></button>
              </form>
              <div className="grid content-start gap-4">
                <section className="border border-border bg-card p-5"><h2 className="display text-xl">Assignments</h2><DataTable profiles={rows.users ?? []} title="Fortune Box assignments" rows={(rows.fortuneAssignments ?? []).map((item) => ({ ...item, customer: customerLabel(item.user_id), rewards: Array.isArray(item.rewards) ? item.rewards.map((reward: Row) => reward.amount).join(' / ') : '' }))} columns={['customer','level_name','badge_number','position','rewards','status','selected_card','claimed_amount','created_at']} /></section>
                <section className="border border-border bg-card p-5"><h2 className="display text-xl">Reward records</h2><DataTable profiles={rows.users ?? []} title="Fortune Box reward credits" rows={(rows.fortuneRewards ?? []).map((item) => ({ ...item, customer: customerLabel(item.user_id) }))} columns={['customer','amount','currency','description','created_at']} /></section>
              </div>
            </section> : null}
              {fortuneMode === 'premium' ? <section className="grid gap-6 xl:grid-cols-[minmax(18rem,0.8fr)_1.2fr]">
                <form onSubmit={savePremiumAssignment} className="h-fit grid gap-4 border border-border bg-card p-6">
                  <div><h2 className="display text-xl">Assign Premium Project</h2><p className="mt-2 text-xs leading-5 text-ink-soft">Create a customer-specific assignment for one exact badge position. Deposit and commission settings are shown in OMR.</p></div>
                  <label className="grid gap-2 text-xs">Search customer<input type="search" className={inputClass} value={premiumCustomerSearch} onChange={(e) => setPremiumCustomerSearch(e.target.value)} placeholder="Search name, mobile or member ID" /><select required className={inputClass} value={premiumDraft.user_id} onChange={(e) => setPremiumDraft({ ...premiumDraft, user_id: e.target.value })}><option value="">Select customer</option>{(rows.users ?? []).filter((item) => { const query = premiumCustomerSearch.trim().toLowerCase(); const label = `${text(item.full_name)} ${text(item.mobile)} ${text(item.member_code)} ${text(item.id)}`.toLowerCase(); return !query || label.includes(query) || text(item.id) === premiumDraft.user_id }).map((item) => <option key={item.id} value={text(item.id)}>{text(item.full_name) || text(item.mobile) || text(item.id)} · {text(item.mobile)} · ID {text(item.member_code)}</option>)}</select></label>
                  <select className={inputClass} value={premiumDraft.level_name} onChange={(e) => setPremiumDraft({ ...premiumDraft, level_name: e.target.value })}>{['Senior','Master','Expert'].map((level) => <option key={level}>{level}</option>)}</select>
                  <select className={inputClass} value={premiumDraft.badge_number} onChange={(e) => setPremiumDraft({ ...premiumDraft, badge_number: e.target.value })}>{[1,2,3].map((badge) => <option key={badge} value={badge}>Badge {badge}</option>)}</select>
                  <label className="grid gap-1 text-xs">Property position<input required type="number" min="1" max="20" className={inputClass} value={premiumDraft.position} onChange={(e) => setPremiumDraft({ ...premiumDraft, position: e.target.value })} /></label>
                  <label className="grid gap-1 text-xs">Premium Project name<input required maxLength={160} className={inputClass} value={premiumDraft.project_name} onChange={(e) => setPremiumDraft({ ...premiumDraft, project_name: e.target.value })} placeholder="Project name" /></label>
                  <label className="grid gap-1 text-xs">Deposit amount (OMR)<input required type="number" min="0.01" max="100000000" step="0.01" className={inputClass} value={premiumDraft.deposit_amount} onChange={(e) => setPremiumDraft({ ...premiumDraft, deposit_amount: e.target.value })} /></label>
                  <label className="grid gap-1 text-xs">Commission (%)<input required type="number" min="0" max="100" step="0.01" className={inputClass} value={premiumDraft.commission_percent} onChange={(e) => setPremiumDraft({ ...premiumDraft, commission_percent: e.target.value })} /></label>
                  <button disabled={busy} className={buttonClass}>Create Premium assignment <ArrowRight /></button>
                </form>
                <section className="border border-border bg-card p-5"><h2 className="display text-xl">Premium Project assignments</h2><div className="mt-4 grid gap-3">{(rows.premiumAssignments ?? []).map((item) => { const status = normalizeAdminStatus(item.status); const unresolved = status === 'active' || status === 'presented' || status === 'accepted'; const canCancel = status === 'active' || status === 'presented'; return <article key={text(item.id)} className="grid gap-3 border border-border p-4 sm:grid-cols-[1fr_auto] sm:items-center"><div className="grid gap-1 text-xs"><strong className="text-sm">{customerLabel(item.user_id)} · {text(item.project_name)}</strong><span>{text(item.level_name)} · Badge {text(item.badge_number)} · Position {text(item.position)}</span><span>Deposit: {money(item.deposit_amount, text(item.currency) || 'OMR')} · Commission: {text(item.commission_percent)}%</span><span>Status: <strong>{status || 'unknown'}</strong> · Created: {date(item.created_at)}</span>{item.presented_at ? <span>Presented: {date(item.presented_at)}</span> : null}</div>{unresolved ? <div className="flex flex-wrap gap-2"><button type="button" disabled={busy} className={softButton} onClick={() => void setPremiumAssignmentStatus(text(item.id), 'completed')}>Mark completed</button>{canCancel ? <button type="button" disabled={busy} className={softButton} onClick={() => void setPremiumAssignmentStatus(text(item.id), 'cancelled')}>Cancel assignment</button> : null}</div> : null}</article>})}{!(rows.premiumAssignments ?? []).length ? <p className="text-sm text-ink-soft">No Premium Project assignments yet.</p> : null}</div></section>
              </section> : null}

            </section> : null}

            {section === 'promotions' ? <section className="grid gap-6 xl:grid-cols-[minmax(18rem,0.8fr)_1.2fr]">
              <form onSubmit={savePromotion} className="h-fit border border-border bg-card p-6"><h2 className="display text-xl">{editingPromotionId ? 'Edit promotion' : 'Create promotion'}</h2><div className="mt-5 grid gap-3"><input required className={inputClass} placeholder="Promotion title" value={promotionDraft.title} onChange={(e) => setPromotionDraft({ ...promotionDraft, title: e.target.value })} /><textarea className={inputClass} rows={4} placeholder="Description" value={promotionDraft.description} onChange={(e) => setPromotionDraft({ ...promotionDraft, description: e.target.value })} /><input className={inputClass} placeholder="Image URL" value={promotionDraft.image_url} onChange={(e) => setPromotionDraft({ ...promotionDraft, image_url: e.target.value })} /><select className={inputClass} value={promotionDraft.property_slug} onChange={(e) => setPromotionDraft({ ...promotionDraft, property_slug: e.target.value })}><option value="">All properties</option>{(rows.properties ?? []).map((property) => <option key={property.id} value={text(property.slug)}>{text(property.name)}</option>)}</select><label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={promotionDraft.active} onChange={(e) => setPromotionDraft({ ...promotionDraft, active: e.target.checked })} /> Active immediately</label><div className="flex flex-wrap gap-2"><button disabled={busy} className={buttonClass}>{editingPromotionId ? 'Save changes' : 'Create promotion'} <ArrowRight /></button>{editingPromotionId ? <button type="button" disabled={busy} className={softButton} onClick={() => { setEditingPromotionId(''); setPromotionDraft({ title: '', description: '', image_url: '', property_slug: '', active: false }) }}>Cancel edit</button> : null}</div></div></form>
              <section className="grid gap-3 border border-border bg-card p-4 sm:grid-cols-[1fr_13rem_auto]"><div><h2 className="display text-xl">Promotions</h2><p className="mt-1 text-xs text-ink-soft">Showing {filteredPromotions.length} of {(rows.promotions ?? []).length} promotions</p></div><input aria-label="Search promotions" className={inputClass} value={promotionSearch} onChange={(event) => setPromotionSearch(event.target.value)} placeholder="Title, description or property" /><div className="flex gap-2"><select aria-label="Filter promotion status" className={inputClass} value={promotionStatusFilter} onChange={(event) => setPromotionStatusFilter(event.target.value)}><option value="all">All promotions</option><option value="active">Active</option><option value="paused">Paused</option></select><button type="button" className={softButton} onClick={() => { setPromotionSearch(""); setPromotionStatusFilter("all") }}>Clear</button></div></section><DataTable profiles={rows.users ?? []} title="Promotion list" rows={filteredPromotions} columns={['title','property_slug','description','active','starts_at','ends_at']} render={(item) => <div className="flex flex-wrap gap-2"><button disabled={busy} className={softButton} onClick={() => { setEditingPromotionId(text(item.id)); setPromotionDraft({ title: text(item.title), description: text(item.description), image_url: text(item.image_url), property_slug: text(item.property_slug), active: Boolean(item.active) }) }}>Edit</button><button disabled={busy} className={softButton} onClick={() => updateStatus('promotions', text(item.id), { active: !item.active, updated_at: new Date().toISOString() }, item.active ? 'Promotion paused.' : 'Promotion activated.')}>{item.active ? 'Pause' : 'Activate'}</button></div>} />
            </section> : null}


            {section === 'creditScore' ? <section className="grid gap-5">
              <div><p className="eyebrow text-brass">Customer score management</p><h2 className="display text-2xl">Credit Score</h2><p className="mt-1 text-sm text-ink-soft">Search for a customer by their four-digit ID to view and adjust their credit score.</p></div>
              <form className="mx-auto grid w-full max-w-4xl items-end gap-4 border border-border bg-card p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:p-5" onSubmit={(event) => { event.preventDefault(); void searchCreditScoreCustomer() }}>
                <label className="grid min-w-0 gap-2 text-xs text-ink-soft">Customer ID<input inputMode="numeric" maxLength={4} className={inputClass + ' h-12 min-h-0 leading-normal'} placeholder="Enter 4-digit customer ID" value={creditCustomerSearch} onChange={(event) => { setCreditCustomerSearch(event.target.value.replace(/\D/g, '').slice(0, 4)); setCreditCustomer(null); setCreditScoreData([]); setCreditHistoryData([]); setCreditCustomerError(''); setCreditError('') }} /></label>
                <button type="submit" className={buttonClass + ' h-12 whitespace-nowrap self-end'} disabled={creditCustomerSearch.length !== 4 || creditCustomerLoading}>{creditCustomerLoading ? 'Searching…' : 'Search customer'} <ArrowRight /></button>
              </form>
              {creditCustomerError ? <p role="alert" className="border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{creditCustomerError}</p> : null}
              {creditCustomerLoading ? <p className="border border-border bg-card p-8 text-center text-sm text-ink-soft">Loading customer credit score…</p> : null}
              {creditCustomer ? <div className="grid gap-5">
                <section className="grid gap-3 border border-brass/40 bg-card p-5 sm:grid-cols-2"><div><h3 className="display text-xl">{text(creditCustomer.full_name) || 'Customer'}</h3><p className="mt-1 text-xs text-ink-soft">ID: {String(creditCustomer.member_code ?? '').padStart(4, '0')} · {text(creditCustomer.mobile) || 'No phone number'}</p></div><div className="sm:text-right"><p className="text-xs text-ink-soft">Current credit score</p><p className="mt-1 text-sm font-semibold">{Number(creditScoreData[0]?.score ?? 71)} / 100</p></div></section>
                <section className="grid gap-4 border border-border bg-card p-5">
                  <div><p className="eyebrow text-brass">Customer credit profile</p><h3 className="display text-xl">Credit Score</h3><p className="mt-1 text-xs text-ink-soft">Adjust this customer's score. Every change is recorded in the score history.</p></div>
                  <div className="mx-auto w-full max-w-md rounded-xl border border-border bg-background p-4"><CreditScoreGauge score={Number(creditScoreData[0]?.score ?? 71)} /></div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="grid gap-1 text-xs text-ink-soft">Points to change<input className={inputClass} type="number" min="1" max="100" step="1" value={creditAdjustment} onChange={event => setCreditAdjustment(event.target.value)} placeholder="e.g. 20"/></label>
                    <label className="grid gap-1 text-xs text-ink-soft">Reason<input className={inputClass} maxLength={240} value={creditReason} onChange={event => setCreditReason(event.target.value)} placeholder="Reason for adjustment"/></label>
                  </div>
                  {creditError ? <p role="alert" className="text-xs text-destructive">{creditError}</p> : null}
                  <div className="flex flex-wrap gap-2"><button type="button" disabled={creditSaving} className={buttonClass} onClick={() => void adjustSearchedCustomerCreditScore(1)}>Increase score</button><button type="button" disabled={creditSaving} className={softButton} onClick={() => void adjustSearchedCustomerCreditScore(-1)}>Decrease score</button></div>
                  <div><h4 className="mb-2 text-sm font-semibold">Score adjustment history</h4>{creditHistoryData.length ? <div className="divide-y divide-border rounded border border-border">{creditHistoryData.map((item: Row) => <div key={text(item.id)} className="flex items-center justify-between gap-3 p-3 text-xs"><div><strong>{item.previous_score} → {item.new_score}</strong><p className="mt-1 text-ink-soft">{text(item.reason)} · {date(item.created_at)}</p></div><strong className={Number(item.adjustment)>0?'text-emerald-600':'text-destructive'}>{Number(item.adjustment)>0?'+':''}{item.adjustment}</strong></div>)}</div> : <p className="text-xs text-ink-soft">No score changes recorded yet.</p>}</div>
                </section>
              </div> : null}
            </section> : null}

            {section === 'activity' ? <section className="grid min-h-[70vh] gap-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="eyebrow text-brass">Customer overview</p><h2 className="display text-2xl">Customer Activity</h2><p className="mt-1 text-sm text-ink-soft">Search by four-digit customer ID to review property orders, level, wallet, deposits and linked bank account.</p></div>
                {activityCustomer ? <button type="button" className={softButton} onClick={() => { setActivityCustomer(null); setActivityData({}); setActivityCustomerSearch(''); setActivityError('') }}>Close customer</button> : null}
              </div>
              <form className="grid gap-3 border border-border bg-card p-5 sm:grid-cols-[minmax(0,1fr)_auto]" onSubmit={(event) => { event.preventDefault(); void searchCustomerActivity() }}>
                <label className="grid gap-2 text-xs text-ink-soft">Customer ID<input inputMode="numeric" maxLength={4} className={inputClass} placeholder="Enter 4-digit customer ID" value={activityCustomerSearch} onChange={(event) => { setActivityCustomerSearch(event.target.value.replace(/\D/g, '').slice(0, 4)); setActivityCustomer(null); setActivityData({}); setActivityError('') }} /></label>
                <button type="submit" className={buttonClass + ' self-end'} disabled={activityCustomerSearch.length !== 4 || activityLoading}>{activityLoading ? 'Searching…' : 'Search customer'} <ArrowRight /></button>
              </form>
              {activityError ? <p role="alert" className="border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{activityError}</p> : null}
              {activityLoading ? <p className="border border-border bg-card p-8 text-center text-sm text-ink-soft">Loading customer activity…</p> : null}
              {activityCustomer ? <div className="grid gap-5">
                <section className="grid gap-3 border border-brass/40 bg-card p-5 sm:grid-cols-2">
                  <div><h3 className="display text-xl">{text(activityCustomer.full_name) || 'Customer'}</h3><p className="mt-1 text-xs text-ink-soft">ID: {String(activityCustomer.member_code ?? '').padStart(4, '0')} · {text(activityCustomer.mobile) || 'No phone number'}</p><p className="mt-2 text-xs text-ink-soft">Joined: {date(activityCustomer.created_at)} · Account: {text(activityData.accountState?.[0]?.status) || 'Status not recorded'}</p></div>
                  <div className="sm:text-right"><p className="text-xs text-ink-soft">Live customer status</p><p className="mt-1 text-sm font-semibold">{activityData.presence?.[0]?.last_seen_at && Date.now() - Date.parse(String(activityData.presence[0].last_seen_at)) <= 90000 ? 'Online' : 'Offline'}</p><p className="mt-1 text-[11px] text-ink-soft">Last active: {date(activityData.presence?.[0]?.last_seen_at)}</p><p className="mt-1 text-[10px] text-ink-soft">Status refreshes every 15 seconds</p></div>
                </section>
                
                <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="border border-border bg-card p-4"><p className="text-xs text-ink-soft">Wallet balance</p><p className="display mt-2 text-xl">{money(activityData.wallet?.[0]?.balance ?? 0, 'OMR')}</p><p className="mt-1 text-[11px] text-ink-soft">Hold: {money(activityData.wallet?.[0]?.hold_balance ?? 0, 'OMR')}</p></div>
                  <div className="border border-border bg-card p-4"><p className="text-xs text-ink-soft">Wallet credits</p><p className="display mt-2 text-xl">{money((activityData.ledger ?? []).filter((x) => x.direction === 'credit' && x.status === 'posted').reduce((sum, x) => sum + Number(x.amount || 0), 0) + (activityData.trialBonus ?? []).filter((x) => x.direction === 'credit').reduce((sum, x) => sum + Number(x.amount || 0), 0), 'OMR')}</p></div>
                  <div className="border border-border bg-card p-4"><p className="text-xs text-ink-soft">Approved deposits</p><p className="display mt-2 text-xl">{money((activityData.deposits ?? []).filter((x) => ['approved','completed','paid'].includes(normalizeAdminStatus(x.status))).reduce((sum, x) => sum + Number(x.amount || 0), 0), 'OMR')}</p></div>
                  <div className="border border-border bg-card p-4"><p className="text-xs text-ink-soft">Property orders</p><p className="display mt-2 text-xl">{(activityData.orders ?? []).length}</p><p className="mt-1 text-[11px] text-ink-soft">{(activityData.orders ?? []).filter((x) => ['completed','funded','approved'].includes(normalizeAdminStatus(x.status))).length} completed</p></div>
                  <div className="border border-border bg-card p-4"><p className="text-xs text-ink-soft">Revenue generated</p><p className="display mt-2 text-xl">{money((activityData.commissions ?? []).filter((x) => x.status === 'credited' && x.commission_type === 'property' && x.currency === 'OMR').reduce((sum, x) => sum + Number(x.base_amount || 0), 0), 'OMR')}</p><p className="mt-1 text-[11px] text-ink-soft">Credited property commission base · OMR</p></div>
                  <div className="border border-border bg-card p-4"><p className="text-xs text-ink-soft">Commission earned</p><p className="display mt-2 text-xl">{money((activityData.commissions ?? []).filter((x) => x.status === 'credited' && x.currency === 'OMR').reduce((sum, x) => sum + Number(x.amount || 0), 0), 'OMR')}</p><p className="mt-1 text-[11px] text-ink-soft">Pending: {money((activityData.commissions ?? []).filter((x) => x.status === 'pending' && x.currency === 'OMR').reduce((sum, x) => sum + Number(x.amount || 0), 0), 'OMR')}</p></div>
                </section>
                <section className="grid gap-3 border border-border bg-card p-5"><h3 className="display text-lg">Current task and badge</h3>{(() => { const currentTask = (activityData.tasks ?? []).find((x) => ['pending','pending_activation','assigned','submitted'].includes(normalizeAdminStatus(x.status))); const currentBadge = (activityData.badgeProgress ?? []).find((x) => ['unlocked','support_requested'].includes(normalizeAdminStatus(x.status))) ?? (activityData.badgeProgress ?? [])[0]; return <div className="grid gap-3 sm:grid-cols-2"><div className="border border-border p-4"><p className="text-xs text-ink-soft">Current task</p><p className="mt-2 text-sm font-semibold">{currentTask ? text(currentTask.title) : 'No active task'}</p><p className="mt-1 text-xs text-ink-soft">{currentTask ? text(currentTask.status) : 'No task currently assigned'}</p>{currentTask?.detail ? <p className="mt-2 text-xs">{text(currentTask.detail)}</p> : null}</div><div className="border border-border p-4"><p className="text-xs text-ink-soft">Current badge</p><p className="mt-2 text-sm font-semibold">{currentBadge?.project_badges ? text(currentBadge.project_badges.level) + ' · Badge ' + text(currentBadge.project_badges.badge_number) : (activityData.levels ?? []).find((x) => x.is_unlocked)?.level_name === 'Junior Trial' ? 'Junior Trial · 20-property progression' : text((activityData.levels ?? []).find((x) => x.is_unlocked)?.level_name) || 'No active badge'}</p><p className="mt-1 text-xs text-ink-soft">{currentBadge ? text(currentBadge.project_badges?.title) + ' · ' + text(currentBadge.status) : 'No badge progress record'}</p></div></div> })()}<div className="flex flex-wrap gap-2">{(activityData.levels ?? []).length ? activityData.levels.map((x) => <span key={text(x.level_name)} className="border border-border px-3 py-2 text-xs">{text(x.level_name)} · {x.is_unlocked ? 'Unlocked' : 'Not unlocked'}</span>) : <p className="text-sm text-ink-soft">No level access records.</p>}</div><div className="max-h-72 overflow-y-auto rounded border border-border">{(activityData.orders ?? []).length ? activityData.orders.map((x) => <div key={text(x.id)} className="grid gap-1 border-b border-border p-3 text-xs last:border-0 sm:grid-cols-[1fr_auto]"><div><strong>{text(x.property_name) || text(x.properties?.name) || 'Property order'}</strong><p className="mt-1 text-ink-soft">{text(x.plan_code) || 'Property order'} · {money(x.amount, text(x.currency) || 'OMR')}</p></div><div className="sm:text-right"><p>{text(x.status)}</p><p className="mt-1 text-ink-soft">{date(x.funded_at || x.created_at)}</p></div></div>) : <p className="p-4 text-sm text-ink-soft">No property orders recorded.</p>}</div></section>
                <section className="grid gap-3 border border-border bg-card p-5"><h3 className="display text-lg">Linked wallet account</h3>{(activityData.bankAccounts ?? []).length ? activityData.bankAccounts.map((x) => <div key={text(x.id)} className="grid gap-2 border border-border p-4 text-xs sm:grid-cols-2"><p>Bank<br/><strong>{text(x.bank_name)}</strong></p><p>Account holder<br/><strong>{text(x.account_holder)}</strong></p><p>Account number<br/><strong className="break-all">{text(x.account_number) || '—'}</strong></p><p>IBAN<br/><strong className="break-all">{text(x.iban) || '—'}</strong></p><p>Mobile<br/><strong className="break-all">{text(x.mobile_number) || '—'}</strong></p><p>Last updated<br/><strong>{date(x.updated_at)}</strong></p></div>) : <p className="text-sm text-ink-soft">No wallet bank account is linked.</p>}</section>
                <section className="grid gap-3 border border-border bg-card p-5"><h3 className="display text-lg">Wallet, deposit and withdrawal history</h3><div className="max-h-96 overflow-y-auto">{[...(activityData.ledger ?? []).map((x) => ({ ...x, kind: 'Wallet ' + text(x.direction), when: x.created_at, value: money(x.amount, text(x.currency) || 'OMR'), detail: x.description || x.transaction_type })),
                  ...(activityData.commissions ?? []).map((x) => ({ ...x, kind: 'Commission', when: x.created_at, value: money(x.amount, text(x.currency) || 'OMR'), detail: x.description || x.commission_type })),
                  ...(activityData.trialBonus ?? []).map((x) => ({ ...x, kind: 'Trial bonus ' + text(x.direction), when: x.created_at, value: money(x.amount, text(x.currency) || 'OMR'), detail: x.description || x.reference_type })),
                  ...(activityData.investments ?? []).map((x) => ({ ...x, kind: 'Investment request', when: x.created_at, value: money(x.amount, text(x.currency) || 'OMR'), detail: x.property_name || x.plan_code })), ...(activityData.deposits ?? []).map((x) => ({ ...x, kind: 'Deposit request', when: x.created_at, value: money(x.amount, text(x.currency) || 'OMR'), detail: x.payment_reference || x.payment_method })), ...(activityData.withdrawals ?? []).map((x) => ({ ...x, kind: 'Withdrawal request', when: x.created_at, value: money(x.amount, text(x.currency) || 'OMR'), detail: x.admin_note || x.status }))].sort((a, b) => Date.parse(String(b.when || 0)) - Date.parse(String(a.when || 0))).map((x, i) => <div key={text(x.id) + i} className="grid gap-1 border-b border-border py-3 text-xs last:border-0 sm:grid-cols-[1fr_auto]"><div><strong>{x.kind}</strong><p className="mt-1 text-ink-soft">{text(x.detail) || '—'} · {text(x.status)}</p></div><div className="sm:text-right"><strong>{x.value}</strong><p className="mt-1 text-ink-soft">{date(x.when)}</p></div></div>)}</div></section>
              </div> : !activityLoading ? <p className="border border-dashed border-border p-8 text-center text-sm text-ink-soft">Search a customer ID to open their activity profile.</p> : null}
            </section> : null}

            {section === 'transactions' ? <section className="grid gap-5">
              <div><h2 className="display text-2xl">Customer History</h2><p className="mt-1 text-sm text-ink-soft">Search by the customer's 4-digit ID to view only that customer's transaction and account history.</p></div>
              <section className="grid gap-3 border border-border bg-card p-5 sm:grid-cols-[1fr_auto]">
                <label className="grid gap-2 text-xs text-ink-soft">Search customer ID
                  <input inputMode="numeric" maxLength={4} className={inputClass} placeholder="Enter 4-digit customer ID" value={historyCustomerSearch} onChange={(event) => { setHistoryCustomerSearch(event.target.value.replace(/\\D/g, '').slice(0, 4)); setHistoryCustomerId(''); setHistoryRecords([]); setHistoryCustomerProfile(null); setHistoryError('') }} />
                </label>
                <button type="button" className={buttonClass + ' self-end'} disabled={historyCustomerSearch.replace(/\\D/g, '').length !== 4 || historyLoading} onClick={() => void searchCustomerHistory()}>{historyLoading ? 'Loading history…' : 'Search history'} <ArrowRight /></button>
                {historyCustomerSearch.length === 4 && !selectedHistoryCustomer ? <p className="text-xs text-destructive sm:col-span-2">No customer found with this ID.</p> : null}
              </section>
              {historyCustomerId && historyCustomerProfile ? <>
                <section className="border border-brass/40 bg-card p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="display text-xl">{text(historyCustomerProfile.full_name) || 'Customer'}</h3><p className="mt-1 text-xs text-ink-soft">Customer ID: {customerNumber(historyCustomerProfile.id)} · {text(historyCustomerProfile.mobile) || 'No mobile number'}</p></div><button type="button" className={softButton} onClick={() => { setHistoryCustomerSearch(''); setHistoryCustomerId(''); setHistoryRecords([]); setHistoryCustomerProfile(null) }}>Clear customer</button></div>
                  <p className="mt-3 text-sm">{selectedHistoryRecords.length} history records found.</p>
                  {historyError ? <p role="alert" className="mt-2 text-xs text-destructive">{historyError}</p> : null}
                </section>
                {historyLoading ? <p className="border border-border p-6 text-sm text-ink-soft">Loading all customer history…</p> : <DataTable profiles={rows.users ?? []} title="Complete customer transaction history" rows={selectedHistoryRecords} columns={['record_type','history_amount','history_currency','history_status','history_reference','history_description','history_created_at']} />}
              </> : <p className="border border-dashed border-border p-8 text-center text-sm text-ink-soft">Enter a customer ID and search. Customer records will appear here only after you search.</p>}
            </section> : null}

            {section === 'finance' ? <div className="grid gap-6">
              <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{[
                ['Top-up requests', financeSummary.topups], ['Withdrawal requests', financeSummary.withdrawals], ['Profit credits', financeSummary.profitCredits],
                ['Pending top-ups', financeSummary.pendingTopups], ['Pending withdrawals', financeSummary.pendingWithdrawals], ['Approved withdrawals awaiting transfer', financeSummary.approvedWithdrawals],
              ].map(([label, value]) => <div key={String(label)} className="border border-border bg-card p-4"><p className="text-xs text-ink-soft">{label}</p><p className="display mt-2 text-2xl">{value}</p></div>)}</section>
              <section className="border border-border bg-card p-5">
                <h2 className="display text-lg">Outstanding request amounts by currency</h2>
                <p className="mt-1 text-xs leading-5 text-ink-soft">Pending deposits are requests only and are not wallet credits. Approved withdrawals still require an external transfer before they can be marked paid.</p>
                {financePendingByCurrency.length === 0 ? <p className="mt-4 text-sm text-ink-soft">No pending deposit or withdrawal amounts.</p> : <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{financePendingByCurrency.map(([code, totals]) => <div key={code} className="border border-border/70 p-3"><p className="eyebrow text-[0.55rem] text-ink-soft">{code === 'OMR' ? 'OMR' : 'Legacy non-OMR'}</p><p className="mt-3 text-xs text-ink-soft">Pending deposits</p><p className="display text-lg">{money(totals.topups, code)}</p><p className="mt-2 text-xs text-ink-soft">Pending withdrawals</p><p className="display text-lg">{money(totals.withdrawals, code)}</p><p className="mt-2 text-xs text-ink-soft">Approved, awaiting transfer</p><p className="display text-lg">{money(totals.approvedWithdrawals, code)}</p></div>)}</div>}
              </section>
              <section className="grid gap-3 border border-border bg-card p-4 sm:grid-cols-[minmax(0,1fr)_14rem]"><div><label className="eyebrow text-[0.55rem] text-ink-soft" htmlFor="finance-request-search">Find a deposit or withdrawal</label><input id="finance-request-search" className={inputClass} value={financeSearch} onChange={(event) => setFinanceSearch(event.target.value)} placeholder="Customer, account ID, amount or reference" /></div><div><label className="eyebrow text-[0.55rem] text-ink-soft" htmlFor="finance-request-status">Request status</label><select id="finance-request-status" className={inputClass} value={financeStatus} onChange={(event) => setFinanceStatus(event.target.value)}><option value="all">All statuses</option><option value="pending">Pending</option><option value="submitted">Submitted</option><option value="under_review">Under review</option><option value="approved">Approved</option><option value="processing">Processing</option><option value="in_progress">In progress</option><option value="paid">Paid</option><option value="completed">Completed</option><option value="rejected">Rejected</option></select></div><div><label className="eyebrow text-[0.55rem] text-ink-soft" htmlFor="finance-from-date">From date</label><input id="finance-from-date" type="date" className={inputClass} value={financeFromDate} max={financeToDate || undefined} onChange={(event) => setFinanceFromDate(event.target.value)} /></div><div><label className="eyebrow text-[0.55rem] text-ink-soft" htmlFor="finance-to-date">To date</label><input id="finance-to-date" type="date" className={inputClass} value={financeToDate} min={financeFromDate || undefined} onChange={(event) => setFinanceToDate(event.target.value)} /></div><div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2"><p className="text-xs text-ink-soft">Showing {filteredTopupRequests.length} of {topupRequestsWithCustomer.length} deposit requests and {filteredWithdrawalRequests.length} of {withdrawalRequestsWithCustomer.length} withdrawal requests. The same search and status filter apply to both lists.</p><button type="button" className={softButton} onClick={() => { setFinanceSearch(''); setFinanceStatus('all'); setFinanceFromDate(''); setFinanceToDate('') }} disabled={!financeSearch && financeStatus === 'all' && !financeFromDate && !financeToDate}>Clear finance filters</button></div><p className="text-xs text-ink-soft sm:col-span-2">Approving a withdrawal deducts the amount from the customer’s internal wallet immediately. Complete the external bank transfer separately, then mark the request paid.</p></section>
              <DataTable profiles={rows.users ?? []} title="Top-up requests" rows={filteredTopupRequests} columns={['customer_name','customer_mobile','user_id','amount','currency','payment_method','payment_reference','status','admin_note','created_at']} render={(item) => ['pending','submitted','under_review'].includes(normalizeAdminStatus(item.status)) ? <div className="flex gap-2"><button disabled={busy} className={softButton} onClick={() => reviewTopup(text(item.id), true)}>Approve</button><button disabled={busy} className={softButton} onClick={() => reviewTopup(text(item.id), false)}>Reject</button></div> : null} />
              <section className="grid gap-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div><h2 className="display text-xl">Pending cashout requests</h2><p className="mt-1 text-xs text-ink-soft">Each customer has a separate request panel. Review the requested amount and payout bank details before approving or rejecting.</p></div>
                  <span className="text-xs text-ink-soft">{pendingCashoutsByCustomer.reduce((total, group) => total + group.requests.length, 0)} pending requests</span>
                </div>
                {pendingCashoutsByCustomer.map((group) => <section key={group.userId} className="grid gap-3 border border-border bg-card p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                    <div><h3 className="font-semibold">{group.customerName}</h3><p className="mt-1 text-xs text-ink-soft">Customer ID: <span className="font-mono tracking-wider">{group.customerId}</span>{group.customerMobile ? ' · ' + group.customerMobile : ''}</p></div>
                    <span className="border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-700">Pending · {group.requests.length}</span>
                  </div>
                  {group.requests.map((item) => {
                    const details = item.payout_details
                    let bankDetails = 'No bank account details provided'
                    if (typeof details === 'string') {
                      try {
                        const parsed = JSON.parse(details)
                        bankDetails = parsed && typeof parsed === 'object'
                          ? Object.entries(parsed).map(([key, value]) => key.replaceAll('_', ' ') + ': ' + text(value)).join(' · ')
                          : details
                      } catch { bankDetails = details }
                    } else if (details && typeof details === 'object') {
                      bankDetails = Object.entries(details).map(([key, value]) => key.replaceAll('_', ' ') + ': ' + text(value)).join(' · ')
                    }
                    return <article key={text(item.id)} className="grid gap-3 border border-border/70 p-4">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div><p className="text-[0.65rem] text-ink-soft">Requested amount</p><p className="display mt-1 text-2xl">{money(item.amount, text(item.currency) || 'OMR')}</p></div>
                        <div><p className="text-[0.65rem] text-ink-soft">Request date</p><p className="mt-1 text-sm">{date(item.created_at)}</p></div>
                      </div>
                      <div className="grid gap-1"><p className="text-[0.65rem] font-semibold uppercase tracking-wider text-ink-soft">Bank account details</p><p className="break-words text-sm leading-6">{text(item.payout_method) ? text(item.payout_method) + ' · ' : ''}{bankDetails}</p></div>
                      {item.admin_note ? <p className="text-xs text-ink-soft">Admin note: {text(item.admin_note)}</p> : null}
                      <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                        <button type="button" disabled={busy} className={buttonClass} onClick={() => reviewWithdrawal(text(item.id), 'approve')}>Approve</button>
                        <button type="button" disabled={busy} className={softButton + ' border-red-500/40 text-red-600'} onClick={() => reviewWithdrawal(text(item.id), 'reject')}>Reject</button>
                      </div>
                    </article>
                  })}
                </section>)}
                {!pendingCashoutsByCustomer.length ? <p className="border border-dashed border-border p-6 text-center text-sm text-ink-soft">No pending cashout requests match the current filters.</p> : null}
              </section>
              <details className="overflow-hidden border border-border bg-card">
                <summary className="cursor-pointer list-none border-b border-border px-5 py-4 font-semibold marker:hidden">
                  <span className="flex flex-wrap items-center justify-between gap-3"><span>Cashout request history</span><span className="text-xs font-normal text-ink-soft">{cashoutHistoryFiltered.length} records · tap to expand or collapse</span></span>
                </summary>
                <div className="grid gap-4 p-4">
                  <label className="grid gap-2 text-xs text-ink-soft">Search history by customer ID
                    <input inputMode="numeric" maxLength={4} className={inputClass} value={cashoutHistorySearch} onChange={(event) => setCashoutHistorySearch(event.target.value.replace(/\\D/g, '').slice(0, 4))} placeholder="Enter 4-digit customer ID" />
                  </label>
                  <DataTable profiles={rows.users ?? []} title="All cashout requests" rows={cashoutHistoryFiltered} columns={['customer_name','customer_mobile','user_id','amount','currency','payout_method','payout_details','status','admin_note','created_at']} />
                </div>
              </details>
              <section className="grid gap-4 border border-brass/40 bg-card p-6">
                <div><h2 className="display text-xl">Hold customer wallet amount</h2><p className="mt-2 text-xs leading-6 text-ink-soft">Place a temporary restriction on available wallet funds without removing or debiting them. Customers cannot withdraw the held amount. You can release all or part of a hold below.</p></div>
                <form onSubmit={holdWalletBalance} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <select required aria-label="Select customer for wallet hold" className={inputClass} value={walletHoldDraft.user_id} onChange={(event) => setWalletHoldDraft({ ...walletHoldDraft, user_id: event.target.value })}>
                    <option value="">Select customer</option>
                    {(rows.users ?? []).map((customer) => <option key={text(customer.id)} value={text(customer.id)}>{text(customer.full_name) || text(customer.mobile) || 'Customer'} · ID {customerNumber(customer.id)}</option>)}
                  </select>
                  <input required type="number" min="0.01" max="100000000" step="0.01" className={inputClass} placeholder="Amount to hold" value={walletHoldDraft.amount} onChange={(event) => setWalletHoldDraft({ ...walletHoldDraft, amount: event.target.value })} />
                  <p className="text-xs text-ink-soft">Currency: OMR</p>
                  <input required maxLength={240} className={inputClass} placeholder="Reason for hold" value={walletHoldDraft.reason} onChange={(event) => setWalletHoldDraft({ ...walletHoldDraft, reason: event.target.value })} />
                  <button disabled={busy || !walletHoldDraft.user_id || !walletHoldDraft.amount} className={buttonClass + ' sm:col-span-2 xl:col-span-4'}>Place wallet hold <ArrowRight /></button>
                </form>
                <DataTable profiles={rows.users ?? []} title="Wallet holds and released amounts" rows={(rows.walletHolds ?? []).map((item) => {
                  const customer = (rows.users ?? []).find((profile) => profile.id === item.user_id)
                  return { ...item, customer_name: text(customer?.full_name) || text(customer?.mobile) || 'Unknown customer', remaining_amount: Math.max(0, Number(item.amount || 0) - Number(item.released_amount || 0)) }
                })} columns={['customer_name','amount','released_amount','remaining_amount','currency','status','reason','created_at']} render={(item) => Number(item.remaining_amount) > 0 && normalizeAdminStatus(item.status) === 'active' ? <div className="grid min-w-36 gap-2"><input aria-label="Amount to release" type="number" min="0.01" max={String(item.remaining_amount)} step="0.01" className={inputClass} placeholder={String(item.remaining_amount) + ' full'} value={walletHoldReleaseDrafts[text(item.id)] ?? ''} onChange={(event) => setWalletHoldReleaseDrafts((current) => ({ ...current, [text(item.id)]: event.target.value }))} /><button type="button" disabled={busy} className={softButton} onClick={() => void releaseWalletHold(text(item.id))}>Release amount</button><button type="button" disabled={busy} className={softButton} onClick={() => void releaseWalletHold(text(item.id), true)}>Release all</button></div> : <span className="text-xs text-ink-soft">Fully released</span>} />
              </section>
              <form onSubmit={addWalletBalance} className="border border-brass/40 bg-card p-6">
                <h2 className="display text-xl">Add amount to customer wallet</h2>
                <p className="mt-2 text-xs leading-6 text-ink-soft">Administrator-only manual credit. The amount is posted to the customer's internal wallet ledger and recorded in the financial audit history. This does not transfer real money.</p>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="relative">
                    <input
                      required
                      className={inputClass}
                      placeholder="Search customer by name, mobile or 4-digit ID"
                      value={manualWalletSearch}
                      onChange={(event) => {
                        setManualWalletSearch(event.target.value)
                        setManualWalletDraft((current) => ({ ...current, user_id: '' }))
                      }}
                      autoComplete="off"
                      aria-label="Search customer for wallet credit"
                    />
                    {manualWalletDraft.user_id ? (
                      <div className="mt-2 flex items-center justify-between gap-2 border border-brass/40 bg-brass/5 px-3 py-2 text-xs">
                        <span className="min-w-0 truncate">
                          Selected: {(rows.users ?? []).find((customer) => text(customer.id) === manualWalletDraft.user_id)?.full_name || 'Customer'} · ID {customerNumber(manualWalletDraft.user_id)}
                        </span>
                        <button type="button" className="shrink-0 text-brass underline" onClick={() => { setManualWalletDraft((current) => ({ ...current, user_id: '' })); setManualWalletSearch('') }}>Change</button>
                      </div>
                    ) : manualWalletSearch.trim() ? (
                      <div className="absolute left-0 right-0 z-20 mt-1 max-h-56 overflow-y-auto border border-border bg-background shadow-xl">
                        {(rows.users ?? []).filter((customer) => {
                          const query = manualWalletSearch.trim().toLowerCase()
                          return [customer.full_name, customer.mobile, customer.email, customer.id, customerNumber(customer.id)]
                            .some((value) => text(value).toLowerCase().includes(query))
                        }).slice(0, 8).map((customer) => (
                          <button
                            key={text(customer.id)}
                            type="button"
                            className="block w-full border-b border-border px-3 py-3 text-left text-xs transition-colors hover:bg-brass/10"
                            onClick={() => {
                              setManualWalletDraft((current) => ({ ...current, user_id: text(customer.id) }))
                              setManualWalletSearch(text(customer.full_name) || text(customer.mobile) || 'Customer')
                            }}
                          >
                            <span className="block font-medium">{text(customer.full_name) || 'Customer'}</span>
                            <span className="mt-1 block text-ink-soft">{text(customer.mobile) || 'No mobile'} · ID {customerNumber(customer.id)}</span>
                          </button>
                        ))}
                        {!((rows.users ?? []).some((customer) => {
                          const query = manualWalletSearch.trim().toLowerCase()
                          return [customer.full_name, customer.mobile, customer.email, customer.id, customerNumber(customer.id)]
                            .some((value) => text(value).toLowerCase().includes(query))
                        })) ? <p className="px-3 py-3 text-xs text-ink-soft">No matching customers found.</p> : null}
                      </div>
                    ) : null}
                  </div>
                  <input required type="number" min="0.01" max="100000000" step="0.01" className={inputClass} placeholder="Amount" value={manualWalletDraft.amount} onChange={(e) => setManualWalletDraft({ ...manualWalletDraft, amount: e.target.value })} />
                  <p className="text-xs text-ink-soft">Currency: OMR</p>
                  <input maxLength={240} className={inputClass} placeholder="Reason / description" value={manualWalletDraft.description} onChange={(e) => setManualWalletDraft({ ...manualWalletDraft, description: e.target.value })} />
                </div>
                <button disabled={busy || !manualWalletDraft.user_id || !manualWalletDraft.amount} className={buttonClass + ' mt-4'}>Add wallet balance <ArrowRight /></button>
              </form>
            </div> : null}

            {section === 'deductions' ? <section className="grid gap-5">
              <form onSubmit={deductWalletBalance} className="grid gap-4 border border-border bg-card p-6">
                <div><h2 className="display text-xl">Wallet Deduction</h2><p className="mt-1 text-xs leading-6 text-ink-soft">Search for a customer, enter an OMR amount, and deduct it directly from their main wallet. A reason is optional. The deduction is recorded in Account → Records.</p></div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="relative">
                    <input required autoComplete="off" className={inputClass} placeholder="Search customer by name, mobile or 4-digit ID" value={walletDeductionSearch} onChange={(event) => { setWalletDeductionSearch(event.target.value); setWalletDeductionDraft((current) => ({ ...current, user_id: '' })) }} aria-label="Search customer for wallet deduction" />
                    {walletDeductionDraft.user_id ? <div className="mt-2 flex items-center justify-between gap-2 border border-brass/40 bg-brass/5 px-3 py-2 text-xs"><span className="min-w-0 truncate">Selected: {(rows.users ?? []).find((customer) => text(customer.id) === walletDeductionDraft.user_id)?.full_name || 'Customer'} · ID {customerNumber(walletDeductionDraft.user_id)}</span><button type="button" className="shrink-0 text-brass underline" onClick={() => { setWalletDeductionDraft((current) => ({ ...current, user_id: '' })); setWalletDeductionSearch('') }}>Change</button></div> : walletDeductionSearch.trim() ? <div className="absolute left-0 right-0 z-20 mt-1 max-h-56 overflow-y-auto border border-border bg-background shadow-xl">{(rows.users ?? []).filter((customer) => [customer.full_name, customer.mobile, customer.email, customer.id, customerNumber(customer.id)].some((value) => text(value).toLowerCase().includes(walletDeductionSearch.trim().toLowerCase()))).slice(0, 8).map((customer) => <button key={text(customer.id)} type="button" className="block w-full border-b border-border px-3 py-3 text-left text-xs hover:bg-brass/10" onClick={() => { setWalletDeductionDraft((current) => ({ ...current, user_id: text(customer.id) })); setWalletDeductionSearch(text(customer.full_name) || text(customer.mobile) || 'Customer') }}><span className="block font-medium">{text(customer.full_name) || 'Customer'}</span><span className="mt-1 block text-ink-soft">{text(customer.mobile) || 'No mobile'} · ID {customerNumber(customer.id)}</span></button>)}</div> : null}
                  </div>
                  <input required type="number" min="0.01" max="100000000" step="0.01" className={inputClass} placeholder="Amount (OMR)" value={walletDeductionDraft.amount} onChange={(event) => setWalletDeductionDraft((current) => ({ ...current, amount: event.target.value }))} />
                  <input maxLength={240} className={inputClass + ' sm:col-span-2'} placeholder="Reason (optional)" value={walletDeductionDraft.reason} onChange={(event) => setWalletDeductionDraft((current) => ({ ...current, reason: event.target.value }))} />
                </div>
                {walletDeductionDraft.user_id ? <p className="text-xs text-ink-soft">Current posted OMR ledger balance: {money((rows.walletTransactions ?? []).filter((item) => text(item.user_id) === walletDeductionDraft.user_id && text(item.currency) === 'OMR' && normalizeAdminStatus(item.status) === 'posted').reduce((total, item) => total + (text(item.direction) === 'credit' ? Number(item.amount || 0) : -Number(item.amount || 0)), 0))}. Held and pending withdrawal amounts are checked again securely when you submit.</p> : null}
                <button type="submit" disabled={busy || !walletDeductionDraft.user_id || !walletDeductionDraft.amount} className={buttonClass}>Deduct amount <ArrowRight /></button>
              </form>
              <DataTable profiles={rows.users ?? []} title="Recent wallet deductions" rows={(rows.walletTransactions ?? []).filter((item) => text(item.transaction_type) === 'admin_debit' || text(item.reference_type) === 'admin_manual_debit').map((item) => ({ ...item, customer_name: text((rows.users ?? []).find((profile) => text(profile.id) === text(item.user_id))?.full_name) || 'Customer' }))} columns={['customer_name','amount','currency','direction','description','status','created_at']} />
            </section> : null}
            {section === 'commissions' ? <div className="grid gap-6"><DataTable profiles={rows.users ?? []} title="Commission totals by customer and currency" rows={commissionCustomerSummary} columns={['customer_name','user_id','currency','commission_count','total_commission','pending_amount','approved_amount','credited_amount','rejected_amount']} /><section className="grid gap-3 border border-border bg-card p-5"><h2 className="display text-lg">Find and filter commission records</h2><div className="grid gap-3 sm:grid-cols-2"><input aria-label="Search commission records" className={inputClass} placeholder="Customer, source customer, user ID, type or reference" value={commissionSearch} onChange={(event) => setCommissionSearch(event.target.value)} /><select aria-label="Filter commission status" className={inputClass} value={commissionStatus} onChange={(event) => setCommissionStatus(event.target.value)}><option value="all">All statuses</option><option value="pending">Pending</option><option value="credited">Credited</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select><input aria-label="Commission records from date" type="date" className={inputClass} value={commissionFromDate} max={commissionToDate || undefined} onChange={(event) => setCommissionFromDate(event.target.value)} /><input aria-label="Commission records to date" type="date" className={inputClass} value={commissionToDate} min={commissionFromDate || undefined} onChange={(event) => setCommissionToDate(event.target.value)} /></div><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-ink-soft">{filteredCommissions.length} commission records match · Only use Approve and credit after checking the customer, source and amount; this action posts an internal wallet credit.</p><button type="button" className={softButton} onClick={() => { setCommissionSearch(''); setCommissionStatus('all'); setCommissionFromDate(''); setCommissionToDate('') }}>Clear filters</button></div></section><form onSubmit={createCommission} className="grid gap-3 border border-border bg-card p-6"><h2 className="display text-xl">Create commission record</h2><p className="text-xs leading-6 text-ink-soft">The commission percentage is read from the active plan you select. The amount is calculated by the database and remains pending until an administrator approves or rejects it.</p><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"><select required className={inputClass} value={commissionDraft.user_id} onChange={(event) => setCommissionDraft({ ...commissionDraft, user_id: event.target.value })}><option value="">Commission recipient</option>{(rows.users ?? []).map((item) => <option key={item.id} value={item.id}>{text(item.full_name) || text(item.mobile) || text(item.id)}</option>)}</select><select required className={inputClass} value={commissionDraft.plan_id} onChange={(event) => setCommissionDraft({ ...commissionDraft, plan_id: event.target.value })}><option value="">Active commission plan</option>{(rows.plans ?? []).filter((plan) => plan.active).map((plan) => <option key={plan.id} value={plan.id}>{text(plan.name)} · {text(plan.commission_percent)}%</option>)}</select><input required type="number" min="0.01" max="100000000" step="0.01" className={inputClass} placeholder="Commission base amount" value={commissionDraft.base_amount} onChange={(event) => setCommissionDraft({ ...commissionDraft, base_amount: event.target.value })} /><p className="text-xs text-ink-soft">Currency: OMR</p><select className={inputClass} value={commissionDraft.commission_type} onChange={(event) => setCommissionDraft({ ...commissionDraft, commission_type: event.target.value })}><option value="referral">Referral</option><option value="property">Property</option><option value="investment">Investment</option><option value="sales">Sales</option><option value="other">Other</option></select><select className={inputClass} value={commissionDraft.source_user_id} onChange={(event) => setCommissionDraft({ ...commissionDraft, source_user_id: event.target.value })}><option value="">Source customer (optional)</option>{(rows.users ?? []).filter((item) => item.id !== commissionDraft.user_id).map((item) => <option key={item.id} value={item.id}>{text(item.full_name) || text(item.mobile) || text(item.id)}</option>)}</select><input maxLength={160} className={inputClass} placeholder="Reference (optional)" value={commissionDraft.reference} onChange={(event) => setCommissionDraft({ ...commissionDraft, reference: event.target.value })} /><input maxLength={240} className={inputClass} placeholder="Description (optional)" value={commissionDraft.description} onChange={(event) => setCommissionDraft({ ...commissionDraft, description: event.target.value })} /></div><button disabled={busy || !commissionDraft.user_id || !commissionDraft.plan_id || !commissionDraft.base_amount} className={buttonClass}>Calculate and add pending commission <ArrowRight /></button></form><DataTable profiles={rows.users ?? []} title="Commission records — pending items require review" rows={filteredCommissions} columns={['customer_name','user_id','source_customer_name','source_user_id','commission_type','reference','base_amount','commission_percent','amount','currency','status','description','created_at']} render={(item) => normalizeAdminStatus(item.status) === 'pending' ? <div className="flex flex-wrap gap-2"><button disabled={busy} className={softButton} onClick={() => { if (window.confirm('Approve this commission and credit the amount to the customer internal wallet?')) void reviewCommission(text(item.id), 'credit') }}>Approve and credit</button><button disabled={busy} className={softButton} onClick={() => { if (window.confirm('Reject this commission? It will not be credited to the customer wallet.')) void reviewCommission(text(item.id), 'reject') }}>Reject</button></div> : null} /><DataTable profiles={rows.users ?? []} title="Commission rate configuration" rows={(rows.plans ?? []).map((item) => ({ ...item, commission_percent: text(item.commission_percent) + '%' }))} columns={['level','code','name','commission_percent','active']} /></div> : null}

            {section === 'verifications' ? <div className="grid gap-5"><section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[['Total submissions', verificationsWithCustomer.length], ['Awaiting review', verificationCounts.pending], ['Approved', verificationCounts.approved], ['Rejected', verificationCounts.rejected]].map(([label, value]) => <div key={String(label)} className="border border-border bg-card p-4"><p className="text-xs text-ink-soft">{label}</p><p className="display mt-2 text-2xl">{value}</p></div>)}</section><section className="grid gap-3 border border-border bg-card p-4 sm:grid-cols-[1fr_14rem_auto]"><label><span className="eyebrow text-[0.55rem] text-ink-soft">Search submissions</span><input className={inputClass} value={verificationSearch} onChange={(event) => setVerificationSearch(event.target.value)} placeholder="Customer, mobile, ID or document" /></label><label><span className="eyebrow text-[0.55rem] text-ink-soft">Review status</span><select className={inputClass} value={verificationStatus} onChange={(event) => setVerificationStatus(event.target.value)}><option value="all">All statuses</option><option value="pending">Awaiting review</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select><input aria-label="Verification submissions from date" type="date" className={inputClass} value={verificationFromDate} max={verificationToDate || undefined} onChange={(event) => setVerificationFromDate(event.target.value)} /><input aria-label="Verification submissions to date" type="date" className={inputClass} value={verificationToDate} min={verificationFromDate || undefined} onChange={(event) => setVerificationToDate(event.target.value)} /></label><button type="button" className={softButton} disabled={!verificationSearch && verificationStatus === 'all' && !verificationFromDate && !verificationToDate} onClick={() => { setVerificationSearch(''); setVerificationStatus('all'); setVerificationFromDate(''); setVerificationToDate('') }}>Clear filters</button><p className="text-xs text-ink-soft sm:col-span-3">Showing {filteredVerifications.length} of {verificationsWithCustomer.length} submissions. Documents are private; open them only when required for manual review.</p></section><DataTable profiles={rows.users ?? []} title="Customer identity verification" rows={filteredVerifications} columns={['customer_name','customer_mobile','user_id','document_type','document_name','note','status','review_note','submitted_at','reviewed_at']} render={(item) => <div className="flex flex-wrap gap-2"><button type="button" className={softButton} onClick={() => void openIdentityDocument(text(item.document_url))}>View private document</button>{['pending','submitted','under_review'].includes(normalizeAdminStatus(item.status)) ? <><button disabled={busy} className={softButton} onClick={() => updateStatus('verifications', text(item.id), { status: 'approved', reviewed_at: new Date().toISOString(), reviewed_by: user?.id }, 'Identity verification approved.')}>Approve</button><button disabled={busy} className={softButton} onClick={() => updateStatus('verifications', text(item.id), { status: 'rejected', reviewed_at: new Date().toISOString(), reviewed_by: user?.id, review_note: 'Please resubmit a valid document.' }, 'Identity verification rejected.')}>Reject</button></> : null}</div>} /></div> : null}


            {section === 'tasks' ? <div className="grid gap-6"><section className="grid gap-3 sm:grid-cols-4"><div className="border border-border bg-card p-4"><p className="text-xs text-ink-soft">Awaiting review</p><p className="display mt-2 text-2xl">{taskCounts.review}</p></div><div className="border border-border bg-card p-4"><p className="text-xs text-ink-soft">Assigned</p><p className="display mt-2 text-2xl">{taskCounts.assigned}</p></div><div className="border border-border bg-card p-4"><p className="text-xs text-ink-soft">Approved</p><p className="display mt-2 text-2xl">{taskCounts.approved}</p></div><div className="border border-border bg-card p-4"><p className="text-xs text-ink-soft">Returned</p><p className="display mt-2 text-2xl">{taskCounts.returned}</p></div></section><form onSubmit={assignMemberTask} className="grid gap-3 border border-brass/40 bg-card p-6"><div><h2 className="display text-xl">Assign a customer task</h2><p className="mt-1 text-xs text-ink-soft">Tasks are assigned to one customer and submitted by that customer for review.</p></div><div className="grid gap-3 sm:grid-cols-2"><select required className={inputClass} value={taskDraft.user_id} onChange={(event) => setTaskDraft({ ...taskDraft, user_id: event.target.value })}><option value="">Select customer</option>{(rows.users ?? []).map((customer) => <option key={text(customer.id)} value={text(customer.id)}>{text(customer.full_name) || text(customer.mobile) || text(customer.id)}</option>)}</select><select className={inputClass} value={taskDraft.target_level} onChange={(event) => setTaskDraft({ ...taskDraft, target_level: event.target.value })}><option value="0">Target level 0</option>{(rows.plans ?? []).map((plan) => <option key={text(plan.id)} value={text(plan.level)}>Level {text(plan.level)} — {text(plan.name)}</option>)}</select></div><input required maxLength={160} className={inputClass} placeholder="Task title" value={taskDraft.title} onChange={(event) => setTaskDraft({ ...taskDraft, title: event.target.value })} /><textarea maxLength={4000} rows={3} className={inputClass} placeholder="Task instructions and completion requirements" value={taskDraft.detail} onChange={(event) => setTaskDraft({ ...taskDraft, detail: event.target.value })} /><button disabled={busy || !(rows.users ?? []).length} className={buttonClass}>Assign task <ArrowRight /></button></form><section className="grid gap-3 border border-border bg-card p-4"><div className="grid gap-3 sm:grid-cols-2"><input aria-label="Search customer tasks" className={inputClass} placeholder="Customer, mobile, task title or instructions" value={taskSearch} onChange={(event) => setTaskSearch(event.target.value)} /><select aria-label="Filter task status" className={inputClass} value={taskStatusFilter} onChange={(event) => setTaskStatusFilter(event.target.value)}><option value="all">All task statuses</option>{Array.from(new Set(tasksWithCustomer.map((item) => normalizeAdminStatus(item.status || 'assigned')))).sort().map((status) => <option key={status} value={status}>{status.replace(/_/g, ' ')}</option>)}</select><input aria-label="Tasks from date" type="date" className={inputClass} value={taskFromDate} max={taskToDate || undefined} onChange={(event) => setTaskFromDate(event.target.value)} /><input aria-label="Tasks to date" type="date" className={inputClass} value={taskToDate} min={taskFromDate || undefined} onChange={(event) => setTaskToDate(event.target.value)} /></div><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-ink-soft">Showing {filteredMemberTasks.length} of {tasksWithCustomer.length} tasks · {taskCounts.review} awaiting review</p><button type="button" className={softButton} onClick={() => { setTaskSearch(''); setTaskStatusFilter('all'); setTaskFromDate(''); setTaskToDate('') }} disabled={!taskSearch && taskStatusFilter === 'all' && !taskFromDate && !taskToDate}>Clear task filters</button></div></section><DataTable profiles={rows.users ?? []} title="Customer tasks" rows={filteredMemberTasks} columns={['customer_name','customer_mobile','user_id','title','detail','target_level','status','review_note','created_at']} render={(item) => ['submitted','pending','under_review'].includes(normalizeAdminStatus(item.status)) ? <div className="flex gap-2"><button disabled={busy} className={softButton} onClick={() => updateStatus('member_tasks', text(item.id), { status: 'approved', reviewed_at: new Date().toISOString(), reviewed_by: user?.id, review_note: 'Approved' }, 'Task approved.')}>Approve</button><button disabled={busy} className={softButton} onClick={() => updateStatus('member_tasks', text(item.id), { status: 'rejected', reviewed_at: new Date().toISOString(), reviewed_by: user?.id, review_note: 'Please review and resubmit' }, 'Task returned for correction.')}>Return</button></div> : null} /><DataTable profiles={rows.users ?? []} title="Membership plans and levels" rows={rows.plans ?? []} columns={['level','code','name','minimum_amount','profit_percent','commission_percent','active']} render={(item) => <button disabled={busy} className={softButton} onClick={() => updateStatus('membership_plans', text(item.id), { active: !item.active, updated_at: new Date().toISOString(), updated_by: user?.id }, item.active ? 'Membership plan disabled.' : 'Membership plan enabled.')}>{item.active ? 'Disable' : 'Enable'}</button>} /><DataTable profiles={rows.users ?? []} title="Extended member profiles" rows={rows.memberProfiles ?? []} columns={['user_id','address','referral_code','interest','membership_level','created_at']} /></div> : null}

            {section === 'payments' ? <div className="grid gap-6"><form onSubmit={savePaymentDetails} className="grid gap-3 border border-border bg-card p-6"><h2 className="display text-xl">Payment instructions</h2><p className="text-xs text-ink-soft">These instructions are for administrator reference only. Customers must submit a deposit request and contact customer support for guidance. Never enter private API keys here.</p><div className="grid gap-3 sm:grid-cols-2"><input className={inputClass} placeholder="Bank name" value={paymentDetailsDraft.bank_name} onChange={(e) => setPaymentDetailsDraft({ ...paymentDetailsDraft, bank_name: e.target.value })} /><input className={inputClass} placeholder="Account name" value={paymentDetailsDraft.account_name} onChange={(e) => setPaymentDetailsDraft({ ...paymentDetailsDraft, account_name: e.target.value })} /><input className={inputClass} placeholder="Account number" value={paymentDetailsDraft.account_number} onChange={(e) => setPaymentDetailsDraft({ ...paymentDetailsDraft, account_number: e.target.value })} /><input className={inputClass} placeholder="IBAN" value={paymentDetailsDraft.iban} onChange={(e) => setPaymentDetailsDraft({ ...paymentDetailsDraft, iban: e.target.value })} /><input className={inputClass} placeholder="SWIFT / BIC" value={paymentDetailsDraft.swift} onChange={(e) => setPaymentDetailsDraft({ ...paymentDetailsDraft, swift: e.target.value })} /><input className={inputClass} placeholder="Payment note" value={paymentDetailsDraft.note} onChange={(e) => setPaymentDetailsDraft({ ...paymentDetailsDraft, note: e.target.value })} /></div><button disabled={busy} className={buttonClass}>Save payment instructions <ArrowRight /></button></form><DataTable profiles={rows.users ?? []} title="Payment intents (test-mode records only)" rows={rows.payments ?? []} columns={['user_id','kind','amount','amount_charged','currency','provider','mode','status','created_at']} /><DataTable profiles={rows.users ?? []} title="Reservation deposits" rows={rows.reservationDeposits ?? []} columns={['user_id','property_name','amount','amount_charged','currency','mode','created_at']} /><DataTable profiles={rows.users ?? []} title="Payment instructions" rows={rows.paymentDetails ?? []} columns={['bank_name','account_name','account_number','iban','swift','note','updated_at']} /><p className="border border-brass/40 bg-brass/5 p-4 text-xs leading-6">Payment intent and reservation records do not confirm that money was received. A verified payment-provider webhook is required before any live payment or wallet credit.</p></div> : null}


            {section === 'team' ? (adminRole === 'owner' ? <div className="grid gap-6"><form onSubmit={changeOwnerPin} className="grid gap-3 border border-border bg-card p-6"><h2 className="display text-xl">Owner security code</h2><p className="text-xs text-ink-soft">Only the owner can change this private four-digit code. Administrators never need it.</p><input required type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} className={inputClass} placeholder="Current owner code" value={currentOwnerPin} onChange={(e) => setCurrentOwnerPin(e.target.value.replace(/\D/g, '').slice(0, 4))} /><input required type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} className={inputClass} placeholder="New four-digit code" value={newOwnerPin} onChange={(e) => setNewOwnerPin(e.target.value.replace(/\D/g, '').slice(0, 4))} /><input required type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} className={inputClass} placeholder="Confirm new code" value={confirmOwnerPin} onChange={(e) => setConfirmOwnerPin(e.target.value.replace(/\D/g, '').slice(0, 4))} /><button disabled={busy} className={buttonClass}>Change owner code <ArrowRight /></button></form><section className="grid gap-4 border border-border bg-card p-6"><div><h2 className="display text-xl">Add administrator</h2><p className="text-xs text-ink-soft">Enter the email address of an existing registered customer. Administrators can add accounts. Only the Owner can remove administrator access.</p></div><form onSubmit={async (event) => { event.preventDefault(); const email = adminEmail.trim(); if (!email) return; await run(async () => { const { data, error: rpcError } = await requireSupabase().rpc('admin_manage_access', { p_action: 'add', p_email: email, p_user_id: null }); if (rpcError) throw rpcError; setRows((current) => ({ ...current, admins: (data ?? []) as Row[] })); setAdminEmail('') }, 'Administrator access granted.') }} className="grid gap-3 sm:grid-cols-[1fr_auto]"><input required type="email" className={inputClass} placeholder="Registered user email address" value={adminEmail} onChange={(event) => setAdminEmail(event.target.value)} /><button disabled={busy} className={buttonClass}>Grant admin access <ArrowRight /></button></form></section><section className="overflow-hidden border border-border bg-card"><div className="border-b border-border px-5 py-4"><h2 className="display text-xl">Administrator accounts</h2><p className="mt-1 text-xs text-ink-soft">{(rows.admins ?? []).length} administrators</p></div><div className="divide-y divide-border">{[...(rows.admins ?? [])].sort((a, b) => new Date(String(a.created_at)).getTime() - new Date(String(b.created_at)).getTime()).map((admin, index) => <div key={admin.user_id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div className="min-w-0"><p className="break-all text-sm font-medium">{text(admin.email) || 'Email unavailable'}</p><p className="mt-1 text-xs text-ink-soft">{text(admin.role)} · {index === 0 ? 'Owner account' : 'Administrator'} · {date(admin.created_at)}</p></div>{index === 0 ? <span className="text-xs text-ink-soft">Protected owner</span> : <button type="button" disabled={busy} className={softButton} onClick={() => { if (window.confirm('Remove administrator access for this account?')) void run(async () => { const { data, error: rpcError } = await requireSupabase().rpc('admin_manage_access', { p_action: 'remove', p_email: null, p_user_id: admin.user_id }); if (rpcError) throw rpcError; setRows((current) => ({ ...current, admins: (data ?? []) as Row[] })) }, 'Administrator access removed.') }}>Remove access</button>}</div>)}{!(rows.admins ?? []).length ? <p className="px-5 py-8 text-sm text-ink-soft">No administrator accounts found.</p> : null}</div></section><div className="grid gap-5"><form onSubmit={sendCustomerNotification} className="grid gap-3 border border-border bg-card p-6"><h2 className="display text-xl">Send customer notification</h2><p className="text-xs text-ink-soft">Choose a customer account and send a private in-app message. The notification is delivered only to the selected customer.</p><select required className={inputClass} value={notificationDraft.user_id} onChange={(event) => setNotificationDraft({ ...notificationDraft, user_id: event.target.value })}><option value="">Select customer</option>{(rows.users ?? []).map((customer) => <option key={text(customer.id)} value={text(customer.id)}>{text(customer.full_name) || text(customer.mobile) || text(customer.id)}{customer.mobile ? ' · ' + text(customer.mobile) : ''}</option>)}</select><input required maxLength={160} className={inputClass} placeholder="Notification title" value={notificationDraft.title} onChange={(event) => setNotificationDraft({ ...notificationDraft, title: event.target.value })} /><textarea required maxLength={4000} rows={4} className={inputClass} placeholder="Notification message" value={notificationDraft.body} onChange={(event) => setNotificationDraft({ ...notificationDraft, body: event.target.value })} /><button disabled={busy || !(rows.users ?? []).length} className={buttonClass}>Send notification <ArrowRight /></button></form><section className="grid gap-3 sm:grid-cols-3"><div className="border border-border bg-card p-4"><p className="text-xs text-ink-soft">Loaded notifications</p><p className="display mt-2 text-2xl">{notificationsWithCustomer.length}</p></div><div className="border border-border bg-card p-4"><p className="text-xs text-ink-soft">Unread</p><p className="display mt-2 text-2xl">{notificationCounts.unread}</p></div><div className="border border-border bg-card p-4"><p className="text-xs text-ink-soft">Read</p><p className="display mt-2 text-2xl">{notificationCounts.read}</p></div></section><section className="grid gap-3 border border-border bg-card p-4 sm:grid-cols-[1fr_14rem_auto]"><label><span className="eyebrow text-[0.55rem] text-ink-soft">Search notifications</span><input className={inputClass} value={notificationSearch} onChange={(event) => setNotificationSearch(event.target.value)} placeholder="Customer, mobile, title or message" /></label><label><span className="eyebrow text-[0.55rem] text-ink-soft">Read status</span><select className={inputClass} value={notificationStatus} onChange={(event) => setNotificationStatus(event.target.value)}><option value="all">All notifications</option><option value="unread">Unread</option><option value="read">Read</option></select></label><button type="button" className={softButton} disabled={!notificationSearch && notificationStatus === 'all'} onClick={() => { setNotificationSearch(''); setNotificationStatus('all') }}>Clear filters</button><p className="text-xs text-ink-soft sm:col-span-3">Showing {filteredNotifications.length} of {notificationsWithCustomer.length} loaded notifications. Only the latest 100 records are loaded.</p></section><DataTable profiles={rows.users ?? []} title="Customer notifications" rows={filteredNotifications} columns={['customer_name','customer_mobile','user_id','title','body','read_at','created_at']} /></div></div> : <div className="grid gap-5"><section className="grid gap-4 border border-border bg-card p-6"><div><h2 className="display text-xl">Add administrator</h2><p className="mt-2 text-xs leading-6 text-ink-soft">Enter the email address of an existing registered customer account. Administrators can add accounts, but only the Owner can remove administrator access.</p></div><form onSubmit={async (event) => { event.preventDefault(); const email = adminEmail.trim(); if (!email) return; await run(async () => { const { data, error: rpcError } = await requireSupabase().rpc('admin_manage_access', { p_action: 'add', p_email: email, p_user_id: null }); if (rpcError) throw rpcError; setRows((current) => ({ ...current, admins: (data ?? []) as Row[] })); setAdminEmail('') }, 'Administrator access granted.') }} className="grid gap-3 sm:grid-cols-[1fr_auto]"><input required type="email" className={inputClass} placeholder="Registered user email address" value={adminEmail} onChange={(event) => setAdminEmail(event.target.value)} /><button disabled={busy} className={buttonClass}>Grant admin access <ArrowRight /></button></form></section><DataTable profiles={rows.users ?? []} title="Administrator accounts" rows={rows.admins ?? []} columns={['email','role','created_at']} /></div>) : null}

            {section === 'support' ? <div className="grid gap-5"><form onSubmit={saveTelegramSupport} className="grid gap-3 border border-border bg-card p-5"><h2 className="display text-xl">Telegram customer support</h2><p className="text-xs text-ink-soft">Customers will see a Telegram button on their support page. Enter the Telegram username without @. You can change it here at any time.</p><input aria-label="Telegram support username" autoCapitalize="none" autoCorrect="off" spellCheck={false} className={inputClass} value={telegramUsername} onChange={(event) => setTelegramUsername(event.target.value.replace(/\s/g, ''))} placeholder="Telegram username (e.g. MsheirebSupport)" maxLength={33} />{telegramUsername.trim().replace(/^@/, '') ? <a href={`https://t.me/${encodeURIComponent(telegramUsername.trim().replace(/^@/, ''))}`} target="_blank" rel="noopener noreferrer" className="text-sm text-brass underline underline-offset-4">Preview customer Telegram link</a> : <p className="text-xs text-ink-soft">Leave the username empty and save to remove the Telegram button from the customer page.</p>}<button disabled={busy} className={buttonClass}>Save Telegram contact <ArrowRight /></button></form><section className="grid gap-5 lg:grid-cols-[minmax(16rem,0.7fr)_1.3fr]"><div className="border border-border bg-card"><div className="grid gap-3 border-b border-border p-4"><div><h2 className="display text-xl">Support conversations</h2><p className="mt-1 text-xs text-ink-soft">Showing {filteredSupportThreads.length} of {(rows.threads ?? []).length} conversations · {supportThreadCounts.open} open · {supportThreadCounts.closed} closed</p></div><input aria-label="Search support conversations" className={inputClass} placeholder="Search customer ID, subject or conversation ID" value={supportSearch} onChange={(event) => setSupportSearch(event.target.value)} /><div className="flex flex-wrap gap-2"><select aria-label="Filter support status" className={inputClass} value={supportStatus} onChange={(event) => setSupportStatus(event.target.value)}><option value="all">All statuses</option>{Array.from(new Set((rows.threads ?? []).map((thread) => normalizeAdminStatus(thread.status || 'open')))).sort().map((status) => <option key={status} value={status}>{status.replace(/_/g, ' ')}</option>)}</select><button type="button" className={softButton} onClick={() => { setSupportSearch(''); setSupportStatus('all') }}>Clear filters</button></div></div><div className="divide-y divide-border">{filteredSupportThreads.map((thread) => <button key={thread.id} onClick={() => setSelectedThread(text(thread.id))} className={selectedThread === thread.id ? 'block w-full bg-brass/10 px-5 py-4 text-left' : 'block w-full px-5 py-4 text-left hover:bg-brass/5'}><b className="block text-xs">{text(thread.customer_name) || 'Unknown customer'}</b><span className="mt-1 block break-all text-[0.65rem] text-ink-soft">{text(thread.customer_mobile) || 'No mobile on profile'}</span><span className="mt-1 block break-all text-[0.65rem] text-ink-soft">{text(thread.subject) || 'Support conversation'} · {text(thread.status || 'open')} · {date(thread.updated_at)}</span><span className="mt-1 block break-all font-mono text-[0.58rem] tracking-widest text-ink-soft">Customer ID: {customerNumber(thread.user_id)}</span></button>)}{!filteredSupportThreads.length ? <p className="p-5 text-sm text-ink-soft">No conversations match these filters.</p> : null}</div></div><SupportConversation key={selectedThread + '-' + supportMessageVersion} threadId={selectedThread} customerId={text(selectedSupportThread?.user_id)} status={text(selectedSupportThread?.status || 'open')} onStatusChange={changeSupportStatus} onSend={sendReply} reply={reply} setReply={setReply} busy={busy} /></section></div> : null}

            
            {section === 'settings' ? <div className="grid gap-6">
              <form onSubmit={saveHomeContent} className="grid gap-3 border border-brass/40 bg-card p-5">
                <div><h2 className="display text-xl">Edit Homepage</h2><p className="mt-1 text-xs text-ink-soft">These fields update the public homepage hero after you save and publish.</p></div>
                <label className="grid gap-2 text-xs text-ink-soft">Page title<input required maxLength={120} className={inputClass} value={homeContentDraft.title} onChange={(event) => setHomeContentDraft((current) => ({ ...current, title: event.target.value }))} /></label>
                <label className="grid gap-2 text-xs text-ink-soft">Eyebrow<input maxLength={120} className={inputClass} value={homeContentDraft.eyebrow} onChange={(event) => setHomeContentDraft((current) => ({ ...current, eyebrow: event.target.value }))} /></label>
                <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-2 text-xs text-ink-soft">Main heading<input required maxLength={100} className={inputClass} value={homeContentDraft.headline} onChange={(event) => setHomeContentDraft((current) => ({ ...current, headline: event.target.value }))} /></label><label className="grid gap-2 text-xs text-ink-soft">Highlighted heading<input required maxLength={100} className={inputClass} value={homeContentDraft.highlight} onChange={(event) => setHomeContentDraft((current) => ({ ...current, highlight: event.target.value }))} /></label></div>
                <label className="grid gap-2 text-xs text-ink-soft">Introduction<textarea required rows={4} maxLength={3000} className={inputClass} value={homeContentDraft.content} onChange={(event) => setHomeContentDraft((current) => ({ ...current, content: event.target.value }))} /></label>
                <button disabled={busy} className={buttonClass}>Save and publish Homepage <ArrowRight /></button>
              </form>
              <div className="grid gap-5 lg:grid-cols-2">
                {(['terms','about'] as const).map((slug) => {
                  const draft = siteContentDrafts[slug]
                  const label = slug === 'terms' ? 'Terms & Conditions' : 'About Us'
                  return <form key={slug} onSubmit={saveSiteContent(slug)} className="grid content-start gap-3 border border-brass/40 bg-card p-5">
                    <div><h2 className="display text-xl">Edit {label}</h2><p className="mt-1 text-xs text-ink-soft">Changes are published to the customer-facing {slug === 'terms' ? 'Terms' : 'About'} page when you save.</p></div>
                    <label className="grid gap-2 text-xs text-ink-soft">Page title<input required maxLength={120} className={inputClass} value={draft.title} onChange={(event) => setSiteContentDrafts((current) => ({ ...current, [slug]: { ...current[slug], title: event.target.value } }))} /></label>
                    <label className="grid gap-2 text-xs text-ink-soft">{slug === 'about' ? 'Introduction' : 'Page content'}<textarea required={slug === 'terms'} rows={12} maxLength={30000} className={inputClass + ' min-h-64 resize-y'} value={draft.content} onChange={(event) => setSiteContentDrafts((current) => ({ ...current, [slug]: { ...current[slug], content: event.target.value } }))} placeholder={`Write the ${label} content here…`} /></label>
                    {slug === 'about' ? <section className="grid gap-3 border-t border-border pt-4"><div className="flex items-center justify-between gap-3"><div><h3 className="font-medium">About Us sections</h3><p className="text-xs text-ink-soft">Add content columns with a header and description.</p></div><button type="button" className={softButton + ' whitespace-nowrap'} onClick={() => setSiteContentDrafts((current) => ({ ...current, about: { ...current.about, sections: [...current.about.sections, { header: '', description: '' }] } }))}><span aria-hidden="true">＋</span> Add section</button></div>{draft.sections.map((item, index) => <div key={index} className="grid gap-2 border border-border p-3"><div className="flex items-center justify-between"><span className="text-xs font-medium">Section {index + 1}</span><button type="button" className="text-xs text-red-500 underline" onClick={() => setSiteContentDrafts((current) => ({ ...current, about: { ...current.about, sections: current.about.sections.filter((_, itemIndex) => itemIndex !== index) } }))}>Remove</button></div><input required maxLength={120} className={inputClass} placeholder="Section header" value={item.header} onChange={(event) => setSiteContentDrafts((current) => ({ ...current, about: { ...current.about, sections: current.about.sections.map((section, itemIndex) => itemIndex === index ? { ...section, header: event.target.value } : section) } }))} /><textarea required rows={4} maxLength={5000} className={inputClass} placeholder="Section description" value={item.description} onChange={(event) => setSiteContentDrafts((current) => ({ ...current, about: { ...current.about, sections: current.about.sections.map((section, itemIndex) => itemIndex === index ? { ...section, description: event.target.value } : section) } }))} /></div>)}</section> : null}
                    <button disabled={busy} className={buttonClass}>Save and publish {label} <ArrowRight /></button>
                  </form>
                })}
              </div>

              <section className="grid gap-4 border border-border bg-card p-5"><div><h2 className="display text-xl">Property price labels</h2><p className="mt-1 text-xs text-ink-soft">Update the public price text shown for each property slug.</p></div>{(rows.prices ?? []).map((item) => <form key={item.id} onSubmit={(event) => { event.preventDefault(); void run(async () => { const { error: saveError } = await requireSupabase().from('property_prices').update({ price_label: priceDrafts[text(item.id)], updated_at: new Date().toISOString(), updated_by: user?.id }).eq('id', item.id); if (saveError) throw saveError }, 'Property price label saved.') }} className="grid items-center gap-2 border-t border-border pt-3 sm:grid-cols-[1fr_1fr_auto]"><label className="text-sm font-medium">{text(item.slug)}</label><input required maxLength={120} className={inputClass} value={priceDrafts[text(item.id)] ?? ''} onChange={(event) => setPriceDrafts({ ...priceDrafts, [text(item.id)]: event.target.value })} /><button disabled={busy} className={softButton}>Save label</button></form>)}</section>
              <form onSubmit={createMembershipPlan} className="grid gap-3 border border-brass/40 bg-card p-5"><div><h2 className="display text-xl">Create investment plan</h2><p className="mt-1 text-xs text-ink-soft">Set the minimum investment and the editable profit and commission percentages. Percentages are estimates only and do not guarantee a return.</p></div><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3"><input required maxLength={48} className={inputClass} placeholder="Plan code (e.g. level-1)" value={newPlanDraft.code} onChange={(event) => setNewPlanDraft({ ...newPlanDraft, code: event.target.value })} /><input required maxLength={100} className={inputClass} placeholder="Plan name" value={newPlanDraft.name} onChange={(event) => setNewPlanDraft({ ...newPlanDraft, name: event.target.value })} /><input required type="number" min="0" step="1" className={inputClass} placeholder="Level" value={newPlanDraft.level} onChange={(event) => setNewPlanDraft({ ...newPlanDraft, level: event.target.value })} /><input required type="number" min="0" step="0.01" className={inputClass} placeholder="Minimum amount (OMR)" value={newPlanDraft.minimum_amount} onChange={(event) => setNewPlanDraft({ ...newPlanDraft, minimum_amount: event.target.value })} /><input required type="number" min="0" max="100" step="0.0001" className={inputClass} placeholder="Profit percentage" value={newPlanDraft.profit_percent} onChange={(event) => setNewPlanDraft({ ...newPlanDraft, profit_percent: event.target.value })} /><input required type="number" min="0" max="100" step="0.0001" className={inputClass} placeholder="Commission percentage" value={newPlanDraft.commission_percent} onChange={(event) => setNewPlanDraft({ ...newPlanDraft, commission_percent: event.target.value })} /></div><label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={newPlanDraft.active} onChange={(event) => setNewPlanDraft({ ...newPlanDraft, active: event.target.checked })} /> Make this plan available for new investment requests</label><button disabled={busy} className={buttonClass}>Create investment plan <ArrowRight /></button></form>
              <section className="grid gap-4 border border-border bg-card p-5"><div><h2 className="display text-xl">Membership plan settings</h2><p className="mt-1 text-xs text-ink-soft">Changing percentages changes displayed plan terms. Do not advertise guaranteed returns unless legally approved and funded.</p></div>{(rows.plans ?? []).map((item) => { const draft = planDrafts[text(item.id)] ?? { name: text(item.name), minimum_amount: text(item.minimum_amount), profit_percent: text(item.profit_percent), commission_percent: text(item.commission_percent), active: Boolean(item.active) }; return <form key={item.id} onSubmit={(event) => { event.preventDefault(); void run(async () => { const minimum = Number(draft.minimum_amount), profit = Number(draft.profit_percent), commission = Number(draft.commission_percent); if (!draft.name.trim() || draft.name.trim().length > 100) throw new Error('Plan name is required and must be 100 characters or fewer.'); if (![minimum, profit, commission].every(Number.isFinite) || minimum < 0 || profit < 0 || commission < 0 || profit > 100 || commission > 100) throw new Error('Enter valid non-negative amounts and percentages no greater than 100.'); const { error: saveError } = await requireSupabase().from('membership_plans').update({ name: draft.name.trim(), minimum_amount: minimum, profit_percent: profit, commission_percent: commission, active: draft.active, updated_at: new Date().toISOString(), updated_by: user?.id }).eq('id', item.id); if (saveError) throw saveError }, 'Membership plan settings saved.') }} className="grid gap-2 border-t border-border pt-4"><p className="text-sm font-medium">Level {text(item.level)} · {text(item.code)}</p><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4"><input required className={inputClass} aria-label="Plan name" value={draft.name} onChange={(event) => setPlanDrafts({ ...planDrafts, [text(item.id)]: { ...draft, name: event.target.value } })} /><input required type="number" min="0" step="0.01" className={inputClass} aria-label="Minimum amount" placeholder="Minimum amount" value={draft.minimum_amount} onChange={(event) => setPlanDrafts({ ...planDrafts, [text(item.id)]: { ...draft, minimum_amount: event.target.value } })} /><input required type="number" min="0" max="100" step="0.0001" className={inputClass} aria-label="Profit percentage" placeholder="Profit %" value={draft.profit_percent} onChange={(event) => setPlanDrafts({ ...planDrafts, [text(item.id)]: { ...draft, profit_percent: event.target.value } })} /><input required type="number" min="0" max="100" step="0.0001" className={inputClass} aria-label="Commission percentage" placeholder="Commission %" value={draft.commission_percent} onChange={(event) => setPlanDrafts({ ...planDrafts, [text(item.id)]: { ...draft, commission_percent: event.target.value } })} /></div><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={draft.active} onChange={(event) => setPlanDrafts({ ...planDrafts, [text(item.id)]: { ...draft, active: event.target.checked } })} /> Available for new investment requests</label><button disabled={busy} className={softButton + ' justify-self-start'}>Save plan settings</button></form> })}</section>
            </div> : null}

            <div className="mt-8 flex items-center justify-between border-t border-border pt-5"><p className="text-xs text-ink-soft">Signed in as {user?.email}</p><button type="button" disabled={busy} onClick={() => void load()} className={softButton}>Refresh data</button></div>
          </> : null}
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}

function DataTable({ title, rows, columns, render, profiles = [] }: { title: string; rows: Row[]; columns: string[]; render?: (row: Row) => React.ReactNode; profiles?: Row[] }) {
  const visibleColumns = columns.slice(0, 3)
  const displayValue = (row: Row, column: string) => {
    const value = row[column]
    if (column.endsWith('_at')) return date(value)
    if (column === 'user_id' || column === 'source_user_id' || column === 'actor_id') {
      const profile = profiles.find((item) => text(item.id) === text(value))
      return profile?.member_code ? String(profile.member_code).padStart(4, '0') : '—'
    }
    if (column === 'payout_details') return typeof value === 'string' ? value : text(value?.instructions || Object.entries(value ?? {}).map(([key, item]) => `${key}: ${String(item)}`).join(' · ') || '—')
    if (column === 'currency' && text(value) !== 'OMR') return 'Legacy non-OMR (not converted)'
    if (value && typeof value === 'object') return JSON.stringify(value)
    return text(value) || '—'
  }
  return <section className="overflow-hidden border border-border bg-card">
    <div className="border-b border-border px-4 py-3 sm:px-5"><h2 className="display text-lg">{title}</h2><p className="mt-1 text-xs text-ink-soft">{rows.length} records</p></div>
    <div className="overflow-x-auto">
      <table className="w-full min-w-[30rem] text-left text-xs">
        <thead className="bg-muted/40 text-ink-soft"><tr>{visibleColumns.map((column) => <th key={column} className="px-3 py-2.5 font-medium">{column.replaceAll('_', ' ')}</th>)}{render ? <th className="px-3 py-2.5">Actions</th> : null}</tr></thead>
        <tbody className="divide-y divide-border">
          {rows.map((row, index) => <tr key={text(row.id) || index}>
            {visibleColumns.map((column) => <td key={column} className="max-w-48 px-3 py-3 align-middle"><span className="block max-w-48 truncate" title={displayValue(row, column)}>{displayValue(row, column)}</span></td>)}
            {render ? <td className="px-3 py-2">{render(row)}</td> : null}
          </tr>)}
        </tbody>
      </table>
      {!rows.length ? <p className="px-5 py-8 text-sm text-ink-soft">No records to display.</p> : null}
    </div>
  </section>
}

function SupportConversation({ threadId, customerId, status, onStatusChange, onSend, reply, setReply, busy }: { threadId: string; customerId: string; status: string; onStatusChange: (status: 'open' | 'closed') => void; onSend: (event: FormEvent<HTMLFormElement>) => void; reply: string; setReply: (value: string) => void; busy: boolean }) {
  const [messages, setMessages] = useState<Row[]>([])
  const [loadError, setLoadError] = useState('')
  useEffect(() => {
    let active = true
    if (!threadId) { setMessages([]); return }
    void requireSupabase().from('support_messages').select('*').eq('thread_id', threadId).order('created_at').then(({ data, error }) => {
      if (!active) return
      if (error) setLoadError(error.message)
      else { setLoadError(''); setMessages((data ?? []) as Row[]) }
    })
    return () => { active = false }
  }, [threadId])
  return <div className="flex min-h-80 flex-col border border-border bg-card"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4"><div><h2 className="display text-xl">Conversation</h2><p className="mt-1 text-[0.65rem] text-ink-soft">Status: {status}</p></div>{threadId ? status.toLowerCase() === 'closed' ? <button type="button" disabled={busy} onClick={() => onStatusChange('open')} className={softButton}>Reopen conversation</button> : <button type="button" disabled={busy} onClick={() => onStatusChange('closed')} className={softButton}>Close conversation</button> : null}</div>{!threadId ? <p className="m-auto p-6 text-sm text-ink-soft">Select a support conversation.</p> : <><div className="flex-1 space-y-3 p-5">{loadError ? <p role="alert" className="text-xs text-destructive">{loadError}</p> : null}{messages.map((message) => { const fromCustomer = text(message.sender_id) === customerId; return <article key={message.id} className={fromCustomer ? 'mr-5 border border-border bg-card p-3' : 'ml-5 border border-brass/30 bg-brass/5 p-3'}><p className="mb-1 text-[0.6rem] font-semibold uppercase tracking-wider text-ink-soft">{fromCustomer ? 'Customer' : 'Admin'}</p><p className="whitespace-pre-wrap break-words text-xs leading-6">{text(message.message)}</p><p className="mt-2 text-right text-[0.6rem] text-ink-soft">{date(message.created_at)}</p></article> })}</div>{status.toLowerCase() === 'closed' ? <div className="border-t border-border bg-background p-5"><p className="text-sm text-ink-soft">This conversation is closed. Reopen it to send another reply.</p></div> : <form onSubmit={onSend} className="grid gap-3 border-t border-border p-5"><textarea required rows={3} maxLength={5000} className={inputClass} placeholder="Write a reply…" value={reply} onChange={(event) => setReply(event.target.value)} /><div className="flex items-center justify-between gap-3"><span className="text-[0.65rem] text-ink-soft">{reply.length}/5000</span><button disabled={busy || !reply.trim()} className={buttonClass}>Send reply <ArrowRight /></button></div></form>}</>}</div>
}

function CreditScoreGauge({ score }: { score: number }) {
  const value = Math.max(0, Math.min(100, score))
  const angle = -90 + (value / 100) * 180
  const x = 170 + 105 * Math.cos(angle * Math.PI / 180)
  const y = 166 + 105 * Math.sin(angle * Math.PI / 180)
  const label = value < 30 ? 'Needs improvement' : value < 50 ? 'Fair' : value < 70 ? 'Good' : value < 85 ? 'Very good' : 'Excellent'
  const segments = [{ color: '#dc5555', start: 0, end: 36 }, { color: '#e9a23b', start: 36, end: 72 }, { color: '#d8c943', start: 72, end: 108 }, { color: '#8fbd54', start: 108, end: 144 }, { color: '#15966b', start: 144, end: 180 }]
  return <div className="text-center"><svg viewBox="0 0 340 220" className="mx-auto w-full max-w-[380px]" role="img" aria-label={`Credit score ${value} out of 100`}><path d="M42 166 A128 128 0 0 1 298 166" fill="none" stroke="#e5e7eb" strokeWidth="22" strokeLinecap="round"/>{segments.map((segment, index) => <path key={index} d={`M ${170+128*Math.cos((180-segment.start)*Math.PI/180)} ${166-128*Math.sin((180-segment.start)*Math.PI/180)} A128 128 0 0 1 ${170+128*Math.cos((180-segment.end)*Math.PI/180)} ${166-128*Math.sin((180-segment.end)*Math.PI/180)}`} fill="none" stroke={segment.color} strokeWidth="22" strokeLinecap="round"/>)}<path d={`M170 166 L${x} ${y}`} stroke="currentColor" strokeWidth="5" strokeLinecap="round"/><circle cx="170" cy="166" r="10" fill="currentColor"/><text x="170" y="126" fontSize="38" fontWeight="700" textAnchor="middle" fill="currentColor">{value}</text><text x="170" y="146" fontSize="12" fontWeight="600" textAnchor="middle" fill="currentColor">{label.toUpperCase()}</text><text x="34" y="198" fontSize="12" fill="currentColor">0</text><text x="306" y="198" fontSize="12" textAnchor="end" fill="currentColor">100</text></svg><p className="font-semibold text-emerald-700">{label} Credit Score</p><p className="mt-1 text-xs text-ink-soft">{value} / 100</p></div>
}
