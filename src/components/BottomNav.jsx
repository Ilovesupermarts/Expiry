import { Bell, BookOpen, Camera, Home, SlidersHorizontal } from 'lucide-react'

const NAV_ITEMS = [
  { id: 'shelf', label: 'Shelf', icon: Home },
  { id: 'saved', label: 'Journal', icon: BookOpen },
  { id: 'alerts', label: 'Alerts', icon: Bell },
  { id: 'settings', label: 'Settings', icon: SlidersHorizontal },
]

export default function BottomNav({ activeTab, onChangeTab, onTakePhoto, urgentCount }) {
  return (
    <>
      {activeTab === 'shelf' && (
        <div className="floating-cta-wrap">
          <button
            id="take-photo-cta"
            type="button"
            className="floating-camera-btn"
            onClick={onTakePhoto}
          >
            <Camera size={21} strokeWidth={2.3} />
            <span>Take Photo</span>
          </button>
        </div>
      )}

      <nav className="bottom-nav" aria-label="Main navigation">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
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
              <Icon size={21} strokeWidth={isActive ? 2.3 : 1.9} />
              <span>{label}</span>
              {id === 'alerts' && urgentCount > 0 && <span className="nav-dot" />}
            </button>
          )
        })}
      </nav>
    </>
  )
}
