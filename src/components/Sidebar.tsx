import { Home, Image, FileText, FileType, Film, Music, Archive, History, Settings, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useState } from 'react';

export type Page = 'home' | 'image' | 'pdf' | 'document' | 'video' | 'audio' | 'compression' | 'history' | 'settings';
const ITEMS: { id: Page; label: string; icon: typeof Home; soon?: boolean }[] = [
  { id: 'home', label: 'Home', icon: Home }, { id: 'image', label: 'Image Tools', icon: Image }, { id: 'pdf', label: 'PDF Tools', icon: FileText },
  { id: 'document', label: 'Document Tools', icon: FileType }, { id: 'video', label: 'Video Tools', icon: Film },
  { id: 'audio', label: 'Audio Tools', icon: Music }, { id: 'compression', label: 'Compression', icon: Archive },
  { id: 'history', label: 'History', icon: History }, { id: 'settings', label: 'Settings', icon: Settings },
];

export default function Sidebar({ page, onNav }: { page: Page; onNav: (p: Page) => void }) {
  const [collapsed, setCollapsed] = useState(false);
  return (
    <aside className={`flex shrink-0 flex-col border-r border-line bg-panel transition-[width] duration-150 ${collapsed ? 'w-[68px]' : 'w-60'}`}>
      <div className="flex items-center gap-2.5 px-3.5 py-4">
        <img src="./icon.png" alt="FormatFlow" className="h-9 w-9 shrink-0" />
        {!collapsed && <span className="text-lg font-semibold tracking-tight">Format<span className="text-brand">Flow</span></span>}
      </div>
      <nav className="flex-1 space-y-1 px-2.5">
        {ITEMS.map(({ id, label, icon: Icon, soon }) => (
          <button key={id} onClick={() => onNav(id)} title={label}
            className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${page === id ? 'bg-brand/20 text-ink ring-1 ring-brand/40' : 'text-muted hover:bg-panel2 hover:text-ink'}`}>
            <Icon size={19} className={page === id ? 'text-brand' : ''} />
            {!collapsed && <><span className="flex-1 text-left">{label}</span>{soon && <span className="text-[10px] uppercase text-muted">Soon</span>}</>}
          </button>
        ))}
      </nav>
      <button onClick={() => setCollapsed(!collapsed)} className="m-2.5 flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-panel2 hover:text-ink">
        {collapsed ? <PanelLeftOpen size={18} /> : <><PanelLeftClose size={18} />Collapse</>}
      </button>
    </aside>
  );
}
