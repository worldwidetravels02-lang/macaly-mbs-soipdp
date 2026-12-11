import { WorkspaceSidebar } from '../components/workspace-sidebar'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useState } from 'react'
import { requireSupabase } from '@/lib/supabase-client'

type Currency = string
type Section = 'creditScore' | 'records' | 'cashin' | 'cashout' | 'bank' | 'bindForm' | 'password' | 'withdrawalPassword' | 'deposit' | 'terms'
type BankAccount = { id: string; account_holder: string; bank_name: string; iban: string; account_number: string; mobile_number: string; created_at: string }
type RecordRow = { id: string; type: string; description: string; amount: number; currency: Currency; status: string; created_at: string }
const menu: {id: Section; label: string; icon: string}[] = [
  {id:'creditScore',label:'Credit Score',icon:'shield-check'},{id:'records',label:'Records',icon:'receipt'},{id:'cashin',label:'Cash in',icon:'plus-circle'},
  {id:'cashout',label:'Cash out',icon:'arrow-up-right'},{id:'bank',label:'Bind wallet',icon:'wallet'},
  {id:'password',label:'Change password',icon:'lock'},{id:'withdrawalPassword',label:'Withdrawal password',icon:'shield'},
  {id:'deposit',label:'About Us',icon:'info'},{id:'terms',label:'Terms & conditions',icon:'file-text'},
]
const field = 'w-full rounded-md border border-[#e5e1dc] bg-white px-4 py-3 text-sm text-[#292722] outline-none focus:border-[#b89b59]'
const button = 'rounded-md bg-[#201d1b] px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50'
const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[ _-]+/g,' ').trim()
const money = (v: number) => new Intl.NumberFormat('en', { style: 'currency', currency: 'OMR', maximumFractionDigits: 2 }).format(Number.isFinite(v) ? v : 0)
const recordedMoney = (v: number, c: Currency) => c === 'OMR' ? money(v) : 'Legacy non-OMR record (not converted)'
const fmtDate = (v: string) => new Intl.DateTimeFormat('en-GB',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(v))
export const Route = createFileRoute('/account')({ component: AccountPage })

