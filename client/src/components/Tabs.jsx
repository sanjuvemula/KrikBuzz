import { useRef } from 'react';
import { TAB_ICONS } from './icons.jsx';

// Tabs that follow the usual keyboard rules: arrow keys move, Tab goes into the content.
export default function Tabs({ tabs, active, onChange }) {
  const list = useRef(null);

  function onKeyDown(event) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const index = tabs.findIndex((tab) => tab.id === active);
    const next = (index + step + tabs.length) % tabs.length;
    onChange(tabs[next].id);
    list.current.children[next].focus();
  }

  return (
    <section className="panel" aria-label="Match details">
      <div className="tabs" role="tablist" aria-label="Match details" ref={list} onKeyDown={onKeyDown}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`tab-${tab.id}`}
            aria-selected={tab.id === active}
            aria-controls={`panel-${tab.id}`}
            tabIndex={tab.id === active ? 0 : -1}
            onClick={() => onChange(tab.id)}
          >
            {TAB_ICONS[tab.id]}{tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id} role="tabpanel" id={`panel-${tab.id}`} aria-labelledby={`tab-${tab.id}`}
          tabIndex={0} hidden={tab.id !== active}
        >
          {(tab.id === active || tab.keep) && tab.content}
        </div>
      ))}
    </section>
  );
}
