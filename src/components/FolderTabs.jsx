const TABS = [
  { id: 'all', label: 'All', className: 'tab-all' },
  { id: 'fridge', label: 'Fridge', className: 'tab-fridge' },
  { id: 'shelf', label: 'Shelf', className: 'tab-shelf' },
  { id: 'freezer', label: 'Freezer', className: 'tab-freezer' },
]

export default function FolderTabs({ activeZone, onSelectZone, counts }) {
  return (
    <nav className="folder-tabs-bar" aria-label="Storage zones">
      {TABS.map((tab) => {
        const isActive = activeZone === tab.id
        const count = counts[tab.id] ?? 0
        return (
          <button
            key={tab.id}
            id={`zone-tab-${tab.id}`}
            type="button"
            className={`folder-tab ${tab.className} ${isActive ? 'active' : ''}`}
            onClick={() => onSelectZone(tab.id)}
            aria-pressed={isActive}
          >
            {tab.id === 'all' ? `All (${count})` : tab.label}
          </button>
        )
      })}
    </nav>
  )
}
