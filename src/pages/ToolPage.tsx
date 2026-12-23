import { useState } from 'react';
import ToolRunner from '../components/ToolRunner';
import Organizer from '../components/Organizer';
import ArchiveViewer from '../components/ArchiveViewer';
import type { Tool } from '../lib/tools';
import type { Settings } from '../types';

export default function ToolPage({ title, tools, initial, paths, settings, footer }: { title: string; tools: Tool[]; initial?: string; paths?: string[]; settings: Settings; footer?: string }) {
  const [id, setId] = useState(initial && tools.some((t) => t.id === initial) ? initial : tools[0].id);
  const tool = tools.find((t) => t.id === id)!;
  const initialPaths = tool.id === initial ? paths : undefined; // files dropped on Home are only handed to the tool that was picked
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <div className="flex flex-wrap gap-x-1 border-b border-line">
        {tools.map((t) => (
          <button key={t.id} onClick={() => setId(t.id)} className={`-mb-px border-b-2 px-3.5 py-2 text-sm ${t.id === id ? 'border-brand text-ink' : 'border-transparent text-muted hover:text-ink'}`}>{t.title}</button>
        ))}
      </div>
      {tool.custom === 'organizer' ? <Organizer key={tool.id} settings={settings} initialPaths={initialPaths} />
        : tool.custom === 'viewer' ? <ArchiveViewer key={tool.id} settings={settings} initialPaths={initialPaths} />
        : <ToolRunner key={tool.id} tool={tool} settings={settings} initialPaths={initialPaths} />}
      {footer && <p className="text-xs text-muted">{footer}</p>}
    </div>
  );
}
