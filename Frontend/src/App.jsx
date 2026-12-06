import { useEffect, useMemo, useRef, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useForm, useWatch } from 'react-hook-form'
import { QRCodeCanvas } from 'qrcode.react'
import {
  ArrowDownLeft, ArrowRight, ArrowUpRight, Bell, BookOpen, CalendarDays,
  Check, CheckCheck, ChevronDown, ChevronRight, Clock3, CreditCard, Download, FileCheck2, Filter,
  Hammer, HeartPulse, House, Languages, LogOut, Mail, MapPin, Menu, MessageCircle, Moon, Paintbrush, Phone, Plus, Search, Send, ShieldCheck, Sun,
  UserRound,
  Snowflake, Sparkles, Users, Wallet, Wrench, X, Zap,
} from 'lucide-react'
import api, { getErrorMessage } from './api/client'
import { clearSession, setSessionChecked, setUser } from './features/auth/authSlice'
import './App.css'

const money = new Intl.NumberFormat('en-PK', {
  style: 'currency',
  currency: 'PKR',
  maximumFractionDigits: 0,
})

function todayInKarachi() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

const iconByService = {
  cleaning: Sparkles,
  plumbing: Wrench,
  electrical: Zap,
  'ac-repair': Snowflake,
  healthcare: HeartPulse,
  tutoring: BookOpen,
  painting: Paintbrush,
  appliance: Hammer,
}

const statuses = ['Requested', 'Accepted', 'On the way', 'In Progress', 'Completed']
const providerNextStatus = {
  Requested: 'Accepted',
  Accepted: 'On the way',
  'On the way': 'In Progress',
  'In Progress': 'Completed',
}

const words = {
  en: {
    home: 'Overview',
    services: 'Explore services',
    bookings: 'My bookings',
    wallet: 'Sahulat Wallet',
    provider: 'Provider studio',
    admin: 'Admin console',
    notifications: 'Notifications',
    support: 'Support centre',
    logout: 'Sign out',
    language: 'اردو',
    dashboard: 'Your everyday, made easier.',
    browse: 'Explore services',
    bookingsTitle: 'Your bookings',
    walletTitle: 'Sahulat Wallet',
    providerTitle: 'Provider studio',
    adminTitle: 'Marketplace overview',
    notificationsTitle: 'Your notifications',
    supportTitle: 'Help and policies',
  },
  ur: {
    home: 'جائزہ',
    services: 'سروسز دیکھیں',
    bookings: 'میری بکنگز',
    wallet: 'سہولت والٹ',
    provider: 'پرووائیڈر اسٹوڈیو',
    admin: 'ایڈمن کنسول',
    notifications: 'اطلاعات',
    support: 'مدد مرکز',
    logout: 'سائن آؤٹ',
    language: 'English',
    dashboard: 'روزمرہ کام، اب آسان۔',
    browse: 'سروسز دیکھیں',
    bookingsTitle: 'آپ کی بکنگز',
    walletTitle: 'سہولت والٹ',
    providerTitle: 'پرووائیڈر اسٹوڈیو',
    adminTitle: 'مارکیٹ پلیس کا جائزہ',
    notificationsTitle: 'آپ کی اطلاعات',
    supportTitle: 'مدد اور پالیسیاں',
  },
}

function initials(name = '') {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase() || 'S'
}

function serviceIcon(slug) {
  const value = String(slug || '').toLowerCase()
  const matched = Object.keys(iconByService).find((key) => value.includes(key) || key.includes(value))
  const Icon = iconByService[matched] || House
  return <Icon size={21} strokeWidth={1.8} />
}

function servicePrice(service) {
  if (!service || service.min_price_pkr == null || service.max_price_pkr == null) return 'Price range unavailable'
  return `${money.format(service.min_price_pkr)} – ${money.format(service.max_price_pkr)}`
}

function quotedAmount(amount) {
  return amount == null ? 'Quote pending' : money.format(amount)
}

function ThemeToggle({ theme, onToggle }) {
  const isDark = theme === 'dark'
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode'
  const Icon = isDark ? Sun : Moon
  return <button className="icon-button theme-toggle" aria-label={label} title={label} onClick={onToggle} type="button"><Icon size={18} /></button>
}

function App() {
  const dispatch = useDispatch()
  const location = useLocation()
  const { user, checked } = useSelector((state) => state.auth)
  const [theme, setTheme] = useState(() => {
    const savedTheme = window.localStorage.getItem('sahulat-theme')
    return savedTheme === 'dark' ? 'dark' : 'light'
  })
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    window.localStorage.setItem('sahulat-theme', theme)
  }, [theme])

  useEffect(() => {
    if (checked || location.pathname.startsWith('/track/')) return undefined
    let active = true
    api.get('/auth/me')
      .then(({ data }) => {
        if (active) dispatch(setUser(data.user))
      })
      .catch((error) => {
        if (active && error.response?.status === 401) dispatch(clearSession())
      })
      .finally(() => {
        if (active) dispatch(setSessionChecked(true))
      })
    return () => { active = false }
  }, [checked, dispatch, location.pathname])

  if (location.pathname.startsWith('/track/')) {
    return (
      <Routes>
        <Route path="/track/:token" element={<PublicTrackingPage theme={theme} onToggleTheme={() => setTheme((current) => current === 'dark' ? 'light' : 'dark')} />} />
      </Routes>
    )
  }
  if (!checked) return <div className="boot-screen"><span className="brand-symbol">S</span><span>Opening Sahulat</span></div>
  if (!user) return <AuthPage theme={theme} onToggleTheme={() => setTheme((current) => current === 'dark' ? 'light' : 'dark')} />
  return <Workspace theme={theme} onToggleTheme={() => setTheme((current) => current === 'dark' ? 'light' : 'dark')} />
}

