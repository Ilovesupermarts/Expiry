import { Bell, BookOpen, Camera, Home, SlidersHorizontal } from 'lucide-react'

const LEFT_NAV_ITEMS = [
  { id: 'shelf', label: 'Shelf', icon: Home },
  { id: 'saved', label: 'Journal', icon: BookOpen },
]

const RIGHT_NAV_ITEMS = [
  { id: 'alerts', label: 'Alerts', icon: Bell },
  { id: 'settings', label: 'Settings', icon: SlidersHorizontal },
]

export default function BottomNav({ activeTab, onChangeTab, onTakePhoto, urgentCount }) {
  function renderNavItem({ id, label, icon: Icon }) {
    const isActive = activeTab === id
    return (
      <button
        key={id}
        id={`nav-tab-${id}`}
        type="button"
        className={`nav-item ${isActive ? 'active' : ''}`}
        onClick={() => onChangeTab(id)}
        aria-current={isActive ? 'page' : undefined}
      >
        <Icon size={20} strokeWidth={isActive ? 2.3 : 1.9} />
        <span>{label}</span>
        {id === 'alerts' && urgentCount > 0 && <span className="nav-dot" />}
      </button>
    )
  }

  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      {LEFT_NAV_ITEMS.map(renderNavItem)}

      <div className="nav-camera-slot">
        <button
          id="take-photo-cta"
          type="button"
          className="nav-camera-btn"
          onClick={onTakePhoto}
          aria-label="Take photo"
          title="Take photo"
        >
          <Camera size={23} strokeWidth={2.25} />
        </button>
      </div>

      {RIGHT_NAV_ITEMS.map(renderNavItem)}
    </nav>
  )
}
