import { useEffect, useState } from 'react';
import Sidebar, { type Page } from './components/Sidebar';
import Home from './pages/Home';
import ToolPage from './pages/ToolPage';
import History from './pages/History';
import SettingsPage from './pages/SettingsPage';
import { IMAGE_TOOLS, PDF_TOOLS, DOC_TOOLS, VIDEO_TOOLS, AUDIO_TOOLS, ARCHIVE_TOOLS } from './lib/tools';
import type { Settings } from './types';

export default function App() {
  const [nav, setNav] = useState<{ page: Page; tool?: string; paths?: string[] }>({ page: 'home' });
  const [settings, setSettings] = useState<Settings | null>(null);
  const [incoming, setIncoming] = useState<string[] | null>(null);
  useEffect(() => { window.api.settings.get().then(setSettings); }, []);
  useEffect(() => { document.documentElement.classList.toggle('light', settings?.theme === 'light'); }, [settings?.theme]);
  // A file dropped outside any drop zone is analysed on Home instead of opening in the window.
  useEffect(() => {
    const over = (e: DragEvent) => e.preventDefault();
    const drop = (e: DragEvent) => {
      e.preventDefault();
      const paths = window.api.pathsFor(Array.from(e.dataTransfer?.files ?? []));
      if (paths.length) { setIncoming(paths); setNav({ page: 'home' }); }
    };
    window.addEventListener('dragover', over); window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop); };
  }, []);
  if (!settings) return null;
  const go = (page: Page, tool?: string, paths?: string[]) => setNav({ page, tool, paths });
  const { page, tool, paths } = nav;
  const key = `${page}-${tool ?? ''}-${paths?.length ?? 0}`;

  return (
    <div className="flex h-full">
      <Sidebar page={page} onNav={(p) => go(p)} />
      <main className="flex-1 overflow-y-auto p-7">
        {page === 'home' && <Home onOpen={go} incoming={incoming} onConsumed={() => setIncoming(null)} />}
        {page === 'image' && <ToolPage key={key} title="Image Tools" tools={IMAGE_TOOLS} initial={tool} paths={paths} settings={settings} />}
        {page === 'pdf' && <ToolPage key={key} title="PDF Tools" tools={PDF_TOOLS} initial={tool} paths={paths} settings={settings} footer="Not available yet: password-protecting and unlocking PDFs (needs an encryption engine that is not bundled yet)." />}
        {page === 'document' && <ToolPage key={key} title="Document Tools" tools={DOC_TOOLS} initial={tool} paths={paths} settings={settings} footer="Word, Excel and PowerPoint conversions use LibreOffice, which runs locally on your computer. Complicated documents may need manual formatting corrections after conversion." />}
        {page === 'video' && <ToolPage key={key} title="Video Tools" tools={VIDEO_TOOLS} initial={tool} paths={paths} settings={settings} footer="Video processing runs locally with a bundled FFmpeg. Large videos can take a while; you can cancel at any time." />}
        {page === 'audio' && <ToolPage key={key} title="Audio Tools" tools={AUDIO_TOOLS} initial={tool} paths={paths} settings={settings} />}
        {page === 'compression' && <ToolPage key={key} title="Compression" tools={ARCHIVE_TOOLS} initial={tool} paths={paths} settings={settings} />}
        {page === 'history' && <History />}
        {page === 'settings' && <SettingsPage settings={settings} onChange={setSettings} />}
      </main>
    </div>
  );
}