function PublicTrackingPage({ theme, onToggleTheme }) {
  const { token } = useParams()
  const [tracking, setTracking] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    api.get(`/public/tracking/${encodeURIComponent(token)}`)
      .then(({ data }) => { if (active) setTracking(data) })
      .catch((requestError) => {
        if (!active) return
        setError(requestError.response?.status === 404
          ? 'This tracking link is invalid or unavailable.'
          : getErrorMessage(requestError))
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [token])

  const scheduledDate = tracking?.scheduledDate
    ? new Date(`${tracking.scheduledDate}T00:00:00Z`).toLocaleDateString('en-PK', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' })
    : null

  return (
    <main className="public-tracking-page">
      <div className="public-tracking-shell">
        <div className="public-tracking-header">
          <Link to="/" className="brand public-tracking-brand"><span className="brand-symbol">S</span><span>Sahulat<span className="brand-dot">.</span></span></Link>
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
        </div>
        <section className="public-tracking-card" aria-live="polite">
          <span className="section-kicker">SAHULAT BOOKING TRACKER</span>
          {loading ? <div className="public-tracking-message"><span className="spinner" />Loading booking status…</div> : error ? (
            <div className="public-tracking-message public-tracking-error" role="alert">{error}</div>
          ) : tracking && (
            <>
              <span className="public-tracking-icon"><CalendarDays size={23} /></span>
              <h1>{tracking.service}</h1>
              <p className="public-tracking-caption">Current service request status</p>
              <span className={`status-pill status-${tracking.status.toLowerCase().replaceAll(' ', '-')}`}>{tracking.status}</span>
              <dl className="public-tracking-details">
                <div><dt>Tracking number</dt><dd>{tracking.trackingNumber}</dd></div>
                <div><dt>Scheduled date</dt><dd>{scheduledDate}</dd></div>
              </dl>
              <p className="public-tracking-privacy">This public page shows limited booking progress only. Sign in to Sahulat for your account details.</p>
            </>
          )}
        </section>
        <footer className="public-tracking-footer">SAHULAT · EVERYDAY SERVICES, MADE SIMPLE</footer>
      </div>
    </main>
  )
}

function AuthPage({ theme, onToggleTheme }) {
  const dispatch = useDispatch()
  const [mode, setMode] = useState('login')
  const [formError, setFormError] = useState('')
  const { register, handleSubmit, control, formState: { errors, isSubmitting } } = useForm({
    defaultValues: { role: 'customer' },
  })
  const role = useWatch({ control, name: 'role' })
  const registering = mode === 'register'

  async function submit(values) {
    setFormError('')
    try {
      const path = registering ? '/auth/register' : '/auth/login'
      const payload = registering
        ? { username: values.username, email: values.email, password: values.password, role: values.role }
        : { identifier: values.identifier, password: values.password }
      const { data } = await api.post(path, payload)
      dispatch(setUser(data.user))
      dispatch(setSessionChecked(true))
    } catch (error) {
      setFormError(getErrorMessage(error))
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-story">
        <Link className="brand brand-on-dark" to="/" aria-label="Sahulat home">
          <span className="brand-symbol">S</span><span>Sahulat<span className="brand-dot">.</span></span>
        </Link>
        <div className="auth-story-copy">
          <span className="eyebrow eyebrow-on-dark"><Sparkles size={14} /> ONE APP FOR EVERYDAY SERVICES</span>
          <h1>Good help,<br />right when you<br /><em>need it.</em></h1>
          <p>Find trusted local professionals for the things that keep life moving.</p>
        </div>
        <div className="auth-story-bottom">
          <span className="trust-seal"><ShieldCheck size={18} /></span>
          <span><strong>Carefully verified providers</strong><small>Support for your home and family</small></span>
          <div className="story-orbit story-orbit-a" />
          <div className="story-orbit story-orbit-b" />
        </div>
      </section>
      <section className="auth-panel">
        <div className="auth-topline">
          <span>PAKISTAN'S EVERYDAY SERVICES APP</span>
          <span><span className="online-dot" /> Available in English & Urdu <ThemeToggle theme={theme} onToggle={onToggleTheme} /></span>
        </div>
        <div className="auth-card">
          <div className="auth-heading">
            <span className="section-kicker">{registering ? 'GET STARTED' : 'WELCOME BACK'}</span>
            <h2>{registering ? role === 'provider' ? 'Share your skills with Sahulat.' : 'Make life a little easier.' : 'Good to have you back.'}</h2>
            <p>{registering ? 'Create your Sahulat account in a few steps.' : 'Sign in to pick up where you left off.'}</p>
          </div>
          <form className="auth-form" onSubmit={handleSubmit(submit)} noValidate>
            {registering && (
              <>
                <label htmlFor="username">Your name</label>
                <input id="username" placeholder="e.g. Ayesha Khan" autoComplete="name" {...register('username', { required: 'Enter your name.', minLength: { value: 2, message: 'Use at least 2 characters.' }, maxLength: 30 })} />
                {errors.username && <small className="field-error">{errors.username.message}</small>}
                <label htmlFor="email">Email address</label>
                <input id="email" type="email" placeholder="you@example.com" autoComplete="email" {...register('email', { required: 'Enter your email.', pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email address.' } })} />
                {errors.email && <small className="field-error">{errors.email.message}</small>}
                <label htmlFor="role">Choose your account type</label>
                <select id="role" {...register('role', { required: 'Choose customer or provider.' })}>
                  <option value="customer">Book everyday services</option>
                  <option value="provider">Offer services as a professional</option>
                </select>
                {role === 'provider' && <p className="form-hint">After creating your account, submit a provider application. Only an administrator can approve it and activate your provider profile.</p>}
              </>
            )}
            {!registering && (
              <>
                <label htmlFor="identifier">Email or username</label>
                <input id="identifier" autoComplete="username" placeholder="you@example.com" {...register('identifier', { required: 'Enter your email or username.' })} />
                {errors.identifier && <small className="field-error">{errors.identifier.message}</small>}
                <p className="form-hint">Admin? Sign in here with username <strong>sahulat</strong> or <strong>sahulat@gmail.com</strong>. Admin access is assigned to the account in MongoDB; it is not a public sign-up option.</p>
              </>
            )}
            <label htmlFor="password">Password</label>
            <input id="password" type="password" autoComplete={registering ? 'new-password' : 'current-password'} placeholder={registering ? 'At least 8 characters' : 'Your password'} {...register('password', { required: 'Enter your password.', minLength: registering ? { value: 8, message: 'Use at least 8 characters.' } : undefined, maxLength: 128 })} />
            {errors.password && <small className="field-error">{errors.password.message}</small>}
            {formError && <p className="form-alert" role="alert">{formError}</p>}
            <button className="button button-primary auth-submit" disabled={isSubmitting} type="submit">
              {isSubmitting ? 'Please wait…' : registering ? 'Create account' : 'Sign in'} <ArrowRight size={17} />
            </button>
          </form>
          <p className="auth-switch">
            {registering ? 'Already have a Sahulat account?' : 'New to Sahulat?'}{' '}
            <button type="button" onClick={() => { setMode(registering ? 'login' : 'register'); setFormError('') }}>
              {registering ? 'Sign in' : 'Create account'}
            </button>
          </p>
          <div className="auth-secure"><ShieldCheck size={15} /> Your account and personal details stay protected.</div>
        </div>
        <div className="auth-footer"><span>© Sahulat · FemHack 2026</span><span>Built for everyday life in Pakistan</span></div>
      </section>
    </main>
  )
}

function Workspace({ theme, onToggleTheme }) {
  const dispatch = useDispatch()
  const user = useSelector((state) => state.auth.user)
  const [language, setLanguage] = useState('en')
  const [unreadCount, setUnreadCount] = useState(0)
  const [liveMessage, setLiveMessage] = useState('')
  const [liveConnected, setLiveConnected] = useState(false)
  const [mobileMenu, setMobileMenu] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const notificationMenuRef = useRef(null)
  const labels = words[language]
  const navigate = useNavigate()
  const location = useLocation()

  useEffect(() => {
    let active = true
    api.get('/notifications', { params: { page: 1, limit: 1 } })
      .then(({ data }) => { if (active) setUnreadCount(data.unreadCount) })
      .catch((error) => { if (active) setLiveMessage(getErrorMessage(error)) })
    return () => { active = false }
  }, [user?._id])

  useEffect(() => {
    function dismissNotifications(event) {
      if (!notificationMenuRef.current?.contains(event.target)) setNotificationsOpen(false)
    }
    function closeOnEscape(event) {
      if (event.key === 'Escape') setNotificationsOpen(false)
    }
    document.addEventListener('pointerdown', dismissNotifications)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', dismissNotifications)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [])

  useEffect(() => {
    const eventSource = new EventSource(`${api.defaults.baseURL.replace(/\/+$/, '')}/realtime/events`, {
      withCredentials: true,
    })
    const refreshNotificationState = () => {
      api.get('/notifications', { params: { page: 1, limit: 1 } })
        .then(({ data }) => setUnreadCount(data.unreadCount))
        .catch((error) => setLiveMessage(getErrorMessage(error)))
      window.dispatchEvent(new CustomEvent('sahulat:refresh'))
      window.dispatchEvent(new CustomEvent('sahulat:admin-refresh'))
    }
    const onOpen = () => {
      setLiveConnected(true)
      refreshNotificationState()
    }
    const onError = () => {
      setLiveConnected(false)
      setLiveMessage('Live updates are reconnecting.')
    }
    const onNotification = (event) => {
      const notification = JSON.parse(event.data)
      setUnreadCount((count) => count + 1)
      setLiveMessage(notification.title)
      window.setTimeout(() => setLiveMessage(''), 3500)
      window.dispatchEvent(new CustomEvent('sahulat:refresh'))
    }
    const onNotificationRead = () => {
      setUnreadCount((count) => Math.max(0, count - 1))
      window.dispatchEvent(new CustomEvent('sahulat:refresh'))
    }
    const onNotificationsRead = () => {
      setUnreadCount(0)
      window.dispatchEvent(new CustomEvent('sahulat:refresh'))
    }
    eventSource.addEventListener('open', onOpen)
    eventSource.addEventListener('error', onError)
    eventSource.addEventListener('notification:new', onNotification)
    eventSource.addEventListener('booking:updated', () => window.dispatchEvent(new CustomEvent('sahulat:refresh')))
    eventSource.addEventListener('reviews:updated', () => window.dispatchEvent(new CustomEvent('sahulat:refresh')))
    eventSource.addEventListener('notification:read', onNotificationRead)
    eventSource.addEventListener('notification:read-all', onNotificationsRead)
    eventSource.addEventListener('admin:dashboard-refresh', () => window.dispatchEvent(new CustomEvent('sahulat:admin-refresh')))
    return () => {
      eventSource.close()
      setLiveConnected(false)
    }
  }, [user?._id])

  async function signOut() {
    try {
      await api.post('/auth/logout')
      dispatch(clearSession())
      navigate('/')
    } catch (error) {
      setLiveMessage(getErrorMessage(error))
    }
  }

  const navItems = [
    { to: '/', label: 'Dashboard', icon: House, roles: ['customer', 'provider'] },
    { to: '/services', label: labels.services, icon: Search, roles: ['customer', 'provider'] },
    { to: '/providers', label: 'Provider directory', icon: Users, roles: ['customer'] },
    { to: '/bookings', label: labels.bookings, icon: CalendarDays, roles: ['customer', 'provider'] },
    { to: '/wallet', label: labels.wallet, icon: Wallet, roles: ['customer'] },
    { to: '/provider', label: labels.provider, icon: Hammer, roles: ['customer', 'provider'] },
    { to: '/support', label: labels.support, icon: MessageCircle, roles: ['customer'] },
    { to: '/admin', label: 'Dashboard', icon: House, roles: ['admin'] },
  ].filter((item) => item.roles.includes(user.role))

  function navigateTo(path) {
    navigate(path)
    setMobileMenu(false)
  }

  return (
    <div className="workspace" dir={language === 'ur' ? 'rtl' : 'ltr'}>
      <aside className={`sidebar ${mobileMenu ? 'sidebar-open' : ''}`}>
        <Link to="/" className="brand sidebar-brand"><span className="brand-symbol">S</span><span>Sahulat<span className="brand-dot">.</span></span></Link>
        <div className="sidebar-caption">YOUR SPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          {navItems.map(({ to, label, icon: Icon }) => (
            <button key={to} className={`nav-link ${location.pathname === to ? 'nav-link-active' : ''}`} onClick={() => navigateTo(to)} type="button">
              <Icon size={18} strokeWidth={1.8} /><span>{label}</span>{to === '/admin' && <span className="nav-live-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-spacer" />
        {user.role === 'customer' && (
          <button className="sidebar-promo" onClick={() => navigateTo('/provider')} type="button">
            <span className="promo-icon"><ArrowUpRight size={18} /></span>
            <strong>Work on your terms</strong>
            <small>Join our provider community</small>
            <span className="promo-link">Become a provider <ArrowRight size={13} /></span>
          </button>
        )}
        <div className="sidebar-bottom">
          <button className="nav-link" onClick={() => setLanguage(language === 'en' ? 'ur' : 'en')} type="button">
            <Languages size={18} /><span>{labels.language}</span><ChevronDown size={14} className="nav-trailing" />
          </button>
          <button className={`sidebar-user sidebar-profile-button ${location.pathname === '/profile' ? 'sidebar-profile-active' : ''}`} aria-label="View profile" onClick={() => navigateTo('/profile')} type="button">
            <span className="avatar">{initials(user.username)}</span>
            <span className="sidebar-user-copy"><strong>{user.username}</strong><small>{user.role === 'admin' ? 'Administrator' : user.role === 'provider' ? 'Service provider' : 'Customer'}</small></span>
            <ChevronRight className="profile-trailing" size={15} />
          </button>
          <button className="nav-link sidebar-logout" onClick={signOut} type="button">
            <LogOut size={18} /><span>{labels.logout}</span>
          </button>
        </div>
      </aside>

      <section className="main-column">
        <header className="topbar">
          <button className="mobile-menu-button" onClick={() => setMobileMenu(!mobileMenu)} aria-label="Toggle menu" type="button"><Menu size={21} /></button>
          <div className="topbar-crumb"><span>Sahulat</span><ChevronRight size={14} /><strong>{navItems.find((item) => item.to === location.pathname)?.label || (location.pathname === '/profile' ? 'Profile' : labels.notifications)}</strong></div>
          <div className="topbar-right">
            <span className={`realtime-status ${liveConnected ? 'realtime-connected' : ''}`} aria-label={liveConnected ? 'Live updates connected' : 'Live updates reconnecting'}><span />{liveConnected ? 'Live' : 'Offline'}</span>
            <span className="service-area"><span className="area-pin">⌖</span> Karachi</span>
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
            <div className="notification-menu" ref={notificationMenuRef}>
              <button className="icon-button topbar-bell" aria-label="Notifications" aria-haspopup="dialog" aria-expanded={notificationsOpen} onClick={() => setNotificationsOpen((open) => !open)} type="button">
                <Bell size={19} />{unreadCount > 0 && <span className="bell-badge" />}
              </button>
              {notificationsOpen && <NotificationsPopover labels={labels} unreadCount={unreadCount} onUnreadChange={setUnreadCount} onClose={() => setNotificationsOpen(false)} />}
            </div>
            <span className="avatar top-avatar">{initials(user.username)}</span>
          </div>
        </header>
        {liveMessage && <div className="toast-message" role="status"><CheckCircleIcon />{liveMessage}</div>}
        <main className="page-content">
          <Routes>
            <Route path="/" element={user.role === 'admin' ? <Navigate to="/admin" replace /> : <HomePage user={user} labels={labels} language={language} />} />
            <Route path="/services" element={<ServicesPage user={user} />} />
            <Route path="/providers" element={user.role === 'customer' ? <ProvidersPage /> : <Navigate to="/" replace />} />
            <Route path="/bookings" element={user.role === 'admin' ? <Navigate to="/admin" replace /> : <BookingsPage user={user} labels={labels} />} />
            <Route path="/wallet" element={user.role === 'customer' ? <WalletPage labels={labels} /> : <Navigate to="/" replace />} />
            <Route path="/support" element={user.role === 'customer' ? <SupportPage labels={labels} /> : <Navigate to="/" replace />} />
            <Route path="/provider" element={<ProviderPage user={user} labels={labels} onUserUpdate={(nextUser) => dispatch(setUser(nextUser))} />} />
            <Route path="/admin" element={user.role === 'admin' ? <AdminPage labels={labels} /> : <Navigate to="/" replace />} />
            <Route path="/profile" element={<ProfilePage user={user} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <footer className="app-footer"><span>SAHULAT · EVERYDAY SERVICES, MADE SIMPLE</span><span>Here to help, every day <span className="footer-heart">♥</span></span></footer>
      </section>
    </div>
  )
}

function CheckCircleIcon() {
  return <span className="toast-check"><Check size={14} /></span>
}

function ProfilePage({ user }) {
  const roleLabel = user.role === 'admin' ? 'Administrator' : user.role === 'provider' ? 'Service provider' : 'Customer'
  const providerStatus = {
    not_applied: 'Not applied',
    pending: 'Awaiting admin review',
    approved: 'Approved',
    rejected: 'Application declined',
  }[user.providerStatus]

  return (
    <div className="profile-page">
      <PageHeading eyebrow="YOUR SAHULAT ACCOUNT" title="Your profile" description="Review the account details and service role linked to your Sahulat sign-in." />
      <section className="panel-card profile-card">
        <div className="profile-header">
          <span className="avatar profile-avatar">{initials(user.username)}</span>
          <div><span className="section-kicker">ACCOUNT PROFILE</span><h2>{user.username}</h2><p>{roleLabel}</p></div>
        </div>
        <dl className="profile-details">
          <div><dt><Mail size={15} /> Email address</dt><dd>{user.email}</dd></div>
          <div><dt><UserRound size={15} /> Account role</dt><dd>{roleLabel}</dd></div>
          {user.customer_id && <div><dt>Customer profile</dt><dd>{user.customer_id}</dd></div>}
          {user.role === 'provider' && <div><dt>Provider application</dt><dd>{providerStatus || 'Not applied'}</dd></div>}
          {user.provider_ids?.length > 0 && <div><dt>Provider profiles</dt><dd>{user.provider_ids.join(', ')}</dd></div>}
          {user.phone && <div><dt><Phone size={15} /> Phone</dt><dd>{user.phone}</dd></div>}
          {user.area && <div><dt><MapPin size={15} /> Service area</dt><dd>{user.area}</dd></div>}
        </dl>
      </section>
    </div>
  )
}

function SupportPage({ labels }) {
  const [policies, setPolicies] = useState(null)
  const [question, setQuestion] = useState('')
  const [bookingId, setBookingId] = useState('')
  const [answer, setAnswer] = useState(null)
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)

  useEffect(() => {
    let active = true
    api.get('/support/policies')
      .then(({ data }) => { if (active) setPolicies(data) })
      .catch((requestError) => { if (active) setError(getErrorMessage(requestError)) })
    return () => { active = false }
  }, [])

  async function askAssistant(event) {
    event.preventDefault()
    setError('')
    setAnswer(null)
    setWorking(true)
    try {
      const { data } = await api.post('/support/assistant', {
        question: question.trim(),
        ...(bookingId.trim() ? { bookingId: bookingId.trim() } : {}),
      })
      setAnswer(data)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setWorking(false)
    }
  }

  return (
    <div className="content-stack">
      <PageHeading eyebrow="HELP FROM THE OFFICIAL SAHULAT FAQ" title={labels.supportTitle} description="Ask a policy question or verify one of your bookings. Booking-specific answers are checked against Sahulat records first." />
      {error && <ErrorBanner message={error} />}
      <div className="support-centre-grid">
        <section className="support-assistant-card">
          <div className="support-card-heading"><span className="support-icon"><MessageCircle size={19} /></span><div><span className="section-kicker">POLICY-GROUNDED ASSISTANT · 24/7</span><h2>How can we help?</h2></div></div>
          <p className="support-assistant-note">Answers use the supplied official policy document. Refund labels are informational; they are not a live refund approval.</p>
          <form className="support-assistant-form" onSubmit={askAssistant}>
            <label htmlFor="support-booking-id">Booking ID <span className="optional-label">Required only for booking-specific help</span></label>
            <input id="support-booking-id" value={bookingId} onChange={(event) => setBookingId(event.target.value)} maxLength={32} placeholder="e.g. B000042" />
            <label htmlFor="support-question">Your question</label>
            <textarea id="support-question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={1000} rows="4" placeholder="Ask about refunds, cancellation, pricing, payments, or safety…" required />
            <button className="button button-primary" disabled={working || !question.trim()} type="submit">{working ? 'Checking official information…' : 'Ask Sahulat assistant'} <Send size={15} /></button>
          </form>
          {answer && <section className={`support-answer ${answer.escalated ? 'support-answer-escalated' : ''}`} aria-live="polite">
            <span className="section-kicker">{answer.escalated ? 'URGENT SUPPORT ESCALATION' : answer.bookingVerified ? 'BOOKING VERIFIED' : 'OFFICIAL RESPONSE'}</span>
            <p>{answer.answer}</p>
            {answer.booking && <div className="support-verified-booking"><strong>{answer.booking.bookingId} · {answer.booking.service || 'Service unavailable'}</strong><span>{answer.booking.status} · {answer.booking.area} · {answer.booking.source}</span>{answer.booking.refundEligibleLabel && <small>Supplied lookup label: refund eligible = {answer.booking.refundEligibleLabel} (not an approval)</small>}</div>}
            {answer.supportRequestId && <small>Escalated request: {answer.supportRequestId}</small>}
            <small>Source: {answer.sourceFile}</small>
          </section>}
        </section>
        <section className="support-policy-card">
          <div className="support-card-heading"><span className="support-icon"><FileCheck2 size={19} /></span><div><span className="section-kicker">SOURCE OF TRUTH</span><h2>Official policies</h2></div></div>
          {policies ? <><small className="support-policy-source">{policies.sourceFile}</small><pre className="support-policy-document">{policies.content}</pre></> : <LoadingState text="Loading official policies…" />}
        </section>
      </div>
      <p className="support-human-hours">Human support operates 9am–9pm. Urgent safety issues are escalated immediately.</p>
    </div>
  )
}

function PageHeading({ eyebrow, title, description, action }) {
  return (
    <div className="page-heading">
      <div><span className="section-kicker">{eyebrow}</span><h1>{title}</h1>{description && <p>{description}</p>}</div>
      {action}
    </div>
  )
}

function HomePage({ user, labels, language }) {
  const navigate = useNavigate()
  const [services, setServices] = useState([])
  const [bookings, setBookings] = useState([])
  const [providers, setProviders] = useState([])
  const [wallet, setWallet] = useState(null)
  const [selectedService, setSelectedService] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    Promise.all([
      api.get('/services'),
      api.get('/bookings'),
      api.get('/providers', { params: { verified: true } }),
      user.role === 'customer' ? api.get('/wallet') : Promise.resolve({ data: null }),
    ]).then(([serviceResult, bookingResult, providerResult, walletResult]) => {
      if (!active) return
      setServices(serviceResult.data.services)
      setBookings(bookingResult.data.bookings)
      setProviders(providerResult.data.providers)
      setWallet(walletResult.data)
    }).catch((loadError) => { if (active) setError(getErrorMessage(loadError)) })
    const refresh = () => api.get('/bookings').then(({ data }) => { if (active) setBookings(data.bookings) })
    window.addEventListener('sahulat:refresh', refresh)
    return () => { active = false; window.removeEventListener('sahulat:refresh', refresh) }
  }, [user.role])

  const activeBookings = bookings.filter((booking) => !['Completed', 'Cancelled'].includes(booking.status))
  const greeting = language === 'ur' ? 'خوش آمدید،' : 'Good to see you,'
  return (
    <div className="content-stack">
      {error && <ErrorBanner message={error} />}
      <section className="welcome-hero">
        <div className="hero-copy">
          <span className="hero-tag"><span className="hero-tag-dot" /> SAHULAT · KARACHI SERVICES</span>
          <h1>{labels.dashboard}<br /><em>{greeting} {user.username.split(' ')[0]}.</em></h1>
          <p>Browse the supplied Sahulat service catalogue and connect with providers serving your area.</p>
          <button className="button button-hero" onClick={() => navigate('/services')} type="button">{labels.browse} <ArrowRight size={17} /></button>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="hero-art-circle circle-back" />
          <div className="hero-art-circle circle-front" />
          <div className="hero-house"><House size={74} strokeWidth={1.05} /><span><Sparkles size={25} /></span></div>
          <div className="hero-note hero-note-top"><span className="hero-note-icon"><ShieldCheck size={17} /></span><span><strong>Verification shown clearly</strong><small>Only approved profiles carry a badge</small></span></div>
          <div className="hero-note hero-note-bottom"><span className="hero-note-check"><Check size={15} /></span><span><strong>Help is on the way</strong><small>Track every booking live</small></span></div>
          <div className="hero-sparkle sparkle-one">✦</div><div className="hero-sparkle sparkle-two">✦</div>
        </div>
      </section>
      <section className="stat-strip" aria-label="Your Sahulat activity">
        <div className="stat-cell"><span className="stat-icon mint"><CalendarDays size={18} /></span><span><strong>{activeBookings.length}</strong><small>Active bookings</small></span></div>
        <div className="stat-cell"><span className="stat-icon pale"><ShieldCheck size={18} /></span><span><strong>{providers.length}</strong><small>Verified professionals</small></span></div>
        {wallet && <div className="stat-cell"><span className="stat-icon peach"><Wallet size={18} /></span><span><strong>{money.format(wallet.balance)}</strong><small>Wallet balance</small></span></div>}
        <div className="stat-footnote"><span className="live-pulse" /> Updates in real time</div>
      </section>
      <section className="section-block">
        <div className="section-title-row"><div><span className="section-kicker">A LITTLE HELP GOES A LONG WAY</span><h2>What can we help with?</h2></div><button className="text-link" onClick={() => navigate('/services')} type="button">View all services <ArrowRight size={15} /></button></div>
        <div className="service-grid">
          {services.slice(0, 6).map((service, index) => (
            <button className={`service-card service-tone-${index % 4}`} key={service.service_id} onClick={() => setSelectedService(service)} type="button">
              <span className="service-icon">{serviceIcon(service.service_name)}</span>
              <span className="service-name">{service.service_name}</span>
              <span className="service-description">{service.category}</span>
              <span className="service-price">{servicePrice(service)}</span>
              <span className="service-arrow"><ArrowUpRight size={15} /></span>
            </button>
          ))}
        </div>
      </section>
      <section className="section-block lower-grid">
        <div>
          <div className="section-title-row compact"><div><span className="section-kicker">PICK UP WHERE YOU LEFT OFF</span><h2>Recent bookings</h2></div><button className="text-link" onClick={() => navigate('/bookings')} type="button">See bookings <ArrowRight size={15} /></button></div>
          <div className="recent-list">
            {bookings.length ? bookings.slice(0, 3).map((booking) => <BookingRow key={booking._id} booking={booking} />) : <EmptyState icon={CalendarDays} title="Nothing booked yet" text="Your service requests will appear here." />}
          </div>
        </div>
        <div className="trust-card">
          <div className="trust-card-top"><span className="trust-card-icon"><ShieldCheck size={21} /></span><span className="trust-card-label">THE SAHULAT PROMISE</span></div>
          <h3>Good people.<br /><em>Good work.</em></h3>
          <p>Every professional on Sahulat is reviewed before they reach your door.</p>
          <div className="trust-card-foot"><span className="trust-check"><Check size={13} /></span><span>Verified identity &amp; credentials</span></div>
          <div className="trust-card-foot"><span className="trust-check"><Check size={13} /></span><span>Support when you need it</span></div>
          <span className="trust-decoration">S</span>
        </div>
      </section>
      {selectedService && <BookingDialog service={selectedService} onClose={() => setSelectedService(null)} onCreated={() => { setSelectedService(null); navigate('/bookings') }} />}
    </div>
  )
}

function ServicesPage({ user }) {
  const [services, setServices] = useState([])
  const [query, setQuery] = useState('')
  const [selectedService, setSelectedService] = useState(null)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  useEffect(() => {
    api.get('/services').then(({ data }) => setServices(data.services)).catch((loadError) => setError(getErrorMessage(loadError)))
  }, [])
  const filteredServices = useMemo(() => services.filter((service) => `${service.service_name} ${service.category}`.toLowerCase().includes(query.toLowerCase())), [services, query])
  return (
    <div className="content-stack">
      <PageHeading eyebrow="LOCAL HELP, JUST A LITTLE CLOSER" title="Explore services" description="Browse everyday services and book with a verified professional in your area." />
      {error && <ErrorBanner message={error} />}
      <label className="catalog-search"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search cleaning, plumbing, tutoring…" aria-label="Search services" /><span>⌘ K</span></label>
      {filteredServices.length ? <div className="catalog-grid">
        {filteredServices.map((service, index) => (
          <article className={`catalog-card service-tone-${index % 4}`} key={service.service_id}>
            <div className="catalog-card-top"><span className="service-icon">{serviceIcon(service.service_name)}</span><span className="category-chip">{service.category}</span></div>
            <h2>{service.service_name}</h2><p>Price range: {servicePrice(service)}</p>
            <div className="catalog-card-bottom"><span>PKR <strong>{servicePrice(service)}</strong></span><button className="button button-small button-primary" onClick={() => user.role === 'provider' ? navigate('/provider') : setSelectedService(service)} type="button">Book now <ArrowRight size={14} /></button></div>
          </article>
        ))}
      </div> : <EmptyState icon={Search} title="No services found" text="Try another search or clear the search box." />}
      {selectedService && <BookingDialog service={selectedService} onClose={() => setSelectedService(null)} onCreated={() => { setSelectedService(null); navigate('/bookings') }} />}
    </div>
  )
}

function ProvidersPage() {
  const navigate = useNavigate()
  const [services, setServices] = useState([])
  const [providers, setProviders] = useState([])
  const [category, setCategory] = useState('')
  const [area, setArea] = useState('')
  const [selectedProvider, setSelectedProvider] = useState(null)
  const [reviewProviderId, setReviewProviderId] = useState('')
  const [error, setError] = useState('')
  const [loadedFilter, setLoadedFilter] = useState(null)
  const filterKey = JSON.stringify([category, area])
  const loading = loadedFilter !== filterKey

  useEffect(() => {
    api.get('/services').then(({ data }) => setServices(data.services)).catch((loadError) => setError(getErrorMessage(loadError)))
  }, [])

  useEffect(() => {
    let active = true
    api.get('/providers', { params: { category: category || undefined, area: area || undefined } })
      .then(({ data }) => { if (active) setProviders(data.providers) })
      .catch((loadError) => { if (active) { setProviders([]); setError(getErrorMessage(loadError)) } })
      .finally(() => { if (active) setLoadedFilter(filterKey) })
    return () => { active = false }
  }, [category, area, filterKey])

  const categories = [...new Set(services.map((service) => service.category))].sort()
  return (
    <div className="content-stack">
      <PageHeading eyebrow="SUPPLIED SAHULAT PROVIDER DATA" title="Provider directory" description="Browse provider profiles from the Sahulat dataset. Only profiles marked verified by the source data carry a verified badge." />
      {error && <ErrorBanner message={error} />}
      <div className="directory-filters">
        <label><Filter size={15} /><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All categories</option>{categories.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label><Search size={15} /><input value={area} onChange={(event) => setArea(event.target.value)} placeholder="Filter by Karachi area" /></label>
      </div>
      {loading ? <LoadingState text="Loading provider profiles…" /> : providers.length ? <div className="provider-directory-grid">
        {providers.map((provider, index) => <article className={`provider-directory-card service-tone-${index % 4}`} key={provider.provider_id}>
          <div className="provider-directory-head"><span className="service-icon">{serviceIcon(provider.service_name)}</span><span className={`verification-label ${provider.verified ? 'is-verified' : ''}`}>{provider.verified ? <><ShieldCheck size={14} /> Verified</> : 'Not verified'}</span></div>
          <h2>{provider.provider_name}</h2>
          <p>{provider.category} · {provider.service_name}</p>
          <div className="provider-directory-stats"><span>★ {provider.rating_avg == null ? '—' : provider.rating_avg.toFixed(2)} <small>{provider.rating_count ? `(${provider.rating_count} reviews)` : 'imported rating'}</small></span><span>{provider.years_experience} years’ experience</span></div>
          <p className="provider-areas"><strong>Areas:</strong> {provider.areas_served}</p>
          <p className="provider-prices">{servicePrice(provider.service)}</p>
          {provider.recent_reviews?.map((review) => <blockquote className="provider-review-preview" key={review.review_id}><span>★ {review.rating}</span><p>{review.comment}</p></blockquote>)}
          <button className="text-link provider-reviews-toggle" type="button" onClick={() => setReviewProviderId((current) => current === provider.provider_id ? '' : provider.provider_id)}>{reviewProviderId === provider.provider_id ? 'Hide reviews' : `Read reviews (${provider.rating_count})`}</button>
          {reviewProviderId === provider.provider_id && <ProviderReviewList providerId={provider.provider_id} />}
          <button className="button button-small button-primary" type="button" disabled={!provider.verified} onClick={() => setSelectedProvider(provider)}>{provider.verified ? 'Book this provider' : 'Unavailable for booking'} <ArrowRight size={14} /></button>
        </article>)}
      </div> : <EmptyState icon={Users} title="No providers match these filters" text="Try another service category or Karachi area." />}
      {selectedProvider && <BookingDialog service={selectedProvider.service} preferredProvider={selectedProvider} onClose={() => setSelectedProvider(null)} onCreated={() => { setSelectedProvider(null); navigate('/bookings') }} />}
    </div>
  )
}

function ProviderReviewList({ providerId }) {
  const [reviews, setReviews] = useState([])
  const [pagination, setPagination] = useState(null)
  const [page, setPage] = useState(1)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    api.get(`/providers/${encodeURIComponent(providerId)}/reviews`, { params: { page, limit: 5 } })
      .then(({ data }) => {
        if (!active) return
        setReviews(data.reviews)
        setPagination(data.pagination)
      })
      .catch((loadError) => { if (active) setError(getErrorMessage(loadError)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [providerId, page])

  if (loading) return <div className="provider-review-list"><LoadingState text="Loading reviews…" /></div>
  return (
    <div className="provider-review-list">
      {error && <p className="form-alert">{error}</p>}
      {reviews.length ? reviews.map((review) => <article className="provider-review-item" key={review.review_id}>
        <div><strong>{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</strong><time>{new Date(review.reviewed_at).toLocaleDateString('en-PK')}</time></div>
        <p>{review.comment}</p>
        <small>{review.service_name || 'Sahulat service'} · {review.record_source === 'dataset' ? 'Historical review' : 'Customer review'}</small>
      </article>) : <p className="analytics-empty">No written reviews yet.</p>}
      {pagination?.totalPages > 1 && <div className="provider-review-pagination">
        <button className="button button-small button-soft" type="button" disabled={page <= 1} onClick={() => { setLoading(true); setPage((value) => value - 1) }}>Previous</button>
        <span>Page {page} of {pagination.totalPages}</span>
        <button className="button button-small button-soft" type="button" disabled={page >= pagination.totalPages} onClick={() => { setLoading(true); setPage((value) => value + 1) }}>Next</button>
      </div>}
    </div>
  )
}

function BookingDialog({ service, preferredProvider, onClose, onCreated }) {
  const [providers, setProviders] = useState([])
  const [loadedArea, setLoadedArea] = useState(null)
  const [availabilityResult, setAvailabilityResult] = useState({ key: '', slots: [] })
  const [error, setError] = useState('')
  const { register, handleSubmit, control, setValue, formState: { isSubmitting } } = useForm({
    defaultValues: {
      provider_id: preferredProvider?.provider_id || '',
      scheduled_date: todayInKarachi(),
      slot: '',
    },
  })
  const area = useWatch({ control, name: 'area', defaultValue: '' })
  const providerId = useWatch({ control, name: 'provider_id', defaultValue: preferredProvider?.provider_id || '' })
  const scheduledDate = useWatch({ control, name: 'scheduled_date', defaultValue: todayInKarachi() })
  const normalizedArea = area.trim()
  const loadingProviders = normalizedArea.length >= 2 && loadedArea !== normalizedArea
  const matchingProviders = normalizedArea.length >= 2 && loadedArea === normalizedArea ? providers : []
  const availabilityKey = `${providerId}:${scheduledDate}`
  const availableSlots = availabilityResult.key === availabilityKey ? availabilityResult.slots : []
  const loadingAvailability = Boolean(providerId && scheduledDate && availabilityResult.key !== availabilityKey)
  const areaRegistration = register('area', { required: 'Enter your Karachi area.', minLength: 2, maxLength: 100 })
  const dateRegistration = register('scheduled_date', { required: true })

  useEffect(() => {
    let active = true
    if (normalizedArea.length < 2) return () => { active = false }
    api.get('/providers', { params: { serviceId: service.service_id, area: normalizedArea, verified: true } })
      .then(({ data }) => { if (active) setProviders(data.providers) })
      .catch((loadError) => { if (active) { setProviders([]); setError(getErrorMessage(loadError)) } })
      .finally(() => { if (active) setLoadedArea(normalizedArea) })
    return () => { active = false }
  }, [service.service_id, normalizedArea])

  useEffect(() => {
    let active = true
    if (!providerId || !scheduledDate) return () => { active = false }
    api.get(`/providers/${encodeURIComponent(providerId)}/availability`, { params: { date: scheduledDate } })
      .then(({ data }) => { if (active) setAvailabilityResult({ key: availabilityKey, slots: data.slots }) })
      .catch((loadError) => {
        if (!active) return
        setAvailabilityResult({ key: availabilityKey, slots: [] })
        setError(getErrorMessage(loadError))
      })
    return () => { active = false }
  }, [providerId, scheduledDate, availabilityKey])

  async function submit(values) {
    setError('')
    try {
      await api.post('/bookings', {
        provider_id: values.provider_id,
        service_id: service.service_id,
        area: values.area.trim(),
        service_address: values.service_address.trim(),
        scheduled_date: values.scheduled_date,
        slot: values.slot,
        notes: values.notes || '',
      })
      onCreated()
    } catch (submitError) {
      setError(getErrorMessage(submitError))
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="booking-title">
        <button className="icon-button modal-close" onClick={onClose} aria-label="Close dialog" type="button"><X size={19} /></button>
        <span className="modal-service-icon">{serviceIcon(service.service_name)}</span>
        <span className="section-kicker">REQUEST A SERVICE</span>
        <h2 id="booking-title">Book {service.service_name.toLowerCase()}</h2>
        <p className="modal-intro">{service.category} · catalogue range <strong>{servicePrice(service)}</strong>. Your provider confirms the final quote before payment.</p>
        <form className="modal-form" onSubmit={handleSubmit(submit)}>
            <label htmlFor="bookingArea">Karachi area</label><input id="bookingArea" placeholder="Choose an area served by the provider" maxLength={100} {...areaRegistration} onChange={(event) => { areaRegistration.onChange(event); setValue('provider_id', ''); setValue('slot', '') }} required />
            {area.trim().length < 2 ? <div className="form-hint">Enter your area to see verified providers serving it.</div> : loadingProviders ? <div className="inline-loading"><span className="spinner" /> Finding providers for {area}…</div> : matchingProviders.length === 0 ? (
              <div className="form-alert provider-empty"><strong>No verified provider serves this area for this service.</strong><span>Try a different area or choose another service.</span></div>
            ) : <>
            <label htmlFor="providerId">Choose a verified provider</label>
            <select id="providerId" {...register('provider_id', { required: 'Choose a provider.' })} required defaultValue={preferredProvider?.provider_id || ''}>
              <option value="" disabled>Select a professional</option>
              {matchingProviders.map((provider) => <option value={provider.provider_id} key={provider.provider_id}>{provider.provider_name} · Verified · ★ {provider.rating_avg == null ? '—' : provider.rating_avg.toFixed(2)} · {provider.years_experience} years</option>)}
            </select>
            </>}
            <div className="form-row">
              <div><label htmlFor="scheduledDate">Preferred date</label><input id="scheduledDate" type="date" min={todayInKarachi()} {...dateRegistration} onChange={(event) => { dateRegistration.onChange(event); setValue('slot', '') }} required /></div>
              <div><label htmlFor="address">Service address</label><input id="address" placeholder="House and street" {...register('service_address', { required: true, minLength: 5, maxLength: 300 })} required /></div>
            </div>
            <label htmlFor="scheduledSlot">Available time slot</label>
            {!providerId ? <div className="form-hint">Choose a verified provider to see available times.</div> : loadingAvailability ? <div className="inline-loading"><span className="spinner" /> Checking provider availability…</div> : availableSlots.length ? (
              <select id="scheduledSlot" {...register('slot', { required: 'Choose an available time slot.' })} required>
                <option value="" disabled>Select an available time</option>
                {availableSlots.map((availableSlot) => <option value={availableSlot} key={availableSlot}>{availableSlot}</option>)}
              </select>
            ) : <div className="form-hint">No available time slots for this provider on that date. Choose another date.</div>}
            <label htmlFor="notes">Anything the professional should know <span className="optional-label">Optional</span></label>
            <textarea id="notes" rows="2" maxLength="1000" placeholder="Add a short note…" {...register('notes')} />
            {error && <p className="form-alert" role="alert">{error}</p>}
            <div className="modal-summary"><span>Catalogue price range</span><strong>{servicePrice(service)}</strong></div>
            <button className="button button-primary full-button" disabled={isSubmitting || !matchingProviders.length || loadingProviders || !availableSlots.length || loadingAvailability} type="submit">{isSubmitting ? 'Sending request…' : 'Request booking'} <ArrowRight size={16} /></button>
        </form>
        <p className="modal-footnote"><ShieldCheck size={14} /> Your request is sent only to your chosen verified provider.</p>
      </section>
    </div>
  )
}

function BookingsPage({ user, labels }) {
  const [bookings, setBookings] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('All')
  const [search, setSearch] = useState('')
  const [pagination, setPagination] = useState(null)
  const [page, setPage] = useState(1)
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let active = true
    api.get('/bookings', {
      params: {
        page,
        limit: 10,
        status: filter === 'All' ? undefined : filter,
        search: search.trim() || undefined,
      },
    })
      .then(({ data }) => {
        if (!active) return
        setBookings(data.bookings)
        setPagination(data.pagination)
      })
      .catch((loadError) => { if (active) setError(getErrorMessage(loadError)) })
      .finally(() => { if (active) setLoading(false) })
    const onRefresh = () => setRefresh((value) => value + 1)
    window.addEventListener('sahulat:refresh', onRefresh)
    return () => { active = false; window.removeEventListener('sahulat:refresh', onRefresh) }
  }, [refresh, page, filter, search])

  async function updateBooking(id, status) {
    setError('')
    try {
      await api.patch(`/bookings/${id}/status`, { status })
      setRefresh((value) => value + 1)
    } catch (actionError) { setError(getErrorMessage(actionError)) }
  }

  return (
    <div className="content-stack">
      <PageHeading eyebrow="EVERY STEP, ALL IN ONE PLACE" title={labels.bookingsTitle} description={user.role === 'provider' ? 'New requests and active jobs from your customers.' : 'Follow your service requests from the first hello to the final fix.'} />
      {error && <ErrorBanner message={error} />}
      <div className="booking-search-row">
        <label><Search size={16} /><input value={search} onChange={(event) => { setLoading(true); setPage(1); setSearch(event.target.value) }} placeholder="Search ID, service, area, or channel" /></label>
      </div>
      <div className="filter-row">
        {['All', 'Pending', 'Requested', 'Accepted', 'On the way', 'In Progress', 'Completed', 'Cancelled', 'No-show'].map((status) => <button key={status} className={`filter-chip ${filter === status ? 'filter-chip-active' : ''}`} onClick={() => { setLoading(true); setPage(1); setFilter(status) }} type="button">{status}{status === 'All' && <span>{pagination?.total ?? 0}</span>}</button>)}
      </div>
      {loading ? <LoadingState text="Loading your bookings…" /> : bookings.length ? (
        <div className="booking-list">{bookings.map((booking) => <BookingCard booking={booking} key={booking._id} role={user.role} onStatusChange={updateBooking} onError={setError} />)}</div>
      ) : <EmptyState icon={CalendarDays} title={filter === 'All' ? 'No bookings to show' : `No ${filter.toLowerCase()} bookings`} text={user.role === 'provider' ? 'Accepted jobs will show up here.' : 'Browse services when you need a hand around the house.'} />}
      {pagination && pagination.totalPages > 1 && <div className="pagination-controls"><span>Page {pagination.page} of {pagination.totalPages} · {pagination.total} bookings</span><div><button className="button button-small button-soft" disabled={page <= 1 || loading} onClick={() => { setLoading(true); setPage((value) => value - 1) }} type="button">Previous</button><button className="button button-small button-soft" disabled={page >= pagination.totalPages || loading} onClick={() => { setLoading(true); setPage((value) => value + 1) }} type="button">Next</button></div></div>}
    </div>
  )
}

function BookingRow({ booking }) {
  return (
    <div className="recent-booking-row">
      <span className={`recent-service-icon status-icon-${booking.status === 'Completed' ? 'done' : booking.status === 'Cancelled' ? 'cancelled' : 'active'}`}>{serviceIcon(booking.serviceName)}</span>
      <span className="recent-booking-copy"><strong>{booking.serviceName}</strong><small>{booking.booking_id} · {booking.area}</small></span>
      <span className={`status-pill status-${booking.status.toLowerCase().replaceAll(' ', '-')}`}>{booking.status}</span>
      <span className="recent-booking-price">{quotedAmount(booking.amount)}</span>
    </div>
  )
}

function BookingCard({ booking, role, onStatusChange, onError }) {
  const [paying, setPaying] = useState(false)
  const [receipt, setReceipt] = useState('')
  const [receiptNumber, setReceiptNumber] = useState(booking.receiptNumber || '')
  const [trackingUrl, setTrackingUrl] = useState(booking.publicTrackingUrl || '')
  const [quoteAmount, setQuoteAmount] = useState(booking.amount ?? '')
  const [quoteWorking, setQuoteWorking] = useState(false)
  const nextStatus = role === 'provider' ? providerNextStatus[booking.status] : null
  const canCancel = role === 'customer' && booking.record_source === 'application' && ['Requested', 'Accepted'].includes(booking.status)
  const scheduled = new Date(booking.scheduledAt)

  async function submitQuote() {
    setQuoteWorking(true)
    onError('')
    try {
      await api.patch(`/bookings/${encodeURIComponent(booking.booking_id)}/quote`, { quoted_price_pkr: Number(quoteAmount) })
      window.dispatchEvent(new CustomEvent('sahulat:refresh'))
    } catch (error) { onError(getErrorMessage(error)) }
    finally { setQuoteWorking(false) }
  }

  async function confirmQuote() {
    setQuoteWorking(true)
    onError('')
    try {
      await api.post(`/bookings/${encodeURIComponent(booking.booking_id)}/quote/confirm`)
      window.dispatchEvent(new CustomEvent('sahulat:refresh'))
    } catch (error) { onError(getErrorMessage(error)) }
    finally { setQuoteWorking(false) }
  }

  async function pay() {
    setPaying(true)
    setReceipt('')
    onError('')
    try {
      const idempotencyKey = crypto.randomUUID()
      const { data } = await api.post(`/wallet/pay/${encodeURIComponent(booking.booking_id)}`, {}, { headers: { 'Idempotency-Key': idempotencyKey } })
      window.dispatchEvent(new CustomEvent('sahulat:refresh'))
      setReceipt(`Payment complete · Receipt ${data.receiptNumber}`)
      setReceiptNumber(data.receiptNumber)
      setTrackingUrl(data.publicTrackingUrl || booking.publicTrackingUrl || '')
    } catch (error) { onError(getErrorMessage(error)) }
    finally { setPaying(false) }
  }

  return (
    <article className="booking-card">
      <div className="booking-card-head">
        <span className={`booking-service-mark ${booking.status === 'Completed' ? 'mark-complete' : ''}`}>{serviceIcon(booking.serviceName)}</span>
        <div className="booking-card-title"><span className="section-kicker">{booking.booking_id}</span><h2>{booking.serviceName}</h2><span className="booking-area">{booking.area}</span><span className="booking-source">{booking.record_source === 'dataset' ? 'Historical dataset record' : 'Sahulat booking'}</span></div>
        <span className={`status-pill status-${booking.status.toLowerCase().replaceAll(' ', '-')}`}>{booking.status}</span>
      </div>
      <div className="booking-meta">
        <span><CalendarDays size={15} />{scheduled.toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
        <span><Clock3 size={15} />{scheduled.toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' })}</span>
        <span className="booking-party"><span className="avatar avatar-tiny">{initials(role === 'provider' ? booking.customer?.username : booking.provider?.username)}</span>{role === 'provider' ? booking.customer?.username || 'Customer' : booking.provider?.username || 'Your provider'}{role === 'customer' && booking.provider?.verified && <span className="booking-verified"><ShieldCheck size={12} /> Verified</span>}</span>
        <strong className="booking-amount"><small>{booking.quote_confirmed_at ? 'Confirmed price' : booking.amount == null ? 'Final price pending' : booking.record_source === 'dataset' ? 'Historical amount' : 'Provider quote'}</small>{quotedAmount(booking.amount)}</strong>
      </div>
      <div className="booking-reference-line"><span>Customer ID: {booking.customer_id}</span><span>Provider ID: {booking.provider_id}</span><span>Service ID: {booking.service_id}</span><span>Channel: {booking.channel || '—'}</span><span>Booked: {booking.booked_at ? new Date(booking.booked_at).toLocaleString('en-PK') : '—'}</span></div>
      <StatusProgress status={booking.status} history={booking.statusHistory} recordSource={booking.record_source} />
      {booking.notes && <p className="booking-notes"><span>NOTE</span>{booking.notes}</p>}
      {role === 'customer' && booking.record_source === 'application' && (receiptNumber || booking.receiptNumber) && (
        <BookingReceipt booking={booking} receiptNumber={receiptNumber || booking.receiptNumber} trackingUrl={trackingUrl || booking.publicTrackingUrl} />
      )}
      {booking.review
        ? <div className="booking-review-existing"><strong>{'★'.repeat(booking.review.rating)}{'☆'.repeat(5 - booking.review.rating)} · Customer review</strong><p>{booking.review.comment}</p><small>{new Date(booking.review.reviewed_at).toLocaleDateString('en-PK')}</small></div>
        : role === 'customer' && booking.status === 'Completed' && <BookingReviewForm booking={booking} onError={onError} />}
      <div className="booking-card-footer">
        <span className={`payment-label ${booking.paymentStatus === 'paid' || receipt ? 'payment-paid' : ''}`}>{receipt || (booking.paymentStatus === 'paid' ? <><CheckCheck size={14} /> Paid{booking.receiptNumber ? ` · ${booking.receiptNumber}` : ''}</> : booking.amount == null ? 'Quote pending' : <><CreditCard size={14} /> Payment due</>)}</span>
        <div className="booking-actions">
          {canCancel && booking.paymentStatus !== 'paid' && <button className="button button-small button-soft" onClick={() => onStatusChange(booking._id, 'Cancelled')} type="button">Cancel request</button>}
          {canCancel && booking.paymentStatus === 'paid' && <span className="form-hint">Paid bookings cannot be cancelled online. Contact support to ask about refund eligibility.</span>}
          {role === 'provider' && booking.status === 'Accepted' && booking.amount == null && <span className="quote-entry"><input aria-label="Quote in PKR" type="number" min="1" step="1" value={quoteAmount} onChange={(event) => setQuoteAmount(event.target.value)} placeholder="Quote PKR" /><button className="button button-small button-soft" disabled={quoteWorking || !quoteAmount} onClick={submitQuote} type="button">Send quote</button></span>}
          {role === 'customer' && booking.record_source === 'application' && booking.amount != null && !booking.quote_confirmed_at && booking.paymentStatus !== 'paid' && booking.status !== 'Cancelled' && <button className="button button-small button-soft" disabled={quoteWorking} onClick={confirmQuote} type="button">Confirm quote</button>}
          {role === 'customer' && booking.record_source === 'application' && booking.quote_confirmed_at && booking.paymentStatus !== 'paid' && booking.status !== 'Cancelled' && <button className="button button-small button-soft" disabled={paying} onClick={pay} type="button">{paying ? 'Paying…' : 'Pay with wallet'}</button>}
          {role === 'provider' && booking.record_source === 'application' && nextStatus && <button className="button button-small button-primary" onClick={() => onStatusChange(booking._id, nextStatus)} type="button">{nextStatus === 'Completed' ? 'Mark complete' : `Update: ${nextStatus}`} <ArrowRight size={14} /></button>}
        </div>
      </div>
    </article>
  )
}

function BookingReceipt({ booking, receiptNumber, trackingUrl }) {
  const qrContainerRef = useRef(null)

  function downloadQrCode() {
    const canvas = qrContainerRef.current?.querySelector('canvas')
    if (!canvas) return
    const downloadLink = document.createElement('a')
    downloadLink.href = canvas.toDataURL('image/png')
    downloadLink.download = `${booking.booking_id}-tracking-qr.png`
    downloadLink.click()
  }

  return (
    <section className="booking-receipt" aria-label="Booking payment receipt">
      <div className="booking-receipt-copy">
        <span className="section-kicker">PAYMENT RECEIPT</span>
        <strong>{receiptNumber}</strong>
        <span>{booking.booking_id} · {booking.serviceName}</span>
        {trackingUrl
          ? <a href={trackingUrl} target="_blank" rel="noreferrer">Open public tracking page <ArrowRight size={14} /></a>
          : <p>Public tracking is unavailable for this older booking.</p>}
      </div>
      {trackingUrl && (
        <div className="booking-receipt-qr">
          <div ref={qrContainerRef}><QRCodeCanvas value={trackingUrl} size={132} level="M" includeMargin /></div>
          <button className="button button-small button-soft" onClick={downloadQrCode} type="button"><Download size={14} /> Download QR</button>
        </div>
      )}
    </section>
  )
}

function BookingReviewForm({ booking, onError }) {
  const [rating, setRating] = useState('5')
  const [comment, setComment] = useState('')
  const [working, setWorking] = useState(false)

  async function submitReview(event) {
    event.preventDefault()
    setWorking(true)
    onError('')
    try {
      await api.post(`/bookings/${encodeURIComponent(booking.booking_id)}/reviews`, {
        rating: Number(rating),
        comment: comment.trim(),
      })
      window.dispatchEvent(new CustomEvent('sahulat:refresh'))
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setWorking(false)
    }
  }

  return (
    <form className="booking-review-form" onSubmit={submitReview}>
      <strong>How was your service?</strong>
      <div className="booking-review-fields">
        <label>Rating<select value={rating} onChange={(event) => setRating(event.target.value)}>{[5, 4, 3, 2, 1].map((value) => <option value={value} key={value}>{value} star{value === 1 ? '' : 's'}</option>)}</select></label>
        <label className="booking-review-comment">Your review<textarea value={comment} onChange={(event) => setComment(event.target.value)} minLength={3} maxLength={1200} required placeholder="Share your experience in English or Roman Urdu" /></label>
        <button className="button button-small button-primary" type="submit" disabled={working || comment.trim().length < 3}>{working ? 'Submitting…' : 'Submit review'}</button>
      </div>
    </form>
  )
}

function StatusProgress({ status, history = [], recordSource }) {
  if (recordSource === 'dataset' && history.length === 0) return <div className="historical-status-note">Historical dataset status: <strong>{status}</strong> · no status-change timeline was supplied.</div>
  if (status === 'Cancelled') return <><div className="cancelled-track"><span className="cancelled-track-dot" />Booking cancelled</div><StatusHistoryList history={history} /></>
  const currentIndex = statuses.indexOf(status)
  const latest = new Map((history || []).map((entry) => [entry.newStatus, entry]))
  if (currentIndex < 0) return <div className="cancelled-track">{status} · imported booking record</div>
  return <>
    <div className="status-progress">
      {statuses.map((step, index) => (
        <div className={`progress-step ${index <= currentIndex ? 'progress-step-done' : ''} ${index === currentIndex ? 'progress-step-current' : ''}`} key={step}>
          <span className="progress-dot">{index < currentIndex ? <Check size={10} /> : index + 1}</span>
          <span className="progress-step-label">{step}</span>
          {latest.get(step)?.timestamp && index === currentIndex && <small>{new Date(latest.get(step).timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small>}
        </div>
      ))}
    </div>
    <StatusHistoryList history={history} />
  </>
}

function StatusHistoryList({ history }) {
  if (!history.length) return null
  return (
    <details className="booking-status-history">
      <summary>Status history ({history.length})</summary>
      <ol>{history.map((entry, index) => <li key={`${entry.newStatus}-${entry.timestamp || index}`}>
        <strong>{entry.previousStatus ? `${entry.previousStatus} → ${entry.newStatus}` : entry.newStatus}</strong>
        <span>{entry.changedBy?.username || 'Sahulat user'}{entry.changedBy?.role ? ` · ${entry.changedBy.role}` : ''}</span>
        <time>{entry.timestamp ? new Date(entry.timestamp).toLocaleString('en-PK') : 'Timestamp unavailable'}</time>
      </li>)}</ol>
    </details>
  )
}

function WalletPage({ labels }) {
  const [wallet, setWallet] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [working, setWorking] = useState(false)

  async function loadWallet() {
    setError('')
    try {
      const { data } = await api.get('/wallet')
      setWallet(data)
    } catch (loadError) { setError(getErrorMessage(loadError)) }
    finally { setLoading(false) }
  }
  useEffect(() => {
    let active = true
    api.get('/wallet')
      .then(({ data }) => { if (active) setWallet(data) })
      .catch((loadError) => { if (active) setError(getErrorMessage(loadError)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  async function topUp(amount) {
    setWorking(true)
    setError('')
    try {
      await api.post('/wallet/top-up', { amount }, { headers: { 'Idempotency-Key': crypto.randomUUID() } })
      await loadWallet()
    } catch (topUpError) { setError(getErrorMessage(topUpError)) }
    finally { setWorking(false) }
  }

  return (
    <div className="content-stack">
      <PageHeading eyebrow="SIMPLE, SECURE & READY WHEN YOU ARE" title={labels.walletTitle} description="A simulated wallet for your Sahulat bookings. No real money is charged." />
      {error && <ErrorBanner message={error} />}
      {loading ? <LoadingState text="Loading your wallet…" /> : wallet && <>
        <section className="wallet-layout">
          <div className="wallet-card">
            <div className="wallet-card-top"><span><span className="wallet-card-logo">S</span> SAHULAT WALLET</span><span className="wallet-card-chip"><CreditCard size={17} /></span></div>
            <div className="wallet-balance-label">AVAILABLE BALANCE</div><strong className="wallet-balance">{money.format(wallet.balance)}</strong>
            <div className="wallet-card-bottom"><span>PKR · Pakistani Rupee</span><span>•••• 2086</span></div>
            <span className="wallet-card-decoration" />
          </div>
          <div className="wallet-topup-panel"><span className="section-kicker">ADD SIMULATED FUNDS</span><h2>Top up for a booking</h2><p>Demo mode only. This adds simulated funds to your app wallet — it does not charge a payment method.</p><div className="topup-options">{[1000, 2500, 5000].map((amount) => <button key={amount} className="topup-option" disabled={working} onClick={() => topUp(amount)} type="button"><Plus size={14} /> {money.format(amount)}</button>)}</div><span className="wallet-sim-note"><ShieldCheck size={14} /> Wallet activity is stored against your account.</span></div>
        </section>
        <section className="section-block wallet-history"><div className="section-title-row compact"><div><span className="section-kicker">YOUR WALLET ACTIVITY</span><h2>Recent transactions</h2></div></div>
          {wallet.transactions.length ? <div className="transaction-list">{wallet.transactions.map((transaction) => <div className="transaction-row" key={transaction._id}><span className={`transaction-icon ${transaction.type === 'wallet_top_up' ? 'transaction-in' : 'transaction-out'}`}>{transaction.type === 'wallet_top_up' ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}</span><span className="transaction-copy"><strong>{transaction.type === 'wallet_top_up' ? 'Wallet top-up' : 'Service payment'}</strong><small>{transaction.receiptNumber || new Date(transaction.createdAt).toLocaleString()}</small></span><span className={`transaction-amount ${transaction.type === 'wallet_top_up' ? 'amount-positive' : ''}`}>{transaction.type === 'wallet_top_up' ? '+' : '−'}{money.format(transaction.amount_pkr)}</span><span className="transaction-status">Complete</span></div>)}</div> : <EmptyState icon={Wallet} title="Your wallet is ready" text="Top up with simulated funds to try a booking payment." />}
        </section>
      </>}
    </div>
  )
}

function ProviderPage({ user, labels, onUserUpdate }) {
  if (user.role === 'admin') return <Navigate to="/admin" replace />
  if (user.role === 'provider' && user.providerStatus === 'approved') return <ProviderDashboard user={user} labels={labels} />
  return <ProviderApplication user={user} onUserUpdate={onUserUpdate} labels={labels} />
}

function ProviderApplication({ user, onUserUpdate, labels }) {
  const [services, setServices] = useState([])
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const { register, handleSubmit, control, formState: { isSubmitting } } = useForm({
    defaultValues: { phone: user.phone || '', providerName: user.username, yearsExperience: 0, applicationType: 'new_provider', serviceIds: [] },
  })
  const applicationType = useWatch({ control, name: 'applicationType', defaultValue: 'new_provider' })

  useEffect(() => {
    api.get('/services').then(({ data }) => setServices(data.services)).catch((loadError) => setError(getErrorMessage(loadError)))
  }, [])

  async function submit(values) {
    setError('')
    setSuccess('')
    const formData = new FormData()
    formData.append('phone', values.phone)
    formData.append('providerName', values.providerName)
    formData.append('yearsExperience', values.yearsExperience)
    formData.append('areasServed', values.areasServed)
    formData.append('applicationType', values.applicationType)
    if (values.claimedProviderId) formData.append('claimedProviderId', values.claimedProviderId)
    for (const serviceId of values.serviceIds || []) formData.append('serviceIds', serviceId)
    for (const file of values.documents || []) formData.append('documents', file)
    try {
      const { data } = await api.post('/provider/application', formData)
      const current = await api.get('/auth/me')
      onUserUpdate(current.data.user)
      setSuccess(data.message)
    } catch (submitError) { setError(getErrorMessage(submitError)) }
  }

  return (
    <div className="content-stack">
      <PageHeading eyebrow="MAKE YOUR SKILLS WORK FOR YOU" title={labels.providerTitle} description="Join Sahulat as a local professional. Every application is reviewed before appearing to customers." />
      {user.providerStatus === 'pending' ? (
        <section className="application-status-card">
          <span className="application-status-icon"><Clock3 size={23} /></span><span className="section-kicker">APPLICATION RECEIVED</span><h2>We’re reviewing your details.</h2><p>Your provider application is in the queue. We’ll let you know once it has been reviewed.</p><span className="status-pill status-requested">Under review</span>
        </section>
      ) : user.providerStatus === 'approved' ? (
        <section className="application-status-card"><span className="application-status-icon approved"><Check size={23} /></span><h2>You’re approved.</h2><p>Your verified provider profile is ready. Head to the Provider Studio to manage availability and jobs.</p></section>
      ) : (
        <div className="provider-onboard-grid">
          <form className="provider-form panel-card" onSubmit={handleSubmit(submit)}>
            <div className="panel-title"><span className="panel-icon"><FileCheck2 size={19} /></span><div><h2>Provider application</h2><p>Tell us a little about your work.</p></div></div>
            <label htmlFor="application-type">Application type</label>
            <select id="application-type" {...register('applicationType')}>
              <option value="new_provider">Create a new provider profile</option>
              <option value="existing_profile_claim">Claim an imported provider profile</option>
            </select>
            {applicationType === 'existing_profile_claim' && <>
              <label htmlFor="claimed-provider">Imported provider ID</label>
              <input id="claimed-provider" placeholder="Provider ID from the directory" {...register('claimedProviderId', { required: true })} required />
            </>}
            <label htmlFor="provider-name">Provider name</label><input id="provider-name" {...register('providerName', { required: true, minLength: 2, maxLength: 120 })} required />
            <label htmlFor="provider-phone">Phone number</label><input id="provider-phone" placeholder="+92 300 1234567" {...register('phone', { required: true, minLength: 7 })} required />
            <label htmlFor="provider-area">Karachi areas served</label><input id="provider-area" placeholder="e.g. Clifton, DHA" {...register('areasServed', { required: true, minLength: 2 })} required />
            <label htmlFor="provider-experience">Years of experience</label><input id="provider-experience" type="number" min="0" max="60" step="1" {...register('yearsExperience', { required: true, valueAsNumber: true, min: 0, max: 60 })} required />
            <label>What services do you offer?</label>
            <div className="category-check-grid">{services.map((service) => <label className="category-check" key={service.service_id}><input type="checkbox" value={service.service_id} {...register('serviceIds', { required: 'Select at least one service.' })} /><span className="category-check-mark"><Check size={11} /></span><span>{service.service_name}</span></label>)}</div>
            <label htmlFor="provider-docs">Verification document <span className="optional-label">PDF, JPG or PNG · up to 5 MB</span></label>
            <input id="provider-docs" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" multiple {...register('documents', { required: true })} required />
            <p className="form-hint">Upload a clear identity or qualification document. Files are stored privately and are only available to administrators during review.</p>
            {error && <p className="form-alert" role="alert">{error}</p>}{success && <p className="form-success" role="status">{success}</p>}
            <button className="button button-primary full-button" disabled={isSubmitting} type="submit">{isSubmitting ? 'Submitting…' : 'Submit for verification'} <ArrowRight size={16} /></button>
          </form>
          <aside className="provider-side-card"><span className="provider-side-icon"><ShieldCheck size={24} /></span><span className="section-kicker">A BETTER WAY TO WORK</span><h2>Good work deserves to be found.</h2><p>Share your skills with people nearby who need a reliable helping hand.</p><div className="provider-benefit"><span><Check size={13} /></span><span><strong>Verified profile</strong><small>Build trust with customers</small></span></div><div className="provider-benefit"><span><Check size={13} /></span><span><strong>Local jobs</strong><small>Choose the services you offer</small></span></div><div className="provider-benefit"><span><Check size={13} /></span><span><strong>Simple job tracking</strong><small>Keep every booking in one place</small></span></div></aside>
        </div>
      )}
    </div>
  )
}

function ProviderDashboard({ user, labels }) {
  const [summary, setSummary] = useState(null)
  const [providerId, setProviderId] = useState('')
  const activeProviderId = providerId || summary?.profiles?.[0]?.provider_id || ''
  const [scheduleDate, setScheduleDate] = useState(todayInKarachi())
  const [slotsInput, setSlotsInput] = useState('09:00, 13:00')
  const [savedSlots, setSavedSlots] = useState([])
  const [savingSchedule, setSavingSchedule] = useState(false)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let active = true
    api.get('/provider/summary').then(({ data }) => { if (active) setSummary(data) }).catch((loadError) => { if (active) setError(getErrorMessage(loadError)) })
    return () => { active = false }
  }, [refresh])

  async function saveAvailability() {
    setError('')
    setSavingSchedule(true)
    try {
      const { data } = await api.put(`/provider/${encodeURIComponent(activeProviderId)}/availability`, {
        date: scheduleDate,
        slots: slotsInput.split(',').map((slot) => slot.trim()).filter(Boolean),
      })
      setSavedSlots(data.slots)
    } catch (scheduleError) { setError(getErrorMessage(scheduleError)) }
    finally { setSavingSchedule(false) }
  }

  async function updateStatus(id, status) {
    try {
      await api.patch(`/bookings/${id}/status`, { status })
      setRefresh((value) => value + 1)
    } catch (updateError) { setError(getErrorMessage(updateError)) }
  }

  return (
    <div className="content-stack">
      <PageHeading eyebrow="YOUR WORK, ALL TOGETHER" title={labels.providerTitle} description={`Welcome back, ${user.username}. Here’s what’s happening with your services.`} />
      {error && <ErrorBanner message={error} />}
      {summary && !summary.profiles.some((profile) => profile.verified) && <section className="application-status-card"><span className="application-status-icon"><ShieldCheck size={23} /></span><h2>Imported verification is unchanged.</h2><p>Your linked dataset profile is not marked verified, so it remains unavailable for new bookings and schedule management.</p></section>}
      {summary?.profiles?.some((profile) => profile.verified) && <section className="panel-card availability-panel">
        <div className="panel-title"><span className="panel-icon"><CalendarDays size={19} /></span><div><h2>Manage availability</h2><p>Add your service slots for a specific day.</p></div></div>
        <div className="form-row">
          <div><label htmlFor="availability-profile">Provider profile</label><select id="availability-profile" value={activeProviderId} onChange={(event) => setProviderId(event.target.value)}>{(summary?.profiles || []).map((profile) => <option value={profile.provider_id} key={profile.provider_id}>{profile.provider_name} · {profile.service}</option>)}</select></div>
          <div><label htmlFor="availability-date">Date</label><input id="availability-date" type="date" min={todayInKarachi()} value={scheduleDate} onChange={(event) => setScheduleDate(event.target.value)} /></div>
        </div>
        <label htmlFor="availability-slots">Time slots (24-hour, comma-separated)</label>
        <input id="availability-slots" value={slotsInput} onChange={(event) => setSlotsInput(event.target.value)} placeholder="09:00, 13:00" />
        <button className="button button-primary button-small" disabled={savingSchedule || !activeProviderId} onClick={saveAvailability} type="button">{savingSchedule ? 'Saving…' : 'Save availability'}</button>
        {savedSlots.length > 0 && <p className="form-hint">Saved slots: {savedSlots.join(', ')}</p>}
      </section>}
      <div className="provider-metrics">{[
        { label: 'Completed jobs', value: summary?.completedJobs ?? '—', icon: CheckCheck },
        { label: 'Paid earnings', value: summary ? money.format(summary.earnings) : '—', icon: Wallet },
        { label: 'Verified profiles', value: summary?.profiles?.filter((profile) => profile.verified).length ?? '—', icon: ShieldCheck },
      ].map(({ label, value, icon: Icon }) => <div className="provider-metric" key={label}><span className="stat-icon mint"><Icon size={18} /></span><span><strong>{value}</strong><small>{label}</small></span></div>)}</div>
      <section className="section-block"><div className="section-title-row compact"><div><span className="section-kicker">CUSTOMER REQUESTS & ACTIVE WORK</span><h2>Your jobs</h2></div></div>
        {summary?.jobs?.length ? <div className="booking-list">{summary.jobs.map((booking) => <BookingCard key={booking._id} booking={booking} role="provider" onStatusChange={updateStatus} onError={setError} />)}</div> : summary ? <EmptyState icon={Hammer} title="Ready for your first request?" text="New customer bookings will appear here once they choose your verified profile." /> : <LoadingState text="Loading your provider studio…" />}
      </section>
    </div>
  )
}

function AdminPage({ labels }) {
  const [analytics, setAnalytics] = useState(null)
  const [bookings, setBookings] = useState([])
  const [bookingsPagination, setBookingsPagination] = useState(null)
  const [bookingPage, setBookingPage] = useState(1)
  const [bookingLoading, setBookingLoading] = useState(true)
  const [applications, setApplications] = useState([])
  const [pendingApplicationCount, setPendingApplicationCount] = useState(0)
  const [filters, setFilters] = useState({ status: '', category: '', area: '', search: '', record_source: '', from: '', to: '' })
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    function refreshAdminDashboard() {
      setRefresh((value) => value + 1)
    }
    window.addEventListener('sahulat:admin-refresh', refreshAdminDashboard)
    return () => window.removeEventListener('sahulat:admin-refresh', refreshAdminDashboard)
  }, [])

  useEffect(() => {
    let active = true
    const activeFilters = Object.fromEntries(
      Object.entries(filters).filter(([, value]) => value !== ''),
    )
    Promise.all([
      api.get('/admin/analytics', { params: activeFilters }),
      api.get('/admin/bookings', { params: { ...activeFilters, page: bookingPage, limit: 10 } }),
      api.get('/admin/applications/pending'),
    ]).then(([overviewResult, bookingResult, providerResult]) => {
      if (!active) return
      setAnalytics(overviewResult.data)
      setBookings(bookingResult.data.bookings)
      setBookingsPagination(bookingResult.data.pagination)
      setApplications(providerResult.data.applications)
      setPendingApplicationCount(providerResult.data.total)
    }).catch((loadError) => { if (active) setError(getErrorMessage(loadError)) })
      .finally(() => { if (active) setBookingLoading(false) })
    return () => { active = false }
  }, [filters, bookingPage, refresh])

  function updateBookingFilter(field, value) {
    setBookingLoading(true)
    setBookingPage(1)
    setFilters((current) => ({ ...current, [field]: value }))
  }

  async function review(applicationId, decision) {
    setError('')
    try {
      await api.patch(`/admin/applications/${applicationId}/review`, { decision })
      setRefresh((value) => value + 1)
    } catch (reviewError) { setError(getErrorMessage(reviewError)) }
  }

  async function openDocument(applicationId, documentIndex) {
    setError('')
    try {
      const { data } = await api.get(`/admin/applications/${applicationId}/documents/${documentIndex}`)
      window.open(data.url, '_blank', 'noopener,noreferrer')
    } catch (documentError) { setError(getErrorMessage(documentError)) }
  }

  return (
    <div className="content-stack">
      <PageHeading eyebrow="SAHULAT OPERATIONS" title={labels.adminTitle} description="A live view of providers, bookings and simulated marketplace revenue." action={<span className="admin-live"><span className="live-pulse" /> LIVE DATA</span>} />
      {error && <ErrorBanner message={error} />}
      <section className="admin-global-filters" aria-label="Dashboard filters">
        <label>From<input type="date" value={filters.from} max={filters.to || undefined} onChange={(event) => updateBookingFilter('from', event.target.value)} /></label>
        <label>To<input type="date" value={filters.to} min={filters.from || undefined} onChange={(event) => updateBookingFilter('to', event.target.value)} /></label>
        <label>Karachi area<select value={filters.area} onChange={(event) => updateBookingFilter('area', event.target.value)}><option value="">All areas</option>{(analytics?.options.areas || []).map((area) => <option value={area} key={area}>{area}</option>)}</select></label>
        <label>Service category<select value={filters.category} onChange={(event) => updateBookingFilter('category', event.target.value)}><option value="">All categories</option>{(analytics?.options.categories || []).map((category) => <option value={category} key={category}>{category}</option>)}</select></label>
        <button className="button button-small button-soft" onClick={() => setFilters({ status: '', category: '', area: '', search: '', record_source: '', from: '', to: '' })} type="button">Clear filters</button>
      </section>
      <div className="admin-stat-grid">
        {[
          { label: 'Customers', value: analytics?.customers.total, detail: analytics ? `${analytics.customers.importedTotal.toLocaleString()} imported · ${analytics.customers.applicationTotal.toLocaleString()} app` : '', icon: Users, tone: 'mint' },
          { label: 'Providers', value: analytics?.providers.total, detail: analytics ? `${analytics.providers.importedTotal.toLocaleString()} imported · ${analytics.providers.applicationTotal.toLocaleString()} app` : '', icon: ShieldCheck, tone: 'blue' },
          { label: 'Pending applications', value: pendingApplicationCount, detail: `${applications.length} shown (up to 100)`, icon: Clock3, tone: 'peach' },
          { label: 'Historical bookings', value: analytics?.bookings.historicalTotal, detail: 'Imported dataset only', icon: CalendarDays, tone: 'lavender' },
          { label: 'Historical payments', value: analytics ? money.format(analytics.payments.historicalAmount) : undefined, detail: 'Imported amount; no success flag', icon: Wallet, tone: 'mint' },
        ].map(({ label, value, detail, icon: Icon, tone }) => <div className="admin-stat-card" key={label}><span className={`stat-icon ${tone}`}><Icon size={18} /></span><span className="admin-stat-value">{value ?? '—'}</span><span className="admin-stat-label">{label}</span>{detail && <small className="admin-stat-detail">{detail}</small>}</div>)}
      </div>
      <section className="fraud-label-panel" aria-labelledby="fraud-label-title">
        <span className="fraud-label-icon"><ShieldCheck size={19} /></span>
        <div><span className="section-kicker">SUPPLIED HISTORICAL DATA LABELS</span><h2 id="fraud-label-title">Payment fraud-label monitoring</h2><p>{analytics?.payments.flaggedHistoricalCount ?? '—'} of {analytics?.payments.historicalCount ?? '—'} imported payments carry the dataset’s <code>is_flagged_fraud</code> label.</p><small>These are supplied synthetic labels, not independently verified fraud findings. Sahulat does not accuse or restrict a customer or provider based on this field.</small></div>
      </section>
      {analytics && <AdminAnalyticsPanels analytics={analytics} />}
      <AdminDataQualityDashboard />
      <AdminRecordExplorer filters={filters} setError={setError} />
      <AdminSupportDashboard />
      <section className="section-block">
        <div className="section-title-row compact"><div><span className="section-kicker">REVIEW QUEUE</span>        <h2>Provider applications <span className="heading-count">{pendingApplicationCount}</span></h2></div></div>
        {applications.length ? <div className="provider-review-list">{applications.map((application) => <article className="review-row" key={application._id}><span className="avatar">{initials(application.account?.username)}</span><div className="review-person"><strong>{application.providerName}</strong><small>{application.account?.email} · {application.phone} · {application.areasServed.join(', ')}</small><span>{application.serviceIds.map((service) => service.service_name).join(' · ')} · {application.yearsExperience} years experience</span>{application.claimedProviderId && <small>Claiming {application.claimedProviderId.provider_id} · dataset verification: {application.claimedProviderId.verified ? 'verified' : 'not verified'}</small>}{application.documents.map((document) => <button className="document-link document-button" onClick={() => openDocument(application._id, document.index)} key={`${application._id}-${document.index}`} type="button"><FileCheck2 size={12} /> {document.name}</button>)}</div><div className="review-actions"><button className="button button-small button-soft" onClick={() => review(application._id, 'rejected')} type="button">Decline</button><button className="button button-small button-primary" onClick={() => review(application._id, 'approved')} type="button"><Check size={14} /> Approve</button></div></article>)}</div> : <EmptyState icon={FileCheck2} title="No applications waiting" text="New provider applications appear here for review." />}
      </section>
      <section className="section-block admin-bookings-section">
        <div className="section-title-row compact"><div><span className="section-kicker">MARKETPLACE ACTIVITY</span><h2>Bookings <span className="heading-count">{bookingsPagination?.total ?? 0}</span></h2></div></div>
        <div className="admin-filters">
          <label><Filter size={15} /><select value={filters.status} onChange={(event) => updateBookingFilter('status', event.target.value)}><option value="">All statuses</option>{['Pending', 'Requested', 'Accepted', 'On the way', 'In Progress', 'Completed', 'Cancelled', 'No-show'].map((status) => <option key={status}>{status}</option>)}</select></label>
          <label><Search size={15} /><input placeholder="Filter by category or service" value={filters.category} onChange={(event) => updateBookingFilter('category', event.target.value)} /></label>
          <label><House size={15} /><input placeholder="Filter by area" value={filters.area} onChange={(event) => updateBookingFilter('area', event.target.value)} /></label>
          <label><Search size={15} /><input placeholder="Search booking or profile ID" value={filters.search} onChange={(event) => updateBookingFilter('search', event.target.value)} /></label>
          <label><Filter size={15} /><select value={filters.record_source} onChange={(event) => updateBookingFilter('record_source', event.target.value)}><option value="">All sources</option><option value="dataset">Historical dataset</option><option value="application">New application bookings</option></select></label>
        </div>
        <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>TRACKING / SOURCE</th><th>SERVICE / ID</th><th>CUSTOMER / ID</th><th>PROVIDER / ID</th><th>AREA</th><th>STATUS</th><th>AMOUNT</th><th>CHANNEL</th><th>BOOKED</th><th>SCHEDULED</th></tr></thead><tbody>
          {bookings.map((booking) => <tr key={booking._id}><td className="tracking-cell">{booking.booking_id}<small>{booking.record_source === 'dataset' ? 'Historical' : 'New'}</small></td><td>{booking.serviceName}<small>{booking.service_id}</small></td><td>{booking.customer?.username || '—'}<small>{booking.customer_id}</small></td><td>{booking.provider?.username || '—'}<small>{booking.provider_id}</small></td><td>{booking.area}</td><td><span className={`status-pill status-${booking.status.toLowerCase().replaceAll(' ', '-')}`}>{booking.status}</span></td><td>{quotedAmount(booking.amount)}</td><td>{booking.channel || '—'}</td><td>{new Date(booking.booked_at).toLocaleString('en-PK')}</td><td>{new Date(booking.scheduled_for).toLocaleString('en-PK')}</td></tr>)}
          {!bookingLoading && !bookings.length && <tr><td colSpan="10" className="table-empty">No bookings match these filters.</td></tr>}
        </tbody></table></div>
        {bookingLoading && <LoadingState text="Loading booking records…" />}
        {bookingsPagination && bookingsPagination.totalPages > 1 && <div className="pagination-controls"><span>Page {bookingsPagination.page} of {bookingsPagination.totalPages} · {bookingsPagination.total} bookings</span><div><button className="button button-small button-soft" disabled={bookingPage <= 1 || bookingLoading} onClick={() => { setBookingLoading(true); setBookingPage((value) => value - 1) }} type="button">Previous</button><button className="button button-small button-soft" disabled={bookingPage >= bookingsPagination.totalPages || bookingLoading} onClick={() => { setBookingLoading(true); setBookingPage((value) => value + 1) }} type="button">Next</button></div></div>}
      </section>
    </div>
  )
}

function AdminDataQualityDashboard() {
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [downloading, setDownloading] = useState('')

  useEffect(() => {
    let active = true
    api.get('/admin/data-quality/report')
      .then(({ data }) => { if (active) setReport(data) })
      .catch((requestError) => { if (active) setError(getErrorMessage(requestError)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  async function downloadCsv(dataset, kind) {
    const key = `${dataset}-${kind}`
    setError('')
    setDownloading(key)
    try {
      const { data } = await api.get(`/admin/data-quality/download/${dataset}/${kind}`, { responseType: 'blob' })
      const url = URL.createObjectURL(data)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `${dataset}_${kind === 'clean' ? 'cleaned' : 'rejected'}.csv`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setDownloading('')
    }
  }

  const metrics = report ? [
    { label: 'Source records', value: report.totals.sourceCount },
    { label: 'Cleaned records', value: report.totals.cleanedCount },
    { label: 'Duplicate records', value: report.totals.duplicateCount },
    { label: 'Missing fields', value: report.totals.missingFieldCount },
    { label: 'Invalid / rejected', value: report.totals.invalidCount },
    { label: 'Corrected values', value: report.totals.correctedValueCount },
    { label: 'Orphan relationships', value: report.totals.orphanRelationshipCount },
  ] : []

  return (
    <section className="section-block data-quality-section">
      <div className="section-title-row compact">
        <div><span className="section-kicker">REPRODUCIBLE CLEANING PIPELINE</span><h2>Data quality dashboard</h2></div>
        {report && <span className={`data-quality-status ${report.complete ? 'is-complete' : 'needs-review'}`}>{report.complete ? 'All source rows accounted for' : 'Review required'}</span>}
      </div>
      {error && <ErrorBanner message={error} />}
      {loading ? <LoadingState text="Loading cleaning report…" /> : report && <>
        <p className="data-quality-intro">Original messy inputs remain untouched. Cleaned output and row-level rejections are separate downloads; preserved missing values are reported rather than fabricated, and rejected duplicates remain auditable.</p>
        <div className="data-quality-metrics">
          {metrics.map((metric) => <div className="data-quality-metric" key={metric.label}><strong>{metric.value.toLocaleString()}</strong><span>{metric.label}</span></div>)}
        </div>
        <div className="data-quality-table-wrap">
          <table className="data-quality-table">
            <thead><tr><th>Source dataset</th><th>Source</th><th>Cleaned</th><th>Rejected</th><th>Duplicates*</th><th>Missing fields</th><th>Corrected</th><th>Orphans</th><th>Reports</th></tr></thead>
            <tbody>{report.datasets.map((dataset) => <tr key={dataset.name}>
              <td><strong>{dataset.name}</strong><small>{dataset.complete ? `${dataset.accountedCount.toLocaleString()} of ${dataset.sourceCount.toLocaleString()} rows accounted for` : 'Row count mismatch'}</small></td>
              <td>{dataset.sourceCount.toLocaleString()}</td>
              <td>{dataset.cleanedCount.toLocaleString()}</td>
              <td>{dataset.rejectedCount.toLocaleString()}</td>
              <td>{dataset.duplicateCount.toLocaleString()}</td>
              <td>{dataset.missingFieldCount.toLocaleString()}</td>
              <td>{dataset.correctedValueCount.toLocaleString()}</td>
              <td>{dataset.orphanRelationshipCount.toLocaleString()}</td>
              <td><div className="data-quality-downloads">
                <button className="button button-small button-soft" type="button" disabled={Boolean(downloading)} onClick={() => downloadCsv(dataset.name, 'clean')}>{downloading === `${dataset.name}-clean` ? 'Preparing…' : <><Download size={13} /> Cleaned</>}</button>
                <button className="button button-small button-soft" type="button" disabled={Boolean(downloading)} onClick={() => downloadCsv(dataset.name, 'rejected')}>{downloading === `${dataset.name}-rejected` ? 'Preparing…' : <><Download size={13} /> Rejected</>}</button>
              </div></td>
            </tr>)}</tbody>
          </table>
        </div>
        <small className="data-quality-footnote">* Duplicate records are part of the rejected-row count, not an additional set of rows. Cleaning run: {new Date(report.generatedAt).toLocaleString('en-PK')}.</small>
        <details className="data-quality-details">
          <summary>Cleaning log and relationship checks</summary>
          <div className="data-quality-detail-grid">
            {report.datasets.map((dataset) => <section key={dataset.name}>
              <h3>{dataset.name}</h3>
              <strong>Detected issues</strong>
              {Object.keys(dataset.findings).length ? <ul>{Object.entries(dataset.findings).map(([reason, count]) => <li key={reason}>{reason.replaceAll('_', ' ')} <b>{Number(count).toLocaleString()}</b></li>)}</ul> : <p>No detected issue patterns.</p>}
              <strong>Applied transformations</strong>
              {Object.keys(dataset.correctionCounts).length ? <ul>{Object.entries(dataset.correctionCounts).map(([reason, count]) => <li key={reason}>{reason.replaceAll('_', ' ')} <b>{count.toLocaleString()}</b></li>)}</ul> : <p>No values were changed.</p>}
              {Object.keys(dataset.warningCounts).length > 0 && <><strong>Warnings</strong><ul>{Object.entries(dataset.warningCounts).map(([reason, count]) => <li key={reason}>{reason.replaceAll('_', ' ')} <b>{count.toLocaleString()}</b></li>)}</ul></>}
            </section>)}
          </div>
          <div className="data-quality-relationships">{report.canonicalRelationships.map((item) => <span key={item.relationship}>{item.relationship}<b>{item.orphanCount.toLocaleString()} orphans</b></span>)}</div>
        </details>
      </>}
    </section>
  )
}

function AdminSupportDashboard() {
  const [requests, setRequests] = useState([])
  const [subjects, setSubjects] = useState([])
  const [pagination, setPagination] = useState(null)
  const [filters, setFilters] = useState({ bookingId: '', email: '', subject: '', status: '' })
  const [page, setPage] = useState(1)
  const [refresh, setRefresh] = useState(0)
  const [loading, setLoading] = useState(true)
  const [updating, setUpdating] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    api.get('/admin/support/requests', {
      params: { ...filters, page, limit: 10 },
    }).then(({ data }) => {
      if (!active) return
      setRequests(data.requests)
      setSubjects(data.subjects)
      setPagination(data.pagination)
    }).catch((requestError) => {
      if (active) setError(getErrorMessage(requestError))
    }).finally(() => { if (active) setLoading(false) })
    function refreshSupport() { setRefresh((value) => value + 1) }
    window.addEventListener('sahulat:admin-refresh', refreshSupport)
    return () => {
      active = false
      window.removeEventListener('sahulat:admin-refresh', refreshSupport)
    }
  }, [filters, page, refresh])

  function updateFilter(field, value) {
    setPage(1)
    setLoading(true)
    setFilters((current) => ({ ...current, [field]: value }))
  }

  async function updateRequestStatus(requestId, status) {
    setError('')
    setUpdating(requestId)
    try {
      await api.patch(`/admin/support/requests/${encodeURIComponent(requestId)}/status`, { status })
      setRefresh((value) => value + 1)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setUpdating('')
    }
  }

  return (
    <section className="section-block admin-support-section">
      <div className="section-title-row compact"><div><span className="section-kicker">CUSTOMER CARE</span><h2>Support requests <span className="heading-count">{pagination?.total ?? 0}</span></h2></div></div>
      {error && <ErrorBanner message={error} />}
      <div className="support-admin-filters">
        <label><Search size={14} /><input value={filters.bookingId} onChange={(event) => updateFilter('bookingId', event.target.value)} placeholder="Search booking ID" /></label>
        <label><Search size={14} /><input type="email" value={filters.email} onChange={(event) => updateFilter('email', event.target.value)} placeholder="Search customer email" /></label>
        <label><Filter size={14} /><select value={filters.subject} onChange={(event) => updateFilter('subject', event.target.value)}><option value="">All subjects</option>{subjects.map((subject) => <option value={subject} key={subject}>{subject}</option>)}</select></label>
        <label><Filter size={14} /><select value={filters.status} onChange={(event) => updateFilter('status', event.target.value)}><option value="">All statuses</option>{['Open', 'In Progress', 'Resolved', 'Escalated'].map((status) => <option key={status}>{status}</option>)}</select></label>
      </div>
      {loading ? <LoadingState text="Loading support requests…" /> : requests.length ? (
        <div className="support-request-list">
          {requests.map((request) => <article className="support-request-card" key={request.support_request_id}>
            <div className="support-request-head">
              <div><span className="section-kicker">{request.support_request_id} · {request.record_source === 'dataset' ? 'Official dataset' : 'Application escalation'}</span><h3>{request.subject}</h3></div>
              <span className={`status-pill support-status-${request.status.toLowerCase().replaceAll(' ', '-')}`}>{request.status}</span>
            </div>
            <div className="support-request-meta"><span>{request.customer_name}</span><a href={`mailto:${request.email}`}>{request.email}</a><span>Booking: {request.booking_id || 'Not provided'}</span><span>{new Date(request.request_date).toLocaleDateString('en-PK')}</span></div>
            {request.linkedBooking && <div className="support-linked-booking"><strong>Verified linked booking · {request.linkedBooking.booking_id}</strong><span>{request.linkedBooking.service_name || 'Service unavailable'} · {request.linkedBooking.status} · {request.linkedBooking.area} · {request.linkedBooking.record_source}</span>{request.linkedBooking.refund_eligible && <small>Supplied lookup label: refund eligible = {request.linkedBooking.refund_eligible}; not a refund approval.</small>}</div>}
            <details className="support-request-message"><summary>View message</summary><p>{request.message}</p></details>
            {request.status_history.length > 0 && <div className="support-status-history">{request.status_history.map((entry, index) => <span key={`${entry.new_status}-${index}`}>{entry.previous_status || 'Created'} → {entry.new_status} · {new Date(entry.changed_at).toLocaleString('en-PK')}</span>)}</div>}
            <div className="support-request-actions"><label htmlFor={`support-status-${request.support_request_id}`}>Update status</label><select id={`support-status-${request.support_request_id}`} value={request.status} disabled={updating === request.support_request_id} onChange={(event) => updateRequestStatus(request.support_request_id, event.target.value)}>{['Open', 'In Progress', 'Resolved', 'Escalated'].map((status) => <option key={status}>{status}</option>)}</select></div>
          </article>)}
        </div>
      ) : <EmptyState icon={MessageCircle} title="No support requests found" text="Try clearing one or more search filters." />}
      {pagination && pagination.totalPages > 1 && <div className="pagination-controls"><span>Page {pagination.page} of {pagination.totalPages}</span><div><button className="button button-small button-soft" type="button" disabled={page <= 1 || loading} onClick={() => { setLoading(true); setPage((value) => value - 1) }}>Previous</button><button className="button button-small button-soft" type="button" disabled={page >= pagination.totalPages || loading} onClick={() => { setLoading(true); setPage((value) => value + 1) }}>Next</button></div></div>}
    </section>
  )
}

function AdminAnalyticsPanels({ analytics }) {
  const { customers, providers, services, bookings, payments, reviews } = analytics
  const currency = (amount) => money.format(amount || 0)
  return (
    <div className="admin-analytics">
      <div className="analytics-summary-strip">
        <span><strong>{providers.verified.toLocaleString()}</strong> verified providers</span>
        <span><strong>{providers.importedTotal.toLocaleString()}</strong> imported provider profiles</span>
        <span><strong>{providers.averageRating === null ? '—' : providers.averageRating.toFixed(2)}</strong> average of {providers.ratedProviderCount.toLocaleString()} reviewed providers</span>
        <span><strong>{services.total.toLocaleString()}</strong> catalogue services</span>
        <span><strong>{currency(services.priceRange.minimum)}–{currency(services.priceRange.maximum)}</strong> catalogue PKR price span</span>
        <span><strong>{bookings.applicationTotal.toLocaleString()}</strong> new application bookings (separate)</span>
      </div>
      <div className="analytics-card-grid">
        <AnalyticsChart title="Customer registrations" subtitle="Imported signup records by month" items={customers.registrationsByMonth} />
        <AnalyticsChart title="Customers by Karachi area" subtitle="Imported customer profiles" items={customers.byArea} />
        <AnalyticsChart title="Provider categories" subtitle={`${providers.importedTotal.toLocaleString()} imported providers in current filters`} items={providers.byCategory} />
        <AnalyticsChart title="Provider service areas" subtitle="Imported provider records serving each area" items={providers.byArea} />
        <AnalyticsChart title="Provider experience" subtitle="Imported provider experience in years" items={providers.experienceDistribution.map((item) => ({ _id: `${item._id === '101+' ? '101+' : `${item._id}+`} years`, count: item.count }))} />
        <AnalyticsChart title="Historical booking status" subtitle={`${bookings.historicalTotal.toLocaleString()} dataset bookings · no application bookings`} items={bookings.byStatus} />
        <AnalyticsChart title="Bookings by service category" subtitle="Historical booking volume" items={bookings.byCategory} />
        <AnalyticsChart title="Bookings by Karachi area" subtitle="Historical booking volume" items={bookings.byArea} />
        <AnalyticsChart title="Bookings by channel" subtitle="Historical booking volume" items={bookings.byChannel} />
        <AnalyticsChart title="Monthly bookings" subtitle="Historical dataset only" items={bookings.byMonth} />
        <AnalyticsChart title="Customer language preference" subtitle="Imported profile language values" items={customers.byLanguage} />
        <AnalyticsChart title="Services by category" subtitle="Service catalogue records" items={services.categories} />
        <AnalyticsChart title="Historical payment methods" subtitle="Counts of supplied payment records" items={payments.byMethod} />
        <AnalyticsChart title="Historical payment revenue" subtitle={`${payments.historicalCount.toLocaleString()} payment records · no success status supplied`} items={payments.byMonth} valueKey="amount" valueFormatter={currency} />
        <AnalyticsChart title="Review ratings" subtitle={`${reviews.count.toLocaleString()} reviews · ${reviews.historicalCount.toLocaleString()} imported + ${reviews.applicationCount.toLocaleString()} app · average ${reviews.averageRating === null ? '—' : reviews.averageRating.toFixed(2)}`} items={reviews.byRating.map((item) => ({ ...item, _id: `${item._id} stars` }))} />
        <AnalyticsChart title="Review comment language" subtitle="Text-derived estimate; comments remain displayed as submitted" items={reviews.commentLanguages} />
        <section className="analytics-card analytics-service-list">
          <div className="analytics-card-heading"><h3>Popular services</h3><small>By historical booking volume</small></div>
          {services.popular.length ? services.popular.map((item) => <div className="popular-service-row" key={item.service_id}><span><strong>{item.service_name}</strong><small>{item.category}</small></span><b>{item.bookingCount.toLocaleString()}</b></div>) : <p className="analytics-empty">No services in the current filters.</p>}
        </section>
        <section className="analytics-card analytics-service-list">
          <div className="analytics-card-heading"><h3>Dataset service catalogue</h3><small>Actual PKR price ranges</small></div>
          <div className="service-price-list">{services.records.map((service) => <div className="service-price-row" key={service.service_id}><span><strong>{service.service_name}</strong><small>{service.category}</small></span><b>{currency(service.min_price_pkr)}–{currency(service.max_price_pkr)}</b></div>)}</div>
        </section>
      </div>
      <div className="analytics-footnote-grid">
        <div><span className="section-kicker">HISTORICAL NO-SHOWS</span><strong>{bookings.historicalNoShows.toLocaleString()}</strong><small>Original dataset status retained as “No-show”.</small></div>
        <div><span className="section-kicker">PAYMENT SUCCESS STATUS</span><strong>Not supplied</strong><small>Historical records contain no success/status field. No success count is inferred.</small></div>
        <div><span className="section-kicker">APP WALLET PAYMENTS</span><strong>{payments.applicationTransactions.count.toLocaleString()}</strong><small>{currency(payments.applicationTransactions.amount)} in separate application transactions.</small></div>
        <div><span className="section-kicker">REVIEW COMMENTS</span><strong>{reviews.count.toLocaleString()}</strong><small>{reviews.historicalCount.toLocaleString()} imported · {reviews.applicationCount.toLocaleString()} new; English/Roman Urdu classification is approximate.</small></div>
      </div>
    </div>
  )
}

function AnalyticsChart({ title, subtitle, items, valueKey = 'count', valueFormatter = (value) => Number(value || 0).toLocaleString() }) {
  const values = items.map((item) => Number(item[valueKey] || 0))
  const max = Math.max(1, ...values)
  return (
    <section className="analytics-card">
      <div className="analytics-card-heading"><h3>{title}</h3><small>{subtitle}</small></div>
      {items.length ? <div className="analytics-bar-list">{items.slice(0, 10).map((item, index) => {
        const label = item._id === null || item._id === undefined || item._id === '' ? 'Unspecified' : String(item._id)
        const value = Number(item[valueKey] || 0)
        return <div className="analytics-bar-row" key={`${label}-${index}`} title={`${label}: ${valueFormatter(value)}`}><span className="analytics-bar-label">{label}</span><span className="analytics-bar-track"><span style={{ width: `${Math.max(1, (value / max) * 100)}%` }} /></span><b>{valueFormatter(value)}</b></div>
      })}</div> : <p className="analytics-empty">No records match the selected filters.</p>}
    </section>
  )
}

function AdminRecordExplorer({ filters, setError }) {
  const [recordType, setRecordType] = useState('customers')
  const [exportType, setExportType] = useState('customers')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [records, setRecords] = useState([])
  const [pagination, setPagination] = useState(null)
  const [loading, setLoading] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState('')
  const [flaggedFilter, setFlaggedFilter] = useState('')
  const [exporting, setExporting] = useState('')

  useEffect(() => {
    let active = true
    const timer = window.setTimeout(() => {
      setLoading(true)
      const endpoint = recordType === 'customers' ? '/admin/customers'
        : recordType === 'providers' ? '/admin/providers'
          : '/admin/payments'
      api.get(endpoint, {
        params: {
          ...filters,
          search: recordType === 'payments' ? paymentMethod : search,
          method: undefined,
          flagged: recordType === 'payments' ? flaggedFilter || undefined : undefined,
          page,
          limit: 10,
          source: 'historical',
        },
      }).then(({ data }) => {
        if (!active) return
        const resultKey = recordType === 'customers' ? 'customers' : recordType === 'providers' ? 'providers' : 'payments'
        setRecords(data[resultKey])
        setPagination(data.pagination)
      }).catch((error) => { if (active) setError(getErrorMessage(error)) })
        .finally(() => { if (active) setLoading(false) })
    }, 250)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [recordType, search, page, filters, setError, paymentMethod, flaggedFilter])

  async function exportReport(format) {
    setError('')
    setExporting(format)
    try {
      const reportSearch = exportType === 'bookings'
        ? filters.search
        : exportType === recordType
          ? recordType === 'payments' ? paymentMethod : search
          : ''
      const { data } = await api.get('/admin/export', {
        params: {
          ...filters,
          type: exportType,
          format,
          search: reportSearch || undefined,
          method: exportType === 'payments' ? paymentMethod || undefined : undefined,
          flagged: exportType === 'payments' ? flaggedFilter || undefined : undefined,
          source: exportType === 'payments' ? 'all' : undefined,
        },
        responseType: 'blob',
      })
      const url = URL.createObjectURL(data)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `sahulat-${exportType}-report.${format}`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      setError(getErrorMessage(error))
    } finally {
      setExporting('')
    }
  }

  const columns = recordType === 'customers'
    ? [['Customer', (item) => item.full_name], ['Profile ID', (item) => item.customer_id], ['Area', (item) => item.area], ['Language', (item) => item.preferred_language], ['Joined', (item) => item.signup_date ? new Date(item.signup_date).toLocaleDateString('en-PK') : '—']]
    : recordType === 'providers'
      ? [['Provider', (item) => item.provider_name], ['Category / Service', (item) => `${item.category} · ${item.service?.service_name || '—'}`], ['Areas', (item) => item.areas_served], ['Rating', (item) => item.rating_count ? `${item.rating_avg.toFixed(2)} · ${item.rating_count} reviews` : `${item.imported_rating_avg ?? '—'} · imported`], ['Verified', (item) => item.verified ? 'Yes' : 'No']]
      : [['Payment ID', (item) => item.payment_id], ['Booking ID', (item) => typeof item.booking_id === 'object' ? item.booking_id?.booking_id : item.booking_id], ['Method', (item) => item.method], ['Amount', (item) => money.format(item.amount_pkr || 0)], ['Dataset label', (item) => item.is_flagged_fraud ? 'Flagged label' : 'No label']]

  return (
    <section className="admin-record-explorer">
      <div className="section-title-row compact"><div><span className="section-kicker">DATASET RECORDS</span><h2>Explore records</h2></div>
        <div className="admin-export-actions">
          <label className="admin-export-select"><span className="sr-only">Report type</span><select value={exportType} onChange={(event) => setExportType(event.target.value)}>{[
            ['customers', 'Customers'], ['providers', 'Providers'], ['services', 'Services'], ['bookings', 'Bookings'], ['payments', 'Payments'], ['reviews', 'Reviews'], ['availability', 'Provider availability'], ['revenue', 'Revenue analytics'], ['data-quality', 'Data quality'],
          ].map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
          <button className="button button-small button-soft" disabled={Boolean(exporting)} onClick={() => exportReport('csv')} type="button">{exporting === 'csv' ? 'Preparing…' : 'Export CSV'}</button>
          <button className="button button-small button-primary" disabled={Boolean(exporting)} onClick={() => exportReport('pdf')} type="button">{exporting === 'pdf' ? 'Preparing…' : 'Export PDF'}</button>
        </div>
      </div>
      <div className="record-explorer-controls">
        <div className="record-explorer-tabs">{['customers', 'providers', 'payments'].map((type) => <button className={recordType === type ? 'record-tab-active' : ''} key={type} onClick={() => { setPage(1); setRecordType(type) }} type="button">{type[0].toUpperCase() + type.slice(1)}</button>)}</div>
        <label><Search size={15} /><input value={recordType === 'payments' ? paymentMethod : search} placeholder={recordType === 'payments' ? 'Search payment method / ID' : `Search ${recordType}...`} onChange={(event) => { setPage(1); recordType === 'payments' ? setPaymentMethod(event.target.value) : setSearch(event.target.value) }} /></label>
        {recordType === 'payments' && <label className="record-flag-filter"><Filter size={14} /><select value={flaggedFilter} onChange={(event) => { setPage(1); setFlaggedFilter(event.target.value) }}><option value="">All dataset labels</option><option value="true">Flagged label</option><option value="false">No flagged label</option></select></label>}
      </div>
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr>{columns.map(([label]) => <th key={label}>{label}</th>)}</tr></thead><tbody>
        {records.map((record, index) => <tr key={record.customer_id || record.provider_id || record.payment_id || record._id || index}>{columns.map(([label, render]) => <td key={label}>{render(record)}</td>)}</tr>)}
        {!loading && !records.length && <tr><td colSpan={columns.length} className="table-empty">No records match the current filters.</td></tr>}
      </tbody></table></div>
      {loading && <LoadingState text="Loading records…" />}
      {pagination && pagination.totalPages > 1 && <div className="pagination-controls"><span>Page {pagination.page} of {pagination.totalPages} · {pagination.total} records</span><div><button className="button button-small button-soft" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)} type="button">Previous</button><button className="button button-small button-soft" disabled={page >= pagination.totalPages || loading} onClick={() => setPage((value) => value + 1)} type="button">Next</button></div></div>}
    </section>
  )
}

function NotificationsPopover({ labels, unreadCount, onUnreadChange, onClose }) {
  const [notifications, setNotifications] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState(null)
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    function refreshNotifications() {
      setLoading(true)
      setRefresh((value) => value + 1)
    }
    window.addEventListener('sahulat:refresh', refreshNotifications)
    return () => window.removeEventListener('sahulat:refresh', refreshNotifications)
  }, [])

  useEffect(() => {
    let active = true
    api.get('/notifications', { params: { page, limit: 10 } })
      .then(({ data }) => {
        if (!active) return
        setError('')
        setNotifications(data.notifications)
        onUnreadChange(data.unreadCount)
        setPagination(data.pagination)
      })
      .catch((loadError) => { if (active) setError(getErrorMessage(loadError)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [onUnreadChange, refresh, page])

  async function markRead(id) {
    try {
      await api.patch(`/notifications/${id}/read`)
      setRefresh((value) => value + 1)
    } catch (readError) { setError(getErrorMessage(readError)) }
  }
  async function markAllRead() {
    try {
      await api.patch('/notifications/read-all')
      onUnreadChange(0)
      setRefresh((value) => value + 1)
    } catch (readError) {
      setError(getErrorMessage(readError))
    }
  }

  return (
    <section className="notification-popover" role="dialog" aria-label={labels.notificationsTitle}>
      <div className="notification-popover-heading">
        <div><span className="section-kicker">UPDATES</span><h2>{labels.notificationsTitle}</h2><small>{unreadCount} unread</small></div>
        <button className="icon-button" aria-label="Close notifications" onClick={onClose} type="button"><X size={16} /></button>
      </div>
      {error && <p className="notification-error" role="alert">{error}</p>}
      {loading ? <LoadingState text="Loading…" /> : notifications.length ? <div className="notification-list">{notifications.map((notification) => <article className={`notification-card ${notification.readAt ? '' : 'notification-unread'}`} key={notification._id}><span className="notification-icon"><Bell size={16} /></span><div className="notification-content"><div><strong>{notification.title}</strong>{!notification.readAt && <span className="unread-dot" />}</div><p>{notification.message}</p><small>{new Date(notification.createdAt).toLocaleString()}</small></div>{!notification.readAt && <button className="text-link notification-read" onClick={() => markRead(notification._id)} type="button">Read</button>}</article>)}</div> : <div className="notification-empty"><Bell size={18} /><strong>All caught up</strong><small>Booking and account updates will appear here.</small></div>}
      <div className="notification-popover-footer">
        <button className="text-link" disabled={unreadCount === 0} onClick={markAllRead} type="button"><CheckCheck size={14} /> Mark all read</button>
        {pagination && pagination.totalPages > 1 && <div className="notification-page-controls"><button className="notification-page-previous" aria-label="Previous notifications" disabled={page <= 1 || loading} onClick={() => { setLoading(true); setPage((value) => value - 1) }} type="button"><ChevronDown size={14} /></button><small>{page}/{pagination.totalPages}</small><button className="notification-page-next" aria-label="Next notifications" disabled={page >= pagination.totalPages || loading} onClick={() => { setLoading(true); setPage((value) => value + 1) }} type="button"><ChevronDown size={14} /></button></div>}
      </div>
    </section>
  )
}

function ErrorBanner({ message }) {
  return <div className="error-banner" role="alert"><span>!</span><p>{message}</p></div>
}

function EmptyState({ icon: Icon, title, text }) {
  return <div className="empty-state"><span className="empty-state-icon"><Icon size={22} /></span><strong>{title}</strong><p>{text}</p></div>
}

function LoadingState({ text }) {
  return <div className="loading-state"><span className="spinner" />{text}</div>
}

export default App
