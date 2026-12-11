const PRESET_COLORS = ['#222222', '#e63946', '#f4a261', '#2a9d8f', '#264653', '#4363d8', '#9b5de5', '#ffffff'];

interface Props {
  locked: boolean;
  color: string;
  size: number;
  erasing: boolean;
  onColor: (c: string) => void;
  onSize: (n: number) => void;
  onToggleEraser: () => void;
  onUndo: () => void;
  onClear: () => void;
  onExport: () => void;
  onCopyLink: () => void;
}

export default function Toolbar(p: Props) {
  return (
    <div className="tools">
      <div className="palette">
        {PRESET_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            title={c}
            disabled={p.locked}
            className={`swatch ${c === p.color && !p.erasing ? 'active' : ''}`}
            style={{ background: c, borderColor: c === '#ffffff' ? '#ccc' : 'transparent' }}
            onClick={() => p.onColor(c)}
          />
        ))}
      </div>
      <input
        type="color"
        title="Custom color"
        value={p.color}
        disabled={p.locked}
        onChange={(e) => p.onColor(e.target.value)}
      />
      <input
        type="range"
        min={1}
        max={30}
        value={p.size}
        title="Brush size"
        disabled={p.locked}
        onChange={(e) => p.onSize(Number(e.target.value))}
      />
      <button type="button" disabled={p.locked} onClick={p.onToggleEraser}>
        {p.erasing ? 'Pen' : 'Eraser'}
      </button>
      <button type="button" disabled={p.locked} onClick={p.onUndo}>
        Undo
      </button>
      <button type="button" disabled={p.locked} onClick={p.onClear}>
        Clear
      </button>
      <button type="button" onClick={p.onExport}>
        Export PNG
      </button>
      <button type="button" onClick={p.onCopyLink}>
        Copy invite link
      </button>
    </div>
  );
}
