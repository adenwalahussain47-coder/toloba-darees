import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, Folder } from 'lucide-react';

const RAW_FILES = import.meta.glob(
  [
    '/android/**/*.{kt,kts,xml,toml,md}',
    '/functions/**/*.{ts,json}',
    '/firestore.rules',
    '/storage.rules',
    '/firebase-blueprint.json',
    '/firebase.json',
    '/firestore.rules.test.ts',
    '/security_spec.md',
  ],
  { query: '?raw', import: 'default' }
) as Record<string, () => Promise<string>>;

const GROUPS: { id: string; label: string; match: (p: string) => boolean }[] = [
  { id: 'all', label: 'All files', match: () => true },
  { id: 'android-ui', label: 'Compose UI', match: (p) => p.includes('/ui/') },
  { id: 'android-data', label: 'Data & Firebase', match: (p) => p.includes('/data/') || p.includes('/notifications/') },
  { id: 'gradle', label: 'Gradle & Manifest', match: (p) => p.startsWith('/android/') && !p.includes('/java/') },
  { id: 'backend', label: 'Cloud Functions & Rules', match: (p) => !p.startsWith('/android/') },
];

export function CodeBrowser() {
  const paths = useMemo(() => Object.keys(RAW_FILES).sort(), []);
  const [group, setGroup] = useState('all');
  const [selectedPath, setSelectedPath] = useState<string>(
    () => paths.find((p) => p.endsWith('TolobaRepository.kt')) || paths[0] || ''
  );
  const [content, setContent] = useState<string>('Select a file to inspect its source.');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const filtered = useMemo(() => {
    const active = GROUPS.find((g) => g.id === group) || GROUPS[0];
    return paths.filter(active.match);
  }, [paths, group]);

  useEffect(() => {
    if (!selectedPath || !RAW_FILES[selectedPath]) return;
    let cancelled = false;
    setLoading(true);
    RAW_FILES[selectedPath]()
      .then((text) => {
        if (!cancelled) setContent(text);
      })
      .catch(() => {
        if (!cancelled) setContent('Unable to read file content.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedPath]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleDownload = () => {
    const fileName = selectedPath.split('/').pop() || 'source.txt';
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold text-[#064e3b]">Native Android &amp; Firebase Source</h2>
          <p className="text-sm text-[#4b635b] mt-0.5 tabular-nums">
            {paths.length} real repository files ready for Android Studio and Firebase CLI
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-[#edf2ef] rounded-lg overflow-x-auto">
          {GROUPS.map((g) => (
            <button
              key={g.id}
              onClick={() => setGroup(g.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                group === g.id ? 'bg-white text-[#064e3b] shadow-sm' : 'text-[#4b635b] hover:text-[#10241d]'
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 border border-[#e3eae6] bg-white rounded-xl overflow-hidden min-h-[600px]">
        <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#e3eae6] max-h-[640px] overflow-y-auto divide-y divide-[#eef3f0]">
          {filtered.map((p) => {
            const parts = p.slice(1).split('/');
            const fileName = parts.pop() || p;
            const folder = parts.join('/');
            const active = selectedPath === p;
            return (
              <button
                key={p}
                onClick={() => setSelectedPath(p)}
                className={`w-full text-left px-4 py-2.5 flex items-start gap-2.5 transition-colors ${
                  active ? 'bg-[#ecfdf5] text-[#064e3b]' : 'hover:bg-[#f8faf9] text-[#10241d]'
                }`}
              >
                <FileCode2 className={`w-4 h-4 mt-0.5 shrink-0 ${active ? 'text-[#064e3b]' : 'text-[#6c8279]'}`} />
                <div className="min-w-0">
                  <div className="text-xs font-medium truncate">{fileName}</div>
                  <div className="text-[11px] text-[#6c8279] truncate flex items-center gap-1">
                    <Folder className="w-3 h-3 shrink-0" />
                    <span className="truncate">{folder || 'root'}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </aside>

        <section className="lg:col-span-8 flex flex-col min-w-0">
          <div className="flex items-center justify-between gap-4 px-4 py-2.5 border-b border-[#e3eae6] bg-[#f8faf9]">
            <span className="font-mono text-xs text-[#4b635b] truncate">{selectedPath}</span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#d6e0da] bg-white rounded-md hover:bg-[#ecfdf5] text-[#10241d] transition-colors whitespace-nowrap"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#047857]" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#064e3b] text-white rounded-md hover:bg-[#047857] transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-auto bg-[#0f1f19] text-[#e6f0ec] p-4 max-h-[600px]">
            {loading ? (
              <div className="text-xs font-mono text-[#9ab5aa]">Loading source...</div>
            ) : (
              <pre className="font-mono text-xs leading-relaxed whitespace-pre">{content}</pre>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
