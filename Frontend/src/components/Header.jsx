import { Leaf } from "lucide-react";

const STATUS = {
  connecting: { text: "Connecting…", cls: "wait" },
  waking: { text: "Waking up server…", cls: "wait" },
  online: { text: "AI online", cls: "ok" },
  offline: { text: "Server offline", cls: "bad" },
};

export default function Header({ status }) {
  const s = STATUS[status] || STATUS.connecting;
  return (
    <header className="nav">
      <div className="nav-inner">
        <a className="brand" href="#top" aria-label="SpoilCheck home">
          <span className="brand-mark">
            <Leaf size={20} strokeWidth={2.4} />
          </span>
          <span className="brand-name">
            Spoil<span>Check</span>
          </span>
        </a>
        <nav className="nav-links" aria-label="Sections">
          <a href="#scan">Scan</a>
          <a href="#how">How it works</a>
        </nav>
        <span className={`status status-${s.cls}`} role="status">
          <span className="status-dot" />
          {s.text}
        </span>
      </div>
    </header>
  );
}
