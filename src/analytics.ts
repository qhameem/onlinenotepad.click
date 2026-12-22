import { t } from './i18n'
const measurementId = 'G-HW77TMEV4J'
const disabledKey = `ga-disable-${measurementId}` as const
const preferenceKey = 'onlinenotepad.analytics'
type Preference = 'accepted' | 'rejected'

const analyticsWindow = window as Window & {
  dataLayer?: IArguments[]
  [disabledKey]?: boolean
}

function gtag(..._command: unknown[]) {
  (analyticsWindow.dataLayer ??= []).push(arguments)
}

function readPreference(): Preference | null {
  try {
    const saved = localStorage.getItem(preferenceKey)
    return saved === 'accepted' || saved === 'rejected' ? saved : null
  } catch {
    return null
  }
}

function clearAnalyticsCookies() {
  const rootCookies = ['_ga', `_ga_${measurementId.slice(2)}`]
  for (const cookie of rootCookies) {
    document.cookie = `${cookie}=; Max-Age=0; Path=/`
    document.cookie = `${cookie}=; Max-Age=0; Path=/; Domain=${location.hostname}`
  }
}

export function setupAnalytics(sharedNoteKey: string) {
  const settings = document.querySelector<HTMLElement>('#analytics-settings')!
  const heading = document.querySelector<HTMLElement>('#analytics-heading')!
  const choice = document.querySelector<HTMLElement>('#analytics-choice')!
  const manage = document.querySelector<HTMLButtonElement>('#manage-analytics')!
  const advertisingDenied = {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
  }
  const editor = document.querySelector<HTMLTextAreaElement>('#note')
  const sharedHash = editor ? `#${sharedNoteKey}=` : null
  const isShared = () => sharedHash !== null && (location.hash.startsWith(sharedHash) || /^#(locked|live|view)=/.test(location.hash))
  let openedSharedNote = isShared()
  let preference = readPreference()
  let tagAdded = false

  function applyPreference() {
    const enabled = sharedHash !== null && preference === 'accepted' && !openedSharedNote
    analyticsWindow[disabledKey] = !enabled

    if (!enabled) {
      if (tagAdded) gtag('consent', 'update', { ...advertisingDenied, analytics_storage: 'denied' })
      if (preference !== 'accepted') clearAnalyticsCookies()
      return
    }

    if (tagAdded) {
      gtag('consent', 'update', { ...advertisingDenied, analytics_storage: 'granted' })
      return
    }

    const page = {
      page_location: location.origin + location.pathname,
      page_referrer: document.referrer ? new URL(document.referrer).origin : '',
    }
    gtag('consent', 'default', { ...advertisingDenied, analytics_storage: 'denied' })
    gtag('consent', 'update', { ...advertisingDenied, analytics_storage: 'granted' })
    gtag('js', new Date())
    gtag('set', page)
    gtag('config', measurementId, {
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      send_page_view: false,
    })
    gtag('event', 'page_view', page)

    const script = document.createElement('script')
    script.async = true
    script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`
    script.referrerPolicy = 'no-referrer'
    document.head.append(script)
    tagAdded = true
  }

  function showSettings(focus = false) {
    settings.hidden = false
    manage.setAttribute('aria-expanded', 'true')
    choice.hidden = preference === null
    choice.textContent = preference === 'accepted' ? t('Current choice: accepted.') : t('Current choice: rejected.')
    if (focus) heading.focus({ preventScroll: true })
  }

  function savePreference(value: Preference) {
    preference = value
    try {
      localStorage.setItem(preferenceKey, value)
    } catch {
      // Keep the choice for this page when browser storage is unavailable.
    }
    applyPreference()
    settings.hidden = true
    manage.setAttribute('aria-expanded', 'false')
    if (editor) editor.focus({ preventScroll: true })
    else manage.focus({ preventScroll: true })
  }

  manage.addEventListener('click', () => showSettings(true))
  document.querySelector('#analytics-accept')!.addEventListener('click', () => savePreference('accepted'))
  document.querySelector('#analytics-reject')!.addEventListener('click', () => savePreference('rejected'))

  function checkHash() {
    if (location.hash === '#analytics-settings') showSettings(true)
    if (isShared() && !openedSharedNote) {
      openedSharedNote = true
      applyPreference()
    }
  }

  window.addEventListener('hashchange', checkHash)
  window.addEventListener('storage', event => {
    if (event.key !== preferenceKey && event.key !== null) return
    preference = readPreference()
    applyPreference()
    if (!settings.hidden || (editor && preference === null)) showSettings()
  })

  applyPreference()
  if (editor && preference === null) showSettings()
  checkHash()
}