function AccountPage() {
  const navigate = useNavigate()
  const [userId,setUserId] = useState('')
  const [memberCode,setMemberCode] = useState<number | null>(null)
  const [name,setName] = useState('Member')
  const [mobile,setMobile] = useState('')
  const [email,setEmail] = useState('')
  const [section,setSection] = useState<Section | null>(null)
  const [records,setRecords] = useState<RecordRow[]>([])
  const [banks,setBanks] = useState<BankAccount[]>([])
  const [balance,setBalance] = useState(0)
  const [creditScore,setCreditScore] = useState(600)
  const [creditHistory,setCreditHistory] = useState<any[]>([])
  const [hold,setHold] = useState(0)
  const [reservedWithdrawals,setReservedWithdrawals] = useState(0)
  const [projects,setProjects] = useState(0)
  const [trialBonus,setTrialBonus] = useState(0)
  const [todayRevenue,setTodayRevenue] = useState(0)
  const [totalCommission,setTotalCommission] = useState(0)
  const [termsContent,setTermsContent] = useState('')
  const [aboutPage,setAboutPage] = useState<{title:string;intro:string;sections:{header:string;description:string}[]}|null>(null)
  const [filter,setFilter] = useState('All')
  const [loading,setLoading] = useState(true)
  const [busy,setBusy] = useState(false)
  const [notice,setNotice] = useState('')
  const [error,setError] = useState('')
  const [amount,setAmount] = useState('')
  const [bankId,setBankId] = useState('')
  const [withdrawalCode,setWithdrawalCode] = useState('')
  const [hasWithdrawalCode,setHasWithdrawalCode] = useState(false)
  const [accountHolder,setAccountHolder] = useState('')
  const [bankName,setBankName] = useState('')
  const [iban,setIban] = useState('')
  const [accountNumber,setAccountNumber] = useState('')
  const [bankMobile,setBankMobile] = useState('')
  const [currentPassword,setCurrentPassword] = useState('')
  const [newPassword,setNewPassword] = useState('')
  const [confirmPassword,setConfirmPassword] = useState('')
  const [newWithdrawalCode,setNewWithdrawalCode] = useState('')
  const [confirmWithdrawalCode,setConfirmWithdrawalCode] = useState('')

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const db = requireSupabase()
      const {data:auth,error:authError} = await db.auth.getUser()
      if(authError) throw authError
      if(!auth.user){setUserId('');return}
      const id=auth.user.id
      setUserId(id); setEmail(auth.user.email ?? '')
      const omanDateParts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Muscat', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
      const omanYear = Number(omanDateParts.find(p => p.type === 'year')?.value)
      const omanMonth = Number(omanDateParts.find(p => p.type === 'month')?.value)
      const omanDay = Number(omanDateParts.find(p => p.type === 'day')?.value)
      // Oman is UTC+4. Query the exact local day so the daily total is not limited by the 300-row history page.
      const omanDayStart = new Date(Date.UTC(omanYear, omanMonth - 1, omanDay) - 4 * 60 * 60 * 1000).toISOString()
      const omanNextDayStart = new Date(Date.UTC(omanYear, omanMonth - 1, omanDay + 1) - 4 * 60 * 60 * 1000).toISOString()
      const [profile, wallet, tx, comm, topups, withdrawals, investments, bankRows, codeResult, holdRows, trialBonusRows, todayCommissionCredits, termsPage, aboutPageResult, creditScoreResult, creditHistoryResult] = await Promise.all([
        db.from('profiles').select('full_name,mobile,member_code').eq('id',id).maybeSingle(),
        db.from('wallet_balances').select('balance').eq('user_id',id).eq('currency','OMR').maybeSingle(),
        db.from('wallet_transactions').select('id,transaction_type,direction,amount,currency,status,description,created_at').eq('user_id',id).order('created_at',{ascending:false}).limit(300),
        db.from('commission_records').select('id,amount,currency,status,created_at,commission_type,description,wallet_transaction_id').eq('user_id',id).order('created_at',{ascending:false}).limit(300),
        db.from('topup_requests').select('id,amount,currency,status,created_at').eq('user_id',id).order('created_at',{ascending:false}).limit(200),
        db.from('withdrawal_requests').select('id,amount,currency,status,created_at,payout_details').eq('user_id',id).order('created_at',{ascending:false}).limit(200),
        db.from('investment_requests').select('id,amount,currency,status,created_at,property_name,plan_code').eq('user_id',id).order('created_at',{ascending:false}).limit(200),
        db.from('member_bank_accounts').select('id,account_holder,bank_name,iban,account_number,mobile_number,created_at').eq('user_id',id).order('created_at',{ascending:false}),
        db.rpc('member_has_withdrawal_password'),
        db.from('wallet_holds').select('amount,released_amount,currency,status').eq('user_id',id).eq('status','active'),
        db.from('trial_bonus_transactions').select('id,direction,amount,currency,description,created_at').eq('user_id',id).order('created_at',{ascending:false}).limit(300),
        db.from('wallet_transactions').select('amount').eq('user_id',id).eq('transaction_type','commission').eq('direction','credit').eq('status','posted').eq('currency','OMR').gte('created_at',omanDayStart).lt('created_at',omanNextDayStart),
        db.from('site_content').select('title,content').eq('slug','terms').eq('published',true).maybeSingle(),
        db.from('site_content').select('title,content').eq('slug','about').eq('published',true).maybeSingle(),
        db.from('member_credit_scores').select('score,updated_at').eq('user_id',id).maybeSingle(),
        db.from('member_credit_score_history').select('id,previous_score,new_score,adjustment,reason,created_at').eq('user_id',id).order('created_at',{ascending:false}).limit(20),
      ])
      if(profile.error) throw profile.error
      if(wallet.error) throw wallet.error
      if(tx.error) throw tx.error
      if(comm.error) throw comm.error
      if(topups.error) throw topups.error
      if(withdrawals.error) throw withdrawals.error
      if(investments.error) throw investments.error
      if(bankRows.error) throw bankRows.error
      if(codeResult.error) throw new Error('Apply the account security migration first: '+codeResult.error.message)
      if(holdRows.error) throw holdRows.error
      if(trialBonusRows.error) throw trialBonusRows.error
      if(creditScoreResult.error) throw creditScoreResult.error
      if(creditHistoryResult.error) throw creditHistoryResult.error
      setCreditScore(Number(creditScoreResult.data?.score ?? 600))
      setCreditHistory(creditHistoryResult.data ?? [])
      setName(profile.data?.full_name || auth.user.user_metadata?.full_name || auth.user.email?.split('@')[0] || 'Member')
      setMobile(profile.data?.mobile || auth.user.user_metadata?.mobile || '')
      setMemberCode(profile.data?.member_code == null ? null : Number(profile.data.member_code))
      setBalance(Number(wallet.data?.balance ?? 0))
      setTermsContent(termsPage.data?.content ? String(termsPage.data.content) : '')
      const aboutRaw = aboutPageResult.data?.content ? String(aboutPageResult.data.content) : ''
      let aboutIntro = aboutRaw
      let aboutSections: {header:string;description:string}[] = []
      try {
        const parsed = JSON.parse(aboutRaw)
        if (parsed?.format === 'msheireb-about-sections-v1') {
          aboutIntro = typeof parsed.intro === 'string' ? parsed.intro : ''
          aboutSections = Array.isArray(parsed.sections) ? parsed.sections.filter((item:any)=>item && typeof item.header === 'string' && typeof item.description === 'string') : []
        }
      } catch { /* Published plain-text About Us content remains supported. */ }
      setAboutPage(aboutPageResult.data ? {title:String(aboutPageResult.data.title || 'About Us'),intro:aboutIntro,sections:aboutSections} : null)

      const activeHolds=(holdRows.data ?? []).filter((r:any)=>r.currency==='OMR')
      setHold(activeHolds.reduce((n:number,r:any)=>n+Math.max(0,Number(r.amount||0)-Number(r.released_amount||0)),0))
      setReservedWithdrawals((withdrawals.data ?? []).filter((r:any)=>r.currency==='OMR' && ['pending'].includes(norm(r.status))).reduce((n:number,r:any)=>n+Number(r.amount||0),0))
      setBanks((bankRows.data ?? []) as BankAccount[])
      setBankId((bankRows.data?.[0] as any)?.id ?? '')
      setHasWithdrawalCode(Boolean(codeResult.data))
      setProjects(investments.data?.length ?? 0)
      const commissionRows=(comm.data ?? []) as any[]
      const creditedCommissions=commissionRows.filter(r=>r.currency==='OMR' && norm(r.status)==='credited')
      setTotalCommission(creditedCommissions.reduce((n,r)=>n+Number(r.amount||0),0))
      if (todayCommissionCredits.error) throw todayCommissionCredits.error
      // Today’s Revenue reflects commission money actually posted to the wallet today, not when a pending commission was first created.
      setTodayRevenue((todayCommissionCredits.data ?? []).reduce((n:number,r:any)=>n+Number(r.amount||0),0))
      const trialBonusEntries=(trialBonusRows.data ?? []) as any[]
      setTrialBonus(trialBonusEntries.filter(r=>r.currency==='OMR').reduce((n,r)=>n+(r.direction==='credit'?1:-1)*Number(r.amount||0),0))
      const mapped:RecordRow[]=[]
      for(const r of (tx.data ?? []) as any[]) { const source=norm([r.transaction_type,r.description].join(' ')); const type=source.includes('admin debit')||source.includes('admin manual debit')||source.includes('premium project debit')?'Wallet deduction':source.includes('welcome bonus')?'Welcome bonus':source.includes('trial bonus')?'Trial bonus':source.includes('trial reset')?'Trial reset':source.includes('negative balance hold release')?'Hold balance release':source.includes('refund')?'Refund':source.includes('commission')?'Commission':source.includes('deposit')||source.includes('topup')?'Cash in':source.includes('withdrawal')?'Cash out':source.includes('investment')||source.includes('property')?'Property':source.includes('activation')||source.includes('profit')?'Activation':'Adjustment'; mapped.push({id:r.id,type,description:r.description || r.transaction_type,amount:(r.direction==='debit'?-1:1)*Number(r.amount),currency:r.currency,status:r.status,created_at:r.created_at}) }
      for(const r of commissionRows) { if(norm(r.status)==='credited' && r.wallet_transaction_id) continue; mapped.push({id:r.id,type:'Commission',description:r.description || r.commission_type || 'Commission',amount:Number(r.amount),currency:r.currency,status:r.status,created_at:r.created_at}) }
      for(const r of trialBonusEntries) mapped.push({id:r.id,type:'Trial bonus',description:r.description || 'Trial Bonus',amount:(r.direction==='debit'?-1:1)*Number(r.amount),currency:r.currency,status:'posted',created_at:r.created_at})
      for(const r of (topups.data ?? []) as any[]) mapped.push({id:r.id,type:'Cash in',description:'Deposit request',amount:Number(r.amount),currency:r.currency,status:r.status,created_at:r.created_at})
      for(const r of (withdrawals.data ?? []) as any[]) if(['pending','rejected','cancelled'].includes(norm(r.status))) mapped.push({id:r.id,type:'Cash out',description:'Withdrawal request',amount:0,currency:r.currency,status:r.status,created_at:r.created_at})
      for(const r of (investments.data ?? []) as any[]) mapped.push({id:r.id,type:'Property',description:(r.plan_code || 'Project')+' · '+r.property_name,amount:Number(r.amount),currency:r.currency,status:norm(r.status)==='funded'?'Funded':norm(r.plan_code)==='project order' && norm(r.status)==='pending'?'Processing':r.status,created_at:r.created_at})
      setRecords(mapped.sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)))
    } catch(e) {setError(e instanceof Error?e.message:'Could not load your account.')}
    finally {setLoading(false)}
  },[])

  useEffect(()=>{void load();const db=requireSupabase();const {data:listener}=db.auth.onAuthStateChange(()=>{void load()});return()=>listener.subscription.unsubscribe()},[load])

  async function saveBank(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setError('');setNotice('')
    try{
      if(!userId) throw new Error('Please sign in again.')
      const {data,error:e}=await requireSupabase().from('member_bank_accounts').insert({user_id:userId,account_holder:accountHolder.trim(),bank_name:bankName.trim(),iban:iban.trim(),account_number:accountNumber.trim(),mobile_number:bankMobile.trim()}).select('id,account_holder,bank_name,iban,account_number,mobile_number,created_at').single()
      if(e) throw e
      setBanks(old=>[data as BankAccount,...old]);setBankId(data.id);setSection('bank');setAccountHolder('');setBankName('');setIban('');setAccountNumber('');setBankMobile('');setNotice('Bank account saved successfully.')
    }catch(e){setError(e instanceof Error?e.message:'Could not save bank account.')}finally{setBusy(false)}
  }

  async function requestCashOut(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setError('');setNotice('')
    try{
      const value=Number(amount)
      if(!Number.isFinite(value)||value<3) throw new Error('Minimum withdrawal is OMR 3.')
      if(!bankId || !banks.some(b=>b.id===bankId)) throw new Error('No bank account is bound. Bind a bank account first.')
      if(!hasWithdrawalCode) throw new Error('Withdrawal password not set. Set withdrawal password first.')
      if(!/^\d{6,12}$/.test(withdrawalCode)) throw new Error('Enter your 6 to 12 digit withdrawal password.')
      const db=requireSupabase()
      const {data:valid,error:verifyError}=await db.rpc('member_verify_withdrawal_password',{p_password:withdrawalCode})
      if(verifyError) throw verifyError
      if(!valid) throw new Error('Incorrect withdrawal password.')
      const selected=banks.find(b=>b.id===bankId)!
      if(value>Math.max(0,balance-hold-reservedWithdrawals)) throw new Error('Insufficient available wallet balance after active holds and existing withdrawals.')
      const {error:insertError}=await db.from('withdrawal_requests').insert({user_id:userId,amount:value,currency:'OMR',status:'pending',payout_method:'Bank transfer',payout_details:{bank_account_id:selected.id,bank_name:selected.bank_name,account_holder:selected.account_holder,account_number_last4:selected.account_number.slice(-4),iban_last4:selected.iban.slice(-4)}})
      if(insertError) throw insertError
      setNotice('Cash out request submitted. Status: Pending administrator review.');setAmount('');setWithdrawalCode('');await load()
    }catch(e){setError(e instanceof Error?e.message:'Could not submit cash out request.')}finally{setBusy(false)}
  }

  async function saveWithdrawalCode(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setError('');setNotice('')
    try{
      if(!/^\d{6,12}$/.test(newWithdrawalCode)) throw new Error('Use 6 to 12 digits.')
      if(newWithdrawalCode!==confirmWithdrawalCode) throw new Error('The withdrawal passwords do not match.')
      const {error:e}=await requireSupabase().rpc('member_set_withdrawal_password',{p_password:newWithdrawalCode})
      if(e) throw e
      setHasWithdrawalCode(true);setNewWithdrawalCode('');setConfirmWithdrawalCode('');setNotice('Withdrawal password saved.');setSection('withdrawalPassword')
    }catch(e){setError(e instanceof Error?e.message:'Could not save withdrawal password.')}finally{setBusy(false)}
  }

  async function changeLoginPassword(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setError('');setNotice('')
    try{
      if(newPassword.length<8) throw new Error('New password must be at least 8 characters.')
      if(newPassword!==confirmPassword) throw new Error('The new passwords do not match.')
      const db=requireSupabase()
      const {error:checkError}=await db.auth.signInWithPassword({email,password:currentPassword})
      if(checkError) throw new Error('Current password is incorrect.')
      const {error:updateError}=await db.auth.updateUser({password:newPassword})
      if(updateError) throw updateError
      setCurrentPassword('');setNewPassword('');setConfirmPassword('');setNotice('Account password changed successfully.')
    }catch(e){setError(e instanceof Error?e.message:'Could not change password.')}finally{setBusy(false)}
  }

  const displayMoney = (value: number) => money(value)

  async function signOut(){const {error:e}=await requireSupabase().auth.signOut();if(e)setError(e.message);else await navigate({to:'/login'})}
  const filtered=records.filter(r=>(filter==='All'||norm(r.type)===norm(filter)))
  const activeBank=banks.find(b=>b.id===bankId)

  return <div className="dashboard-typography min-h-screen bg-[#faf9f7] text-[#25231f]">
    <WorkspaceSidebar mode="member"/>
    <header className="fixed inset-x-0 top-0 z-40 flex h-[62px] items-center justify-between border-b border-[#e8e4dc] bg-white px-5 pl-20 lg:left-64 lg:px-7">
      <div className="text-xs text-[#777]">Workspace <span className="mx-2">/</span><strong className="text-[#25231f]">Account</strong></div>
      <div className="flex items-center gap-3"><div className="hidden rounded-lg border border-[#eee] px-3 py-2 text-xs sm:block">{name.split(' ')[0]} · User</div></div>
    </header>
    <main className="pb-12 pt-[82px] lg:ml-64"><div className="mx-auto max-w-[1500px] px-4 sm:px-7">
      {loading?<div className="rounded-xl border bg-white p-8 text-center text-sm text-[#777]">Loading your account…</div>:!userId?<div className="rounded-xl border bg-white p-8">Please <Link to="/login" className="underline">sign in</Link> to view your account.</div>:<>
        <section className="grid gap-3 rounded-xl border border-[#e4dfd8] bg-white p-4 shadow-sm md:grid-cols-[1fr_1fr] md:p-5">
          <div className="flex items-center gap-4"><div className="grid h-20 w-20 shrink-0 place-items-center rounded-full border-4 border-[#faf7f3] bg-[#f5f1ef] text-3xl font-semibold">{name.slice(0,1).toUpperCase()}</div><div className="min-w-0"><div className="flex items-center gap-2"><h1 className="text-xl font-semibold">{name}</h1><span className="rounded-full bg-[#f1e9e7] px-2 py-1 text-[10px]">Active</span></div><p className="text-xs text-[#85817b]">Mobile · {mobile || 'Not added'}</p>
              <p className="text-xs text-[#85817b]">Member ID · {memberCode == null ? '—' : String(memberCode).padStart(4, '0')}</p></div></div>
          <div className="grid grid-cols-2 gap-2"><Stat value={String(projects)} label="Projects"/><Stat value={displayMoney(trialBonus)} label="Trial bonus"/><Stat value={displayMoney(todayRevenue)} label="Today's revenue"/><Stat value={displayMoney(hold)} label="On hold"/></div>
          <div className="grid gap-2 sm:col-span-2 sm:grid-cols-2"><div className="flex items-center justify-between rounded-lg bg-[#201d1b] px-4 py-4 text-sm text-white"><span>Wallet balance</span><strong>{displayMoney(balance)}</strong></div><div className="flex items-center justify-between rounded-lg bg-[#f6edd4] px-4 py-4 text-sm text-[#625638]"><span>Hold balance</span><strong>{displayMoney(hold)}</strong></div></div>
          <p className="text-xs text-[#85817b] sm:col-span-2">Total commission: <strong>{displayMoney(totalCommission)}</strong></p>
        </section>
        <div className="mt-4 grid items-start gap-4 lg:grid-cols-[263px_minmax(0,1fr)]">
          <nav className="overflow-hidden rounded-lg border border-[#e5e0da] bg-white">{menu.map(item=><button key={item.id} type="button" onClick={()=>{setSection(item.id);setError('');setNotice('')}} className={`flex w-full items-center justify-between border-b border-[#e8e4df] px-5 py-4 text-left text-sm last:border-0 ${section===item.id?'bg-[#f7f3f1] font-semibold text-[#28231f]':'text-[#444] hover:bg-[#fbfaf8]'}`}><span className="flex min-w-0 items-center gap-3"><AccountMenuIcon name={item.icon}/><span>{item.label}</span></span><span className="text-[#aaa]">›</span></button>)}<button type="button" onClick={()=>void signOut()} className="flex w-full items-center gap-3 border-t border-[#e8e4df] px-5 py-5 text-left text-sm text-[#777]"><AccountMenuIcon name="log-out"/>Log out</button></nav>
          {section ? <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-3 sm:p-6"><section role="dialog" aria-modal="true" aria-label="Account details" className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-xl border border-[#e5e0da] bg-white p-4 shadow-2xl sm:p-6"><div className="mb-5 flex items-center justify-between border-b border-[#eee9e2] pb-3"><span className="text-xs font-semibold uppercase tracking-[0.16em] text-[#9b8149]">Account details</span><button type="button" onClick={()=>{setSection(null);setError('');setNotice('')}} className="rounded-md border border-[#e5e1dc] px-3 py-2 text-sm hover:bg-[#faf9f7]">Close ✕</button></div>
            {error?<p role="alert" className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</p>:null}
            {notice?<p role="status" className="mb-4 rounded-md bg-[#f7f1e4] p-3 text-sm text-[#625638]">{notice}</p>:null}
            {section==='creditScore'?<><div className="mb-5"><p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9b8149]">Account standing</p><h2 className="display text-3xl">Credit Score</h2><p className="mt-1 text-sm text-[#85817b]">Your current credit score and recent score changes.</p></div><div className="mx-auto max-w-xl rounded-2xl border border-[#e5e0da] bg-white p-5 shadow-sm"><CreditScoreGauge score={creditScore}/><div className="mt-4 grid grid-cols-2 gap-3"><div className="rounded-lg bg-[#f7f5f1] p-3"><p className="text-xs text-[#85817b]">Current score</p><p className="mt-1 text-xl font-bold">{creditScore} / 850</p></div><div className="rounded-lg bg-[#f7f5f1] p-3"><p className="text-xs text-[#85817b]">Last updated</p><p className="mt-1 text-sm font-semibold">{creditHistory[0]?.created_at ? fmtDate(creditHistory[0].created_at) : 'Not yet adjusted'}</p></div></div></div><div className="mt-5"><h3 className="mb-3 text-sm font-semibold">Score history</h3>{creditHistory.length?<div className="divide-y rounded-lg border">{creditHistory.map(item=><div key={item.id} className="flex items-center justify-between gap-3 p-3 text-sm"><div><p className="font-semibold">{item.previous_score} → {item.new_score}</p><p className="mt-1 text-xs text-[#85817b]">{item.reason}</p><p className="mt-1 text-[10px] text-[#999]">{fmtDate(item.created_at)}</p></div><strong className={item.adjustment>0?'text-emerald-700':'text-red-600'}>{item.adjustment>0?'+':''}{item.adjustment}</strong></div>)}</div>:<p className="rounded-lg border border-dashed p-5 text-center text-sm text-[#85817b]">No score changes recorded yet.</p>}</div></>:null}
            {section==='records'?<><div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9b8149]">Account activity</p><h2 className="display text-3xl">Records</h2><p className="mt-1 text-sm text-[#85817b]">Your wallet, property and account transaction history.</p></div><span className="rounded-full border border-[#e5e1dc] bg-[#faf9f7] px-3 py-2 text-xs text-[#777]">{filtered.length} records</span></div><div className="mb-4 flex flex-wrap gap-2">{['All','Welcome bonus','Trial bonus','Trial reset','Wallet deduction','Cash in','Activation','Property','Commission','Cash out','Refund','Adjustment'].map(x=><button key={x} type="button" onClick={()=>setFilter(x)} className={`rounded-lg border px-3 py-2 text-[11px] ${filter===x?'border-[#211e1c] bg-[#211e1c] text-white':'border-[#e5e1dc] text-[#666]'}`}>{x}</button>)}</div><div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left text-xs"><thead><tr className="border-b text-[9px] uppercase tracking-widest text-[#999]"><th className="px-3 py-3">Type</th><th className="px-3 py-3">Description</th><th className="px-3 py-3">Amount</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Date</th></tr></thead><tbody>{filtered.map(r=><tr key={r.id} className="border-b last:border-0"><td className="px-3 py-4">{r.type}</td><td className="px-3 py-4">{r.description}</td><td className="whitespace-nowrap px-3 py-4">{r.amount<0?'−':'+'}{recordedMoney(Math.abs(r.amount),r.currency)}</td><td className="px-3 py-4"><span className="rounded-full bg-[#f2eae8] px-3 py-1 capitalize">{r.status}</span></td><td className="whitespace-nowrap px-3 py-4">{fmtDate(r.created_at)}</td></tr>)}{filtered.length===0?<tr><td colSpan={5} className="p-10 text-center text-[#888]">No records found for this filter.</td></tr>:null}</tbody></table></div></>:null}
            {section==='cashin'?<><h2 className="display text-3xl">Cash in</h2><p className="mt-3 text-sm text-[#777]">Submit a deposit request, then contact customer support for the payment instructions. Your wallet is credited only after administrator review.</p><Link to="/support" className="mt-6 inline-flex rounded-md bg-[#211e1c] px-5 py-3 text-sm text-white">Contact Customer Support</Link></>:null}
            {section==='cashout'?<><h2 className="display text-3xl">Cash out</h2><form onSubmit={e=>void requestCashOut(e)} className="mt-6 grid max-w-xl gap-4"><div className="rounded-lg bg-[#f8f6f3] p-4 text-sm">Available wallet balance <strong className="float-right">{money(Math.max(0,balance-hold-reservedWithdrawals),'OMR')}</strong></div><label className="grid gap-2 text-xs text-[#777]">Bank account<select className={field} value={bankId} onChange={e=>setBankId(e.target.value)}><option value="">Select bound bank account</option>{banks.map(b=><option key={b.id} value={b.id}>{b.bank_name} ·••{b.account_number.slice(-4)}</option>)}</select></label>{!banks.length?<p className="text-sm text-red-700">No bank account is bound. Bind a bank account first. <button type="button" onClick={()=>setSection('bank')} className="underline">Bind wallet</button></p>:null}<label className="grid gap-2 text-xs text-[#777]">Amount (OMR)<input className={field} type="number" min="3" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} required/></label><label className="grid gap-2 text-xs text-[#777]">Withdrawal password{!hasWithdrawalCode?<span className="text-red-700">Not set · <button type="button" onClick={()=>setSection('withdrawalPassword')} className="underline">Set withdrawal password</button></span>:null}<input className={field} type="password" name="withdrawal-password" autoComplete="new-password" inputMode="numeric" maxLength={12} value={withdrawalCode} onChange={e=>setWithdrawalCode(e.target.value.replace(/\D/g,''))} placeholder="Enter withdrawal password" required/></label><div className="flex gap-3"><button type="button" onClick={()=>setSection('records')} className="rounded-md border px-5 py-3 text-sm">Cancel</button><button className={button} disabled={busy||!banks.length||!hasWithdrawalCode}>Request cash out</button></div></form></>:null}
            {section==='bank'?<><h2 className="display text-3xl">Bound accounts</h2><div className="mt-5 grid gap-3">{banks.map(b=><div key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 text-sm"><div><strong>{b.bank_name}</strong><p className="mt-1 text-xs text-[#777]">{b.account_holder} · ••••{b.account_number.slice(-4)}</p><p className="text-xs text-[#777]">{b.iban?b.iban.slice(0,4)+'••••'+b.iban.slice(-4):'IBAN not supplied'}</p></div><button type="button" onClick={()=>setBankId(b.id)} className={bankId===b.id?'text-xs font-semibold text-[#92783d]':'text-xs underline'}>{bankId===b.id?'Selected':'Select for cash out'}</button></div>)}</div><button type="button" onClick={()=>setSection('bindForm')} className={`${button} mt-5`}>+ Bind wallet</button></>:null}
            {section==='bindForm'?<><h2 className="display text-3xl">Bind account</h2><form onSubmit={e=>void saveBank(e)} className="mt-5 grid max-w-xl gap-4"><label className="grid gap-2 text-xs text-[#777]">Account holder<input className={field} value={accountHolder} onChange={e=>setAccountHolder(e.target.value)} required maxLength={120}/></label><label className="grid gap-2 text-xs text-[#777]">Bank name<input className={field} value={bankName} onChange={e=>setBankName(e.target.value)} required maxLength={120}/></label><label className="grid gap-2 text-xs text-[#777]">IBAN<input className={field} value={iban} onChange={e=>setIban(e.target.value.toUpperCase())} placeholder="AE…" maxLength={34}/></label><label className="grid gap-2 text-xs text-[#777]">Account number<input className={field} value={accountNumber} onChange={e=>setAccountNumber(e.target.value)} required maxLength={34}/></label><label className="grid gap-2 text-xs text-[#777]">Mobile number<input className={field} value={bankMobile} onChange={e=>setBankMobile(e.target.value)} required inputMode="tel" maxLength={25} placeholder="Enter Number"/></label><div className="flex gap-3"><button type="button" onClick={()=>setSection('bank')} className="rounded-md border px-5 py-3 text-sm">Cancel</button><button className={button} disabled={busy}>Save account</button></div></form></>:null}
            {section==='password'?<><h2 className="display text-3xl">Change password</h2><form onSubmit={e=>void changeLoginPassword(e)} className="mt-5 grid max-w-md gap-4"><label className="grid gap-2 text-xs text-[#777]">Current password<input className={field} type="password" value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)} required autoComplete="current-password"/></label><label className="grid gap-2 text-xs text-[#777]">New password<input className={field} type="password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} required minLength={8} autoComplete="new-password"/></label><label className="grid gap-2 text-xs text-[#777]">Confirm new password<input className={field} type="password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} required minLength={8} autoComplete="new-password"/></label><button className={button} disabled={busy}>Change password</button></form></>:null}
            {section==='withdrawalPassword'?<><h2 className="display text-3xl">{hasWithdrawalCode?'Change withdrawal password':'Set withdrawal password'}</h2><p className="mt-2 text-sm text-[#777]">Use 6–12 digits. This is separate from your account login password.</p><form onSubmit={e=>void saveWithdrawalCode(e)} className="mt-5 grid max-w-md gap-4"><label className="grid gap-2 text-xs text-[#777]">New withdrawal password<input className={field} type="password" inputMode="numeric" maxLength={12} value={newWithdrawalCode} onChange={e=>setNewWithdrawalCode(e.target.value.replace(/\D/g,''))} required/></label><label className="grid gap-2 text-xs text-[#777]">Confirm withdrawal password<input className={field} type="password" inputMode="numeric" maxLength={12} value={confirmWithdrawalCode} onChange={e=>setConfirmWithdrawalCode(e.target.value.replace(/\D/g,''))} required/></label><button className={button} disabled={busy}>Save withdrawal password</button></form></>:null}
            {section==='deposit'?<><h2 className="display text-3xl">{aboutPage?.title || 'About Us'}</h2>{aboutPage?<div className="mt-4 space-y-5 text-sm leading-7 text-[#777]">{aboutPage.intro?<p className="whitespace-pre-wrap">{aboutPage.intro}</p>:null}{aboutPage.sections.map((item,index)=><section key={index}><h3 className="mb-1 font-semibold text-[#25231f]">{item.header}</h3><p className="whitespace-pre-wrap">{item.description}</p></section>)}</div>:<p className="mt-4 text-sm leading-7 text-[#777]">About Us content has not been published by the administrator yet.</p>}<Link to="/support" className="mt-5 inline-flex rounded-md bg-[#211e1c] px-5 py-3 text-sm text-white">Contact support</Link></>:null}
            {section==='terms'?<><h2 className="display text-3xl">Terms & conditions</h2>{termsContent?<div className="mt-4 whitespace-pre-wrap text-sm leading-7 text-[#777]">{termsContent}</div>:<p className="mt-4 text-sm leading-7 text-[#777]">Terms & Conditions have not been published yet.</p>}</>:null}
          </section></div> : null}
        </div>
      </>}
    </div></main>
  </div>
}

function AccountMenuIcon({name}:{name:string}) {
  const paths:Record<string,React.ReactNode> = {
    receipt:<><path d="M5 3.5h14v17l-2.5-1.7-2.5 1.7-2.5-1.7L9 20.5l-4-2.7z"/><path d="M8 8h8M8 12h8M8 16h4"/></>,
    'plus-circle':<><circle cx="12" cy="12" r="8.5"/><path d="M12 8v8M8 12h8"/></>,
    'arrow-up-right':<><path d="M7 17 17 7M8 7h9v9"/></>,
    wallet:<><rect x="3.5" y="6" width="17" height="13" rx="2"/><path d="M3.5 9V6.5A2.5 2.5 0 0 1 6 4h12M15 13h5.5M16 13h.01"/></>,
    lock:<><rect x="4.5" y="10" width="15" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></>,
    shield:<><path d="M12 3 19 6v5c0 4.5-3 7.5-7 10-4-2.5-7-5.5-7-10V6z"/><path d="m9 12 2 2 4-4"/></>,
    info:<><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5h.01"/></>,
    'file-text':<><path d="M6 3.5h8l4 4v13H6z"/><path d="M14 3.5v4h4M9 12h6M9 16h6"/></>,
    'log-out':<><path d="M10 17l5-5-5-5M15 12H3.5M20.5 4v16"/></>,
  }
  return <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-[#d8c79f] bg-[#faf7ef] text-[#806a37]"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="h-[17px] w-[17px]" aria-hidden="true">{paths[name] ?? paths.receipt}</svg></span>
}
function Stat({value,label}:{value:string;label:string}){return <div className="rounded-lg bg-[#f7f5f3] px-3 py-3"><strong className="block text-sm">{value}</strong><span className="mt-1 block text-[11px] text-[#85817b]">{label}</span></div>}

function CreditScoreGauge({score}:{score:number}) {
 const value=Math.max(0,Math.min(850,score)); const angle=-90+(value/850)*180;
 const x=170+105*Math.cos(angle*Math.PI/180); const y=166+105*Math.sin(angle*Math.PI/180);
 const label=value<400?'Needs improvement':value<600?'Fair':value<700?'Good':value<780?'Very good':'Excellent';
 return <div className="text-center"><h3 className="text-lg font-semibold text-[#292722]">My Credit Score</h3><svg viewBox="0 0 340 220" className="mx-auto mt-2 w-full max-w-[380px]" role="img" aria-label={`Credit score ${value} out of 850`}><path d="M42 166 A128 128 0 0 1 298 166" fill="none" stroke="#e5e7eb" strokeWidth="22" strokeLinecap="round"/>{[['#dc5555',0,36],['#e9a23b',36,72],['#d8c943',72,108],['#8fbd54',108,144],['#15966b',144,180]].map(([color,start,end],i)=><path key={i} d={`M ${170+128*Math.cos((180-start)*Math.PI/180)} ${166-128*Math.sin((180-start)*Math.PI/180)} A128 128 0 0 1 ${170+128*Math.cos((180-end)*Math.PI/180)} ${166-128*Math.sin((180-end)*Math.PI/180)}`} fill="none" stroke={String(color)} strokeWidth="22" strokeLinecap="round"/>)}<path d={`M170 166 L${x} ${y}`} stroke="#292722" strokeWidth="5" strokeLinecap="round"/><circle cx="170" cy="166" r="10" fill="#292722"/><text x="170" y="126" fontSize="38" fontWeight="700" textAnchor="middle" fill="#292722">{value}</text><text x="170" y="146" fontSize="12" fontWeight="600" textAnchor="middle" fill="#777">{label.toUpperCase()}</text><text x="34" y="198" fontSize="12" fill="#777">0</text><text x="306" y="198" fontSize="12" textAnchor="end" fill="#777">850</text></svg><p className="font-semibold text-[#15966b]">{label} Credit Score</p><p className="mt-1 text-xs text-[#85817b]">Maximum score: 850</p></div>
}
